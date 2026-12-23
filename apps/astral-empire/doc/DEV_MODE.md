# Astral Empire — Developer Mode & Debug Flags

Developer and testing modes are controlled via **URL query parameters**. Flags compose freely with `&` (for example, `?checkpoint=1&tick_rate=100`), and any active flag surfaces in the amber `#devModePill` badge next to the title in the header.

> **Note:** Files inside `apps/astral-empire/doc/` (including this guide) are excluded from both GitHub Pages and Cloudflare Pages preview deployments.

---

## Quick Reference

| Query Param | Accepted Values | Default | `localStorage` Behavior | Summary |
| :--- | :--- | :--- | :--- | :--- |
| `?unlock_all` | Bare (`?unlock_all`) or any value except `0`, `false`, `off` (case-insensitive) | Disabled | Does not mutate `state.tech` on load; starting upgrades or research on preview-unlocked items still persists normally. | Reveals and allows interacting with all buildings, resources, and tech nodes for preview. |
| `?tick_rate=N` | Positive number, clamped to `0.1`–`1000` | `1` | Normal save behavior. Only scales simulation speed per real second (not saved). | Multiplies how many in-game seconds pass per real second (UI interval `1s` default, clamped `100ms–1000ms`; economy ticks stay on `5s` in-game cadence). |
| `?checkpoint=<id>` | Integer ID registered in `DEV_CHECKPOINTS` (`1`, `2`, `3`, `4`) | Disabled | **Overwrites normal save (`astral_empire_save_v1`)** on load without reading or running offline catch-up. | Boots a fresh seeded planet directly into a pre-configured milestone checkpoint. |

Invalid or unrecognized values are safely ignored (for example, `?checkpoint=99`, `?checkpoint=abc`, or `?tick_rate=0`).

---

## Flag Details

### `?unlock_all`
- Unlocks visibility and interaction for all Tier-1 buildings, resource items (`Silicates`, `Volatiles`), tech tree nodes, and the **Solar** tab without modifying `state.tech` on initial load.
- Displays `Unlock All` in `#devModePill`.
- Starting a build or researching a node unlocked via preview saves that action to `localStorage` normally.

### `?tick_rate=N`
- Scales elapsed real time by `N` (`0.1` to `1000`) when advancing the simulation loop (`dtReal * tickRate`).
- UI refreshes every `1s` (`1000ms`) by default for smooth progress bars, scaling down to `100ms` at higher `tick_rate` values and staying capped at `1000ms` when `tick_rate < 1`. Main economy resource ticks remain on the discrete `5s` in-game cadence.
- Useful for fast-forwarding build/research timers (e.g. `?tick_rate=100` finishes a `120s` build in `1.2s` real time).
- Does **not** affect offline catch-up calculations when returning to a hidden tab or reloading a saved game.
- Displays `<N>× Tick` in `#devModePill` whenever `tickRate !== 1`.

### `?checkpoint=1` (Pre-Space Elevator)
Jumps directly to the end of Milestone 1 setup so the **Space Elevator** can be built immediately at 100% grid efficiency.

State initialized on load:
- **Buildings:**
  - `ferrite_miner`: **Lv 3** (`12 MW` draw)
  - `silicate_extractor`: **Lv 3** (`18 MW` draw)
  - `volatile_harvester`: **Lv 3** (`24 MW` draw)
  - `storage_depot`: **Lv 3** (`54,400` unified cap per resource)
  - `space_elevator`: **Lv 0** (`20 MW` draw once built, `elevatorEnabled: true`)
  - `solar`: dynamically set via `getRequiredSolarLevel()` to the **minimum integer level** that satisfies `BASE_POWER_SUPPLY + solar × 15 × powerMult >= 74 MW` (`54 MW` extractors + `20 MW` Space Elevator):
    - Standard `120%` (`1.2`) starter homeworlds receive **Lv 4** (`75.0 MW`); `getRequiredSolarLevel()` dynamically sizes any custom or non-starter `power` yield.
- **Technology:** All Tier-1 tech nodes researched (`silicates_and_storage`, `volatiles`, `space_elevator` set to `true`), `orbital_drop_pods: false`, `orbital_shipyard: false`, `techTabUnlocked: true`.
- **Resources & Stats:** Pre-seeded to the exact **Space Elevator Lv 1** cost (`17,000` Ferrite, `12,750` Silicates, `7,650` Volatiles, derived from `BUILDING_DEFS.space_elevator.getCost(0)` and clamped to storage cap). Totals mirror initial resources; `playTimeSeconds`, `manualClicks`, `tickAccumulator`, and `tickCount` reset to `0`.
- **Progress Flags:** `activeBuilds` / `activeTechBuilds` empty, `milestoneWon: false`, `milestoneWonAt: null`, `solarStation.unlocked: false`.

### `?checkpoint=2` (Post-Space Elevator & Orbital Uplift)
Starts immediately after Milestone 1 completion so you can test the **Solar** tab, **Solar Station** upgrades, and live **Space Elevator** orbital uplift right away.

State initialized on load:
- Applies Checkpoint 1 setup on Homeworld `Orbit a`, then sets:
  - `space_elevator`: **Lv 1** (`elevatorEnabled: true`)
  - Surface vaults filled to **Storage Depot Lv 3 cap** (`54,400` each), so uplift begins on the first `5s` tick.
  - `milestoneWon: true`, `milestoneWonAt: nowMs`.
  - `solarStation.unlocked: true` with starter orbital stockpile (`2,400 Fer / 1,400 Sil / 1,200 Vol`) and `1` docked Colony Ship.

