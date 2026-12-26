const state = {
  currentUser: null, // {id, username, role, must_change_password}, gesetzt in checkAuth()
  devices: [],
  selectedDeviceId: "", // "" bedeutet: alle Geraete summiert
  hours: 24,
  chart: null,
  chartMode: null, // "day" (feste 00:00-24:00 Achse) | "range" (rollierend, Datumslabels)
  dayCompare: {
    metric: "pv", // "pv" | "solar_battery" | "grid"
    // Standard bewusst auf 1 Tag (nicht mehrere ueberlagerte Tage) - passend
    // zu den anderen Zeitraum-Diagrammen (Leistungsverlauf: 24 Std,
    // Wechselrichter-Vergleich: 1 Tag), damit die Seite beim Start ueberall
    // zunaechst nur den aktuellsten Tag zeigt. Weitere Tage bleiben ueber
    // die Buttons oben weiterhin waehlbar.
    days: 1,
    chart: null,
  },
  dailyTotals: {
    days: 30,
    chart: null,
  },
  pvDaily: {
    // Erzeugung je Tag (Auswertungen-Tab): 1 Tag (heute), 7, 14, 30 oder 60 Tage.
    days: 1,
    chart: null,
  },
  yearCompare: {
    granularity: "month", // "month" | "week"
    // "total": eine Kurve je Jahr (Summe aller Wechselrichter);
    // "device": je Jahr eine gestapelte Saeule mit den Wechselrichtern als
    // Farbvarianten - nur bei mehreren Wechselrichtern waehlbar.
    mode: "total",
    chartType: null, // Typ des aktuellen Charts ("line" | "bar"), siehe refreshYearCompareChart
    // Standard 3 Jahre - genug fuer einen aussagekraeftigen Vergleich, ohne
    // dass die Legende bei kurzer Historie leer bleibt. Ueber die Buttons
    // weiterhin auf 1/2/5 Jahre umstellbar (Maximum 5, siehe Backend-Limit
    // und DAY_COLORS-Palette).
    years: 3,
    chart: null,
  },
  batterySoc: {
    // Wie Tagesvergleich: mehrere ganze Tage auf einer festen 00:00-24:00-
    // Achse uebereinandergelegt (statt einer fortlaufenden Linie), damit
    // sich einzelne Tage direkt vergleichen lassen. Standard 1 Tag, ueber
    // die Buttons zusaetzlich 2/3/7/14 Tage waehlbar.
    days: 1,
    chart: null,
  },
  autarky: {
    // Wie Jahresvergleich: mehrere Jahre Autarkiegrad je Monat (oder
    // Kalenderwoche) auf einer festen Jan-Dez- bzw. KW1-53-Achse
    // uebereinandergelegt, statt einer einzigen durchgehenden Linie ueber
    // die gesamte Historie. Standard 3 Jahre, ueber die Buttons zusaetzlich
    // 1/2/5 Jahre waehlbar (Maximum 5, siehe Backend-Limit und
    // DAY_COLORS-Palette).
    granularity: "month", // "month" | "week"
    years: 3,
    chart: null,
  },
  hourlyCompare: {
    days: 1,
    chart: null,
  },
  // Speicher-Erweiterung (Auswertungen-Tab): letzte Antwort des Backends
  // und das Monatsdiagramm.
  batterySizing: {
    data: null,
    chart: null,
    axis: [],
    byMonth: {},
    // Aufgeklappte Monate der Monatstabelle ("YYYY-MM") - bleiben bei
    // automatischer Aktualisierung erhalten.
    expanded: new Set(),
  },
  // Energiebilanz (Auswertungen-Tab): Monatswerte vom Backend, gewaehlte
  // Granularitaet und Zeitraum ("YYYY" bzw. "YYYY-MM", null = neuester).
  energyBalance: {
    data: null,
    granularity: "year", // "year" | "month"
    period: null,
  },
  forecastChart: null,
  forecastAccuracyChart: null,
  forecastHoursTodayChart: null,
  forecastYesterdayChart: null,
  forecastTomorrowChart: null,
  // Welche Ansichts-Tabs (siehe setupViewTabs) schon mindestens einmal
  // geladen wurden - nur fuer diese laeuft ein periodisches Auto-Refresh und
  // nur diese werden bei einem Wechselrichter-Wechsel neu geladen. Ein noch
  // nie besuchter Tab laedt seine Daten erst beim ersten Oeffnen.
  tabsLoaded: new Set(),
  // Aktuell gewaehlte Unteransicht je Ansichts-Tab (siehe setupViewTabs) -
  // ersetzt die frueheren separaten <select>-Elemente pro Tab. Die
  // Vorgabewerte entsprechen den ehemals zuerst ausgewaehlten Optionen.
  subView: {
    trend: "power",
    evaluation: "pvdaily",
    forecast: "days",
  },
};

// Maximale Tage, bei denen die Solar/Batterie-Aufteilung (2 Kurven pro Tag)
// noch lesbar bleibt. Bei mehr Tagen wuerde die Legende zu unuebersichtlich.
const SOLAR_BATTERY_MAX_DAYS = 7;

const el = (id) => document.getElementById(id);

function fmtWatt(value) {
  if (value === null || value === undefined) return "–";
  if (Math.abs(value) >= 1000) return (value / 1000).toFixed(2) + " kW";
  return Math.round(value) + " W";
}

function fmtKwh(value) {
  if (value === null || value === undefined) return "–";
  return value.toFixed(1) + " kWh";
}

function fmtPercent(value) {
  if (value === null || value === undefined) return "–";
  return Math.round(value) + " %";
}

// Reine PV-Erzeugung in Watt (ohne die ggf. am PV3-String haengende
// Batterie). Wird vom Backend je Geraet berechnet (pv_pure_power_w, siehe
// aggregation.pure_pv_power_w) - dort ist bekannt, ob ein PV3-Wert existiert,
// der in Summen und Zeitreihen nicht mehr vorliegt. Passt zur
// serverseitigen PV-Ertrag-Berechnung (integrate_pure_pv_kwh).
function purePvWatt(r) {
  return r.pv_pure_power_w === undefined ? null : r.pv_pure_power_w;
}

// Deckungsgleich mit aggregation.MAX_INTEGRATION_GAP_HOURS im Backend: ein
// Intervall zwischen zwei Messpunkten, das laenger als 30 Minuten
// auseinanderliegt (z.B. Poller-Ausfall), wird bei der Kumulation NICHT
// interpoliert, sondern uebersprungen (traegt 0 bei) - siehe dortige
// Begruendung (sonst wuerde eine Datenluecke die Tagessumme verfaelschen).
const MAX_INTEGRATION_GAP_HOURS = 0.5;

// Bildet aus einer Momentanleistungs-Zeitreihe (Watt, wie sie
// /api/readings/history liefert) eine LAUFENDE kumulierte Energiemenge
// (kWh) je Zeitpunkt - per Trapezregel, spiegelbildlich zu
// aggregation.integrate_kwh() im Backend (das nur eine EINZELNE Summe ueber
// einen ganzen Zeitraum liefert, keinen laufenden Verlauf). Fuer die
// Einspeisungskurve im Tagesmodus des Leistungsverlaufs (refreshChart()):
// so zeigt der Diagrammwert um z.B. 13:30 Uhr, wie viel seit Mitternacht
// bereits insgesamt eingespeist wurde, statt nur die Momentanleistung.
//
// Liefert genau einen Ausgabepunkt PRO Eingabepunkt (gleiche Laenge/
// Reihenfolge wie die anderen, nicht kumulierten Kurven im selben
// Diagramm) - waehrend einer Datenluecke (Feld null/undefined oder zu
// grosser Zeitabstand) bleibt die Summe einfach auf dem letzten Stand
// stehen, statt Punkte auszulassen (das haette bei der "index"-Tooltip-
// Zuordnung ueber mehrere Kurven hinweg zu Verwerfungen fuehren koennen).
function cumulativeKwhSeries(points, field, xFor) {
  let energyWh = 0;
  let prevValid = null; // { t: Millisekunden, v: Watt }
  return points.map((p) => {
    const t = new Date(p.timestamp).getTime();
    const v = p[field];
    if (v !== null && v !== undefined) {
      if (prevValid !== null) {
        const dtHours = (t - prevValid.t) / 3600000;
        if (dtHours > 0 && dtHours <= MAX_INTEGRATION_GAP_HOURS) {
          energyWh += ((prevValid.v + v) / 2) * dtHours;
        }
      }
      prevValid = { t, v };
    }
    return { x: xFor(p), y: energyWh / 1000 };
  });
}

async function fetchJson(url, options) {
  const res = await fetch(url, options);
  if (res.status === 401) {
    // Sitzung nicht (mehr) gueltig - z.B. nach Ablauf, Logout in einem
    // anderen Tab, oder Container-Neustart mit geleerter Session-Tabelle -
    // zurueck zur Login-Seite statt kryptischer Fehlermeldungen im Dashboard.
    window.location.href = "login.html";
    // Nie aufloesende Promise, damit nachfolgender Code (der die Antwort
    // verarbeiten wuerde) nicht mehr ausgefuehrt wird, waehrend der Browser
    // zur Login-Seite navigiert.
    return new Promise(() => {});
  }
  if (!res.ok) throw new Error(`Request an ${url} fehlgeschlagen: ${res.status}`);
  return res.json();
}

// --- Anmeldung: Nutzerinfo pruefen, Topbar fuellen, Logout/Passwort-Aenderung
// und (fuer Admins) Benutzerverwaltung einrichten. ---

async function checkAuth() {
  const res = await fetch("/api/auth/me");
  if (!res.ok) {
    window.location.href = "login.html";
    return new Promise(() => {}); // init() haelt hier an, s.o.
  }
  state.currentUser = await res.json();

  const roleLabel = state.currentUser.role === "admin" ? "Admin" : "Betreiber";
  el("user-info").textContent = `${state.currentUser.username} (${roleLabel})`;
  el("app-version").textContent = `Version ${state.currentUser.version}`;

  if (state.currentUser.role === "admin") {
    el("admin-area-btn").classList.remove("hidden");
  }

  if (state.currentUser.must_change_password) {
    // Der Server sperrt alle Daten-Endpunkte (403), solange das Passwort nicht
    // geaendert ist - das Dashboard gar nicht erst laden, sondern nur den
    // (nicht schliessbaren) Passwort-Dialog zeigen. "Abbrechen" wird zu
    // "Abmelden".
    state.passwordChangeForced = true;
    setupChangePassword();
    setupLogout();
    el("cp-cancel").textContent = "Abmelden";
    el("cp-cancel").addEventListener("click", () => el("logout-btn").click());
    openChangePasswordModal(
      "Bitte vergeben Sie jetzt ein eigenes Passwort (aktuell ist noch das " +
        "initiale/zurückgesetzte Passwort aktiv)."
    );
    return new Promise(() => {}); // init() haelt hier an, s.o.
  }
}

function openChangePasswordModal(hintText) {
  el("cp-error").textContent = hintText || "";
  el("cp-current").value = "";
  el("cp-new").value = "";
  el("change-password-overlay").classList.remove("hidden");
  el("cp-current").focus();
}

function closeChangePasswordModal() {
  if (state.passwordChangeForced) return;
  el("change-password-overlay").classList.add("hidden");
}

function setupChangePassword() {
  el("change-password-btn").addEventListener("click", () => openChangePasswordModal());
  el("cp-cancel").addEventListener("click", closeChangePasswordModal);

  el("change-password-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const errorEl = el("cp-error");
    const submitBtn = el("cp-submit");
    errorEl.textContent = "";
    submitBtn.disabled = true;
    try {
      const res = await fetch("/api/auth/change-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          current_password: el("cp-current").value,
          new_password: el("cp-new").value,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        errorEl.textContent = data.detail || "Passwort konnte nicht geändert werden.";
        return;
      }
      // Der Server invalidiert nach einem Passwortwechsel bewusst alle
      // bisherigen Sessions. Direkt zur erneuten Anmeldung wechseln.
      window.location.href = "login.html";
      return;
    } catch (err) {
      console.error(err);
      errorEl.textContent = "Verbindung zum Server fehlgeschlagen.";
    } finally {
      submitBtn.disabled = false;
    }
  });
}

function setupLogout() {
  el("logout-btn").addEventListener("click", async () => {
    try {
      await fetch("/api/auth/logout", { method: "POST" });
    } catch (err) {
      console.error(err);
    }
    window.location.href = "login.html";
  });
}

// --- Admin-Panel: Liste aller Nutzer, Passwort-Reset ---

async function loadAdminUserTable() {
  const users = await fetchJson("/api/admin/users");
  const tbody = el("admin-user-table-body");
  tbody.innerHTML = "";
  for (const user of users) {
    const tr = document.createElement("tr");

    const nameTd = document.createElement("td");
    nameTd.textContent = user.username;
    tr.appendChild(nameTd);

    const roleTd = document.createElement("td");
    roleTd.textContent = user.role === "admin" ? "Admin" : "Betreiber";
    tr.appendChild(roleTd);

    const actionTd = document.createElement("td");
    const resetBtn = document.createElement("button");
    resetBtn.type = "button";
    resetBtn.textContent = "Passwort zurücksetzen";
    resetBtn.addEventListener("click", async () => {
      if (!confirm(`Neues zufälliges Passwort für "${user.username}" setzen?`)) return;
      resetBtn.disabled = true;
      try {
        const res = await fetch(`/api/admin/users/${user.id}/reset-password`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({}),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          el("admin-reset-result").textContent = data.detail || "Fehler beim Zurücksetzen.";
          return;
        }
        el("admin-reset-result").textContent =
          `Neues Passwort für ${data.username}: ${data.new_password} ` +
          `(bitte notieren und weitergeben – wird nicht erneut angezeigt).`;
      } catch (err) {
        console.error(err);
        el("admin-reset-result").textContent = "Verbindung zum Server fehlgeschlagen.";
      } finally {
        resetBtn.disabled = false;
      }
    });
    actionTd.appendChild(resetBtn);
    tr.appendChild(actionTd);

    tbody.appendChild(tr);
  }
}

// --- Mail-Report-Panel: komplette Konfiguration des taeglichen
// Zusammenfassungs-Reports (aktiv/inaktiv, Uhrzeit, Empfaenger,
// Mail-Service-URL/API-Key/Absendername) - siehe README "Taeglicher
// Mail-Report". Nur fuer Rolle admin sichtbar (Button bleibt sonst
// versteckt), zusaetzlich serverseitig ueber /api/admin/daily-report/...
// abgesichert. ---

function fmtDailyReportStatus(status) {
  const parts = [];
  if (status.enabled) {
    parts.push(`Aktiv, taeglich ${status.scheduled_time} Uhr an ${status.recipients.join(", ") || "(keine Empfänger)"}`);
  } else {
    parts.push("Deaktiviert oder unvollständig konfiguriert");
  }
  if (status.last_sent_at) {
    const when = fmtDateTime(status.last_sent_at);
    const outcome = status.last_status === "ok" ? "erfolgreich" : "fehlgeschlagen";
    parts.push(`Letzter Versand: ${when} (${outcome})`);
    if (status.last_status !== "ok" && status.last_message) {
      parts.push(status.last_message);
    }
  } else {
    parts.push("Noch nie verschickt.");
  }
  return parts.join(" · ");
}

async function refreshDailyReportStatusText() {
  const status = await fetchJson("/api/admin/daily-report/status");
  el("dr-status-text").textContent = fmtDailyReportStatus(status);
}

async function loadDailyReportConfigIntoForm() {
  const cfg = await fetchJson("/api/admin/daily-report/config");
  el("dr-enabled").checked = cfg.enabled;
  el("dr-time").value = cfg.report_time;
  el("dr-recipients").value = cfg.recipients.join(", ");
  el("dr-url").value = cfg.mail_service_url;
  el("dr-from-name").value = cfg.mail_service_from_name;
  el("dr-api-key").value = "";
  el("dr-api-key-hint").textContent = cfg.mail_service_api_key_set
    ? "Ein API-Key ist hinterlegt. Leer lassen, um ihn unverändert zu übernehmen – nur ausfüllen, um ihn zu ersetzen."
    : "Noch kein API-Key hinterlegt.";
}

function parseRecipients(raw) {
  return raw
    .split(",")
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
}

async function extractErrorMessage(res) {
  const data = await res.json().catch(() => ({}));
  if (typeof data.detail === "string") return data.detail;
  if (Array.isArray(data.detail)) {
    // FastAPI/Pydantic-Validierungsfehler (422): Liste von {loc, msg, ...}.
    return data.detail.map((d) => d.msg).join("; ");
  }
  return "Speichern fehlgeschlagen.";
}

function optionalNumber(value) {
  const trimmed = String(value ?? "").trim();
  if (trimmed === "") return null;
  const number = Number(trimmed);
  return Number.isFinite(number) ? number : null;
}

// Formularfeld -> Konfigurationsfeld der Speicher-Erweiterung. Wirkungsgrade
// werden im Formular in Prozent gezeigt, im Backend als Anteil gespeichert.
const BATTERY_SIZING_FORM_FIELDS = [
  ["bsz-nominal", "nominal_capacity_kwh", 1],
  ["bsz-module", "module_capacity_kwh", 1],
  ["bsz-usable", "usable_capacity_kwh", 1],
  ["bsz-min-soc", "min_soc_percent", 1],
  ["bsz-max-charge", "max_charge_w", 1],
  ["bsz-max-discharge", "max_discharge_w", 1],
  ["bsz-inverter-limit", "inverter_battery_limit_w", 1],
  ["bsz-feed-in-limit", "feed_in_limit_w", 1],
  ["bsz-eta-charge", "eta_charge", 100],
  ["bsz-eta-discharge", "eta_discharge", 100],
  ["bsz-standby", "standby_w", 1],
  ["bsz-cost-1", "cost_plus_one_eur", 1],
  ["bsz-cost-2", "cost_plus_two_eur", 1],
  ["bsz-price", "price_ct_per_kwh", 1],
  ["bsz-feed-in", "feed_in_ct_per_kwh", 1],
];

async function loadBatterySizingConfigIntoForm() {
  const cfg = await fetchJson("/api/admin/battery-sizing/config");
  for (const [id, key, scale] of BATTERY_SIZING_FORM_FIELDS) {
    const value = cfg[key];
    el(id).value = value === null || value === undefined ? "" : String(Math.round(value * scale * 1000) / 1000);
  }
}

function batterySizingFormPayload() {
  const payload = {};
  for (const [id, key, scale] of BATTERY_SIZING_FORM_FIELDS) {
    const value = optionalNumber(el(id).value);
    payload[key] = value === null ? null : value / scale;
  }
  return payload;
}

async function loadForecastConfigIntoForm() {
  const cfg = await fetchJson("/api/admin/forecast/config");
  el("fc-enabled").checked = cfg.enabled;
  el("fc-latitude").value = cfg.latitude ?? "";
  el("fc-longitude").value = cfg.longitude ?? "";
  el("fc-source-hint").textContent = cfg.source === "database"
    ? "Quelle: im Admin-Bereich gespeicherte Datenbankkonfiguration."
    : "Quelle: Startwerte aus inverters.json. Beim Speichern übernimmt die Datenbank.";
}

function fmtForecastTime(value) {
  if (!value) return "–";
  return new Date(value).toLocaleTimeString("de-DE", {
    hour: "2-digit",
    minute: "2-digit",
  });
}

// Voller, gut lesbarer Datums-Text ("Donnerstag, 13. August 2026") statt
// des rohen "YYYY-MM-DD"-Strings vom Backend - fuer Statuszeilen, die sich
// auf einen einzelnen, konkreten Tag beziehen (z.B. "Prognose gestern").
function fmtFullDate(dateStr) {
  if (!dateStr) return "";
  return new Date(`${dateStr}T12:00:00`).toLocaleDateString("de-DE", {
    weekday: "long",
    day: "2-digit",
    month: "long",
    year: "numeric",
  });
}

// Prueft, ob die Einfriergrenze fuer die morgige Prognose (siehe Backend:
// config.FORECAST_FREEZE_TIME, im Regelfall 22:00 lokal - vom Server als
// EnergyForecastOut.freeze_time mitgeliefert, siehe refreshForecast()) schon
// erreicht ist. "now" als Parameter (statt direkt new Date() zu verwenden),
// damit sich beide Faelle (vor/nach der Grenze) in Tests ohne globales
// Datums-Mocking pruefen lassen.
function isForecastFrozen(freezeTime, now = new Date()) {
  const [freezeHour, freezeMinute] = freezeTime.split(":").map(Number);
  const cutoff = new Date(now);
  cutoff.setHours(freezeHour, freezeMinute, 0, 0);
  return now.getTime() >= cutoff.getTime();
}

// Zeichnet fuer den "Prognose"-Datensatz (Floating Bar von low_kw bis
// high_kw, siehe refreshForecast()/refreshForecastYesterday()) zusaetzlich
// einen kurzen, deutlich sichtbaren Strich auf Hoehe des Erwartungswerts
// (dataset.expectedData) direkt IN den Balken ein - der Spannbereich allein
// zeigt sonst nicht, wo innerhalb der Spanne der eigentliche Prognosewert
// lag; im Tooltip war das zwar schon zu sehen, aber eben erst beim Hovern.
// Wird ueber die Balken-Geometrie (BarElement: x = Mitte, width = volle
// Breite) gezeichnet, damit der Strich exakt im richtigen Balken sitzt,
// unabhaengig von der Anzahl gleichzeitig gruppierter Balken.
const forecastExpectedMarkerPlugin = {
  id: "forecastExpectedMarker",
  afterDatasetsDraw(chart) {
    const datasetIndex = chart.data.datasets.findIndex(
      (dataset) => dataset.label === "Prognose"
    );
    if (datasetIndex === -1) return;
    const meta = chart.getDatasetMeta(datasetIndex);
    if (meta.hidden) return;
    const dataset = chart.data.datasets[datasetIndex];
    const yScale = chart.scales[meta.yAxisID];
    const ctx = chart.ctx;
    ctx.save();
    ctx.strokeStyle = "#0f172a";
    ctx.lineWidth = 2;
    meta.data.forEach((bar, index) => {
      const expected = dataset.expectedData?.[index];
      if (expected === null || expected === undefined) return;
      if (!bar || !Number.isFinite(bar.x) || !Number.isFinite(bar.width)) return;
      const y = yScale.getPixelForValue(expected);
      const halfWidth = bar.width / 2;
      ctx.beginPath();
      ctx.moveTo(bar.x - halfWidth, y);
      ctx.lineTo(bar.x + halfWidth, y);
      ctx.stroke();
    });
    ctx.restore();
  },
};

