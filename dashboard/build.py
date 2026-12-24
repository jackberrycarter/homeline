#!/usr/bin/env python3
"""Self-contained Mission Control dashboard builder (Home + All Stats Ops + all 9 pop-ups).
No legacy snapshot patching — generates the full Lovelace config directly from themes.py.
Usage: build.py <version> <out.json>
"""
import copy, json, sys
from themes import MONO_FONT as MONO, UI_FONT as UI, active_name, get_theme

VER = sys.argv[1]
OUT = sys.argv[2]
V = f"?v={VER}"
T = get_theme()
DISP = T.get("display_font", UI)
RAD = T.get("radius", 14)
TRAD = T.get("tile_radius", 10)
BADGES = bool(T.get("badge_icons", False))
BD = f"backdrop-filter: {T['backdrop']}; -webkit-backdrop-filter: {T['backdrop']}; " if T.get("backdrop", "none") != "none" else ""
SLIDESHOW_URL = "http://127.0.0.1:8766"

SERVICES = [
    ["PLEX", "sensor.plex_status"],
    ["QBIT", "sensor.qbittorrent_webui_gluetun_vpn_status"],
    ["SONARR", "sensor.sonarr_status"],
    ["RADARR", "sensor.radarr_status"],
    ["PROWLARR", "sensor.prowlarr_status"],
    ["JELLYSEERR", "sensor.jellyseerr_status"],
    ["IMMICH", "sensor.immich_status"],
    ["KOMGA", "sensor.komga_status"],
    ["PI-HOLE", "sensor.pi_hole_dns_resolution_status"],
    ["HASS", "sensor.home_assistant_status"],
]
SVC_ENTITIES = [e for _, e in SERVICES]
DRIVES = [
    ["MEDIA1", "sensor.drive_media1_status"],
    ["OS SSD", "sensor.drive_os_ssd_status"],
    ["NVME_META", "sensor.drive_nvme_meta_status"],
]
DRIVE_ENTITIES = [e for _, e in DRIVES]


def frame(url, **kw):
    return dict({"type": "custom:ops-frame", "url": url}, **kw)


def gauge(entity, name, mn, mx, warn, crit):
    alarm = (
        f"{{% if states('{entity}')|float(-999) >= {crit} %}} "
        "@keyframes mc-alert { "
        "0%, 44% { background-color: #6b0f0f; box-shadow: 0 0 0 2px rgba(255,77,94,0.95), 0 0 16px rgba(255,77,94,0.6); } "
        f"56%, 100% {{ background-color: {T['tile_bg']}; box-shadow: none; }} }} "
        "ha-card { animation: mc-alert 1.15s ease-in-out infinite; } {% endif %}"
    )
    style = (
        f"ha-card {{ --unit-font-size: .55em; --gauge-header-font-size: 0.88em; --state-font-size-override: 1.6rem; "
        f"padding: 4px 0 2px; font-family: {MONO}; background: {T['tile_bg']}; "
        f"border: 1px solid {T['line_subtle']} !important; border-radius: {TRAD}px; "
        f"--gauge-stroke-width: 7px; --inner-gauge-stroke-width: 5px; "
        f"--gauge-background-color: {T['gauge_track']}; }} {alarm}"
    )
    return {
        "type": "custom:modern-circular-gauge",
        "entity": entity,
        "name": name,
        "min": mn,
        "max": mx,
        "show_unit": True,
        "show_icon": False,
        "unit_superscript": False,
        "decimals": 0,
        "segments": [
            {"from": 0, "color": T["accent"]},
            {"from": warn, "color": T["warn"]},
            {"from": crit, "color": T["crit"]},
        ],
        "card_mod": {"style": style},
    }


def machine_gauges(cpu_t, gpu_t, cpu_u, gpu_u):
    return {
        "type": "grid",
        "columns": 4,
        "square": False,
        "cards": [
            gauge(cpu_t, "CPU", 25, 95, 70, 85),
            gauge(gpu_t, "GPU", 25, 95, 70, 83),
            gauge(cpu_u, "CPU", 0, 100, 80, 95),
            gauge(gpu_u, "GPU", 0, 100, 80, 92),
        ],
    }


def machine_stats(uptime, ram, vram, load, disk, last, nav, vram_extra=None, uptime_scale=None):
    up = {"label": "Uptime", "icon": "mdi:clock-outline", "entity": uptime, "uptime": True, "nav": nav}
    if uptime_scale:
        up["scale"] = uptime_scale
    vr = dict({"label": "VRAM", "icon": "mdi:expansion-card", "entity": vram, "round": 0, "suffix": "%", "nav": nav},
              **(vram_extra or {}))
    return {
        "type": "custom:ops-stats",
        "columns": 3,
        "stats": [
            up,
            {"label": "RAM", "icon": "mdi:memory", "entity": ram, "round": 0, "suffix": "%", "warn": 85, "crit": 95, "nav": nav},
            vr,
            {"label": "Load", "icon": "mdi:gauge", "entity": load, "round": 1, "nav": nav},
            {"label": "OS Disk", "icon": "mdi:harddisk", "entity": disk, "round": 0, "suffix": "%", "warn": 85, "crit": 95, "nav": nav},
            dict(last, nav=nav),
        ],
    }


