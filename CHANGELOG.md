# Changelog

Änderungen je Version. Vergabe der Nummern: [docs/OPERATIONS.md](docs/OPERATIONS.md#versionen-und-releases).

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