// Baut je Stunde EIN Dataset PRO WECHSELRICHTER (gestapelt ueber "stack"),
// statt nur eines kombinierten Gesamtwerts - fuer den "Alle"-Modus der
// Prognose-Balkendiagramme (Heute/Morgen/Gestern), analog zur Aufschlues-
// selung im Wechselrichter-Vergleich (siehe refreshHourlyCompareChart()).
// So zeigt der Balken einer Stunde nicht mehr nur die Summe, sondern auch,
// welcher Wechselrichter wie viel dazu beigetragen hat.
//
// getActual(hour, deviceId) liefert den Ist-Wert je Geraet und Stunde -
// bei "Morgen" gibt es das naturgemaess noch nicht (Tag liegt in der
// Zukunft), dort einfach `null` uebergeben, dann entsteht gar kein
// "Tatsaechlich"-Stapel.
function buildForecastDeviceDatasets(hours, getActual) {
  const deviceNames = new Map();
  for (const hour of hours) {
    for (const device of hour.devices || []) {
      if (!deviceNames.has(device.device_id)) {
        deviceNames.set(device.device_id, device.device_name || device.device_id);
      }
    }
  }
  const devices = [...deviceNames.entries()];

  const datasets = devices.map(([deviceId, deviceName], i) => ({
    label: `Prognose ${deviceName}`,
    data: hours.map(
      (hour) => hour.devices?.find((d) => d.device_id === deviceId)?.expected_kw ?? null
    ),
    // Der gestapelte Balken selbst zeigt den Erwartungswert. Die Grenzen
    // bleiben separat am Dataset erhalten, damit der bislang vorhandene
    // Prognose-Spannbereich in der Pro-Geraet-Ansicht nicht verloren geht
    // und weiterhin im Tooltip ausgewiesen werden kann.
    lowData: hours.map(
      (hour) => hour.devices?.find((d) => d.device_id === deviceId)?.low_kw ?? null
    ),
    highData: hours.map(
      (hour) => hour.devices?.find((d) => d.device_id === deviceId)?.high_kw ?? null
    ),
    backgroundColor: dayColor(i) + "80",
    borderColor: dayColor(i),
    borderWidth: 1,
    borderRadius: 2,
    stack: "expected",
  }));

  if (getActual) {
    devices.forEach(([deviceId, deviceName], i) => {
      datasets.push({
        label: `Tatsächlich ${deviceName}`,
        data: hours.map((hour) => getActual(hour, deviceId)),
        backgroundColor: dayColor(i),
        borderColor: dayColor(i),
        borderWidth: 1,
        borderRadius: 2,
        stack: "actual",
      });
    });
  }
  return datasets;
}

// Gemeinsame Tooltip-Zeile fuer alle drei Stundenprognose-Diagramme. In der
// Einzelgeraet-Ansicht ist die Prognose weiterhin ein Floating Bar [low,
// high]; im Gesamt-Tab ist sie ein gestapelter Erwartungswert je Geraet und
// der zugehoerige Spannbereich liegt in lowData/highData (siehe oben).
function forecastBarTooltipLabel(context) {
  if (context.dataset.label === "Prognose") {
    const range = context.raw;
    const expected = context.dataset.expectedData?.[context.dataIndex];
    if (!range || expected === null || expected === undefined) {
      return "Prognose: –";
    }
    return (
      `Prognose: ${expected.toFixed(1)} kWh ` +
      `(Spannbereich ${range[0].toFixed(1)}–${range[1].toFixed(1)} kWh)`
    );
  }

  const value = context.parsed.y;
  if (value === null || value === undefined) {
    return `${context.dataset.label}: –`;
  }
  if (context.dataset.stack === "expected") {
    const low = context.dataset.lowData?.[context.dataIndex];
    const high = context.dataset.highData?.[context.dataIndex];
    if (low !== null && low !== undefined && high !== null && high !== undefined) {
      return (
        `${context.dataset.label}: ${value.toFixed(1)} kWh ` +
        `(Spannbereich ${low.toFixed(1)}–${high.toFixed(1)} kWh)`
      );
    }
  }
  return `${context.dataset.label}: ${value.toFixed(1)} kWh`;
}

// Footer-Zeile(n) fuer den Tooltip der Prognose-Balkendiagramme: nur bei
// der Pro-Geraet-Aufschluesselung oben (erkennbar an "dataset.stack")
// sinnvoll, sonst ist schon der einzelne Balken die Summe - deshalb hier
// generisch anhand der aktuell angezeigten Datasets entschieden, nicht
// anhand eines fest zum Erstellungszeitpunkt gesetzten Modus (die Charts
// werden bei reiner Datenaktualisierung wiederverwendet, siehe
// refreshForecast()/refreshForecastYesterday()).
function forecastStackFooter(items) {
  const expected = items.filter((item) => item.dataset.stack === "expected");
  if (expected.length === 0) return undefined;
  const lines = [
    `Prognose gesamt: ${expected.reduce((sum, item) => sum + (item.parsed.y || 0), 0).toFixed(1)} kWh`,
  ];
  const actual = items.filter((item) => item.dataset.stack === "actual");
  if (actual.length > 0) {
    lines.push(
      `Tatsächlich gesamt: ${actual.reduce((sum, item) => sum + (item.parsed.y || 0), 0).toFixed(1)} kWh`
    );
  }
  return lines;
}

async function refreshForecast() {
  return withLoading(["#forecast-section"], async () => {
    // Prognose- und Ist-Werte werden parallel geladen: die Ist-Werte
    // (heutiger Tag, je Wechselrichter) sind die Grundlage fuer den
    // "Prognose vs. echt"-Vergleich der stuendlichen Ansicht weiter unten.
    // Schlaegt der Ist-Werte-Abruf fehl, soll das die Prognose selbst nicht
    // verhindern - dann zeigt die stuendliche Ansicht eben nur die
    // Prognosebalken ohne Vergleich.
    const [data, actualHourly] = await Promise.all([
      fetchJson("/api/forecast"),
      fetchJson("/api/readings/hourly-per-device?metric=pv&days=1").catch(
        () => ({ devices: [], buckets: [] })
      ),
    ]);
    const status = el("forecast-status");
    const dayContainer = el("forecast-days");
    const hoursTodayStatus = el("forecast-hours-today-status");
    const tomorrowStatus = el("forecast-tomorrow-status");
    dayContainer.innerHTML = "";
    // Vor allen Rueckspruengen leeren: sonst bleiben beim Wechsel auf ein
    // Geraet ohne eigene Prognose die vorherigen Gesamtwerte sichtbar.
    hoursTodayStatus.textContent = "";
    tomorrowStatus.textContent = "";
    if (!data.available) {
      status.textContent = data.message;
      if (state.forecastChart) {
        state.forecastChart.destroy();
        state.forecastChart = null;
      }
      if (state.forecastHoursTodayChart) {
        state.forecastHoursTodayChart.destroy();
        state.forecastHoursTodayChart = null;
      }
      if (state.forecastTomorrowChart) {
        state.forecastTomorrowChart.destroy();
        state.forecastTomorrowChart = null;
      }
      return;
    }

    // Bei Auswahl eines einzelnen Wechselrichters (siehe device-tabs, wie
    // bei den anderen Ansichts-Tabs) zeigt die Prognose ausschliesslich
    // dessen Anteil statt der ueber alle Geraete summierten Werte - Kacheln,
    // Diagramm und Status-Zeile filtern dafuer konsistent auf dieselbe
    // device_id, die Backend-Antwort liefert die Aufschluesselung dafuer
    // bereits je Tag UND je Stunde (siehe energy_forecast._summarize).
    const deviceId = state.selectedDeviceId;
    const deviceName = deviceId
      ? state.devices.find((d) => d.id === deviceId)?.name || deviceId
      : null;
    const deviceHasForecast =
      !deviceId ||
      data.days.some((day) => day.devices.some((d) => d.device_id === deviceId));

    if (deviceId && !deviceHasForecast) {
      status.textContent =
        `Für ${deviceName} liegt noch keine eigene Prognose vor (zu wenig Historie).`;
      if (state.forecastChart) {
        state.forecastChart.destroy();
        state.forecastChart = null;
      }
      if (state.forecastHoursTodayChart) {
        state.forecastHoursTodayChart.destroy();
        state.forecastHoursTodayChart = null;
      }
      if (state.forecastTomorrowChart) {
        state.forecastTomorrowChart.destroy();
        state.forecastTomorrowChart = null;
      }
      return;
    }

    status.textContent =
      `${data.message} Grundlage: ${data.training_samples} historische Stunden, ` +
      `aktualisiert ${fmtDateTime(data.generated_at)}.`;
    const relevantModels = deviceId
      ? (data.models || []).filter((model) => model.device_id === deviceId)
      : data.models;
    if (relevantModels?.length) {
      const modelText = relevantModels.map((model) => {
        let method = model.method === "learned" ? "gelernt" : "Standard";
        if (model.weather_basis === "vorhersage") method += " auf Vorhersage-Wetter";
        const error = model.validation_error_percent === null
          ? "noch ohne Rückvergleich"
          : `${model.validation_error_percent.toFixed(1)} % historischer Fehler`;
        return `${model.device_name}: ${method}, ${error}`;
      }).join(" · ");
      status.textContent += ` Modelle: ${modelText}.`;
    }
    for (const day of data.days) {
      const dayValues = deviceId ? day.devices.find((d) => d.device_id === deviceId) : day;
      if (!dayValues) continue;
      const card = document.createElement("div");
      card.className = "forecast-day";
      const date = document.createElement("strong");
      date.textContent = new Date(`${day.date}T12:00:00`).toLocaleDateString("de-DE", {
        weekday: "short",
        day: "2-digit",
        month: "2-digit",
      });
      const value = document.createElement("span");
      value.className = "forecast-day-value";
      value.textContent = `${dayValues.expected_kwh.toFixed(1)} kWh`;
      const range = document.createElement("span");
      range.className = "muted";
      range.textContent = `Bereich ${dayValues.low_kwh.toFixed(1)}–${dayValues.high_kwh.toFixed(1)} kWh`;
      const windowText = document.createElement("span");
      windowText.className = "muted";
      windowText.textContent = dayValues.production_start
        ? `${fmtForecastTime(dayValues.production_start)}–${fmtForecastTime(dayValues.production_end)}, Spitze ${dayValues.peak_kw.toFixed(1)} kW`
        : "Keine nennenswerte Erzeugung erwartet";
      const devices = document.createElement("span");
      devices.className = "forecast-day-devices";
      // Die Pro-Geraet-Aufschluesselung nur zeigen, wenn NICHT schon auf ein
      // einzelnes Geraet gefiltert ist (sonst waere sie redundant).
      devices.textContent = deviceId
        ? ""
        : day.devices
            .map((device) => `${device.device_name}: ${device.expected_kwh.toFixed(1)} kWh`)
            .join(" · ");
      card.append(date, value, range, windowText, devices);
      dayContainer.appendChild(card);
    }

    // Stuendliche Prognose NUR fuer heute (bewusst kein weiterer Tag - die
    // Stundenwerte fuer 7 Tage sind ohnehin schon im Diagramm unten
    // enthalten, hier soll gezielt "heute im Detail" sichtbar sein), als
    // Balkendiagramm: je Stunde ein Prognose-Balken (mit dem gelernten
    // Spannbereich als Tooltip-Zusatzinfo) neben dem tatsaechlich
    // gemessenen Ertrag - so ist die Abweichung direkt auf einen Blick
    // sichtbar statt in Zahlen-Kacheln.
    // data.days[0] ist per Backend-Konvention immer der heutige lokale Tag
    // (siehe energy_forecast.forecast_weather_for_local_days).
    const todayKey = data.days[0]?.date;
    const todayHours = todayKey
      ? data.hours.filter((hour) => hour.local_date === todayKey)
      : [];

    // Ist-Werte je Stunde aus /api/readings/hourly-per-device (siehe oben)
    // ueber das lokale Stunden-Bucket (hour.local_hour) zuordnen - dasselbe
    // Bucket-Format wie hour.local_date wird server-seitig berechnet, damit
    // die Zuordnung nicht von der Zeitzone des Browsers abhaengt (siehe
    // schemas.ForecastHourOut.local_hour).
    const actualBuckets = new Map(
      (actualHourly.buckets || []).map((bucket) => [bucket.bucket, bucket])
    );
    function actualKwhFor(hour) {
      const bucket = actualBuckets.get(hour.local_hour);
      if (!bucket) return null;
      if (deviceId) {
        const value = bucket.values[deviceId];
        return value === undefined || value === null ? null : value;
      }
      const values = Object.values(bucket.values).filter(
        (value) => value !== null && value !== undefined
      );
      if (values.length === 0) return null;
      return values.reduce((sum, value) => sum + value, 0);
    }
    // Nur bereits vollstaendig vergangene Stunden bekommen einen Ist-Wert -
    // fuer die laufende und kuenftige Stunden gibt es naturgemaess noch
    // keine (vollstaendige) Messung.
    const nowMs = Date.now();
    function isHourElapsed(hour) {
      return new Date(hour.timestamp).getTime() + 60 * 60 * 1000 <= nowMs;
    }

    const hourLabels = todayHours.map((hour) => fmtForecastTime(hour.timestamp));
    const forecastExpected = [];
    const forecastRanges = [];
    const actualValues = [];
    for (const hour of todayHours) {
      const hourValues = deviceId ? hour.devices.find((d) => d.device_id === deviceId) : hour;
      forecastExpected.push(hourValues ? hourValues.expected_kw : null);
      // Floating-Bar-Format ([low, high]) statt eines einzelnen Zahlenwerts:
      // der Prognose-Balken zeigt damit direkt den gelernten Spannbereich als
      // Balkenhoehe, in derselben Spalte und Farbe wie die Prognose selbst -
      // kein separater dritter Balken noetig.
      forecastRanges.push(hourValues ? [hourValues.low_kw, hourValues.high_kw] : null);
      actualValues.push(isHourElapsed(hour) ? actualKwhFor(hour) : null);
    }

    hoursTodayStatus.textContent = deviceId
      ? `Prognose (mit Spannbereich) vs. tatsächlicher Ertrag von ${deviceName}, je Stunde. Für die laufende und künftige Stunden liegt noch kein Ist-Wert vor.`
      : "Prognose (mit Spannbereich) vs. tatsächlicher Ertrag (alle Wechselrichter), je Stunde. Für die laufende und künftige Stunden liegt noch kein Ist-Wert vor.";

    // Bei ausgewaehltem Einzelgeraet bleibt es bei den zwei kombinierten
    // Balken (Prognose-Spannbereich + Tatsaechlich) wie bisher - im
    // "Alle"-Modus dagegen je Wechselrichter ein eigenes Paar gestapelter
    // Balken, damit sichtbar wird, welches Geraet wie viel zur jeweiligen
    // Stunde beigetragen hat (siehe buildForecastDeviceDatasets()).
    const hoursTodayDatasets = deviceId
      ? [
          {
            label: "Prognose",
            data: forecastRanges,
            backgroundColor: "#38bdf8",
            borderColor: "#38bdf8",
            borderWidth: 1,
            borderRadius: 3,
            // Nur fuer den Tooltip mitgefuehrt (kein eigenes Chart.js-Feld) -
            // die Balkenhoehe selbst ist bereits der Spannbereich (data oben),
            // der Erwartungswert wird zusaetzlich im Tooltip genannt.
            expectedData: forecastExpected,
          },
          {
            label: "Tatsächlich",
            data: actualValues,
            backgroundColor: "#facc15",
            borderColor: "#facc15",
            borderWidth: 1,
            borderRadius: 3,
          },
        ]
      : buildForecastDeviceDatasets(todayHours, (hour, id) => {
          if (!isHourElapsed(hour)) return null;
          const bucket = actualBuckets.get(hour.local_hour);
          if (!bucket) return null;
          const value = bucket.values[id];
          return value === undefined || value === null ? null : value;
        });

    if (state.forecastHoursTodayChart) {
      state.forecastHoursTodayChart.data.labels = hourLabels;
      state.forecastHoursTodayChart.data.datasets = hoursTodayDatasets;
      state.forecastHoursTodayChart.update();
    } else {
      state.forecastHoursTodayChart = new Chart(
        el("forecast-hours-today-chart").getContext("2d"),
        {
          type: "bar",
          data: { labels: hourLabels, datasets: hoursTodayDatasets },
          plugins: [forecastExpectedMarkerPlugin],
          options: {
            responsive: true,
            maintainAspectRatio: false,
            events: chartEvents(),
            interaction: { mode: "index", intersect: false },
            scales: {
              x: { ticks: { color: "#94a3b8", maxRotation: 0, autoSkip: true, maxTicksLimit: 24 } },
              y: { beginAtZero: true, title: { display: true, text: "kWh" } },
            },
            plugins: {
              tooltip: {
                callbacks: {
                  label: forecastBarTooltipLabel,
                  footer: forecastStackFooter,
                },
              },
            },
          },
        }
      );
    }

    // Stuendliche Prognose fuer MORGEN: data.days[1] (data.days[0] ist per
    // Backend-Konvention immer heute, siehe Kommentar oben bei todayKey) -
    // analog zur "Heute"-Ansicht ein Balkendiagramm mit Spannbereich, aber
    // naturgemaess ohne "Tatsaechlich"-Balken (der Tag hat ja noch nicht
    // stattgefunden). Ergaenzt um einen Hinweis, ab wann diese Prognose
    // feststeht (siehe forecast_evaluation._freeze_cutoff_utc/data.freeze_time
    // sowie isForecastFrozen() oben) - vorher kann sich der Wert mit jedem
    // Modell-Lauf (alle 30 Minuten) noch aendern.
    const tomorrowDay = data.days[1];
    const tomorrowKey = tomorrowDay?.date;
    const tomorrowHours = tomorrowKey
      ? data.hours.filter((hour) => hour.local_date === tomorrowKey)
      : [];
    const tomorrowDayValues = tomorrowDay
      ? deviceId
        ? tomorrowDay.devices.find((d) => d.device_id === deviceId)
        : tomorrowDay
      : null;

    if (!tomorrowDay || !tomorrowDayValues || tomorrowHours.length === 0) {
      tomorrowStatus.textContent = deviceId
        ? `Für ${deviceName} liegt noch keine stündliche Prognose für morgen vor.`
        : "Für morgen liegt noch keine stündliche Prognose vor.";
      if (state.forecastTomorrowChart) {
        state.forecastTomorrowChart.destroy();
        state.forecastTomorrowChart = null;
      }
    } else {
      const tomorrowFullDate = fmtFullDate(tomorrowDay.date);
      const frozen = isForecastFrozen(data.freeze_time);
      const freezeNote = frozen
        ? `Diese Prognose steht bereits seit ${data.freeze_time} Uhr fest.`
        : `Diese Prognose wird bis ${data.freeze_time} Uhr heute Abend laufend ` +
          "aktualisiert und steht erst danach endgültig fest.";
      tomorrowStatus.textContent =
        `${tomorrowFullDate}: ${tomorrowDayValues.expected_kwh.toFixed(1)} kWh erwartet ` +
        `(Bereich ${tomorrowDayValues.low_kwh.toFixed(1)}–${tomorrowDayValues.high_kwh.toFixed(1)} kWh). ` +
        freezeNote;

      const tomorrowLabels = tomorrowHours.map((hour) => fmtForecastTime(hour.timestamp));
      const tomorrowExpected = [];
      const tomorrowRanges = [];
      for (const hour of tomorrowHours) {
        const hourValues = deviceId ? hour.devices.find((d) => d.device_id === deviceId) : hour;
        tomorrowExpected.push(hourValues ? hourValues.expected_kw : null);
        tomorrowRanges.push(hourValues ? [hourValues.low_kw, hourValues.high_kw] : null);
      }

      // Fuer "morgen" gibt es naturgemaess keinen Ist-Wert (Tag liegt in der
      // Zukunft) - im "Alle"-Modus daher nur der Prognose-Stapel je Geraet,
      // kein "Tatsaechlich"-Stapel (getActual = null).
      const tomorrowDatasets = deviceId
        ? [
            {
              label: "Prognose",
              data: tomorrowRanges,
              backgroundColor: "#38bdf8",
              borderColor: "#38bdf8",
              borderWidth: 1,
              borderRadius: 3,
              // Nur fuer den Tooltip mitgefuehrt, siehe hoursTodayDatasets oben.
              expectedData: tomorrowExpected,
            },
          ]
        : buildForecastDeviceDatasets(tomorrowHours, null);

      if (state.forecastTomorrowChart) {
        state.forecastTomorrowChart.data.labels = tomorrowLabels;
        state.forecastTomorrowChart.data.datasets = tomorrowDatasets;
        state.forecastTomorrowChart.update();
      } else {
        state.forecastTomorrowChart = new Chart(
          el("forecast-tomorrow-chart").getContext("2d"),
          {
            type: "bar",
            data: { labels: tomorrowLabels, datasets: tomorrowDatasets },
            plugins: [forecastExpectedMarkerPlugin],
            options: {
              responsive: true,
              maintainAspectRatio: false,
              events: chartEvents(),
              interaction: { mode: "index", intersect: false },
              scales: {
                x: { ticks: { color: "#94a3b8", maxRotation: 0, autoSkip: true, maxTicksLimit: 24 } },
                y: { beginAtZero: true, title: { display: true, text: "kWh" } },
              },
              plugins: {
                tooltip: {
                  callbacks: {
                    label: forecastBarTooltipLabel,
                    footer: forecastStackFooter,
                  },
                },
              },
            },
          }
        );
      }
    }

    const labels = data.hours.map((hour) =>
      new Date(hour.timestamp).toLocaleString("de-DE", {
        weekday: "short",
        hour: "2-digit",
        minute: "2-digit",
      })
    );
    function hourValue(hour, field) {
      if (!deviceId) return hour[field];
      const deviceHour = hour.devices.find((d) => d.device_id === deviceId);
      return deviceHour ? deviceHour[field] : 0;
    }
    const datasets = [
      {
        label: "Unterer Bereich",
        data: data.hours.map((hour) => hourValue(hour, "low_kw")),
        borderColor: "rgba(59, 130, 246, 0)",
        pointRadius: 0,
        fill: false,
      },
      {
        label: "Prognosebereich",
        data: data.hours.map((hour) => hourValue(hour, "high_kw")),
        borderColor: "rgba(59, 130, 246, 0)",
        backgroundColor: "rgba(59, 130, 246, 0.16)",
        pointRadius: 0,
        fill: "-1",
      },
      {
        label: "Erwartete PV-Leistung",
        data: data.hours.map((hour) => hourValue(hour, "expected_kw")),
        borderColor: "#38bdf8",
        backgroundColor: "#38bdf8",
        pointRadius: 0,
        borderWidth: 2,
        tension: 0.2,
      },
    ];
    if (state.forecastChart) state.forecastChart.destroy();
    state.forecastChart = new Chart(el("forecast-chart").getContext("2d"), {
      type: "line",
      data: { labels, datasets },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        events: chartEvents(),
        interaction: { mode: "index", intersect: false },
        scales: {
          x: { ticks: { maxTicksLimit: 14 } },
          y: { beginAtZero: true, title: { display: true, text: "kW" } },
        },
      },
    });

  });
}

