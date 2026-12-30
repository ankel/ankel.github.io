import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import AstralEngine from './engine.js';

const {
  SAVE_VERSION,
  MAX_OFFLINE_SECONDS,
  BASE_POWER_SUPPLY,
  TICK_INTERVAL_SECONDS,
  RUSH_MIN_REMAINING_SECONDS,
  BASE_FERRITE_TRICKLE,
  BASE_STORAGE_CAP,
  ORBITAL_STORAGE_MULTIPLIER,
  BASE_ORBITAL_STORAGE_CAP,
  BASE_STATION_POWER_SUPPLY,
  DROP_CYCLE_SECONDS,
  DROP_DELIVERY_RATIO,
  SHIP_DEFS,
  SHIPYARD_HULL_POINTS_PER_TICK,
  MAX_SHIP_QUEUE_LENGTH,
  STARTER_ORBITAL_STOCKPILE,
  ELEVATOR_UPKEEP_RATIO,
  ELEVATOR_LIFT_CAP_RATIO,
  DURATION_ROUNDING_SECONDS,
  BUILDING_OUTPUT_TRIANGULAR_STEP,
  DEFAULT_MAX_CONCURRENT_RESEARCH,
  TIER_1_TECH_IDS,
  OVERDRIVE_BUILDING_IDS,
  OVERDRIVE_MAX,
  OVERDRIVE_GAIN_RATE,
  OVERDRIVE_BASE_DECAY_RATE,
  OVERDRIVE_DECAY_STEP,
  RESEARCH_OVERDRIVE_MAX,
  RESEARCH_OVERDRIVE_GAIN_RATE,
  RESEARCH_OVERDRIVE_DECAY_RATE,
  PLANET_ORBITS,
  STARTER_PLANET_MULTIPLIER,
  SYSTEM_MIN_PLANETS,
  SYSTEM_MAX_PLANETS,
  SYSTEM_SWEET_SPOT_PLANETS,
  SYSTEM_TARGET_RESOURCE_TOTAL,
  PLANET_BUDGET_MIN,
  PLANET_BUDGET_MAX,
  PLANET_MIN_RESOURCE_RATE,
  PLANET_MAX_RESOURCE_RATE,
  SYSTEM_MIN_RESOURCE_TOTAL,
  RESOURCE_KEYS,
  BUILDING_ORDER,
  STATION_BUILDING_ORDER,
  BUILDING_SCALING_COEFFS,
  BUILDING_DEFS,
  STATION_BUILDING_DEFS,
  TECH_ROOTS,
  TECH_PARENTS,
  TECH_CHILDREN,
  TECH_EDGES,
  TECH_ORDER,
  TECH_DEPTH,
  TECH_LAYERS,
  TECH_DEFS,
  DEV_CHECKPOINTS,
  roundWhole,
  roundUpDurationSeconds,
  getTriangularNumber,
  calculateTriangularBonus,
  calculateTriangularMultiplier,
  getScaledBuildingUnits,
  getSolarPowerSupply,
  getExtractorOutputPerTick,
  getSatellitePowerSupply,
  getShipyardBaseHullPointsPerTick,
  getUnifiedStorageCap,
  getOrbitalStorageCap,
  getDropPodBudget,
  evaluatePolynomial,
  calculatePolynomialCost,
  calculatePolynomialDuration,
  createRng,
  createSystemRng,
  generateRandomSeed,
  rollMultiplier,
  rollSystemPlanetCount,
  rollPlanetMultipliers,
  enforceSystemResourceMinimums,
  generatePlanet,
  generateSolarSystem,
  generateGalaxy,
  createColonizedPlanet,
  createNewGame,
  getActivePlanet,
  setActivePlanet,
  getSystemPlanets,
  getUncolonizedPlanets,
  getOrbitalFleetList,
  canColonizePlanet,
  colonizePlanet,
  getShipyardHullPointsPerTick,
  canQueueShipBuild,
  queueShipBuild,
  cancelQueuedShip,
  setDropPodsEnabled,
  setPlanetDropReceiveFilter,
  setDropPriorityOrder,
  moveDropPriorityPlanet,
  COLONY_STARTER_FERRITE,
  unlockSolarStation,
  parseCheckpointId,
  getRequiredSolarLevel,
  applyCheckpoint,
  createCheckpointGame,
  getStorageCaps,
  getOrbitalStorageCaps,
  getElevatorUpkeepPerTick,
  getElevatorLiftCapPerTick,
  waterFillEqualShare,
  isPlanetBrownout,
  isOverdriveBuilding,
  getBuildingOverdrive,
  getActiveOverdriveCount,
  getOverdriveDecayRate,
  setOverdriveTarget,
  clearOverdriveTarget,
  resetAllOverdrive,
  getDerivedRates,
  computeSpaceElevatorUplift,
  getStationPowerState,
  isDropPodsActiveAndPowered,
  computeOrbitalDropPlan,
  getOrbitalDerivedRates,
  setSpaceElevatorEnabled,
  wouldUpgradeExceedPower,
  wouldStationUpgradeExceedPower,
  getBuildingCost,
  getBuildingDuration,
  getStationBuildingCost,
  getStationBuildingDuration,
  buildTechTreeIndex,
  getNormalizedParentTechs,
  getNormalizedParentTech,
  getTechLevel,
  isTechUnlocked,
  isTechMaxed,
  getTechDuration,
  getTechModifiers,
  getResearchSpeedMult,
  getResearchOverdrive,
  getResearchSpeedMultiplier,
  getTechEffectiveDuration,
  getTechRemainingEtaSeconds,
  isResearchOverdriveCharging,
  setResearchOverdriveActive,
  clearResearchOverdriveActive,
  resetResearchOverdrive,
  getMaxConcurrentResearch,
  getActiveResearchCount,
  isTechParentsMet,
  isTechParentMet,
  isTechAnyParentMet,
  isBuildingUnlocked,
  isStationBuildingUnlocked,
  canUpgradeBuilding,
  startBuildingUpgrade,
  canUpgradeStationBuilding,
  startStationBuildingUpgrade,
  getBuildingRushQuote,
  getStationBuildingRushQuote,
  getShipRushQuote,
  rushBuildingUpgrade,
  rushStationBuildingUpgrade,
  rushShipBuild,
  isTechPrereqMet,
  getTechPrereqStatus,
  getTechNodeState,
  getShipBuildEtaSeconds,
  canResearchTech,
  startTechResearch,
  cancelTechResearch,
  tick,
  simulateOfflineProgress,
  isFutureSaveVersion,
  validateLoadedState,
  serializeState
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

  it('rolls asymmetric two-sided multipliers strictly in [min, max] with ~50/50 split around 1.00', () => {
    const rng = createRng('STAT-STARTER-42');
    let below = 0;
    const total = 2000;
    for (let i = 0; i < total; i++) {
      const m = rollMultiplier(rng, 0.9, 1.5);
      assert.ok(m >= 0.9 && m <= 1.5, `Asymmetric out of bounds: ${m}`);
      if (m < 1.0) below++;
    }
    const belowRatio = below / total;
    assert.ok(belowRatio > 0.45 && belowRatio < 0.55, `Expected ~50% below 1.00, got ${(belowRatio * 100).toFixed(1)}%`);
  });

  it('always names starter planets ending with a and supports b-g or explicit orbit for future planets', () => {
    const nonStarterOrbits = new Set(PLANET_ORBITS.slice(1));
    for (let i = 0; i < 20; i++) {
      const p = generatePlanet(`AE-ORBIT-STARTER-${i}`, { isStarter: true });
      assert.match(p.name, /-\d+a$/, `Expected starter planet ending in 'a', got ${p.name}`);
      assert.equal(p.orbit, 'a');
    }
    const explicit = generatePlanet('AE-ORBIT-EXPLICIT', { isStarter: false, orbit: 'b' });
    assert.match(explicit.name, /-\d+b$/);
    assert.equal(explicit.orbit, 'b');
    for (let i = 0; i < 40; i++) {
      const p = generatePlanet(`AE-ORBIT-FUTURE-${i}`, { isStarter: false });
      assert.ok(nonStarterOrbits.has(p.orbit), `Unexpected non-starter orbit: ${p.orbit}`);
      assert.ok(p.name.endsWith(p.orbit), `Expected ${p.name} to end in ${p.orbit}`);
    }
  });

  it('presets starter homeworld yields to 1.2 and rolls non-starter planets inside the [2.85, 3.45] budget', () => {
    const keys = ['power', ...RESOURCE_KEYS];
    for (let i = 0; i < 25; i++) {
      const starter = generatePlanet(`AE-STARTER-PRESET-${i}`, { isStarter: true });
      for (const key of keys) {
        assert.equal(starter.multipliers[key], STARTER_PLANET_MULTIPLIER);
      }

      const colony = generatePlanet(`AE-COLONY-${i}`, { isStarter: false });
      assert.ok(colony.multipliers.power >= 0.5 && colony.multipliers.power <= 2.0);
      let sum = 0;
      for (const res of RESOURCE_KEYS) {
        const val = colony.multipliers[res];
        assert.ok(val >= PLANET_MIN_RESOURCE_RATE && val <= PLANET_MAX_RESOURCE_RATE);
        sum += val;
      }
      assert.ok(sum >= PLANET_BUDGET_MIN - 0.02 && sum <= PLANET_BUDGET_MAX + 0.02);
    }
  });
});

describe('AstralEngine — Polynomial Scaling & Unified Storage', () => {
  it('applies unified storage cap scaling identically across all resources and clamps invalid levels', () => {
    let prev = 0;
    for (const level of [0, 1, 2, 3, 4]) {
      const cap = getUnifiedStorageCap(level);
      assert.equal(cap, BASE_STORAGE_CAP * (1 + level * level + 2 * level));
      assert.ok(cap > prev);
      prev = cap;
    }

    assert.equal(getUnifiedStorageCap(-2), getUnifiedStorageCap(0));
    assert.equal(getUnifiedStorageCap(NaN), getUnifiedStorageCap(0));
    assert.equal(getUnifiedStorageCap(1.9), getUnifiedStorageCap(1));

    const state = createNewGame('AE-CAP-1', 1000);
    const home = getActivePlanet(state);
    home.buildings.storage_depot = 2;
    const caps = getStorageCaps(state);
    const expected = getUnifiedStorageCap(2);
    for (const key of RESOURCE_KEYS) {
      assert.equal(caps[key], expected);
    }
  });

  it('scales orbital storage caps at 3.5x planetary caps', () => {
    assert.equal(BASE_ORBITAL_STORAGE_CAP, BASE_STORAGE_CAP * ORBITAL_STORAGE_MULTIPLIER);
    for (const level of [0, 1, 2, 3, 4]) {
      assert.equal(getOrbitalStorageCap(level), getUnifiedStorageCap(level) * ORBITAL_STORAGE_MULTIPLIER);
    }
    const state = createNewGame('AE-ORB-CAP', 1000);
    state.solarStation.buildings.orbital_storage = 2;
    const orbCaps = getOrbitalStorageCaps(state);
    for (const key of RESOURCE_KEYS) {
      assert.equal(orbCaps[key], getOrbitalStorageCap(2));
    }

    // Storage Depot & Orbital Storage use quadratic cost/time curve (cheaper than Curve B from Lv 3+)
    const storageDef = BUILDING_DEFS.storage_depot;
    const orbDef = STATION_BUILDING_DEFS.orbital_storage;
    const curveB = AstralEngine.DEFAULT_SCALING_COEFFS;
    assert.deepEqual(storageDef.scalingCoeffs, AstralEngine.STORAGE_SCALING_COEFFS);
    assert.deepEqual(orbDef.scalingCoeffs, AstralEngine.STORAGE_SCALING_COEFFS);
    assert.ok(getBuildingDuration(state, 'storage_depot') < calculatePolynomialCost(storageDef.baseDuration, curveB, 0) * 10);
    assert.equal(calculatePolynomialCost(1, storageDef.scalingCoeffs, 0), 1);
    assert.equal(calculatePolynomialCost(1, storageDef.scalingCoeffs, 1), 3);
    assert.equal(calculatePolynomialCost(1, storageDef.scalingCoeffs, 2), 7);
    assert.equal(calculatePolynomialCost(1, storageDef.scalingCoeffs, 3), 13);
    assert.ok(calculatePolynomialCost(1, storageDef.scalingCoeffs, 2) < calculatePolynomialCost(1, curveB, 2));
    assert.ok(calculatePolynomialCost(1, orbDef.scalingCoeffs, 3) < calculatePolynomialCost(1, curveB, 3));
  });

  it('evaluates ascending coefficient arrays, scales scalar/object costs, and clamps invalid inputs', () => {
    for (const id of BUILDING_ORDER) {
      const coeffs = BUILDING_SCALING_COEFFS[id];
      assert.ok(Array.isArray(coeffs) && coeffs.length > 0);
      assert.ok(coeffs.every((c) => Number.isFinite(c)));
    }

    assert.equal(evaluatePolynomial([], 3), 0);
    assert.equal(evaluatePolynomial(null, 3), 0);
    assert.equal(evaluatePolynomial([1], 5), 1);
    assert.equal(evaluatePolynomial([2, 5], 3), 17);
    assert.equal(evaluatePolynomial([1, 0, 2], 4), 33);

    assert.equal(calculatePolynomialCost(60, [-10], 2), 0);
    assert.equal(calculatePolynomialCost(60, [2, 5], -3), calculatePolynomialCost(60, [2, 5], 0));
    assert.equal(calculatePolynomialCost(60, [2, 5], NaN), calculatePolynomialCost(60, [2, 5], 0));
    assert.equal(calculatePolynomialCost(60, [2, 5], 1.9), calculatePolynomialCost(60, [2, 5], 1));
    assert.deepEqual(
      calculatePolynomialCost({ ferrite: 100, silicates: 50 }, [2, 5], 2),
      { ferrite: 1700, silicates: 850 }
    );
  });

  it('scales building costs and durations including multi-level Space Elevator 1/10th Curve B upgrades', () => {
    const state = createNewGame('AE-CURVE-1', 1000);
    const home = getActivePlanet(state);

    for (const id of BUILDING_ORDER) {
      const def = BUILDING_DEFS[id];
      home.buildings[id] = 0;

      const lv0Cost = getBuildingCost(state, id);
      const expectedLv0 = def.starterCost
        ? def.starterCost
        : calculatePolynomialCost(def.baseCost, def.scalingCoeffs, 0);
      assert.deepEqual(lv0Cost, expectedLv0);
      assert.equal(
        getBuildingDuration(state, id),
        calculatePolynomialCost(def.baseDuration, def.scalingCoeffs, 0)
      );

      if (def.starterCost) {
        const originalStarter = { ...def.starterCost };
        const [firstKey] = Object.keys(lv0Cost);
        lv0Cost[firstKey] += 999;
        assert.deepEqual(def.starterCost, originalStarter);
      }

      for (const level of [1, 2]) {
        home.buildings[id] = level;
        assert.deepEqual(
          getBuildingCost(state, id),
          calculatePolynomialCost(def.baseCost, def.scalingCoeffs, level)
        );
        assert.equal(
          getBuildingDuration(state, id),
          calculatePolynomialCost(def.baseDuration, def.scalingCoeffs, level)
        );
      }
    }

    // Space Elevator Lv 1 -> Lv 2 uses 1/10th Curve B base cost (f(2) = 3)
    home.buildings.space_elevator = 1;
    assert.deepEqual(getBuildingCost(home, 'space_elevator'), {
      ferrite: 5100,
      silicates: 3825,
      volatiles: 2295
    });
  });
});

describe('AstralEngine — Power Grid, Elevator Toggle & Brownout Throttling', () => {
  it('runs at 100% efficiency when supply meets or exceeds demand', () => {
    const state = createNewGame('AE-GRID-OK', 1000);
    const home = getActivePlanet(state);
    home.multipliers = { power: 1, ferrite: 1, silicates: 1, volatiles: 1 };
    home.buildings.solar = 1;
    home.buildings.ferrite_miner = 2;

    const rates = getDerivedRates(state);
    assert.equal(rates.powerSupply, BASE_POWER_SUPPLY + BUILDING_DEFS.solar.baseOutput);
    assert.equal(rates.powerDemand, 2 * BUILDING_DEFS.ferrite_miner.powerDrawPerLevel);
    assert.equal(rates.gridEfficiency, 1);
    assert.equal(rates.isBrownout, false);
    assert.equal(rates.ratesPerTick.ferrite, getExtractorOutputPerTick('ferrite_miner', 2, 1));
  });

  it('throttles production proportionally during brownout', () => {
    const state = createNewGame('AE-GRID-LOW', 1000);
    const home = getActivePlanet(state);
    home.multipliers = { power: 1, ferrite: 1, silicates: 1, volatiles: 1 };
    const minerDraw = BUILDING_DEFS.ferrite_miner.powerDrawPerLevel;
    const miners = Math.ceil((BASE_POWER_SUPPLY * 2) / minerDraw);
    home.buildings.solar = 0;
    home.buildings.ferrite_miner = miners;

    const expectedEfficiency = BASE_POWER_SUPPLY / (miners * minerDraw);
    const rates = getDerivedRates(state);
    assert.equal(rates.isBrownout, true);
    assert.ok(Math.abs(rates.gridEfficiency - expectedEfficiency) < 1e-9);
    assert.equal(
      rates.ratesPerTick.ferrite,
      getExtractorOutputPerTick('ferrite_miner', miners, 1, { gridEfficiency: expectedEfficiency })
    );
  });

  it('sheds Space Elevator MW demand when toggled OFF and skips warning for OFF elevator upgrades', () => {
    const state = createNewGame('AE-ELEV-TOGGLE', 1000);
    const home = getActivePlanet(state);
    home.multipliers = { power: 1, ferrite: 1, silicates: 1, volatiles: 1 };
    home.buildings.solar = 1; // 18 MW total
    home.buildings.ferrite_miner = 2; // 8 MW
    home.buildings.space_elevator = 1; // 20 MW -> 28 MW > 18 MW (brownout)

    assert.equal(getDerivedRates(home).isBrownout, true);
    assert.equal(setSpaceElevatorEnabled(state, false, home.id, 1000), true);
    assert.equal(getDerivedRates(home).powerDemand, 8);
    assert.equal(getDerivedRates(home).isBrownout, false);
    assert.equal(wouldUpgradeExceedPower(state, 'space_elevator'), false);

    // Building a second elevator while OFF does not trigger overload warning on other buildings
    home.activeBuilds.space_elevator = { progress: 0, duration: 360, targetLevel: 2 };
    assert.equal(wouldUpgradeExceedPower(state, 'ferrite_miner'), false);
    delete home.activeBuilds.space_elevator;

    // Turning back ON triggers brownout again
    setSpaceElevatorEnabled(state, true, home.id, 2000);
    assert.equal(getDerivedRates(home).powerDemand, 28);
    assert.equal(getDerivedRates(home).isBrownout, true);
  });

  it('detects when upgrading a building would exceed current power capacity including pending builds', () => {
    const state = createNewGame('AE-POWER-WARN', 1000);
    const home = getActivePlanet(state);
    home.multipliers = { power: 1, ferrite: 1, silicates: 1, volatiles: 1 };

    assert.equal(wouldUpgradeExceedPower(state, 'solar'), false);
    assert.equal(wouldUpgradeExceedPower(state, 'storage_depot'), false);
    assert.equal(wouldUpgradeExceedPower(state, 'ferrite_miner'), true);
    assert.equal(wouldUpgradeExceedPower(state, 'space_elevator'), true);

    home.buildings.solar = 1; // 18 MW
    home.buildings.ferrite_miner = 2; // 8 MW
    home.activeBuilds.silicate_extractor = { progress: 0, duration: 120, targetLevel: 1 }; // +6 MW
    assert.equal(wouldUpgradeExceedPower(state, 'silicate_extractor'), false); // doesn't double-count itself
    assert.equal(wouldUpgradeExceedPower(state, 'volatile_harvester'), true); // 8 + 6 + 8 = 22 > 18
  });
});

describe('AstralEngine — Parallel Build & Research Timers', () => {
  it('allows parallel builds, keeps previous rate until completion, and blocks duplicate active builds', () => {
    const state = createNewGame('AE-PARALLEL', 1000);
    const home = getActivePlanet(state);
    home.multipliers = { power: 1, ferrite: 1, silicates: 1, volatiles: 1 };

    const solarCost = getBuildingCost(state, 'solar').ferrite;
    const solarDur = getBuildingDuration(state, 'solar');
    const minerCost = getBuildingCost(state, 'ferrite_miner').ferrite;
    const minerDur = getBuildingDuration(state, 'ferrite_miner');
    const startFerrite = solarCost + minerCost + 100;
    home.resources.ferrite = startFerrite;

    assert.equal(startBuildingUpgrade(state, 'solar', 1000), true);
    assert.equal(canUpgradeBuilding(state, 'solar'), false);
    assert.equal(startBuildingUpgrade(state, 'ferrite_miner', 1000), true);
    assert.equal(home.resources.ferrite, startFerrite - solarCost - minerCost);
    assert.equal(getDerivedRates(state).ratesPerTick.ferrite, BASE_FERRITE_TRICKLE);

    const firstDur = Math.min(solarDur, minerDur);
    const firstId = solarDur <= minerDur ? 'solar' : 'ferrite_miner';
    const secondId = firstId === 'solar' ? 'ferrite_miner' : 'solar';
    const remainingDur = Math.abs(minerDur - solarDur);

    const r1 = tick(state, firstDur, 1000 + firstDur * 1000);
    assert.equal(r1.completedBuildings.length, 1);
    assert.equal(r1.completedBuildings[0].id, firstId);
    assert.equal(home.buildings[firstId], 1);
    assert.equal(home.buildings[secondId], 0);
    assert.equal(home.activeBuilds[secondId].progress, firstDur);

    const r2 = tick(state, remainingDur, 1000 + (firstDur + remainingDur) * 1000);
    assert.equal(r2.completedBuildings.length, 1);
    assert.equal(r2.completedBuildings[0].id, secondId);
    assert.equal(home.buildings[secondId], 1);
    assert.equal(getDerivedRates(state).ratesPerTick.ferrite, BUILDING_DEFS.ferrite_miner.baseOutput);
  });

  it('requires sub-stepped completion time for free tech research and downstream unlocks', () => {
    const state = createNewGame('AE-TECH-TIME', 1000);
    const home = getActivePlanet(state);
    home.multipliers = { power: 1, ferrite: 1, silicates: 1, volatiles: 1 };
    home.buildings.solar = 1;
    home.buildings.ferrite_miner = TECH_DEFS.silicate_extraction.requiresBuilding.level;
    home.resources.ferrite = 0;

    const dur = getTechDuration(state, 'silicate_extraction');
    const half = dur / 2;

    assert.equal(startTechResearch(state, 'silicate_extraction', 1000), true);
    tick(state, half, 1000 + half * 1000);
    assert.equal(state.tech.silicate_extraction, 0);
    assert.equal(state.activeTechBuilds.silicate_extraction.progress, half);

    const done = tick(state, dur - half, 1000 + dur * 1000);
    assert.equal(done.completedTechs.length, 1);
    assert.equal(state.tech.silicate_extraction, 1);
    assert.equal(isBuildingUnlocked(state, 'silicate_extractor'), true);
    assert.equal(isBuildingUnlocked(state, 'storage_depot'), false);
    assert.equal(isBuildingUnlocked(state, 'volatile_harvester'), false);
  });

  it('satisfies tech prerequisites across any colonized planet and runs multi-planet queues independently', () => {
    const state = createNewGame('AE-MULTI-PLANET', 1000);
    const home = state.planets[0];
    const colonyDef = state.galaxy.systems[0].planets[1];
    const colony = createColonizedPlanet({ ...colonyDef, systemIndex: 0 }, { ferrite: 500, silicates: 0, volatiles: 0 });
    colony.multipliers = { power: 1, ferrite: 2, silicates: 1, volatiles: 1 };
    state.planets.push(colony);

    // Tech prereq met by colony even when homeworld is Lv 0
    colony.buildings.ferrite_miner = 3;
    assert.equal(isTechPrereqMet(state, 'silicate_extraction', false), true);
    assert.equal(canResearchTech(state, 'silicate_extraction', false), true);

    // Switching active planet validates ID
    assert.equal(setActivePlanet(state, 'nonexistent'), false);
    assert.equal(setActivePlanet(state, colony.id), true);
    assert.equal(getActivePlanet(state).id, colony.id);

    // Independent build queue and tick production on both planets
    home.resources.ferrite = 100;
    const homeSolarCost = getBuildingCost(home, 'solar').ferrite;
    assert.equal(startBuildingUpgrade(state, 'solar', 1000, false, home.id), true);
    assert.equal(home.resources.ferrite, 100 - homeSolarCost);
    assert.equal(colony.resources.ferrite, 500);

    tick(state, 60, 61000);
    assert.equal(home.buildings.solar, 1);
    assert.equal(colony.buildings.solar, 0);
    assert.ok(colony.resources.ferrite > 500);
  });

  it('sub-steps large dt ticks accurately when a miner completes mid-interval', () => {
    const state = createNewGame('AE-SUBSTEP', 1000);
    const home = getActivePlanet(state);
    home.multipliers = { power: 1, ferrite: 1, silicates: 1, volatiles: 1 };
    home.buildings.solar = 1;
    const minerCost = getBuildingCost(home, 'ferrite_miner').ferrite;
    const minerDur = getBuildingDuration(home, 'ferrite_miner');
    home.resources.ferrite = minerCost;
    startBuildingUpgrade(state, 'ferrite_miner', 1000);

    const extraSec = 10;
    const expectedGain =
      (BASE_FERRITE_TRICKLE / TICK_INTERVAL_SECONDS) * minerDur +
      (BUILDING_DEFS.ferrite_miner.baseOutput / TICK_INTERVAL_SECONDS) * extraSec;
    const res = tick(state, minerDur + extraSec, 1000 + (minerDur + extraSec) * 1000);
    assert.equal(home.buildings.ferrite_miner, 1);
    assert.ok(Math.abs(res.gained.ferrite - expectedGain) < 1e-6);
  });
});

