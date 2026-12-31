"""Tests für den Energie-Zeitraum-Cache (app/daily_summary.py:
_cached_daily_totals, invalidate_energy_cache) sowie die zugehörige
DB-Absicherung (WAL-Modus, timestamp-Index, siehe app/database.py).

Hintergrund: /api/readings/pv-yield-summary und /api/readings/feed-in-
summary wurden vom Dashboard alle 5 Minuten abgefragt und luden dabei JEDES
Mal sämtliche Rohmesswerte seit Anfang des Vorjahres neu (mehrere Millionen
Zeilen bei 15s-Poll-Intervall) - dieser Cache sorgt dafür, dass ein bereits
abgeschlossener (vergangener) Kalendertag nur EIN einziges Mal berechnet
wird.
"""
from __future__ import annotations

import threading
import time
from concurrent.futures import ThreadPoolExecutor
from datetime import date, datetime, timedelta, timezone

from sqlalchemy import inspect, select

from app import daily_summary, energy_forecast
from app.daily_summary import _cached_daily_totals, invalidate_energy_cache
from app.database import SessionLocal, engine
from app.models import DailyEnergyCache, Reading


def test_cached_daily_totals_computes_gap_in_chunks_then_reuses_cache(client):
    calls: list[tuple[date, date]] = []

    def fake_compute(start: date, end_exclusive: date) -> dict[str, float | None]:
        calls.append((start, end_exclusive))
        result = {}
        day = start
        while day < end_exclusive:
            result[day.strftime("%Y-%m-%d")] = 1.5
            day = date.fromordinal(day.toordinal() + 1)
        return result

    earliest = date(2026, 1, 1)
    today = date(2026, 1, 10)

    # Erster Aufruf: die Luecke (1.1. - 9.1.) in Bloecken von hoechstens 7
    # Tagen plus ein Aufruf fuer "heute", nicht neun Einzelaufrufe.
    result1 = _cached_daily_totals("test-field", earliest, today, fake_compute)
    assert calls == [
        (date(2026, 1, 1), date(2026, 1, 8)),
        (date(2026, 1, 8), date(2026, 1, 10)),
        (today, date(2026, 1, 11)),
    ]
    assert result1["2026-01-01"] == 1.5
    assert result1["2026-01-09"] == 1.5
    assert result1["2026-01-10"] == 1.5  # "heute"

    # Zweiter Aufruf (z.B. 5 Minuten spaeter): alle abgeschlossenen Tage
    # (1.1.-9.1.) sind jetzt gecacht - nur noch "heute" muss frisch
    # berechnet werden.
    calls.clear()
    result2 = _cached_daily_totals("test-field", earliest, today, fake_compute)
    assert len(calls) == 1
    assert calls[0] == (today, date(2026, 1, 11))
    assert result2 == result1


def test_only_missing_days_are_recomputed(client):
    """Gecachte Tage zwischen zwei Luecken werden nicht erneut geladen."""
    calls: list[tuple[date, date]] = []

    def fake_compute(start: date, end_exclusive: date) -> dict[str, float | None]:
        calls.append((start, end_exclusive))
        days = range((end_exclusive - start).days)
        return {(start + timedelta(days=i)).isoformat(): 1.0 for i in days}

    earliest, today = date(2026, 1, 1), date(2026, 1, 10)
    first = _cached_daily_totals("holes", earliest, today, fake_compute)
    invalidate_energy_cache(date(2026, 1, 2), date(2026, 1, 2))
    invalidate_energy_cache(date(2026, 1, 6), date(2026, 1, 7))
    calls.clear()

    assert _cached_daily_totals("holes", earliest, today, fake_compute) == first
    assert calls == [
        (date(2026, 1, 2), date(2026, 1, 3)),
        (date(2026, 1, 6), date(2026, 1, 8)),
        (today, date(2026, 1, 11)),
    ]


def test_cached_daily_totals_never_caches_today(client):
    call_count = {"n": 0}

    def fake_compute(start: date, end_exclusive: date) -> dict[str, float | None]:
        call_count["n"] += 1
        return {start.strftime("%Y-%m-%d"): float(call_count["n"])}

    earliest = date(2026, 1, 5)
    today = date(2026, 1, 5)  # Installation "heute" gestartet, keine abgeschlossenen Tage

    result1 = _cached_daily_totals("today-field", earliest, today, fake_compute)
    result2 = _cached_daily_totals("today-field", earliest, today, fake_compute)

    # "Heute" wird bei JEDEM Aufruf neu berechnet (waechst ueber den Tag) -
    # die beiden Werte unterscheiden sich, weil fake_compute hochzaehlt.
    assert result1["2026-01-05"] != result2["2026-01-05"]
    assert call_count["n"] == 2