// --- "Gestern" (Prognose-Tab): dieselbe stuendliche Balken-Darstellung wie
// "Stuendliche Prognose heute" (Floating-Bar Prognose + Balken Ist-Wert),
// aber fuer den komplett abgeschlossenen Vortag - dort hat inzwischen jede
// Stunde einen Ist-Wert. Anders als bei "heute" liefert das Backend
// (/api/forecast/yesterday, aus den gespeicherten ForecastPrediction-Zeilen
// statt der Wettervorhersage) Prognose UND Ist-Wert bereits gemeinsam je
// Stunde - kein zweiter Fetch/Abgleich noetig wie bei refreshForecast(). ---
async function refreshForecastYesterday() {
  return withLoading(["#forecast-yesterday-chart-wrapper"], async () => {
    const data = await fetchJson("/api/forecast/yesterday");
    const status = el("forecast-yesterday-status");
    const deviceId = state.selectedDeviceId;
    const deviceName = deviceId
      ? state.devices.find((d) => d.id === deviceId)?.name || deviceId
      : null;

    if (!data.available) {
      status.textContent = data.message;
      if (state.forecastYesterdayChart) {
        state.forecastYesterdayChart.destroy();
        state.forecastYesterdayChart = null;
      }
      return;
    }

    // Volles Datum ("Donnerstag, 13. August 2026") statt des rohen
    // "YYYY-MM-DD"-Strings, damit klar erkennbar ist, welcher Tag gemeint
    // ist, ohne das ISO-Format erst gedanklich uebersetzen zu muessen.
    const fullDate = fmtFullDate(data.date);

    const deviceHasData =
      !deviceId ||
      data.hours.some((hour) => hour.devices.some((d) => d.device_id === deviceId));
    if (deviceId && !deviceHasData) {
      status.textContent = `Für ${deviceName} liegen für gestern (${fullDate}) keine gespeicherten Prognosen vor.`;
      if (state.forecastYesterdayChart) {
        state.forecastYesterdayChart.destroy();
        state.forecastYesterdayChart = null;
      }
      return;
    }

    status.textContent = deviceId
      ? `Stündlicher Vergleich für ${deviceName}, gestern, ${fullDate}.`
      : `${data.message} Gestern war ${fullDate}.`;

    const hourLabels = data.hours.map((hour) => fmtForecastTime(hour.timestamp));
    const forecastExpected = [];
    const forecastRanges = [];
    const actualValues = [];
    for (const hour of data.hours) {
      const hourValues = deviceId ? hour.devices.find((d) => d.device_id === deviceId) : hour;
      forecastExpected.push(hourValues ? hourValues.expected_kw : null);
      forecastRanges.push(hourValues ? [hourValues.low_kw, hourValues.high_kw] : null);
      actualValues.push(hourValues ? hourValues.actual_kw : null);
    }

    const datasets = deviceId
      ? [
          {
            label: "Prognose",
            data: forecastRanges,
            backgroundColor: "#38bdf8",
            borderColor: "#38bdf8",
            borderWidth: 1,
            borderRadius: 3,
            // Nur fuer den Tooltip mitgefuehrt - die Balkenhoehe selbst ist
            // bereits der Spannbereich (data oben), siehe refreshForecast().
            expectedData: forecastExpected,
          },
          {
            label: "Tatsächlich",
            data: actualValues,
            backgroundColor: "#facc15",
            borderColor: "#facc15",
            borderWidth: 1,
            borderRadius: 3,
          },
        ]
      : buildForecastDeviceDatasets(
          data.hours,
          (hour, id) => hour.devices?.find((d) => d.device_id === id)?.actual_kw ?? null
        );

    if (state.forecastYesterdayChart) {
      state.forecastYesterdayChart.data.labels = hourLabels;
      state.forecastYesterdayChart.data.datasets = datasets;
      state.forecastYesterdayChart.update();
    } else {
      state.forecastYesterdayChart = new Chart(
        el("forecast-yesterday-chart").getContext("2d"),
        {
          type: "bar",
          data: { labels: hourLabels, datasets },
          plugins: [forecastExpectedMarkerPlugin],
          options: {
            responsive: true,
            maintainAspectRatio: false,
            events: chartEvents(),
            interaction: { mode: "index", intersect: false },
            scales: {
              x: { ticks: { color: "#94a3b8", maxRotation: 0, autoSkip: true, maxTicksLimit: 24 } },
              y: { beginAtZero: true, title: { display: true, text: "kWh" } },
            },
            plugins: {
              tooltip: {
                callbacks: {
                  label: forecastBarTooltipLabel,
                  footer: forecastStackFooter,
                },
              },
            },
          },
        }
      );
    }
  });
}

// Punktfarbe fuer das Prognosekontrolle-Diagramm: gruen bei Abweichung >= 0
// (mehr PV als prognostiziert), rot bei < 0 (weniger als prognostiziert),
// grau bei fehlendem Wert.
function deviationPointColor(value) {
  if (value === null || value === undefined) return "#94a3b8";
  return value >= 0 ? "#4ade80" : "#f87171";
}

// Reine Anzeige-Toleranz fuer die Prognosekontrolle: eine kleine
// Abweichung soll nicht wie ein "Fehler" wirken - eine Wetterprognose kann
// realistischerweise nicht auf die Kommastelle genau treffen. Aendert NUR
// die Darstellung (Badge "im Rahmen"); accuracy_percent/difference_kwh
// selbst kommen unveraendert vom Backend (siehe forecast_evaluation.py -
// bewusst KEIN Eingriff dort, siehe Nutzerwunsch).
//
// Toleranz ist das Maximum aus einem festen Sockel (kleine Tage/Stunden
// mit wenig erwarteter Erzeugung wuerden von einem reinen Prozentsatz kaum
// profitieren) und einem Prozentsatz des ERWARTETEN Werts (skaliert mit
// der Tagesgroesse).
const ACCURACY_DISPLAY_TOLERANCE_KWH = 0.5;
const ACCURACY_DISPLAY_TOLERANCE_PERCENT = 10;

function isDeviationWithinDisplayTolerance(differenceKwh, expectedKwh) {
  const toleranceKwh = Math.max(
    ACCURACY_DISPLAY_TOLERANCE_KWH,
    (ACCURACY_DISPLAY_TOLERANCE_PERCENT / 100) * expectedKwh
  );
  return Math.abs(differenceKwh) <= toleranceKwh;
}

function forecastAccuracyToleranceBadge() {
  const badge = document.createElement("span");
  badge.className = "forecast-accuracy-tolerance-badge";
  badge.textContent = "im Rahmen";
  return badge;
}

async function refreshForecastAccuracy() {
  return withLoading(["#forecast-accuracy-section"], async () => {
    const data = await fetchJson("/api/forecast/accuracy?days=30");
    const status = el("forecast-accuracy-status");
    const container = el("forecast-accuracy-days");
    const todayContainer = el("forecast-accuracy-today");
    const chartWrapper = el("forecast-accuracy-chart").parentElement;
    container.innerHTML = "";
    todayContainer.innerHTML = "";
    todayContainer.classList.add("hidden");
    if (!data.available) {
      status.textContent = data.message;
      chartWrapper.classList.add("hidden");
      if (state.forecastAccuracyChart) {
        state.forecastAccuracyChart.destroy();
        state.forecastAccuracyChart = null;
      }
      return;
    }

    // Wie bei refreshForecast(): bei Auswahl eines einzelnen
    // Wechselrichters nur dessen Vergleichswerte zeigen. Die
    // Gesamtgenauigkeit (data.overall_accuracy_percent) ist eine
    // hausweite Kennzahl ueber alle Geraete und wird deshalb nur in der
    // "Alle"-Ansicht angezeigt, nicht umgerechnet.
    const deviceId = state.selectedDeviceId;
    const deviceName = deviceId
      ? state.devices.find((d) => d.id === deviceId)?.name || deviceId
      : null;

    // "Heute (bisher)" separat VOR den abgeschlossenen Tagen anzeigen -
    // unabhaengig davon, ob unten ueberhaupt schon abgeschlossene Tage fuer
    // das gewaehlte Geraet vorliegen (deshalb hier und nicht erst nach dem
    // cardEntries-Fruehausstieg weiter unten). Die Abweichung kann hier
    // groesser wirken als bei den abgeschlossenen Tagen, weil sich gute und
    // schlechte Stunden noch nicht ueber einen ganzen Tag ausgleichen
    // konnten (siehe forecast_evaluation.get_forecast_accuracy).
    const todayValues = data.today_so_far
      ? deviceId
        ? data.today_so_far.devices.find((d) => d.device_id === deviceId)
        : data.today_so_far
      : null;
    if (todayValues) {
      const card = document.createElement("div");
      card.className = "forecast-accuracy-day";
      const title = document.createElement("strong");
      title.textContent = "Heute (bisher)";
      const values = document.createElement("span");
      values.className = "forecast-accuracy-values";
      values.textContent = `Erwartet ${todayValues.expected_kwh.toFixed(1)} · tatsächlich ${todayValues.actual_kwh.toFixed(1)} kWh`;
      const difference = document.createElement("span");
      difference.className = "muted";
      const sign = todayValues.difference_kwh > 0 ? "+" : "";
      const accuracy = todayValues.accuracy_percent === null
        ? "Genauigkeit –"
        : `Genauigkeit ${todayValues.accuracy_percent.toFixed(1)} %`;
      difference.textContent =
        `Abweichung ${sign}${todayValues.difference_kwh.toFixed(1)} kWh · ${accuracy} · ` +
        `${todayValues.matched_hours} Stundenwerte bisher`;
      if (isDeviationWithinDisplayTolerance(todayValues.difference_kwh, todayValues.expected_kwh)) {
        difference.append(" · ", forecastAccuracyToleranceBadge());
      }
      const note = document.createElement("span");
      note.className = "forecast-accuracy-today-note";
      note.textContent =
        "Noch kein abgeschlossener Tag – die Abweichung kann hier größer wirken als bei den " +
        "Tagen unten, weil sich gute und schlechte Stunden noch nicht über einen ganzen Tag " +
        "ausgleichen konnten.";
      card.append(title, values, difference, note);
      todayContainer.appendChild(card);
      todayContainer.classList.remove("hidden");
    }

    const cardEntries = [];
    for (const day of data.days) {
      const values = deviceId ? day.devices.find((d) => d.device_id === deviceId) : day;
      if (!values) continue;
      cardEntries.push({ date: day.date, values, originalDay: day });
      if (cardEntries.length >= 7) break;
    }

    if (deviceId && cardEntries.length === 0) {
      status.textContent =
        `Für ${deviceName} liegen noch keine abgeschlossenen Prognosevergleiche vor.`;
      chartWrapper.classList.add("hidden");
      if (state.forecastAccuracyChart) {
        state.forecastAccuracyChart.destroy();
        state.forecastAccuracyChart = null;
      }
      return;
    }

    status.textContent = deviceId || data.overall_accuracy_percent === null
      ? data.message
      : `${data.message} Gesamtgenauigkeit: ${data.overall_accuracy_percent.toFixed(1)} %.`;
    for (const entry of cardEntries) {
      const day = entry.values;
      const card = document.createElement("div");
      card.className = "forecast-accuracy-day";
      const date = document.createElement("strong");
      date.textContent = new Date(`${entry.date}T12:00:00`).toLocaleDateString("de-DE", {
        weekday: "short",
        day: "2-digit",
        month: "2-digit",
      });
      const values = document.createElement("span");
      values.className = "forecast-accuracy-values";
      values.textContent = `Erwartet ${day.expected_kwh.toFixed(1)} · tatsächlich ${day.actual_kwh.toFixed(1)} kWh`;
      const difference = document.createElement("span");
      difference.className = "muted";
      const sign = day.difference_kwh > 0 ? "+" : "";
      const accuracy = day.accuracy_percent === null
        ? "Genauigkeit –"
        : `Genauigkeit ${day.accuracy_percent.toFixed(1)} %`;
      difference.textContent = `Abweichung ${sign}${day.difference_kwh.toFixed(1)} kWh · ${accuracy}`;
      difference.textContent += ` · ${day.matched_hours} Stundenwerte verglichen`;
      if (isDeviationWithinDisplayTolerance(day.difference_kwh, day.expected_kwh)) {
        difference.append(" · ", forecastAccuracyToleranceBadge());
      }
      const devices = document.createElement("span");
      devices.className = "forecast-accuracy-devices";
      devices.textContent = deviceId
        ? ""
        : entry.originalDay.devices.map((device) => {
            const deviceSign = device.difference_kwh > 0 ? "+" : "";
            return `${device.device_name}: ${device.expected_kwh.toFixed(1)} → ${device.actual_kwh.toFixed(1)} kWh (${deviceSign}${device.difference_kwh.toFixed(1)})`;
          }).join(" · ");
      card.append(date, values, difference, devices);
      container.appendChild(card);
    }

    // cardEntries liegt bereits absteigend nach Datum vor (siehe
    // forecast_evaluation.get_forecast_accuracy: neuester abgeschlossener
    // Tag zuerst) - fuers Diagramm bewusst NICHT umgedreht, damit der
    // aktuellste Tag ganz links steht statt ganz rechts.
    const chronological = cardEntries;
    chartWrapper.classList.remove("hidden");
    if (state.forecastAccuracyChart) state.forecastAccuracyChart.destroy();

    // Wie beim Autarkiegrad-Diagramm: statt zweier Balken (Erwartet/
    // Tatsaechlich - die eigentlich interessante Groesse, die Abweichung,
    // muss man sich daraus erst selbst ausrechnen) eine einzelne Linie mit
    // der Abweichung in Prozent (difference_percent: positiv = mehr PV als
    // erwartet, negativ = weniger). Y-Achse skaliert dynamisch auf den
    // tatsaechlichen Wertebereich, damit auch kleine Abweichungen sichtbar
    // bleiben, statt bei einer festen Achse fast wie eine Nulllinie
    // auszusehen.
    const deviationValues = chronological.map((entry) => entry.values.difference_percent);
    const yRange = dynamicYRange(deviationValues);

    state.forecastAccuracyChart = new Chart(
      el("forecast-accuracy-chart").getContext("2d"),
      {
        type: "line",
        data: {
          labels: chronological.map((entry) =>
            new Date(`${entry.date}T12:00:00`).toLocaleDateString("de-DE", {
              day: "2-digit",
              month: "2-digit",
            })
          ),
          datasets: [
            {
              label: "Abweichung",
              data: deviationValues,
              borderColor: "#94a3b8",
              // Punktfarbe zeigt die Richtung der Abweichung: gruen, wenn
              // tatsaechlich mehr PV-Ertrag da war als prognostiziert
              // (Abweichung >= 0), rot bei weniger als prognostiziert -
              // dieselben Akzentfarben wie sonst im Dashboard (--accent-
              // green/--accent-red). Fehlende Werte (kein Vergleich
              // moeglich) bleiben neutral grau.
              pointBackgroundColor: (ctx) => deviationPointColor(ctx.raw),
              pointBorderColor: (ctx) => deviationPointColor(ctx.raw),
              pointRadius: 5,
              pointHoverRadius: 7,
              borderWidth: 2,
              tension: 0,
              fill: false,
              spanGaps: false,
            },
          ],
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          events: chartEvents(),
          scales: {
            y: {
              min: yRange.min,
              max: yRange.max,
              ticks: { callback: (v) => `${v} %` },
              title: { display: true, text: "Abweichung Prognose vs. Ist (%)" },
            },
          },
          plugins: {
            legend: { display: false },
            tooltip: {
              callbacks: {
                label: (item) =>
                  item.parsed.y === null
                    ? "keine Daten"
                    : `Abweichung: ${item.parsed.y > 0 ? "+" : ""}${item.parsed.y.toFixed(1)} %`,
                afterLabel: (item) => {
                  const entry = chronological[item.dataIndex];
                  if (!entry) return "";
                  const v = entry.values;
                  const sign = v.difference_kwh > 0 ? "+" : "";
                  return `Erwartet ${v.expected_kwh.toFixed(1)} kWh · tatsächlich ${v.actual_kwh.toFixed(1)} kWh (${sign}${v.difference_kwh.toFixed(1)} kWh)`;
                },
              },
            },
          },
        },
      }
    );

  });
}

function setupAdminArea() {
  // Eine konsolidierte Admin-Seite (Benutzerverwaltung, Mail-Report,
  // Logdaten-Abgleich). Nur fuer Admins sichtbar; die zugehoerigen Endpunkte
  // sind zusaetzlich serverseitig ueber require_admin abgesichert.
  const overlay = el("admin-area-overlay");

  el("admin-area-btn").addEventListener("click", async () => {
    el("admin-reset-result").textContent = "";
    el("fc-save-result").textContent = "";
    el("bsz-save-result").textContent = "";
    el("dr-save-result").textContent = "";
    el("dr-trigger-result").textContent = "";
    overlay.classList.remove("hidden");
    try {
      await loadAdminUserTable();
    } catch (err) {
      console.error(err);
    }
    try {
      await loadForecastConfigIntoForm();
    } catch (err) {
      console.error(err);
      el("fc-save-result").textContent = "Prognosekonfiguration konnte nicht geladen werden.";
    }
    try {
      await loadBatterySizingConfigIntoForm();
    } catch (err) {
      console.error(err);
      el("bsz-save-result").textContent = "Rahmendaten der Speicher-Erweiterung konnten nicht geladen werden.";
    }
    try {
      await loadDailyReportConfigIntoForm();
      await refreshDailyReportStatusText();
    } catch (err) {
      console.error(err);
    }
    // Import-Status laden + (nur bei laufendem Abgleich) Polling starten -
    // ausschliesslich waehrend das Admin-Overlay offen ist.
    updateImportStatusUI().catch(console.error);
  });

  el("admin-area-close").addEventListener("click", () => {
    overlay.classList.add("hidden");
    stopImportPolling();
  });

  // --- PV-Prognose: Aktivierung und Standort speichern ---
  el("forecast-config-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    const result = el("fc-save-result");
    result.textContent = "Speichert …";
    const payload = {
      enabled: el("fc-enabled").checked,
      latitude: optionalNumber(el("fc-latitude").value),
      longitude: optionalNumber(el("fc-longitude").value),
    };
    try {
      const res = await fetch("/api/admin/forecast/config", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        result.textContent = await extractErrorMessage(res);
        return;
      }
      result.textContent = "Gespeichert.";
      await loadForecastConfigIntoForm();
      await refreshForecast();
    } catch (err) {
      console.error(err);
      result.textContent = "Verbindung zum Server fehlgeschlagen.";
    }
  });

  // --- Speicher-Erweiterung: Rahmendaten speichern ---
  el("battery-sizing-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    const result = el("bsz-save-result");
    result.textContent = "Speichert …";
    try {
      const res = await fetch("/api/admin/battery-sizing/config", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(batterySizingFormPayload()),
      });
      if (!res.ok) {
        result.textContent = await extractErrorMessage(res);
        return;
      }
      result.textContent = "Gespeichert.";
      await loadBatterySizingConfigIntoForm();
      await refreshBatterySizing();
    } catch (err) {
      console.error(err);
      result.textContent = "Verbindung zum Server fehlgeschlagen.";
    }
  });

  // --- Mail-Report: Speichern + Testmail ---
  el("daily-report-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    el("dr-save-result").textContent = "Speichert …";
    const payload = {
      enabled: el("dr-enabled").checked,
      report_time: el("dr-time").value,
      recipients: parseRecipients(el("dr-recipients").value),
      mail_service_url: el("dr-url").value.trim(),
      mail_service_api_key: el("dr-api-key").value || null,
      mail_service_from_name: el("dr-from-name").value.trim(),
    };
    try {
      const res = await fetch("/api/admin/daily-report/config", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        el("dr-save-result").textContent = await extractErrorMessage(res);
        return;
      }
      el("dr-save-result").textContent = "Gespeichert.";
      await loadDailyReportConfigIntoForm();
      await refreshDailyReportStatusText();
    } catch (err) {
      console.error(err);
      el("dr-save-result").textContent = "Verbindung zum Server fehlgeschlagen.";
    }
  });

  el("dr-trigger-btn").addEventListener("click", async () => {
    const btn = el("dr-trigger-btn");
    btn.disabled = true;
    el("dr-trigger-result").textContent = "Wird gesendet …";
    try {
      const res = await fetch("/api/admin/daily-report/trigger", { method: "POST" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        el("dr-trigger-result").textContent = data.detail || "Fehler beim Senden.";
      } else {
        el("dr-trigger-result").textContent = data.message;
      }
      await refreshDailyReportStatusText();
    } catch (err) {
      console.error(err);
      el("dr-trigger-result").textContent = "Verbindung zum Server fehlgeschlagen.";
    } finally {
      btn.disabled = false;
    }
  });

  // --- Logdaten-Abgleich manuell anstossen ---
  el("trigger-import-btn").addEventListener("click", async () => {
    const btn = el("trigger-import-btn");
    btn.disabled = true;
    el("import-status-text").textContent = "Wird gestartet …";
    try {
      const res = await fetch("/api/admin/import-history", { method: "POST" });
      const data = await res.json().catch(() => ({}));
      if (!data.started) {
        el("import-status-text").textContent = data.message || "Läuft bereits – bitte warten.";
      }
    } catch (err) {
      console.error(err);
      el("import-status-text").textContent = "Fehler beim Starten.";
    }
    updateImportStatusUI().catch(console.error);
  });
}

async function loadDevices() {
  state.devices = await fetchJson("/api/devices");
  const container = el("device-tabs");
  container.innerHTML = "";

  function makeTab(deviceId, label) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.textContent = label;
    btn.dataset.deviceId = deviceId;
    return btn;
  }

  function applyActiveTab() {
    for (const btn of container.querySelectorAll("button")) {
      btn.classList.toggle("active", btn.dataset.deviceId === state.selectedDeviceId);
    }
    updateEnergyPeriodVisibility();
  }

  container.appendChild(
    makeTab("", state.devices.length > 1 ? "Alle (Summe)" : "Wechselrichter")
  );
  for (const device of state.devices) {
    container.appendChild(makeTab(device.id, device.name));
  }
  applyActiveTab();

  container.addEventListener("click", (e) => {
    const btn = e.target.closest("button[data-device-id]");
    if (!btn) return;
    state.selectedDeviceId = btn.dataset.deviceId;
    applyActiveTab();
    // Nur bereits besuchte Ansichts-Tabs neu laden (siehe setupViewTabs) -
    // ein noch nie geoeffneter Tab laedt beim ersten Oeffnen sowieso frisch.
    refreshLoadedTabs().catch(console.error);
  });
}

