#!/usr/bin/env python3
"""Mission Control theme definitions:
- gta6: Your City map in GTA 6 pause-screen style (charcoal HUD, Vice pink active accents, map-marker badges)
- vice: GTA6 Leonida dusk dark neon
- ops:  clean dark slate
Single source of truth for HA theme YAML, iframe theme.css, ops-cards.js, and build.py.
Alarm convention: only red blinks; warn is static amber; ok is calm/green.
"""
import json, os, sys

UI_FONT = "'Inter Variable', 'Inter', 'Segoe UI', Roboto, sans-serif"
MONO_FONT = "'JetBrains Mono Variable', 'JetBrains Mono', ui-monospace, monospace"
DISPLAY_FONT = "'Barlow Condensed', 'Inter Variable', 'Inter', sans-serif"

THEMES = {
    "gta6": {
        "ha_name": "GTA6_MAP",
        "display_font": DISPLAY_FONT,
        "badge_icons": True,
        "radius": 7,
        "tile_radius": 6,
        "pill_radius": 7,
        "backdrop": "blur(10px) saturate(1.08)",
        "accent": "#ff6ec7",          # GTA 6 active tab hot Vice pink
        "accent_soft": "#ffc2e8",
        "accent_rgb": "255, 110, 199",
        "secondary": "#42d4f4",       # coastal / map turquoise
        "sunset": "#ffe07d",          # warm sandy badge gold
        "warn": "#fbbf24",            # static amber
        "crit": "#ff4d5e",            # blinking coral-red (alarm only)
        "ok": "#5ef0b8",              # seafoam mint matching map green
        "text": "#ffffff",            # crisp pure white HUD text
        "dim": "#cad5e3",             # cool crisp light slate
        "faint": "#8a99ae",
        "bg_primary": "#181c26",
        "bg_secondary": "#1e2330",
        "popup_bg": "#1b202c",
        "popup_backdrop": "rgba(12, 16, 24, 0.72)",
        "card_bg": "rgba(24, 29, 39, 0.88)",
        "panel_grad": "linear-gradient(180deg, rgba(28, 34, 46, 0.88) 0%, rgba(19, 24, 34, 0.92) 100%)",
        "tile_bg": "rgba(255, 255, 255, 0.065)",
        "tile_hover_bg": "rgba(255, 110, 199, 0.14)",
        "tile_hover_border": "rgba(255, 110, 199, 0.62)",
        "line": "rgba(255, 255, 255, 0.16)",
        "line_subtle": "rgba(255, 255, 255, 0.10)",
        "hairline": "linear-gradient(90deg, #ff6ec7 0%, rgba(255, 110, 199, 0.55) 28%, rgba(66, 212, 244, 0.30) 70%, transparent 100%)",
        "shadow": "0 12px 30px rgba(8, 12, 20, 0.52), 0 0 0 1px rgba(8, 12, 20, 0.45), inset 0 1px 0 rgba(255, 255, 255, 0.08)",
        "gauge_track": "rgba(255, 255, 255, 0.12)",
        "pool_fill": "rgba(66, 212, 244, 0.24)",
        "pill_bg": "rgba(255, 110, 199, 0.18)",
        "pill_border": "rgba(255, 110, 199, 0.55)",
        "pill_text": "#ffd6f0",
        "today_bg": "rgba(255, 110, 199, 0.16)",
        "today_border": "rgba(255, 110, 199, 0.58)",
        "tag_bg": "rgba(66, 212, 244, 0.16)",
        "tag_border": "rgba(66, 212, 244, 0.40)",
        "tag_text": "#c9f4ff",
        "nav_pill_bg": "linear-gradient(180deg, rgba(36, 43, 58, 0.94) 0%, rgba(24, 29, 40, 0.96) 100%)",
        "nav_pill_border": "rgba(255, 110, 199, 0.70)",
        "input_bg": "#232938",
        "input_hover": "#2d3548",
        "switch_track": "#7d2d62",
        "slider_track": "#30384c",
        "chart_grid": "rgba(255, 255, 255, 0.12)",
        "chart_secondary": "#42d4f4",
        "badge_ink": "#141822",
        "badge_white": "#f3f7fc",
        "badge_mint": "#7cf0c2",
        "badge_aqua": "#8ce6ff",
        "badge_gold": "#ffe07d",
        "badge_pink": "#ff8cd4",
        "badge_lilac": "#d4bcff",
        "background": (
            "linear-gradient(180deg, rgba(16, 22, 32, 0.14) 0%, rgba(16, 22, 32, 0.06) 52%, rgba(16, 22, 32, 0.26) 100%), "
            "radial-gradient(900px 600px at 80% 10%, rgba(66,212,244,0.18), transparent 60%), linear-gradient(180deg, #121722 0%, #1b2232 100%)"
        ),
    },
    "vice": {
        "ha_name": "VICE",
        "accent": "#2ee6d6",          # neon aqua
        "accent_soft": "#a5fff5",
        "accent_rgb": "46, 230, 214",
        "secondary": "#ff3d9a",       # electric Vice magenta
        "sunset": "#ff9f43",          # warm Miami sunset gold
        "warn": "#fbbf24",            # static amber
        "crit": "#ff4d5e",            # blinking coral-red (alarm only)
        "ok": "#34d399",              # fresh mint
        "text": "#fff4fa",            # crisp warm pearl white
        "dim": "#d4a6ce",             # soft twilight lavender-rose
        "faint": "#875f85",
        "bg_primary": "#0b0418",
        "bg_secondary": "#140624",
        "popup_bg": "#19082b",
        "popup_backdrop": "rgba(10, 2, 18, 0.68)",
        "card_bg": "rgba(26, 10, 42, 0.88)",
        "panel_grad": "linear-gradient(180deg, rgba(34, 12, 52, 0.88) 0%, rgba(18, 6, 32, 0.92) 100%)",
        "tile_bg": "rgba(255, 118, 196, 0.055)",
        "tile_hover_bg": "rgba(46, 230, 214, 0.11)",
        "tile_hover_border": "rgba(46, 230, 214, 0.42)",
        "line": "rgba(255, 118, 196, 0.16)",
        "line_subtle": "rgba(255, 118, 196, 0.10)",
        "hairline": "linear-gradient(90deg, transparent 4%, #ff3d9a 32%, #ff9f43 68%, transparent 96%)",
        "shadow": "0 10px 32px rgba(6, 0, 14, 0.45), inset 0 1px 0 rgba(255, 210, 240, 0.04)",
        "gauge_track": "rgba(255, 118, 196, 0.12)",
        "pool_fill": "rgba(255, 61, 154, 0.28)",
        "pill_bg": "linear-gradient(135deg, rgba(46, 230, 214, 0.20), rgba(255, 61, 154, 0.24))",
        "pill_border": "rgba(46, 230, 214, 0.50)",
        "pill_text": "#b8fff8",
        "today_bg": "linear-gradient(180deg, rgba(255, 61, 154, 0.16), rgba(46, 230, 214, 0.10))",
        "today_border": "rgba(255, 118, 196, 0.34)",
        "tag_bg": "rgba(46, 230, 214, 0.13)",
        "tag_border": "rgba(46, 230, 214, 0.30)",
        "tag_text": "#a5fff5",
        "nav_pill_bg": "linear-gradient(135deg, rgba(255, 61, 154, 0.18), rgba(255, 159, 67, 0.14))",
        "nav_pill_border": "rgba(255, 118, 196, 0.34)",
        "input_bg": "#240c38",
        "input_hover": "#31124a",
        "switch_track": "#0e5a55",
        "slider_track": "#341446",
        "chart_grid": "rgba(255, 118, 196, 0.12)",
        "chart_secondary": "#ff62b8",
        "background": (
            "radial-gradient(680px 520px at 88% 104%, rgba(255, 159, 67, 0.50), rgba(255, 61, 154, 0.26) 44%, transparent 72%), "
            "radial-gradient(760px 420px at 22% 108%, rgba(255, 61, 154, 0.24), transparent 65%), "
            "radial-gradient(1050px 620px at 6% -10%, rgba(46, 230, 214, 0.14), transparent 58%), "
            "linear-gradient(180deg, #0b0418 0%, #1d0833 42%, #471144 78%, #772446 100%)"
        ),
    },
    "ops": {
        "ha_name": "OPS",
        "accent": "#38bdf8",
        "accent_soft": "#bae6fd",
        "accent_rgb": "56, 189, 248",
        "secondary": "#818cf8",
        "sunset": "#38bdf8",
        "warn": "#fbbf24",
        "crit": "#f87171",
        "ok": "#34d399",
        "text": "#e6edf7",
        "dim": "#8b9bb8",
        "faint": "#4b5875",
        "bg_primary": "#05080f",
        "bg_secondary": "#070b16",
        "popup_bg": "#0b1220",
        "popup_backdrop": "rgba(2, 5, 12, 0.62)",
        "card_bg": "rgba(12, 18, 32, 0.90)",
        "panel_grad": "linear-gradient(180deg, rgba(20, 30, 52, 0.92) 0%, rgba(13, 20, 36, 0.92) 100%)",
        "tile_bg": "rgba(148, 180, 255, 0.045)",
        "tile_hover_bg": "rgba(56, 189, 248, 0.10)",
        "tile_hover_border": "rgba(56, 189, 248, 0.35)",
        "line": "rgba(148, 180, 255, 0.13)",
        "line_subtle": "rgba(148, 180, 255, 0.08)",
        "hairline": "linear-gradient(90deg, transparent 5%, rgba(56, 189, 248, 0.55) 50%, transparent 95%)",
        "shadow": "0 8px 30px rgba(0, 0, 0, 0.35), inset 0 1px 0 rgba(255, 255, 255, 0.03)",
        "gauge_track": "rgba(148, 180, 255, 0.10)",
        "pool_fill": "rgba(56, 189, 248, 0.18)",
        "pill_bg": "rgba(56, 189, 248, 0.16)",
        "pill_border": "rgba(56, 189, 248, 0.42)",
        "pill_text": "#bae6fd",
        "today_bg": "rgba(56, 189, 248, 0.12)",
        "today_border": "rgba(56, 189, 248, 0.30)",
        "tag_bg": "rgba(56, 189, 248, 0.12)",
        "tag_border": "rgba(56, 189, 248, 0.25)",
        "tag_text": "#bae6fd",
        "nav_pill_bg": "rgba(56, 189, 248, 0.12)",
        "nav_pill_border": "rgba(56, 189, 248, 0.30)",
        "input_bg": "#111a2e",
        "input_hover": "#16213a",
        "switch_track": "#0c4a6e",
        "slider_track": "#16213a",
        "chart_grid": "rgba(148, 180, 255, 0.12)",
        "chart_secondary": "#818cf8",
        "background": (
            "radial-gradient(1100px 650px at 6% -8%, rgba(56, 189, 248, 0.20), transparent 60%), "
            "radial-gradient(1000px 600px at 104% 108%, rgba(129, 140, 248, 0.18), transparent 60%), "
            "linear-gradient(rgba(148, 180, 255, 0.035) 1px, transparent 1px) 0 0 / 44px 44px, "
            "linear-gradient(90deg, rgba(148, 180, 255, 0.035) 1px, transparent 1px) 0 0 / 44px 44px, "
            "linear-gradient(180deg, #060a14 0%, #03050a 100%)"
        ),
    },
}


