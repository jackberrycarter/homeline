#!/usr/bin/env python3
"""Collect DesktopPC health metrics as JSON.

Pure stdlib + nvidia-smi. hwmon indexes are resolved by name at runtime
because /sys/class/hwmon/hwmonN numbering is not stable across reboots.
"""

import glob
import json
import os
import subprocess
import time

HWMON = "/sys/class/hwmon"


def _read(path, default=None):
    try:
        with open(path) as f:
            return f.read().strip()
    except OSError:
        return default


def hwmon_by_name(name):
    """Return the hwmon dir currently owned by `name`, or None."""
    for namefile in glob.glob(f"{HWMON}/hwmon*/name"):
        if _read(namefile) == name:
            return os.path.dirname(namefile)
    return None


def temp_from(chip, label=None, index=1):
    """Read a temp in °C, either by label match or by temp<index>_input."""
    d = hwmon_by_name(chip)
    if not d:
        return None
    if label:
        for lf in sorted(glob.glob(f"{d}/temp*_label")):
            if _read(lf) == label:
                raw = _read(lf.replace("_label", "_input"))
                return round(int(raw) / 1000, 1) if raw else None
        return None
    raw = _read(f"{d}/temp{index}_input")
    return round(int(raw) / 1000, 1) if raw else None


def cpu_percent(interval=0.5):
    """Whole-CPU utilisation over `interval`, from /proc/stat deltas."""
    def snapshot():
        parts = _read("/proc/stat", "").split("\n")[0].split()[1:]
        vals = [int(v) for v in parts]
        idle = vals[3] + vals[4]          # idle + iowait
        return sum(vals), idle

    t1, i1 = snapshot()
    time.sleep(interval)
    t2, i2 = snapshot()
    dt, di = t2 - t1, i2 - i1
    return round(100 * (dt - di) / dt, 1) if dt else None


def mem():
    info = {}
    for line in _read("/proc/meminfo", "").split("\n"):
        k, _, v = line.partition(":")
        info[k] = int(v.split()[0]) if v.split() else 0
    total, avail = info.get("MemTotal", 0), info.get("MemAvailable", 0)
    if not total:
        return {}
    used = total - avail
    return {
        "used_gb": round(used / 1048576, 1),
        "total_gb": round(total / 1048576, 1),
        "percent": round(100 * used / total, 1),
    }


def disk(path):
    try:
        s = os.statvfs(path)
    except OSError:
        return {}
    total = s.f_blocks * s.f_frsize
    free = s.f_bavail * s.f_frsize
    if not total:
        return {}
    return {
        "free_gb": round(free / 1073741824, 1),
        "total_gb": round(total / 1073741824, 1),
        "percent_used": round(100 * (total - free) / total, 1),
    }


def gpu():
    """NVIDIA GPU stats via nvidia-smi; returns {} if the GPU isn't reachable."""
    fields = ("temperature.gpu,utilization.gpu,memory.used,memory.total,"
              "power.draw,fan.speed")
    try:
        out = subprocess.run(
            ["nvidia-smi", f"--query-gpu={fields}",
             "--format=csv,noheader,nounits"],
            capture_output=True, text=True, timeout=8, check=True,
        ).stdout.strip().split("\n")[0]
    except (OSError, subprocess.SubprocessError):
        return {}

    def num(tok):
        tok = tok.strip()
        try:
            return float(tok)
        except ValueError:
            return None            # nvidia-smi prints [N/A] for unsupported

    v = [num(p) for p in out.split(",")]
    v += [None] * (6 - len(v))
    used, total = v[2], v[3]
    return {
        "temp_c": v[0],
        "util_percent": v[1],
        "vram_used_gb": round(used / 1024, 1) if used is not None else None,
        "vram_total_gb": round(total / 1024, 1) if total is not None else None,
        "vram_percent": (round(100 * used / total, 1)
                         if used is not None and total else None),
        "power_w": v[4],
        "fan_percent": v[5],
    }


def collect():
    uptime_s = float((_read("/proc/uptime") or "0").split()[0])
    return {
        "cpu": {
            "temp_c": temp_from("coretemp", label="Package id 0"),
            "util_percent": cpu_percent(),
            "load_1m": round(os.getloadavg()[0], 2),
        },
        "gpu": gpu(),
        "memory": mem(),
        "disk_system": disk("/var"),
        "disk_games": disk("/var/mnt/storage"),
        "nvme_temp_c": temp_from("nvme"),
        "uptime_hours": round(uptime_s / 3600, 1),
        "timestamp": int(time.time()),
    }


if __name__ == "__main__":
    print(json.dumps(collect(), indent=2))