function sumField(readings, field) {
  const values = readings.map((r) => r[field]).filter((v) => v !== null && v !== undefined);
  if (values.length === 0) return null;
  return values.reduce((a, b) => a + b, 0);
}

// Spezielle device_id, unter der das Backend bei mehreren Wechselrichtern
// bereits korrekt zusammengefasste Werte liefert (Energiebilanz statt
// naivem Summieren der - bei mehreren Geraeten am selben Hausanschluss
// potenziell falschen - einzelnen Home_P-Werte). Siehe README-Abschnitt
// "Mehrere Wechselrichter: Hausverbrauch/Netz korrekt berechnen".
const COMBINED_DEVICE_ID = "_all_";

function updateHouseWideNotes() {
  // Hausverbrauch/Einspeisung/Netzbezug (und die entsprechenden Tagessummen)
  // sind hausweite Groessen und werden - anders als PV/Batterie - auch bei
  // Auswahl eines einzelnen Wechselrichters bewusst als Hauswert angezeigt
  // (siehe refreshLiveCards). Damit das beim Tab-Wechsel nicht wie eine
  // "haengengebliebene" Anzeige wirkt, wird dann ein kleiner Hinweis an
  // diesen Karten eingeblendet.
  const show = state.selectedDeviceId !== "" && state.devices.length > 1;
  for (const note of document.querySelectorAll("[data-house-note]")) {
    note.classList.toggle("hidden", !show);
  }
}

async function refreshLiveCards() {
  return withLoading(["#live-cards"], async () => {
    // Snapshot der Auswahl VOR dem Netzwerk-Aufruf: wird waehrenddessen ein
    // anderer Tab gewaehlt (schnelles Klicken), darf die verspaetete Antwort
    // die Anzeige nicht mehr ueberschreiben (Race Condition).
    const dev = state.selectedDeviceId;
    const latest = await fetchJson("/api/readings/latest");
    if (state.selectedDeviceId !== dev) return;
    const combined = latest.find((r) => r.device_id === COMBINED_DEVICE_ID);
    const perDevice = latest.filter((r) => r.device_id !== COMBINED_DEVICE_ID);

    const relevant = state.selectedDeviceId
      ? perDevice.filter((r) => r.device_id === state.selectedDeviceId)
      : perDevice;

    // Fuer "Alle (Summe)" den vom Backend bereits korrekt zusammengefassten
    // Eintrag bevorzugen, falls vorhanden (nur bei mehreren konfigurierten
    // Wechselrichtern geliefert) - sonst wie bisher die einzelnen Geraete
    // client-seitig summieren (z.B. bei nur einem konfigurierten Geraet).
    const cardSource = !state.selectedDeviceId && combined ? [combined] : relevant;

    // Hausverbrauch/Einspeisung/Netzbezug sind hausweite Groessen - bei
    // mehreren Wechselrichtern IMMER den zusammengefassten Wert nutzen, auch
    // wenn oben ein einzelnes Geraet ausgewaehlt ist. Grund: der eigene
    // Home_P-Wert eines einzelnen Wechselrichters kann bei einem zweiten,
    // unbeachteten Wechselrichter am selben Hausanschluss stark falsch/negativ
    // sein (siehe README "Mehrere Wechselrichter ..."). Nur PV-Leistung/
    // Batterie bleiben pro ausgewaehltem Geraet.
    const houseWideSource = combined ? [combined] : relevant;

    el("card-home").textContent = fmtWatt(sumField(houseWideSource, "home_power_w"));
    el("card-feedin").textContent = fmtWatt(sumField(houseWideSource, "feed_in_power_w"));
    el("card-griddraw").textContent = fmtWatt(sumField(houseWideSource, "grid_draw_power_w"));
    const pvPureSum = cardSource.reduce((acc, r) => {
      const v = purePvWatt(r);
      return v === null ? acc : acc === null ? v : acc + v;
    }, null);
    el("card-pv").textContent = fmtWatt(pvPureSum);

    // Batterie-Ladezustand (SoC) gibt es nur pro echtem Geraet (der
    // zusammengefasste "_all_"-Eintrag hat keinen eigenen SoC-Wert) - dafuer
    // immer die einzelnen Geraete verwenden, auch in der "Alle"-Ansicht. Die
    // Kachel wird angezeigt, sobald ueberhaupt ein Batteriewert vorliegt -
    // Leistung ODER SoC. Nachts meldet der Wechselrichter zeitweise keinen SoC
    // mehr (SoC = null), waehrend die Batterie durchaus noch Leistung abgibt;
    // frueher verschwand die Kachel dann ganz. Jetzt bleibt sie sichtbar und
    // zeigt den SoC als "-" an, solange nur die Leistung bekannt ist.
    const hasBattery = (r) =>
      (r.battery_soc_percent !== null && r.battery_soc_percent !== undefined) ||
      (r.battery_power_w !== null && r.battery_power_w !== undefined);
    const batteryEntries = relevant.filter(hasBattery);
    if (batteryEntries.length === 0) {
      el("card-battery-wrapper").style.display = "none";
    } else {
      el("card-battery-wrapper").style.display = "";
      const batteryPower = fmtWatt(sumField(cardSource, "battery_power_w"));
      // Geraetename nur anzeigen, wenn mehrere Batterien gleichzeitig sichtbar
      // sind (z.B. "Alle (Summe)" mit zwei Wechselrichtern mit Batterie) - bei
      // nur einem Eintrag ist die Zuordnung schon durch den Filter oben
      // eindeutig, der Name waere redundant.
      const socText =
        batteryEntries.length > 1
          ? batteryEntries
              .map((r) => `${r.device_name}: ${fmtPercent(r.battery_soc_percent)}`)
              .join(" · ")
          : fmtPercent(batteryEntries[0].battery_soc_percent);
      el("card-battery").textContent = `${batteryPower} (${socText})`;
    }

    if (relevant.length > 0) {
      const newest = relevant.reduce((a, b) => (a.timestamp > b.timestamp ? a : b));
      const t = new Date(newest.timestamp);
      el("last-update").textContent = "Letzte Aktualisierung: " + t.toLocaleTimeString("de-DE");
    }

    updateHouseWideNotes();

  });
}

async function refreshSummaryCards() {
  return withLoading(["#summary-cards"], async () => {
    const dev = state.selectedDeviceId;
    const summaries = await fetchJson("/api/readings/today-summary");
    if (state.selectedDeviceId !== dev) return;
    const combined = summaries.find((s) => s.device_id === COMBINED_DEVICE_ID);
    const perDevice = summaries.filter((s) => s.device_id !== COMBINED_DEVICE_ID);

    const relevant = state.selectedDeviceId
      ? perDevice.filter((s) => s.device_id === state.selectedDeviceId)
      : perDevice;
    // Wie bei refreshLiveCards(): fuer "Alle (Summe)" den vom Backend bereits
    // korrekt berechneten Eintrag bevorzugen, falls vorhanden.
    const summarySource = !state.selectedDeviceId && combined ? [combined] : relevant;
    // Verbrauch/Einspeisung heute sind hausweite Groessen - siehe
    // refreshLiveCards() fuer die Begruendung.
    const houseWideSource = combined ? [combined] : relevant;

    el("summary-yield").textContent = fmtKwh(sumField(summarySource, "yield_day_kwh"));
    el("summary-consumption").textContent = fmtKwh(
      sumField(houseWideSource, "home_consumption_day_kwh")
    );
    el("summary-grid").textContent = fmtKwh(sumField(houseWideSource, "energy_grid_day_kwh"));

    updateHouseWideNotes();

  });
}

// Autarkiegrad heute ist hausweit und deutlich teurer zu berechnen als die
// vorhandenen Tageszaehler: das Backend integriert dafuer die heutigen
// Rohmessungen. Deshalb getrennt von refreshSummaryCards(), das alle 20
// Sekunden laeuft. So genuegt fuer diese langsam veraenderliche Kennzahl der
// 5-Minuten-Takt und ein Fehler des Zusatzendpunkts blockiert nicht die drei
// bewaehrten Tageskacheln.
async function refreshAutarkyToday() {
  return withLoading(["#summary-autarky-card"], async () => {
    const breakdown = await fetchJson("/api/readings/daily-home-breakdown?days=1");
    const today = breakdown.days[breakdown.days.length - 1];
    el("summary-autarky").textContent = today ? fmtPercent(today.autarky_percent) : "–";
  });
}

function bucketMinutesForRange(hours) {
  if (hours <= 24) return 5;
  if (hours <= 168) return 30;
  return 180;
}

const CHART_METRIC_COLORS = {
  home: "#f87171",
  feedin: "#4ade80",
  griddraw: "#facc15",
  pv: "#60a5fa",
  battery: "#c084fc",
};

function minuteOfLocalDay(d) {
  return d.getHours() * 60 + d.getMinutes() + d.getSeconds() / 60;
}

async function refreshChart() {
  return withLoading(["#power-chart-wrapper"], async () => {
    const reqDeviceId = state.selectedDeviceId;
    const reqHours = state.hours;
    const isDayMode = state.hours <= 24;
    const mode = isDayMode ? "day" : "range";
    const bucketMinutes = bucketMinutesForRange(state.hours);
    const params = new URLSearchParams({
      hours: String(state.hours),
      bucket_minutes: String(bucketMinutes),
    });
    if (state.selectedDeviceId) params.set("device_id", state.selectedDeviceId);

    const points = await fetchJson(`/api/readings/history?${params.toString()}`);
    // Auswahl waehrend des Ladens geaendert? Dann Ergebnis verwerfen.
    if (state.selectedDeviceId !== reqDeviceId || state.hours !== reqHours) return;

    let labels = null;
    const fieldFor = { home: "home_power_w", feedin: "feed_in_power_w", griddraw: "grid_draw_power_w", pv: "pv_power_w", battery: "battery_power_w" };
    const metricLabel = { home: "Hausverbrauch", feedin: "Einspeisung", griddraw: "Netzbezug", pv: "PV-Leistung", battery: "Batterie" };

    let datasets;
    if (isDayMode) {
      // Feste 00:00-24:00-Achse (wie beim Tagesvergleich): das Diagramm zeigt
      // also immer den ganzen Tag, auch wenn aktuell erst z.B. 14 Uhr ist -
      // der restliche Tag bleibt dann leer, statt dass die Achse "dynamisch"
      // beim jeweils letzten Messwert endet.
      datasets = Object.keys(fieldFor).map((key) => {
        // Einspeisung waechst im Tagesmodus kumulativ seit Mitternacht
        // (kWh, eigene rechte Achse "y1"), statt wie die uebrigen Kurven
        // die Momentanleistung (W, linke Achse) zu zeigen - siehe
        // cumulativeKwhSeries().
        const isCumulativeFeedin = key === "feedin";
        return {
          label: isCumulativeFeedin ? `${metricLabel[key]} (kumuliert seit 0 Uhr)` : metricLabel[key],
          data: isCumulativeFeedin
            ? cumulativeKwhSeries(points, fieldFor.feedin, (p) => minuteOfLocalDay(new Date(p.timestamp)))
            : points.map((p) => ({ x: minuteOfLocalDay(new Date(p.timestamp)), y: key === "pv" ? purePvWatt(p) : p[fieldFor[key]] })),
          borderColor: CHART_METRIC_COLORS[key],
          backgroundColor: CHART_METRIC_COLORS[key] + "33",
          tension: 0.25,
          pointRadius: 0,
          yAxisID: isCumulativeFeedin ? "y1" : "y",
          unit: isCumulativeFeedin ? "kwh" : "watt",
        };
      });
    } else {
      labels = points.map((p) => {
        const d = new Date(p.timestamp);
        return d.toLocaleString("de-DE", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
      });
      datasets = Object.keys(fieldFor).map((key) => ({
        label: metricLabel[key],
        data: points.map((p) => (key === "pv" ? purePvWatt(p) : p[fieldFor[key]])),
        borderColor: CHART_METRIC_COLORS[key],
        backgroundColor: CHART_METRIC_COLORS[key] + "33",
        tension: 0.25,
        pointRadius: 0,
        yAxisID: "y",
        unit: "watt",
      }));
    }

    if (state.chart && state.chartMode === mode) {
      state.chart.data.labels = labels;
      state.chart.data.datasets = datasets;
      state.chart.update();
      return;
    }

    if (state.chart) {
      state.chart.destroy();
      state.chart = null;
    }
    state.chartMode = mode;

    const ctx = el("power-chart").getContext("2d");
    const xScale = isDayMode
      ? {
          type: "linear",
          min: 0,
          max: 1440,
          ticks: { color: "#94a3b8", stepSize: 120, callback: (v) => minutesToLabel(v) },
          grid: { color: "#334155" },
        }
      : {
          ticks: { color: "#94a3b8", maxRotation: 0, autoSkip: true, maxTicksLimit: 12 },
          grid: { color: "#334155" },
        };

    state.chart = new Chart(ctx, {
      type: "line",
      data: { labels, datasets },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        events: chartEvents(),
        interaction: { mode: "index", intersect: false },
        scales: {
          x: xScale,
          y: {
            ticks: { color: "#94a3b8", callback: (v) => fmtWatt(v) },
            grid: { color: "#334155" },
          },
          // Nur im Tagesmodus: eigene rechte Achse fuer die kumulierte
          // Einspeisung (kWh) - deren Groessenordnung (wenige bis wenige
          // Dutzend kWh/Tag) passt nicht zur Watt-Skala der uebrigen Kurven.
          ...(isDayMode
            ? {
                y1: {
                  position: "right",
                  ticks: { color: "#94a3b8", callback: (v) => fmtKwh(v) },
                  grid: { display: false },
                  title: { display: true, text: "Einspeisung (kumuliert)", color: "#94a3b8" },
                },
              }
            : {}),
        },
        plugins: {
          legend: { labels: { color: "#e2e8f0" } },
          tooltip: {
            callbacks: {
              title: (items) =>
                isDayMode && items.length ? minutesToLabel(items[0].parsed.x) : undefined,
              label: (item) =>
                `${item.dataset.label}: ${
                  item.dataset.unit === "kwh" ? fmtKwh(item.parsed.y) : fmtWatt(item.parsed.y)
                }`,
            },
          },
        },
      },
    });

  });
}

function setupRangeButtons() {
  const container = el("range-buttons");
  container.addEventListener("click", (e) => {
    const btn = e.target.closest("button[data-hours]");
    if (!btn) return;
    for (const b of container.querySelectorAll("button")) b.classList.remove("active");
    btn.classList.add("active");
    state.hours = Number(btn.dataset.hours);
    refreshChart();
  });
}

// --- Tagesvergleich: mehrere Tage auf einer festen 00:00-24:00-Achse ---

function minutesToLabel(minute) {
  const h = Math.floor(minute / 60);
  const m = minute % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

function shortDate(dateStr) {
  const [y, m, d] = dateStr.split("-");
  return `${d}.${m}.`;
}

// Klar unterscheidbare Farbpalette, eine feste Farbe pro Tag (statt
// verblassendem Farbverlauf) - bei mehr Tagen als Farben wird zyklisch
// wiederverwendet.
const DAY_COLORS = [
  "#60a5fa", // blau
  "#f87171", // rot
  "#4ade80", // gruen
  "#facc15", // gelb
  "#c084fc", // lila
  "#22d3ee", // cyan
  "#fb923c", // orange
  "#f472b6", // pink
  "#a3e635", // limette
  "#94a3b8", // grau-blau
];

function dayColor(index) {
  return DAY_COLORS[index % DAY_COLORS.length];
}

// Mehrere Kurven derselben Tagesfarbe (mehrere Geraete an einem Tag, siehe
// buildBatterySocDatasets) werden ueber den Strichstil unterschieden -
// durchgezogen fuers erste Geraet, gestrichelt fuers zweite usw., wie beim
// Tagesvergleich Solar (durchgezogen) vs. Batterie (gestrichelt).
const DEVICE_DASH_PATTERNS = [[], [6, 4], [2, 2], [10, 4, 2, 4]];

function deviceDashPattern(index) {
  return DEVICE_DASH_PATTERNS[index % DEVICE_DASH_PATTERNS.length];
}

function buildDayCompareDatasets(days, metric) {
  const datasets = [];
  const total = days.length;

  days.forEach((day, i) => {
    const isLatest = i === total - 1;
    const width = isLatest ? 2.5 : 1.5;
    const dateLabel = shortDate(day.date);
    // Farbe an die Aktualitaet koppeln (heute = 0, gestern = 1, ...) statt an
    // die absolute Listenposition. So hat der aktuellste Tag (heute) immer
    // dieselbe Farbe (der erste Palettenton, Blau) und jeder n-t-juengste Tag
    // dieselbe Farbe - unabhaengig davon, ob 3, 7, 14 oder 30 Tage angezeigt
    // werden. Das erleichtert das Vergleichen ueber die Zeitraeume hinweg.
    const colorIndex = total - 1 - i;

    if (metric === "pv") {
      datasets.push({
        label: dateLabel,
        data: day.points.map((p) => ({ x: p.minute, y: p.pv_power_w })),
        borderColor: dayColor(colorIndex),
        backgroundColor: "transparent",
        borderWidth: width,
        tension: 0.25,
        pointRadius: 0,
      });
    } else if (metric === "grid") {
      datasets.push({
        label: dateLabel,
        data: day.points.map((p) => ({ x: p.minute, y: p.grid_draw_power_w })),
        borderColor: dayColor(colorIndex),
        backgroundColor: "transparent",
        borderWidth: width,
        tension: 0.25,
        pointRadius: 0,
      });
    } else {
      // solar_battery: zwei Kurven pro Tag - durchgezogen = Solaranteil,
      // gestrichelt = Batterieanteil, jeweils in der gleichen Tagesfarbe.
      const color = dayColor(colorIndex);
      datasets.push({
        label: `${dateLabel} · Solar`,
        data: day.points.map((p) => ({ x: p.minute, y: p.home_from_solar_w })),
        borderColor: color,
        backgroundColor: "transparent",
        borderWidth: width,
        borderDash: [],
        tension: 0.25,
        pointRadius: 0,
      });
      datasets.push({
        label: `${dateLabel} · Batterie`,
        // Vorzeichenbehaftete Batterieleistung wie im Leistungsverlauf:
        // negativ = Laden, positiv = Entladen (statt nur des ins Haus
        // abgegebenen Anteils, der das Laden nicht zeigte).
        data: day.points.map((p) => ({ x: p.minute, y: p.battery_power_w })),
        borderColor: color,
        backgroundColor: "transparent",
        borderWidth: width,
        borderDash: [6, 4],
        tension: 0.25,
        pointRadius: 0,
      });
    }
  });

  return datasets;
}

function updateDayCompareHint(metric) {
  const hint = el("daycompare-hint");
  if (metric === "solar_battery") {
    hint.textContent =
      `Durchgezogene Linie = Hausverbrauch aus Solar, gestrichelte Linie (gleiche ` +
      `Farbe) = Batterieleistung (negativ = Laden, positiv = Entladen), wie im ` +
      `Leistungsverlauf. Nur bei live erfassten Daten verfügbar (nicht bei ` +
      `importierten Altdaten ohne Netzmessung) und auf ${SOLAR_BATTERY_MAX_DAYS} ` +
      `Tage begrenzt, damit die Legende lesbar bleibt.`;
  } else {
    hint.textContent =
      "Tipp: Auf einen Tag in der Legende klicken, um ihn ein- oder auszublenden – " +
      "hilfreich, um z.B. nur zwei bestimmte Tage gegenüberzustellen. Jeder Tag hat " +
      "eine eigene, feste Farbe (der aktuellste Tag etwas dicker gezeichnet).";
  }
}

async function refreshDayCompareChart() {
  return withLoading(["#daycompare-chart-wrapper"], async () => {
    const { metric, days } = state.dayCompare;
    const reqDeviceId = state.selectedDeviceId;
    const params = new URLSearchParams({
      days: String(days),
      bucket_minutes: "15",
    });
    if (state.selectedDeviceId) params.set("device_id", state.selectedDeviceId);

    const result = await fetchJson(`/api/readings/day-profile?${params.toString()}`);
    if (
      state.selectedDeviceId !== reqDeviceId ||
      state.dayCompare.metric !== metric ||
      state.dayCompare.days !== days
    )
      return;
    const datasets = buildDayCompareDatasets(result.days, metric);

    const yLabel = metric === "pv" ? "PV-Leistung" : metric === "grid" ? "Netzbezug" : "Solar / Batterie";

    if (state.dayCompare.chart) {
      state.dayCompare.chart.data.datasets = datasets;
      state.dayCompare.chart.update();
      return;
    }

    const ctx = el("daycompare-chart").getContext("2d");
    state.dayCompare.chart = new Chart(ctx, {
      type: "line",
      data: { datasets },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        events: chartEvents(),
        // Wie beim Leistungsverlauf: beim Hovern alle Tage an dieser Uhrzeit
        // anzeigen (nicht nur den naechsten Punkt), damit sich die Werte
        // vergleichen lassen.
        interaction: { mode: "index", intersect: false },
        scales: {
          x: {
            type: "linear",
            min: 0,
            max: 1440,
            ticks: {
              color: "#94a3b8",
              stepSize: 120,
              callback: (v) => minutesToLabel(v),
            },
            grid: { color: "#334155" },
            title: { display: true, text: "Uhrzeit", color: "#94a3b8" },
          },
          y: {
            ticks: { color: "#94a3b8", callback: (v) => fmtWatt(v) },
            grid: { color: "#334155" },
            title: { display: true, text: yLabel, color: "#94a3b8" },
          },
        },
        plugins: {
          legend: { labels: { color: "#e2e8f0", boxWidth: 20 } },
          tooltip: {
            itemSort: (a, b) => b.parsed.y - a.parsed.y,
            callbacks: {
              title: (items) => (items.length ? minutesToLabel(items[0].parsed.x) : ""),
              label: (item) => `${item.dataset.label}: ${fmtWatt(item.parsed.y)}`,
            },
          },
        },
      },
    });

  });
}

// Metrik (PV-Ertrag/Verbrauch aus Batterie & Solar/Verbrauch aus Netz) wird
// seit dem Ansichts-Flyout (siehe setupTrendSubView) nicht mehr ueber
// eigene Buttons gewaehlt, sondern kommt direkt aus state.dayCompare.metric -
// applySolarBatteryDayLimit() bleibt trotzdem eine eigene Funktion, weil sie
// sowohl beim Metrik- als auch beim Zeitraum-Wechsel gebraucht wird.
function applySolarBatteryDayLimit() {
  const dayContainer = el("daycompare-day-buttons");
  const isSolarBattery = state.dayCompare.metric === "solar_battery";
  for (const b of dayContainer.querySelectorAll("button")) {
    const days = Number(b.dataset.days);
    b.disabled = isSolarBattery && days > SOLAR_BATTERY_MAX_DAYS;
  }
  if (isSolarBattery && state.dayCompare.days > SOLAR_BATTERY_MAX_DAYS) {
    state.dayCompare.days = SOLAR_BATTERY_MAX_DAYS;
    for (const b of dayContainer.querySelectorAll("button")) {
      b.classList.toggle("active", Number(b.dataset.days) === SOLAR_BATTERY_MAX_DAYS);
    }
  }
}

