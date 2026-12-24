# Local Voice Stack

A modular, local-first voice assistant stack built around Home Assistant's
Assist pipeline and the Wyoming protocol.

## Components

- **`wyoming-failover/`**: Async TCP failover proxy listening on `:10301`.
  Routes transcription requests to a primary desktop GPU Whisper container and
  instantly falls back to a home-server backup (`small.en`) with a 30-second
  cooldown when the desktop is asleep or powered off.
- **`kokoro-tts/`**: Local GPU Kokoro neural TTS (`kokoro-fastapi-gpu`) paired
  with `wyoming-openai` for sentence-level streaming speech synthesis on
  `:10210`.
- **`satellite/`**: Linux Voice Assistant (`LVA`) Docker Compose setup plus
  host-side systemd helpers:
  - `sitecustomize.py` + `lva-watchdog.py`: runtime heartbeat monitor and
    auto-restart recovery for upstream audio-recorder stalls.
  - `audio-duck.py`: PipeWire stream ducker that lowers kiosk media volume
    while the satellite is active.
  - `screen-watcher.py`: switches a kiosk Chromium display between Photo
    Slideshow, Media, and YouTube based on a Home Assistant `input_select`.
  - `voice-memory.py`: polls Assist pipeline debug runs over WebSocket and
    publishes rolling conversation memory to a Home Assistant sensor.

All host scripts read `HA_URL` and `HA_TOKEN` from environment variables via
`ha.py`.
