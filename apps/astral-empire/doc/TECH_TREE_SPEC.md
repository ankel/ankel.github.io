# Technology Tree & Repeatable Research Specification

> **Status:** Full DAG + 2D Map UI Implemented (multi-parent `parentTechs` DAG with diamond convergence `storage_logistics` + `volatiles` → `space_elevator`, Kahn's topological sort + barycenter `TECH_LAYERS`, generic triangular `+25%/Lv` building scaling, `30s` duration / nearest-whole rounding, collapsed muted finite researched nodes, configurable concurrency default `1`, and unified desktop/mobile 2D pannable SVG map viewport). Extends [MILESTONE_1_SPEC.md](MILESTONE_1_SPEC.md) and [MILESTONE_2_SPEC.md](MILESTONE_2_SPEC.md).

---

## 1. Goals & Locked Design Decisions

1. **Full Directed Acyclic Graph (`N → M` Prerequisites & Descendants):**
   - Replace the 1D linear chain (`TECH_ORDER` rendered top-to-bottom) with a full DAG where a node can branch into multiple descendants **and** converge multiple parent tech prerequisites (e.g., `space_elevator` requires both `storage_logistics` and `volatiles`).
   - Store parent arrays on child definitions (`parentTechs: [{ id, level }, ...]`, with backward-compatible fallback for single `parentTech` / `requiresTech`) and derive `TECH_ROOTS`, `TECH_PARENTS`, `TECH_CHILDREN`, `TECH_EDGES`, Kahn topological `TECH_ORDER`, longest-path `TECH_DEPTH`, and barycenter-ordered `TECH_LAYERS` once at engine load.
2. **Unified Level-Based Tech Model (One-Off + Repeatable):**
   - Every tech node tracks an integer level `0..maxLevel` in `state.tech[techId]` (replacing boolean `true / false`), mirroring building levels:
     - **One-off unlock nodes:** `maxLevel: 1` (`0` = unresearched, `1` = researched).
     - **Repeatable bonus nodes:** `maxLevel: Infinity` (or a finite cap `> 1`), remaining researchable at `Lv 1 → Lv 2 → Lv 3...` with escalating research times and accelerating bonuses.
3. **Time-Only Research Costs:**
   - All researches (one-off and repeatable) cost **time only** (`cost: {}`, zero surface or orbital resource expenditure).
   - Research durations reuse [`calculatePolynomialCost(baseDuration, scalingCoeffs, currentLevel)`](../engine.js#L142-L154) so tech timers share the exact polynomial machinery used by building upgrade durations.
4. **Configurable Research Concurrency (`default = 1`):**
   - Default to **`DEFAULT_MAX_CONCURRENT_RESEARCH = 1`** active empire-wide research at a time so branching and repeatable timers represent meaningful prioritization choices.
   - Expose concurrency through `getMaxConcurrentResearch(state)` (reading `state.maxConcurrentResearch` / future modifiers with fallback to `DEFAULT_MAX_CONCURRENT_RESEARCH`) while keeping `state.activeTechBuilds` keyed by `techId` so raising concurrency to `2+` later requires zero schema or tick-loop refactoring.
5. **Generic Triangular Scaling Function (Techs & Buildings):**
   - Provide generic triangular math helpers (`getTriangularNumber`, `calculateTriangularBonus`, `calculateTriangularMultiplier`) with an optional `levelOffset` parameter so the **exact same function** can drive:
     - Repeatable research bonuses (`levelOffset = 0`, where `Lv 1, 2, 3, 4` yield `1×, 3×, 6×, 10×` of `stepBonus`), and
     - Super-linear scaling on top of **existing buildings** (`levelOffset = 1` preserves exact `Lv 1` starter outputs while giving `Lv 2, 3, 4...` accelerating gains, or `levelOffset = 0` for direct triangular output/bonus curves).
6. **First Milestone Topology — Split Storage from Silicate Extractor:**
   - Repeatable bonus branches are deferred until specific bonus lines are finalized; the architecture and modifier pipeline must be ready for them.
   - The first concrete tree-branching milestone splits `silicates_and_storage` into two distinct nodes: **`silicate_extraction`** (unlocks `Silicate Extractor`) and **`storage_logistics`** (unlocks `Storage Depot`), creating the first `1 → 2` branch in Milestone 1 with seamless `v2` save backfill.

---

## 2. Generic Mathematical Primitives

### 2.1 Polynomial Research Duration (Existing Helper Reuse)

[`calculatePolynomialCost(baseCost, coeffs, currentLevel)`](../engine.js#L142-L154) already accepts a numeric scalar `baseDuration` and evaluates the ascending coefficient array `[c0, c1, c2, ...]` at target level $n = L + 1$:

$$\text{duration}(L) = \text{round}\!\bigl(\text{baseDuration} \times f(L + 1)\bigr)$$

Because all standard curves in [`engine.js`](../engine.js#L109-L113) satisfy $f(1) = 1$:
- **Constant `[1]`:** $f(1) = 1$ (fixed duration for `maxLevel: 1` nodes).
- **Quadratic `STORAGE_SCALING_COEFFS` (`[1, -1, 1]`, $n^2 - n + 1$):** $1, 3, 7, 13, 21, 31\dots$
- **Cubic `DEFAULT_SCALING_COEFFS` (`[-1, 4, -3, 1]`, $n^3 - 3n^2 + 4n - 1$):** $1, 3, 11, 31, 69, 131\dots$

Every `TECH_DEFS[id]` entry can implement `getDuration(level)` identically to [`BUILDING_DEFS`](../engine.js#L172-L174):

```js
getDuration(level = 0) {
  return calculatePolynomialCost(this.baseDuration, this.scalingCoeffs, level);
}
```

### 2.2 Generic Triangular Function (Techs + Existing Buildings)

Define the $k$-th triangular number for integer $k = \max(0, \lfloor x \rfloor)$:

$$T(k) = \frac{k(k + 1)}{2} \quad (0, 1, 3, 6, 10, 15, 21, \dots)$$

Its marginal gain at step $k \ge 1$ is $\Delta T(k) = T(k) - T(k - 1) = k$, meaning **each additional level grants a strictly larger bonus increment than the previous level**.

#### Proposed Generic Helpers in [`engine.js`](../engine.js#L123-L155)

```js
/**
 * Returns the k-th triangular number k * (k + 1) / 2 for clamped integer k >= 0.
 * Sequence: k=0 -> 0, k=1 -> 1, k=2 -> 3, k=3 -> 6, k=4 -> 10, k=5 -> 15.
 */
function getTriangularNumber(level) {
  const k = Math.max(0, Math.floor(Number(level) || 0));
  return (k * (k + 1)) / 2;
}

/**
 * Evaluates a triangular additive bonus: stepBonus * T(level - levelOffset).
 * - levelOffset = 0 (repeatable tech): Lv 0 -> 0, Lv 1 -> 1*s, Lv 2 -> 3*s, Lv 3 -> 6*s...
 * - levelOffset = 1 (existing building self-scaling): Lv 1 -> 0, Lv 2 -> 1*s, Lv 3 -> 3*s...
 */
function calculateTriangularBonus(level, stepBonus, levelOffset = 0) {
  const effectiveLevel = Math.max(0, Math.floor(Number(level) || 0) - Math.floor(Number(levelOffset) || 0));
  const step = Number(stepBonus) || 0;
  return step * getTriangularNumber(effectiveLevel);
}

/**
 * Evaluates a multiplicative triangular factor: 1 + stepBonus * T(level - levelOffset).
 */
function calculateTriangularMultiplier(level, stepBonus, levelOffset = 0) {
  return 1 + calculateTriangularBonus(level, stepBonus, levelOffset);
}
```

#### How One Helper Serves Both Systems

| Use Case | Formula | `Lv 0` | `Lv 1` | `Lv 2` | `Lv 3` | `Lv 4` |
| :--- | :--- | :---: | :---: | :---: | :---: | :---: |
| **Repeatable Tech Multiplier** (`step = 0.05`, `offset = 0`) | `calculateTriangularMultiplier(L_tech, 0.05, 0)` | `1.00×` | `1.05×` (`+5%`) | `1.15×` (`+15%`) | `1.30×` (`+30%`) | `1.50×` (`+50%`) |
| **Building Self-Synergy Multiplier** (`step = 0.05`, `offset = 1`) | `L_b * baseOutput * calculateTriangularMultiplier(L_b, 0.05, 1)` | `0` | `1.00 × base` | `2.10 × base` | `3.45 × base` | `5.20 × base` |
| **Building Effective-Unit Output** (`step = 0.25`, `offset = 1`) | `baseOutput * (L_b + calculateTriangularBonus(L_b, 0.25, 1))` | `0` | `1.00 × base` | `2.25 × base` | `3.75 × base` | `5.50 × base` |
| **Pure Triangular Building Curve** (`step = 1`, `offset = 0`) | `baseOutput * getTriangularNumber(L_b)` | `0` | `1 × base` | `3 × base` | `6 × base` | `10 × base` |

- Setting `levelOffset = 1` when layering onto an existing building guarantees **`Lv 1` output remains `1.00 × baseOutput`**, preserving all Milestone 1 & 2 early-game starter math (`+15 MW` Solar Array Lv 1, `+3/5s` Extractor Lv 1) while rewarding deeper single-planet investment at `Lv 2+`.
- **Phase 1 Applied Scaling & Rounding Rules:**
  - All existing scalable production buildings (`solar`, `ferrite_miner`, `silicate_extractor`, `volatile_harvester`, `space_elevator` lift cap, `solar_satellites`, `shipyard`) use `getScaledBuildingUnits(L, 0.25)` (`L + 0.25 × T(L - 1)` → `0, 1.00, 2.25, 3.75, 5.50...`, i.e., `+25%` per level).
  - All build/research durations round **up** to the nearest **`30s`** via `roundUpDurationSeconds(...)` / `calculatePolynomialDuration(...)` (`DURATION_ROUNDING_SECONDS = 30`, evaluating exact unrounded polynomial products before ceiling).
  - All production rates, power outputs, lift caps/upkeep, storage caps, drop budgets, and polynomial costs round to the **nearest whole number** via `roundWhole(...)` (with `minPositive = 1` on Space Elevator upkeep and lift cap, keeping lift cap base at `0.75 × 3 = 2.25` triangularly scaled → `2, 5, 8, 12, 17`).
- Setting `stepBonus = 0` reduces cleanly to current linear building scaling (`1.00×`).
- *(Note: Existing storage vaults `1 + L² + 2L` can also be expressed via triangular numbers as `1 + 2·T(L) + L`.)*

---

## 3. Tech Tree Schema, Concurrency & State Model

### 3.1 Node Definition Schema (`TECH_DEFS`)

```js
const DEFAULT_MAX_CONCURRENT_RESEARCH = 1;

const TECH_DEFS = {
  silicate_extraction: {
    id: 'silicate_extraction',
    name: 'Silicate Extraction',
    shortDesc: 'Unlocks Silicate Extractor to refine crystalline sands for optics and vault liners.',
    unlocks: ['Silicate Extractor'],
    parentTech: null, // Root node (no parent tech required)
    requiresBuilding: { id: 'ferrite_miner', level: 3 },
    requiresPlanets: null,
    maxLevel: 1,
    baseDuration: 420, // Provisional; see §4.2
    scalingCoeffs: [1],
    getDuration(level = 0) {
      return calculatePolynomialCost(this.baseDuration, this.scalingCoeffs, level);
    }
  },
  storage_logistics: {
    id: 'storage_logistics',
    name: 'Pressurized Depot Logistics',
    shortDesc: 'Unlocks Storage Depot to expand unified planetary resource vaults.',
    unlocks: ['Storage Depot'],
    parentTech: { id: 'silicate_extraction', level: 1 },
    requiresBuilding: null,
    requiresPlanets: null,
    maxLevel: 1,
    baseDuration: 330, // Provisional; see §4.2
    scalingCoeffs: [1],
    getDuration(level = 0) {
      return calculatePolynomialCost(this.baseDuration, this.scalingCoeffs, level);
    }
  },
  // Future repeatable node template:
  // extractor_overclock: {
  //   id: 'extractor_overclock',
  //   name: 'Extractor Overclocking',
  //   shortDesc: 'Increases surface mineral extractor throughput across all colonies.',
  //   unlocks: [],
  //   parentTech: { id: 'silicate_extraction', level: 1 },
  //   requiresBuilding: null,
  //   requiresPlanets: null,
  //   maxLevel: Infinity,
  //   baseDuration: 900,
  //   scalingCoeffs: STORAGE_SCALING_COEFFS, // [1, -1, 1] -> 1x, 3x, 7x, 13x...
  //   bonusStep: 0.05,                       // +5%, +15%, +30%, +50%...
  //   getDuration(level = 0) {
  //     return calculatePolynomialCost(this.baseDuration, this.scalingCoeffs, level);
  //   },
  //   getBonus(level = 0) {
  //     return calculateTriangularBonus(level, this.bonusStep, 0);
  //   }
  // }
};
```

- **Backward-compatible `parentTechs` normalization:** Accept `parentTechs: Array<'tech_id' | { id: 'tech_id', level: 1 }>` (falling back to single `parentTech` / `requiresTech`) via `getNormalizedParentTechs(def)`, with `getNormalizedParentTech(def)` retained as a compatibility wrapper returning the first parent. `getNormalizedBuildingPrereqs(def)` likewise accepts a single object or array for `requiresBuilding`.
- **Precomputed DAG Topology (`buildTechTreeIndex(TECH_DEFS)`):**
  - `TECH_ROOTS`: ordered list of tech IDs where `parents[id].length === 0`.
  - `TECH_PARENTS` / `TECH_CHILDREN` / `TECH_EDGES`: frozen incoming parents, deduplicated outgoing children, and flat `{ from, to, level }` edge list.
  - `TECH_ORDER`: Kahn's algorithm topological order (throws on missing parent refs or cycles, including cycles beneath valid roots).
  - `TECH_DEPTH` & `TECH_LAYERS`: longest-path depth per node and barycenter-ordered horizontal layer arrays used by the unified map renderer.
- **Multi-parent gating:** `isTechParentsMet(state, id)` (aliased by `isTechParentMet`) requires **all** parent techs to meet their required level (e.g., `space_elevator` requires both `storage_logistics` and `volatiles`), while `isTechAnyParentMet(state, id)` drives 1-hop DAG frontier visibility when at least one parent is unlocked.

### 3.2 State Representation & Save `v2` Compatibility

```json
{
  "tech": {
    "silicate_extraction": 1,
    "storage_logistics": 0,
    "volatiles": 0,
    "space_elevator": 0,
    "orbital_drop_pods": 0,
    "orbital_shipyard": 0
  },
  "activeTechBuilds": {
    "storage_logistics": {
      "progress": 120,
      "duration": 330,
      "targetLevel": 1
    }
  },
  "maxConcurrentResearch": 1
}
```

- **Level Readers:**
  - `getTechLevel(state, techId)`: returns `Math.max(0, Math.floor(Number(state.tech[techId]) || 0))` (coercing legacy `true → 1`, `false → 0` defensively if ever called on un-normalized test fixtures).
  - `isTechUnlocked(state, req)` (for buildings/station buildings with `requiresTech`): accepts string `'storage_logistics'` (requires `level >= 1`) or `{ id, level }`.
- **Configurable Concurrency:**
  - `getMaxConcurrentResearch(state)`:
    ```js
    function getMaxConcurrentResearch(state) {
      const configured = state && Number.isFinite(state.maxConcurrentResearch) && state.maxConcurrentResearch >= 1
        ? Math.floor(state.maxConcurrentResearch)
        : DEFAULT_MAX_CONCURRENT_RESEARCH;
      const bonusSlots = getTechModifiers(state).extraResearchSlots || 0;
      return Math.max(1, configured + bonusSlots);
    }
    ```
  - `canResearchTech(state, techId, unlockAll)`:
    1. `def` exists and `getTechLevel(state, techId) < def.maxLevel`.
    2. `!activeTech[techId]` (that specific node is not already mid-research).
    3. `Object.keys(activeTech).length < getMaxConcurrentResearch(state)` (concurrency cap check).
    4. `isTechPrereqMet(state, techId, unlockAll)` (`parentTech` meets required level, `requiresBuilding`, `requiresPlanets`).
  - **Optional `cancelTechResearch(state, techId, nowMs)`:** Because research costs only time and `maxConcurrentResearch` defaults to `1`, allowing players to cancel an in-flight research (discarding progress on that level) prevents accidental lock-in once long repeatable timers exist.

### 3.3 Centralized Modifier Pipeline (`getTechModifiers`)

To avoid scattering `state.tech.*` math across simulation equations, route all repeatable bonuses through a single pure selector:

```js
function getTechModifiers(stateOrTech) {
  // Accepts either full `state` or `state.tech` (returns neutral 1.0x multipliers when absent)
  return {
    extractorOutputMult: 1,
    solarOutputMult: 1,
    storageCapMult: 1,
    orbitalStorageCapMult: 1,
    elevatorLiftMult: 1,
    dropPodBudgetMult: 1,
    shipyardHullMult: 1,
    extraResearchSlots: 0
  };
}
```

When repeatable branches are added later, each repeatable tech contributes solely inside `getTechModifiers`, automatically propagating into surface rates, storage caps, orbital logistics, and UI tooltips.

---

## 4. First Milestone: Splitting `Storage Depot` from `Silicate Extractor`

### 4.1 Tree Topology (`1 → 2` Branch)

```mermaid
flowchart TD
  FM3[" Gate: Ferrite Miner Lv 3 "] -.-> SE["Silicate Extraction (maxLv 1)<br/>Unlocks: Silicate Extractor"]
  SE --> SL["Pressurized Depot Logistics (maxLv 1)<br/>Unlocks: Storage Depot"]
  SE --> VOL["Cryo-Volatile Harvesting (maxLv 1)<br/>Gate: Silicate Extractor Lv 3<br/>Unlocks: Volatile Harvester"]
  VOL --> ELEV["Space Elevator (maxLv 1)<br/>Gate: Volatile Harvester Lv 3<br/>Unlocks: Space Elevator"]
  ELEV --> ODP["Orbital Drop Pods (maxLv 1)<br/>Gate: 2 Colonized Planets<br/>Unlocks: Orbital Drop Pods"]
  ODP --> OSY["Orbital Shipyard (maxLv 1)<br/>Gate: Space Elevator Lv 1 × 2 Planets<br/>Unlocks: Shipyard"]
```

### 4.2 Why `storage_logistics` Branches Off `silicate_extraction`

1. **Exercises a True `1 → 2` Parent-to-Descendants Tree Immediately:** Completing `silicate_extraction` simultaneously reveals two sibling children (`storage_logistics` on the left branch and `volatiles` on the right progression spine) on a single connected tree.
2. **Eliminates a Early-Game Resource Trap:** [`BUILDING_DEFS.storage_depot`](../engine.js#L186) costs **`204 Fer + 102 Sil`** at `Lv 1`. If `storage_logistics` were a parallel root node before `silicate_extraction`, a new player with `1` concurrent research slot could pick `storage_logistics` first and finish it with `0 Sil` production capacity—unable to build the Storage Depot they just researched.
3. **Creates a Genuine Mid-M1 Pacing Choice:**
   - Base `Lv 0` storage cap is **`3,400`** ([`BASE_STORAGE_CAP`](../engine.js#L14)).
   - Every extractor upgrade through `Silicate Extractor Lv 3` (`1,870 Fer, 935 Sil`) and `Volatile Harvester Lv 3` (`2,618 Fer, 1,683 Sil, 748 Vol`) fits **under `3,400`** without `Storage Depot`, whereas `Space Elevator Lv 1` (`17,000 Fer, 12,750 Sil, 7,650 Vol`) strictly requires `Storage Depot Lv 2` (`30,600` cap).
   - Once `silicate_extraction` completes, the player can either research `storage_logistics` immediately while ramping `Silicate Extractor Lv 1 → 3` (expanding offline/idle buffer early), or push `volatiles` first and pick up `storage_logistics` while stockpiling for `Space Elevator`.
4. **Natural Anchor for Future Repeatables:** `storage_logistics` provides a dedicated logistics/compression branch anchor while `silicate_extraction` / `volatiles` / `orbital_*` anchor extraction and orbital branches.
5. **Timer Split (rounded up to nearest `30s`):** Previously `silicates_and_storage` was `630s` (`10m 30s`).
   - **Option A (Implemented — near-neutral total time):** `silicate_extraction = 420s` (`7m`) + `storage_logistics = 330s` (`5m 30s`) (`750s` combined, faster first building unlock at `7m`!).
   - **Option B (Preserve `630s` spine cadence):** `silicate_extraction = 630s` (`10m 30s`) + `storage_logistics = 330s` (`5m 30s`).

### 4.3 Seamless `v2` Save Migration (`silicates_and_storage` Backfill)

Existing `version: 2` saves in `localStorage` remain valid without bumping `SAVE_VERSION`:
- In [`deserializeState`](../engine.js#L2705-L2723):
  1. For each `id` in `TECH_ORDER`, parse `raw.tech[id]` as `typeof val === 'boolean' ? (val ? 1 : 0) : clampInt(val, 0, cap)`.
  2. **Legacy split backfill:** If `raw.tech.silicates_and_storage === true` or `Number(raw.tech.silicates_and_storage) >= 1`, set both `tech.silicate_extraction = Math.max(tech.silicate_extraction, 1)` and `tech.storage_logistics = Math.max(tech.storage_logistics, 1)`.
  3. **In-flight job migration:** If `raw.activeTechBuilds && raw.activeTechBuilds.silicates_and_storage` was running and `tech.silicate_extraction === 0`, migrate it to `activeTechBuilds.silicate_extraction` with `targetLevel: 1`, `duration: TECH_DEFS.silicate_extraction.getDuration(0)`, and `progress: Math.min(newDuration, oldProgress)`.
  4. **Concurrency clamp on load:** Respect `getMaxConcurrentResearch` when sanitizing `activeTechBuilds` so corrupted saves cannot exceed configured slots (unless `maxConcurrentResearch` in the save permits it).

---

## 5. UI Architecture for a Branching Tree

### 5.1 Recursive `.tech-subtree` Layout + SVG Edges (Desktop) & Indented Outline (Mobile)

Inside `#techPanelContent` (within the `1040px` [`.command-card`](../style.css#L76-L89)):

1. **DOM Structure (Single Render Tree for Desktop & Mobile):**
   ```html
   <div class="tech-tree-header">
     <span class="tech-lab-pill">Research Lab • 0 / 1 Active</span>
   </div>
   <div class="tech-dag-frame">
     <div class="tech-dag-viewport" role="region" aria-label="Technology tree map" tabindex="0">
       <div class="tech-dag-canvas">
         <svg class="tech-tree-svg" aria-hidden="true"></svg>
         <div class="tech-dag-layers">
           <div class="tech-dag-layer" data-depth="0">…</div>
           <div class="tech-dag-layer" data-depth="1">…</div>
           <div class="tech-dag-layer" data-depth="2">…</div>
         </div>
       </div>
     </div>
     <div class="tech-dag-edge-hints" aria-hidden="true"></div>
   </div>
   ```
2. **Unified Desktop & Mobile 2D Map (`> 720px` and `<= 720px`):**
   - Renders the exact same layered DAG and SVG connectors on **both desktop and mobile** (`.tech-tree-svg` is never hidden on small screens).
   - `.tech-dag-viewport` supports native 2D scrolling (`overflow: auto; touch-action: pan-x pan-y; overscroll-behavior: contain`) on touch devices plus mouse drag-to-pan on desktop (4px drag threshold, ignoring interactive controls) and a **`Center Map`** button in `.tech-tree-header`.
   - `.tech-dag-edge-hints` draws subtle 4-direction scrollability affordance gradients driven by `.can-scroll-top/bottom/left/right` classes toggled on scroll/resize.
   - Desktop cards use `inline-size: 256px` (`gap: 24px` horizontal, `40px` vertical); mobile cards tighten to `inline-size: 216px` (`gap: 16px` horizontal, `34px` vertical) so diamond merges read clearly inside a compact pannable map frame without causing outer page overflow.
   - `<svg class="tech-tree-svg">` routes every visible edge in `TECH_EDGES`: spreading exit/entry ports when fan-out/fan-in > 1, using orthogonal rounded elbows for adjacent layers and curved cubic Beziers when spanning multiple layers, sorted by priority (`is-locked` → `is-researched` → `is-satisfied` → `is-available`).

### 5.2 Fog-of-War Frontier & Repeatable Node States

Replace the single bottom `nextLocked` `.tech-hint-box` with **1-hop DAG frontier visibility**:
- **Before `ferrite_miner >= 3` (no root unlocked yet):** Keep the existing top-level `.tech-hint-box` (`"Upgrade Ferrite Miner to Lv 3 (best: Lv X) to unlock the first technology."`).
- **Once any parent node reaches its required level (`isTechAnyParentMet`):** Render the child node in its `TECH_DEPTH` layer:
  - **Available (`isTechPrereqMet === true`):** Blue-bordered `.is-available` card with active **`Research (Xm Ys)`** button (or disabled with `"Research slot busy"` when another node is researching and `activeCount >= maxConcurrent`).
  - **1-Hop Frontier Locked (`isTechAnyParentMet` true, remaining parent tech/building/planet gate unmet):** Muted dashed `.is-locked-frontier` card showing the node title, description, and per-item prerequisite list (`getTechPrereqItems(def)` marking met vs unmet parent techs, buildings, and colonies).
  - **Completed Finite Researched (`Number.isFinite(maxLevel)` and `level >= maxLevel`):** Collapsed compact, muted/grayed-out title-only node (`.tech-node.is-researched.is-collapsed`) omitting description, status pill, prereq text, and `Unlocked:` footer (with screen-reader-only status text).
  - **Repeatable Node (`maxLevel > 1`):** Stays expanded as a cyan/indigo `.is-repeatable` card with **`Lv N`** badge, **`Bonus: +X% → +Y%`** preview line, and **`Research Lv N+1 (Xm Ys)`** button; infinite techs (`maxLevel: Infinity`) never collapse (only finite `maxLevel` nodes collapse when maxed).

---

## 6. Code Pointers (Exact Touchpoints for Implementation)

### 6.1 Simulation Engine — [`apps/astral-empire/engine.js`](../engine.js)

| Area | Symbols & Lines | Planned Change |
| :--- | :--- | :--- |
| **Constants & Tier-1 IDs** | [`TIER_1_TECH_IDS`](../engine.js#L56) | Replace `'silicates_and_storage'` with `'silicate_extraction', 'storage_logistics'`. Add `DEFAULT_MAX_CONCURRENT_RESEARCH = 1`. |
| **Triangular Math Helpers** | Near [`evaluatePolynomial` / `calculatePolynomialCost`](../engine.js#L127-L154) | Add & export `getTriangularNumber(level)`, `calculateTriangularBonus(level, stepBonus, levelOffset = 0)`, and `calculateTriangularMultiplier(level, stepBonus, levelOffset = 0)`. |
| **Building Tech Gates** | [`BUILDING_DEFS.storage_depot.requiresTech`](../engine.js#L180), [`BUILDING_DEFS.silicate_extractor.requiresTech`](../engine.js#L218) | Update `storage_depot.requiresTech` → `'storage_logistics'`; update `silicate_extractor.requiresTech` → `'silicate_extraction'`. |
| **Tech Definitions & Tree Index** | [`TECH_ORDER`, `TECH_DEFS`](../engine.js#L358-L412) | Convert `TECH_DEFS` to level-based schema (`parentTech`, `maxLevel`, `baseDuration`, `scalingCoeffs`, `getDuration(level)`). Split `silicates_and_storage` into `silicate_extraction` + `storage_logistics`; point `volatiles.parentTech` to `{ id: 'silicate_extraction', level: 1 }`. Derive `TECH_ROOTS`, `TECH_CHILDREN`, and topological `TECH_ORDER` via `buildTechTreeIndex(TECH_DEFS)`. |
| **Initial State** | [`createInitialState`](../engine.js#L763-L774) | Initialize `state.tech[id] = 0` for all `TECH_ORDER` IDs and `state.maxConcurrentResearch = DEFAULT_MAX_CONCURRENT_RESEARCH`. |
| **Dev Checkpoints (`?checkpoint=1..4`)** | [`applyCheckpoint`](../engine.js#L1180-L1255) | Set integer levels (`1` / `0`) instead of `true` / `false` for `TIER_1_TECH_IDS`, `orbital_drop_pods`, and `orbital_shipyard`. |
| **Tech Modifier Pipeline & `(state, planetId)` Forwarding** | [`getStorageCaps`](../engine.js#L1282), [`getDerivedRates`](../engine.js#L1570-L1635), [`computeSpaceElevatorUplift`](../engine.js#L1643-L1662), [`getStationPowerState`](../engine.js#L1748-L1771), [`computeOrbitalDropPlan`](../engine.js#L1809-L1830) | Add `getTechModifiers(stateOrTech)`. Update internal bare-`planet` call sites ([`L1193`](../engine.js#L1193), [`L1249`](../engine.js#L1249), [`L1572`](../engine.js#L1572), [`L1658`](../engine.js#L1658), [`L1829`](../engine.js#L1829), [`L1986`](../engine.js#L1986), [`L2225`](../engine.js#L2225)) to pass `(state, planet.id)` (keeping bare `planet` calls working with neutral `1.0×` modifiers for isolated unit tests). |
| **Unlock, Prereq & Concurrency Guards** | [`isBuildingUnlocked`](../engine.js#L2069-L2074), [`isStationBuildingUnlocked`](../engine.js#L2132-L2137), [`isTechPrereqMet`](../engine.js#L2173-L2187), [`canResearchTech`](../engine.js#L2189-L2198), [`startTechResearch`](../engine.js#L2203-L2219) | Add `getTechLevel`, `isTechMaxed`, `getMaxConcurrentResearch`, `getActiveResearchCount`, and `cancelTechResearch`. Check `getTechLevel >= requiredLevel` in prereqs, enforce concurrency cap in `canResearchTech`, and store `{ progress: 0, duration: def.getDuration(curLv), targetLevel: curLv + 1 }` in `startTechResearch`. |
| **Job Completion & Offline Report** | [`completeFinishedJobs`](../engine.js#L2252-L2261) | Set `state.tech[tId] = job.targetLevel || (getTechLevel(state, tId) + 1)` and push `{ id: tId, level: state.tech[tId] }` into `completedTechs`. |
| **Save Deserialization (`v2`)** | [`deserializeState`](../engine.js#L2705-L2723) | Parse boolean or integer `raw.tech[id]` into clamped integer `0..maxLevel`; backfill `silicate_extraction = 1` & `storage_logistics = 1` when legacy `raw.tech.silicates_and_storage` is truthy; sanitize `activeTechBuilds[id].targetLevel` and preserve optional `raw.maxConcurrentResearch`. |
| **Module Exports** | [`AstralEngine` export object](../engine.js#L2830-L2955) | Export `DEFAULT_MAX_CONCURRENT_RESEARCH`, `TECH_ROOTS`, `TECH_CHILDREN`, `getTriangularNumber`, `calculateTriangularBonus`, `calculateTriangularMultiplier`, `getTechLevel`, `getTechModifiers`, `getMaxConcurrentResearch`, `cancelTechResearch`. |

### 6.2 Client UI & Styling — [`apps/astral-empire/app.js`](../app.js) & [`apps/astral-empire/style.css`](../style.css)

| Area | Symbols & Lines | Planned Change |
| :--- | :--- | :--- |
| **Resource Bar Visibility** | [`app.js:1101`](../app.js#L1101), [`app.js:1107`](../app.js#L1107) | Gate `dom.silicatesItem.hidden` on `Engine.getTechLevel(state, 'silicate_extraction') >= 1` (and `volatiles` via `getTechLevel(state, 'volatiles') >= 1`). |
| **Derived Rates Caller** | [`app.js:2851`](../app.js#L2851) | Pass `(state, ctx.planet.id)` to `Engine.getDerivedRates(state, ctx.planet.id)` so empire tech modifiers reflect on the Planet tab. |
| **Logistics & Colonization Hints** | [`app.js:2506-2510`](../app.js#L2506-L2510), [`app.js:2881`](../app.js#L2881), [`app.js:3260`](../app.js#L3260) | Use `Engine.getTechLevel(state, 'orbital_drop_pods') >= 1` / `'orbital_shipyard'` helpers for consistency. |
| **Tree Renderer & Live Progress** | [`renderTechPanel`](../app.js#L2611-L2787), [`updateTechPanelProgressOnly`](../app.js#L2804-L2843) | Replace flat `.tech-chain` loop with recursive `renderTechSubtree(techId)` + 1-hop frontier locked cards + `drawTechTreeConnectors()` SVG overlay + `ResizeObserver`. Support repeatable node states (`Lv N`, `Cancel`, `Research slot busy` disabled state) in `updateTechPanelProgressOnly` without stopping at `state.tech[techId] >= 1` when `level < def.maxLevel`. |
| **Completion Toasts & Offline Modal** | [`app.js:2925-2929`](../app.js#L2925-L2929), [`app.js:2968-2973`](../app.js#L2968-L2973), [`app.js:3006-3012`](../app.js#L3006-L3012) | Include `Lv ${t.level}` in toast/offline report when `def.maxLevel > 1`, and check `silicate_extraction` on line `2968`. |
| **Tree & Mobile CSS** | [`style.css:895-1004`](../style.css#L895-L1004), [`style.css:2272`](../style.css#L2272) | Add `.tech-tree-header`, `.tech-tree-viewport`, `.tech-tree-svg`, `.tech-subtree`, `.tech-children`, `.tech-node.is-locked-frontier`, `.tech-node.is-repeatable`, and `@media (max-width: 720px)` indented vertical tree rules. |

---

## 7. Unit Test Plan ([`apps/astral-empire/engine.test.js`](../engine.test.js))

Following repository testing guidelines (**test behavioral invariants and migrations, never hardcode balance literals**):

1. **Generic Triangular Helpers:**
   - Verify $T(0) = 0$, non-negative clamping for negative/non-integer inputs, strictly increasing marginal deltas $\Delta(L) = \text{bonus}(L) - \text{bonus}(L - 1) = L \cdot \text{step}$, and `levelOffset = 1` identity (`calculateTriangularMultiplier(1, step, 1) === 1`) for safe application on existing buildings.
2. **Tree Topology Invariants:**
   - Assert every `TECH_DEFS` entry has valid `parentTech` references, `TECH_CHILDREN` covers all non-root nodes without duplicates, and topological traversal visits 100% of `TECH_DEFS` with zero cycles.
3. **First Branch Milestone (`silicate_extraction` → `{ storage_logistics, volatiles }`):**
   - Completing `silicate_extraction` unlocks `silicate_extractor` (but **not** `storage_depot`), while making `storage_logistics` immediately researchable and keeping `volatiles` gated until `silicate_extractor` reaches its required building level.
   - Completing `storage_logistics` unlocks `storage_depot` independently of `volatiles`.
4. **Configurable Research Concurrency:**
   - With default concurrency (`1`), starting `storage_logistics` blocks starting a second available tech until completion or cancellation; setting `state.maxConcurrentResearch = 2` allows two eligible branches to advance concurrently and complete independently.
5. **Repeatable Research Lifecycle:**
   - Using a repeatable tech definition (or fixture), verify `Lv 0 → Lv 1 → Lv 2` increments `state.tech[id]` integer levels, stays researchable while `level < maxLevel`, scales `getDuration(L + 1) > getDuration(L)` on non-constant polynomial curves, and increases `calculateTriangularBonus` super-linearly.
6. **Backward-Compatible `v2` Save Migration:**
   - Deserializing a `v2` save with `tech: { silicates_and_storage: true }` backfills both `tech.silicate_extraction === 1` and `tech.storage_logistics === 1`; deserializing boolean `false` / `true` across all tech keys normalizes cleanly to `0` / `1`; migrating an in-flight `activeTechBuilds.silicates_and_storage` preserves progress onto `silicate_extraction`.
