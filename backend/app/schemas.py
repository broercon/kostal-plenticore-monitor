"""Pydantic-Schemas fuer die API-Antworten."""
from __future__ import annotations

from datetime import datetime

from pydantic import BaseModel, Field, field_validator


class DeviceOut(BaseModel):
    id: str
    name: str
    host: str


class ReadingOut(BaseModel):
    device_id: str
    device_name: str
    timestamp: datetime
    home_power_w: float | None = None
    grid_power_w: float | None = None
    feed_in_power_w: float | None = None
    grid_draw_power_w: float | None = None
    pv_power_w: float | None = None
    # Reine PV (ohne ggf. am PV3-String haengende Batterie), siehe
    # aggregation.pure_pv_power_w.
    pv_pure_power_w: float | None = None
    ac_power_w: float | None = None
    battery_power_w: float | None = None
    battery_soc_percent: float | None = None
    yield_day_kwh: float | None = None
    home_consumption_day_kwh: float | None = None
    energy_grid_day_kwh: float | None = None

    model_config = {"from_attributes": True}


class HistoryPoint(BaseModel):
    timestamp: datetime
    home_power_w: float | None = None
    feed_in_power_w: float | None = None
    grid_draw_power_w: float | None = None
    pv_power_w: float | None = None
    pv_pure_power_w: float | None = None
    battery_power_w: float | None = None


class SummaryOut(BaseModel):
    device_id: str
    device_name: str
    yield_day_kwh: float | None = None
    home_consumption_day_kwh: float | None = None
    energy_grid_day_kwh: float | None = None
    as_of: datetime | None = None


class DayProfilePoint(BaseModel):
    minute: int
    pv_power_w: float | None = None
    grid_draw_power_w: float | None = None
    home_from_solar_w: float | None = None
    home_from_battery_w: float | None = None
    # Vorzeichenbehaftete Batterieleistung (negativ = Laden, positiv =
    # Entladen) - wie im Leistungsverlauf, fuer den Tagesvergleich.
    battery_power_w: float | None = None


class DayProfileDay(BaseModel):
    date: str
    points: list[DayProfilePoint]


class DayProfileOut(BaseModel):
    bucket_minutes: int
    days: list[DayProfileDay]


class DailyTotalPoint(BaseModel):
    date: str
    kwh: float | None = None


class DailyTotalsOut(BaseModel):
    metric: str
    days: list[DailyTotalPoint]


class DailyHomeBreakdownDay(BaseModel):
    date: str
    pv_kwh: float | None = None
    battery_kwh: float | None = None
    grid_kwh: float | None = None
    # Anteil des Hausverbrauchs an diesem Tag, der aus PV/Speicher statt aus
    # dem Netz gedeckt wurde (siehe daily_summary._autarky_percent) - None,
    # wenn einer der drei Anteile fehlt oder der Hausverbrauch 0 war.
    autarky_percent: float | None = None


class DailyHomeBreakdownOut(BaseModel):
    days: list[DailyHomeBreakdownDay]


class HourlyDeviceInfo(BaseModel):
    device_id: str
    device_name: str


class YearlyComparisonYearOut(BaseModel):
    year: int
    # Feste Laenge (12 bei "month", 53 bei "week") mit None fuer Positionen
    # ohne Daten - siehe daily_summary.build_yearly_comparison().
    values: list[float | None]
    # Nur bei per_device=true: dieselben Positionen je Wechselrichter
    # (device_id -> Werte), siehe daily_summary.build_yearly_comparison().
    device_values: dict[str, list[float | None]] = {}


class AutarkyYearOut(YearlyComparisonYearOut):
    # Gleich lang wie `values`: Hausverbrauch (PV + Speicher + Netz) und
    # Netzbezug je Position in kWh (ungerundet) - None ohne Daten. Das
    # Frontend rundet fuer die Anzeige und zeigt die exakten Werte im Hover.
    consumption_kwh: list[float | None] = []
    grid_kwh: list[float | None] = []


class AutarkyYearlyComparisonOut(BaseModel):
    granularity: str  # "month" | "week"
    labels: list[str]
    years: list[AutarkyYearOut]


