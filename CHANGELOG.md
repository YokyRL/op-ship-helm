# Changelog

## v1.1.0 — 2026-05-23
- **Fixed**: Save button now works (replaced broken `new FormData(form)` with manual field reads).
- **Fixed**: Helm window no longer opens twice when clicking the scene-controls anchor icon (debounced + de-duplicated).
- **Fixed**: Import dialog no longer uses the deprecated V1 Dialog API. Replaced with a custom modal overlay.
- **New**: Berries are now **auto-calculated** from hull base × condition multiplier + sum of upgrade costs (mirrors the toolkit's math exactly).
- **New**: Every hull has a fixed number of **Upgrade Slots**. Each slot is a dropdown of all canon upgrades (cost + slot weight + description shown inline).
- **New**: **Rooms** — every ship has a hull-appropriate room count by default. GM can rename rooms, assign occupants, and add/remove rooms freely.
- **New**: GM "Reset Defaults" button.
- **New**: Total cost (sell value) is displayed prominently in both GM and player views.
- **New**: Hull change resets slots and rooms to that hull's defaults.
- **Improved**: All dropdowns/inputs widened, padded, and given high-contrast colors. No more clipped option text.
- **Improved**: Player view shows total ship value, full upgrade descriptions with cost chips, and a clean room grid.
- **Improved**: Re-opening the helm focuses the existing window instead of stacking duplicates.

## v1.0.0 — Initial release
- GM-only edit, player read-only ship dashboard.
- Live socket sync.
- JSON import/export compatible with op-toolkit-v7 ship builder.
