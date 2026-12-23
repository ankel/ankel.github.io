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

- **System Size & Orbits:** Every solar system rolls **6–7 planets** sharing one star name (`<Prefix>-<Number>`), assigned consecutive orbits `a–f` (6 planets) or `a–g` (7 planets).
- **Starter Solar System (System 0):** Consists of **1 preset homeworld (`Orbit a`) + 5–6 rolled worlds (`Orbits b–f/g`)**.

### Starter Homeworld (`Orbit a` of System 0)
For crisp, predictable Milestone 1 pacing, **all four yields** (`power`, `ferrite`, `silicates`, and `volatiles`) are preset to **`1.20` (`120%`)**. *(On a 6-planet starter system, `Orbit a` can still be boosted above `1.20` if the rare `< 4.0` system-wide floor triggers.)*

### Rolled Colony Worlds (`Orbits b–f/g` & Future Non-Starter Systems)
- **Resource Rates (`ferrite`, `silicates`, `volatiles`) — Budgeted Squared Weights:**
  1. Roll a planet budget $B \in [3.0, 4.0]$ uniformly.
  2. Keep the minimum floor of `0.50` (`50%`) **inside** the budget, leaving distributable budget $D = B - 3 \times 0.50 \in [1.5, 2.5]$.
  3. For each of the 3 resources, roll an integer $u_i \in \{1, \dots, 100\}$ (avoiding zero-sum edge cases) and square it into weight $w_i = u_i^2$.
  4. Compute each resource multiplier as:
     $$m_i = 0.50 + D \cdot \frac{w_i}{w_1 + w_2 + w_3} \in [0.50, 3.00]$$
  5. Round each multiplier to 2 decimal places (`Math.round(raw * 100) / 100`, clamped to `>= 0.50`).
- **Solar Power (`power`) — Independent Log-Uniform:**
  Because power is not transferable between planets, `power` rolls independently on each non-preset planet using the smooth log-uniform distribution across **`[0.50, 2.00]` (`50%–200%`)** (exact 50% odds below/above `100%`):
  $$m_{\text{power}}(u) = 2^{2u - 1}$$

### System-Wide Minimum Safety Floor (`>= 4.0`)
After all planets in a solar system are rolled, sum each resource (`ferrite`, `silicates`, `volatiles`) across **every planet in the system** (including preset `Orbit a`). This check runs unconditionally for both **6-planet and 7-planet systems** (a non-starter 7-planet system has a raw floor of `7 × 0.5 = 3.5 < 4.0`):
- If a resource's total rate is `< 4.0`, increase the **highest-rate planet** for that resource (including `Orbit a` if it is highest) by the deficit so the system total equals exactly **`4.00`** (computed in integer hundredths to prevent floating-point drift).

All rolled values are rounded to 2 decimal places and displayed as integer percentages (e.g., `120%`).