describe('AstralEngine — Solar Station & Space Elevator Uplift', () => {
  it('unlocks Solar Station idempotently upon Milestone 1 victory and never re-locks on brownout or OFF toggle', () => {
    const state = createNewGame('AE-M1-UNLOCK', 1000);
    const home = getActivePlanet(state);
    home.multipliers = { power: 1, ferrite: 1, silicates: 1, volatiles: 1 };
    home.buildings.solar = 1; // 18 MW < 20 MW elevator
    home.activeBuilds.space_elevator = { progress: 119, duration: 120, targetLevel: 1 };

    tick(state, 2, 3000);
    assert.equal(home.buildings.space_elevator, 1);
    assert.equal(state.milestoneWon, false);
    assert.equal(state.solarStation.unlocked, false);

    // Restoring power unlocks victory + Solar Station + starter stockpile + 1 Colony Ship
    home.buildings.solar = 2; // 33 MW
    tick(state, 1, 4000);
    assert.equal(state.milestoneWon, true);
    assert.equal(state.milestoneWonAt, 4000);
    assert.equal(state.solarStation.unlocked, true);
    assert.deepEqual(state.solarStation.resources, STARTER_ORBITAL_STOCKPILE);
    assert.equal(state.solarStation.ships.colony_ship, 1);

    // Re-calling unlockSolarStation is a no-op (does not overwrite spent resources)
    state.solarStation.resources.ferrite = 500;
    assert.equal(unlockSolarStation(state), false);
    assert.equal(state.solarStation.resources.ferrite, 500);

    // Turning elevator OFF or causing brownout never re-locks Solar Station
    setSpaceElevatorEnabled(state, false, home.id, 5000);
    home.buildings.solar = 0;
    tick(state, 5, 10000);
    assert.equal(state.milestoneWon, true);
    assert.equal(state.solarStation.unlocked, true);
  });

  it('requires ON toggle on Homeworld Space Elevator Lv 1 to award Milestone 1 victory', () => {
    const state = createNewGame('AE-ELEV-OFF-WIN', 1000);
    const home = getActivePlanet(state);
    home.multipliers = { power: 1, ferrite: 1, silicates: 1, volatiles: 1 };
    home.buildings.solar = 2;
    home.buildings.space_elevator = 1;
    home.elevatorEnabled = false;

    tick(state, 5, 6000);
    assert.equal(state.milestoneWon, false);
    assert.equal(state.solarStation.unlocked, false);

    setSpaceElevatorEnabled(state, true, home.id, 7000);
    assert.equal(state.milestoneWon, true);
    assert.equal(state.solarStation.unlocked, true);
  });

  it('matches MILESTONE_2_SPEC worked uplift math, upkeep guard, zero-upkeep orbit full, and brownout/OFF pauses', () => {
    // Pure allocator check
    assert.deepEqual(
      waterFillEqualShare([{ id: 'a', demand: 10 }, { id: 'b', demand: 100 }, { id: 'c', demand: 100 }], 90),
      { a: 10, b: 40, c: 40 }
    );

    // Single planet uplift: Fer at cap lifts min(liftCap, P - U) and stays pinned; Vol below cap pays flat U
    const state = createNewGame('AE-UPLIFT-1', 1000);
    const home = getActivePlanet(state);
    home.multipliers = { power: 1.2, ferrite: 1.2, silicates: 1.2, volatiles: 1.2 };
    home.buildings.solar = 5;
    home.buildings.storage_depot = 3; // cap 54,400
    home.buildings.ferrite_miner = 3; // 10.8/5s
    home.buildings.silicate_extractor = 3; // 10.8/5s
    home.buildings.volatile_harvester = 3; // 10.8/5s
    home.buildings.space_elevator = 1;
    home.elevatorEnabled = true;
    state.milestoneWon = true;
    unlockSolarStation(state);
    state.solarStation.resources = { ferrite: 0, silicates: 0, volatiles: 0 };

    // All Tier-1 resource extractors share the same baseOutput
    assert.equal(BUILDING_DEFS.silicate_extractor.baseOutput, BUILDING_DEFS.ferrite_miner.baseOutput);
    assert.equal(BUILDING_DEFS.volatile_harvester.baseOutput, BUILDING_DEFS.ferrite_miner.baseOutput);
    const silProd = getExtractorOutputPerTick('silicate_extractor', 3, 1.2);
    const volProd = getExtractorOutputPerTick('volatile_harvester', 3, 1.2);

    const cap = getUnifiedStorageCap(3);
    const upkeep = getElevatorUpkeepPerTick(1);
    const liftCap = getElevatorLiftCapPerTick(1);
    assert.equal(upkeep.ferrite, roundWhole(ELEVATOR_UPKEEP_RATIO * BUILDING_DEFS.ferrite_miner.baseOutput, 1));
    assert.equal(liftCap.ferrite, roundWhole(ELEVATOR_LIFT_CAP_RATIO * BUILDING_DEFS.ferrite_miner.baseOutput, 1));

    home.resources = { ferrite: cap, silicates: 1000, volatiles: 1000 };
    const preview = computeSpaceElevatorUplift(state);
    assert.equal(preview.perPlanet[home.id].status, 'lifting');
    assert.ok(Math.abs(preview.perPlanet[home.id].lifted.ferrite - liftCap.ferrite) < 1e-9);
    assert.equal(preview.perPlanet[home.id].lifted.silicates, 0);

    tick(state, 5, 6000);
    // Fer stayed pinned at cap, lifted exactly liftCap.ferrite
    assert.equal(home.resources.ferrite, cap);
    assert.ok(Math.abs(state.solarStation.resources.ferrite - liftCap.ferrite) < 1e-9);
    // Sil below cap received P - U; Vol below cap received P - U
    assert.ok(Math.abs(home.resources.silicates - (1000 + silProd - upkeep.silicates)) < 1e-9);
    assert.ok(Math.abs(home.resources.volatiles - (1000 + volProd - upkeep.volatiles)) < 1e-9);

    // Upkeep guard: if volatiles cannot pay upkeep, status is low_upkeep and 0 is lifted/deducted
    home.buildings.volatile_harvester = 0;
    home.resources = { ferrite: cap, silicates: 1000, volatiles: 0 };
    const guardPreview = computeSpaceElevatorUplift(state);
    assert.equal(guardPreview.perPlanet[home.id].status, 'low_upkeep');
    tick(state, 5, 11000);
    assert.equal(home.resources.volatiles, 0);
    assert.ok(Math.abs(home.resources.silicates - (1000 + silProd)) < 1e-9); // no upkeep deducted!

    // Orbit full: 0 lifted, 0 upkeep deducted
    home.buildings.volatile_harvester = 3;
    home.resources = { ferrite: cap, silicates: 1000, volatiles: 1000 };
    state.solarStation.resources.ferrite = getOrbitalStorageCap(0);
    const fullPreview = computeSpaceElevatorUplift(state);
    assert.equal(fullPreview.perPlanet[home.id].status, 'orbit_full');
    tick(state, 5, 16000);
    assert.ok(Math.abs(home.resources.silicates - (1000 + silProd)) < 1e-9);

    // Brownout and OFF pause uplift completely
    state.solarStation.resources.ferrite = 0;
    home.buildings.solar = 0;
    assert.equal(computeSpaceElevatorUplift(state).perPlanet[home.id].status, 'brownout');
    setSpaceElevatorEnabled(state, false, home.id, 17000);
    assert.equal(computeSpaceElevatorUplift(state).perPlanet[home.id].status, 'off');
  });

  it('allocates scarce orbital headroom simultaneously via equal-share water-filling across planets', () => {
    const state = createNewGame('AE-UPLIFT-WF', 1000);
    const pA = state.planets[0];
    const pB = createColonizedPlanet({ ...state.galaxy.systems[0].planets[1], systemIndex: 0 });
    state.planets.push(pB);

    const cap = getUnifiedStorageCap(0);
    for (const p of [pA, pB]) {
      p.multipliers = { power: 2, ferrite: 2, silicates: 2, volatiles: 2 };
      p.buildings.solar = 5;
      p.buildings.ferrite_miner = 5;
      p.buildings.silicate_extractor = 5;
      p.buildings.volatile_harvester = 5;
      p.buildings.space_elevator = 2;
      p.elevatorEnabled = true;
      p.resources = { ferrite: cap, silicates: 100, volatiles: 100 };
    }
    pA.buildings.space_elevator = 1; // smaller liftCap than equal share

    state.milestoneWon = true;
    unlockSolarStation(state);
    const orbCap = getOrbitalStorageCap(0);
    const liftCapA = getElevatorLiftCapPerTick(1).ferrite;
    const headroom = liftCapA * 2 + 1;
    // Equal share exceeds liftCapA (e.g. headroom = 7, share = 3.5, pA caps at 3, pB gets 4)
    state.solarStation.resources = { ferrite: orbCap - headroom, silicates: 0, volatiles: 0 };

    const res = tick(state, 5, 6000);
    assert.ok(Math.abs(res.lifted.ferrite - headroom) < 1e-9);
    assert.ok(Math.abs(state.solarStation.resources.ferrite - orbCap) < 1e-9);
    const previewState = createNewGame('AE-UPLIFT-WF', 1000);
    previewState.planets = state.planets.map((p) => ({ ...p, resources: { ...p.resources }, buildings: { ...p.buildings } }));
    previewState.solarStation = { ...state.solarStation, resources: { ferrite: orbCap - headroom, silicates: 0, volatiles: 0 } };
    const wf = computeSpaceElevatorUplift(previewState);
    assert.ok(Math.abs(wf.perPlanet[pA.id].lifted.ferrite - liftCapA) < 1e-9);
    assert.ok(Math.abs(wf.perPlanet[pB.id].lifted.ferrite - (headroom - liftCapA)) < 1e-9);
  });

  it('pays Solar Station builds strictly from Orbital Storage and advances station timers in tick()', () => {
    const state = createCheckpointGame(2, 'AE-STATION-BUILD', 1000);
    const home = getActivePlanet(state);
    const homeFerBefore = home.resources.ferrite;
    const cost = getStationBuildingCost(state, 'solar_satellites');
    const dur = getStationBuildingDuration(state, 'solar_satellites');
    const orbFerBefore = state.solarStation.resources.ferrite;

    assert.equal(canUpgradeStationBuilding(state, 'solar_satellites'), true);
    assert.equal(startStationBuildingUpgrade(state, 'solar_satellites', 1000), true);
    assert.equal(state.solarStation.resources.ferrite, orbFerBefore - cost.ferrite);
    assert.equal(home.resources.ferrite, homeFerBefore); // surface vault untouched
    assert.equal(canUpgradeStationBuilding(state, 'solar_satellites'), false); // duplicate blocked

    const done = tick(state, dur, 1000 + dur * 1000);
    assert.equal(done.completedStationBuildings.length, 1);
    assert.equal(done.completedStationBuildings[0].id, 'solar_satellites');
    assert.equal(state.solarStation.buildings.solar_satellites, 1);
    assert.equal(
      getOrbitalDerivedRates(state).powerSupply,
      BASE_STATION_POWER_SUPPLY + STATION_BUILDING_DEFS.solar_satellites.baseOutput
    );
  });
});

describe('AstralEngine — Offline Catch-Up, Strict v2 Save Validation & Unlock All', () => {
  it('caps offline progress to 24h and respects unified storage cap', () => {
    const start = 1_000_000;
    const state = createNewGame('AE-OFFLINE', start);
    const home = getActivePlanet(state);
    home.buildings.solar = 2;
    home.buildings.ferrite_miner = 2;
    home.resources.ferrite = 0;

    const later = start + MAX_OFFLINE_SECONDS * 2 * 1000;
    const report = simulateOfflineProgress(state, later);
    assert.equal(report.capped, true);
    assert.equal(report.elapsedSec, MAX_OFFLINE_SECONDS);
    assert.equal(home.resources.ferrite, getStorageCaps(state).ferrite);
  });

  it('round-trips valid v2 saved state including planets, active timers, and Solar Station', () => {
    const state = createCheckpointGame(2, 'AE-SAVE-V2', 5000);
    const home = getActivePlanet(state);
    assert.equal(startBuildingUpgrade(state, 'solar', 5100), true);
    assert.equal(startStationBuildingUpgrade(state, 'solar_satellites', 5100), true);
    tick(state, 1, 6100);

    const restored = validateLoadedState(JSON.parse(JSON.stringify(state)), 6100);
    assert.ok(restored);
    assert.equal(restored.version, SAVE_VERSION);
    assert.equal(getActivePlanet(restored).activeBuilds.solar.progress, 1);
    assert.equal(restored.solarStation.activeBuilds.solar_satellites.progress, 1);
    assert.equal(restored.solarStation.unlocked, true);
    assert.equal(restored.solarStation.ships.colony_ship, 1);
    assert.deepEqual(restored.galaxy, state.galaxy);

    // Rejects v1, future, missing galaxy, empty planets, and malformed solarStation
    assert.equal(validateLoadedState({ version: 1, seed: 'AE-OLD', planet: {}, resources: {}, buildings: {}, tech: {} }), null);
    assert.equal(validateLoadedState({ version: SAVE_VERSION + 1 }), null);
    assert.equal(validateLoadedState(null), null);
    const noStation = JSON.parse(JSON.stringify(state));
    delete noStation.solarStation;
    assert.equal(validateLoadedState(noStation), null);
    const emptyPlanets = JSON.parse(JSON.stringify(state));
    emptyPlanets.planets = [];
    assert.equal(validateLoadedState(emptyPlanets), null);
  });

  it('supports unlockAll without mutating state.tech', () => {
    const state = createNewGame('AE-UNLOCK-ALL', 1000);
    assert.equal(isBuildingUnlocked(state, 'storage_depot', false), false);
    assert.equal(isBuildingUnlocked(state, 'storage_depot', true), true);
    assert.equal(isTechPrereqMet(state, 'space_elevator', false), false);
    assert.equal(isTechPrereqMet(state, 'space_elevator', true), true);
    assert.equal(state.tech.space_elevator, 0);
  });
});

describe('AstralEngine — End-to-End Starter Playthrough', () => {
  it('reaches Space Elevator victory and unlocks Solar Station from starter Ferrite', () => {
    let now = 1000;
    const state = createNewGame('AE-PLAYTHROUGH', now);
    const home = getActivePlanet(state);

    function waitForBuild(buildingId) {
      let guard = 0;
      while (home.activeBuilds[buildingId]) {
        now += 15000;
        tick(state, 15, now);
        guard++;
        assert.ok(guard < 5000, `Build ${buildingId} stuck`);
      }
    }

    function waitForTech(techId) {
      let guard = 0;
      while (state.activeTechBuilds[techId]) {
        now += 1000;
        tick(state, 1, now);
        guard++;
        assert.ok(guard < 5000, `Tech ${techId} stuck`);
      }
    }

    function waitForCost(cost) {
      let guard = 0;
      while (Object.entries(cost).some(([k, v]) => home.resources[k] < v)) {
        now += 30000;
        tick(state, 30, now);
        guard++;
        assert.ok(guard < 10000);
      }
    }

    function ensureStorageFor(cost) {
      while (true) {
        const cap = getStorageCaps(state, home.id).ferrite;
        const maxNeeded = Math.max(0, ...Object.values(cost));
        if (cap >= maxNeeded) break;
        if (!isBuildingUnlocked(state, 'storage_depot', false)) {
          assert.equal(startTechResearch(state, 'storage_logistics', now), true);
          waitForTech('storage_logistics');
        }
        const dc = getBuildingCost(home, 'storage_depot');
        waitForCost(dc);
        assert.equal(startBuildingUpgrade(state, 'storage_depot', now), true);
        waitForBuild('storage_depot');
      }
    }

    function ensurePowerFor(extraDemand) {
      while (true) {
        const rates = getDerivedRates(state, home.id);
        if (rates.powerSupply >= rates.powerDemand + extraDemand) break;
        const sc = getBuildingCost(home, 'solar');
        ensureStorageFor(sc);
        waitForCost(sc);
        assert.equal(startBuildingUpgrade(state, 'solar', now), true);
        waitForBuild('solar');
      }
    }

    for (let i = 0; i < 3; i++) {
      ensurePowerFor(BUILDING_DEFS.ferrite_miner.powerDrawPerLevel);
      waitForCost(getBuildingCost(home, 'ferrite_miner'));
      assert.equal(startBuildingUpgrade(state, 'ferrite_miner', now), true);
      waitForBuild('ferrite_miner');
    }
    assert.equal(state.techTabUnlocked, true);

    assert.equal(startTechResearch(state, 'silicate_extraction', now), true);
    waitForTech('silicate_extraction');
    assert.equal(isBuildingUnlocked(state, 'silicate_extractor'), true);
    assert.equal(isBuildingUnlocked(state, 'storage_depot'), false);

    for (let i = 0; i < 3; i++) {
      ensurePowerFor(BUILDING_DEFS.silicate_extractor.powerDrawPerLevel);
      const c = getBuildingCost(home, 'silicate_extractor');
      ensureStorageFor(c);
      waitForCost(c);
      assert.equal(startBuildingUpgrade(state, 'silicate_extractor', now), true);
      waitForBuild('silicate_extractor');
    }

    assert.equal(startTechResearch(state, 'volatiles', now), true);
    waitForTech('volatiles');

    for (let i = 0; i < 3; i++) {
      ensurePowerFor(BUILDING_DEFS.volatile_harvester.powerDrawPerLevel);
      const c = getBuildingCost(home, 'volatile_harvester');
      ensureStorageFor(c);
      waitForCost(c);
      assert.equal(startBuildingUpgrade(state, 'volatile_harvester', now), true);
      waitForBuild('volatile_harvester');
    }

    if (getTechLevel(state, 'storage_logistics') < 1) {
      assert.equal(isTechAnyParentMet(state, 'space_elevator'), true);
      assert.equal(isTechParentsMet(state, 'space_elevator'), false);
      assert.equal(canResearchTech(state, 'space_elevator'), false);
      assert.equal(startTechResearch(state, 'storage_logistics', now), true);
      waitForTech('storage_logistics');
    }

    assert.equal(startTechResearch(state, 'space_elevator', now), true);
    waitForTech('space_elevator');

    ensurePowerFor(BUILDING_DEFS.space_elevator.powerDrawPerLevel);
    const bc = getBuildingCost(home, 'space_elevator');
    ensureStorageFor(bc);
    waitForCost(bc);
    assert.equal(startBuildingUpgrade(state, 'space_elevator', now), true);
    waitForBuild('space_elevator');

    assert.equal(home.buildings.space_elevator, 1);
    assert.equal(home.buildings.solar, 4); // 1.2 power -> Lv 4 = 75 MW covers 74 MW
    assert.equal(state.milestoneWon, true);
    assert.equal(state.solarStation.unlocked, true);
  });
});

describe('AstralEngine — Edge Cases & Hostile Save Validation', () => {
  it('ignores zero, negative, NaN, and Infinity dt values without corrupting resources', () => {
    const state = createNewGame('AE-BAD-DT', 1000);
    const home = getActivePlanet(state);
    const initialFerrite = home.resources.ferrite;
    for (const badDt of [0, -5, NaN, Infinity, -Infinity]) {
      const res = tick(state, badDt, 2000);
      assert.deepEqual(res.gained, { ferrite: 0, silicates: 0, volatiles: 0 });
      assert.equal(home.resources.ferrite, initialFerrite);
    }
  });

  it('detects milestone victory mid-tick even if a parallel extractor later causes brownout', () => {
    const state = createNewGame('AE-MID-WIN', 1000);
    const home = getActivePlanet(state);
    const minerDemand = 3 * BUILDING_DEFS.ferrite_miner.powerDrawPerLevel;
    const elevatorDraw = BUILDING_DEFS.space_elevator.powerDrawPerLevel;
    const harvesterDraw = BUILDING_DEFS.volatile_harvester.powerDrawPerLevel;
    home.buildings.solar = 1;
    home.buildings.ferrite_miner = 3;
    home.multipliers = {
      power: (minerDemand + elevatorDraw + harvesterDraw * 0.25 - BASE_POWER_SUPPLY) / BUILDING_DEFS.solar.baseOutput,
      ferrite: 1,
      silicates: 1,
      volatiles: 1
    };
    home.activeBuilds.space_elevator = { progress: 119, duration: 120, targetLevel: 1 };
    home.activeBuilds.volatile_harvester = { progress: 2, duration: 5, targetLevel: 1 };

    const res = tick(state, 5, 6000);
    assert.equal(home.buildings.space_elevator, 1);
    assert.equal(home.buildings.volatile_harvester, 1);
    assert.equal(getDerivedRates(home).isBrownout, true);
    assert.equal(state.milestoneWon, true);
    assert.equal(state.solarStation.unlocked, true);
    assert.equal(res.completedBuildings.length, 2);
  });

  it('sanitizes hostile numeric fields in valid v2 saves', () => {
    const raw = createNewGame('AE-HOSTILE', 1000);
    const home = raw.planets[0];
    home.tier = Infinity;
    home.multipliers = { power: -5, ferrite: Infinity, silicates: NaN, volatiles: 999 };
    home.resources = { ferrite: Infinity, silicates: -10, volatiles: NaN };
    home.activeBuilds.solar = { progress: Infinity, duration: 10, targetLevel: 1.5 };
    home.activeBuilds.ferrite_miner = { progress: 1, duration: Infinity, targetLevel: 1 };
    raw.activePlanetId = 'missing-id';
    raw.milestoneWonAt = 'not-a-number';
    raw.stats = { totalFerrite: Infinity, totalSilicates: -1, totalVolatiles: NaN, manualClicks: 2.7, playTimeSeconds: Infinity };
    raw.createdAt = Infinity;
    raw.lastTickAt = -50;

    const clean = validateLoadedState(raw, 5000);
    assert.ok(clean);
    const cleanHome = getActivePlanet(clean);
    assert.equal(cleanHome.tier, 1);
    assert.deepEqual(cleanHome.multipliers, { power: 1, ferrite: 1, silicates: 1, volatiles: 10 });
    assert.deepEqual(cleanHome.resources, { ferrite: 0, silicates: 0, volatiles: 0 });
    assert.equal(cleanHome.activeBuilds.solar.targetLevel, 1);
    assert.equal(cleanHome.activeBuilds.solar.progress, 0);
    assert.equal(cleanHome.activeBuilds.ferrite_miner, undefined);
    assert.equal(clean.milestoneWonAt, null);
    assert.deepEqual(clean.stats, { totalFerrite: 0, totalSilicates: 0, totalVolatiles: 0, manualClicks: 2, playTimeSeconds: 0 });
    assert.equal(clean.createdAt, 5000);
    assert.equal(clean.lastTickAt, 5000);
  });

  it('accumulates sub-5s steps onto discrete 5s ticks and loses zero time over 24h', () => {
    const s = createNewGame('AE-ACC', 1000);
    const home = getActivePlanet(s);
    home.multipliers = { power: 1, ferrite: 1, silicates: 1, volatiles: 1 };
    home.buildings.solar = 1;
    home.buildings.ferrite_miner = 1;
    home.resources.ferrite = 0;

    tick(s, 2, 3000);
    assert.equal(home.resources.ferrite, 0);
    assert.equal(s.tickAccumulator, 2);
    tick(s, 2, 5000);
    assert.equal(home.resources.ferrite, 0);
    tick(s, 1, 6000);
    assert.equal(home.resources.ferrite, BUILDING_DEFS.ferrite_miner.baseOutput);
    assert.equal(s.tickAccumulator, 0);
    assert.equal(s.tickCount, 1);

    const day = createNewGame('AE-24H-EXACT', 1000);
    const dayHome = getActivePlanet(day);
    dayHome.multipliers = { power: 1, ferrite: 1, silicates: 1, volatiles: 1 };
    dayHome.buildings.storage_depot = 20;
    dayHome.resources.ferrite = 0;
    const expectedTicks = MAX_OFFLINE_SECONDS / TICK_INTERVAL_SECONDS;
    const res = tick(day, MAX_OFFLINE_SECONDS, 1000 + MAX_OFFLINE_SECONDS * 1000);
    assert.equal(day.stats.playTimeSeconds, MAX_OFFLINE_SECONDS);
    assert.equal(day.tickCount, expectedTicks);
    assert.equal(day.tickAccumulator, 0);
    assert.ok(Math.abs(res.gained.ferrite - expectedTicks * BASE_FERRITE_TRICKLE) < 1e-6);
  });

  it('detects future save versions without flagging current or invalid saves', () => {
    assert.equal(isFutureSaveVersion({ version: SAVE_VERSION + 1 }), true);
    assert.equal(isFutureSaveVersion({ version: SAVE_VERSION }), false);
    assert.equal(isFutureSaveVersion({ version: 1 }), false);
    assert.equal(isFutureSaveVersion({ version: Infinity }), false);
    assert.equal(isFutureSaveVersion(null), false);
  });
});