class YearlyComparisonOut(BaseModel):
    granularity: str  # "month" | "week"
    labels: list[str]
    years: list[YearlyComparisonYearOut]
    # Nur bei per_device=true gefuellt (Reihenfolge wie in der Konfiguration).
    devices: list[HourlyDeviceInfo] = []


class DailyPvPerDeviceDay(BaseModel):
    date: str  # "YYYY-MM-DD" (lokaler Kalendertag)
    values: dict[str, float | None]  # device_id -> PV-Ertrag in kWh


class DailyPvPerDeviceOut(BaseModel):
    devices: list[HourlyDeviceInfo]
    days: list[DailyPvPerDeviceDay]


class BatterySocDeviceInfo(BaseModel):
    device_id: str
    device_name: str


class BatterySocDayPoint(BaseModel):
    minute: int
    values: dict[str, float | None]  # device_id -> Ladezustand in Prozent


class BatterySocDayOut(BaseModel):
    date: str
    points: list[BatterySocDayPoint]


class BatterySocHistoryOut(BaseModel):
    devices: list[BatterySocDeviceInfo]
    days: list[BatterySocDayOut]


class ImportDeviceResult(BaseModel):
    device_id: str
    device_name: str
    range_begin: str
    range_end: str
    status: str | None = None  # "ok" | "timeout" | "error" | None (Lauf noch nicht beendet)
    message: str | None = None
    inserted: int | None = None
    updated: int | None = None
    skipped: int | None = None


class ImportStatusOut(BaseModel):
    running: bool
    last_started_at: datetime | None = None
    last_finished_at: datetime | None = None
    results: list[ImportDeviceResult] = []


class ImportTriggerOut(BaseModel):
    started: bool
    message: str


class HourlyBucket(BaseModel):
    bucket: str  # ISO-Zeitstempel (lokale Stundengrenze, ohne Zeitzonen-Suffix)
    values: dict[str, float | None]  # device_id -> kWh


class HourlyPerDeviceOut(BaseModel):
    metric: str
    devices: list[HourlyDeviceInfo]
    buckets: list[HourlyBucket]


class LoginIn(BaseModel):
    username: str
    password: str


class MeOut(BaseModel):
    id: int
    username: str
    role: str
    must_change_password: bool
    version: str


class ChangePasswordIn(BaseModel):
    current_password: str
    new_password: str = Field(min_length=12, max_length=256)


class ChangePasswordOut(BaseModel):
    success: bool
    message: str


class AdminUserOut(BaseModel):
    id: int
    username: str
    role: str
    must_change_password: bool


class AdminResetPasswordIn(BaseModel):
    # Leer lassen, um automatisch ein zufaelliges neues Passwort zu
    # generieren (wird in der Antwort zurueckgegeben).
    new_password: str | None = Field(default=None, min_length=12, max_length=256)


class AdminResetPasswordOut(BaseModel):
    username: str
    new_password: str
    message: str


class FeedInPeriod(BaseModel):
    key: str  # z.B. "today", "this_week", "last_month"
    from_date: str  # "YYYY-MM-DD" (inklusive)
    to_date: str  # "YYYY-MM-DD" (inklusive)
    kwh: float | None = None  # None = fuer keinen Tag des Zeitraums Daten vorhanden


class EnergyBalanceMonth(BaseModel):
    month: str  # "YYYY-MM"
    days: int  # Tage mit mindestens einem Messwert
    days_in_month: int
    pv_kwh: float | None = None  # Erzeugung (reine PV)
    feed_in_kwh: float | None = None
    battery_charge_kwh: float | None = None
    battery_discharge_kwh: float | None = None
    # Hausverbrauch nach Quelle (wie Tagesverbrauch-Diagramm)
    home_pv_kwh: float | None = None
    home_battery_kwh: float | None = None
    home_grid_kwh: float | None = None
    # Grundlage fuer den Autarkiegrad (wie Autarkie-Ansicht, nur Tage mit
    # echter Netzmessung)
    autarky_home_kwh: float | None = None
    autarky_grid_kwh: float | None = None


class EnergyBalanceOut(BaseModel):
    today: str  # "YYYY-MM-DD", lokales Datum der Anlage
    months: list[EnergyBalanceMonth]


class FeedInSummaryOut(BaseModel):
    periods: list[FeedInPeriod]