function setupDayCompareControls() {
  const dayContainer = el("daycompare-day-buttons");

  dayContainer.addEventListener("click", (e) => {
    const btn = e.target.closest("button[data-days]");
    if (!btn || btn.disabled) return;
    for (const b of dayContainer.querySelectorAll("button")) b.classList.remove("active");
    btn.classList.add("active");
    state.dayCompare.days = Number(btn.dataset.days);
    refreshDayCompareChart().catch(console.error);
  });
}

// --- Ansichts-Auswahl "Verlauf"-Tab: Leistungsverlauf ODER Tagesvergleich
// (mit einer der drei Metriken) - es ist immer nur EIN Diagramm sichtbar,
// gesteuert ueber das Hover-Flyout-Menue am "Verlauf"-Reiter oben (siehe
// setupViewTabs/SUBVIEW_SETTERS) statt eines eigenen Dropdowns im
// Content-Bereich. ---

function applyTrendSubView(view) {
  const isPower = view === "power";
  const isYearCompare = view === "yearcompare";
  const isBatterySoc = view === "batterysoc";
  const isAutarky = view === "autarky";
  el("trend-view-power").classList.toggle("hidden", !isPower);
  el("trend-view-daycompare").classList.toggle(
    "hidden",
    isPower || isYearCompare || isBatterySoc || isAutarky
  );
  el("trend-view-yearcompare").classList.toggle("hidden", !isYearCompare);
  el("trend-view-batterysoc").classList.toggle("hidden", !isBatterySoc);
  el("trend-view-autarky").classList.toggle("hidden", !isAutarky);
}

function setTrendSubView(view) {
  state.subView.trend = view;
  applyTrendSubView(view);
  if (view === "power") {
    state.chart?.resize();
    refreshChart().catch(console.error);
    return;
  }
  if (view === "autarky") {
    state.autarky.chart?.resize();
    refreshAutarkyChart().catch(console.error);
    return;
  }
  if (view === "yearcompare") {
    state.yearCompare.chart?.resize();
    refreshYearCompareChart().catch(console.error);
    return;
  }
  if (view === "batterysoc") {
    state.batterySoc.chart?.resize();
    refreshBatterySocChart().catch(console.error);
    return;
  }
  state.dayCompare.metric = view; // "pv" | "solar_battery" | "grid"
  updateDayCompareHint(state.dayCompare.metric);
  applySolarBatteryDayLimit();
  // Bei Metrikwechsel muss der Chart neu aufgebaut werden (Achsentitel,
  // Anzahl Datasets pro Tag aendert sich zwischen 1 und 2) - das passiert
  // erst NACHDEM der Abschnitt sichtbar ist, damit Chart.js die richtige
  // Groesse ermitteln kann (ein waehrend "display:none" aufgebautes
  // Diagramm wuerde mit 0x0 Pixeln berechnet).
  if (state.dayCompare.chart) {
    state.dayCompare.chart.destroy();
    state.dayCompare.chart = null;
  }
  refreshDayCompareChart().catch(console.error);
}

function setupTrendSubView() {
  // Beim Einrichten nur die Sichtbarkeit anwenden (kein Fetch) - das
  // eigentliche Laden uebernimmt refreshTrendTab() beim ersten Oeffnen des
  // Tabs (siehe setupViewTabs/TAB_LOADERS), damit noch nie besuchte Tabs
  // weiterhin erst bei Bedarf laden.
  applyTrendSubView(state.subView.trend);
}

// --- Ansichts-Auswahl "Auswertungen"-Tab: Erzeugung je Tag, Tagesverbrauch
// oder Wechselrichter-Vergleich - immer nur EIN Diagramm sichtbar, gesteuert
// ueber das Flyout-Menue am Reiter (siehe setupViewTabs/SUBVIEW_SETTERS). ---

const EVALUATION_SUBVIEW_SECTIONS = {
  balance: () => el("evaluation-view-balance"),
  pvdaily: () => el("evaluation-view-pvdaily"),
  dailytotals: () => el("consumption-view-dailytotals"),
  hourly: () => el("hourly-section"),
  sizing: () => el("evaluation-view-sizing"),
};

function applyEvaluationSubView(view) {
  for (const [key, getSection] of Object.entries(EVALUATION_SUBVIEW_SECTIONS)) {
    getSection().classList.toggle("hidden", key !== view);
  }
}

function setEvaluationSubView(view) {
  state.subView.evaluation = view;
  applyEvaluationSubView(view);
  // Im Hintergrund erzeugte Diagramme (waehrend ihre Sektion "display:none"
  // war) auf die richtige Groesse bringen, siehe setForecastSubView().
  resizeTabCharts("evaluation");
}

function setupEvaluationSubView() {
  applyEvaluationSubView(state.subView.evaluation);
}

// --- Erzeugung je Tag: gestapeltes Saeulendiagramm der PV-Erzeugung (kWh)
// je Kalendertag, je Wechselrichter eine Farbe (dieselbe Zuordnung wie im
// Wechselrichter-Vergleich: Farbe nach Position des Geraets). ---

async function refreshPvDailyChart() {
  return withLoading(["#pvdaily-chart-wrapper"], async () => {
    const days = state.pvDaily.days;
    const deviceId = state.selectedDeviceId;
    const result = await fetchJson(`/api/readings/daily-pv-per-device?days=${days}`);
    if (state.pvDaily.days !== days || state.selectedDeviceId !== deviceId) return;
    const labels = result.days.map((d) => shortDate(d.date));

    // Farbe nach Position in der Gesamtliste, nicht in der gefilterten -
    // ein einzeln gewaehlter Wechselrichter behaelt so seine Farbe.
    const datasets = result.devices
      .map((device, i) => ({ device, i }))
      .filter(({ device }) => !deviceId || device.device_id === deviceId)
      .map(({ device, i }) => ({
        label: device.device_name,
        data: result.days.map((d) => d.values[device.device_id]),
        backgroundColor: dayColor(i),
        borderColor: dayColor(i),
        borderWidth: 1,
        borderRadius: 2,
        stack: "erzeugung",
      }));

    if (state.pvDaily.chart) {
      state.pvDaily.chart.data.labels = labels;
      state.pvDaily.chart.data.datasets = datasets;
      state.pvDaily.chart.update();
      return;
    }

    const ctx = el("pvdaily-chart").getContext("2d");
    state.pvDaily.chart = new Chart(ctx, {
      type: "bar",
      data: { labels, datasets },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        events: chartEvents(),
        interaction: { mode: "index", intersect: false },
        scales: {
          x: {
            stacked: true,
            ticks: { color: "#94a3b8", maxRotation: 0, autoSkip: true, maxTicksLimit: 16 },
            grid: { display: false },
          },
          y: {
            stacked: true,
            beginAtZero: true,
            ticks: { color: "#94a3b8", callback: (v) => `${v} kWh` },
            grid: { color: "#334155" },
            title: { display: true, text: "PV-Erzeugung (kWh)", color: "#94a3b8" },
          },
        },
        plugins: {
          legend: { labels: { color: "#e2e8f0" } },
          tooltip: {
            callbacks: {
              label: (item) =>
                item.parsed.y === null
                  ? `${item.dataset.label}: keine Daten`
                  : `${item.dataset.label}: ${item.parsed.y.toFixed(1)} kWh`,
              footer: (items) => {
                const total = items.reduce((sum, item) => sum + (item.parsed.y || 0), 0);
                return `Gesamt: ${total.toFixed(1)} kWh`;
              },
            },
          },
        },
      },
    });
  });
}

function setupPvDailyControls() {
  const container = el("pvdaily-day-buttons");
  container.addEventListener("click", (e) => {
    const btn = e.target.closest("button[data-days]");
    if (!btn) return;
    for (const b of container.querySelectorAll("button")) b.classList.remove("active");
    btn.classList.add("active");
    state.pvDaily.days = Number(btn.dataset.days);
    refreshPvDailyChart().catch(console.error);
  });
}

// --- Speicher-Erweiterung: simulierter zusaetzlich vermiedener Netzbezug
// bei +1 / +2 Speichermodulen (Backend: battery_sizing.py). Hausweit, daher
// unabhaengig vom oben gewaehlten Wechselrichter. Monate ohne Messdaten
// bleiben sichtbar leer statt hochgerechnet zu werden. ---

const SIZING_COLORS = ["#60a5fa", "#c084fc"];
const SIZING_USAGE_KEYS = ["unused", "partial", "full", "multi"];
const MONTH_NAMES = ["Jan", "Feb", "Mär", "Apr", "Mai", "Jun", "Jul", "Aug", "Sep", "Okt", "Nov", "Dez"];

function fmtMonth(month) {
  const [y, m] = month.split("-");
  return `${MONTH_NAMES[Number(m) - 1]} ${y}`;
}

function shiftMonth(month, delta) {
  const [y, m] = month.split("-").map(Number);
  const index = y * 12 + (m - 1) + delta;
  return `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, "0")}`;
}

// Monatsachse: mindestens die letzten 12 Monate bis zum juengsten Monat mit
// Daten, bei laengerer Historie entsprechend weiter zurueck.
function sizingMonthAxis(months) {
  if (!months.length) return [];
  const last = months[months.length - 1].month;
  let current = [months[0].month, shiftMonth(last, -11)].sort()[0];
  const axis = [];
  while (current <= last) {
    axis.push(current);
    current = shiftMonth(current, 1);
  }
  return axis;
}

function sizingVariantName(variant) {
  const modules = variant.extra_modules === 1 ? "Modul" : "Module";
  return `+${variant.extra_modules} ${modules} (${variant.nominal_kwh.toFixed(2)} kWh)`;
}

function fillList(id, items) {
  const list = el(id);
  list.replaceChildren(
    ...items.map((text) => {
      const li = document.createElement("li");
      li.textContent = text;
      return li;
    })
  );
}

function renderSizingKpis(data) {
  const fullYear = data.coverage.full_year;
  const bucket = fullYear ? data.last_365_days : data.total;
  const period = fullYear ? "letzte 365 Tage" : `bisher, ${bucket.days} Tage`;
  const tiles = data.variants
    .filter((v) => v.extra_modules > 0)
    .map((variant, i) => {
      const avoided = bucket.avoided_kwh[i];
      const share = bucket.base_grid_kwh > 0 ? (100 * avoided) / bucket.base_grid_kwh : null;
      return {
        title: sizingVariantName(variant),
        value: fmtKwh(avoided),
        detail: [
          `weniger Netzbezug (${period})`,
          share === null ? null : `${share.toFixed(0)} % des nachgerechneten Netzbezugs`,
          `${fmtKwh(bucket.feed_in_reduction_kwh[i])} weniger Einspeisung`,
        ],
      };
    });
  tiles.push({
    title: "Netzbezug ohne Erweiterung",
    value: fmtKwh(bucket.base_grid_kwh),
    detail: [`nachgerechnet mit dem jetzigen Speicher (${data.variants[0].nominal_kwh.toFixed(2)} kWh)`, period],
  });

  el("sizing-kpis").replaceChildren(
    ...tiles.map((tile) => {
      const box = document.createElement("div");
      box.className = "sizing-kpi";
      const title = document.createElement("strong");
      title.textContent = tile.title;
      const value = document.createElement("span");
      value.className = "sizing-kpi-value";
      value.textContent = tile.value;
      box.append(title, value);
      for (const line of tile.detail.filter(Boolean)) {
        const span = document.createElement("span");
        span.className = "muted";
        span.textContent = line;
        box.append(span);
      }
      return box;
    })
  );
}

function renderSizingChart(data, axis, byMonth) {
  const labels = axis.map(fmtMonth);
  const datasets = data.variants
    .filter((v) => v.extra_modules > 0)
    .map((variant, i) => ({
      label: sizingVariantName(variant),
      data: axis.map((m) => byMonth[m]?.avoided_kwh[i] ?? null),
      backgroundColor: SIZING_COLORS[i],
      borderColor: SIZING_COLORS[i],
      borderWidth: 1,
      borderRadius: 2,
    }));

  if (state.batterySizing.chart) {
    state.batterySizing.chart.data.labels = labels;
    state.batterySizing.chart.data.datasets = datasets;
    state.batterySizing.chart.update();
    return;
  }

  state.batterySizing.chart = new Chart(el("sizing-chart").getContext("2d"), {
    type: "bar",
    data: { labels, datasets },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      events: chartEvents(),
      interaction: { mode: "index", intersect: false },
      scales: {
        x: { ticks: { color: "#94a3b8", maxRotation: 0, autoSkip: true }, grid: { display: false } },
        y: {
          beginAtZero: true,
          ticks: { color: "#94a3b8", callback: (v) => `${v} kWh` },
          grid: { color: "#334155" },
          title: { display: true, text: "Vermiedener Netzbezug (kWh)", color: "#94a3b8" },
        },
      },
      plugins: {
        legend: { labels: { color: "#e2e8f0" } },
        tooltip: {
          callbacks: {
            label: (item) =>
              item.parsed.y === null
                ? `${item.dataset.label}: keine Daten`
                : `${item.dataset.label}: ${item.parsed.y.toFixed(1)} kWh`,
            footer: (items) => {
              const month = state.batterySizing.byMonth[state.batterySizing.axis[items[0]?.dataIndex]];
              return month ? `${month.days} Tage mit Daten` : "keine Messdaten";
            },
          },
        },
      },
    },
  });
}

// Ein Tag zaehlt als "mit Einfluss", wenn ein groesserer Speicher dort
// spuerbar Netzbezug vermieden haette (in der Anzeige mindestens 0.1 kWh).
const SIZING_DAY_INFLUENCE_KWH = 0.05;
// Spalten der Monatstabelle: Monat, Tage, Tage > 0.5 kWh, 2x vermieden,
// 2x vier Nutzungsstufen.
const SIZING_MONTH_COLUMNS = 13;

function sizingInfluenceDays(data) {
  const byMonth = {};
  for (const day of data.daily ?? []) {
    if (Math.max(...day.avoided_kwh) < SIZING_DAY_INFLUENCE_KWH) continue;
    (byMonth[day.date.slice(0, 7)] ??= []).push(day);
  }
  return byMonth;
}

function sizingRow(cells, className) {
  const tr = document.createElement("tr");
  if (className) tr.className = className;
  cells.forEach((text, i) => {
    const td = document.createElement("td");
    td.textContent = text;
    // Erste Spalte jeder Nutzungsgruppe optisch absetzen.
    if (i === 5 || i === 9) td.classList.add("sizing-group-start");
    tr.append(td);
  });
  return tr;
}

// Nutzungsstufen eines Tages: in der Spalte seiner Stufe der Anteil der
// genutzten Zusatzkapazitaet, die anderen drei Spalten bleiben leer.
function dayUsageCells(day, i) {
  return SIZING_USAGE_KEYS.map((key) =>
    day.usage[i] === key ? `${Math.round(day.usage_ratio[i] * 100)} %` : ""
  );
}

function renderSizingTables(data, axis, byMonth) {
  const influence = sizingInfluenceDays(data);
  const expanded = state.batterySizing.expanded;
  const rows = [];
  for (const month of axis) {
    const entry = byMonth[month];
    if (!entry) {
      const tr = sizingRow([fmtMonth(month), "keine Daten"], "sizing-row-empty");
      tr.lastChild.colSpan = SIZING_MONTH_COLUMNS - 1;
      rows.push(tr);
      continue;
    }
    const days = influence[month] ?? [];
    const isOpen = days.length > 0 && expanded.has(month);
    const marker = days.length ? (isOpen ? "▾ " : "▸ ") : "";
    const tr = sizingRow([
      marker + fmtMonth(month),
      entry.complete_days === entry.days ? `${entry.days}` : `${entry.days} (${entry.complete_days} vollständig)`,
      String(entry.grid_days_over_threshold),
      fmtKwh(entry.avoided_kwh[0]),
      fmtKwh(entry.avoided_kwh[1]),
      ...SIZING_USAGE_KEYS.map((key) => String(entry.usage[0][key])),
      ...SIZING_USAGE_KEYS.map((key) => String(entry.usage[1][key])),
    ]);
    if (days.length) {
      tr.classList.add("sizing-row-expandable");
      tr.dataset.month = month;
      tr.tabIndex = 0;
      tr.setAttribute("aria-expanded", String(isOpen));
      tr.title = isOpen ? "Tage ausblenden" : "Tage anzeigen, an denen ein größerer Speicher geholfen hätte";
    }
    rows.push(tr);
    if (isOpen) {
      for (const day of days) {
        rows.push(sizingRow([
          shortDate(day.date) + day.date.slice(0, 4),
          "",
          day.measured_grid_kwh === null ? "–" : `${fmtKwh(day.measured_grid_kwh)} gemessen`,
          fmtKwh(day.avoided_kwh[0]),
          fmtKwh(day.avoided_kwh[1]),
          ...dayUsageCells(day, 0),
          ...dayUsageCells(day, 1),
        ], "sizing-row-day"));
      }
    }
  }
  el("sizing-month-body").replaceChildren(...rows);

  // Gemessene Tage mit Netzbezug zum Vergleich: nicht jeder davon haette
  // sich mit mehr Speicher vermeiden lassen (z.B. wenn schon der jetzige
  // Speicher vorher nicht voll wurde).
  el("sizing-grid-days").textContent =
    `Zum Vergleich: an ${data.total.grid_days_over_threshold} von ${data.total.days} Tagen wurden gemessen mehr als `
    + `${data.grid_day_threshold_kwh} kWh aus dem Netz bezogen. Nicht an jedem dieser Tage hätte ein größerer `
    + "Speicher geholfen – etwa wenn schon der jetzige Speicher vorher nicht voll wurde.";

  el("sizing-extra-capacity").textContent = data.extra_usable_kwh
    .map((kwh, i) => `${kwh.toFixed(2)} kWh bei +${i + 1}`)
    .join(", ");
  el("sizing-usage-body").replaceChildren(
    ...data.variants
      .filter((v) => v.extra_modules > 0)
      .map((variant, i) => {
        const tr = document.createElement("tr");
        for (const text of [sizingVariantName(variant), ...SIZING_USAGE_KEYS.map((k) => String(data.total.usage[i][k]))]) {
          const td = document.createElement("td");
          td.textContent = text;
          tr.append(td);
        }
        return tr;
      })
  );
}

function renderSizingBoxes(data) {
  const box = el("sizing-financial");
  const f = data.financial;
  if (!f) {
    const p = document.createElement("p");
    p.className = "muted";
    p.textContent =
      "Offen – Strompreis, Einspeisevergütung und Erweiterungskosten im Admin-Bereich eintragen.";
    box.replaceChildren(p);
    return;
  }
  const list = document.createElement("ul");
  f.variants.forEach((variant, i) => {
    const li = document.createElement("li");
    const name = sizingVariantName(data.variants[i + 1]);
    const payback = variant.payback_years !== null
      ? `Amortisation nach ${variant.payback_years.toFixed(1)} Jahren`
      : f.full_year
        ? "keine Amortisation berechenbar"
        : "Amortisation erst mit einem vollen Jahr Daten";
    li.textContent = `${name}: ${variant.savings_eur.toFixed(0)} € Ersparnis${f.full_year ? " pro Jahr" : " im bisherigen Zeitraum"}`
      + (variant.cost_eur === null ? "" : ` bei ${variant.cost_eur.toFixed(0)} € Kosten – ${payback}`);
    list.append(li);
  });
  const note = document.createElement("p");
  note.className = "muted";
  note.textContent = `Strompreis ${f.price_ct_per_kwh} ct/kWh, Einspeisevergütung ${f.feed_in_ct_per_kwh} ct/kWh; entgangene Einspeisung ist abgezogen.`;
  box.replaceChildren(list, note);
}

function renderBatterySizing(data) {
  if (!data?.variants) {
    el("sizing-coverage").textContent = "Keine Daten verfügbar.";
    return;
  }
  const cov = data.coverage;
  el("sizing-coverage").textContent = cov.days
    ? `Datenbasis: ${cov.days} Tage (${shortDate(cov.first_day)}${cov.first_day.slice(0, 4)} bis ${shortDate(cov.last_day)}${cov.last_day.slice(0, 4)}), davon ${cov.complete_days} vollständig.`
      + (cov.full_year ? "" : " Noch kein volles Jahr – Jahreszeiten ohne Daten fehlen in der Bewertung.")
    : "Noch keine abgeschlossenen Tage mit Messdaten.";

  const byMonth = Object.fromEntries(data.months.map((m) => [m.month, m]));
  const axis = sizingMonthAxis(data.months);
  // Fuer den Tooltip des (nur einmal erzeugten) Diagramms.
  state.batterySizing.byMonth = byMonth;
  state.batterySizing.axis = axis;
  renderSizingKpis(data);
  renderSizingChart(data, axis, byMonth);
  renderSizingTables(data, axis, byMonth);
  renderSizingBoxes(data);
  fillList("sizing-assumptions", data.assumptions);
}

function toggleSizingMonth(row) {
  const month = row?.dataset.month;
  if (!month || !state.batterySizing.data) return;
  const expanded = state.batterySizing.expanded;
  if (expanded.has(month)) expanded.delete(month);
  else expanded.add(month);
  renderSizingTables(state.batterySizing.data, state.batterySizing.axis, state.batterySizing.byMonth);
}

function setupSizingTable() {
  const body = el("sizing-month-body");
  body.addEventListener("click", (e) => toggleSizingMonth(e.target.closest("tr.sizing-row-expandable")));
  body.addEventListener("keydown", (e) => {
    if (e.key !== "Enter" && e.key !== " ") return;
    const row = e.target.closest("tr.sizing-row-expandable");
    if (!row) return;
    e.preventDefault();
    toggleSizingMonth(row);
    body.querySelector(`tr[data-month="${row.dataset.month}"]`)?.focus();
  });
}

async function refreshBatterySizing() {
  return withLoading(["#sizing-chart-wrapper"], async () => {
    const data = await fetchJson("/api/readings/battery-sizing");
    state.batterySizing.data = data;
    renderBatterySizing(data);
  });
}

// --- Energiebilanz: Erzeugung und Hausverbrauch nach Quelle je Jahr oder
// Monat, als Kennzahlen mit Anteilsbalken statt Diagramm, dazu eine
// Vergleichstabelle. Das Backend liefert Monatswerte
// (/api/readings/energy-balance), Jahre werden hier zusammengefasst.
// Hausweit, daher unabhaengig vom oben gewaehlten Wechselrichter. ---

