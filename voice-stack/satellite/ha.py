"""Tiny Home Assistant REST helper shared by the voice-satellite host scripts.
Reads HA_URL (default http://127.0.0.1:8123) and HA_TOKEN from environment variables."""
import json
import os
import urllib.request

HA = os.environ.get("HA_URL", "http://127.0.0.1:8123").rstrip("/")
TOKEN = os.environ.get("HA_TOKEN", "")


def call(path, data=None, timeout=10):
    if not TOKEN:
        raise SystemExit("Set HA_TOKEN environment variable")
    h = {"Authorization": f"Bearer {TOKEN}", "User-Agent": "voice-satellite/1.0"}
    if data is not None:
        h["Content-Type"] = "application/json"
        data = json.dumps(data).encode()
    with urllib.request.urlopen(urllib.request.Request(HA + path, data, h), timeout=timeout) as r:
        return json.load(r)


def state(entity):
    return call(f"/api/states/{entity}")["state"]