def status_bar_card(title, icon, icon_color, secondary, nav, extra_css, badge_bg=None):
    ink = T.get("badge_ink", "#141822")
    badge_mod = (
        f"mushroom-shape-icon {{ --shape-color: {badge_bg or T.get('badge_mint', '#7cf0c2')} !important; "
        f"--icon-color: {ink} !important; --icon-symbol-size: 22px; }} "
        f"mushroom-shape-icon$ .shape {{ border-radius: 8px !important; border: 2px solid {ink} !important; "
        f"box-shadow: 0 2px 0 rgba(8,12,20,0.85), 0 0 0 1px rgba(255,255,255,0.24) !important; }} "
        if BADGES else ""
    )
    style = (
        f"ha-card {{ position: relative; overflow: hidden; font-family: {UI}; letter-spacing: .06em; padding: 12px 14px !important; "
        f"border-radius: {RAD}px; border: 1px solid {T['line']}; box-shadow: {T['shadow']}; {BD}"
        f"--ha-tile-info-primary-font-size: {'16px' if BADGES else '12.5px'}; "
        f"--ha-tile-info-primary-font-weight: {'700' if BADGES else '600'}; "
        f"--ha-tile-info-primary-letter-spacing: {'0.10em' if BADGES else '.16em'}; "
        f"--ha-tile-info-primary-color: {T['text'] if BADGES else T['dim']}; --ha-tile-info-primary-line-height: 20px; "
        f"--ha-tile-info-secondary-font-size: 15.5px; --ha-tile-info-secondary-font-weight: 650; --ha-tile-info-secondary-letter-spacing: 0; "
        f"--ha-tile-info-secondary-color: {T['dim'] if BADGES else T['text']}; --ha-tile-info-secondary-line-height: 24px; {extra_css} }} "
        f"ha-card::before {{ content: ''; position: absolute; left: 0; right: 0; top: 0; height: {'2px' if BADGES else '1px'}; background: {T['hairline']}; }} "
        f"ha-card::after {{ content: '›'; position: absolute; right: 16px; top: 50%; transform: translateY(-52%); font-size: 26px; color: {T['faint']}; }} "
        f"{badge_mod}"
    )
    if BADGES:
        bg = badge_bg or T.get("badge_mint", "#7cf0c2")
        card_mod = {
            "style": {
                ".": (
                    f"ha-card {{ position: relative; overflow: hidden; font-family: {UI}; letter-spacing: .06em; padding: 12px 14px !important; "
                    f"border-radius: {RAD}px; border: 1px solid {T['line']}; box-shadow: {T['shadow']}; {BD}"
                    f"--ha-tile-info-primary-font-size: 16px; --ha-tile-info-primary-font-weight: 700; --ha-tile-info-primary-letter-spacing: .10em; "
                    f"--ha-tile-info-primary-color: {T['text']}; --ha-tile-info-primary-line-height: 20px; "
                    f"--ha-tile-info-secondary-font-size: 15.5px; --ha-tile-info-secondary-font-weight: 650; --ha-tile-info-secondary-letter-spacing: 0; "
                    f"--ha-tile-info-secondary-color: {T['dim']}; --ha-tile-info-secondary-line-height: 24px; {extra_css} }} "
                    f"ha-card::before {{ content: ''; position: absolute; left: 0; right: 0; top: 0; height: 2px; background: {T['hairline']}; }} "
                    f"ha-card::after {{ content: '›'; position: absolute; right: 16px; top: 50%; transform: translateY(-52%); font-size: 26px; color: {T['faint']}; }} "
                    f"ha-tile-icon {{ --tile-icon-color: {ink} !important; color: {ink} !important; "
                    f"background: {bg} !important; border: 2px solid {ink} !important; border-radius: 7px !important; "
                    f"box-shadow: 0 2px 0 rgba(8,12,20,0.85), 0 0 0 1px rgba(255,255,255,0.24) !important; "
                    f"width: 36px !important; height: 36px !important; }} "
                    f"ha-tile-icon ha-state-icon {{ color: {ink} !important; --mdc-icon-size: 20px; }} "
                ),
                "ha-tile-info$": f".primary {{ font-family: {DISP} !important; font-size: 17px !important; letter-spacing: .10em !important; }}",
                "ha-tile-icon$": ".container { background: transparent !important; } .container::before { display: none !important; }",
            }
        }
    else:
        card_mod = {"style": style}
    return {
        "type": "custom:mushroom-template-card",
        "primary": title,
        "secondary": secondary,
        "icon": icon,
        "icon_color": icon_color,
        "tap_action": {"action": "navigate", "navigation_path": nav},
        "card_mod": card_mod,
    }


# ---------- shared templates ----------
svc_list_j = json.dumps(SVC_ENTITIES)
svc_pairs_j = json.dumps(SERVICES)
drv_list_j = json.dumps(DRIVE_ENTITIES)
drv_pairs_j = json.dumps(DRIVES)

