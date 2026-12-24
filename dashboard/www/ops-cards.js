// ops-cards.js — Mission Control custom cards (stack, panel, stats, frame, status, camera).
// Plain custom elements themed from themes.py (no card_mod needed, renders identically on cold launch).
const T = __THEME_JSON__;
window.OPS_STYLE = T;

const R = T.radius ?? 14;
const TR = T.tileRadius ?? 10;
const PR = T.pillRadius ?? 12;
const BD = T.backdrop && T.backdrop !== "none" ? `backdrop-filter: ${T.backdrop}; -webkit-backdrop-filter: ${T.backdrop};` : "";

function badgeColor(icon, label, isLink) {
  if (isLink) return T.badgePink || "#ff8cd4";
  const k = `${icon || ""} ${label || ""}`.toLowerCase();
  if (k.includes("cctv") || k.includes("workshop")) return T.badgePink || "#ff8cd4";
  if (k.includes("desktop")) return T.badgeLilac || "#d4bcff";
  if (k.includes("server-network") || k.includes("service") || k.includes("shield") || k.includes("check")) return T.badgeMint || "#7cf0c2";
  if (k.includes("harddisk") || k.includes("storage") || k.includes("database") || k.includes("thermometer") || k.includes("flash") || k.includes("power")) return T.badgeGold || "#ffe07d";
  if (k.includes("plex") || k.includes("play-network") || k.includes("media")) return T.badgeGold || "#ffe07d";
  if (k.includes("server") || k.includes("homeserver") || k.includes("heart")) return T.badgeAqua || "#8ce6ff";
  return T.badgeWhite || "#f3f7fc";
}

function badgeCss(size, iconSize, rad) {
  if (!T.badgeIcons) return "";
  const ink = T.badgeInk || "#141822";
  return `display: inline-flex; align-items: center; justify-content: center; width: ${size}px; height: ${size}px;
    border-radius: ${rad}px; border: 2px solid ${ink}; color: ${ink}; --mdc-icon-size: ${iconSize}px;
    box-shadow: 0 2px 0 rgba(8, 12, 20, 0.85), 0 0 0 1px rgba(255, 255, 255, 0.24); box-sizing: border-box; flex: none;`;
}

const helpersP = window.loadCardHelpers ? window.loadCardHelpers() : null;

// PACKAGES links go to DesktopPC's local link opener (127.0.0.1:8799), which hands the real URL to your main
// Brave and returns a self-closing page. Opening as a tiny popup prevents Brave from raising a stray kiosk tab.
if (!window.__opsOpenerHook) {
  window.__opsOpenerHook = true;
  document.addEventListener("click", (e) => {
    const a = e.composedPath().find((n) => n.tagName === "A" && n.href);
    if (!a || !a.href.startsWith("http://127.0.0.1:8799/")) return;
    e.preventDefault();
    e.stopPropagation();
    window.open(a.href, "_blank", "popup,width=240,height=120");
  }, true);
}

function navigate(path) {
  if (!path) return;
  if (path.startsWith("http")) { window.open(path, "_blank"); return; }
  history.pushState(null, "", path.startsWith("#") ? location.pathname + path : path);
  window.dispatchEvent(new CustomEvent("location-changed", { detail: { replace: false } }));
}

class OpsContainer extends HTMLElement {
  // Fix Bubble Card pop-up backdrop colour and HA <home-assistant-main> isolation trap on Mission Control views.
  connectedCallback() {
    document.documentElement.style.colorScheme = "dark";
    document.body.style.setProperty("--bubble-backdrop-background-color", T.popupBackdrop);
    const main = document.querySelector("home-assistant")?.shadowRoot?.querySelector("home-assistant-main");
    if (main) main.style.isolation = "auto";
  }
  setConfig(c) { this._config = c; this._built = false; if (this._hass) this._build(); }
  set hass(h) {
    this._hass = h;
    if (!this._built) this._build();
    (this._els || []).forEach((e) => (e.hass = h));
  }
  async _make(cfg) {
    const helpers = await helpersP;
    const el = helpers.createCardElement(cfg);
    el.hass = this._hass;
    el.addEventListener("ll-rebuild", (ev) => {
      ev.stopPropagation();
      const n = helpers.createCardElement(cfg);
      n.hass = this._hass;
      el.replaceWith(n);
      this._els[this._els.indexOf(el)] = n;
    });
    return el;
  }
  async _fill(host) {
    this._els = [];
    for (const cfg of this._config.cards || []) {
      const wrap = document.createElement("div");
      wrap.className = "item";
      const el = await this._make(cfg);
      this._els.push(el);
      wrap.appendChild(el);
      host.appendChild(wrap);
    }
  }
  getCardSize() { return 4; }
}

class OpsStack extends OpsContainer {
  _build() {
    this._built = true;
    const gap = this._config.gap ?? 10;
    if (!this.shadowRoot) this.attachShadow({ mode: "open" });
    this.shadowRoot.innerHTML = `<style>
      :host { display: block; height: 100%; min-height: 0; }
      #c { height: 100%; display: flex; flex-direction: column; gap: ${gap}px; min-height: 0; }
      .item { flex: 0 0 auto; min-height: 0; }
      ${this._config.even ? `.item { flex: 1 1 0; display: flex; flex-direction: column; } .item > * { flex: 1 1 auto; min-height: 0; }` : ""}
      ${this._config.fill ? ((g) => `${g} { flex: 1 1 0; display: flex; flex-direction: column; }
        ${g} > * { flex: 1 1 auto; min-height: 0; height: 100%; }`)(
          this._config.grow ? `.item:nth-child(${this._config.grow})` : ".item:last-child") : ""}
    </style><div id="c"></div>`;
    this._fill(this.shadowRoot.getElementById("c"));
  }
}

class OpsPanel extends OpsContainer {
  _build() {
    this._built = true;
    const c = this._config;
    if (!this.shadowRoot) this.attachShadow({ mode: "open" });
    const bg = badgeColor(c.icon, c.title, false);
    this.shadowRoot.innerHTML = `<style>
      :host { display: block; height: 100%; }
      .p { height: 100%; box-sizing: border-box; background: ${T.panel}; ${BD} border: 1px solid ${T.line};
           border-radius: ${R}px; padding: 12px 14px 14px; position: relative; overflow: hidden;
           display: flex; flex-direction: column; gap: 10px; box-shadow: ${T.shadow}; }
      .p::before { content: ""; position: absolute; left: 0; right: 0; top: 0; height: ${T.badgeIcons ? "2px" : "1px"}; background: ${T.hairline}; }
      .h { display: flex; align-items: center; gap: 9px;
           font: ${T.badgeIcons ? `700 17px/1 ${T.display || T.ui}` : `600 13px/1 ${T.ui}`};
           letter-spacing: ${T.badgeIcons ? ".10em" : ".16em"};
           text-transform: uppercase; color: ${T.badgeIcons ? T.text : T.dim}; ${c.nav ? "cursor: pointer;" : ""} }
      .h .ico { ${T.badgeIcons ? badgeCss(26, 16, 6) + ` background: ${bg};` : `color: ${T.accent}; --mdc-icon-size: 18px;`} }
      .h .go { margin-left: auto; color: ${T.faint}; --mdc-icon-size: 18px; }
      .h:hover .go { color: ${T.accent}; }
      .b { display: flex; flex-direction: column; gap: 10px; min-height: 0; flex: 1 1 auto; }
      .item > * { --ha-card-background: transparent; --card-background-color: transparent;
                  --ha-card-border-width: 0; --ha-card-box-shadow: none; }
    </style>
    <div class="p"><div class="h"><ha-icon class="ico" icon="${c.icon || "mdi:circle-small"}"></ha-icon>${c.title || ""}
      ${c.nav ? `<ha-icon class="go" icon="mdi:chevron-right"></ha-icon>` : ""}</div><div class="b"></div></div>`;
    if (c.nav) this.shadowRoot.querySelector(".h").addEventListener("click", () => navigate(c.nav));
    this._fill(this.shadowRoot.querySelector(".b"));
  }
}