describe('AstralEngine — Dev Mode Checkpoints', () => {
  it('parses only registered positive integer checkpoint IDs safely', () => {
    assert.ok(DEV_CHECKPOINTS[1]);
    assert.ok(DEV_CHECKPOINTS[2]);
    assert.equal(parseCheckpointId('1'), 1);
    assert.equal(parseCheckpointId(' 2 '), 2);
    for (const invalid of [null, undefined, '', '0', '-1', '1.5', '999', '__proto__']) {
      assert.equal(parseCheckpointId(invalid), null);
    }
  });

  it('initializes Checkpoint 1 with Lv 3 extractors/storage, all tech unlocked, and Space Elevator immediately buildable', () => {
    const state = createCheckpointGame(1, 'AE-CHK-1', 5000);
    const home = getActivePlanet(state);
    assert.equal(home.buildings.ferrite_miner, 3);
    assert.equal(home.buildings.silicate_extractor, 3);
    assert.equal(home.buildings.volatile_harvester, 3);
    assert.equal(home.buildings.storage_depot, 3);
    assert.equal(home.buildings.space_elevator, 0);
    assert.equal(state.solarStation.unlocked, false);

    for (const techId of TIER_1_TECH_IDS) assert.equal(state.tech[techId], 1);
    assert.equal(state.tech.orbital_drop_pods, 0);
    assert.equal(state.tech.orbital_shipyard, 0);
    for (const bId of BUILDING_ORDER) assert.equal(isBuildingUnlocked(state, bId, false), true);
    assert.equal(canUpgradeBuilding(state, 'space_elevator', false), true);
    assert.equal(wouldUpgradeExceedPower(state, 'space_elevator'), false);
    assert.equal(home.buildings.solar, 4); // 1.2 power starter -> Lv 4
  });

  it('initializes Checkpoint 2 with Solar Station unlocked, capped surface vaults, and immediate uplift on tick', () => {
    const state = createCheckpointGame(2, 'AE-CHK-2', 5000);
    const home = getActivePlanet(state);
    const cap = getUnifiedStorageCap(3);
    assert.equal(state.milestoneWon, true);
    assert.equal(state.solarStation.unlocked, true);
    assert.equal(state.tech.orbital_drop_pods, 0);
    assert.equal(state.tech.orbital_shipyard, 0);
    assert.equal(home.buildings.space_elevator, 1);
    assert.equal(home.elevatorEnabled, true);
    assert.equal(home.resources.ferrite, cap);
    assert.equal(home.resources.silicates, cap);
    assert.equal(home.resources.volatiles, cap);
    assert.deepEqual(state.solarStation.resources, STARTER_ORBITAL_STOCKPILE);
    assert.equal(state.solarStation.ships.colony_ship, 1);

    const preview = computeSpaceElevatorUplift(state);
    assert.equal(preview.perPlanet[home.id].status, 'lifting');
    const ferBefore = state.solarStation.resources.ferrite;
    const res = tick(state, 5, 10_000);
    assert.ok(res.lifted.ferrite > 0);
    assert.ok(state.solarStation.resources.ferrite > ferBefore);
  });

  it('sizes Solar Array to the exact minimum integer level covering extractors plus Space Elevator', () => {
    const targetDemand =
      3 * BUILDING_DEFS.ferrite_miner.powerDrawPerLevel +
      3 * BUILDING_DEFS.silicate_extractor.powerDrawPerLevel +
      3 * BUILDING_DEFS.volatile_harvester.powerDrawPerLevel +
      BUILDING_DEFS.space_elevator.powerDrawPerLevel;
    const exactFourBoundary = (targetDemand - BASE_POWER_SUPPLY) / (getScaledBuildingUnits(4) * BUILDING_DEFS.solar.baseOutput);

    const zeroState = createNewGame('AE-SOLAR-ZERO', 1000);
    assert.equal(getRequiredSolarLevel(zeroState, BASE_POWER_SUPPLY), 0);

    for (const powerMult of [1.0, 1.18, 1.19, 1.5, 0.5, exactFourBoundary]) {
      const state = createNewGame('AE-SOLAR-MIN', 1000);
      getActivePlanet(state).multipliers.power = powerMult;
      assert.equal(applyCheckpoint(state, 1, 2000), true);
      assert.equal(wouldUpgradeExceedPower(state, 'space_elevator'), false);
      getActivePlanet(state).buildings.solar -= 1;
      assert.equal(wouldUpgradeExceedPower(state, 'space_elevator'), true);
    }
  });
});

describe('AstralEngine — Solar System & Galaxy Rolling', () => {
  it('generates deterministic galaxies isolated per (seed, systemIndex)', () => {
    const g1 = generateGalaxy('AE-GAL-2026', { systemCount: 1 });
    const g1Lower = generateGalaxy('ae-gal-2026', { systemCount: 1 });
    assert.deepEqual(g1, g1Lower);
    const g3 = generateGalaxy('AE-GAL-2026', { systemCount: 3 });
    assert.deepEqual(g3.systems[0], g1.systems[0]);
    assert.notDeepEqual(g3.systems[1].planets, g3.systems[2].planets);
    assert.notEqual(createSystemRng('AE-GAL-2026', 0)(), createSystemRng('AE-GAL-2026', 1)());
  });

  it('weights planet counts toward 5 across 4-7 planets with 7 as a rarer challenging roll', () => {
    const counts = { 4: 0, 5: 0, 6: 0, 7: 0 };
    const rollRng = createRng('AE-COUNT-WEIGHTS');
    const directCounts = { 4: 0, 5: 0, 6: 0, 7: 0 };
    for (let i = 0; i < 1000; i++) {
      const sys = generateSolarSystem(`AE-SYS-${i}`, 0, { isStarter: true });
      const n = sys.planets.length;
      assert.ok(n >= SYSTEM_MIN_PLANETS && n <= SYSTEM_MAX_PLANETS, `Unexpected planet count: ${n}`);
      counts[n]++;
      const direct = rollSystemPlanetCount(rollRng);
      assert.ok(direct >= SYSTEM_MIN_PLANETS && direct <= SYSTEM_MAX_PLANETS);
      directCounts[direct]++;
    }
    for (const n of [4, 5, 6, 7]) {
      assert.ok(counts[n] > 0, `Expected planet count ${n} to occur`);
      assert.ok(directCounts[n] > 0, `Expected rollSystemPlanetCount ${n} to occur`);
    }
    assert.ok(counts[5] > counts[4] && counts[5] > counts[6] && counts[5] > counts[7], `Expected 5 to be mode, got ${JSON.stringify(counts)}`);
    assert.ok(counts[7] < counts[5], `Expected 7 to be rarer than 5, got ${JSON.stringify(counts)}`);
    assert.ok(directCounts[5] > directCounts[4] && directCounts[5] > directCounts[6] && directCounts[5] > directCounts[7]);
  });

  it('balances non-starter systems to exact 5.25 per resource within scaled planet budgets and [0.40, 2.00] bounds', () => {
    const targetCents = Math.round(SYSTEM_TARGET_RESOURCE_TOTAL * 100);
    const avgPerPlanetByN = {};
    for (const n of [4, 5, 6, 7]) {
      const scale = SYSTEM_SWEET_SPOT_PLANETS / n;
      const bMin = Math.max(RESOURCE_KEYS.length * PLANET_MIN_RESOURCE_RATE, PLANET_BUDGET_MIN * scale);
      const bMax = Math.min(RESOURCE_KEYS.length * PLANET_MAX_RESOURCE_RATE, PLANET_BUDGET_MAX * scale);
      let planetSumTotal = 0;
      const sampleCount = 40;
      for (let i = 0; i < sampleCount; i++) {
        const sys = generateSolarSystem(`AE-BAL-${n}-${i}`, 1, { isStarter: false, planetCount: n });
        assert.equal(sys.planets.length, n);
        for (const res of RESOURCE_KEYS) {
          const sumCents = sys.planets.reduce((acc, p) => acc + Math.round(p.multipliers[res] * 100), 0);
          assert.equal(sumCents, targetCents, `Expected ${res} total ${targetCents} cents for N=${n}, got ${sumCents}`);
        }
        for (const p of sys.planets) {
          assert.ok(p.multipliers.power >= 0.5 && p.multipliers.power <= 2.0);
          let planetSum = 0;
          for (const res of RESOURCE_KEYS) {
            const val = p.multipliers[res];
            assert.ok(val >= PLANET_MIN_RESOURCE_RATE && val <= PLANET_MAX_RESOURCE_RATE, `Out-of-bounds ${res}=${val}`);
            assert.ok(Math.abs(val * 100 - Math.round(val * 100)) < 1e-9, `Expected 2-decimal precision for ${res}=${val}`);
            planetSum += val;
          }
          assert.ok(
            planetSum >= bMin - 0.02 && planetSum <= bMax + 0.02,
            `Expected planet budget in [${bMin.toFixed(2)}, ${bMax.toFixed(2)}] for N=${n}, got ${planetSum.toFixed(2)}`
          );
          planetSumTotal += planetSum;
        }
      }
      avgPerPlanetByN[n] = planetSumTotal / (sampleCount * n);
    }
    assert.ok(
      avgPerPlanetByN[4] > avgPerPlanetByN[5] &&
      avgPerPlanetByN[5] > avgPerPlanetByN[6] &&
      avgPerPlanetByN[6] > avgPerPlanetByN[7],
      `Expected decreasing per-planet averages across N=4..7, got ${JSON.stringify(avgPerPlanetByN)}`
    );

    const rng = createRng('AE-ROLL-DIST');
    for (let i = 0; i < 200; i++) {
      const m = rollPlanetMultipliers(rng, RESOURCE_KEYS);
      assert.ok(m.power >= 0.5 && m.power <= 2.0);
      const sum = RESOURCE_KEYS.reduce((a, k) => a + m[k], 0);
      for (const k of RESOURCE_KEYS) {
        assert.ok(m[k] >= PLANET_MIN_RESOURCE_RATE && m[k] <= PLANET_MAX_RESOURCE_RATE);
      }
      assert.ok(sum >= PLANET_BUDGET_MIN - 0.02 && sum <= PLANET_BUDGET_MAX + 0.02);
    }
  });

  it('overrides starter Orbit a to 1.20 post-roll without shifting Orbits b..N budgets', () => {
    for (const n of [4, 5, 6, 7]) {
      for (let i = 0; i < 15; i++) {
        const seed = `AE-STARTER-POST-${n}-${i}`;
        const starter = generateSolarSystem(seed, 0, { isStarter: true, planetCount: n });
        const nonStarter = generateSolarSystem(seed, 0, { isStarter: false, planetCount: n });
        for (const key of ['power', ...RESOURCE_KEYS]) {
          assert.equal(starter.planets[0].multipliers[key], STARTER_PLANET_MULTIPLIER);
        }
        assert.deepEqual(starter.planets.slice(1), nonStarter.planets.slice(1));
        for (const res of RESOURCE_KEYS) {
          const sum = starter.planets.reduce((acc, p) => acc + p.multipliers[res], 0);
          assert.ok(sum >= SYSTEM_MIN_RESOURCE_TOTAL - 1e-9 && sum >= 4.45 - 1e-9);
        }
      }
    }
  });

  it('handles degenerate explicit planetCount values (1, 2, 3) within resource bounds', () => {
    for (const n of [1, 2, 3]) {
      const sys = generateSolarSystem(`AE-DEGEN-${n}`, 1, { isStarter: false, planetCount: n });
      assert.equal(sys.planets.length, n);
      for (const p of sys.planets) {
        assert.ok(Number.isFinite(p.multipliers.power) && p.multipliers.power >= 0.5 && p.multipliers.power <= 2.0);
        for (const res of RESOURCE_KEYS) {
          const val = p.multipliers[res];
          assert.ok(Number.isFinite(val) && val >= PLANET_MIN_RESOURCE_RATE && val <= PLANET_MAX_RESOURCE_RATE);
        }
      }
    }
  });

  it('enforces the >= 4.00 system floor on both 6-planet starter and 7-planet non-starter systems', () => {
    const starter6 = Array.from({ length: 6 }, (_, i) => ({
      multipliers: { power: 1.2, ferrite: i === 0 ? 1.2 : 1.0, silicates: i === 0 ? 1.2 : 1.0, volatiles: i === 0 ? 1.2 : 0.5 }
    }));
    enforceSystemResourceMinimums(starter6, RESOURCE_KEYS, 4.0);
    assert.equal(starter6[0].multipliers.volatiles, 1.5);

    const outer7 = Array.from({ length: 7 }, (_, i) => ({
      multipliers: { power: 1.0, ferrite: 1.0, silicates: i === 2 ? 0.62 : 0.5, volatiles: 1.0 }
    }));
    enforceSystemResourceMinimums(outer7, RESOURCE_KEYS, 4.0);
    assert.equal(outer7[2].multipliers.silicates, 1.0);
  });
});

describe('AstralEngine — 1s UI Tick vs 5s Economy Cadence', () => {
  it('advances active build progress every 1s while updating resources only on the 5s boundary', () => {
    const start = 10_000;
    const state = createNewGame('AE-UI-1S', start);
    const home = getActivePlanet(state);
    home.buildings.solar = 1;
    home.buildings.ferrite_miner = 1;
    home.resources.ferrite = getBuildingCost(home, 'solar').ferrite;
    assert.equal(startBuildingUpgrade(state, 'solar', start), true);

    const ferriteBefore = home.resources.ferrite;
    const expectedGain = getDerivedRates(home).ratesPerTick.ferrite;
    for (let s = 1; s <= 4; s++) {
      tick(state, 1, start + s * 1000);
      assert.equal(home.activeBuilds.solar.progress, s);
      assert.equal(state.stats.playTimeSeconds, s);
      assert.equal(state.tickCount, 0);
      assert.equal(home.resources.ferrite, ferriteBefore);
    }

    tick(state, 1, start + 5000);
    assert.equal(home.activeBuilds.solar.progress, 5);
    assert.equal(state.tickCount, 1);
    assert.ok(Math.abs(home.resources.ferrite - (ferriteBefore + expectedGain)) < 1e-9);
  });
});

describe('AstralEngine — Orbital Fleet & Planet Colonization', () => {
  it('lists docked ships individually only after Solar Station unlocks', () => {
    const state = createNewGame('AE-FLEET-01', 1000);
    assert.deepEqual(getOrbitalFleetList(state), []);

    unlockSolarStation(state);
    const fleet1 = getOrbitalFleetList(state);
    assert.equal(fleet1.length, 1);
    assert.equal(fleet1[0].name, 'Colony Ship #1');
    assert.equal(fleet1[0].status, 'Docked');

    state.solarStation.ships.colony_ship = 3;
    const fleet3 = getOrbitalFleetList(state);
    assert.equal(fleet3.length, 3);
    assert.deepEqual(fleet3.map((s) => s.name), ['Colony Ship #1', 'Colony Ship #2', 'Colony Ship #3']);
    assert.equal(new Set(fleet3.map((s) => s.uid)).size, 3);
  });

  it('rejects colonization when locked, out of ships, unknown, or already colonized', () => {
    const state = createNewGame('AE-COL-GUARD', 1000);
    const systemPlanets = getSystemPlanets(state, 0);
    const orbitB = systemPlanets[1];

    assert.equal(canColonizePlanet(state, orbitB.id), false);
    assert.equal(colonizePlanet(state, orbitB.id, 2000), null);

    unlockSolarStation(state);
    assert.equal(canColonizePlanet(state, systemPlanets[0].id), false);
    assert.equal(canColonizePlanet(state, 'sys-9-z'), false);
    assert.equal(canColonizePlanet(state, orbitB.id), true);

    state.solarStation.ships.colony_ship = 0;
    assert.equal(canColonizePlanet(state, orbitB.id), false);
    assert.equal(colonizePlanet(state, orbitB.id, 2000), null);
  });

  it('colonizes any chosen uncolonized orbit, preserves Homeworld ordering, and round-trips v2 save', () => {
    const start = 5000;
    const state = createCheckpointGame(2, 'AE-COL-PICK', start);
    const systemPlanets = getSystemPlanets(state, 0);
    const home = state.planets[0];
    const orbitD = systemPlanets[3];
    const orbitB = systemPlanets[1];

    const initialUncolonized = getUncolonizedPlanets(state, 0).length;
    assert.equal(initialUncolonized, systemPlanets.length - 1);

    // Colonize Orbit d first using the free docked Colony Ship
    const colonyD = colonizePlanet(state, orbitD.id, start + 1000);
    assert.ok(colonyD);
    assert.equal(colonyD.id, orbitD.id);
    assert.equal(colonyD.resources.ferrite, COLONY_STARTER_FERRITE);
    assert.equal(state.solarStation.ships.colony_ship, 0);
    assert.equal(state.activePlanetId, orbitD.id);
    assert.equal(state.planets[0].id, home.id);
    assert.equal(getUncolonizedPlanets(state, 0).length, initialUncolonized - 1);

    // Colonize Orbit b with a second ship and verify orbit sorting keeps [a, b, d]
    state.solarStation.ships.colony_ship = 1;
    const colonyB = colonizePlanet(state, orbitB.id, start + 2000);
    assert.ok(colonyB);
    assert.deepEqual(state.planets.map((p) => p.orbit), ['a', 'b', 'd']);
    assert.equal(state.planets[0].id, home.id);
    assert.equal(state.solarStation.ships.colony_ship, 0);

    // Verify independent multi-planet economy tick (new colonies earn Lander +1.0 Fer/5s trickle)
    const ferDBefore = colonyD.resources.ferrite;
    const ferBBefore = colonyB.resources.ferrite;
    tick(state, 5, start + 7000);
    assert.equal(colonyD.resources.ferrite, ferDBefore + BASE_FERRITE_TRICKLE);
    assert.equal(colonyB.resources.ferrite, ferBBefore + BASE_FERRITE_TRICKLE);

    // Verify strict v2 save round-trip
    const parsed = JSON.parse(JSON.stringify(state));
    const validated = validateLoadedState(parsed, start + 8000);
    assert.ok(validated);
    assert.deepEqual(validated.planets.map((p) => p.id), [home.id, orbitB.id, orbitD.id]);
    assert.equal(validated.activePlanetId, orbitB.id);
    assert.equal(validated.solarStation.ships.colony_ship, 0);
  });
});

