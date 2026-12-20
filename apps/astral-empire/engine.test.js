import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import AstralEngine from './engine.js';

const {
  MAX_OFFLINE_SECONDS,
  BASE_STORAGE_CAP,
  DEFAULT_SCALING_COEFFS,
  BUILDING_SCALING_COEFFS,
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
});

describe('AstralEngine — Polynomial Scaling & Unified Storage', () => {
  it('applies identical unified storage cap scaling as 3400 * (1 + 2 * L^3)', () => {
    assert.equal(BASE_STORAGE_CAP, 3400);
    assert.equal(getUnifiedStorageCap(0), 3400);
    assert.equal(getUnifiedStorageCap(1), 10200);
    assert.equal(getUnifiedStorageCap(2), 57800);
    assert.equal(getUnifiedStorageCap(3), 187000);

    const state = createNewGame('AE-CAP-1', 1000);
    state.buildings.storage_depot = 2;
    const caps = getStorageCaps(state);
    assert.deepEqual(caps, { ferrite: 57800, silicates: 57800, volatiles: 57800 });
  });

  it('evaluates ascending coefficient arrays [c0, c1, c2, c3, ...] and scales scalar/object costs', () => {
    assert.deepEqual(DEFAULT_SCALING_COEFFS, [-1, 4, -3, 1]);
    for (const id of AstralEngine.BUILDING_ORDER) {
      assert.ok(Array.isArray(BUILDING_SCALING_COEFFS[id]), `Missing coeffs for ${id}`);
    }

    assert.equal(evaluatePolynomial([1], 5), 1);
    assert.equal(evaluatePolynomial([2, 5], 3), 17);
    assert.equal(evaluatePolynomial([1, 0, 2], 4), 33);
    assert.equal(evaluatePolynomial([-1, 4, -3, 1], 1), 1);
    assert.equal(evaluatePolynomial([-1, 4, -3, 1], 2), 3);
    assert.equal(evaluatePolynomial([-1, 4, -3, 1], 3), 11);
    assert.equal(evaluatePolynomial([-1, 4, -3, 1], 4), 31);

    assert.equal(calculatePolynomialCost(60, [-1, 4, -3, 1], 2), 660);
    assert.deepEqual(
      calculatePolynomialCost({ ferrite: 100, silicates: 50 }, [2, 5], 2),
      { ferrite: 1700, silicates: 850 }
    );
  });

  it('scales building costs and durations with Curve B (n^3 - 3n^2 + 4n - 1)', () => {
    const state = createNewGame('AE-CURVE-1', 1000);
    // Solar Array: 68 * f(n), time 60 * f(n) where f(1)=1, f(2)=3, f(3)=11
    assert.equal(getBuildingCost(state, 'solar').ferrite, 68);
    assert.equal(getBuildingDuration(state, 'solar'), 60);
    state.buildings.solar = 1; // n = 2 -> factor 3
    assert.equal(getBuildingCost(state, 'solar').ferrite, 204);
    assert.equal(getBuildingDuration(state, 'solar'), 180);
    state.buildings.solar = 2; // n = 3 -> factor 11
    assert.equal(getBuildingCost(state, 'solar').ferrite, 748);
    assert.equal(getBuildingDuration(state, 'solar'), 660);

    // Storage Depot & Ferrite Miner: time 90 * f(n)
    assert.equal(getBuildingDuration(state, 'storage_depot'), 90);
    state.buildings.storage_depot = 1; // n = 2 -> factor 3
    assert.equal(getBuildingDuration(state, 'storage_depot'), 270);
    assert.equal(getBuildingCost(state, 'ferrite_miner').ferrite, 102);
    assert.equal(getBuildingDuration(state, 'ferrite_miner'), 90);
    state.buildings.ferrite_miner = 1; // n = 2 -> factor 3
    assert.equal(getBuildingCost(state, 'ferrite_miner').ferrite, 306);
    assert.equal(getBuildingDuration(state, 'ferrite_miner'), 270);
    state.buildings.ferrite_miner = 2; // n = 3 -> factor 11
    assert.equal(getBuildingCost(state, 'ferrite_miner').ferrite, 1122);
    assert.equal(getBuildingDuration(state, 'ferrite_miner'), 990);

    // Silicate Extractor: n=1 custom 408 Fe; n=2 -> 170*3 / 85*3; time 120 * f(n)
    assert.deepEqual(getBuildingCost(state, 'silicate_extractor'), { ferrite: 408 });
    assert.equal(getBuildingDuration(state, 'silicate_extractor'), 120);
    state.buildings.silicate_extractor = 1;
    assert.deepEqual(getBuildingCost(state, 'silicate_extractor'), { ferrite: 510, silicates: 255 });
    assert.equal(getBuildingDuration(state, 'silicate_extractor'), 360);
    state.buildings.silicate_extractor = 2;
    assert.equal(getBuildingDuration(state, 'silicate_extractor'), 1320);

    // Volatile Harvester: n=1 custom 680 Fe / 425 Si; n=2 -> 238*3 / 153*3 / 68*3; time 150 * f(n)
    assert.deepEqual(getBuildingCost(state, 'volatile_harvester'), { ferrite: 680, silicates: 425 });
    assert.equal(getBuildingDuration(state, 'volatile_harvester'), 150);
    state.buildings.volatile_harvester = 1;
    assert.deepEqual(getBuildingCost(state, 'volatile_harvester'), { ferrite: 714, silicates: 459, volatiles: 204 });
    assert.equal(getBuildingDuration(state, 'volatile_harvester'), 450);
    state.buildings.volatile_harvester = 2;
    assert.equal(getBuildingDuration(state, 'volatile_harvester'), 1650);

    // Space Elevator: fixed [1] scaling
    assert.deepEqual(getBuildingCost(state, 'space_elevator'), { ferrite: 17000, silicates: 12750, volatiles: 7650 });
    assert.equal(getBuildingDuration(state, 'space_elevator'), 120);
  });
});

