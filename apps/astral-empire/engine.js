/**
 * Astral Empire — Core Seeded Simulation & Economy Engine.
 * Works natively in both browser (window.AstralEngine) and Node.js / Bun (module.exports).
 */
(function () {
  'use strict';

  const SAVE_VERSION = 1;
  const SAVE_KEY = 'astral_empire_save_v1';
  const MAX_OFFLINE_SECONDS = 86400; // 24 hours
  const BASE_POWER_SUPPLY = 3.0; // Colony Lander baseline MW
  const TICK_INTERVAL_SECONDS = 5; // Resource rates are defined per 5-second tick
  const BASE_FERRITE_TRICKLE = 1.0; // Emergency trickle per 5s tick only while ferrite_miner === 0
  const BASE_STORAGE_CAP = 3400; // Unified cap across all resources at Storage Depot Lv 0 (17x base)

  const SEED_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

  const PLANET_PREFIXES = [
    'Vanguard', 'Cygnus', 'Kepler', 'Aurelia', 'Helios', 'Kestrel',
    'Meridian', 'Hyperion', 'Solace', 'Vesper', 'Talos', 'Orion',
    'Astra', 'Nereid', 'Caelum', 'Tharsis', 'Borealis', 'Zenith'
  ];

  const PLANET_ORBITS = ['a', 'b', 'c', 'd', 'e', 'f', 'g'];

  const STARTER_PLANET_MULTIPLIER = 1.2;
  const SYSTEM_MIN_PLANETS = 6;
  const SYSTEM_MAX_PLANETS = 7;
  const PLANET_BUDGET_MIN = 3.0;
  const PLANET_BUDGET_MAX = 4.0;
  const PLANET_MIN_RESOURCE_RATE = 0.5;
  const PLANET_WEIGHT_MIN = 1;
  const PLANET_WEIGHT_MAX = 100;
  const SYSTEM_MIN_RESOURCE_TOTAL = 4.0;
  const POWER_MULTIPLIER_MIN = 0.5;
  const POWER_MULTIPLIER_MAX = 2.0;

  const RESOURCE_KEYS = ['ferrite', 'silicates', 'volatiles'];

  const BUILDING_ORDER = [
    'solar',
    'storage_depot',
    'ferrite_miner',
    'silicate_extractor',
    'volatile_harvester',
    'space_elevator'
  ];

  function getUnifiedStorageCap(level) {
    const L = Math.max(0, Math.floor(Number(level) || 0));
    return BASE_STORAGE_CAP * (1 + 2 * Math.pow(L, 3));
  }

  // Default Curve B: f(n) = -1 + 4n - 3n^2 + n^3 (f(1)=1, f(2)=3, f(3)=11, f(4)=31, f(5)=69, f(6)=131)
  const DEFAULT_SCALING_COEFFS = Object.freeze([-1, 4, -3, 1]);

  const BUILDING_SCALING_COEFFS = Object.freeze({
    solar: Object.freeze([...DEFAULT_SCALING_COEFFS]),
    storage_depot: Object.freeze([...DEFAULT_SCALING_COEFFS]),
    ferrite_miner: Object.freeze([...DEFAULT_SCALING_COEFFS]),
    silicate_extractor: Object.freeze([...DEFAULT_SCALING_COEFFS]),
    volatile_harvester: Object.freeze([...DEFAULT_SCALING_COEFFS]),
    space_elevator: Object.freeze([1])
  });

  /**
   * Evaluates a polynomial with coefficients [c0, c1, c2, ...] at x:
   * c0 * x^0 + c1 * x^1 + c2 * x^2 + ...
   */
  function evaluatePolynomial(coeffs, x) {
    if (!Array.isArray(coeffs) || coeffs.length === 0) return 0;
    let total = 0;
    let power = 1;
    for (let i = 0; i < coeffs.length; i++) {
      total += coeffs[i] * power;
      power *= x;
    }
    return total;
  }

  /**
   * Calculates scaled cost (scalar or resource-map) from a polynomial coefficient array
   * and current building level L (evaluated at target level x = L + 1).
   */
  function calculatePolynomialCost(baseCost, coeffs, currentLevel) {
    const n = Math.max(0, Math.floor(Number(currentLevel) || 0)) + 1;
    const factor = Math.max(0, evaluatePolynomial(coeffs, n));
    if (typeof baseCost === 'number') {
      return Math.round(baseCost * factor);
    }
    if (!baseCost || typeof baseCost !== 'object') return {};
    const cost = {};
    for (const [key, amount] of Object.entries(baseCost)) {
      cost[key] = Math.round(amount * factor);
    }
    return cost;
  }

  const BUILDING_DEFS = {
    solar: {
      id: 'solar',
      name: 'Solar Array',
      shortDesc: 'Converts stellar irradiance into continuous MW grid capacity.',
      requiresTech: null,
      maxLevel: Infinity,
      baseOutput: 15,
      outputResource: 'power',
      powerDrawPerLevel: 0,
      scalingCoeffs: BUILDING_SCALING_COEFFS.solar,
      baseCost: { ferrite: 68 },
      baseDuration: 60,
      getCost(level) {
        return calculatePolynomialCost(this.baseCost, this.scalingCoeffs, level);
      },
      getDuration(level) {
        return calculatePolynomialCost(this.baseDuration, this.scalingCoeffs, level);
      }
    },
    storage_depot: {
      id: 'storage_depot',
      name: 'Storage Depot',
      shortDesc: 'Expands pressurized surface vaults equally for all Tier-1 resources.',
      requiresTech: 'silicates_and_storage',
      maxLevel: Infinity,
      baseOutput: 0,
      outputResource: null,
      powerDrawPerLevel: 0,
      scalingCoeffs: BUILDING_SCALING_COEFFS.storage_depot,
      baseCost: { ferrite: 204, silicates: 102 },
      baseDuration: 90,
      getCost(level) {
        return calculatePolynomialCost(this.baseCost, this.scalingCoeffs, level);
      },
      getDuration(level) {
        return calculatePolynomialCost(this.baseDuration, this.scalingCoeffs, level);
      }
    },
    ferrite_miner: {
      id: 'ferrite_miner',
      name: 'Ferrite Miner',
      shortDesc: 'Excavates dense iron-rich basalt regolith for colony structures.',
      requiresTech: null,
      maxLevel: Infinity,
      baseOutput: 2.5,
      outputResource: 'ferrite',
      powerDrawPerLevel: 4,
      scalingCoeffs: BUILDING_SCALING_COEFFS.ferrite_miner,
      baseCost: { ferrite: 102 },
      baseDuration: 90,
      getCost(level) {
        return calculatePolynomialCost(this.baseCost, this.scalingCoeffs, level);
      },
      getDuration(level) {
        return calculatePolynomialCost(this.baseDuration, this.scalingCoeffs, level);
      }
    },
    silicate_extractor: {
      id: 'silicate_extractor',
      name: 'Silicate Extractor',
      shortDesc: 'Refines crystalline sands for solar optics, storage liners, and sensors.',
      requiresTech: 'silicates_and_storage',
      maxLevel: Infinity,
      baseOutput: 1.8,
      outputResource: 'silicates',
      powerDrawPerLevel: 6,
      scalingCoeffs: BUILDING_SCALING_COEFFS.silicate_extractor,
      starterCost: { ferrite: 408 },
      baseCost: { ferrite: 170, silicates: 85 },
      baseDuration: 120,
      getCost(level) {
        if (level === 0) return { ...this.starterCost };
        return calculatePolynomialCost(this.baseCost, this.scalingCoeffs, level);
      },
      getDuration(level) {
        return calculatePolynomialCost(this.baseDuration, this.scalingCoeffs, level);
      }
    },
    volatile_harvester: {
      id: 'volatile_harvester',
      name: 'Volatile Harvester',
      shortDesc: 'Captures subsurface ice and cryo-gases for propellant and telemetry.',
      requiresTech: 'volatiles',
      maxLevel: Infinity,
      baseOutput: 1.2,
      outputResource: 'volatiles',
      powerDrawPerLevel: 8,
      scalingCoeffs: BUILDING_SCALING_COEFFS.volatile_harvester,
      starterCost: { ferrite: 680, silicates: 425 },
      baseCost: { ferrite: 238, silicates: 153, volatiles: 68 },
      baseDuration: 150,
      getCost(level) {
        if (level === 0) return { ...this.starterCost };
        return calculatePolynomialCost(this.baseCost, this.scalingCoeffs, level);
      },
      getDuration(level) {
        return calculatePolynomialCost(this.baseDuration, this.scalingCoeffs, level);
      }
    },
    space_elevator: {
      id: 'space_elevator',
      name: 'Space Elevator',
      shortDesc: 'Orbital tether linking surface industry to high orbit — completes Milestone 1.',
      requiresTech: 'space_elevator',
      maxLevel: 1,
      baseOutput: 0,
      outputResource: null,
      powerDrawPerLevel: 20,
      scalingCoeffs: BUILDING_SCALING_COEFFS.space_elevator,
      baseCost: { ferrite: 17000, silicates: 12750, volatiles: 7650 },
      baseDuration: 120,
      getCost(level) {
        if (level >= 1) return {};
        return calculatePolynomialCost(this.baseCost, this.scalingCoeffs, level);
      },
      getDuration(level) {
        if (level >= 1) return 0;
        return calculatePolynomialCost(this.baseDuration, this.scalingCoeffs, level);
      }
    }
  };

  const TECH_ORDER = ['silicates_and_storage', 'volatiles', 'space_elevator'];

  const TECH_DEFS = {
    silicates_and_storage: {
      id: 'silicates_and_storage',
      name: 'Silicate Extraction & Depot Logistics',
      shortDesc: 'Unlocks Silicate Extractor and pressurized Storage Depots.',
      unlocks: ['Silicate Extractor', 'Storage Depot'],
      requiresBuilding: { id: 'ferrite_miner', level: 3 },
      requiresTech: null,
      cost: {},
      duration: 630
    },
    volatiles: {
      id: 'volatiles',
      name: 'Cryo-Volatile Harvesting',
      shortDesc: 'Unlocks Volatile Harvester to capture ice and propellant reserves.',
      unlocks: ['Volatile Harvester'],
      requiresBuilding: { id: 'silicate_extractor', level: 3 },
      requiresTech: 'silicates_and_storage',
      cost: {},
      duration: 1260
    },
    space_elevator: {
      id: 'space_elevator',
      name: 'Space Elevator',
      shortDesc: 'Unlocks the Space Elevator — Milestone 1 victory megastructure.',
      unlocks: ['Space Elevator'],
      requiresBuilding: { id: 'volatile_harvester', level: 3 },
      requiresTech: 'volatiles',
      cost: {},
      duration: 1890
    }
  };

  const DEV_CHECKPOINTS = Object.freeze({
    1: Object.freeze({
      id: 1,
      label: 'Checkpoint 1',
      description: 'Pre-Space Elevator: all Tier-1 extractors and Storage Depot Lv 3, all tech unlocked, Solar sized for Space Elevator at 100% grid, and exact Space Elevator Lv 1 resources.'
    })
  });

  /**
   * xmur3 string hash producing a deterministic 32-bit seed generator.
   */
  function xmur3(str) {
    let h = 1779033703 ^ str.length;
    for (let i = 0; i < str.length; i++) {
      h = Math.imul(h ^ str.charCodeAt(i), 3432918353);
      h = (h << 13) | (h >>> 19);
    }
    return function () {
      h = Math.imul(h ^ (h >>> 16), 2246822507);
      h = Math.imul(h ^ (h >>> 13), 3266489909);
      h ^= h >>> 16;
      return h >>> 0;
    };
  }

  /**
   * mulberry32 PRNG returning floats in [0, 1).
   */
  function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
      a |= 0;
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function createRng(seedString) {
    const normalized = normalizeSeed(seedString);
    const seedFn = xmur3(normalized);
    return mulberry32(seedFn());
  }

  function createSystemRng(seedString, systemIndex = 0) {
    const normalized = normalizeSeed(seedString);
    const idx = Math.max(0, Math.floor(Number(systemIndex) || 0));
    return createRng(`${normalized}:SYS:${idx}`);
  }

  function normalizeSeed(seedString) {
    if (typeof seedString !== 'string') return '';
    return seedString.trim().toUpperCase().slice(0, 32);
  }

  /**
   * Generates a readable uppercase seed like AE-XXXX-XXXX.
   */
  function generateRandomSeed() {
    const pick = () => {
      if (typeof globalThis !== 'undefined' && globalThis.crypto && globalThis.crypto.getRandomValues) {
        const arr = new Uint32Array(1);
        globalThis.crypto.getRandomValues(arr);
        return SEED_ALPHABET[arr[0] % SEED_ALPHABET.length];
      }
      return SEED_ALPHABET[Math.floor(Math.random() * SEED_ALPHABET.length)];
    };
    let a = '';
    let b = '';
    for (let i = 0; i < 4; i++) {
      a += pick();
      b += pick();
    }
    return `AE-${a}-${b}`;
  }

  /**
   * Smooth log-uniform multiplier roll.
   * For ranges straddling 1.0 (min < 1.0 < max), guarantees exact 50% probability
   * in [min, 1.0] and 50% in [1.0, max]. For one-sided ranges (e.g. [1.0, 1.5]),
   * distributes log-uniformly across [min, max].
   */
  function rollMultiplier(rng, min = 0.5, max = 2.0) {
    const u = rng();
    let raw;
    if (min < 1.0 && max > 1.0) {
      raw = u < 0.5
        ? Math.pow(min, 1 - 2 * u)
        : Math.pow(max, 2 * u - 1);
    } else {
      raw = min === max ? min : min * Math.pow(max / min, u);
    }
    const rounded = Math.round(raw * 100) / 100;
    return Math.min(max, Math.max(min, rounded));
  }

  function rollStarName(rng) {
    const prefix = PLANET_PREFIXES[Math.floor(rng() * PLANET_PREFIXES.length)];
    const number = 1 + Math.floor(rng() * 89);
    return `${prefix}-${number}`;
  }

  function createStarterMultipliers() {
    return {
      power: STARTER_PLANET_MULTIPLIER,
      ferrite: STARTER_PLANET_MULTIPLIER,
      silicates: STARTER_PLANET_MULTIPLIER,
      volatiles: STARTER_PLANET_MULTIPLIER
    };
  }

  /**
   * Rolls planet multipliers with a [3.0, 4.0] resource budget where the 0.50 floor
   * sits inside the budget. Weights are squared integers in [1, 100]. Solar power
   * rolls independently log-uniform in [0.50, 2.00].
   */
  function rollPlanetMultipliers(rng, resourceKeys = RESOURCE_KEYS) {
    const keys = Array.isArray(resourceKeys) && resourceKeys.length > 0 ? resourceKeys : RESOURCE_KEYS;
    const budget = PLANET_BUDGET_MIN + rng() * (PLANET_BUDGET_MAX - PLANET_BUDGET_MIN);
    const distributable = Math.max(0, budget - keys.length * PLANET_MIN_RESOURCE_RATE);
    const weightSpan = PLANET_WEIGHT_MAX - PLANET_WEIGHT_MIN + 1;
    const weights = [];
    let weightSum = 0;

    for (let i = 0; i < keys.length; i++) {
      const raw = PLANET_WEIGHT_MIN + Math.floor(rng() * weightSpan);
      const sq = raw * raw;
      weights.push(sq);
      weightSum += sq;
    }

    const multipliers = {
      power: rollMultiplier(rng, POWER_MULTIPLIER_MIN, POWER_MULTIPLIER_MAX)
    };
    for (let i = 0; i < keys.length; i++) {
      const rawRate = PLANET_MIN_RESOURCE_RATE + distributable * (weights[i] / weightSum);
      multipliers[keys[i]] = Math.max(PLANET_MIN_RESOURCE_RATE, Math.round(rawRate * 100) / 100);
    }
    return multipliers;
  }

  /**
   * Ensures each resource sums to at least minTotal across all planets in a system
   * (including starter Orbit a and 7-planet non-starter systems). Deficits are added
   * to the highest-rate planet using integer hundredths to avoid floating-point drift.
   */
  function enforceSystemResourceMinimums(planets, resourceKeys = RESOURCE_KEYS, minTotal = SYSTEM_MIN_RESOURCE_TOTAL) {
    if (!Array.isArray(planets) || planets.length === 0) return planets;
    const keys = Array.isArray(resourceKeys) && resourceKeys.length > 0 ? resourceKeys : RESOURCE_KEYS;
    const targetCents = Math.round(minTotal * 100);

    for (const key of keys) {
      let totalCents = 0;
      let bestIdx = 0;
      let bestCents = -1;
      for (let i = 0; i < planets.length; i++) {
        const mults = planets[i] && planets[i].multipliers;
        const c = Math.round(finiteNonNeg(mults && mults[key], 0) * 100);
        totalCents += c;
        if (c > bestCents) {
          bestCents = c;
          bestIdx = i;
        }
      }
      if (totalCents < targetCents && planets[bestIdx] && planets[bestIdx].multipliers) {
        planets[bestIdx].multipliers[key] = (bestCents + (targetCents - totalCents)) / 100;
      }
    }
    return planets;
  }

  function generatePlanet(seedString, options = {}) {
    const isStarter = options.isStarter !== undefined ? Boolean(options.isStarter) : true;
    const tier = Number.isFinite(Number(options.tier)) && Number(options.tier) >= 1
      ? Math.floor(Number(options.tier))
      : 1;
    const rng = isStarter ? createSystemRng(seedString, 0) : createRng(seedString);

    const starName = typeof options.starName === 'string' && options.starName.trim()
      ? options.starName.trim()
      : rollStarName(rng);
    const orbit = typeof options.orbit === 'string' && options.orbit.trim()
      ? options.orbit.trim()
      : (isStarter
        ? PLANET_ORBITS[0]
        : PLANET_ORBITS[1 + Math.floor(rng() * (PLANET_ORBITS.length - 1))]);

    return {
      orbit,
      name: `${starName}${orbit}`,
      tier,
      classification: tier === 1 ? 'Tier-1 Rocky Barren' : `Tier-${tier} World`,
      isStarter,
      multipliers: isStarter ? createStarterMultipliers() : rollPlanetMultipliers(rng, RESOURCE_KEYS)
    };
  }

  function generateSolarSystem(seedString, systemIndex = 0, options = {}) {
    const idx = Math.max(0, Math.floor(Number(systemIndex) || 0));
    const isStarter = options.isStarter !== undefined ? Boolean(options.isStarter) : idx === 0;
    const tier = Number.isFinite(Number(options.tier)) && Number(options.tier) >= 1
      ? Math.floor(Number(options.tier))
      : 1;
    const rng = createSystemRng(seedString, idx);

    const starName = typeof options.name === 'string' && options.name.trim()
      ? options.name.trim()
      : rollStarName(rng);
    const planetCount = options.planetCount !== undefined
      ? Math.max(1, Math.min(PLANET_ORBITS.length, Math.floor(Number(options.planetCount) || SYSTEM_MIN_PLANETS)))
      : SYSTEM_MIN_PLANETS + Math.floor(rng() * (SYSTEM_MAX_PLANETS - SYSTEM_MIN_PLANETS + 1));

    const planets = [];
    for (let i = 0; i < planetCount; i++) {
      const orbit = PLANET_ORBITS[i];
      const isPresetHomeworld = isStarter && i === 0;
      planets.push({
        id: `sys-${idx}-${orbit}`,
        orbit,
        name: `${starName}${orbit}`,
        tier,
        classification: tier === 1 ? 'Tier-1 Rocky Barren' : `Tier-${tier} World`,
        isStarter: isPresetHomeworld,
        multipliers: isPresetHomeworld ? createStarterMultipliers() : rollPlanetMultipliers(rng, RESOURCE_KEYS)
      });
    }

    enforceSystemResourceMinimums(planets, RESOURCE_KEYS, SYSTEM_MIN_RESOURCE_TOTAL);

    return {
      id: `sys-${idx}`,
      index: idx,
      name: starName,
      tier,
      isStarter,
      planets
    };
  }

  function generateGalaxy(seedString, options = {}) {
    const rawCount = Number(options.systemCount);
    const systemCount = Number.isFinite(rawCount) && rawCount >= 1 ? Math.floor(rawCount) : 1;
    const systems = [];
    for (let i = 0; i < systemCount; i++) {
      systems.push(generateSolarSystem(seedString, i, { isStarter: i === 0, tier: 1 }));
    }
    return {
      seed: normalizeSeed(seedString),
      systems
    };
  }

  function createNewGame(customSeed, nowMs = Date.now()) {
    const cleaned = normalizeSeed(customSeed);
    const seed = cleaned.length > 0 ? cleaned : generateRandomSeed();
    const galaxy = generateGalaxy(seed, { systemCount: 1 });
    const homeworld = galaxy.systems[0].planets[0];

    return {
      version: SAVE_VERSION,
      seed,
      planet: {
        name: homeworld.name,
        tier: homeworld.tier,
        classification: homeworld.classification,
        multipliers: { ...homeworld.multipliers }
      },
      galaxy,
      resources: {
        ferrite: 340,
        silicates: 0,
        volatiles: 0
      },
      buildings: {
        solar: 0,
        storage_depot: 0,
        ferrite_miner: 0,
        silicate_extractor: 0,
        volatile_harvester: 0,
        space_elevator: 0
      },
      tech: {
        silicates_and_storage: false,
        volatiles: false,
        space_elevator: false
      },
      activeBuilds: {
        buildings: {},
        tech: {}
      },
      techTabUnlocked: false,
      milestoneWon: false,
      milestoneWonAt: null,
      tickAccumulator: 0,
      tickCount: 0,
      stats: {
        totalFerrite: 340,
        totalSilicates: 0,
        totalVolatiles: 0,
        manualClicks: 0,
        playTimeSeconds: 0
      },
      createdAt: nowMs,
      lastTickAt: nowMs
    };
  }

  function parseCheckpointId(raw) {
    if (raw === null || raw === undefined) return null;
    const str = String(raw).trim();
    if (!/^\d+$/.test(str)) return null;
    const id = Number(str);
    return Object.prototype.hasOwnProperty.call(DEV_CHECKPOINTS, id) ? id : null;
  }

  function getRequiredSolarLevel(state, targetDemand) {
    const rawMult = Number(state && state.planet && state.planet.multipliers && state.planet.multipliers.power);
    const powerMult = Number.isFinite(rawMult) && rawMult > 0 ? rawMult : 1;
    const perSolar = BUILDING_DEFS.solar.baseOutput * powerMult;
    const deficit = Math.max(0, finiteNonNeg(targetDemand, 0) - BASE_POWER_SUPPLY);
    if (deficit <= 1e-9 || perSolar <= 0) return 0;
    return Math.ceil((deficit - 1e-11) / perSolar);
  }

  function applyCheckpoint(state, checkpointId, nowMs = Date.now()) {
    const id = parseCheckpointId(checkpointId);
    if (id === null || !state || typeof state !== 'object') return false;

    if (id === 1) {
      state.buildings.ferrite_miner = 3;
      state.buildings.silicate_extractor = 3;
      state.buildings.volatile_harvester = 3;
      state.buildings.storage_depot = 3;
      state.buildings.space_elevator = 0;

      const targetDemand =
        3 * BUILDING_DEFS.ferrite_miner.powerDrawPerLevel +
        3 * BUILDING_DEFS.silicate_extractor.powerDrawPerLevel +
        3 * BUILDING_DEFS.volatile_harvester.powerDrawPerLevel +
        BUILDING_DEFS.space_elevator.powerDrawPerLevel;
      state.buildings.solar = getRequiredSolarLevel(state, targetDemand);

      for (const techId of TECH_ORDER) {
        state.tech[techId] = true;
      }
      state.techTabUnlocked = true;

      state.activeBuilds = { buildings: {}, tech: {} };
      state.milestoneWon = false;
      state.milestoneWonAt = null;
      state.tickAccumulator = 0;
      state.tickCount = 0;

      const elevatorCost = BUILDING_DEFS.space_elevator.getCost(0);
      const caps = getStorageCaps(state);
      if (!state.stats || typeof state.stats !== 'object') {
        state.stats = {};
      }
      for (const key of RESOURCE_KEYS) {
        const amount = Math.min(caps[key], finiteNonNeg(elevatorCost[key], 0));
        state.resources[key] = amount;
        const statKey = 'total' + key[0].toUpperCase() + key.slice(1);
        state.stats[statKey] = amount;
      }
      state.stats.manualClicks = 0;
      state.stats.playTimeSeconds = 0;
      state.lastTickAt = nowMs;
      return true;
    }

    return false;
  }

  function createCheckpointGame(checkpointId, customSeed = '', nowMs = Date.now()) {
    const id = parseCheckpointId(checkpointId);
    if (id === null) return null;
    const state = createNewGame(customSeed, nowMs);
    applyCheckpoint(state, id, nowMs);
    return state;
  }

  function ensureActiveBuilds(state) {
    if (!state.activeBuilds || typeof state.activeBuilds !== 'object') {
      state.activeBuilds = { buildings: {}, tech: {} };
    }
    if (!state.activeBuilds.buildings || typeof state.activeBuilds.buildings !== 'object') {
      state.activeBuilds.buildings = {};
    }
    if (!state.activeBuilds.tech || typeof state.activeBuilds.tech !== 'object') {
      state.activeBuilds.tech = {};
    }
    return state.activeBuilds;
  }

  function getStorageCaps(state) {
    const cap = getUnifiedStorageCap(state.buildings.storage_depot || 0);
    return {
      ferrite: cap,
      silicates: cap,
      volatiles: cap
    };
  }

  function getDerivedRates(state) {
    const caps = getStorageCaps(state);
    const mult = state.planet.multipliers;
    const b = state.buildings;

    const solarSupply = b.solar * BUILDING_DEFS.solar.baseOutput * mult.power;
    const powerSupply = BASE_POWER_SUPPLY + solarSupply;

    let powerDemand = 0;
    for (const id of BUILDING_ORDER) {
      powerDemand += (b[id] || 0) * BUILDING_DEFS[id].powerDrawPerLevel;
    }

    const gridEfficiency = powerDemand <= 0 ? 1 : Math.min(1, powerSupply / powerDemand);
    const isBrownout = powerDemand > powerSupply + 1e-9;

    const ferriteTricklePerTick = b.ferrite_miner === 0 ? BASE_FERRITE_TRICKLE : 0;

    const ratesPerTick = {
      ferrite: ferriteTricklePerTick + b.ferrite_miner * BUILDING_DEFS.ferrite_miner.baseOutput * mult.ferrite * gridEfficiency,
      silicates: b.silicate_extractor * BUILDING_DEFS.silicate_extractor.baseOutput * mult.silicates * gridEfficiency,
      volatiles: b.volatile_harvester * BUILDING_DEFS.volatile_harvester.baseOutput * mult.volatiles * gridEfficiency
    };

    const rates = {
      ferrite: ratesPerTick.ferrite / TICK_INTERVAL_SECONDS,
      silicates: ratesPerTick.silicates / TICK_INTERVAL_SECONDS,
      volatiles: ratesPerTick.volatiles / TICK_INTERVAL_SECONDS
    };

    const baseRates = {
      ferrite: (ferriteTricklePerTick + b.ferrite_miner * BUILDING_DEFS.ferrite_miner.baseOutput * mult.ferrite) / TICK_INTERVAL_SECONDS,
      silicates: (b.silicate_extractor * BUILDING_DEFS.silicate_extractor.baseOutput * mult.silicates) / TICK_INTERVAL_SECONDS,
      volatiles: (b.volatile_harvester * BUILDING_DEFS.volatile_harvester.baseOutput * mult.volatiles) / TICK_INTERVAL_SECONDS
    };

    return {
      caps,
      cap: caps.ferrite,
      basePowerSupply: BASE_POWER_SUPPLY,
      solarSupply,
      powerSupply,
      powerDemand,
      powerNet: powerSupply - powerDemand,
      gridEfficiency,
      isBrownout,
      rates,
      ratesPerTick,
      baseRates
    };
  }

  function wouldUpgradeExceedPower(state, buildingId, derived = getDerivedRates(state)) {
    const def = BUILDING_DEFS[buildingId];
    if (!def || def.powerDrawPerLevel <= 0) return false;
    const level = state.buildings[buildingId] || 0;
    if (level >= def.maxLevel) return false;
    let pendingDraw = 0;
    const activeBuildings = state.activeBuilds && state.activeBuilds.buildings;
    if (activeBuildings && typeof activeBuildings === 'object') {
      for (const bId of Object.keys(activeBuildings)) {
        if (bId === buildingId) continue;
        const activeDef = BUILDING_DEFS[bId];
        if (activeDef && activeDef.powerDrawPerLevel > 0) {
          pendingDraw += activeDef.powerDrawPerLevel;
        }
      }
    }
    return derived.powerDemand + pendingDraw + def.powerDrawPerLevel > derived.powerSupply + 1e-9;
  }

  function getBuildingCost(state, buildingId) {
    const def = BUILDING_DEFS[buildingId];
    if (!def) return null;
    const level = state.buildings[buildingId] || 0;
    if (level >= def.maxLevel) return null;
    return def.getCost(level);
  }

  function getBuildingDuration(state, buildingId) {
    const def = BUILDING_DEFS[buildingId];
    if (!def) return 0;
    const level = state.buildings[buildingId] || 0;
    if (level >= def.maxLevel) return 0;
    return def.getDuration(level);
  }

  function canAfford(state, cost) {
    if (!cost) return false;
    for (const key of Object.keys(cost)) {
      if ((state.resources[key] || 0) + 1e-9 < cost[key]) {
        return false;
      }
    }
    return true;
  }

  function spendResources(state, cost) {
    for (const key of Object.keys(cost)) {
      state.resources[key] = Math.max(0, (state.resources[key] || 0) - cost[key]);
    }
  }

  function isBuildingUnlocked(state, buildingId, unlockAll = false) {
    const def = BUILDING_DEFS[buildingId];
    if (!def) return false;
    if (unlockAll) return true;
    if (!def.requiresTech) return true;
    return Boolean(state.tech[def.requiresTech]);
  }

  function canUpgradeBuilding(state, buildingId, unlockAll = false) {
    const def = BUILDING_DEFS[buildingId];
    if (!def) return false;
    if (!isBuildingUnlocked(state, buildingId, unlockAll)) return false;
    const active = ensureActiveBuilds(state);
    if (active.buildings[buildingId]) return false;
    const level = state.buildings[buildingId] || 0;
    if (level >= def.maxLevel) return false;
    const cost = def.getCost(level);
    return canAfford(state, cost);
  }

  /**
   * Starts a building upgrade timer. Resources are spent immediately;
   * building level and production rate stay at the previous level until complete.
   */
  function startBuildingUpgrade(state, buildingId, nowMs = Date.now(), unlockAll = false) {
    if (!canUpgradeBuilding(state, buildingId, unlockAll)) return false;
    const level = state.buildings[buildingId] || 0;
    const def = BUILDING_DEFS[buildingId];
    const cost = def.getCost(level);
    const duration = def.getDuration(level);
    spendResources(state, cost);

    const active = ensureActiveBuilds(state);
    active.buildings[buildingId] = {
      progress: 0,
      duration,
      targetLevel: level + 1
    };

    state.lastTickAt = nowMs;
    return true;
  }

  function isTechPrereqMet(state, techId, unlockAll = false) {
    const def = TECH_DEFS[techId];
    if (!def) return false;
    if (unlockAll) return true;
    if (def.requiresTech && !state.tech[def.requiresTech]) return false;
    if (def.requiresBuilding) {
      const current = state.buildings[def.requiresBuilding.id] || 0;
      if (current < def.requiresBuilding.level) return false;
    }
    return true;
  }

  function canResearchTech(state, techId, unlockAll = false) {
    const def = TECH_DEFS[techId];
    if (!def) return false;
    if (state.tech[techId]) return false;
    const active = ensureActiveBuilds(state);
    if (active.tech[techId]) return false;
    if (!isTechPrereqMet(state, techId, unlockAll)) return false;
    return canAfford(state, def.cost);
  }

  /**
   * Starts a tech research timer. Resources are spent immediately;
   * downstream unlocks activate only when progress reaches duration.
   */
  function startTechResearch(state, techId, nowMs = Date.now(), unlockAll = false) {
    if (!canResearchTech(state, techId, unlockAll)) return false;
    const def = TECH_DEFS[techId];
    spendResources(state, def.cost);

    const active = ensureActiveBuilds(state);
    active.tech[techId] = {
      progress: 0,
      duration: def.duration
    };

    state.lastTickAt = nowMs;
    return true;
  }

  function maybeCompleteMilestone(state, nowMs) {
    if (state.milestoneWon || state.buildings.space_elevator < 1) return;
    const derived = getDerivedRates(state);
    if (derived.gridEfficiency >= 1 - 1e-9) {
      state.milestoneWon = true;
      state.milestoneWonAt = nowMs;
    }
  }

  function completeFinishedJobs(state, active, completedBuildings, completedTechs, nowMs) {
    for (const bId of Object.keys(active.buildings)) {
      const job = active.buildings[bId];
      if (job.progress >= job.duration - 1e-9) {
        state.buildings[bId] = job.targetLevel;
        delete active.buildings[bId];
        completedBuildings.push({ id: bId, level: state.buildings[bId] });
        if (state.buildings.ferrite_miner >= 3) {
          state.techTabUnlocked = true;
        }
      }
    }

    for (const tId of Object.keys(active.tech)) {
      const job = active.tech[tId];
      if (job.progress >= job.duration - 1e-9) {
        state.tech[tId] = true;
        state.techTabUnlocked = true;
        delete active.tech[tId];
        completedTechs.push({ id: tId });
      }
    }

    maybeCompleteMilestone(state, nowMs);
  }

  /**
   * Advances build/research timers continuously while executing discrete
   * 5-second economy ticks via a persistent tickAccumulator (no step-count truncation).
   * Each active build/research gains +1 progress per in-game second.
   */
  function tick(state, dtSeconds, nowMs = Date.now()) {
    const active = ensureActiveBuilds(state);
    const gained = { ferrite: 0, silicates: 0, volatiles: 0 };
    const completedBuildings = [];
    const completedTechs = [];

    state.tickAccumulator = finiteNonNeg(state.tickAccumulator, 0) % TICK_INTERVAL_SECONDS;
    if (state.tickAccumulator >= TICK_INTERVAL_SECONDS - 1e-9) {
      state.tickAccumulator = 0;
    }
    state.tickCount = Math.floor(finiteNonNeg(state.tickCount, 0));

    if (!Number.isFinite(dtSeconds) || dtSeconds <= 0) {
      state.lastTickAt = nowMs;
      return { gained, completedBuildings, completedTechs };
    }

    let remaining = dtSeconds;

    while (remaining > 1e-9) {
      completeFinishedJobs(state, active, completedBuildings, completedTechs, nowMs);

      const timeToNextTick = TICK_INTERVAL_SECONDS - state.tickAccumulator;
      let timeToNextCompletion = Infinity;

      for (const bId of Object.keys(active.buildings)) {
        const job = active.buildings[bId];
        const left = job.duration - job.progress;
        if (left < timeToNextCompletion) timeToNextCompletion = left;
      }
      for (const tId of Object.keys(active.tech)) {
        const job = active.tech[tId];
        const left = job.duration - job.progress;
        if (left < timeToNextCompletion) timeToNextCompletion = left;
      }

      const stepDt = Math.min(remaining, timeToNextTick, timeToNextCompletion);
      if (stepDt <= 1e-12) break;

      state.stats.playTimeSeconds = (state.stats.playTimeSeconds || 0) + stepDt;
      for (const bId of Object.keys(active.buildings)) {
        active.buildings[bId].progress += stepDt;
      }
      for (const tId of Object.keys(active.tech)) {
        active.tech[tId].progress += stepDt;
      }

      state.tickAccumulator += stepDt;
      remaining -= stepDt;

      if (state.tickAccumulator >= TICK_INTERVAL_SECONDS - 1e-9) {
        const nextAcc = Math.max(0, state.tickAccumulator - TICK_INTERVAL_SECONDS);
        state.tickAccumulator = nextAcc < 1e-9 ? 0 : nextAcc;
        state.tickCount += 1;

        const derived = getDerivedRates(state);
        for (const key of RESOURCE_KEYS) {
          const delta = derived.ratesPerTick[key];
          if (delta <= 0) continue;
          const before = state.resources[key];
          const after = Math.min(derived.caps[key], before + delta);
          const actual = Math.max(0, after - before);
          state.resources[key] = after;
          gained[key] += actual;
          const statKey = 'total' + key[0].toUpperCase() + key.slice(1);
          state.stats[statKey] = (state.stats[statKey] || 0) + actual;
        }
      }

      completeFinishedJobs(state, active, completedBuildings, completedTechs, nowMs);
    }

    maybeCompleteMilestone(state, nowMs);

    state.lastTickAt = nowMs;
    return { gained, completedBuildings, completedTechs };
  }

  function simulateOfflineProgress(state, nowMs = Date.now(), maxOfflineSeconds = MAX_OFFLINE_SECONDS) {
    const rawElapsed = Math.max(0, (nowMs - (state.lastTickAt || nowMs)) / 1000);
    const capped = rawElapsed > maxOfflineSeconds;
    const elapsedSec = Math.min(maxOfflineSeconds, rawElapsed);

    if (elapsedSec < 5) {
      state.lastTickAt = nowMs;
      return {
        elapsedSec: 0,
        capped: false,
        gained: { ferrite: 0, silicates: 0, volatiles: 0 },
        completedBuildings: [],
        completedTechs: []
      };
    }

    const result = tick(state, elapsedSec, nowMs);
    return {
      elapsedSec,
      capped,
      gained: result.gained,
      completedBuildings: result.completedBuildings,
      completedTechs: result.completedTechs
    };
  }

  function finiteNonNeg(value, fallback = 0) {
    const n = Number(value);
    return Number.isFinite(n) && n >= 0 ? n : fallback;
  }

  function finiteMultiplier(value, fallback = 1) {
    const n = Number(value);
    if (!Number.isFinite(n) || n <= 0) return fallback;
    return Math.max(0.1, Math.min(10, n));
  }

  function readSaveField(map, id) {
    if (map[id] !== undefined) return map[id];
    return id === 'space_elevator' ? map.orbital_beacon : undefined;
  }

  function isFutureSaveVersion(raw) {
    if (!raw || typeof raw !== 'object') return false;
    const version = Number(raw.version);
    return Number.isFinite(version) && version > SAVE_VERSION;
  }

  function sanitizeGalaxy(rawGalaxy, fallbackGalaxy, loadedPlanet) {
    if (rawGalaxy && typeof rawGalaxy === 'object' && Array.isArray(rawGalaxy.systems) && rawGalaxy.systems.length > 0) {
      const sanitizedSystems = [];
      for (let sIdx = 0; sIdx < rawGalaxy.systems.length; sIdx++) {
        const rawSys = rawGalaxy.systems[sIdx];
        if (!rawSys || typeof rawSys !== 'object' || !Array.isArray(rawSys.planets) || rawSys.planets.length === 0) {
          continue;
        }
        const sysIndexVal = Number(rawSys.index);
        const index = Number.isFinite(sysIndexVal) && sysIndexVal >= 0 ? Math.floor(sysIndexVal) : sIdx;
        const sysTierVal = Number(rawSys.tier);
        const sysTier = Number.isFinite(sysTierVal) && sysTierVal >= 1 ? Math.floor(sysTierVal) : 1;
        const sysName = String(rawSys.name || fallbackGalaxy.systems[0].name);
        const sysIsStarter = Boolean(rawSys.isStarter);
        const planets = [];
        for (let pIdx = 0; pIdx < rawSys.planets.length; pIdx++) {
          const rawP = rawSys.planets[pIdx];
          if (!rawP || typeof rawP !== 'object' || !rawP.multipliers || typeof rawP.multipliers !== 'object') {
            continue;
          }
          const orbit = typeof rawP.orbit === 'string' && rawP.orbit.trim()
            ? rawP.orbit.trim()
            : (PLANET_ORBITS[pIdx] || String(pIdx));
          const pTierVal = Number(rawP.tier);
          const pTier = Number.isFinite(pTierVal) && pTierVal >= 1 ? Math.floor(pTierVal) : sysTier;
          planets.push({
            id: String(rawP.id || `sys-${index}-${orbit}`),
            orbit,
            name: String(rawP.name || `${sysName}${orbit}`),
            tier: pTier,
            classification: String(rawP.classification || (pTier === 1 ? 'Tier-1 Rocky Barren' : `Tier-${pTier} World`)),
            isStarter: Boolean(rawP.isStarter),
            multipliers: {
              power: finiteMultiplier(rawP.multipliers.power, 1),
              ferrite: finiteMultiplier(rawP.multipliers.ferrite, 1),
              silicates: finiteMultiplier(rawP.multipliers.silicates, 1),
              volatiles: finiteMultiplier(rawP.multipliers.volatiles, 1)
            }
          });
        }
        if (planets.length > 0) {
          sanitizedSystems.push({
            id: String(rawSys.id || `sys-${index}`),
            index,
            name: sysName,
            tier: sysTier,
            isStarter: sysIsStarter,
            planets
          });
        }
      }
      if (sanitizedSystems.length > 0) {
        return {
          seed: fallbackGalaxy.seed,
          systems: sanitizedSystems
        };
      }
    }

    // Legacy v1 saves without galaxy: keep generated system and sync homeworld to loaded planet
    if (fallbackGalaxy && fallbackGalaxy.systems && fallbackGalaxy.systems[0] && fallbackGalaxy.systems[0].planets[0]) {
      const hw = fallbackGalaxy.systems[0].planets[0];
      hw.name = loadedPlanet.name;
      hw.tier = loadedPlanet.tier;
      hw.classification = loadedPlanet.classification;
      hw.multipliers = { ...loadedPlanet.multipliers };
    }
    return fallbackGalaxy;
  }

  function validateLoadedState(raw, nowMs = Date.now()) {
    if (!raw || typeof raw !== 'object' || raw.version !== SAVE_VERSION) {
      return null;
    }
    if (
      !raw.seed ||
      !raw.planet || typeof raw.planet !== 'object' ||
      !raw.planet.multipliers || typeof raw.planet.multipliers !== 'object' ||
      !raw.resources || typeof raw.resources !== 'object' ||
      !raw.buildings || typeof raw.buildings !== 'object' ||
      !raw.tech || typeof raw.tech !== 'object'
    ) {
      return null;
    }
    const createdAt = finiteNonNeg(raw.createdAt, nowMs) || nowMs;
    const base = createNewGame(raw.seed, createdAt);
    const tierVal = Number(raw.planet.tier);
    base.planet = {
      name: String(raw.planet.name || base.planet.name),
      tier: Number.isFinite(tierVal) && tierVal >= 1 ? Math.floor(tierVal) : 1,
      classification: String(raw.planet.classification || 'Tier-1 Rocky Barren'),
      multipliers: {
        power: finiteMultiplier(raw.planet.multipliers.power, 1),
        ferrite: finiteMultiplier(raw.planet.multipliers.ferrite, 1),
        silicates: finiteMultiplier(raw.planet.multipliers.silicates, 1),
        volatiles: finiteMultiplier(raw.planet.multipliers.volatiles, 1)
      }
    };
    base.galaxy = sanitizeGalaxy(raw.galaxy, base.galaxy, base.planet);
    for (const key of RESOURCE_KEYS) {
      base.resources[key] = finiteNonNeg(raw.resources[key], 0);
    }
    for (const id of BUILDING_ORDER) {
      const def = BUILDING_DEFS[id];
      const rawField = readSaveField(raw.buildings, id);
      const rawVal = Number(rawField);
      const val = Number.isFinite(rawVal) && rawVal > 0 ? Math.floor(rawVal) : 0;
      base.buildings[id] = Math.min(def.maxLevel === Infinity ? 999 : def.maxLevel, val);
    }
    for (const id of TECH_ORDER) {
      const rawTech = readSaveField(raw.tech, id);
      base.tech[id] = Boolean(rawTech);
    }
    // Restore active parallel construction / research timers
    if (raw.activeBuilds && typeof raw.activeBuilds === 'object') {
      if (raw.activeBuilds.buildings && typeof raw.activeBuilds.buildings === 'object') {
        for (const id of BUILDING_ORDER) {
          const def = BUILDING_DEFS[id];
          const job = readSaveField(raw.activeBuilds.buildings, id);
          if (!job || typeof job !== 'object') continue;
          const duration = Number(job.duration);
          const targetLevel = Number(job.targetLevel);
          const progress = finiteNonNeg(job.progress, 0);
          if (
            base.buildings[id] < def.maxLevel &&
            Number.isFinite(duration) && duration > 0 &&
            Number.isFinite(targetLevel) && Math.floor(targetLevel) > base.buildings[id]
          ) {
            base.activeBuilds.buildings[id] = {
              progress: Math.min(duration, progress),
              duration,
              targetLevel: base.buildings[id] + 1
            };
          }
        }
      }
      if (raw.activeBuilds.tech && typeof raw.activeBuilds.tech === 'object') {
        for (const id of TECH_ORDER) {
          const job = readSaveField(raw.activeBuilds.tech, id);
          if (!job || typeof job !== 'object') continue;
          const duration = Number(job.duration);
          const progress = finiteNonNeg(job.progress, 0);
          if (Number.isFinite(duration) && duration > 0 && !base.tech[id]) {
            base.activeBuilds.tech[id] = {
              progress: Math.min(duration, progress),
              duration
            };
          }
        }
      }
    }
    base.techTabUnlocked = Boolean(raw.techTabUnlocked) || base.buildings.ferrite_miner >= 3;
    base.milestoneWon = Boolean(raw.milestoneWon);
    const wonAt = Number(raw.milestoneWonAt);
    base.milestoneWonAt = raw.milestoneWonAt !== null && raw.milestoneWonAt !== undefined && Number.isFinite(wonAt) && wonAt > 0
      ? wonAt
      : null;
    const rawAcc = finiteNonNeg(raw.tickAccumulator, 0) % TICK_INTERVAL_SECONDS;
    base.tickAccumulator = rawAcc >= TICK_INTERVAL_SECONDS - 1e-9 ? 0 : rawAcc;
    base.tickCount = Math.floor(finiteNonNeg(raw.tickCount, 0));
    const rawStats = raw.stats && typeof raw.stats === 'object' ? raw.stats : {};
    base.stats = {
      totalFerrite: finiteNonNeg(rawStats.totalFerrite, 0),
      totalSilicates: finiteNonNeg(rawStats.totalSilicates, 0),
      totalVolatiles: finiteNonNeg(rawStats.totalVolatiles, 0),
      manualClicks: Math.floor(finiteNonNeg(rawStats.manualClicks, 0)),
      playTimeSeconds: finiteNonNeg(rawStats.playTimeSeconds, 0)
    };
    base.createdAt = createdAt;
    base.lastTickAt = finiteNonNeg(raw.lastTickAt, nowMs) || nowMs;
    return base;
  }

  const AstralEngine = {
    SAVE_VERSION,
    SAVE_KEY,
    MAX_OFFLINE_SECONDS,
    BASE_POWER_SUPPLY,
    TICK_INTERVAL_SECONDS,
    BASE_FERRITE_TRICKLE,
    BASE_STORAGE_CAP,
    PLANET_ORBITS,
    STARTER_PLANET_MULTIPLIER,
    SYSTEM_MIN_PLANETS,
    SYSTEM_MAX_PLANETS,
    PLANET_BUDGET_MIN,
    PLANET_BUDGET_MAX,
    PLANET_MIN_RESOURCE_RATE,
    PLANET_WEIGHT_MIN,
    PLANET_WEIGHT_MAX,
    SYSTEM_MIN_RESOURCE_TOTAL,
    RESOURCE_KEYS,
    BUILDING_ORDER,
    DEFAULT_SCALING_COEFFS,
    BUILDING_SCALING_COEFFS,
    BUILDING_DEFS,
    TECH_ORDER,
    TECH_DEFS,
    DEV_CHECKPOINTS,
    getUnifiedStorageCap,
    evaluatePolynomial,
    calculatePolynomialCost,
    createRng,
    createSystemRng,
    normalizeSeed,
    generateRandomSeed,
    rollMultiplier,
    rollPlanetMultipliers,
    enforceSystemResourceMinimums,
    generatePlanet,
    generateSolarSystem,
    generateGalaxy,
    createNewGame,
    parseCheckpointId,
    getRequiredSolarLevel,
    applyCheckpoint,
    createCheckpointGame,
    getStorageCaps,
    getDerivedRates,
    wouldUpgradeExceedPower,
    getBuildingCost,
    getBuildingDuration,
    canAfford,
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
  };

  if (typeof window !== 'undefined') {
    window.AstralEngine = AstralEngine;
  }
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = AstralEngine;
  }
})();