class PvYieldSummaryOut(BaseModel):
    periods: list[FeedInPeriod]


class BatterySummaryOut(BaseModel):
    """Speicherbilanz je Zeitraum: geladene und entnommene Energie getrennt.

    Beide Listen nutzen dieselben Zeitraum-Keys wie Einspeisung/PV-Ertrag
    (siehe FeedInPeriod), damit sie sich im Dashboard direkt nebeneinander
    stellen lassen."""

    charge_periods: list[FeedInPeriod]
    discharge_periods: list[FeedInPeriod]


class DailyReportStatusOut(BaseModel):
    enabled: bool
    scheduled_time: str  # "HH:MM"
    recipients: list[str]
    last_sent_at: datetime | None = None
    last_status: str | None = None  # "ok" | "error" | None (noch nie gelaufen)
    last_message: str | None = None


class DailyReportTriggerOut(BaseModel):
    started: bool
    message: str


class DailyReportConfigOut(BaseModel):
    enabled: bool
    report_time: str  # "HH:MM"
    recipients: list[str]
    mail_service_url: str
    # Der API-Key selbst wird nie ans Frontend zurückgegeben (siehe
    # daily_report_config.update_config) - nur, ob überhaupt einer
    # hinterlegt ist.
    mail_service_api_key_set: bool
    mail_service_from_name: str


class DailyReportConfigIn(BaseModel):
    enabled: bool
    report_time: str
    recipients: list[str] = []
    mail_service_url: str = ""
    # None oder leer = vorhandenen API-Key beibehalten (siehe
    # daily_report_config.update_config).
    mail_service_api_key: str | None = None
    mail_service_from_name: str = ""

    @field_validator("report_time")
    @classmethod
    def _valid_time_format(cls, v: str) -> str:
        parts = v.split(":")
        if len(parts) != 2:
            raise ValueError("Uhrzeit muss im Format HH:MM sein")
        try:
            hour, minute = int(parts[0]), int(parts[1])
        except ValueError as exc:
            raise ValueError("Uhrzeit muss im Format HH:MM sein") from exc
        if not (0 <= hour <= 23 and 0 <= minute <= 59):
            raise ValueError("Uhrzeit muss zwischen 00:00 und 23:59 liegen")
        return v

    @field_validator("recipients")
    @classmethod
    def _clean_recipients(cls, v: list[str]) -> list[str]:
        cleaned = [addr.strip() for addr in v if addr.strip()]
        for addr in cleaned:
            if "@" not in addr:
                raise ValueError(f"Keine gültige E-Mail-Adresse: {addr!r}")
        return cleaned


class ForecastConfigIn(BaseModel):
    enabled: bool = False
    latitude: float | None = None
    longitude: float | None = None

    @field_validator("latitude")
    @classmethod
    def _valid_latitude(cls, value: float | None) -> float | None:
        if value is not None and not -90 <= value <= 90:
            raise ValueError("Breitengrad muss zwischen -90 und 90 liegen")
        return value

    @field_validator("longitude")
    @classmethod
    def _valid_longitude(cls, value: float | None) -> float | None:
        if value is not None and not -180 <= value <= 180:
            raise ValueError("Laengengrad muss zwischen -180 und 180 liegen")
        return value

class ForecastConfigOut(BaseModel):
    enabled: bool
    latitude: float | None = None
    longitude: float | None = None
    source: str


class ForecastHourDeviceOut(BaseModel):
    device_id: str
    device_name: str
    expected_kw: float
    low_kw: float
    high_kw: float


class ForecastHourOut(BaseModel):
    timestamp: datetime
    local_date: str
    # Stunden-Bucket in Anlagen-Lokalzeit, exakt im selben Format wie die
    # Bucket-Schluessel von aggregation.hourly_kwh_per_device
    # ("YYYY-MM-DDTHH:00:00") - damit sich Prognose- und Ist-Werte im
    # Frontend ueber einen simplen String-Vergleich einander zuordnen
    # lassen, ohne die Zeitzonen-Umrechnung nochmal (fehleranfaellig) im
    # Browser nachzubauen (siehe local_date-Kommentar oben).
    local_hour: str
    expected_kw: float
    low_kw: float
    high_kw: float
    devices: list[ForecastHourDeviceOut] = []


