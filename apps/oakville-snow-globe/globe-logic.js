export const GLOBE_CONFIG = Object.freeze({
  centerY: 2.0,
  radius: 5.0,
  iceY: 0.25,
  dioramaRadius: 4.65,
  snowMaxRadius: 4.78,
  baseRotationSpeed: 0.16,
});

export const FESTIVE_PALETTE = Object.freeze([
  Object.freeze({ name: 'ruby', hex: 0xff2b4a, rgb: Object.freeze([1.0, 0.17, 0.29]) }),
  Object.freeze({ name: 'emerald', hex: 0x1ee36b, rgb: Object.freeze([0.12, 0.89, 0.42]) }),
  Object.freeze({ name: 'gold', hex: 0xffc83d, rgb: Object.freeze([1.0, 0.78, 0.24]) }),
  Object.freeze({ name: 'iceBlue', hex: 0x35c9ff, rgb: Object.freeze([0.21, 0.79, 1.0]) }),
  Object.freeze({ name: 'magenta', hex: 0xff4dd2, rgb: Object.freeze([1.0, 0.3, 0.82]) }),
  Object.freeze({ name: 'warmWhite', hex: 0xfff1c9, rgb: Object.freeze([1.0, 0.95, 0.79]) }),
]);

export const LIGHT_MODES = Object.freeze(['twinkle', 'chase', 'sparkle', 'warm']);

export const LIGHT_MODE_LABELS = Object.freeze({
  twinkle: 'Twinkle',
  chase: 'Harbour Chase',
  sparkle: 'Festive Sparkle',
  warm: 'Warm Glow',
});

export const SNOW_PRESETS = Object.freeze({
  gentle: Object.freeze({
    activeRatio: 0.55,
    speedMul: 0.78,
    swirlMul: 0.75,
    label: 'Gentle',
  }),
  flurry: Object.freeze({
    activeRatio: 0.82,
    speedMul: 1.0,
    swirlMul: 1.0,
    label: 'Flurry',
  }),
  blizzard: Object.freeze({
    activeRatio: 1.0,
    speedMul: 1.45,
    swirlMul: 1.65,
    label: 'Blizzard',
  }),
});

/**
 * Computes maximum safe Y coordinate at (x, z) inside the spherical glass dome.
 * Returns 0 if (x, z) lies outside the effective horizontal radius.
 */
export function maxHeightInsideGlobe(x, z, margin = 0.16) {
  const rEff = GLOBE_CONFIG.radius - margin;
  if (rEff <= 0) return 0;
  const horizSq = x * x + z * z;
  const rEffSq = rEff * rEff;
  if (horizSq > rEffSq) return 0;
  return GLOBE_CONFIG.centerY + Math.sqrt(rEffSq - horizSq);
}

/**
 * Checks whether world (x, z) falls inside the circular diorama base inside the dome.
 */
export function isInsideDiorama(x, z, margin = 0.05) {
  const rMax = GLOBE_CONFIG.dioramaRadius - margin;
  if (rMax <= 0) return false;
  return x * x + z * z <= rMax * rMax;
}

/**
 * Converts world (x, z) polygon vertices to 2D Shape coordinates (x, -z) so
 * ExtrudeGeometry rotated -Math.PI / 2 around X aligns 1:1 with world XZ.
 */
export function shapeFromWorldXZ(points) {
  return points.map((pt) => {
    if (Array.isArray(pt)) {
      return { x: pt[0], y: -pt[1] };
    }
    return { x: pt.x, y: -pt.z };
  });
}

