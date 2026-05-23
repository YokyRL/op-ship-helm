/* One Piece Ship Helm — Foundry VTT v13 module
 *
 * GM-only edit, player-read-only crew ship dashboard with live socket updates.
 * Imports ship JSON exported from the One Piece D&D Toolkit (v7+).
 *
 * Storage: world-scope game setting "shipState" (JSON object).
 * Socket: "module.op-ship-helm" channel; emits { type: "ship-updated", state }
 * on GM save; all clients re-render their open helm window.
 */

const MODULE_ID = "op-ship-helm";
const SOCKET_NAME = `module.${MODULE_ID}`;

/* ------------------------------------------------------------------ *
 * Default ship state
 * ------------------------------------------------------------------ */

const DEFAULT_STATE = {
  name: "",
  captain: "",
  hull: "caravel",
  condition: "standard",
  rarity: "uncommon",
  stats: { hp: 100, ac: 14, speed: 30, cargo: 20, crew: 12 },
  upgrades: [],
  totalCost: 0,
  notes: "",
  lastUpdated: null,
};

const HULL_OPTIONS = [
  { id: "sloop", label: "Sloop — Small, fast, single-mast" },
  { id: "caravel", label: "Caravel — Standard pirate ship" },
  { id: "brig", label: "Brig — Two-masted, balanced" },
  { id: "galleon", label: "Galleon — Heavy, multi-deck" },
  { id: "galley", label: "Galley — Oared, ramming" },
  { id: "carrack", label: "Carrack — Ocean-going, large hold" },
  { id: "frigate", label: "Frigate — Marine warship class" },
  { id: "yonko", label: "Yonkō Flagship — Legendary tier" },
];

const CONDITION_OPTIONS = [
  { id: "battered", label: "Battered (×0.75 cost, ×0.85 HP, -5 spd, -1 AC)" },
  { id: "standard", label: "Standard (baseline)" },
  { id: "sturdy", label: "Sturdy (×1.25 cost, ×1.15 HP, +1 AC)" },
  { id: "swift", label: "Swift (×1.5 cost, +5 spd)" },
  { id: "masterwork", label: "Masterwork (×2 cost, ×1.25 HP, +5 spd, +1 AC)" },
  { id: "legendary", label: "Legendary (×3 cost, ×1.4 HP, +10 spd, +2 AC)" },
];

const RARITY_OPTIONS = [
  { id: "common", label: "Common" },
  { id: "uncommon", label: "Uncommon" },
  { id: "rare", label: "Rare" },
  { id: "legendary", label: "Legendary" },
  { id: "mythic", label: "Mythic / Yonkō-tier" },
];

/* ------------------------------------------------------------------ *
 * Settings registration
 * ------------------------------------------------------------------ */

Hooks.once("init", () => {
  game.settings.register(MODULE_ID, "shipState", {
    scope: "world",
    config: false,
    type: Object,
    default: DEFAULT_STATE,
  });

  // Optional menu in module settings to open the helm window.
  game.settings.registerMenu(MODULE_ID, "openHelm", {
    name: game.i18n.localize("OPSH.OpenShip"),
    label: game.i18n.localize("OPSH.OpenShip"),
    hint: game.i18n.localize("OPSH.OpenShipHint"),
    icon: "fas fa-anchor",
    type: ShipHelmMenuShim,
    restricted: false,
  });

  console.log(`[${MODULE_ID}] init complete`);
});

/* ------------------------------------------------------------------ *
 * Ready: wire socket + scene controls button
 * ------------------------------------------------------------------ */

Hooks.once("ready", () => {
  // Socket: broadcast ship updates to all clients.
  game.socket.on(SOCKET_NAME, (payload) => {
    if (payload?.type === "ship-updated") {
      // If any helm window is open, refresh it with the new state.
      for (const app of Object.values(ui.windows || {})) {
        if (app instanceof ShipHelmApp) app.render(false);
      }
    }
  });

  // Expose a global helper so macros / chat can open the helm.
  globalThis.OPShipHelm = {
    open() { new ShipHelmApp().render(true); },
    state() { return game.settings.get(MODULE_ID, "shipState"); },
  };

  console.log(`[${MODULE_ID}] ready. Open the helm with: OPShipHelm.open()`);
});

