# Milestone 2 Specification — Solar Station & Orbital Logistics

> **Status:** Complete — Chunks 1–4 (Solar Station, Space Elevator Uplift, Orbital Fleet & Colonization, Orbital Drop Pods, Orbital Shipyard) implemented. For current Milestone 1 mechanics, see [MILESTONE_1_SPEC.md](MILESTONE_1_SPEC.md).

---

## 1. Strategic Context, Unlock Chain & Multi-System Scope

- **First 2 Solar Systems Are Tier-1:** Players progress through **two full solar systems of Tier-1 worlds** (`Ferrite`, `Silicates`, `Volatiles`, plus `Power`) before expanding to Tier-2 exotic solar systems. By the time players reach Tier-2 worlds, they already operate a mature orbital logistics network able to ship large volumes of `Fer`, `Sil`, and `Vol`.
- **Starter Planet (`Orbit a` of System 0):** All four homeworld yields (`power`, `ferrite`, `silicates`, and `volatiles`) are overridden to **`1.20` (`120%`)** **after** system rolling finishes so `Orbit a` never reduces colony world budgets. `Solar Array Lv 4` (`75.0 MW`) cleanly covers end-of-Milestone-1 demand (`74 MW`).
- **Colony Worlds (`Orbits b–d/g`):** Each solar system rolls **4–7 planets** (`a–d` through `a–g`, weighted `25% / 45% / 20% / 10%` toward `5`, keeping `7` as a rarer challenging roll), keyed deterministically by `(galaxySeed, systemIndex)` for multi-system galaxies. Rolled worlds use squared `1–100` integer weights across a `5 / N`-scaled `[2.85, 3.45]` planet budget, 2D-balanced to exact `5.25` per resource within `[0.40, 2.00]` (`40%–200%`), with `power` rolling independently log-uniform in `[0.50, 2.00]` (leaving starter system totals in `[4.45, 6.05]` after the `120%` `Orbit a` override; see [PLANET_TIERS_AND_ECONOMY.md](PLANET_TIERS_AND_ECONOMY.md)).
- **3-Character Resource Short Names:** `Fer` (`Ferrite`), `Sil` (`Silicates`), `Vol` (`Volatiles`), and `Pow` (`Power`). Zero prefix collisions exist across Tier 1 or planned Tier 2–4 resources in [PLANET_TIERS_AND_ECONOMY.md](PLANET_TIERS_AND_ECONOMY.md) (`Tun`, `Rar`, `Hyd`, `Cry`, `Sup`, `Xen`, `Ant`, `Neu`, `Dar`).

### Quantum-Entangled Tech & Progression Chain
All researched technologies unlock **simultaneously empire-wide** (`state.tech` shared across every planet and orbital station — *"quantum entanglement"*).

1. **Space Elevator Online (`milestoneWon === true`):** Completing Homeworld `Orbit a`'s `Space Elevator Lv 1` at `100%` grid efficiency unlocks the **`Solar`** tab, grants a free **Solar Station** in high orbit (baseline Station Power, `Lv 0` per-resource Orbital Storage cap, and starter orbital stockpile), and docks **1 free Colony Ship** in **`Orbital Fleet`**. Clicking **OK** on `#victoryDialog` switches directly to the **`Solar`** tab (rather than opening `#resetDialog`; header **Restart Game** remains available).
2. **Default Station Buildings:** **`Solar Satellites`** (`solar_satellites`) and **`Orbital Storage`** (`orbital_storage`) are unlocked immediately on the Solar Station.
3. **2nd Planet Colonized (any orbit `b–f/g`, free docked Colony Ship):** Player picks any uncolonized world from the **Planet** tab dropdown (previewing its Power, `Fer`, `Sil`, and `Vol` yields and Lv 1 rates) and clicks **Colonize**. Colonizing the 2nd planet unlocks the **`Orbital Drop Pods`** tech node (free cost, research timer).
4. **Research `Orbital Drop Pods` → Build `Orbital Drop Pods Lv 1`:** Enables periodic `30s` cargo drops from Orbital Storage down to colonized planets.
5. **2nd Space Elevator Built (on a 2nd colonized planet):** Completing a 2nd `Space Elevator Lv 1` (`space_elevator >= 1` on `2+` colonized planets, plus `Orbital Drop Pods` researched) unlocks the **`Orbital Shipyard`** tech node (free cost, research timer).
6. **Research `Orbital Shipyard` → Build `Shipyard Lv 1`:** Unlocks the **`Shipyard`** sub-tab to construct additional **Colony Ships** (flat orbital cost — no per-ship cost growth; primary sink for orbital `Vol`, with starter orbital `Vol` covering `50%` of the first Shipyard-built Colony Ship) for expanding to the remaining orbits in the system and eventually deeper-space systems.

