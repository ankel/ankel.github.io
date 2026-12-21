import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import AstralEngine from './engine.js';

const {
  MAX_OFFLINE_SECONDS,
  BASE_POWER_SUPPLY,
  TICK_INTERVAL_SECONDS,
  BASE_FERRITE_TRICKLE,
  BASE_STORAGE_CAP,
  RESOURCE_KEYS,
  BUILDING_ORDER,
  BUILDING_SCALING_COEFFS,
  BUILDING_DEFS,
  TECH_ORDER,
  TECH_DEFS,
  evaluatePolynomial,
  calculatePolynomialCost,
  createRng,
  generateRandomSeed,
  rollMultiplier,
  generatePlanet,
  createNewGame,
  getUnifiedStorageCap,
  getStorageCaps,
  getDerivedRates,
  wouldUpgradeExceedPower,
  getBuildingCost,
  getBuildingDuration,
  isBuildingUnlocked,
  canUpgradeBuilding,
  startBuildingUpgrade,
  isTechPrereqMet,
  canResearchTech,
  startTechResearch,
  tick,
  simulateOfflineProgress,
  isFutureSaveVersion,
  validateLoadedState
} = AstralEngine;

describe('AstralEngine — Seeded Generation & Multipliers', () => {
  it('generates readable uppercase AE-XXXX-XXXX random seeds', () => {
    const seed = generateRandomSeed();
    assert.match(seed, /^AE-[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/);
  });

  it('produces identical planets for identical seeds', () => {
    const p1 = generatePlanet('AE-TEST-2026', { isStarter: true });
    const p2 = generatePlanet('ae-test-2026', { isStarter: true });
    assert.deepEqual(p1, p2);
  });

  it('rolls general planet multipliers in [0.50, 2.00] with ~50/50 split around 1.00', () => {
    const rng = createRng('STAT-GENERAL-99');
    let below = 0;
    const total = 2000;

    for (let i = 0; i < total; i++) {
      const m = rollMultiplier(rng, 0.5, 2.0);
      assert.ok(m >= 0.5 && m <= 2.0, `Out of bounds multiplier: ${m}`);
      if (m < 1.0) below++;
    }

    const belowRatio = below / total;
    assert.ok(belowRatio > 0.45 && belowRatio < 0.55, `Expected ~50% below 1.00, got ${(belowRatio * 100).toFixed(1)}%`);
  });

  it('rolls starter planet multipliers strictly in [0.90, 1.50] with ~50/50 split around 1.00', () => {
    const rng = createRng('STAT-STARTER-42');
    let below = 0;
    const total = 2000;

    for (let i = 0; i < total; i++) {
      const m = rollMultiplier(rng, 0.9, 1.5);
      assert.ok(m >= 0.9 && m <= 1.5, `Starter out of bounds: ${m}`);
      if (m < 1.0) below++;
    }

    const belowRatio = below / total;
    assert.ok(belowRatio > 0.45 && belowRatio < 0.55, `Expected ~50% below 1.00, got ${(belowRatio * 100).toFixed(1)}%`);
  });

  it('always names starter planets ending with a and supports b-e or explicit orbit for future planets', () => {
    for (let i = 0; i < 20; i++) {
      const p = generatePlanet(`AE-ORBIT-STARTER-${i}`, { isStarter: true });
      assert.match(p.name, /-\d+a$/, `Expected starter planet ending in 'a', got ${p.name}`);
    }
    const explicit = generatePlanet('AE-ORBIT-EXPLICIT', { isStarter: false, orbit: 'b' });
    assert.match(explicit.name, /-\d+b$/);
    for (let i = 0; i < 20; i++) {
      const p = generatePlanet(`AE-ORBIT-FUTURE-${i}`, { isStarter: false });
      assert.match(p.name, /-\d+[b-e]$/, `Expected future planet ending in b-e, got ${p.name}`);
    }
  });

  it('forces starter planet power to [1.00, 1.50] without spiking at 1.00 while resources stay in [0.90, 1.50]', () => {
    let atOne = 0;
    let belowOnePointTwo = 0;
    const total = 100;

    for (let i = 0; i < total; i++) {
      const p = generatePlanet(`AE-STARTER-PWR-${i}`, { isStarter: true });
      assert.ok(p.multipliers.power >= 1.0 && p.multipliers.power <= 1.5, `Starter power out of bounds: ${p.multipliers.power}`);
      if (p.multipliers.power === 1.0) atOne++;
      if (p.multipliers.power < 1.2) belowOnePointTwo++;
      for (const key of RESOURCE_KEYS) {
        const m = p.multipliers[key];
        assert.ok(m >= 0.9 && m <= 1.5, `Starter ${key} out of bounds: ${m}`);
      }
    }

    assert.ok(atOne < total * 0.1, `Expected smooth [1.00, 1.50] distribution, saw ${atOne}/${total} at 1.00`);
    assert.ok(belowOnePointTwo > total * 0.25 && belowOnePointTwo < total * 0.75, `Expected spread across [1.00, 1.50], got ${belowOnePointTwo}/${total} < 1.2`);
  });
});

describe('AstralEngine — Polynomial Scaling & Unified Storage', () => {
  it('applies unified storage cap scaling identically across all resources and clamps invalid levels', () => {
    let prev = 0;
    for (const level of [0, 1, 2, 3]) {
      const cap = getUnifiedStorageCap(level);
      assert.equal(cap, BASE_STORAGE_CAP * (1 + 2 * Math.pow(level, 3)));
      assert.ok(cap > prev, `Expected cap at Lv ${level} (${cap}) > ${prev}`);
      prev = cap;
    }

    assert.equal(getUnifiedStorageCap(-2), getUnifiedStorageCap(0));
    assert.equal(getUnifiedStorageCap(NaN), getUnifiedStorageCap(0));
    assert.equal(getUnifiedStorageCap(1.9), getUnifiedStorageCap(1));

    const state = createNewGame('AE-CAP-1', 1000);
    state.buildings.storage_depot = 2;
    const caps = getStorageCaps(state);
    const expected = getUnifiedStorageCap(2);
    for (const key of RESOURCE_KEYS) {
      assert.equal(caps[key], expected);
    }
  });

  it('evaluates ascending coefficient arrays, scales scalar/object costs, and clamps invalid inputs', () => {
    for (const id of BUILDING_ORDER) {
      const coeffs = BUILDING_SCALING_COEFFS[id];
      assert.ok(Array.isArray(coeffs) && coeffs.length > 0, `Missing coeffs for ${id}`);
      assert.ok(coeffs.every((c) => Number.isFinite(c)), `Non-finite coeffs for ${id}`);
    }

    assert.equal(evaluatePolynomial([], 3), 0);
    assert.equal(evaluatePolynomial(null, 3), 0);
    assert.equal(evaluatePolynomial([1], 5), 1);
    assert.equal(evaluatePolynomial([2, 5], 3), 17);
    assert.equal(evaluatePolynomial([1, 0, 2], 4), 33);

    // Negative polynomial factor clamps to 0; negative/NaN/fractional levels floor/clamp to 0
    assert.equal(calculatePolynomialCost(60, [-10], 2), 0);
    assert.equal(calculatePolynomialCost(60, [2, 5], -3), calculatePolynomialCost(60, [2, 5], 0));
    assert.equal(calculatePolynomialCost(60, [2, 5], NaN), calculatePolynomialCost(60, [2, 5], 0));
    assert.equal(calculatePolynomialCost(60, [2, 5], 1.9), calculatePolynomialCost(60, [2, 5], 1));
    assert.deepEqual(
      calculatePolynomialCost({ ferrite: 100, silicates: 50 }, [2, 5], 2),
      { ferrite: 1700, silicates: 850 }
    );
  });

  it('scales building costs and durations from per-building coeffs, clones starterCost, and caps maxLevel', () => {
    const state = createNewGame('AE-CURVE-1', 1000);

    for (const id of BUILDING_ORDER) {
      const def = BUILDING_DEFS[id];
      state.buildings[id] = 0;

      const lv0Cost = getBuildingCost(state, id);
      const expectedLv0 = def.starterCost
        ? def.starterCost
        : calculatePolynomialCost(def.baseCost, def.scalingCoeffs, 0);
      assert.deepEqual(lv0Cost, expectedLv0, `${id} Lv 0 cost mismatch`);
      assert.equal(
        getBuildingDuration(state, id),
        calculatePolynomialCost(def.baseDuration, def.scalingCoeffs, 0),
        `${id} Lv 0 duration mismatch`
      );

      if (def.starterCost) {
        const originalStarter = { ...def.starterCost };
        const [firstKey] = Object.keys(lv0Cost);
        lv0Cost[firstKey] += 999;
        assert.deepEqual(def.starterCost, originalStarter, `${id} starterCost must be cloned`);
      }

      let prevCost = def.starterCost ? { ...def.starterCost } : expectedLv0;
      let prevDur = getBuildingDuration(state, id);
      for (const level of [1, 2]) {
        if (level >= def.maxLevel) break;
        state.buildings[id] = level;
        const cost = getBuildingCost(state, id);
        const dur = getBuildingDuration(state, id);
        assert.deepEqual(
          cost,
          calculatePolynomialCost(def.baseCost, def.scalingCoeffs, level),
          `${id} Lv ${level} cost mismatch`
        );
        assert.equal(
          dur,
          calculatePolynomialCost(def.baseDuration, def.scalingCoeffs, level),
          `${id} Lv ${level} duration mismatch`
        );
        for (const [k, v] of Object.entries(prevCost)) {
          assert.ok(cost[k] >= v, `${id} ${k} cost decreased from Lv ${level - 1} to ${level}`);
        }
        assert.ok(dur >= prevDur, `${id} duration decreased from Lv ${level - 1} to ${level}`);
        prevCost = cost;
        prevDur = dur;
      }

      if (Number.isFinite(def.maxLevel)) {
        state.buildings[id] = def.maxLevel;
        assert.equal(getBuildingCost(state, id), null, `${id} maxed cost should be null`);
        assert.equal(getBuildingDuration(state, id), 0, `${id} maxed duration should be 0`);
        assert.deepEqual(def.getCost(def.maxLevel), {});
        assert.equal(def.getDuration(def.maxLevel), 0);
      }
    }
  });
});

describe('AstralEngine — Power Grid & Brownout Throttling', () => {
  it('runs at 100% efficiency when supply meets or exceeds demand', () => {
    const state = createNewGame('AE-GRID-OK', 1000);
    state.planet.multipliers = { power: 1, ferrite: 1, silicates: 1, volatiles: 1 };
    state.buildings.solar = 1;
    state.buildings.ferrite_miner = 2;

    const expectedSupply = BASE_POWER_SUPPLY + BUILDING_DEFS.solar.baseOutput;
    const expectedDemand = 2 * BUILDING_DEFS.ferrite_miner.powerDrawPerLevel;
    const expectedPerTick = 2 * BUILDING_DEFS.ferrite_miner.baseOutput;

    const rates = getDerivedRates(state);
    assert.equal(rates.powerSupply, expectedSupply);
    assert.equal(rates.powerDemand, expectedDemand);
    assert.equal(rates.gridEfficiency, 1);
    assert.equal(rates.isBrownout, false);
    assert.equal(rates.ratesPerTick.ferrite, expectedPerTick);
    assert.equal(rates.rates.ferrite, expectedPerTick / TICK_INTERVAL_SECONDS);
  });

  it('throttles production proportionally during brownout', () => {
    const state = createNewGame('AE-GRID-LOW', 1000);
    state.planet.multipliers = { power: 1, ferrite: 1, silicates: 1, volatiles: 1 };
    const minerDraw = BUILDING_DEFS.ferrite_miner.powerDrawPerLevel;
    const miners = Math.ceil((BASE_POWER_SUPPLY * 2) / minerDraw);
    state.buildings.solar = 0;
    state.buildings.ferrite_miner = miners;

    const expectedEfficiency = BASE_POWER_SUPPLY / (miners * minerDraw);
    const expectedPerTick = BUILDING_DEFS.ferrite_miner.baseOutput * miners * expectedEfficiency;

    const rates = getDerivedRates(state);
    assert.equal(rates.isBrownout, true);
    assert.ok(Math.abs(rates.gridEfficiency - expectedEfficiency) < 1e-9);
    assert.ok(Math.abs(rates.ratesPerTick.ferrite - expectedPerTick) < 1e-9);
    assert.ok(Math.abs(rates.rates.ferrite - expectedPerTick / TICK_INTERVAL_SECONDS) < 1e-9);
  });

  it('detects when upgrading a building would exceed current power capacity', () => {
    const state = createNewGame('AE-POWER-WARN', 1000);
    state.planet.multipliers = { power: 1, ferrite: 1, silicates: 1, volatiles: 1 };

    // 0 MW buildings never warn
    assert.equal(wouldUpgradeExceedPower(state, 'solar'), false);
    assert.equal(wouldUpgradeExceedPower(state, 'storage_depot'), false);

    // Starter grid (baseline only) warns for buildings exceeding BASE_POWER_SUPPLY
    assert.equal(wouldUpgradeExceedPower(state, 'ferrite_miner'), true);
    assert.equal(wouldUpgradeExceedPower(state, 'space_elevator'), true);

    // Exact equality boundary: demand + nextDraw === supply does not warn; just below supply does
    const minerDraw = BUILDING_DEFS.ferrite_miner.powerDrawPerLevel;
    const targetMiners = Math.ceil((BASE_POWER_SUPPLY + 1) / minerDraw);
    const exactDemand = targetMiners * minerDraw;
    state.buildings.solar = 1;
    state.buildings.ferrite_miner = targetMiners - 1;
    state.planet.multipliers.power = (exactDemand - BASE_POWER_SUPPLY) / BUILDING_DEFS.solar.baseOutput;
    assert.equal(wouldUpgradeExceedPower(state, 'ferrite_miner'), false);
    state.planet.multipliers.power -= 0.01;
    assert.equal(wouldUpgradeExceedPower(state, 'ferrite_miner'), true);

    // Maxed single-level building never warns
    state.buildings.space_elevator = BUILDING_DEFS.space_elevator.maxLevel;
    assert.equal(wouldUpgradeExceedPower(state, 'space_elevator'), false);

    // Pending MW draw from other active builds counts toward overload warning
    state.buildings.solar = 1;
    state.buildings.ferrite_miner = 0;
    state.buildings.silicate_extractor = 0;
    state.buildings.space_elevator = 0;
    state.planet.multipliers.power = 1; // supply = BASE_POWER_SUPPLY + solar.baseOutput = 18 MW
    assert.equal(wouldUpgradeExceedPower(state, 'ferrite_miner'), false);
    state.activeBuilds.buildings.silicate_extractor = { progress: 0, duration: 120, targetLevel: 1 };
    state.activeBuilds.buildings.volatile_harvester = { progress: 0, duration: 150, targetLevel: 1 };
    // Pending 6 + 8 = 14 MW; adding ferrite_miner (+4) hits 18 MW exact (no warn), adding space_elevator (+20) warns
    assert.equal(wouldUpgradeExceedPower(state, 'ferrite_miner'), false);
    state.activeBuilds.buildings.space_elevator = { progress: 0, duration: 120, targetLevel: 1 };
    // Pending space_elevator (+20) pushes ferrite_miner (+4) over 18 MW
    assert.equal(wouldUpgradeExceedPower(state, 'ferrite_miner'), true);
    // Does not double-count buildingId's own pending build (8 + 6 <= 18, whereas 8 + 6 + 6 > 18)
    delete state.activeBuilds.buildings.space_elevator;
    delete state.activeBuilds.buildings.volatile_harvester;
    state.buildings.ferrite_miner = 2; // 8 MW demand
    state.activeBuilds.buildings.silicate_extractor = { progress: 0, duration: 120, targetLevel: 1 }; // +6 MW pending
    assert.equal(wouldUpgradeExceedPower(state, 'silicate_extractor'), false);
    assert.equal(wouldUpgradeExceedPower(state, 'volatile_harvester'), true); // 8 + 6 + 8 = 22 > 18
  });
});

describe('AstralEngine — Parallel Build & Research Timers', () => {
  it('allows parallel builds, keeps previous rate until completion, and blocks duplicate active builds', () => {
    const state = createNewGame('AE-PARALLEL', 1000);
    state.planet.multipliers = { power: 1, ferrite: 1, silicates: 1, volatiles: 1 };

    const solarCost = getBuildingCost(state, 'solar').ferrite;
    const solarDur = getBuildingDuration(state, 'solar');
    const minerCost = getBuildingCost(state, 'ferrite_miner').ferrite;
    const minerDur = getBuildingDuration(state, 'ferrite_miner');
    const startFerrite = solarCost + minerCost + 100;
    state.resources.ferrite = startFerrite;

    assert.equal(startBuildingUpgrade(state, 'solar', 1000), true);
    assert.equal(state.resources.ferrite, startFerrite - solarCost);
    assert.equal(canUpgradeBuilding(state, 'solar'), false); // already building
    assert.equal(startBuildingUpgrade(state, 'ferrite_miner', 1000), true);
    assert.equal(state.resources.ferrite, startFerrite - solarCost - minerCost);

    // Still at Lv 0 during construction (lander trickle only)
    assert.equal(state.buildings.solar, 0);
    assert.equal(state.buildings.ferrite_miner, 0);
    assert.equal(getDerivedRates(state).ratesPerTick.ferrite, BASE_FERRITE_TRICKLE);

    const firstDur = Math.min(solarDur, minerDur);
    const firstId = solarDur <= minerDur ? 'solar' : 'ferrite_miner';
    const secondId = firstId === 'solar' ? 'ferrite_miner' : 'solar';
    const remainingDur = Math.abs(minerDur - solarDur);

    const r1 = tick(state, firstDur, 1000 + firstDur * 1000);
    assert.equal(r1.completedBuildings.length, 1);
    assert.equal(r1.completedBuildings[0].id, firstId);
    assert.equal(state.buildings[firstId], 1);
    assert.equal(state.buildings[secondId], 0);
    assert.equal(state.activeBuilds.buildings[secondId].progress, firstDur);

    const r2 = tick(state, remainingDur, 1000 + (firstDur + remainingDur) * 1000);
    assert.equal(r2.completedBuildings.length, 1);
    assert.equal(r2.completedBuildings[0].id, secondId);
    assert.equal(state.buildings[secondId], 1);
    assert.equal(getDerivedRates(state).ratesPerTick.ferrite, BUILDING_DEFS.ferrite_miner.baseOutput);
    assert.equal(
      getDerivedRates(state).rates.ferrite,
      BUILDING_DEFS.ferrite_miner.baseOutput / TICK_INTERVAL_SECONDS
    );
  });

  it('requires sub-stepped completion time for free tech research and downstream unlocks', () => {
    const state = createNewGame('AE-TECH-TIME', 1000);
    state.planet.multipliers = { power: 1, ferrite: 1, silicates: 1, volatiles: 1 };
    state.buildings.solar = 1;
    state.buildings.ferrite_miner = TECH_DEFS.silicates_and_storage.requiresBuilding.level;
    state.resources.ferrite = 0;

    for (const id of TECH_ORDER) {
      assert.deepEqual(TECH_DEFS[id].cost, {}, `Expected ${id} to be free`);
      assert.ok(TECH_DEFS[id].duration > 0, `Expected ${id} duration > 0`);
    }

    const dur = TECH_DEFS.silicates_and_storage.duration;
    const half = dur / 2;

    assert.equal(canResearchTech(state, 'silicates_and_storage'), true);
    assert.equal(startTechResearch(state, 'silicates_and_storage', 1000), true);
    assert.equal(state.tech.silicates_and_storage, false);
    assert.equal(isBuildingUnlocked(state, 'silicate_extractor'), false);

    // Halfway through research
    tick(state, half, 1000 + half * 1000);
    assert.equal(state.tech.silicates_and_storage, false);
    assert.equal(state.activeBuilds.tech.silicates_and_storage.progress, half);

    // Finish research
    const done = tick(state, dur - half, 1000 + dur * 1000);
    assert.equal(done.completedTechs.length, 1);
    assert.equal(state.tech.silicates_and_storage, true);
    assert.equal(isBuildingUnlocked(state, 'silicate_extractor'), true);
    assert.equal(isBuildingUnlocked(state, 'volatile_harvester'), false);
  });

  it('enforces prerequisite, duplicate, and already-researched guardrails for tech research', () => {
    const state = createNewGame('AE-TECH-GUARDS', 1000);
    const firstReq = TECH_DEFS.silicates_and_storage.requiresBuilding;
    const secondReq = TECH_DEFS.volatiles.requiresBuilding;

    // Missing building level
    state.buildings[firstReq.id] = firstReq.level - 1;
    assert.equal(canResearchTech(state, 'silicates_and_storage'), false);
    assert.equal(startTechResearch(state, 'silicates_and_storage', 1000), false);

    // Missing prerequisite tech even if building level is met
    state.buildings[secondReq.id] = secondReq.level;
    assert.equal(canResearchTech(state, 'volatiles'), false);
    assert.equal(startTechResearch(state, 'volatiles', 1000), false);

    // Starts once prerequisite building is met, then blocks duplicate active research
    state.buildings[firstReq.id] = firstReq.level;
    assert.equal(startTechResearch(state, 'silicates_and_storage', 1000), true);
    assert.equal(canResearchTech(state, 'silicates_and_storage'), false);
    assert.equal(startTechResearch(state, 'silicates_and_storage', 1000), false);

    // Blocks re-research after completion
    tick(state, TECH_DEFS.silicates_and_storage.duration, 1000 + TECH_DEFS.silicates_and_storage.duration * 1000);
    assert.equal(state.tech.silicates_and_storage, true);
    assert.equal(canResearchTech(state, 'silicates_and_storage'), false);
    assert.equal(startTechResearch(state, 'silicates_and_storage', 2000), false);
  });

  it('sub-steps large dt ticks accurately when a miner completes mid-interval', () => {
    const state = createNewGame('AE-SUBSTEP', 1000);
    state.planet.multipliers = { power: 1, ferrite: 1, silicates: 1, volatiles: 1 };
    state.buildings.solar = 1;
    const minerCost = getBuildingCost(state, 'ferrite_miner').ferrite;
    const minerDur = getBuildingDuration(state, 'ferrite_miner');
    state.resources.ferrite = minerCost;
    startBuildingUpgrade(state, 'ferrite_miner', 1000);

    const extraSec = 10;
    const expectedGain =
      (BASE_FERRITE_TRICKLE / TICK_INTERVAL_SECONDS) * minerDur +
      (BUILDING_DEFS.ferrite_miner.baseOutput / TICK_INTERVAL_SECONDS) * extraSec;
    const res = tick(state, minerDur + extraSec, 1000 + (minerDur + extraSec) * 1000);
    assert.equal(state.buildings.ferrite_miner, 1);
    assert.ok(Math.abs(res.gained.ferrite - expectedGain) < 1e-6, `Expected ${expectedGain}, got ${res.gained.ferrite}`);
  });
});

describe('AstralEngine — Offline Catch-Up, Save Validation & Unlock All', () => {
  it('caps offline progress to 24h and respects unified storage cap', () => {
    const start = 1_000_000;
    const state = createNewGame('AE-OFFLINE', start);
    state.buildings.solar = 2;
    state.buildings.ferrite_miner = 2;
    state.resources.ferrite = 0;

    const later = start + MAX_OFFLINE_SECONDS * 2 * 1000;
    const report = simulateOfflineProgress(state, later);
    assert.equal(report.capped, true);
    assert.equal(report.elapsedSec, MAX_OFFLINE_SECONDS);
    assert.equal(state.resources.ferrite, getStorageCaps(state).ferrite);
  });

  it('round-trips valid saved state including active parallel timers', () => {
    const state = createNewGame('AE-SAVE-1', 5000);
    const expectedDur = getBuildingDuration(state, 'solar');
    startBuildingUpgrade(state, 'solar', 5100);
    tick(state, 1, 6100);

    const restored = validateLoadedState(JSON.parse(JSON.stringify(state)), 6100);
    assert.ok(restored);
    assert.equal(restored.activeBuilds.buildings.solar.progress, 1);
    assert.equal(restored.activeBuilds.buildings.solar.duration, expectedDur);
    assert.equal(validateLoadedState({ version: 999 }), null);
    assert.equal(validateLoadedState(null), null);
  });

  it('supports unlockAll without mutating state.tech', () => {
    const state = createNewGame('AE-UNLOCK-ALL', 1000);
    assert.equal(isBuildingUnlocked(state, 'storage_depot', false), false);
    assert.equal(isBuildingUnlocked(state, 'storage_depot', true), true);
    assert.equal(isTechPrereqMet(state, 'space_elevator', false), false);
    assert.equal(isTechPrereqMet(state, 'space_elevator', true), true);
    assert.equal(state.tech.space_elevator, false);
  });
});

describe('AstralEngine — End-to-End Worst-Case Starter Playthrough', () => {
  it('can reach Space Elevator victory from starter Ferrite at minimum starter rolls', () => {
    let now = 1000;
    const state = createNewGame('AE-WORST-CASE', now);
    state.planet.multipliers = { power: 1.0, ferrite: 0.9, silicates: 0.9, volatiles: 0.9 };

    function waitForBuild(buildingId) {
      let guard = 0;
      while (state.activeBuilds.buildings[buildingId]) {
        now += 15000;
        tick(state, 15, now);
        guard++;
        assert.ok(guard < 5000, `Build ${buildingId} stuck`);
      }
    }

    function waitForTech(techId) {
      let guard = 0;
      while (state.activeBuilds.tech[techId]) {
        now += 1000;
        tick(state, 1, now);
        guard++;
        assert.ok(guard < 5000, `Tech ${techId} stuck`);
      }
    }

    function waitForCost(cost) {
      let guard = 0;
      while (Object.entries(cost).some(([k, v]) => state.resources[k] < v)) {
        now += 30000;
        tick(state, 30, now);
        guard++;
        assert.ok(guard < 10000, `Stuck waiting for ${JSON.stringify(cost)} with ${JSON.stringify(state.resources)}`);
      }
    }

    function ensureStorageFor(cost) {
      while (true) {
        const cap = getStorageCaps(state).ferrite;
        const maxNeeded = Math.max(0, ...Object.values(cost));
        if (cap >= maxNeeded) break;
        const dc = getBuildingCost(state, 'storage_depot');
        assert.ok(dc, 'Storage depot must be buildable');
        waitForCost(dc);
        assert.equal(startBuildingUpgrade(state, 'storage_depot', now), true);
        waitForBuild('storage_depot');
      }
    }

    function ensurePowerFor(extraDemand) {
      while (true) {
        const rates = getDerivedRates(state);
        if (rates.powerSupply >= rates.powerDemand + extraDemand) break;
        const sc = getBuildingCost(state, 'solar');
        ensureStorageFor(sc);
        waitForCost(sc);
        assert.equal(startBuildingUpgrade(state, 'solar', now), true);
        waitForBuild('solar');
      }
    }

    // Build Solar & Ferrite Miner to Lv 3
    for (let i = 0; i < 3; i++) {
      ensurePowerFor(BUILDING_DEFS.ferrite_miner.powerDrawPerLevel);
      const c = getBuildingCost(state, 'ferrite_miner');
      waitForCost(c);
      assert.equal(startBuildingUpgrade(state, 'ferrite_miner', now), true);
      waitForBuild('ferrite_miner');
    }
    assert.equal(state.techTabUnlocked, true);

    // Research Silicate + Storage
    waitForCost(TECH_DEFS.silicates_and_storage.cost);
    assert.equal(startTechResearch(state, 'silicates_and_storage', now), true);
    waitForTech('silicates_and_storage');

    // Silicate Extractor to Lv 3
    for (let i = 0; i < 3; i++) {
      ensurePowerFor(BUILDING_DEFS.silicate_extractor.powerDrawPerLevel);
      const c = getBuildingCost(state, 'silicate_extractor');
      ensureStorageFor(c);
      waitForCost(c);
      assert.equal(startBuildingUpgrade(state, 'silicate_extractor', now), true);
      waitForBuild('silicate_extractor');
    }

    // Research Volatiles
    ensureStorageFor(TECH_DEFS.volatiles.cost);
    waitForCost(TECH_DEFS.volatiles.cost);
    assert.equal(startTechResearch(state, 'volatiles', now), true);
    waitForTech('volatiles');

    // Volatile Harvester to Lv 3
    for (let i = 0; i < 3; i++) {
      ensurePowerFor(BUILDING_DEFS.volatile_harvester.powerDrawPerLevel);
      const c = getBuildingCost(state, 'volatile_harvester');
      ensureStorageFor(c);
      waitForCost(c);
      assert.equal(startBuildingUpgrade(state, 'volatile_harvester', now), true);
      waitForBuild('volatile_harvester');
    }

    // Research Space Elevator
    ensureStorageFor(TECH_DEFS.space_elevator.cost);
    waitForCost(TECH_DEFS.space_elevator.cost);
    assert.equal(startTechResearch(state, 'space_elevator', now), true);
    waitForTech('space_elevator');

    // Build Space Elevator
    ensurePowerFor(BUILDING_DEFS.space_elevator.powerDrawPerLevel);
    const bc = getBuildingCost(state, 'space_elevator');
    ensureStorageFor(bc);
    waitForCost(bc);
    assert.equal(startBuildingUpgrade(state, 'space_elevator', now), true);
    waitForBuild('space_elevator');

    assert.equal(state.buildings.space_elevator, 1);
    assert.ok(state.buildings.solar <= 5, `Expected Solar Lv <= 5 to suffice at power 1.0, got Lv ${state.buildings.solar}`);
    assert.equal(state.milestoneWon, true);
  });
});

describe('AstralEngine — Edge Cases & Hostile Save Validation', () => {
  it('ignores zero, negative, NaN, and Infinity dt values without corrupting resources', () => {
    const state = createNewGame('AE-BAD-DT', 1000);
    const initialFerrite = state.resources.ferrite;
    for (const badDt of [0, -5, NaN, Infinity, -Infinity]) {
      const res = tick(state, badDt, 2000);
      assert.deepEqual(res.gained, { ferrite: 0, silicates: 0, volatiles: 0 });
      assert.equal(state.resources.ferrite, initialFerrite);
      assert.ok(Number.isFinite(state.stats.totalFerrite));
    }
  });

  it('detects milestone victory mid-tick even if a parallel extractor later causes brownout', () => {
    const state = createNewGame('AE-MID-WIN', 1000);
    const minerDemand = 3 * BUILDING_DEFS.ferrite_miner.powerDrawPerLevel;
    const elevatorDraw = BUILDING_DEFS.space_elevator.powerDrawPerLevel;
    const harvesterDraw = BUILDING_DEFS.volatile_harvester.powerDrawPerLevel;
    state.buildings.solar = 1;
    state.buildings.ferrite_miner = 3;
    // Supply fits miners + elevator at 100%, but overflows once volatile_harvester completes
    state.planet.multipliers = {
      power: (minerDemand + elevatorDraw + harvesterDraw * 0.25 - BASE_POWER_SUPPLY) / BUILDING_DEFS.solar.baseOutput,
      ferrite: 1,
      silicates: 1,
      volatiles: 1
    };
    state.activeBuilds.buildings.space_elevator = { progress: 44, duration: 45, targetLevel: 1 }; // finishes at t+1s
    state.activeBuilds.buildings.volatile_harvester = { progress: 2, duration: 5, targetLevel: 1 }; // finishes at t+3s

    const res = tick(state, 5, 6000);
    assert.equal(state.buildings.space_elevator, 1);
    assert.equal(state.buildings.volatile_harvester, 1);
    assert.equal(getDerivedRates(state).isBrownout, true);
    assert.equal(state.milestoneWon, true);
    assert.equal(res.completedBuildings.length, 2);
  });

  it('holds victory during brownout, awards on recovery, and preserves milestoneWonAt afterward', () => {
    const state = createNewGame('AE-ELEVATOR-BROWNOUT', 1000);
    state.planet.multipliers = { power: 1, ferrite: 1, silicates: 1, volatiles: 1 };
    const elevatorDraw = BUILDING_DEFS.space_elevator.powerDrawPerLevel;
    const solarNeeded = Math.ceil(Math.max(0, elevatorDraw - BASE_POWER_SUPPLY) / BUILDING_DEFS.solar.baseOutput);

    // Ensure underpowered when Space Elevator completes
    state.buildings.solar = Math.max(0, solarNeeded - 1);
    state.activeBuilds.buildings.space_elevator = { progress: 44, duration: 45, targetLevel: 1 };
    tick(state, 2, 3000);
    assert.equal(state.buildings.space_elevator, 1);
    assert.equal(state.milestoneWon, false);
    assert.equal(state.milestoneWonAt, null);

    // Restoring power triggers victory and records milestoneWonAt
    state.buildings.solar = solarNeeded;
    tick(state, 1, 4000);
    assert.equal(state.milestoneWon, true);
    assert.equal(state.milestoneWonAt, 4000);

    // Subsequent brownout tick must not clear victory or overwrite milestoneWonAt
    state.buildings.solar = 0;
    tick(state, 5, 9000);
    assert.equal(getDerivedRates(state).isBrownout, true);
    assert.equal(state.milestoneWon, true);
    assert.equal(state.milestoneWonAt, 4000);
  });

  it('enforces offline catch-up boundaries and completes active builds and techs offline', () => {
    const start = 100_000;

    // Under 5s is skipped
    const sShort = createNewGame('AE-OFFLINE-SHORT', start);
    sShort.activeBuilds.buildings.solar = { progress: 0, duration: 2, targetLevel: 1 };
    const rShort = simulateOfflineProgress(sShort, start + 4000);
    assert.equal(rShort.elapsedSec, 0);
    assert.equal(sShort.buildings.solar, 0);

    // Exact 5s threshold runs
    const sExact = createNewGame('AE-OFFLINE-EXACT', start);
    const rExact = simulateOfflineProgress(sExact, start + 5000);
    assert.equal(rExact.elapsedSec, 5);
    assert.equal(rExact.capped, false);

    // Exact MAX_OFFLINE_SECONDS is not flagged as capped
    const sCap = createNewGame('AE-OFFLINE-CAP-EXACT', start);
    const rCap = simulateOfflineProgress(sCap, start + MAX_OFFLINE_SECONDS * 1000);
    assert.equal(rCap.elapsedSec, MAX_OFFLINE_SECONDS);
    assert.equal(rCap.capped, false);

    // Backwards clock does not lose resources or produce negative elapsed time
    const sBack = createNewGame('AE-OFFLINE-BACK', start);
    const ferriteBefore = sBack.resources.ferrite;
    const rBack = simulateOfflineProgress(sBack, start - 60_000);
    assert.equal(rBack.elapsedSec, 0);
    assert.equal(rBack.capped, false);
    assert.equal(sBack.resources.ferrite, ferriteBefore);
    assert.equal(sBack.lastTickAt, start - 60_000);

    // Completes both active buildings and active tech when elapsed >= 5s
    const sJobs = createNewGame('AE-OFFLINE-JOBS', start);
    sJobs.activeBuilds.buildings.solar = { progress: 0, duration: 2, targetLevel: 1 };
    sJobs.activeBuilds.tech.silicates_and_storage = { progress: 0, duration: 4 };
    const rJobs = simulateOfflineProgress(sJobs, start + 10_000);
    assert.equal(rJobs.elapsedSec, 10);
    assert.equal(sJobs.buildings.solar, 1);
    assert.equal(sJobs.tech.silicates_and_storage, true);
    assert.equal(rJobs.completedBuildings[0].id, 'solar');
    assert.equal(rJobs.completedTechs[0].id, 'silicates_and_storage');
  });

  it('sanitizes hostile validateLoadedState inputs', () => {
    assert.equal(validateLoadedState({ version: 1, seed: 'X', planet: 'bad', resources: {}, buildings: {}, tech: {} }), null);

    const raw = createNewGame('AE-HOSTILE', 1000);
    raw.planet.tier = Infinity;
    raw.planet.multipliers = { power: -5, ferrite: Infinity, silicates: NaN, volatiles: 999 };
    raw.resources = { ferrite: Infinity, silicates: -10, volatiles: NaN };
    raw.buildings.space_elevator = 1;
    raw.activeBuilds.buildings.space_elevator = { progress: 0, duration: 10, targetLevel: 2 };
    raw.activeBuilds.buildings.solar = { progress: Infinity, duration: 10, targetLevel: 1.5 };
    raw.activeBuilds.buildings.ferrite_miner = { progress: 1, duration: Infinity, targetLevel: 1 };
    raw.milestoneWonAt = 'not-a-number';
    raw.stats = { totalFerrite: Infinity, totalSilicates: -1, totalVolatiles: NaN, manualClicks: 2.7, playTimeSeconds: Infinity };
    raw.createdAt = Infinity;
    raw.lastTickAt = -50;

    const clean = validateLoadedState(raw, 5000);
    assert.ok(clean);
    assert.equal(clean.planet.tier, 1);
    assert.deepEqual(clean.planet.multipliers, { power: 1, ferrite: 1, silicates: 1, volatiles: 10 });
    assert.deepEqual(clean.resources, { ferrite: 0, silicates: 0, volatiles: 0 });
    assert.equal(clean.activeBuilds.buildings.space_elevator, undefined);
    assert.equal(clean.activeBuilds.buildings.solar.targetLevel, 1);
    assert.equal(clean.activeBuilds.buildings.solar.progress, 0);
    assert.equal(clean.activeBuilds.buildings.ferrite_miner, undefined);
    assert.equal(clean.milestoneWonAt, null);
    assert.deepEqual(clean.stats, { totalFerrite: 0, totalSilicates: 0, totalVolatiles: 0, manualClicks: 2, playTimeSeconds: 0 });
    assert.equal(clean.createdAt, 5000);
    assert.equal(clean.lastTickAt, 5000);
  });

  it('migrates legacy orbital_beacon saves with new-key precedence, clamping, and techTabUnlocked derivation', () => {
    const raw = createNewGame('AE-LEGACY-SAVE', 1000);
    delete raw.buildings.space_elevator;
    delete raw.tech.space_elevator;
    raw.buildings.orbital_beacon = 5; // clamped to maxLevel 1
    raw.tech.orbital_beacon = true;
    raw.activeBuilds.buildings.orbital_beacon = { progress: 30, duration: 120, targetLevel: 1 };
    raw.activeBuilds.tech.orbital_beacon = { progress: 60, duration: 630 };

    const migrated = validateLoadedState(raw, 2000);
    assert.ok(migrated);
    assert.equal(migrated.buildings.space_elevator, 1);
    assert.equal(migrated.tech.space_elevator, true);
    assert.equal(migrated.activeBuilds.buildings.space_elevator, undefined);
    assert.equal(migrated.activeBuilds.tech.space_elevator, undefined);

    const inProgress = createNewGame('AE-LEGACY-ACTIVE', 1000);
    delete inProgress.buildings.space_elevator;
    delete inProgress.tech.space_elevator;
    inProgress.buildings.orbital_beacon = 0;
    inProgress.buildings.ferrite_miner = 3;
    inProgress.tech.orbital_beacon = false;
    inProgress.techTabUnlocked = false;
    inProgress.activeBuilds.buildings.orbital_beacon = { progress: 999, duration: 120, targetLevel: 1 };
    inProgress.activeBuilds.tech.orbital_beacon = { progress: 999, duration: 630 };

    const migratedActive = validateLoadedState(inProgress, 2000);
    assert.ok(migratedActive);
    assert.equal(migratedActive.buildings.space_elevator, 0);
    assert.equal(migratedActive.tech.space_elevator, false);
    assert.equal(migratedActive.techTabUnlocked, true);
    assert.deepEqual(migratedActive.activeBuilds.buildings.space_elevator, { progress: 120, duration: 120, targetLevel: 1 });
    assert.deepEqual(migratedActive.activeBuilds.tech.space_elevator, { progress: 630, duration: 630 });

    // Explicit space_elevator keys take precedence over legacy orbital_beacon keys
    const dual = createNewGame('AE-LEGACY-DUAL', 1000);
    dual.buildings.space_elevator = 0;
    dual.buildings.orbital_beacon = 1;
    dual.tech.space_elevator = false;
    dual.tech.orbital_beacon = true;
    const migratedDual = validateLoadedState(dual, 2000);
    assert.ok(migratedDual);
    assert.equal(migratedDual.buildings.space_elevator, 0);
    assert.equal(migratedDual.tech.space_elevator, false);
  });

  it('accumulates sub-5s steps onto discrete 5s ticks, round-trips state, and loses zero time over 24h', () => {
    const s = createNewGame('AE-ACC', 1000);
    s.planet.multipliers = { power: 1, ferrite: 1, silicates: 1, volatiles: 1 };
    s.buildings.solar = 1;
    s.buildings.ferrite_miner = 1;
    s.resources.ferrite = 0;
    s.activeBuilds.buildings.storage_depot = { progress: 0, duration: 90, targetLevel: 1 };

    // 2s + 2s: build progresses continuously; discrete 5s production has not fired yet
    tick(s, 2, 3000);
    assert.equal(s.resources.ferrite, 0);
    assert.equal(s.tickAccumulator, 2);
    assert.equal(s.tickCount, 0);
    assert.equal(s.activeBuilds.buildings.storage_depot.progress, 2);

    const restored = validateLoadedState(JSON.parse(JSON.stringify(s)), 3000);
    assert.equal(restored.tickAccumulator, 2);
    assert.equal(restored.tickCount, 0);

    tick(restored, 2, 5000);
    assert.equal(restored.resources.ferrite, 0);
    assert.equal(restored.tickAccumulator, 4);

    // Reaching 5s fires exactly one discrete production tick
    tick(restored, 1, 6000);
    assert.equal(restored.resources.ferrite, BUILDING_DEFS.ferrite_miner.baseOutput);
    assert.equal(restored.tickAccumulator, 0);
    assert.equal(restored.tickCount, 1);
    assert.equal(restored.activeBuilds.buildings.storage_depot.progress, 5);

    // Full 24h run (17,280 ticks) loses zero time and matches exact discrete total when uncapped
    const day = createNewGame('AE-24H-EXACT', 1000);
    day.planet.multipliers = { power: 1, ferrite: 1, silicates: 1, volatiles: 1 };
    day.buildings.storage_depot = 20; // huge cap so nothing clips
    day.resources.ferrite = 0;
    const expectedTicks = MAX_OFFLINE_SECONDS / TICK_INTERVAL_SECONDS;
    const res = tick(day, MAX_OFFLINE_SECONDS, 1000 + MAX_OFFLINE_SECONDS * 1000);
    assert.equal(day.stats.playTimeSeconds, MAX_OFFLINE_SECONDS);
    assert.equal(day.tickCount, expectedTicks);
    assert.equal(day.tickAccumulator, 0);
    assert.ok(Math.abs(res.gained.ferrite - expectedTicks * BASE_FERRITE_TRICKLE) < 1e-6);
  });

  it('detects future save versions without flagging current or invalid saves', () => {
    assert.equal(isFutureSaveVersion({ version: AstralEngine.SAVE_VERSION + 1 }), true);
    assert.equal(isFutureSaveVersion({ version: AstralEngine.SAVE_VERSION + 99 }), true);
    assert.equal(isFutureSaveVersion({ version: AstralEngine.SAVE_VERSION }), false);
    assert.equal(isFutureSaveVersion({ version: 0 }), false);
    assert.equal(isFutureSaveVersion({ version: 'bad' }), false);
    assert.equal(isFutureSaveVersion({ version: Infinity }), false);
    assert.equal(isFutureSaveVersion(null), false);
    assert.equal(isFutureSaveVersion('string'), false);
  });
});
