# Rapid Fabrication Specification — Expedited Construction & Slipway Rush

> **Status:** Implemented — All 3 Rapid Fabrication techs, proportional rush quotes/actions, Shipyard HP rush, UI controls, and behavioral unit tests implemented on `feat/rapid-fabrication`. Extends [TECH_TREE_SPEC.md](TECH_TREE_SPEC.md) and [MILESTONE_2_SPEC.md](MILESTONE_2_SPEC.md).

---

## 1. Goals & Locked Design Decisions

1. **Three Domain-Specific One-Off Technologies (`maxLevel: 1`, Time-Only Research `cost: {}`):**
   - **`surface_auto_fabrication` (*Surface Auto-Fabrication*):** Unlocks rushing in-progress terrestrial planetary building upgrades (`BUILDING_DEFS` on any colonized planet), paid from that planet's surface vaults (`planet.resources`).
   - **`zero_g_swarm_assembly` (*Zero-G Swarm Assembly*):** Unlocks rushing in-progress Solar Station building upgrades (`STATION_BUILDING_DEFS`), paid strictly from Orbital Storage (`solarStation.resources`).
   - **`slipway_flash_welding` (*Slipway Flash-Welding*):** Unlocks rushing the active vessel currently assembling on the Shipyard slipway (`solarStation.activeShipBuild`), paid strictly from Orbital Storage (`solarStation.resources`).
   - *(Research timers themselves are never rushable.)*
