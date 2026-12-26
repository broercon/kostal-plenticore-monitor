# API-Referenz

[Zurück zum README](../README.md)

Die automatisch erzeugte FastAPI-Oberfläche (`/docs`, `/redoc`) und das
OpenAPI-Schema (`/openapi.json`) sind bewusst abgeschaltet, da sie ohne
Anmeldung abrufbar wären. Diese Seite ist die maßgebliche API-Referenz.

Alle `/api/...`-Endpunkte außer `POST /api/auth/login` benötigen das
Session-Cookie `kpm_session`. Für Skripte kann `curl` das Cookie speichern
und wiederverwenden:

```bash
curl -c cookies.txt -H 'Content-Type: application/json' \
  -d '{"username":"admin","password":"DEIN_PASSWORT"}' \
  http://localhost:8000/api/auth/login

curl -b cookies.txt http://localhost:8000/api/devices
```

## Anmeldung

- `POST /api/auth/login` – nimmt `username` und `password` entgegen,
  setzt das Session-Cookie und liefert den aktuellen Nutzer. Nach 10
  Fehlversuchen für denselben Benutzernamen innerhalb von 15 Minuten
  antwortet der Server mit `429` und `Retry-After`, auch bei richtigem
  Passwort (Zähler im Speicher, ein Neustart setzt ihn zurück).
- `POST /api/auth/logout` – löscht die aktuelle serverseitige Sitzung und
  das Cookie.
- `GET /api/auth/me` – liefert `id`, `username`, `role`, die laufende
  `version` und `must_change_password`. Solange dieses Flag gesetzt ist, antworten alle
  anderen Endpunkte (außer `change-password` und `logout`) mit `403`.
- `POST /api/auth/change-password` – erwartet `current_password` und ein
  `new_password` mit 12 bis 256 Zeichen. Bei Erfolg werden alle Sitzungen
  des Nutzers ungültig; anschließend ist eine neue Anmeldung erforderlich.

## Geräte und Messwerte

- `GET /api/devices` – konfigurierte Geräte mit ID, Name und Host.
- `GET /api/readings/latest` – letzter bekannter Messwert je Gerät. Bei
  mehreren Geräten enthält die Antwort zusätzlich `device_id: "_all_"`.
- `GET /api/readings/today-summary` – heutiger PV-Ertrag, Hausverbrauch
  und Einspeisung je Gerät sowie optional die Gesamtsumme.
- `GET /api/readings/feed-in-summary` – hausweite Einspeisung für heute,
  gestern, vorgestern, diese/letzte Woche, diesen/letzten Monat und
  dieses/letztes Jahr.
- `GET /api/readings/pv-yield-summary` – reine, integrierte PV-Erzeugung
  für dieselben neun Zeiträume.
- `GET /api/readings/battery-summary` – Speicherbilanz für dieselben neun
  Zeiträume, getrennt nach in den Speicher **geladener**
  (`charge_periods`) und aus ihm **entnommener** Energie
  (`discharge_periods`). Direkt aus der gemessenen Batterieleistung
  integriert, nicht aus der Energiebilanz hergeleitet.

### Zeitreihen

- `GET /api/readings/history`
  - `device_id`: optional; leer bedeutet alle Geräte
  - `hours`: Standard `24`, Bereich `0.1` bis `2160`
  - `bucket_minutes`: Standard `5`, Bereich `1` bis `1440`
  - Bei `hours <= 24` beginnt die Zeitreihe an der lokalen Mitternacht.
- `GET /api/readings/day-profile`
  - `device_id`: optional
  - `days`: Standard `7`, Bereich `1` bis `30`
  - `bucket_minutes`: Standard `15`, Bereich `5` bis `60`
  - Liefert Kalendertage auf einer gemeinsamen Achse von 00:00 bis 24:00 Uhr.
- `GET /api/readings/daily-totals`
  - `device_id`: optional
  - `metric`: `home`, `pv`, `grid_draw` oder `feed_in`
  - `days`: Standard `30`, Bereich `1` bis `400`
- `GET /api/readings/daily-home-breakdown`
  - `days`: Standard `30`, Bereich `1` bis `400`
  - Liefert `pv_kwh`, `battery_kwh`, `grid_kwh` sowie den daraus berechneten
    `autarky_percent` (Autarkiegrad) pro Tag.
