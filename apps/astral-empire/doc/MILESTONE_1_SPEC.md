# Milestone 1 Specification — Single Tier-1 Planet

## Scope
A complete, playable, persistent single-planet colony loop ending when the **Orbital Survey Beacon** is constructed and powered at **100% grid efficiency**.

## Starter State
- **Seed**: Random `AE-XXXX-XXXX` (alphanumeric excluding ambiguous `0/O/1/I`), or user-supplied custom seed on reset.
- **Colony Lander Baseline**: `+3.0 MW` power supply and an emergency `+0.5 Ferrite/s` trickle **only while `ferrite_miner === 0`** (prevents soft-locking without a manual scavenge button).
- **Initial Stockpile**: `20 Ferrite`, `0 Silicates`, `0 Volatiles` (immediately enough for `Solar Array Lv 1` + `Ferrite Miner Lv 1`).
- **Unified Storage Cap** (`storage_depot = L`): `200 × (1 + 2 × L³)` applied identically to Ferrite, Silicates, and Volatiles (`Lv 0: 200`, `Lv 1: 600`, `Lv 2: 3,400`, `Lv 3: 11,000`).
- **Scaling Curves** (`n = target level = L + 1` for multi-level resource/power buildings):
  - **Building Cost**: Cubic (`∝ n³`) for multi-level buildings (`silicate_extractor` and `volatile_harvester` use custom `n = 1` starter costs; `orbital_beacon` is a fixed 1-level build)
  - **Building Time**: Quadratic (`∝ n²`) at `+1 progress per in-game second` for multi-level buildings (`orbital_beacon` is a fixed `45s`; parallel builds allowed across distinct items; production stays at previous level until completion)
  - **Output Rate**: Linear (`∝ n`) for power and extractors (`storage_depot` capacity scales cubically as `200 × (1 + 2L³)`)
  - **Tech Research**: Fixed costs and fixed linear durations (`10s` / `20s` / `30s`)
- **Row Order on Planet Tab**: `Solar Array` → `Storage Depot` → `Ferrite Miner` → `Silicate Extractor` → `Volatile Harvester` → `Orbital Survey Beacon` (locked rows are hidden).
- **URL Params**: `?unlock_all` (bare or any value other than `0`/`false`/`off`) unlocks all rows/resources/tech for preview without mutating saved state; `?tick_rate=N` sets `N` in-game seconds per real second (clamped to `0.1`–`1000`).

## Tier-1 Buildings
Each building tracks a single level counter `L` (`Lv 0, Lv 1, Lv 2...`), with `n = L + 1` for upgrade formulas.

| Building ID | Name | Unlock Gate | Upgrade Cost (`L → L + 1`) | Build Time | Effect per Level | Power Draw |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `solar` | Solar Array | Start | `4n³` Fe | `2n²s` | `+12 × m_power` MW supply | `0 MW` |
| `storage_depot` | Storage Depot | Tech: `silicates_and_storage` | `12n³` Fe, `6n³` Si | `3n²s` | Unified cap `200 × (1 + 2L³)` for Fe/Si/Vo | `0 MW` |
| `ferrite_miner` | Ferrite Miner | Start | `6n³` Fe | `3n²s` | `+2.5 × m_ferrite` Ferrite/s | `4 MW` |
| `silicate_extractor` | Silicate Extractor | Tech: `silicates_and_storage` | `n=1`: `24` Fe; `n≥2`: `10n³` Fe, `5n³` Si | `4n²s` | `+1.8 × m_silicates` Silicates/s | `6 MW` |
| `volatile_harvester` | Volatile Harvester | Tech: `volatiles` | `n=1`: `40` Fe, `25` Si; `n≥2`: `14n³` Fe, `9n³` Si, `4n³` Vo | `5n²s` | `+1.2 × m_volatiles` Volatiles/s | `8 MW` |
| `orbital_beacon` | Orbital Survey Beacon | Tech: `orbital_beacon` | `maxLevel: 1`: `1000` Fe, `750` Si, `450` Vo | `45s` | **Milestone 1 Win Condition** (when online at 100% grid efficiency) | `20 MW` |

## Linear Technology Tree
The **Technology Tree** tab is always accessible (leftmost tab; **Planet** is default active). Before **`Ferrite Miner` reaches `Lv 3`**, locked nodes remain hidden behind a prerequisite hint box; reaching `Lv 3` unlocks the first research node.

1. **Silicate Extraction & Depot Logistics** (`silicates_and_storage`)
   - Prerequisite: `ferrite_miner >= 3`
   - Cost: `120 Ferrite`
   - Duration: `10s`
   - Unlocks: `Silicate Extractor`, `Storage Depot`
2. **Cryo-Volatile Harvesting** (`volatiles`)
   - Prerequisite: `silicates_and_storage` researched & `silicate_extractor >= 3`
   - Cost: `300 Ferrite`, `180 Silicates`
   - Duration: `20s`
   - Unlocks: `Volatile Harvester`
3. **Orbital Survey Telemetry** (`orbital_beacon`)
   - Prerequisite: `volatiles` researched & `volatile_harvester >= 3`
   - Cost: `550 Ferrite`, `400 Silicates`, `250 Volatiles`
   - Duration: `30s`
   - Unlocks: `Orbital Survey Beacon`

## Persistence & Offline Catch-Up
- **Storage Key**: `astral_empire_save_v1` in `localStorage`.
- **Save Version**: `version: 1`.
- **Autosave**: Every `2s`, immediately after starting/completing builds or research, on victory/reset, and on `visibilitychange` / `beforeunload`.
- **Offline Simulation**: On load (and when returning to a hidden tab), simulates elapsed time since `lastTickAt`, clamped to **`86,400s` (24 hours)**. Skips catch-up when `< 5s` elapsed. Advances/completes active build and research timers via `tick()`. If `elapsedSec >= 30`, shows a "Welcome Back" summary dialog displaying unlocked resources gathered (capped at current Storage Depot limits) and completed builds/research.
- **Reset / New Game**: Native `<dialog>` confirmation clears the save and generates a fresh random seed (with optional custom seed input).

## Save Schema (`astral_empire_save_v1`)
```json
{
  "version": 1,
  "seed": "AE-XXXX-XXXX",
  "planet": {
    "name": "Vanguard-4b",
    "tier": 1,
    "classification": "Tier-1 Rocky Barren",
    "multipliers": {
      "power": 1.18,
      "ferrite": 1.07,
      "silicates": 0.94,
      "volatiles": 1.32
    }
  },
  "resources": { "ferrite": 20, "silicates": 0, "volatiles": 0 },
  "buildings": {
    "solar": 0,
    "storage_depot": 0,
    "ferrite_miner": 0,
    "silicate_extractor": 0,
    "volatile_harvester": 0,
    "orbital_beacon": 0
  },
  "tech": {
    "silicates_and_storage": false,
    "volatiles": false,
    "orbital_beacon": false
  },
  "activeBuilds": {
    "buildings": {},
    "tech": {}
  },
  "techTabUnlocked": false,
  "milestoneWon": false,
  "milestoneWonAt": null,
  "stats": {
    "totalFerrite": 20,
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
