/* One Piece Ship Helm — Foundry VTT v13 module (v1.1.0)
 *
 * GM-only edit, player read-only crew ship dashboard with live socket updates.
 * Uses the canon ship data from the One Piece D&D Toolkit so Berry totals,
 * hull stats, and upgrade options stay in sync.
 *
 * Storage: world-scope game setting "shipState" (JSON object).
 * Socket:  "module.op-ship-helm" channel; emits { type: "ship-updated", state }
 *          on GM save; all clients with the helm open re-render automatically.
 */

const MODULE_ID = "op-ship-helm";
const SOCKET_NAME = `module.${MODULE_ID}`;

/* ------------------------------------------------------------------ *
 * Canon ship data (mirrors op-toolkit-v7/parts/03-data.js)
 * ------------------------------------------------------------------ */

const HULLS = [
  { id: "sloop",         name: "Sloop",              cost: 5e6,   hp: 60,  ac: 13, speed: 35, cargo: 5,   crew: 3,   slots: 2, rooms: 3, desc: "Small, fast, agile. One mast." },
  { id: "caravel",       name: "Caravel",            cost: 12e6,  hp: 100, ac: 14, speed: 30, cargo: 15,  crew: 8,   slots: 3, rooms: 5, desc: "Classic explorer vessel. Good range, moderate cargo." },
  { id: "brigantine",    name: "Brigantine",         cost: 25e6,  hp: 140, ac: 14, speed: 32, cargo: 25,  crew: 15,  slots: 4, rooms: 7, desc: "Two-masted pirate staple. Balanced speed and firepower." },
  { id: "frigate",       name: "Frigate",            cost: 60e6,  hp: 200, ac: 15, speed: 28, cargo: 50,  crew: 30,  slots: 5, rooms: 10, desc: "Warship class. Heavy cannons, durable hull." },
  { id: "galleon",       name: "Galleon",            cost: 150e6, hp: 280, ac: 16, speed: 22, cargo: 100, crew: 60,  slots: 6, rooms: 14, desc: "Heavy trading/war vessel. Massive cargo." },
  { id: "warship",       name: "Marine Warship",     cost: 300e6, hp: 400, ac: 17, speed: 25, cargo: 80,  crew: 120, slots: 7, rooms: 18, desc: "Military-grade armored hull, broadside cannons." },
  { id: "supernovaship", name: "Supernova Flagship", cost: 800e6, hp: 600, ac: 18, speed: 30, cargo: 150, crew: 200, slots: 9, rooms: 24, desc: "Yonkō tier. Custom-built. Iconic and feared." },
];

const CONDITIONS = [
  { id: "battered",   name: "Battered",   costMult: 0.75, hpMult: 0.85, speedMod: -5, acMod: -1, desc: "Worn ship. Cheap but compromised." },
  { id: "standard",   name: "Standard",   costMult: 1,    hpMult: 1,    speedMod: 0,  acMod: 0,  desc: "Normal shipyard build." },
  { id: "sturdy",     name: "Sturdy",     costMult: 1.25, hpMult: 1.15, speedMod: 0,  acMod: 1,  desc: "Reinforced hull." },
  { id: "swift",      name: "Swift",      costMult: 1.5,  hpMult: 1,    speedMod: 5,  acMod: 0,  desc: "Optimized for speed." },
  { id: "masterwork", name: "Masterwork", costMult: 2,    hpMult: 1.25, speedMod: 5,  acMod: 1,  desc: "Master craftsman's work." },
  { id: "legendary",  name: "Legendary",  costMult: 3,    hpMult: 1.4,  speedMod: 10, acMod: 2,  desc: "Famous shipwright's signature vessel." },
];