const BALANCE_SUM_FIELDS = [
  "pv_kwh",
  "feed_in_kwh",
  "battery_charge_kwh",
  "battery_discharge_kwh",
  "home_pv_kwh",
  "home_battery_kwh",
  "home_grid_kwh",
  "autarky_home_kwh",
  "autarky_grid_kwh",
];

const BALANCE_HOME_PARTS = [
  { key: "home_pv_kwh", label: "Direkt von der PV-Anlage", short: "PV", color: "#60a5fa" },
  { key: "home_battery_kwh", label: "Aus dem Speicher", short: "Speicher", color: "#c084fc" },
  { key: "home_grid_kwh", label: "Aus dem Netz", short: "Netz", color: "#facc15" },
];

const BALANCE_MONTH_LONG = [
  "Januar", "Februar", "März", "April", "Mai", "Juni",
  "Juli", "August", "September", "Oktober", "November", "Dezember",
];

// Große Jahreswerte ohne Nachkommastelle, kleine Monatswerte mit einer.
function fmtBalanceKwh(value) {
  if (value === null || value === undefined) return "–";
  return (Math.abs(value) >= 100 ? Math.round(value) : value.toFixed(1)) + " kWh";
}

function fmtShare(part, total) {
  if (part === null || part === undefined || !total) return "–";
  return Math.round((100 * part) / total) + " %";
}

function balancePeriodLabel(granularity, key) {
  if (granularity === "year") return key;
  const [y, m] = key.split("-");
  return `${BALANCE_MONTH_LONG[Number(m) - 1]} ${y}`;
}

// Fasst Monatswerte zu einem Zeitraum zusammen. Ein Feld bleibt null, wenn
// es in keinem der Monate einen Wert hatte (statt 0).
function sumBalanceMonths(months) {
  const result = { days: 0, days_total: 0 };
  for (const field of BALANCE_SUM_FIELDS) result[field] = null;
  for (const m of months) {
    result.days += m.days;
    result.days_total += m.days_in_month;
    for (const field of BALANCE_SUM_FIELDS) {
      if (m[field] !== null && m[field] !== undefined) result[field] = (result[field] ?? 0) + m[field];
    }
  }
  const parts = BALANCE_HOME_PARTS.map((p) => result[p.key]);
  result.home_kwh = parts.some((v) => v !== null) ? parts.reduce((a, v) => a + (v ?? 0), 0) : null;
  return result;
}

// Wie die Autarkie-Ansicht (Backend _autarky_percent_rounded_kwh):
// Verbrauch und Netzbezug vorher auf ganze kWh runden.
function balanceAutarky(p) {
  if (p.autarky_home_kwh === null) return null;
  const home = Math.floor(p.autarky_home_kwh + 0.5);
  const grid = Math.floor(p.autarky_grid_kwh + 0.5);
  return home > 0 ? (100 * (home - grid)) / home : null;
}

// Anteil der Erzeugung, der nicht eingespeist wurde.
function balanceSelfUse(p) {
  if (!p.pv_kwh || p.feed_in_kwh === null) return null;
  return Math.max(0, Math.min(100, (100 * (p.pv_kwh - p.feed_in_kwh)) / p.pv_kwh));
}

// Alle Zeitraeume einer Granularitaet: {key -> {months, days_total, ...summe}}.
function balancePeriods(data, granularity) {
  const groups = new Map();
  for (const m of data.months) {
    const key = granularity === "year" ? m.month.slice(0, 4) : m.month;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(m);
  }
  const periods = new Map();
  for (const [key, months] of groups) {
    const sum = sumBalanceMonths(months);
    // Ein Jahr umfasst immer 12 Monate, auch wenn nicht alle Daten haben.
    if (granularity === "year") {
      const y = Number(key);
      sum.days_total = (y % 4 === 0 && (y % 100 !== 0 || y % 400 === 0)) ? 366 : 365;
    }
    periods.set(key, sum);
  }
  return periods;
}

function balanceIsRunning(granularity, key, today) {
  return today.startsWith(granularity === "year" ? key : key + "-");
}

function balanceIsComplete(p, granularity, key, today) {
  return p.days === p.days_total && !balanceIsRunning(granularity, key, today);
}

// Vergleichszeitraum ein Jahr frueher (Vorjahr bzw. gleicher Monat im Vorjahr).
function balancePreviousKey(granularity, key) {
  if (granularity === "year") return String(Number(key) - 1);
  return `${Number(key.slice(0, 4)) - 1}${key.slice(4)}`;
}

function balanceDelta(current, previous) {
  if (current === null || !previous) return null;
  return (100 * (current - previous)) / previous;
}

function balanceEl(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

// Horizontaler Anteilsbalken. `scale` (0..1) verkuerzt den ganzen Balken,
// damit Tabellenzeilen untereinander vergleichbar sind.
function balanceBar(segments, total, scale = 1) {
  const bar = balanceEl("div", "balance-bar");
  bar.style.width = `${Math.max(0, Math.min(1, scale)) * 100}%`;
  if (!total) return bar;
  for (const seg of segments) {
    if (!seg.value || seg.value <= 0) continue;
    const part = balanceEl("span", "balance-bar-seg");
    part.style.width = `${(100 * seg.value) / total}%`;
    part.style.background = seg.color;
    part.title = `${seg.label}: ${fmtBalanceKwh(seg.value)} (${fmtShare(seg.value, total)})`;
    bar.append(part);
  }
  return bar;
}

function balanceLegend(segments, total) {
  const list = balanceEl("ul", "balance-legend");
  for (const seg of segments) {
    const li = balanceEl("li");
    const dot = balanceEl("span", "balance-dot");
    dot.style.background = seg.color;
    li.append(
      dot,
      balanceEl("span", "balance-legend-label", seg.label),
      balanceEl("span", "balance-legend-value", fmtBalanceKwh(seg.value)),
      balanceEl("span", "balance-legend-share", fmtShare(seg.value, total))
    );
    list.append(li);
  }
  return list;
}

function balanceCard(node, { title, total, deltaText, segments, base }) {
  const head = balanceEl("div", "balance-card-head");
  head.append(balanceEl("h3", null, title), balanceEl("span", "balance-card-total", fmtBalanceKwh(total)));
  const children = [head];
  if (deltaText) children.push(balanceEl("p", "balance-delta muted", deltaText));
  children.push(balanceBar(segments, base), balanceLegend(segments, base));
  node.replaceChildren(...children);
}

function balanceGenerationSegments(p) {
  const segments = [
    { label: "Direkt im Haus verbraucht", value: p.home_pv_kwh, color: "#60a5fa" },
    { label: "In den Speicher geladen", value: p.battery_charge_kwh, color: "#c084fc" },
    { label: "Ins Netz eingespeist", value: p.feed_in_kwh, color: "#2dd4bf" },
  ];
  const used = segments.reduce((a, s) => a + (s.value ?? 0), 0);
  const rest = (p.pv_kwh ?? 0) - used;
  // Nur nennenswerte Reste zeigen; ein Minus entsteht, wenn der Speicher
  // auch aus dem Netz geladen wurde.
  if (p.pv_kwh && rest > 0.01 * p.pv_kwh) {
    segments.push({ label: "Wandlungsverluste & Sonstiges", value: rest, color: "#475569" });
  }
  return { segments, base: Math.max(p.pv_kwh ?? 0, used) };
}

function balanceDeltaText(granularity, key, periods, today, getValue) {
  const prevKey = balancePreviousKey(granularity, key);
  const current = periods.get(key);
  const previous = periods.get(prevKey);
  if (!previous) return null;
  if (!balanceIsComplete(current, granularity, key, today) || !balanceIsComplete(previous, granularity, prevKey, today)) {
    return null;
  }
  const delta = balanceDelta(getValue(current), getValue(previous));
  if (delta === null) return null;
  const sign = delta > 0 ? "+" : delta < 0 ? "−" : "±";
  return `${sign}${Math.abs(Math.round(delta))} % gegenüber ${balancePeriodLabel(granularity, prevKey)} (${fmtBalanceKwh(getValue(previous))})`;
}

function renderBalanceDetail(periods, granularity, key, today) {
  const p = periods.get(key);
  const label = balancePeriodLabel(granularity, key);
  let coverage;
  if (balanceIsRunning(granularity, key, today)) {
    coverage = `${label} läuft noch – Stand heute, ${p.days} von ${p.days_total} Tagen erfasst.`;
  } else if (p.days < p.days_total) {
    coverage = `${label}: nur ${p.days} von ${p.days_total} Tagen erfasst – die Summen sind entsprechend kleiner.`;
  } else {
    coverage = `${label}: alle ${p.days} Tage erfasst.`;
  }
  el("balance-coverage").textContent = coverage;

  const homeSegments = BALANCE_HOME_PARTS.map((part) => ({ label: part.label, value: p[part.key], color: part.color }));
  balanceCard(el("balance-consumption"), {
    title: "Hausverbrauch",
    total: p.home_kwh,
    deltaText: balanceDeltaText(granularity, key, periods, today, (x) => x.home_kwh),
    segments: homeSegments,
    base: p.home_kwh,
  });
  const gen = balanceGenerationSegments(p);
  balanceCard(el("balance-generation"), {
    title: "Erzeugt",
    total: p.pv_kwh,
    deltaText: balanceDeltaText(granularity, key, periods, today, (x) => x.pv_kwh),
    segments: gen.segments,
    base: gen.base,
  });

  const kpis = [
    { title: "Autarkiegrad", value: fmtPercent(balanceAutarky(p)), hint: "Verbrauch ohne Netzbezug" },
    { title: "Eigenverbrauch", value: fmtPercent(balanceSelfUse(p)), hint: "Anteil der Erzeugung, der nicht eingespeist wurde" },
    { title: "Speicher geladen", value: fmtBalanceKwh(p.battery_charge_kwh), hint: "Energie in den Speicher" },
    { title: "Speicher entladen", value: fmtBalanceKwh(p.battery_discharge_kwh), hint: "Energie aus dem Speicher" },
  ];
  el("balance-kpis").replaceChildren(
    ...kpis.map((k) => {
      const box = balanceEl("div", "sizing-kpi");
      box.append(balanceEl("strong", null, k.title), balanceEl("span", "sizing-kpi-value", k.value), balanceEl("span", "muted", k.hint));
      return box;
    })
  );
}

// Zeilen der Vergleichstabelle: im Jahresmodus alle Jahre, im Monatsmodus
// alle Monate des gewaehlten Jahres und darunter derselbe Monat in den
// anderen Jahren.
function balanceTableGroups(periods, granularity, key) {
  const keys = [...periods.keys()].sort();
  if (granularity === "year") return [{ title: null, keys }];
  const year = key.slice(0, 4);
  const month = key.slice(5);
  const groups = [{ title: null, keys: keys.filter((k) => k.startsWith(year + "-")) }];
  const sameMonth = keys.filter((k) => k.endsWith("-" + month) && !k.startsWith(year + "-"));
  if (sameMonth.length) {
    groups.push({ title: `${BALANCE_MONTH_LONG[Number(month) - 1]} in anderen Jahren`, keys: sameMonth });
  }
  return groups;
}

function renderBalanceTable(periods, granularity, key, today) {
  el("balance-compare-title").textContent =
    granularity === "year" ? "Jahre im Vergleich" : `Monate ${key.slice(0, 4)} im Vergleich`;
  const groups = balanceTableGroups(periods, granularity, key);
  const shown = groups.flatMap((g) => g.keys);
  const maxHome = Math.max(0, ...shown.map((k) => periods.get(k).home_kwh ?? 0));

  const rows = [];
  for (const group of groups) {
    if (group.title) {
      const tr = balanceEl("tr", "balance-row-group");
      const td = balanceEl("td", null, group.title);
      td.colSpan = 9;
      tr.append(td);
      rows.push(tr);
    }
    for (const k of group.keys) {
      const p = periods.get(k);
      const tr = balanceEl("tr", "balance-row");
      tr.dataset.period = k;
      tr.tabIndex = 0;
      if (k === key) tr.classList.add("balance-row-active");
      let label = granularity === "year" ? k : fmtMonth(k);
      if (balanceIsRunning(granularity, k, today)) label += " (läuft)";
      else if (p.days < p.days_total) label += " (lückenhaft)";
      const mix = balanceEl("td", "balance-mix-col");
      mix.append(
        balanceBar(
          BALANCE_HOME_PARTS.map((part) => ({ label: part.short, value: p[part.key], color: part.color })),
          p.home_kwh,
          maxHome ? (p.home_kwh ?? 0) / maxHome : 0
        )
      );
      const cells = [
        balanceEl("td", null, label),
        balanceEl("td", null, fmtBalanceKwh(p.home_kwh)),
        mix,
        ...BALANCE_HOME_PARTS.map((part) => {
          const td = balanceEl("td", null, fmtBalanceKwh(p[part.key]));
          td.append(balanceEl("small", "muted", " " + fmtShare(p[part.key], p.home_kwh)));
          return td;
        }),
        balanceEl("td", null, fmtPercent(balanceAutarky(p))),
        balanceEl("td", "sizing-group-start", fmtBalanceKwh(p.pv_kwh)),
        balanceEl("td", null, fmtBalanceKwh(p.feed_in_kwh)),
      ];
      tr.append(...cells);
      rows.push(tr);
    }
  }
  el("balance-body").replaceChildren(...rows);
}

function renderBalancePeriodSelect(keys, granularity, key) {
  const select = el("balance-period");
  select.replaceChildren(
    ...[...keys].reverse().map((k) => {
      const opt = document.createElement("option");
      opt.value = k;
      opt.textContent = balancePeriodLabel(granularity, k);
      return opt;
    })
  );
  select.value = key;
  const index = keys.indexOf(key);
  el("balance-prev").disabled = index <= 0;
  el("balance-next").disabled = index >= keys.length - 1;
}

function renderEnergyBalance() {
  const b = state.energyBalance;
  const data = b.data;
  for (const btn of document.querySelectorAll("#balance-granularity-buttons button")) {
    btn.classList.toggle("active", btn.dataset.granularity === b.granularity);
  }
  const hasData = !!data?.months?.length;
  el("balance-cards").classList.toggle("hidden", !hasData);
  el("balance-kpis").classList.toggle("hidden", !hasData);
  if (!hasData) {
    el("balance-coverage").textContent = "Noch keine Messdaten vorhanden.";
    el("balance-period").replaceChildren();
    el("balance-body").replaceChildren();
    return;
  }
  const periods = balancePeriods(data, b.granularity);
  const keys = [...periods.keys()].sort();
  if (!periods.has(b.period)) b.period = keys[keys.length - 1];
  renderBalancePeriodSelect(keys, b.granularity, b.period);
  renderBalanceDetail(periods, b.granularity, b.period, data.today);
  renderBalanceTable(periods, b.granularity, b.period, data.today);
}

function setBalancePeriod(key) {
  state.energyBalance.period = key;
  renderEnergyBalance();
}

function setBalanceGranularity(granularity) {
  const b = state.energyBalance;
  if (b.granularity === granularity) return;
  const months = (b.data?.months ?? []).map((m) => m.month);
  if (granularity === "year") {
    b.period = b.period?.slice(0, 4) ?? null;
  } else {
    // Beim Wechsel auf Monate: letzten Monat des gewaehlten Jahres zeigen.
    const inYear = months.filter((m) => b.period && m.startsWith(b.period + "-"));
    b.period = inYear[inYear.length - 1] ?? null;
  }
  b.granularity = granularity;
  renderEnergyBalance();
}

function stepBalancePeriod(delta) {
  const keys = [...el("balance-period").options].map((o) => o.value).reverse();
  const next = keys[keys.indexOf(state.energyBalance.period) + delta];
  if (next) setBalancePeriod(next);
}

function setupEnergyBalanceControls() {
  el("balance-granularity-buttons").addEventListener("click", (e) => {
    const btn = e.target.closest("button[data-granularity]");
    if (btn) setBalanceGranularity(btn.dataset.granularity);
  });
  el("balance-period").addEventListener("change", (e) => setBalancePeriod(e.target.value));
  el("balance-prev").addEventListener("click", () => stepBalancePeriod(-1));
  el("balance-next").addEventListener("click", () => stepBalancePeriod(1));
  const body = el("balance-body");
  body.addEventListener("click", (e) => {
    const row = e.target.closest("tr.balance-row");
    if (row) setBalancePeriod(row.dataset.period);
  });
  body.addEventListener("keydown", (e) => {
    if (e.key !== "Enter" && e.key !== " ") return;
    const row = e.target.closest("tr.balance-row");
    if (!row) return;
    e.preventDefault();
    setBalancePeriod(row.dataset.period);
    body.querySelector(`tr[data-period="${row.dataset.period}"]`)?.focus();
  });
}

async function refreshEnergyBalance() {
  return withLoading(["#balance-cards"], async () => {
    state.energyBalance.data = await fetchJson("/api/readings/energy-balance");
    renderEnergyBalance();
  });
}

// --- Tagesverbrauch: gestapeltes Saeulendiagramm mit taeglichen kWh-Summen,
// eingefaerbt nach Deckungsanteil (PV/Speicher/Netz). Hausverbrauch ist eine
// hausweite Groesse (siehe refreshLiveCards) - der Endpunkt liefert daher
// immer die ueber alle Wechselrichter korrigierte Gesamt-Aufteilung,
// unabhaengig davon, welcher Tab oben ausgewaehlt ist. ---

const DAILY_BREAKDOWN_COLORS = {
  pv: "#60a5fa",
  battery: "#c084fc",
  grid: "#facc15",
};

async function refreshDailyTotalsChart() {
  return withLoading(["#dailytotals-chart-wrapper"], async () => {
    const reqDays = state.dailyTotals.days;
    const params = new URLSearchParams({ days: String(state.dailyTotals.days) });
    const result = await fetchJson(`/api/readings/daily-home-breakdown?${params.toString()}`);
    if (state.dailyTotals.days !== reqDays) return;
    const labels = result.days.map((d) => shortDate(d.date));

    const datasets = [
      {
        label: "Aus PV",
        data: result.days.map((d) => d.pv_kwh),
        backgroundColor: DAILY_BREAKDOWN_COLORS.pv + "99",
        borderColor: DAILY_BREAKDOWN_COLORS.pv,
        borderWidth: 1,
        stack: "verbrauch",
      },
      {
        label: "Aus Speicher",
        data: result.days.map((d) => d.battery_kwh),
        backgroundColor: DAILY_BREAKDOWN_COLORS.battery + "99",
        borderColor: DAILY_BREAKDOWN_COLORS.battery,
        borderWidth: 1,
        stack: "verbrauch",
      },
      {
        label: "Aus Netz",
        data: result.days.map((d) => d.grid_kwh),
        backgroundColor: DAILY_BREAKDOWN_COLORS.grid + "99",
        borderColor: DAILY_BREAKDOWN_COLORS.grid,
        borderWidth: 1,
        stack: "verbrauch",
      },
    ];

    if (state.dailyTotals.chart) {
      state.dailyTotals.chart.data.labels = labels;
      state.dailyTotals.chart.data.datasets = datasets;
      state.dailyTotals.chart.update();
      return;
    }

    const ctx = el("dailytotals-chart").getContext("2d");
    state.dailyTotals.chart = new Chart(ctx, {
      type: "bar",
      data: { labels, datasets },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        events: chartEvents(),
        interaction: { mode: "index", intersect: false },
        scales: {
          x: {
            stacked: true,
            ticks: { color: "#94a3b8", maxRotation: 0, autoSkip: true, maxTicksLimit: 20 },
            grid: { display: false },
          },
          y: {
            stacked: true,
            ticks: { color: "#94a3b8", callback: (v) => `${v} kWh` },
            grid: { color: "#334155" },
            title: { display: true, text: "Hausverbrauch (kWh)", color: "#94a3b8" },
          },
        },
        plugins: {
          legend: { labels: { color: "#e2e8f0" } },
          tooltip: {
            callbacks: {
              label: (item) =>
                item.parsed.y === null
                  ? `${item.dataset.label}: keine Daten`
                  : `${item.dataset.label}: ${item.parsed.y.toFixed(1)} kWh`,
              footer: (items) => {
                const total = items.reduce((sum, item) => sum + (item.parsed.y || 0), 0);
                return `Gesamt: ${total.toFixed(1)} kWh`;
              },
            },
          },
        },
      },
    });

  });
}

function setupDailyTotalsControls() {
  const container = el("dailytotals-day-buttons");
  container.addEventListener("click", (e) => {
    const btn = e.target.closest("button[data-days]");
    if (!btn) return;
    for (const b of container.querySelectorAll("button")) b.classList.remove("active");
    btn.classList.add("active");
    state.dailyTotals.days = Number(btn.dataset.days);
    refreshDailyTotalsChart().catch(console.error);
  });
}

// --- Jahresvergleich: PV-Erzeugung je Kalendermonat oder ISO-Kalenderwoche,
// ein Jahr eine eigene Kurve auf einer festen Jan-Dez- bzw. KW1-53-Achse
// (siehe daily_summary.build_yearly_comparison) - analog zum
// Tagesvergleich, nur auf Jahresebene statt Tagesebene. Hausweite Groesse
// (kein device_id-Parameter), wie Tagesverbrauch/Autarkiegrad. ---

function buildYearCompareDatasets(years) {
  const total = years.length;
  return years.map((year, i) => {
    const isLatest = i === total - 1;
    // Wie beim Tagesvergleich: Farbe an die Aktualitaet gekoppelt (aktuellstes
    // Jahr = Index 0 der Palette), damit es unabhaengig von der Anzahl der
    // angezeigten Jahre immer denselben Farbton hat; aktuellstes Jahr etwas
    // dicker gezeichnet.
    const colorIndex = total - 1 - i;
    return {
      label: String(year.year),
      data: year.values,
      borderColor: dayColor(colorIndex),
      backgroundColor: "transparent",
      borderWidth: isLatest ? 2.5 : 1.5,
      tension: 0.25,
      spanGaps: false,
      pointRadius: 3,
    };
  });
}

// Hellere/dunklere Variante einer Jahresfarbe fuer den i-ten von n
// Wechselrichtern: beim ersten Geraet aufgehellt, beim letzten abgedunkelt
// (bei nur einem Geraet bleibt die Grundfarbe) - so bleibt die Jahresfarbe
// erkennbar und die Wechselrichter lassen sich trotzdem unterscheiden.
function deviceShade(hex, i, n) {
  if (n <= 1) return hex;
  const amount = 0.4 - 0.7 * (i / (n - 1)); // +0.4 (heller) ... -0.3 (dunkler)
  const target = amount >= 0 ? 255 : 0;
  const k = Math.abs(amount);
  const channel = (offset) => {
    const c = parseInt(hex.slice(offset, offset + 2), 16);
    return Math.round(c + (target - c) * k)
      .toString(16)
      .padStart(2, "0");
  };
  return `#${channel(1)}${channel(3)}${channel(5)}`;
}

