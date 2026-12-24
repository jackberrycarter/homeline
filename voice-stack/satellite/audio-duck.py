#!/usr/bin/env python3
"""Work Out audio ducking (systemd --user work-out-duck.service).

While the workshop satellite is listening, processing or responding, the kiosk browser's
audio (YouTube or Plex) is turned down to DUCK_PERCENT. It goes back to the level it had
once the satellite has been idle for RESTORE_AFTER seconds. Only Chromium streams are
touched. HomeServer's own voice plays through LVA, so it is never ducked.
Fail-safe: if HA can't be read, the satellite counts as idle and levels are restored.
"""
import json
import os
import signal
import subprocess
import sys
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import ha  # noqa: E402

SAT = "assist_satellite.voice_satellite_assist_satellite"
BUSY = {"listening", "processing", "responding"}
DUCK_PERCENT = 20
POLL = 0.5
RESTORE_AFTER = 1.0
LOG = os.path.expanduser("~/docker/voice-satellite/work-out-duck.log")


def log(msg):
    with open(LOG, "a") as f:
        f.write(time.strftime("%F %T ") + msg + "\n")


def pactl_json(*args):
    out = subprocess.run(["pactl", "-f", "json", *args], capture_output=True, text=True, timeout=10).stdout
    return json.loads(out or "[]")


def chromium_streams():
    """index -> current volume string (e.g. '100%') for every Chromium playback stream."""
    found = {}
    for s in pactl_json("list", "sink-inputs"):
        props = s.get("properties", {})
        name = (props.get("application.name") or "").lower()
        binary = (props.get("application.process.binary") or "").lower()
        if "chrom" in name or "chrom" in binary:
            vol = s.get("volume", {}).get("front-left", {}).get("value_percent") or "100%"
            found[s["index"]] = vol
    return found


def set_volume(idx, pct):
    subprocess.run(["pactl", "set-sink-input-volume", str(idx), pct], capture_output=True, timeout=10)


def main():
    ducked = {}  # sink-input index -> level to restore to
    quiet_since = None

    def restore_all():
        for idx, level in list(ducked.items()):
            set_volume(idx, level)
        if ducked:
            log(f"restored {len(ducked)} stream(s)")
        ducked.clear()

    def on_term(*_):
        restore_all()
        sys.exit(0)

    signal.signal(signal.SIGTERM, on_term)
    log("work-out-duck start")
    while True:
        try:
            st = ha.state(SAT)
        except Exception:
            st = None
        now = time.time()
        if st in BUSY:
            quiet_since = None
            for idx, level in chromium_streams().items():
                if idx not in ducked:
                    ducked[idx] = level
                    set_volume(idx, f"{DUCK_PERCENT}%")
                    log(f"ducked stream {idx} from {level} to {DUCK_PERCENT}% (satellite {st})")
        elif ducked:
            quiet_since = quiet_since or now
            if now - quiet_since >= RESTORE_AFTER:
                restore_all()
        time.sleep(POLL)


if __name__ == "__main__":
    main()