describe('AstralEngine — Overdrive', () => {
  const approxEqual = (actual, expected, eps = 1e-9, msg) => {
    assert.ok(Math.abs(actual - expected) <= eps, msg || `Expected ${actual} to be within ${eps} of ${expected}`);
  };

  it('allows Overdrive only on built resource extractors and leaves power demand unchanged', () => {
    const state = createNewGame('AE-OD-ELIGIBLE', 1000);
    const home = getActivePlanet(state);

    // Rejects non-extractors and Lv 0 extractors
    home.buildings.solar = 2;
    home.buildings.storage_depot = 1;
    home.buildings.space_elevator = 1;
    assert.equal(isOverdriveBuilding('solar'), false);
    assert.equal(isOverdriveBuilding('storage_depot'), false);
    assert.equal(isOverdriveBuilding('space_elevator'), false);
    assert.equal(setOverdriveTarget(state, home.id, 'solar'), false);
    assert.equal(setOverdriveTarget(state, home.id, 'storage_depot'), false);
    assert.equal(setOverdriveTarget(state, home.id, 'space_elevator'), false);
    assert.equal(setOverdriveTarget(state, home.id, 'ferrite_miner'), false);
    assert.equal(state.overdriveTarget, null);

    // Accepts Lv >= 1 extractors and does not multiply emergency trickle at Lv 0
    const baseTrickle = getDerivedRates(home).ratesPerTick.ferrite;
    assert.equal(baseTrickle, BASE_FERRITE_TRICKLE);
    home.overdrive.ferrite_miner = 0.5;
    assert.equal(getBuildingOverdrive(home, 'ferrite_miner'), 0);
    assert.equal(getDerivedRates(home).ratesPerTick.ferrite, BASE_FERRITE_TRICKLE);

    home.buildings.solar = 3;
    home.buildings.ferrite_miner = 2;
    home.buildings.silicate_extractor = 1;
    home.buildings.volatile_harvester = 1;
    home.overdrive.ferrite_miner = 0;

    assert.equal(setOverdriveTarget(state, home.id, 'ferrite_miner'), true);
    assert.equal(setOverdriveTarget(state, home.id, 'silicate_extractor'), true);
    assert.equal(setOverdriveTarget(state, home.id, 'volatile_harvester'), true);

    const beforeRates = getDerivedRates(home);
    home.overdrive.ferrite_miner = OVERDRIVE_MAX;
    home.overdrive.silicate_extractor = OVERDRIVE_MAX;
    home.overdrive.volatile_harvester = OVERDRIVE_MAX;
    const afterRates = getDerivedRates(home);

    assert.equal(afterRates.powerDemand, beforeRates.powerDemand);
    assert.equal(afterRates.powerSupply, beforeRates.powerSupply);
    assert.equal(afterRates.gridEfficiency, beforeRates.gridEfficiency);
    assert.equal(afterRates.isBrownout, beforeRates.isBrownout);
  });

  it('ramps Overdrive at +1%/s up to +50%, multiplies production ticks, and feeds Space Elevator uplift', () => {
    const state = createCheckpointGame(2, 'AE-OD-BOOST', 1000);
    const home = getActivePlanet(state);
    // Size Space Elevator above extractor rate so wantLift is not capped by liftCap
    home.buildings.space_elevator = 10;
    const totalDemand =
      home.buildings.ferrite_miner * BUILDING_DEFS.ferrite_miner.powerDrawPerLevel +
      home.buildings.silicate_extractor * BUILDING_DEFS.silicate_extractor.powerDrawPerLevel +
      home.buildings.volatile_harvester * BUILDING_DEFS.volatile_harvester.powerDrawPerLevel +
      home.buildings.space_elevator * BUILDING_DEFS.space_elevator.powerDrawPerLevel;
    home.buildings.solar = getRequiredSolarLevel(home, totalDemand);

    const baseline = getDerivedRates(home);
    const upkeepFerrite = getElevatorUpkeepPerTick(home.buildings.space_elevator).ferrite;
    const baseUplift = computeSpaceElevatorUplift(state).perPlanet[home.id].wantLift.ferrite;
    approxEqual(baseUplift, baseline.ratesPerTick.ferrite - upkeepFerrite);

    assert.equal(setOverdriveTarget(state, home.id, 'ferrite_miner'), true);
    tick(state, 20, 21000);
    approxEqual(getBuildingOverdrive(home, 'ferrite_miner'), 0.2);

    tick(state, 100, 121000);
    approxEqual(getBuildingOverdrive(home, 'ferrite_miner'), OVERDRIVE_MAX);

    const boosted = getDerivedRates(home);
    const expectedBoostedFerrite = getExtractorOutputPerTick('ferrite_miner', home.buildings.ferrite_miner, home.multipliers.ferrite, {
      overdrive: OVERDRIVE_MAX
    });
    assert.equal(boosted.ratesPerTick.ferrite, expectedBoostedFerrite);
    approxEqual(boosted.ratesPerTick.silicates, baseline.ratesPerTick.silicates);

    const boostedUplift = computeSpaceElevatorUplift(state).perPlanet[home.id].wantLift.ferrite;
    assert.ok(boostedUplift > baseUplift, 'Expected higher Space Elevator lift demand during Ferrite Overdrive');
    approxEqual(boostedUplift, boosted.ratesPerTick.ferrite - upkeepFerrite);

    // Verify actual 5s tick production matches boosted rate (minus active elevator upkeep) when below cap
    home.resources.ferrite = 0;
    const res = tick(state, 5, 126000);
    approxEqual(res.gained.ferrite, expectedBoostedFerrite - upkeepFerrite, 1e-6);
  });

  it('decays globally across planets at linear (2n-1)%/s with step-size invariance across zero crossings', () => {
    assert.equal(getOverdriveDecayRate(0), 0);
    approxEqual(getOverdriveDecayRate(1), 0.01);
    approxEqual(getOverdriveDecayRate(2), 0.03);
    approxEqual(getOverdriveDecayRate(3), 0.05);
    approxEqual(getOverdriveDecayRate(4), 0.07);
    assert.equal(OVERDRIVE_DECAY_STEP, 0.02);

    // 1) Single active unhovered decays at 1%/s
    const s1 = createCheckpointGame(1, 'AE-OD-DECAY1', 1000);
    const h1 = getActivePlanet(s1);
    h1.overdrive.ferrite_miner = 0.2;
    assert.equal(getActiveOverdriveCount(s1), 1);
    assert.equal(getOverdriveDecayRate(1), 0.01);
    tick(s1, 5, 6000);
    approxEqual(getBuildingOverdrive(h1, 'ferrite_miner'), 0.15);

    // 2) Hovering B while A is at 0.21 decays A at 3%/s and matches 15x1s ticks exactly
    const bulk = createCheckpointGame(1, 'AE-OD-INVARIANCE', 1000);
    const stepped = createCheckpointGame(1, 'AE-OD-INVARIANCE', 1000);
    for (const s of [bulk, stepped]) {
      const p = getActivePlanet(s);
      p.overdrive.ferrite_miner = 0.21;
      assert.equal(setOverdriveTarget(s, p.id, 'silicate_extractor'), true);
      assert.equal(getActiveOverdriveCount(s), 2);
      assert.equal(getOverdriveDecayRate(2), 0.03);
    }

    tick(bulk, 15, 16000);
    for (let i = 1; i <= 15; i++) {
      tick(stepped, 1, 1000 + i * 1000);
    }

    approxEqual(getBuildingOverdrive(getActivePlanet(bulk), 'ferrite_miner'), 0);
    approxEqual(getBuildingOverdrive(getActivePlanet(bulk), 'silicate_extractor'), 0.15);
    approxEqual(
      getBuildingOverdrive(getActivePlanet(bulk), 'ferrite_miner'),
      getBuildingOverdrive(getActivePlanet(stepped), 'ferrite_miner')
    );
    approxEqual(
      getBuildingOverdrive(getActivePlanet(bulk), 'silicate_extractor'),
      getBuildingOverdrive(getActivePlanet(stepped), 'silicate_extractor')
    );

    // 3) 3 active buildings across 2 colonized planets decay at 5%/s -> 3%/s -> 1%/s
    const multi = createCheckpointGame(2, 'AE-OD-MULTI', 1000);
    const home = multi.planets[0];
    const targetDef = getUncolonizedPlanets(multi, 0)[0];
    const colony = colonizePlanet(multi, targetDef.id, 1000);
    assert.ok(colony);
    colony.buildings.ferrite_miner = 1;
    colony.buildings.solar = 1;

    home.overdrive.ferrite_miner = 0.10;
    home.overdrive.silicate_extractor = 0.16;
    colony.overdrive.ferrite_miner = 0.25;
    assert.equal(getActiveOverdriveCount(multi), 3);
    assert.equal(getOverdriveDecayRate(3), 0.05);

    // First 2s at 5%/s: home.ferrite -> 0, home.silicate -> 0.06, colony.ferrite -> 0.15
    // Next 2s at 3%/s: home.silicate -> 0, colony.ferrite -> 0.09
    // Final 3s at 1%/s: colony.ferrite -> 0.06
    tick(multi, 7, 8000);
    approxEqual(getBuildingOverdrive(home, 'ferrite_miner'), 0);
    approxEqual(getBuildingOverdrive(home, 'silicate_extractor'), 0);
    approxEqual(getBuildingOverdrive(colony, 'ferrite_miner'), 0.06);
  });

  it('disables and resets Overdrive during brownout without affecting healthy planets', () => {
    const state = createCheckpointGame(2, 'AE-OD-BROWNOUT', 1000);
    const home = state.planets[0];
    const targetDef = getUncolonizedPlanets(state, 0)[0];
    const colony = colonizePlanet(state, targetDef.id, 1000);
    assert.ok(colony);
    colony.buildings.solar = 2;
    colony.buildings.ferrite_miner = 1;

    // Healthy homeworld can use Overdrive normally
    assert.equal(isPlanetBrownout(home), false);
    home.overdrive.ferrite_miner = 0.2;
    assert.equal(setOverdriveTarget(state, home.id, 'ferrite_miner'), true);
    assert.equal(getActiveOverdriveCount(state), 1);

    // Completing a Space Elevator upgrade that causes brownout resets home Overdrive
    // while leaving colony Overdrive intact and unaffected in global count
    colony.overdrive.ferrite_miner = 0.15;
    assert.equal(getActiveOverdriveCount(state), 2);
    home.activeBuilds.space_elevator = { progress: 4, duration: 5, targetLevel: 3 };
    tick(state, 2, 3000);
    assert.equal(isPlanetBrownout(home), true);
    assert.equal(state.overdriveTarget, null);
    assert.equal(getBuildingOverdrive(home, 'ferrite_miner'), 0);
    assert.equal(home.overdrive.ferrite_miner, 0);
    assert.equal(setOverdriveTarget(state, home.id, 'ferrite_miner'), false);
    assert.equal(getActiveOverdriveCount(state), 1);
    assert.ok(getBuildingOverdrive(colony, 'ferrite_miner') > 0);

    // Turning Space Elevator OFF resolves brownout so Overdrive works on home again
    setSpaceElevatorEnabled(state, false, home.id, 4000);
    assert.equal(isPlanetBrownout(home), false);
    assert.equal(setOverdriveTarget(state, home.id, 'ferrite_miner'), true);
    tick(state, 5, 9000);
    approxEqual(getBuildingOverdrive(home, 'ferrite_miner'), 0.05);

    // Turning Space Elevator back ON into brownout resets home Overdrive immediately
    setSpaceElevatorEnabled(state, true, home.id, 10000);
    assert.equal(isPlanetBrownout(home), true);
    assert.equal(state.overdriveTarget, null);
    assert.equal(getBuildingOverdrive(home, 'ferrite_miner'), 0);
    assert.equal(home.overdrive.ferrite_miner, 0);

    // Raw brownout planet also cannot gain overdrive via tick() or affect healthy planet count
    colony.overdrive.ferrite_miner = 0.2;
    home.overdrive.ferrite_miner = 0.3;
    assert.equal(getBuildingOverdrive(home, 'ferrite_miner'), 0);
    assert.equal(getActiveOverdriveCount(state), 1);
    tick(state, 3, 13000);
    assert.equal(home.overdrive.ferrite_miner, 0);
    approxEqual(getBuildingOverdrive(colony, 'ferrite_miner'), 0.17);
  });

  it('excludes Overdrive from serialized saves, ignores saved Overdrive on load, and zeroes it offline', () => {
    const start = 1_000_000;
    const state = createCheckpointGame(2, 'AE-OD-PERSIST', start);
    const home = getActivePlanet(state);
    home.resources.ferrite = 0;
    home.overdrive.ferrite_miner = 0.4;
    setOverdriveTarget(state, home.id, 'ferrite_miner');

    const serialized = serializeState(state);
    assert.equal(serialized.includes('overdrive'), false);
    assert.equal(serialized.includes('overdriveTarget'), false);

    // Even if raw save JSON is tampered with non-zero overdrive values, load resets them
    const raw = JSON.parse(serialized);
    raw.overdriveTarget = { planetId: home.id, buildingId: 'ferrite_miner' };
    raw.planets[0].overdrive = { ferrite_miner: 0.5, silicate_extractor: 0.5, volatile_harvester: 0.5 };
    const loaded = validateLoadedState(raw, start + 1000);
    assert.ok(loaded);
    assert.equal(loaded.overdriveTarget, null);
    assert.equal(getActiveOverdriveCount(loaded), 0);
    assert.equal(getBuildingOverdrive(getActivePlanet(loaded), 'ferrite_miner'), 0);

    // Short (< 5s) offline call still zeroes Overdrive immediately
    const shortOffline = createCheckpointGame(2, 'AE-OD-OFF-SHORT', start);
    const sh = getActivePlanet(shortOffline);
    sh.overdrive.ferrite_miner = 0.3;
    setOverdriveTarget(shortOffline, sh.id, 'ferrite_miner');
    simulateOfflineProgress(shortOffline, start + 2000);
    assert.equal(shortOffline.overdriveTarget, null);
    assert.equal(getBuildingOverdrive(sh, 'ferrite_miner'), 0);

    // Longer offline simulation grants zero Overdrive bonus
    const normalRatesFerrite = getExtractorOutputPerTick('ferrite_miner', home.buildings.ferrite_miner, home.multipliers.ferrite);
    const upkeepFerrite = getElevatorUpkeepPerTick(home.buildings.space_elevator).ferrite;
    const longReport = simulateOfflineProgress(state, start + 10000);
    assert.equal(state.overdriveTarget, null);
    assert.equal(getBuildingOverdrive(home, 'ferrite_miner'), 0);
    approxEqual(longReport.gained.ferrite, (normalRatesFerrite - upkeepFerrite) * 2, 1e-6);
  });
});

describe('AstralEngine — Orbital Drop Pods', () => {
  const approxEqual = (actual, expected, eps = 1e-6, msg) => {
    assert.ok(Math.abs(actual - expected) <= eps, msg || `Expected ${actual} to be within ${eps} of ${expected}`);
  };

  it('unlocks Orbital Drop Pods tech after colonizing a 2nd planet and checks station power warnings', () => {
    const start = 1000;
    const state = createCheckpointGame(2, 'AE-DP-UNLOCK', start);
    const orbitB = getSystemPlanets(state, 0)[1];

    // Locked with only 1 colonized planet
    assert.equal(isTechPrereqMet(state, 'orbital_drop_pods', false), false);
    assert.equal(canResearchTech(state, 'orbital_drop_pods', false), false);
    assert.equal(isStationBuildingUnlocked(state, 'orbital_drop_pods', false), false);
    assert.equal(isStationBuildingUnlocked(state, 'orbital_drop_pods', true), true);
    assert.equal(canUpgradeStationBuilding(state, 'orbital_drop_pods', false), false);

    // Colonizing 2nd planet unlocks tech node
    assert.ok(colonizePlanet(state, orbitB.id, start + 500));
    assert.equal(state.planets.length, 2);
    assert.equal(isTechPrereqMet(state, 'orbital_drop_pods', false), true);
    assert.equal(canResearchTech(state, 'orbital_drop_pods', false), true);
    assert.equal(isStationBuildingUnlocked(state, 'orbital_drop_pods', false), false);

    // Completing research unlocks Station building (but not yet built)
    assert.equal(startTechResearch(state, 'orbital_drop_pods', start + 500), true);
    const techDur = getTechDuration(state, 'orbital_drop_pods');
    const res = tick(state, techDur, start + 500 + techDur * 1000);
    assert.ok(res.completedTechs.some((t) => t.id === 'orbital_drop_pods'));
    assert.equal(state.tech.orbital_drop_pods, 1);
    assert.equal(isStationBuildingUnlocked(state, 'orbital_drop_pods', false), true);

    // Power warning: baseline Station supply is 10 MW, Lv 1 Drop Pods draws 15 MW
    assert.equal(wouldStationUpgradeExceedPower(state, 'orbital_drop_pods'), true);
    state.solarStation.buildings.solar_satellites = 1; // 35 MW supply
    assert.equal(wouldStationUpgradeExceedPower(state, 'orbital_drop_pods'), false);

    // Upgrading while Lv 1 is active draws 15 + 15 = 30 <= 35 MW (OK), Lv 3 would hit 45 > 35 MW
    state.solarStation.buildings.orbital_drop_pods = 1;
    assert.equal(wouldStationUpgradeExceedPower(state, 'orbital_drop_pods'), false);
    state.solarStation.buildings.orbital_drop_pods = 2;
    assert.equal(wouldStationUpgradeExceedPower(state, 'orbital_drop_pods'), true);

    // Pausing sheds power so warning clears
    setDropPodsEnabled(state, false);
    assert.equal(wouldStationUpgradeExceedPower(state, 'orbital_drop_pods'), false);
    setDropPodsEnabled(state, true);
    assert.equal(wouldStationUpgradeExceedPower(state, 'orbital_drop_pods'), true);

    // Pending build draw counts toward other upgrades
    state.solarStation.buildings.orbital_drop_pods = 0;
    state.solarStation.activeBuilds.orbital_drop_pods = { progress: 0, duration: 120, targetLevel: 1 };
    assert.equal(wouldStationUpgradeExceedPower(state, 'solar_satellites'), false);
  });

  it('uses Option A alignment: smooth charge clamped at 30s, firing strictly on 5s boundary and step-size invariant', () => {
    const start = 10_000;
    const state = createCheckpointGame(3, 'AE-DP-ALIGN', start);
    const orbitB = state.planets[1];
    const home = state.planets[0];
    // Pause home elevator so orbital stock stays deterministic across checks
    setSpaceElevatorEnabled(state, false, home.id, start);
    orbitB.resources = { ferrite: 0, silicates: 0, volatiles: 0 };
    orbitB.buildings.storage_depot = 2; // cap 30,600 so Orbit b absorbs full Lv 1 budget
    state.solarStation.resources = { ferrite: 5000, silicates: 5000, volatiles: 5000 };

    // Mid-tick pause after 2s creates an off-phase remainder
    tick(state, 2, start + 2000);
    assert.equal(state.solarStation.dropProgressSeconds, 2);
    assert.equal(state.tickAccumulator, 2);
    setDropPodsEnabled(state, false);
    tick(state, 1, start + 3000); // global tick advances to 3s, drop stays frozen at 2s
    assert.equal(state.solarStation.dropProgressSeconds, 2);
    assert.equal(state.tickAccumulator, 3);
    setDropPodsEnabled(state, true);

    // Charging 28s reaches 30s at tickAccumulator=1s (NOT on a 5s tick!) -> holds at Ready
    tick(state, 28, start + 31_000);
    assert.equal(state.solarStation.dropProgressSeconds, DROP_CYCLE_SECONDS);
    assert.equal(state.tickAccumulator, 1);
    assert.equal(getOrbitalDerivedRates(state).dropStatus, 'ready');
    assert.equal(orbitB.resources.ferrite, BASE_FERRITE_TRICKLE * 6); // 6 ticks of lander trickle, NO drop yet
    assert.equal(orbitB.resources.silicates, 0);

    // Advancing 3s (still before 5s boundary) keeps it clamped at 30s
    tick(state, 3, start + 34_000);
    assert.equal(state.solarStation.dropProgressSeconds, DROP_CYCLE_SECONDS);
    assert.equal(orbitB.resources.ferrite, BASE_FERRITE_TRICKLE * 6);
    assert.equal(orbitB.resources.silicates, 0);

    // Crossing the 5s boundary executes the drop and resets dropProgressSeconds to 0
    const fireRes = tick(state, 1, start + 35_000);
    assert.equal(fireRes.dropCycles, 1);
    assert.equal(state.solarStation.dropProgressSeconds, 0);
    assert.equal(state.tickAccumulator, 0);
    const budget = getDropPodBudget(1); // 357
    assert.equal(budget, 357);
    assert.equal(getDropPodBudget(2), 803);
    assert.equal(getDropPodBudget(3), 1428);
    approxEqual(fireRes.droppedGross.ferrite + fireRes.droppedGross.silicates + fireRes.droppedGross.volatiles, budget, 1e-6);
    approxEqual(fireRes.dropped.ferrite, (budget / 3) * DROP_DELIVERY_RATIO, 1e-6);
    approxEqual(orbitB.resources.ferrite, BASE_FERRITE_TRICKLE * 7 + fireRes.dropped.ferrite, 1e-6);
    approxEqual(orbitB.resources.silicates, fireRes.dropped.silicates, 1e-6);

    // Step-size invariance: tick(3600) === 3600 x tick(1) from both aligned and off-phase starts
    for (const initialDrop of [0, 7]) {
      const bulk = createCheckpointGame(3, 'AE-DP-INV', start);
      const step = createCheckpointGame(3, 'AE-DP-INV', start);
      for (const s of [bulk, step]) {
        s.planets[0].buildings.storage_depot = 10;
        s.planets[1].buildings.storage_depot = 10;
        s.planets[0].resources = { ferrite: 0, silicates: 0, volatiles: 0 };
        s.planets[1].resources = { ferrite: 0, silicates: 0, volatiles: 0 };
        s.solarStation.buildings.orbital_storage = 5;
        s.solarStation.resources = { ferrite: 200_000, silicates: 200_000, volatiles: 200_000 };
        s.solarStation.dropProgressSeconds = initialDrop;
        s.tickAccumulator = initialDrop === 0 ? 0 : 2;
      }

      const bulkRes = tick(bulk, 3600, start + 3_600_000);
      let stepCycles = 0;
      for (let i = 1; i <= 3600; i++) {
        stepCycles += tick(step, 1, start + i * 1000).dropCycles;
      }

      assert.equal(bulkRes.dropCycles, stepCycles);
      assert.equal(bulk.solarStation.dropProgressSeconds, step.solarStation.dropProgressSeconds);
      for (const k of RESOURCE_KEYS) {
        approxEqual(bulk.solarStation.resources[k], step.solarStation.resources[k], 1e-5);
        approxEqual(bulk.planets[0].resources[k], step.planets[0].resources[k], 1e-5);
        approxEqual(bulk.planets[1].resources[k], step.planets[1].resources[k], 1e-5);
      }
    }
  });

  it('sheds 15 MW/Lv when paused, freezes on Station brownout, and recovers mid-tick on satellite completion', () => {
    const start = 1000;
    const state = createCheckpointGame(3, 'AE-DP-PWR', start);
    const orbitB = state.planets[1];
    orbitB.resources = { ferrite: 0, silicates: 0, volatiles: 0 };

    // Active Lv 1 draws 15 MW out of 35 MW
    assert.equal(getStationPowerState(state).powerDemand, 15);
    assert.equal(getStationPowerState(state).isBrownout, false);

    // Pausing sheds power to 0 MW and freezes progress even when sitting at 30s
    state.solarStation.dropProgressSeconds = 30;
    setDropPodsEnabled(state, false);
    assert.equal(getStationPowerState(state).powerDemand, 0);
    assert.equal(getOrbitalDerivedRates(state).dropPowerDraw, 0);
    assert.equal(getOrbitalDerivedRates(state).dropStatus, 'paused');
    const pausedRes = tick(state, 10, start + 10_000);
    assert.equal(pausedRes.dropCycles, 0);
    assert.equal(state.solarStation.dropProgressSeconds, 30);

    // Re-enable at higher level without enough satellites -> brownout freezes bar without firing
    state.solarStation.buildings.orbital_drop_pods = 3; // 45 MW > 35 MW
    state.solarStation.dropProgressSeconds = 12;
    setDropPodsEnabled(state, true);
    assert.equal(getStationPowerState(state).isBrownout, true);
    assert.equal(getOrbitalDerivedRates(state).dropStatus, 'brownout');
    assert.equal(isDropPodsActiveAndPowered(state), false);
    const brownRes = tick(state, 20, start + 30_000);
    assert.equal(brownRes.dropCycles, 0);
    assert.equal(state.solarStation.dropProgressSeconds, 12);

    // Completing Solar Satellites Lv 2 mid-tick (+25 MW -> 60 MW >= 45 MW) immediately resumes charging
    state.solarStation.activeBuilds.solar_satellites = { progress: 58, duration: 60, targetLevel: 2 };
    tick(state, 5, start + 35_000); // 2s brownout, then 3s powered charging
    assert.equal(state.solarStation.buildings.solar_satellites, 2);
    assert.equal(getStationPowerState(state).isBrownout, false);
    approxEqual(state.solarStation.dropProgressSeconds, 15, 1e-6);
  });

  it('cascades top-down across dropPriorityOrder with per-planet water-filling, filters, 5% loss, and zero-target reset', () => {
    const start = 1000;
    const state = createCheckpointGame(3, 'AE-DP-PRIO', start);
    const sysPlanets = getSystemPlanets(state, 0);
    state.solarStation.ships.colony_ship = 1;
    const pC = colonizePlanet(state, sysPlanets[2].id, start);
    const pA = state.planets[0];
    const pB = state.planets[1];

    // Disable elevators & extractors so surface stocks isolate Drop Pods math
    for (const p of [pA, pB, pC]) {
      setSpaceElevatorEnabled(state, false, p.id, start);
      p.buildings.ferrite_miner = 0;
      p.buildings.silicate_extractor = 0;
      p.buildings.volatile_harvester = 0;
      p.buildings.storage_depot = 0; // cap 3,400
      p.resources = { ferrite: 0, silicates: 0, volatiles: 0 };
    }
    pA.resources = { ferrite: 3400, silicates: 3400, volatiles: 3400 }; // full -> skipped

    // Reorder drop priority to [pC, pB, pA] via both up & down moves without changing state.planets orbit sort
    assert.equal(moveDropPriorityPlanet(state, pC.id, 0), true); // [pC, pA, pB]
    assert.equal(moveDropPriorityPlanet(state, pA.id, 2), true); // [pC, pB, pA]
    assert.deepEqual(state.solarStation.dropPriorityOrder, [pC.id, pB.id, pA.id]);
    assert.deepEqual(state.planets.map((p) => p.orbit), ['a', 'b', 'c']);

    // pC opts in only to Fer & Sil; Fer has 57 free headroom (gross cap 60), Sil has 228 free headroom (gross cap 240)
    setPlanetDropReceiveFilter(state, pC.id, 'volatiles', false);
    pC.resources = { ferrite: 3400 - 57, silicates: 3400 - 228, volatiles: 0 };
    state.solarStation.resources = { ferrite: 3000, silicates: 3000, volatiles: 3000 };

    const totalFerBefore = state.stats.totalFerrite;
    const totalSilBefore = state.stats.totalSilicates;
    const totalVolBefore = state.stats.totalVolatiles;

    // Check pure read-only plan at exact 57 Fer / 228 Sil headroom on pC:
    // Budget Lv 1 = 357 gross.
    // pC: Fer capped at 60 gross (57 net), Sil capped at 240 gross (228 net) -> leftover 57 gross cascades to pB!
    // pB: all 3 resources eligible with 3,400 free headroom -> gets 19 gross each (18.05 net each).
    const plan = computeOrbitalDropPlan(state);
    approxEqual(plan.perPlanet[pC.id].gross.ferrite, 60, 1e-6);
    approxEqual(plan.perPlanet[pC.id].net.ferrite, 57, 1e-6);
    approxEqual(plan.perPlanet[pC.id].gross.silicates, 240, 1e-6);
    approxEqual(plan.perPlanet[pC.id].net.silicates, 228, 1e-6);
    assert.equal(plan.perPlanet[pC.id].gross.volatiles, 0);
    for (const key of RESOURCE_KEYS) {
      approxEqual(plan.perPlanet[pB.id].gross[key], 19, 1e-6);
      approxEqual(plan.perPlanet[pB.id].net[key], 18.05, 1e-6);
    }

    // Offset pC ferrite by 1 tick of lander trickle so Phase 4 sees exact 57 headroom after Phase 2 production
    pC.resources.ferrite = 3400 - 57 - BASE_FERRITE_TRICKLE;
    state.solarStation.dropProgressSeconds = DROP_CYCLE_SECONDS - TICK_INTERVAL_SECONDS;
    const res = tick(state, TICK_INTERVAL_SECONDS, start + TICK_INTERVAL_SECONDS * 1000);
    assert.equal(res.dropCycles, 1);
    approxEqual(pC.resources.ferrite, 3400, 1e-6);
    approxEqual(pC.resources.silicates, 3400, 1e-6);
    assert.equal(pC.resources.volatiles, 0);
    approxEqual(pB.resources.ferrite, 18.05 + BASE_FERRITE_TRICKLE, 1e-6);
    approxEqual(pB.resources.silicates, 18.05, 1e-6);
    approxEqual(pB.resources.volatiles, 18.05, 1e-6);
    approxEqual(state.solarStation.resources.ferrite, 3000 - 79, 1e-6);
    approxEqual(state.solarStation.resources.silicates, 3000 - 259, 1e-6);
    approxEqual(state.solarStation.resources.volatiles, 3000 - 19, 1e-6);

    // Dropped cargo must NOT double-count in stats.total* (only 1 tick of lander trickle on pB + pC)
    approxEqual(state.stats.totalFerrite, totalFerBefore + BASE_FERRITE_TRICKLE * 2, 1e-6);
    assert.equal(state.stats.totalSilicates, totalSilBefore);
    assert.equal(state.stats.totalVolatiles, totalVolBefore);

    // Zero-target cycle resets dropProgressSeconds to 0 and deducts 0
    for (const p of [pA, pB, pC]) {
      for (const k of RESOURCE_KEYS) setPlanetDropReceiveFilter(state, p.id, k, false);
    }
    const orbFerSnap = state.solarStation.resources.ferrite;
    const zeroRes = tick(state, DROP_CYCLE_SECONDS, start + 2 * DROP_CYCLE_SECONDS * 1000);
    assert.equal(zeroRes.dropCycles, 1);
    assert.equal(state.solarStation.dropProgressSeconds, 0);
    assert.equal(state.solarStation.resources.ferrite, orbFerSnap);
  });

  it('runs Space Elevator uplift strictly before Drop Pods on the same 5s tick (no ping-pong)', () => {
    const start = 1000;
    const state = createCheckpointGame(3, 'AE-DP-ORDER', start);
    const home = state.planets[0];
    const orbitB = state.planets[1];
    orbitB.resources = { ferrite: 0, silicates: 0, volatiles: 0 };
    for (const k of ['ferrite', 'silicates']) setPlanetDropReceiveFilter(state, orbitB.id, k, false);
    setPlanetDropReceiveFilter(state, home.id, 'volatiles', false);
    state.solarStation.resources = { ferrite: 0, silicates: 0, volatiles: 0 };
    state.solarStation.dropProgressSeconds = 25;

    // On this 5s tick, Homeworld lifts 2.25 Vol into empty Orbit, then Drop Pods immediately drops it to Orbit b
    const res = tick(state, 5, start + 5000);
    const liftedVol = getElevatorLiftCapPerTick(1).volatiles;
    assert.equal(res.dropCycles, 1);
    approxEqual(res.lifted.volatiles, liftedVol, 1e-6);
    approxEqual(res.droppedGross.volatiles, liftedVol, 1e-6);
    approxEqual(res.dropped.volatiles, liftedVol * DROP_DELIVERY_RATIO, 1e-6);
    approxEqual(state.solarStation.resources.volatiles, 0, 1e-6);
    approxEqual(orbitB.resources.volatiles, liftedVol * DROP_DELIVERY_RATIO, 1e-6);
  });

  it('round-trips v2 saves, backfills missing dropPriorityOrder/tech, and initializes Checkpoint 3 cleanly', () => {
    const start = 5000;
    const state = createCheckpointGame(3, 'AE-CHK-3', start);
    assert.equal(parseCheckpointId('3'), 3);
    assert.equal(state.milestoneWon, true);
    assert.equal(state.planets.length, 2);
    assert.equal(state.tech.orbital_drop_pods, 1);
    assert.equal(state.tech.orbital_shipyard, 0);
    assert.equal(state.solarStation.buildings.solar_satellites, 1);
    assert.equal(state.solarStation.buildings.orbital_drop_pods, 1);
    assert.equal(state.solarStation.dropPodsEnabled, true);
    assert.equal(state.solarStation.dropProgressSeconds, 0);
    assert.deepEqual(state.solarStation.resources, { ferrite: 6000, silicates: 4000, volatiles: 3000 });
    assert.deepEqual(state.solarStation.dropPriorityOrder, [state.planets[0].id, state.planets[1].id]);

    // Reorder priority, filter, progress, and round-trip v2 save
    setDropPriorityOrder(state, [state.planets[1].id, state.planets[0].id, 'ghost-id', state.planets[1].id]);
    assert.deepEqual(state.solarStation.dropPriorityOrder, [state.planets[1].id, state.planets[0].id]);
    setPlanetDropReceiveFilter(state, state.planets[1].id, 'ferrite', false);
    state.solarStation.dropProgressSeconds = 17.5;

    const restored = validateLoadedState(JSON.parse(JSON.stringify(state)), start + 1000);
    assert.ok(restored);
    assert.deepEqual(restored.solarStation.dropPriorityOrder, [state.planets[1].id, state.planets[0].id]);
    assert.equal(restored.planets[1].dropReceiveFilter.ferrite, false);
    assert.equal(restored.solarStation.dropProgressSeconds, 17.5);
    assert.equal(restored.tech.orbital_drop_pods, 1);

    // Backfills older v2 save missing dropPriorityOrder and tech.orbital_drop_pods, clamps dropProgressSeconds
    const legacyV2 = JSON.parse(JSON.stringify(state));
    delete legacyV2.solarStation.dropPriorityOrder;
    delete legacyV2.tech.orbital_drop_pods;
    legacyV2.solarStation.dropProgressSeconds = 999;
    const backfilled = validateLoadedState(legacyV2, start + 2000);
    assert.ok(backfilled);
    assert.deepEqual(backfilled.solarStation.dropPriorityOrder, backfilled.planets.map((p) => p.id));
    assert.equal(backfilled.tech.orbital_drop_pods, 0);
    assert.equal(backfilled.solarStation.dropProgressSeconds, DROP_CYCLE_SECONDS);

    // Immediate 30s drop cycle delivery on Checkpoint 3
    const fresh = createCheckpointGame(3, 'AE-CHK-3-DROP', start);
    const orbitB = fresh.planets[1];
    const ferBefore = orbitB.resources.ferrite;
    const res = tick(fresh, DROP_CYCLE_SECONDS, start + DROP_CYCLE_SECONDS * 1000);
    assert.equal(res.dropCycles, 1);
    assert.ok(orbitB.resources.ferrite > ferBefore);
  });
});