/* Add a token-controls button so the GM can open the helm from any scene. */
Hooks.on("getSceneControlButtons", (controls) => {
  // controls is either an Array (older shape) or an Object (v13+).
  const tokenGroup = Array.isArray(controls)
    ? controls.find((c) => c.name === "token")
    : controls?.tokens;
  if (!tokenGroup) return;

  const tools = Array.isArray(tokenGroup.tools) ? tokenGroup.tools : Object.values(tokenGroup.tools || {});
  const newTool = {
    name: "op-ship-helm",
    title: game.i18n.localize("OPSH.OpenShip"),
    icon: "fas fa-anchor",
    button: true,
    visible: true,
    onClick: () => new ShipHelmApp().render(true),
    onChange: () => new ShipHelmApp().render(true),
  };
  if (Array.isArray(tokenGroup.tools)) {
    tokenGroup.tools.push(newTool);
  } else {
    tokenGroup.tools[newTool.name] = newTool;
  }
});

/* ------------------------------------------------------------------ *
 * Settings menu shim — opens the helm window when GM clicks the menu.
 * ------------------------------------------------------------------ */

class ShipHelmMenuShim extends FormApplication {
  render() { new ShipHelmApp().render(true); return this; }
}

/* ------------------------------------------------------------------ *
 * The Ship Helm window (Application)
 * ------------------------------------------------------------------ */

// Resolve Application base for v13 — prefer the new namespace, fall back to global.
function resolveApplicationBase() {
  if (foundry?.appv1?.api?.Application) return foundry.appv1.api.Application;
  if (typeof Application !== "undefined") return Application;
  throw new Error(`[${MODULE_ID}] No Application base class available.`);
}

class ShipHelmApp extends (resolveApplicationBase()) {
  static get defaultOptions() {
    return foundry.utils.mergeObject(super.defaultOptions, {
      id: "op-ship-helm",
      classes: ["op-ship-helm-app"],
      title: game.i18n.localize("OPSH.Title"),
      template: null, // we render via getData → activateListeners directly into HTML string
      width: 760,
      height: 700,
      resizable: true,
      submitOnChange: false,
      submitOnClose: false,
      closeOnSubmit: false,
    });
  }

  get title() {
    return game.user.isGM
      ? game.i18n.localize("OPSH.GMView")
      : game.i18n.localize("OPSH.PlayerView");
  }

  /** Return the current ship state (always fresh from the setting). */
  _readState() {
    const raw = game.settings.get(MODULE_ID, "shipState") || {};
    return foundry.utils.mergeObject(foundry.utils.deepClone(DEFAULT_STATE), raw, { inplace: false });
  }

  /** Save and broadcast. GM only. */
  async _saveState(state) {
    if (!game.user.isGM) {
      ui.notifications?.warn(game.i18n.localize("OPSH.GMOnlyEdit"));
      return;
    }
    state.lastUpdated = new Date().toISOString();
    await game.settings.set(MODULE_ID, "shipState", state);
    game.socket.emit(SOCKET_NAME, { type: "ship-updated", state });
    ui.notifications?.info(game.i18n.localize("OPSH.Saved"));
  }

  /** Foundry's Application provides _renderInner which uses template. We override
   *  to build the HTML string ourselves since we don't ship a template file. */
  async _renderInner(data) {
    const state = this._readState();
    const isGM = !!game.user?.isGM;
    const html = isGM ? this._renderGM(state) : this._renderPlayer(state);
    return $(html);
  }