const UPGRADES = [
  { id: "paint",       name: "Custom Painted Hull",            slots: 0, cost: 2e6,    desc: "Bold paint job. +2 Intimidation for crew." },
  { id: "hidden",      name: "Hidden Cannon Ports",            slots: 1, cost: 8e6,    desc: "Concealed broadside cannons. +1d8 surprise per side." },
  { id: "smuggler",    name: "Underground Smuggler's Hold",    slots: 2, cost: 15e6,   desc: "Hidden cargo hold. Detect DC 20. Holds 5 tons." },
  { id: "ram",         name: "Reinforced Ram Bow",             slots: 1, cost: 20e6,   desc: "Iron-shod ram. Ram attacks deal 6d10 bludgeoning." },
  { id: "logpose",     name: "Log Pose Navigation Suite",      slots: 0, cost: 5e6,    desc: "Calibrated for Grand Line. Navigation DC -3." },
  { id: "provisions",  name: "Last-Port Provision Hold",       slots: 1, cost: 3e6,    desc: "Pre-stocked. Provisions 90 days, water 60 days." },
  { id: "crowsnest",   name: "Crow's Nest Observatory",        slots: 0, cost: 4e6,    desc: "Extended crow's nest. Perception +4 at sea." },
  { id: "steam",       name: "Alchemical Engine (Steam)",      slots: 2, cost: 40e6,   desc: "Steam-powered auxiliary. Speed +8." },
  { id: "medbay",      name: "Medical Bay",                    slots: 1, cost: 6e6,    desc: "Surgery suite. Healer's Kit free, medicine +3." },
  { id: "forge",       name: "Blacksmith Forge",               slots: 2, cost: 25e6,   desc: "Repair weapons/armor in port." },
  { id: "aquarium",    name: "Aquarium Hold (Sea King)",       slots: 1, cost: 50e6,   desc: "Houses a small Sea King for emergency propulsion." },
  { id: "seastone",    name: "Seastone Keel Lining",           slots: 1, cost: 80e6,   desc: "Repels Sea Kings passively within 200 ft." },
  { id: "brass",       name: "Mirror-Polished Brass Cannons",  slots: 0, cost: 3e6,    desc: "+1 Intimidation. Prestige cosmetic." },
  { id: "logbook",     name: "Pre-Sealed Logbook",             slots: 0, cost: 500e3,  desc: "Gov-issued Log Pose stand. Required for GL nav." },
];

const RARITIES = [
  { id: "common",    label: "Common" },
  { id: "uncommon",  label: "Uncommon" },
  { id: "rare",      label: "Rare" },
  { id: "legendary", label: "Legendary" },
  { id: "mythic",    label: "Mythic / Yonkō-tier" },
];

const DEFAULT_HULL = HULLS.find(h => h.id === "caravel");

const DEFAULT_STATE = {
  name: "",
  captain: "",
  hull: "caravel",
  condition: "standard",
  rarity: "uncommon",
  upgradeSlots: makeEmptySlots(DEFAULT_HULL.slots),
  rooms: makeDefaultRooms(DEFAULT_HULL.rooms),
  notes: "",
  lastUpdated: null,
};

function makeEmptySlots(n) {
  return Array.from({ length: n }, () => ({ upgradeId: "" }));
}
function makeDefaultRooms(n) {
  const names = ["Captain's Quarters", "Galley", "Crew Quarters", "Navigation Room", "Storage Hold", "Sick Bay", "Armory", "Bath House", "Lookout Cabin", "Workshop"];
  return Array.from({ length: n }, (_, i) => ({ name: names[i] || `Room ${i + 1}`, occupant: "" }));
}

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

  game.settings.registerMenu(MODULE_ID, "openHelm", {
    name: game.i18n.localize("OPSH.OpenShip"),
    label: game.i18n.localize("OPSH.OpenShip"),
    hint: game.i18n.localize("OPSH.OpenShipHint"),
    icon: "fas fa-anchor",
    type: ShipHelmMenuShim,
    restricted: false,
  });

  console.log(`[${MODULE_ID}] init complete (v1.1.0)`);
});

/* ------------------------------------------------------------------ *
 * Ready: wire socket + scene controls button
 * ------------------------------------------------------------------ */