svc_secondary = (
    f"{{%- set ns = namespace(d=[], p=[]) -%}}"
    f"{{%- for n, e in {svc_pairs_j} -%}}"
    "{%- if is_state(e,'down') -%}{%- set ns.d = ns.d + [n] -%}"
    "{%- elif not is_state(e,'up') -%}{%- set ns.p = ns.p + [n] -%}{%- endif -%}{%- endfor -%}"
    f"{{% if ns.d %}}{{{{ ns.d | join(', ') }}}} DOWN{{% else %}}{{{{ {len(SERVICES)} - ns.p | length }}}}/{len(SERVICES)} UP{{% endif %}}"
    "{% if ns.p %}  ·  {{ ns.p | join(', ') }} ?{% endif %}"
)
svc_icon_color = (
    f"{{%- set l = {svc_list_j} -%}}"
    f"{{% if l | select('is_state','down') | list %}}red"
    f"{{% elif l | reject('is_state','up') | list %}}{T['warn']}"
    f"{{% else %}}{T['accent']}{{% endif %}}"
)
svc_alarm_css = (
    f"{{% if {svc_list_j} | select('is_state','down') | list %}}"
    "background: rgba(255,77,94,0.18); border: 1px solid rgba(255,77,94,0.65);"
    f"{{% else %}}background: {T['panel_grad']};{{% endif %}}"
)
svc_bar = status_bar_card("SERVICES", "mdi:server-network", svc_icon_color, svc_secondary, "#services", svc_alarm_css, badge_bg=T.get("badge_mint"))

sto_secondary = (
    f"{{%- set ns = namespace(a=[]) -%}}"
    f"{{%- for n, e in {drv_pairs_j} -%}}"
    "{%- if states(e) != 'ok' -%}{%- set ns.a = ns.a + [n] -%}{%- endif -%}{%- endfor -%}"
    "POOL {{ states('sensor.disk_media_pool_used_percent') | float(0) | round(0) | int }}%  ·  "
    "{{ state_attr('sensor.disk_media_pool_used_percent','free_tb') }} TB FREE"
    "{% if ns.a %}  ·  {{ ns.a | join(', ') }} ATTN{% endif %}"
)
sto_icon_color = (
    f"{{% if {drv_list_j} | reject('is_state','ok') | list %}}{T['warn']}"
    f"{{% else %}}{T['accent']}{{% endif %}}"
)
sto_fill_css = (
    f"background: linear-gradient(90deg, {T['pool_fill']} {{{{ states('sensor.disk_media_pool_used_percent') }}}}%, "
    f"rgba(0,0,0,0) {{{{ states('sensor.disk_media_pool_used_percent') }}}}%), {T['panel_grad']};"
)
sto_bar = status_bar_card("STORAGE", "mdi:harddisk", sto_icon_color, sto_secondary, "#storage", sto_fill_css, badge_bg=T.get("badge_gold"))


def packages_card():
    return {
        "type": "custom:ops-packages",
        "entity": "sensor.packages",
        "opener": "http://127.0.0.1:8799/open?u=",
    }


def messages_card():
    return {
        "type": "custom:ops-messages",
        "api": "http://192.168.1.100:8795",
        "opener": "http://127.0.0.1:8799/open?u=",
        "max_rows": 5,
    }


def bottom_strip_card():
    return {
        "type": "custom:ops-bottom-strip",
        "packages_entity": "sensor.packages",
        "packages_card": packages_card(),
        "messages_card": messages_card(),
        "gap": 12,
    }


def machine_tpl(checks, reboot=None):
    j = "{%- set ns = namespace(w=[], c=[]) -%}"
    for ent, lbl, warn, crit, unit in checks:
        j += (
            f"{{%- set v = states('{ent}') | float(-1) -%}}"
            f"{{%- if v >= {crit} -%}}{{%- set ns.c = ns.c + ['{lbl} ' ~ (v | round(0) | int) ~ '{unit}'] -%}}"
            + (f"{{%- elif v >= {warn} -%}}{{%- set ns.w = ns.w + ['{lbl} ' ~ (v | round(0) | int) ~ '{unit}'] -%}}" if warn else "")
            + "{%- endif -%}"
        )
    if reboot:
        j += f"{{%- if is_state('{reboot}', 'on') -%}}{{%- set ns.w = ns.w + ['reboot needed'] -%}}{{%- endif -%}}"
    j += "{%- if ns.c -%}crit|{{ (ns.c + ns.w) | join(' · ') }}{%- elif ns.w -%}warn|{{ ns.w | join(' · ') }}{%- else -%}ok|OK{%- endif -%}"
    return j


# ---------- pop-ups (clean, no legacy snapshot) ----------
def mono_mod(extra=""):
    return {"style": f"ha-card {{ font-family: {MONO}; {extra} }}"}


