# Planet Tiers & Resource Economy

## Universal Power System
Power is available on **every planet across all 4 tiers**. It is modeled as **real-time MW grid capacity** rather than a stockpiled resource:

- **Grid Supply (MW)**: Colony Lander baseline (`3.0 MW` on Tier-1 starter) + sum of all power generator outputs multiplied by the planet's `power` yield multiplier.
- **Grid Demand (MW)**: Sum of active MW draw from all extractors and facilities (Solar Arrays and Storage Depots draw `0 MW`).
- **Grid Efficiency**:
  - If `Demand <= Supply`: `100%` (`gridEfficiency = 1.0`).
  - If `Demand > Supply`: **Brownout Throttling** — `gridEfficiency = Supply / Demand`. All resource extractors continue operating at this proportional speed so players are never hard-locked.

## Four-Tier Planetary Progression

| Tier | Classification | Primary Resources | Role in Empire |
| :--- | :--- | :--- | :--- |
| **Tier 1** | Rocky / Barren | **Ferrite Metal**, **Silicates**, **Volatiles** *(+ Solar Power)* | Starter colonies, structural frames, basic optics/cells, early propellant |
| **Tier 2** | Industrial / Tectonic | **Tungsten**, **Rare Earths**, **Hydrocarbons** | Efficiency upgrades, freighter hulls, guidance electronics, refined fuels |
| **Tier 3** | Exotic / Gas-Moon | **Cryo-Helium**, **Superconductors**, **Xenocrystals** | Warp drives, high-density reactors, interstellar relay nodes |
| **Tier 4** | Dyson / Core Worlds | **Antimatter**, **Neutronium**, **Dark Matter** | Megastructures, galaxy-wide logistics cores, endgame victory projects |

> **Design Note**: Efficiency upgrades are intentionally deferred to **Tier-2 planets** so Milestone 1 stays crisp and focused on expansion, power balancing, and unlocking the Tier-1 resource chain.
>
> **Base Production Rate Rule**: Resource tiers may differ in base production rate, while **all resources within the same tier share the same base rate** (Tier 1: `3 / 5s` across `Ferrite`, `Silicates`, and `Volatiles`). Demand differences within a tier come from recipes rather than extraction speed (for example, terrestrial structures are Ferrite-heavy, while spacecraft consume more Volatiles and less Ferrite).

## Solar System & Resource Multiplier Rolling

### Galaxy-Ready Deterministic RNG
Each solar system is generated from its own deterministic stream keyed by `(galaxySeed, systemIndex)` (via `createRng(\`${normalized}:SYS:${systemIndex}\`)`), stored under `state.galaxy.systems`. Expanding the galaxy to multiple solar systems later will never shift System 1's planets.

- **System Size & Orbits:** Every solar system rolls **4–7 planets** sharing one star name (`<Prefix>-<Number>`), assigned consecutive orbits `a–d` through `a–g`, weighted toward **5** as the sweet spot while keeping **7** as a rarer challenging roll:
  - `4` planets: **`25%`** (compact/richer per planet, avg `131.25%` per resource)
  - `5` planets: **`45%`** (neutral sweet spot, avg `105%` per resource)
  - `6` planets: **`20%`** (leaner sprawl, avg `87.5%` per resource)
  - `7` planets: **`10%`** (challenging roll, avg `75%` per resource)
- **Starter Solar System (System 0):** Rolls and balances all `4–7` planets normally first, then manually overrides `Orbit a` to `120%` (`1.20`) post-roll so it never affects the budget of `Orbits b–d/g`.

### Starter Homeworld (`Orbit a` of System 0)
For crisp, predictable Milestone 1 pacing, **all four yields** (`power`, `ferrite`, `silicates`, and `volatiles`) are overridden to **`1.20` (`120%`)** **after** system rolling and balancing finish. Because every rolled cell lies in `[0.40, 2.00]` and each column sums to `5.25`, replacing `Orbit a` with `1.20` keeps starter system totals strictly inside **`[4.45, 6.05]`** without mutating `Orbit a` or any colony world.

### Rolled Colony Worlds (`Orbits b–d/g` & Future Non-Starter Systems)
- **Resource Rates (`ferrite`, `silicates`, `volatiles`) — 2D-Balanced System & Planet Budgets:**
  1. Target **`5.25`** per resource across the system (`5 × 1.05` neutral sweet spot; `15.75` total across the 3 system resources).
  2. For an `N`-planet system, scale the sweet-spot planet budget band **`[2.85, 3.45]`** (`3 × 1.05 ± 0.30`) by `5 / N`, clamped within `[3 × 0.40, 3 × 2.00]`, roll `N` planet budgets uniformly inside that band, and project them via bounded water-filling allocation onto exact total `15.75`.
  3. On each planet, roll integer weights $u_i \in \{1, \dots, 100\}$ squared ($w_i = u_i^2$) and distribute the planet's budget via water-filling allocation bounded strictly to **`[0.40, 2.00]` (`40%–200%`)** — lowering the floor to `40%` adds variety while remaining `4×` above Space Elevator Lv 1 upkeep (`0.30/5s`), and capping at `200%` prevents runaway single-planet spikes.
  4. Apply bounded iterative proportional fitting (`balanceSystemResourceMatrix`) across planet rows and resource columns within `[0.40, 2.00]`, then round to integer hundredths with column cent adjustment so every resource column totals exactly **`5.25`** (for `N ∈ 4..7`) and each planet stays tightly anchored to its rolled budget.
  5. Standalone single-planet rolls (`generatePlanet` / `rollPlanetMultipliers`) use the same **`[2.85, 3.45]`** default budget (scaled if custom `resourceKeys` length differs), squared `1–100` weights, and **`[0.40, 2.00]`** water-filling bounds.
- **Solar Power (`power`) — Independent Log-Uniform:**
  Because power is not transferable between planets, `power` rolls independently on each non-preset planet using the smooth log-uniform distribution across **`[0.50, 2.00]` (`50%–200%`)** (exact 50% odds below/above `100%`):
  $$m_{\text{power}}(u) = 2^{2u - 1}$$

### Legacy Floor Helper (`>= 4.0`)
The exported helper `enforceSystemResourceMinimums` (default floor **`4.00`**) remains available for backward compatibility and direct callers, though `generateSolarSystem` no longer needs it because balanced systems always total `5.25` per resource (and starter systems after the `1.20` `Orbit a` override always fall within `[4.45, 6.05]`).

All rolled values are rounded to 2 decimal places and displayed as integer percentages (e.g., `120%`).