Hooks.once("ready", () => {
  game.socket.on(SOCKET_NAME, (payload) => {
    if (payload?.type === "ship-updated") {
      for (const app of Object.values(ui.windows || {})) {
        if (app instanceof ShipHelmApp) app.render(false);
      }
    }
  });

  globalThis.OPShipHelm = {
    open() {
      // Reuse existing helm window if one is already open.
      for (const app of Object.values(ui.windows || {})) {
        if (app instanceof ShipHelmApp) { app.bringToTop(); return app; }
      }
      const app = new ShipHelmApp();
      app.render(true);
      return app;
    },
    state() { return game.settings.get(MODULE_ID, "shipState"); },
  };

  console.log(`[${MODULE_ID}] ready. Open the helm with: OPShipHelm.open()`);
});

/* Add a token-controls button. v13 fires both onClick and onChange for tools,
   so we attach ONLY one (onChange in v13+, onClick on older) and guard with a
   debounce flag to prevent double-open. */
Hooks.on("getSceneControlButtons", (controls) => {
  const tokenGroup = Array.isArray(controls)
    ? controls.find((c) => c.name === "token")
    : controls?.tokens;
  if (!tokenGroup) return;

  let opening = false;
  const openOnce = () => {
    if (opening) return;
    opening = true;
    setTimeout(() => { opening = false; }, 250);
    globalThis.OPShipHelm.open();
  };

  const newTool = {
    name: "op-ship-helm",
    title: game.i18n.localize("OPSH.OpenShip"),
    icon: "fas fa-anchor",
    button: true,
    visible: true,
    onClick: openOnce,
    onChange: openOnce,
  };
  if (Array.isArray(tokenGroup.tools)) {
    if (!tokenGroup.tools.some(t => t.name === "op-ship-helm")) tokenGroup.tools.push(newTool);
  } else {
    tokenGroup.tools[newTool.name] = newTool;
  }
});

/* ------------------------------------------------------------------ *
 * Settings menu shim
 * ------------------------------------------------------------------ */

class ShipHelmMenuShim extends FormApplication {
  render() { globalThis.OPShipHelm.open(); return this; }
}