def apex_card(title, span, series):
    return {
        "type": "custom:apexcharts-card",
        "graph_span": span,
        "header": {"show": True, "title": title},
        "series": [{"entity": e, "name": n, "color": c, "stroke_width": 2} for e, n, c in series],
        "apex_config": {"grid": {"borderColor": T["chart_grid"]}, "legend": {"show": True}},
        "card_mod": mono_mod(),
    }


def ent_card(title, rows, extra_css=""):
    c = {
        "type": "entities",
        "card_mod": mono_mod(extra_css),
        "entities": [{"entity": e, "name": n} for e, n in rows],
    }
    if title:
        c["title"] = title
    return c


def popup(h, name, icon, cards, width_desktop=None):
    p = {
        "type": "custom:bubble-card",
        "card_type": "pop-up",
        "hash": h,
        "name": name,
        "icon": icon,
        "view_layout": {"grid-area": "a"},
        "bg_color": T["popup_bg"],
        "bg_opacity": "97",
        "cards": cards,
    }
    if width_desktop:
        p["width_desktop"] = width_desktop
    return p


def all_popups():
    return [
        popup("#services", "ALL SYSTEMS", "mdi:radar", [
            ent_card("UPTIME KUMA — FULL BOARD", [
                ("sensor.plex_status", "PLEX"),
                ("sensor.sonarr_status", "SONARR"),
                ("sensor.radarr_status", "RADARR"),
                ("sensor.prowlarr_status", "PROWLARR"),
                ("sensor.jellyseerr_status", "JELLYSEERR"),
                ("sensor.qbittorrent_webui_gluetun_vpn_status", "QBITTORRENT / VPN"),
                ("sensor.immich_status", "IMMICH"),
                ("sensor.komga_status", "KOMGA"),
                ("sensor.pi_hole_dns_resolution_status", "PI-HOLE DNS"),
                ("sensor.pi_hole_web_ui_status", "PI-HOLE WEB"),
                ("sensor.home_assistant_status", "HOME ASSISTANT"),
                ("sensor.netdata_status", "NETDATA"),
                ("sensor.scrutiny_status", "SCRUTINY"),
                ("sensor.ollama_status", "OLLAMA"),
                ("sensor.nfs_server_status", "NFS"),
                ("sensor.shopping_list_pwa_status", "SHOPPING LIST"),
                ("sensor.cloudflare_tunnel_example_com_status", "TUNNEL · PLEX"),
                ("sensor.cloudflare_tunnel_requests_example_com_status", "TUNNEL · REQUESTS"),
                ("sensor.cloudflare_tunnel_comics_example_com_status", "TUNNEL · COMICS"),
            ]),
        ]),
        popup("#vitals", "HOMESERVER TELEMETRY", "mdi:heart-pulse", [
            apex_card("CPU / RAM / SWAP — 24H (%)", "24h", [
                ("sensor.homeserver_cpu_usage", "CPU", T["accent"]),
                ("sensor.homeserver_ram_used_percent", "RAM", T["chart_secondary"]),
                ("sensor.homeserver_swap_used_percent", "SWAP", T["warn"]),
            ]),
            apex_card("THERMALS — 24H (°C)", "24h", [
                ("sensor.homeserver_cpu_temp", "CPU", T["accent"]),
                ("sensor.homeserver_gpu_temp", "GPU", T["chart_secondary"]),
            ]),
            ent_card("DETAIL", [
                ("sensor.homeserver_load_1m", "LOAD 1M"),
                ("sensor.homeserver_uptime_human", "UPTIME"),
                ("sensor.homeserver_gpu_util", "GPU UTIL"),
                ("sensor.homeserver_nvenc_util", "NVENC UTIL"),
                ("sensor.homeserver_nvenc_sessions", "NVENC SESSIONS"),
                ("sensor.homeserver_gpu_vram_used", "VRAM USED"),
                ("binary_sensor.homeserver_reboot_required", "REBOOT REQUIRED"),
            ]),
        ]),
        popup("#storage", "STORAGE DETAIL", "mdi:harddisk", [
            apex_card("DRIVE TEMPS — 48H (°C)", "48h", [
                ("sensor.drive_media1_temp", "MEDIA1", T["chart_secondary"]),
                ("sensor.drive_os_ssd_temp", "OS SSD", T["warn"]),
                ("sensor.drive_nvme_meta_temp", "META", T["crit"]),
            ]),
            ent_card("FILL", [
                ("sensor.disk_media_pool_used_percent", "MEDIA POOL"),
                ("sensor.disk_media1_used_percent", "MEDIA1"),
                ("sensor.disk_os_root_used_percent", "OS SSD"),
                ("sensor.disk_nvme_meta_used_percent", "NVME_META"),
                ("sensor.disk_media2_used_percent", "MEDIA2 FIRECUDA"),
            ]),
            ent_card("HEALTH", [
                ("sensor.drive_media1_status", "MEDIA1 STATUS"),
                ("sensor.drive_os_ssd_status", "OS SSD STATUS"),
                ("sensor.drive_os_ssd_wearout", "OS SSD WEAR"),
                ("sensor.drive_nvme_meta_status", "NVME_META STATUS"),
            ]),
        ]),
        popup("#downloads", "DOWNLOAD OPS", "mdi:download-network", [
            ent_card("QBITTORRENT", [
                ("sensor.qbittorrent_connection_status", "VPN / CONNECTION"),
                ("sensor.qbittorrent_active_torrents", "ACTIVE"),
                ("sensor.qbittorrent_all_torrents", "TOTAL"),
                ("sensor.qbittorrent_paused_torrents", "STOPPED"),
                ("sensor.qbittorrent_errored_torrents", "ERRORED"),
                ("switch.qbittorrent_alternative_speed", "ALT SPEED MODE"),
                ("sensor.qbittorrent_all_time_download", "ALL-TIME DL"),
                ("sensor.qbittorrent_all_time_upload", "ALL-TIME UL"),
            ]),
            apex_card("SPEED — 12H (MB/s)", "12h", [
                ("sensor.qbittorrent_download_speed", "DL", T["accent"]),
                ("sensor.qbittorrent_upload_speed", "UL", T["chart_secondary"]),
            ]),
        ]),
        popup("#media", "MEDIA DETAIL", "mdi:play-network", [
            {
                "type": "conditional",
                "conditions": [{"condition": "state", "entity": "media_player.plex_client_service_plex_plex_web_chrome_windows", "state_not": "unavailable"}],
                "card": {
                    "type": "custom:mushroom-media-player-card",
                    "entity": "media_player.plex_client_service_plex_plex_web_chrome_windows",
                    "use_media_info": True,
                    "card_mod": mono_mod(),
                },
            },
            ent_card("PIPELINE", [
                ("sensor.plex_active_sessions", "PLEX SESSIONS"),
                ("sensor.plex_transcode_sessions", "TRANSCODES"),
                ("sensor.homeserver_nvenc_sessions", "NVENC SESSIONS"),
                ("sensor.sonarr_status", "SONARR"),
                ("sensor.radarr_status", "RADARR"),
                ("sensor.prowlarr_status", "PROWLARR"),
                ("sensor.jellyseerr_status", "JELLYSEERR"),
            ]),
        ]),
        popup("#desktop", "GAMEPC", "mdi:desktop-tower", [
            {
                "type": "custom:mini-graph-card",
                "name": "GAMEPC THERMALS 12H",
                "hours_to_show": 12,
                "points_per_hour": 6,
                "line_width": 2,
                "font_size": 80,
                "height": 170,
                "animate": False,
                "line_color": [T["accent"], T["chart_secondary"]],
                "show": {"legend": True, "fill": "fade", "state": False},
                "entities": [
                    {"entity": "sensor.desktop_cpu_temperature", "name": "CPU"},
                    {"entity": "sensor.desktop_gpu_temperature", "name": "GPU"},
                ],
                "card_mod": {"style": f"ha-card {{ font-family: {MONO}; }} .graph__legend {{ font-size: 14px !important; }} .graph__legend__item {{ gap: 6px; }}"},
            },
            ent_card("DETAIL", [
                ("sensor.desktop_cpu_usage", "CPU USAGE"),
                ("sensor.desktop_cpu_temperature", "CPU TEMP"),
                ("sensor.desktop_gpu_usage", "GPU USAGE"),
                ("sensor.desktop_gpu_temperature", "GPU TEMP"),
                ("sensor.desktop_gpu_power", "GPU POWER"),
                ("sensor.desktop_gpu_fan", "GPU FAN"),
                ("sensor.desktop_gpu_vram_used", "VRAM USED"),
                ("sensor.desktop_ram_used", "RAM USED"),
                ("sensor.desktop_nvme_temperature", "NVME TEMP"),
                ("sensor.desktop_system_disk_free", "SYSTEM DISK FREE"),
                ("sensor.desktop_game_storage_free", "GAME STORAGE FREE"),
                ("sensor.desktop_uptime", "UPTIME"),
            ]),
        ]),
        popup("#workshop", "GARAGE CAMERA", "mdi:cctv", [
            {"type": "picture-entity", "entity": "camera.workshop_camera", "camera_view": "live", "show_name": False, "show_state": False},
            ent_card(None, [
                ("binary_sensor.workshop_camera_motion", "Motion"),
                ("switch.workshop_camera_motion_email_alerts", "Email alerts"),
            ], extra_css="font-size: 1.15em;"),
        ]),
        popup("#shopping", "SHOPPING LIST", "mdi:cart", [
            {"type": "todo-list", "entity": "todo.shopping_list", "card_mod": mono_mod("font-size: 1.4em;")},
        ]),
        popup("#todo", "TO-DO", "mdi:checkbox-marked-circle-outline", [
            {"type": "todo-list", "entity": "todo.to_do_list", "card_mod": mono_mod("font-size: 1.4em;")},
        ]),
        popup("#messages", "MESSAGES", "mdi:message-text", [
            {
                "type": "custom:ops-messages-popup",
                "api": "http://192.168.1.100:8795",
                "opener": "http://127.0.0.1:8799/open?u=",
            },
        ], width_desktop="980px"),
    ]