describe('AstralEngine — Power Grid & Brownout Throttling', () => {
  it('runs at 100% efficiency when supply meets or exceeds demand', () => {
    const state = createNewGame('AE-GRID-OK', 1000);
    state.planet.multipliers = { power: 1, ferrite: 1, silicates: 1, volatiles: 1 };
    state.buildings.solar = 1; // 3 + 15 = 18 MW
    state.buildings.ferrite_miner = 2; // 8 MW demand

    const rates = getDerivedRates(state);
    assert.equal(rates.powerSupply, 18);
    assert.equal(rates.powerDemand, 8);
    assert.equal(rates.gridEfficiency, 1);
    assert.equal(rates.isBrownout, false);
    assert.equal(rates.ratesPerTick.ferrite, 5.0);
    assert.equal(rates.rates.ferrite, 1.0);
  });

  it('throttles production proportionally during brownout', () => {
    const state = createNewGame('AE-GRID-LOW', 1000);
    state.planet.multipliers = { power: 1, ferrite: 1, silicates: 1, volatiles: 1 };
    state.buildings.solar = 0; // 3 MW baseline only
    state.buildings.ferrite_miner = 3; // 12 MW demand -> 3 / 12 = 25%

    const rates = getDerivedRates(state);
    assert.equal(rates.isBrownout, true);
    assert.equal(rates.gridEfficiency, 0.25);
    assert.equal(rates.ratesPerTick.ferrite, 2.5 * 3 * 0.25);
    assert.equal(rates.rates.ferrite, (2.5 * 3 * 0.25) / 5);
  });

  it('detects when upgrading a building would exceed current power capacity', () => {
    const state = createNewGame('AE-POWER-WARN', 1000);
    state.planet.multipliers = { power: 1, ferrite: 1, silicates: 1, volatiles: 1 };

    // 0 MW buildings never warn
    assert.equal(wouldUpgradeExceedPower(state, 'solar'), false);
    assert.equal(wouldUpgradeExceedPower(state, 'storage_depot'), false);

    // Starter grid: 0 / 3.0 MW
    assert.equal(wouldUpgradeExceedPower(state, 'ferrite_miner'), true);
    assert.equal(wouldUpgradeExceedPower(state, 'space_elevator'), true);

    // Exact capacity boundary: 1 solar at 1.0x -> 3 + 15 = 18 MW; 3 ferrite miners -> 12 MW
    state.buildings.solar = 1;
    state.buildings.ferrite_miner = 3;
    assert.equal(wouldUpgradeExceedPower(state, 'ferrite_miner'), false); // 12 + 4 = 16 <= 18
    assert.equal(wouldUpgradeExceedPower(state, 'silicate_extractor'), false); // 12 + 6 = 18 <= 18
    assert.equal(wouldUpgradeExceedPower(state, 'volatile_harvester'), true); // 12 + 8 = 20 > 18
    assert.equal(wouldUpgradeExceedPower(state, 'space_elevator'), true); // 12 + 20 = 32 > 18

    // Maxed single-level building never warns
    state.buildings.space_elevator = 1;
    assert.equal(wouldUpgradeExceedPower(state, 'space_elevator'), false);
  });
});