  _renderGM(s) {
    const upgrades = s.upgrades || [];
    return `
      <form class="op-ship-form">
        <div class="opsh-grid">
          <div class="field">
            <label>${game.i18n.localize("OPSH.ShipName")}</label>
            <input type="text" name="name" value="${escapeHtml(s.name)}" />
          </div>
          <div class="field">
            <label>${game.i18n.localize("OPSH.Captain")}</label>
            <input type="text" name="captain" value="${escapeHtml(s.captain)}" />
          </div>
        </div>

        <div class="opsh-grid">
          <div class="field">
            <label>${game.i18n.localize("OPSH.Hull")}</label>
            <select name="hull">${HULL_OPTIONS.map(o =>
              `<option value="${o.id}" ${o.id === s.hull ? "selected" : ""}>${escapeHtml(o.label)}</option>`
            ).join("")}</select>
          </div>
          <div class="field">
            <label>${game.i18n.localize("OPSH.Condition")}</label>
            <select name="condition">${CONDITION_OPTIONS.map(o =>
              `<option value="${o.id}" ${o.id === s.condition ? "selected" : ""}>${escapeHtml(o.label)}</option>`
            ).join("")}</select>
          </div>
          <div class="field">
            <label>${game.i18n.localize("OPSH.Rarity")}</label>
            <select name="rarity">${RARITY_OPTIONS.map(o =>
              `<option value="${o.id}" ${o.id === s.rarity ? "selected" : ""}>${escapeHtml(o.label)}</option>`
            ).join("")}</select>
          </div>
        </div>

        <fieldset class="opsh-fieldset">
          <legend>${game.i18n.localize("OPSH.Stats")}</legend>
          <div class="opsh-grid opsh-grid-5">
            <div class="field"><label>${game.i18n.localize("OPSH.HP")}</label>
              <input type="number" name="stats.hp" value="${s.stats?.hp ?? 0}" /></div>
            <div class="field"><label>${game.i18n.localize("OPSH.AC")}</label>
              <input type="number" name="stats.ac" value="${s.stats?.ac ?? 0}" /></div>
            <div class="field"><label>${game.i18n.localize("OPSH.Speed")}</label>
              <input type="number" name="stats.speed" value="${s.stats?.speed ?? 0}" /></div>
            <div class="field"><label>${game.i18n.localize("OPSH.Cargo")}</label>
              <input type="number" name="stats.cargo" value="${s.stats?.cargo ?? 0}" /></div>
            <div class="field"><label>${game.i18n.localize("OPSH.Crew")}</label>
              <input type="number" name="stats.crew" value="${s.stats?.crew ?? 0}" /></div>
          </div>
        </fieldset>

        <fieldset class="opsh-fieldset">
          <legend>${game.i18n.localize("OPSH.Upgrades")}</legend>
          <div class="opsh-upgrades" data-upgrades>
            ${upgrades.map((u, i) => this._renderUpgradeRow(u, i)).join("")}
          </div>
          <button type="button" class="opsh-btn" data-action="add-upgrade">+ ${game.i18n.localize("OPSH.AddUpgrade")}</button>
        </fieldset>

        <div class="field">
          <label>Total Cost (Belly)</label>
          <input type="number" name="totalCost" value="${s.totalCost ?? 0}" />
        </div>

        <div class="field">
          <label>${game.i18n.localize("OPSH.Notes")}</label>
          <textarea name="notes" rows="4">${escapeHtml(s.notes || "")}</textarea>
        </div>

        <div class="opsh-actions">
          <button type="button" class="opsh-btn opsh-btn-primary" data-action="save">${game.i18n.localize("OPSH.Save")}</button>
          <button type="button" class="opsh-btn" data-action="import">${game.i18n.localize("OPSH.ImportJson")}</button>
          <button type="button" class="opsh-btn" data-action="export">${game.i18n.localize("OPSH.ExportJson")}</button>
        </div>

        ${s.lastUpdated ? `<p class="opsh-meta">Last updated: ${escapeHtml(s.lastUpdated)}</p>` : ""}
      </form>
    `;
  }

  _renderUpgradeRow(u, i) {
    return `
      <div class="opsh-upgrade-row" data-i="${i}">
        <input type="text" name="upgrades.${i}.name" placeholder="Upgrade name" value="${escapeHtml(u?.name || "")}" />
        <input type="text" name="upgrades.${i}.notes" placeholder="Notes (slot, DC, effect)" value="${escapeHtml(u?.notes || "")}" />
        <button type="button" class="opsh-btn opsh-btn-xs" data-action="remove-upgrade" data-i="${i}">×</button>
      </div>
    `;
  }