# ---------- HOME view (default) ----------
svc_tpl = (
    f"{{%- set l = {svc_list_j} -%}}"
    "{%- set lvl -%}{% if l | select('is_state','down') | list %}crit{% elif l | reject('is_state','up') | list %}warn{% else %}ok{% endif %}{%- endset -%}"
    f"{{{{ lvl | trim }}}}|{svc_secondary.replace('  ·  ', ' · ')}"
)
sto_tpl = (
    f"{{%- set lvl -%}}{{% if {drv_list_j} | reject('is_state','ok') | list %}}warn{{% else %}}ok{{% endif %}}{{%- endset -%}}"
    f"{{%- set ns = namespace(a=[]) -%}}{{%- for n, e in {drv_pairs_j} -%}}{{%- if states(e) != 'ok' -%}}{{%- set ns.a = ns.a + [n] -%}}{{%- endif -%}}{{%- endfor -%}}"
    "{{ lvl | trim }}|{{ states('sensor.disk_media_pool_used_percent') | float(0) | round(0) | int }}% · "
    "{{ state_attr('sensor.disk_media_pool_used_percent','free_tb') }} TB free{% if ns.a %} · {{ ns.a | join(', ') }} ATTN{% endif %}"
)
homeserver_tpl = machine_tpl([
    ("sensor.homeserver_cpu_temp", "CPU", None, 85, "°C"),
    ("sensor.homeserver_gpu_temp", "GPU", None, 83, "°C"),
    ("sensor.homeserver_ram_used_percent", "RAM", 85, 95, "%"),
    ("sensor.disk_os_root_used_percent", "disk", 85, 95, "%"),
], reboot="binary_sensor.homeserver_reboot_required")
desktop_tpl = machine_tpl([
    ("sensor.desktop_cpu_temperature", "CPU", None, 85, "°C"),
    ("sensor.desktop_gpu_temperature", "GPU", None, 83, "°C"),
    ("sensor.desktop_ram_usage", "RAM", 85, 95, "%"),
    ("sensor.desktop_system_disk_used", "disk", 85, 95, "%"),
])
plex_tpl = (
    "{%- set s = states('sensor.plex_active_sessions') | int(0) -%}"
    "{%- set x = states('sensor.plex_transcode_sessions') | int(0) -%}"
    "{%- if is_state('sensor.plex_status', 'down') -%}crit|DOWN"
    "{%- elif s -%}ok|{{ s }} streaming{% if x %} · {{ x }} transcoding{% endif %}"
    "{%- else -%}ok|idle{%- endif -%}"
)
dl_tpl = (
    "{%- set v = states('sensor.qbittorrent_connection_status') -%}"
    "{%- set n = states('sensor.qbittorrent_active_torrents') | int(0) -%}"
    "{%- set d = states('sensor.qbittorrent_download_speed') | float(0) -%}"
    "{%- if v != 'connected' -%}crit|VPN {{ v | upper }}"
    "{%- elif n -%}ok|{{ n }} active{% if d >= 0.1 %} · {{ d | round(1) }} MB/s{% endif %}"
    "{%- else -%}ok|idle{%- endif -%}"
)