describe('AstralEngine — Parallel Build & Research Timers', () => {
  it('allows parallel builds, keeps previous rate until completion, and blocks duplicate active builds', () => {
    const state = createNewGame('AE-PARALLEL', 1000);
    state.planet.multipliers = { power: 1, ferrite: 1, silicates: 1, volatiles: 1 };
    state.resources.ferrite = 340; // solar Lv1=68 (60s), ferrite_miner Lv1=102 (90s)

    assert.equal(startBuildingUpgrade(state, 'solar', 1000), true);
    assert.equal(state.resources.ferrite, 272);
    assert.equal(canUpgradeBuilding(state, 'solar'), false); // already building
    assert.equal(startBuildingUpgrade(state, 'ferrite_miner', 1000), true);
    assert.equal(state.resources.ferrite, 170);

    // Still at Lv 0 during construction
    assert.equal(state.buildings.solar, 0);
    assert.equal(state.buildings.ferrite_miner, 0);
    assert.equal(getDerivedRates(state).ratesPerTick.ferrite, 1.0); // lander trickle only

    // Advance 60s -> Solar finishes, Ferrite Miner still 60/90s
    const r1 = tick(state, 60, 61000);
    assert.equal(r1.completedBuildings.length, 1);
    assert.equal(r1.completedBuildings[0].id, 'solar');
    assert.equal(state.buildings.solar, 1);
    assert.equal(state.buildings.ferrite_miner, 0);
    assert.equal(state.activeBuilds.buildings.ferrite_miner.progress, 60);

    // Advance 30s -> Ferrite Miner finishes and production jumps to 2.5/5s (0.5/s)
    const r2 = tick(state, 30, 91000);
    assert.equal(r2.completedBuildings.length, 1);
    assert.equal(r2.completedBuildings[0].id, 'ferrite_miner');
    assert.equal(state.buildings.ferrite_miner, 1);
    assert.equal(getDerivedRates(state).ratesPerTick.ferrite, 2.5);
    assert.equal(getDerivedRates(state).rates.ferrite, 0.5);
  });

  it('requires sub-stepped completion time for free tech research and downstream unlocks', () => {
    const state = createNewGame('AE-TECH-TIME', 1000);
    state.planet.multipliers = { power: 1, ferrite: 1, silicates: 1, volatiles: 1 };
    state.buildings.solar = 1;
    state.buildings.ferrite_miner = 3;
    state.resources.ferrite = 0;

    assert.deepEqual(AstralEngine.TECH_DEFS.silicates_and_storage.cost, {});
    assert.deepEqual(AstralEngine.TECH_DEFS.volatiles.cost, {});
    assert.deepEqual(AstralEngine.TECH_DEFS.space_elevator.cost, {});
    assert.equal(AstralEngine.TECH_DEFS.silicates_and_storage.duration, 630);
    assert.equal(AstralEngine.TECH_DEFS.volatiles.duration, 1260);
    assert.equal(AstralEngine.TECH_DEFS.space_elevator.duration, 1890);

    assert.equal(canResearchTech(state, 'silicates_and_storage'), true);
    assert.equal(startTechResearch(state, 'silicates_and_storage', 1000), true);
    assert.equal(state.tech.silicates_and_storage, false);
    assert.equal(isBuildingUnlocked(state, 'silicate_extractor'), false);

    // Halfway through 630s (10m 30s) research
    tick(state, 315, 316000);
    assert.equal(state.tech.silicates_and_storage, false);
    assert.equal(state.activeBuilds.tech.silicates_and_storage.progress, 315);

    // Finish research
    const done = tick(state, 315, 631000);
    assert.equal(done.completedTechs.length, 1);
    assert.equal(state.tech.silicates_and_storage, true);
    assert.equal(isBuildingUnlocked(state, 'silicate_extractor'), true);
  });

  it('sub-steps large dt ticks accurately when a miner completes mid-interval', () => {
    const state = createNewGame('AE-SUBSTEP', 1000);
    state.planet.multipliers = { power: 1, ferrite: 1, silicates: 1, volatiles: 1 };
    state.buildings.solar = 1;
    state.resources.ferrite = 102;
    startBuildingUpgrade(state, 'ferrite_miner', 1000); // takes 90s

    // Tick 100s at once: 90s at 0.2/s (18.0 Fe) + 10s at 0.5/s (5.0 Fe) = 23.0 Fe
    const res = tick(state, 100, 101000);
    assert.equal(state.buildings.ferrite_miner, 1);
    assert.ok(Math.abs(res.gained.ferrite - 23.0) < 1e-6, `Expected 23.0, got ${res.gained.ferrite}`);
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
    assert.equal(state.resources.ferrite, 3400);
  });

  it('round-trips valid saved state including active parallel timers', () => {
    const state = createNewGame('AE-SAVE-1', 5000);
    startBuildingUpgrade(state, 'solar', 5100);
    tick(state, 1, 6100);

    const restored = validateLoadedState(JSON.parse(JSON.stringify(state)), 6100);
    assert.ok(restored);
    assert.equal(restored.activeBuilds.buildings.solar.progress, 1);
    assert.equal(restored.activeBuilds.buildings.solar.duration, 60);
    assert.equal(validateLoadedState({ version: 999 }), null);
    assert.equal(validateLoadedState(null), null);
  });

  it('supports unlockAll without mutating state.tech and preserves row order', () => {
    const state = createNewGame('AE-UNLOCK-ALL', 1000);
    assert.deepEqual(AstralEngine.BUILDING_ORDER, [
      'solar',
      'storage_depot',
      'ferrite_miner',
      'silicate_extractor',
      'volatile_harvester',
      'space_elevator'
    ]);
    assert.equal(isBuildingUnlocked(state, 'storage_depot', false), false);
    assert.equal(isBuildingUnlocked(state, 'storage_depot', true), true);
    assert.equal(isTechPrereqMet(state, 'space_elevator', false), false);
    assert.equal(isTechPrereqMet(state, 'space_elevator', true), true);
    assert.equal(state.tech.space_elevator, false);
  });
});