  _renderPlayer(s) {
    if (!s.name && !s.hull) {
      return `<div class="opsh-empty">${game.i18n.localize("OPSH.NoShip")}</div>`;
    }
    const hullLabel = HULL_OPTIONS.find(h => h.id === s.hull)?.label || s.hull;
    const condLabel = CONDITION_OPTIONS.find(c => c.id === s.condition)?.label || s.condition;
    const rarLabel = RARITY_OPTIONS.find(r => r.id === s.rarity)?.label || s.rarity;
    const upgradesHtml = (s.upgrades || []).length
      ? `<ul class="opsh-upgrade-list">${s.upgrades.map(u =>
          `<li><strong>${escapeHtml(u.name)}</strong>${u.notes ? ` — <em>${escapeHtml(u.notes)}</em>` : ""}</li>`
        ).join("")}</ul>`
      : `<p class="opsh-empty">No upgrades installed.</p>`;
    return `
      <div class="opsh-dashboard">
        <header class="opsh-header">
          <h2>${escapeHtml(s.name || "Unnamed Ship")}</h2>
          <p class="opsh-sub">Captain: <strong>${escapeHtml(s.captain || "—")}</strong></p>
        </header>

        <div class="opsh-grid opsh-grid-3">
          <div class="opsh-pill"><label>Hull</label><span>${escapeHtml(hullLabel)}</span></div>
          <div class="opsh-pill"><label>Condition</label><span>${escapeHtml(condLabel)}</span></div>
          <div class="opsh-pill"><label>Rarity</label><span class="opsh-rar opsh-rar-${escapeHtml(s.rarity)}">${escapeHtml(rarLabel)}</span></div>
        </div>

        <fieldset class="opsh-fieldset opsh-stats-display">
          <legend>${game.i18n.localize("OPSH.Stats")}</legend>
          <div class="opsh-grid opsh-grid-5">
            <div class="opsh-stat"><label>HP</label><span>${s.stats?.hp ?? "—"}</span></div>
            <div class="opsh-stat"><label>AC</label><span>${s.stats?.ac ?? "—"}</span></div>
            <div class="opsh-stat"><label>Speed</label><span>${s.stats?.speed ?? "—"}</span></div>
            <div class="opsh-stat"><label>Cargo</label><span>${s.stats?.cargo ?? "—"}</span></div>
            <div class="opsh-stat"><label>Crew</label><span>${s.stats?.crew ?? "—"}</span></div>
          </div>
        </fieldset>

        <fieldset class="opsh-fieldset">
          <legend>${game.i18n.localize("OPSH.Upgrades")}</legend>
          ${upgradesHtml}
        </fieldset>

        ${s.notes ? `<fieldset class="opsh-fieldset"><legend>Notes</legend><p>${escapeHtml(s.notes).replace(/\n/g, "<br/>")}</p></fieldset>` : ""}

        <p class="opsh-meta">Total cost: ฿${(s.totalCost || 0).toLocaleString()}${s.lastUpdated ? ` · Updated ${escapeHtml(s.lastUpdated)}` : ""}</p>
      </div>
    `;
  }

  activateListeners(html) {
    super.activateListeners(html);
    const root = (html instanceof HTMLElement) ? html : (html[0] || html.get?.(0));
    if (!root) return;

    if (!game.user.isGM) return; // Players see read-only.

    root.querySelectorAll("[data-action]").forEach(btn => {
      btn.addEventListener("click", async (ev) => {
        const action = ev.currentTarget.dataset.action;
        if (action === "save") {
          const state = this._collectFormState(root);
          await this._saveState(state);
          this.render(false);
        } else if (action === "add-upgrade") {
          const state = this._collectFormState(root);
          state.upgrades.push({ name: "", notes: "" });
          await this._saveState(state);
          this.render(false);
        } else if (action === "remove-upgrade") {
          const i = parseInt(ev.currentTarget.dataset.i, 10);
          const state = this._collectFormState(root);
          state.upgrades.splice(i, 1);
          await this._saveState(state);
          this.render(false);
        } else if (action === "import") {
          this._promptImport();
        } else if (action === "export") {
          this._exportJson();
        }
      });
    });
  }