home_status = {
    "type": "custom:ops-status",
    "view_layout": {"grid-area": "s"},
    "items": [
        {"icon": "mdi:server", "label": "HomeServer", "tpl": homeserver_tpl, "nav": "#vitals"},
        {"icon": "mdi:desktop-tower-monitor", "label": "DesktopPC", "tpl": desktop_tpl, "nav": "#desktop"},
        {"icon": "mdi:server-network", "label": "Services", "tpl": svc_tpl, "nav": "#services"},
        {"icon": "mdi:harddisk", "label": "Storage", "tpl": sto_tpl, "nav": "#storage"},
        {"icon": "mdi:plex", "label": "Plex", "tpl": plex_tpl, "nav": "#media"},
        {"icon": "mdi:download-network", "label": "Downloads", "tpl": dl_tpl, "nav": "#downloads"},
        {"icon": "mdi:view-dashboard-variant", "label": "All stats", "text": "›", "link": True, "nav": "/mission-control/ops"},
    ],
}

home_view = {
    "title": "HOME",
    "path": "home",
    "type": "custom:grid-layout",
    "theme": T["ha_name"],
    "background": T["background"],
    "layout": {
        "grid-template-columns": "minmax(0, 1fr) minmax(0, 1.7fr) minmax(0, 1.1fr)",
        "grid-template-rows": "minmax(0, 1fr) 50px",
        "grid-template-areas": '"a b c" "s s s"',
        "grid-gap": "12px",
        "margin": "10px 12px 8px 12px",
        "height": "calc(100vh - 124px)",
        "mediaquery": {"(max-width: 1100px)": {
            "grid-template-columns": "1fr", "grid-template-rows": "auto",
            "grid-template-areas": '"a" "b" "c" "s"', "height": "auto"}},
    },
    "cards": [
        {"type": "custom:ops-stack", "fill": True, "grow": 2, "gap": 12, "view_layout": {"grid-area": "a"}, "cards": [
            frame(f"/local/hud/ops/home-today.html{V}", height=300),
            frame(f"/local/hud/ops/home-agenda.html{V}"),
        ]},
        {"type": "custom:ops-stack", "fill": True, "grow": 1, "gap": 12, "view_layout": {"grid-area": "b"}, "cards": [
            frame(f"{SLIDESHOW_URL}/home", background="#000", hairline=False),
            bottom_strip_card(),
        ]},
        {"type": "custom:ops-stack", "fill": True, "grow": 1, "gap": 12, "view_layout": {"grid-area": "c"}, "cards": [
            frame(f"/local/hud/ops/home-todo.html{V}"),
            frame(f"/local/hud/ops/home-shopping.html{V}", height=330),
        ]},
        home_status,
    ] + all_popups(),
}


