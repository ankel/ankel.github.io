import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  GLOBE_CONFIG,
  FESTIVE_PALETTE,
  LIGHT_MODES,
  SNOW_PRESETS,
  maxHeightInsideGlobe,
  isInsideDiorama,
  shapeFromWorldXZ,
  computeLightState,
  SnowSimulation,
  ShakeWobble,
} from './globe-logic.js';

function createSeededRng(seed = 123456789) {
  let s = seed >>> 0;
  return () => {
    s = (1664525 * s + 1013904223) >>> 0;
    return s / 0x100000000;
  };
}

describe('Oakville Snow Globe Logic', () => {
  it('computes accurate maxHeightInsideGlobe and isInsideDiorama bounds', () => {
    const margin = 0.16;
    const expectedCenterH = GLOBE_CONFIG.centerY + (GLOBE_CONFIG.radius - margin);
    assert.ok(Math.abs(maxHeightInsideGlobe(0, 0, margin) - expectedCenterH) < 1e-9);

    const midR = 2.5;
    const expectedMidH = GLOBE_CONFIG.centerY + Math.sqrt((GLOBE_CONFIG.radius - margin) ** 2 - midR ** 2);
    assert.ok(Math.abs(maxHeightInsideGlobe(midR, 0, margin) - expectedMidH) < 1e-9);

    const edgeR = GLOBE_CONFIG.radius - margin;
    assert.equal(maxHeightInsideGlobe(edgeR, 0, margin), GLOBE_CONFIG.centerY);
    assert.equal(maxHeightInsideGlobe(GLOBE_CONFIG.radius + 0.5, 0, margin), 0);

    assert.equal(isInsideDiorama(0, 0), true);
    assert.equal(isInsideDiorama(3.2, 2.8), true); // r ≈ 4.25 < 4.60
    assert.equal(isInsideDiorama(4.59, 0), true);
    assert.equal(isInsideDiorama(4.65, 0), false);
    assert.equal(isInsideDiorama(4.0, 4.0), false);
  });

  it('maps world XZ polygon points via shapeFromWorldXZ without mirroring', () => {
    const mapped = shapeFromWorldXZ([
      [2.25, 0.7],
      { x: -1.5, z: -3.2 },
    ]);
    assert.deepEqual(mapped, [
      { x: 2.25, y: -0.7 },
      { x: -1.5, y: 3.2 },
    ]);
  });

  it('keeps all SnowSimulation particles strictly inside sphere and above ice across 200 ticks for all presets', () => {
    const rng = createSeededRng(42);
    const sim = new SnowSimulation(600, rng);

    const verifyContainment = (label) => {
      for (let i = 0; i < sim.count; i++) {
        const i3 = i * 3;
        const x = sim.positions[i3];
        const y = sim.positions[i3 + 1];
        const z = sim.positions[i3 + 2];

        assert.ok(Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z), `${label}: finite coords`);
        assert.ok(y >= GLOBE_CONFIG.iceY, `${label}: particle ${i} above ice (${y})`);

        const dist = Math.hypot(x, y - GLOBE_CONFIG.centerY, z);
        assert.ok(
          dist <= GLOBE_CONFIG.snowMaxRadius + 1e-4,
          `${label}: particle ${i} inside snowMaxRadius (dist=${dist})`
        );
      }
    };

    verifyContainment('init');

    for (const presetKey of Object.keys(SNOW_PRESETS)) {
      for (let tick = 0; tick < 200; tick++) {
        sim.step(1 / 60, presetKey);
      }
      verifyContainment(presetKey);
      assert.ok(sim.getActiveCount(presetKey) > 0);
    }
  });

  it('increases kinetic energy on triggerShake, contains flakes across 150 ticks, and decays shakeEnergy monotonically', () => {
    const rng = createSeededRng(99);
    const sim = new SnowSimulation(500, rng);

    const speedSum = () => {
      let total = 0;
      for (let i = 0; i < sim.count; i++) {
        const i3 = i * 3;
        total += Math.hypot(sim.velocities[i3], sim.velocities[i3 + 1], sim.velocities[i3 + 2]);
      }
      return total;
    };

    const beforeSpeed = speedSum();
    sim.triggerShake(1.4);
    const afterSpeed = speedSum();

    assert.ok(sim.shakeEnergy > 1.0, 'shakeEnergy increased after shake');
    assert.ok(afterSpeed > beforeSpeed * 1.4, 'kinetic energy boosted significantly on shake');

    let prevEnergy = sim.shakeEnergy;
    for (let tick = 0; tick < 150; tick++) {
      sim.step(1 / 60, 'flurry');
      assert.ok(sim.shakeEnergy < prevEnergy, `shakeEnergy decays monotonically at tick ${tick}`);
      prevEnergy = sim.shakeEnergy;

      for (let i = 0; i < sim.count; i++) {
        const i3 = i * 3;
        const x = sim.positions[i3];
        const y = sim.positions[i3 + 1];
        const z = sim.positions[i3 + 2];
        const dist = Math.hypot(x, y - GLOBE_CONFIG.centerY, z);
        assert.ok(Number.isFinite(dist), 'post-shake finite positions');
        assert.ok(y >= GLOBE_CONFIG.iceY, 'post-shake above ice');
        assert.ok(dist <= GLOBE_CONFIG.snowMaxRadius + 1e-4, `post-shake sphere bound (dist=${dist})`);
      }
    }
  });

  it('computes valid colorful flashing lights across all modes', () => {
    assert.equal(FESTIVE_PALETTE.length, 6);
    assert.deepEqual(LIGHT_MODES, ['twinkle', 'chase', 'sparkle', 'warm']);

    for (const mode of LIGHT_MODES) {
      const seenColors = new Set();
      let minB = Infinity;
      let maxB = -Infinity;

      for (let tIdx = 0; tIdx < 30; tIdx++) {
        const timeSec = tIdx * 0.15;
        for (let i = 0; i < 24; i++) {
          const state = computeLightState(i, 24, timeSec, mode, (i * 0.41) % (Math.PI * 2), i);
          assert.ok(Number.isFinite(state.brightness) && state.brightness >= 0);
          assert.ok(Number.isFinite(state.r) && state.r >= 0);
          assert.ok(Number.isFinite(state.g) && state.g >= 0);
          assert.ok(Number.isFinite(state.b) && state.b >= 0);
          minB = Math.min(minB, state.brightness);
          maxB = Math.max(maxB, state.brightness);
          seenColors.add(`${state.r.toFixed(1)},${state.g.toFixed(1)},${state.b.toFixed(1)}`);
        }
      }

      assert.ok(maxB - minB > 0.25, `mode ${mode} visibly modulates brightness (range=${maxB - minB})`);
      assert.ok(seenColors.size >= 6, `mode ${mode} exhibits colorful diversity`);
    }
  });

  it('responds to ShakeWobble impulse and converges smoothly back to rest', () => {
    const wobble = new ShakeWobble();
    wobble.trigger(1.2);

    let peakAngle = 0;
    let lastAngle = 0;
    for (let i = 0; i < 300; i++) {
      const { rotX, rotZ } = wobble.step(1 / 60);
      assert.ok(Number.isFinite(rotX) && Number.isFinite(rotZ));
      const mag = Math.hypot(rotX, rotZ);
      peakAngle = Math.max(peakAngle, mag);
      lastAngle = mag;
    }

    assert.ok(peakAngle > 0.04, `wobble peaks noticeably (${peakAngle})`);
    assert.ok(lastAngle < 1e-3, `wobble converges back to rest (${lastAngle})`);
  });
});