describe('AstralEngine — Orbital Shipyard & Colony Ship Assembly', () => {
  function approxEqual(actual, expected, eps = 1e-6) {
    assert.ok(Math.abs(actual - expected) <= eps, `Expected ${actual} ≈ ${expected} (±${eps})`);
  }

  it('requires 2 Space Elevators AND orbital_drop_pods tech to unlock Orbital Shipyard and Shipyard building', () => {
    const start = 1000;
    const state = createCheckpointGame(3, 'AE-SY-UNLOCK', start);
    // Pause Drop Pods so orbital stock isn't drained below Shipyard Lv 1 cost during the 3,150s research tick
    setDropPodsEnabled(state, false);
    assert.equal(isTechPrereqMet(state, 'orbital_shipyard', false), false);
    assert.equal(canResearchTech(state, 'orbital_shipyard', false), false);
    assert.equal(isStationBuildingUnlocked(state, 'shipyard', false), false);
    assert.equal(isStationBuildingUnlocked(state, 'shipyard', true), true);
    assert.equal(canUpgradeStationBuilding(state, 'shipyard', false), false);

    // Build 2nd Space Elevator on Orbit b while orbital_drop_pods is NOT researched
    state.planets[1].buildings.space_elevator = 1;
    state.tech.orbital_drop_pods = 0;
    assert.equal(isTechPrereqMet(state, 'orbital_shipyard', false), false);
    assert.equal(canResearchTech(state, 'orbital_shipyard', false), false);

    // With both prerequisites met, research unlocks Shipyard
    state.tech.orbital_drop_pods = 1;
    assert.equal(isTechPrereqMet(state, 'orbital_shipyard', false), true);
    assert.equal(canResearchTech(state, 'orbital_shipyard', false), true);
    assert.equal(startTechResearch(state, 'orbital_shipyard', start + 500), true);
    const dur = getTechDuration(state, 'orbital_shipyard');
    const res = tick(state, dur, start + 500 + dur * 1000);
    assert.ok(res.completedTechs.some((t) => t.id === 'orbital_shipyard'));
    assert.equal(state.tech.orbital_shipyard, 1);
    assert.equal(isStationBuildingUnlocked(state, 'shipyard', false), true);
    assert.equal(canUpgradeStationBuilding(state, 'shipyard', false), true);
  });

  it('draws constant 20 MW/Lv even when idle and predicts brownout accurately', () => {
    const start = 1000;
    const state = createCheckpointGame(3, 'AE-SY-PWR', start);
    state.tech.orbital_shipyard = 1;

    // Checkpoint 3 has 35 MW supply (10 base + 25 sat) and 15 MW Drop Pods Lv 1 active
    assert.equal(wouldStationUpgradeExceedPower(state, 'shipyard'), false);
    state.solarStation.buildings.shipyard = 1;
    const idlePower = getStationPowerState(state);
    assert.equal(idlePower.powerSupply, 35);
    assert.equal(idlePower.powerDemand, 35);
    assert.equal(idlePower.isBrownout, false);
    assert.equal(idlePower.gridEfficiency, 1);
    assert.equal(getOrbitalDerivedRates(state).shipyardStatus, 'idle');

    // Shipyard Lv 2 would push demand to 55 MW > 35 MW
    assert.equal(wouldStationUpgradeExceedPower(state, 'shipyard'), true);

    // Pausing Drop Pods sheds 15 MW leaving 20 MW Shipyard constant draw
    setDropPodsEnabled(state, false);
    const pausedDropPower = getStationPowerState(state);
    assert.equal(pausedDropPower.powerDemand, 20);
    assert.equal(pausedDropPower.isBrownout, false);
  });

  it('handles immediate start, deferred-payment FIFO queue, cancel without mutation, and queue cap', () => {
    const start = 1000;
    const state = createCheckpointGame(4, 'AE-SY-QUEUE', start);
    const cost = SHIP_DEFS.colony_ship.cost;

    // First order starts immediately and deducts flat cost once
    const r1 = queueShipBuild(state, 'colony_ship', start);
    assert.deepEqual(r1, { ok: true, status: 'started', shipId: 'colony_ship', queueLength: 0 });
    assert.deepEqual(state.solarStation.resources, {
      ferrite: 6000 - cost.ferrite,
      silicates: 4000 - cost.silicates,
      volatiles: 4800 - cost.volatiles
    });
    assert.deepEqual(state.solarStation.activeShipBuild, {
      shipId: 'colony_ship',
      hullPoints: 0,
      totalHullPoints: SHIP_DEFS.colony_ship.hullPoints
    });

    // Second order while busy queues WITHOUT deducting cost
    const afterStartRes = { ...state.solarStation.resources };
    const r2 = queueShipBuild(state, 'colony_ship', start + 100);
    assert.deepEqual(r2, { ok: true, status: 'queued', shipId: 'colony_ship', queueLength: 1 });
    assert.deepEqual(state.solarStation.resources, afterStartRes);

    // Cancelling removes unstarted order with zero mutation and rejects invalid indices
    assert.equal(cancelQueuedShip(state, -1), false);
    assert.equal(cancelQueuedShip(state, 5), false);
    assert.equal(cancelQueuedShip(state, 0), true);
    assert.equal(state.solarStation.shipQueue.length, 0);
    assert.deepEqual(state.solarStation.resources, afterStartRes);

    // Idle + insufficient Orbital Storage defers cost and shows waiting_resources
    state.solarStation.activeShipBuild = null;
    state.solarStation.resources = { ferrite: 500, silicates: 500, volatiles: 500 };
    const check = canQueueShipBuild(state, 'colony_ship');
    assert.equal(check.ok, true);
    assert.equal(check.willStartImmediately, false);
    assert.equal(check.reason, 'waiting_resources');
    const rWait = queueShipBuild(state, 'colony_ship', start + 200);
    assert.equal(rWait.ok, true);
    assert.equal(rWait.status, 'waiting_resources');
    assert.deepEqual(state.solarStation.resources, { ferrite: 500, silicates: 500, volatiles: 500 });
    assert.equal(getOrbitalDerivedRates(state).shipyardStatus, 'waiting_resources');

    // Enforce MAX_SHIP_QUEUE_LENGTH cap
    while (state.solarStation.shipQueue.length < MAX_SHIP_QUEUE_LENGTH) {
      const qr = queueShipBuild(state, 'colony_ship', start + 300);
      assert.equal(qr.ok, true);
    }
    const overflow = queueShipBuild(state, 'colony_ship', start + 400);
    assert.deepEqual(overflow, { ok: false, reason: 'queue_full' });
    assert.equal(canQueueShipBuild(state, 'colony_ship').reason, 'queue_full');
  });

  it('retries deferred queue head after Phase 3 Space Elevator uplift on the same 5s tick', () => {
    const start = 1000;
    const state = createCheckpointGame(4, 'AE-SY-RETRY', start);
    setDropPodsEnabled(state, false);
    const cost = SHIP_DEFS.colony_ship.cost;

    // Leave volatiles short by 10 so first 5s tick (two Lv1 elevators lift 2.25 each = 4.5 Vol) stays queued
    state.solarStation.resources = {
      ferrite: cost.ferrite,
      silicates: cost.silicates,
      volatiles: cost.volatiles - 10
    };
    const q = queueShipBuild(state, 'colony_ship', start);
    assert.equal(q.status, 'waiting_resources');

    const t1 = tick(state, 5, start + 5000);
    assert.equal(t1.completedShips.length, 0);
    assert.equal(state.solarStation.activeShipBuild, null);
    assert.equal(state.solarStation.shipQueue.length, 1);
    assert.ok(state.solarStation.resources.volatiles > cost.volatiles - 10 && state.solarStation.resources.volatiles < cost.volatiles);

    // Put volatiles short by 2 so Phase 3 uplift (+4.5 Vol) pushes it over the threshold for Phase 5 on the same tick
    state.solarStation.resources.volatiles = cost.volatiles - 2;
    const t2 = tick(state, 5, start + 10000);
    assert.ok(t2.lifted.volatiles >= 4);
    assert.equal(state.solarStation.shipQueue.length, 0);
    assert.ok(state.solarStation.activeShipBuild);
    approxEqual(state.solarStation.activeShipBuild.hullPoints, SHIPYARD_HULL_POINTS_PER_TICK, 1e-6);
    approxEqual(state.solarStation.resources.volatiles, t2.lifted.volatiles - 2, 1e-6);
  });

  it('rolls over excess hull points across queued ships, discards when empty or blocked, and throttles under brownout', () => {
    const start = 1000;
    const state = createCheckpointGame(4, 'AE-SY-ROLL', start);
    setDropPodsEnabled(state, false);
    for (const p of state.planets) setSpaceElevatorEnabled(state, false, p.id);
    const cost = SHIP_DEFS.colony_ship.cost;

    // Exact completion at Shipyard Lv 1 (10 HP/5s -> 120 ticks = 600s each):
    // Ship #1 completes at 600s and immediately promotes affordable queued Ship #2 at 0 HP
    assert.equal(queueShipBuild(state, 'colony_ship', start).status, 'started');
    assert.equal(queueShipBuild(state, 'colony_ship', start).status, 'queued');

    const rFinish1 = tick(state, 600, start + 600_000);
    assert.equal(rFinish1.completedShips.length, 1);
    assert.equal(state.solarStation.ships.colony_ship, 1);
    assert.equal(state.solarStation.shipQueue.length, 0);
    assert.deepEqual(state.solarStation.activeShipBuild, {
      shipId: 'colony_ship',
      hullPoints: 0,
      totalHullPoints: SHIP_DEFS.colony_ship.hullPoints
    });
    assert.deepEqual(state.solarStation.resources, {
      ferrite: 6000 - cost.ferrite * 2,
      silicates: 4000 - cost.silicates * 2,
      volatiles: 4800 - cost.volatiles * 2
    });

    // Next 5s tick adds 10 HP; Ship #2 finishes at exact 1200s total (240 ticks for 2 ships)
    tick(state, 5, start + 605_000);
    approxEqual(state.solarStation.activeShipBuild.hullPoints, 10, 1e-6);
    const rFinish2 = tick(state, 595, start + 1_200_000);
    assert.equal(rFinish2.completedShips.length, 1);
    assert.equal(state.solarStation.ships.colony_ship, 2);
    assert.equal(state.solarStation.activeShipBuild, null);

    // Overshoot HP rollover: Shipyard Lv 7 -> 123 HP/5s (triangular +25%/Lv); 10 ticks = 1230 HP -> Ship #1 finishes, 30 HP rolls into Ship #2
    const overshoot = createCheckpointGame(4, 'AE-SY-OVER', start);
    setDropPodsEnabled(overshoot, false);
    for (const p of overshoot.planets) setSpaceElevatorEnabled(overshoot, false, p.id);
    overshoot.solarStation.buildings.solar_satellites = 10; // keep 100% power
    overshoot.solarStation.buildings.shipyard = 7; // 140 MW draw
    const lv7Hp = getShipyardBaseHullPointsPerTick(7);
    assert.ok(lv7Hp > 7 * SHIPYARD_HULL_POINTS_PER_TICK);
    assert.equal(getShipyardHullPointsPerTick(overshoot), lv7Hp);
    overshoot.solarStation.resources = {
      ferrite: cost.ferrite * 10,
      silicates: cost.silicates * 10,
      volatiles: cost.volatiles * 10
    };
    for (let i = 0; i < 7; i++) queueShipBuild(overshoot, 'colony_ship', start);
    const ticksToFirst = Math.ceil(SHIP_DEFS.colony_ship.hullPoints / lv7Hp);
    const expectedRollover = ticksToFirst * lv7Hp - SHIP_DEFS.colony_ship.hullPoints;
    const rOver = tick(overshoot, ticksToFirst * 5, start + ticksToFirst * 5000);
    assert.equal(rOver.completedShips.length, 1);
    assert.equal(overshoot.solarStation.ships.colony_ship, 1);
    assert.ok(overshoot.solarStation.activeShipBuild);
    approxEqual(overshoot.solarStation.activeShipBuild.hullPoints, expectedRollover, 1e-6);

    // Remaining total HP across 7 ships finishes with exact rollover conservation
    const totalHp7 = 7 * SHIP_DEFS.colony_ship.hullPoints;
    const totalTicks7 = Math.ceil(totalHp7 / lv7Hp);
    const rRest = tick(overshoot, (totalTicks7 - ticksToFirst) * 5, start + totalTicks7 * 5000);
    assert.equal(rRest.completedShips.length, 6);
    assert.equal(overshoot.solarStation.ships.colony_ship, 7);
    assert.equal(overshoot.solarStation.activeShipBuild, null);
    assert.equal(overshoot.solarStation.shipQueue.length, 0);

    // Multi-ship single-tick swarm rollover: high-level Shipyard finishes 2 Colony Ships in 1 tick and rolls remainder into #3
    const swarm = createCheckpointGame(4, 'AE-SY-SWARM', start);
    setDropPodsEnabled(swarm, false);
    for (const p of swarm.planets) setSpaceElevatorEnabled(swarm, false, p.id);
    swarm.solarStation.buildings.solar_satellites = 50; // keep 100% power
    swarm.solarStation.buildings.shipyard = 45; // 900 MW draw
    const lv45Hp = getShipyardBaseHullPointsPerTick(45);
    assert.ok(lv45Hp > 2 * SHIP_DEFS.colony_ship.hullPoints && lv45Hp < 3 * SHIP_DEFS.colony_ship.hullPoints);
    swarm.solarStation.resources = {
      ferrite: cost.ferrite * 5,
      silicates: cost.silicates * 5,
      volatiles: cost.volatiles * 5
    };
    for (let i = 0; i < 3; i++) queueShipBuild(swarm, 'colony_ship', start);
    const rSwarm = tick(swarm, 5, start + 5000);
    assert.equal(rSwarm.completedShips.length, 2);
    assert.equal(swarm.solarStation.ships.colony_ship, 2);
    assert.ok(swarm.solarStation.activeShipBuild);
    approxEqual(swarm.solarStation.activeShipBuild.hullPoints, lv45Hp - 2 * SHIP_DEFS.colony_ship.hullPoints, 1e-6);
    assert.equal(swarm.solarStation.shipQueue.length, 0);

    // Discard leftover HP when queue is empty OR next queued ship is unaffordable (no banked HP)
    const blocked = createCheckpointGame(4, 'AE-SY-BLOCKED', start);
    setDropPodsEnabled(blocked, false);
    for (const p of blocked.planets) setSpaceElevatorEnabled(blocked, false, p.id);
    blocked.solarStation.buildings.solar_satellites = 10;
    blocked.solarStation.buildings.shipyard = 7;
    blocked.solarStation.resources = {
      ferrite: cost.ferrite + 100,
      silicates: cost.silicates + 100,
      volatiles: cost.volatiles + 100
    };
    assert.equal(queueShipBuild(blocked, 'colony_ship', start).status, 'started');
    assert.equal(queueShipBuild(blocked, 'colony_ship', start).status, 'queued');
    const rBlocked = tick(blocked, ticksToFirst * 5, start + ticksToFirst * 5000);
    assert.equal(rBlocked.completedShips.length, 1);
    assert.equal(blocked.solarStation.activeShipBuild, null);
    assert.deepEqual(blocked.solarStation.shipQueue, ['colony_ship']);
    assert.deepEqual(blocked.solarStation.resources, { ferrite: 100, silicates: 100, volatiles: 100 });
    // Later funding starts ship #2 with only that tick's lv7Hp (no leftover HP banked)
    blocked.solarStation.resources = { ...cost };
    tick(blocked, 5, start + (ticksToFirst + 1) * 5000);
    approxEqual(blocked.solarStation.activeShipBuild.hullPoints, lv7Hp, 1e-6);

    // Empty-queue leftover discard
    const emptyTail = createCheckpointGame(4, 'AE-SY-EMPTY', start);
    setDropPodsEnabled(emptyTail, false);
    for (const p of emptyTail.planets) setSpaceElevatorEnabled(emptyTail, false, p.id);
    emptyTail.solarStation.buildings.solar_satellites = 10;
    emptyTail.solarStation.buildings.shipyard = 7;
    queueShipBuild(emptyTail, 'colony_ship', start);
    const rEmpty = tick(emptyTail, ticksToFirst * 5, start + ticksToFirst * 5000);
    assert.equal(rEmpty.completedShips.length, 1);
    assert.equal(emptyTail.solarStation.activeShipBuild, null);
    emptyTail.solarStation.resources = { ...cost };
    queueShipBuild(emptyTail, 'colony_ship', start + ticksToFirst * 5000);
    tick(emptyTail, 5, start + (ticksToFirst + 1) * 5000);
    approxEqual(emptyTail.solarStation.activeShipBuild.hullPoints, lv7Hp, 1e-6);

    // Proportional brownout throttling: supply 35 MW, demand 15 + 40 = 55 MW -> eff = 35/55
    const brown = createCheckpointGame(4, 'AE-SY-BROWN', start);
    brown.solarStation.buildings.shipyard = 2; // 40 MW + 15 MW drop pods = 55 MW > 35 MW
    const eff = 35 / 55;
    const expectedBrownHp = roundWhole(SHIPYARD_HULL_POINTS_PER_TICK * getScaledBuildingUnits(2) * eff);
    approxEqual(getStationPowerState(brown).gridEfficiency, eff, 1e-9);
    assert.equal(getShipyardHullPointsPerTick(brown), expectedBrownHp);
    queueShipBuild(brown, 'colony_ship', start);
    tick(brown, 5, start + 5000);
    approxEqual(brown.solarStation.activeShipBuild.hullPoints, expectedBrownHp, 1e-6);
  });

  it('maintains step-size invariance across a multi-ship queue', () => {
    const start = 1000;
    const bulk = createCheckpointGame(4, 'AE-SY-INV', start);
    const stepped = createCheckpointGame(4, 'AE-SY-INV', start);

    for (const s of [bulk, stepped]) {
      queueShipBuild(s, 'colony_ship', start);
      queueShipBuild(s, 'colony_ship', start);
    }

    const bulkRes = tick(bulk, 1500, start + 1_500_000);
    let steppedCompleted = 0;
    for (let i = 1; i <= 1500; i++) {
      const r = tick(stepped, 1, start + i * 1000);
      steppedCompleted += r.completedShips.length;
    }

    assert.equal(bulkRes.completedShips.length, 2);
    assert.equal(steppedCompleted, 2);
    assert.equal(bulk.solarStation.ships.colony_ship, stepped.solarStation.ships.colony_ship);
    assert.deepEqual(bulk.solarStation.activeShipBuild, stepped.solarStation.activeShipBuild);
    assert.deepEqual(bulk.solarStation.shipQueue, stepped.solarStation.shipQueue);
    for (const key of RESOURCE_KEYS) {
      approxEqual(bulk.solarStation.resources[key], stepped.solarStation.resources[key], 1e-6);
    }
  });

  it('validates Checkpoint 4 invariants, Save v2 round-trip/sanitization/backfill, and offline ship completion', () => {
    const start = 5000;
    assert.equal(parseCheckpointId('4'), 4);
    const state = createCheckpointGame(4, 'AE-CHK-4', start);

    assert.equal(state.planets.length, 2);
    assert.equal(state.planets[0].buildings.space_elevator, 1);
    assert.equal(state.planets[1].buildings.space_elevator, 1);
    assert.equal(state.tech.orbital_drop_pods, 1);
    assert.equal(state.tech.orbital_shipyard, 1);
    assert.equal(state.solarStation.buildings.shipyard, 1);
    assert.deepEqual(state.solarStation.resources, { ferrite: 6000, silicates: 4000, volatiles: 4800 });
    assert.equal(state.solarStation.activeShipBuild, null);
    assert.deepEqual(state.solarStation.shipQueue, []);
    const pwr = getStationPowerState(state);
    assert.equal(pwr.powerSupply, 35);
    assert.equal(pwr.powerDemand, 35);
    assert.equal(pwr.isBrownout, false);

    // Round-trip active build + queue, and sanitize unknown IDs / oversized queue
    queueShipBuild(state, 'colony_ship', start);
    queueShipBuild(state, 'colony_ship', start);
    tick(state, 50, start + 50_000);
    const serialized = JSON.parse(serializeState(state));
    const restored = validateLoadedState(serialized, start + 51_000);
    assert.ok(restored);
    assert.deepEqual(restored.solarStation.activeShipBuild, state.solarStation.activeShipBuild);
    assert.deepEqual(restored.solarStation.shipQueue, ['colony_ship']);

    const hostile = JSON.parse(JSON.stringify(serialized));
    hostile.solarStation.shipQueue = ['ghost_ship', ...Array(60).fill('colony_ship')];
    const sanitized = validateLoadedState(hostile, start + 52_000);
    assert.ok(sanitized);
    assert.equal(sanitized.solarStation.shipQueue.length, MAX_SHIP_QUEUE_LENGTH);
    assert.ok(sanitized.solarStation.shipQueue.every((id) => id === 'colony_ship'));

    // Backfill older v2 save missing activeShipBuild, shipQueue, and tech.orbital_shipyard
    const legacyV2 = JSON.parse(JSON.stringify(serialized));
    delete legacyV2.solarStation.activeShipBuild;
    delete legacyV2.solarStation.shipQueue;
    delete legacyV2.tech.orbital_shipyard;
    const backfilled = validateLoadedState(legacyV2, start + 53_000);
    assert.ok(backfilled);
    assert.equal(backfilled.solarStation.activeShipBuild, null);
    assert.deepEqual(backfilled.solarStation.shipQueue, []);
    assert.equal(backfilled.tech.orbital_shipyard, 0);

    // Offline catch-up reports completedShips
    const offState = createCheckpointGame(4, 'AE-SY-OFF', start);
    queueShipBuild(offState, 'colony_ship', start);
    queueShipBuild(offState, 'colony_ship', start);
    const report = simulateOfflineProgress(offState, start + 1500_000);
    assert.equal(report.completedShips.length, 2);
    assert.equal(offState.solarStation.ships.colony_ship, 2);
  });
});

