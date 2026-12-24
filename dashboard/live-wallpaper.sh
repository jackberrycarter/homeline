#!/usr/bin/env bash
# Launch Mission Control as a chromeless interactive desktop "live wallpaper".
# Pin it below other windows on your target monitor using a KDE KWin window rule.
URL="${MISSION_CONTROL_URL:-http://192.168.1.100:8123/mission-control/home}"
PROFILE="${MISSION_CONTROL_PROFILE:-$HOME/.var/app/com.brave.Browser/config/mission-control-profile}"

for _ in $(seq 1 45); do
  curl -sf -o /dev/null --max-time 2 "$URL" && break
  sleep 2
done

exec flatpak run com.brave.Browser \
  --user-data-dir="$PROFILE" \
  --class=missioncontrol \
  --no-first-run \
  --no-default-browser-check \
  --disable-session-crashed-bubble \
  --disable-features=Translate,InfiniteSessionRestore \
  --app="$URL"