def test_cached_daily_totals_persists_across_process_via_db(client):
    """Der Cache liegt in der Datenbank (nicht nur im Prozessspeicher) -
    ein zweiter, unabhaengiger Aufruf (z.B. nach einem Neustart) muss ihn
    trotzdem wiederfinden."""
    def fake_compute(start: date, end_exclusive: date) -> dict[str, float | None]:
        return {start.strftime("%Y-%m-%d"): 3.3}

    earliest = date(2026, 2, 1)
    today = date(2026, 2, 2)
    _cached_daily_totals("persist-field", earliest, today, fake_compute)

    session = SessionLocal()
    try:
        row = session.get(DailyEnergyCache, ("persist-field", "2026-02-01"))
        assert row is not None
        assert row.kwh == 3.3
    finally:
        session.close()


def test_invalidate_energy_cache_removes_entries_in_range(client):
    def fake_compute(start: date, end_exclusive: date) -> dict[str, float | None]:
        result = {}
        day = start
        while day < end_exclusive:
            result[day.strftime("%Y-%m-%d")] = 2.0
            day = date.fromordinal(day.toordinal() + 1)
        return result

    earliest = date(2026, 3, 1)
    today = date(2026, 3, 10)
    _cached_daily_totals("invalidate-field", earliest, today, fake_compute)

    session = SessionLocal()
    try:
        count_before = session.scalar(
            select(DailyEnergyCache).where(DailyEnergyCache.field == "invalidate-field")
        )
        assert count_before is not None
    finally:
        session.close()

    invalidate_energy_cache(date(2026, 3, 3), date(2026, 3, 5))

    session = SessionLocal()
    try:
        remaining = list(
            session.scalars(
                select(DailyEnergyCache).where(DailyEnergyCache.field == "invalidate-field")
            )
        )
    finally:
        session.close()
    remaining_dates = {row.date for row in remaining}
    assert "2026-03-03" not in remaining_dates
    assert "2026-03-04" not in remaining_dates
    assert "2026-03-01" in remaining_dates  # ausserhalb des invalidierten Bereichs
    assert "2026-03-09" in remaining_dates


def test_build_pv_yield_summary_second_call_only_queries_today(client, monkeypatch):
    """End-to-End (ueber die oeffentliche Funktion statt _cached_daily_totals
    direkt): der zweite Aufruf darf _load_readings_range nur noch fuer
    'heute' aufrufen, nicht mehr fuer den kompletten Jahres-Zeitraum."""
    calls: list[tuple[date, date]] = []
    original = daily_summary._load_readings_range

    def spy(start, end_exclusive):
        calls.append((start, end_exclusive))
        return original(start, end_exclusive)

    monkeypatch.setattr(daily_summary, "_load_readings_range", spy)

    daily_summary.build_pv_yield_summary()
    first_call_count = len(calls)
    assert first_call_count >= 1

    calls.clear()
    daily_summary.build_pv_yield_summary()
    # Nur noch der schmale "heute"-Aufruf, keine erneute Luecken-Abfrage
    # ueber den gesamten (bis zu ueber ein Jahr zurueckreichenden) Zeitraum.
    assert len(calls) == 1
    span_days = (calls[0][1] - calls[0][0]).days
    assert span_days == 1


def _run_parallel(count: int, target) -> list:
    """Startet target() in `count` Threads gleichzeitig; Fehler schlagen durch."""
    barrier = threading.Barrier(count)

    def run():
        barrier.wait(timeout=10)
        return target()

    with ThreadPoolExecutor(count) as pool:
        return [f.result(timeout=30) for f in [pool.submit(run) for _ in range(count)]]


def test_parallel_requests_compute_a_gap_only_once(client):
    """Das Dashboard fragt mehrere Auswertungen gleichzeitig ab. Frueher
    rechnete jede die Luecke selbst (Speicherbedarf mal Anzahl) und die
    zweite scheiterte beim Speichern am Primaerschluessel (Fehler 500)."""
    gap_calls: list[tuple[date, date]] = []
    earliest, today = date(2026, 1, 1), date(2026, 1, 4)

    def slow_compute(start: date, end_exclusive: date) -> dict[str, float | None]:
        if start != today:
            gap_calls.append((start, end_exclusive))
            time.sleep(0.3)
        return {f"2026-01-0{day}": 1.0 for day in range(start.day, end_exclusive.day)}

    results = _run_parallel(
        4, lambda: _cached_daily_totals("parallel-field", earliest, today, slow_compute)
    )
    assert gap_calls == [(earliest, today)]
    assert all(r == results[0] for r in results)
    assert len(results[0]) == 4


def test_parallel_home_breakdown_requests_do_not_collide(client, monkeypatch):
    gap_calls: list[date] = []
    earliest, today = date(2026, 1, 1), date(2026, 1, 4)

    def slow_load(start, end_exclusive, **_kwargs):
        if start != today:
            gap_calls.append(start)
            time.sleep(0.3)
        return []

    monkeypatch.setattr(daily_summary, "_load_rows_for_range", slow_load)
    variants = (daily_summary._BREAKDOWN_VARIANT, daily_summary._AUTARKY_VARIANT)
    _run_parallel(
        3, lambda: daily_summary._cached_home_source_breakdown(earliest, today, variants)
    )
    assert gap_calls == [earliest]


