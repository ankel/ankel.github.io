# Astral Empire

A seeded 4X space idle game built with pure HTML, vanilla CSS, and modular JavaScript. Zero build step required.

## Milestone 1 — Single Tier-1 Planet
Start from a Colony Lander on a procedurally generated **Tier-1 rocky world** and expand your power grid and extractors to bring the **Space Elevator** online at 100% grid efficiency.

### Features
- **Static Deep-Space Starfield**: Crisp HiDPI cross-flare star canvas adapted from `apps/sleep-sound` (renders once on load/resize for 0% idle GPU usage), paired with dark glassmorphism cards.
- **Deterministic Seeded Solar Systems**: Every colony rolls a shareable `AE-XXXX-XXXX` seed driving deterministic galaxy/system generation (keyed per `(seed, systemIndex)` for future multi-system galaxies):
  - **Starter Tier-1 Homeworld (`Orbit a`)**: overridden to `120%` (`1.2`) across `Power`, `Ferrite`, `Silicates`, and `Volatiles` **post-roll** for consistent Milestone 1 pacing without affecting colony budgets.
  - **Solar System Planets (`4–7` per system, `Orbits a–d/g`, weighted toward `5`)**: rolled systems allocate `5 / N`-scaled `[2.85, 3.45]` planet budgets using squared `1–100` integer weights, 2D-balanced to exact `5.25` per resource (`Ferrite`/`Silicates`/`Volatiles`) within `40%–200%`, with `Power` rolling independently log-uniform `50%–200%` (see [PLANET_TIERS_AND_ECONOMY.md](doc/PLANET_TIERS_AND_ECONOMY.md)).
- **Universal Power Grid**: Sticky `demand/capacity` MW bar (stacks above resources on mobile) across all tiers. Exceeding supply triggers proportional **brownout throttling** (`Supply / Demand`) instead of hard-locking production; building rows show a yellow power warning when an upgrade would exceed capacity, and a completed Space Elevator displays `LOW POWER` / `Needs 100% Grid` under brownout.
- **Linear Technology Tree**: First research unlocks at `Ferrite Miner Lv 3` (locked nodes remain hidden behind a prerequisite hint):
  - `Ferrite Miner Lv 3` → **Silicate Extraction & Depot Logistics** (`Silicate Extractor`, `Storage Depot`)
  - `Silicate Extractor Lv 3` → **Cryo-Volatile Harvesting** (`Volatile Harvester`)
  - `Volatile Harvester Lv 3` → **Space Elevator** (`Space Elevator`)
- **Cinematic Building Artwork**: Monumental hard-surface sci-fi concept art across all 6 Tier-1 structures with **alternating daytime and nighttime** lighting (see [ART_DIRECTION.md](doc/ART_DIRECTION.md)).
- **Row-by-Row Planet UI & Debug Params**: Single compact storage line at the top of the **Planet** tab (overflowing resources scroll at `32 px/s`, pausing on hover/pointer press with manual horizontal scroll under `prefers-reduced-motion`), unified storage cap across all resources (`3,400 × (1 + L² + 2L)`), 5-second simulation ticks (`+3` per 5s across Tier-1 extractors), parallel construction/research progress bars (multi-level buildings use per-building polynomial coefficients in `BUILDING_SCALING_COEFFS` defaulting to Curve B `n³ - 3n² + 4n - 1` for costs and `60s–150s` base durations at `+1 progress/s`, linear `L` output with Solar at `15 MW/Lv`; Space Elevator `120s`; tech nodes: no resource cost and `10m 30s`/`21m`/`31m 30s` durations), progressive hiding of locked items, click-to-zoom full-size art preview modal, and dev query params `?unlock_all`, `?tick_rate=N`, and `?checkpoint=1` (see [DEV_MODE.md](doc/DEV_MODE.md)).
- **Victory Screen & Persistence**: Completing the Space Elevator at 100% grid efficiency displays a full-art victory modal (clicking **OK** opens the Restart Game dialog). Autosaves to `localStorage` (`astral_empire_save_v1`) with up to 24h capped offline simulation and a native `<dialog>` Reset / New Seed flow (supports custom seeds). Both deploy pipelines (GitHub Pages and Cloudflare Pages preview) stamp the 7-char commit SHA into `__COMMIT_SHA__` in the footer (`-------` in local dev).

## Local Development
Serve locally using the centralized launcher script:

```bash
# From repository root:
./apps/serve.sh astral-empire 8124
```

## Unit Tests
Run the pure simulation engine tests with Node.js:

```bash
node --test apps/astral-empire/engine.test.js
```

## Design Documentation
- [Vision & Long-Term Roadmap](doc/VISION_AND_ROADMAP.md)
- [Planet Tiers & Economy](doc/PLANET_TIERS_AND_ECONOMY.md)
- [Milestone 1 Spec](doc/MILESTONE_1_SPEC.md)
- [Art Direction](doc/ART_DIRECTION.md)
- [Developer Mode & Debug Flags](doc/DEV_MODE.md)