---

## 2. Top-Level Navigation & Solar Tab UI Architecture

### Top-Level Tabs (`.tablist`)
`[ Technology Tree ]   [ Planet ]   [ Solar ]`

- **`Solar`** stays `hidden` until `milestoneWon === true` (or `?unlock_all` is active).
- **Multi-Planet Scaling inside `#panel-planet`:** Keep a single top-level **Planet** tab and show a **Planet dropdown** (`<select>`) listing all worlds in the current solar system (both colonized and uncolonized) once the Solar Station is unlocked or `2+` planets are colonized. Selecting an uncolonized world displays its orbital survey yields (Power, `Fer`, `Sil`, `Vol` + Lv 1 rates) and a **Colonize** button using a docked Colony Ship. Cost chips across building/station/tech cards use the 3-character short names (`Fer`, `Sil`, `Vol`).
- *(The inline `#victoryBanner` panel on `#panel-planet` is removed; `#victoryDialog` remains the Milestone 1 completion prompt.)*

### Inside `#panel-solar`
Reuses Milestone 1's dark-glass UI components (`command-card`, sticky `.storage-line`, `.buildings-list` row cards, accessible sub-tabs):

- **Meta Line:** `<SystemPrefix> High Orbit • Solar Station`
- **Sticky Orbital Bar (`.storage-line`):**
  - Left (pinned, stacked above resources on `<= 720px`): **Station Power** (`Demand / Capacity MW` + efficiency badge).
  - Right (overflowing marquee ticker): **Orbital Storage** per-resource `stock / cap` + net orbital flow rate (`+/5s`). Pin binding/short resources prominently when inspecting build costs.
- **4 Segmented Sub-Pills (`Station` | `Logistics` | `Shipyard` | `Orbital Fleet`):**

```text
[ Technology Tree ]   [ Planet ]   [ Solar ]
────────────────────────────────────────────────────────────────────
Kestrel High Orbit • Solar Station
┌─ STICKY ORBITAL BAR ─────────────────────────────────────────────┐
│ Pow Demand/Cap MW [100%] │ Fer stock/cap  Sil stock/cap  Vol …   │
└──────────────────────────────────────────────────────────────────┘
[ Station ]   [ Logistics ]   [ Shipyard 🔒 ]   [ Orbital Fleet ]
```

#### Sub-Tab 1: `Station` *(default)*
Standard `.buildings-list` cards. **All orbital construction and ship build costs are paid strictly from Orbital Storage** (never directly from surface vaults). Structure upgrades emphasize **`Fer`** and **`Fer + Sil`**, reserving **`Vol`** primarily for spacecraft (Colony Ships and future hulls).

| Building ID | Name | Unlock | Role | Power Draw | Notes |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `solar_satellites` | **Solar Satellites** | Default (Station unlock) | Generates continuous Station MW power | `0 MW` | `+25 MW/Lv`, Curve B `[-1, 4, -3, 1]` |
| `orbital_storage` | **Orbital Storage** | Default (Station unlock) | Expands **per-resource** orbital vault cap (`3.5×` planet cap) | `0 MW` | `11,900 × (1 + L² + 2L)` per resource |
| `orbital_drop_pods` | **Orbital Drop Pods** | Tech: `Orbital Drop Pods` (2nd planet colonized) | Drops up to `D(L) = round(89.25 × (1 + L² + 2L))` (`0.75%` of same-level Orbital Storage cap) resources from Orbit every `30s` of powered operation | `15 MW × L` (shed when paused) + `5%` payload loss (halted on Station brownout) | Inline **`[Drops: Active / Paused]`** toggle |
| `shipyard` | **Shipyard** | Tech: `Orbital Shipyard` (2nd Space Elevator built) | Unlocks orbital slipways & ship assembly | **Constant** `20 MW × L` (no pause toggle; brownout throttles hull assembly) | `Lv 0` → `Lv 1` unlocks `Shipyard` sub-tab; adds `10 × L × stationGridEfficiency` hull points per `5s` tick |

