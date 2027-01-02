# Betrieb und Fehlerdiagnose

[Zurück zum README](../README.md)

## Polling stoppt nachts / zu einer bestimmten Uhrzeit

Frühere Versionen hatten einen Bug, bei dem das Polling dauerhaft stehen
blieb, wenn ein Wechselrichter die Verbindung auf ungewöhnliche Weise
trennte (z.B. nachts, wenn das Gerät ohne PV-Ertrag in einen
Stromsparmodus geht oder sich selbst neu startet) – ein nicht vorgesehener
Fehlertyp lief dann ungebremst durch die Abfrage-Logik hindurch und
beendete den Hintergrund-Task für **alle** Wechselrichter, bis der
Container manuell neu gestartet wurde. Das äußerte sich genau so: die App
hörte zuverlässig zu einer bestimmten Uhrzeit auf, Daten abzufragen.

Das ist jetzt behoben: `fetch_reading()` fängt jetzt jeden Fehlertyp ab
(nicht mehr nur eine feste Liste "erwarteter" Netzwerkfehler) und gibt
stattdessen `None` zurück; zusätzlich ist jedes Gerät im Polling-Zyklus
gegeneinander isoliert (ein Fehler bei einem Gerät beendet nicht den ganzen
Zyklus), und ein letztes Sicherheitsnetz auf Zyklus-Ebene verhindert, dass
ein unvorhergesehener Fehler das Polling dauerhaft stoppt – im Fehlerfall
wird stattdessen im nächsten Zyklus (`POLL_INTERVAL_SECONDS`) automatisch
ein neuer Versuch unternommen.

Falls die Wechselrichter selbst weiterhin regelmäßig zu einer bestimmten
Uhrzeit (z.B. gegen 4 Uhr nachts) kurz nicht erreichbar sind, ist das meist
kein App-Problem, sondern ein bekanntes Verhalten mancher
Kostal-Plenticore-Geräte: das Kommunikationsmodul kann nachts ohne
PV-Ertrag in einen Stromsparmodus gehen oder sich selbst neu starten. Das
führt jetzt nur noch zu ein oder zwei übersprungenen Abfrage-Zyklen
(sichtbar als Warnung in den Logs, siehe unten), nicht mehr zum dauerhaften
Stillstand.

Zur Kontrolle in den Logs nachsehen:

```bash
docker compose logs --no-color kostal-monitor | grep -i "nicht erreichbar\|Unerwarteter Fehler"
```

Zusätzlich gibt es einen **Watchdog**: Kommt über mehrere Minuten kein
einziger erfolgreicher Abruf zustande (Standard: `max(5 Minuten, 20 ×
POLL_INTERVAL_SECONDS)`), startet die App das Polling **intern selbst neu** –
sie bricht den womöglich hängenden Abruf ab, baut die Geräteverbindungen
frisch auf und pollt weiter, ohne dass ein manueller Container-Neustart
(`docker compose build --pull && docker compose up -d`) nötig ist. Das fängt auch seltene *Hänger*
ab, bei denen der Prozess zwar noch läuft (also `restart: unless-stopped`
nicht greift), aber keine neuen Daten mehr liefert. Falls ein
Wechselrichter nachts nur schläft, ist der Neustart unschädlich – es wird
dann einfach weiter erfolglos versucht, bis das Gerät morgens wieder
antwortet.

## Versionen und Releases

Maßgeblich ist das Git-Tag (`vMAJOR.MINOR.PATCH`), eine zweite Versionsangabe
im Code gibt es bewusst nicht:

- PATCH: Fehlerbehebungen
- MINOR: neue Funktionen
- MAJOR: Änderungen, die beim Update Handarbeit verlangen

Jedes Thema bekommt eine eigene Version, auch wenn mehrere zusammen in einem
Pull Request stehen.

Die laufende Version steht im Dashboard unten auf der Seite. Ein Release:

1. In `CHANGELOG.md` den Abschnitt der neuen Version anlegen und die Änderung
   per Pull Request nach `master` bringen.
2. `git switch master && git pull`
3. `git tag -a v1.0.1 -m "Version 1.0.1" && git push origin v1.0.1`
4. `gh release create v1.0.1 --verify-tag --title "v1.0.1" --notes "..."`
5. `./scripts/ausrollen.sh`

`ausrollen.sh` baut das Image, startet den Container neu und nennt das Image
zusätzlich nach der Version. Ein einfaches `docker compose build --pull && docker compose up -d`
funktioniert weiterhin, zeigt aber „Version unbekannt“. Zurück auf eine frühere
Version:

```bash
docker tag kostal-plenticore-monitor-kostal-monitor:v1.0.0 kostal-plenticore-monitor-kostal-monitor:latest
docker compose up -d --no-build
```

## Logs

Neben den Docker-Logs schreibt die Anwendung nach
`data/logs/app.log`. Die Datei rotiert bei ungefähr 2 MB; drei ältere
Versionen werden aufbewahrt. Beim ersten Start ausgegebene Initialpasswörter
können deshalb auch in diesen persistenten Logs stehen.

## Daten sichern

Die Messwerte liegen in der PostgreSQL-Datenbank, nicht im Verzeichnis
`data/` – ein Kopieren des Verzeichnisses sichert sie also **nicht**. Der
Dump läuft im laufenden Betrieb, ein Stoppen ist nicht nötig (`pg_dump`
arbeitet auf einem konsistenten Snapshot):

```bash
pg_dump -Fc -d "$DATABASE_URL" > kostal_app.dump
```

Zurückspielen in eine leere Datenbank:

```bash
pg_restore -d "$DATABASE_URL" --no-owner --no-acl kostal_app.dump
```

Wer die Datenbank über einen eigenen Infrastruktur-Stack betreibt, hat dafür
üblicherweise bereits ein Backup-Skript, das alle App-Datenbanken erfasst –
dann genügt es, dort einmal zu prüfen, dass die Datenbank dieser App
enthalten ist.

Das Verzeichnis `data/` enthält weiterhin die Logdateien und sollte
mitgesichert werden.

Die Datenbank enthält nicht nur Messwerte, sondern auch
Benutzerkonten, Passwort-Hashes, aktive Sitzungstoken, den Energie-Cache und
die Mail-Report-Konfiguration einschließlich eines eventuell gespeicherten
API-Keys. Backup und Logdateien müssen daher wie Zugangsdaten behandelt
werden.
