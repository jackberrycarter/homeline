# Mic heartbeat for LVA (workshop terminal, 2026-11-02).
# Upstream bug OHF-Voice/linux-voice-assistant#355: after a TTS reply the mic read can
# block forever with no error. We wrap _ReconnectingRecorder.record so every successful
# read touches /app/configuration/.heartbeat (at most every 5s); host-side
# lva-watchdog.py restarts the container when it goes stale. Patching at runtime (not
# editing upstream code) so image updates don't silently drop it. If upstream renames
# the class, the heartbeat never appears and the watchdog logs "no heartbeat".
import os
import sys
import threading
import time

HB = "/app/configuration/.heartbeat"


def _patch():
    for _ in range(1200):
        mod = sys.modules.get("__main__")
        cls = getattr(mod, "_ReconnectingRecorder", None)
        if cls is not None:
            orig = cls.record
            last = [0.0]

            def record(self, frames, *a, **kw):
                out = orig(self, frames, *a, **kw)
                now = time.time()
                if now - last[0] >= 5:
                    last[0] = now
                    try:
                        with open(HB, "w") as f:
                            f.write(str(now))
                    except OSError:
                        pass
                return out

            cls.record = record
            return
        time.sleep(0.5)


if os.environ.get("LVA_HEARTBEAT", "1") == "1":
    threading.Thread(target=_patch, daemon=True).start()