class OpsStats extends HTMLElement {
  setConfig(c) { this._config = Object.assign({ columns: 3 }, c); this._root = null; }
  set hass(h) {
    this._hass = h;
    if (!this._root) this._build();
    this._update();
  }
  _build() {
    this._root = this.shadowRoot || this.attachShadow({ mode: "open" });
    const cols = this._config.columns;
    this._root.innerHTML = `<style>
      :host { display: block; }
      .g { display: grid; grid-template-columns: repeat(${cols}, minmax(0, 1fr)); gap: 8px; }
      .s { position: relative; background: ${T.tile}; border: 1px solid ${T.lineSubtle};
           border-radius: ${TR}px; padding: 9px 10px 10px; min-width: 0; cursor: default;
           transition: background .15s, border-color .15s; }
      .s.nav { cursor: pointer; }
      .s.nav:hover { background: ${T.tileHoverBg}; border-color: ${T.tileHoverBorder}; }
      .l { display: flex; align-items: center; gap: 6px;
           font: ${T.badgeIcons ? `700 14px/1.1 ${T.display || T.ui}` : `600 12px/1.1 ${T.ui}`};
           letter-spacing: ${T.badgeIcons ? ".06em" : ".04em"};
           text-transform: uppercase; color: ${T.dim}; white-space: nowrap; overflow: hidden; }
      .l ha-icon { ${T.badgeIcons ? badgeCss(20, 12, 5) : `--mdc-icon-size: 14px; color: ${T.accent}; flex: none;`} }
      .v { margin-top: 5px; font: 600 21px/1.1 ${T.mono}; color: ${T.text}; white-space: nowrap;
           overflow: hidden; text-overflow: ellipsis; font-variant-numeric: tabular-nums; }
      .v small { font-size: 14px; color: ${T.dim}; margin-left: 3px; font-weight: 500; }
      .warn .v { color: ${T.warn}; }
      .warn .l ha-icon { ${T.badgeIcons ? `background: ${T.warn} !important; color: ${T.badgeInk || "#141822"};` : `color: ${T.warn};`} }
      .warn { border-color: rgba(251, 191, 36, 0.45); }
      .crit .v { color: ${T.crit}; }
      .crit .l ha-icon { ${T.badgeIcons ? `background: ${T.crit} !important; color: #ffffff;` : `color: ${T.crit};`} }
      .crit { animation: mc-alert 1.15s ease-in-out infinite; }
      .na .v { color: ${T.faint}; }
      @keyframes mc-alert {
        0%, 44% { background-color: #5c1414; box-shadow: 0 0 0 2px rgba(255,77,94,0.95), 0 0 16px rgba(255,77,94,0.55); }
        56%, 100% { background-color: ${T.tile}; box-shadow: none; } }
    </style><div class="g"></div>`;
    const g = this._root.querySelector(".g");
    this._tiles = this._config.stats.map((s) => {
      const d = document.createElement("div");
      d.className = "s" + (s.nav ? " nav" : "");
      const bg = T.badgeIcons ? ` style="background:${badgeColor(s.icon, s.label, false)}"` : "";
      d.innerHTML = `<div class="l"><ha-icon icon="${s.icon || "mdi:circle-small"}"${bg}></ha-icon><span>${s.label}</span></div><div class="v"></div>`;
      if (s.nav) d.addEventListener("click", () => navigate(s.nav));
      g.appendChild(d);
      return d;
    });
  }
  _update() {
    this._config.stats.forEach((s, i) => {
      const d = this._tiles[i];
      let cls = "s" + (s.nav ? " nav" : "");
      let html;
      if (s.text !== undefined && !s.entity) {
        html = s.text;
      } else {
        const st = this._hass.states[s.entity];
        const raw = st ? st.state : "unavailable";
        if (["unavailable", "unknown", ""].includes(raw)) {
          html = "—"; cls += " na";
        } else {
          const n = parseFloat(raw);
          let shown = raw;
          if (s.scale !== undefined && !isNaN(n)) shown = String(n * s.scale);
          if (s.round !== undefined && !isNaN(n)) shown = (s.scale !== undefined ? n * s.scale : n).toFixed(s.round);
          let suffix = s.suffix;
          if (s.uptime && !isNaN(n)) {
            const h = s.scale !== undefined ? n * s.scale : n;
            [shown, suffix] = h < 48 ? [h.toFixed(1), "h"] : [(h / 24).toFixed(1), "days"];
          }
          if (s.map && s.map[raw] !== undefined) shown = s.map[raw];
          if (s.upper) shown = String(shown).toUpperCase();
          html = shown + (suffix ? `<small>${suffix}</small>` : "");
          if (s.good !== undefined) {
            const goods = [].concat(s.good);
            if (!goods.includes(raw)) cls += " crit";
          } else if (!isNaN(n)) {
            if (s.crit !== undefined && n >= s.crit) cls += " crit";
            else if (s.warn !== undefined && n >= s.warn) cls += " warn";
          }
        }
      }
      if (d._html !== html) { d.querySelector(".v").innerHTML = html; d._html = html; }
      if (d.className !== cls) d.className = cls;
    });
  }
  getCardSize() { return 2; }
}

class OpsFrame extends HTMLElement {
  setConfig(c) { this._config = c; this._built = false; }
  set hass(h) {
    if (this._built) return;
    this._built = true;
    const c = this._config;
    const hairline = c.hairline !== false;
    const root = this.shadowRoot || this.attachShadow({ mode: "open" });
    root.innerHTML = `<style>
      :host { display: block; height: ${c.height ? c.height + "px" : "100%"}; min-height: ${c.min_height || 120}px; }
      .f { height: 100%; box-sizing: border-box; border-radius: ${c.radius ?? R}px; overflow: hidden;
           background: ${c.background || T.panel}; ${c.background ? "" : BD} border: 1px solid ${T.line}; position: relative;
           box-shadow: ${T.shadow}; }
      ${hairline ? `.f::before { content: ""; position: absolute; left: 0; right: 0; top: 0; height: ${T.badgeIcons ? "2px" : "1px"}; background: ${T.hairline}; z-index: 2; pointer-events: none; }` : ""}
      iframe { display: block; width: 100%; height: 100%; border: 0; }
    </style><div class="f"><iframe src="${c.url}"></iframe></div>`;
  }
  getCardSize() { return 4; }
}

class OpsStatus extends HTMLElement {
  setConfig(c) { this._config = c; this._built = false; }
  set hass(h) {
    this._hass = h;
    if (!this._built) this._build();
  }
  _build() {
    this._built = true;
    const root = this.shadowRoot || this.attachShadow({ mode: "open" });
    root.innerHTML = `<style>
      :host { display: block; }
      .row { display: flex; align-items: stretch; gap: 8px; height: 100%; }
      .i { flex: 1 1 auto; min-width: 0; display: flex; align-items: center; justify-content: center; gap: 8px; padding: 7px 13px;
           background: ${T.panel}; ${BD} border: 1px solid ${T.line}; border-radius: ${PR}px; cursor: pointer;
           font: 500 15px/1.2 ${T.ui}; color: ${T.dim}; white-space: nowrap; overflow: hidden;
           box-shadow: ${T.shadow}; position: relative; transition: border-color .15s, background .15s; }
      .i::before { content: ""; position: absolute; left: 0; right: 0; top: 0; height: ${T.badgeIcons ? "2px" : "1px"}; background: ${T.hairline}; opacity: .65; }
      .i:hover { border-color: ${T.tileHoverBorder}; }
      .i ha-icon { ${T.badgeIcons ? badgeCss(26, 16, 6) : `--mdc-icon-size: 19px; color: ${T.accent}; flex: none; opacity: .9;`} }
      .i b { font-family: ${T.display || T.ui}; font-weight: 700; letter-spacing: ${T.badgeIcons ? ".08em" : ".08em"}; text-transform: uppercase;
             font-size: ${T.badgeIcons ? "15.5px" : "12.5px"}; color: ${T.badgeIcons ? T.text : T.dim}; flex: none; }
      .i span { overflow: hidden; text-overflow: ellipsis; color: ${T.badgeIcons ? T.dim : T.text}; opacity: .94; }
      .i.warn { border-color: rgba(251, 191, 36, 0.55); background: rgba(251, 191, 36, 0.14); }
      .i.warn ha-icon { ${T.badgeIcons ? `background: ${T.warn} !important; color: ${T.badgeInk || "#141822"};` : `color: ${T.warn}; opacity: 1;`} }
      .i.warn span { color: ${T.warn}; opacity: 1; font-weight: 650; }
      .i.crit ha-icon { ${T.badgeIcons ? `background: ${T.crit} !important; color: #ffffff;` : `color: ${T.crit}; opacity: 1;`} }
      .i.crit span { color: ${T.crit}; opacity: 1; font-weight: 700; }
      .i.crit { animation: mc-alert 1.15s ease-in-out infinite; }
      .i.go { flex: 0 0 auto; background: ${T.navPillBg}; border-color: ${T.navPillBorder}; padding: 7px 16px;
              ${T.badgeIcons ? `box-shadow: ${T.shadow}, inset 0 -2px 0 ${T.accent};` : ""} }
      .i.go b { color: ${T.badgeIcons ? T.accent : T.text}; }
      .i.go span { color: ${T.accent}; font-weight: 700; opacity: 1; }
      @keyframes mc-alert {
        0%, 44% { background-color: #5c1414; box-shadow: 0 0 0 2px rgba(255,77,94,0.95), 0 0 16px rgba(255,77,94,0.55); }
        56%, 100% { box-shadow: none; } }
    </style><div class="row"></div>`;
    const row = root.querySelector(".row");
    (this._unsubs || []).forEach((u) => u.then((f) => f()).catch(() => {}));
    this._unsubs = [];
    for (const it of this._config.items || []) {
      const d = document.createElement("div");
      d.className = "i" + (it.link ? " go" : "");
      const bg = T.badgeIcons ? ` style="background:${badgeColor(it.icon, it.label, it.link)}"` : "";
      d.innerHTML = `<ha-icon icon="${it.icon || "mdi:circle-small"}"${bg}></ha-icon><b>${it.label || ""}</b><span></span>`;
      if (it.nav) d.addEventListener("click", () => navigate(it.nav));
      row.appendChild(d);
      if (it.text !== undefined && !it.tpl) d.querySelector("span").textContent = it.text;
      if (it.tpl) {
        this._unsubs.push(this._hass.connection.subscribeMessage(
          (m) => {
            if (m && m.result !== undefined) {
              const r = String(m.result).trim();
              const k = r.indexOf("|"), l = k < 0 ? "ok" : r.slice(0, k).trim();
              d.querySelector("span").textContent = k < 0 ? r : r.slice(k + 1).trim();
              d.className = "i" + (it.link ? " go" : "") + (["warn", "crit"].includes(l) ? " " + l : "");
            }
          },
          { type: "render_template", template: it.tpl }));
      }
    }
  }
  disconnectedCallback() {
    (this._unsubs || []).forEach((u) => u.then((f) => f()).catch(() => {}));
    this._unsubs = []; this._built = false;
  }
  connectedCallback() { if (this._hass && !this._built) this._build(); }
  getCardSize() { return 1; }
}

// Unified themed camera card (replaces standalone hud-camera-card.js).
// Auto-discovers camera.* entities (minus exclude) with tabs, NO MOTION / MOTION badge, and tap popup.
class HudCameraCard extends HTMLElement {
  setConfig(config) {
    this._config = Object.assign({ exclude: [], order: [], names: {}, tap: {} }, config || {});
  }
  _cameras() {
    const ex = new Set(this._config.exclude);
    const all = Object.keys(this._hass.states).filter((e) => e.startsWith("camera.") && !ex.has(e));
    const order = this._config.order;
    return all.sort((a, b) => {
      const ia = order.indexOf(a), ib = order.indexOf(b);
      if (ia !== ib) return (ia < 0 ? 999 : ia) - (ib < 0 ? 999 : ib);
      return a.localeCompare(b);
    });
  }
  _label(e) {
    if (this._config.names[e]) return this._config.names[e];
    return (this._hass.states[e]?.attributes?.friendly_name || e.split(".")[1]).toUpperCase();
  }
  set hass(hass) {
    this._hass = hass;
    if (!this._root) this._build();
    const cams = this._cameras();
    const sig = cams.join(",");
    if (sig !== this._sig) {
      this._sig = sig;
      if (!cams.includes(this._sel)) {
        let saved = null;
        try { saved = localStorage.getItem("hud-camera-card.selected"); } catch (_) {}
        this._sel = cams.includes(saved) ? saved : cams[0];
        this._mountCamera();
      }
      this._renderTabs(cams);
    }
    this._renderMotion();
    if (this._inner) this._inner.hass = hass;
  }
  _build() {
    this._root = this.attachShadow({ mode: "open" });
    this._root.innerHTML = `<style>
      :host { display: block; }
      .cam { background: #000; border: 1px solid ${T.line}; border-radius: ${R}px; overflow: hidden;
             position: relative; box-shadow: ${T.shadow}; font-family: ${T.ui}; }
      .cam::before { content: ""; position: absolute; left: 0; right: 0; top: 0; height: ${T.badgeIcons ? "2px" : "1px"}; background: ${T.hairline}; z-index: 2; }
      .bar { display: flex; align-items: center; gap: 8px; padding: 9px 14px; background: ${T.panel}; ${BD}
             border-bottom: 1px solid ${T.lineSubtle}; flex-wrap: wrap; }
      .bar ha-icon { ${T.badgeIcons ? badgeCss(26, 16, 6) + ` background: ${T.badgePink || "#ff8cd4"};` : `--mdc-icon-size: 18px; color: ${T.accent};`} }
      .tabs { display: flex; gap: 6px; flex-wrap: wrap; }
      .tab { font: ${T.badgeIcons ? `700 15px/1 ${T.display || T.ui}` : `600 12px/1 ${T.ui}`};
             letter-spacing: ${T.badgeIcons ? ".10em" : ".14em"}; color: ${T.dim}; background: ${T.tile};
             border: 1px solid ${T.lineSubtle}; border-radius: ${TR}px; padding: 6px 11px; cursor: pointer; }
      .tab.on { color: ${T.badgeIcons ? T.accent : T.accentSoft}; border-color: ${T.tileHoverBorder}; background: ${T.tileHoverBg};
                ${T.badgeIcons ? `box-shadow: inset 0 -2px 0 ${T.accent};` : ""} }
      .motion { margin-left: auto; font: 600 11.5px/1 ${T.mono}; letter-spacing: .12em; color: ${T.faint}; }
      .motion.on { color: ${T.warn}; }
      .live { font: 700 11.5px/1 ${T.mono}; letter-spacing: .14em; color: ${T.crit}; }
      .view { position: relative; aspect-ratio: 16 / 9; background: #000; cursor: pointer; }
      .view > * { position: absolute; inset: 0; }
      .empty { color: ${T.faint}; display: flex; align-items: center; justify-content: center; font-size: 13px; }
    </style>
    <div class="cam">
      <div class="bar"><ha-icon icon="mdi:cctv"></ha-icon><span class="tabs"></span>
        <span class="motion"></span><span class="live">● LIVE</span></div>
      <div class="view"></div>
    </div>`;
    this._tabs = this._root.querySelector(".tabs");
    this._view = this._root.querySelector(".view");
    this._motion = this._root.querySelector(".motion");
  }
  _renderTabs(cams) {
    this._tabs.innerHTML = "";
    for (const e of cams) {
      const b = document.createElement("button");
      b.className = "tab" + (e === this._sel ? " on" : "");
      b.textContent = this._label(e);
      b.addEventListener("click", (ev) => {
        ev.stopPropagation();
        if (e === this._sel) return;
        this._sel = e;
        try { localStorage.setItem("hud-camera-card.selected", e); } catch (_) {}
        this._renderTabs(this._cameras());
        this._mountCamera();
        this._renderMotion();
      });
      this._tabs.appendChild(b);
    }
  }
  _motionEntity() {
    if (!this._sel) return null;
    const base = this._sel.split(".")[1];
    return [`binary_sensor.${base}_motion`, `binary_sensor.${base.replace(/_live$/, "_camera")}_motion`]
      .find((c) => this._hass.states[c]) || null;
  }
  _renderMotion() {
    const m = this._motionEntity();
    if (!m) { this._motion.textContent = ""; return; }
    const on = this._hass.states[m].state === "on";
    this._motion.className = "motion" + (on ? " on" : "");
    this._motion.textContent = on ? "MOTION" : "NO MOTION";
  }
  async _mountCamera() {
    const sel = this._sel;
    this._view.innerHTML = "";
    this._inner = null;
    if (!sel) { this._view.innerHTML = '<div class="empty">NO CAMERAS</div>'; return; }
    const helpers = await helpersP;
    if (sel !== this._sel) return;
    const el = helpers.createCardElement({
      type: "picture-entity", entity: sel, camera_view: "live",
      show_name: false, show_state: false,
      tap_action: this._config.tap[sel]
        ? { action: "navigate", navigation_path: this._config.tap[sel] }
        : { action: "more-info" },
    });
    el.hass = this._hass;
    this._inner = el;
    this._view.appendChild(el);
  }
  getCardSize() { return 6; }
}

// Interactive PACKAGES card with one-click arrived/dismiss button (publishes retained MQTT).
class OpsPackages extends HTMLElement {
  setConfig(c) {
    this._config = Object.assign({ entity: "sensor.packages", opener: "http://127.0.0.1:8799/open?u=" }, c || {});
  }
  set hass(h) {
    this._hass = h;
    if (!this._root) this._build();
    this._render();
  }
  _build() {
    this._root = this.attachShadow({ mode: "open" });
    this._root.innerHTML = `<style>
      :host { display: block; height: 100%; }
      .card { position: relative; font-family: ${T.ui}; font-size: 15px; border-radius: ${R}px;
              height: 100%; max-height: 248px; overflow-y: auto; scrollbar-width: thin; scrollbar-color: ${T.line} transparent;
              background: ${T.panel}; ${BD} border: 1px solid ${T.line}; box-shadow: ${T.shadow};
              padding: 13px 15px; box-sizing: border-box; color: ${T.text}; }
      .card::before { content: ""; position: absolute; left: 0; right: 0; top: 0; height: ${T.badgeIcons ? "2px" : "1px"}; background: ${T.hairline}; }
      .hdr { display: flex; align-items: center; gap: 9px; margin-bottom: 10px;
             font: ${T.badgeIcons ? `700 17px/1 ${T.display || T.ui}` : `600 13px/1 ${T.ui}`};
             letter-spacing: ${T.badgeIcons ? ".10em" : ".14em"}; color: ${T.badgeIcons ? T.text : T.dim}; }
      .hdr .ico { ${T.badgeIcons ? badgeCss(26, 16, 6) + ` background: ${T.badgeAqua || "#8ce6ff"};` : `--mdc-icon-size: 18px; color: ${T.accent};`} }
      .hdr .cnt { color: ${T.text}; font-weight: 800; }
      .hdr .sub { color: ${T.dim}; font-weight: 600; }
      .hdr .stale { color: ${T.crit}; font-size: 12px; letter-spacing: .06em; margin-left: auto; }
      .list { display: flex; flex-direction: column; gap: 8px; }
      .row { display: flex; align-items: center; gap: 10px; min-width: 0; }
      .row .badge { ${T.badgeIcons ? badgeCss(24, 14, 5) : `--mdc-icon-size: 18px; flex: none;`} }
      .info { flex: 1 1 auto; min-width: 0; line-height: 1.3; }
      .title { display: block; font-size: 15.5px; font-weight: 650; color: ${T.text}; text-decoration: none;
               white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      a.title:hover { color: ${T.accent}; }
      .meta { display: flex; align-items: center; gap: 5px; flex-wrap: wrap; margin-top: 2px;
              font-size: 12.5px; letter-spacing: .04em; color: ${T.dim}; }
      .meta .st { font-weight: 700; }
      .meta .store { color: ${T.faint}; }
      .meta .mail { color: ${T.dim}; text-decoration: none; display: inline-flex; align-items: center; }
      .meta .mail:hover { color: ${T.accent}; }
      .meta .mail ha-icon { --mdc-icon-size: 15px; }
      .done { flex: none; width: 30px; height: 30px; border-radius: ${TR}px; border: 1px solid ${T.line};
              background: ${T.tile}; color: ${T.dim}; cursor: pointer; display: inline-flex;
              align-items: center; justify-content: center; padding: 0;
              transition: background .15s, border-color .15s, color .15s; }
      .done ha-icon { --mdc-icon-size: 17px; }
      .done:hover { background: rgba(94, 240, 184, 0.20); border-color: ${T.ok}; color: ${T.ok}; }
      .empty, .more { font-size: 13.5px; color: ${T.faint}; letter-spacing: .06em; }
      .err { font-size: 14px; color: ${T.warn}; }
    </style>
    <div class="card"><div class="hdr"></div><div class="list"></div></div>`;
    this._hdr = this._root.querySelector(".hdr");
    this._list = this._root.querySelector(".list");
  }
  _dismiss(pkg) {
    const st = this._hass.states[this._config.entity];
    if (!st) return;
    const attr = st.attributes || {};
    const pkgs = Array.isArray(attr.packages) ? attr.packages : [];
    const mailId = (pkg.mail || "").split("/").pop() || "";
    const keys = [pkg.order, pkg.tracking, mailId].filter((k) => k && String(k).trim());
    if (!keys.length) return;
    const oldDismissed = Array.isArray(attr.dismissed) ? attr.dismissed : [];
    const merged = Array.from(new Set([...oldDismissed, ...keys])).slice(-50);
    const remaining = pkgs.filter((p) => {
      const pMail = (p.mail || "").split("/").pop() || "";
      const pKeys = [p.order, p.tracking, pMail].filter(Boolean);
      return !pKeys.some((k) => keys.includes(k));
    });
    const nextState = {
      updated: attr.updated || new Date().toISOString(),
      error: attr.error || "",
      packages: remaining,
      active: remaining.filter((p) => p.status !== "delivered").length,
      dismissed: merged,
    };
    this._hass.callService("mqtt", "publish", {
      topic: "packages/dismissed",
      payload: JSON.stringify(merged),
      retain: true,
    });
    this._hass.callService("mqtt", "publish", {
      topic: "packages/state",
      payload: JSON.stringify(nextState),
      retain: true,
    });
  }
  _render() {
    const st = this._hass.states[this._config.entity];
    const attr = st ? (st.attributes || {}) : {};
    const pkgs = Array.isArray(attr.packages) ? attr.packages : [];
    const err = attr.error || "";
    const sig = JSON.stringify([st?.state, attr.updated, err, pkgs]);
    if (sig === this._sig) return;
    this._sig = sig;

    const up = attr.updated ? Date.parse(attr.updated) : NaN;
    const ageMin = isNaN(up) ? 9999 : Math.floor((Date.now() - up) / 60000);
    const stale = ageMin > 60 ? `<span class="stale">· STALE ${Math.round(ageMin / 60)}H</span>` : "";
    this._hdr.innerHTML = `<ha-icon class="ico" icon="mdi:package-variant"></ha-icon>
      <span>PACKAGES</span><span>·</span><span class="cnt">${st ? st.state : "0"}</span>
      <span class="sub">ON THE WAY</span>${stale}`;

    this._list.innerHTML = "";
    if (err) {
      const d = document.createElement("div"); d.className = "err"; d.textContent = err;
      this._list.appendChild(d); return;
    }
    if (!pkgs.length) {
      const d = document.createElement("div"); d.className = "empty"; d.textContent = "NOTHING ON THE WAY";
      this._list.appendChild(d); return;
    }
    const COL = {
      out_for_delivery: T.warn, in_transit: T.secondary || T.accent,
      shipped: T.dim, ordered: T.text, delivered: T.ok,
    };
    const BG = {
      out_for_delivery: T.badgeGold || "#ffe07d", in_transit: T.badgeAqua || "#8ce6ff",
      shipped: T.badgeWhite || "#f3f7fc", ordered: T.badgeWhite || "#f3f7fc", delivered: T.badgeMint || "#7cf0c2",
    };
    const LBL = {
      out_for_delivery: "OUT FOR DELIVERY", in_transit: "IN TRANSIT",
      shipped: "SHIPPED", ordered: "ORDERED", delivered: "DELIVERED",
    };
    const ICO = {
      out_for_delivery: "mdi:truck-fast", in_transit: "mdi:truck-delivery-outline",
      shipped: "mdi:package-variant-closed", ordered: "mdi:cart-check", delivered: "mdi:package-variant-closed-check",
    };
    const openUrl = (u) => `${this._config.opener}${encodeURIComponent(u)}`;

    for (const x of pkgs.slice(0, 6)) {
      const row = document.createElement("div");
      row.className = "row";
      const stName = (x.store || "").replace(/\.(com|net|org)$/i, "");
      const go = x.link || x.mail;
      const ico = document.createElement("ha-icon");
      ico.className = "badge";
      ico.setAttribute("icon", ICO[x.status] || "mdi:package-variant-closed");
      if (T.badgeIcons) ico.style.background = BG[x.status] || T.badgeWhite || "#f3f7fc";
      else ico.style.color = COL[x.status] || T.dim;
      row.appendChild(ico);

      const info = document.createElement("div");
      info.className = "info";
      const titleEl = document.createElement(go ? "a" : "span");
      titleEl.className = "title";
      titleEl.textContent = (x.item || stName || "Package").slice(0, 38);
      if (go) { titleEl.href = openUrl(go); titleEl.target = "_blank"; }
      info.appendChild(titleEl);

      const meta = document.createElement("div");
      meta.className = "meta";
      const stSpan = document.createElement("span");
      stSpan.className = "st";
      stSpan.style.color = COL[x.status] || T.dim;
      stSpan.textContent = LBL[x.status] || String(x.status || "").toUpperCase();
      meta.appendChild(stSpan);
      if (x.item && stName) {
        const s = document.createElement("span");
        s.className = "store";
        s.textContent = `· ${stName.slice(0, 26).toUpperCase()}`;
        meta.appendChild(s);
      }
      if (x.eta) {
        const e = document.createElement("span");
        e.textContent = `· ETA ${String(x.eta).toUpperCase()}`;
        meta.appendChild(e);
      }
      if (x.link && x.mail) {
        const m = document.createElement("a");
        m.className = "mail";
        m.href = openUrl(x.mail);
        m.target = "_blank";
        m.title = "Open email";
        m.innerHTML = `<ha-icon icon="mdi:email-outline"></ha-icon>`;
        meta.appendChild(m);
      }
      info.appendChild(meta);
      row.appendChild(info);

      const btn = document.createElement("button");
      btn.className = "done";
      btn.type = "button";
      btn.title = "Arrived — remove from list";
      btn.innerHTML = `<ha-icon icon="mdi:check"></ha-icon>`;
      btn.addEventListener("click", (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        this._dismiss(x);
      });
      row.appendChild(btn);
      this._list.appendChild(row);
    }
    if (pkgs.length > 6) {
      const m = document.createElement("div");
      m.className = "more";
      m.textContent = `+${pkgs.length - 6} MORE`;
      this._list.appendChild(m);
    }
  }
  getCardSize() { return 4; }
}

// Adaptive bottom strip under the Home slideshow: Packages + Messages side-by-side when packages exist,
// Messages expands full-width when no active packages are on the way.
class OpsBottomStrip extends OpsContainer {
  _build() {
    this._built = true;
    const gap = this._config.gap ?? 12;
    if (!this.shadowRoot) this.attachShadow({ mode: "open" });
    this.shadowRoot.innerHTML = `<style>
      :host { display: block; width: 100%; }
      .grid { display: grid; gap: ${gap}px; grid-template-columns: minmax(0, 1fr); align-items: stretch; }
      .grid.split { grid-template-columns: minmax(0, 0.92fr) minmax(0, 1.18fr); }
      .slot { min-width: 0; min-height: 0; display: flex; flex-direction: column; }
      .slot > * { flex: 1 1 auto; min-height: 0; }
      .slot.hidden { display: none; }
    </style><div class="grid"><div class="slot pkg hidden"></div><div class="slot msg"></div></div>`;
    this._grid = this.shadowRoot.querySelector(".grid");
    this._pkgSlot = this.shadowRoot.querySelector(".slot.pkg");
    this._msgSlot = this.shadowRoot.querySelector(".slot.msg");
    this._els = [];
    (async () => {
      if (this._config.packages_card) {
        const el = await this._make(this._config.packages_card);
        this._els.push(el);
        this._pkgSlot.appendChild(el);
      }
      if (this._config.messages_card) {
        const el = await this._make(this._config.messages_card);
        this._els.push(el);
        this._msgSlot.appendChild(el);
      }
      this._syncLayout();
    })();
  }
  set hass(h) {
    super.hass = h;
    this._syncLayout();
  }
  _syncLayout() {
    if (!this._grid || !this._hass) return;
    const ent = this._config.packages_entity || "sensor.packages";
    const st = this._hass.states[ent];
    const attr = st ? (st.attributes || {}) : {};
    const pkgs = Array.isArray(attr.packages) ? attr.packages : [];
    const showPkg = pkgs.length > 0 || Boolean(attr.error);
    this._pkgSlot.classList.toggle("hidden", !showPkg);
    this._grid.classList.toggle("split", showPkg);
  }
}

// Shared live store for Google Messages bridge (one SSE stream shared by Home tile + #messages popup).
function getMcMsgStore(api, opener) {
  const base = (api || "http://192.168.1.100:8795").replace(/\/+$/, "");
  if (window.__mcMsgStore && window.__mcMsgStore.base === base) return window.__mcMsgStore;
  const listeners = new Set();
  const store = {
    base,
    opener: opener || "http://127.0.0.1:8799/open?u=",
    status: { state: "connecting", message: "Connecting to Messages bridge...", unread_count: 0, total_convs: 0, hidden_count: 0 },
    conversations: [],
    allConversations: [],
    contacts: null,
    selectedConvId: null,
    openNewMode: false,
    reachable: true,
    _es: null,
    _pollTimer: null,
    _fetchInFlight: false,
    subscribe(fn) {
      listeners.add(fn);
      this._ensureStarted();
      return () => listeners.delete(fn);
    },
    _emit(evt) {
      listeners.forEach((fn) => { try { fn(evt); } catch (e) {} });
    },
    pairUrl() {
      return `${this.opener}${encodeURIComponent(this.base + "/pair")}`;
    },
    connectUrl() {
      return "http://127.0.0.1:8799/pair-gmessages";
    },
    msgOpenBase() {
      return "http://127.0.0.1:8799/open-msg?u=";
    },
    openInBrave(url) {
      window.open(`${this.opener}${encodeURIComponent(url)}`, "_blank", "popup,width=240,height=120");
    },
    openPopup(convId, newMode = false) {
      this.selectedConvId = convId || this.conversations[0]?.id || this.selectedConvId || null;
      this.openNewMode = Boolean(newMode);
      if (location.hash === "#messages") {
        window.dispatchEvent(new CustomEvent("mc-messages-open", {
          detail: { convId: this.selectedConvId, newMode: this.openNewMode },
        }));
      } else {
        navigate("#messages");
      }
    },
    _ensureStarted() {
      if (!this._pollTimer) {
        this.refresh(false);
        this._pollTimer = setInterval(() => this.refresh(false), 60000);
      }
      if (!this._es) this._connectSSE();
    },
    _connectSSE() {
      try {
        const es = new EventSource(`${this.base}/api/events`);
        this._es = es;
        this._sseMsgTimers = this._sseMsgTimers || {};
        es.onmessage = (ev) => {
          const msg = String(ev.data || "");
          if (msg === "connected") return;
          if (msg.startsWith("message:")) {
            const cid = msg.slice(8);
            clearTimeout(this._sseMsgTimers[cid]);
            this._sseMsgTimers[cid] = setTimeout(() => {
              this.refresh(false).then(() => this._emit({ type: "message", convId: cid }));
            }, 250);
          } else {
            clearTimeout(this._sseGenTimer);
            this._sseGenTimer = setTimeout(() => this.refresh(false), 200);
          }
        };
        es.onerror = () => {
          try { es.close(); } catch (e) {}
          this._es = null;
          setTimeout(() => { if (listeners.size > 0 && !this._es) this._connectSSE(); }, 6000);
        };
      } catch (e) {}
    },
    async refresh(forceServer = false) {
      if (this._fetchInFlight && !forceServer) return;
      this._fetchInFlight = true;
      try {
        const q = forceServer ? "?include_hidden=1&refresh=1" : "?include_hidden=1";
        const r = await fetch(`${this.base}/api/conversations${q}`, { cache: "no-store" });
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        const d = await r.json();
        this.reachable = true;
        const nextStatus = d.status || this.status;
        const nextAll = Array.isArray(d.conversations) ? d.conversations : [];
        const sig = JSON.stringify([
          nextStatus.state, nextStatus.message, nextStatus.phone_online, nextStatus.paused,
          nextStatus.unread_count, nextStatus.hidden_count,
          nextAll.map((c) => [c.id, c.name, c.unread, c.hidden, c.snippet, c.from_me, c.timestamp_ms]),
        ]);
        this.status = nextStatus;
        this.allConversations = nextAll;
        this.conversations = nextAll.filter((c) => !c.hidden);
        if (sig !== this._lastPayloadSig || forceServer) {
          this._lastPayloadSig = sig;
          this._emit({ type: "update" });
        }
      } catch (e) {
        this.reachable = false;
        this.status = Object.assign({}, this.status, {
          state: "offline",
          message: "Messages bridge unreachable on HomeServer",
        });
        if (this._lastPayloadSig !== "offline") {
          this._lastPayloadSig = "offline";
          this._emit({ type: "update" });
        }
      } finally {
        this._fetchInFlight = false;
      }
    },
    async getMessages(convId, refresh = false) {
      const r = await fetch(`${this.base}/api/conversations/${encodeURIComponent(convId)}/messages?count=50${refresh ? "&refresh=1" : ""}`, { cache: "no-store" });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || `HTTP ${r.status}`);
      return Array.isArray(d.messages) ? d.messages : [];
    },
    async sendText(convId, text) {
      const r = await fetch(`${this.base}/api/conversations/${encodeURIComponent(convId)}/send`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text }),
      });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || `HTTP ${r.status}`);
      this.refresh(false);
      return d.message;
    },
    async sendMedia(convId, file, text = "") {
      const fd = new FormData();
      fd.append("file", file, file.name || "attachment");
      if (file.type) fd.append("mime", file.type);
      if (text) fd.append("text", text);
      const r = await fetch(`${this.base}/api/conversations/${encodeURIComponent(convId)}/send-media`, {
        method: "POST",
        body: fd,
      });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || `HTTP ${r.status}`);
      this.refresh(false);
      return d.message;
    },
    async markRead(convId) {
      try {
        await fetch(`${this.base}/api/conversations/${encodeURIComponent(convId)}/read`, { method: "POST" });
        this.refresh(false);
      } catch (e) {}
    },
    async pause(manual = true) {
      try {
        await fetch(`${this.base}/api/pause?manual=${manual ? "1" : "0"}`, { method: "POST" });
        await this.refresh(false);
      } catch (e) {}
    },
    async resume() {
      try {
        await fetch(`${this.base}/api/resume`, { method: "POST" });
        await this.refresh(false);
      } catch (e) {}
    },
    async setHidden(convId, hidden) {
      try {
        await fetch(`${this.base}/api/conversations/${encodeURIComponent(convId)}/hide`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ hidden }),
        });
        await this.refresh(false);
      } catch (e) {}
    },
    async startConversation(phone, text) {
      const r = await fetch(`${this.base}/api/conversations/new`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phone, text }),
      });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || `HTTP ${r.status}`);
      await this.refresh(false);
      return d.conversation;
    },
    async getContacts() {
      if (Array.isArray(this.contacts) && this.contacts.length > 0) return this.contacts;
      const r = await fetch(`${this.base}/api/contacts`, { cache: "no-store" });
      const d = await r.json();
      this.contacts = Array.isArray(d.contacts) ? d.contacts : [];
      return this.contacts;
    },
  };
  window.__mcMsgStore = store;
  return store;
}

function fmtMsgTime(ms) {
  if (!ms) return "";
  const d = new Date(ms);
  const now = new Date();
  const diff = (now - d) / 1000;
  if (diff < 60) return "now";
  if (diff < 3600) return `${Math.floor(diff / 60)}m`;
  const sameDay = d.toDateString() === now.toDateString();
  if (sameDay) return d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  const yest = new Date(now); yest.setDate(now.getDate() - 1);
  if (d.toDateString() === yest.toDateString()) return "Yest";
  if (diff < 6 * 86400) return d.toLocaleDateString([], { weekday: "short" });
  return d.toLocaleDateString([], { month: "short", day: "numeric" });
}

function fmtMsgClock(ms) {
  if (!ms) return "";
  return new Date(ms).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
}

function fmtDayHeader(ms) {
  const d = new Date(ms);
  const now = new Date();
  if (d.toDateString() === now.toDateString()) return "Today";
  const yest = new Date(now); yest.setDate(now.getDate() - 1);
  if (d.toDateString() === yest.toDateString()) return "Yesterday";
  return d.toLocaleDateString([], { weekday: "short", month: "short", day: "numeric" });
}

function linkifyText(el, text, opener) {
  el.textContent = "";
  const re = /(https?:\/\/[^\s<>]+)/gi;
  let last = 0, m;
  while ((m = re.exec(text)) !== null) {
    if (m.index > last) el.appendChild(document.createTextNode(text.slice(last, m.index)));
    const a = document.createElement("a");
    a.href = `${opener}${encodeURIComponent(m[1])}`;
    a.target = "_blank";
    a.textContent = m[1];
    a.className = "mlink";
    el.appendChild(a);
    last = re.lastIndex;
  }
  if (last < text.length) el.appendChild(document.createTextNode(text.slice(last)));
}

// Home view MESSAGES tile (matches OpsPackages styling, big text, silent unread highlight, quick hide).
class OpsMessages extends HTMLElement {
  setConfig(c) {
    this._config = Object.assign({
      api: "http://192.168.1.100:8795",
      opener: "http://127.0.0.1:8799/open?u=",
      max_rows: 5,
    }, c || {});
  }
  set hass(h) {
    this._hass = h;
    if (!this._root) this._build();
  }
  connectedCallback() {
    if (this._config && !this._root) this._build();
    if (this._store && !this._unsub) {
      this._unsub = this._store.subscribe(() => this._render());
      this._render();
    }
  }
  disconnectedCallback() {
    if (this._unsub) { this._unsub(); this._unsub = null; }
  }
  _build() {
    this._store = getMcMsgStore(this._config.api, this._config.opener);
    this._root = this.shadowRoot || this.attachShadow({ mode: "open" });
    this._root.innerHTML = `<style>
      :host { display: block; height: 100%; }
      .card { position: relative; font-family: ${T.ui}; font-size: 15px; border-radius: ${R}px;
              height: 100%; max-height: 248px; display: flex; flex-direction: column;
              background: ${T.panel}; ${BD} border: 1px solid ${T.line}; box-shadow: ${T.shadow};
              padding: 13px 15px; box-sizing: border-box; color: ${T.text}; overflow: hidden; }
      .card::before { content: ""; position: absolute; left: 0; right: 0; top: 0; height: ${T.badgeIcons ? "2px" : "1px"}; background: ${T.hairline}; }
      .hdr { display: flex; align-items: center; gap: 9px; margin-bottom: 9px; flex: none;
             font: ${T.badgeIcons ? `700 17px/1 ${T.display || T.ui}` : `600 13px/1 ${T.ui}`};
             letter-spacing: ${T.badgeIcons ? ".10em" : ".14em"}; color: ${T.badgeIcons ? T.text : T.dim}; }
      .hdr-title { display: flex; align-items: center; gap: 9px; cursor: pointer; min-width: 0; }
      .hdr .ico { ${T.badgeIcons ? badgeCss(26, 16, 6) + ` background: ${T.badgeMint || "#7cf0c2"};` : `--mdc-icon-size: 18px; color: ${T.accent};`} }
      .pill { font-family: ${T.ui}; font-size: 12.5px; font-weight: 700; letter-spacing: .04em;
              padding: 3px 9px; border-radius: 999px; white-space: nowrap; }
      .pill.unread { background: ${T.pillBg}; border: 1px solid ${T.pillBorder}; color: ${T.pillText}; }
      .pill.ok { background: rgba(94, 240, 184, 0.14); border: 1px solid rgba(94, 240, 184, 0.36); color: ${T.ok}; }
      .pill.warn { background: rgba(251, 191, 36, 0.16); border: 1px solid rgba(251, 191, 36, 0.50); color: ${T.warn}; }
      .hdr-actions { margin-left: auto; display: flex; align-items: center; gap: 6px; flex: none; }
      .hbtn { height: 28px; padding: 0 10px; border-radius: ${TR}px; border: 1px solid ${T.line};
              background: ${T.tile}; color: ${T.dim}; cursor: pointer; font: 600 13px/1 ${T.ui};
              display: inline-flex; align-items: center; gap: 4px; transition: background .15s, border-color .15s, color .15s; }
      .hbtn:hover { background: ${T.tileHoverBg}; border-color: ${T.tileHoverBorder}; color: ${T.text}; }
      .hbtn ha-icon { --mdc-icon-size: 16px; }
      .list { flex: 1 1 auto; min-height: 0; overflow-y: auto; display: flex; flex-direction: column; gap: 7px;
              scrollbar-width: thin; scrollbar-color: ${T.line} transparent; }
      .row { display: flex; align-items: center; gap: 10px; padding: 7px 10px; border-radius: ${TR}px;
             background: ${T.tile}; border: 1px solid ${T.lineSubtle}; cursor: pointer; min-width: 0;
             transition: background .15s, border-color .15s; }
      .row:hover { background: ${T.tileHoverBg}; border-color: ${T.tileHoverBorder}; }
      .row.unread { background: rgba(${T.accentRgb || "255, 110, 199"}, 0.14); border-color: rgba(${T.accentRgb || "255, 110, 199"}, 0.48); }
      .dot { width: 9px; height: 9px; border-radius: 50%; flex: none; background: transparent; }
      .row.unread .dot { background: ${T.accent}; box-shadow: 0 0 8px ${T.accent}; }
      .info { flex: 1 1 auto; min-width: 0; }
      .top { display: flex; align-items: baseline; gap: 8px; min-width: 0; }
      .name { font-size: 16px; font-weight: 650; color: ${T.text}; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      .row.unread .name { font-weight: 800; color: #ffffff; }
      .tag { font-size: 10.5px; font-weight: 700; letter-spacing: .06em; padding: 1px 5px; border-radius: 4px;
             background: ${T.tagBg}; border: 1px solid ${T.tagBorder}; color: ${T.tagText}; flex: none; }
      .tm { margin-left: auto; font: 500 13px/1 ${T.mono}; color: ${T.faint}; flex: none; }
      .row.unread .tm { color: ${T.accentSoft || T.accent}; font-weight: 700; }
      .snip { margin-top: 2px; font-size: 14.5px; color: ${T.dim}; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      .row.unread .snip { color: ${T.text}; font-weight: 500; }
      .hide-btn { flex: none; width: 28px; height: 28px; border-radius: ${TR}px; border: 1px solid transparent;
                  background: transparent; color: ${T.faint}; cursor: pointer; display: inline-flex;
                  align-items: center; justify-content: center; opacity: 0.55; padding: 0; }
      .row:hover .hide-btn { opacity: 1; }
      .hide-btn:hover { background: rgba(255, 255, 255, 0.10); border-color: ${T.line}; color: ${T.text}; }
      .hide-btn ha-icon { --mdc-icon-size: 16px; }
      .cta { flex: 1 1 auto; display: flex; flex-direction: column; align-items: flex-start; justify-content: center; gap: 10px;
             padding: 10px 12px; border-radius: ${TR}px; background: rgba(251, 191, 36, 0.10); border: 1px solid rgba(251, 191, 36, 0.36); }
      .cta-msg { font-size: 15.5px; color: ${T.text}; line-height: 1.4; }
      .cta-btn { display: inline-flex; align-items: center; gap: 7px; padding: 9px 16px; border-radius: ${TR}px;
                 background: ${T.badgeMint || "#7cf0c2"}; color: #0c141c; font: 700 15px/1 ${T.ui};
                 text-decoration: none; border: none; cursor: pointer; }
      .cta-btn:hover { filter: brightness(1.08); }
      .empty { font-size: 15px; color: ${T.dim}; padding: 12px 4px; }
    </style>
    <div class="card"><div class="hdr"></div><div class="list"></div></div>`;
    this._hdr = this._root.querySelector(".hdr");
    this._list = this._root.querySelector(".list");
    this._unsub = this._store.subscribe(() => this._render());
    this._render();
  }
  _render() {
    if (!this._hdr) return;
    const st = this._store.status || {};
    const convs = this._store.conversations || [];
    const shown = convs.slice(0, this._config.max_rows || 5);
    const sig = JSON.stringify([
      st.state, st.message, st.phone_online, st.unread_count,
      shown.map((c) => [c.id, c.name, c.unread, c.snippet, c.from_me, fmtMsgTime(c.timestamp_ms)]),
    ]);
    if (sig === this._sig) return;
    this._sig = sig;
    const needPair = st.state === "unpaired" || st.state === "reauth_needed";

    let pill = "";
    if (st.state === "offline") {
      pill = `<span class="pill warn">BRIDGE OFFLINE</span>`;
    } else if (needPair) {
      pill = `<span class="pill warn">${st.state === "reauth_needed" ? "RECONNECT NEEDED" : "NOT PAIRED"}</span>`;
    } else if (st.state === "paused") {
      pill = `<span class="pill warn">PAUSED · PHONE ALERTS</span>`;
    } else if (st.state === "disconnected" || st.state === "connecting") {
      pill = `<span class="pill warn">CONNECTING…</span>`;
    } else if (!st.phone_online) {
      pill = `<span class="pill warn">PHONE OFFLINE</span>`;
    } else if (st.unread_count > 0) {
      pill = `<span class="pill unread">${st.unread_count} UNREAD</span>`;
    } else {
      pill = `<span class="pill ok">LIVE</span>`;
    }

    const isPaused = st.state === "paused";
    const isLive = st.state === "connected" || st.state === "connecting" || st.state === "disconnected";
    this._hdr.innerHTML = `
      <div class="hdr-title">
        <ha-icon class="ico" icon="mdi:message-text"></ha-icon>
        <span>MESSAGES</span>
        ${pill}
      </div>
      <div class="hdr-actions">
        ${isPaused ? `<button class="hbtn resume" title="Reconnect to Google Messages"><ha-icon icon="mdi:play"></ha-icon>Resume</button>` : ""}
        ${isLive ? `<button class="hbtn pause" title="Pause sync so phone alerts stay active"><ha-icon icon="mdi:pause"></ha-icon></button>` : ""}
        ${isLive ? `<button class="hbtn new" title="New text"><ha-icon icon="mdi:plus"></ha-icon>New</button>` : ""}
        <button class="hbtn open" title="Open all messages">Open ›</button>
      </div>`;
    this._hdr.querySelector(".hdr-title").addEventListener("click", () => this._store.openPopup(null, false));
    this._hdr.querySelector(".open").addEventListener("click", () => this._store.openPopup(null, false));
    const newBtn = this._hdr.querySelector(".new");
    if (newBtn) newBtn.addEventListener("click", (e) => { e.stopPropagation(); this._store.openPopup(null, true); });
    const pauseBtn = this._hdr.querySelector(".pause");
    if (pauseBtn) pauseBtn.addEventListener("click", (e) => { e.stopPropagation(); this._store.pause(true); });
    const resumeBtn = this._hdr.querySelector(".resume");
    if (resumeBtn) resumeBtn.addEventListener("click", (e) => { e.stopPropagation(); this._store.resume(); });

    this._list.innerHTML = "";
    if (needPair) {
      const box = document.createElement("div");
      box.className = "cta";
      const lbl = st.state === "reauth_needed" ? "Reconnect Messages" : "Connect Messages";
      box.innerHTML = `<div class="cta-msg">${st.message || "Pair your Android phone to view and reply to texts here."}</div>
        <a class="cta-btn" href="${this._store.connectUrl()}" target="_blank">
          <ha-icon icon="mdi:cellphone-link" style="--mdc-icon-size:18px"></ha-icon>${lbl}
        </a>`;
      this._list.appendChild(box);
      return;
    }
    if (st.state === "offline") {
      const d = document.createElement("div");
      d.className = "empty";
      d.textContent = "Messages bridge on HomeServer isn't responding.";
      this._list.appendChild(d);
      return;
    }
    if (!convs.length) {
      const d = document.createElement("div");
      d.className = "empty";
      d.textContent = st.state === "paused"
        ? "Paused so your phone alerts ring normally. Click Resume to sync."
        : (st.state === "connecting" ? "Syncing conversations from your phone…" : "No recent conversations yet.");
      this._list.appendChild(d);
      return;
    }

    for (const c of convs.slice(0, this._config.max_rows || 5)) {
      const row = document.createElement("div");
      row.className = "row" + (c.unread ? " unread" : "");
      const snipPrefix = c.from_me ? "You: " : (c.is_group && c.sender_name ? `${c.sender_name}: ` : "");
      const snip = (snipPrefix + (c.snippet || "")).trim() || "(no text)";
      row.innerHTML = `
        <div class="dot"></div>
        <div class="info">
          <div class="top">
            <span class="name"></span>
            ${c.is_group ? `<span class="tag">GRP</span>` : ""}
            <span class="tm">${fmtMsgTime(c.timestamp_ms)}</span>
          </div>
          <div class="snip"></div>
        </div>
        <button class="hide-btn" type="button" title="Hide thread from Home"><ha-icon icon="mdi:eye-off-outline"></ha-icon></button>`;
      row.querySelector(".name").textContent = c.name || c.phone || "Unknown";
      row.querySelector(".snip").textContent = snip;
      row.addEventListener("click", () => this._store.openPopup(c.id, false));
      row.querySelector(".hide-btn").addEventListener("click", (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        this._store.setHidden(c.id, true);
      });
      this._list.appendChild(row);
    }
  }
  getCardSize() { return 4; }
}

// Large two-pane #messages popup: persistent DOM (reply composer never torn down), signature-diffed updates, zero flicker.
class OpsMessagesPopup extends HTMLElement {
  setConfig(c) {
    this._config = Object.assign({
      api: "http://192.168.1.100:8795",
      opener: "http://127.0.0.1:8799/open?u=",
    }, c || {});
  }
  set hass(h) {
    this._hass = h;
    if (!this._root) this._build();
  }
  connectedCallback() {
    if (this._config && !this._root) this._build();
    this._onOpenEv = (e) => {
      const det = e.detail || {};
      if (det.convId) this._store.selectedConvId = det.convId;
      this._store.openNewMode = Boolean(det.newMode);
      if (this._root) this._syncFromStoreOpen();
    };
    this._onHash = () => {
      if (this._root && this._isOpen()) this._syncFromStoreOpen();
    };
    this._onWinPaste = (ev) => {
      if (!this._root || !this._isOpen() || this._newMode) return;
      const conv = this._activeConv();
      if (!conv || conv.read_only) return;
      const path = ev.composedPath ? ev.composedPath() : [];
      if (path.includes(this._replyBox) || path.includes(this._newSearch)) return;
      this._handlePaste(ev, false);
    };
    this._onWinKeydown = (ev) => {
      if (ev.key === "Escape" && this._lb && !this._lb.classList.contains("hidden")) {
        ev.preventDefault();
        ev.stopPropagation();
        this._lb.classList.add("hidden");
      }
    };
    window.addEventListener("mc-messages-open", this._onOpenEv);
    window.addEventListener("hashchange", this._onHash);
    window.addEventListener("location-changed", this._onHash);
    window.addEventListener("paste", this._onWinPaste);
    window.addEventListener("keydown", this._onWinKeydown, true);
    if (this._store && !this._unsub) {
      this._unsub = this._store.subscribe((ev) => this._onStoreEvent(ev));
    }
    if (this._root && this._isOpen()) this._syncFromStoreOpen();
    if (!this._idleTimer) {
      this._idleTimer = setInterval(() => {
        if (this._isOpen() && this._lastInteract && Date.now() - this._lastInteract > 5 * 60 * 1000) {
          navigate(location.pathname);
        }
      }, 30000);
    }
  }
  disconnectedCallback() {
    if (this._unsub) { this._unsub(); this._unsub = null; }
    if (this._idleTimer) { clearInterval(this._idleTimer); this._idleTimer = null; }
    window.removeEventListener("mc-messages-open", this._onOpenEv);
    window.removeEventListener("hashchange", this._onHash);
    window.removeEventListener("location-changed", this._onHash);
    if (this._onWinPaste) window.removeEventListener("paste", this._onWinPaste);
    if (this._onWinKeydown) window.removeEventListener("keydown", this._onWinKeydown, true);
    this._clearPendingFiles();
  }
  _isOpen() { return location.hash === "#messages"; }
  _touchInteract() { this._lastInteract = Date.now(); }
  _syncFromStoreOpen() {
    if (!this._store || !this._root) return;
    this._touchInteract();
    const wantNew = Boolean(this._store.openNewMode);
    const wantId = this._store.selectedConvId || this._activeId || this._store.conversations[0]?.id || null;
    const key = wantNew ? "NEW" : ("T:" + (wantId || ""));
    const now = Date.now();
    // Dedupe hashchange + location-changed + connectedCallback bursts within 400ms.
    if (this._lastSyncKey === key && now - (this._lastSyncAt || 0) < 400) return;
    this._lastSyncKey = key;
    this._lastSyncAt = now;
    this._store.openNewMode = false;
    if (wantNew) {
      this._showNewMode();
      return;
    }
    this._newMode = false;
    if (wantId) {
      this._openThread(wantId, true, false);
    } else {
      this._updateViewVisibility();
      this._renderSidebar();
      this._renderBanner();
    }
  }
  _build() {
    this._store = getMcMsgStore(this._config.api, this._config.opener);
    this._showHidden = false;
    this._newMode = false;
    this._activeId = null;
    this._msgs = [];
    this._loadingMsgs = false;
    this._sending = false;
    this._errMsg = "";
    this._pendingFiles = [];
    this._dragDepth = 0;
    this._bannerSig = "";
    this._sideSig = "";
    this._hdrSig = "";
    this._msgsSig = "";
    this._root = this.shadowRoot || this.attachShadow({ mode: "open" });
    this._root.innerHTML = `<style>
      :host { display: block; font-family: ${T.ui}; color: ${T.text}; user-select: text; -webkit-user-select: text; }
      .shell { display: grid; grid-template-columns: 310px minmax(0, 1fr); height: 72vh; min-height: 520px; max-height: 760px;
               border-radius: ${R}px; overflow: hidden; border: 1px solid ${T.line}; background: ${T.bgPrimary || "#181c26"};
               user-select: text; -webkit-user-select: text; }
      .side { display: flex; flex-direction: column; border-right: 1px solid ${T.line}; background: rgba(14, 18, 28, 0.72); min-height: 0; }
      .side-bar { display: flex; align-items: center; gap: 6px; padding: 10px 10px; border-bottom: 1px solid ${T.line}; flex: none; flex-wrap: wrap; }
      .sbtn { height: 34px; padding: 0 11px; border-radius: ${TR}px; border: 1px solid ${T.line};
              background: ${T.tile}; color: ${T.text}; font: 600 14px/1 ${T.ui}; cursor: pointer;
              display: inline-flex; align-items: center; gap: 5px; text-decoration: none; user-select: none; }
      .sbtn:hover { background: ${T.tileHoverBg}; border-color: ${T.tileHoverBorder}; }
      .sbtn.pri { background: ${T.badgeMint || "#7cf0c2"}; border-color: ${T.badgeMint || "#7cf0c2"}; color: #0c141c; font-weight: 700; }
      .sbtn.on { background: ${T.pillBg}; border-color: ${T.pillBorder}; color: ${T.pillText}; }
      .sbtn ha-icon { --mdc-icon-size: 17px; }
      .tlist { flex: 1 1 auto; overflow-y: auto; padding: 8px; display: flex; flex-direction: column; gap: 6px;
               scrollbar-width: thin; scrollbar-color: ${T.line} transparent; }
      .titem { display: flex; align-items: center; gap: 8px; padding: 10px 11px; border-radius: ${TR}px;
               border: 1px solid transparent; background: rgba(255,255,255,0.03); cursor: pointer; min-width: 0; user-select: none; }
      .titem:hover { background: ${T.tileHoverBg}; border-color: ${T.line}; }
      .titem.active { background: rgba(${T.accentRgb || "255, 110, 199"}, 0.18); border-color: rgba(${T.accentRgb || "255, 110, 199"}, 0.60); }
      .titem .tdot { width: 9px; height: 9px; border-radius: 50%; flex: none; background: transparent; }
      .titem.unread .tdot { background: ${T.accent}; box-shadow: 0 0 8px ${T.accent}; }
      .tinfo { flex: 1 1 auto; min-width: 0; }
      .ttop { display: flex; align-items: baseline; gap: 6px; }
      .tname { font-size: 15.5px; font-weight: 650; color: ${T.text}; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      .titem.unread .tname { font-weight: 800; color: #fff; }
      .ttime { margin-left: auto; font: 500 12.5px/1 ${T.mono}; color: ${T.faint}; flex: none; }
      .tsnip { margin-top: 3px; font-size: 13.5px; color: ${T.dim}; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      .titem.unread .tsnip { color: ${T.text}; }
      .main { display: flex; flex-direction: column; min-height: 0; min-width: 0; position: relative; }
      .pane { display: flex; flex-direction: column; flex: 1 1 auto; min-height: 0; min-width: 0; position: relative; }
      .banner { padding: 10px 16px; background: rgba(251, 191, 36, 0.14); border-bottom: 1px solid rgba(251, 191, 36, 0.45);
                display: flex; align-items: center; gap: 12px; font-size: 15px; color: ${T.text}; flex: none; }
      .banner a { margin-left: auto; padding: 7px 14px; border-radius: ${TR}px; background: ${T.badgeMint || "#7cf0c2"};
                  color: #0c141c; font-weight: 700; text-decoration: none; font-size: 14px; white-space: nowrap; }
      .mhdr { display: flex; align-items: center; gap: 10px; padding: 13px 18px; border-bottom: 1px solid ${T.line};
              background: rgba(255,255,255,0.03); flex: none; }
      .mhdr-name { font-size: 20px; font-weight: 750; color: #fff; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; user-select: text; -webkit-user-select: text; }
      .mhdr-sub { font-size: 14px; color: ${T.dim}; margin-left: 4px; user-select: text; -webkit-user-select: text; }
      .mhdr-tag { font-size: 11.5px; font-weight: 700; padding: 2px 7px; border-radius: 5px;
                  background: ${T.tagBg}; border: 1px solid ${T.tagBorder}; color: ${T.tagText}; }
      .mhdr-r { margin-left: auto; display: flex; gap: 8px; flex: none; }
      .msgs { flex: 1 1 auto; overflow-y: auto; padding: 16px 18px; display: flex; flex-direction: column; gap: 10px;
              scrollbar-width: thin; scrollbar-color: ${T.line} transparent; }
      .day { align-self: center; font-size: 12.5px; font-weight: 600; color: ${T.faint}; letter-spacing: .06em; text-transform: uppercase;
             padding: 4px 12px; border-radius: 999px; background: rgba(255,255,255,0.05); margin: 6px 0; user-select: none; }
      .mwrap { display: flex; flex-direction: column; max-width: 78%; }
      .mwrap.in { align-self: flex-start; align-items: flex-start; }
      .mwrap.out { align-self: flex-end; align-items: flex-end; }
      .msender { font-size: 13px; font-weight: 650; color: ${T.secondary || "#42d4f4"}; margin: 0 0 3px 6px; }
      .bubble { padding: 11px 15px; border-radius: 14px; font-size: 16.5px; line-height: 1.45; word-break: break-word; white-space: pre-wrap;
                user-select: text; -webkit-user-select: text; cursor: text; }
      .mwrap.in .bubble { background: rgba(255, 255, 255, 0.09); border: 1px solid ${T.line}; color: #fff; border-bottom-left-radius: 4px; }
      .mwrap.out .bubble { background: rgba(${T.accentRgb || "255, 110, 199"}, 0.24); border: 1px solid rgba(${T.accentRgb || "255, 110, 199"}, 0.55); color: #fff; border-bottom-right-radius: 4px; }
      .mlink { color: ${T.secondary || "#8ce6ff"}; text-decoration: underline; }
      .mmedia { display: flex; flex-direction: column; gap: 8px; margin-bottom: 6px; }
      .mmedia img { max-width: 340px; max-height: 280px; border-radius: 10px; cursor: zoom-in; object-fit: cover;
                    border: 1px solid ${T.line}; background: #0c101a; display: block; }
      .mmedia video { max-width: 340px; max-height: 260px; border-radius: 10px; }
      .mfile { display: inline-flex; align-items: center; gap: 7px; padding: 7px 11px; border-radius: 9px;
               background: rgba(255,255,255,0.08); border: 1px solid ${T.line}; color: ${T.secondary || "#8ce6ff"};
               text-decoration: none; font-size: 15px; font-weight: 600; }
      .mfile:hover { background: rgba(255,255,255,0.14); text-decoration: underline; }
      .mmeta { display: flex; align-items: center; gap: 8px; margin-top: 4px; font-size: 12px; color: ${T.faint}; padding: 0 4px; user-select: none; }
      .mmeta .fail { color: ${T.crit}; font-weight: 700; }
      .reacts { display: flex; gap: 5px; margin-top: 4px; flex-wrap: wrap; }
      .react { font-size: 14px; padding: 2px 7px; border-radius: 999px; background: rgba(255,255,255,0.09); border: 1px solid ${T.line}; }
      .comp-wrap { display: flex; flex-direction: column; border-top: 1px solid ${T.line}; background: rgba(14, 18, 28, 0.78); flex: none; }
      .att-tray { display: flex; align-items: center; gap: 10px; padding: 10px 16px 2px; flex-wrap: wrap; }
      .att-chip { position: relative; display: inline-flex; align-items: center; gap: 9px; padding: 6px 10px 6px 6px;
                  border-radius: 10px; background: rgba(255,255,255,0.08); border: 1px solid ${T.line}; max-width: 240px; }
      .att-thumb { width: 52px; height: 52px; border-radius: 7px; object-fit: cover; flex: none; background: #0c101a; border: 1px solid ${T.lineSubtle}; }
      .att-ico { width: 44px; height: 44px; border-radius: 7px; flex: none; background: rgba(255,255,255,0.07);
                 display: inline-flex; align-items: center; justify-content: center; color: ${T.secondary || "#8ce6ff"}; }
      .att-ico ha-icon { --mdc-icon-size: 24px; }
      .att-meta { min-width: 0; display: flex; flex-direction: column; gap: 2px; }
      .att-name { font-size: 14px; font-weight: 650; color: #fff; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      .att-size { font: 500 12px/1 ${T.mono}; color: ${T.dim}; }
      .att-rm { width: 26px; height: 26px; border-radius: 50%; border: 1px solid ${T.line}; background: rgba(12, 16, 24, 0.9);
                color: #fff; cursor: pointer; display: inline-flex; align-items: center; justify-content: center;
                flex: none; margin-left: 2px; font-size: 16px; line-height: 1; padding: 0; }
      .att-rm:hover { background: ${T.crit}; border-color: ${T.crit}; }
      .comp { display: flex; align-items: flex-end; gap: 8px; padding: 10px 16px 12px; flex: none; }
      .icon-btn { width: 46px; height: 46px; border-radius: 12px; border: 1px solid ${T.line};
                  background: ${T.tile}; color: ${T.text}; cursor: pointer; flex: none; padding: 0;
                  display: inline-flex; align-items: center; justify-content: center; user-select: none;
                  transition: background .15s, border-color .15s, color .15s; }
      .icon-btn ha-icon { --mdc-icon-size: 22px; }
      .icon-btn:hover:not(:disabled) { background: ${T.tileHoverBg}; border-color: ${T.tileHoverBorder}; color: ${T.accent}; }
      .icon-btn:disabled { opacity: 0.45; cursor: not-allowed; }
      .comp textarea { flex: 1 1 auto; min-height: 46px; max-height: 130px; padding: 10px 14px; border-radius: 12px;
                       border: 1px solid ${T.line}; background: ${T.inputBg || "#232938"}; color: #fff;
                       font: 500 17px/1.35 ${T.ui}; resize: none; outline: none; box-sizing: border-box;
                       overflow-y: hidden; user-select: text; -webkit-user-select: text; }
      .comp textarea:focus { border-color: ${T.accent}; }
      .send-btn { height: 46px; padding: 0 22px; border-radius: 12px; border: none;
                  background: ${T.badgeMint || "#7cf0c2"}; color: #0c141c; font: 700 16px/1 ${T.ui};
                  cursor: pointer; flex: none; display: inline-flex; align-items: center; gap: 6px; user-select: none; }
      .send-btn:disabled { opacity: 0.45; cursor: not-allowed; }
      .send-btn:hover:not(:disabled) { filter: brightness(1.08); }
      .drop-overlay { position: absolute; inset: 10px; z-index: 30; border-radius: 14px;
                      border: 2.5px dashed ${T.badgeMint || "#7cf0c2"}; background: rgba(14, 20, 32, 0.88);
                      display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 10px;
                      color: #fff; font: 700 20px/1.2 ${T.ui}; pointer-events: none; }
      .drop-overlay ha-icon { --mdc-icon-size: 46px; color: ${T.badgeMint || "#7cf0c2"}; }
      .ro-note { padding: 14px 18px; border-top: 1px solid ${T.line}; font-size: 15px; color: ${T.dim}; text-align: center; flex: none; }
      .err-bar { padding: 8px 16px; background: rgba(255, 77, 94, 0.18); color: #ffd4d8; font-size: 14.5px; font-weight: 600; flex: none; }
      .empty-main { flex: 1 1 auto; display: flex; align-items: center; justify-content: center; color: ${T.dim}; font-size: 17px; padding: 24px; text-align: center; }
      .new-pane { flex: 1 1 auto; display: flex; flex-direction: column; min-height: 0; padding: 18px; gap: 14px; }
      .new-input { width: 100%; padding: 13px 16px; border-radius: 12px; border: 1px solid ${T.line};
                   background: ${T.inputBg || "#232938"}; color: #fff; font: 500 17px/1.3 ${T.ui}; outline: none; box-sizing: border-box;
                   user-select: text; -webkit-user-select: text; }
      .new-input:focus { border-color: ${T.accent}; }
      .clist { flex: 1 1 auto; overflow-y: auto; display: flex; flex-direction: column; gap: 6px; }
      .citem { display: flex; align-items: center; justify-content: space-between; padding: 11px 14px; border-radius: ${TR}px;
               background: ${T.tile}; border: 1px solid ${T.lineSubtle}; cursor: pointer; user-select: none; }
      .citem:hover { background: ${T.tileHoverBg}; border-color: ${T.tileHoverBorder}; }
      .cname { font-size: 16.5px; font-weight: 650; color: #fff; }
      .cphone { font: 500 14.5px/1 ${T.mono}; color: ${T.dim}; }
      .lightbox { position: fixed; inset: 0; z-index: 9999; background: rgba(6, 9, 16, 0.92);
                  display: flex; align-items: center; justify-content: center; padding: 24px; cursor: zoom-out; }
      .lightbox img { max-width: 92vw; max-height: 88vh; border-radius: 12px; box-shadow: 0 20px 60px rgba(0,0,0,0.7); }
      .hidden { display: none !important; }
    </style>
    <div class="shell">
      <div class="side">
        <div class="side-bar">
          <button class="sbtn pri" id="btnNew" type="button"><ha-icon icon="mdi:plus"></ha-icon>New</button>
          <button class="sbtn" id="btnHid" type="button" title="Show hidden threads">Hidden</button>
          <button class="sbtn" id="btnRef" type="button" title="Refresh inbox"><ha-icon icon="mdi:refresh"></ha-icon></button>
          <a class="sbtn" id="btnPairCfg" target="_blank" title="Pairing & bridge setup"><ha-icon icon="mdi:cog-outline"></ha-icon></a>
        </div>
        <div class="tlist"></div>
      </div>
      <div class="main">
        <div class="banner hidden"></div>
        <div class="pane empty-view"><div class="empty-main"><span>Pick a conversation on the left, or click <b>+ New</b> to start a text.</span></div></div>
        <div class="pane thread-view hidden">
          <div class="drop-overlay hidden" id="dropOverlay">
            <ha-icon icon="mdi:paperclip-plus"></ha-icon>
            <span>Drop photos or files to attach</span>
          </div>
          <div class="mhdr">
            <span class="mhdr-name" id="hdrName"></span>
            <span class="mhdr-sub hidden" id="hdrSub"></span>
            <span class="mhdr-tag" id="hdrTag">SMS</span>
            <div class="mhdr-r">
              <button class="sbtn pri hidden" id="btnMarkRead" type="button">Mark Read</button>
              <button class="sbtn" id="btnRefMsgs" type="button" title="Reload messages from phone"><ha-icon icon="mdi:refresh"></ha-icon></button>
              <button class="sbtn" id="btnToggleHide" type="button">Hide</button>
            </div>
          </div>
          <div class="err-bar hidden" id="threadErr"></div>
          <div class="msgs" id="msgScroll"></div>
          <div class="ro-note hidden" id="roNote">This sender doesn't accept replies.</div>
          <div class="comp-wrap" id="compBar">
            <div class="att-tray hidden" id="attTray"></div>
            <div class="comp">
              <input type="file" id="fileInput" class="hidden" multiple>
              <button class="icon-btn" id="btnAttach" type="button" title="Attach photo or file"><ha-icon icon="mdi:paperclip"></ha-icon></button>
              <button class="icon-btn" id="btnPaste" type="button" title="Paste text or image from clipboard"><ha-icon icon="mdi:content-paste"></ha-icon></button>
              <textarea id="replyBox" rows="1" placeholder="Type a reply, paste image, or drop file… (Enter to send)"></textarea>
              <button class="send-btn" id="btnSend" type="button">Send</button>
            </div>
          </div>
        </div>
        <div class="pane new-view hidden">
          <div class="mhdr">
            <span class="mhdr-name">New Message</span>
            <div class="mhdr-r"><button class="sbtn" id="btnCancelNew" type="button">Cancel</button></div>
          </div>
          <div class="new-pane">
            <input id="newSearch" class="new-input" placeholder="Type a contact name or phone number…" autocomplete="off">
            <div id="newErr" class="err-bar hidden"></div>
            <div class="clist" id="contactMatches"></div>
          </div>
        </div>
      </div>
    </div>
    <div class="lightbox hidden"><img alt="Full size photo"></div>`;

    // Persistent element references (never recreated!)
    this._btnHid = this._root.querySelector("#btnHid");
    this._tlist = this._root.querySelector(".tlist");
    this._banner = this._root.querySelector(".banner");
    this._emptyView = this._root.querySelector(".empty-view");
    this._threadView = this._root.querySelector(".thread-view");
    this._dropOverlay = this._root.querySelector("#dropOverlay");
    this._newView = this._root.querySelector(".new-view");
    this._hdrName = this._root.querySelector("#hdrName");
    this._hdrSub = this._root.querySelector("#hdrSub");
    this._hdrTag = this._root.querySelector("#hdrTag");
    this._btnMarkRead = this._root.querySelector("#btnMarkRead");
    this._btnToggleHide = this._root.querySelector("#btnToggleHide");
    this._threadErr = this._root.querySelector("#threadErr");
    this._msgScroll = this._root.querySelector("#msgScroll");
    this._roNote = this._root.querySelector("#roNote");
    this._compBar = this._root.querySelector("#compBar");
    this._attTray = this._root.querySelector("#attTray");
    this._fileInput = this._root.querySelector("#fileInput");
    this._btnAttach = this._root.querySelector("#btnAttach");
    this._btnPaste = this._root.querySelector("#btnPaste");
    this._replyBox = this._root.querySelector("#replyBox");
    this._btnSend = this._root.querySelector("#btnSend");
    this._newSearch = this._root.querySelector("#newSearch");
    this._newErr = this._root.querySelector("#newErr");
    this._contactMatches = this._root.querySelector("#contactMatches");
    this._lb = this._root.querySelector(".lightbox");
    this._lbImg = this._lb.querySelector("img");

    // Keep Bubble Card / HA document-level listeners from blocking right-click Copy/Paste or text selection.
    for (const evtName of ["contextmenu", "copy", "cut"]) {
      this._root.addEventListener(evtName, (ev) => ev.stopPropagation());
    }

    this._root.querySelector("#btnPairCfg").href = this._store.pairUrl();
    this._root.querySelector("#btnNew").addEventListener("click", () => this._showNewMode());
    this._btnHid.addEventListener("click", () => {
      this._showHidden = !this._showHidden;
      this._sideSig = "";
      this._renderSidebar();
    });
    this._root.querySelector("#btnRef").addEventListener("click", () => this._store.refresh(true));
    this._btnMarkRead.addEventListener("click", () => { if (this._activeId) this._store.markRead(this._activeId); });
    this._root.querySelector("#btnRefMsgs").addEventListener("click", () => {
      if (this._activeId) this._openThread(this._activeId, false, true);
    });
    this._btnToggleHide.addEventListener("click", async () => {
      const conv = this._activeConv();
      if (!conv) return;
      await this._store.setHidden(conv.id, !conv.hidden);
      this._renderThreadHeader();
      this._renderSidebar();
    });
    this._root.querySelector("#btnCancelNew").addEventListener("click", () => {
      this._newMode = false;
      this._updateViewVisibility();
      this._renderSidebar();
    });
    this._newSearch.addEventListener("input", () => this._renderContactMatches());
    this._newSearch.addEventListener("keydown", (ev) => {
      if (ev.key !== "Escape") ev.stopPropagation();
      if (ev.key === "Enter") {
        const v = this._newSearch.value.trim();
        if (/\d{5,}/.test(v.replace(/\D/g, ""))) this._startChatWith(v);
      }
    });
    this._btnAttach.addEventListener("click", () => {
      this._touchInteract();
      if (this._sending) return;
      this._fileInput.value = "";
      this._fileInput.click();
    });
    this._fileInput.addEventListener("change", () => {
      this._touchInteract();
      const files = Array.from(this._fileInput.files || []);
      if (files.length) this._stageFiles(files);
      this._fileInput.value = "";
      this._replyBox.focus();
    });
    this._btnPaste.addEventListener("click", () => this._pasteFromClipboardBtn());
    this._btnSend.addEventListener("click", () => this._sendReply());
    this._replyBox.addEventListener("input", () => this._autoSizeReplyBox());
    this._replyBox.addEventListener("paste", (ev) => this._handlePaste(ev, true));
    this._replyBox.addEventListener("keydown", (ev) => {
      if (ev.key !== "Escape") ev.stopPropagation();
      if (ev.key === "Enter" && !ev.shiftKey) {
        ev.preventDefault();
        this._sendReply();
      }
    });
    // Drag-and-drop files onto the chat pane
    const hasFiles = (ev) => Array.from(ev.dataTransfer?.types || []).includes("Files");
    this._threadView.addEventListener("dragenter", (ev) => {
      if (!hasFiles(ev) || this._activeConv()?.read_only) return;
      ev.preventDefault();
      this._dragDepth += 1;
      this._dropOverlay.classList.remove("hidden");
    });
    this._threadView.addEventListener("dragover", (ev) => {
      if (!hasFiles(ev) || this._activeConv()?.read_only) return;
      ev.preventDefault();
      if (ev.dataTransfer) ev.dataTransfer.dropEffect = "copy";
    });
    this._threadView.addEventListener("dragleave", (ev) => {
      if (!hasFiles(ev)) return;
      this._dragDepth = Math.max(0, this._dragDepth - 1);
      if (this._dragDepth === 0) this._dropOverlay.classList.add("hidden");
    });
    this._threadView.addEventListener("drop", (ev) => {
      ev.preventDefault();
      this._dragDepth = 0;
      this._dropOverlay.classList.add("hidden");
      if (this._activeConv()?.read_only) return;
      const files = Array.from(ev.dataTransfer?.files || []);
      if (files.length) {
        this._stageFiles(files);
        this._replyBox.focus();
      }
    });
    this._lb.addEventListener("click", () => this._lb.classList.add("hidden"));
    this._root.addEventListener("pointerdown", () => this._touchInteract());
    this._root.addEventListener("keydown", () => this._touchInteract());
    this._lastInteract = Date.now();

    this._unsub = this._store.subscribe((ev) => this._onStoreEvent(ev));
    if (this._isOpen() || this._store.selectedConvId || this._store.openNewMode) {
      this._syncFromStoreOpen();
    } else {
      this._renderBanner();
      this._renderSidebar();
      this._updateViewVisibility();
    }
  }
  _activeConv() {
    return this._store.allConversations.find((c) => c.id === this._activeId) || null;
  }
  _updateViewVisibility() {
    const hasConv = Boolean(this._activeConv());
    this._newView.classList.toggle("hidden", !this._newMode);
    this._threadView.classList.toggle("hidden", this._newMode || !hasConv);
    this._emptyView.classList.toggle("hidden", this._newMode || hasConv);
  }
  _showNewMode() {
    this._newMode = true;
    this._newErr.classList.add("hidden");
    this._updateViewVisibility();
    this._renderSidebar();
    this._renderContactMatches();
    this._loadContacts();
    setTimeout(() => this._newSearch?.focus(), 60);
  }
  _onStoreEvent(ev) {
    this._renderSidebar();
    this._renderBanner();
    this._renderThreadHeader();
    if (this._isOpen() && !this._newMode && !this._activeId) {
      const target = this._store.selectedConvId || this._store.conversations[0]?.id;
      if (target) { this._openThread(target, false, false); return; }
    }
    // Never silently mark newly arrived messages read — only refresh the active thread quietly in place.
    if (ev && ev.type === "message" && ev.convId && ev.convId === this._activeId && !this._newMode && this._isOpen()) {
      this._refreshActiveMessagesQuiet();
    }
  }
  _renderBanner() {
    const st = this._store.status || {};
    const sig = `${st.state}|${st.phone_online}|${st.message || ""}`;
    if (sig === this._bannerSig) return;
    this._bannerSig = sig;
    if (st.state === "unpaired" || st.state === "reauth_needed") {
      this._banner.classList.remove("hidden");
      this._banner.innerHTML = `<span>${st.message || "Phone not connected"}</span>
        <a href="${this._store.connectUrl()}" target="_blank">${st.state === "reauth_needed" ? "Reconnect Messages" : "Connect Messages"}</a>`;
    } else if (st.state === "paused") {
      this._banner.classList.remove("hidden");
      this._banner.innerHTML = `<span>${st.message || "Paused so phone notifications ring normally."}</span>
        <a href="#" id="btnBannerResume">Resume Sync</a>`;
      this._banner.querySelector("#btnBannerResume")?.addEventListener("click", (e) => {
        e.preventDefault();
        this._store.resume();
      });
    } else if (st.state === "connected" && !st.phone_online) {
      this._banner.classList.remove("hidden");
      this._banner.innerHTML = `<span>Phone isn't responding right now — messages will send once your phone is back online.</span>`;
    } else if (st.state === "offline") {
      this._banner.classList.remove("hidden");
      this._banner.innerHTML = `<span>Messages bridge on HomeServer is offline.</span>`;
    } else {
      this._banner.classList.add("hidden");
    }
  }
  _renderSidebar() {
    const st = this._store.status || {};
    const hidCnt = st.hidden_count || 0;
    const list = this._showHidden
      ? this._store.allConversations.filter((c) => c.hidden)
      : this._store.conversations;
    const sig = JSON.stringify([
      this._showHidden, hidCnt, this._newMode, this._activeId,
      list.map((c) => [c.id, c.name, c.unread, c.snippet, c.from_me, fmtMsgTime(c.timestamp_ms)]),
    ]);
    if (sig === this._sideSig) return;
    this._sideSig = sig;

    this._btnHid.classList.toggle("on", this._showHidden);
    this._btnHid.textContent = hidCnt ? `Hidden (${hidCnt})` : "Hidden";

    const prevScroll = this._tlist.scrollTop;
    this._tlist.innerHTML = "";
    if (!list.length) {
      const d = document.createElement("div");
      d.style.cssText = `padding:16px 10px;color:${T.dim};font-size:15px;`;
      d.textContent = this._showHidden ? "No hidden conversations." : "No conversations yet.";
      this._tlist.appendChild(d);
      return;
    }
    for (const c of list) {
      const item = document.createElement("div");
      item.className = "titem" + (c.unread ? " unread" : "") + (!this._newMode && c.id === this._activeId ? " active" : "");
      item.innerHTML = `<div class="tdot"></div>
        <div class="tinfo">
          <div class="ttop"><span class="tname"></span><span class="ttime">${fmtMsgTime(c.timestamp_ms)}</span></div>
          <div class="tsnip"></div>
        </div>`;
      item.querySelector(".tname").textContent = c.name || c.phone || "Unknown";
      item.querySelector(".tsnip").textContent = (c.from_me ? "You: " : "") + (c.snippet || "");
      item.addEventListener("click", () => {
        this._newMode = false;
        this._openThread(c.id, true, false);
      });
      this._tlist.appendChild(item);
    }
    this._tlist.scrollTop = prevScroll;
  }
  _renderThreadHeader() {
    const conv = this._activeConv();
    this._updateViewVisibility();
    if (!conv) return;
    const sig = `${conv.id}|${conv.name}|${conv.phone}|${conv.is_rcs}|${conv.unread}|${conv.hidden}|${conv.read_only}|${this._errMsg}`;
    if (sig === this._hdrSig) return;
    this._hdrSig = sig;
    this._hdrName.textContent = conv.name || conv.phone || "Unknown";
    const showSub = Boolean(conv.phone && conv.phone !== conv.name);
    this._hdrSub.textContent = showSub ? conv.phone : "";
    this._hdrSub.classList.toggle("hidden", !showSub);
    this._hdrTag.textContent = conv.is_rcs ? "RCS" : "SMS";
    this._btnMarkRead.classList.toggle("hidden", !conv.unread);
    this._btnToggleHide.textContent = conv.hidden ? "Unhide" : "Hide";
    this._roNote.classList.toggle("hidden", !conv.read_only);
    this._compBar.classList.toggle("hidden", Boolean(conv.read_only));
    this._threadErr.textContent = this._errMsg || "";
    this._threadErr.classList.toggle("hidden", !this._errMsg);
  }
  async _openThread(convId, markReadIfOpen, forceRefresh = false) {
    const switched = this._activeId !== convId;
    this._activeId = convId;
    this._errMsg = "";
    if (switched) {
      this._msgs = [];
      this._msgsSig = "";
      this._hdrSig = "";
      this._loadingMsgs = true;
      this._clearPendingFiles();
    }
    this._renderSidebar();
    this._renderThreadHeader();
    if (switched) this._renderMessagesList(true);
    try {
      const msgs = await this._store.getMessages(convId, forceRefresh);
      if (this._activeId !== convId) return;
      this._msgs = msgs;
      this._loadingMsgs = false;
      this._renderMessagesList(true);
      const conv = this._activeConv();
      if (markReadIfOpen && this._isOpen() && conv && conv.unread) {
        this._store.markRead(convId);
      }
      if (switched && this._isOpen() && !conv?.read_only) {
        setTimeout(() => this._replyBox?.focus(), 60);
      }
    } catch (e) {
      if (this._activeId !== convId) return;
      this._loadingMsgs = false;
      this._errMsg = e.message || "Failed to load messages";
      this._hdrSig = "";
      this._renderThreadHeader();
    }
  }
  async _refreshActiveMessagesQuiet() {
    const cid = this._activeId;
    if (!cid || this._quietFetchInFlight) return;
    this._quietFetchInFlight = true;
    try {
      const msgs = await this._store.getMessages(cid, false);
      if (this._activeId !== cid) return;
      const sc = this._msgScroll;
      const nearBottom = sc ? (sc.scrollHeight - sc.scrollTop - sc.clientHeight < 120) : true;
      this._msgs = msgs;
      this._renderMessagesList(nearBottom);
    } catch (e) {
    } finally {
      this._quietFetchInFlight = false;
    }
  }
  _renderMessagesList(scrollBottom = false) {
    const conv = this._activeConv();
    if (!conv) return;
    const sc = this._msgScroll;
    const sig = JSON.stringify([
      conv.id, this._loadingMsgs && !this._msgs.length,
      this._msgs.map((m) => [
        m.id || m.tmp_id, m.from_me, m.sender_name, m.text, m.subject, m.timestamp_ms, m.status_failed,
        (m.media || []).map((x) => x.url),
        (m.reactions || []).map((r) => [r.emoji, r.count]),
      ]),
    ]);
    if (sig === this._msgsSig) {
      if (scrollBottom) requestAnimationFrame(() => { sc.scrollTop = sc.scrollHeight; });
      return;
    }
    this._msgsSig = sig;
    const prevScroll = sc.scrollTop;
    sc.innerHTML = "";
    if (this._loadingMsgs && !this._msgs.length) {
      sc.innerHTML = `<div class="empty-main">Loading messages…</div>`;
      return;
    }
    if (!this._msgs.length) {
      sc.innerHTML = `<div class="empty-main">No messages in this thread yet.</div>`;
      return;
    }
    let lastDay = "";
    for (const m of this._msgs) {
      const day = fmtDayHeader(m.timestamp_ms);
      if (day && day !== lastDay) {
        lastDay = day;
        const dEl = document.createElement("div");
        dEl.className = "day";
        dEl.textContent = day;
        sc.appendChild(dEl);
      }
      const wrap = document.createElement("div");
      wrap.className = "mwrap " + (m.from_me ? "out" : "in");
      if (!m.from_me && conv.is_group && m.sender_name) {
        const sn = document.createElement("div");
        sn.className = "msender";
        sn.textContent = m.sender_name;
        wrap.appendChild(sn);
      }
      const bub = document.createElement("div");
      bub.className = "bubble";
      if (Array.isArray(m.media) && m.media.length) {
        const mbox = document.createElement("div");
        mbox.className = "mmedia";
        for (const med of m.media) {
          const fullUrl = med.url ? (med.url.startsWith("/") ? this._store.base + med.url : med.url) : "";
          if (med.is_image && fullUrl) {
            const img = document.createElement("img");
            img.src = fullUrl;
            img.loading = "lazy";
            img.alt = med.file_name || "Photo";
            if (scrollBottom) {
              img.addEventListener("load", () => { sc.scrollTop = sc.scrollHeight; }, { once: true });
            }
            img.addEventListener("click", () => {
              this._lbImg.src = fullUrl;
              this._lb.classList.remove("hidden");
            });
            mbox.appendChild(img);
          } else if (med.is_video && fullUrl) {
            const vid = document.createElement("video");
            vid.src = fullUrl; vid.controls = true;
            mbox.appendChild(vid);
          } else if (med.is_audio && fullUrl) {
            const aud = document.createElement("audio");
            aud.src = fullUrl; aud.controls = true;
            mbox.appendChild(aud);
          } else if (fullUrl) {
            const a = document.createElement("a");
            a.className = "mfile";
            const sep = fullUrl.includes("?") ? "&" : "?";
            const fname = med.file_name || "attachment";
            a.href = `${fullUrl}${sep}name=${encodeURIComponent(fname)}`;
            a.download = fname;
            a.target = "_blank";
            a.textContent = `📎 ${med.file_name || med.mime_type || "Attachment"}`;
            mbox.appendChild(a);
          } else {
            const sp = document.createElement("div");
            sp.textContent = `📎 ${med.file_name || med.mime_type || "Attachment"}`;
            mbox.appendChild(sp);
          }
        }
        bub.appendChild(mbox);
      }
      if (m.subject) {
        const subj = document.createElement("div");
        subj.style.fontWeight = "700";
        subj.textContent = m.subject;
        bub.appendChild(subj);
      }
      if (m.text) {
        const txt = document.createElement("div");
        linkifyText(txt, m.text, this._store.msgOpenBase());
        bub.appendChild(txt);
      }
      wrap.appendChild(bub);

      if (Array.isArray(m.reactions) && m.reactions.length) {
        const rrow = document.createElement("div");
        rrow.className = "reacts";
        for (const r of m.reactions) {
          const chip = document.createElement("span");
          chip.className = "react";
          chip.textContent = r.count > 1 ? `${r.emoji} ${r.count}` : r.emoji;
          rrow.appendChild(chip);
        }
        wrap.appendChild(rrow);
      }

      const meta = document.createElement("div");
      meta.className = "mmeta";
      meta.innerHTML = `<span>${fmtMsgClock(m.timestamp_ms)}</span>${m.status_failed ? `<span class="fail">Failed to send</span>` : ""}`;
      wrap.appendChild(meta);
      sc.appendChild(wrap);
    }
    if (scrollBottom) {
      requestAnimationFrame(() => { sc.scrollTop = sc.scrollHeight; });
    } else {
      sc.scrollTop = prevScroll;
    }
  }
  _autoSizeReplyBox() {
    const ta = this._replyBox;
    if (!ta) return;
    ta.style.height = "auto";
    const h = Math.min(130, Math.max(46, ta.scrollHeight));
    ta.style.height = h + "px";
    ta.style.overflowY = ta.scrollHeight > 130 ? "auto" : "hidden";
  }
  _insertTextAtCursor(text) {
    const ta = this._replyBox;
    if (!ta || !text) return;
    ta.focus();
    const start = ta.selectionStart ?? ta.value.length;
    const end = ta.selectionEnd ?? ta.value.length;
    ta.value = ta.value.slice(0, start) + text + ta.value.slice(end);
    const pos = start + text.length;
    ta.selectionStart = ta.selectionEnd = pos;
    this._autoSizeReplyBox();
  }
  _fmtSize(bytes) {
    if (!bytes && bytes !== 0) return "";
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }
  _clearPendingFiles() {
    for (const item of this._pendingFiles || []) {
      if (item.url) { try { URL.revokeObjectURL(item.url); } catch (_) {} }
    }
    this._pendingFiles = [];
    if (this._attTray) {
      this._attTray.innerHTML = "";
      this._attTray.classList.add("hidden");
    }
  }
  _stageFiles(files) {
    const maxBytes = 25 * 1024 * 1024;
    let rejected = [];
    for (const raw of files) {
      if (!raw || raw.size === 0) continue;
      if (raw.size > maxBytes) {
        rejected.push(`${raw.name || "file"} (>25 MB)`);
        continue;
      }
      let file = raw;
      if (!file.name || file.name === "image.png" || file.name === "blob") {
        const ext = (file.type || "image/png").split("/")[1]?.replace("jpeg", "jpg") || "png";
        const ts = new Date().toTimeString().slice(0, 8).replace(/:/g, "");
        file = new File([raw], `pasted-${ts}.${ext}`, { type: file.type || "image/png" });
      }
      const isImg = (file.type || "").startsWith("image/");
      const url = isImg ? URL.createObjectURL(file) : "";
      this._pendingFiles.push({ id: `${Date.now()}-${Math.random()}`, file, isImg, url });
    }
    if (rejected.length) {
      this._errMsg = `Too large to send (25 MB max): ${rejected.join(", ")}`;
      this._hdrSig = "";
      this._renderThreadHeader();
    } else if (this._errMsg) {
      this._errMsg = "";
      this._hdrSig = "";
      this._renderThreadHeader();
    }
    this._renderPendingFiles();
  }
  _renderPendingFiles() {
    const tray = this._attTray;
    if (!tray) return;
    tray.innerHTML = "";
    const list = this._pendingFiles || [];
    tray.classList.toggle("hidden", list.length === 0);
    for (const item of list) {
      const chip = document.createElement("div");
      chip.className = "att-chip";
      if (item.isImg && item.url) {
        const img = document.createElement("img");
        img.className = "att-thumb";
        img.src = item.url;
        img.alt = item.file.name;
        chip.appendChild(img);
      } else {
        const ico = document.createElement("div");
        ico.className = "att-ico";
        const mime = item.file.type || "";
        const iconName = mime.startsWith("video/") ? "mdi:video-outline"
          : mime.startsWith("audio/") ? "mdi:music-note"
          : "mdi:file-document-outline";
        ico.innerHTML = `<ha-icon icon="${iconName}"></ha-icon>`;
        chip.appendChild(ico);
      }
      const meta = document.createElement("div");
      meta.className = "att-meta";
      const nm = document.createElement("div");
      nm.className = "att-name";
      nm.textContent = item.file.name;
      nm.title = item.file.name;
      const sz = document.createElement("div");
      sz.className = "att-size";
      sz.textContent = this._fmtSize(item.file.size);
      meta.appendChild(nm);
      meta.appendChild(sz);
      chip.appendChild(meta);

      const rm = document.createElement("button");
      rm.className = "att-rm";
      rm.type = "button";
      rm.title = "Remove attachment";
      rm.textContent = "×";
      rm.addEventListener("click", () => {
        if (item.url) { try { URL.revokeObjectURL(item.url); } catch (_) {} }
        this._pendingFiles = this._pendingFiles.filter((x) => x.id !== item.id);
        this._renderPendingFiles();
      });
      chip.appendChild(rm);
      tray.appendChild(chip);
    }
  }
  _handlePaste(ev, fromTextarea) {
    this._touchInteract();
    const cd = ev.clipboardData;
    if (!cd) return;
    const files = [];
    const seen = new Set();
    for (const item of Array.from(cd.items || [])) {
      if (item.kind === "file") {
        const f = item.getAsFile();
        if (f) {
          const k = `${f.name}|${f.size}|${f.type}`;
          if (!seen.has(k)) { seen.add(k); files.push(f); }
        }
      }
    }
    for (const f of Array.from(cd.files || [])) {
      const k = `${f.name}|${f.size}|${f.type}`;
      if (!seen.has(k)) { seen.add(k); files.push(f); }
    }
    const plain = cd.getData("text/plain") || "";
    if (files.length > 0) {
      ev.preventDefault();
      this._stageFiles(files);
      const trimmed = plain.trim();
      const isFilePath = !trimmed || /^(file:\/\/|\/(home|var|tmp|mnt|run|usr|etc)\/)/i.test(trimmed)
        || files.some((f) => f.name && trimmed === f.name);
      if (!isFilePath) this._insertTextAtCursor(plain);
      else this._replyBox.focus();
      return;
    }
    if (!fromTextarea && plain) {
      ev.preventDefault();
      this._insertTextAtCursor(plain);
    }
  }
  async _pasteFromClipboardBtn() {
    this._touchInteract();
    if (this._sending) return;
    if (!navigator.clipboard) {
      this._errMsg = "Clipboard button unavailable — use Ctrl+V or right-click → Paste.";
      this._hdrSig = "";
      this._renderThreadHeader();
      return;
    }
    try {
      if (typeof navigator.clipboard.read === "function") {
        const items = await navigator.clipboard.read();
        const files = [];
        let text = "";
        for (const item of items) {
          const imgType = item.types.find((t) => t.startsWith("image/"));
          if (imgType) {
            const blob = await item.getType(imgType);
            const ext = imgType.split("/")[1]?.replace("jpeg", "jpg") || "png";
            const ts = new Date().toTimeString().slice(0, 8).replace(/:/g, "");
            files.push(new File([blob], `pasted-${ts}.${ext}`, { type: imgType }));
          } else if (item.types.includes("text/plain") && !text) {
            const blob = await item.getType("text/plain");
            text = await blob.text();
          }
        }
        if (files.length) {
          this._stageFiles(files);
          if (text) this._insertTextAtCursor(text);
          else this._replyBox.focus();
          return;
        }
        if (text) {
          this._insertTextAtCursor(text);
          return;
        }
      }
      if (typeof navigator.clipboard.readText === "function") {
        const text = await navigator.clipboard.readText();
        if (text) {
          this._insertTextAtCursor(text);
          return;
        }
      }
      this._errMsg = "Clipboard is empty.";
      this._hdrSig = "";
      this._renderThreadHeader();
    } catch (e) {
      this._errMsg = "Clipboard access blocked — press Ctrl+V or right-click → Paste in the box.";
      this._hdrSig = "";
      this._renderThreadHeader();
      this._replyBox.focus();
    }
  }
  async _prepareFileForUpload(file) {
    // Convert WebP/AVIF images to JPEG for maximum Android MMS/RCS compatibility (leave GIFs untouched for animation).
    if (file.type === "image/webp" || file.type === "image/avif") {
      try {
        const bmp = await createImageBitmap(file);
        const canvas = document.createElement("canvas");
        canvas.width = bmp.width;
        canvas.height = bmp.height;
        const ctx = canvas.getContext("2d");
        ctx.drawImage(bmp, 0, 0);
        bmp.close();
        const blob = await new Promise((res) => canvas.toBlob(res, "image/jpeg", 0.92));
        if (blob) {
          const base = (file.name || "image").replace(/\.(webp|avif)$/i, "");
          return new File([blob], `${base}.jpg`, { type: "image/jpeg" });
        }
      } catch (_) {}
    }
    return file;
  }
  async _sendReply() {
    const conv = this._activeConv();
    if (!conv || this._sending) return;
    const text = this._replyBox.value.trim();
    const pending = [...(this._pendingFiles || [])];
    if (!text && pending.length === 0) return;

    this._sending = true;
    this._btnSend.disabled = true;
    this._btnAttach.disabled = true;
    this._btnPaste.disabled = true;
    this._btnSend.textContent = pending.length ? "Uploading…" : "Sending…";
    this._errMsg = "";
    this._hdrSig = "";
    this._renderThreadHeader();

    try {
      if (pending.length === 0) {
        const sent = await this._store.sendText(conv.id, text);
        this._replyBox.value = "";
        this._autoSizeReplyBox();
        if (sent) {
          this._msgs = [...this._msgs, sent];
          this._renderMessagesList(true);
        }
      } else {
        for (let i = 0; i < pending.length; i++) {
          this._btnSend.textContent = pending.length > 1 ? `Sending ${i + 1}/${pending.length}…` : "Uploading…";
          const isLast = i === pending.length - 1;
          const uploadFile = await this._prepareFileForUpload(pending[i].file);
          const sent = await this._store.sendMedia(conv.id, uploadFile, isLast ? text : "");
          if (pending[i].url) { try { URL.revokeObjectURL(pending[i].url); } catch (_) {} }
          this._pendingFiles = this._pendingFiles.filter((x) => x.id !== pending[i].id);
          this._renderPendingFiles();
          if (sent) {
            this._msgs = [...this._msgs, sent];
            this._renderMessagesList(true);
          }
        }
        this._replyBox.value = "";
        this._autoSizeReplyBox();
      }
      this._replyBox.focus();
    } catch (e) {
      this._errMsg = e.message || "Failed to send";
      this._hdrSig = "";
      this._renderThreadHeader();
    } finally {
      this._sending = false;
      this._btnSend.disabled = false;
      this._btnAttach.disabled = false;
      this._btnPaste.disabled = false;
      this._btnSend.textContent = "Send";
    }
  }
  async _loadContacts() {
    try {
      this._contacts = await this._store.getContacts();
      if (this._newMode) this._renderContactMatches();
    } catch (e) {}
  }
  _renderContactMatches() {
    const host = this._contactMatches;
    const inp = this._newSearch;
    if (!host || !inp) return;
    const q = inp.value.trim().toLowerCase();
    const digits = q.replace(/\D/g, "");
    host.innerHTML = "";

    if (digits.length >= 5) {
      const direct = document.createElement("div");
      direct.className = "citem";
      direct.innerHTML = `<span class="cname"></span><span class="cphone">Direct number ›</span>`;
      direct.querySelector(".cname").textContent = `Text ${inp.value.trim()}`;
      direct.addEventListener("click", () => this._startChatWith(inp.value.trim()));
      host.appendChild(direct);
    }

    const list = Array.isArray(this._contacts) ? this._contacts : [];
    const matches = list.filter((c) => {
      if (!q) return true;
      return (c.name || "").toLowerCase().includes(q) || (c.phone || "").toLowerCase().includes(q) || (c.formatted_phone || "").toLowerCase().includes(q);
    }).slice(0, 30);

    for (const c of matches) {
      const row = document.createElement("div");
      row.className = "citem";
      row.innerHTML = `<span class="cname"></span><span class="cphone"></span>`;
      row.querySelector(".cname").textContent = c.name;
      row.querySelector(".cphone").textContent = c.formatted_phone || c.phone;
      row.addEventListener("click", () => this._startChatWith(c.phone));
      host.appendChild(row);
    }
    if (!host.children.length) {
      const d = document.createElement("div");
      d.style.cssText = `padding:14px;color:${T.dim};font-size:15px;`;
      d.textContent = list.length ? "No matching contacts — type a phone number to text directly." : "Loading contacts… (or type any phone number)";
      host.appendChild(d);
    }
  }
  async _startChatWith(phone) {
    this._newErr.classList.add("hidden");
    this._newErr.textContent = "";
    try {
      const conv = await this._store.startConversation(phone, "");
      if (conv && conv.id) {
        this._newMode = false;
        this._openThread(conv.id, true, false);
      }
    } catch (e) {
      this._newErr.textContent = e.message || "Could not open chat";
      this._newErr.classList.remove("hidden");
    }
  }
  getCardSize() { return 10; }
}

for (const [name, cls] of [
  ["ops-status", OpsStatus], ["ops-stack", OpsStack], ["ops-panel", OpsPanel],
  ["ops-stats", OpsStats], ["ops-frame", OpsFrame], ["hud-camera-card", HudCameraCard],
  ["ops-packages", OpsPackages], ["ops-bottom-strip", OpsBottomStrip],
  ["ops-messages", OpsMessages], ["ops-messages-popup", OpsMessagesPopup],
]) {
  customElements.get(name) || customElements.define(name, cls);
}
window.customCards = window.customCards || [];
window.customCards.push(
  { type: "ops-stack", name: "OPS stack" }, { type: "ops-panel", name: "OPS panel" },
  { type: "ops-stats", name: "OPS stat tiles" }, { type: "ops-frame", name: "OPS frame" },
  { type: "ops-status", name: "OPS status bar" }, { type: "hud-camera-card", name: "HUD camera (tabs)" },
  { type: "ops-packages", name: "OPS packages (with dismiss)" },
  { type: "ops-bottom-strip", name: "OPS bottom strip (Packages + Messages)" },
  { type: "ops-messages", name: "OPS Google Messages tile" },
  { type: "ops-messages-popup", name: "OPS Google Messages popup" });