# ---------- ALL STATS (OPS) view — streamlined tech stats + live workshop camera ----------
reboot_banner = {
    "type": "conditional",
    "conditions": [{"condition": "state", "entity": "binary_sensor.homeserver_reboot_required", "state": "on"}],
    "card": {"type": "custom:ops-stats", "columns": 1, "stats": [
        {"label": "Reboot required", "icon": "mdi:restart-alert", "entity": "binary_sensor.homeserver_reboot_required", "good": "off", "nav": "#vitals"},
    ]},
}

homeserver_panel = {
    "type": "custom:ops-panel",
    "title": "HomeServer · Server",
    "icon": "mdi:server",
    "nav": "#vitals",
    "cards": [
        machine_gauges("sensor.homeserver_cpu_temp", "sensor.homeserver_gpu_temp", "sensor.homeserver_cpu_usage", "sensor.homeserver_gpu_util"),
        reboot_banner,
        machine_stats(
            "sensor.homeserver_uptime_seconds", "sensor.homeserver_ram_used_percent", "sensor.homeserver_gpu_vram_used",
            "sensor.homeserver_load_1m", "sensor.disk_os_root_used_percent",
            {"label": "Swap", "icon": "mdi:swap-horizontal", "entity": "sensor.homeserver_swap_used_percent", "round": 0, "suffix": "%"},
            "#vitals", vram_extra={"scale": 100 / 4}, uptime_scale=1 / 3600,
        ),
    ],
}

desktop_panel = {
    "type": "custom:ops-panel",
    "title": "DesktopPC",
    "icon": "mdi:desktop-tower-monitor",
    "nav": "#desktop",
    "cards": [
        machine_gauges("sensor.desktop_cpu_temperature", "sensor.desktop_gpu_temperature", "sensor.desktop_cpu_usage", "sensor.desktop_gpu_usage"),
        machine_stats(
            "sensor.desktop_uptime", "sensor.desktop_ram_usage", "sensor.desktop_gpu_vram_used",
            "sensor.desktop_cpu_load_1m", "sensor.desktop_system_disk_used",
            {"label": "Power", "icon": "mdi:flash", "entity": "sensor.desktop_gpu_power", "round": 0, "suffix": "W"},
            "#desktop",
        ),
    ],
}

media_player = {
    "type": "conditional",
    "conditions": [{"condition": "state", "entity": "media_player.plex_client_service_plex_plex_web_chrome_windows", "state": ["playing", "paused"]}],
    "card": {
        "type": "custom:mushroom-media-player-card",
        "entity": "media_player.plex_client_service_plex_plex_web_chrome_windows",
        "use_media_info": True,
        "show_volume_level": False,
        "card_mod": {"style": f"ha-card {{ font-family: {UI}; }}"},
    },
}

media_panel = {
    "type": "custom:ops-panel",
    "title": "Media & downloads",
    "icon": "mdi:play-network",
    "nav": "#media",
    "cards": [
        {"type": "custom:ops-stats", "columns": 3, "stats": [
            {"label": "Streams", "icon": "mdi:play-network", "entity": "sensor.plex_active_sessions", "nav": "#media"},
            {"label": "Transcode", "icon": "mdi:cog-transfer", "entity": "sensor.plex_transcode_sessions", "warn": 1, "nav": "#media"},
            {"label": "VPN", "icon": "mdi:shield-check", "entity": "sensor.qbittorrent_connection_status", "upper": True, "map": {"connected": "UP"}, "good": "connected", "nav": "#downloads"},
            {"label": "Torrents", "icon": "mdi:download-network", "entity": "sensor.qbittorrent_active_torrents", "nav": "#downloads"},
            {"label": "Down", "icon": "mdi:arrow-down-bold", "entity": "sensor.qbittorrent_download_speed", "round": 1, "suffix": "MB/s", "nav": "#downloads"},
            {"label": "Up", "icon": "mdi:arrow-up-bold", "entity": "sensor.qbittorrent_upload_speed", "round": 1, "suffix": "MB/s", "nav": "#downloads"},
        ]},
        media_player,
    ],
}

