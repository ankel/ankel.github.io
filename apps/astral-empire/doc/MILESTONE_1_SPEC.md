# Milestone 1 Specification — Single Tier-1 Planet

## Scope
A complete, playable, persistent single-planet colony loop ending when the **Space Elevator** is constructed and powered at **100% grid efficiency**.

## Starter State
- **Seed**: Random `AE-XXXX-XXXX` (alphanumeric excluding ambiguous `0/O/1/I`), or user-supplied custom seed on reset. Generates a deterministic starter solar system (`4–7` planets on orbits `a–d/g`, weighted `25% / 45% / 20% / 10%` toward `5`, keyed by `(seed, systemIndex)` for future multi-system galaxies); rolled systems balance all planets via squared `1–100` weights across a `5 / N`-scaled `[2.85, 3.45]` planet budget to exact `5.25` per resource within `[0.40, 2.00]`, with independent `[50%, 200%]` log-uniform `Power`, and starter homeworld `Orbit a` is overridden to `120%` (`1.2`) across all four yields **post-roll** so it never affects the rest of the system's budget (see [PLANET_TIERS_AND_ECONOMY.md](PLANET_TIERS_AND_ECONOMY.md)).
- **Colony Lander Baseline**: `+3.0 MW` power supply and an emergency `+1.0 Ferrite / 5s` (`0.2/s`) trickle **only while `ferrite_miner === 0`** (prevents soft-locking without a manual scavenge button).
- **Initial Stockpile**: `340 Ferrite`, `0 Silicates`, `0 Volatiles` (immediately enough for `Solar Array Lv 1` + `Ferrite Miner Lv 1`).
- **Unified Storage Cap** (`storage_depot = L`): `3,400 × (1 + L² + 2L)` applied identically to Ferrite, Silicates, and Volatiles (`Lv 0: 3,400`, `Lv 1: 13,600`, `Lv 2: 30,600`, `Lv 3: 54,400`).
- **Tick Cadence**: UI ticks every `1s` (`1000ms` default, scaled by `?tick_rate=N` and clamped to `100ms–1000ms`) for smooth progress bar updates, while the fixed `5s` economy tick accumulator (`tickAccumulator`, `tickCount`) advances build/research timers continuously and applies discrete per-`5s` production ticks on every `5s` boundary with no offline step truncation.
- **Scaling Curves** (`n = target level = L + 1` for multi-level resource/power buildings; `BUILDING_SCALING_COEFFS` stores a variable-length ascending coefficient array `[c0, c1, ...]` per building evaluated by `evaluatePolynomial` / `calculatePolynomialCost` at `n`, defaulting to Curve B `[-1, 4, -3, 1]` i.e. `f(n) = n³ - 3n² + 4n - 1` -> `1, 3, 11, 31, 69, 131`):
  - **Building Cost**: `baseCost × f(n)` (pre-scaled `17×` from initial base values) for multi-level buildings (`silicate_extractor` and `volatile_harvester` use custom `n = 1` starter costs; `space_elevator` uses `[1]` fixed 1-level build)
  - **Building Time**: `baseDuration × f(n)` (`60s` Solar, `90s` Storage & Ferrite, `120s` Silicate, `150s` Volatile) at `+1 progress per in-game second` (`space_elevator` is a fixed `120s`; parallel builds allowed across distinct items; production stays at previous level until completion)
  - **Output Rate**: Linear (`∝ L`) per 5-second tick for extractors (`+3` per 5s across all Tier-1 extractors) and `+15 MW/Lv` for Solar (`storage_depot` capacity scales quadratically as `3,400 × (1 + L² + 2L)` and uses quadratic cost/time curve `n² - n + 1`, `[1, -1, 1]`)
  - **Tech Research**: No resource cost (`cost: {}`) and fixed linear durations (`630s` / `1,260s` / `1,890s`)
- **Row Order & Status Bar (Planet Tab)**: `Solar Array` → `Storage Depot` → `Ferrite Miner` → `Silicate Extractor` → `Volatile Harvester` → `Space Elevator` (locked rows are hidden). Sticky top bar shows power as `demand/capacity` MW (stacking above resources on mobile), with a yellow warning on rows whose upgrade (including pending in-progress builds) would exceed capacity and `LOW POWER` / `Needs 100% Grid` on a completed Space Elevator during brownout. Overflowing resources scroll at `32 px/s` (`8.8s` min, `15s` CSS fallback; pauses on hover/pointer press, click/Space toggle, manual scroll under `prefers-reduced-motion`).
- **URL Params**: `?unlock_all` (bare or any value other than `0`/`false`/`off`) unlocks all rows/resources/tech for preview without mutating saved state on load (triggering upgrades or research on preview-unlocked items still persists); `?tick_rate=N` sets `N` in-game seconds per real second (clamped to `0.1`–`1000`); `?checkpoint=1` boots a fresh planet at pre-Space Elevator state (extractors & Storage Depot Lv 3, all tech unlocked, minimal Solar for 100% grid with Space Elevator, exact Space Elevator Lv 1 resources) and overwrites `astral_empire_save_v1` — see [DEV_MODE.md](DEV_MODE.md).

## Tier-1 Buildings
Each building tracks a single level counter `L` (`Lv 0, Lv 1, Lv 2...`), with `n = L + 1` and `f(n) = n³ - 3n² + 4n - 1` (coefficient array `[-1, 4, -3, 1]`) for upgrade formulas.