/* ------------------------------------------------------------------ *
 * The Ship Helm window
 * ------------------------------------------------------------------ */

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
      template: null,
      width: 880,
      height: 780,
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

  _readState() {
    const raw = game.settings.get(MODULE_ID, "shipState") || {};
    const merged = foundry.utils.mergeObject(foundry.utils.deepClone(DEFAULT_STATE), raw, { inplace: false });
    // Backward compat: if old state has upgrades[] but no upgradeSlots, migrate.
    if (!Array.isArray(merged.upgradeSlots)) {
      const hull = HULLS.find(h => h.id === merged.hull) || DEFAULT_HULL;
      merged.upgradeSlots = makeEmptySlots(hull.slots);
    }
    if (!Array.isArray(merged.rooms)) {
      const hull = HULLS.find(h => h.id === merged.hull) || DEFAULT_HULL;
      merged.rooms = makeDefaultRooms(hull.rooms);
    }
    return merged;
  }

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

  /** Compute derived stats and total Berry cost. */
  _derive(state) {
    const hull = HULLS.find(h => h.id === state.hull) || DEFAULT_HULL;
    const cond = CONDITIONS.find(c => c.id === state.condition) || CONDITIONS[1];

    const stats = {
      hp: Math.round(hull.hp * cond.hpMult),
      ac: hull.ac + cond.acMod,
      speed: hull.speed + cond.speedMod,
      cargo: hull.cargo,
      crew: hull.crew,
    };

    const baseCost = hull.cost * cond.costMult;
    let upgradeCost = 0;
    let slotsUsed = 0;
    const filledUpgrades = [];
    for (const slot of (state.upgradeSlots || [])) {
      if (!slot.upgradeId) continue;
      const u = UPGRADES.find(x => x.id === slot.upgradeId);
      if (!u) continue;
      upgradeCost += u.cost;
      slotsUsed += u.slots;
      filledUpgrades.push(u);
    }
    return { hull, cond, stats, baseCost, upgradeCost, totalCost: baseCost + upgradeCost, slotsUsed, filledUpgrades };
  }

  async _renderInner(_data) {
    const state = this._readState();
    const isGM = !!game.user?.isGM;
    const html = isGM ? this._renderGM(state) : this._renderPlayer(state);
    return $(html);
  }

  /* ============================ GM VIEW ============================ */
  _renderGM(s) {
    const d = this._derive(s);
    const upgradeOptions = `<option value="">— empty slot —</option>` + UPGRADES.map(u =>
      `<option value="${u.id}">${escapeHtml(u.name)} · ${fmtBerry(u.cost)}${u.slots ? ` · ${u.slots} slot${u.slots > 1 ? "s" : ""}` : ""}</option>`
    ).join("");

    const slotRows = (s.upgradeSlots || []).map((slot, i) => {
      const u = UPGRADES.find(x => x.id === slot.upgradeId);
      return `
        <div class="opsh-slot-row" data-i="${i}">
          <span class="opsh-slot-label">Slot ${i + 1}</span>
          <select name="upgradeSlot_${i}" data-slot="${i}" class="opsh-slot-select">
            ${upgradeOptions.replace(`value="${slot.upgradeId}"`, `value="${slot.upgradeId}" selected`)}
          </select>
          <span class="opsh-slot-meta">${u ? escapeHtml(u.desc) : "<em>(empty)</em>"}</span>
          <button type="button" class="opsh-btn opsh-btn-xs opsh-btn-danger" data-action="remove-slot" data-i="${i}">×</button>
        </div>
      `;
    }).join("");

    const roomRows = (s.rooms || []).map((r, i) => `
      <div class="opsh-room-row" data-i="${i}">
        <span class="opsh-room-num">#${i + 1}</span>
        <input type="text" data-room-field="name" data-i="${i}" placeholder="Room name" value="${escapeHtml(r.name || "")}" />
        <input type="text" data-room-field="occupant" data-i="${i}" placeholder="Occupant / use" value="${escapeHtml(r.occupant || "")}" />
        <button type="button" class="opsh-btn opsh-btn-xs opsh-btn-danger" data-action="remove-room" data-i="${i}">×</button>
      </div>
    `).join("");

    return `
      <form class="op-ship-form" autocomplete="off" onsubmit="return false;">
        <div class="opsh-grid opsh-grid-2">
          <div class="field">
            <label>${game.i18n.localize("OPSH.ShipName")}</label>
            <input type="text" data-field="name" value="${escapeHtml(s.name)}" />
          </div>
          <div class="field">
            <label>${game.i18n.localize("OPSH.Captain")}</label>
            <input type="text" data-field="captain" value="${escapeHtml(s.captain)}" />
          </div>
        </div>

        <div class="opsh-grid opsh-grid-3">
          <div class="field">
            <label>${game.i18n.localize("OPSH.Hull")}</label>
            <select data-field="hull">${HULLS.map(o =>
              `<option value="${o.id}" ${o.id === s.hull ? "selected" : ""}>${escapeHtml(o.name)} — ${fmtBerry(o.cost)}</option>`
            ).join("")}</select>
          </div>
          <div class="field">
            <label>${game.i18n.localize("OPSH.Condition")}</label>
            <select data-field="condition">${CONDITIONS.map(o =>
              `<option value="${o.id}" ${o.id === s.condition ? "selected" : ""}>${escapeHtml(o.name)} (×${o.costMult})</option>`
            ).join("")}</select>
          </div>
          <div class="field">
            <label>${game.i18n.localize("OPSH.Rarity")}</label>
            <select data-field="rarity">${RARITIES.map(o =>
              `<option value="${o.id}" ${o.id === s.rarity ? "selected" : ""}>${escapeHtml(o.label)}</option>`
            ).join("")}</select>
          </div>
        </div>

        <fieldset class="opsh-fieldset">
          <legend>${game.i18n.localize("OPSH.Stats")} (auto)</legend>
          <div class="opsh-statgrid">
            <div class="opsh-stat"><label>HP</label><span>${d.stats.hp}</span></div>
            <div class="opsh-stat"><label>AC</label><span>${d.stats.ac}</span></div>
            <div class="opsh-stat"><label>Speed</label><span>${d.stats.speed} ft.</span></div>
            <div class="opsh-stat"><label>Cargo</label><span>${d.stats.cargo}t</span></div>
            <div class="opsh-stat"><label>Crew</label><span>${d.stats.crew}</span></div>
          </div>
          <p class="opsh-flavor">${escapeHtml(d.hull.desc)} · ${escapeHtml(d.cond.desc)}</p>
        </fieldset>

        <fieldset class="opsh-fieldset">
          <legend>Upgrade Slots (${s.upgradeSlots.length} · ${d.slotsUsed} slot-pts used)</legend>
          <div class="opsh-slot-list">${slotRows || `<p class="opsh-empty">No slots. Add one below.</p>`}</div>
          <div class="opsh-actions">
            <button type="button" class="opsh-btn" data-action="add-slot">+ Add Upgrade Slot</button>
          </div>
        </fieldset>

        <fieldset class="opsh-fieldset">
          <legend>Rooms (${s.rooms.length})</legend>
          <div class="opsh-room-list">${roomRows || `<p class="opsh-empty">No rooms. Add some below.</p>`}</div>
          <div class="opsh-actions">
            <button type="button" class="opsh-btn" data-action="add-room">+ Add Room</button>
          </div>
        </fieldset>

        <fieldset class="opsh-fieldset opsh-cost-panel">
          <legend>💰 Berries (auto-calculated)</legend>
          <div class="opsh-cost-grid">
            <div><label>Hull base</label><span>${fmtBerry(d.hull.cost)}</span></div>
            <div><label>× Condition</label><span>×${d.cond.costMult}</span></div>
            <div><label>Hull after cond.</label><span>${fmtBerry(d.baseCost)}</span></div>
            <div><label>Upgrades total</label><span>${fmtBerry(d.upgradeCost)}</span></div>
            <div class="opsh-cost-total"><label>SELL / TOTAL</label><span>${fmtBerry(d.totalCost)}</span></div>
          </div>
        </fieldset>

        <div class="field">
          <label>${game.i18n.localize("OPSH.Notes")}</label>
          <textarea data-field="notes" rows="3">${escapeHtml(s.notes || "")}</textarea>
        </div>

        <div class="opsh-actions opsh-actions-main">
          <button type="button" class="opsh-btn opsh-btn-primary" data-action="save">${game.i18n.localize("OPSH.Save")}</button>
          <button type="button" class="opsh-btn" data-action="import">${game.i18n.localize("OPSH.ImportJson")}</button>
          <button type="button" class="opsh-btn" data-action="export">${game.i18n.localize("OPSH.ExportJson")}</button>
          <button type="button" class="opsh-btn opsh-btn-danger" data-action="reset">Reset Defaults</button>
        </div>

        ${s.lastUpdated ? `<p class="opsh-meta">Last updated: ${escapeHtml(formatDate(s.lastUpdated))}</p>` : ""}
      </form>
    `;
  }

  /* ========================== PLAYER VIEW ========================== */
  _renderPlayer(s) {
    const d = this._derive(s);
    if (!s.name && !s.hull) {
      return `<div class="opsh-empty">${game.i18n.localize("OPSH.NoShip")}</div>`;
    }
    const upgradesHtml = d.filledUpgrades.length
      ? `<ul class="opsh-upgrade-list">${d.filledUpgrades.map(u =>
          `<li><strong>${escapeHtml(u.name)}</strong> <span class="opsh-cost-chip">${fmtBerry(u.cost)}</span><br/><em>${escapeHtml(u.desc)}</em></li>`
        ).join("")}</ul>`
      : `<p class="opsh-empty">No upgrades installed.</p>`;

    const roomsHtml = (s.rooms || []).length
      ? `<div class="opsh-room-grid">${s.rooms.map((r, i) =>
          `<div class="opsh-room-card"><label>#${i + 1} · ${escapeHtml(r.name || "Room")}</label><span>${escapeHtml(r.occupant || "—")}</span></div>`
        ).join("")}</div>`
      : `<p class="opsh-empty">No rooms assigned.</p>`;

    const rarityLabel = RARITIES.find(r => r.id === s.rarity)?.label || s.rarity;

    return `
      <div class="opsh-dashboard">
        <header class="opsh-header">
          <h2>${escapeHtml(s.name || "Unnamed Ship")}</h2>
          <p class="opsh-sub">Captain: <strong>${escapeHtml(s.captain || "—")}</strong></p>
        </header>

        <div class="opsh-grid opsh-grid-3">
          <div class="opsh-pill"><label>Hull</label><span>${escapeHtml(d.hull.name)}</span></div>
          <div class="opsh-pill"><label>Condition</label><span>${escapeHtml(d.cond.name)}</span></div>
          <div class="opsh-pill"><label>Rarity</label><span class="opsh-rar opsh-rar-${escapeHtml(s.rarity)}">${escapeHtml(rarityLabel)}</span></div>
        </div>

        <fieldset class="opsh-fieldset opsh-stats-display">
          <legend>${game.i18n.localize("OPSH.Stats")}</legend>
          <div class="opsh-statgrid">
            <div class="opsh-stat"><label>HP</label><span>${d.stats.hp}</span></div>
            <div class="opsh-stat"><label>AC</label><span>${d.stats.ac}</span></div>
            <div class="opsh-stat"><label>Speed</label><span>${d.stats.speed} ft.</span></div>
            <div class="opsh-stat"><label>Cargo</label><span>${d.stats.cargo}t</span></div>
            <div class="opsh-stat"><label>Crew</label><span>${d.stats.crew}</span></div>
          </div>
        </fieldset>

        <fieldset class="opsh-fieldset">
          <legend>${game.i18n.localize("OPSH.Upgrades")}</legend>
          ${upgradesHtml}
        </fieldset>

        <fieldset class="opsh-fieldset">
          <legend>Rooms</legend>
          ${roomsHtml}
        </fieldset>

        ${s.notes ? `<fieldset class="opsh-fieldset"><legend>Notes</legend><p>${escapeHtml(s.notes).replace(/\n/g, "<br/>")}</p></fieldset>` : ""}

        <p class="opsh-meta opsh-meta-cost">💰 Ship value (sell): <strong>${fmtBerry(d.totalCost)}</strong>${s.lastUpdated ? ` · Updated ${escapeHtml(formatDate(s.lastUpdated))}` : ""}</p>
      </div>
    `;
  }

  /* ============================ EVENTS ============================ */
  activateListeners(html) {
    super.activateListeners(html);
    const root = (html instanceof HTMLElement) ? html : (html[0] || html.get?.(0));
    if (!root) return;
    if (!game.user.isGM) return;

    // Field changes (input/select/textarea) → live-update state and re-render
    // for fields that affect cost/stats (hull, condition), otherwise just save.
    root.querySelectorAll("[data-field]").forEach(el => {
      el.addEventListener("change", async (ev) => {
        const field = ev.currentTarget.dataset.field;
        const state = this._collectFormState(root);
        if (field === "hull") {
          // Reset slots + rooms to match new hull's defaults.
          const hull = HULLS.find(h => h.id === state.hull) || DEFAULT_HULL;
          state.upgradeSlots = makeEmptySlots(hull.slots);
          state.rooms = makeDefaultRooms(hull.rooms);
        }
        await this._saveState(state);
        this.render(false);
      });
    });

    // Slot dropdown changes
    root.querySelectorAll(".opsh-slot-select").forEach(el => {
      el.addEventListener("change", async (ev) => {
        const i = parseInt(ev.currentTarget.dataset.slot, 10);
        const state = this._collectFormState(root);
        if (!state.upgradeSlots[i]) state.upgradeSlots[i] = { upgradeId: "" };
        state.upgradeSlots[i].upgradeId = ev.currentTarget.value;
        await this._saveState(state);
        this.render(false);
      });
    });

    // Room field changes (debounced via blur)
    root.querySelectorAll("[data-room-field]").forEach(el => {
      el.addEventListener("change", async (ev) => {
        const state = this._collectFormState(root);
        await this._saveState(state);
      });
    });

    // Action buttons
    root.querySelectorAll("[data-action]").forEach(btn => {
      btn.addEventListener("click", async (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        const action = ev.currentTarget.dataset.action;
        const state = this._collectFormState(root);

        if (action === "save") {
          await this._saveState(state);
          this.render(false);
        } else if (action === "add-slot") {
          state.upgradeSlots.push({ upgradeId: "" });
          await this._saveState(state);
          this.render(false);
        } else if (action === "remove-slot") {
          const i = parseInt(ev.currentTarget.dataset.i, 10);
          state.upgradeSlots.splice(i, 1);
          await this._saveState(state);
          this.render(false);
        } else if (action === "add-room") {
          state.rooms.push({ name: `Room ${state.rooms.length + 1}`, occupant: "" });
          await this._saveState(state);
          this.render(false);
        } else if (action === "remove-room") {
          const i = parseInt(ev.currentTarget.dataset.i, 10);
          state.rooms.splice(i, 1);
          await this._saveState(state);
          this.render(false);
        } else if (action === "import") {
          this._promptImport();
        } else if (action === "export") {
          this._exportJson();
        } else if (action === "reset") {
          const ok = await confirmDialog("Reset ship to defaults?", "This will erase the current ship state.");
          if (ok) {
            await this._saveState(foundry.utils.deepClone(DEFAULT_STATE));
            this.render(false);
          }
        }
      });
    });
  }

  _collectFormState(root) {
    const state = foundry.utils.deepClone(this._readState());
    const v = (sel) => root.querySelector(sel)?.value ?? "";
    state.name = v(`[data-field="name"]`);
    state.captain = v(`[data-field="captain"]`);
    state.hull = v(`[data-field="hull"]`) || "caravel";
    state.condition = v(`[data-field="condition"]`) || "standard";
    state.rarity = v(`[data-field="rarity"]`) || "uncommon";
    state.notes = v(`[data-field="notes"]`);

    // Upgrade slots
    const slotEls = root.querySelectorAll(".opsh-slot-select");
    state.upgradeSlots = Array.from(slotEls).map(el => ({ upgradeId: el.value || "" }));

    // Rooms
    const roomRows = root.querySelectorAll(".opsh-room-row");
    state.rooms = Array.from(roomRows).map(row => ({
      name: row.querySelector(`[data-room-field="name"]`)?.value || "",
      occupant: row.querySelector(`[data-room-field="occupant"]`)?.value || "",
    }));

    return state;
  }

  /* ----------------- Import / Export ----------------- */
  async _promptImport() {
    // Use a manual modal — avoids deprecated V1 Dialog API.
    const overlay = document.createElement("div");
    overlay.className = "opsh-modal-overlay";
    overlay.innerHTML = `
      <div class="opsh-modal">
        <h3>${game.i18n.localize("OPSH.ImportJson")}</h3>
        <p>${game.i18n.localize("OPSH.ImportJsonHint")}</p>
        <textarea id="opsh-import-blob" rows="14" placeholder='{"format":"op-ship-helm/v1", ...}'></textarea>
        <div class="opsh-actions">
          <button type="button" class="opsh-btn opsh-btn-primary" data-modal-action="ok">Import</button>
          <button type="button" class="opsh-btn" data-modal-action="cancel">Cancel</button>
        </div>
      </div>
    `;
    document.body.appendChild(overlay);

    const cleanup = () => overlay.remove();

    overlay.querySelector('[data-modal-action="cancel"]').addEventListener("click", cleanup);
    overlay.addEventListener("click", (e) => { if (e.target === overlay) cleanup(); });
    overlay.querySelector('[data-modal-action="ok"]').addEventListener("click", async () => {
      const text = overlay.querySelector("#opsh-import-blob")?.value || "";
      try {
        const obj = JSON.parse(text);
        const state = this._fromImport(obj);
        await this._saveState(state);
        this.render(false);
        ui.notifications?.info("Ship imported from toolkit JSON.");
        cleanup();
      } catch (err) {
        ui.notifications?.error("Could not parse JSON: " + err.message);
      }
    });
  }

  _fromImport(obj) {
    const base = foundry.utils.deepClone(this._readState());
    if (obj.format === "op-ship-helm/v1") {
      base.name = obj.name ?? base.name;
      base.captain = obj.captain ?? base.captain;
      base.hull = obj.hull ?? base.hull;
      base.condition = obj.condition ?? base.condition;
      base.notes = obj.notes ?? base.notes;
      if (obj.rarity) base.rarity = obj.rarity;

      // Reset slots/rooms to match the imported hull, then fill slots from the upgrades array.
      const hull = HULLS.find(h => h.id === base.hull) || DEFAULT_HULL;
      base.upgradeSlots = makeEmptySlots(hull.slots);
      base.rooms = makeDefaultRooms(hull.rooms);

      const incomingUpgrades = Array.isArray(obj.upgrades) ? obj.upgrades : [];
      // Toolkit exports upgrades as [{name, notes}]. Match by name → UPGRADES.id.
      let cursor = 0;
      for (const incoming of incomingUpgrades) {
        const u = UPGRADES.find(x => x.name === incoming.name || x.id === incoming.id);
        if (!u) continue;
        if (cursor >= base.upgradeSlots.length) base.upgradeSlots.push({ upgradeId: "" });
        base.upgradeSlots[cursor].upgradeId = u.id;
        cursor++;
      }
    } else {
      foundry.utils.mergeObject(base, obj);
    }
    return base;
  }

  _exportJson() {
    const s = this._readState();
    const d = this._derive(s);
    const payload = {
      format: "op-ship-helm/v1",
      name: s.name,
      captain: s.captain,
      hull: s.hull,
      condition: s.condition,
      rarity: s.rarity,
      stats: d.stats,
      upgrades: d.filledUpgrades.map(u => ({ id: u.id, name: u.name, notes: u.desc })),
      rooms: s.rooms,
      totalCost: d.totalCost,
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

function fmtBerry(n) {
  if (n == null || isNaN(n)) return "฿0";
  const x = Number(n);
  if (x >= 1e9) return `฿${(x / 1e9).toFixed(2)}B`;
  if (x >= 1e6) return `฿${(x / 1e6).toFixed(x >= 1e7 ? 0 : 1)}M`;
  if (x >= 1e3) return `฿${(x / 1e3).toFixed(0)}k`;
  return `฿${x.toLocaleString()}`;
}

function formatDate(iso) {
  try { return new Date(iso).toLocaleString(); } catch { return iso; }
}

async function confirmDialog(title, content) {
  return new Promise(resolve => {
    const overlay = document.createElement("div");
    overlay.className = "opsh-modal-overlay";
    overlay.innerHTML = `
      <div class="opsh-modal opsh-modal-sm">
        <h3>${escapeHtml(title)}</h3>
        <p>${escapeHtml(content)}</p>
        <div class="opsh-actions">
          <button type="button" class="opsh-btn opsh-btn-primary" data-c="ok">Confirm</button>
          <button type="button" class="opsh-btn" data-c="cancel">Cancel</button>
        </div>
      </div>
    `;
    document.body.appendChild(overlay);
    const close = (v) => { overlay.remove(); resolve(v); };
    overlay.querySelector('[data-c="ok"]').onclick = () => close(true);
    overlay.querySelector('[data-c="cancel"]').onclick = () => close(false);
    overlay.addEventListener("click", (e) => { if (e.target === overlay) close(false); });
  });
}