  _collectFormState(root) {
    const fd = new FormData(root.querySelector("form"));
    const state = foundry.utils.deepClone(this._readState());
    state.name = fd.get("name") || "";
    state.captain = fd.get("captain") || "";
    state.hull = fd.get("hull") || "caravel";
    state.condition = fd.get("condition") || "standard";
    state.rarity = fd.get("rarity") || "uncommon";
    state.totalCost = Number(fd.get("totalCost") || 0);
    state.notes = fd.get("notes") || "";
    state.stats = {
      hp: Number(fd.get("stats.hp") || 0),
      ac: Number(fd.get("stats.ac") || 0),
      speed: Number(fd.get("stats.speed") || 0),
      cargo: Number(fd.get("stats.cargo") || 0),
      crew: Number(fd.get("stats.crew") || 0),
    };
    // Upgrades — read by name pattern
    const upgrades = [];
    const upgradeRows = root.querySelectorAll(".opsh-upgrade-row");
    upgradeRows.forEach((row, i) => {
      const name = row.querySelector(`input[name="upgrades.${i}.name"]`)?.value || "";
      const notes = row.querySelector(`input[name="upgrades.${i}.notes"]`)?.value || "";
      if (name || notes) upgrades.push({ name, notes });
    });
    state.upgrades = upgrades;
    return state;
  }

  async _promptImport() {
    const html = `
      <div>
        <p>${game.i18n.localize("OPSH.ImportJsonHint")}</p>
        <textarea id="opsh-import-blob" rows="12" style="width:100%; font-family:monospace; font-size:12px;"
          placeholder='{"format":"op-ship-helm/v1", ...}'></textarea>
      </div>
    `;
    const dialog = await Dialog.prompt({
      title: game.i18n.localize("OPSH.ImportJson"),
      content: html,
      label: "Import",
      callback: async (h) => {
        const text = h.querySelector("#opsh-import-blob")?.value || "";
        try {
          const obj = JSON.parse(text);
          const state = this._fromImport(obj);
          await this._saveState(state);
          this.render(false);
          ui.notifications?.info("Ship imported from toolkit JSON.");
        } catch (err) {
          ui.notifications?.error("Could not parse JSON: " + err.message);
        }
      },
    });
  }

  _fromImport(obj) {
    // Accept either the toolkit's op-ship-helm/v1 shape OR a raw shipState object.
    const base = foundry.utils.deepClone(this._readState());
    if (obj.format === "op-ship-helm/v1") {
      base.name = obj.name ?? base.name;
      base.hull = obj.hull ?? base.hull;
      base.condition = obj.condition ?? base.condition;
      base.upgrades = obj.upgrades ?? base.upgrades;
      base.stats = foundry.utils.mergeObject(base.stats, obj.stats || {});
      base.totalCost = obj.totalCost ?? base.totalCost;
      base.notes = obj.notes ?? base.notes;
      // rarity is optional in import; default to legendary if hull is yonko, else keep
      if (obj.rarity) base.rarity = obj.rarity;
    } else {
      foundry.utils.mergeObject(base, obj);
    }
    return base;
  }

  _exportJson() {
    const s = this._readState();
    const payload = {
      format: "op-ship-helm/v1",
      name: s.name,
      hull: s.hull,
      condition: s.condition,
      rarity: s.rarity,
      stats: s.stats,
      upgrades: s.upgrades,
      totalCost: s.totalCost,
      notes: s.notes,
      exportedAt: new Date().toISOString(),
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${(s.name || "ship").replace(/[^a-z0-9]+/gi, "-").toLowerCase()}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    ui.notifications?.info("Ship JSON downloaded.");
  }
}

/* ------------------------------------------------------------------ *
 * Utilities
 * ------------------------------------------------------------------ */

function escapeHtml(s) {
  if (s == null) return "";
  return String(s)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}