def active_name():
    env = os.environ.get("MC_THEME", "").strip().lower()
    if env:
        if env not in THEMES:
            raise SystemExit(f"Unknown MC_THEME '{env}'; expected one of {list(THEMES)}")
        return env
    path = os.path.join(os.path.dirname(os.path.abspath(__file__)), "theme")
    name = open(path).read().strip().lower()
    if name not in THEMES:
        raise SystemExit(f"Unknown theme '{name}' in {path}; expected one of {list(THEMES)}")
    return name


def get_theme(name=None):
    return THEMES[name or active_name()]


def render_css(t):
    disp = t.get("display_font", UI_FONT)
    rad = t.get("radius", 14)
    trad = t.get("tile_radius", 10)
    badges = t.get("badge_icons", False)
    ink = t.get("badge_ink", "#141822")
    badge_css = (
        f"""
.hdr {{
  font-family: var(--mc-display) !important;
  font-size: 17px !important;
  font-weight: 700 !important;
  letter-spacing: .10em !important;
  color: #ffffff !important;
}}
.hdr .ico-badge {{
  display: inline-flex; align-items: center; justify-content: center;
  width: 26px; height: 26px; border-radius: 6px;
  background: var(--badge-bg, {t.get("badge_white", "#f3f7fc")});
  border: 2px solid {ink};
  box-shadow: 0 2px 0 rgba(8, 12, 20, 0.85), 0 0 0 1px rgba(255, 255, 255, 0.24);
  flex: none;
}}
.hdr .ico-badge svg {{ width: 16px !important; height: 16px !important; fill: {ink} !important; }}
.hdr .n {{
  font-family: var(--mc-display); font-size: 15px !important; letter-spacing: .04em !important;
  border-radius: 6px !important; padding: 1px 9px !important;
  border: 2px solid {ink} !important;
  background: {t.get("badge_pink", "#ff8cd4")} !important;
  color: {ink} !important;
  box-shadow: 0 2px 0 rgba(8, 12, 20, 0.75);
}}
.wx-badge {{
  display: inline-flex; align-items: center; justify-content: center;
  width: 54px; height: 54px; border-radius: 9px;
  background: {t.get("badge_aqua", "#8ce6ff")};
  border: 2.5px solid {ink};
  box-shadow: 0 3px 0 rgba(8, 12, 20, 0.85), 0 0 0 1px rgba(255, 255, 255, 0.28);
  flex: none;
}}
"""
        if badges
        else """
.hdr .ico-badge { display: inline-flex; align-items: center; justify-content: center; flex: none; }
.wx-badge { display: inline-flex; align-items: center; justify-content: center; flex: none; }
"""
    )
    return f"""/* Generated by themes.py — do not hand-edit staged copy */
@font-face {{ font-family: 'Inter Variable'; font-style: normal; font-display: swap; font-weight: 100 900;
  src: url('inter.woff2') format('woff2-variations'); }}
@font-face {{ font-family: 'JetBrains Mono Variable'; font-style: normal; font-display: swap; font-weight: 100 800;
  src: url('jbmono.woff2') format('woff2-variations'); }}
@font-face {{ font-family: 'Barlow Condensed'; font-style: normal; font-display: swap; font-weight: 600;
  src: url('barlow-condensed-600.woff2') format('woff2'); }}
@font-face {{ font-family: 'Barlow Condensed'; font-style: normal; font-display: swap; font-weight: 700;
  src: url('barlow-condensed-700.woff2') format('woff2'); }}
@font-face {{ font-family: 'Barlow Condensed'; font-style: normal; font-display: swap; font-weight: 800;
  src: url('barlow-condensed-800.woff2') format('woff2'); }}
:root {{
  --mc-ui: {UI_FONT};
  --mc-mono: {MONO_FONT};
  --mc-display: {disp};
  --mc-radius: {rad}px;
  --mc-tile-radius: {trad}px;
  --mc-accent: {t["accent"]};
  --mc-accent-soft: {t["accent_soft"]};
  --mc-secondary: {t["secondary"]};
  --mc-sunset: {t["sunset"]};
  --mc-warn: {t["warn"]};
  --mc-crit: {t["crit"]};
  --mc-ok: {t["ok"]};
  --mc-text: {t["text"]};
  --mc-dim: {t["dim"]};
  --mc-faint: {t["faint"]};
  --mc-tile: {t["tile_bg"]};
  --mc-line: {t["line"]};
  --mc-line-subtle: {t["line_subtle"]};
  --mc-pill-bg: {t["pill_bg"]};
  --mc-pill-border: {t["pill_border"]};
  --mc-pill-text: {t["pill_text"]};
  --mc-today-bg: {t["today_bg"]};
  --mc-today-border: {t["today_border"]};
  --mc-tag-bg: {t["tag_bg"]};
  --mc-tag-border: {t["tag_border"]};
  --mc-tag-text: {t["tag_text"]};
  --mc-badge-ink: {ink};
  --mc-badge-white: {t.get("badge_white", "#f3f7fc")};
  --mc-badge-mint: {t.get("badge_mint", "#7cf0c2")};
  --mc-badge-aqua: {t.get("badge_aqua", "#8ce6ff")};
  --mc-badge-gold: {t.get("badge_gold", "#ffe07d")};
  --mc-badge-pink: {t.get("badge_pink", "#ff8cd4")};
  --mc-badge-lilac: {t.get("badge_lilac", "#d4bcff")};
}}
{badge_css}
"""