class ForecastDeviceDayOut(BaseModel):
    device_id: str
    device_name: str
    expected_kwh: float
    low_kwh: float
    high_kwh: float
    production_start: datetime | None = None
    production_end: datetime | None = None
    peak_at: datetime | None = None
    peak_kw: float = 0.0


class ForecastModelOut(BaseModel):
    device_id: str
    device_name: str
    method: str
    # "ist" oder "vorhersage", siehe energy_forecast.choose_training()
    weather_basis: str = "ist"
    validation_samples: int
    validation_error_percent: float | None = None


class ForecastDayOut(BaseModel):
    date: str
    expected_kwh: float
    low_kwh: float
    high_kwh: float
    production_start: datetime | None = None
    production_end: datetime | None = None
    peak_at: datetime | None = None
    peak_kw: float
    devices: list[ForecastDeviceDayOut]


class EnergyForecastOut(BaseModel):
    available: bool
    message: str
    generated_at: datetime
    training_start: datetime | None = None
    training_end: datetime | None = None
    training_samples: int
    weather_source: str
    models: list[ForecastModelOut] = []
    days: list[ForecastDayOut]
    hours: list[ForecastHourOut]
    # Lokale Uhrzeit (HH:MM, siehe config.FORECAST_FREEZE_TIME), ab der die
    # Prognose fuer den jeweiligen Folgetag als endgueltig gilt (siehe
    # forecast_evaluation._freeze_cutoff_utc) - dem Frontend fuer den
    # Hinweistext in der "Morgen"-Ansicht mitgegeben, statt die Uhrzeit dort
    # hart zu codieren. Default deckt Alt-Fixtures/Tests ohne dieses Feld ab.
    freeze_time: str = "22:00"


class ForecastAccuracyDeviceOut(BaseModel):
    device_id: str
    device_name: str
    expected_kwh: float
    actual_kwh: float
    difference_kwh: float
    difference_percent: float | None = None
    accuracy_percent: float | None = None
    matched_hours: int


class ForecastAccuracyDayOut(BaseModel):
    date: str
    expected_kwh: float
    actual_kwh: float
    difference_kwh: float
    difference_percent: float | None = None
    accuracy_percent: float | None = None
    matched_hours: int
    devices: list[ForecastAccuracyDeviceOut]


class ForecastYesterdayHourDeviceOut(BaseModel):
    device_id: str
    device_name: str
    expected_kw: float
    low_kw: float
    high_kw: float
    actual_kw: float | None = None


class ForecastYesterdayHourOut(BaseModel):
    timestamp: datetime
    local_hour: str
    expected_kw: float
    low_kw: float
    high_kw: float
    actual_kw: float | None = None
    devices: list[ForecastYesterdayHourDeviceOut] = []


class ForecastYesterdayOut(BaseModel):
    available: bool
    message: str
    date: str | None = None
    hours: list[ForecastYesterdayHourOut]


class ForecastAccuracyOut(BaseModel):
    available: bool
    message: str
    overall_accuracy_percent: float | None = None
    days: list[ForecastAccuracyDayOut]
    # Derselbe Vergleich fuer die bereits vergangenen Stunden des LAUFENDEN
    # Tages, getrennt von den abgeschlossenen Tagen in "days" gehalten (kein
    # vollstaendiger Tag, daher nicht direkt vergleichbar) - siehe
    # forecast_evaluation.get_forecast_accuracy fuer die Begruendung. None,
    # solange fuer heute noch keine passenden Messwerte vorliegen.
    today_so_far: ForecastAccuracyDayOut | None = None