### `?checkpoint=3` (Orbital Drop Pods Ready)
Starts with two colonized worlds and an active **Orbital Drop Pods** bay so you can test `30s` cargo drops, power shedding, receive filters, and drag-and-drop priority reordering immediately.

State initialized on load:
- Applies Checkpoint 2 setup on Homeworld `Orbit a`, then:
  - Colonizes `Orbit b` using the docked Colony Ship (`340 Fer` starter vault, `dropReceiveFilter` all `ON`).
  - Researches `orbital_drop_pods: true` (`orbital_shipyard: false`).
  - Sets Station buildings: `solar_satellites: 1` (`35.0 MW` total supply), `orbital_drop_pods: 1` (`15.0 MW` draw, `dropPodsEnabled: true`, `dropProgressSeconds: 0`).
  - Stocks Orbital Storage with `6,000 Fer / 4,000 Sil / 3,000 Vol` (enough for multiple drops while leaving headroom under the `11,900` Lv 0 cap for Space Elevator uplift).
  - Sets `dropPriorityOrder: [homeworld.id, orbitB.id]`.

### `?checkpoint=4` (Orbital Shipyard Online)
Starts with two developed worlds (each running Space Elevator Lv 1) and **`Shipyard Lv 1`** online at exactly `35.0 / 35.0 MW` so you can queue and build **Colony Ships** immediately.

State initialized on load:
- Applies Checkpoint 3 setup, then:
  - Upgrades `Orbit b` to `ferrite_miner: 3`, `silicate_extractor: 3`, `volatile_harvester: 3`, `storage_depot: 3`, `space_elevator: 1` (`elevatorEnabled: true`), minimum `solar` level covering `74 MW`, and capped surface vaults.
  - Researches `orbital_shipyard: true`.
  - Sets Station buildings: `solar_satellites: 1` (`35.0 MW`), `orbital_drop_pods: 1` (`15.0 MW`), `shipyard: 1` (`20.0 MW` constant draw → `35.0 / 35.0 MW`, `100%` efficiency).
  - Stocks Orbital Storage with `6,000 Fer / 4,000 Sil / 4,800 Vol` (covers `2` Colony Ships upfront).
  - Clears `activeShipBuild: null` and `shipQueue: []`.

**Persistence & Refresh Behavior (all checkpoints):**
- Loading with `?checkpoint=1`, `?checkpoint=2`, `?checkpoint=3`, or `?checkpoint=4` skips reading the existing save (`loadSaveResult()` and offline catch-up are bypassed, including if an incompatible or newer-version save exists) and immediately autosaves the checkpoint state into `astral_empire_save_v1`, replacing any prior local save.
- **Refreshing** with `?checkpoint=<id>` still in the URL resets to a fresh checkpoint planet again.
- **Removing `?checkpoint=<id>`** from the URL (e.g. navigating back to `/`) loads the saved checkpoint game normally so you can continue playing from it.
- **Restart Game** while `?checkpoint=<id>` is in the URL generates a new planet (honoring an optional custom seed) with the checkpoint re-applied.
- Displays `Checkpoint <id>` in `#devModePill`.

---

## Common Test Recipes

- **Quick Milestone 1 completion check:** `?checkpoint=1&tick_rate=100`
  - Click **Upgrade to Lv. 1** on **Space Elevator**, wait ~1.2s for completion and the victory modal, click **OK** to jump straight to **Solar**, then remove query params to verify persistence.
- **Test Solar Station, uplift, Orbital Fleet & colonization immediately:** `?checkpoint=2&tick_rate=60`
  - Inspect `Lifting` status on **Logistics**, toggle **Elevator: ON / OFF**, upgrade **Solar Satellites** / **Orbital Storage** from orbital vaults, view `Colony Ship #1` in **Orbital Fleet**, and pick any uncolonized world from the **Planet** dropdown to colonize (unlocking **Orbital Drop Pods** research).
- **Test Orbital Drop Pods, pause/power shedding & drag-and-drop priority:** `?checkpoint=3&tick_rate=10`
  - Open **Solar → Logistics**, watch the `30s` drop bar charge and drop to `Orbit b`, toggle **Pause Drops** to verify `15 MW` sheds and progress freezes, toggle `[✓ Fer/Sil/Vol]` filters, and drag handles or click `↑`/`↓` to reorder priority.
- **Test Orbital Shipyard & deferred-payment Colony Ship queue:** `?checkpoint=4&tick_rate=60`
  - Open **Solar → Shipyard**, click **Build +1** multiple times on **Colony Ship**, watch the 1st build start immediately (`1,200 HP` at `10 HP/5s` = `10m` / `10s` real time at `60×`) while queued orders defer cost deduction until entry, cancel an unstarted queued ship via `×`, and inspect completed vessels in **Orbital Fleet**.
- **Play from pre-elevator at normal speed:** `?checkpoint=1`
- **Preview locked UI / art / tech layout:** `?unlock_all`
- **Fast-forward a full new-game playthrough:** `?tick_rate=60`

---

## Adding Future Checkpoints

To add checkpoints for future milestones (e.g. `?checkpoint=5` for Tier-2 expansion):
1. Register the new integer ID, `label`, and `description` in `DEV_CHECKPOINTS` in `apps/astral-empire/engine.js`.
2. Add a corresponding branch inside `applyCheckpoint(state, checkpointId, nowMs)`.
3. Cover its invariants (unlocks, power sizing, affordability, save round-trip) in `apps/astral-empire/engine.test.js`.
4. Document the checkpoint in this file.
