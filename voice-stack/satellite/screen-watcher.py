#!/usr/bin/env python3
"""Workshop kiosk browser manager (runs inside the ha-kiosk X session).

input_select.kiosk_screen is the single source of truth (voice "plex on the screen" /
"show the home screen", Ctrl+Alt+P / Ctrl+Alt+D via xbindkeys):
  Dashboard -> photo slideshow (workshop-display container, :8765)
  Plex      -> Plex Web on this box
  YouTube   -> youtube.com in this kiosk profile (signed in; Work Out mode)
Relaunches Chromium when the mode changes or the browser dies. HA unreachable = keep
showing whatever is up (slideshow at boot).
"""
import os
import signal
import subprocess
import sys
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import ha  # noqa: E402

URLS = {"Dashboard": "http://127.0.0.1:8765/", "Plex": "http://127.0.0.1:32400/web/index.html",
        "YouTube": "https://www.youtube.com/"}
PROFILE = os.path.expanduser("~/snap/chromium/common/workshop-kiosk")
LOG = os.path.expanduser("~/docker/voice-satellite/screen-watcher.log")


def log(msg):
    with open(LOG, "a") as f:
        f.write(time.strftime("%F %T ") + msg + "\n")


def screen_size():
    """No window manager here, so Chromium must be told the screen size or it opens
    at a default half-size window."""
    try:
        out = subprocess.run(["xrandr", "--current"], capture_output=True, text=True, timeout=5).stdout
        cur = out.split("current ", 1)[1].split(",", 1)[0]
        w, h = (int(x) for x in cur.split(" x "))
        return w, h
    except Exception:
        return 2560, 1440


def launch(url):
    log(f"launch {url}")
    w, h = screen_size()
    return subprocess.Popen(
        ["/snap/bin/chromium", "--kiosk", "--noerrdialogs", "--disable-infobars", "--no-first-run",
         "--disable-session-crashed-bubble", "--disable-features=Translate", "--password-store=basic",
         "--autoplay-policy=no-user-gesture-required", "--check-for-update-interval=31536000",
         "--window-position=0,0", f"--window-size={w},{h}", "--start-fullscreen",
         f"--user-data-dir={PROFILE}", url],
        stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, start_new_session=True)


def stop(p):
    try:
        os.killpg(p.pid, signal.SIGTERM)
        p.wait(10)
    except Exception:
        try:
            os.killpg(p.pid, signal.SIGKILL)
        except Exception:
            pass


def main():
    mode, proc = "Dashboard", None
    while True:
        try:
            want = ha.state("input_select.kiosk_screen")
            if want not in URLS:
                want = mode
        except Exception:
            want = mode
        if proc is None or proc.poll() is not None or want != mode:
            if proc is not None:
                stop(proc)
            mode = want
            proc = launch(URLS[mode])
            time.sleep(3)
        time.sleep(2)


if __name__ == "__main__":
    main()