describe('AstralEngine — Rounding & Generic Triangular Scaling (+25%/Lv)', () => {
  it('rounds numbers to nearest whole (with optional minPositive), rounds durations up to 30s from exact products, and clamps invalid values', () => {
    assert.equal(roundWhole(0), 0);
    assert.equal(roundWhole(0, 1), 0);
    assert.equal(roundWhole(-5), 0);
    assert.equal(roundWhole(NaN), 0);
    assert.equal(roundWhole(1e-12), 0);
    assert.equal(roundWhole(2.25), 2);
    assert.equal(roundWhole(3.25), 3);
    assert.equal(roundWhole(3.5), 4);
    assert.equal(roundWhole(6.75), 7);
    assert.equal(roundWhole(11.25), 11);
    assert.equal(roundWhole(0.3, 1), 1);

    assert.equal(roundUpDurationSeconds(0), 0);
    assert.equal(roundUpDurationSeconds(-10), 0);
    assert.equal(roundUpDurationSeconds(30), 30);
    assert.equal(roundUpDurationSeconds(30.0000000001), 30);
    assert.equal(roundUpDurationSeconds(31), 60);
    assert.equal(roundUpDurationSeconds(315), 330);
    assert.equal(roundUpDurationSeconds(61, 60), 120);
    // Durations round up directly from exact polynomial product without rounding down first
    assert.equal(calculatePolynomialDuration(30, [1.005], 0), 60);

    for (const id of BUILDING_ORDER) {
      for (const lv of [0, 1, 2, 3]) {
        const dur = BUILDING_DEFS[id].getDuration(lv);
        assert.equal(dur % DURATION_ROUNDING_SECONDS, 0, `${id} Lv ${lv} duration ${dur} not multiple of ${DURATION_ROUNDING_SECONDS}s`);
      }
    }
    for (const id of STATION_BUILDING_ORDER) {
      for (const lv of [0, 1, 2, 3]) {
        const dur = STATION_BUILDING_DEFS[id].getDuration(lv);
        assert.equal(dur % DURATION_ROUNDING_SECONDS, 0, `${id} Lv ${lv} duration ${dur} not multiple of ${DURATION_ROUNDING_SECONDS}s`);
      }
    }
    for (const id of TECH_ORDER) {
      const dur = TECH_DEFS[id].getDuration(0);
      assert.equal(dur % DURATION_ROUNDING_SECONDS, 0, `${id} duration ${dur} not multiple of ${DURATION_ROUNDING_SECONDS}s`);
    }
  });

  it('computes generic triangular bonuses and multipliers for both techs (offset 0) and buildings (offset 1)', () => {
    assert.equal(getTriangularNumber(-3), 0);
    assert.equal(getTriangularNumber(0), 0);
    assert.equal(getTriangularNumber(1), 1);
    assert.equal(getTriangularNumber(2), 3);
    assert.equal(getTriangularNumber(3), 6);
    assert.equal(getTriangularNumber(4.9), 10);

    // Strictly increasing marginal deltas for offset = 0 (repeatable tech style)
    let prevDelta = 0;
    for (let lv = 1; lv <= 5; lv++) {
      const delta = calculateTriangularBonus(lv, 0.05, 0) - calculateTriangularBonus(lv - 1, 0.05, 0);
      assert.ok(delta > prevDelta, `Expected increasing delta at Lv ${lv}`);
      prevDelta = delta;
    }
    assert.ok(Math.abs(calculateTriangularMultiplier(2, 0.05, 0) - 1.15) < 1e-9);

    // levelOffset = 1 preserves exact Lv 1 identity for existing buildings
    assert.equal(calculateTriangularBonus(0, BUILDING_OUTPUT_TRIANGULAR_STEP, 1), 0);
    assert.equal(calculateTriangularBonus(1, BUILDING_OUTPUT_TRIANGULAR_STEP, 1), 0);
    assert.equal(calculateTriangularMultiplier(1, BUILDING_OUTPUT_TRIANGULAR_STEP, 1), 1);
    assert.equal(getScaledBuildingUnits(0), 0);
    assert.equal(getScaledBuildingUnits(1), 1);
    assert.ok(Math.abs(getScaledBuildingUnits(2) - 2.25) < 1e-9);
    assert.ok(Math.abs(getScaledBuildingUnits(3) - 3.75) < 1e-9);
    assert.ok(Math.abs(getScaledBuildingUnits(4) - 5.5) < 1e-9);
  });

  it('preserves Lv 1 base outputs and yields strictly increasing marginal output deltas across existing buildings', () => {
    assert.equal(getSolarPowerSupply(1, 1), BUILDING_DEFS.solar.baseOutput);
    assert.equal(getExtractorOutputPerTick('ferrite_miner', 1, 1), BUILDING_DEFS.ferrite_miner.baseOutput);
    assert.equal(getSatellitePowerSupply(1), STATION_BUILDING_DEFS.solar_satellites.baseOutput);
    assert.equal(getShipyardBaseHullPointsPerTick(1), SHIPYARD_HULL_POINTS_PER_TICK);

    // Expected triangular nearest-whole sequences for extractors (base=3) and Space Elevator lift cap (base=2.25)
    assert.deepEqual(
      [1, 2, 3, 4, 5].map((l) => getExtractorOutputPerTick('ferrite_miner', l, 1)),
      [3, 7, 11, 17, 23]
    );
    assert.deepEqual(
      [1, 2, 3, 4, 5].map((l) => getElevatorLiftCapPerTick(l).ferrite),
      [2, 5, 8, 12, 17]
    );
    // Space Elevator upkeep stays >= 1 for Lv 1+ and <= worst-case 50% yield Lv 1 extractor output
    assert.equal(getElevatorUpkeepPerTick(0).ferrite, 0);
    assert.equal(getElevatorUpkeepPerTick(1).ferrite, 1);
    assert.ok(getExtractorOutputPerTick('ferrite_miner', 1, 0.5) >= getElevatorUpkeepPerTick(1).ferrite);

    const series = [
      (l) => getSolarPowerSupply(l, 1),
      (l) => getExtractorOutputPerTick('ferrite_miner', l, 1),
      (l) => getElevatorLiftCapPerTick(l).ferrite,
      (l) => getSatellitePowerSupply(l),
      (l) => getShipyardBaseHullPointsPerTick(l)
    ];
    for (const fn of series) {
      let prevStep = fn(1) - fn(0);
      for (let lv = 2; lv <= 5; lv++) {
        const curStep = fn(lv) - fn(lv - 1);
        assert.ok(Number.isInteger(fn(lv)));
        assert.ok(curStep >= prevStep, `Expected non-decreasing marginal step at Lv ${lv}: ${curStep} vs ${prevStep}`);
        prevStep = curStep;
      }
      assert.ok(fn(5) > 5 * fn(1), 'Expected super-linear growth by Lv 5');
    }
  });
});

describe('AstralEngine — Branching Tech DAG, Concurrency, Repeatables & v2 Migration', () => {
  it('maintains a valid acyclic DAG index with diamond convergence into space_elevator', () => {
    const allIds = Object.keys(TECH_DEFS);
    assert.ok(TECH_ROOTS.length >= 1);
    assert.equal(TECH_ORDER.length, allIds.length);
    assert.equal(new Set(TECH_ORDER).size, allIds.length);

    // Every edge moves strictly forward in both topological order and longest-path depth
    const orderIdx = new Map(TECH_ORDER.map((id, i) => [id, i]));
    assert.ok(TECH_EDGES.length >= allIds.length - TECH_ROOTS.length);
    for (const edge of TECH_EDGES) {
      assert.ok(orderIdx.get(edge.from) < orderIdx.get(edge.to), `Edge ${edge.from} -> ${edge.to} violates topological order`);
      assert.ok(TECH_DEPTH[edge.to] > TECH_DEPTH[edge.from], `Edge ${edge.from} -> ${edge.to} violates depth layering`);
      assert.ok((TECH_CHILDREN[edge.from] || []).includes(edge.to));
      assert.ok((TECH_PARENTS[edge.to] || []).some((p) => p.id === edge.from && p.level === edge.level));
    }

    // TECH_LAYERS partitions all tech IDs cleanly with no duplicates
    const layeredIds = TECH_LAYERS.flat();
    assert.equal(layeredIds.length, allIds.length);
    assert.equal(new Set(layeredIds).size, allIds.length);
    for (const rootId of TECH_ROOTS) {
      assert.deepEqual(getNormalizedParentTechs(TECH_DEFS[rootId]), []);
      assert.equal(getNormalizedParentTech(TECH_DEFS[rootId]), null);
      assert.equal(TECH_DEPTH[rootId], 0);
    }

    // space_elevator converges both storage_logistics and volatiles at depth 2
    assert.deepEqual(
      TECH_PARENTS.space_elevator.map((p) => p.id).sort(),
      ['storage_logistics', 'volatiles']
    );
    assert.equal(TECH_DEPTH.space_elevator, 2);

    // Indexer fails fast on missing parent references and on cycles (even beneath a valid root)
    assert.throws(() => buildTechTreeIndex({
      a: { id: 'a', parentTechs: [{ id: 'missing', level: 1 }] }
    }), /missing parentTech/);
    assert.throws(() => buildTechTreeIndex({
      root: { id: 'root', parentTechs: [] },
      a: { id: 'a', parentTechs: [{ id: 'root', level: 1 }, { id: 'b', level: 1 }] },
      b: { id: 'b', parentTechs: [{ id: 'a', level: 1 }] }
    }), /cycle or unreachable/);

    // First 1->2 branch: completing silicate_extraction unlocks silicate_extractor (not storage_depot)
    const state = createNewGame('AE-SPLIT-1', 1000);
    const home = getActivePlanet(state);
    home.buildings.ferrite_miner = TECH_DEFS.silicate_extraction.requiresBuilding.level;
    assert.equal(startTechResearch(state, 'silicate_extraction', 1000), true);
    const d1 = getTechDuration(state, 'silicate_extraction');
    tick(state, d1, 1000 + d1 * 1000);

    assert.equal(getTechLevel(state, 'silicate_extraction'), 1);
    assert.equal(isBuildingUnlocked(state, 'silicate_extractor'), true);
    assert.equal(isBuildingUnlocked(state, 'storage_depot'), false);
    assert.equal(isTechParentMet(state, 'storage_logistics'), true);
    assert.equal(isTechPrereqMet(state, 'storage_logistics'), true);
    assert.equal(isTechParentMet(state, 'volatiles'), true);
    assert.equal(isTechPrereqMet(state, 'volatiles'), false);

    // Multi-parent convergence gating on space_elevator
    home.buildings.volatile_harvester = TECH_DEFS.space_elevator.requiresBuilding.level;
    state.tech.volatiles = 1;
    state.tech.storage_logistics = 0;
    assert.equal(isTechAnyParentMet(state, 'space_elevator'), true);
    assert.equal(isTechParentsMet(state, 'space_elevator'), false);
    assert.equal(isTechPrereqMet(state, 'space_elevator'), false);
    assert.equal(canResearchTech(state, 'space_elevator'), false);

    // Reverse partial branch: storage_logistics alone is still insufficient
    state.tech.volatiles = 0;
    assert.equal(startTechResearch(state, 'storage_logistics', 2000 + d1 * 1000), true);
    const d2 = getTechDuration(state, 'storage_logistics');
    tick(state, d2, 2000 + (d1 + d2) * 1000);
    assert.equal(getTechLevel(state, 'storage_logistics'), 1);
    assert.equal(isBuildingUnlocked(state, 'storage_depot'), true);
    assert.equal(isBuildingUnlocked(state, 'volatile_harvester'), false);
    assert.equal(isTechAnyParentMet(state, 'space_elevator'), true);
    assert.equal(isTechParentsMet(state, 'space_elevator'), false);
    assert.equal(canResearchTech(state, 'space_elevator'), false);

    // Both parent techs + building prereq unlock space_elevator
    state.tech.volatiles = 1;
    assert.equal(isTechParentsMet(state, 'space_elevator'), true);
    assert.equal(isTechPrereqMet(state, 'space_elevator'), true);
    assert.equal(canResearchTech(state, 'space_elevator'), true);
  });

  it('enforces configurable research concurrency (default 1) and supports cancelling active research', () => {
    const state = createNewGame('AE-CONC-1', 1000);
    const home = getActivePlanet(state);
    state.tech.silicate_extraction = 1;
    home.buildings.silicate_extractor = 3;
    assert.equal(getMaxConcurrentResearch(state), DEFAULT_MAX_CONCURRENT_RESEARCH);
    assert.equal(canResearchTech(state, 'storage_logistics'), true);
    assert.equal(canResearchTech(state, 'volatiles'), true);

    // Default concurrency 1 blocks sibling start until cancelled or completed
    assert.equal(startTechResearch(state, 'storage_logistics', 1000), true);
    assert.equal(getActiveResearchCount(state), 1);
    assert.equal(canResearchTech(state, 'volatiles'), false);
    assert.equal(startTechResearch(state, 'volatiles', 1000), false);

    // Cancelling releases slot without granting the tech
    assert.equal(cancelTechResearch(state, 'nonexistent', 1500), false);
    assert.equal(cancelTechResearch(state, 'storage_logistics', 1500), true);
    assert.equal(getActiveResearchCount(state), 0);
    assert.equal(getTechLevel(state, 'storage_logistics'), 0);
    assert.equal(canResearchTech(state, 'volatiles'), true);

    // Increasing maxConcurrentResearch allows both sibling branches simultaneously
    state.maxConcurrentResearch = 2;
    assert.equal(getMaxConcurrentResearch(state), 2);
    assert.equal(startTechResearch(state, 'storage_logistics', 2000), true);
    assert.equal(startTechResearch(state, 'volatiles', 2000), true);
    assert.equal(getActiveResearchCount(state), 2);

    const shortDur = Math.min(getTechDuration(state, 'storage_logistics'), getTechDuration(state, 'volatiles'));
    const longDur = Math.max(getTechDuration(state, 'storage_logistics'), getTechDuration(state, 'volatiles'));
    tick(state, shortDur, 2000 + shortDur * 1000);
    assert.equal(getTechLevel(state, 'storage_logistics'), 1);
    assert.equal(getTechLevel(state, 'volatiles'), 0);
    tick(state, longDur - shortDur, 2000 + longDur * 1000);
    assert.equal(getTechLevel(state, 'volatiles'), 1);
    assert.equal(getActiveResearchCount(state), 0);
  });

  it('supports repeatable research levels with escalating 30s-rounded durations and super-linear triangular modifiers', () => {
    const def = TECH_DEFS.storage_logistics;
    const orig = {
      maxLevel: def.maxLevel,
      scalingCoeffs: def.scalingCoeffs,
      baseDuration: def.baseDuration,
      modifierKey: def.modifierKey,
      getBonus: def.getBonus
    };
    try {
      def.maxLevel = 3;
      def.baseDuration = 90;
      def.scalingCoeffs = AstralEngine.STORAGE_SCALING_COEFFS;
      def.modifierKey = 'extractorOutputMult';
      def.getBonus = (lv) => calculateTriangularBonus(lv, 0.1, 0);

      const state = createNewGame('AE-REPEAT-1', 1000);
      const home = getActivePlanet(state);
      home.multipliers = { power: 1, ferrite: 1, silicates: 1, volatiles: 1 };
      home.buildings.solar = 1;
      home.buildings.ferrite_miner = 3; // 3.75 * 3 = 11.25 base -> 11, 12, 15 across tech Lv 0/1/2
      state.tech.silicate_extraction = 1;

      const d0 = getTechDuration(state, 'storage_logistics');
      assert.equal(d0, 90);
      assert.equal(getTechModifiers(state).extractorOutputMult, 1);
      assert.equal(getDerivedRates(state, home.id).ratesPerTick.ferrite, 11);

      assert.equal(startTechResearch(state, 'storage_logistics', 1000), true);
      const r1 = tick(state, d0, 1000 + d0 * 1000);
      assert.deepEqual(r1.completedTechs, [{ id: 'storage_logistics', level: 1 }]);
      assert.equal(getTechLevel(state, 'storage_logistics'), 1);
      assert.equal(isTechMaxed(state, 'storage_logistics'), false);
      assert.ok(Math.abs(getTechModifiers(state).extractorOutputMult - 1.1) < 1e-9);
      assert.equal(getDerivedRates(state, home.id).ratesPerTick.ferrite, roundWhole(11.25 * 1.1));

      const d1 = getTechDuration(state, 'storage_logistics');
      assert.ok(d1 > d0 && d1 % DURATION_ROUNDING_SECONDS === 0);
      assert.equal(startTechResearch(state, 'storage_logistics', 2000 + d0 * 1000), true);
      const r2 = tick(state, d1, 2000 + (d0 + d1) * 1000);
      assert.deepEqual(r2.completedTechs, [{ id: 'storage_logistics', level: 2 }]);
      assert.equal(getTechLevel(state, 'storage_logistics'), 2);
      assert.ok(Math.abs(getTechModifiers(state).extractorOutputMult - 1.3) < 1e-9);
      assert.equal(getDerivedRates(state, home.id).ratesPerTick.ferrite, roundWhole(11.25 * 1.3));
    } finally {
      def.maxLevel = orig.maxLevel;
      def.scalingCoeffs = orig.scalingCoeffs;
      def.baseDuration = orig.baseDuration;
      if (orig.modifierKey === undefined) delete def.modifierKey;
      else def.modifierKey = orig.modifierKey;
      if (orig.getBonus === undefined) delete def.getBonus;
      else def.getBonus = orig.getBonus;
    }
  });

  it('migrates legacy v2 silicates_and_storage booleans and in-flight jobs while clamping concurrency on load', () => {
    const raw = createNewGame('AE-MIG-V2', 1000);
    // Simulate legacy boolean save with silicates_and_storage researched
    raw.tech = {
      silicates_and_storage: true,
      volatiles: true,
      space_elevator: false,
      orbital_drop_pods: false,
      orbital_shipyard: false
    };
    delete raw.maxConcurrentResearch;
    const migrated = validateLoadedState(JSON.parse(JSON.stringify(raw)), 2000);
    assert.ok(migrated);
    assert.equal(migrated.tech.silicate_extraction, 1);
    assert.equal(migrated.tech.storage_logistics, 1);
    assert.equal(migrated.tech.volatiles, 1);
    assert.equal(migrated.tech.space_elevator, 0);
    assert.equal(migrated.maxConcurrentResearch, DEFAULT_MAX_CONCURRENT_RESEARCH);

    // Migrate in-flight legacy activeTechBuilds.silicates_and_storage onto silicate_extraction
    const inflight = createNewGame('AE-MIG-JOB', 1000);
    inflight.tech = { silicates_and_storage: false, volatiles: false, space_elevator: false };
    inflight.activeTechBuilds = {
      silicates_and_storage: { progress: 250, duration: 630 }
    };
    const migratedJob = validateLoadedState(JSON.parse(JSON.stringify(inflight)), 2000);
    assert.ok(migratedJob);
    assert.equal(migratedJob.tech.silicate_extraction, 0);
    assert.equal(migratedJob.activeTechBuilds.silicates_and_storage, undefined);
    assert.deepEqual(migratedJob.activeTechBuilds.silicate_extraction, {
      progress: 250,
      duration: TECH_DEFS.silicate_extraction.getDuration(0),
      targetLevel: 1
    });

    // Concurrency cap enforced on tampered saves while higher configured maxConcurrentResearch round-trips
    const dual = createNewGame('AE-MIG-CONC', 1000);
    dual.tech.silicate_extraction = 1;
    dual.maxConcurrentResearch = 1;
    dual.activeTechBuilds = {
      storage_logistics: { progress: 10, duration: 330, targetLevel: 1 },
      volatiles: { progress: 20, duration: 1260, targetLevel: 1 }
    };
    const clamped = validateLoadedState(JSON.parse(JSON.stringify(dual)), 2000);
    assert.equal(getActiveResearchCount(clamped), 1);

    dual.maxConcurrentResearch = 2;
    const allowed = validateLoadedState(JSON.parse(JSON.stringify(dual)), 2000);
    assert.equal(allowed.maxConcurrentResearch, 2);
    assert.equal(getActiveResearchCount(allowed), 2);
  });
});

