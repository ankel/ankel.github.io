/**
 * Astral Empire — Core Seeded Simulation & Economy Engine.
 * Works natively in both browser (window.AstralEngine) and Node.js / Bun (module.exports).
 */
(function () {
  'use strict';

  const SAVE_VERSION = 2;
  const SAVE_KEY = 'astral_empire_save_v1';
  const MAX_OFFLINE_SECONDS = 86400; // 24 hours
  const BASE_POWER_SUPPLY = 3.0; // Colony Lander baseline MW
  const TICK_INTERVAL_SECONDS = 5; // Resource rates are defined per 5-second tick
  const RUSH_MIN_REMAINING_SECONDS = TICK_INTERVAL_SECONDS; // 5s tail-end rush cutoff
  const BASE_FERRITE_TRICKLE = 1.0; // Emergency trickle per 5s tick only while ferrite_miner === 0
  const BASE_STORAGE_CAP = 3400; // Unified cap across all resources at Storage Depot Lv 0 (17x base)
  const COLONY_STARTER_FERRITE = 340; // Starting Ferrite delivered by a Colony Lander

  const ORBITAL_STORAGE_MULTIPLIER = 3.5;
  const BASE_ORBITAL_STORAGE_CAP = BASE_STORAGE_CAP * ORBITAL_STORAGE_MULTIPLIER; // 11,900
  const BASE_STATION_POWER_SUPPLY = 10.0; // Provisional playtest baseline MW
  const DROP_CYCLE_SECONDS = 30;
  const DROP_DELIVERY_RATIO = 0.95;
  const DROP_BUDGET_RATIO = 0.0075;
  const DROP_PODS_BASE_BUDGET = BASE_ORBITAL_STORAGE_CAP * DROP_BUDGET_RATIO; // 89.25
  const SHIPYARD_HULL_POINTS_PER_TICK = 10;
  const MAX_SHIP_QUEUE_LENGTH = 50;
  const STARTER_ORBITAL_STOCKPILE = Object.freeze({ ferrite: 2400, silicates: 1400, volatiles: 1200 });
  const SHIP_ORDER = ['colony_ship'];
  const SHIP_DEFS = {
    colony_ship: {
      id: 'colony_ship',
      name: 'Colony Ship',
      role: 'Colonization',
      shortDesc: 'Single-use colonization vessel carrying a Colony Lander and 340 Fer to establish a new planetary outpost.',
      hullPoints: 1200,
      cost: Object.freeze({ ferrite: 2000, silicates: 1200, volatiles: 2400 }),
      powerDraw: 0
    }
  };
  const ELEVATOR_UPKEEP_RATIO = 0.10;
  const ELEVATOR_LIFT_CAP_RATIO = 0.75;
  const TIER_1_BASE_OUTPUT = 3; // Uniform per-5s base production across all Tier-1 extractors
  const RESOURCE_EXTRACTOR_MAP = Object.freeze({
    ferrite: 'ferrite_miner',
    silicates: 'silicate_extractor',
    volatiles: 'volatile_harvester'
  });
  const OVERDRIVE_BUILDING_IDS = Object.freeze([
    'ferrite_miner',
    'silicate_extractor',
    'volatile_harvester'
  ]);
  const OVERDRIVE_MAX = 0.5;
  const OVERDRIVE_GAIN_RATE = 0.01;
  const OVERDRIVE_BASE_DECAY_RATE = 0.01;
  const OVERDRIVE_DECAY_STEP = 0.02;
  const RESEARCH_OVERDRIVE_MAX = OVERDRIVE_MAX;
  const RESEARCH_OVERDRIVE_GAIN_RATE = OVERDRIVE_GAIN_RATE;
  const RESEARCH_OVERDRIVE_DECAY_RATE = OVERDRIVE_BASE_DECAY_RATE;
  const DURATION_ROUNDING_SECONDS = 30;
  const BUILDING_OUTPUT_TRIANGULAR_STEP = 0.25;
  const DEFAULT_MAX_CONCURRENT_RESEARCH = 1;
  const TIER_1_TECH_IDS = Object.freeze(['silicate_extraction', 'storage_logistics', 'volatiles', 'space_elevator']);
  const STATION_BUILDING_ORDER = ['solar_satellites', 'orbital_storage', 'orbital_drop_pods', 'shipyard'];
  const ALL_STATION_BUILDING_IDS = STATION_BUILDING_ORDER;

  const SEED_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

  const PLANET_PREFIXES = [
    'Vanguard', 'Cygnus', 'Kepler', 'Aurelia', 'Helios', 'Kestrel',
    'Meridian', 'Hyperion', 'Solace', 'Vesper', 'Talos', 'Orion',
    'Astra', 'Nereid', 'Caelum', 'Tharsis', 'Borealis', 'Zenith'
  ];

  const PLANET_ORBITS = ['a', 'b', 'c', 'd', 'e', 'f', 'g'];

  const STARTER_PLANET_MULTIPLIER = 1.2;
  const SYSTEM_MIN_PLANETS = 4;
  const SYSTEM_MAX_PLANETS = 7;
  const SYSTEM_SWEET_SPOT_PLANETS = 5;
  const SYSTEM_PLANET_COUNT_WEIGHTS = Object.freeze({
    4: 25,
    5: 45,
    6: 20,
    7: 10
  });
  const PLANET_NEUTRAL_RESOURCE_RATE = 1.05;
  const SYSTEM_TARGET_RESOURCE_TOTAL = SYSTEM_SWEET_SPOT_PLANETS * PLANET_NEUTRAL_RESOURCE_RATE; // 5.25
  const PLANET_BUDGET_MIN = 2.85;
  const PLANET_BUDGET_MAX = 3.45;
  const PLANET_MIN_RESOURCE_RATE = 0.4;
  const PLANET_MAX_RESOURCE_RATE = 2.0;
  const PLANET_WEIGHT_MIN = 1;
  const PLANET_WEIGHT_MAX = 100;
  const SYSTEM_MIN_RESOURCE_TOTAL = 4.0;
  const POWER_MULTIPLIER_MIN = 0.5;
  const POWER_MULTIPLIER_MAX = 2.0;

  const RESOURCE_KEYS = ['ferrite', 'silicates', 'volatiles'];

  function zeroResourceMap() {
    return mapResources(() => 0);
  }

  function mapResources(fn) {
    const out = {};
    for (const key of RESOURCE_KEYS) {
      out[key] = fn(key);
    }
    return out;
  }

  function toTotalStatKey(key) {
    return 'total' + key[0].toUpperCase() + key.slice(1);
  }

  function sanitizeMultipliers(raw, fallback = 1) {
    const src = raw && typeof raw === 'object' ? raw : {};
    return {
      power: finiteMultiplier(src.power, fallback),
      ...mapResources((key) => finiteMultiplier(src[key], fallback))
    };
  }

  const BUILDING_ORDER = [
    'solar',
    'storage_depot',
    'ferrite_miner',
    'silicate_extractor',
    'volatile_harvester',
    'space_elevator'
  ];

  function roundWhole(value, minPositive = 0) {
    const n = Number(value);
    if (!Number.isFinite(n) || n <= 1e-9) return 0;
    return Math.max(minPositive, Math.round(n));
  }

  function roundUpDurationSeconds(seconds, step = DURATION_ROUNDING_SECONDS) {
    const s = Number(seconds);
    if (!Number.isFinite(s) || s <= 1e-9) return 0;
    const unit = Math.max(1, Math.floor(Number(step) || DURATION_ROUNDING_SECONDS));
    return Math.ceil((s - 1e-9) / unit) * unit;
  }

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

  /**
   * Converts building level L into triangularly scaled effective units:
   * L + stepBonus * T(L - 1). With default stepBonus = 0.25:
   * Lv 0 -> 0, Lv 1 -> 1.00, Lv 2 -> 2.25, Lv 3 -> 3.75, Lv 4 -> 5.50...
   */
  function getScaledBuildingUnits(level, stepBonus = BUILDING_OUTPUT_TRIANGULAR_STEP) {
    const L = Math.max(0, Math.floor(Number(level) || 0));
    if (L <= 0) return 0;
    return L + calculateTriangularBonus(L, stepBonus, 1);
  }

  function quadraticCapFactor(level) {
    const L = Math.max(0, Math.floor(Number(level) || 0));
    return 1 + L * L + 2 * L;
  }

  function getUnifiedStorageCap(level, stateOrTech) {
    const mult = getTechModifiers(stateOrTech).storageCapMult;
    return roundWhole(BASE_STORAGE_CAP * quadraticCapFactor(level) * mult);
  }

  function getOrbitalStorageCap(level, stateOrTech) {
    const mult = getTechModifiers(stateOrTech).orbitalStorageCapMult;
    return roundWhole(BASE_ORBITAL_STORAGE_CAP * quadraticCapFactor(level) * mult);
  }

  function getDropPodBudget(level, stateOrTech) {
    const L = Math.max(0, Math.floor(Number(level) || 0));
    if (L < 1) return 0;
    const mult = getTechModifiers(stateOrTech).dropPodBudgetMult;
    return roundWhole(DROP_PODS_BASE_BUDGET * quadraticCapFactor(L) * mult);
  }

  // Default Curve B: f(n) = -1 + 4n - 3n^2 + n^3 (f(1)=1, f(2)=3, f(3)=11, f(4)=31, f(5)=69, f(6)=131)
  const DEFAULT_SCALING_COEFFS = Object.freeze([-1, 4, -3, 1]);
  // Quadratic storage cost/time curve: f(n) = n^2 - n + 1 (f(1)=1, f(2)=3, f(3)=7, f(4)=13, f(5)=21, f(6)=31)
  const STORAGE_SCALING_COEFFS = Object.freeze([1, -1, 1]);

  const BUILDING_SCALING_COEFFS = Object.freeze({
    solar: Object.freeze([...DEFAULT_SCALING_COEFFS]),
    storage_depot: Object.freeze([...STORAGE_SCALING_COEFFS]),
    ferrite_miner: Object.freeze([...DEFAULT_SCALING_COEFFS]),
    silicate_extractor: Object.freeze([...DEFAULT_SCALING_COEFFS]),
    volatile_harvester: Object.freeze([...DEFAULT_SCALING_COEFFS]),
    space_elevator: Object.freeze([...DEFAULT_SCALING_COEFFS])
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
   * and current level L (evaluated at target level x = L + 1), rounded to nearest whole numbers.
   */
  function calculatePolynomialCost(baseCost, coeffs, currentLevel) {
    const n = Math.max(0, Math.floor(Number(currentLevel) || 0)) + 1;
    const factor = Math.max(0, evaluatePolynomial(coeffs, n));
    if (typeof baseCost === 'number') {
      return roundWhole(baseCost * factor);
    }
    if (!baseCost || typeof baseCost !== 'object') return {};
    const cost = {};
    for (const [key, amount] of Object.entries(baseCost)) {
      cost[key] = roundWhole(amount * factor);
    }
    return cost;
  }

  /**
   * Calculates scaled duration in seconds from a polynomial coefficient array and current level L
   * (evaluated at target level x = L + 1), rounding the exact product up to the nearest 30s step.
   */
  function calculatePolynomialDuration(baseDuration, coeffs, currentLevel, step = DURATION_ROUNDING_SECONDS) {
    const n = Math.max(0, Math.floor(Number(currentLevel) || 0)) + 1;
    const factor = Math.max(0, evaluatePolynomial(coeffs, n));
    return roundUpDurationSeconds((Number(baseDuration) || 0) * factor, step);
  }

  function getDefCost(def, level) {
    if (!def) return null;
    const L = Math.max(0, Math.floor(Number(level) || 0));
    if (L === 0 && def.starterCost) return { ...def.starterCost };
    return calculatePolynomialCost(def.baseCost, def.scalingCoeffs, L);
  }

  function getDefDuration(def, level) {
    if (!def) return 0;
    const L = Math.max(0, Math.floor(Number(level) || 0));
    return calculatePolynomialDuration(def.baseDuration, def.scalingCoeffs, L);
  }

  function attachCostDurationMethods(defs, includeCost = true) {
    for (const def of Object.values(defs)) {
      if (includeCost) {
        def.getCost = function (level) {
          return getDefCost(this, level);
        };
      }
      def.getDuration = function (level = 0) {
        return getDefDuration(this, level);
      };
    }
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
      baseDuration: 60
    },
    storage_depot: {
      id: 'storage_depot',
      name: 'Storage Depot',
      shortDesc: 'Expands pressurized surface vaults equally for all Tier-1 resources.',
      requiresTech: 'storage_logistics',
      maxLevel: Infinity,
      baseOutput: 0,
      outputResource: null,
      powerDrawPerLevel: 0,
      scalingCoeffs: BUILDING_SCALING_COEFFS.storage_depot,
      baseCost: { ferrite: 204, silicates: 102 },
      baseDuration: 90
    },
    ferrite_miner: {
      id: 'ferrite_miner',
      name: 'Ferrite Miner',
      shortDesc: 'Excavates dense iron-rich basalt regolith for colony structures.',
      requiresTech: null,
      maxLevel: Infinity,
      baseOutput: TIER_1_BASE_OUTPUT,
      outputResource: 'ferrite',
      powerDrawPerLevel: 4,
      scalingCoeffs: BUILDING_SCALING_COEFFS.ferrite_miner,
      baseCost: { ferrite: 102 },
      baseDuration: 90
    },
    silicate_extractor: {
      id: 'silicate_extractor',
      name: 'Silicate Extractor',
      shortDesc: 'Refines crystalline sands for solar optics, storage liners, and sensors.',
      requiresTech: 'silicate_extraction',
      maxLevel: Infinity,
      baseOutput: TIER_1_BASE_OUTPUT,
      outputResource: 'silicates',
      powerDrawPerLevel: 6,
      scalingCoeffs: BUILDING_SCALING_COEFFS.silicate_extractor,
      starterCost: { ferrite: 408 },
      baseCost: { ferrite: 170, silicates: 85 },
      baseDuration: 120
    },
    volatile_harvester: {
      id: 'volatile_harvester',
      name: 'Volatile Harvester',
      shortDesc: 'Captures subsurface ice and cryo-gases for propellant and telemetry.',
      requiresTech: 'volatiles',
      maxLevel: Infinity,
      baseOutput: TIER_1_BASE_OUTPUT,
      outputResource: 'volatiles',
      powerDrawPerLevel: 8,
      scalingCoeffs: BUILDING_SCALING_COEFFS.volatile_harvester,
      starterCost: { ferrite: 680, silicates: 425 },
      baseCost: { ferrite: 238, silicates: 153, volatiles: 68 },
      baseDuration: 150
    },
    space_elevator: {
      id: 'space_elevator',
      name: 'Space Elevator',
      shortDesc: 'Orbital tether linking surface industry to high orbit — lifts capped surplus into Orbital Storage.',
      requiresTech: 'space_elevator',
      maxLevel: Infinity,
      baseOutput: 0,
      outputResource: null,
      powerDrawPerLevel: 20,
      toggleFlag: 'elevatorEnabled',
      scalingCoeffs: BUILDING_SCALING_COEFFS.space_elevator,
      starterCost: { ferrite: 17000, silicates: 12750, volatiles: 7650 },
      baseCost: { ferrite: 1700, silicates: 1275, volatiles: 765 },
      baseDuration: 120
    }
  };
  attachCostDurationMethods(BUILDING_DEFS, true);

  const STATION_BUILDING_DEFS = {
    solar_satellites: {
      id: 'solar_satellites',
      name: 'Solar Satellites',
      shortDesc: 'Orbital photovoltaic wings supplying continuous MW power to the Solar Station.',
      requiresTech: null,
      maxLevel: Infinity,
      baseOutput: 25,
      outputResource: 'power',
      powerDrawPerLevel: 0,
      scalingCoeffs: DEFAULT_SCALING_COEFFS,
      baseCost: { ferrite: 800, silicates: 400 },
      baseDuration: 60
    },
    orbital_storage: {
      id: 'orbital_storage',
      name: 'Orbital Storage',
      shortDesc: 'Microgravity orbital vaults expanding per-resource storage (3.5× planetary vaults).',
      requiresTech: null,
      maxLevel: Infinity,
      baseOutput: 0,
      outputResource: null,
      powerDrawPerLevel: 0,
      scalingCoeffs: STORAGE_SCALING_COEFFS,
      baseCost: { ferrite: 1200, silicates: 600 },
      baseDuration: 90
    },
    orbital_drop_pods: {
      id: 'orbital_drop_pods',
      name: 'Orbital Drop Pods',
      shortDesc: 'Launches heat-shielded cargo capsules from Orbit every 30s of powered operation to prioritized colonies (5% pod loss).',
      requiresTech: 'orbital_drop_pods',
      maxLevel: Infinity,
      baseOutput: 0,
      outputResource: null,
      powerDrawPerLevel: 15,
      toggleFlag: 'dropPodsEnabled',
      scalingCoeffs: STORAGE_SCALING_COEFFS,
      baseCost: { ferrite: 1600, silicates: 800 },
      baseDuration: 120
    },
    shipyard: {
      id: 'shipyard',
      name: 'Shipyard',
      shortDesc: 'Orbital slipway assembling ships from queued blueprints using hull points (draws constant 20 MW/Lv).',
      requiresTech: 'orbital_shipyard',
      maxLevel: Infinity,
      baseOutput: SHIPYARD_HULL_POINTS_PER_TICK,
      outputResource: null,
      powerDrawPerLevel: 20,
      scalingCoeffs: DEFAULT_SCALING_COEFFS,
      baseCost: { ferrite: 3000, silicates: 1800 },
      baseDuration: 180
    }
  };
  attachCostDurationMethods(STATION_BUILDING_DEFS, true);

  function getNormalizedParentTechs(def) {
    if (!def) return Object.freeze([]);
    const rawList = Array.isArray(def.parentTechs)
      ? def.parentTechs
      : (def.parentTech !== undefined ? (def.parentTech ? [def.parentTech] : []) : (def.requiresTech ? [def.requiresTech] : []));
    const byId = new Map();
    for (const raw of rawList) {
      if (!raw) continue;
      let id = '';
      let level = 1;
      if (typeof raw === 'string') {
        id = raw.trim();
      } else if (typeof raw === 'object' && typeof raw.id === 'string') {
        id = raw.id.trim();
        level = Math.max(1, Math.floor(Number(raw.level) || 1));
      }
      if (!id) continue;
      const prev = byId.get(id);
      if (prev === undefined || level > prev) {
        byId.set(id, level);
      }
    }
    const result = [];
    for (const [id, level] of byId.entries()) {
      result.push(Object.freeze({ id, level }));
    }
    return Object.freeze(result);
  }

  function getNormalizedParentTech(def) {
    return getNormalizedParentTechs(def)[0] || null;
  }

  function getNormalizedBuildingPrereqs(def) {
    if (!def || !def.requiresBuilding) return Object.freeze([]);
    const rawList = Array.isArray(def.requiresBuilding) ? def.requiresBuilding : [def.requiresBuilding];
    const result = [];
    for (const req of rawList) {
      if (!req || typeof req !== 'object' || typeof req.id !== 'string' || !req.id.trim()) continue;
      result.push(Object.freeze({
        id: req.id.trim(),
        level: Math.max(1, Math.floor(Number(req.level) || 1)),
        count: Math.max(1, Math.floor(Number(req.count) || 1))
      }));
    }
    return Object.freeze(result);
  }

  function buildTechTreeIndex(defs) {
    const ids = Object.keys(defs);
    const defIndex = {};
    const parents = {};
    const children = {};
    const childSets = {};
    const inDegree = {};
    const edges = [];

    ids.forEach((id, idx) => {
      defIndex[id] = idx;
      parents[id] = [];
      children[id] = [];
      childSets[id] = new Set();
      inDegree[id] = 0;
    });

    for (const id of ids) {
      const parentList = getNormalizedParentTechs(defs[id]);
      parents[id] = parentList;
      inDegree[id] = parentList.length;
      for (const parent of parentList) {
        if (!Object.prototype.hasOwnProperty.call(defs, parent.id)) {
          throw new Error(`Tech "${id}" references missing parentTech "${parent.id}"`);
        }
        if (!childSets[parent.id].has(id)) {
          childSets[parent.id].add(id);
          children[parent.id].push(id);
        }
        edges.push(Object.freeze({ from: parent.id, to: id, level: parent.level }));
      }
    }

    const roots = ids.filter((id) => parents[id].length === 0);
    const order = [];
    const queue = [...roots];
    while (queue.length > 0) {
      const current = queue.shift();
      order.push(current);
      for (const childId of children[current]) {
        inDegree[childId] -= 1;
        if (inDegree[childId] === 0) {
          queue.push(childId);
        }
      }
    }

    if (order.length !== ids.length) {
      const placed = new Set(order);
      const missing = ids.filter((id) => !placed.has(id));
      throw new Error(`Tech graph contains cycle or unreachable node(s): ${missing.join(', ')}`);
    }

    const depth = {};
    const rawLayers = [];
    for (const id of order) {
      const pList = parents[id];
      const d = pList.length === 0
        ? 0
        : Math.max(...pList.map((p) => depth[p.id] + 1));
      depth[id] = d;
      if (!rawLayers[d]) rawLayers[d] = [];
      rawLayers[d].push(id);
    }

    // Barycenter ordering per layer (centered relative to parent layer width) to minimize edge crossings
    const centeredPos = {};
    const layers = rawLayers.map((layerIds, d) => {
      const list = (layerIds || []).slice();
      if (d >= 1) {
        list.sort((a, b) => {
          const avgPos = (nodeId) => {
            const pList = parents[nodeId];
            if (!pList.length) return 0;
            let sum = 0;
            for (const p of pList) sum += centeredPos[p.id] || 0;
            return sum / pList.length;
          };
          const diff = avgPos(a) - avgPos(b);
          if (Math.abs(diff) > 1e-9) return diff;
          return defIndex[a] - defIndex[b];
        });
      }
      const mid = (list.length - 1) / 2;
      list.forEach((nodeId, idx) => {
        centeredPos[nodeId] = idx - mid;
      });
      return Object.freeze(list);
    });

    const frozenParents = {};
    const frozenChildren = {};
    for (const id of ids) {
      frozenParents[id] = parents[id];
      frozenChildren[id] = Object.freeze(children[id]);
    }
    return {
      roots: Object.freeze(roots),
      parents: Object.freeze(frozenParents),
      children: Object.freeze(frozenChildren),
      edges: Object.freeze(edges),
      order: Object.freeze(order),
      depth: Object.freeze(depth),
      layers: Object.freeze(layers)
    };
  }

  const TECH_DEFS = {
    silicate_extraction: {
      id: 'silicate_extraction',
      name: 'Silicate Extraction',
      shortDesc: 'Unlocks Silicate Extractor to refine crystalline sands for optics and vault liners.',
      unlocks: ['Silicate Extractor'],
      parentTechs: Object.freeze([]),
      requiresBuilding: { id: 'ferrite_miner', level: 3 },
      requiresPlanets: null,
      maxLevel: 1,
      baseDuration: 420,
      scalingCoeffs: Object.freeze([1]),
      cost: {}
    },
    storage_logistics: {
      id: 'storage_logistics',
      name: 'Pressurized Depot Logistics',
      shortDesc: 'Unlocks Storage Depot to expand unified planetary resource vaults.',
      unlocks: ['Storage Depot'],
      parentTechs: Object.freeze([Object.freeze({ id: 'silicate_extraction', level: 1 })]),
      requiresBuilding: null,
      requiresPlanets: null,
      maxLevel: 1,
      baseDuration: 330,
      scalingCoeffs: Object.freeze([1]),
      cost: {}
    },
    volatiles: {
      id: 'volatiles',
      name: 'Cryo-Volatile Harvesting',
      shortDesc: 'Unlocks Volatile Harvester to capture ice and propellant reserves.',
      unlocks: ['Volatile Harvester'],
      parentTechs: Object.freeze([Object.freeze({ id: 'silicate_extraction', level: 1 })]),
      requiresBuilding: { id: 'silicate_extractor', level: 3 },
      requiresPlanets: null,
      maxLevel: 1,
      baseDuration: 1260,
      scalingCoeffs: Object.freeze([1]),
      cost: {}
    },
    space_elevator: {
      id: 'space_elevator',
      name: 'Space Elevator',
      shortDesc: 'Unlocks the Space Elevator — Milestone 1 victory megastructure.',
      unlocks: ['Space Elevator'],
      parentTechs: Object.freeze([
        Object.freeze({ id: 'storage_logistics', level: 1 }),
        Object.freeze({ id: 'volatiles', level: 1 })
      ]),
      requiresBuilding: { id: 'volatile_harvester', level: 3 },
      requiresPlanets: null,
      maxLevel: 1,
      baseDuration: 1890,
      scalingCoeffs: Object.freeze([1]),
      cost: {}
    },
    orbital_drop_pods: {
      id: 'orbital_drop_pods',
      name: 'Orbital Drop Pods',
      shortDesc: 'Unlocks the Solar Station Orbital Drop Pods bay for automated 30s cargo drops to prioritized colonies.',
      unlocks: ['Orbital Drop Pods'],
      parentTechs: Object.freeze([Object.freeze({ id: 'space_elevator', level: 1 })]),
      requiresBuilding: null,
      requiresPlanets: 2,
      maxLevel: 1,
      baseDuration: 2520,
      scalingCoeffs: Object.freeze([1]),
      cost: {}
    },
    orbital_shipyard: {
      id: 'orbital_shipyard',
      name: 'Orbital Shipyard',
      shortDesc: 'Unlocks the Solar Station Shipyard slipway to assemble Colony Ships from Orbital Storage.',
      unlocks: ['Shipyard'],
      parentTechs: Object.freeze([Object.freeze({ id: 'orbital_drop_pods', level: 1 })]),
      requiresBuilding: { id: 'space_elevator', level: 1, count: 2 },
      requiresPlanets: null,
      maxLevel: 1,
      baseDuration: 3150,
      scalingCoeffs: Object.freeze([1]),
      cost: {}
    },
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
  };
  attachCostDurationMethods(TECH_DEFS, false);

  const TECH_TREE_INDEX = buildTechTreeIndex(TECH_DEFS);
  const TECH_ROOTS = TECH_TREE_INDEX.roots;
  const TECH_PARENTS = TECH_TREE_INDEX.parents;
  const TECH_CHILDREN = TECH_TREE_INDEX.children;
  const TECH_EDGES = TECH_TREE_INDEX.edges;
  const TECH_ORDER = TECH_TREE_INDEX.order;
  const TECH_DEPTH = TECH_TREE_INDEX.depth;
  const TECH_LAYERS = TECH_TREE_INDEX.layers;

  function resolveTechMap(stateOrTech) {
    if (!stateOrTech || typeof stateOrTech !== 'object') return null;
    if (stateOrTech.tech && typeof stateOrTech.tech === 'object') return stateOrTech.tech;
    if (stateOrTech.buildings && stateOrTech.resources && stateOrTech.multipliers) return null;
    return stateOrTech;
  }

  function getTechLevel(stateOrTech, techId) {
    const techMap = resolveTechMap(stateOrTech);
    if (!techMap || !techId || !Object.prototype.hasOwnProperty.call(techMap, techId)) return 0;
    const raw = techMap[techId];
    if (typeof raw === 'boolean') return raw ? 1 : 0;
    const num = Number(raw);
    if (!Number.isFinite(num) || num <= 0) return 0;
    const def = TECH_DEFS[techId];
    const cap = def && Number.isFinite(def.maxLevel) ? def.maxLevel : 999;
    return Math.min(cap, Math.floor(num));
  }

  function isTechUnlocked(stateOrTech, req) {
    if (!req) return true;
    if (typeof req === 'string') return getTechLevel(stateOrTech, req) >= 1;
    if (typeof req === 'object' && typeof req.id === 'string') {
      const needed = Math.max(1, Math.floor(Number(req.level) || 1));
      return getTechLevel(stateOrTech, req.id) >= needed;
    }
    return false;
  }

  function isTechMaxed(stateOrTech, techId) {
    const def = TECH_DEFS[techId];
    if (!def) return true;
    return getTechLevel(stateOrTech, techId) >= def.maxLevel;
  }

  function getTechDuration(stateOrTech, techId) {
    const def = TECH_DEFS[techId];
    if (!def) return 0;
    const level = getTechLevel(stateOrTech, techId);
    if (level >= def.maxLevel) return 0;
    return def.getDuration(level);
  }

  function getTechModifiers(stateOrTech) {
    const mods = {
      extractorOutputMult: 1,
      solarOutputMult: 1,
      storageCapMult: 1,
      orbitalStorageCapMult: 1,
      elevatorLiftMult: 1,
      dropPodBudgetMult: 1,
      shipyardHullMult: 1,
      researchSpeedMult: 1,
      extraResearchSlots: 0
    };
    const techMap = resolveTechMap(stateOrTech);
    if (!techMap) return mods;
    for (const id of TECH_ORDER) {
      const def = TECH_DEFS[id];
      if (!def || !def.modifierKey || typeof def.getBonus !== 'function') continue;
      const level = getTechLevel(techMap, id);
      if (level <= 0) continue;
      const bonus = Number(def.getBonus(level));
      if (!Number.isFinite(bonus)) continue;
      if (def.modifierKey === 'extraResearchSlots') {
        mods.extraResearchSlots += Math.floor(bonus);
      } else if (Object.prototype.hasOwnProperty.call(mods, def.modifierKey)) {
        mods[def.modifierKey] += bonus;
      }
    }
    return mods;
  }

  function getResearchSpeedMult(stateOrTech) {
    const raw = Number(getTechModifiers(stateOrTech).researchSpeedMult);
    if (!Number.isFinite(raw) || raw <= 0) return 1;
    return Math.max(0.01, raw);
  }

  function getResearchOverdrive(state) {
    const raw = finiteNonNeg(state && state.researchOverdrive, 0);
    if (raw <= 1e-9) return 0;
    return Math.min(RESEARCH_OVERDRIVE_MAX, raw);
  }

  function getResearchSpeedMultiplier(state, opts = {}) {
    const od = opts.overdrive !== undefined
      ? Math.min(RESEARCH_OVERDRIVE_MAX, Math.max(0, finiteNonNeg(opts.overdrive, 0)))
      : getResearchOverdrive(state);
    return getResearchSpeedMult(state) * (1 + od);
  }

  function getTechEffectiveDuration(stateOrTech, techId) {
    const base = getTechDuration(stateOrTech, techId);
    if (base <= 0) return 0;
    return base / getResearchSpeedMult(stateOrTech);
  }

  /**
   * Returns ETA in seconds at the persistent researchSpeedMult rate (excluding
   * transient overdrive so ETA drops faster than 1s/s while overdriving and never
   * rebounds upward when overdrive stops).
   */
  function getTechRemainingEtaSeconds(state, job) {
    if (!job || typeof job !== 'object') return 0;
    const duration = Number(job.duration);
    if (!Number.isFinite(duration) || duration <= 0) return 0;
    const remainingWork = Math.max(0, duration - finiteNonNeg(job.progress, 0));
    return remainingWork / getResearchSpeedMult(state);
  }

  function getMaxConcurrentResearch(state) {
    const configured = state && Number.isFinite(state.maxConcurrentResearch) && state.maxConcurrentResearch >= 1
      ? Math.floor(state.maxConcurrentResearch)
      : DEFAULT_MAX_CONCURRENT_RESEARCH;
    const bonusSlots = getTechModifiers(state).extraResearchSlots || 0;
    return Math.max(1, configured + bonusSlots);
  }

  function getSolarPowerSupply(level, powerMult = 1, solarOutputMult = 1) {
    const L = Math.max(0, Math.floor(Number(level) || 0));
    if (L <= 0) return 0;
    return roundWhole(getScaledBuildingUnits(L) * BUILDING_DEFS.solar.baseOutput * powerMult * solarOutputMult);
  }

  function getExtractorOutputPerTick(buildingId, level, resourceMult = 1, opts = {}) {
    const def = BUILDING_DEFS[buildingId];
    const L = Math.max(0, Math.floor(Number(level) || 0));
    if (!def || L <= 0) return 0;
    const gridEff = opts.gridEfficiency !== undefined ? opts.gridEfficiency : 1;
    const od = opts.overdrive !== undefined ? opts.overdrive : 0;
    const techMult = opts.techMult !== undefined ? opts.techMult : 1;
    return roundWhole(getScaledBuildingUnits(L) * def.baseOutput * resourceMult * techMult * gridEff * (1 + od));
  }

  function getSatellitePowerSupply(level, solarOutputMult = 1) {
    const L = Math.max(0, Math.floor(Number(level) || 0));
    if (L <= 0) return 0;
    return roundWhole(getScaledBuildingUnits(L) * STATION_BUILDING_DEFS.solar_satellites.baseOutput * solarOutputMult);
  }

  function getShipyardBaseHullPointsPerTick(level, techMult = 1) {
    const L = Math.max(0, Math.floor(Number(level) || 0));
    if (L <= 0) return 0;
    return roundWhole(SHIPYARD_HULL_POINTS_PER_TICK * getScaledBuildingUnits(L) * techMult);
  }

  const DEV_CHECKPOINTS = Object.freeze({
    1: Object.freeze({
      id: 1,
      label: 'Checkpoint 1',
      description: 'Pre-Space Elevator: all Tier-1 extractors and Storage Depot Lv 3, all tech unlocked, Solar sized for Space Elevator at 100% grid, and exact Space Elevator Lv 1 resources.'
    }),
    2: Object.freeze({
      id: 2,
      label: 'Checkpoint 2',
      description: 'Post-Space Elevator: Solar Station unlocked with starter orbital stock, Homeworld Space Elevator Lv 1 ON, and capped surface vaults ready for immediate orbital uplift.'
    }),
    3: Object.freeze({
      id: 3,
      label: 'Checkpoint 3',
      description: 'Drop Pods Ready: Homeworld + colonized Orbit b, Orbital Drop Pods researched, Solar Satellites Lv 1, Orbital Drop Pods Lv 1 active, and stocked Orbital Storage.'
    }),
    4: Object.freeze({
      id: 4,
      label: 'Checkpoint 4',
      description: 'Shipyard Ready: Homeworld + colonized Orbit b both with Space Elevator Lv 1, Orbital Shipyard researched, Shipyard Lv 1 online (35/35 MW), and Orbital Storage stocked for 2 Colony Ships.'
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
   * Rolls planet count in [SYSTEM_MIN_PLANETS, SYSTEM_MAX_PLANETS] using
   * SYSTEM_PLANET_COUNT_WEIGHTS (weighted toward 5, keeping 7 rarer).
   */
  function rollSystemPlanetCount(rng) {
    let totalWeight = 0;
    for (let c = SYSTEM_MIN_PLANETS; c <= SYSTEM_MAX_PLANETS; c++) {
      totalWeight += Math.max(0, Number(SYSTEM_PLANET_COUNT_WEIGHTS[c]) || 0);
    }
    if (totalWeight <= 0) return SYSTEM_SWEET_SPOT_PLANETS;
    const target = rng() * totalWeight;
    let cumulative = 0;
    for (let c = SYSTEM_MIN_PLANETS; c <= SYSTEM_MAX_PLANETS; c++) {
      cumulative += Math.max(0, Number(SYSTEM_PLANET_COUNT_WEIGHTS[c]) || 0);
      if (cumulative > target) return c;
    }
    return SYSTEM_MAX_PLANETS;
  }

  /**
   * Water-filling bounded proportional allocation distributing `total` across
   * `weights.length` entries strictly within [minVal, maxVal].
   */
  function distributeBounded(weights, total, minVal, maxVal) {
    const n = weights.length;
    if (n === 0) return [];
    const clampedTotal = Math.min(n * maxVal, Math.max(n * minVal, total));
    const vals = new Array(n).fill(minVal);
    let rem = clampedTotal - n * minVal;
    const active = new Array(n).fill(true);

    for (let iter = 0; iter < n + 2 && rem > 1e-12; iter++) {
      let wSum = 0;
      let activeCount = 0;
      for (let i = 0; i < n; i++) {
        if (active[i]) {
          wSum += Math.max(0, weights[i]);
          activeCount++;
        }
      }
      if (activeCount === 0) break;
      let overflow = 0;
      let anyCapped = false;
      for (let i = 0; i < n; i++) {
        if (!active[i]) continue;
        const share = wSum > 0 ? Math.max(0, weights[i]) / wSum : 1 / activeCount;
        const add = rem * share;
        if (vals[i] + add >= maxVal - 1e-12) {
          overflow += (vals[i] + add) - maxVal;
          vals[i] = maxVal;
          active[i] = false;
          anyCapped = true;
        } else {
          vals[i] += add;
        }
      }
      if (!anyCapped) break;
      rem = overflow;
    }
    return vals;
  }

  /**
   * Balances a planet-by-resource multiplier matrix to match both row budgets
   * and column totals within [minVal, maxVal], then rounds to integer hundredths
   * while preserving exact column totals and tight row budgets.
   */
  function balanceSystemResourceMatrix(rawMatrix, rowTargets, colTargets, minVal, maxVal) {
    const rows = rawMatrix.length;
    const cols = rows > 0 ? rawMatrix[0].length : 0;
    if (rows === 0 || cols === 0) return [];

    const A = rawMatrix.map((row) => row.slice());
    for (let iter = 0; iter < 60; iter++) {
      let maxColErr = 0;
      for (let c = 0; c < cols; c++) {
        const weights = A.map((row) => Math.max(1e-4, row[c] - minVal));
        const col = distributeBounded(weights, colTargets[c], minVal, maxVal);
        for (let r = 0; r < rows; r++) A[r][c] = col[r];
      }
      for (let r = 0; r < rows; r++) {
        const weights = A[r].map((v) => Math.max(1e-4, v - minVal));
        const row = distributeBounded(weights, rowTargets[r], minVal, maxVal);
        for (let c = 0; c < cols; c++) A[r][c] = row[c];
      }
      for (let c = 0; c < cols; c++) {
        let sum = 0;
        for (let r = 0; r < rows; r++) sum += A[r][c];
        maxColErr = Math.max(maxColErr, Math.abs(sum - colTargets[c]));
      }
      if (maxColErr < 1e-9) break;
    }

    const minCents = Math.round(minVal * 100);
    const maxCents = Math.round(maxVal * 100);
    const colTargetCents = colTargets.map((t) => Math.round(t * 100));
    const rowTargetCents = rowTargets.map((t) => Math.round(t * 100));
    const cents = A.map((row) => row.map((v) => Math.min(maxCents, Math.max(minCents, Math.round(v * 100)))));
    const rowSums = cents.map((row) => row.reduce((acc, v) => acc + v, 0));

    for (let c = 0; c < cols; c++) {
      let colSum = 0;
      for (let r = 0; r < rows; r++) colSum += cents[r][c];
      let diff = colTargetCents[c] - colSum;
      while (diff !== 0) {
        const step = diff > 0 ? 1 : -1;
        let bestR = -1;
        let bestScore = -Infinity;
        for (let r = 0; r < rows; r++) {
          const nextVal = cents[r][c] + step;
          if (nextVal < minCents || nextVal > maxCents) continue;
          const rowDeficit = (rowTargetCents[r] - rowSums[r]) * step;
          const residual = (A[r][c] * 100 - cents[r][c]) * step;
          const score = rowDeficit * 10 + residual;
          if (score > bestScore) {
            bestScore = score;
            bestR = r;
          }
        }
        if (bestR === -1) break;
        cents[bestR][c] += step;
        rowSums[bestR] += step;
        diff -= step;
      }
    }

    return cents.map((row) => row.map((v) => v / 100));
  }

  /**
   * Rolls planet multipliers with a [2.85, 3.45] default resource budget (scaled
   * proportionally if custom resourceKeys length differs), bounded to [0.40, 2.00]
   * using squared integer weights in [1, 100]. Solar power rolls independently
   * log-uniform in [0.50, 2.00].
   */
  function rollPlanetMultipliers(rng, resourceKeys = RESOURCE_KEYS, options = {}) {
    const keys = Array.isArray(resourceKeys) && resourceKeys.length > 0 ? resourceKeys : RESOURCE_KEYS;
    const minRate = Number.isFinite(options.minRate) ? options.minRate : PLANET_MIN_RESOURCE_RATE;
    const maxRate = Number.isFinite(options.maxRate) ? options.maxRate : PLANET_MAX_RESOURCE_RATE;
    const minTotal = keys.length * minRate;
    const maxTotal = keys.length * maxRate;
    const defaultScale = keys.length / RESOURCE_KEYS.length;
    const rawBudgetMin = Number.isFinite(options.budgetMin) ? options.budgetMin : PLANET_BUDGET_MIN * defaultScale;
    const rawBudgetMax = Number.isFinite(options.budgetMax) ? options.budgetMax : PLANET_BUDGET_MAX * defaultScale;
    const budgetMin = Math.min(maxTotal, Math.max(minTotal, rawBudgetMin));
    const budgetMax = Math.min(maxTotal, Math.max(budgetMin, rawBudgetMax));
    const budget = budgetMin + rng() * (budgetMax - budgetMin);
    const weightSpan = PLANET_WEIGHT_MAX - PLANET_WEIGHT_MIN + 1;
    const weights = [];

    for (let i = 0; i < keys.length; i++) {
      const raw = PLANET_WEIGHT_MIN + Math.floor(rng() * weightSpan);
      weights.push(raw * raw);
    }

    const allocated = distributeBounded(weights, budget, minRate, maxRate);
    const multipliers = {
      power: rollMultiplier(rng, POWER_MULTIPLIER_MIN, POWER_MULTIPLIER_MAX)
    };
    for (let i = 0; i < keys.length; i++) {
      const rounded = Math.round(allocated[i] * 100) / 100;
      multipliers[keys[i]] = Math.min(maxRate, Math.max(minRate, rounded));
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
      : rollSystemPlanetCount(rng);

    const colTarget = Math.min(
      planetCount * PLANET_MAX_RESOURCE_RATE,
      Math.max(planetCount * PLANET_MIN_RESOURCE_RATE, SYSTEM_TARGET_RESOURCE_TOTAL)
    );
    const totalSystemBudget = RESOURCE_KEYS.length * colTarget;
    const meanPlanetBudget = totalSystemBudget / planetCount;
    const budgetScale = SYSTEM_SWEET_SPOT_PLANETS / planetCount;
    const bMin = Math.min(
      meanPlanetBudget,
      Math.max(RESOURCE_KEYS.length * PLANET_MIN_RESOURCE_RATE, PLANET_BUDGET_MIN * budgetScale)
    );
    const bMax = Math.max(
      meanPlanetBudget,
      Math.min(RESOURCE_KEYS.length * PLANET_MAX_RESOURCE_RATE, PLANET_BUDGET_MAX * budgetScale)
    );

    const rawBudgets = [];
    for (let i = 0; i < planetCount; i++) {
      rawBudgets.push(bMin + rng() * (bMax - bMin));
    }
    const budgets = distributeBounded(
      rawBudgets.map((b) => Math.max(1e-4, b - bMin)),
      totalSystemBudget,
      bMin,
      bMax
    );

    const weightSpan = PLANET_WEIGHT_MAX - PLANET_WEIGHT_MIN + 1;
    const powers = [];
    const rawMatrix = [];
    for (let i = 0; i < planetCount; i++) {
      powers.push(rollMultiplier(rng, POWER_MULTIPLIER_MIN, POWER_MULTIPLIER_MAX));
      const weights = [];
      for (let k = 0; k < RESOURCE_KEYS.length; k++) {
        const raw = PLANET_WEIGHT_MIN + Math.floor(rng() * weightSpan);
        weights.push(raw * raw);
      }
      rawMatrix.push(distributeBounded(weights, budgets[i], PLANET_MIN_RESOURCE_RATE, PLANET_MAX_RESOURCE_RATE));
    }

    const colTargets = RESOURCE_KEYS.map(() => colTarget);
    const balancedMatrix = balanceSystemResourceMatrix(
      rawMatrix,
      budgets,
      colTargets,
      PLANET_MIN_RESOURCE_RATE,
      PLANET_MAX_RESOURCE_RATE
    );

    const planets = [];
    for (let i = 0; i < planetCount; i++) {
      const orbit = PLANET_ORBITS[i];
      const multipliers = { power: powers[i] };
      for (let k = 0; k < RESOURCE_KEYS.length; k++) {
        multipliers[RESOURCE_KEYS[k]] = balancedMatrix[i][k];
      }
      planets.push({
        id: `sys-${idx}-${orbit}`,
        orbit,
        name: `${starName}${orbit}`,
        tier,
        classification: tier === 1 ? 'Tier-1 Rocky Barren' : `Tier-${tier} World`,
        isStarter: isStarter && i === 0,
        multipliers
      });
    }

    // Override starter Orbit a post-roll so it never steals budget from Orbits b..N.
    if (isStarter && planets.length > 0) {
      planets[0].multipliers = createStarterMultipliers();
    }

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

  function createColonizedPlanet(planetDef, initialResources = {}) {
    return {
      id: String(planetDef.id || 'sys-0-a'),
      systemIndex: Number.isFinite(Number(planetDef.systemIndex)) ? Math.max(0, Math.floor(Number(planetDef.systemIndex))) : 0,
      orbit: typeof planetDef.orbit === 'string' && planetDef.orbit.trim() ? planetDef.orbit.trim() : 'a',
      name: String(planetDef.name || 'Unknown-1a'),
      tier: Number.isFinite(Number(planetDef.tier)) && Number(planetDef.tier) >= 1 ? Math.floor(Number(planetDef.tier)) : 1,
      classification: String(planetDef.classification || 'Tier-1 Rocky Barren'),
      isStarter: Boolean(planetDef.isStarter),
      multipliers: sanitizeMultipliers(planetDef.multipliers, 1),
      resources: mapResources((key) => finiteNonNeg(initialResources[key], 0)),
      buildings: {
        solar: 0,
        storage_depot: 0,
        ferrite_miner: 0,
        silicate_extractor: 0,
        volatile_harvester: 0,
        space_elevator: 0
      },
      elevatorEnabled: true,
      dropReceiveFilter: mapResources(() => true),
      overdrive: createOverdriveMap(),
      activeBuilds: {}
    };
  }

  function createSolarStationState() {
    return {
      unlocked: false,
      buildings: {
        solar_satellites: 0,
        orbital_storage: 0,
        shipyard: 0,
        orbital_drop_pods: 0
      },
      resources: zeroResourceMap(),
      activeBuilds: {},
      dropPodsEnabled: true,
      dropProgressSeconds: 0,
      dropPriorityOrder: [],
      ships: {
        colony_ship: 0
      },
      activeShipBuild: null,
      shipQueue: []
    };
  }

  function createNewGame(customSeed, nowMs = Date.now()) {
    const cleaned = normalizeSeed(customSeed);
    const seed = cleaned.length > 0 ? cleaned : generateRandomSeed();
    const galaxy = generateGalaxy(seed, { systemCount: 1 });
    const homeworldDef = galaxy.systems[0].planets[0];
    const homeworld = createColonizedPlanet(
      { ...homeworldDef, systemIndex: 0 },
      { ferrite: COLONY_STARTER_FERRITE, silicates: 0, volatiles: 0 }
    );

    const tech = {};
    for (const id of TECH_ORDER) {
      tech[id] = 0;
    }

    const state = {
      version: SAVE_VERSION,
      seed,
      galaxy,
      planets: [homeworld],
      activePlanetId: homeworld.id,
      tech,
      activeTechBuilds: {},
      maxConcurrentResearch: DEFAULT_MAX_CONCURRENT_RESEARCH,
      overdriveTarget: null,
      researchOverdrive: 0,
      researchOverdriveActive: false,
      solarStation: createSolarStationState(),
      techTabUnlocked: false,
      milestoneWon: false,
      milestoneWonAt: null,
      tickAccumulator: 0,
      tickCount: 0,
      stats: {
        totalFerrite: COLONY_STARTER_FERRITE,
        totalSilicates: 0,
        totalVolatiles: 0,
        manualClicks: 0,
        playTimeSeconds: 0
      },
      createdAt: nowMs,
      lastTickAt: nowMs
    };
    syncDropPriorityOrder(state);
    return state;
  }

  function getPlanetById(state, planetId) {
    if (!state || !Array.isArray(state.planets) || state.planets.length === 0) return null;
    if (planetId === null || planetId === undefined) return getActivePlanet(state);
    return state.planets.find((p) => p && p.id === planetId) || null;
  }

  function getActivePlanet(state) {
    if (!state || !Array.isArray(state.planets) || state.planets.length === 0) return null;
    if (state.activePlanetId) {
      const found = state.planets.find((p) => p && p.id === state.activePlanetId);
      if (found) return found;
    }
    return state.planets[0];
  }

  function setActivePlanet(state, planetId) {
    const planet = getPlanetById(state, planetId);
    if (!planet) return false;
    state.activePlanetId = planet.id;
    return true;
  }

  function getSystemPlanets(state, systemIndex = 0) {
    if (!state || !state.galaxy || !Array.isArray(state.galaxy.systems)) return [];
    const system = state.galaxy.systems[systemIndex];
    if (!system || !Array.isArray(system.planets)) return [];
    return system.planets;
  }

  function getUncolonizedPlanets(state, systemIndex = 0) {
    const systemPlanets = getSystemPlanets(state, systemIndex);
    if (systemPlanets.length === 0) return [];
    const colonizedIds = new Set(Array.isArray(state.planets) ? state.planets.map((p) => p && p.id) : []);
    return systemPlanets.filter((p) => p && !colonizedIds.has(p.id));
  }

  function getOrbitalFleetList(state) {
    const station = ensureSolarStation(state);
    if (!station.unlocked) return [];
    const fleet = [];
    for (const shipId of SHIP_ORDER) {
      const def = SHIP_DEFS[shipId];
      if (!def) continue;
      const count = Math.max(0, Math.floor(finiteNonNeg(station.ships[shipId], 0)));
      for (let i = 0; i < count; i++) {
        fleet.push({
          uid: `${shipId}-${i + 1}`,
          type: shipId,
          index: i + 1,
          name: `${def.name} #${i + 1}`,
          role: def.role,
          shortDesc: def.shortDesc,
          status: 'Docked'
        });
      }
    }
    return fleet;
  }

  function findGalaxyPlanetDef(state, planetId) {
    if (!state || !state.galaxy || !Array.isArray(state.galaxy.systems) || !planetId) return null;
    for (let s = 0; s < state.galaxy.systems.length; s++) {
      const sys = state.galaxy.systems[s];
      if (!sys || !Array.isArray(sys.planets)) continue;
      const found = sys.planets.find((p) => p && p.id === planetId);
      if (found) {
        return { planetDef: found, systemIndex: Number.isFinite(Number(sys.index)) ? Number(sys.index) : s };
      }
    }
    return null;
  }

  function canColonizePlanet(state, planetId) {
    if (!state || typeof state !== 'object') return false;
    const station = state.solarStation;
    if (!station || !station.unlocked) return false;
    const ships = station.ships && typeof station.ships === 'object' ? station.ships : null;
    if (!ships || Math.floor(finiteNonNeg(ships.colony_ship, 0)) < 1) return false;
    if (!findGalaxyPlanetDef(state, planetId)) return false;
    return !getPlanetById(state, planetId);
  }

  function getOrbitSortIndex(orbit) {
    const idx = PLANET_ORBITS.indexOf(orbit);
    return idx === -1 ? 999 : idx;
  }

  function comparePlanetsCanonical(a, b) {
    return (a.systemIndex - b.systemIndex) || (getOrbitSortIndex(a.orbit) - getOrbitSortIndex(b.orbit));
  }

  function colonizePlanet(state, planetId, nowMs = Date.now()) {
    if (!canColonizePlanet(state, planetId)) return null;
    const match = findGalaxyPlanetDef(state, planetId);
    if (!match) return null;

    const station = ensureSolarStation(state);
    station.ships.colony_ship = Math.max(0, Math.floor(finiteNonNeg(station.ships.colony_ship, 0)) - 1);
    syncDropPriorityOrder(state);

    const newPlanet = createColonizedPlanet(
      { ...match.planetDef, systemIndex: match.systemIndex },
      { ferrite: COLONY_STARTER_FERRITE, silicates: 0, volatiles: 0 }
    );

    state.planets.push(newPlanet);
    state.planets.sort(comparePlanetsCanonical);
    syncDropPriorityOrder(state);
    state.activePlanetId = newPlanet.id;

    if (state.stats && typeof state.stats === 'object') {
      state.stats.totalFerrite = finiteNonNeg(state.stats.totalFerrite, 0) + COLONY_STARTER_FERRITE;
    }
    state.lastTickAt = nowMs;
    return newPlanet;
  }

  function resolvePlanet(planetOrState, planetId) {
    if (!planetOrState || typeof planetOrState !== 'object') return null;
    if (Array.isArray(planetOrState.planets)) {
      return planetId !== undefined ? getPlanetById(planetOrState, planetId) : getActivePlanet(planetOrState);
    }
    return planetOrState;
  }

  function ensureSolarStation(state) {
    if (!state.solarStation || typeof state.solarStation !== 'object') {
      state.solarStation = createSolarStationState();
    }
    const station = state.solarStation;
    if (!station.buildings || typeof station.buildings !== 'object') {
      station.buildings = { solar_satellites: 0, orbital_storage: 0, shipyard: 0, orbital_drop_pods: 0 };
    }
    if (!station.resources || typeof station.resources !== 'object') {
      station.resources = zeroResourceMap();
    }
    if (!station.activeBuilds || typeof station.activeBuilds !== 'object') {
      station.activeBuilds = {};
    }
    if (!Array.isArray(station.dropPriorityOrder)) {
      station.dropPriorityOrder = [];
    }
    if (!station.ships || typeof station.ships !== 'object') {
      station.ships = { colony_ship: 0 };
    }
    if (!station.activeShipBuild || typeof station.activeShipBuild !== 'object' || !SHIP_DEFS[station.activeShipBuild.shipId]) {
      station.activeShipBuild = null;
    }
    if (!Array.isArray(station.shipQueue)) {
      station.shipQueue = [];
    }
    return station;
  }

  function getShipyardHullPointsPerTick(state, powerState) {
    const station = ensureSolarStation(state);
    if (!station.unlocked) return 0;
    const level = Math.max(0, Math.floor(finiteNonNeg(station.buildings.shipyard, 0)));
    if (level < 1) return 0;
    const pwr = powerState || getStationPowerState(state);
    const techMult = getTechModifiers(state).shipyardHullMult;
    return roundWhole(SHIPYARD_HULL_POINTS_PER_TICK * getScaledBuildingUnits(level) * techMult * pwr.gridEfficiency);
  }

  function canQueueShipBuild(state, shipId, unlockAll = false) {
    const def = SHIP_DEFS[shipId];
    if (!def || !state || typeof state !== 'object') {
      return { ok: false, reason: 'unknown_ship', willStartImmediately: false, cost: {}, missing: {} };
    }
    const station = ensureSolarStation(state);
    if (!station.unlocked && !unlockAll) {
      return { ok: false, reason: 'station_locked', willStartImmediately: false, cost: { ...def.cost }, missing: {} };
    }
    const shipyardLevel = Math.max(0, Math.floor(finiteNonNeg(station.buildings.shipyard, 0)));
    if (shipyardLevel < 1) {
      return { ok: false, reason: 'shipyard_not_built', willStartImmediately: false, cost: { ...def.cost }, missing: {} };
    }
    const cost = { ...def.cost };
    const missing = {};
    let affordable = true;
    for (const key of RESOURCE_KEYS) {
      const req = finiteNonNeg(cost[key], 0);
      const have = finiteNonNeg(station.resources[key], 0);
      if (have + 1e-9 < req) {
        affordable = false;
        missing[key] = req - have;
      }
    }
    const slipwayIdle = !station.activeShipBuild;
    const queueEmpty = station.shipQueue.length === 0;
    if (slipwayIdle && queueEmpty && affordable) {
      return { ok: true, reason: null, willStartImmediately: true, affordable: true, cost, missing: {} };
    }
    if (station.shipQueue.length >= MAX_SHIP_QUEUE_LENGTH) {
      return { ok: false, reason: 'queue_full', willStartImmediately: false, affordable, cost, missing };
    }
    return {
      ok: true,
      reason: slipwayIdle ? 'waiting_resources' : 'queued',
      willStartImmediately: false,
      affordable,
      cost,
      missing
    };
  }

  function queueShipBuild(state, shipId, nowMs = Date.now(), unlockAll = false) {
    const check = canQueueShipBuild(state, shipId, unlockAll);
    if (!check.ok) return { ok: false, reason: check.reason };
    const def = SHIP_DEFS[shipId];
    const station = ensureSolarStation(state);

    if (check.willStartImmediately) {
      spendResources(station.resources, def.cost);
      station.activeShipBuild = {
        shipId: def.id,
        hullPoints: 0,
        totalHullPoints: def.hullPoints
      };
      state.lastTickAt = nowMs;
      return { ok: true, status: 'started', shipId: def.id, queueLength: station.shipQueue.length };
    }

    station.shipQueue.push(def.id);
    state.lastTickAt = nowMs;
    return {
      ok: true,
      status: station.activeShipBuild ? 'queued' : 'waiting_resources',
      shipId: def.id,
      queueLength: station.shipQueue.length
    };
  }

  function cancelQueuedShip(state, queueIndex) {
    if (!state || typeof state !== 'object') return false;
    const station = ensureSolarStation(state);
    const idx = Math.floor(Number(queueIndex));
    if (!Number.isFinite(idx) || idx < 0 || idx >= station.shipQueue.length) return false;
    station.shipQueue.splice(idx, 1);
    return true;
  }

  function syncDropPriorityOrder(state) {
    if (!state || typeof state !== 'object') return [];
    const station = ensureSolarStation(state);
    const planets = Array.isArray(state.planets) ? state.planets : [];
    const validIds = new Set(planets.map((p) => p && p.id).filter(Boolean));
    const seen = new Set();
    const ordered = [];
    for (const id of station.dropPriorityOrder) {
      if (validIds.has(id) && !seen.has(id)) {
        seen.add(id);
        ordered.push(id);
      }
    }
    for (const p of planets) {
      if (p && p.id && !seen.has(p.id)) {
        seen.add(p.id);
        ordered.push(p.id);
      }
    }
    station.dropPriorityOrder = ordered;
    return ordered;
  }

  function setDropPodsEnabled(state, enabled) {
    if (!state || typeof state !== 'object') return false;
    const station = ensureSolarStation(state);
    station.dropPodsEnabled = Boolean(enabled);
    return true;
  }

  function setPlanetDropReceiveFilter(state, planetId, resourceKey, enabled) {
    if (!RESOURCE_KEYS.includes(resourceKey)) return false;
    const planet = resolvePlanet(state, planetId);
    if (!planet) return false;
    if (!planet.dropReceiveFilter || typeof planet.dropReceiveFilter !== 'object') {
      planet.dropReceiveFilter = { ferrite: true, silicates: true, volatiles: true };
    }
    planet.dropReceiveFilter[resourceKey] = Boolean(enabled);
    return true;
  }

  function setDropPriorityOrder(state, orderedPlanetIds) {
    if (!state || typeof state !== 'object') return [];
    const station = ensureSolarStation(state);
    if (!Array.isArray(orderedPlanetIds)) return [...syncDropPriorityOrder(state)];
    const prior = syncDropPriorityOrder(state);
    const validIds = new Set(prior);
    const seen = new Set();
    const next = [];
    for (const id of orderedPlanetIds) {
      if (validIds.has(id) && !seen.has(id)) {
        seen.add(id);
        next.push(id);
      }
    }
    for (const id of prior) {
      if (!seen.has(id)) {
        seen.add(id);
        next.push(id);
      }
    }
    station.dropPriorityOrder = next;
    return [...next];
  }

  function moveDropPriorityPlanet(state, planetId, targetIndex) {
    if (!state || typeof state !== 'object' || !planetId) return false;
    const order = [...syncDropPriorityOrder(state)];
    const fromIdx = order.indexOf(planetId);
    if (fromIdx === -1) return false;
    const clampedTarget = Math.max(0, Math.min(order.length - 1, Math.floor(Number(targetIndex) || 0)));
    if (clampedTarget === fromIdx) return false;
    const [item] = order.splice(fromIdx, 1);
    order.splice(clampedTarget, 0, item);
    ensureSolarStation(state).dropPriorityOrder = order;
    return true;
  }

  function ensurePlanetActiveBuilds(planet) {
    if (!planet.activeBuilds || typeof planet.activeBuilds !== 'object') {
      planet.activeBuilds = {};
    }
    return planet.activeBuilds;
  }

  function ensureTechBuilds(state) {
    if (!state.activeTechBuilds || typeof state.activeTechBuilds !== 'object') {
      state.activeTechBuilds = {};
    }
    return state.activeTechBuilds;
  }

  function unlockSolarStation(state) {
    if (!state || typeof state !== 'object') return false;
    const station = ensureSolarStation(state);
    if (station.unlocked) return false;
    station.unlocked = true;
    const orbitalCap = getOrbitalStorageCap(station.buildings.orbital_storage || 0, state);
    for (const key of RESOURCE_KEYS) {
      station.resources[key] = Math.min(orbitalCap, finiteNonNeg(STARTER_ORBITAL_STOCKPILE[key], 0));
    }
    station.ships.colony_ship = Math.max(1, Math.floor(finiteNonNeg(station.ships.colony_ship, 0)));
    return true;
  }

  function parseCheckpointId(raw) {
    if (raw === null || raw === undefined) return null;
    const str = String(raw).trim();
    if (!/^\d+$/.test(str)) return null;
    const id = Number(str);
    return Object.prototype.hasOwnProperty.call(DEV_CHECKPOINTS, id) ? id : null;
  }

  function getRequiredSolarLevel(planetOrState, targetDemand, planetId) {
    const planet = resolvePlanet(planetOrState, planetId);
    const rawMult = Number(planet && planet.multipliers && planet.multipliers.power);
    const powerMult = Number.isFinite(rawMult) && rawMult > 0 ? rawMult : 1;
    const solarMult = getTechModifiers(planetOrState).solarOutputMult;
    const target = finiteNonNeg(targetDemand, 0);
    for (let level = 0; level <= 999; level++) {
      if (BASE_POWER_SUPPLY + getSolarPowerSupply(level, powerMult, solarMult) >= target - 1e-9) {
        return level;
      }
    }
    return 999;
  }

  function applyCheckpoint(state, checkpointId, nowMs = Date.now()) {
    const id = parseCheckpointId(checkpointId);
    if (id === null || !state || typeof state !== 'object') return false;
    const homeworld = state.planets && state.planets[0];
    if (!homeworld) return false;

    if (id === 1 || id === 2 || id === 3 || id === 4) {
      state.planets = [homeworld];
      state.activePlanetId = homeworld.id;
      state.activeTechBuilds = {};
      state.maxConcurrentResearch = DEFAULT_MAX_CONCURRENT_RESEARCH;
      state.solarStation = createSolarStationState();

      homeworld.buildings.ferrite_miner = 3;
      homeworld.buildings.silicate_extractor = 3;
      homeworld.buildings.volatile_harvester = 3;
      homeworld.buildings.storage_depot = 3;
      homeworld.buildings.space_elevator = 0;
      homeworld.elevatorEnabled = true;
      homeworld.dropReceiveFilter = { ferrite: true, silicates: true, volatiles: true };
      homeworld.activeBuilds = {};

      for (const techId of TECH_ORDER) {
        state.tech[techId] = 0;
      }
      for (const techId of TIER_1_TECH_IDS) {
        state.tech[techId] = 1;
      }
      state.techTabUnlocked = true;

      const targetDemand =
        3 * BUILDING_DEFS.ferrite_miner.powerDrawPerLevel +
        3 * BUILDING_DEFS.silicate_extractor.powerDrawPerLevel +
        3 * BUILDING_DEFS.volatile_harvester.powerDrawPerLevel +
        BUILDING_DEFS.space_elevator.powerDrawPerLevel;
      homeworld.buildings.solar = getRequiredSolarLevel(state, targetDemand, homeworld.id);

      state.milestoneWon = false;
      state.milestoneWonAt = null;
      state.tickAccumulator = 0;
      state.tickCount = 0;

      const elevatorCost = BUILDING_DEFS.space_elevator.getCost(0);
      const caps = getStorageCaps(state, homeworld.id);
      if (!state.stats || typeof state.stats !== 'object') {
        state.stats = {};
      }
      for (const key of RESOURCE_KEYS) {
        const amount = Math.min(caps[key], finiteNonNeg(elevatorCost[key], 0));
        homeworld.resources[key] = amount;
        state.stats[toTotalStatKey(key)] = amount;
      }
      state.stats.manualClicks = 0;
      state.stats.playTimeSeconds = 0;
      state.lastTickAt = nowMs;

      if (id === 2 || id === 3 || id === 4) {
        homeworld.buildings.space_elevator = 1;
        homeworld.elevatorEnabled = true;
        for (const key of RESOURCE_KEYS) {
          homeworld.resources[key] = caps[key];
          state.stats[toTotalStatKey(key)] = caps[key];
        }
        state.milestoneWon = true;
        state.milestoneWonAt = nowMs;
        unlockSolarStation(state);
      }

      if (id === 3 || id === 4) {
        const systemPlanets = getSystemPlanets(state, 0);
        const orbitB = systemPlanets[1];
        if (orbitB) {
          colonizePlanet(state, orbitB.id, nowMs);
        }
        state.tech.orbital_drop_pods = 1;
        state.solarStation.buildings.solar_satellites = 1;
        state.solarStation.buildings.orbital_drop_pods = 1;
        state.solarStation.dropPodsEnabled = true;
        state.solarStation.dropProgressSeconds = 0;
        const orbCap = getOrbitalStorageCap(state.solarStation.buildings.orbital_storage || 0, state);
        state.solarStation.resources = {
          ferrite: Math.min(orbCap, 6000),
          silicates: Math.min(orbCap, 4000),
          volatiles: Math.min(orbCap, 3000)
        };
      }

      if (id === 4) {
        const orbitB = state.planets[1];
        if (orbitB) {
          orbitB.buildings.ferrite_miner = 3;
          orbitB.buildings.silicate_extractor = 3;
          orbitB.buildings.volatile_harvester = 3;
          orbitB.buildings.storage_depot = 3;
          orbitB.buildings.space_elevator = 1;
          orbitB.elevatorEnabled = true;
          orbitB.buildings.solar = getRequiredSolarLevel(state, targetDemand, orbitB.id);
          const bCaps = getStorageCaps(state, orbitB.id);
          for (const key of RESOURCE_KEYS) {
            orbitB.resources[key] = bCaps[key];
          }
        }
        state.tech.orbital_shipyard = 1;
        state.solarStation.buildings.shipyard = 1;
        const orbCap = getOrbitalStorageCap(state.solarStation.buildings.orbital_storage || 0, state);
        state.solarStation.resources = {
          ferrite: Math.min(orbCap, 6000),
          silicates: Math.min(orbCap, 4000),
          volatiles: Math.min(orbCap, 4800)
        };
        state.solarStation.activeShipBuild = null;
        state.solarStation.shipQueue = [];
      }

      syncDropPriorityOrder(state);
      resetAllOverdrive(state);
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

  function getStorageCaps(planetOrState, planetId) {
    const planet = resolvePlanet(planetOrState, planetId);
    const cap = getUnifiedStorageCap(planet && planet.buildings ? planet.buildings.storage_depot : 0, planetOrState);
    return mapResources(() => cap);
  }

  function getOrbitalStorageCaps(state) {
    const station = state && state.solarStation;
    const level = station && station.buildings ? station.buildings.orbital_storage : 0;
    const cap = getOrbitalStorageCap(level, state);
    return mapResources(() => cap);
  }

  function getElevatorUpkeepPerTick(level) {
    const L = Math.max(0, Math.floor(Number(level) || 0));
    const upkeep = {};
    for (const key of RESOURCE_KEYS) {
      const extractorId = RESOURCE_EXTRACTOR_MAP[key];
      upkeep[key] = L <= 0 ? 0 : roundWhole(ELEVATOR_UPKEEP_RATIO * L * BUILDING_DEFS[extractorId].baseOutput, 1);
    }
    return upkeep;
  }

  function getElevatorLiftCapPerTick(level, stateOrTech) {
    const L = Math.max(0, Math.floor(Number(level) || 0));
    const units = getScaledBuildingUnits(L);
    const techMult = getTechModifiers(stateOrTech).elevatorLiftMult;
    const liftCap = {};
    for (const key of RESOURCE_KEYS) {
      const extractorId = RESOURCE_EXTRACTOR_MAP[key];
      liftCap[key] = units <= 0 ? 0 : roundWhole(ELEVATOR_LIFT_CAP_RATIO * units * BUILDING_DEFS[extractorId].baseOutput * techMult, 1);
    }
    return liftCap;
  }

  /**
   * Equal-share iterative water-filling allocator.
   * Distributes totalAvailable equally across positive demand entries, clamping each
   * entry at its demand and redistributing unused headroom to remaining entries.
   */
  function waterFillEqualShare(entries, totalAvailable) {
    const allocated = {};
    let remaining = finiteNonNeg(totalAvailable, 0);
    const active = [];

    for (const entry of entries) {
      if (!entry || entry.demand <= 1e-12) continue;
      allocated[entry.id] = 0;
      active.push({ id: entry.id, rem: entry.demand });
    }

    while (active.length > 0 && remaining > 1e-12) {
      const share = remaining / active.length;
      let anyCapped = false;
      const nextActive = [];

      for (const item of active) {
        if (item.rem <= share + 1e-12) {
          allocated[item.id] += item.rem;
          remaining = Math.max(0, remaining - item.rem);
          anyCapped = true;
        } else {
          nextActive.push(item);
        }
      }

      if (!anyCapped) {
        for (const item of active) {
          allocated[item.id] += share;
        }
        remaining = 0;
        break;
      }

      active.length = 0;
      for (const item of nextActive) active.push(item);
    }

    return allocated;
  }

  function isOverdriveBuilding(buildingId) {
    return OVERDRIVE_BUILDING_IDS.includes(buildingId);
  }

  function createOverdriveMap() {
    return {
      ferrite_miner: 0,
      silicate_extractor: 0,
      volatile_harvester: 0
    };
  }

  function ensurePlanetOverdrive(planet) {
    if (!planet || typeof planet !== 'object') return createOverdriveMap();
    if (!planet.overdrive || typeof planet.overdrive !== 'object') {
      planet.overdrive = createOverdriveMap();
    }
    for (const id of OVERDRIVE_BUILDING_IDS) {
      const raw = Number(planet.overdrive[id]);
      if (!Number.isFinite(raw) || raw <= 0) {
        planet.overdrive[id] = 0;
      } else {
        planet.overdrive[id] = Math.min(OVERDRIVE_MAX, raw);
      }
    }
    return planet.overdrive;
  }

  function isBuildingToggleDisabled(site, def, requireBuilt = false) {
    if (!site || !def || !def.toggleFlag) return false;
    if (requireBuilt && ((site.buildings && site.buildings[def.id]) || 0) < 1) return false;
    return site[def.toggleFlag] === false;
  }

  function computePowerDemand(site, defs, order) {
    const b = (site && site.buildings) || {};
    let demand = 0;
    for (const id of order) {
      const def = defs[id];
      if (!def || def.powerDrawPerLevel <= 0) continue;
      if (isBuildingToggleDisabled(site, def, false)) continue;
      demand += (b[id] || 0) * def.powerDrawPerLevel;
    }
    return demand;
  }

  function computePowerMetrics(baseSupply, generatorSupply, powerDemand) {
    const powerSupply = baseSupply + generatorSupply;
    const gridEfficiency = powerDemand <= 0 ? 1 : Math.min(1, powerSupply / powerDemand);
    return {
      basePowerSupply: baseSupply,
      powerSupply,
      powerDemand,
      powerNet: powerSupply - powerDemand,
      gridEfficiency,
      isBrownout: powerDemand > powerSupply + 1e-9
    };
  }

  function getPlanetPowerState(planetOrState, planetId, precomputedTechMods) {
    const planet = resolvePlanet(planetOrState, planetId);
    if (!planet || !planet.buildings || !planet.multipliers) {
      return {
        ...computePowerMetrics(BASE_POWER_SUPPLY, 0, 0),
        solarSupply: 0
      };
    }
    const techMods = precomputedTechMods || getTechModifiers(planetOrState);
    const solarSupply = getSolarPowerSupply(planet.buildings.solar || 0, planet.multipliers.power, techMods.solarOutputMult);
    const powerDemand = computePowerDemand(planet, BUILDING_DEFS, BUILDING_ORDER);
    return {
      ...computePowerMetrics(BASE_POWER_SUPPLY, solarSupply, powerDemand),
      solarSupply
    };
  }

  function isPlanetBrownout(planetOrState, planetId) {
    return getPlanetPowerState(planetOrState, planetId).isBrownout;
  }

  function resetPlanetOverdrive(state, planet) {
    if (planet && typeof planet === 'object') {
      planet.overdrive = createOverdriveMap();
      if (state && state.overdriveTarget && state.overdriveTarget.planetId === planet.id) {
        state.overdriveTarget = null;
      }
    }
  }

  function getBuildingOverdrive(planetOrState, buildingId, planetId) {
    if (!isOverdriveBuilding(buildingId)) return 0;
    const planet = resolvePlanet(planetOrState, planetId);
    if (!planet || (planet.buildings && planet.buildings[buildingId] || 0) < 1) return 0;
    if (isPlanetBrownout(planetOrState, planetId)) return 0;
    return ensurePlanetOverdrive(planet)[buildingId];
  }

  function getOverdriveDecayRate(activeCount) {
    const count = Math.floor(Number(activeCount) || 0);
    if (count <= 0) return 0;
    return OVERDRIVE_BASE_DECAY_RATE + OVERDRIVE_DECAY_STEP * (count - 1);
  }

  function getValidOverdriveTarget(state) {
    if (!state || typeof state !== 'object' || !state.overdriveTarget || typeof state.overdriveTarget !== 'object') {
      return null;
    }
    const { planetId, buildingId } = state.overdriveTarget;
    if (!isOverdriveBuilding(buildingId)) {
      state.overdriveTarget = null;
      return null;
    }
    const planet = getPlanetById(state, planetId);
    if (!planet || (planet.buildings && planet.buildings[buildingId] || 0) < 1 || isPlanetBrownout(state, planet.id)) {
      state.overdriveTarget = null;
      return null;
    }
    return { planet, buildingId };
  }

  function getActiveOverdriveCount(state) {
    if (!state || !Array.isArray(state.planets)) return 0;
    const target = getValidOverdriveTarget(state);
    let count = 0;
    for (const planet of state.planets) {
      if (isPlanetBrownout(state, planet.id)) continue;
      const od = ensurePlanetOverdrive(planet);
      for (const bId of OVERDRIVE_BUILDING_IDS) {
        if ((planet.buildings && planet.buildings[bId] || 0) < 1) continue;
        const isTarget = Boolean(target && target.planet.id === planet.id && target.buildingId === bId);
        if (isTarget || od[bId] > 1e-9) {
          count += 1;
        }
      }
    }
    return count;
  }

  function setOverdriveTarget(state, planetId, buildingId) {
    if (!state || typeof state !== 'object') return false;
    if (!isOverdriveBuilding(buildingId)) {
      state.overdriveTarget = null;
      return false;
    }
    const planet = getPlanetById(state, planetId);
    if (!planet || (planet.buildings && planet.buildings[buildingId] || 0) < 1 || isPlanetBrownout(state, planet.id)) {
      state.overdriveTarget = null;
      return false;
    }
    state.overdriveTarget = { planetId: planet.id, buildingId };
    return true;
  }

  function clearOverdriveTarget(state) {
    if (!state || typeof state !== 'object') return;
    state.overdriveTarget = null;
  }

  function isResearchOverdriveCharging(state) {
    return Boolean(state && state.researchOverdriveActive && getActiveResearchCount(state) > 0);
  }

  function setResearchOverdriveActive(state, active) {
    if (!state || typeof state !== 'object') return false;
    state.researchOverdriveActive = Boolean(active);
    return state.researchOverdriveActive;
  }

  function clearResearchOverdriveActive(state) {
    if (!state || typeof state !== 'object') return;
    state.researchOverdriveActive = false;
  }

  function resetResearchOverdrive(state) {
    if (!state || typeof state !== 'object') return;
    state.researchOverdrive = 0;
    state.researchOverdriveActive = false;
  }

  function resetAllOverdrive(state) {
    if (!state || typeof state !== 'object') return;
    state.overdriveTarget = null;
    resetResearchOverdrive(state);
    if (!Array.isArray(state.planets)) return;
    for (const planet of state.planets) {
      if (!planet || typeof planet !== 'object') continue;
      planet.overdrive = createOverdriveMap();
    }
  }

  function getResearchOverdriveStep(state) {
    let o0 = getResearchOverdrive(state);
    if (o0 <= 1e-9) o0 = 0;
    else if (o0 >= RESEARCH_OVERDRIVE_MAX - 1e-9) o0 = RESEARCH_OVERDRIVE_MAX;
    const charging = isResearchOverdriveCharging(state);
    let k = 0;
    let tKink = Infinity;
    if (charging) {
      if (o0 < RESEARCH_OVERDRIVE_MAX) {
        k = RESEARCH_OVERDRIVE_GAIN_RATE;
        tKink = (RESEARCH_OVERDRIVE_MAX - o0) / k;
      }
    } else if (o0 > 0) {
      k = -RESEARCH_OVERDRIVE_DECAY_RATE;
      tKink = o0 / RESEARCH_OVERDRIVE_DECAY_RATE;
    }
    return { o0, k, tKink };
  }

  function getTechTimeToCompletion(remWork, researchSpeedMult, roStep) {
    if (remWork <= 0) return 0;
    const lEff = remWork / Math.max(0.01, researchSpeedMult);
    const v0 = 1 + roStep.o0;
    if (Math.abs(roStep.k) < 1e-12) return lEff / v0;
    const disc = v0 * v0 + 2 * roStep.k * lEff;
    if (disc < 0) return Infinity;
    return (2 * lEff) / (v0 + Math.sqrt(disc));
  }

  function stepOverdrive(state, dt) {
    if (!state || !Array.isArray(state.planets) || !Number.isFinite(dt) || dt <= 0) return;
    const target = getValidOverdriveTarget(state);
    let rem = dt;

    while (rem > 1e-9) {
      let activeCount = 0;
      let targetOd = null;
      let targetId = null;
      const decaying = [];

      for (const planet of state.planets) {
        if (isPlanetBrownout(state, planet.id)) {
          resetPlanetOverdrive(state, planet);
          continue;
        }
        const od = ensurePlanetOverdrive(planet);
        for (const bId of OVERDRIVE_BUILDING_IDS) {
          if ((planet.buildings && planet.buildings[bId] || 0) < 1) {
            od[bId] = 0;
            continue;
          }
          const isTarget = Boolean(target && target.planet.id === planet.id && target.buildingId === bId);
          if (od[bId] <= 1e-9) {
            od[bId] = 0;
          }
          if (isTarget) {
            activeCount += 1;
            targetOd = od;
            targetId = bId;
          } else if (od[bId] > 0) {
            activeCount += 1;
            decaying.push({ od, id: bId, val: od[bId] });
          }
        }
      }

      if (activeCount === 0) break;

      const decayRate = decaying.length > 0 ? getOverdriveDecayRate(activeCount) : 0;
      let step = rem;
      if (decayRate > 0) {
        for (const item of decaying) {
          const toZero = item.val / decayRate;
          if (toZero < step) step = toZero;
        }
      }

      if (step <= 1e-12) {
        for (const item of decaying) {
          if (item.od[item.id] <= 1e-9) item.od[item.id] = 0;
        }
        break;
      }

      if (targetOd && targetId) {
        targetOd[targetId] = Math.min(OVERDRIVE_MAX, targetOd[targetId] + OVERDRIVE_GAIN_RATE * step);
      }
      for (const item of decaying) {
        const nextVal = item.val - decayRate * step;
        item.od[item.id] = nextVal <= 1e-9 ? 0 : nextVal;
      }

      rem -= step;
    }
  }

  function serializeState(state) {
    return JSON.stringify(state, (key, value) => (
      key === 'overdrive' ||
      key === 'overdriveTarget' ||
      key === 'researchOverdrive' ||
      key === 'researchOverdriveActive'
        ? undefined
        : value
    ));
  }

  function getDerivedRates(planetOrState, planetId) {
    const planet = resolvePlanet(planetOrState, planetId);
    const techMods = getTechModifiers(planetOrState);
    const caps = getStorageCaps(planetOrState, planetId);
    const mult = planet.multipliers;
    const b = planet.buildings;
    const power = getPlanetPowerState(planetOrState, planetId, techMods);

    const ferriteTricklePerTick = (b.ferrite_miner || 0) === 0 ? BASE_FERRITE_TRICKLE : 0;
    const rawOd = power.isBrownout ? null : ensurePlanetOverdrive(planet);
    const overdrive = mapResources((key) => {
      const extractorId = RESOURCE_EXTRACTOR_MAP[key];
      return rawOd && (b[extractorId] || 0) >= 1 ? rawOd[extractorId] : 0;
    });
    const overdriveMultipliers = mapResources((key) => 1 + overdrive[key]);

    const ratesPerTick = mapResources((key) => {
      const extractorId = RESOURCE_EXTRACTOR_MAP[key];
      const trickle = key === 'ferrite' ? ferriteTricklePerTick : 0;
      return trickle + getExtractorOutputPerTick(extractorId, b[extractorId] || 0, mult[key], {
        gridEfficiency: power.gridEfficiency,
        overdrive: overdrive[key],
        techMult: techMods.extractorOutputMult
      });
    });

    const rates = mapResources((key) => ratesPerTick[key] / TICK_INTERVAL_SECONDS);

    const baseRates = mapResources((key) => {
      const extractorId = RESOURCE_EXTRACTOR_MAP[key];
      const trickle = key === 'ferrite' ? ferriteTricklePerTick : 0;
      return (trickle + getExtractorOutputPerTick(extractorId, b[extractorId] || 0, mult[key], {
        techMult: techMods.extractorOutputMult
      })) / TICK_INTERVAL_SECONDS;
    });

    return {
      caps,
      cap: caps.ferrite,
      ...power,
      overdrive,
      overdriveMultipliers,
      rates,
      ratesPerTick,
      baseRates
    };
  }

  /**
   * Read-only Space Elevator uplift solver used by both tick() and UI readouts.
   * Implements exact MILESTONE_2_SPEC equations: cap epsilon, flat upkeep guard,
   * simultaneous equal-share water-filling across planets for orbFree[r], and
   * all-or-nothing per-planet status classification.
   */
  function computeSpaceElevatorUplift(state) {
    const station = ensureSolarStation(state);
    const orbitalCap = getOrbitalStorageCap(station.buildings.orbital_storage || 0, state);
    const orbFree = mapResources((key) => Math.max(0, orbitalCap - (station.resources[key] || 0)));
    const totalLifted = zeroResourceMap();
    const perPlanet = {};
    const wantByResource = mapResources(() => []);

    for (const planet of state.planets) {
      const derived = getDerivedRates(state, planet.id);
      const level = planet.buildings.space_elevator || 0;
      const upkeep = getElevatorUpkeepPerTick(level);
      const liftCap = getElevatorLiftCapPerTick(level, state);
      const wantLift = zeroResourceMap();
      const lifted = zeroResourceMap();
      let prelimStatus = 'check';

      if (level < 1) {
        prelimStatus = 'not_built';
      } else if (planet.elevatorEnabled === false) {
        prelimStatus = 'off';
      } else if (derived.isBrownout) {
        prelimStatus = 'brownout';
      } else {
        let canPayUpkeep = true;
        for (const key of RESOURCE_KEYS) {
          if ((planet.resources[key] || 0) + derived.ratesPerTick[key] < upkeep[key] - 1e-9) {
            canPayUpkeep = false;
            break;
          }
        }
        if (!canPayUpkeep) {
          prelimStatus = 'low_upkeep';
        } else {
          let anyAtCap = false;
          for (const key of RESOURCE_KEYS) {
            const atCap = (planet.resources[key] || 0) >= derived.caps[key] - 1e-6;
            if (atCap) {
              anyAtCap = true;
              const desired = Math.min(liftCap[key], Math.max(0, derived.ratesPerTick[key] - upkeep[key]));
              wantLift[key] = desired;
              if (desired > 1e-9) {
                wantByResource[key].push({ id: planet.id, demand: desired });
              }
            }
          }
          if (!anyAtCap) {
            prelimStatus = 'below_cap';
          }
        }
      }

      perPlanet[planet.id] = {
        planetId: planet.id,
        level,
        enabled: planet.elevatorEnabled !== false,
        derived,
        upkeep,
        liftCap,
        wantLift,
        lifted,
        status: prelimStatus
      };
    }

    if (station.unlocked) {
      for (const key of RESOURCE_KEYS) {
        const demands = wantByResource[key];
        if (demands.length === 0 || orbFree[key] <= 1e-6) continue;
        const alloc = waterFillEqualShare(demands, orbFree[key]);
        for (const pId of Object.keys(alloc)) {
          const amount = alloc[pId];
          perPlanet[pId].lifted[key] = amount;
          totalLifted[key] += amount;
        }
      }
    }

    for (const planet of state.planets) {
      const entry = perPlanet[planet.id];
      if (entry.status !== 'check') continue;
      const liftedSum = RESOURCE_KEYS.reduce((acc, k) => acc + entry.lifted[k], 0);
      if (liftedSum > 1e-9) {
        entry.status = 'lifting';
      } else if (!station.unlocked && RESOURCE_KEYS.some((k) => entry.wantLift[k] > 1e-9)) {
        entry.status = 'station_locked';
      } else if (RESOURCE_KEYS.some((k) => entry.wantLift[k] > 1e-9 && orbFree[k] <= 1e-6)) {
        entry.status = 'orbit_full';
      } else {
        entry.status = 'no_surplus';
      }
    }

    return {
      perPlanet,
      totalLifted,
      orbitalCap,
      orbFree
    };
  }

  function getStationPowerState(state, precomputedTechMods) {
    const station = ensureSolarStation(state);
    const techMods = precomputedTechMods || getTechModifiers(state);
    const satelliteSupply = getSatellitePowerSupply(station.buildings.solar_satellites || 0, techMods.solarOutputMult);
    const powerDemand = computePowerDemand(station, STATION_BUILDING_DEFS, STATION_BUILDING_ORDER);
    return {
      ...computePowerMetrics(BASE_STATION_POWER_SUPPLY, satelliteSupply, powerDemand),
      satelliteSupply
    };
  }

  function isDropPodsActiveAndPowered(state) {
    const station = ensureSolarStation(state);
    if (!station.unlocked) return false;
    if ((station.buildings.orbital_drop_pods || 0) < 1) return false;
    if (station.dropPodsEnabled === false) return false;
    return getStationPowerState(state).gridEfficiency >= 1 - 1e-9;
  }

  function getNormalizedDropPriorityOrder(state) {
    const station = ensureSolarStation(state);
    const planets = Array.isArray(state.planets) ? state.planets : [];
    const validIds = new Set(planets.map((p) => p && p.id).filter(Boolean));
    const seen = new Set();
    const ordered = [];
    if (Array.isArray(station.dropPriorityOrder)) {
      for (const id of station.dropPriorityOrder) {
        if (validIds.has(id) && !seen.has(id)) {
          seen.add(id);
          ordered.push(id);
        }
      }
    }
    for (const p of planets) {
      if (p && p.id && !seen.has(p.id)) {
        seen.add(p.id);
        ordered.push(p.id);
      }
    }
    return ordered;
  }

  /**
   * Pure read-only Orbital Drop Pods allocator cascading top-to-bottom through
   * dropPriorityOrder and equal-share water-filling remaining budget across each
   * planet's opted-in resources.
   */
  function computeOrbitalDropPlan(state) {
    const station = ensureSolarStation(state);
    const level = station.buildings.orbital_drop_pods || 0;
    const totalBudget = getDropPodBudget(level, state);
    let remBudget = totalBudget;
    const remOrbital = mapResources((key) => finiteNonNeg(station.resources[key], 0));
    const totalGross = zeroResourceMap();
    const totalNet = zeroResourceMap();

    const orderedPlanetIds = getNormalizedDropPriorityOrder(state);
    const perPlanet = {};

    orderedPlanetIds.forEach((planetId, priorityIndex) => {
      const planet = getPlanetById(state, planetId);
      if (!planet) return;
      const caps = getStorageCaps(state, planetId);
      const freeSpace = {};
      const filter = {};
      const gross = zeroResourceMap();
      const net = zeroResourceMap();
      const entries = [];
      let anyFilterOn = false;
      let anyFreeSpace = false;
      let anyOrbitalStockForFiltered = false;

      for (const key of RESOURCE_KEYS) {
        const free = Math.max(0, caps[key] - finiteNonNeg(planet.resources[key], 0));
        const optIn = !(planet.dropReceiveFilter && planet.dropReceiveFilter[key] === false);
        freeSpace[key] = free;
        filter[key] = optIn;
        if (optIn) anyFilterOn = true;
        if (optIn && free > 1e-6) {
          anyFreeSpace = true;
          if (remOrbital[key] > 1e-6) {
            anyOrbitalStockForFiltered = true;
            if (level >= 1 && remBudget > 1e-9) {
              entries.push({
                id: key,
                demand: Math.min(remOrbital[key], free / DROP_DELIVERY_RATIO)
              });
            }
          }
        }
      }

      if (entries.length > 0 && remBudget > 1e-9) {
        const alloc = waterFillEqualShare(entries, remBudget);
        for (const key of Object.keys(alloc)) {
          const g = Math.min(remOrbital[key], Math.max(0, alloc[key]));
          const n = Math.min(freeSpace[key], g * DROP_DELIVERY_RATIO);
          gross[key] = g;
          net[key] = n;
          remOrbital[key] = Math.max(0, remOrbital[key] - g);
          remBudget = Math.max(0, remBudget - g);
          totalGross[key] += g;
          totalNet[key] += n;
        }
      }

      const planetGrossSum = RESOURCE_KEYS.reduce((acc, k) => acc + gross[k], 0);
      let planHint = 'delivering';
      if (planetGrossSum <= 1e-9) {
        if (!anyFilterOn) planHint = 'filters_off';
        else if (!anyFreeSpace) planHint = 'vaults_full';
        else if (!anyOrbitalStockForFiltered) planHint = 'orbit_empty';
        else planHint = 'budget_exhausted';
      }

      perPlanet[planetId] = {
        planetId,
        priorityIndex,
        caps,
        freeSpace,
        filter,
        gross,
        net,
        planHint
      };
    });

    return {
      level,
      totalBudget,
      usedBudget: Math.max(0, totalBudget - remBudget),
      remainingBudget: remBudget,
      orderedPlanetIds,
      perPlanet,
      totalGross,
      totalNet
    };
  }

  function getShipBuildEtaSeconds(hullPointsRemaining, hpPerTick) {
    if (!(hpPerTick > 1e-6)) return Infinity;
    const rem = Math.max(0, Number(hullPointsRemaining) || 0);
    return Math.ceil(rem / hpPerTick) * TICK_INTERVAL_SECONDS;
  }

  function getOrbitalDerivedRates(state) {
    const station = ensureSolarStation(state);
    const power = getStationPowerState(state);
    const uplift = computeSpaceElevatorUplift(state);
    const dropPodsLevel = station.buildings.orbital_drop_pods || 0;
    const dropPodsEnabled = station.dropPodsEnabled !== false;
    const dropProgressSeconds = Math.min(DROP_CYCLE_SECONDS, finiteNonNeg(station.dropProgressSeconds, 0));
    const dropPowerDraw = dropPodsEnabled ? dropPodsLevel * STATION_BUILDING_DEFS.orbital_drop_pods.powerDrawPerLevel : 0;
    let dropStatus = 'not_built';
    if (dropPodsLevel >= 1) {
      if (!dropPodsEnabled) dropStatus = 'paused';
      else if (power.isBrownout) dropStatus = 'brownout';
      else if (dropProgressSeconds >= DROP_CYCLE_SECONDS - 1e-9) dropStatus = 'ready';
      else dropStatus = 'charging';
    }
    const dropPlan = computeOrbitalDropPlan(state);
    const shipyardLevel = station.buildings.shipyard || 0;
    const shipyardPowerDraw = shipyardLevel * STATION_BUILDING_DEFS.shipyard.powerDrawPerLevel;
    const shipyardHpPerTick = getShipyardHullPointsPerTick(state, power);
    let shipyardStatus = 'not_built';
    if (shipyardLevel >= 1) {
      if (station.activeShipBuild) shipyardStatus = 'assembling';
      else if (station.shipQueue.length > 0) shipyardStatus = 'waiting_resources';
      else shipyardStatus = 'idle';
    }
    let activeShipEtaSeconds = null;
    if (station.activeShipBuild) {
      const def = SHIP_DEFS[station.activeShipBuild.shipId];
      const targetHp = station.activeShipBuild.totalHullPoints || (def ? def.hullPoints : 1);
      const curHp = Math.min(targetHp, Math.max(0, station.activeShipBuild.hullPoints || 0));
      activeShipEtaSeconds = getShipBuildEtaSeconds(targetHp - curHp, shipyardHpPerTick);
    }

    return {
      cap: uplift.orbitalCap,
      caps: mapResources(() => uplift.orbitalCap),
      ...power,
      inflowPerTick: uplift.totalLifted,
      planetUplifts: uplift.perPlanet,
      dropPodsLevel,
      dropPodsEnabled,
      dropBudget: dropPlan.totalBudget,
      dropPowerDraw,
      dropProgressSeconds,
      dropCycleSeconds: DROP_CYCLE_SECONDS,
      dropStatus,
      dropPlan,
      shipyardLevel,
      shipyardPowerDraw,
      shipyardHpPerTick,
      activeShipBuild: station.activeShipBuild,
      activeShipEtaSeconds,
      shipQueue: station.shipQueue,
      shipyardStatus
    };
  }

  function setSpaceElevatorEnabled(state, enabled, planetId, nowMs = Date.now()) {
    const planet = resolvePlanet(state, planetId);
    if (!planet) return false;
    planet.elevatorEnabled = Boolean(enabled);
    if (isPlanetBrownout(state, planet.id)) {
      resetPlanetOverdrive(state, planet);
    }
    maybeCompleteMilestone(state, nowMs);
    return true;
  }

  function wouldSiteUpgradeExceedPower(site, defs, buildingId, derivedPower) {
    if (!site) return false;
    const def = defs[buildingId];
    if (!def || def.powerDrawPerLevel <= 0) return false;
    const level = site.buildings[buildingId] || 0;
    if (level >= def.maxLevel) return false;
    if (isBuildingToggleDisabled(site, def, true)) return false;
    let pendingDraw = 0;
    const activeBuilds = site.activeBuilds;
    if (activeBuilds && typeof activeBuilds === 'object') {
      for (const bId of Object.keys(activeBuilds)) {
        if (bId === buildingId) continue;
        const activeDef = defs[bId];
        if (!activeDef || activeDef.powerDrawPerLevel <= 0) continue;
        if (isBuildingToggleDisabled(site, activeDef, true)) continue;
        pendingDraw += activeDef.powerDrawPerLevel;
      }
    }
    return derivedPower.powerDemand + pendingDraw + def.powerDrawPerLevel > derivedPower.powerSupply + 1e-9;
  }

  function wouldUpgradeExceedPower(planetOrState, buildingId, derived, planetId) {
    const planet = resolvePlanet(planetOrState, planetId);
    if (!planet) return false;
    const d = derived || getPlanetPowerState(planetOrState, planetId);
    return wouldSiteUpgradeExceedPower(planet, BUILDING_DEFS, buildingId, d);
  }

  function wouldStationUpgradeExceedPower(state, buildingId, orbitalDerived) {
    if (!state || typeof state !== 'object') return false;
    const station = ensureSolarStation(state);
    const d = orbitalDerived || getStationPowerState(state);
    return wouldSiteUpgradeExceedPower(station, STATION_BUILDING_DEFS, buildingId, d);
  }

  function getSiteBuildingCost(site, defs, buildingId) {
    const def = defs[buildingId];
    if (!site || !def) return null;
    const level = site.buildings[buildingId] || 0;
    if (level >= def.maxLevel) return null;
    return def.getCost(level);
  }

  function getSiteBuildingDuration(site, defs, buildingId) {
    const def = defs[buildingId];
    if (!site || !def) return 0;
    const level = site.buildings[buildingId] || 0;
    if (level >= def.maxLevel) return 0;
    return def.getDuration(level);
  }

  function isSiteBuildingUnlocked(state, defs, buildingId, unlockAll = false) {
    const def = defs[buildingId];
    if (!def) return false;
    if (unlockAll) return true;
    return isTechUnlocked(state, def.requiresTech);
  }

  function ensureSiteActiveBuilds(site) {
    if (!site.activeBuilds || typeof site.activeBuilds !== 'object') {
      site.activeBuilds = {};
    }
    return site.activeBuilds;
  }

  function canUpgradeSiteBuilding(state, site, defs, buildingId, unlockAll = false, requireSiteUnlocked = false) {
    const def = defs[buildingId];
    if (!def || !site) return false;
    if (requireSiteUnlocked && !site.unlocked && !unlockAll) return false;
    if (!isSiteBuildingUnlocked(state, defs, buildingId, unlockAll)) return false;
    const active = ensureSiteActiveBuilds(site);
    if (active[buildingId]) return false;
    const level = site.buildings[buildingId] || 0;
    if (level >= def.maxLevel) return false;
    return canAfford(site, def.getCost(level));
  }

  function startSiteBuildingUpgrade(state, site, defs, buildingId, nowMs = Date.now(), unlockAll = false, requireSiteUnlocked = false) {
    if (!canUpgradeSiteBuilding(state, site, defs, buildingId, unlockAll, requireSiteUnlocked)) return false;
    const def = defs[buildingId];
    const level = site.buildings[buildingId] || 0;
    const cost = def.getCost(level);
    const duration = def.getDuration(level);
    spendResources(site.resources, cost);
    const active = ensureSiteActiveBuilds(site);
    active[buildingId] = {
      progress: 0,
      duration,
      targetLevel: level + 1
    };
    state.lastTickAt = nowMs;
    return true;
  }

  function getBuildingCost(planetOrState, buildingId, planetId) {
    return getSiteBuildingCost(resolvePlanet(planetOrState, planetId), BUILDING_DEFS, buildingId);
  }

  function getBuildingDuration(planetOrState, buildingId, planetId) {
    return getSiteBuildingDuration(resolvePlanet(planetOrState, planetId), BUILDING_DEFS, buildingId);
  }

  function canAfford(target, cost) {
    if (!target || !cost) return false;
    const resources = target.resources || (Array.isArray(target.planets) ? getActivePlanet(target).resources : null);
    if (!resources) return false;
    for (const key of Object.keys(cost)) {
      if ((resources[key] || 0) + 1e-9 < cost[key]) {
        return false;
      }
    }
    return true;
  }

  function spendResources(resources, cost) {
    for (const key of Object.keys(cost)) {
      resources[key] = Math.max(0, (resources[key] || 0) - cost[key]);
    }
  }

  function isBuildingUnlocked(state, buildingId, unlockAll = false) {
    return isSiteBuildingUnlocked(state, BUILDING_DEFS, buildingId, unlockAll);
  }

  function canUpgradeBuilding(state, buildingId, unlockAll = false, planetId) {
    return canUpgradeSiteBuilding(state, resolvePlanet(state, planetId), BUILDING_DEFS, buildingId, unlockAll, false);
  }

  /**
   * Starts a building upgrade timer on the specified (or active) planet.
   * Resources are spent immediately; building level stays at the previous level until complete.
   */
  function startBuildingUpgrade(state, buildingId, nowMs = Date.now(), unlockAll = false, planetId) {
    return startSiteBuildingUpgrade(state, resolvePlanet(state, planetId), BUILDING_DEFS, buildingId, nowMs, unlockAll, false);
  }

  function getStationBuildingCost(state, buildingId) {
    return getSiteBuildingCost(ensureSolarStation(state), STATION_BUILDING_DEFS, buildingId);
  }

  function getStationBuildingDuration(state, buildingId) {
    return getSiteBuildingDuration(ensureSolarStation(state), STATION_BUILDING_DEFS, buildingId);
  }

  function isStationBuildingUnlocked(state, buildingId, unlockAll = false) {
    return isSiteBuildingUnlocked(state, STATION_BUILDING_DEFS, buildingId, unlockAll);
  }

  function canUpgradeStationBuilding(state, buildingId, unlockAll = false) {
    return canUpgradeSiteBuilding(state, ensureSolarStation(state), STATION_BUILDING_DEFS, buildingId, unlockAll, true);
  }

  /**
   * Starts a Solar Station construction upgrade paid strictly from Orbital Storage.
   */
  function startStationBuildingUpgrade(state, buildingId, nowMs = Date.now(), unlockAll = false) {
    return startSiteBuildingUpgrade(state, ensureSolarStation(state), STATION_BUILDING_DEFS, buildingId, nowMs, unlockAll, true);
  }

  function computeProportionalRushCost(baseCost, ratio) {
    const r = Math.min(1, Math.max(0, Number(ratio) || 0));
    const cost = {};
    const displayCost = {};
    let totalCost = 0;
    if (baseCost && typeof baseCost === 'object') {
      for (const [key, rawAmount] of Object.entries(baseCost)) {
        const amount = roundWhole(finiteNonNeg(rawAmount, 0) * r);
        cost[key] = amount;
        if (amount > 0) {
          displayCost[key] = amount;
          totalCost += amount;
        }
      }
    }
    return { cost, displayCost, totalCost };
  }

  function getSiteBuildingRushQuote(state, site, defs, buildingId, techId, unlockAll = false, requireSiteUnlocked = false) {
    const unlocked = Boolean(unlockAll || isTechUnlocked(state, techId));
    const empty = {
      unlocked,
      active: false,
      remainingSeconds: 0,
      duration: 0,
      ratio: 0,
      cost: {},
      displayCost: {},
      totalCost: 0,
      belowThreshold: false,
      affordable: false,
      canRush: false
    };
    const def = defs[buildingId];
    if (!state || !site || !def) {
      return { ...empty, reason: 'inactive' };
    }
    if (requireSiteUnlocked && !site.unlocked && !unlockAll) {
      return { ...empty, reason: 'station_locked' };
    }
    const active = ensureSiteActiveBuilds(site);
    const job = active[buildingId];
    const duration = job ? Number(job.duration) : 0;
    if (!job || !Number.isFinite(duration) || duration <= 0) {
      return { ...empty, reason: 'inactive' };
    }

    const progress = Math.min(duration, finiteNonNeg(job.progress, 0));
    const remainingSeconds = Math.max(0, duration - progress);
    const ratio = Math.min(1, Math.max(0, remainingSeconds / duration));
    const baseLevel = Math.max(0, Math.floor(Number(job.targetLevel) || ((site.buildings[buildingId] || 0) + 1)) - 1);
    const baseCost = def.getCost(baseLevel);
    const { cost, displayCost, totalCost } = computeProportionalRushCost(baseCost, ratio);
    const belowThreshold = remainingSeconds <= RUSH_MIN_REMAINING_SECONDS + 1e-9;
    const zeroCost = totalCost <= 0;
    const affordable = !zeroCost && canAfford(site, displayCost);

    let reason = null;
    if (!unlocked) reason = 'tech_locked';
    else if (belowThreshold) reason = 'below_threshold';
    else if (zeroCost) reason = 'zero_cost';
    else if (!affordable) reason = 'insufficient_resources';

    return {
      unlocked,
      active: true,
      remainingSeconds,
      duration,
      ratio,
      cost,
      displayCost,
      totalCost,
      belowThreshold,
      affordable,
      canRush: reason === null,
      reason
    };
  }

  function rushSiteBuildingUpgrade(state, site, defs, buildingId, techId, nowMs = Date.now(), unlockAll = false, requireSiteUnlocked = false) {
    const quote = getSiteBuildingRushQuote(state, site, defs, buildingId, techId, unlockAll, requireSiteUnlocked);
    if (!quote.canRush) return false;
    spendResources(site.resources, quote.displayCost);
    const job = site.activeBuilds[buildingId];
    job.progress = Math.min(job.duration, job.duration - quote.remainingSeconds / 2);
    state.lastTickAt = nowMs;
    return true;
  }

  function getBuildingRushQuote(state, buildingId, unlockAll = false, planetId) {
    return getSiteBuildingRushQuote(
      state,
      resolvePlanet(state, planetId),
      BUILDING_DEFS,
      buildingId,
      'surface_auto_fabrication',
      unlockAll,
      false
    );
  }

  function rushBuildingUpgrade(state, buildingId, nowMs = Date.now(), unlockAll = false, planetId) {
    return rushSiteBuildingUpgrade(
      state,
      resolvePlanet(state, planetId),
      BUILDING_DEFS,
      buildingId,
      'surface_auto_fabrication',
      nowMs,
      unlockAll,
      false
    );
  }

  function getStationBuildingRushQuote(state, buildingId, unlockAll = false) {
    return getSiteBuildingRushQuote(
      state,
      ensureSolarStation(state),
      STATION_BUILDING_DEFS,
      buildingId,
      'zero_g_swarm_assembly',
      unlockAll,
      true
    );
  }

  function rushStationBuildingUpgrade(state, buildingId, nowMs = Date.now(), unlockAll = false) {
    return rushSiteBuildingUpgrade(
      state,
      ensureSolarStation(state),
      STATION_BUILDING_DEFS,
      buildingId,
      'zero_g_swarm_assembly',
      nowMs,
      unlockAll,
      true
    );
  }

  function getShipRushQuote(state, unlockAll = false) {
    const unlocked = Boolean(unlockAll || isTechUnlocked(state, 'slipway_flash_welding'));
    const empty = {
      unlocked,
      active: false,
      shipId: null,
      remainingHp: 0,
      totalHp: 0,
      hpGain: 0,
      etaSeconds: Infinity,
      ratio: 0,
      cost: {},
      displayCost: {},
      totalCost: 0,
      belowThreshold: false,
      affordable: false,
      canRush: false
    };
    if (!state || typeof state !== 'object') {
      return { ...empty, reason: 'inactive' };
    }
    const station = ensureSolarStation(state);
    if (!station.unlocked && !unlockAll) {
      return { ...empty, reason: 'station_locked' };
    }
    const active = station.activeShipBuild;
    const def = active ? SHIP_DEFS[active.shipId] : null;
    if (!active || !def) {
      return { ...empty, reason: 'inactive' };
    }

    const rawTotalHp = finiteNonNeg(active.totalHullPoints, def.hullPoints);
    const totalHp = rawTotalHp > 0 ? rawTotalHp : def.hullPoints;
    const curHp = Math.min(totalHp, finiteNonNeg(active.hullPoints, 0));
    const remainingHp = Math.max(0, totalHp - curHp);
    const ratio = totalHp > 0 ? Math.min(1, Math.max(0, remainingHp / totalHp)) : 0;
    const { cost, displayCost, totalCost } = computeProportionalRushCost(def.cost, ratio);
    const hpPerTick = getShipyardHullPointsPerTick(state);
    const etaSeconds = getShipBuildEtaSeconds(remainingHp, hpPerTick);
    const belowThreshold = hpPerTick > 1e-6
      ? etaSeconds <= RUSH_MIN_REMAINING_SECONDS + 1e-9
      : remainingHp <= 1 + 1e-9;
    const zeroCost = totalCost <= 0;
    const affordable = !zeroCost && canAfford(station, displayCost);
    const hpGain = remainingHp > 0 ? Math.ceil(remainingHp / 2) : 0;

    let reason = null;
    if (!unlocked) reason = 'tech_locked';
    else if (belowThreshold) reason = 'below_threshold';
    else if (zeroCost) reason = 'zero_cost';
    else if (!affordable) reason = 'insufficient_resources';

    return {
      unlocked,
      active: true,
      shipId: def.id,
      remainingHp,
      totalHp,
      hpGain,
      etaSeconds,
      ratio,
      cost,
      displayCost,
      totalCost,
      belowThreshold,
      affordable,
      canRush: reason === null,
      reason
    };
  }

  function rushShipBuild(state, nowMs = Date.now(), unlockAll = false) {
    const quote = getShipRushQuote(state, unlockAll);
    if (!quote.canRush) return false;
    const station = ensureSolarStation(state);
    spendResources(station.resources, quote.displayCost);
    station.activeShipBuild.hullPoints = Math.min(
      quote.totalHp,
      finiteNonNeg(station.activeShipBuild.hullPoints, 0) + quote.hpGain
    );
    state.lastTickAt = nowMs;
    return true;
  }

  function getActiveResearchCount(state) {
    return Object.keys(ensureTechBuilds(state)).length;
  }

  function getMaxBuildingLevel(state, buildingId) {
    if (!state || !Array.isArray(state.planets)) return 0;
    let best = 0;
    for (const p of state.planets) {
      const lvl = (p && p.buildings && p.buildings[buildingId]) || 0;
      if (lvl > best) best = lvl;
    }
    return best;
  }

  function countPlanetsWithBuilding(state, buildingId, minLevel) {
    if (!state || !Array.isArray(state.planets)) return 0;
    let count = 0;
    for (const p of state.planets) {
      if (((p && p.buildings && p.buildings[buildingId]) || 0) >= minLevel) count += 1;
    }
    return count;
  }

  function isTechParentsMet(state, techId, unlockAll = false) {
    const def = TECH_DEFS[techId];
    if (!def) return false;
    if (unlockAll) return true;
    const parents = getNormalizedParentTechs(def);
    if (parents.length === 0) return true;
    return parents.every((parent) => getTechLevel(state, parent.id) >= parent.level);
  }

  function isTechParentMet(state, techId, unlockAll = false) {
    return isTechParentsMet(state, techId, unlockAll);
  }

  function isTechAnyParentMet(state, techId, unlockAll = false) {
    const def = TECH_DEFS[techId];
    if (!def) return false;
    if (unlockAll) return true;
    const parents = getNormalizedParentTechs(def);
    if (parents.length === 0) return true;
    return parents.some((parent) => getTechLevel(state, parent.id) >= parent.level);
  }

  function isTechPrereqMet(state, techId, unlockAll = false) {
    const def = TECH_DEFS[techId];
    if (!def) return false;
    if (unlockAll) return true;
    if (!isTechParentsMet(state, techId, false)) return false;
    const buildingPrereqs = getNormalizedBuildingPrereqs(def);
    for (const req of buildingPrereqs) {
      if (countPlanetsWithBuilding(state, req.id, req.level) < req.count) return false;
    }
    if (Number.isFinite(def.requiresPlanets) && def.requiresPlanets > 0) {
      if (!Array.isArray(state.planets) || state.planets.length < def.requiresPlanets) return false;
    }
    return true;
  }

  function getTechPrereqStatus(state, techId, unlockAll = false) {
    const def = TECH_DEFS[techId];
    if (!def) {
      return { parents: [], buildings: [], planets: null, allMet: false };
    }
    const parents = getNormalizedParentTechs(def).map((p) => {
      const currentLevel = getTechLevel(state, p.id);
      return {
        id: p.id,
        requiredLevel: p.level,
        currentLevel,
        met: Boolean(unlockAll || currentLevel >= p.level)
      };
    });
    const buildings = getNormalizedBuildingPrereqs(def).map((req) => {
      const currentLevel = getMaxBuildingLevel(state, req.id);
      const currentCount = countPlanetsWithBuilding(state, req.id, req.level);
      return {
        id: req.id,
        requiredLevel: req.level,
        requiredCount: req.count,
        currentLevel,
        currentCount,
        met: currentCount >= req.count
      };
    });
    let planets = null;
    if (Number.isFinite(def.requiresPlanets) && def.requiresPlanets > 0) {
      const current = Array.isArray(state && state.planets) ? state.planets.length : 0;
      planets = {
        required: def.requiresPlanets,
        current,
        met: current >= def.requiresPlanets
      };
    }
    const allMet = Boolean(
      unlockAll ||
      (parents.every((p) => p.met) && buildings.every((b) => b.met) && (!planets || planets.met))
    );
    return { parents, buildings, planets, allMet };
  }

  function getTechNodeState(state, techId, unlockAll = false) {
    const def = TECH_DEFS[techId];
    if (!def) return null;
    const level = getTechLevel(state, techId);
    const maxLevel = def.maxLevel;
    const isRepeatable = maxLevel > 1;
    const isFinite = Number.isFinite(maxLevel);
    const maxed = level >= maxLevel;
    const isCollapsedResearched = isFinite && maxed;
    const activeTechs = ensureTechBuilds(state);
    const activeJob = activeTechs[techId] || null;
    const prereqMet = isTechPrereqMet(state, techId, unlockAll);
    const isFrontierLocked = !maxed && !activeJob && !prereqMet;
    const researchable = canResearchTech(state, techId, unlockAll);
    const parents = TECH_PARENTS[techId] || [];
    const isVisible = Boolean(
      unlockAll ||
      level >= 1 ||
      activeJob ||
      (parents.length === 0
        ? isTechPrereqMet(state, techId, false)
        : isTechAnyParentMet(state, techId, false))
    );
    return {
      id: techId,
      level,
      maxLevel,
      isRepeatable,
      isFinite,
      maxed,
      isCollapsedResearched,
      activeJob,
      prereqMet,
      researchable,
      isFrontierLocked,
      isVisible,
      nextDuration: maxed ? 0 : getTechDuration(state, techId),
      nextEffectiveDuration: maxed ? 0 : getTechEffectiveDuration(state, techId)
    };
  }

  function canResearchTech(state, techId, unlockAll = false) {
    const def = TECH_DEFS[techId];
    if (!def) return false;
    if (isTechMaxed(state, techId)) return false;
    const activeTech = ensureTechBuilds(state);
    if (activeTech[techId]) return false;
    if (getActiveResearchCount(state) >= getMaxConcurrentResearch(state)) return false;
    if (!isTechPrereqMet(state, techId, unlockAll)) return false;
    const activePlanet = getActivePlanet(state);
    return canAfford(activePlanet, def.cost || {});
  }

  /**
   * Starts a tech research timer. Downstream unlocks and bonus levels activate when progress reaches duration.
   */
  function startTechResearch(state, techId, nowMs = Date.now(), unlockAll = false) {
    if (!canResearchTech(state, techId, unlockAll)) return false;
    const def = TECH_DEFS[techId];
    const currentLevel = getTechLevel(state, techId);
    const activePlanet = getActivePlanet(state);
    const cost = def.cost || {};
    if (Object.keys(cost).length > 0 && activePlanet) {
      spendResources(activePlanet.resources, cost);
    }

    const activeTech = ensureTechBuilds(state);
    activeTech[techId] = {
      progress: 0,
      duration: getTechDuration(state, techId),
      targetLevel: currentLevel + 1
    };

    state.lastTickAt = nowMs;
    return true;
  }

  function cancelTechResearch(state, techId, nowMs = Date.now()) {
    const activeTech = ensureTechBuilds(state);
    if (!techId || !Object.prototype.hasOwnProperty.call(activeTech, techId)) return false;
    delete activeTech[techId];
    state.lastTickAt = nowMs;
    return true;
  }

  function maybeCompleteMilestone(state, nowMs) {
    const homeworld = Array.isArray(state.planets)
      ? (state.planets.find((p) => p && p.isStarter) || state.planets[0])
      : null;
    if (state.milestoneWon || !homeworld) return;
    if ((homeworld.buildings.space_elevator || 0) < 1 || homeworld.elevatorEnabled === false) return;
    const derived = getDerivedRates(state, homeworld.id);
    if (derived.gridEfficiency >= 1 - 1e-9) {
      state.milestoneWon = true;
      state.milestoneWonAt = nowMs;
      unlockSolarStation(state);
    }
  }

  function createTickResult() {
    return {
      gained: zeroResourceMap(),
      lifted: zeroResourceMap(),
      dropped: zeroResourceMap(),
      droppedGross: zeroResourceMap(),
      dropCycles: 0,
      completedBuildings: [],
      completedTechs: [],
      completedStationBuildings: [],
      completedShips: []
    };
  }

  function forEachActiveJob(state, visitor) {
    for (const planet of state.planets) {
      const active = ensurePlanetActiveBuilds(planet);
      for (const bId of Object.keys(active)) {
        visitor(active[bId]);
      }
    }
    const activeTech = ensureTechBuilds(state);
    for (const tId of Object.keys(activeTech)) {
      visitor(activeTech[tId]);
    }
    const station = ensureSolarStation(state);
    for (const bId of Object.keys(station.activeBuilds)) {
      visitor(station.activeBuilds[bId]);
    }
  }

  function getTimeToNextCompletion(state, roStep) {
    let minLeft = Infinity;
    for (const planet of state.planets) {
      const active = ensurePlanetActiveBuilds(planet);
      for (const bId of Object.keys(active)) {
        const left = active[bId].duration - active[bId].progress;
        if (left < minLeft) minLeft = left;
      }
    }
    const activeTech = ensureTechBuilds(state);
    const techIds = Object.keys(activeTech);
    if (techIds.length > 0) {
      const speedMult = getResearchSpeedMult(state);
      const step = roStep || getResearchOverdriveStep(state);
      for (const tId of techIds) {
        const left = getTechTimeToCompletion(activeTech[tId].duration - activeTech[tId].progress, speedMult, step);
        if (left < minLeft) minLeft = left;
      }
    }
    const station = ensureSolarStation(state);
    for (const bId of Object.keys(station.activeBuilds)) {
      const left = station.activeBuilds[bId].duration - station.activeBuilds[bId].progress;
      if (left < minLeft) minLeft = left;
    }
    return minLeft;
  }

  function advanceActiveJobs(state, dt, techWorkDt = dt) {
    for (const planet of state.planets) {
      const active = ensurePlanetActiveBuilds(planet);
      for (const bId of Object.keys(active)) {
        active[bId].progress += dt;
      }
    }
    const activeTech = ensureTechBuilds(state);
    for (const tId of Object.keys(activeTech)) {
      activeTech[tId].progress += techWorkDt;
    }
    const station = ensureSolarStation(state);
    for (const bId of Object.keys(station.activeBuilds)) {
      station.activeBuilds[bId].progress += dt;
    }
  }

  function completeFinishedJobs(state, tickResult, nowMs) {
    for (const planet of state.planets) {
      const active = ensurePlanetActiveBuilds(planet);
      for (const bId of Object.keys(active)) {
        const job = active[bId];
        if (job.progress >= job.duration - 1e-9) {
          planet.buildings[bId] = job.targetLevel;
          delete active[bId];
          tickResult.completedBuildings.push({ planetId: planet.id, id: bId, level: planet.buildings[bId] });
          if (planet.buildings.ferrite_miner >= 3) {
            state.techTabUnlocked = true;
          }
        }
      }
      if (isPlanetBrownout(state, planet.id)) {
        resetPlanetOverdrive(state, planet);
      }
    }

    const activeTech = ensureTechBuilds(state);
    for (const tId of Object.keys(activeTech)) {
      const job = activeTech[tId];
      if (job.progress >= job.duration - 1e-9) {
        const def = TECH_DEFS[tId];
        const nextLevel = Number.isFinite(job.targetLevel) && job.targetLevel > 0
          ? Math.floor(job.targetLevel)
          : getTechLevel(state, tId) + 1;
        const cap = def && Number.isFinite(def.maxLevel) ? def.maxLevel : 999;
        state.tech[tId] = Math.min(cap, nextLevel);
        state.techTabUnlocked = true;
        delete activeTech[tId];
        tickResult.completedTechs.push({ id: tId, level: state.tech[tId] });
      }
    }

    const station = ensureSolarStation(state);
    for (const bId of Object.keys(station.activeBuilds)) {
      const job = station.activeBuilds[bId];
      if (job.progress >= job.duration - 1e-9) {
        station.buildings[bId] = job.targetLevel;
        delete station.activeBuilds[bId];
        tickResult.completedStationBuildings.push({ id: bId, level: station.buildings[bId] });
      }
    }

    maybeCompleteMilestone(state, nowMs);
  }

  function applyProductionAndUplift(state, tickResult) {
    const station = ensureSolarStation(state);
    const uplift = computeSpaceElevatorUplift(state);

    for (const planet of state.planets) {
      const entry = uplift.perPlanet[planet.id];
      const derived = entry.derived;
      const liftedSum = RESOURCE_KEYS.reduce((acc, k) => acc + entry.lifted[k], 0);

      if (station.unlocked && liftedSum > 1e-9) {
        for (const key of RESOURCE_KEYS) {
          const before = planet.resources[key] || 0;
          const P = derived.ratesPerTick[key];
          const U = entry.upkeep[key];
          const lifted = entry.lifted[key];
          const surplus = P - U - lifted;
          if (lifted > 0) {
            station.resources[key] = Math.min(uplift.orbitalCap, (station.resources[key] || 0) + lifted);
            tickResult.lifted[key] += lifted;
          }
          const after = Math.min(derived.caps[key], Math.max(0, before + surplus));
          planet.resources[key] = after;
          const produced = Math.max(0, (after - before) + lifted);
          tickResult.gained[key] += produced;
          const statKey = toTotalStatKey(key);
          state.stats[statKey] = (state.stats[statKey] || 0) + produced;
        }
      } else {
        for (const key of RESOURCE_KEYS) {
          const delta = derived.ratesPerTick[key];
          if (delta <= 0) continue;
          const before = planet.resources[key] || 0;
          const after = Math.min(derived.caps[key], before + delta);
          const actual = Math.max(0, after - before);
          planet.resources[key] = after;
          tickResult.gained[key] += actual;
          const statKey = toTotalStatKey(key);
          state.stats[statKey] = (state.stats[statKey] || 0) + actual;
        }
      }
    }
  }

  function executeDropCycle(state, tickResult) {
    const station = ensureSolarStation(state);
    if (!isDropPodsActiveAndPowered(state) || station.dropProgressSeconds < DROP_CYCLE_SECONDS - 1e-9) {
      return;
    }
    const dropPlan = computeOrbitalDropPlan(state);
    for (const planet of state.planets) {
      const entry = dropPlan.perPlanet[planet.id];
      if (!entry) continue;
      for (const key of RESOURCE_KEYS) {
        const gross = entry.gross[key] || 0;
        const net = entry.net[key] || 0;
        if (gross > 0) {
          station.resources[key] = Math.max(0, (station.resources[key] || 0) - gross);
          tickResult.droppedGross[key] += gross;
        }
        if (net > 0) {
          planet.resources[key] = Math.min(entry.caps[key], (planet.resources[key] || 0) + net);
          tickResult.dropped[key] += net;
        }
      }
    }
    station.dropProgressSeconds = 0;
    tickResult.dropCycles += 1;
  }

  // Rolls excess hull points into queued ships; discards leftovers when idle/blocked.
  function advanceShipyard(state, tickResult) {
    const station = ensureSolarStation(state);
    const shipyardLevel = station.buildings.shipyard || 0;
    if (!station.unlocked || shipyardLevel < 1) return;

    let remHp = getShipyardHullPointsPerTick(state);
    if (remHp <= 1e-9) return;

    let guard = 0;
    const maxSteps = MAX_SHIP_QUEUE_LENGTH + 2;
    while (guard++ < maxSteps) {
      if (!station.activeShipBuild) {
        while (station.shipQueue.length > 0 && !SHIP_DEFS[station.shipQueue[0]]) {
          station.shipQueue.shift();
        }
        if (station.shipQueue.length === 0) break;
        const nextDef = SHIP_DEFS[station.shipQueue[0]];
        if (!canAfford(station, nextDef.cost)) break;
        spendResources(station.resources, nextDef.cost);
        station.shipQueue.shift();
        station.activeShipBuild = {
          shipId: nextDef.id,
          hullPoints: 0,
          totalHullPoints: nextDef.hullPoints
        };
      }

      if (remHp <= 1e-9) break;

      const active = station.activeShipBuild;
      const def = SHIP_DEFS[active.shipId];
      const targetHp = def ? def.hullPoints : active.totalHullPoints;
      const needed = Math.max(0, targetHp - active.hullPoints);

      if (remHp + 1e-9 >= needed) {
        remHp = Math.max(0, remHp - needed);
        if (def) {
          station.ships[def.id] = Math.floor(finiteNonNeg(station.ships[def.id], 0)) + 1;
          tickResult.completedShips.push({ id: def.id, count: station.ships[def.id] });
        }
        station.activeShipBuild = null;
      } else {
        active.hullPoints += remHp;
        remHp = 0;
        break;
      }
    }
  }

  /**
   * Advances planet, tech, and Solar Station build timers continuously while executing
   * discrete 5-second economy ticks (production -> simultaneous Space Elevator uplift -> Orbital Drop Pods -> Shipyard).
   */
  function tick(state, dtSeconds, nowMs = Date.now()) {
    const station = ensureSolarStation(state);
    ensureTechBuilds(state);
    const tickResult = createTickResult();

    state.tickAccumulator = finiteNonNeg(state.tickAccumulator, 0) % TICK_INTERVAL_SECONDS;
    if (state.tickAccumulator >= TICK_INTERVAL_SECONDS - 1e-9) {
      state.tickAccumulator = 0;
    }
    state.tickCount = Math.floor(finiteNonNeg(state.tickCount, 0));
    station.dropProgressSeconds = Math.min(DROP_CYCLE_SECONDS, finiteNonNeg(station.dropProgressSeconds, 0));

    if (!Number.isFinite(dtSeconds) || dtSeconds <= 0) {
      state.lastTickAt = nowMs;
      return tickResult;
    }

    let remaining = dtSeconds;

    while (remaining > 1e-9) {
      completeFinishedJobs(state, tickResult, nowMs);

      const roStep = getResearchOverdriveStep(state);
      const timeToNextTick = TICK_INTERVAL_SECONDS - state.tickAccumulator;
      const timeToNextCompletion = getTimeToNextCompletion(state, roStep);
      const stepDt = Math.min(remaining, timeToNextTick, timeToNextCompletion, roStep.tKink);
      if (stepDt <= 1e-12) break;

      const o1Raw = roStep.o0 + roStep.k * stepDt;
      const o1 = o1Raw <= 1e-9
        ? 0
        : (o1Raw >= RESEARCH_OVERDRIVE_MAX - 1e-9 ? RESEARCH_OVERDRIVE_MAX : o1Raw);
      const techWorkDt = getResearchSpeedMult(state) * (1 + (roStep.o0 + o1) / 2) * stepDt;

      state.stats.playTimeSeconds = (state.stats.playTimeSeconds || 0) + stepDt;
      advanceActiveJobs(state, stepDt, techWorkDt);
      state.researchOverdrive = o1;
      stepOverdrive(state, stepDt);

      if (isDropPodsActiveAndPowered(state)) {
        station.dropProgressSeconds = Math.min(DROP_CYCLE_SECONDS, station.dropProgressSeconds + stepDt);
      }

      state.tickAccumulator += stepDt;
      remaining -= stepDt;

      if (state.tickAccumulator >= TICK_INTERVAL_SECONDS - 1e-9) {
        const nextAcc = Math.max(0, state.tickAccumulator - TICK_INTERVAL_SECONDS);
        state.tickAccumulator = nextAcc < 1e-9 ? 0 : nextAcc;
        state.tickCount += 1;

        applyProductionAndUplift(state, tickResult);
        executeDropCycle(state, tickResult);
        advanceShipyard(state, tickResult);
      }

      completeFinishedJobs(state, tickResult, nowMs);
    }

    maybeCompleteMilestone(state, nowMs);
    state.lastTickAt = nowMs;
    return tickResult;
  }

  function simulateOfflineProgress(state, nowMs = Date.now(), maxOfflineSeconds = MAX_OFFLINE_SECONDS) {
    resetAllOverdrive(state);
    const rawElapsed = Math.max(0, (nowMs - (state.lastTickAt || nowMs)) / 1000);
    const capped = rawElapsed > maxOfflineSeconds;
    const elapsedSec = Math.min(maxOfflineSeconds, rawElapsed);

    if (elapsedSec < 5) {
      state.lastTickAt = nowMs;
      return {
        elapsedSec: 0,
        capped: false,
        ...createTickResult()
      };
    }

    const result = tick(state, elapsedSec, nowMs);
    return {
      elapsedSec,
      capped,
      ...result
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

  function isFutureSaveVersion(raw) {
    if (!raw || typeof raw !== 'object') return false;
    const version = Number(raw.version);
    return Number.isFinite(version) && version > SAVE_VERSION;
  }

  function sanitizeGalaxyStrict(rawGalaxy, normalizedSeed) {
    if (!rawGalaxy || typeof rawGalaxy !== 'object' || !Array.isArray(rawGalaxy.systems) || rawGalaxy.systems.length === 0) {
      return null;
    }
    const sanitizedSystems = [];
    for (let sIdx = 0; sIdx < rawGalaxy.systems.length; sIdx++) {
      const rawSys = rawGalaxy.systems[sIdx];
      if (!rawSys || typeof rawSys !== 'object' || !Array.isArray(rawSys.planets) || rawSys.planets.length === 0) {
        return null;
      }
      const sysIndexVal = Number(rawSys.index);
      const index = Number.isFinite(sysIndexVal) && sysIndexVal >= 0 ? Math.floor(sysIndexVal) : sIdx;
      const sysTierVal = Number(rawSys.tier);
      const sysTier = Number.isFinite(sysTierVal) && sysTierVal >= 1 ? Math.floor(sysTierVal) : 1;
      const sysName = String(rawSys.name || `System-${index}`);
      const sysIsStarter = Boolean(rawSys.isStarter);
      const planets = [];
      for (let pIdx = 0; pIdx < rawSys.planets.length; pIdx++) {
        const rawP = rawSys.planets[pIdx];
        if (!rawP || typeof rawP !== 'object' || !rawP.multipliers || typeof rawP.multipliers !== 'object') {
          return null;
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
          multipliers: sanitizeMultipliers(rawP.multipliers, 1)
        });
      }
      sanitizedSystems.push({
        id: String(rawSys.id || `sys-${index}`),
        index,
        name: sysName,
        tier: sysTier,
        isStarter: sysIsStarter,
        planets
      });
    }
    return {
      seed: normalizedSeed,
      systems: sanitizedSystems
    };
  }

  function sanitizeActiveBuildingJobs(rawJobs, currentBuildings, defs, order) {
    const clean = {};
    if (!rawJobs || typeof rawJobs !== 'object') return clean;
    for (const id of order) {
      const def = defs[id];
      const job = rawJobs[id];
      if (!def || !job || typeof job !== 'object') continue;
      const duration = Number(job.duration);
      const targetLevel = Number(job.targetLevel);
      const progress = finiteNonNeg(job.progress, 0);
      if (
        currentBuildings[id] < def.maxLevel &&
        Number.isFinite(duration) && duration > 0 &&
        Number.isFinite(targetLevel) && Math.floor(targetLevel) > currentBuildings[id]
      ) {
        clean[id] = {
          progress: Math.min(duration, progress),
          duration,
          targetLevel: currentBuildings[id] + 1
        };
      }
    }
    return clean;
  }

  function validateLoadedState(raw, nowMs = Date.now()) {
    if (!raw || typeof raw !== 'object' || raw.version !== SAVE_VERSION) {
      return null;
    }
    const seed = normalizeSeed(raw.seed);
    if (
      !seed ||
      !Array.isArray(raw.planets) || raw.planets.length === 0 ||
      !raw.tech || typeof raw.tech !== 'object' ||
      !raw.solarStation || typeof raw.solarStation !== 'object' ||
      !raw.solarStation.buildings || typeof raw.solarStation.buildings !== 'object' ||
      !raw.solarStation.resources || typeof raw.solarStation.resources !== 'object'
    ) {
      return null;
    }

    const galaxy = sanitizeGalaxyStrict(raw.galaxy, seed);
    if (!galaxy) return null;

    const planets = [];
    const seenPlanetIds = new Set();
    for (let i = 0; i < raw.planets.length; i++) {
      const rawP = raw.planets[i];
      if (
        !rawP || typeof rawP !== 'object' ||
        typeof rawP.id !== 'string' || !rawP.id.trim() ||
        !rawP.multipliers || typeof rawP.multipliers !== 'object' ||
        !rawP.resources || typeof rawP.resources !== 'object' ||
        !rawP.buildings || typeof rawP.buildings !== 'object'
      ) {
        return null;
      }
      const pId = rawP.id.trim();
      if (seenPlanetIds.has(pId)) continue;
      seenPlanetIds.add(pId);

      const pTierVal = Number(rawP.tier);
      const pTier = Number.isFinite(pTierVal) && pTierVal >= 1 ? Math.floor(pTierVal) : 1;
      const sysIdxVal = Number(rawP.systemIndex);
      const orbit = typeof rawP.orbit === 'string' && rawP.orbit.trim() ? rawP.orbit.trim() : (PLANET_ORBITS[i] || String(i));
      const planet = createColonizedPlanet({
        id: pId,
        systemIndex: Number.isFinite(sysIdxVal) && sysIdxVal >= 0 ? Math.floor(sysIdxVal) : 0,
        orbit,
        name: String(rawP.name || `${galaxy.systems[0].name}${orbit}`),
        tier: pTier,
        classification: String(rawP.classification || (pTier === 1 ? 'Tier-1 Rocky Barren' : `Tier-${pTier} World`)),
        isStarter: Boolean(rawP.isStarter),
        multipliers: sanitizeMultipliers(rawP.multipliers, 1)
      }, rawP.resources);

      for (const id of BUILDING_ORDER) {
        const def = BUILDING_DEFS[id];
        const rawVal = Number(rawP.buildings[id]);
        const val = Number.isFinite(rawVal) && rawVal > 0 ? Math.floor(rawVal) : 0;
        planet.buildings[id] = Math.min(def.maxLevel === Infinity ? 999 : def.maxLevel, val);
      }
      planet.elevatorEnabled = rawP.elevatorEnabled !== undefined ? Boolean(rawP.elevatorEnabled) : true;
      const rawFilter = rawP.dropReceiveFilter && typeof rawP.dropReceiveFilter === 'object' ? rawP.dropReceiveFilter : {};
      for (const key of RESOURCE_KEYS) {
        planet.dropReceiveFilter[key] = rawFilter[key] !== undefined ? Boolean(rawFilter[key]) : true;
      }
      planet.activeBuilds = sanitizeActiveBuildingJobs(rawP.activeBuilds, planet.buildings, BUILDING_DEFS, BUILDING_ORDER);
      planets.push(planet);
    }
    if (planets.length === 0) return null;
    planets.sort(comparePlanetsCanonical);

    const tech = {};
    for (const id of TECH_ORDER) {
      tech[id] = getTechLevel(raw.tech, id);
    }
    if (getTechLevel(raw.tech, 'silicates_and_storage') >= 1) {
      tech.silicate_extraction = Math.max(tech.silicate_extraction, 1);
      tech.storage_logistics = Math.max(tech.storage_logistics, 1);
    }

    const rawMaxConcurrent = Number(raw.maxConcurrentResearch);
    const maxConcurrentResearch = Number.isFinite(rawMaxConcurrent) && rawMaxConcurrent >= 1
      ? Math.floor(rawMaxConcurrent)
      : DEFAULT_MAX_CONCURRENT_RESEARCH;
    const effectiveMaxConcurrent = getMaxConcurrentResearch({ tech, maxConcurrentResearch });

    const activeTechBuilds = {};
    if (raw.activeTechBuilds && typeof raw.activeTechBuilds === 'object') {
      const candidates = [];
      for (const id of TECH_ORDER) {
        if (raw.activeTechBuilds[id] && typeof raw.activeTechBuilds[id] === 'object') {
          candidates.push({ id, job: raw.activeTechBuilds[id] });
        }
      }
      if (
        !raw.activeTechBuilds.silicate_extraction &&
        raw.activeTechBuilds.silicates_and_storage &&
        typeof raw.activeTechBuilds.silicates_and_storage === 'object' &&
        tech.silicate_extraction === 0
      ) {
        candidates.unshift({ id: 'silicate_extraction', job: raw.activeTechBuilds.silicates_and_storage, migrated: true });
      }
      for (const entry of candidates) {
        if (Object.keys(activeTechBuilds).length >= effectiveMaxConcurrent) break;
        const { id, job, migrated } = entry;
        if (Object.prototype.hasOwnProperty.call(activeTechBuilds, id)) continue;
        const def = TECH_DEFS[id];
        if (!def || tech[id] >= def.maxLevel) continue;
        const rawDuration = Number(job.duration);
        const duration = migrated
          ? def.getDuration(tech[id])
          : (Number.isFinite(rawDuration) && rawDuration > 0 ? rawDuration : 0);
        const progress = finiteNonNeg(job.progress, 0);
        if (Number.isFinite(duration) && duration > 0) {
          activeTechBuilds[id] = {
            progress: Math.min(duration, progress),
            duration,
            targetLevel: tech[id] + 1
          };
        }
      }
    }

    const rawStation = raw.solarStation;
    const station = createSolarStationState();
    station.unlocked = Boolean(rawStation.unlocked);
    for (const id of STATION_BUILDING_ORDER) {
      const def = STATION_BUILDING_DEFS[id];
      const rawVal = Number(rawStation.buildings[id]);
      const val = Number.isFinite(rawVal) && rawVal > 0 ? Math.floor(rawVal) : 0;
      const cap = def && Number.isFinite(def.maxLevel) ? def.maxLevel : 999;
      station.buildings[id] = Math.min(cap, val);
    }
    for (const key of RESOURCE_KEYS) {
      station.resources[key] = finiteNonNeg(rawStation.resources[key], 0);
    }
    station.activeBuilds = sanitizeActiveBuildingJobs(
      rawStation.activeBuilds,
      station.buildings,
      STATION_BUILDING_DEFS,
      STATION_BUILDING_ORDER
    );
    station.dropPodsEnabled = rawStation.dropPodsEnabled !== undefined ? Boolean(rawStation.dropPodsEnabled) : true;
    const dropProg = finiteNonNeg(rawStation.dropProgressSeconds, 0);
    station.dropProgressSeconds = Math.min(DROP_CYCLE_SECONDS, dropProg);
    station.dropPriorityOrder = Array.isArray(rawStation.dropPriorityOrder)
      ? rawStation.dropPriorityOrder.filter((id) => typeof id === 'string' && id.trim())
      : [];
    const rawShips = rawStation.ships && typeof rawStation.ships === 'object' ? rawStation.ships : {};
    station.ships = {
      colony_ship: Math.floor(finiteNonNeg(rawShips.colony_ship, 0))
    };
    const rawActiveShip = rawStation.activeShipBuild;
    if (
      rawActiveShip && typeof rawActiveShip === 'object' &&
      typeof rawActiveShip.shipId === 'string' &&
      Object.prototype.hasOwnProperty.call(SHIP_DEFS, rawActiveShip.shipId)
    ) {
      const def = SHIP_DEFS[rawActiveShip.shipId];
      const totalHp = finiteNonNeg(rawActiveShip.totalHullPoints, def.hullPoints) > 0
        ? def.hullPoints
        : def.hullPoints;
      station.activeShipBuild = {
        shipId: def.id,
        hullPoints: Math.min(totalHp, finiteNonNeg(rawActiveShip.hullPoints, 0)),
        totalHullPoints: totalHp
      };
    } else {
      station.activeShipBuild = null;
    }
    station.shipQueue = Array.isArray(rawStation.shipQueue)
      ? rawStation.shipQueue
        .filter((id) => typeof id === 'string' && Object.prototype.hasOwnProperty.call(SHIP_DEFS, id))
        .slice(0, MAX_SHIP_QUEUE_LENGTH)
      : [];

    const createdAt = finiteNonNeg(raw.createdAt, nowMs) || nowMs;
    const activePlanetId = planets.some((p) => p.id === raw.activePlanetId) ? raw.activePlanetId : planets[0].id;
    const rawAcc = finiteNonNeg(raw.tickAccumulator, 0) % TICK_INTERVAL_SECONDS;
    const wonAt = Number(raw.milestoneWonAt);
    const rawStats = raw.stats && typeof raw.stats === 'object' ? raw.stats : {};

    const loaded = {
      version: SAVE_VERSION,
      seed,
      galaxy,
      planets,
      activePlanetId,
      tech,
      activeTechBuilds,
      maxConcurrentResearch,
      overdriveTarget: null,
      researchOverdrive: 0,
      researchOverdriveActive: false,
      solarStation: station,
      techTabUnlocked: Boolean(raw.techTabUnlocked) || planets.some((p) => p.buildings.ferrite_miner >= 3),
      milestoneWon: Boolean(raw.milestoneWon),
      milestoneWonAt: raw.milestoneWonAt !== null && raw.milestoneWonAt !== undefined && Number.isFinite(wonAt) && wonAt > 0
        ? wonAt
        : null,
      tickAccumulator: rawAcc >= TICK_INTERVAL_SECONDS - 1e-9 ? 0 : rawAcc,
      tickCount: Math.floor(finiteNonNeg(raw.tickCount, 0)),
      stats: {
        totalFerrite: finiteNonNeg(rawStats.totalFerrite, 0),
        totalSilicates: finiteNonNeg(rawStats.totalSilicates, 0),
        totalVolatiles: finiteNonNeg(rawStats.totalVolatiles, 0),
        manualClicks: Math.floor(finiteNonNeg(rawStats.manualClicks, 0)),
        playTimeSeconds: finiteNonNeg(rawStats.playTimeSeconds, 0)
      },
      createdAt,
      lastTickAt: finiteNonNeg(raw.lastTickAt, nowMs) || nowMs
    };
    if (loaded.milestoneWon && !loaded.solarStation.unlocked) {
      unlockSolarStation(loaded);
    }
    syncDropPriorityOrder(loaded);
    return loaded;
  }

  const AstralEngine = {
    SAVE_VERSION,
    SAVE_KEY,
    MAX_OFFLINE_SECONDS,
    BASE_POWER_SUPPLY,
    TICK_INTERVAL_SECONDS,
    RUSH_MIN_REMAINING_SECONDS,
    BASE_FERRITE_TRICKLE,
    BASE_STORAGE_CAP,
    COLONY_STARTER_FERRITE,
    ORBITAL_STORAGE_MULTIPLIER,
    BASE_ORBITAL_STORAGE_CAP,
    BASE_STATION_POWER_SUPPLY,
    DROP_CYCLE_SECONDS,
    DROP_DELIVERY_RATIO,
    DROP_BUDGET_RATIO,
    DROP_PODS_BASE_BUDGET,
    STARTER_ORBITAL_STOCKPILE,
    SHIP_ORDER,
    SHIP_DEFS,
    ELEVATOR_UPKEEP_RATIO,
    ELEVATOR_LIFT_CAP_RATIO,
    TIER_1_BASE_OUTPUT,
    DURATION_ROUNDING_SECONDS,
    BUILDING_OUTPUT_TRIANGULAR_STEP,
    DEFAULT_MAX_CONCURRENT_RESEARCH,
    TIER_1_TECH_IDS,
    SHIPYARD_HULL_POINTS_PER_TICK,
    MAX_SHIP_QUEUE_LENGTH,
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
    SYSTEM_PLANET_COUNT_WEIGHTS,
    PLANET_NEUTRAL_RESOURCE_RATE,
    SYSTEM_TARGET_RESOURCE_TOTAL,
    PLANET_BUDGET_MIN,
    PLANET_BUDGET_MAX,
    PLANET_MIN_RESOURCE_RATE,
    PLANET_MAX_RESOURCE_RATE,
    PLANET_WEIGHT_MIN,
    PLANET_WEIGHT_MAX,
    SYSTEM_MIN_RESOURCE_TOTAL,
    RESOURCE_KEYS,
    BUILDING_ORDER,
    STATION_BUILDING_ORDER,
    ALL_STATION_BUILDING_IDS,
    DEFAULT_SCALING_COEFFS,
    STORAGE_SCALING_COEFFS,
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
    normalizeSeed,
    generateRandomSeed,
    rollMultiplier,
    rollSystemPlanetCount,
    rollPlanetMultipliers,
    enforceSystemResourceMinimums,
    generatePlanet,
    generateSolarSystem,
    generateGalaxy,
    createColonizedPlanet,
    createSolarStationState,
    createNewGame,
    getPlanetById,
    getActivePlanet,
    setActivePlanet,
    getSystemPlanets,
    getUncolonizedPlanets,
    getOrbitalFleetList,
    canColonizePlanet,
    colonizePlanet,
    getShipyardHullPointsPerTick,
    getShipBuildEtaSeconds,
    canQueueShipBuild,
    queueShipBuild,
    cancelQueuedShip,
    syncDropPriorityOrder,
    setDropPodsEnabled,
    setPlanetDropReceiveFilter,
    setDropPriorityOrder,
    moveDropPriorityPlanet,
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
    canAfford,
    buildTechTreeIndex,
    getNormalizedParentTechs,
    getNormalizedParentTech,
    getNormalizedBuildingPrereqs,
    getMaxBuildingLevel,
    countPlanetsWithBuilding,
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
    canResearchTech,
    startTechResearch,
    cancelTechResearch,
    tick,
    simulateOfflineProgress,
    isFutureSaveVersion,
    validateLoadedState,
    serializeState
  };

  if (typeof window !== 'undefined') {
    window.AstralEngine = AstralEngine;
  }
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = AstralEngine;
  }
})();