| Building ID | Name | Unlock Gate | Upgrade Cost (`L → L + 1`) | Build Time | Effect per Level | Power Draw |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `solar` | Solar Array | Start | `68·f(n)` Fe | `60·f(n)s` | `+15 × m_power` MW supply | `0 MW` |
| `storage_depot` | Storage Depot | Tech: `silicates_and_storage` | `204·g(n)` Fe, `102·g(n)` Si (`g(n) = n² - n + 1`) | `90·g(n)s` | Unified cap `3,400 × (1 + L² + 2L)` for Fe/Si/Vo | `0 MW` |
| `ferrite_miner` | Ferrite Miner | Start | `102·f(n)` Fe | `90·f(n)s` | `+3 × m_ferrite` Ferrite/5s | `4 MW` |
| `silicate_extractor` | Silicate Extractor | Tech: `silicates_and_storage` | `n=1`: `408` Fe; `n≥2`: `170·f(n)` Fe, `85·f(n)` Si | `120·f(n)s` | `+3 × m_silicates` Silicates/5s | `6 MW` |
| `volatile_harvester` | Volatile Harvester | Tech: `volatiles` | `n=1`: `680` Fe, `425` Si; `n≥2`: `238·f(n)` Fe, `153·f(n)` Si, `68·f(n)` Vo | `150·f(n)s` | `+3 × m_volatiles` Volatiles/5s | `8 MW` |
| `space_elevator` | Space Elevator | Tech: `space_elevator` | `maxLevel: 1`: `17,000` Fe, `12,750` Si, `7,650` Vo | `120s` | **Milestone 1 Win Condition** (when online at 100% grid efficiency) | `20 MW` |

## Linear Technology Tree
The **Technology Tree** tab is always accessible (leftmost tab; **Planet** is default active). Before **`Ferrite Miner` reaches `Lv 3`**, locked nodes remain hidden behind a prerequisite hint box; reaching `Lv 3` unlocks the first research node.

1. **Silicate Extraction & Depot Logistics** (`silicates_and_storage`)
   - Prerequisite: `ferrite_miner >= 3`
   - Cost: None
   - Duration: `630s` (`10m 30s`)
   - Unlocks: `Silicate Extractor`, `Storage Depot`
2. **Cryo-Volatile Harvesting** (`volatiles`)
   - Prerequisite: `silicates_and_storage` researched & `silicate_extractor >= 3`
   - Cost: None
   - Duration: `1,260s` (`21m`)
   - Unlocks: `Volatile Harvester`
3. **Space Elevator** (`space_elevator`)
   - Prerequisite: `volatiles` researched & `volatile_harvester >= 3`
   - Cost: None
   - Duration: `1,890s` (`31m 30s`)
   - Unlocks: `Space Elevator`

## Persistence, Victory Screen & Offline Catch-Up
- **Victory Screen**: Bringing the **Space Elevator** online at 100% grid efficiency opens a full-art victory `<dialog>` (`assets/art/victory_homeworld.jpg`) with the homeworld epilogue paragraph and Tsiolkovsky quote. Clicking **OK** opens the **Restart Game?** dialog.
- **Storage Key**: `astral_empire_save_v1` in `localStorage` (saves using legacy `orbital_beacon` keys migrate automatically to `space_elevator`).
- **Save Version**: `version: 1`.
- **Autosave**: Every `20 ticks`, immediately after starting/completing builds or research, on victory/reset, and on `visibilitychange` / `beforeunload`.
- **Offline Simulation**: On load (and when returning to a hidden tab), simulates elapsed time since `lastTickAt`, clamped to **`86,400s` (24 hours)**. Skips catch-up when `< 5s` elapsed. Advances/completes active build and research timers via `tick()`. If `elapsedSec >= 30`, shows a "Welcome Back" summary dialog displaying unlocked resources gathered (capped at current Storage Depot limits) and completed builds/research.
- **Reset / New Game**: Native `<dialog>` confirmation clears the save and generates a fresh random seed (with optional custom seed input).

## Save Schema (`astral_empire_save_v1`)
```json
{
  "version": 1,
  "seed": "AE-XXXX-XXXX",
  "planet": {
    "name": "Vanguard-4a",
    "tier": 1,
    "classification": "Tier-1 Rocky Barren",
    "multipliers": {
      "power": 1.18,
      "ferrite": 1.07,
      "silicates": 1.04,
      "volatiles": 1.32
    }
  },
  "resources": { "ferrite": 340, "silicates": 0, "volatiles": 0 },
  "buildings": {
    "solar": 0,
    "storage_depot": 0,
    "ferrite_miner": 0,
    "silicate_extractor": 0,
    "volatile_harvester": 0,
    "space_elevator": 0
  },
  "tech": {
    "silicates_and_storage": false,
    "volatiles": false,
    "space_elevator": false
  },
  "activeBuilds": {
    "buildings": {},
    "tech": {}
  },
  "techTabUnlocked": false,
  "milestoneWon": false,
  "milestoneWonAt": null,
  "stats": {
    "totalFerrite": 340,
    "totalSilicates": 0,
    "totalVolatiles": 0,
    "manualClicks": 0,
    "playTimeSeconds": 0
  },
  "createdAt": 0,
  "lastTickAt": 0
}
```

Active entries in `activeBuilds.buildings[id]` have shape `{ progress, duration, targetLevel }`; active entries in `activeBuilds.tech[id]` have shape `{ progress, duration }`.