def render_ha_yaml(name):
    t = THEMES[name]
    q_ui = UI_FONT.replace("'", "''")
    q_mono = MONO_FONT.replace("'", "''")
    rad = t.get("radius", 14)
    trad = t.get("tile_radius", 10)
    return f"""# Generated by Mission Control themes.py — edit ~/.config/mission-control-ops/themes.py
{t["ha_name"]}:
  primary-color: '{t["accent"]}'
  accent-color: '{t["secondary"]}'
  light-primary-color: '{t["accent_soft"]}'
  dark-primary-color: '{t["secondary"]}'
  primary-background-color: '{t["bg_primary"]}'
  secondary-background-color: '{t["bg_secondary"]}'
  card-background-color: {t["card_bg"]}
  ha-card-background: {t["card_bg"]}
  ha-card-border-color: {t["line"]}
  ha-card-border-width: 1px
  ha-card-border-radius: {rad}px
  ha-card-box-shadow: none
  ha-dialog-surface-background: '{t["popup_bg"]}'
  primary-text-color: '{t["text"]}'
  secondary-text-color: '{t["dim"]}'
  text-primary-color: '{t["bg_primary"]}'
  disabled-text-color: '{t["faint"]}'
  primary-font-family: '{q_ui}'
  code-font-family: '{q_mono}'
  state-icon-color: '{t["accent"]}'
  paper-item-icon-color: '{t["accent"]}'
  paper-item-icon-active-color: '{t["accent_soft"]}'
  app-header-background-color: '{t["bg_primary"]}'
  app-header-text-color: '{t["accent"]}'
  app-header-border-bottom: 1px solid {t["line"]}
  sidebar-background-color: '{t["bg_primary"]}'
  sidebar-text-color: '{t["dim"]}'
  sidebar-icon-color: '{t["faint"]}'
  sidebar-selected-text-color: '{t["accent"]}'
  sidebar-selected-icon-color: '{t["accent"]}'
  divider-color: {t["line_subtle"]}
  switch-checked-color: '{t["accent"]}'
  switch-checked-button-color: '{t["accent"]}'
  switch-checked-track-color: '{t["switch_track"]}'
  switch-unchecked-button-color: '{t["faint"]}'
  slider-color: '{t["accent"]}'
  slider-track-color: '{t["slider_track"]}'
  mdc-theme-primary: '{t["accent"]}'
  state-binary_sensor-active-color: '{t["accent"]}'
  error-color: '{t["crit"]}'
  warning-color: '{t["warn"]}'
  success-color: '{t["ok"]}'
  info-color: '{t["accent"]}'
  table-row-background-color: {t["card_bg"]}
  table-row-alternative-background-color: '{t["input_bg"]}'
  input-fill-color: '{t["input_bg"]}'
  input-ink-color: '{t["text"]}'
  input-label-ink-color: '{t["dim"]}'
  codemirror-property: '{t["accent"]}'
  mush-rgb-state-entity: {t["accent_rgb"]}
  mush-chip-background: {t["card_bg"]}
  mush-chip-border-radius: {trad}px
  paper-font-common-base_-_font-family: '{q_ui}'
  bubble-pop-up-background-color: '{t["popup_bg"]}'
  bubble-main-background-color: {t["tile_bg"]}
  mush-card-primary-font-size: 16px
  mush-card-secondary-font-size: 13px
  mush-card-primary-font-weight: '600'
  mush-icon-size: 40px
  ha-color-form-background: '{t["input_bg"]}'
  ha-color-form-background-hover: '{t["input_hover"]}'
  ha-color-form-background-disabled: '{t["popup_bg"]}'
"""


