# Changelog

Änderungen je Version. Vergabe der Nummern: [docs/OPERATIONS.md](docs/OPERATIONS.md#versionen-und-releases).

## v1.1.5 – 2027-01-02

### Sicherheit

- `ausrollen.sh` baut mit `--pull`. Vorher blieb das Basis-Image auf dem lokal
  vorhandenen Stand, ohne dessen Sicherheitsupdates

## v1.1.4 – 2026-12-31

### Behoben

- Ein Import verwirft nur noch die gespeicherten Auswertungen der Tage mit
  neuen Messwerten statt des ganzen Zeitraums von 35 Tagen
- Der manuelle Import mit `--commit` aktualisiert auch die Auswertung zur
  Speicher-Erweiterung

## v1.1.3 – 2026-12-31

### Behoben

- Fehlende Tage werden in Blöcken von höchstens sieben Tagen berechnet, das
  braucht weniger Arbeitsspeicher

## v1.1.2 – 2026-12-31

### Behoben

- Fehler 500 im Dashboard, wenn mehrere Auswertungen gleichzeitig dieselben
  fehlenden Tage oder Stunden berechneten. Jetzt rechnet nur noch eine
  Anfrage, die anderen warten auf das Ergebnis

## v1.1.1 – 2026-12-31

### Behoben

- Der Logdaten-Abgleich beim Start lud die gesamte Messhistorie in den
  Arbeitsspeicher, bei knapp 1 Mio. Messwerten je Wechselrichter rund 3 GB.
  Er lädt jetzt nur die Messwerte, die er vergleicht

## v1.1.0 – 2026-12-28

### Neu

- `BIND_ADDRESS` in der `.env` beschränkt Port 8000 auf eine Adresse des
  Hosts. Ohne die Angabe lauscht er wie bisher auf allen Adressen

## v1.0.0 – 2026-12-27

Erste Version mit Nummer. Der Funktionsumfang steht im [README](README.md#funktionen).

### Neu

- Die laufende Version steht im Dashboard unten auf der Seite
- `scripts/ausrollen.sh` baut und startet die Anwendung mit der Version aus dem Git-Tag
- Security-Header mit Content-Security-Policy; Chart.js kommt vom eigenen
  Server statt von cdnjs
- Der Mail-Dienst ist über das Docker-Netz `mailserver_default` angebunden

### Behoben

- Antworten auf ungültige Eingaben (422) enthalten nicht mehr die ganze
  Eingabe. Fehlte beim Login der Benutzername, stand darin das Passwort
- Prognose: Sind Ist-Wetter und Wettervorhersage gleich gut, entscheidet nicht
  mehr das Rundungsrauschen über die Trainingsgrundlage
