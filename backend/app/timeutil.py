"""Hilfsfunktionen fuer Tagesgrenzen und Tagesbereiche."""
from __future__ import annotations

from datetime import date, datetime, timedelta, timezone
from typing import Iterable
from zoneinfo import ZoneInfo

from .config import settings


def local_midnight_utc(now: datetime | None = None) -> datetime:
    """Gibt die letzte lokale Mitternacht (gemaess TIMEZONE) als UTC-Zeitpunkt zurueck."""
    now = now or datetime.now(timezone.utc)
    tz = ZoneInfo(settings.timezone_name)
    local_now = now.astimezone(tz)
    local_midnight = local_now.replace(hour=0, minute=0, second=0, microsecond=0)
    return local_midnight.astimezone(timezone.utc)


def day_chunks(days: Iterable[date], max_days: int | None = None) -> list[tuple[date, date]]:
    """Fasst Tage zu zusammenhaengenden Bereichen [start, end_exclusive)
    zusammen, aufsteigend und je Bereich hoechstens `max_days` lang (None =
    unbegrenzt)."""
    chunks: list[tuple[date, date]] = []
    for day in sorted(set(days)):
        if chunks:
            start, end_exclusive = chunks[-1]
            if end_exclusive == day and (max_days is None or (day - start).days < max_days):
                chunks[-1] = (start, day + timedelta(days=1))
                continue
        chunks.append((day, day + timedelta(days=1)))
    return chunks