def js_payload(t):
    return json.dumps({
        "ui": UI_FONT,
        "mono": MONO_FONT,
        "display": t.get("display_font", UI_FONT),
        "badgeIcons": bool(t.get("badge_icons", False)),
        "radius": t.get("radius", 14),
        "tileRadius": t.get("tile_radius", 10),
        "pillRadius": t.get("pill_radius", 12),
        "backdrop": t.get("backdrop", "none"),
        "badgeInk": t.get("badge_ink", "#141822"),
        "badgeWhite": t.get("badge_white", "#f3f7fc"),
        "badgeMint": t.get("badge_mint", "#7cf0c2"),
        "badgeAqua": t.get("badge_aqua", "#8ce6ff"),
        "badgeGold": t.get("badge_gold", "#ffe07d"),
        "badgePink": t.get("badge_pink", "#ff8cd4"),
        "badgeLilac": t.get("badge_lilac", "#d4bcff"),
        "accent": t["accent"],
        "accentSoft": t["accent_soft"],
        "secondary": t["secondary"],
        "sunset": t["sunset"],
        "warn": t["warn"],
        "crit": t["crit"],
        "ok": t["ok"],
        "text": t["text"],
        "dim": t["dim"],
        "faint": t["faint"],
        "panel": t["panel_grad"],
        "tile": t["tile_bg"],
        "tileHoverBg": t["tile_hover_bg"],
        "tileHoverBorder": t["tile_hover_border"],
        "line": t["line"],
        "lineSubtle": t["line_subtle"],
        "hairline": t["hairline"],
        "shadow": t["shadow"],
        "popupBackdrop": t["popup_backdrop"],
        "navPillBg": t["nav_pill_bg"],
        "navPillBorder": t["nav_pill_border"],
    })


if __name__ == "__main__":
    cmd = sys.argv[1]
    if cmd == "css":
        sys.stdout.write(render_css(get_theme(sys.argv[2] if len(sys.argv) > 2 else None)))
    elif cmd == "yaml":
        sys.stdout.write(render_ha_yaml(sys.argv[2]))
    elif cmd == "js":
        sys.stdout.write(js_payload(get_theme(sys.argv[2] if len(sys.argv) > 2 else None)))
    else:
        raise SystemExit("Usage: themes.py css [name] | yaml <name> | js [name]")
