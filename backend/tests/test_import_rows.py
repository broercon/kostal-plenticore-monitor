"""Tests fuer import_logdata.import_rows: Abgleich der Logdaten mit den
bereits gespeicherten Messwerten."""
from __future__ import annotations

from datetime import date, datetime, timedelta, timezone

from sqlalchemy import event, select

from app import import_logdata
from app.database import SessionLocal
from app.import_logdata import import_rows
from app.models import Reading

START = datetime(2026, 5, 1, 10, 0, tzinfo=timezone.utc)


def _row(minutes: int, **values) -> dict:
    return {
        "timestamp": START + timedelta(minutes=minutes),
        **{field: values.get(field) for field in import_logdata.ROW_FIELDS},
    }


def _seed(minutes: int, device_id: str = "wr1", **values) -> None:
    with SessionLocal() as session:
        session.add(
            Reading(
                device_id=device_id,
                device_name=device_id,
                timestamp=START + timedelta(minutes=minutes),
                **values,
            )
        )
        session.commit()


def _stored(device_id: str = "wr1") -> list[Reading]:
    with SessionLocal() as session:
        return list(
            session.scalars(
                select(Reading).where(Reading.device_id == device_id).order_by(Reading.timestamp)
            )
        )


def test_inserts_fills_gaps_and_keeps_live_values(client):
    _seed(0, home_power_w=100.0)  # pv fehlt -> wird befuellt, home bleibt
    _seed(5, home_power_w=200.0, pv_power_w=50.0)  # vollstaendig
    _seed(10, device_id="wr2", home_power_w=1.0)  # anderes Geraet, gleicher Zeitpunkt

    counts = import_rows(
        "wr1",
        "WR 1",
        [
            _row(0, home_power_w=999.0, pv_power_w=10.0),
            _row(5, home_power_w=999.0, pv_power_w=999.0),
            _row(10, home_power_w=300.0, pv_power_w=70.0),
        ],
    )

    assert counts[:3] == (1, 1, 1)
    assert [(r.home_power_w, r.pv_power_w) for r in _stored()] == [
        (100.0, 10.0),
        (200.0, 50.0),
        (300.0, 70.0),
    ]
    assert len(_stored("wr2")) == 1


def test_duplicates_across_batches_and_repeated_import(client, monkeypatch):
    monkeypatch.setattr(import_logdata, "IMPORT_BATCH_ROWS", 2)
    rows = [_row(m, pv_power_w=1.0) for m in (0, 5, 10, 0, 15)]  # 0 doppelt, anderer Block

    assert import_rows("wr1", "WR 1", rows)[:3] == (4, 0, 1)
    assert import_rows("wr1", "WR 1", rows)[:3] == (0, 0, 5)
    assert len(_stored()) == 4


def test_does_not_load_unrelated_readings(client):
    """Der Import laedt nur Messwerte zu den Zeitpunkten der Logdatei, nicht
    die gesamte Historie des Geraets (das kostete rund 3 GB bei 1 Mio. Zeilen)."""
    for minutes in range(1, 31):
        _seed(-minutes, pv_power_w=1.0)
    _seed(0, pv_power_w=1.0)

    loaded: list[Reading] = []

    def on_load(target, _context):
        loaded.append(target)

    event.listen(Reading, "load", on_load)
    try:
        import_rows("wr1", "WR 1", [_row(0, pv_power_w=2.0), _row(5, pv_power_w=2.0)])
    finally:
        event.remove(Reading, "load", on_load)
    assert len(loaded) == 1


def test_reports_only_days_with_changes(client):
    _seed(0, pv_power_w=1.0)  # 1.5., unveraendert
    _seed(24 * 60, home_power_w=1.0)  # 2.5., pv wird befuellt

    result = import_rows(
        "wr1",
        "WR 1",
        [
            _row(0, pv_power_w=9.0),
            _row(24 * 60, pv_power_w=9.0),
            _row(72 * 60, pv_power_w=9.0),  # 4.5., neu
        ],
    )
    assert result.changed_days == {date(2026, 5, 2), date(2026, 5, 4)}


def test_reading_near_local_midnight_also_changes_the_neighbour_day(client):
    # 22:10 UTC = 00:10 Uhr Europe/Berlin am 2.5.
    result = import_rows("wr1", "WR 1", [_row(12 * 60 + 10, pv_power_w=1.0)])
    assert result.changed_days == {date(2026, 5, 1), date(2026, 5, 2)}
