# Astral Empire — Vision & Long-Term Roadmap

## Vision
**Astral Empire** is a browser-based 4X space idle game built around pure client-side simulation, deterministic seeded galaxies, and satisfying resource-chain automation.

Players begin with a single Colony Lander on a **Tier-1 rocky world**, managing solar power grids and mineral extraction to construct a **Space Elevator**. From that first foothold, the game expands across specialized planets, inter-planetary freighter fleets, and eventually **inter-solar-system warp logistics chains** balancing supply, demand, and power across an entire galaxy.

## Core Pillars
1. **Deterministic Seeded Worlds**: Every new game rolls a shareable seed (`AE-XXXX-XXXX`) driving planet naming and resource abundance multipliers.
2. **Real-Time Power Economy**: Power is universal across all planet tiers. Demand above supply smoothly throttles all extractors proportionally (brownout) rather than hard-locking progress.
3. **Specialization Encourages Logistics**: Later planets roll resource yields from `40%` to `200%` (and power from `50%` to `200%`), naturally creating worlds suited for export hubs, refining centers, or exotic extraction.
4. **Zero-Build Web Architecture**: Pure HTML, CSS, and modular JavaScript runnable directly through `apps/serve.sh` with `localStorage` persistence and capped offline catch-up.

## Milestone Roadmap

### Milestone 1 — Single Tier-1 Planet (Current)
- Static HiDPI cross-flare starry backdrop rendered once on load/resize for 0% idle GPU usage, paired with dark glassmorphic UI.
- Deterministic seeded `4–7` planet solar system (weighted toward `5`) starting on an overridden `120%` (`1.2`) homeworld across Power, Ferrite, Silicates, and Volatiles (galaxy-ready per-system RNG).
- Universal MW power grid with brownout throttling.
- Single building level/tier progression (`Lv 0, Lv 1, Lv 2...`) with linear Tech Tree unlocks:
  - Start: **Solar Array**, **Ferrite Miner**, `340 Ferrite` starting stockpile, and `+1.0 Ferrite / 5s` emergency lander trickle while `ferrite_miner === 0`.
  - `Ferrite Miner Lv 3` → unlocks first research node on the **Technology Tree** tab → **Silicate Extraction & Depot Logistics** (`Silicate Extractor`, `Storage Depot`).
  - `Silicate Extractor Lv 3` → **Cryo-Volatile Harvesting** (`Volatile Harvester`).
  - `Volatile Harvester Lv 3` → **Space Elevator** (`Space Elevator`).
- Milestone 1 win condition: Construct the **Space Elevator** and bring it online at **100% grid efficiency**.
- `localStorage` autosave with 24-hour capped offline catch-up and Reset/New Seed modal (supports custom seeds).
- Unified Cinematic Concept Illustration art across all 6 Tier-1 structures with alternating day/night lighting (see [ART_DIRECTION.md](ART_DIRECTION.md)).

### Milestone 2 — Local Solar System & Tier-2 Worlds
- Space Elevator opens high orbit and neighboring planets within the starter solar system.
- Introduce **Tier-2 Industrial / Tectonic** worlds (**Tungsten**, **Rare Earths**, **Hydrocarbons**).
- Introduce the **Efficiency Upgrade** tech tree (extractor throughput, solar efficiency, storage compression).
- Allow full `[40%, 200%]` resource yield variance (`[50%, 200%]` power) on newly surveyed worlds.

### Milestone 3 — Inter-Planetary Freight & Automated Logistics
- Orbital docks, cargo freighters, and scheduled/continuous shuttle routes.
- Route balancing UI showing net export/import rates, transit latency, and fuel consumption (powered by Volatiles / Hydrocarbons).

### Milestone 4 — Inter-Solar-System Empire (Tiers 3 & 4)
- Expand into **Tier-3 Exotic / Gas-Moon** and **Tier-4 Dyson / Core** systems.
- Warp gates, hyperspace trade corridors, mega-structures, and galaxy-wide empire telemetry.
