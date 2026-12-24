# Mission Control Dashboard Kit

Self-contained Home Assistant dashboard generator, multi-theme engine, custom
web components, and KWin live-wallpaper launcher.

## Quick start

1. Pick a theme in `theme` (`vice`, `ops`, or `gta6`).
2. Adjust entity IDs in `build.py` and `www/home-*.html` to match your Home
   Assistant sensors, calendars, and to-do lists.
3. Preview the generated CSS or theme YAML locally:

```bash
python3 themes.py css > /tmp/theme.css
python3 themes.py yaml vice > /tmp/vice.yaml
python3 build.py 1 /tmp/dashboard.json
```

4. Deploy assets and themes to your Home Assistant container via `deploy.sh`
   (set `HA_SSH` and `HA_CONTAINER` first), then load `dashboard.json` into a
   Lovelace dashboard with `kiosk-mode` enabled.
5. On a Linux KDE desktop, run `live-wallpaper.sh` and pin its window class
   (`missioncontrol`) to "Keep below others" with a KWin window rule to turn
   any monitor into an interactive home HUD.
