# Homeline

**[View Full-Screen Screenshot Gallery](https://jackberrycarter.github.io/homeline/)**

A privacy-first Alexa replacement and interactive live-wallpaper Home Assistant
dashboard — combining local wake word detection, GPU speech-to-text with
automatic failover, local neural text-to-speech, a multi-theme live-wallpaper
HUD, a phone shopping-list PWA, and Linux desktop telemetry.

*(Companion to [Cashline](https://github.com/jackberrycarter/cashline), [Lifeline](https://github.com/jackberrycarter/lifeline), [Playline](https://github.com/jackberrycarter/playline), and [Streamline](https://github.com/jackberrycarter/streamline).)*

## Why this exists

I wanted to replace cloud smart speakers with something private, fast, and
actually useful — voice control that doesn't ship household audio to Amazon,
paired with an always-visible desktop dashboard that turns a monitor into a
calm, interactive home HUD ("Mission Control") without browser chrome.

I'm not a professional programmer — this was built by directing AI coding
assistants through months of real-world iteration, troubleshooting PipeWire
and Wyoming quirks, and tightening the design around everyday home use.

## Architecture

```
Microphone ─► Local Wake Word (openWakeWord on Linux Voice Assistant)
                  │
                  ▼
       Wyoming STT Failover (:10301)
         ├─ Primary:  Desktop GPU Whisper large-v3 (beam=5, int8_float16)
         └─ Fallback: Home Server Whisper small.en (instant failover + cooldown)
                  │
                  ▼
       Home Assistant Assist Pipeline
         ├─ Local sentence triggers (shopping list, timers, weather, screen mode)
         └─ Conversation agent fallback (cloud LLM or local Ollama)
                  │
                  ▼
       Kokoro GPU TTS + Wyoming Streaming Bridge (:10210) ─► Speaker
```

## What's in this repository

### 1. `dashboard/` — Mission Control (Live-Wallpaper Home Assistant HUD)
- **Single-source-of-truth theme engine (`themes.py`)** supporting multiple
  palettes (`ops` clean dark slate, `vice` neon dusk, and a HUD-map style) —
  generates Home Assistant theme YAML, iframe `theme.css`, and injected JS
  tokens from one file.
- **Programmatic Lovelace generator (`build.py`)** creating both a calm
  **Home** view (clock, weather, 7-day strip, calendar agenda, photo frame,
  packages, messages, to-do, shopping list) and a 3-column **All Stats**
  homelab telemetry view with 9 interactive popups.
- **Custom web components (`www/ops-cards.js`)** — status pills, machine
  telemetry tiles, package tracker cards, live camera card, two-pane Google
  Messages chat (text, attachments up to 25 MB, drag-and-drop, and clipboard
  text/image copy-paste), and popups with a strict alarm rule: **only genuine
  errors blink red; warnings stay static amber; healthy stays calm.**
- **Interactive live wallpaper (`live-wallpaper.sh`)** — runs a chromeless
  browser window pinned below normal windows via a KDE KWin rule (with
  vendored fonts and zero CDN calls).

### 2. `voice-stack/` — Local Voice Assistant & Reliability Tooling
- **`wyoming-failover/`** — zero-dependency Python async TCP proxy that routes
  STT to a fast desktop GPU Whisper instance and transparently fails over to a
  home-server backup with a cooldown timer when the desktop is asleep or off.
- **`kokoro-tts/`** — Docker Compose stack pairing Kokoro GPU neural TTS with
  a streaming Wyoming bridge so replies start speaking almost immediately.
- **`satellite/`** — Linux Voice Assistant (`LVA`) Docker setup plus real-world
  reliability glue:
  - `sitecustomize.py` + `lva-watchdog.py`: injects a non-invasive runtime mic
    heartbeat and restarts LVA automatically if the audio recorder silently
    wedges after TTS playback (upstream `linux-voice-assistant#355`).
  - `audio-duck.py`: automatically ducks kiosk media streams over PipeWire
    while the voice satellite is listening, processing, or speaking.
  - `screen-watcher.py`: voice-controlled kiosk display switcher (Photo
    Slideshow / Media / YouTube).
  - `voice-memory.py`: gives stateless voice personas real multi-turn memory
    across the evening by polling Home Assistant's Assist debug logs.

### 3. `shopping-pwa/` — Phone Shopping List PWA
- A tiny single-file offline-ready Progressive Web App with a stdlib Python
  reverse proxy to Home Assistant's shopping list API, so phones get an
  instant native-feeling grocery list synced with voice commands.

### 4. `telemetry/` — Linux Desktop MQTT Publisher
- Pure-stdlib Linux CPU/RAM/disk/NVMe/NVIDIA GPU collector (`metrics.py`) that
  resolves `/sys/class/hwmon` chips by name (never fragile numeric index) and
  publishes 16 auto-discovered Home Assistant sensors over MQTT with a
  last-will availability topic (`publish.py`).

### 5. `messages-bridge/` — Local Google Messages Bridge
- Standalone Go bridge (`:8795`) using `mautrix/gmessages` (`libgm`) that feeds
  the Mission Control Messages tile and `#messages` popup over SSE with full
  SMS/MMS/RCS threads, attachment uploads (photos, GIFs, videos, files), local
  media caching, and desk-presence auto-pause so phone notifications keep
  ringing when you're away.

## Adapting it for your own setup

Every component is self-contained and parameterized with environment variables
or simple top-of-file constants. Start with whichever module you need:
- Read `dashboard/README.md` to generate and deploy the Home Assistant
  Mission Control views and themes.
- Read `voice-stack/README.md` to stand up the Wyoming failover proxy, Kokoro
  GPU TTS, and the Linux Voice Assistant satellite watchdog.
- Run `shopping-pwa/server.py` alongside Home Assistant for the mobile
  shopping list app.
- Run `telemetry/publish.py` as a user systemd service on a Linux desktop to
  stream live CPU/GPU metrics into Home Assistant.

## License

MIT — see `LICENSE`.
