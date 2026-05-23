# One Piece Ship Helm

A Foundry VTT v13 module that gives a One Piece D&D 5e campaign a shared
crew-ship dashboard. The GM controls hull, condition, upgrades, and stats;
players see a polished read-only view that updates live whenever the GM
saves.

Designed to pair with the **One Piece D&D 5e GM Toolkit** (the standalone
HTML app). Ships exported from the toolkit can be pasted directly into the
helm.

## Features

- **GM-only edit, player read-only.** The GM sees a full form for hull,
  condition, rarity, stats, upgrades, cost, and notes. Players see the same
  data as a clean dashboard.
- **Live socket updates.** When the GM hits Save, every player with the helm
  open re-renders instantly. No need to close and reopen the window.
- **Toolkit JSON import.** Paste the JSON produced by the toolkit's
  "Export Ship to Foundry" button. Fields populate automatically.
- **World-scoped storage.** One ship per world, stored in a world setting.
- **No system dependency.** Works with any game system on Foundry v13.

## Install

In Foundry VTT → **Game Settings → Add-on Modules → Install Module** and
paste this manifest URL:

```
https://raw.githubusercontent.com/YokyRL/op-ship-helm/main/module.json
```

Then enable the module in **Manage Modules**.

## Usage

There are three ways to open the helm:

1. **Token Controls** — A new anchor icon appears in the token controls
   sidebar of any scene.
2. **Module settings menu** — `Game Settings → Configure Settings → Module
   Settings → One Piece Ship Helm → Open Ship Helm`.
3. **Macro** — Create a script macro with:
   ```js
   OPShipHelm.open();
   ```

### Importing from the toolkit

In the toolkit, build the ship in the Ship Builder tab, click **Export to
Foundry**, then copy the JSON. In Foundry, open the Ship Helm, click
**Import Toolkit JSON**, paste, and confirm.

## Compatibility

- **Foundry**: v13 (verified). Earlier versions are not supported.
- **Systems**: Any. The module does not modify Actors, Items, or scenes.

## License & credits

Built for Taj Hunter's One Piece D&D 5e campaign. Pair with the
[One Piece 5e Sheet](https://github.com/YokyRL/one-piece-5e-sheet) module
for a complete table setup.