class BatterySizingConfigIn(BaseModel):
    """Rahmendaten der Speicher-Erweiterung. Leere optionale Felder heissen
    "aus den Messdaten ableiten" (bzw. bei Preisen/Kosten: keine finanzielle
    Bewertung), siehe battery_sizing.calibrate."""

    nominal_capacity_kwh: float = Field(default=11.04, gt=0, le=100)
    module_capacity_kwh: float = Field(default=2.76, gt=0, le=50)
    usable_capacity_kwh: float | None = Field(default=None, gt=0, le=100)
    min_soc_percent: float | None = Field(default=None, ge=0, lt=100)
    max_charge_w: float | None = Field(default=None, gt=0, le=50000)
    max_discharge_w: float | None = Field(default=None, gt=0, le=50000)
    inverter_battery_limit_w: float | None = Field(default=None, gt=0, le=50000)
    eta_charge: float | None = Field(default=None, gt=0.5, le=1)
    eta_discharge: float | None = Field(default=None, gt=0.5, le=1)
    standby_w: float | None = Field(default=None, ge=0, le=500)
    feed_in_limit_w: float | None = Field(default=None, gt=0, le=100000)
    cost_plus_one_eur: float | None = Field(default=None, ge=0)
    cost_plus_two_eur: float | None = Field(default=None, ge=0)
    price_ct_per_kwh: float | None = Field(default=None, ge=0, le=500)
    feed_in_ct_per_kwh: float | None = Field(default=None, ge=0, le=500)


class BatterySizingConfigOut(BatterySizingConfigIn):
    source: str


class BatterySizingVariantOut(BaseModel):
    key: str
    modules: int
    extra_modules: int
    nominal_kwh: float


class BatterySizingCalibrationOut(BaseModel):
    capacity_kwh: float
    state_of_health_percent: float
    min_soc_percent: float
    max_charge_w: float
    max_discharge_w: float
    eta_charge: float
    eta_discharge: float
    standby_w: float
    # Kenngroesse -> "config" | "measured" | "default"
    sources: dict[str, str]
    regression_windows: int


class BatterySizingCoverageOut(BaseModel):
    first_day: str | None = None
    last_day: str | None = None
    days: int
    complete_days: int
    missing_months: list[str]
    full_year: bool


class BatterySizingCurtailmentOut(BaseModel):
    limit_w: float | None = None
    limit_source: str | None = None
    hours_at_limit: float
    days_at_limit: int
    max_feed_in_w: float | None = None
    suspected: bool


class BatterySizingValidationOut(BaseModel):
    soc_points: int
    soc_mean_error: float | None = None
    soc_rmse: float | None = None
    grid_days: int
    grid_measured_kwh: float | None = None
    grid_simulated_kwh: float | None = None
    grid_deviation_percent: float | None = None
    grid_deviation_kwh: float | None = None
    grid_deviation_kwh_per_day: float | None = None


class BatterySizingBucketOut(BaseModel):
    """Summen ueber einen Zeitraum. Listen haben je einen Eintrag fuer
    +1 und +2 Module (in dieser Reihenfolge)."""

    days: int
    complete_days: int
    base_grid_kwh: float
    # Tage, an denen gemessen mehr als grid_day_threshold_kwh aus dem Netz
    # bezogen wurde - unabhaengig davon, ob ein groesserer Speicher half.
    grid_days_over_threshold: int
    avoided_kwh: list[float]
    feed_in_reduction_kwh: list[float]
    # Je Variante: Kategorie (unused/partial/full/multi) -> Anzahl Tage
    usage: list[dict[str, int]]


class BatterySizingMonthOut(BatterySizingBucketOut):
    month: str  # "YYYY-MM"


class BatterySizingDayOut(BaseModel):
    date: str
    complete: bool
    base_grid_kwh: float
    measured_grid_kwh: float | None = None
    avoided_kwh: list[float]
    usage_ratio: list[float]
    usage: list[str]


class BatterySizingFinancialVariantOut(BaseModel):
    cost_eur: float | None = None
    savings_eur: float
    payback_years: float | None = None


class BatterySizingFinancialOut(BaseModel):
    price_ct_per_kwh: float
    feed_in_ct_per_kwh: float
    full_year: bool
    variants: list[BatterySizingFinancialVariantOut]


class BatterySizingOut(BaseModel):
    variants: list[BatterySizingVariantOut]
    calibration: BatterySizingCalibrationOut
    coverage: BatterySizingCoverageOut
    curtailment: BatterySizingCurtailmentOut
    validation: BatterySizingValidationOut | None = None
    financial: BatterySizingFinancialOut | None = None
    total: BatterySizingBucketOut
    last_365_days: BatterySizingBucketOut
    months: list[BatterySizingMonthOut]
    daily: list[BatterySizingDayOut]
    extra_usable_kwh: list[float]
    grid_charge_kwh: float
    grid_charge_days: int
    grid_day_threshold_kwh: float
    assumptions: list[str]