describe('AstralEngine — End-to-End Worst-Case Starter Playthrough', () => {
  it('can reach Space Elevator victory from 340 Ferrite at minimum 90% rolls', () => {
    let now = 1000;
    const state = createNewGame('AE-WORST-CASE', now);
    state.planet.multipliers = { power: 0.9, ferrite: 0.9, silicates: 0.9, volatiles: 0.9 };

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
      ensurePowerFor(4);
      const c = getBuildingCost(state, 'ferrite_miner');
      waitForCost(c);
      assert.equal(startBuildingUpgrade(state, 'ferrite_miner', now), true);
      waitForBuild('ferrite_miner');
    }
    assert.equal(state.techTabUnlocked, true);

    // Research Silicate + Storage
    waitForCost(AstralEngine.TECH_DEFS.silicates_and_storage.cost);
    assert.equal(startTechResearch(state, 'silicates_and_storage', now), true);
    waitForTech('silicates_and_storage');

    // Silicate Extractor to Lv 3
    for (let i = 0; i < 3; i++) {
      ensurePowerFor(6);
      const c = getBuildingCost(state, 'silicate_extractor');
      ensureStorageFor(c);
      waitForCost(c);
      assert.equal(startBuildingUpgrade(state, 'silicate_extractor', now), true);
      waitForBuild('silicate_extractor');
    }

    // Research Volatiles
    ensureStorageFor(AstralEngine.TECH_DEFS.volatiles.cost);
    waitForCost(AstralEngine.TECH_DEFS.volatiles.cost);
    assert.equal(startTechResearch(state, 'volatiles', now), true);
    waitForTech('volatiles');

    // Volatile Harvester to Lv 3
    for (let i = 0; i < 3; i++) {
      ensurePowerFor(8);
      const c = getBuildingCost(state, 'volatile_harvester');
      ensureStorageFor(c);
      waitForCost(c);
      assert.equal(startBuildingUpgrade(state, 'volatile_harvester', now), true);
      waitForBuild('volatile_harvester');
    }

    // Research Space Elevator
    ensureStorageFor(AstralEngine.TECH_DEFS.space_elevator.cost);
    waitForCost(AstralEngine.TECH_DEFS.space_elevator.cost);
    assert.equal(startTechResearch(state, 'space_elevator', now), true);
    waitForTech('space_elevator');

    // Build Space Elevator
    ensurePowerFor(20);
    const bc = getBuildingCost(state, 'space_elevator');
    ensureStorageFor(bc);
    waitForCost(bc);
    assert.equal(startBuildingUpgrade(state, 'space_elevator', now), true);
    waitForBuild('space_elevator');

    assert.equal(state.buildings.space_elevator, 1);
    assert.equal(state.milestoneWon, true);
  });
});

