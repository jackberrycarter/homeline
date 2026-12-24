# Google Messages Local Bridge

Standalone single-binary Go bridge (`:8795`) powering the Mission Control Messages
tile and two-pane chat popup — no Matrix server or third-party cloud relay.

## Features

- Real-time SSE updates (`/api/events`) shared by the Home tile and `#messages` popup
- Full SMS/MMS/RCS threads, inline photo/video/audio viewing, and clickable file downloads
- Send text replies and file attachments up to 25 MB (`POST /api/conversations/{id}/send-media`)
  with automatic image dimension detection and local disk media caching (50 MB LRU)
- Start new conversations from synced contacts or direct phone numbers, mark read back to phone, and hide threads
- Desk-presence auto-pause (`/api/active`, `/api/pause`, `/api/resume`) so Android phone alerts ring normally whenever you step away from the desktop

## Building

Requires Go 1.24+ and a local checkout of [`mautrix/gmessages`](https://github.com/mautrix/gmessages)
alongside this directory as `../gmessages-ref` (or update the `replace` line in `go.mod`):

```bash
CGO_ENABLED=0 go build -trimpath -ldflags="-s -w" -o gmessages-bridge .
./gmessages-bridge -addr 0.0.0.0:8795 -data ./data
```
