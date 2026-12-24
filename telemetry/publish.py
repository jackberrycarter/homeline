#!/usr/bin/env python3
"""Publish DesktopPC metrics to the HomeServer MQTT broker with HA auto-discovery.

Sensors create themselves in Home Assistant on first run (retained discovery
configs). A retained LWT on the availability topic makes every card flip to
'unavailable' when this PC is off, rather than showing stale numbers.

Credentials come from ~/.config/desktop-metrics.env (mode 600).
"""

import json
import os
import socket
import sys
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import metrics  # noqa: E402  (local module, needs the path insert above)
import paho.mqtt.client as mqtt  # noqa: E402

ENV_FILE = os.path.expanduser("~/.config/desktop-metrics.env")
DEVICE_ID = "desktop"
BASE = f"{DEVICE_ID}/metrics"
STATE_TOPIC = f"{BASE}/state"
AVAIL_TOPIC = f"{BASE}/availability"
INTERVAL = 15

DEVICE = {
    "identifiers": [DEVICE_ID],
    "name": "DesktopPC",
    "manufacturer": "Custom build",
    "model": "Linux Desktop",
}

# (key, friendly name, unit, device_class, icon, json path)
SENSORS = [
    ("cpu_temp", "CPU Temperature", "°C", "temperature", None, "cpu.temp_c"),
    ("cpu_util", "CPU Usage", "%", None, "mdi:cpu-64-bit", "cpu.util_percent"),
    ("cpu_load", "CPU Load 1m", None, None, "mdi:gauge", "cpu.load_1m"),
    ("gpu_temp", "GPU Temperature", "°C", "temperature", None, "gpu.temp_c"),
    ("gpu_util", "GPU Usage", "%", None, "mdi:expansion-card", "gpu.util_percent"),
    ("gpu_vram", "GPU VRAM Used", "%", None, "mdi:memory", "gpu.vram_percent"),
    ("gpu_power", "GPU Power", "W", "power", None, "gpu.power_w"),
    ("gpu_fan", "GPU Fan", "%", None, "mdi:fan", "gpu.fan_percent"),
    ("ram_percent", "RAM Usage", "%", None, "mdi:memory", "memory.percent"),
    ("ram_used", "RAM Used", "GB", None, "mdi:memory", "memory.used_gb"),
    ("nvme_temp", "NVMe Temperature", "°C", "temperature", None, "nvme_temp_c"),
    ("disk_system_free", "System Disk Free", "GB", None, "mdi:harddisk",
     "disk_system.free_gb"),
    ("disk_system_used", "System Disk Used", "%", None, "mdi:harddisk",
     "disk_system.percent_used"),
    ("disk_games_free", "Game Storage Free", "GB", None, "mdi:controller",
     "disk_games.free_gb"),
    ("disk_games_used", "Game Storage Used", "%", None, "mdi:controller",
     "disk_games.percent_used"),
    ("uptime", "Uptime", "h", None, "mdi:clock-outline", "uptime_hours"),
]


def load_env():
    cfg = {}
    try:
        with open(ENV_FILE) as f:
            for line in f:
                line = line.strip()
                if line and not line.startswith("#") and "=" in line:
                    k, _, v = line.partition("=")
                    cfg[k.strip()] = v.strip().strip('"').strip("'")
    except OSError as e:
        sys.exit(f"Cannot read {ENV_FILE}: {e}")
    for required in ("MQTT_HOST", "MQTT_USER", "MQTT_PASS"):
        if required not in cfg:
            sys.exit(f"{ENV_FILE} is missing {required}")
    return cfg


def publish_discovery(client):
    """Retained discovery configs — HA recreates the entities on restart."""
    for key, name, unit, dev_class, icon, path in SENSORS:
        cfg = {
            "name": name,
            "unique_id": f"{DEVICE_ID}_{key}",
            "object_id": f"{DEVICE_ID}_{key}",
            "state_topic": STATE_TOPIC,
            "availability_topic": AVAIL_TOPIC,
            "value_template": "{{ value_json.%s | default('unknown') }}" % path,
            "device": DEVICE,
        }
        if unit:
            cfg["unit_of_measurement"] = unit
            cfg["state_class"] = "measurement"
        if dev_class:
            cfg["device_class"] = dev_class
        if icon:
            cfg["icon"] = icon
        client.publish(
            f"homeassistant/sensor/{DEVICE_ID}_{key}/config",
            json.dumps(cfg), qos=1, retain=True,
        )


def main():
    cfg = load_env()
    client = mqtt.Client(
        mqtt.CallbackAPIVersion.VERSION2,
        client_id=f"{DEVICE_ID}-metrics-{socket.gethostname()}",
    )
    client.username_pw_set(cfg["MQTT_USER"], cfg["MQTT_PASS"])
    client.will_set(AVAIL_TOPIC, "offline", qos=1, retain=True)

    client.on_connect = lambda c, u, f, rc, p=None: (
        publish_discovery(c),
        c.publish(AVAIL_TOPIC, "online", qos=1, retain=True),
    )

    client.connect(cfg["MQTT_HOST"], int(cfg.get("MQTT_PORT", 1883)), 60)
    client.loop_start()

    try:
        while True:
            payload = metrics.collect()
            client.publish(STATE_TOPIC, json.dumps(payload), qos=0, retain=True)
            time.sleep(INTERVAL)
    except KeyboardInterrupt:
        pass
    finally:
        client.publish(AVAIL_TOPIC, "offline", qos=1, retain=True)
        client.loop_stop()
        client.disconnect()


if __name__ == "__main__":
    main()