#### Sub-Tab 2: `Logistics`
- **Drop Cycle Header:**
  - Live `30s` progress bar (`Drop Progress Xs / 30s`) that advances **only** while unpaused and Station grid power is `100%` (clamped at `30s`, firing and resetting to `0` strictly on the `5s` economy tick; freezes in place during pause or Station brownout), drop capacity `D(L)`, active MW draw (`0 MW` when paused), `5%` heat-shield/pod loss note, and prominent 1-click **`[Pause Drops / Resume Drops]`** toggle (banks resources in Orbit for upgrades or Colony Ships).
- **Per-Planet Logistics & Priority Matrix** (controlled strictly from **Solar → Station** / **Solar → Logistics**; ordered by `solarStation.dropPriorityOrder`, keeping the **Planet** tab dropdown in fixed orbital order `a–g`):
  - **Drag-and-Drop Priority Reordering:** Dedicated drag handle (`pointerdown` drag with drop marker and `Escape` cancel) plus accessible **`↑` / `↓`** move buttons reorder colonized planets top-to-bottom. Drops cascade from rank `#1` downward.
  - **Space Elevator (`Planet → Orbit`):** `ON / OFF` toggle (sheds `20 MW × L` when `OFF`), level, `liftCap` & upkeep readout, status badge (`Lifting`, `Idle — below cap`, `Idle — orbit full`, `Paused — low upkeep`, `Paused — brownout`, `Off`).
  - **Orbital Drop Pods Receive Filter (`Orbit → Planet`):** Per-resource opt-in toggles (`[✓ Fer] [✓ Sil] [✓ Vol]` + unlocked Tier-2/3 resources), free surface headroom (`cap - current`), and live projected next-`30s` drop preview (`+X Fer, +Y Sil...` net or skip reason).

#### Sub-Tab 3: `Shipyard` *(disabled pill until `shipyard >= 1`)*
- Disabled pill while `shipyard === 0` showing unlock hint (`2nd Space Elevator` → `Orbital Shipyard` tech → `Shipyard Lv 1`).
- Once unlocked:
  1. **Active Slipway Queue** bar at top (current ship build + hull points progress bar, waiting-for-resources notice with short cost chips, and removable FIFO queued orders list).
  2. **Ship Blueprint Rows** reusing `.building-row` (`[Art] | Ship Name + Hull Points + Flat Cost | [ Build +1 ]`, starting with **Colony Ship** and leaving clean room for future ship classes).
- **FIFO Slipway Queue & Deferred Payment:** Clicking **`[ Build +1 ]`** starts construction immediately if the slipway is idle, the queue is empty, and Orbital Storage can afford the ship's flat cost; otherwise the ship is appended to `solarStation.shipQueue` (cap `50`) **without deducting resources**. Cost is subtracted only when a ship is about to enter construction. If Orbital Storage cannot afford the head of the queue on a `5s` tick, it remains queued and retries on the next `5s` tick. Unstarted queued ships can be removed cleanly via `×` with zero resource mutation.
- **Hull-Point Assembly Rule:** Each ship blueprint defines a **`hullPoints`** requirement (larger ships require more hull points). Every `5s` economy tick, an active Shipyard adds **`10 × L × stationGridEfficiency`** hull points to the current ship (constant `20 MW × L` draw; brownout throttles proportionally rather than hard-locking). When accumulated points reach `>= ship.hullPoints`, that ship completes and any excess hull points **roll over into the next affordable queued ship(s)** on the same `5s` tick (allowing high-level Shipyards to build swarms of smaller ships without losing throughput). Leftover hull points are discarded when the queue is empty or the head of the queue cannot be afforded.

#### Sub-Tab 4: `Orbital Fleet`
- Always available once the Solar Station is unlocked.
- Lists docked ships **ship-by-ship** (e.g. `Colony Ship #1` granted on Homeworld Space Elevator completion), each showing role, status badge (`Docked`), description, and quick action (**`Choose Planet…`** jumping to the **Planet** tab dropdown with an uncolonized planet selected).