drives_panel = {
    "type": "custom:ops-panel",
    "title": "Drives & thermals",
    "icon": "mdi:harddisk",
    "nav": "#storage",
    "cards": [
        {"type": "custom:ops-stats", "columns": 3, "stats": [
            {"label": "12 TB", "icon": "mdi:harddisk", "entity": "sensor.disk_media1_used_percent", "round": 0, "suffix": "%", "warn": 90, "crit": 96, "nav": "#storage"},
            {"label": "2 TB", "icon": "mdi:harddisk", "entity": "sensor.disk_media2_used_percent", "round": 0, "suffix": "%", "warn": 95, "crit": 99, "nav": "#storage"},
            {"label": "Plex Meta", "icon": "mdi:database", "entity": "sensor.disk_nvme_meta_used_percent", "round": 0, "suffix": "%", "warn": 80, "crit": 92, "nav": "#storage"},
            {"label": "12 TB °C", "icon": "mdi:thermometer", "entity": "sensor.drive_media1_temp", "round": 0, "suffix": "°C", "warn": 46, "crit": 54, "nav": "#storage"},
            {"label": "OS SSD °C", "icon": "mdi:thermometer", "entity": "sensor.drive_os_ssd_temp", "round": 0, "suffix": "°C", "warn": 50, "crit": 60, "nav": "#storage"},
            {"label": "Meta °C", "icon": "mdi:thermometer", "entity": "sensor.drive_nvme_meta_temp", "round": 0, "suffix": "°C", "warn": 50, "crit": 60, "nav": "#storage"},
        ]},
    ],
}

camera_card = {
    "type": "custom:hud-camera-card",
    "exclude": ["camera.workshop_camera"],
    "order": ["camera.workshop_live"],
    "names": {"camera.workshop_live": "GARAGE"},
    "tap": {"camera.workshop_live": "#workshop"},
}

ops_bottom_bar = {
    "type": "custom:ops-status",
    "view_layout": {"grid-area": "s"},
    "items": [
        {"icon": "mdi:home-variant", "label": "Home", "text": "‹ Back to Home", "link": True, "nav": "/mission-control/home"},
        {"icon": "mdi:server-network", "label": "Services", "tpl": svc_tpl, "nav": "#services"},
        {"icon": "mdi:harddisk", "label": "Storage", "tpl": sto_tpl, "nav": "#storage"},
        {"icon": "mdi:cctv", "label": "Workshop", "text": "Camera & alerts ›", "nav": "#workshop"},
        {"icon": "mdi:heart-pulse", "label": "HomeServer Detail", "text": "24h graphs ›", "nav": "#vitals"},
        {"icon": "mdi:desktop-tower", "label": "DesktopPC Detail", "text": "12h graphs ›", "nav": "#desktop"},
    ],
}

ops_view = {
    "title": "ALL STATS",
    "path": "ops",
    "type": "custom:grid-layout",
    "theme": T["ha_name"],
    "background": T["background"],
    "layout": {
        "grid-template-columns": "minmax(0, 1.05fr) minmax(0, 1.0fr) minmax(0, 1.25fr)",
        "grid-template-rows": "minmax(0, 1fr) 50px",
        "grid-template-areas": '"a b c" "s s s"',
        "grid-gap": "12px",
        "margin": "10px 12px 8px 12px",
        "height": "calc(100vh - 124px)",
        "mediaquery": {"(max-width: 1100px)": {
            "grid-template-columns": "1fr", "grid-template-rows": "auto",
            "grid-template-areas": '"a" "b" "c" "s"', "height": "auto"}},
    },
    "cards": [
        {"type": "custom:ops-stack", "even": True, "gap": 12, "view_layout": {"grid-area": "a"}, "cards": [
            homeserver_panel,
            desktop_panel,
        ]},
        {"type": "custom:ops-stack", "fill": True, "gap": 12, "view_layout": {"grid-area": "b"}, "cards": [
            svc_bar,
            sto_bar,
            media_panel,
        ]},
        {"type": "custom:ops-stack", "fill": True, "grow": 2, "gap": 12, "view_layout": {"grid-area": "c"}, "cards": [
            camera_card,
            drives_panel,
        ]},
        ops_bottom_bar,
    ] + [copy.deepcopy(p) for p in all_popups() if p["hash"] not in ("#shopping", "#todo", "#messages")],
}

cfg = {
    "kiosk_mode": {"hide_header": True, "hide_sidebar": True},
    "views": [home_view, ops_view],
}

s = json.dumps(cfg)
for gone in ("#pihole", "#playtime", "14tb", "1tb_wd", "jellyfin", "tech_digest", '"System disk"'):
    assert gone.lower() not in s.lower(), f"unexpected {gone}"
for kept in ("#services", "#vitals", "#storage", "#downloads", "#media", "#desktop", "#shopping", "#todo", "#workshop", "#messages",
             "sensor.packages", "127.0.0.1:8799/open", "8766", "hud-camera-card", "ops-messages", "homeserver_reboot_required",
             "pi_hole_dns_resolution_status", "kiosk_mode"):
    assert kept in s, f"missing {kept}"

json.dump(cfg, open(OUT, "w"), indent=1)
print(f"ok theme={active_name()} bytes={len(s)} views={len(cfg['views'])}")