function clamp01(v) {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

/**
 * Computes deterministic color & brightness for an individual waterfront Christmas bulb.
 */
export function computeLightState(index, total, timeSec, mode, phaseOffset, colorIndex) {
  const paletteLen = FESTIVE_PALETTE.length;
  const safeColorIdx = ((colorIndex % paletteLen) + paletteLen) % paletteLen;
  const base = FESTIVE_PALETTE[safeColorIdx].rgb;
  const safeTotal = Math.max(1, total);
  const normIdx = index / safeTotal;
  const t = Number.isFinite(timeSec) ? timeSec : 0;
  const phase = Number.isFinite(phaseOffset) ? phaseOffset : 0;

  let brightness = 1.0;
  let r = base[0];
  let g = base[1];
  let b = base[2];

  switch (mode) {
    case 'chase': {
      // Travelling marquee wave sweeping smoothly around the piers & waterfront
      const waveA = 0.5 + 0.5 * Math.sin(normIdx * Math.PI * 16 - t * 5.2);
      const waveB = 0.5 + 0.5 * Math.sin(normIdx * Math.PI * 6 - t * 2.4 + phase * 0.25);
      const pulse = Math.pow(waveA, 2.2) * 0.85 + waveB * 0.35;
      brightness = 0.16 + 1.18 * clamp01(pulse);
      break;
    }
    case 'sparkle': {
      // Alternating color-family rhythmic flashing with crisp dark-to-bright contrast
      const groupPhase = (safeColorIdx % 3) * (Math.PI * 2 / 3);
      const groupPulse = 0.5 + 0.5 * Math.sin(t * 4.4 + groupPhase);
      const shimmer = 0.5 + 0.5 * Math.sin(t * 9.5 + phase * 3.1 + index * 1.37);
      const flash = Math.pow(groupPulse, 1.8) * 0.82 + Math.pow(shimmer, 4.0) * 0.52;
      brightness = 0.14 + 1.24 * clamp01(flash);
      break;
    }
    case 'warm': {
      // Gentle candlelit holiday breath blended toward warm amber-gold
      const breath = 0.5 + 0.5 * Math.sin(t * 1.65 + phase + normIdx * Math.PI * 2);
      const shimmer = 0.5 + 0.5 * Math.sin(t * 3.3 + phase * 1.7);
      brightness = 0.62 + 0.58 * (0.72 * breath + 0.28 * shimmer);
      r = base[0] * 0.38 + 1.0 * 0.62;
      g = base[1] * 0.38 + 0.78 * 0.62;
      b = base[2] * 0.38 + 0.34 * 0.62;
      break;
    }
    case 'twinkle':
    default: {
      // Multi-harmonic festive twinkling + brief diamond flash peaks
      const slow = 0.5 + 0.5 * Math.sin(t * 3.1 + phase * 2.1 + index * 0.73);
      const fast = 0.5 + 0.5 * Math.sin(t * 6.8 + phase * 4.3 + index * 1.91);
      const flash = Math.pow(slow * 0.65 + fast * 0.35, 2.1);
      brightness = 0.22 + 1.15 * clamp01(flash);
      break;
    }
  }

  return {
    brightness,
    r: Math.max(0, r * brightness),
    g: Math.max(0, g * brightness),
    b: Math.max(0, b * brightness),
  };
}

/**
 * Particle snow simulator enforcing strict spherical containment inside the glass globe.
 */
export class SnowSimulation {
  constructor(count = 1400, rng = Math.random) {
    this.count = count;
    this.rng = rng;
    this.positions = new Float32Array(count * 3);
    this.velocities = new Float32Array(count * 3);
    this.sizes = new Float32Array(count);
    this.phases = new Float32Array(count);
    this.fallSpeeds = new Float32Array(count);

    this.shakeEnergy = 0;
    this.time = 0;

    const { centerY, iceY, snowMaxRadius } = GLOBE_CONFIG;
    const minY = iceY + 0.05;
    const usableR = snowMaxRadius - 0.1;

    for (let i = 0; i < count; i++) {
      const u = rng();
      const v = rng();
      const w = rng();
      const r = usableR * Math.cbrt(w);
      const cosTheta = 2 * u - 1;
      const sinTheta = Math.sqrt(Math.max(0, 1 - cosTheta * cosTheta));
      const phi = Math.PI * 2 * v;

      let x = r * sinTheta * Math.cos(phi);
      let y = centerY + r * cosTheta;
      let z = r * sinTheta * Math.sin(phi);

      if (y < minY) {
        y = centerY + Math.abs(r * cosTheta);
        if (y < minY) y = minY;
      }

      const i3 = i * 3;
      this.positions[i3] = x;
      this.positions[i3 + 1] = y;
      this.positions[i3 + 2] = z;

      const fallSpeed = 0.42 + rng() * 0.56;
      this.fallSpeeds[i] = fallSpeed;
      this.sizes[i] = 1.6 + rng() * 2.6;
      this.phases[i] = rng() * Math.PI * 2;

      this.velocities[i3] = (rng() - 0.5) * 0.15;
      this.velocities[i3 + 1] = -fallSpeed;
      this.velocities[i3 + 2] = (rng() - 0.5) * 0.15;

      this._containParticle(i);
    }
  }

  getActiveCount(presetKey = 'flurry') {
    const preset = SNOW_PRESETS[presetKey] || SNOW_PRESETS.flurry;
    return Math.max(1, Math.min(this.count, Math.round(this.count * preset.activeRatio)));
  }

  triggerShake(strength = 1.0) {
    const s = Math.max(0, Number.isFinite(strength) ? strength : 1.0);
    this.shakeEnergy = Math.min(2.5, this.shakeEnergy + s);

    for (let i = 0; i < this.count; i++) {
      const i3 = i * 3;
      const x = this.positions[i3];
      const z = this.positions[i3 + 2];
      const horizDist = Math.hypot(x, z) + 0.25;
      const tx = -z / horizDist;
      const tz = x / horizDist;

      const swirl = (1.6 + this.rng() * 1.9) * s;
      const lift = (1.1 + this.rng() * 2.1) * s;
      const radial = (this.rng() - 0.45) * 0.85 * s;

      this.velocities[i3] += tx * swirl + (x / horizDist) * radial;
      this.velocities[i3 + 1] += lift;
      this.velocities[i3 + 2] += tz * swirl + (z / horizDist) * radial;
    }
  }

  _respawnTop(i) {
    const { centerY, snowMaxRadius } = GLOBE_CONFIG;
    const minTopY = centerY + 1.2;
    const maxTopY = centerY + 4.35;
    const y = minTopY + this.rng() * (maxTopY - minTopY);
    const dy = y - centerY;
    const maxR = snowMaxRadius - 0.15;
    const maxHoriz = Math.sqrt(Math.max(0.01, maxR * maxR - dy * dy));
    const hr = maxHoriz * Math.sqrt(this.rng());
    const angle = this.rng() * Math.PI * 2;

    const i3 = i * 3;
    this.positions[i3] = hr * Math.cos(angle);
    this.positions[i3 + 1] = y;
    this.positions[i3 + 2] = hr * Math.sin(angle);

    this.velocities[i3] = (this.rng() - 0.5) * 0.12;
    this.velocities[i3 + 1] = -this.fallSpeeds[i];
    this.velocities[i3 + 2] = (this.rng() - 0.5) * 0.12;
  }

  _containParticle(i) {
    const { centerY, iceY, snowMaxRadius } = GLOBE_CONFIG;
    const floorY = iceY + 0.04;
    const maxR = snowMaxRadius - 0.005;
    const i3 = i * 3;

    let x = this.positions[i3];
    let y = this.positions[i3 + 1];
    let z = this.positions[i3 + 2];

    if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) {
      x = 0;
      y = centerY + 1.5;
      z = 0;
      this.velocities[i3] = 0;
      this.velocities[i3 + 1] = -this.fallSpeeds[i];
      this.velocities[i3 + 2] = 0;
    }

    if (y < floorY) {
      y = floorY;
    }

    const dy = y - centerY;
    const distSq = x * x + dy * dy + z * z;
    if (distSq > maxR * maxR) {
      const dist = Math.sqrt(distSq);
      const nx = x / dist;
      const ny = dy / dist;
      const nz = z / dist;

      x = nx * maxR;
      y = centerY + ny * maxR;
      z = nz * maxR;

      if (y < floorY) {
        y = floorY;
        const floorDy = y - centerY;
        const maxHoriz = Math.sqrt(Math.max(0.01, maxR * maxR - floorDy * floorDy));
        const hDist = Math.hypot(x, z);
        if (hDist > maxHoriz && hDist > 1e-6) {
          x = (x / hDist) * maxHoriz;
          z = (z / hDist) * maxHoriz;
        }
      }

      const vx = this.velocities[i3];
      const vy = this.velocities[i3 + 1];
      const vz = this.velocities[i3 + 2];
      const vn = vx * nx + vy * ny + vz * nz;
      if (vn > 0) {
        this.velocities[i3] = (vx - 1.35 * vn * nx) * 0.85;
        this.velocities[i3 + 1] = (vy - 1.35 * vn * ny) * 0.85;
        this.velocities[i3 + 2] = (vz - 1.35 * vn * nz) * 0.85;
      }
    }

    this.positions[i3] = x;
    this.positions[i3 + 1] = y;
    this.positions[i3 + 2] = z;
  }

  step(dt, presetKey = 'flurry') {
    const safeDt = Math.max(0, Math.min(0.05, Number.isFinite(dt) ? dt : 0));
    if (safeDt === 0) return;

    const preset = SNOW_PRESETS[presetKey] || SNOW_PRESETS.flurry;
    this.time += safeDt;
    this.shakeEnergy *= Math.exp(-1.1 * safeDt);
    if (this.shakeEnergy < 1e-6) {
      this.shakeEnergy = 0;
    }

    const { iceY } = GLOBE_CONFIG;
    const floorY = iceY + 0.04;
    const speedMul = preset.speedMul;
    const swirlMul = preset.swirlMul;
    const shake = this.shakeEnergy;
    const drag = Math.exp(-1.6 * safeDt);

    for (let i = 0; i < this.count; i++) {
      const i3 = i * 3;
      const phase = this.phases[i];
      const fallSpeed = this.fallSpeeds[i];

      let x = this.positions[i3];
      let y = this.positions[i3 + 1];
      let z = this.positions[i3 + 2];

      let vx = this.velocities[i3];
      let vy = this.velocities[i3 + 1];
      let vz = this.velocities[i3 + 2];

      // Ambient helical wind drift
      const windX = Math.sin(this.time * 0.72 + phase + y * 0.55) * 0.18 * swirlMul;
      const windZ = Math.cos(this.time * 0.64 + phase * 1.3 + y * 0.48) * 0.18 * swirlMul;
      const targetVy = -fallSpeed * speedMul * (1 - 0.3 * Math.min(1, shake));

      vx = vx * drag + windX * (1 - drag);
      vz = vz * drag + windZ * (1 - drag);
      vy = vy * drag + targetVy * (1 - drag);

      if (shake > 0.005) {
        const horizDist = Math.hypot(x, z) + 0.35;
        const tx = -z / horizDist;
        const tz = x / horizDist;
        const vortexAccel = shake * 2.6 * swirlMul;
        vx += tx * vortexAccel * safeDt;
        vz += tz * vortexAccel * safeDt;
        vy += Math.sin(this.time * 3.4 + phase) * shake * 1.15 * safeDt;
      }

      x += vx * safeDt;
      y += vy * safeDt;
      z += vz * safeDt;

      this.positions[i3] = x;
      this.positions[i3 + 1] = y;
      this.positions[i3 + 2] = z;
      this.velocities[i3] = vx;
      this.velocities[i3 + 1] = vy;
      this.velocities[i3 + 2] = vz;

      if (y < floorY) {
        if (shake >= 0.25) {
          this.positions[i3 + 1] = floorY;
          this.velocities[i3 + 1] = Math.abs(vy) * 0.45 + 0.55 * shake;
        } else {
          this._respawnTop(i);
        }
      }

      this._containParticle(i);
    }
  }
}

/**
 * Damped spring harmonic oscillator for physical snow globe shake wobble.
 */
export class ShakeWobble {
  constructor() {
    this.angleX = 0;
    this.angleZ = 0;
    this.velX = 0;
    this.velZ = 0;
  }

  trigger(strength = 1.0) {
    const s = Math.max(0, Number.isFinite(strength) ? strength : 1.0);
    this.velZ += 1.65 * s;
    this.velX += 0.92 * s;
  }

  step(dt) {
    const safeDt = Math.max(0, Math.min(0.05, Number.isFinite(dt) ? dt : 0));
    if (safeDt === 0) {
      return { rotX: this.angleX, rotZ: this.angleZ };
    }

    const stiffness = 42.0;
    const damping = 5.4;
    const subSteps = 2;
    const h = safeDt / subSteps;

    for (let s = 0; s < subSteps; s++) {
      const accX = -stiffness * this.angleX - damping * this.velX;
      const accZ = -stiffness * this.angleZ - damping * this.velZ;
      this.velX += accX * h;
      this.velZ += accZ * h;
      this.angleX += this.velX * h;
      this.angleZ += this.velZ * h;
    }

    return { rotX: this.angleX, rotZ: this.angleZ };
  }
}