describe('AstralEngine — Edge Cases & Hostile Save Validation', () => {
  it('ignores zero, negative, NaN, and Infinity dt values without corrupting resources', () => {
    const state = createNewGame('AE-BAD-DT', 1000);
    for (const badDt of [0, -5, NaN, Infinity, -Infinity]) {
      const res = tick(state, badDt, 2000);
      assert.deepEqual(res.gained, { ferrite: 0, silicates: 0, volatiles: 0 });
      assert.equal(state.resources.ferrite, 340);
      assert.ok(Number.isFinite(state.stats.totalFerrite));
    }
  });

  it('detects milestone victory mid-tick even if a parallel extractor later causes brownout', () => {
    const state = createNewGame('AE-MID-WIN', 1000);
    state.planet.multipliers = { power: 1, ferrite: 1, silicates: 1, volatiles: 1 };
    state.buildings.solar = 2; // 3 + 30 = 33 MW
    state.buildings.ferrite_miner = 3; // 12 MW
    state.activeBuilds.buildings.space_elevator = { progress: 44, duration: 45, targetLevel: 1 }; // finishes at t+1s -> 32 MW <= 33 MW (100%!)
    state.activeBuilds.buildings.volatile_harvester = { progress: 2, duration: 5, targetLevel: 1 }; // finishes at t+3s -> 40 MW > 33 MW (brownout)

    const res = tick(state, 5, 6000);
    assert.equal(state.buildings.space_elevator, 1);
    assert.equal(state.buildings.volatile_harvester, 1);
    assert.equal(getDerivedRates(state).isBrownout, true);
    assert.equal(state.milestoneWon, true);
    assert.equal(res.completedBuildings.length, 2);
  });

  it('does not trigger victory when space_elevator completes under brownout', () => {
    const state = createNewGame('AE-ELEVATOR-BROWNOUT', 1000);
    state.planet.multipliers = { power: 1, ferrite: 1, silicates: 1, volatiles: 1 };
    state.buildings.solar = 1; // 18 MW < 20 MW space elevator
    state.activeBuilds.buildings.space_elevator = { progress: 44, duration: 45, targetLevel: 1 };

    tick(state, 2, 3000);
    assert.equal(state.buildings.space_elevator, 1);
    assert.equal(state.milestoneWon, false);
  });

  it('skips offline catch-up under 5s and completes active builds when >= 5s', () => {
    const start = 100_000;
    const s1 = createNewGame('AE-OFFLINE-SHORT', start);
    s1.activeBuilds.buildings.solar = { progress: 0, duration: 2, targetLevel: 1 };
    const rShort = simulateOfflineProgress(s1, start + 4000);
    assert.equal(rShort.elapsedSec, 0);
    assert.equal(s1.buildings.solar, 0);

    const s2 = createNewGame('AE-OFFLINE-BUILD', start);
    s2.activeBuilds.buildings.solar = { progress: 0, duration: 2, targetLevel: 1 };
    const rLong = simulateOfflineProgress(s2, start + 10_000);
    assert.equal(rLong.elapsedSec, 10);
    assert.equal(s2.buildings.solar, 1);
    assert.equal(rLong.completedBuildings.length, 1);
    assert.equal(rLong.completedBuildings[0].id, 'solar');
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

  it('migrates legacy orbital_beacon save fields to space_elevator', () => {
    const raw = createNewGame('AE-LEGACY-SAVE', 1000);
    delete raw.buildings.space_elevator;
    delete raw.tech.space_elevator;
    raw.buildings.orbital_beacon = 1;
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
    inProgress.tech.orbital_beacon = false;
    inProgress.activeBuilds.buildings.orbital_beacon = { progress: 45, duration: 120, targetLevel: 1 };
    inProgress.activeBuilds.tech.orbital_beacon = { progress: 90, duration: 630 };

    const migratedActive = validateLoadedState(inProgress, 2000);
    assert.ok(migratedActive);
    assert.equal(migratedActive.buildings.space_elevator, 0);
    assert.equal(migratedActive.tech.space_elevator, false);
    assert.deepEqual(migratedActive.activeBuilds.buildings.space_elevator, { progress: 45, duration: 120, targetLevel: 1 });
    assert.deepEqual(migratedActive.activeBuilds.tech.space_elevator, { progress: 90, duration: 630 });
  });
});
