# Installation und Konfiguration

[Zurück zum README](../README.md)

## Einrichtung

### 1. Wechselrichter konfigurieren

```bash
cp config/inverters.example.json config/inverters.json
```

Dann `config/inverters.json` mit IP-Adresse(n) und Passwort/Gerätepasswort
deiner Wechselrichter befüllen. Für zwei Wechselrichter einfach beide
Einträge in der Liste lassen, für einen nur einen Eintrag:

```json
[
  { "id": "wr1", "name": "Wechselrichter Dach Süd", "host": "192.168.1.50", "password": "..." }
]
```

Das Passwort ist dasselbe, mit dem du dich auch an der Web-Oberfläche des
Wechselrichters (`http://<ip-des-wechselrichters>`) anmeldest.

**Bei zwei oder mehr Wechselrichtern am selben Hausanschluss** (z.B. ein
Wechselrichter mit Batterie + Netzzähler/KSEM als "Master", ein zweiter ohne
eigenen Zähler, der per AC die Batterie des ersten mitlädt) unbedingt den
[Hinweise für mehrere Wechselrichter](CALCULATIONS.md#mehrere-wechselrichter-hausverbrauchnetz-korrekt-berechnen) lesen und `has_grid_meter` passend setzen – sonst werden
Hausverbrauch und Netzbezug in der "Alle (Summe)"-Ansicht falsch berechnet.

### Konfigurationsreferenz für Wechselrichter

Jeder Eintrag in `config/inverters.json` unterstützt folgende Felder:

| Feld | Erforderlich | Standard | Bedeutung |
| --- | --- | --- | --- |
| `id` | ja | – | Eindeutige interne Geräte-ID |
| `name` | nein | Wert aus `id` | Anzeigename im Dashboard |
| `host` | ja | – | IP-Adresse oder Hostname |
| `password` | ja | – | Gerätepasswort des Plenticore |
| `port` | nein | `80` | HTTP-Port der Wechselrichter-API |
| `has_grid_meter` | nein | `true` | Kennzeichnet das Gerät mit dem echten Netzzähler/KSEM |
| `battery_power_inverted` | nein | `false` | Kehrt das Vorzeichen der Batterieleistung für Berechnungen um |
| `latitude`, `longitude` | nein | leer | Standortkoordinaten für die Wetterprognose |

Boolesche Werte müssen in JSON als `true` oder `false` angegeben werden,
nicht als Zeichenketten.

### PV-Prognose konfigurieren

Die Standortkoordinaten lassen sich im Dashboard unter **Admin →
PV-Prognose** pflegen. Weitere technische Anlagendaten sind nicht nötig: Die
App lernt die Leistung und den zeitlichen Verlauf jedes Wechselrichters aus
seinen historischen PV-Messwerten und den historischen Wetterdaten (Open-
Meteo, `energy_forecast.py`). Dabei fließen neun stündliche Wetterwerte
ein: Global-, Direkt- und Diffusstrahlung, Lufttemperatur, Bewölkungsgrad,
Windgeschwindigkeit (nur indirekt über eine geschätzte Modultemperatur,
siehe `_estimate_cell_temperature_c`), Luftfeuchte, Schneehöhe und
Luftdruck. Die relative Gewichtung dieser Werte in der Vorhersage wird bei
ausreichender Historie automatisch je Wechselrichter gelernt (siehe
`fit_distance_weights`), statt fest vorgegeben zu sein.

Die Anwendung erzeugt die Prognose auch ohne geöffnetes Dashboard regelmäßig
im Hintergrund. Sobald die jeweiligen Stunden vorbei sind, werden Prognose
und echte Erzeugung automatisch verglichen. Der Abschnitt
**Prognosekontrolle** zeigt Erwartung, Ist-Wert und Abweichung getrennt je
Wechselrichter. Nach der ersten Installation benötigt diese Auswertung daher
mindestens einen abgeschlossenen Prognosetag.

Die Prognose wird laufend neu berechnet (alle 30 Minuten, siehe
`energy_forecast.CACHE_TTL`), solange die jeweiligen Stunden noch nicht
begonnen haben. Damit Mail-Report, Dashboard-Tagesübersicht und
Prognosekontrolle für denselben Tag nicht je nach Abrufzeitpunkt
unterschiedliche Werte zeigen, wird die Prognose für den Folgetag ab einer
festen Uhrzeit (`FORECAST_FREEZE_TIME`, Standard 22:00 Uhr lokal am Vortag)
endgültig festgeschrieben und danach nicht mehr verändert - unabhängig
davon, ob die jeweilige Stunde selbst schon begonnen hat.

Mit jeder festgeschriebenen Prognose bleiben auch ihre Eingaben erhalten.
So lässt sich später nachvollziehen, warum eine Prognose danebenlag:

- `forecast_weather_snapshots`: die Wetter-*Vorhersage* je Stunde, aus der
  die Prognose berechnet wurde. Das spätere Ist-Wetter steht in
  `weather_hourly` mit demselben Zeitstempel (Ende der Stunde), beide lassen
  sich also direkt vergleichen.
- `forecast_model_runs`: der Modellzustand je Wechselrichter (Methode,
  gelernte Gewichte, Rückvergleichsfehler, Trainingszeitraum,
  `MODEL_VERSION`). Verknüpft über `device_id` und
  `generated_at = forecast_predictions.updated_at`. Überholte Läufe werden
  automatisch gelöscht, es bleibt etwa ein Lauf pro Tag.

Sobald 60 Tage Wetter-Vorhersage gesammelt sind
(`energy_forecast.FORECAST_TRAINING_MIN_DAYS`), prüft jeder Prognoselauf
zusätzlich, ob das Modell besser wird, wenn es auf Vorhersage- statt auf
Ist-Wetter trainiert. Dafür sagen beide Varianten die jüngsten 20 % der
gesammelten Stunden aus der damaligen Wetter-Vorhersage voraus, gelernt wird
nur aus der Zeit davor. Die Vorhersage-Variante wird nur genommen, wenn ihr
Fehler mindestens 1 % kleiner ist. Welche Variante gerade läuft und wie der
Vergleich ausging, steht in `forecast_model_runs.weather_basis` und
`basis_comparison`. Im Dashboard steht dann zusätzlich „auf
Vorhersage-Wetter“ beim Modell. Es ist nichts einzustellen.

Zusätzlich zum 30-Minuten-Takt wird die Prognose garantiert kurz nach
Mitternacht (00:01 Uhr lokal) neu berechnet, unabhängig davon, wie frisch
der bisherige Cache-Eintrag noch ist. Damit zeigen "Heute"/"Morgen" im
Dashboard zuverlässig den korrekten Tag, auch falls der reguläre
30-Minuten-Takt einmal ins Stocken geraten sein sollte.

Optional können dieselben Werte direkt beim jeweiligen Wechselrichter in
`inverters.json` als Startkonfiguration stehen:

```json
{
  "id": "wr1",
  "name": "Wechselrichter Dach Süd",
  "host": "192.168.1.50",
  "password": "...",
  "latitude": 50.000000,
  "longitude": 8.000000
}
```

Standortdaten müssen nur bei einem Wechselrichter hinterlegt werden. Nach dem
ersten Speichern im Admin-Bereich liegt die Konfiguration in der Datenbank
und hat
Vorrang vor den Startwerten aus `inverters.json`. Die Datei selbst bleibt
unverändert, da sie im Container absichtlich nur lesbar eingebunden ist.

### 2. Optional: Abfrageintervall/Zeitzone anpassen

```bash
cp .env.example .env
```

`POLL_INTERVAL_SECONDS` steuert, wie oft (in Sekunden) abgefragt wird.
Standard: 15 Sekunden. `TIMEZONE` legt fest, wann der Tag für die
"heute"-Kacheln beginnt (Standard: `Europe/Berlin`).
### Umgebungsvariablen

Die mitgelieferte `docker-compose.yml` reicht diese Variablen aus `.env`
an den Container weiter:

| Variable | Standard | Bedeutung |
| --- | --- | --- |
| `POLL_INTERVAL_SECONDS` | `15` | Polling-Intervall in Sekunden |
| `TIMEZONE` | `Europe/Berlin` | Zeitzone für Tagesgrenzen und Berichte |
| `AUTO_IMPORT_HISTORY` | `true` | Automatischen Historienabgleich beim Start aktivieren |
| `AUTO_IMPORT_DAYS` | `35` | Importzeitraum; `0`, `all` oder `unbegrenzt` bedeutet maximal verfügbar |
| `GRID_POWER_INVERTED` | `false` | Vorzeichen von Netzbezug/Einspeisung global umkehren |
| `BIND_ADDRESS` | leer (alle Adressen) | Adresse des Hosts, an der Port 8000 lauscht |
| `DAILY_REPORT_ENABLED` | `true` | Täglichen Bericht grundsätzlich aktivieren |
| `DAILY_REPORT_TIME` | `19:00` | Versandzeit in lokaler Zeitzone |
| `DAILY_REPORT_RECIPIENTS` | leer | Kommagetrennte Empfänger |
| `MAIL_SERVICE_URL` | leer | Vollständiger `POST /send`-Endpunkt |
| `MAIL_SERVICE_API_KEY` | leer | API-Key für den Mail-Service |
| `MAIL_SERVICE_FROM_NAME` | `Kostal Plenticore Monitor` | Anzeigename des Absenders |
| `DATABASE_URL` | – | **Pflicht.** Verbindung zur PostgreSQL-Datenbank (siehe [Datenbank einrichten](#datenbank-einrichten)) |

Beim direkten Start des Backends oder in einer eigenen Container-
Konfiguration unterstützt `app/config.py` zusätzlich:

| Variable | Standard | Bedeutung |
| --- | --- | --- |
| `CONFIG_PATH` | `/app/config/inverters.json` | Pfad zur Geräte-Konfiguration |
| `DATA_DIR` | `/app/data` | Verzeichnis für die persistenten Logdateien |
| `LOG_FILE` | `<DATA_DIR>/logs/app.log` | Persistente Logdatei |
| `FRONTEND_DIR` | `/app/frontend` | Verzeichnis des statischen Frontends |
| `INVERTER_HOST`, `INVERTER_PASSWORD` | leer | Fallback für genau ein Gerät, wenn keine Konfigurationsdatei geladen wurde |
| `INVERTER_ID`, `INVERTER_NAME`, `INVERTER_PORT` | `wr1`, `Wechselrichter`, `80` | Metadaten dieses Fallback-Geräts |
| `INVERTER_HAS_GRID_METER` | `true` | Netzzähler-Kennzeichen des Fallback-Geräts |
| `INVERTER_BATTERY_POWER_INVERTED` | `false` | Batterie-Vorzeichen des Fallback-Geräts |

Diese zusätzlichen Variablen stehen zwar im Python-Code zur Verfügung, werden
von der mitgelieferten Compose-Datei aber nicht automatisch aus `.env`
durchgereicht.


### Datenbank einrichten

Die Anwendung speichert alles in einer PostgreSQL-Datenbank – Messwerte,
Benutzerkonten, Caches und Konfiguration. Eine laufende PostgreSQL-Instanz
ist deshalb Voraussetzung; ohne `DATABASE_URL` startet die Anwendung nicht.

Leg dort zunächst eine eigene Datenbank samt eigenem Benutzer an:

```sql
CREATE USER kostal_app WITH PASSWORD 'GEHEIM';
CREATE DATABASE kostal_app OWNER kostal_app;
```

Die Tabellen legt die Anwendung beim ersten Start selbst an, die Datenbank
darf also leer bleiben.

Dann in `.env` eintragen:

```bash
DATABASE_URL=postgresql://kostal_app:GEHEIM@postgres:5432/kostal_app
```

Die mitgelieferte `docker-compose.yml` bindet das externe Docker-Netzwerk
`dbnet` ein, über das der Datenbank-Container unter dem Namen `postgres`
erreichbar ist. Läuft die Datenbank anderswo, sind Netzwerkname in der
Compose-Datei und Host in `DATABASE_URL` entsprechend anzupassen.

Der Treiber (`psycopg`) ist im Image enthalten, ein zusätzlicher Build ist
nicht nötig.

Das Verzeichnis `./data` bleibt weiterhin eingebunden, enthält aber nur
noch die Logdateien.

#### Frühere Versionen mit SQLite

Bis einschließlich September 2026 speicherte die Anwendung in einer
SQLite-Datei unter `./data/kostal.db`. Wer von einer solchen Installation
kommt, überträgt den Bestand mit dem mitgelieferten Skript
`app/migrate_to_postgres.py`:

```bash
docker compose exec -e DATABASE_URL=postgresql://kostal_app:GEHEIM@postgres:5432/kostal_app \
    kostal-monitor python -m app.migrate_to_postgres
```

Liegt die SQLite-Datei nicht unter dem alten Standardpfad `/app/data/kostal.db`
(im Container), lässt sich der Pfad über `SQLITE_SOURCE_PATH` überschreiben.
Das Skript liest die Datei ausschließlich lesend, lässt sie unverändert und
darf beliebig oft laufen; sinnvoll ist, es einmal im laufenden Betrieb zum
Prüfen auszuführen und ein zweites Mal bei gestoppter Anwendung, um die
inzwischen dazugekommenen Messwerte nachzuziehen.

### 3. Starten

```bash
docker compose build --pull && docker compose up -d
```

Danach ist das Dashboard unter `http://<ip-des-servers>:8000` erreichbar,
z.B. `http://localhost:8000` wenn es lokal läuft, oder `http://<raspberry-ip>:8000`
wenn es auf einem Raspberry Pi/NAS/Home-Server läuft.

Port 8000 lauscht dabei auf allen Adressen des Hosts. Docker umgeht Firewalls
wie ufw, der Port ist also auch dann im ganzen Heimnetz offen, wenn die
Firewall ihn sperrt. Mit `BIND_ADDRESS` in der `.env` lässt er sich auf eine
Adresse beschränken: `127.0.0.1` für einen Reverse Proxy auf demselben Host,
sonst z.B. die VPN-Adresse des Hosts. Das Dashboard ist dann nur noch unter
dieser Adresse erreichbar.

### Logs ansehen

```bash
docker compose logs -f
```

Verbindungsprobleme zu einem Wechselrichter werden dort als Warnung geloggt,
ohne dass die Anwendung abstürzt – der nächste Abfrage-Zyklus versucht es
automatisch erneut.

## Benutzerverwaltung / Login

Das Dashboard ist jetzt durchgängig durch einen Login geschützt – ohne
gültige Anmeldung liefert die API überall `401` und das Frontend leitet
automatisch zur Login-Seite um. Es gibt zwei Rollen:

- **admin** – volle Rechte, zusätzlich Zugriff auf die Benutzerverwaltung
  (Nutzer auflisten, Passwörter anderer Nutzer zurücksetzen).
- **betreiber** – normaler Zugriff auf Dashboard/Diagramme, kann nur das
  eigene Passwort ändern.

### Erste Anmeldung

Beim allerersten Start (wenn die `users`-Tabelle noch leer ist) legt die App
automatisch drei Nutzer an: `admin` (Rolle admin), `betreiber1` und
`betreiber2` (Rolle betreiber) – jeweils mit einem zufällig erzeugten
Initial-Passwort.
Diese Passwörter werden beim ersten Start **einmalig ausgegeben**:

```bash
docker compose logs -f kostal-monitor
```

Dort erscheint ein Block wie:

```
======================================================================
ERSTE ANMELDEDATEN (nur jetzt im Log sichtbar - bitte notieren
und nach dem ersten Login ueber "Passwort aendern" ersetzen):
  Benutzername: admin        Passwort: xxxxxxxxxxxxxx
  Benutzername: betreiber1   Passwort: xxxxxxxxxxxxxx
  Benutzername: betreiber2   Passwort: xxxxxxxxxxxxxx
======================================================================
```

Bitte notieren und danach über den Button "Passwort ändern" (oben rechts im
Dashboard) durch ein eigenes Passwort ersetzen – bei diesen drei
Initial-Konten öffnet sich der Passwort-Ändern-Dialog beim ersten Login
automatisch. Die Aufforderung erfolgt derzeit in der Oberfläche und ist nicht
serverseitig erzwungen. Die Zugangsdaten landen außerdem in der persistenten
Logdatei `data/logs/app.log`; diese Datei muss geschützt und nach der
Übernahme der Konten bei Bedarf bereinigt werden.

### Passwort ändern / vergessen

Jeder angemeldete Nutzer kann über "Passwort ändern" (Topbar) sein eigenes
Passwort setzen – dafür muss das aktuelle Passwort bekannt sein; das neue
Passwort muss mindestens 12 Zeichen lang sein. Nach dem Wechsel werden alle
bestehenden Sitzungen beendet und eine erneute Anmeldung ist erforderlich. Hat jemand
sein Passwort vergessen, kann ein Admin es über die Benutzerverwaltung
("Benutzerverwaltung"-Button, nur für Rolle admin sichtbar) zurücksetzen:
dort wird ein neues, zufälliges Passwort angezeigt (nur einmal – merken
oder direkt an die Person weitergeben). Beim nächsten Login öffnet die
Oberfläche automatisch den Dialog zum Ändern dieses Passworts.

### Technische Details

- Passwörter werden nicht im Klartext gespeichert, sondern als
  PBKDF2-HMAC-SHA256-Hash (200.000 Iterationen) mit individuellem Salt je
  Nutzer.
- Sitzungen laufen über ein httponly-Cookie (kein Zugriff per JavaScript,
  schützt gegen einfaches Auslesen durch eingeschleusten Code) und sind
  serverseitig gespeichert – ein Logout invalidiert die aktuelle Sitzung;
  ein Passwort-Wechsel oder Admin-Reset invalidiert alle Sitzungen des
  betroffenen Nutzers sofort. Ein Container-Neustart meldet bereits angemeldete
  Nutzer nicht ab (Sitzungen sind 30 Tage gültig).
- Das Cookie verwendet `HttpOnly` und `SameSite=Lax`. Mit `COOKIE_SECURE=true`
  in der `.env` setzt die Anwendung zusätzlich das `Secure`-Flag, sodass der
  Browser es nur über HTTPS sendet. Das ist vor einer Veröffentlichung im
  Internet Pflicht (zusammen mit einem HTTPS-Reverse-Proxy). Im reinen
  HTTP-LAN muss es `false` bleiben, sonst speichert der Browser das Cookie
  nicht und der Login scheitert.
- Sitzungs-Token und der Mail-Service-API-Key werden in der Datenbank
  gespeichert.
  Der API-Key wird zwar nie an das Frontend zurückgegeben, liegt in der
  Datenbank aber im Klartext vor. Backups der Datenbank sind daher geheim zu
  halten.
- Die Nutzerverwaltung bietet kein 2FA und keinen Passwort-Reset per E-Mail.

### Update von einer Version ohne Benutzerverwaltung

Bereits vorhandene Messwerte (`data/kostal.db`) bleiben beim Update
vollständig erhalten: die App legt beim Start nur die neu hinzugekommenen
Tabellen (`users`, `sessions`) an, die bestehende `readings`-Tabelle wird
dabei nicht angefasst. Ein einfaches `docker compose build --pull && docker compose up -d` reicht
aus, um die neuen Tabellen zu ergänzen und die drei Standardnutzer
anzulegen – die komplette bisherige Historie bleibt wie gewohnt abrufbar.

## Täglicher Mail-Report

Einmal täglich, zu einer festen (konfigurierbaren) Uhrzeit, verschickt die
App eine gestaltete HTML-Zusammenfassungsmail mit denselben Werten wie im
Dashboard:

- Welche Wechselrichter aktiv/erreichbar waren und wie viel PV-Ertrag sie
  – einzeln und in Summe – an diesem Tag bereits erzielt haben.
- Einspeisung über mehrere Zeiträume (heute, gestern, vorgestern, diese/
  letzte Woche, dieser/letzter Monat) – wie die "Einspeisung"-Tabelle im
  Dashboard.
- Heutiger Hausverbrauch aufgeschlüsselt nach PV-/Batterie-/Netz-Anteil –
  wie das "Tagesverbrauch"-Diagramm.
- Aktueller Batterie-Ladestand je Gerät mit Batterie.

Der Versand läuft über einen separaten, zentralen Mail-Service (`POST
/send`), nicht über einen eigenen SMTP-Versand in dieser App. Ein Beispiel
für einen kompatiblen Service ist
[broercon/Mailserver](https://github.com/broercon/Mailserver); falls dieses
Repository für dich nicht erreichbar/geeignet ist, reicht grundsätzlich
jeder eigene HTTP-Endpunkt, der `POST /send` mit den unten genannten Feldern
(Empfänger, Betreff/Inhalt, API-Key) entgegennimmt.

### Einrichtung über die Admin-Oberfläche (empfohlen)

Als Nutzer mit Rolle **admin** oben rechts auf **"Mail-Report"** klicken.
Dort lassen sich vollständig über die Weboberfläche einstellen – ohne
Server-/Umgebungsvariablen-Zugriff:

- Aktiv/inaktiv
- Uhrzeit
- Empfänger-Adresse(n) (kommagetrennt, beliebig viele)
- Mail-Service-URL (`POST /send`-Endpunkt des Mailserver-Repos)
- Mail-Service API-Key (muss einem der dort unter `API_KEYS` vergebenen
  Keys entsprechen; ein bereits gespeicherter Key bleibt beim Speichern
  erhalten, wenn das Feld leer gelassen wird – er wird aus Sicherheitsgründen
  nie wieder im Klartext angezeigt)
- Absender-Anzeigename (optional)

Über **"Testmail jetzt senden"** lässt sich die Konfiguration sofort prüfen,
unabhängig vom Uhrzeit-Zeitpunkt und auch wenn "Aktiv" noch nicht gesetzt
ist. Änderungen wirken sofort, ohne den Container neu zu starten.

Da Mailserver und dieser Monitor üblicherweise zwei getrennte
`docker-compose`-Projekte sind, muss die Mail-Service-URL von diesem
Container aus erreichbar sein. Zwei Möglichkeiten:
- Einfach: die LAN-IP oder den Hostnamen des Servers verwenden, auf dem
  der Mail-Service läuft, plus dessen veröffentlichten Port (Default
  `8080`) – z.B. `http://192.168.178.50:8080/send`.
- Alternativ: beide Compose-Projekte einem gemeinsamen externen
  Docker-Netzwerk beitreten lassen und dann den Container-Namen
  (`http://mail-api:8080/send`) verwenden.

### Alternative: Einrichtung über Umgebungsvariablen

Wer die Admin-Oberfläche nicht nutzen möchte, kann stattdessen `.env`
befüllen (siehe `.env.example`: `DAILY_REPORT_ENABLED`, `DAILY_REPORT_TIME`,
`DAILY_REPORT_RECIPIENTS`, `MAIL_SERVICE_URL`, `MAIL_SERVICE_API_KEY`,
`MAIL_SERVICE_FROM_NAME`) und den Container neu starten. Diese Werte dienen
nur als Erstbefüllung: Sobald einmal über die Admin-Oberfläche gespeichert
wurde, hat die dortige (in der Datenbank abgelegte) Konfiguration Vorrang
vor den Umgebungsvariablen.

### Was zählt als "aktiv"?

Ein Wechselrichter gilt als aktiv, wenn der Poller innerhalb der letzten
drei Poll-Intervalle (mindestens aber 120s) tatsächlich einen Messwert von
ihm erhalten hat (siehe `app/daily_summary.py:device_online_map`). Ein
Gerät, das seit Containerstart noch nie erfolgreich erreicht wurde, gilt
als nicht aktiv.