---

## 3. Orbital Storage (`3.5×` Planetary Cap)

Because microgravity racks do not support surface gravity loads, Orbital Storage scales at **`3.5×`** planetary Storage Depot capacity. Caps are strictly **per-resource** (never a shared pool, preventing one full resource from blocking another):

$$\text{orbitalCap}(L) = 3.5 \times 3{,}400 \times (1 + L^2 + 2L) = 11{,}900 \times (1 + L^2 + 2L)$$

| Level `L` | Per-Resource Orbital Cap | Planetary Cap (Reference) |
| :---: | :---: | :---: |
| `0` | `11,900` | `3,400` |
| `1` | `47,600` | `13,600` |
| `2` | `107,100` | `30,600` |
| `3` | `190,400` | `54,400` |

---

## 4. Space Elevator Mechanics (`Planet → Orbit`, every `5s` tick)

`space_elevator` becomes multi-level (`maxLevel: Infinity`) on every planet:

- **Costs:**
  - `Lv 0 → Lv 1` (`starterCost`): `{ ferrite: 17000, silicates: 12750, volatiles: 7650 }`, duration `120s` (constructing the tether).
  - `Lv 2+` (climber upgrades): **`1/10th` base** `{ ferrite: 1700, silicates: 1275, volatiles: 765 } × f(n)` on Curve B `[-1, 4, -3, 1]` (`Lv 2: 5,100 Fer`, `Lv 3: 18,700 Fer`, `Lv 4: 52,700 Fer`, fitting cleanly inside `Storage Depot Lv 2/3`).
- **Power & Toggle:** Draws constant `20 MW × L_e` on the planet's surface grid **while toggled `ON`**. Toggling `OFF` sheds the `MW` draw and pauses uplift. Later planetary brownouts only throttle/pause that planet's uplift — they never re-lock the `Solar` tab.
- **Per-Level Upkeep & Lift Capacity** (relative to uniform Tier-1 `Lv 1` extractor `baseOutput`: `3 Fer / 3 Sil / 3 Vol` per `5s`):
  - **Flat material upkeep per active lift tick:** `U(L_e, k) = 0.10 × L_e × baseOutput[k]` (`0.30 Fer`, `0.30 Sil`, `0.30 Vol` per `5s` × `L_e`; `0` for Tier-2+ exotic resources). Same flat upkeep paid whether 1 or 3 resources are at cap.
  - **Per-tick lift capacity:** `liftCap(L_e, r) = 0.75 × L_e × baseOutput[r]` (`2.25 Fer`, `2.25 Sil`, `2.25 Vol` per `5s` × `L_e`, i.e. `1,620` each per hour at `Lv 1`).
  - *Sanity bound:* On a worst-case `40%`-roll Tier-1 planet at `Extractor Lv 1` (`1.20/5s`), `Elevator Lv 1` upkeep is `0.30/5s` (`4×` margin).

### Exact Per-Tick Equations (With Epsilon & Simultaneous Allocation)
Let $S_r$ be surface stock at tick start, $\text{cap}$ the planet's unified surface cap, $P_r$ brownout-adjusted production this `5s` tick, $U_r$ flat upkeep ($0$ for exotics), $\text{liftCap}_r(L_e)$, and $\text{orbFree}_r$ Orbital Storage free space for resource $r$.

1. **Cap check (with floating-point epsilon):**
   $$\text{isAtCap}_r = (S_r \ge \text{cap} - 10^{-6})$$
2. **Desired lift per planet (upkeep subtracted directly from production rate):**
   $$\text{wantLift}_{p,r} = \begin{cases} \min\bigl(\text{liftCap}_r(L_{e,p}),\; \max(0,\; P_{p,r} - U_{p,r})\bigr) & \text{if } \text{isAtCap}_{p,r} \text{ and elevator ON} \\ 0 & \text{otherwise} \end{cases}$$
   - Exclude planets that fail the upkeep guard: $\text{wantLift}_{p,r} = 0$ across all $r$ on planet $p$ if $S_{p,k} + P_{p,k} < U_{p,k}$ for any upkeep resource $k \in \{\text{ferrite}, \text{silicates}, \text{volatiles}\}$.