describe('AstralEngine — Audit Fixes, Modifier Pipelines & Coupled Invariants', () => {
  function withTempTechModifier(techId, modifierKey, getBonus, fn) {
    const def = TECH_DEFS[techId];
    const orig = {
      modifierKey: def.modifierKey,
      getBonus: def.getBonus
    };
    try {
      def.modifierKey = modifierKey;
      def.getBonus = getBonus;
      fn();
    } finally {
      if (orig.modifierKey === undefined) delete def.modifierKey;
      else def.modifierKey = orig.modifierKey;
      if (orig.getBonus === undefined) delete def.getBonus;
      else def.getBonus = orig.getBonus;
    }
  }

  function cloneStateWithOverdrive(src) {
    const copy = JSON.parse(serializeState(src));
    copy.overdriveTarget = src.overdriveTarget ? { ...src.overdriveTarget } : null;
    src.planets.forEach((p, idx) => {
      copy.planets[idx].overdrive = { ...p.overdrive };
    });
    return copy;
  }

  it('reports no_surplus when capped output <= upkeep and station_locked when station is locked', () => {
    const state = createCheckpointGame(2, 'AE-UPLIFT-STAT', 1000);
    const home = getActivePlanet(state);
    const cap = getUnifiedStorageCap(home.buildings.storage_depot, state);
    home.buildings.ferrite_miner = 0; // trickle = 1 <= upkeep = 1
    home.buildings.silicate_extractor = 0;
    home.buildings.volatile_harvester = 0;
    home.resources = { ferrite: cap, silicates: cap, volatiles: cap };
    state.solarStation.resources = { ferrite: 0, silicates: 0, volatiles: 0 };

    const preview = computeSpaceElevatorUplift(state);
    assert.equal(preview.perPlanet[home.id].status, 'no_surplus');
    const r = tick(state, 5, 6000);
    assert.equal(r.lifted.ferrite, 0);
    assert.equal(state.solarStation.resources.ferrite, 0);
    assert.equal(home.resources.silicates, cap);

    // Locked station with positive surplus reports station_locked
    const locked = createNewGame('AE-UPLIFT-LOCK', 1000);
    const lHome = getActivePlanet(locked);
    const lCap = getUnifiedStorageCap(0, locked);
    lHome.buildings.solar = 5;
    lHome.buildings.ferrite_miner = 3;
    lHome.buildings.silicate_extractor = 3;
    lHome.buildings.volatile_harvester = 3;
    lHome.buildings.space_elevator = 1;
    lHome.elevatorEnabled = true;
    lHome.resources = { ferrite: lCap, silicates: lCap, volatiles: lCap };
    assert.equal(locked.solarStation.unlocked, false);
    assert.equal(computeSpaceElevatorUplift(locked).perPlanet[lHome.id].status, 'station_locked');
  });

  it('applies all remaining 7 getTechModifiers pipelines across economy, power, caps, and save reload', () => {
    // 1. solarOutputMult (planetary + station brownout resolution + Overdrive unlock)
    withTempTechModifier('storage_logistics', 'solarOutputMult', (lv) => lv * 1.0, () => {
      const state = createNewGame('AE-MOD-SOLAR', 1000);
      const home = getActivePlanet(state);
      home.multipliers = { power: 1, ferrite: 1, silicates: 1, volatiles: 1 };
      home.buildings.solar = 1; // 3 + 15 = 18 MW
      home.buildings.ferrite_miner = 1; // 4 MW
      home.buildings.space_elevator = 1; // 20 MW -> 24 > 18 brownout
      unlockSolarStation(state);
      state.solarStation.buildings.solar_satellites = 1; // 10 + 25 = 35 MW
      state.solarStation.buildings.orbital_drop_pods = 1; // 15 MW
      state.solarStation.buildings.shipyard = 2; // 40 MW -> 55 > 35 brownout

      assert.equal(isPlanetBrownout(state, home.id), true);
      assert.equal(setOverdriveTarget(state, home.id, 'ferrite_miner'), false);
      assert.equal(getStationPowerState(state).isBrownout, true);

      state.tech.storage_logistics = 1; // 2x solar -> 33 MW planet, 60 MW station
      assert.equal(isPlanetBrownout(state, home.id), false);
      assert.equal(setOverdriveTarget(state, home.id, 'ferrite_miner'), true);
      assert.equal(getStationPowerState(state).isBrownout, false);
    });

    // 2. storageCapMult
    withTempTechModifier('storage_logistics', 'storageCapMult', (lv) => lv * 0.5, () => {
      const state = createNewGame('AE-MOD-SCAP', 1000);
      const home = getActivePlanet(state);
      home.buildings.solar = 2;
      home.buildings.ferrite_miner = 2;
      const baseCap = getUnifiedStorageCap(0);
      home.resources.ferrite = baseCap;
      state.tech.storage_logistics = 1;
      assert.equal(getStorageCaps(state, home.id).ferrite, roundWhole(baseCap * 1.5));
      tick(state, 5, 6000);
      assert.ok(home.resources.ferrite > baseCap);
    });

    // 3. orbitalStorageCapMult
    withTempTechModifier('storage_logistics', 'orbitalStorageCapMult', (lv) => lv * 0.5, () => {
      const state = createCheckpointGame(2, 'AE-MOD-OCAP', 1000);
      state.tech.storage_logistics = 0;
      const home = getActivePlanet(state);
      const baseOrbCap = getOrbitalStorageCap(0, state);
      state.solarStation.resources.ferrite = baseOrbCap;
      state.tech.storage_logistics = 1;
      assert.equal(getOrbitalStorageCaps(state).ferrite, roundWhole(baseOrbCap * 1.5));
      const res = tick(state, 5, 6000);
      assert.ok(res.lifted.ferrite > 0);
      assert.ok(state.solarStation.resources.ferrite > baseOrbCap);
      assert.ok(home.resources.ferrite >= getStorageCaps(state, home.id).ferrite - 1e-6);
    });

    // 4. elevatorLiftMult
    withTempTechModifier('storage_logistics', 'elevatorLiftMult', (lv) => lv * 1.0, () => {
      const state = createCheckpointGame(2, 'AE-MOD-LIFT', 1000);
      state.tech.storage_logistics = 0;
      state.solarStation.resources = { ferrite: 0, silicates: 0, volatiles: 0 };
      const baseLift = getElevatorLiftCapPerTick(1, state).ferrite;
      state.tech.storage_logistics = 1;
      const boostedLift = getElevatorLiftCapPerTick(1, state).ferrite;
      assert.ok(boostedLift > baseLift);
      const res = tick(state, 5, 6000);
      assert.equal(res.lifted.ferrite, boostedLift);
    });

    // 5. dropPodBudgetMult
    withTempTechModifier('storage_logistics', 'dropPodBudgetMult', (lv) => lv * 1.0, () => {
      const state = createCheckpointGame(3, 'AE-MOD-DROP', 1000);
      state.tech.storage_logistics = 0;
      const baseBudget = getDropPodBudget(1, state);
      state.tech.storage_logistics = 1;
      const boostedBudget = getDropPodBudget(1, state);
      assert.ok(boostedBudget > baseBudget);
      const orbitB = state.planets[1];
      orbitB.resources = { ferrite: 0, silicates: 0, volatiles: 0 };
      const res = tick(state, 30, 31000);
      const grossSum = res.droppedGross.ferrite + res.droppedGross.silicates + res.droppedGross.volatiles;
      assert.ok(Math.abs(grossSum - boostedBudget) < 1e-6);
    });

    // 6. shipyardHullMult
    withTempTechModifier('storage_logistics', 'shipyardHullMult', (lv) => lv * 1.0, () => {
      const state = createCheckpointGame(4, 'AE-MOD-SHIP', 1000);
      state.tech.storage_logistics = 0;
      const baseHp = AstralEngine.getShipyardHullPointsPerTick(state);
      const baseEta = getShipBuildEtaSeconds(1200, baseHp);
      state.tech.storage_logistics = 1;
      const boostedHp = AstralEngine.getShipyardHullPointsPerTick(state);
      assert.ok(boostedHp > baseHp);
      const boostedEta = getShipBuildEtaSeconds(1200, boostedHp);
      assert.ok(boostedEta < baseEta);
      assert.equal(queueShipBuild(state, 'colony_ship', 1000).status, 'started');
      const res = tick(state, boostedEta, 1000 + boostedEta * 1000);
      assert.equal(res.completedShips.length, 1);
    });

    // 7. extraResearchSlots (including validateLoadedState round-trip with maxConcurrentResearch === 1)
    withTempTechModifier('silicate_extraction', 'extraResearchSlots', (lv) => (lv >= 1 ? 1 : 0), () => {
      const state = createNewGame('AE-MOD-SLOTS', 1000);
      state.maxConcurrentResearch = 1;
      state.tech.silicate_extraction = 1;
      const home = getActivePlanet(state);
      home.buildings.silicate_extractor = 3;
      assert.equal(getMaxConcurrentResearch(state), 2);
      assert.equal(startTechResearch(state, 'storage_logistics', 1000), true);
      assert.equal(startTechResearch(state, 'volatiles', 1000), true);
      assert.equal(getActiveResearchCount(state), 2);

      const reloaded = validateLoadedState(JSON.parse(serializeState(state)), 2000);
      assert.ok(reloaded);
      assert.equal(reloaded.maxConcurrentResearch, 1);
      assert.equal(getMaxConcurrentResearch(reloaded), 2);
      assert.equal(getActiveResearchCount(reloaded), 2);
    });
  });

  it('preserves step-size invariance across coupled overdrive, completions, uplift, drops, and blocked shipyard queue', () => {
    const start = 1000;
    const base = createCheckpointGame(4, 'AE-COUPLED-INV', start);
    const home = base.planets[0];
    const orbitB = base.planets[1];

    base.solarStation.buildings.solar_satellites = 3; // generous station power
    home.buildings.solar = 6;
    orbitB.buildings.solar = 6;
    home.buildings.ferrite_miner = 4;
    orbitB.buildings.storage_depot = 4;
    orbitB.resources = { ferrite: 0, silicates: 0, volatiles: 0 };

    // Start off-boundary planet, station, and tech jobs
    const depDur = getBuildingDuration(orbitB, 'ferrite_miner');
    orbitB.activeBuilds.ferrite_miner = { progress: depDur - 13.7, duration: depDur, targetLevel: orbitB.buildings.ferrite_miner + 1 };
    const satDur = getStationBuildingDuration(base, 'solar_satellites');
    base.solarStation.activeBuilds.solar_satellites = { progress: satDur - 41.9, duration: satDur, targetLevel: base.solarStation.buildings.solar_satellites + 1 };
    const techDef = TECH_DEFS.storage_logistics;
    base.tech.storage_logistics = 0;
    const techDur = techDef.getDuration(0);
    base.activeTechBuilds.storage_logistics = { progress: techDur - 27.3, duration: techDur, targetLevel: 1 };

    // Simultaneous Overdrive gain + multi-planet decay across zero crossings
    home.overdrive = { ferrite_miner: 0.22, silicate_extractor: 0, volatile_harvester: 0 };
    orbitB.overdrive = { ferrite_miner: 0.15, silicate_extractor: 0, volatile_harvester: 0 };
    assert.equal(setOverdriveTarget(base, orbitB.id, 'silicate_extractor'), true);

    // Queue starts resource-blocked on Ferrite until Space Elevator uplift pushes stock to 2000
    base.solarStation.resources = { ferrite: 1995, silicates: 2400, volatiles: 4800 };
    assert.equal(queueShipBuild(base, 'colony_ship', start).status, 'waiting_resources');
    assert.equal(queueShipBuild(base, 'colony_ship', start).status, 'waiting_resources');

    const bulk = cloneStateWithOverdrive(base);
    const stepped = cloneStateWithOverdrive(base);

    const totalSec = 300;
    const rBulk = tick(bulk, totalSec, start + totalSec * 1000);

    const pattern = [0.37, 1.13, 2.71, 4.9, 0.89, 7.3, 12.11, 3.33, 6.26];
    let elapsed = 0;
    let i = 0;
    const acc = { dropCycles: 0, completedShips: 0, completedBuildings: 0, completedTechs: 0, completedStationBuildings: 0 };
    while (elapsed < totalSec - 1e-12) {
      const dt = Math.min(pattern[i++ % pattern.length], totalSec - elapsed);
      elapsed += dt;
      const r = tick(stepped, dt, start + elapsed * 1000);
      acc.dropCycles += r.dropCycles;
      acc.completedShips += r.completedShips.length;
      acc.completedBuildings += r.completedBuildings.length;
      acc.completedTechs += r.completedTechs.length;
      acc.completedStationBuildings += r.completedStationBuildings.length;
    }

    assert.ok(rBulk.dropCycles >= 2);
    assert.equal(acc.dropCycles, rBulk.dropCycles);
    assert.equal(acc.completedBuildings, rBulk.completedBuildings.length);
    assert.equal(acc.completedTechs, rBulk.completedTechs.length);
    assert.equal(acc.completedStationBuildings, rBulk.completedStationBuildings.length);
    assert.equal(acc.completedShips, rBulk.completedShips.length);
    assert.equal(stepped.tickCount, bulk.tickCount);
    assert.ok(Math.abs(stepped.tickAccumulator - bulk.tickAccumulator) < 1e-6);
    assert.ok(Math.abs(stepped.solarStation.dropProgressSeconds - bulk.solarStation.dropProgressSeconds) < 1e-6);
    assert.deepEqual(stepped.tech, bulk.tech);
    assert.deepEqual(stepped.solarStation.buildings, bulk.solarStation.buildings);
    assert.deepEqual(stepped.solarStation.ships, bulk.solarStation.ships);
    assert.deepEqual(stepped.solarStation.shipQueue, bulk.solarStation.shipQueue);
    assert.deepEqual(stepped.solarStation.activeShipBuild, bulk.solarStation.activeShipBuild);
    for (const key of ['ferrite', 'silicates', 'volatiles']) {
      assert.ok(Math.abs(stepped.solarStation.resources[key] - bulk.solarStation.resources[key]) < 1e-6);
      bulk.planets.forEach((p, idx) => {
        assert.ok(Math.abs(stepped.planets[idx].resources[key] - p.resources[key]) < 1e-6);
      });
    }
    bulk.planets.forEach((p, idx) => {
      assert.deepEqual(stepped.planets[idx].buildings, p.buildings);
      for (const bId of Object.keys(p.overdrive)) {
        assert.ok(Math.abs(stepped.planets[idx].overdrive[bId] - p.overdrive[bId]) < 1e-6);
      }
    });
  });

  it('enforces multi-planet building prereqs (count > 1), array prereqs, and legacy migration edge cases', () => {
    const state = createCheckpointGame(3, 'AE-PREREQ-MP', 1000);
    const home = state.planets[0];
    const orbitB = state.planets[1];
    home.buildings.space_elevator = 3; // high level on 1 planet does NOT satisfy count: 2
    orbitB.buildings.space_elevator = 0;

    assert.equal(isTechPrereqMet(state, 'orbital_shipyard'), false);
    const lockedStatus = getTechPrereqStatus(state, 'orbital_shipyard');
    assert.equal(lockedStatus.buildings[0].currentCount, 1);
    assert.equal(lockedStatus.buildings[0].requiredCount, 2);
    assert.equal(lockedStatus.buildings[0].met, false);
    assert.equal(getTechNodeState(state, 'orbital_shipyard').isFrontierLocked, true);

    orbitB.buildings.space_elevator = 1;
    assert.equal(isTechPrereqMet(state, 'orbital_shipyard'), true);
    assert.equal(getTechNodeState(state, 'orbital_shipyard').isFrontierLocked, false);

    // Array-form requiresBuilding must satisfy all entries
    const origReq = TECH_DEFS.storage_logistics.requiresBuilding;
    try {
      TECH_DEFS.storage_logistics.requiresBuilding = [
        { id: 'ferrite_miner', level: 2 },
        { id: 'silicate_extractor', level: 2 }
      ];
      state.tech.silicate_extraction = 1;
      home.buildings.ferrite_miner = 2;
      home.buildings.silicate_extractor = 1;
      orbitB.buildings.silicate_extractor = 0;
      assert.equal(isTechPrereqMet(state, 'storage_logistics'), false);
      orbitB.buildings.silicate_extractor = 2;
      assert.equal(isTechPrereqMet(state, 'storage_logistics'), true);
    } finally {
      TECH_DEFS.storage_logistics.requiresBuilding = origReq;
    }

    // Legacy silicates_and_storage progress > 420 clamps and completes cleanly on next tick
    const clampedSave = createNewGame('AE-MIG-CLAMP', 1000);
    clampedSave.tech = { silicates_and_storage: false, volatiles: false, space_elevator: false };
    clampedSave.activeTechBuilds = { silicates_and_storage: { progress: 500, duration: 630 } };
    const loadedClamp = validateLoadedState(JSON.parse(JSON.stringify(clampedSave)), 2000);
    assert.equal(loadedClamp.activeTechBuilds.silicate_extraction.duration, 420);
    assert.equal(loadedClamp.activeTechBuilds.silicate_extraction.progress, 420);
    const done = tick(loadedClamp, 1, 3000);
    assert.deepEqual(done.completedTechs, [{ id: 'silicate_extraction', level: 1 }]);

    // Legacy silicates_and_storage: true drops stale in-flight job
    const staleSave = createNewGame('AE-MIG-STALE', 1000);
    staleSave.tech = { silicates_and_storage: true, volatiles: false, space_elevator: false };
    staleSave.activeTechBuilds = { silicates_and_storage: { progress: 200, duration: 630 } };
    const loadedStale = validateLoadedState(JSON.parse(JSON.stringify(staleSave)), 2000);
    assert.equal(loadedStale.tech.silicate_extraction, 1);
    assert.equal(loadedStale.activeTechBuilds.silicate_extraction, undefined);
  });

  it('sanitizes duplicate/unsorted multi-planet saves, reconciles milestoneWon, and guards negative clock skew', () => {
    const raw = createCheckpointGame(3, 'AE-HOSTILE-MP', 1000);
    const planetA = JSON.parse(JSON.stringify(raw.planets[0]));
    const planetB = JSON.parse(JSON.stringify(raw.planets[1]));
    planetA.resources.ferrite = 999;
    const dupA = JSON.parse(JSON.stringify(planetA));
    dupA.resources.ferrite = 111;

    raw.planets = [planetB, planetA, dupA];
    raw.milestoneWon = true;
    raw.solarStation.unlocked = false;

    const clean = validateLoadedState(raw, 5000);
    assert.ok(clean);
    assert.equal(clean.planets.length, 2);
    assert.equal(clean.planets[0].id, planetA.id);
    assert.equal(clean.planets[1].id, planetB.id);
    assert.equal(clean.planets[0].resources.ferrite, 999);
    assert.equal(clean.solarStation.unlocked, true);

    // maybeCompleteMilestone resolves starter planet even when placed after another planet
    const unordered = createNewGame('AE-STARTER-FIND', 1000);
    const starter = unordered.planets[0];
    starter.buildings.solar = 5;
    starter.buildings.space_elevator = 1;
    starter.elevatorEnabled = false;
    const other = createColonizedPlanet({ ...unordered.galaxy.systems[0].planets[1], systemIndex: 0 });
    unordered.planets = [other, starter];
    assert.equal(unordered.milestoneWon, false);
    setSpaceElevatorEnabled(unordered, true, starter.id, 2000);
    assert.equal(unordered.milestoneWon, true);
    assert.equal(unordered.solarStation.unlocked, true);

    // Negative clock skew in simulateOfflineProgress
    const skewState = createCheckpointGame(2, 'AE-NEG-SKEW', 100_000);
    const beforeFer = skewState.planets[0].resources.ferrite;
    const report = simulateOfflineProgress(skewState, 40_000);
    assert.equal(report.elapsedSec, 0);
    assert.equal(report.capped, false);
    assert.equal(skewState.planets[0].resources.ferrite, beforeFer);
    assert.equal(skewState.lastTickAt, 40_000);
  });

  it('handles mid-tick planetary brownout onset and recovery across 5s boundaries with Overdrive and uplift', () => {
    // Onset at t=7s: t=5s lifts with Overdrive, then t=7s pushes demand > supply, clearing Overdrive and halting uplift
    const onset = createCheckpointGame(2, 'AE-BO-ONSET', 1000);
    const oHome = getActivePlanet(onset);
    const oCap = getUnifiedStorageCap(oHome.buildings.storage_depot, onset);
    oHome.multipliers = { power: 1, ferrite: 1, silicates: 1, volatiles: 1 };
    oHome.buildings.solar = 2; // 3 + 2.25*15 = 37 MW
    oHome.buildings.ferrite_miner = 3; // 12 MW
    oHome.buildings.silicate_extractor = 0; // upgrade at t=7s adds 6 MW -> 38 > 37 MW
    oHome.buildings.volatile_harvester = 0;
    oHome.buildings.space_elevator = 1; // 20 MW (total 32 MW before t=7s)
    oHome.elevatorEnabled = true;
    oHome.resources = { ferrite: oCap, silicates: oCap, volatiles: oCap };
    onset.solarStation.resources = { ferrite: 0, silicates: 0, volatiles: 0 };
    oHome.overdrive = { ferrite_miner: 0.30, silicate_extractor: 0, volatile_harvester: 0 };
    assert.equal(setOverdriveTarget(onset, oHome.id, 'ferrite_miner'), true);
    const silDur = getBuildingDuration(oHome, 'silicate_extractor');
    oHome.activeBuilds.silicate_extractor = { progress: silDur - 7, duration: silDur, targetLevel: 1 };

    const oneTickLift = getElevatorLiftCapPerTick(1, onset).ferrite;
    const rOnset = tick(onset, 20, 21000);
    assert.equal(isPlanetBrownout(onset, oHome.id), true);
    assert.equal(getBuildingOverdrive(onset, 'ferrite_miner', oHome.id), 0);
    assert.equal(onset.overdriveTarget, null);
    assert.equal(rOnset.lifted.ferrite, oneTickLift);

    // Recovery at t=7s: t=5s is in brownout (0 lift), t=10s, 15s, 20s lift normally (3 ticks)
    const rec = createCheckpointGame(2, 'AE-BO-REC', 1000);
    const rHome = getActivePlanet(rec);
    const rCap = getUnifiedStorageCap(rHome.buildings.storage_depot, rec);
    rHome.multipliers = { power: 1, ferrite: 1, silicates: 1, volatiles: 1 };
    rHome.buildings.solar = 2; // 37 MW
    rHome.buildings.ferrite_miner = 3; // 12 MW
    rHome.buildings.silicate_extractor = 1; // 6 MW
    rHome.buildings.volatile_harvester = 0;
    rHome.buildings.space_elevator = 1; // 20 MW -> 38 > 37 MW brownout
    rHome.elevatorEnabled = true;
    rHome.resources = { ferrite: rCap, silicates: rCap, volatiles: rCap };
    rec.solarStation.resources = { ferrite: 0, silicates: 0, volatiles: 0 };
    const solDur = getBuildingDuration(rHome, 'solar');
    rHome.activeBuilds.solar = { progress: solDur - 7, duration: solDur, targetLevel: 3 };

    const rRec = tick(rec, 20, 21000);
    assert.equal(isPlanetBrownout(rec, rHome.id), false);
    assert.equal(rRec.lifted.ferrite, oneTickLift * 3);
  });
});

