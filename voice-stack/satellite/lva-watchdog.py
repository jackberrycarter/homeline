#!/usr/bin/env python3
"""LVA watchdog for the workshop satellite (systemd --user lva-watchdog.service).

Two triggers, both -> `docker restart linux-voice-assistant`:
 1. Interaction end: 12s after the satellite goes back to idle from listening/
    processing/responding (upstream #355 wedge happens after TTS playback). A new
    interaction inside the 12s cancels it. unavailable->idle (a reconnect) is ignored,
    or the watchdog would trigger itself forever (bitten 2026-08-24).
 2. Heartbeat: lva/config/.heartbeat (written by lva/hb/sitecustomize.py on every mic
    read, every 5s) older than 20s while the container runs and isn't muted.
30s cooldown after any restart. If heartbeat restarts loop (>5 in 10 min) it backs
off for 10 min and logs it, rather than hammering.
"""
import calendar
import os
import subprocess
import sys
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import ha  # noqa: E402

SAT = "assist_satellite.voice_satellite_assist_satellite"
MUTE = "switch.voice_satellite_mute"
C = "linux-voice-assistant"
BASE = os.path.expanduser("~/docker/voice-satellite")
HB = f"{BASE}/lva/config/.heartbeat"
LOG = f"{BASE}/lva-watchdog.log"


def log(msg):
    with open(LOG, "a") as f:
        f.write(time.strftime("%F %T ") + msg + "\n")


def started_at():
    """Container start time (epoch) if running, else None."""
    r = subprocess.run(["docker", "inspect", "-f", "{{.State.Running}} {{.State.StartedAt}}", C],
                       capture_output=True, text=True)
    if r.returncode or not r.stdout.startswith("true"):
        return None
    ts = r.stdout.split()[1][:19]
    return calendar.timegm(time.strptime(ts, "%Y-%m-%dT%H:%M:%S"))  # docker reports UTC


def main():
    prev, pending, cool, last_hb_check = None, None, time.time() + 30, 0.0
    hb_restarts, warned_nohb = [], False
    log("watchdog start")
    while True:
        now = time.time()
        try:
            st = ha.state(SAT)
        except Exception:
            st = None
        if st is not None and prev is not None and st != prev:
            if st == "idle" and prev not in ("idle", "unavailable"):
                pending = now + 12
            elif st not in ("idle", "unavailable"):
                pending = None
        if st is not None:
            prev = st
        if pending and now >= pending:
            pending = None
            if now >= cool:
                log("restart: interaction-end")
                subprocess.run(["docker", "restart", "-t", "5", C], capture_output=True)
                cool = time.time() + 30

        if now - last_hb_check >= 10:
            last_hb_check = now
            up = started_at()
            muted = False
            try:
                muted = ha.state(MUTE) == "on"
            except Exception:
                pass
            if up and not muted and now >= cool and now - up > 60:
                try:
                    age = now - os.path.getmtime(HB)
                except OSError:
                    age = None
                if age is None or os.path.getmtime(HB) < up:
                    if not warned_nohb:
                        log("no heartbeat since container start -- sitecustomize hook not active? (not restarting)")
                        warned_nohb = True
                elif age > 20:
                    hb_restarts = [t for t in hb_restarts if now - t < 600]
                    if len(hb_restarts) >= 5:
                        log(f"heartbeat stale {age:.0f}s but 5 restarts in 10 min -- backing off 10 min")
                        cool = now + 600
                        hb_restarts = []
                    else:
                        log(f"restart: heartbeat-stale {age:.0f}s")
                        subprocess.run(["docker", "restart", "-t", "5", C], capture_output=True)
                        hb_restarts.append(now)
                        cool = time.time() + 30
                else:
                    warned_nohb = False
        time.sleep(1)


if __name__ == "__main__":
    main()
