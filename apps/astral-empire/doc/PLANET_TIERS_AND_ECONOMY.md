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

## Randomized Production Multipliers
Each planet independently rolls a production multiplier for **every resource including Solar Power** using a smooth **log-uniform distribution** so that the lower band (`< 100%`) and upper band (`> 100%`) each have **exact 50% probability**:

### Standard Planets (Tier 2+ / Surveyed Worlds): `[50%, 200%]`
Given uniform PRNG draw $u \in [0, 1)$:

$$m(u) = 2^{2u - 1}$$

- $u \in [0, 0.5) \implies m \in [0.50, 1.00)$ (50% chance)
- $u \in [0.5, 1.0) \implies m \in [1.00, 2.00)$ (50% chance)

### Starter Planet (First Tier-1 Planet): `[90%, 150%]` (`Power`: `[100%, 150%]`)
To prevent punishing or unplayable opening rolls, the starter planet uses the generalized log-uniform piecewise curve for Ferrite, Silicates, and Volatiles (`[90%, 150%]`), and a smooth log-uniform roll on `[100%, 150%]` for **Solar Power** so starter power is always `>= 100%`:

$$m(u) = \begin{cases} 0.90^{1 - 2u}, & u < 0.5 \\ 1.50^{2u - 1}, & u \ge 0.5 \end{cases}$$

- $u \in [0, 0.5) \implies m \in [0.90, 1.00)$ (50% chance)
- $u \in [0.5, 1.0) \implies m \in [1.00, 1.50)$ (50% chance)
- Solar Power on the starter planet: $m_{\text{power}}(u) = 1.50^u \in [1.00, 1.50)$

All rolled values are rounded to 2 decimal places (`Math.round(raw * 100) / 100`) and displayed as integer percentages (e.g., `124%`).