describe('AstralEngine — Rapid Fabrication (Construction & Slipway Rush)', () => {
  it('enforces pure tech-only DAG gating and planar layer ordering across depths 3-5', () => {
    assert.equal(TECH_DEPTH.surface_auto_fabrication, 3);
    assert.equal(TECH_DEPTH.zero_g_swarm_assembly, 4);
    assert.equal(TECH_DEPTH.slipway_flash_welding, 5);
    assert.deepEqual(Array.from(TECH_LAYERS[3]), ['orbital_drop_pods', 'surface_auto_fabrication']);
    assert.deepEqual(Array.from(TECH_LAYERS[4]), ['orbital_shipyard', 'zero_g_swarm_assembly']);
    assert.deepEqual(Array.from(TECH_LAYERS[5]), ['slipway_flash_welding']);

    // Zero building/planet prerequisites required once parent tech(s) are met
    const state = createNewGame('AE-RF-DAG', 1000);
    state.tech.space_elevator = 1;
    assert.equal(isTechPrereqMet(state, 'surface_auto_fabrication'), true);
    assert.equal(canResearchTech(state, 'surface_auto_fabrication'), true);

    // Convergence gate on zero_g_swarm_assembly: one parent alone is frontier-locked
    state.tech.surface_auto_fabrication = 1;
    assert.equal(isTechAnyParentMet(state, 'zero_g_swarm_assembly'), true);
    assert.equal(isTechParentsMet(state, 'zero_g_swarm_assembly'), false);
    assert.equal(getTechNodeState(state, 'zero_g_swarm_assembly').isFrontierLocked, true);
    assert.equal(canResearchTech(state, 'zero_g_swarm_assembly'), false);

    state.tech.orbital_drop_pods = 1;
    assert.equal(isTechPrereqMet(state, 'zero_g_swarm_assembly'), true);
    assert.equal(canResearchTech(state, 'zero_g_swarm_assembly'), true);

    // Convergence gate on slipway_flash_welding: requires both zero_g_swarm_assembly and orbital_shipyard
    state.tech.zero_g_swarm_assembly = 1;
    assert.equal(isTechParentsMet(state, 'slipway_flash_welding'), false);
    assert.equal(getTechNodeState(state, 'slipway_flash_welding').isFrontierLocked, true);
    assert.equal(canResearchTech(state, 'slipway_flash_welding'), false);

    state.tech.orbital_shipyard = 1;
    assert.equal(isTechPrereqMet(state, 'slipway_flash_welding'), true);
    assert.equal(canResearchTech(state, 'slipway_flash_welding'), true);
  });

  it('prices terrestrial and station rushes proportionally, isolates pools, gates by tech, and halves remaining time repeatedly', () => {
    // Terrestrial starterCost build (Space Elevator Lv 0 -> Lv 1)
    const tState = createCheckpointGame(1, 'AE-RF-TERR', 1000);
    const home = getActivePlanet(tState);
    const elevCost = BUILDING_DEFS.space_elevator.getCost(0);
    assert.equal(startBuildingUpgrade(tState, 'space_elevator', 1000), true);
    // Refill surface vaults so affordability isn't blocking, keep station empty
    home.resources = { ...elevCost };
    tState.solarStation.resources = { ferrite: 0, silicates: 0, volatiles: 0 };

    // Blocked while tech locked (unless unlockAll)
    const lockedQuote = getBuildingRushQuote(tState, 'space_elevator', false, home.id);
    assert.equal(lockedQuote.unlocked, false);
    assert.equal(lockedQuote.canRush, false);
    assert.equal(lockedQuote.reason, 'tech_locked');
    assert.equal(rushBuildingUpgrade(tState, 'space_elevator', 1000, false, home.id), false);
    assert.deepEqual(home.resources, elevCost);

    const previewQuote = getBuildingRushQuote(tState, 'space_elevator', true, home.id);
    assert.equal(previewQuote.unlocked, true);
    assert.equal(previewQuote.canRush, true);
    assert.deepEqual(previewQuote.displayCost, elevCost);

    // Unlock tech and rush starterCost build at 0% progress
    tState.tech.surface_auto_fabrication = 1;
    const origDur = home.activeBuilds.space_elevator.duration;
    assert.equal(rushBuildingUpgrade(tState, 'space_elevator', 1000, false, home.id), true);
    assert.deepEqual(home.resources, { ferrite: 0, silicates: 0, volatiles: 0 });
    assert.ok(Math.abs((origDur - home.activeBuilds.space_elevator.progress) - origDur / 2) < 1e-6);

    // Polynomial Lv 1 -> Lv 2 terrestrial build + repeated halving + partial tick rounding
    const pState = createCheckpointGame(2, 'AE-RF-POLY', 1000);
    const pHome = getActivePlanet(pState);
    pState.tech.surface_auto_fabrication = 1;
    pHome.buildings.volatile_harvester = 1;
    const volBaseCost = BUILDING_DEFS.volatile_harvester.getCost(1);
    const volDur = BUILDING_DEFS.volatile_harvester.getDuration(1);
    pHome.resources = { ferrite: 5000, silicates: 5000, volatiles: 5000 };
    pState.solarStation.resources = { ferrite: 1000, silicates: 1000, volatiles: 1000 };
    assert.equal(startBuildingUpgrade(pState, 'volatile_harvester', 1000), true);
    const afterStart = { ...pHome.resources };

    // First rush at 0% progress matches polynomial base cost
    const q1 = getBuildingRushQuote(pState, 'volatile_harvester', false, pHome.id);
    assert.deepEqual(q1.displayCost, volBaseCost);
    assert.equal(rushBuildingUpgrade(pState, 'volatile_harvester', 1000, false, pHome.id), true);
    for (const k of RESOURCE_KEYS) {
      assert.equal(pHome.resources[k], afterStart[k] - volBaseCost[k]);
    }
    assert.deepEqual(pState.solarStation.resources, { ferrite: 1000, silicates: 1000, volatiles: 1000 });

    // Second rush at exact 50% progress scales proportionally with nearest-integer rounding
    const expectedQ2 = Object.fromEntries(
      Object.entries(volBaseCost).map(([k, v]) => [k, roundWhole(v * 0.5)])
    );
    const q2 = getBuildingRushQuote(pState, 'volatile_harvester', false, pHome.id);
    assert.deepEqual(q2.displayCost, expectedQ2);
    const beforeQ2 = { ...pHome.resources };
    assert.equal(rushBuildingUpgrade(pState, 'volatile_harvester', 1000, false, pHome.id), true);
    for (const k of RESOURCE_KEYS) {
      assert.equal(pHome.resources[k], beforeQ2[k] - expectedQ2[k]);
    }
    assert.ok(Math.abs((volDur - pHome.activeBuilds.volatile_harvester.progress) - volDur / 4) < 1e-6);

    // Station build rush uses Orbital Storage and zero_g_swarm_assembly
    const sState = createCheckpointGame(4, 'AE-RF-STAT', 1000);
    const sHome = sState.planets[0];
    sState.solarStation.resources = { ferrite: 20000, silicates: 20000, volatiles: 5000 };
    const syCost = STATION_BUILDING_DEFS.shipyard.getCost(1);
    assert.equal(startStationBuildingUpgrade(sState, 'shipyard', 1000), true);
    const orbAfterStart = { ...sState.solarStation.resources };
    const homeBefore = { ...sHome.resources };
    assert.equal(getStationBuildingRushQuote(sState, 'shipyard').reason, 'tech_locked');
    assert.equal(rushStationBuildingUpgrade(sState, 'shipyard', 1000), false);

    sState.tech.zero_g_swarm_assembly = 1;
    const sDur = sState.solarStation.activeBuilds.shipyard.duration;
    // Advance 25% so remaining ratio is 0.75
    sState.solarStation.activeBuilds.shipyard.progress = sDur * 0.25;
    const sq = getStationBuildingRushQuote(sState, 'shipyard');
    const expectedStationCost = Object.fromEntries(
      Object.entries(syCost).map(([k, v]) => [k, roundWhole(v * 0.75)])
    );
    assert.deepEqual(sq.displayCost, expectedStationCost);
    assert.equal(rushStationBuildingUpgrade(sState, 'shipyard', 1000), true);
    for (const k of Object.keys(expectedStationCost)) {
      assert.equal(sState.solarStation.resources[k], orbAfterStart[k] - expectedStationCost[k]);
    }
    assert.deepEqual(sHome.resources, homeBefore);
    assert.ok(Math.abs((sDur - sState.solarStation.activeBuilds.shipyard.progress) - sDur * 0.375) < 1e-6);
  });

  it('blocks <= 5s tail-end and all-zero rounded rushes while omitting zero-rounded minor resources', () => {
    const state = createCheckpointGame(2, 'AE-RF-EDGE', 1000);
    const home = getActivePlanet(state);
    state.tech.surface_auto_fabrication = 1;
    home.buildings.volatile_harvester = 1;
    home.resources = { ferrite: 5000, silicates: 5000, volatiles: 5000 };
    assert.equal(startBuildingUpgrade(state, 'volatile_harvester', 1000), true);

    const job = home.activeBuilds.volatile_harvester;
    const beforeCutoff = { ...home.resources };

    // Exact <= 5s threshold rejects with zero mutation even when cost > 0
    job.progress = job.duration - RUSH_MIN_REMAINING_SECONDS;
    const qExact = getBuildingRushQuote(state, 'volatile_harvester', false, home.id);
    assert.equal(qExact.belowThreshold, true);
    assert.ok(qExact.totalCost > 0);
    assert.equal(qExact.canRush, false);
    assert.equal(qExact.reason, 'below_threshold');
    assert.equal(rushBuildingUpgrade(state, 'volatile_harvester', 1000, false, home.id), false);
    assert.deepEqual(home.resources, beforeCutoff);

    // Artificially stretched duration where remainingSeconds > 5s but all costs round to 0
    job.duration = 1_000_000;
    job.progress = job.duration - 10;
    const qZero = getBuildingRushQuote(state, 'volatile_harvester', false, home.id);
    assert.equal(qZero.belowThreshold, false);
    assert.equal(qZero.totalCost, 0);
    assert.equal(qZero.canRush, false);
    assert.equal(qZero.reason, 'zero_cost');
    assert.equal(rushBuildingUpgrade(state, 'volatile_harvester', 1000, false, home.id), false);
    assert.deepEqual(home.resources, beforeCutoff);

    // Minor resource rounds to 0 while ferrite stays >= 1: allowed and omitted from displayCost
    // volatile_harvester Lv 1->2 cost: 714 Fer, 459 Sil, 204 Vol; at ratio 0.002 -> Fer=1, Sil=1, Vol=0
    job.duration = 10_000;
    job.progress = job.duration - 20;
    const qPartial = getBuildingRushQuote(state, 'volatile_harvester', false, home.id);
    assert.equal(qPartial.cost.volatiles, 0);
    assert.equal(Object.prototype.hasOwnProperty.call(qPartial.displayCost, 'volatiles'), false);
    assert.ok(qPartial.displayCost.ferrite >= 1);
    assert.equal(qPartial.canRush, true);
    assert.equal(rushBuildingUpgrade(state, 'volatile_harvester', 1000, false, home.id), true);
    assert.equal(home.resources.volatiles, beforeCutoff.volatiles);
    assert.equal(home.resources.ferrite, beforeCutoff.ferrite - qPartial.displayCost.ferrite);
    assert.equal(home.resources.silicates, beforeCutoff.silicates - qPartial.displayCost.silicates);
  });

  it('rushes active Shipyard vessels by remaining HP, stays brownout-invariant, and preserves 5s-tick rollover', () => {
    const state = createCheckpointGame(4, 'AE-RF-SHIP', 1000);
    state.tech.slipway_flash_welding = 1;
    state.solarStation.resources = { ferrite: 0, silicates: 0, volatiles: 0 };

    // Idle slipway and unpaid waiting_resources queue cannot be rushed
    assert.equal(getShipRushQuote(state).reason, 'inactive');
    assert.equal(rushShipBuild(state, 1000), false);
    assert.equal(queueShipBuild(state, 'colony_ship', 1000).status, 'waiting_resources');
    assert.equal(getShipRushQuote(state).reason, 'inactive');
    assert.equal(rushShipBuild(state, 1000), false);

    // Fund and start ship #1 (ship #2 remains queued)
    state.solarStation.resources = { ferrite: 8000, silicates: 8000, volatiles: 8000 };
    assert.equal(tick(state, 5, 6000).completedShips.length, 0);
    assert.ok(state.solarStation.activeShipBuild);
    assert.equal(queueShipBuild(state, 'colony_ship', 6000).status, 'queued');

    // Brownout invariance: rush cost depends strictly on remHP / totalHP
    const active = state.solarStation.activeShipBuild;
    active.hullPoints = 300; // remHP = 900 / 1200 -> 0.75
    const quoteFullPower = getShipRushQuote(state);
    const savedDropEnabled = state.solarStation.dropPodsEnabled;
    state.solarStation.buildings.orbital_drop_pods = 3; // force station brownout
    state.solarStation.dropPodsEnabled = true;
    assert.equal(getStationPowerState(state).isBrownout, true);
    const quoteBrownout = getShipRushQuote(state);
    assert.deepEqual(quoteBrownout.displayCost, quoteFullPower.displayCost);
    assert.equal(quoteBrownout.hpGain, Math.ceil(900 / 2));

    // Stalled (0 HP/5s) blocks only at remHP <= 1
    state.solarStation.buildings.solar_satellites = 0; // 10 MW / 65 MW -> still >0? test exact 0 HP/tick edge
    state.solarStation.buildings.orbital_drop_pods = 100;
    assert.equal(getShipyardHullPointsPerTick(state), 0);
    active.hullPoints = active.totalHullPoints - 1;
    assert.equal(getShipRushQuote(state).reason, 'below_threshold');
    assert.equal(rushShipBuild(state, 6000), false);

    // Restore normal power (Shipyard Lv 1 = 10 HP/5s)
    state.solarStation.buildings.solar_satellites = 1;
    state.solarStation.buildings.orbital_drop_pods = 1;
    state.solarStation.dropPodsEnabled = savedDropEnabled;
    const hpPerTick = getShipyardHullPointsPerTick(state);
    assert.ok(hpPerTick >= 2);

    // At remHP === hpPerTick (ETA === 5s), rush is disabled
    active.hullPoints = active.totalHullPoints - hpPerTick;
    const qAtTick = getShipRushQuote(state);
    assert.equal(qAtTick.belowThreshold, true);
    assert.equal(qAtTick.canRush, false);
    assert.equal(rushShipBuild(state, 6000), false);

    // At remHP === hpPerTick + 1 (ETA === 10s), rush succeeds and leaves hullPoints strictly < totalHullPoints
    active.hullPoints = active.totalHullPoints - (hpPerTick + 1);
    const expectedGain = Math.ceil((hpPerTick + 1) / 2);
    const orbBefore = { ...state.solarStation.resources };
    const qJustAbove = getShipRushQuote(state);
    assert.equal(qJustAbove.canRush, true);
    assert.equal(qJustAbove.hpGain, expectedGain);
    assert.equal(rushShipBuild(state, 6000), true);
    assert.ok(active.hullPoints < active.totalHullPoints);
    for (const k of Object.keys(qJustAbove.displayCost)) {
      assert.equal(state.solarStation.resources[k], orbBefore[k] - qJustAbove.displayCost[k]);
    }

    // Next 5s tick completes ship #1 and rolls leftover HP cleanly into queued ship #2
    const shipsBefore = state.solarStation.ships.colony_ship;
    const expectedRollover = hpPerTick - (active.totalHullPoints - active.hullPoints);
    const res = tick(state, 5, 11000);
    assert.equal(res.completedShips.length, 1);
    assert.equal(state.solarStation.ships.colony_ship, shipsBefore + 1);
    assert.ok(state.solarStation.activeShipBuild);
    assert.equal(state.solarStation.activeShipBuild.hullPoints, expectedRollover);
  });

  it('backfills missing Rapid Fabrication techs in v2 saves and resets them on checkpoint re-application', () => {
    const legacy = JSON.parse(serializeState(createCheckpointGame(4, 'AE-RF-MIG', 1000)));
    delete legacy.tech.surface_auto_fabrication;
    delete legacy.tech.zero_g_swarm_assembly;
    delete legacy.tech.slipway_flash_welding;

    const loaded = validateLoadedState(legacy, 2000);
    assert.ok(loaded);
    assert.equal(loaded.tech.surface_auto_fabrication, 0);
    assert.equal(loaded.tech.zero_g_swarm_assembly, 0);
    assert.equal(loaded.tech.slipway_flash_welding, 0);

    // Dirty state re-applying checkpoints 1-4 must clear all 3 Rapid Fabrication techs
    for (const cpId of [1, 2, 3, 4]) {
      loaded.tech.surface_auto_fabrication = 1;
      loaded.tech.zero_g_swarm_assembly = 1;
      loaded.tech.slipway_flash_welding = 1;
      assert.equal(applyCheckpoint(loaded, cpId, 3000), true);
      assert.equal(loaded.tech.surface_auto_fabrication, 0);
      assert.equal(loaded.tech.zero_g_swarm_assembly, 0);
      assert.equal(loaded.tech.slipway_flash_welding, 0);
    }
  });
});

describe('AstralEngine — Research Overdrive & researchSpeedMult Pipeline', () => {
  it('charges only while research is active, caps cleanly, and decays steadily at 1%/s independent of extractor overdrive', () => {
    const state = createCheckpointGame(2, 'AE-RO-INDEP', 1000);
    const home = getActivePlanet(state);

    // Idle research does NOT charge researchOverdrive
    assert.equal(setResearchOverdriveActive(state, true), true);
    assert.equal(isResearchOverdriveCharging(state), false);
    tick(state, 30, 31_000);
    assert.equal(getResearchOverdrive(state), 0);

    // Starting research begins charging at +RESEARCH_OVERDRIVE_GAIN_RATE up to RESEARCH_OVERDRIVE_MAX
    state.tech.space_elevator = 1;
    assert.equal(startTechResearch(state, 'surface_auto_fabrication', 31_000), true);
    assert.equal(isResearchOverdriveCharging(state), true);
    tick(state, 20, 51_000);
    assert.ok(Math.abs(getResearchOverdrive(state) - Math.min(RESEARCH_OVERDRIVE_MAX, 20 * RESEARCH_OVERDRIVE_GAIN_RATE)) < 1e-6);

    // Charging beyond time-to-cap clamps cleanly at RESEARCH_OVERDRIVE_MAX
    tick(state, 60, 111_000);
    assert.ok(Math.abs(getResearchOverdrive(state) - RESEARCH_OVERDRIVE_MAX) < 1e-6);

    // Zero cross-interaction: active research overdrive does NOT alter extractor overdrive count/decay
    home.overdrive.ferrite_miner = OVERDRIVE_MAX;
    home.overdrive.silicate_extractor = OVERDRIVE_MAX;
    assert.equal(getActiveOverdriveCount(state), 2);
    const expectedExtractorDecay = getOverdriveDecayRate(2);
    assert.ok(expectedExtractorDecay > RESEARCH_OVERDRIVE_DECAY_RATE);

    // Leaving tech map triggers steady 1%/s research decay regardless of 2 active extractors
    clearResearchOverdriveActive(state);
    tick(state, 10, 121_000);
    const expectedResearchOd = RESEARCH_OVERDRIVE_MAX - 10 * RESEARCH_OVERDRIVE_DECAY_RATE;
    assert.ok(Math.abs(getResearchOverdrive(state) - expectedResearchOd) < 1e-6);
    assert.ok(Math.abs(home.overdrive.ferrite_miner - (OVERDRIVE_MAX - 10 * expectedExtractorDecay)) < 1e-6);

    // Completing research flips charging -> false and decays at steady 1%/s
    const job = state.activeTechBuilds.surface_auto_fabrication;
    job.progress = job.duration - 2;
    state.researchOverdrive = RESEARCH_OVERDRIVE_MAX;
    setResearchOverdriveActive(state, true);
    const res = tick(state, 12, 133_000);
    assert.equal(res.completedTechs.length, 1);
    assert.equal(isResearchOverdriveCharging(state), false);
    assert.ok(getResearchOverdrive(state) < RESEARCH_OVERDRIVE_MAX);
    assert.ok(getResearchOverdrive(state) > RESEARCH_OVERDRIVE_MAX - 12 * RESEARCH_OVERDRIVE_DECAY_RATE);
  });

  it('maintains analytical step-size invariance across ramp, cap, completion, and decay while accelerating ETA countdown', () => {
    const start = 1000;
    const base = createNewGame('AE-RO-INV', start);
    base.tech.space_elevator = 1;
    assert.equal(startTechResearch(base, 'surface_auto_fabrication', start), true);
    const job = base.activeTechBuilds.surface_auto_fabrication;
    job.progress = job.duration - 95;
    base.researchOverdrive = 0.25;
    setResearchOverdriveActive(base, true);

    const etaStart = getTechRemainingEtaSeconds(base, job);
    const bulk = JSON.parse(JSON.stringify(base));
    bulk.researchOverdrive = base.researchOverdrive;
    bulk.researchOverdriveActive = true;
    const stepped = JSON.parse(JSON.stringify(base));
    stepped.researchOverdrive = base.researchOverdrive;
    stepped.researchOverdriveActive = true;

    // 1. Ramp to cap and hold (40s)
    tick(bulk, 40, start + 40_000);
    const pattern = [0.37, 1.13, 2.71, 4.9, 6.26];
    let elapsed = 0;
    let i = 0;
    while (elapsed < 40 - 1e-12) {
      const dt = Math.min(pattern[i++ % pattern.length], 40 - elapsed);
      elapsed += dt;
      tick(stepped, dt, start + elapsed * 1000);
    }
    assert.ok(Math.abs(bulk.researchOverdrive - stepped.researchOverdrive) < 1e-6);
    assert.ok(Math.abs(bulk.activeTechBuilds.surface_auto_fabrication.progress - stepped.activeTechBuilds.surface_auto_fabrication.progress) < 1e-6);

    // ETA must drop strictly faster than 1s per 1s real time while overdriving
    const etaAfterBoost = getTechRemainingEtaSeconds(bulk, bulk.activeTechBuilds.surface_auto_fabrication);
    assert.ok(etaStart - etaAfterBoost > 40 + 10, `Expected ETA drop > 50s in 40s, got ${etaStart - etaAfterBoost}`);

    // 2. Deactivating overdrive does NOT cause ETA to jump upward, and decays identically under stepping
    clearResearchOverdriveActive(bulk);
    clearResearchOverdriveActive(stepped);
    assert.equal(getTechRemainingEtaSeconds(bulk, bulk.activeTechBuilds.surface_auto_fabrication), etaAfterBoost);

    // Run through mid-ramp completion and decay to zero (80s total)
    const rBulk = tick(bulk, 80, start + 120_000);
    let rSteppedDone = 0;
    let rem = 80;
    while (rem > 1e-12) {
      const dt = Math.min(pattern[i++ % pattern.length], rem);
      rem -= dt;
      elapsed += dt;
      rSteppedDone += tick(stepped, dt, start + elapsed * 1000).completedTechs.length;
    }
    assert.equal(rBulk.completedTechs.length, 1);
    assert.equal(rSteppedDone, 1);
    assert.ok(Math.abs(bulk.researchOverdrive - stepped.researchOverdrive) < 1e-6);
  });

  it('stacks future researchSpeedMult techs multiplicatively with overdrive and strips ephemeral fields on save/offline', () => {
    const def = TECH_DEFS.storage_logistics;
    const origKey = def.modifierKey;
    const origGetBonus = def.getBonus;
    try {
      def.modifierKey = 'researchSpeedMult';
      def.getBonus = (lv) => lv * 1.0;

      const state = createNewGame('AE-RO-SPEED', 1000);
      state.tech.storage_logistics = 1; // 2x researchSpeedMult
      state.tech.space_elevator = 1;

      const baseDur = getTechDuration(state, 'surface_auto_fabrication');
      assert.equal(getResearchSpeedMult(state), 2);
      assert.equal(getTechEffectiveDuration(state, 'surface_auto_fabrication'), baseDur / 2);

      assert.equal(startTechResearch(state, 'surface_auto_fabrication', 1000), true);
      const job = state.activeTechBuilds.surface_auto_fabrication;
      assert.equal(getTechRemainingEtaSeconds(state, job), baseDur / 2);

      state.researchOverdrive = 0.5;
      assert.equal(getResearchSpeedMultiplier(state), 3); // 2x * (1 + 0.5)

      // 10s at fixed 3x speed (max overdrive held) advances progress by 30s and drops ETA by 15s
      setResearchOverdriveActive(state, true);
      tick(state, 10, 11_000);
      assert.ok(Math.abs(job.progress - 30) < 1e-6);
      assert.ok(Math.abs(getTechRemainingEtaSeconds(state, job) - (baseDur / 2 - 15)) < 1e-6);

      // Serialization omits ephemeral research overdrive fields; reload resets them cleanly
      const rawJson = serializeState(state);
      assert.equal(rawJson.includes('researchOverdrive'), false);
      const reloaded = validateLoadedState(JSON.parse(rawJson), 12_000);
      assert.equal(getResearchOverdrive(reloaded), 0);
      assert.equal(reloaded.researchOverdriveActive, false);

      // Offline simulation resets research overdrive without awarding offline overdrive bonus
      const offStart = 10_000;
      const offState = createNewGame('AE-RO-OFF', offStart);
      offState.tech.space_elevator = 1;
      assert.equal(startTechResearch(offState, 'surface_auto_fabrication', offStart), true);
      offState.researchOverdrive = RESEARCH_OVERDRIVE_MAX;
      setResearchOverdriveActive(offState, true);
      simulateOfflineProgress(offState, offStart + 60_000);
      assert.equal(getResearchOverdrive(offState), 0);
      assert.equal(offState.researchOverdriveActive, false);
      assert.ok(Math.abs(offState.activeTechBuilds.surface_auto_fabrication.progress - 60) < 1e-6);
    } finally {
      if (origKey === undefined) delete def.modifierKey;
      else def.modifierKey = origKey;
      if (origGetBonus === undefined) delete def.getBonus;
      else def.getBonus = origGetBonus;
    }
  });
});