- `GET /api/readings/autarky-yearly-comparison`
  - `granularity`: `month` (Standard) oder `week`
  - `years`: optional, Bereich `1` bis `5`; ohne Angabe die komplette
    Historie seit dem ersten gespeicherten Messwert.
  - Autarkiegrad (%) je Kalendermonat oder ISO-Kalenderwoche, gruppiert
    nach Jahr – ein Jahr eine eigene Kurve auf einer festen Jan-Dez- bzw.
    KW1-53-Achse, analog zu `/api/readings/yearly-comparison` beim
    PV-Ertrag – siehe
    [Dashboard und Berechnungen](CALCULATIONS.md#autarkiegrad).
  - Positionen (Monat/Woche) ohne verwertbare Netzmessung werden nicht als
    100 % autark ausgegeben, sondern bleiben `null`.
- `GET /api/readings/yearly-comparison`
  - `granularity`: `month` (Standard) oder `week`
  - `years`: optional, Bereich `1` bis `5`
  - `per_device`: Standard `false`; mit `true` kommen zusätzlich `devices`
    und je Jahr `device_values` (PV-Ertrag je Wechselrichter, gleiche
    Positionen wie `values`).
- `GET /api/readings/daily-pv-per-device`
  - `days`: Standard `7`, Bereich `1` bis `62`
  - PV-Ertrag (kWh) je Kalendertag und Wechselrichter (reine PV-Erzeugung,
    gleiche Formel wie die PV-Ertrag-Leiste). Jeder Tag des Zeitraums ist
    enthalten, Geräte ohne Messwerte stehen als `null` darin.
- `GET /api/readings/energy-balance`
  - Energiebilanz je Kalendermonat über die gesamte Historie: `pv_kwh`
    (Erzeugung), `feed_in_kwh`, `battery_charge_kwh`,
    `battery_discharge_kwh`, Hausverbrauch nach Quelle (`home_pv_kwh`,
    `home_battery_kwh`, `home_grid_kwh`) sowie `autarky_home_kwh` und
    `autarky_grid_kwh` als Grundlage für den Autarkiegrad (nur Tage mit
    Netzmessung). Dazu `days` (Tage mit Messwerten) und `days_in_month`.
    `today` ist das lokale Datum der Anlage. Hausweit, keine Parameter.
    Siehe [Dashboard und Berechnungen](CALCULATIONS.md#energiebilanz-erzeugung-und-verbrauch-je-jahr-oder-monat).
- `GET /api/readings/battery-sizing`
  - Speicher-Erweiterung: simulierter zusätzlich vermiedener Netzbezug bei
    +1 / +2 Speichermodulen – gesamt, letzte 365 Tage, je Monat und je Tag,
    dazu Kalibrierung, Validierung, Nutzungshäufigkeit, Datenabdeckung und
    die Liste der Annahmen. Hausweit, keine Parameter; nur abgeschlossene
    Tage. Der allererste Aufruf verdichtet die gesamte Historie und kann
    einige Sekunden dauern. Details unter
    [Dashboard und Berechnungen](CALCULATIONS.md#speicher-erweiterung-lohnt-sich-ein-größerer-speicher).
- `GET /api/readings/hourly-per-device`
  - `metric`: `feed_in`, `pv`, `home` oder `grid_draw`
  - `days`: Standard `1`, Bereich `1` bis `30`
  - Liefert stündliche Werte getrennt nach Wechselrichter.

Hausverbrauch, Netzbezug und Einspeisung sind bei mehreren Wechselrichtern
hausweite Größen. Ein gesetztes `device_id` beschränkt dort nur sinnvoll
zuordenbare Werte wie PV- und Batterieleistung. Die Hintergründe stehen unter
[Dashboard und Berechnungen](CALCULATIONS.md#mehrere-wechselrichter-hausverbrauchnetz-korrekt-berechnen).

## Administration

Alle folgenden Endpunkte benötigen die Rolle `admin`:

- `GET /api/admin/users` – Benutzer auflisten.
- `POST /api/admin/users/{user_id}/reset-password` – Passwort eines
  Nutzers zurücksetzen. Ohne `new_password` wird ein zufälliges Passwort
  erzeugt. Ein manuell gesetztes Passwort benötigt 12 bis 256 Zeichen.
  Bestehende Sitzungen des Nutzers werden beendet.
- `GET /api/admin/forecast/config` – Aktivierung und Standortkoordinaten
  abrufen. `source` zeigt, ob die Startwerte aus
  `inverters.json` oder die in der Datenbank gespeicherten Werte verwendet
  werden.
- `PUT /api/admin/forecast/config` – Aktivierung und Standortkoordinaten in
  der Datenbank speichern.
- `GET /api/admin/battery-sizing/config` – Rahmendaten der
  Speicher-Erweiterung (Nenn-/Modulkapazität, optionale Kenngrößen, Preise).
- `PUT /api/admin/battery-sizing/config` – Rahmendaten speichern. Leere
  optionale Felder werden aus den Messdaten abgeleitet; Wirkungsgrade als
  Anteil (`0.95`), nicht in Prozent.
- `POST /api/admin/import-history` – Historienabgleich im Hintergrund
  starten; funktioniert auch bei `AUTO_IMPORT_HISTORY=false`.
- `GET /api/admin/import-history/status` – Laufstatus und Ergebnis je Gerät.
- `GET /api/admin/daily-report/status` – Zustand und letztes Ergebnis des
  täglichen Berichts.
- `GET /api/admin/daily-report/config` – gespeicherte Konfiguration; der
  API-Key wird nicht zurückgegeben, nur `mail_service_api_key_set`.
- `PUT /api/admin/daily-report/config` – Berichtskonfiguration speichern.
  Ein leer gelassener API-Key behält den vorhandenen Wert bei.
- `POST /api/admin/daily-report/trigger` – Bericht sofort versenden,
  unabhängig vom Aktiv-Schalter.

## PV-Prognose

- `GET /api/forecast` – sieben Tage erwartete PV-Leistung und Energie aus
  den historischen Messwerten jedes Wechselrichters und Open-Meteo-
  Strahlungsdaten. Liefert Stundenwerte, Tagesenergie, Prognosebereich,
  Produktionszeitraum, Modell-Rückvergleich und getrennte Tageswerte je
  Wechselrichter. Noch nicht begonnene Zielstunden werden automatisch für
  den späteren Ist-Vergleich gespeichert.
- `GET /api/forecast/accuracy?days=30` – vergleicht die gespeicherten
  Stundenprognosen mit der später gemessenen PV-Erzeugung. Liefert erwartete
  und tatsächliche Energie, Abweichung und Genauigkeit insgesamt, je Tag und
  je Wechselrichter.