// Je Jahr und Wechselrichter eine Datenreihe; alle Reihen eines Jahres
// teilen sich einen Stapel (stack = Jahr), sodass pro Monat eine Saeule je
// Jahr nebeneinander steht und die Wechselrichter darin gestapelt sind.
function buildYearCompareDeviceDatasets(years, devices) {
  const total = years.length;
  const datasets = [];
  years.forEach((year, i) => {
    const base = dayColor(total - 1 - i);
    devices.forEach((device, d) => {
      const color = deviceShade(base, d, devices.length);
      datasets.push({
        label: `${year.year} · ${device.device_name}`,
        data: year.device_values?.[device.device_id] ?? [],
        backgroundColor: color,
        borderColor: color,
        borderWidth: 1,
        stack: String(year.year),
      });
    });
  });
  return datasets;
}

function updateYearCompareModeButtons() {
  const container = el("yearcompare-mode-buttons");
  const multi = state.devices.length > 1;
  container.classList.toggle("hidden", !multi);
  const active = multi ? state.yearCompare.mode : "total";
  for (const b of container.querySelectorAll("button")) {
    b.classList.toggle("active", b.dataset.mode === active);
  }
  return active === "device";
}

async function refreshYearCompareChart() {
  return withLoading(["#yearcompare-chart-wrapper"], async () => {
    const { granularity, years } = state.yearCompare;
    const deviceMode = updateYearCompareModeButtons();
    const params = new URLSearchParams({ granularity, years: String(years) });
    if (deviceMode) params.set("per_device", "true");
    const result = await fetchJson(`/api/readings/yearly-comparison?${params.toString()}`);
    if (
      state.yearCompare.granularity !== granularity ||
      state.yearCompare.years !== years ||
      (state.yearCompare.mode === "device" && state.devices.length > 1) !== deviceMode
    ) {
      return;
    }

    const datasets = deviceMode
      ? buildYearCompareDeviceDatasets(result.years, result.devices || [])
      : buildYearCompareDatasets(result.years);
    const chartType = deviceMode ? "bar" : "line";
    const xTitle = granularity === "week" ? "Kalenderwoche" : "Monat";

    // Linie <-> Saeulen laesst sich in Chart.js nicht per update() umstellen
    // - bei einem Wechsel des Darstellungstyps neu aufbauen.
    if (state.yearCompare.chart && state.yearCompare.chartType !== chartType) {
      state.yearCompare.chart.destroy();
      state.yearCompare.chart = null;
    }

    if (state.yearCompare.chart) {
      state.yearCompare.chart.data.labels = result.labels;
      state.yearCompare.chart.data.datasets = datasets;
      state.yearCompare.chart.options.scales.x.title.text = xTitle;
      state.yearCompare.chart.update();
      return;
    }

    const ctx = el("yearcompare-chart").getContext("2d");
    state.yearCompare.chartType = chartType;
    state.yearCompare.chart = new Chart(ctx, {
      type: chartType,
      data: { labels: result.labels, datasets },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        events: chartEvents(),
        interaction: { mode: "index", intersect: false },
        scales: {
          x: {
            stacked: deviceMode,
            ticks: { color: "#94a3b8", maxRotation: 0, autoSkip: true },
            grid: { color: "#334155" },
            title: { display: true, text: xTitle, color: "#94a3b8" },
          },
          y: {
            stacked: deviceMode,
            beginAtZero: true,
            ticks: { color: "#94a3b8" },
            grid: { color: "#334155" },
            title: { display: true, text: "PV-Ertrag (kWh)", color: "#94a3b8" },
          },
        },
        plugins: {
          legend: { labels: { color: "#e2e8f0", boxWidth: 20 } },
          tooltip: {
            callbacks: {
              label(context) {
                const value = context.parsed.y;
                if (value === null || value === undefined) {
                  return `${context.dataset.label}: –`;
                }
                return `${context.dataset.label}: ${value.toFixed(1)} kWh`;
              },
            },
          },
        },
      },
    });
  });
}

function setupYearCompareControls() {
  const granularityContainer = el("yearcompare-granularity-buttons");
  granularityContainer.addEventListener("click", (e) => {
    const btn = e.target.closest("button[data-granularity]");
    if (!btn) return;
    for (const b of granularityContainer.querySelectorAll("button")) b.classList.remove("active");
    btn.classList.add("active");
    state.yearCompare.granularity = btn.dataset.granularity;
    refreshYearCompareChart().catch(console.error);
  });

  const yearsContainer = el("yearcompare-years-buttons");
  yearsContainer.addEventListener("click", (e) => {
    const btn = e.target.closest("button[data-years]");
    if (!btn) return;
    for (const b of yearsContainer.querySelectorAll("button")) b.classList.remove("active");
    btn.classList.add("active");
    state.yearCompare.years = Number(btn.dataset.years);
    refreshYearCompareChart().catch(console.error);
  });

  const modeContainer = el("yearcompare-mode-buttons");
  modeContainer.addEventListener("click", (e) => {
    const btn = e.target.closest("button[data-mode]");
    if (!btn) return;
    state.yearCompare.mode = btn.dataset.mode;
    refreshYearCompareChart().catch(console.error);
  });
}

// --- Speicherstand: Ladezustand (SoC, %) je Kalendertag, wie der
// Tagesvergleich mehrere Tage auf einer festen 00:00-24:00-Achse
// uebereinandergelegt statt einer fortlaufenden Linie ueber mehrere Tage
// (siehe backend aggregation.build_battery_soc_day_series). Weiterhin
// eine eigene Kurve je Geraet mit Batterie - Prozentwerte werden bewusst
// NICHT ueber mehrere Geraete kombiniert/summiert wie beim
// Leistungsverlauf. Standard 1 Tag, zusaetzlich 2/3/7/14 Tage waehlbar.
// Hausweite Uebersicht (kein device_id-Filter noetig - Geraete ohne
// Batterie tauchen in der Antwort ohnehin nicht auf). ---

function buildBatterySocDatasets(devices, days) {
  const datasets = [];
  const total = days.length;

  days.forEach((day, i) => {
    const isLatest = i === total - 1;
    const width = isLatest ? 2.5 : 1.5;
    const dateLabel = shortDate(day.date);
    // Farbe an die Aktualitaet des Tages gekoppelt (wie buildDayCompare-
    // Datasets), nicht an das Geraet - so laesst sich ein einzelner Tag
    // ueber alle Geraete hinweg auf einen Blick erkennen.
    const colorIndex = total - 1 - i;
    const color = dayColor(colorIndex);

    devices.forEach((device, di) => {
      // Bei mehr als einem Geraet zusaetzlich den Geraetenamen in die
      // Legende aufnehmen und die Geraete per Strichstil unterscheiden
      // (gleiche Tagesfarbe) - bei nur einem Geraet (Regelfall) reicht
      // das Datum allein.
      const label = devices.length > 1 ? `${dateLabel} · ${device.device_name}` : dateLabel;
      datasets.push({
        label,
        data: day.points.map((p) => ({ x: p.minute, y: p.values[device.device_id] ?? null })),
        borderColor: color,
        backgroundColor: "transparent",
        borderWidth: width,
        borderDash: deviceDashPattern(di),
        tension: 0.25,
        pointRadius: 0,
        spanGaps: true,
      });
    });
  });

  return datasets;
}

async function refreshBatterySocChart() {
  return withLoading(["#batterysoc-chart-wrapper"], async () => {
    const reqDays = state.batterySoc.days;
    const params = new URLSearchParams({
      days: String(reqDays),
      bucket_minutes: "5",
    });
    const result = await fetchJson(`/api/readings/battery-soc-history?${params.toString()}`);
    // Auswahl waehrend des Ladens geaendert? Dann Ergebnis verwerfen (wie
    // beim Leistungsverlauf/Tagesvergleich).
    if (state.batterySoc.days !== reqDays) return;

    const datasets = buildBatterySocDatasets(result.devices, result.days);

    if (state.batterySoc.chart) {
      state.batterySoc.chart.data.datasets = datasets;
      state.batterySoc.chart.update();
      return;
    }

    const ctx = el("batterysoc-chart").getContext("2d");
    state.batterySoc.chart = new Chart(ctx, {
      type: "line",
      data: { datasets },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        events: chartEvents(),
        interaction: { mode: "index", intersect: false },
        scales: {
          x: {
            type: "linear",
            min: 0,
            max: 1440,
            ticks: { color: "#94a3b8", stepSize: 120, callback: (v) => minutesToLabel(v) },
            grid: { color: "#334155" },
          },
          y: {
            min: 0,
            max: 100,
            ticks: { color: "#94a3b8", callback: (v) => `${v} %` },
            grid: { color: "#334155" },
          },
        },
        plugins: {
          legend: { labels: { color: "#e2e8f0" } },
          tooltip: {
            callbacks: {
              title: (items) => (items.length ? minutesToLabel(items[0].parsed.x) : ""),
              label: (item) => {
                const y = item.parsed.y;
                return `${item.dataset.label}: ${y === null || y === undefined ? "–" : Math.round(y) + " %"}`;
              },
            },
          },
        },
      },
    });
  });
}

function setupBatterySocControls() {
  const container = el("batterysoc-day-buttons");
  container.addEventListener("click", (e) => {
    const btn = e.target.closest("button[data-days]");
    if (!btn) return;
    for (const b of container.querySelectorAll("button")) b.classList.remove("active");
    btn.classList.add("active");
    state.batterySoc.days = Number(btn.dataset.days);
    refreshBatterySocChart().catch(console.error);
  });
}

// --- Autarkiegrad je Kalendermonat oder ISO-Kalenderwoche, gruppiert nach
// Jahr (siehe daily_summary.build_autarky_yearly_comparison) - wie der
// Jahresvergleich beim PV-Ertrag zeigt jedes Jahr eine eigene Kurve auf
// einer festen Jan-Dez- bzw. KW1-53-Achse, statt einer einzigen
// durchgehenden Linie ueber die gesamte Historie. Hausweite Groesse -
// unabhaengig vom oben gewaehlten Wechselrichter-Tab, wie beim
// Tagesverbrauch-Diagramm. ---

// Anders als bei den uebrigen Diagrammen (feste 0-Start- bzw. feste
// Prozent-Achse) wird die Y-Achse hier bewusst dynamisch aus den
// tatsaechlichen Werten berechnet: eine feste Achse wuerde Unterschiede
// zwischen recht aehnlichen Werten (z.B. 40-60 % Autarkiegrad, oder kleine
// Prognoseabweichungen) kaum sichtbar machen (fast eine gerade Linie am
// Rand). "0" muss dafuer nicht zwingend auf der Achse auftauchen.
// `lowerBound`/`upperBound` begrenzen die Marge nach unten/oben (z.B. 0/100
// fuer einen Prozentsatz) - weglassen, wenn der Wert (wie eine Abweichung)
// auch negativ werden kann.
function dynamicYRange(values, { lowerBound = null, upperBound = null } = {}) {
  const known = values.filter((v) => v !== null && v !== undefined);
  if (known.length === 0) return { min: lowerBound ?? 0, max: upperBound ?? 100 };
  const dataMin = Math.min(...known);
  const dataMax = Math.max(...known);
  const spread = dataMax - dataMin;
  // Marge von 10 % der Spannweite, mindestens aber 2 (Prozentpunkte bzw.
  // Prozent Abweichung) - sonst waere bei nahezu identischen Werten die
  // Marge selbst nahe 0 und die Linie liefe wieder flach am Rand.
  const margin = Math.max(spread * 0.1, 2);
  let min = Math.floor(dataMin - margin);
  let max = Math.ceil(dataMax + margin);
  if (lowerBound !== null) min = Math.max(lowerBound, min);
  if (upperBound !== null) max = Math.min(upperBound, max);
  return { min, max };
}

// Tooltip der Autarkie-Ansicht: Der Prozentwert kommt mit 1 Nachkommastelle
// vom Backend, das dafuer Verbrauch und Netzbezug auf ganze kWh rundet (ab
// 0,5 auf, siehe daily_summary._autarky_percent_rounded_kwh). Verbrauch und
// Netzbezug werden hier genauso gerundet gezeigt, die exakten Werte stehen
// in Klammern dahinter.
function autarkyTooltipLines(context) {
  const label = context.dataset.label;
  const value = context.parsed.y;
  if (value === null || value === undefined) return `${label}: –`;
  const lines = [`${label}: ${value.toFixed(1)} %`];
  const consumption = context.dataset.consumptionKwh?.[context.dataIndex];
  const grid = context.dataset.gridKwh?.[context.dataIndex];
  if (consumption != null) {
    lines.push(`  Verbrauch: ${Math.round(consumption)} kWh (exakt ${consumption.toFixed(2)} kWh)`);
  }
  if (grid != null) {
    lines.push(`  Netzbezug: ${Math.round(grid)} kWh (exakt ${grid.toFixed(2)} kWh)`);
  }
  return lines;
}

function autarkyYearsYRange(years) {
  return dynamicYRange(
    years.flatMap((y) => y.values),
    { lowerBound: 0, upperBound: 100 }
  );
}

async function refreshAutarkyChart() {
  return withLoading(["#autarky-chart-wrapper"], async () => {
    const { granularity, years } = state.autarky;
    const params = new URLSearchParams({ granularity, years: String(years) });
    const result = await fetchJson(`/api/readings/autarky-yearly-comparison?${params.toString()}`);
    if (state.autarky.granularity !== granularity || state.autarky.years !== years) return;

    // Datasets sind strukturell identisch zum Jahresvergleich (ein Jahr
    // eine Kurve, Farbe nach Aktualitaet) - dieselbe Funktion wiederverwenden.
    const datasets = buildYearCompareDatasets(result.years);
    datasets.forEach((ds, i) => {
      ds.consumptionKwh = result.years[i].consumption_kwh;
      ds.gridKwh = result.years[i].grid_kwh;
    });
    const xTitle = granularity === "week" ? "Kalenderwoche" : "Monat";
    const yRange = autarkyYearsYRange(result.years);

    if (state.autarky.chart) {
      state.autarky.chart.data.labels = result.labels;
      state.autarky.chart.data.datasets = datasets;
      state.autarky.chart.options.scales.x.title.text = xTitle;
      state.autarky.chart.options.scales.y.min = yRange.min;
      state.autarky.chart.options.scales.y.max = yRange.max;
      state.autarky.chart.update();
      return;
    }

    const ctx = el("autarky-chart").getContext("2d");
    state.autarky.chart = new Chart(ctx, {
      type: "line",
      data: { labels: result.labels, datasets },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        events: chartEvents(),
        interaction: { mode: "index", intersect: false },
        scales: {
          x: {
            ticks: { color: "#94a3b8", maxRotation: 0, autoSkip: true },
            grid: { color: "#334155" },
            title: { display: true, text: xTitle, color: "#94a3b8" },
          },
          y: {
            min: yRange.min,
            max: yRange.max,
            ticks: { color: "#94a3b8", callback: (v) => `${v} %` },
            grid: { color: "#334155" },
            title: { display: true, text: "Autarkiegrad (%)", color: "#94a3b8" },
          },
        },
        plugins: {
          legend: { labels: { color: "#e2e8f0", boxWidth: 20 } },
          tooltip: {
            callbacks: {
              label: autarkyTooltipLines,
            },
          },
        },
      },
    });
  });
}

function setupAutarkyControls() {
  const granularityContainer = el("autarky-granularity-buttons");
  granularityContainer.addEventListener("click", (e) => {
    const btn = e.target.closest("button[data-granularity]");
    if (!btn) return;
    for (const b of granularityContainer.querySelectorAll("button")) b.classList.remove("active");
    btn.classList.add("active");
    state.autarky.granularity = btn.dataset.granularity;
    refreshAutarkyChart().catch(console.error);
  });

  const yearsContainer = el("autarky-years-buttons");
  yearsContainer.addEventListener("click", (e) => {
    const btn = e.target.closest("button[data-years]");
    if (!btn) return;
    for (const b of yearsContainer.querySelectorAll("button")) b.classList.remove("active");
    btn.classList.add("active");
    state.autarky.years = Number(btn.dataset.years);
    refreshAutarkyChart().catch(console.error);
  });
}

// --- Wechselrichter-Vergleich: gestapeltes Saeulendiagramm, PV-Ertrag pro
// Stunde je Wechselrichter (nicht summiert), damit sich die Geraete direkt
// farblich vergleichen lassen. Nutzt die Metrik "pv" (gesamte erzeugte
// Energie), nicht "feed_in" (nur die Einspeisung) - der Nutzer will den
// kompletten Ertrag sehen, egal ob eingespeist oder direkt im Haus
// verbraucht. Ergibt nur einen Sinn, wenn oben "Alle (Summe)" ausgewaehlt
// ist (mehrere Wechselrichter zum Vergleichen) - bei einem einzelnen
// ausgewaehlten Geraet wird der ganze Abschnitt ausgeblendet, siehe
// updateHourlyCompareVisibility(). ---

function hourLabel(bucketIso, multiDay) {
  // bucketIso z.B. "2026-07-12T14:00:00" (lokale Zeit, ohne Offset)
  const [datePart, timePart] = bucketIso.split("T");
  const hour = timePart.slice(0, 2);
  if (!multiDay) return `${hour} Uhr`;
  const [, m, d] = datePart.split("-");
  return `${d}.${m}. ${hour}h`;
}

function updateHourlyCompareVisibility() {
  // Der Wechselrichter-Vergleich (Unteransicht des "Auswertungen"-Tabs)
  // ergibt nur Sinn, wenn oben "Alle (Summe)" ausgewaehlt ist
  // (selectedDeviceId === "") UND es ueberhaupt mehr als einen
  // Wechselrichter gibt - bei einem einzelnen ausgewaehlten (oder einzigen
  // konfigurierten) Geraet gaebe es nichts zu vergleichen.
  const deviceOk = state.selectedDeviceId === "" && state.devices.length > 1;
  el("hourly-chart-content").classList.toggle("hidden", !deviceOk);
  el("hourly-chart-unavailable").classList.toggle("hidden", deviceOk);
  return deviceOk;
}

async function refreshHourlyCompareChart() {
  return withLoading(["#hourly-chart-wrapper"], async () => {
    if (!updateHourlyCompareVisibility()) return;

    const days = state.hourlyCompare.days;
    const params = new URLSearchParams({ metric: "pv", days: String(days) });

    const result = await fetchJson(`/api/readings/hourly-per-device?${params.toString()}`);
    // Waehrend des Ladens auf einen einzelnen WR gewechselt (Diagramm dann
    // ausgeblendet) oder anderer Zeitraum gewaehlt? Ergebnis verwerfen.
    if (state.selectedDeviceId !== "" || state.hourlyCompare.days !== days) return;
    const multiDay = days > 1;
    const labels = result.buckets.map((b) => hourLabel(b.bucket, multiDay));

    const datasets = result.devices.map((device, i) => ({
      label: device.device_name,
      data: result.buckets.map((b) => b.values[device.device_id]),
      backgroundColor: dayColor(i),
      borderColor: dayColor(i),
      borderWidth: 1,
      borderRadius: 2,
      stack: "ertrag",
    }));

    if (state.hourlyCompare.chart) {
      state.hourlyCompare.chart.data.labels = labels;
      state.hourlyCompare.chart.data.datasets = datasets;
      state.hourlyCompare.chart.update();
      return;
    }

    const ctx = el("hourly-chart").getContext("2d");
    state.hourlyCompare.chart = new Chart(ctx, {
      type: "bar",
      data: { labels, datasets },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        events: chartEvents(),
        // "index" + intersect:false: beim Hovern ueber eine Stunde (egal auf
        // welchem der gestapelten Balken der Maus-Zeiger genau liegt) werden
        // alle Wechselrichter fuer diese Stunde im Tooltip aufgelistet, nicht
        // nur der eine, direkt getroffene Balken.
        interaction: { mode: "index", intersect: false },
        scales: {
          x: {
            stacked: true,
            ticks: { color: "#94a3b8", maxRotation: 0, autoSkip: true, maxTicksLimit: 24 },
            grid: { display: false },
          },
          y: {
            stacked: true,
            ticks: { color: "#94a3b8", callback: (v) => `${v} kWh` },
            grid: { color: "#334155" },
            title: { display: true, text: "PV-Ertrag (kWh)", color: "#94a3b8" },
          },
        },
        plugins: {
          legend: { labels: { color: "#e2e8f0" } },
          tooltip: {
            callbacks: {
              label: (item) =>
                item.parsed.y === null
                  ? `${item.dataset.label}: keine Daten`
                  : `${item.dataset.label}: ${item.parsed.y.toFixed(2)} kWh`,
              // Zeigt zusaetzlich die Summe aller Wechselrichter fuer diese
              // Stunde an, damit man neben den Einzelwerten auch den
              // Gesamtertrag auf einen Blick sieht.
              footer: (items) => {
                const total = items.reduce((sum, item) => sum + (item.parsed.y || 0), 0);
                return `Gesamt: ${total.toFixed(2)} kWh`;
              },
            },
          },
        },
      },
    });

  });
}

function setupHourlyCompareControls() {
  const container = el("hourly-day-buttons");
  container.addEventListener("click", (e) => {
    const btn = e.target.closest("button[data-days]");
    if (!btn) return;
    for (const b of container.querySelectorAll("button")) b.classList.remove("active");
    btn.classList.add("active");
    state.hourlyCompare.days = Number(btn.dataset.days);
    refreshHourlyCompareChart().catch(console.error);
  });
}

// --- Logdaten-Abgleich manuell anstossen + Status anzeigen ---

let importPollTimer = null;

function stopImportPolling() {
  if (importPollTimer) {
    clearInterval(importPollTimer);
    importPollTimer = null;
  }
}

function fmtDateTime(iso) {
  if (!iso) return null;
  return new Date(iso).toLocaleString("de-DE");
}

function summarizeImportResults(results) {
  if (!results || results.length === 0) return "";
  return results
    .map((r) => {
      // Zeigt den tatsaechlich abgefragten Zeitraum mit an, damit sich sofort
      // erkennen laesst, ob z.B. AUTO_IMPORT_DAYS wirklich "unbegrenzt" bzw.
      // der erwartete Wert war (statt Logs durchsuchen zu muessen).
      const range = ` (Zeitraum ${r.range_begin} bis ${r.range_end})`;
      if (r.status === "ok") {
        return `${r.device_name}: ${r.inserted} neu, ${r.updated} befüllt, ${r.skipped} unverändert${range}`;
      }
      if (r.status === "timeout") {
        return `${r.device_name}: Zeitüberschreitung beim Download${range}`;
      }
      return `${r.device_name}: Fehler (${r.message ?? "unbekannt"})${range}`;
    })
    .join(" · ");
}

