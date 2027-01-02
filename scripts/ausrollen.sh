#!/usr/bin/env bash
#
# Baut die Anwendung neu und startet sie mit der Version aus dem Git-Tag,
# siehe docs/OPERATIONS.md, Abschnitt "Versionen und Releases".
#
#   ./scripts/ausrollen.sh
set -euo pipefail

cd "$(dirname "${BASH_SOURCE[0]}")/.."

# Z. B. v1.0.0, zwischen zwei Releases v1.0.0-3-gabc1234
APP_VERSION="$(git describe --tags --match 'v[0-9]*' --always --dirty)"
export APP_VERSION

# --pull holt das aktuelle Basis-Image samt Sicherheitsupdates. Ohne den
# Schalter baut Docker auf dem lokal vorhandenen, womoeglich alten Stand weiter.
docker compose build --pull
docker compose up -d

# So bleibt der Stand als Rueckweg erhalten.
image="$(docker compose config --images)"
docker tag "$image" "${image%%:*}:$APP_VERSION"

echo "Version $APP_VERSION laeuft:"
docker compose ps