def test_invalidation_waits_for_a_running_computation(client):
    """Sonst wuerden Werte aus den alten Rohmesswerten erst NACH dem
    Loeschen gespeichert und blieben dauerhaft stehen."""
    started = threading.Event()
    earliest, today = date(2026, 1, 1), date(2026, 1, 2)

    def slow_compute(start: date, end_exclusive: date) -> dict[str, float | None]:
        started.set()
        time.sleep(0.3)
        return {start.isoformat(): 1.0}

    with ThreadPoolExecutor(1) as pool:
        running = pool.submit(_cached_daily_totals, "race-field", earliest, today, slow_compute)
        assert started.wait(timeout=10)
        invalidate_energy_cache(earliest, earliest)
        running.result(timeout=30)

    with SessionLocal() as session:
        assert session.get(DailyEnergyCache, ("race-field", "2026-01-01")) is None


def test_parallel_hourly_history_requests_do_not_collide(client, monkeypatch):
    original = energy_forecast._raw_hourly_pv_average

    def slow_average(since, until):
        result = original(since, until)
        time.sleep(0.2)
        return result

    monkeypatch.setattr(energy_forecast, "_raw_hourly_pv_average", slow_average)
    since = datetime(2026, 1, 1, tzinfo=timezone.utc)
    with SessionLocal() as session:
        session.add(
            Reading(
                device_id="wr1",
                device_name="WR 1",
                timestamp=since + timedelta(minutes=30),
                pv_power_w=500.0,
            )
        )
        session.commit()

    results = _run_parallel(
        3, lambda: energy_forecast.load_hourly_pv_history(since, since + timedelta(hours=5))
    )
    assert all(r["wr1"][since + timedelta(hours=1)] == 500.0 for r in results)


# --- DB-Absicherung: WAL-Modus, timestamp-Index ----------------------------


def test_readings_timestamp_index_exists(client):
    """Der Index auf readings.timestamp muss nach init_db() vorhanden sein -
    jede Zeitraum-Abfrage dieser Anwendung haengt daran.

    Und es soll bei diesem EINEN bleiben: ein zusaetzlicher Index auf
    (device_id, timestamp) wurde entfernt, weil PostgreSQL ihn nie
    waehlte (siehe models.Reading). Ein wieder hinzugefuegter Index faellt
    hier auf und will dann mit einer Messung begruendet werden."""
    with engine.connect() as conn:
        names = {index["name"] for index in inspect(conn).get_indexes("readings")}
    assert "ix_readings_timestamp" in names
    assert names == {"ix_readings_timestamp"}, f"unerwartete Indizes: {names}"


def test_import_invalidates_cache_only_when_rows_actually_changed(client, monkeypatch):
    import asyncio

    from app import auto_import

    invalidated: list[tuple] = []
    monkeypatch.setattr(
        auto_import, "invalidate_energy_cache", lambda start, end: invalidated.append((start, end))
    )
    # Derselbe Import muss auch den stuendlichen PV-Historie-Cache (siehe
    # energy_forecast.HourlyPvCache) fuer denselben Bereich invalidieren -
    # sonst wuerden /api/forecast/accuracy und /api/forecast/yesterday nach
    # einem rueckwirkenden Logdaten-Import weiterhin die (jetzt veralteten)
    # gecachten Stundenwerte liefern.
    hourly_invalidated: list[tuple] = []
    monkeypatch.setattr(
        auto_import,
        "invalidate_hourly_pv_cache",
        lambda start, end: hourly_invalidated.append((start, end)),
    )

    class _Cfg:
        id = "wr1"
        name = "WR 1"

    monkeypatch.setattr(auto_import.settings, "inverters", [_Cfg()])

    async def fake_import_no_change(cfg):
        return {
            "device_id": cfg.id,
            "device_name": cfg.name,
            "range_begin": "2026-01-01",
            "range_end": "2026-01-31",
            "status": "ok",
            "message": None,
            "inserted": 0,
            "updated": 0,
            "skipped": 100,
            "changed_days": frozenset(),
        }

    monkeypatch.setattr(auto_import, "_import_one_device", fake_import_no_change)
    auto_import._state["running"] = True
    asyncio.run(auto_import._run_import_body())
    assert invalidated == []  # nichts geaendert -> Cache bleibt unangetastet
    assert hourly_invalidated == []

    async def fake_import_with_new_rows(cfg):
        return {
            "device_id": cfg.id,
            "device_name": cfg.name,
            "range_begin": "2026-02-01",
            "range_end": "2026-02-05",
            "status": "ok",
            "message": None,
            "inserted": 42,
            "updated": 3,
            "skipped": 10,
            "changed_days": frozenset({date(2026, 2, 2), date(2026, 2, 4), date(2026, 2, 5)}),
        }

    monkeypatch.setattr(auto_import, "_import_one_device", fake_import_with_new_rows)
    auto_import._state["running"] = True
    asyncio.run(auto_import._run_import_body())
    # Nur die geaenderten Tage, nicht der ganze Zeitraum 1.-5.2.
    expected = [
        (date(2026, 2, 2), date(2026, 2, 2)),
        (date(2026, 2, 4), date(2026, 2, 5)),
    ]
    assert invalidated == expected
    assert hourly_invalidated == expected
    assert "changed_days" not in auto_import.get_import_status()["results"][0]
