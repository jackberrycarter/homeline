#!/usr/bin/env python3
"""Wyoming STT failover proxy.

Listens on :10301 and forwards each connection to the primary Whisper backend
(DesktopPC's NVIDIA GPU). If the primary refuses or times out, transparently falls
back to the local backup (HomeServer's Server GPU, small.en).

Wyoming opens a fresh TCP connection per transcription request, so choosing the
backend at connect time is enough -- no protocol parsing is needed and the proxy
stays a dumb byte pipe.

Why the cooldown: if DesktopPC is powered off (rather than just having Whisper
stopped) the connect does not get refused, it hangs until timeout. Without a
cooldown every single voice command would pay that. After a failure we skip the
primary entirely for FAIL_COOLDOWN seconds, then probe it again.
"""
import asyncio
import logging
import os
import time

PRIMARY = (os.getenv("PRIMARY_HOST", "192.168.1.50"), int(os.getenv("PRIMARY_PORT", "10300")))
BACKUP = (os.getenv("BACKUP_HOST", "127.0.0.1"), int(os.getenv("BACKUP_PORT", "10300")))
LISTEN_PORT = int(os.getenv("LISTEN_PORT", "10301"))
CONNECT_TIMEOUT = float(os.getenv("CONNECT_TIMEOUT", "1.5"))
FAIL_COOLDOWN = float(os.getenv("FAIL_COOLDOWN", "30"))

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
log = logging.getLogger("failover")

_primary_down_until = 0.0
_last_backend = None


async def _try(target):
    return await asyncio.wait_for(
        asyncio.open_connection(target[0], target[1]), timeout=CONNECT_TIMEOUT
    )


async def pick_backend():
    """Return (reader, writer, label) for whichever backend answers."""
    global _primary_down_until, _last_backend
    now = time.monotonic()

    if now >= _primary_down_until:
        try:
            r, w = await _try(PRIMARY)
            if _last_backend != "primary":
                log.info("primary UP  -> %s:%s (DesktopPC large-v3)", *PRIMARY)
                _last_backend = "primary"
            return r, w, "primary"
        except (OSError, asyncio.TimeoutError) as e:
            _primary_down_until = now + FAIL_COOLDOWN
            log.warning(
                "primary DOWN (%s: %s) -- using backup, skipping primary for %.0fs",
                type(e).__name__, e, FAIL_COOLDOWN,
            )

    try:
        r, w = await _try(BACKUP)
        if _last_backend != "backup":
            log.info("backup  -> %s:%s (HomeServer small.en)", *BACKUP)
            _last_backend = "backup"
        return r, w, "backup"
    except (OSError, asyncio.TimeoutError) as e:
        log.error("BOTH backends unreachable (backup: %s: %s)", type(e).__name__, e)
        return None, None, None


async def pipe(src, dst):
    try:
        while True:
            chunk = await src.read(65536)
            if not chunk:
                break
            dst.write(chunk)
            await dst.drain()
    except (ConnectionResetError, BrokenPipeError, OSError):
        pass
    finally:
        try:
            dst.close()
        except OSError:
            pass


async def handle(client_r, client_w):
    peer = client_w.get_extra_info("peername")
    up_r, up_w, label = await pick_backend()
    if up_r is None:
        client_w.close()
        return
    log.debug("%s -> %s", peer, label)
    await asyncio.gather(
        pipe(client_r, up_w),
        pipe(up_r, client_w),
    )


async def main():
    server = await asyncio.start_server(handle, "0.0.0.0", LISTEN_PORT)
    log.info(
        "listening :%d | primary %s:%s | backup %s:%s | timeout %.1fs cooldown %.0fs",
        LISTEN_PORT, *PRIMARY, *BACKUP, CONNECT_TIMEOUT, FAIL_COOLDOWN,
    )
    async with server:
        await server.serve_forever()


if __name__ == "__main__":
    asyncio.run(main())
