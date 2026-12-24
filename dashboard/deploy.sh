#!/usr/bin/env bash
# Deploy Mission Control assets, themes, and Lovelace config to Home Assistant.
# Configure HA_SSH (e.g. user@192.168.1.100), HA_CONTAINER (default: homeassistant),
# and HA_WS_HELPER / HA_SAVE_HELPER to match your setup.
set -euo pipefail
S="$(cd "$(dirname "$0")" && pwd)"
cd "$S"

VER="${1:-$(date +%Y%m%d%H%M)}"
TARGET="${TARGET:-mission-control}"
HA_SSH="${HA_SSH:-user@192.168.1.100}"
HA_CONTAINER="${HA_CONTAINER:-homeassistant}"
STAGE="$S/stage"
rm -rf "$STAGE"
mkdir -p "$STAGE/ops" "$STAGE/themes"

cp www/ops-fonts.css www/*.woff2 www/home-*.html "$STAGE/ops/"
python3 themes.py css > "$STAGE/ops/theme.css"
python3 -c '
import pathlib, subprocess
js = pathlib.Path("www/ops-cards.js").read_text()
tok = subprocess.check_output(["python3", "themes.py", "js"], text=True).strip()
assert "__THEME_JSON__" in js
pathlib.Path("stage/ops/ops-cards.js").write_text(js.replace("__THEME_JSON__", tok, 1))
'
sed -i "s|theme.css|theme.css?v=$VER|g" "$STAGE"/ops/home-*.html

python3 themes.py yaml ops  > "$STAGE/themes/ops.yaml"
python3 themes.py yaml vice > "$STAGE/themes/vice.yaml"
python3 themes.py yaml gta6 > "$STAGE/themes/gta6.yaml"

tar -C "$STAGE" -cf - ops themes | ssh -o BatchMode=yes "$HA_SSH" "
  cat > /tmp/mc-deploy.tar
  docker cp /tmp/mc-deploy.tar ${HA_CONTAINER}:/tmp/mc-deploy.tar
  docker exec ${HA_CONTAINER} sh -c '
    mkdir -p /config/www/hud /config/themes
    tar -C /config/www/hud -xf /tmp/mc-deploy.tar ops
    tar -C /config -xf /tmp/mc-deploy.tar themes
    rm -f /tmp/mc-deploy.tar
  '
  rm -f /tmp/mc-deploy.tar
"

python3 build.py "$VER" "$STAGE/dashboard.json"
echo "Staged dashboard config at $STAGE/dashboard.json (theme=$(cat theme), v=$VER)."
echo "Reload themes in Home Assistant and import dashboard.json via the Lovelace WS API."
