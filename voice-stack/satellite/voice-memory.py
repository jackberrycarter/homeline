#!/usr/bin/env python3
"""Voice memory (2026-12-01): the conversational agent's real memory.

Polls HA's assist pipeline debug history (WS; HA keeps only the last 10 runs per pipeline) for the
"Voice Assistant Custom" pipeline, appends each finished exchange (what the mic heard + what HomeServer said)
to ~/voice-memory/YYYY-MM-DD.jsonl, and publishes sensor.voice_memory via REST. The persona prompt
reads its `tonight` and `earlier` attributes. Only post-wake-word utterances, which already go to Claude.

  --dry-run   print what would be logged/published, write nothing
Retention: RETAIN_DAYS of jsonl files. Unit: systemd --user voice-memory.service.
"""
import datetime as dt
import json
import os
import random
import sys
import time

from websockets.sync.client import connect

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import ha  # noqa: E402  (token + REST helper shared by the voice-satellite host scripts)

PIPELINE_NAME = "Voice Assistant Custom"
DIR = os.path.expanduser("~/voice-memory")
SEEN_FILE = os.path.join(DIR, ".seen.json")
ENTITY = "sensor.voice_memory"
POLL = 15              # s; must beat 10 runs between polls, which nobody manages
REPUBLISH = 300        # s; /api/states entities vanish on HA restart, so republish regularly
TONIGHT_HOURS = 8
TONIGHT_MAX = 40
REPLY_CHARS = 160      # HomeServer's own lines are trimmed: the gist is enough to avoid repeats
EARLIER_N = 6
RETAIN_DAYS = 7
MAX_BYTES = 14000
DRY = "--dry-run" in sys.argv


def log(msg):
    print(f"{dt.datetime.now():%F %T} {msg}", flush=True)


class WS:
    def __init__(self):
        self.c = connect("ws://127.0.0.1:8123/api/websocket", max_size=8 * 2**20, open_timeout=10)
        self.c.recv()
        self.c.send(json.dumps({"type": "auth", "access_token": ha.TOKEN}))
        if json.loads(self.c.recv())["type"] != "auth_ok":
            raise SystemExit("HA auth failed")
        self.n = 0

    def call(self, **msg):
        self.n += 1
        msg["id"] = self.n
        self.c.send(json.dumps(msg))
        while True:
            r = json.loads(self.c.recv(timeout=20))
            if r.get("id") == self.n:
                if not r.get("success"):
                    raise RuntimeError(r.get("error"))
                return r["result"]


def pipeline_id(ws):
    for p in ws.call(type="assist_pipeline/pipeline/list")["pipelines"]:
        if p["name"] == PIPELINE_NAME:
            return p["id"]
    raise SystemExit(f"pipeline {PIPELINE_NAME!r} not found")


def parse_run(run):
    """-> (done, entry|None). done=False means the run is still in flight; look again next poll."""
    heard = reply = None
    ended = False
    for e in run.get("events", []):
        d = e.get("data") or {}
        if e["type"] == "stt-end":
            heard = (d.get("stt_output") or {}).get("text")
        elif e["type"] == "intent-start" and not heard:
            heard = d.get("intent_input")          # text-only runs (tests, typed input)
        elif e["type"] == "intent-end":
            reply = (((d.get("intent_output") or {}).get("response") or {}).get("speech") or {}).get("plain", {}).get("speech")
        elif e["type"] in ("run-end", "error"):
            ended = True
    if not ended:
        return False, None
    heard, reply = (heard or "").strip(), (reply or "").strip()
    if not heard or not reply:
        return True, None
    ts = dt.datetime.fromisoformat(run["events"][0]["timestamp"]).astimezone()
    return True, {"ts": ts.isoformat(timespec="seconds"), "heard": heard, "reply": reply}


def load_entries(days):
    out = []
    today = dt.date.today()
    for i in range(days):
        f = os.path.join(DIR, f"{today - dt.timedelta(days=i)}.jsonl")
        if os.path.exists(f):
            for line in open(f):
                try:
                    out.append(json.loads(line))
                except ValueError:
                    pass
    return sorted(out, key=lambda e: e["ts"])


