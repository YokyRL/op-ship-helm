# Changelog

## 1.0.0 — 2026-05-22

Initial release.

- GM-only edit form for ship hull, condition, rarity, stats, upgrades,
  cost, and notes.
- Player read-only ship dashboard with live socket updates on GM save.
- Import / export JSON compatible with the One Piece D&D 5e GM Toolkit
  (op-ship-helm/v1 format).
- World-scoped storage (one ship per world).
- Token Controls sidebar button and module-settings menu entry.
- Global helper: `OPShipHelm.open()`, `OPShipHelm.state()`.