3. **Simultaneous `orbFree[r]` allocation across planets:**
   - For each resource $r$, distribute `orbFree[r]` simultaneously across planets with `wantLift[p, r] > 0` using **equal-share water-filling**, capped by `wantLift[p, r]`, producing `lifted[p, r]`. This eliminates planet-index order bias (`a` always starving `b`).
4. **Apply update (all-or-nothing per planet, only if `sum_r(lifted[p, r]) > 0`):**
   - Compute $\text{surplus}_{p,r} = P_{p,r} - U_{p,r} - \text{lifted}_{p,r}$ first (avoids floating-point drift when adding/subtracting at large caps).
   - $\text{Orbital}_r \leftarrow \text{Orbital}_r + \text{lifted}_{p,r}$
   - $S'_{p,r} \leftarrow \min(\text{cap},\; \max(0,\; S_{p,r} + \text{surplus}_{p,r}))$
   - *(If no lift executes on planet $p$, apply standard $S'_{p,r} = \min(\text{cap},\; S_{p,r} + P_{p,r})$ without deducting upkeep.)*

Worked example (`cap = 1,000`, `liftCap = 50`, `U = 10`):
- **`Fer` at cap** (`S = 1,000`, `P = 100`): `lifted = min(50, 100 - 10) = 50`; `surplus = 40`; `S' = min(1000, 1040) = 1,000` (pinned at cap, zero sawtooth dip).
- **`Vol` below cap** (`S = 400`, `P = 6`): `lifted = 0`; `surplus = -4`; `S' = 396`.

---

## 5. Orbital Drop Pods Mechanics (`Orbit → Planets`, every `30s` powered)

Tracks a persistent `dropProgressSeconds ∈ [0, 30]` counter that advances continuously (clamped at `30s`) **only** when `orbital_drop_pods >= 1`, global drops are active (`dropPodsEnabled === true`), **and** Station grid efficiency is **`100%`** (`stationGridEfficiency >= 1 - 1e-9`, i.e., sufficient Station power with no brownout). When `dropProgressSeconds` reaches `30s`, it holds at `30s` (*"Ready — next tick"*) until the next `5s` economy tick, fires strictly after Space Elevator uplift, and resets to `0` — keeping Drop Pods aligned with the `5s` game/elevator tick while remaining step-size invariant across pauses.

- **Power Shedding & Station Brownout Cutoff:**
  - Pausing drops (`dropPodsEnabled === false`) freezes `dropProgressSeconds` in place and **sheds `15 MW × L`** of Station power demand (matching Space Elevator `OFF` shedding `20 MW × L`).
  - Any Station brownout completely cuts off drops — the `30s` drop progress bar **freezes** at its current value (retaining progress without firing) and resumes once Station power returns to `100%`.
- **Cycle Gross Drop Budget `D(L)` (`0.75%` of same-level Orbital Storage cap):**
  $$D(L) = \text{round}\!\bigl(0.0075 \times \text{orbitalCap}(L)\bigr) = \text{round}\!\bigl(89.25 \times (1 + L^2 + 2L)\bigr) \quad (L \ge 1,\; D(0) = 0)$$

  | Level `L` | Gross Drop `D(L)` (`0.75%` of cap) | Net Delivered (`95%`) | Same-Level Orbital Cap (Reference) |
  | :---: | :---: | :---: | :---: |
  | `1` | `357` | `339.15` | `47,600` |
  | `2` | `803` | `762.85` | `107,100` |
  | `3` | `1,428` | `1,356.6` | `190,400` |

- **Default Receive Filters:** **`ON` everywhere** across all colonized planets (including Homeworld `Orbit a`). Capped planets automatically have `freeSpace = 0`, receiving `0` drops while full. A prominent 1-click **`[Pause Drops / Resume Drops]`** toggle lets players save orbital stock for Station builds or Colony Ships.
- **Upkeep (deadlock-free):**
  - **Station Power:** `15 MW × L` on the Solar Station grid while active (`0 MW` when paused). When Station power is insufficient (brownout), drops halt completely at `0` rather than throttling.
  - **Payload Loss (`5%`):** Heat-shield/pod loss shaved directly off the dropped payload — **no separate orbital upkeep resource required**. For each allocation, Orbital Storage deducts `grossDrop`, and the target planet receives `netDrop = 0.95 × grossDrop`. If `0` units drop, `0` is deducted.
- **Top-Down Planet Priority & Per-Planet Equal-Share Water-Filling:**
  - When `dropProgressSeconds >= 30s` fires on the `5s` tick (strictly after Space Elevator uplift), the remaining gross budget `D(L)` cascades **top-to-bottom** down `solarStation.dropPriorityOrder` (controlled by drag-and-drop or `↑`/`↓` buttons in **Solar → Logistics**; newly colonized planets append at the bottom while the **Planet** tab dropdown stays in fixed orbital order `a–g`).
  - For each planet `p` in priority order, remaining cycle budget splits **equally** via `waterFillEqualShare` across `p`'s eligible resources where:
    - Planet `p` has resource `r` opted **IN**,
    - `freeSpace(p, r) = cap(p) - S(p, r) > 1e-6`, and
    - remaining `Orbital[r] > 1e-6`.
  - Each resource bucket on planet `p` is clamped to `min(remOrbital[r], freeSpace(p, r) / 0.95)`. Leftover budget and orbital stock cascade down to the next planet in priority order.
  - Reset `dropProgressSeconds = 0` after executing the cycle (re-aligning cleanly with the `5s` economy tick).

---

## 6. Tier-2 / Tier-3 Cross-Planet Loop & Deep-Space Expansion (Future Milestones)

Per [PLANET_TIERS_AND_ECONOMY.md](PLANET_TIERS_AND_ECONOMY.md), Tier-2 (`Tungsten`, `Rare Earths`, `Hydrocarbons`) and Tier-3 (`Cryo-Helium`, `Superconductors`, `Xenocrystals`) worlds do not natively mine `Fer / Sil / Vol`. They still consume `Fer`, `Sil`, and `Vol` for local building construction and Space Elevator upkeep (`U_exotic = 0`), supplied through Orbital Drop Pods from Tier-1 colonies in the first two solar systems.

- **Deep-Space Route Establishment:** Accessing deeper or harsher solar systems may require launching **multiple Colony Ships** — some vessels may be lost en route or encounter worlds that are difficult to settle. Once a route/colony is established, subsequent ships and inter-system resource freight travel along that route **without loss**, reinforcing why Colony Ships keep a **flat build cost** rather than escalating per ship.

---

## 7. Fixed-Step Simulation & Save Schema (`version: 2`)

- **Fixed `5s` Tick Accumulator:** Add persistent `tickAccumulatorSeconds`, `tickCount`, and `dropProgressSeconds` (no `guard < 100` truncation across `24h` = `17,280` `5s` ticks / up to `2,880` `30s` drop cycles when powered). Build/research timers and `dropProgressSeconds` (clamped at `30s`) advance continuously while economy ticks execute strictly in deterministic phase order:
  1. Apply completed builds/research due at this tick.
  2. Surface production across all planets.
  3. Simultaneous Space Elevator uplift (`Planet → Orbit`, equal-share water-filling `orbFree[r]`).
  4. **Orbital Drop Pods (`Orbit → Planets`):** `dropProgressSeconds` charges continuously up to `30s` only when unpaused and Station grid efficiency is `100%`; on the `5s` tick when `dropProgressSeconds >= 30s`, execute top-down priority allocation (`dropPriorityOrder`, per-planet equal-share water-filling with `D(L) = round(89.25 × (1 + L² + 2L))` and `5%` payload loss), then reset `dropProgressSeconds = 0`.
  5. **Shipyard Slipway Assembly:** with constant `20 MW × L` Station draw when `shipyard >= 1`, start with `remHp = 10 × L × stationGridEfficiency` and loop while there is work:
     - If `activeShipBuild` is empty, drop any invalid IDs and peek `shipQueue[0]`. If `shipQueue` is empty or Orbital Storage cannot afford its flat cost, stop and discard any remaining `remHp` (keeping an unaffordable head queued to retry on the next `5s` tick). Otherwise deduct cost now, shift it off `shipQueue`, and start `activeShipBuild` at `0` hull points.
     - If `remHp > 0`, apply `remHp` toward `activeShipBuild`: when `remHp` completes the ship, increment `solarStation.ships[shipId]`, clear `activeShipBuild`, subtract the hull points spent, and continue the loop so excess hull points roll over into the next affordable queued ship(s) (or promote the next affordable queued ship at `0` hull points on exact completion).
  *(Running lift before drop prevents ping-ponging a freshly dropped resource straight back up on the same tick.)*
- **Save Schema (`version: 2`, no `v1` migration during active development):**
  - Stores `galaxy`, `planets: [homeworld, ...]` (each with its own `resources`, `buildings`, `elevatorEnabled`, `dropReceiveFilter`, and `activeBuilds`), `activePlanetId`, shared empire `tech` + `activeTechBuilds`, and `solarStation` (`unlocked`, `buildings`, `resources`, `activeBuilds`, `dropPodsEnabled`, `dropProgressSeconds`, `dropPriorityOrder`, `activeShipBuild`, `shipQueue`, `ships`).
  - Existing `v2` saves missing `dropPriorityOrder`, `tech.orbital_drop_pods`, `tech.orbital_shipyard`, `activeShipBuild`, or `shipQueue` backfill cleanly on load.
  - Unparseable, future, or older/incompatible saves (including `v1`) pause autosave and open `#saveErrorDialog` offering **Start New Game** or **Choose Seed…** instead of silently migrating or overwriting.
  - Gate Station unlock strictly on **`milestoneWon === true`** (granting the free Solar Station, starter stockpile, and `1` free docked Colony Ship automatically when Homeworld's Space Elevator Lv 1 is `ON` at `100%` grid efficiency).

---

## 8. Provisional Playtest Tuning Values
*(Subject to adjustment during playtesting.)*
1. **Implemented for Chunks 1 & 2 (provisional):**
   - Starter Solar Station baseline power: **`10.0 MW`** (`BASE_STATION_POWER_SUPPLY`)
   - Starter orbital stockpile: **`2,400 Fer / 1,400 Sil / 1,200 Vol`** (`STARTER_ORBITAL_STOCKPILE`)
   - `solar_satellites`: Curve B `[-1, 4, -3, 1]`, base cost `{ ferrite: 800, silicates: 400 }`, base duration `60s`, `+25 MW/Lv`, `0 MW` draw
   - `orbital_storage`: quadratic `[1, -1, 1]` (`n² - n + 1`), base cost `{ ferrite: 1200, silicates: 600 }`, base duration `90s`, `11,900 × (1 + L² + 2L)` per resource, `0 MW` draw
2. **Locked for Chunks 3 & 4 (provisional playtest values):**
   - Tech research (free cost, empire-wide):
     - **`Orbital Drop Pods`** (unlocked on 2nd planet colonized): **`2,520s`** (`42m`, continuing M1's `630s × k` cadence).
     - **`Orbital Shipyard`** (unlocked on 2nd Space Elevator built): **`3,150s`** (`52m 30s`).
   - `orbital_drop_pods`: quadratic `[1, -1, 1]` (`n² - n + 1`), base cost `{ ferrite: 1600, silicates: 800 }`, base duration `120s`, **`15 MW × L`** draw, `D(L) = round(89.25 × (1 + L² + 2L))` (`0.75%` of cap).
   - `shipyard`: Curve B `[-1, 4, -3, 1]`, base cost `{ ferrite: 3000, silicates: 1800 }`, base duration `180s`, **`20 MW × L`** draw, **`10 × L`** hull points per `5s` tick (excess hull points roll over into queued ships on the same tick; discarded if queue is empty or blocked).
   - `colony_ship`: **flat cost** `{ ferrite: 2000, silicates: 1200, volatiles: 2400 }` (no per-ship cost growth), **`1,200` hull points** (`120` ticks = `600s` / `10m` at Shipyard Lv 1; `300s` at Lv 2; `200s` at Lv 3), `0 MW` draw.
   *(Power synergy: `Drop Pods Lv 1 (15 MW)` + `Shipyard Lv 1 (20 MW)` = `35 MW`, matching `Solar Satellites Lv 1` (`10 + 25 = 35 MW`) exactly.)*