2. **Pure Tech-Only DAG Gating (Zero Building-Level Gates on These 3 Nodes):**
   - `surface_auto_fabrication`: `parentTechs: [{ id: 'space_elevator', level: 1 }]` (`requiresBuilding: null`, `requiresPlanets: null`).
   - `zero_g_swarm_assembly`: `parentTechs: [{ id: 'surface_auto_fabrication', level: 1 }, { id: 'orbital_drop_pods', level: 1 }]` (`requiresBuilding: null`, `requiresPlanets: null`).
   - `slipway_flash_welding`: `parentTechs: [{ id: 'zero_g_swarm_assembly', level: 1 }, { id: 'orbital_shipyard', level: 1 }]` (`requiresBuilding: null`, `requiresPlanets: null`).
   - Under [`buildTechTreeIndex`](../engine.js#L467-L572)'s barycenter layer ordering, these 3 nodes form a planar, zero-crossing 2-column lattice across DAG Depths `3`, `4`, and `5`, and collapse to compact muted title pills once researched (`maxLevel: 1`).
3. **Exact Main-Spine Duration Progression (`+630s` / `+10m 30s` per DAG Depth):**
   - Depth 3 (`surface_auto_fabrication`): **`2520s` (`42m` = `4 × 630s`)**, matching Depth-3 sibling `orbital_drop_pods`.
   - Depth 4 (`zero_g_swarm_assembly`): **`3150s` (`52m 30s` = `5 × 630s`)**, matching Depth-4 sibling `orbital_shipyard`.
   - Depth 5 (`slipway_flash_welding`): **`3780s` (`1h 03m` = `6 × 630s`)**, continuing the spine progression by one `+630s` step.
4. **Proportional Nearest-Integer Cost & Immediate `-50%` Reduction:**
   - Button label: **`Rush (-50%)`**, appearing alongside live ticking `.cost-list` chips near the active construction progress bar only after the domain's tech is researched (or `?unlock_all` is active).
   - At `0%` progress (full duration or full Hull Points remaining), rush cost equals **`100%` of that upgrade's or ship's build cost**; at remaining fraction $r \in (0, 1]$, each resource cost is rounded to the nearest whole integer via [`roundWhole`](../engine.js#L120-L124): $\text{round}(\text{buildCost}_k \times r)$.
   - Clicking expends the rounded cost immediately and cuts remaining construction time (or remaining Hull Points via $\lceil H_{\text{rem}} / 2 \rceil$ for ships) by half. Players may click repeatedly on the same build while eligible and affordable (total extra resource spend is bounded above by a geometric series approaching $2\times$ the base build cost, naturally constrained by planetary or orbital storage caps).
5. **Tail-End Cutoff & Zero-Cost Guard (Preventing Zeno's Paradox & Free Clicks):**
   - `RUSH_MIN_REMAINING_SECONDS = TICK_INTERVAL_SECONDS` (`5s`, reusing [`TICK_INTERVAL_SECONDS`](../engine.js#L12)).
   - Disable `Rush (-50%)` (and reject in engine `canRush*` guards) whenever:
     1. Leftover time is **`<= 5s`**:
        - Terrestrial / Station buildings: `duration - progress <= RUSH_MIN_REMAINING_SECONDS + 1e-9`.
        - Active Shipyard vessel: [`getShipBuildEtaSeconds`](../engine.js#L2249-L2253)`(remHP, hpPerTick) <= RUSH_MIN_REMAINING_SECONDS` (i.e., `remHP <= hpPerTick` when `hpPerTick > 0`, meaning completion happens on the very next `5s` economy tick), or `remHP <= 1` when stalled at `0 HP/5s`.
     2. **OR** all rounded resource costs sum to **`0`** ($\sum_k \text{rushCost}_k \le 0$).
   - Individual minor resources whose proportional share rounds to `0` while at least one other resource rounds to `>= 1` are omitted from the displayed cost chips (avoiding `0 Vol` chip clutter).

---

## 2. Tech Tree DAG Topology & Node Definitions

### 2.1 Planar Lattice (Depths `0–5`)

```mermaid
flowchart TD
  FM3["Gate: Ferrite Miner Lv 3"] -.-> SE["Silicate Extraction (7m)<br/>Unlocks: Silicate Extractor"]
  SE --> SL["Pressurized Depot Logistics (5m 30s)<br/>Unlocks: Storage Depot"]
  SE --> VOL["Cryo-Volatile Harvesting (21m)<br/>Gate: Silicate Extractor Lv 3<br/>Unlocks: Volatile Harvester"]
  SL --> ELEV["Space Elevator (31m 30s)<br/>Gate: Volatile Harvester Lv 3<br/>Unlocks: Space Elevator"]
  VOL --> ELEV
  ELEV --> ODP["Orbital Drop Pods (42m)<br/>Gate: 2 Colonized Planets<br/>Unlocks: Orbital Drop Pods"]
  ELEV --> SAF["Surface Auto-Fabrication (42m)<br/>Unlocks: Terrestrial Rush (-50%)"]
  ODP --> OSY["Orbital Shipyard (52m 30s)<br/>Gate: Space Elevator Lv 1 x 2 Planets<br/>Unlocks: Shipyard"]
  ODP --> ZGA["Zero-G Swarm Assembly (52m 30s)<br/>Unlocks: Station Rush (-50%)"]
  SAF --> ZGA
  OSY --> SFW["Slipway Flash-Welding (1h 03m)<br/>Unlocks: Active Ship Rush (-50%)"]
  ZGA --> SFW
```

#### Barycenter Layer Ordering Verification
- **Layer 2:** `space_elevator` (centered at `0`)
- **Layer 3:** `orbital_drop_pods` (left, `-0.5`), `surface_auto_fabrication` (right, `+0.5`) — ordered by definition index (`orbital_drop_pods` precedes `surface_auto_fabrication`).
- **Layer 4:** `orbital_shipyard` (parent `orbital_drop_pods` → `avgPos = -0.5`), `zero_g_swarm_assembly` (parents `orbital_drop_pods` + `surface_auto_fabrication` → `avgPos = 0.0`) — placed left (`-0.5`) and right (`+0.5`), zero crossings.
- **Layer 5:** `slipway_flash_welding` (parents `orbital_shipyard` + `zero_g_swarm_assembly` → `avgPos = 0.0`, centered at `0`), zero crossings.

### 2.2 New `TECH_DEFS` Summary Table

| ID | Name | `parentTechs` | Depth | `baseDuration` | Building / Planet Gate | Unlocks | `shortDesc` |
| :--- | :--- | :--- | :---: | :---: | :---: | :--- | :--- |
| `surface_auto_fabrication` | **Surface Auto-Fabrication** | `space_elevator (Lv 1)` | `3` | `2520s` (`42m`) | None | Terrestrial building rush | Enables paying planetary resources to halve remaining construction time on active surface building upgrades. |
| `zero_g_swarm_assembly` | **Zero-G Swarm Assembly** | `surface_auto_fabrication (Lv 1)`, `orbital_drop_pods (Lv 1)` | `4` | `3150s` (`52m 30s`) | None | Station building rush | Enables paying Orbital Storage resources to halve remaining construction time on active Solar Station upgrades. |
| `slipway_flash_welding` | **Slipway Flash-Welding** | `zero_g_swarm_assembly (Lv 1)`, `orbital_shipyard (Lv 1)` | `5` | `3780s` (`1h 03m`) | None | Active ship slipway rush | Enables paying Orbital Storage resources to cut remaining Hull Points in half on the ship currently assembling in the Shipyard. |

### 2.3 Definition Snippet (Matches [`TECH_DEFS`](../engine.js#L574-L656))

```js
surface_auto_fabrication: {
  id: 'surface_auto_fabrication',
  name: 'Surface Auto-Fabrication',
  shortDesc: 'Enables paying planetary resources to halve remaining construction time on active surface building upgrades.',
  unlocks: ['Terrestrial Rush (-50%)'],
  parentTechs: Object.freeze([Object.freeze({ id: 'space_elevator', level: 1 })]),
  requiresBuilding: null,
  requiresPlanets: null,
  maxLevel: 1,
  baseDuration: 2520,
  scalingCoeffs: Object.freeze([1]),
  cost: {}
},
zero_g_swarm_assembly: {
  id: 'zero_g_swarm_assembly',
  name: 'Zero-G Swarm Assembly',
  shortDesc: 'Enables paying Orbital Storage resources to halve remaining construction time on active Solar Station upgrades.',
  unlocks: ['Station Rush (-50%)'],
  parentTechs: Object.freeze([
    Object.freeze({ id: 'surface_auto_fabrication', level: 1 }),
    Object.freeze({ id: 'orbital_drop_pods', level: 1 })
  ]),
  requiresBuilding: null,
  requiresPlanets: null,
  maxLevel: 1,
  baseDuration: 3150,
  scalingCoeffs: Object.freeze([1]),
  cost: {}
},
slipway_flash_welding: {
  id: 'slipway_flash_welding',
  name: 'Slipway Flash-Welding',
  shortDesc: 'Enables paying Orbital Storage resources to cut remaining Hull Points in half on the active Shipyard vessel.',
  unlocks: ['Ship Rush (-50%)'],
  parentTechs: Object.freeze([
    Object.freeze({ id: 'zero_g_swarm_assembly', level: 1 }),
    Object.freeze({ id: 'orbital_shipyard', level: 1 })
  ]),
  requiresBuilding: null,
  requiresPlanets: null,
  maxLevel: 1,
  baseDuration: 3780,
  scalingCoeffs: Object.freeze([1]),
  cost: {}
}
```

---

## 3. Exact Mathematical Model & Engine Semantics

### 3.1 Terrestrial & Station Building Rush (`planet.activeBuilds[id]` / `solarStation.activeBuilds[id]`)

For an active build job `{ progress, duration, targetLevel }` in `site.activeBuilds[buildingId]` (where `site` is a colonized planet with `BUILDING_DEFS` or `solarStation` with `STATION_BUILDING_DEFS`):

- **Base Cost Reference:** Resolve the upgrade's exact starting cost at `targetLevel - 1`:
  ```js
  const baseCost = def.getCost(Math.max(0, job.targetLevel - 1));
  ```
  This automatically picks `starterCost` when `targetLevel === 1` (e.g., `Space Elevator Lv 0 → Lv 1`: `17,000 Fer / 12,750 Sil / 7,650 Vol`) and polynomial cost when `targetLevel >= 2`.
- **Remaining Time & Fraction:**
  $$t_{\text{rem}} = \max(0,\; \text{job.duration} - \text{job.progress}), \qquad r = \operatorname{clamp}\!\left(\frac{t_{\text{rem}}}{\text{job.duration}},\; 0,\; 1\right)$$
- **Proportional Nearest-Integer Cost:**
  $$\text{rushCost}_k = \operatorname{roundWhole}(C_k \cdot r)$$
  - `displayCost` retains only keys where $\text{rushCost}_k > 0$ (hiding single resources that rounded down to `0`).
  - `totalCost` $= \sum_k \text{rushCost}_k$.
- **Eligibility Predicate (`canRush`):**
  1. Domain tech unlocked (`surface_auto_fabrication` for planets, `zero_g_swarm_assembly` for Solar Station — or `unlockAll === true`). For Station builds, `solarStation.unlocked || unlockAll` must also hold.
  2. Active job exists with `job.duration > 0`.
  3. **Time cutoff:** `belowThreshold` is `t_rem <= RUSH_MIN_REMAINING_SECONDS + 1e-9` (`<= 5s`). Must be `false`.
  4. **Zero-cost guard:** `totalCost > 0`.
  5. **Affordability:** `canAfford(site, displayCost)` against `planet.resources` (terrestrial) or `solarStation.resources` (station).
- **State Mutation on Rush:**
  1. `spendResources(site.resources, displayCost)` (reusing [`spendResources`](../engine.js#L2437-L2441)).
  2. Cut remaining time strictly in half:
     $$\text{job.progress} \leftarrow \text{job.duration} - \frac{t_{\text{rem}}}{2}$$
  3. Update `state.lastTickAt = nowMs`.

#### Worked Example (`Volatile Harvester Lv 1 → Lv 2`)
Base cost `C = { ferrite: 714, silicates: 459, volatiles: 204 }` (`DEFAULT_SCALING_COEFFS` factor `f(2) = 3`), duration `450s` (`7m 30s`):

| State | `t_rem` | `r` | `rushCost` (`Fer / Sil / Vol`) | Next `t_rem` | Status |
| :--- | :---: | :---: | :---: | :---: | :--- |
| Just started (`0%`) | `450s` | `1.00` | `714 / 459 / 204` | `225s` | Eligible |
| After 1st rush (`50%`) | `225s` | `0.50` | `357 / 230 / 102` | `112.5s` | Eligible |
| Late build (`90%`) | `45s` | `0.10` | `71 / 46 / 20` | `22.5s` | Eligible |
| Near finish (`5s` left) | `5s` | `0.0111` | `8 / 5 / 2` | — | **Disabled** (`<= 5s` cutoff) |

*(Note: For high-cost builds like `Space Elevator Lv 0 → Lv 1`, `starterCost = { 17,000 Fer, 12,750 Sil, 7,650 Vol }` fits inside `Storage Depot Lv 2` (`30,600` cap) — players must refill vaults or wait until `r` ticks down into affordable range.)*

### 3.2 Shipyard Active Slipway Rush (`solarStation.activeShipBuild`)

Unlike timed buildings, ships assemble via discrete `5s`-tick Hull Point additions scaled by Shipyard level and `stationGridEfficiency` (see [`advanceShipyard`](../engine.js#L2846-L2893)). Pricing ship rush on **remaining Hull Points** rather than wall-clock ETA keeps rush costs invariant to temporary Station brownouts and mid-build Shipyard upgrades.

- **Scope:** Strictly `solarStation.activeShipBuild` (whose base cost was already deducted when it entered the slipway). Unstarted FIFO orders in `solarStation.shipQueue` — including a `waiting_resources` head order — cannot be rushed.
- **Remaining Hull Points & Fraction:**
  $$H_{\text{total}} = \text{active.totalHullPoints} \text{ (or } \text{def.hullPoints}\text{)}, \qquad H_{\text{cur}} = \min(H_{\text{total}},\; \max(0,\; \text{active.hullPoints}))$$
  $$H_{\text{rem}} = \max(0,\; H_{\text{total}} - H_{\text{cur}}), \qquad r = \operatorname{clamp}\!\left(\frac{H_{\text{rem}}}{H_{\text{total}}},\; 0,\; 1\right)$$
- **Proportional Nearest-Integer Cost:**
  $$\text{rushCost}_k = \operatorname{roundWhole}(\text{def.cost}_k \cdot r)$$
  Paid strictly from `solarStation.resources` (Orbital Storage), omitting any resource that rounds to `0` from `displayCost`.
- **Ship `<= 5s` Leftover Rule (`belowThreshold`):**
  - Compute `hpPerTick = getShipyardHullPointsPerTick(state)` and `etaSeconds = getShipBuildEtaSeconds(H_rem, hpPerTick)`.
  - `belowThreshold` is `true` when:
    - `hpPerTick > 0` and `etaSeconds <= RUSH_MIN_REMAINING_SECONDS` (equivalent to `H_rem <= hpPerTick`, meaning the ship completes on the very next `5s` tick), **OR**
    - `hpPerTick <= 0` (stalled at `0 MW`) and `H_rem <= 1`.
- **Hull-Point Reduction Step:**
  $$\Delta H = \lceil H_{\text{rem}} / 2 \rceil, \qquad \text{active.hullPoints} \leftarrow \min(H_{\text{total}},\; H_{\text{cur}} + \Delta H)$$
- **Key Invariant (Preserving `5s`-Tick Rollover):**
  Because eligibility requires `H_rem > Math.max(1, hpPerTick)` (in particular `H_rem > 1` for any powered or unpowered state), $\lceil H_{\text{rem}} / 2 \rceil < H_{\text{rem}}$ strictly for all real $H_{\text{rem}} > 1$. Therefore rushing **always leaves `active.hullPoints < totalHullPoints`**, never bypassing [`advanceShipyard`](../engine.js#L2846-L2893)'s `5s`-tick completion and excess-HP queue rollover logic.

#### Worked Example (`Colony Ship`, `1,200 HP`, `cost = 2,000 Fer / 1,200 Sil / 2,400 Vol`, `Shipyard Lv 1 = 10 HP/5s`)

| State | `H_rem` | `ETA` | `r` | `rushCost` (`Fer / Sil / Vol`) | $\Delta H$ | Post-Rush `H_cur` | Status |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :--- |
| Just started (`0 / 1200`) | `1,200` | `10m` | `1.00` | `2,000 / 1,200 / 2,400` | `+600` | `600 / 1,200` | Eligible |
| After 1st rush (`600 / 1200`) | `600` | `5m` | `0.50` | `1,000 / 600 / 1,200` | `+300` | `900 / 1,200` | Eligible |
| Just above cutoff (`1189 / 1200`) | `11` | `10s` | `0.00917` | `18 / 11 / 22` | `+6` | `1,195 / 1,200` | Eligible |
| Next tick finishes (`1190 / 1200`) | `10` | `5s` | `0.00833` | `17 / 10 / 20` | — | — | **Disabled** (`ETA <= 5s`) |

### 3.3 Tick Flushing & Monotonic Price Safety

In [`app.js`](../app.js#L577-L602), clicking `Rush (-50%)` executes inside `performAction((now) => ...)`, which calls `flushPendingTick(now)` before running the rush handler. Because `progress` and `hullPoints` only advance monotonically between frames, flushing to `now` can keep the rush cost unchanged or reduce it by a small rounded amount — **never charging the player more than displayed** on the button's cost chips.

---

## 4. UI, Layout & Accessibility Specification

### 4.1 Zero Pre-Unlock Clutter
Rush controls (`.cost-list` + `Rush (-50%)` button) stay `hidden` whenever the domain's Rapid Fabrication tech is `< 1` and `?unlock_all` is inactive. Players who have not unlocked the feature see the exact existing construction progress bars with zero visual noise.

### 4.2 Planet & Station Building Rows (`.building-action-col`)

During an active build when the domain tech is unlocked, `.building-action-col` stacks:

```text
┌─ .building-action-col ───────────┐
│ [ ████████░░░░░░░░░  03:45     ] │  <- .build-progress (MM:SS countdown)
│   [ 357 Fer ] [ 230 Sil ] [102]  │  <- .cost-list (live positive-only rush chips)
│ [         Rush (-50%)          ] │  <- .btn.btn-secondary.build-rush-btn
└──────────────────────────────────┘
```

- **Button Classes & Touch Target:** `.btn.btn-secondary.build-rush-btn.interactive-scale` (inherits `min-height: 44px` inside `@media (max-width: 720px)` per [`style.css`](../style.css#L2374-L2379)).
- **States & Accessibility:**
  - **Eligible & affordable:** enabled `Rush (-50%)`, `aria-label="Rush (-50%) — <Building Name> construction"`.
  - **Unaffordable:** disabled `Rush (-50%)` with `.cost-list` kept visible and short resources flagged `.is-short` so players can see what is missing and watch the cost tick down into range.
  - **Cutoff reached (`<= 5s` remaining or `totalCost === 0`):** disabled `Rush (-50%)` (hiding `.cost-list` when `totalCost === 0`), `title="Completing imminently (≤ 5s remaining)"` (or `"Rush cost rounded to 0"` when blocked solely by `totalCost === 0`).
- **Overdrive Touch-Hold Safety:** Because `Rush (-50%)` is a native `<button>`, taps on it are automatically ignored by the `e.target.closest('button')` guard in [`buildRowsOnce`](../app.js#L1064-L1066).

### 4.3 Shipyard Slipway Card (`.slipway-card` on `Solar → Shipyard`)

When `activeShipBuild` is active and `slipway_flash_welding` is unlocked (or `?unlock_all` is active), render `.slipway-rush-row` directly beneath `#shipyardProgress` inside `progWrap`:

```text
┌─ .slipway-card ──────────────────────────────────────────────────┐
│ Colony Ship                          600 / 1,200 HP • ETA ~5m    │
│ [ ████████████████░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░ ] │
│ [ 1,000 Fer ] [ 600 Sil ] [ 1,200 Vol ]         [ Rush (-50%) ]  │  <- .slipway-rush-row
│ Rate: 10 HP/5s • Power: 20 MW constant                           │
└──────────────────────────────────────────────────────────────────┘
```

- Uses Orbital Storage (`state.solarStation.resources`) for `.is-short` chip highlighting.
- Accessible label: `aria-label="Rush (-50%) — <Ship Name> assembly"`.
- Hidden whenever the slipway is idle, waiting for resources on a queued head order, or `slipway_flash_welding` is not unlocked.
- On narrow viewports (`<= 720px`), `.slipway-rush-row` wraps cleanly with `min-height: 44px` on the button and left-aligned cost chips.

---

## 5. Save `v2` Compatibility & Developer Mode

### 5.1 Seamless Save `v2` Backfill
- **No `SAVE_VERSION` bump required.** [`validateLoadedState`](../engine.js#L3072-L3147) already iterates over `TECH_ORDER` and defaults any missing keys in `raw.tech` via `getTechLevel(raw.tech, id)` to `0`.
- Active terrestrial, station, and ship build jobs require **zero schema changes**, because rush cost is derived deterministically from `(buildingId, job.targetLevel - 1)` and `SHIP_DEFS[activeShipBuild.shipId].cost`.

### 5.2 Developer Mode (`?unlock_all`, `?checkpoint=1..4`)
- **`?unlock_all`:** Reveals all 3 Rapid Fabrication tech nodes in the DAG and displays `Rush (-50%)` on active terrestrial, station, and ship builds without mutating `state.tech`.
- **`?checkpoint=1..4`:** Keep all 3 Rapid Fabrication techs at **`0`** in Checkpoints 1–4.
  - **Implementation note:** [`applyCheckpoint`](../engine.js#L1506-L1540) currently only overwrites `TIER_1_TECH_IDS`, `orbital_drop_pods`, and `orbital_shipyard`. Update it to zero-initialize all `TECH_ORDER` keys before enabling checkpoint-specific techs so re-applying a checkpoint never leaks stale Rapid Fabrication research state.

---

## 6. Code Pointers (Exact Touchpoints for Implementation)

### 6.1 Simulation Engine — [`apps/astral-empire/engine.js`](../engine.js)

| Area | Symbols & Lines | Planned Change |
| :--- | :--- | :--- |
| **Constants** | Near [`TICK_INTERVAL_SECONDS`](../engine.js#L12) | Add `RUSH_MIN_REMAINING_SECONDS = TICK_INTERVAL_SECONDS` (`5`). |
| **Tech Definitions** | [`TECH_DEFS`](../engine.js#L574-L656) | Append `surface_auto_fabrication` (`2520s`), `zero_g_swarm_assembly` (`3150s`), and `slipway_flash_welding` (`3780s`) with pure tech-only `parentTechs`, `requiresBuilding: null`, `requiresPlanets: null`, `maxLevel: 1`, `cost: {}`. |
| **Checkpoints** | [`applyCheckpoint`](../engine.js#L1528-L1533) | Zero-initialize every `id` in `TECH_ORDER` before setting `TIER_1_TECH_IDS` / `orbital_drop_pods` / `orbital_shipyard`. |
| **Pure Rush Quote Helpers** | Near [`startSiteBuildingUpgrade`](../engine.js#L2400-L2415) / [`canQueueShipBuild`](../engine.js#L1301-L1341) | Add shared internal helper for proportional `roundWhole` cost + positive `displayCost` + `totalCost`, plus exported pure quote selectors `getBuildingRushQuote(state, buildingId, unlockAll, planetId)`, `getStationBuildingRushQuote(state, buildingId, unlockAll)`, and `getShipRushQuote(state, unlockAll)` returning `{ unlocked, active, remainingSeconds` / `remainingHp, ratio, cost, displayCost, totalCost, belowThreshold, affordable, canRush, reason }`. |
| **Rush Mutation Actions** | Near [`startBuildingUpgrade`](../engine.js#L2455-L2457) / [`startStationBuildingUpgrade`](../engine.js#L2478-L2480) | Add `rushBuildingUpgrade(state, buildingId, nowMs, unlockAll, planetId)`, `rushStationBuildingUpgrade(state, buildingId, nowMs, unlockAll)`, and `rushShipBuild(state, nowMs, unlockAll)`. Deduct `displayCost` via [`spendResources`](../engine.js#L2437-L2441), halve remaining time (or add `Math.ceil(remHP / 2)` HP), and update `state.lastTickAt`. |
| **Module Exports** | [`AstralEngine`](../engine.js#L3286-L3459) | Export `RUSH_MIN_REMAINING_SECONDS`, `getBuildingRushQuote`, `getStationBuildingRushQuote`, `getShipRushQuote`, `rushBuildingUpgrade`, `rushStationBuildingUpgrade`, `rushShipBuild`. |

### 6.2 Client UI & Styling — [`apps/astral-empire/app.js`](../app.js) & [`apps/astral-empire/style.css`](../style.css)

| Area | Symbols & Lines | Planned Change |
| :--- | :--- | :--- |
| **Building Row Shell** | [`createBuildingRowShell`](../app.js#L861-L920) | Add `rushBtn` (`.btn.btn-secondary.build-rush-btn.interactive-scale`, initially `hidden`) inside `.building-action-col` below `progress.wrap` (reusing `costList` for live rush cost chips while an active build is rush-unlocked). |
| **Planet & Station Click Handlers** | [`buildRowsOnce`](../app.js#L1111-L1116), [`buildStationRowsOnce`](../app.js#L1163-L1165) | Wire `rushBtn` clicks through [`performAction`](../app.js#L577-L602) calling `Engine.rushBuildingUpgrade` / `Engine.rushStationBuildingUpgrade` (with toast feedback). |
| **Active Build Action Area** | [`updateBuildActionArea`](../app.js#L1250-L1273), [`updateBuildings`](../app.js#L1421-L1429), [`updateSolarTab`](../app.js#L1516-L1523) | Pass `rushQuote` and `buildingName`; when `activeJob && rushQuote.unlocked`, display live ticking `rushQuote.displayCost` chips and `rushBtn` with accurate `disabled`, `title`, and `aria-label` states. |
| **Shipyard Slipway Rush Row** | [`ensureShipyardShell`](../app.js#L1608-L1623), [`updateShipyardPanel`](../app.js#L1776-L1793) | Add `.slipway-rush-row` (live Orbital Storage `.cost-list` + `Rush (-50%)` button) inside `progWrap`, wired through [`performAction`](../app.js#L577-L602) calling `Engine.rushShipBuild`. |
| **Styles & Mobile Touch Targets** | [`style.css`](../style.css#L826-L897), [`style.css`](../style.css#L2238-L2273), [`style.css`](../style.css#L2374-L2379) | Style `.build-rush-btn` and `.slipway-rush-row` (flex-wrap alignment, `.cost-list` justification, `<= 720px` responsive stacking, and `min-height: 44px` tap targets). |

---

## 7. Behavioral Unit Test Plan ([`apps/astral-empire/engine.test.js`](../engine.test.js))

Following repository testing guidelines (**test behavioral invariants, state transitions, edge cases, and migrations — avoid brittle literal/copy change-detection tests**):

1. **DAG Topology & Pure Tech-Only Gating Invariants:**
   - Assert acyclic topological traversal across all 9 tech nodes with zero missing parent refs and expected DAG convergence into `zero_g_swarm_assembly` and `slipway_flash_welding`.
   - Verify each Rapid Fabrication tech becomes researchable strictly once its parent tech(s) reach `Lv 1`, without requiring any extra building levels or colonized planets.
2. **Proportional Cost & Halving Mechanics (Terrestrial & Station):**
   - Verify at `progress = 0` that rush cost matches `def.getCost(targetLevel - 1)` for both `starterCost` (`Lv 0 → Lv 1`, e.g., Space Elevator) and polynomial upgrades (`Lv 1 → Lv 2+`).
   - Verify intermediate progress scales costs proportionally with nearest-integer rounding, deducts from `planet.resources` vs `solarStation.resources` respectively, and halves remaining time across repeated clicks while remaining eligible and affordable.
3. **Tail-End `<= 5s` & All-Zero Cost Guards:**
   - Reject rushing (both `canRush === false` in quotes and `false` return with zero resource mutation from `rush*`) whenever `duration - progress <= 5s` or all rounded resource shares equal `0`.
   - Permit rushing when one minor resource rounds to `0` while at least one other resource rounds to `>= 1`, deducting only the positive resource(s) and omitting `0` entries from `displayCost`.
4. **Shipyard Hull-Point Rush & `5s`-Tick Rollover Compatibility:**
   - Reject rushing when the slipway is idle or only contains unpaid `shipQueue` orders (including `waiting_resources` head orders).
   - Scale ship rush cost strictly from Orbital Storage by `remHP / totalHP`; add `Math.ceil(remHP / 2)` HP; keep cost invariant under Station brownout; block rushing once `getShipBuildEtaSeconds(remHP, hpPerTick) <= 5` (or `remHP <= 1` when stalled at `0 HP/5s`).
   - Confirm rushing strictly preserves `active.hullPoints < totalHullPoints` and deterministic completion + excess-HP queue rollover on the subsequent `5s` tick.
5. **Save `v2` Backfill & Checkpoint Isolation:**
   - Deserializing an existing `v2` save missing the 3 new tech IDs succeeds cleanly with all 3 initialized to `0`.
   - Re-applying `applyCheckpoint(1..4)` on a state where Rapid Fabrication techs were set to `1` resets all 3 back to `0`.