def fmt(e):
    t = dt.datetime.fromisoformat(e["ts"])
    reply = e["reply"] if len(e["reply"]) <= REPLY_CHARS else e["reply"][:REPLY_CHARS].rsplit(" ", 1)[0] + "..."
    return f'{t:%a %-I:%M %p} | heard: "{e["heard"]}" | you said: "{reply}"'


def build_attrs():
    entries = load_entries(RETAIN_DAYS)
    cutoff = dt.datetime.now().astimezone() - dt.timedelta(hours=TONIGHT_HOURS)
    tonight = [e for e in entries if dt.datetime.fromisoformat(e["ts"]) >= cutoff][-TONIGHT_MAX:]
    older = [e for e in entries if dt.datetime.fromisoformat(e["ts"]) < cutoff]
    # Same pick for the whole day, so the prompt (and its cache) doesn't churn every publish.
    rng = random.Random(str(dt.date.today()))
    earlier = sorted(rng.sample(older, min(EARLIER_N, len(older))), key=lambda e: e["ts"])
    # HA won't record attributes over 16 KB and warns on every write; drop tonight's oldest lines to fit.
    while tonight and len("\n".join(map(fmt, tonight + earlier)).encode()) > MAX_BYTES:
        tonight.pop(0)
    return len(tonight), {
        "friendly_name": "Voice memory",
        "icon": "mdi:cassette",
        "tonight": "\n".join(fmt(e) for e in tonight),
        "earlier": "\n".join(fmt(e) for e in earlier),
    }


def publish(last):
    n, attrs = build_attrs()
    if DRY:
        log(f"[dry-run] would publish {ENTITY}={n}\n--- tonight ---\n{attrs['tonight']}\n--- earlier ---\n{attrs['earlier']}")
        return last
    key = json.dumps([n, attrs], sort_keys=True)
    if key != last[0] or time.time() - last[1] > REPUBLISH:
        ha.call(f"/api/states/{ENTITY}", {"state": n, "attributes": attrs})
        return key, time.time()
    return last


def prune():
    cutoff = dt.date.today() - dt.timedelta(days=RETAIN_DAYS)
    for f in os.listdir(DIR):
        if f.endswith(".jsonl"):
            try:
                if dt.date.fromisoformat(f[:-6]) < cutoff:
                    os.remove(os.path.join(DIR, f))
                    log(f"pruned {f}")
            except ValueError:
                pass


def main():
    os.makedirs(DIR, exist_ok=True)
    seen = set(json.load(open(SEEN_FILE))) if os.path.exists(SEEN_FILE) else set()
    last = ("", 0.0)
    while True:
        try:
            ws = WS()
            pid = pipeline_id(ws)
            log(f"connected, pipeline {pid}, {len(seen)} runs already seen")
            while True:
                runs = ws.call(type="assist_pipeline/pipeline_debug/list", pipeline_id=pid)["pipeline_runs"]
                for r in runs:
                    rid = r["pipeline_run_id"]
                    if rid in seen:
                        continue
                    done, entry = parse_run(ws.call(type="assist_pipeline/pipeline_debug/get", pipeline_id=pid, pipeline_run_id=rid))
                    if not done:
                        continue
                    seen.add(rid)
                    if entry:
                        log(f"{'[dry-run] ' if DRY else ''}taped: {entry['heard'][:80]!r}")
                        if not DRY:
                            with open(os.path.join(DIR, f"{entry['ts'][:10]}.jsonl"), "a") as f:
                                f.write(json.dumps(entry) + "\n")
                if not DRY:
                    json.dump(sorted(seen)[-300:], open(SEEN_FILE + ".tmp", "w"))
                    os.replace(SEEN_FILE + ".tmp", SEEN_FILE)
                    prune()
                last = publish(last)
                if DRY:
                    return
                time.sleep(POLL)
        except Exception as e:  # HA restart, WS drop: reconnect
            log(f"error: {e!r}; reconnecting in 30s")
            if DRY:
                raise
            time.sleep(30)


if __name__ == "__main__":
    main()