async function updateImportStatusUI() {
  const status = await fetchJson("/api/admin/import-history/status");
  const btn = el("trigger-import-btn");
  const text = el("import-status-text");

  if (status.running) {
    btn.disabled = true;
    const since = fmtDateTime(status.last_started_at);
    text.textContent = `Logdaten-Abgleich läuft${since ? " (gestartet " + since + ")" : ""} …`;
    if (!importPollTimer) {
      importPollTimer = setInterval(() => updateImportStatusUI().catch(console.error), 4000);
    }
    return;
  }

  stopImportPolling();
  btn.disabled = false;
  if (!status.last_finished_at) {
    text.textContent = "Noch nicht gelaufen.";
    return;
  }
  const summary = summarizeImportResults(status.results);
  text.textContent =
    `Zuletzt abgeschlossen: ${fmtDateTime(status.last_finished_at)}` +
    (summary ? ` – ${summary}` : "");
}


// Ladeindikator pro Panel statt global: jede refresh*()-Funktion dimmt nur
// ihr EIGENES Panel ab und zeigt dort den Spinner, bis ihre eigene Antwort
// da ist - fertige Panels bleiben also sofort sichtbar, auch waehrend
// andere (z.B. die Prognose mit Wetter-Abruf) noch laden. Ein Zaehler pro
// Element statt einem einfachen An/Aus erlaubt ueberlappende Aufrufe
// desselben Panels (z.B. schneller Wechselrichter-Wechsel), ohne dass ein
// frueher fertiger Aufruf den Spinner fuer einen noch laufenden ausblendet.
const loadingCounts = new WeakMap();

function beginLoading(nodes) {
  for (const node of nodes) {
    loadingCounts.set(node, (loadingCounts.get(node) || 0) + 1);
    node.classList.add("is-loading");
  }
}

function endLoading(nodes) {
  for (const node of nodes) {
    const count = (loadingCounts.get(node) || 1) - 1;
    if (count <= 0) {
      loadingCounts.delete(node);
      node.classList.remove("is-loading");
    } else {
      loadingCounts.set(node, count);
    }
  }
}

async function withLoading(selectors, fn) {
  const nodes = selectors.flatMap((sel) => [...document.querySelectorAll(sel)]);
  beginLoading(nodes);
  try {
    return await fn();
  } finally {
    endLoading(nodes);
  }
}

// Energie je Zeitraum in den Leisten oben: PV-Ertrag, Einspeisung sowie
// Laden/Entladen des Speichers - alle vier mit denselben Zeitraeumen
// (heute/gestern/vorgestern, Woche, Monat, Jahr), damit sich die Tagesbilanz
// direkt nachvollziehen laesst: der PV-Ertrag (DC-Erzeugung der Module)
// verteilt sich auf Einspeisung, direkten Hausverbrauch und Speicherladung
// (plus Wandlungsverluste, siehe Hinweis unter den Leisten in index.html).
// Alle vier sind hausweite Groessen und daher nur im Gesamt-Tab
// ("Alle (Summe)") sinnvoll - fuer einen einzelnen Wechselrichter werden sie
// ausgeblendet. Geladen wird beim Start, beim Zurueckwechseln auf den
// Gesamt-Tab und periodisch.
const PV_PERIOD_UNKNOWN = "–";

// Alle Leisten haben identischen Aufbau (siehe index.html) und unterscheiden
// sich nur in Section-ID, Zellen-Attribut, Endpunkt und - beim Speicher, wo
// EIN Endpunkt Laden und Entladen liefert - dem Feld in der Antwort.
const ENERGY_PERIOD_BARS = [
  {
    sectionId: "pv-yield-summary",
    datasetKey: "pvyield",
    path: "/api/readings/pv-yield-summary",
    periodsKey: "periods",
  },
  {
    sectionId: "feed-in-summary",
    datasetKey: "feedin",
    path: "/api/readings/feed-in-summary",
    periodsKey: "periods",
  },
  {
    sectionId: "battery-charge-summary",
    datasetKey: "batterycharge",
    path: "/api/readings/battery-summary",
    periodsKey: "charge_periods",
  },
  {
    sectionId: "battery-discharge-summary",
    datasetKey: "batterydischarge",
    path: "/api/readings/battery-summary",
    periodsKey: "discharge_periods",
  },
];

function updateEnergyPeriodVisibility() {
  const show = state.selectedDeviceId === "";
  for (const bar of ENERGY_PERIOD_BARS) {
    const section = el(bar.sectionId);
    if (section) section.classList.toggle("hidden", !show);
  }
  const note = document.querySelector(".pvyield-note");
  if (note) note.classList.toggle("hidden", !show);
  return show;
}

async function refreshEnergyPeriodSummaries() {
  const selectors = ENERGY_PERIOD_BARS.map((bar) => `#${bar.sectionId}`);
  return withLoading(selectors, async () => {
    if (!updateEnergyPeriodVisibility()) return; // Einzel-WR: nichts anzeigen/laden
    // Je Endpunkt nur EINE Anfrage, auch wenn zwei Leisten daraus gefuellt
    // werden (Speicher: Laden + Entladen kommen aus derselben Antwort).
    const pending = new Map();
    const load = (path) => {
      if (!pending.has(path)) pending.set(path, fetchJson(path));
      return pending.get(path);
    };
    // Leisten unabhaengig voneinander fuellen - faellt ein Endpunkt aus,
    // bleiben die uebrigen Leisten trotzdem aktuell.
    await Promise.all(
      ENERGY_PERIOD_BARS.map(async (bar) => {
        const data = await load(bar.path);
        const byKey = {};
        for (const period of data[bar.periodsKey] || []) byKey[period.key] = period;
        for (const cell of document.querySelectorAll(`[data-${bar.datasetKey}]`)) {
          const period = byKey[cell.dataset[bar.datasetKey]];
          cell.textContent = period ? fmtKwh(period.kwh) : PV_PERIOD_UNKNOWN;
          if (period) cell.title = `${period.from_date} – ${period.to_date}`;
        }
      })
    );
  });
}

// Ansichts-Tabs (siehe setupViewTabs): jeder Tab hat einen Loader, der die
// zugehoerigen Panels laedt. "overview" wird beim Start immer sofort
// geladen (siehe init()); die anderen erst beim ersten Oeffnen - deshalb
// bekommt der Nutzer die schnellen, immer verfuegbaren Werte zuerst und
// alles andere erst, wenn er es tatsaechlich ansieht.
function refreshOverview() {
  return Promise.allSettled([
    refreshLiveCards(),
    refreshSummaryCards(),
    refreshAutarkyToday(),
    refreshEnergyPeriodSummaries(),
  ]);
}

function refreshTrendTab() {
  // Die Jahresdiagramme (Jahresvergleich, Autarkie) aendern sich nur
  // langsam; ihre abgeschlossenen Tage kommen im Backend aus dem Cache, das
  // regelmaessige Neuladen ist daher guenstig.
  return Promise.allSettled([
    refreshChart(),
    refreshDayCompareChart(),
    refreshYearCompareChart(),
    refreshBatterySocChart(),
    refreshAutarkyChart(),
  ]);
}

function refreshEvaluationTab() {
  return Promise.allSettled([
    refreshPvDailyChart(),
    refreshDailyTotalsChart(),
    refreshHourlyCompareChart(),
    refreshBatterySizing(),
    refreshEnergyBalance(),
  ]);
}

function refreshForecastTab() {
  return Promise.allSettled([
    refreshForecast(),
    refreshForecastYesterday(),
    refreshForecastAccuracy(),
  ]);
}

// --- Ansichts-Auswahl "Prognose"-Tab: Tagesuebersicht (Wochenverlauf-
// Diagramm + Tageswerte in einer Ansicht, Diagramm zuerst), stuendliche
// Prognose heute, Gestern oder Prognosekontrolle - wie bei Verlauf/Verbrauch
// immer nur eine Ansicht gleichzeitig sichtbar, gesteuert ueber das
// Hover-Flyout-Menue am "Prognose"-Reiter oben. Die Kopfzeile (Titel +
// Status/Modelle) bleibt bewusst immer sichtbar, da sie sich auf die
// Prognose insgesamt bezieht, nicht nur auf eine der Unteransichten. ---

const FORECAST_SUBVIEW_SECTIONS = {
  days: () => el("forecast-view-days"),
  tomorrow: () => el("forecast-view-tomorrow"),
  "hours-today": () => el("forecast-view-hours-today"),
  yesterday: () => el("forecast-view-yesterday"),
  accuracy: () => el("forecast-accuracy-section"),
};

function applyForecastSubView(view) {
  for (const [key, getSection] of Object.entries(FORECAST_SUBVIEW_SECTIONS)) {
    getSection().classList.toggle("hidden", key !== view);
  }
}

function setForecastSubView(view) {
  state.subView.forecast = view;
  applyForecastSubView(view);
  // Defensiv: forecast-chart/forecast-accuracy-chart/forecast-hours-today-
  // chart werden im Hintergrund (Tab-Intervall) auch aktualisiert, waehrend
  // ihre Ansicht gerade nicht ausgewaehlt ist (also "display:none") - ein
  // erneutes resize() beim Sichtbarwerden stellt sicher, dass Chart.js die
  // richtige Groesse verwendet, statt sich auf 0x0 zu verlassen.
  state.forecastChart?.resize();
  state.forecastAccuracyChart?.resize();
  state.forecastHoursTodayChart?.resize();
  state.forecastTomorrowChart?.resize();
  state.forecastYesterdayChart?.resize();
}

function setupForecastSubView() {
  // Beim Einrichten nur die Sichtbarkeit anwenden (kein Fetch) - das
  // eigentliche Laden uebernimmt refreshForecastTab() beim ersten Oeffnen
  // des Tabs.
  applyForecastSubView(state.subView.forecast);
}

const TAB_LOADERS = {
  overview: refreshOverview,
  trend: refreshTrendTab,
  evaluation: refreshEvaluationTab,
  forecast: refreshForecastTab,
};

// Die heutige Autarkie-Kachel der Uebersicht entwickelt sich im Laufe des
// Tages und wird alle fuenf Minuten aktualisiert.
const AUTARKY_TODAY_REFRESH_MS = 5 * 60 * 1000;

// Periodisches Auto-Refresh je Tab, erst gestartet, sobald der Tab zum
// ersten Mal geoeffnet wurde (siehe setupViewTabs). "overview" hat ein
// eigenes, schnelleres Intervall (siehe init()) und steht daher nicht hier.
const TAB_INTERVALS_MS = {
  trend: 5 * 60 * 1000,
  evaluation: 5 * 60 * 1000,
  // An das Backend-Cache-TTL angeglichen (siehe energy_forecast.CACHE_TTL
  // = 30 Minuten) - eine neue Prognose auf dem Server soll ohne
  // Seiten-Reload zuverlaessig binnen derselben Zeitspanne im Frontend
  // ankommen, statt bis zu eine volle Stunde (vorheriger Wert) zu warten.
  forecast: 30 * 60 * 1000,
};

function startTabInterval(tabId) {
  const ms = TAB_INTERVALS_MS[tabId];
  if (!ms) return;
  setInterval(() => TAB_LOADERS[tabId]().catch(console.error), ms);
}

// Bei Wechselrichter-Wechsel nur die Tabs neu laden, die schon mindestens
// einmal besucht wurden - ein noch nie geoeffneter Tab laedt beim ersten
// Oeffnen sowieso mit der aktuellen Auswahl.
function refreshLoadedTabs() {
  const tasks = Object.entries(TAB_LOADERS)
    .filter(([id]) => state.tabsLoaded.has(id))
    .map(([, loader]) => loader());
  return Promise.allSettled(tasks);
}

// Alle Chart.js-Instanzen je Tab (unabhaengig von der gerade gewaehlten
// Unteransicht - siehe FORECAST_SUBVIEW_SECTIONS: pro Tab-Intervall werden
// ohnehin immer ALLE Unteransichten aktualisiert, auch die gerade nicht
// sichtbaren). Wird gebraucht, damit ein Diagramm, das im Hintergrund
// erzeugt wurde, waehrend sein Tab-Panel noch "display:none" war (siehe
// init(): alle Tabs laden inzwischen schon beim Start), beim tatsaechlichen
// Sichtbarwerden per resize() auf die richtige Groesse kommt - ohne dieses
// Nachziehen wuerde Chart.js dauerhaft bei der 0x0-Groesse vom
// Erzeugungszeitpunkt bleiben.
const TAB_CHARTS = {
  overview: () => [],
  trend: () => [
    state.chart,
    state.dayCompare.chart,
    state.yearCompare.chart,
    state.batterySoc.chart,
    state.autarky.chart,
  ],
  evaluation: () => [
    state.pvDaily.chart,
    state.dailyTotals.chart,
    state.hourlyCompare.chart,
    state.batterySizing.chart,
  ],
  forecast: () => [
    state.forecastChart,
    state.forecastHoursTodayChart,
    state.forecastTomorrowChart,
    state.forecastYesterdayChart,
    state.forecastAccuracyChart,
  ],
};

function resizeTabCharts(tabId) {
  for (const chart of TAB_CHARTS[tabId]?.() ?? []) {
    if (chart && typeof chart.resize === "function") chart.resize();
  }
}

// Setzt bei Klick auf einen Flyout-Menuepunkt (siehe HTML: data-subview
// innerhalb von .view-tab-menu) die passende Unteransicht des jeweiligen
// Tabs - ein Eintrag je Tab-Gruppe (data-tab-group), Schluessel = Wert von
// data-subview.
const SUBVIEW_SETTERS = {
  trend: setTrendSubView,
  evaluation: setEvaluationSubView,
  forecast: setForecastSubView,
};

function setupViewTabs() {
  const nav = el("view-tabs");
  if (!nav) return;
  const STORAGE_KEY = "kpm-active-view-tab";
  const validTabIds = Object.keys(TAB_LOADERS);

  let stored = null;
  try {
    stored = localStorage.getItem(STORAGE_KEY);
  } catch (err) {
    // localStorage kann in seltenen Faellen blockiert sein (z.B. striktes
    // Browser-Datenschutz-Profil) - dann einfach ohne Erinnerung starten.
  }
  const initial = validTabIds.includes(stored) ? stored : "overview";

  function activate(tabId) {
    for (const btn of nav.querySelectorAll("button[data-tab]")) {
      btn.classList.toggle("active", btn.dataset.tab === tabId);
    }
    for (const panel of document.querySelectorAll("[data-tab-panel]")) {
      panel.classList.toggle("hidden", panel.dataset.tabPanel !== tabId);
    }
    try {
      localStorage.setItem(STORAGE_KEY, tabId);
    } catch (err) {
      // s.o. - Erinnerung ist ein Komfortfeature, kein Muss.
    }
    // Regelfall seit dem Hintergrund-Vorladen aller Tabs beim Start (siehe
    // init()): tabsLoaded enthaelt hier bereits alle Tab-IDs, dieser Zweig
    // greift nur noch defensiv (z.B. falls ein neuer Tab zukuenftig nicht
    // in die Vorlade-Liste aufgenommen wird).
    if (!state.tabsLoaded.has(tabId)) {
      state.tabsLoaded.add(tabId);
      TAB_LOADERS[tabId]().catch(console.error);
      startTabInterval(tabId);
    }
    // Siehe TAB_CHARTS-Kommentar: unabhaengig davon, ob der Tab neu geladen
    // oder schon im Hintergrund vorbereitet wurde, muss beim Sichtbarwerden
    // die Diagrammgroesse aktualisiert werden.
    resizeTabCharts(tabId);
  }

  // Blendet ein per Hover offenes Flyout-Menue sofort aus, auch wenn die
  // Maus noch darueber steht (z.B. nach Auswahl eines Menuepunkts per
  // Klick) - .menu-suppress gewinnt per CSS gegen die :hover-Regel und wird
  // erst entfernt, wenn die Maus den Reiter tatsaechlich verlaesst.
  function suppressMenuUntilLeave(wrapper) {
    wrapper.classList.remove("menu-open");
    wrapper.classList.add("menu-suppress");
    wrapper.addEventListener(
      "mouseleave",
      () => wrapper.classList.remove("menu-suppress"),
      { once: true }
    );
  }

  nav.addEventListener("click", (e) => {
    const subBtn = e.target.closest("button[data-subview]");
    if (subBtn) {
      const wrapper = subBtn.closest(".view-tab-with-menu");
      const groupId = wrapper?.dataset.tabGroup;
      if (groupId) {
        activate(groupId);
        SUBVIEW_SETTERS[groupId]?.(subBtn.dataset.subview);
        for (const btn of wrapper.querySelectorAll("button[data-subview]")) {
          btn.classList.toggle("active", btn === subBtn);
        }
      }
      if (wrapper) suppressMenuUntilLeave(wrapper);
      return;
    }

    const tabBtn = e.target.closest("button[data-tab]");
    if (!tabBtn) return;
    activate(tabBtn.dataset.tab);

    // Touch-Fallback: ohne Hover gibt es keine andere Moeglichkeit, das
    // Flyout-Menue ueberhaupt zu oeffnen - ein Tipp auf den Reiter blendet
    // es zusaetzlich zum Tab-Wechsel ein bzw. wieder aus.
    const wrapper = tabBtn.closest(".view-tab-with-menu");
    if (wrapper && isTouchDevice()) {
      // .menu-suppress (siehe suppressMenuUntilLeave) wird normalerweise
      // erst per "mouseleave" wieder entfernt - auf einem Touch-Geraet
      // feuert dieses Event nie, weil es keinen echten Mauszeiger gibt.
      // Ohne dieses Zuruecksetzen hier wuerde .menu-suppress ab der ersten
      // per Tap ausgewaehlten Unteransicht dauerhaft bestehen bleiben (per
      // !important starker als .menu-open) und das Flyout liesse sich auf
      // dem Handy nie wieder oeffnen.
      wrapper.classList.remove("menu-suppress");
      wrapper.classList.toggle("menu-open");
    }
  });

  // Klick ausserhalb eines Reiters mit Flyout schliesst ein per Touch
  // geoeffnetes Menue wieder (Hover-Menues schliessen ohnehin automatisch,
  // sobald die Maus den Reiter verlaesst).
  document.addEventListener("click", (e) => {
    if (e.target.closest(".view-tab-with-menu")) return;
    for (const wrapper of nav.querySelectorAll(".view-tab-with-menu.menu-open")) {
      wrapper.classList.remove("menu-open");
    }
  });

  // Markiert im Flyout-Menue den zur aktuellen Unteransicht passenden
  // Eintrag als "active" (z.B. nach einem Seiten-Reload, bei dem
  // state.subView noch die Vorgabewerte hat).
  for (const wrapper of nav.querySelectorAll(".view-tab-with-menu")) {
    const groupId = wrapper.dataset.tabGroup;
    const current = state.subView[groupId];
    for (const btn of wrapper.querySelectorAll("button[data-subview]")) {
      btn.classList.toggle("active", btn.dataset.subview === current);
    }
  }

  activate(initial);
}

// Werte-Anzeige (Tooltip/Hover) der Diagramme: am Desktop immer an. Auf einem
// Touch-Geraet bleibt sie IMMER aus, damit die Seite frei scrollt (kein
// Tooltip, der die Scroll-Geste abfaengt).
function chartEvents() {
  return isTouchDevice() ? [] : ["mousemove", "mouseout", "click", "touchstart", "touchmove"];
}

function isTouchDevice() {
  return (
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(hover: none), (pointer: coarse)").matches
  );
}

function setupTopbarMenu() {
  const toggle = el("menu-toggle");
  const menu = el("topbar-actions");
  if (!toggle || !menu) return;
  const close = () => {
    menu.classList.remove("open");
    toggle.setAttribute("aria-expanded", "false");
  };
  toggle.addEventListener("click", (e) => {
    e.stopPropagation();
    const open = menu.classList.toggle("open");
    toggle.setAttribute("aria-expanded", open ? "true" : "false");
  });
  // Auswahl im Menue schliesst es wieder (dann oeffnet sich z.B. der Dialog).
  menu.addEventListener("click", (e) => {
    if (e.target.closest("button")) close();
  });
  // Tippen/Klicken ausserhalb schliesst das Menue.
  document.addEventListener("click", (e) => {
    if (!menu.contains(e.target) && e.target !== toggle) close();
  });
}

// Aktualisierungs-Ring in der Topbar bei jeder Kopf-Aktualisierung neu
// starten (synchron zum Auto-Refresh-Intervall).
function restartRefreshRing() {
  const ring = document.querySelector(".refresh-ring-progress");
  if (!ring) return;
  ring.style.animation = "none";
  void ring.getBoundingClientRect(); // Reflow erzwingen -> Animation startet neu
  ring.style.animation = "";
}

async function init() {
  await checkAuth(); // leitet bei fehlender/ungueltiger Sitzung zu login.html um
  setupChangePassword();
  setupLogout();
  setupTopbarMenu();
  setupAdminArea();
  await loadDevices();
  setupRangeButtons();
  setupTrendSubView();
  setupDayCompareControls();
  setupEvaluationSubView();
  setupPvDailyControls();
  setupSizingTable();
  setupEnergyBalanceControls();
  setupDailyTotalsControls();
  setupYearCompareControls();
  setupBatterySocControls();
  setupAutarkyControls();
  setupHourlyCompareControls();
  updateHourlyCompareVisibility();
  setupForecastSubView();
  // Alle Tabs laden jetzt schon beim Start im Hintergrund (nicht erst beim
  // ersten Anklicken, wie frueher) - der Tab-Wechsel selbst wird dadurch
  // spuerbar schneller, weil Daten/Diagramme meist schon bereitstehen,
  // statt erst bei Bedarf nachgeladen zu werden. "Uebersicht" bleibt die
  // Tab, die sofort sichtbar ist, und wird deshalb zuerst gestartet;
  // die anderen drei folgen unmittelbar danach (parallel, da fetch() nicht
  // blockiert - kein spuerbarer Nachteil fuer die Uebersicht).
  for (const tabId of Object.keys(TAB_LOADERS)) {
    state.tabsLoaded.add(tabId);
    TAB_LOADERS[tabId]().catch(console.error);
    startTabInterval(tabId);
  }
  setupViewTabs();
  const LIVE_REFRESH_MS = 20000;
  const ringEl = document.querySelector(".refresh-ring-progress");
  if (ringEl) ringEl.style.setProperty("--refresh-secs", LIVE_REFRESH_MS / 1000 + "s");
  setInterval(() => {
    refreshLiveCards().catch(console.error);
    refreshSummaryCards().catch(console.error);
    restartRefreshRing();
  }, LIVE_REFRESH_MS);
  setInterval(() => refreshEnergyPeriodSummaries().catch(console.error), 5 * 60 * 1000);
  setInterval(
    () => refreshAutarkyToday().catch(console.error),
    AUTARKY_TODAY_REFRESH_MS
  );
}

init();
