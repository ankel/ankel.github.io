import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { createOakvilleSnowGlobeScene } from './marina-scene.js';
import {
  GLOBE_CONFIG,
  LIGHT_MODES,
  LIGHT_MODE_LABELS,
  SNOW_PRESETS,
  SnowSimulation,
  ShakeWobble,
} from './globe-logic.js';

const SNOW_ORDER = ['flurry', 'blizzard', 'gentle'];

const container = document.getElementById('scene-container');
const loadingOverlay = document.getElementById('loading-overlay');
const fallbackOverlay = document.getElementById('webgl-fallback');
const interactionHint = document.getElementById('interaction-hint');

const btnShake = document.getElementById('btn-shake');
const btnSpin = document.getElementById('btn-spin');
const btnLights = document.getElementById('btn-lights');
const btnSnow = document.getElementById('btn-snow');
const btnReset = document.getElementById('btn-reset');

const spinLabel = document.getElementById('spin-label');
const lightsLabel = document.getElementById('lights-label');
const snowLabel = document.getElementById('snow-label');

const state = {
  spinning: true,
  lightModeIndex: 0,
  lightMode: LIGHT_MODES[0],
  snowPresetIndex: 0,
  snowPreset: SNOW_ORDER[0],
  isDragging: false,
  hasInteracted: false,
};

function getResponsiveCameraSpec(width, height) {
  const aspect = Math.max(0.35, width / Math.max(1, height));
  const fov = aspect < 0.95 ? Math.min(54, 38 / Math.max(0.68, aspect)) : 38;
  const distScale = aspect < 0.95 ? Math.min(1.68, 0.96 / Math.max(0.45, aspect)) : 1.0;
  return {
    fov,
    position: new THREE.Vector3(0.6 * distScale, 6.2 * distScale, 13.8 * distScale),
    target: new THREE.Vector3(0, 1.35, 0),
  };
}

function dismissHint() {
  if (!state.hasInteracted) {
    state.hasInteracted = true;
    interactionHint?.classList.add('is-hidden');
  }
}

function syncHudLabels() {
  if (spinLabel) {
    spinLabel.textContent = state.spinning ? 'Spinning' : 'Paused';
  }
  btnSpin?.setAttribute('aria-pressed', String(state.spinning));
  btnSpin?.classList.toggle('is-active', state.spinning);

  if (lightsLabel) {
    lightsLabel.textContent = LIGHT_MODE_LABELS[state.lightMode] || 'Twinkle';
  }
  btnLights?.setAttribute('data-mode', state.lightMode);

  if (snowLabel) {
    snowLabel.textContent = SNOW_PRESETS[state.snowPreset]?.label || 'Flurry';
  }
  btnSnow?.setAttribute('data-preset', state.snowPreset);
}

function showWebGLFallback(error) {
  if (loadingOverlay) loadingOverlay.classList.add('is-hidden');
  if (fallbackOverlay) {
    fallbackOverlay.hidden = false;
    const detail = fallbackOverlay.querySelector('.fallback-detail');
    if (detail && error?.message) {
      detail.textContent = error.message;
    }
  }
}

function init() {
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: true,
      powerPreference: 'high-performance',
    });
  } catch (err) {
    showWebGLFallback(err);
    return;
  }

  const gl = renderer.getContext();
  const debugExt = gl.getExtension('WEBGL_debug_renderer_info');
  const unmaskedRenderer = debugExt ? gl.getParameter(debugExt.UNMASKED_RENDERER_WEBGL) || '' : '';
  const basicRenderer = gl.getParameter(gl.RENDERER) || '';
  let isSlowRenderer = /swiftshader|llvmpipe|software|mesa/i.test(`${basicRenderer} ${unmaskedRenderer}`);

  const width = container.clientWidth || window.innerWidth;
  const height = container.clientHeight || window.innerHeight;
  let pixelRatio = isSlowRenderer ? 1 : Math.min(window.devicePixelRatio || 1, 2);

  renderer.setPixelRatio(pixelRatio);
  renderer.setSize(width, height);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.15;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  if (isSlowRenderer) {
    renderer.shadowMap.autoUpdate = false;
    renderer.shadowMap.needsUpdate = true;
  }
  container.appendChild(renderer.domElement);

  const initialCam = getResponsiveCameraSpec(width, height);
  const camera = new THREE.PerspectiveCamera(initialCam.fov, width / height, 0.1, 120);
  camera.position.copy(initialCam.position);

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.target.copy(initialCam.target);
  controls.enableDamping = true;
  controls.dampingFactor = 0.06;
  controls.minDistance = 6.2;
  controls.maxDistance = 32;
  controls.minPolarAngle = 0.16;
  controls.maxPolarAngle = Math.PI * 0.54;
  controls.enablePan = false;
  controls.update();

  const snowSim = new SnowSimulation(1050);
  const wobble = new ShakeWobble();

  const { scene, globeGroup, update: updateScene, stats } = createOakvilleSnowGlobeScene(renderer, snowSim);

  // Lighting Rig: cool twilight winter moonlight + icy horizon rim so colourful waterfront lights pop
  const hemiLight = new THREE.HemisphereLight(0xbad6ff, 0x1e2c44, 0.72);
  scene.add(hemiLight);

  const moonLight = new THREE.DirectionalLight(0xeef6ff, 1.22);
  moonLight.position.set(10, 18, 12);
  moonLight.castShadow = true;
  moonLight.shadow.mapSize.set(1024, 1024);
  moonLight.shadow.camera.near = 2;
  moonLight.shadow.camera.far = 42;
  moonLight.shadow.camera.left = -7.5;
  moonLight.shadow.camera.right = 7.5;
  moonLight.shadow.camera.top = 7.5;
  moonLight.shadow.camera.bottom = -7.5;
  moonLight.shadow.bias = -0.0005;
  moonLight.shadow.normalBias = 0.02;
  scene.add(moonLight);

  const rimLight = new THREE.DirectionalLight(0x74b9ff, 0.65);
  rimLight.position.set(-11, 7, -10);
  scene.add(rimLight);

  const ambientLight = new THREE.AmbientLight(0x88b4e6, 0.34);
  scene.add(ambientLight);

  let resetAnim = null;

  const triggerShake = () => {
    dismissHint();
    snowSim.triggerShake(1.35);
    wobble.trigger(1.0);
    btnShake?.classList.remove('is-pulsing');
    void btnShake?.offsetWidth;
    btnShake?.classList.add('is-pulsing');
  };

  const toggleSpin = () => {
    dismissHint();
    state.spinning = !state.spinning;
    syncHudLabels();
  };

  const cycleLights = () => {
    dismissHint();
    state.lightModeIndex = (state.lightModeIndex + 1) % LIGHT_MODES.length;
    state.lightMode = LIGHT_MODES[state.lightModeIndex];
    syncHudLabels();
  };

  const cycleSnow = () => {
    dismissHint();
    state.snowPresetIndex = (state.snowPresetIndex + 1) % SNOW_ORDER.length;
    state.snowPreset = SNOW_ORDER[state.snowPresetIndex];
    syncHudLabels();
  };

  const resetView = () => {
    dismissHint();
    const spec = getResponsiveCameraSpec(
      container.clientWidth || window.innerWidth,
      container.clientHeight || window.innerHeight
    );
    camera.fov = spec.fov;
    camera.updateProjectionMatrix();
    resetAnim = {
      targetPos: spec.position,
      targetLook: spec.target,
    };
  };

  controls.addEventListener('start', () => {
    state.isDragging = true;
    resetAnim = null;
    dismissHint();
  });

  controls.addEventListener('end', () => {
    state.isDragging = false;
  });

  btnShake?.addEventListener('click', triggerShake);
  btnSpin?.addEventListener('click', toggleSpin);
  btnLights?.addEventListener('click', cycleLights);
  btnSnow?.addEventListener('click', cycleSnow);
  btnReset?.addEventListener('click', resetView);

  window.addEventListener('keydown', (e) => {
    if (e.target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName)) return;
    if (e.code === 'Space') {
      e.preventDefault();
      triggerShake();
    } else if (e.key === 'p' || e.key === 'P') {
      toggleSpin();
    } else if (e.key === 'l' || e.key === 'L') {
      cycleLights();
    } else if (e.key === 's' || e.key === 'S') {
      cycleSnow();
    } else if (e.key === 'r' || e.key === 'R') {
      resetView();
    }
  });

  const handleResize = () => {
    const w = container.clientWidth || window.innerWidth;
    const h = container.clientHeight || window.innerHeight;
    pixelRatio = isSlowRenderer ? 1 : Math.min(window.devicePixelRatio || 1, 2);
    renderer.setPixelRatio(pixelRatio);
    renderer.setSize(w, h);
    camera.aspect = w / Math.max(1, h);
    camera.fov = getResponsiveCameraSpec(w, h).fov;
    camera.updateProjectionMatrix();
  };

  window.addEventListener('resize', handleResize);
  syncHudLabels();

  // Lightweight inspection API for automated verification & debugging
  window.__SNOW_GLOBE__ = {
    getStats: () => ({
      ...stats,
      lightMode: state.lightMode,
      snowPreset: state.snowPreset,
      spinning: state.spinning,
      shakeEnergy: snowSim.shakeEnergy,
      rotationY: globeGroup.rotation.y,
    }),
    setView: (x, y, z, tx = 0, ty = 1.35, tz = 0) => {
      resetAnim = null;
      camera.position.set(x, y, z);
      controls.target.set(tx, ty, tz);
      controls.update();
    },
    setLightMode: (mode) => {
      const idx = LIGHT_MODES.indexOf(mode);
      if (idx !== -1) {
        state.lightModeIndex = idx;
        state.lightMode = mode;
        syncHudLabels();
      }
    },
    setSnowPreset: (preset) => {
      const idx = SNOW_ORDER.indexOf(preset);
      if (idx !== -1) {
        state.snowPresetIndex = idx;
        state.snowPreset = preset;
        syncHudLabels();
      }
    },
    setSpinning: (val) => {
      state.spinning = Boolean(val);
      syncHudLabels();
    },
    triggerShake,
    resetView,
  };

  let lastTime = performance.now();
  let frameCount = 0;
  let consecutiveSlowFrames = 0;
  let slowFrameCount = 0;
  let elapsed = 0;
  let firstFrameRendered = false;

  function animate(now) {
    const frameGapMs = now - lastTime;
    const dt = Math.min(0.05, Math.max(0.001, frameGapMs / 1000));
    lastTime = now;
    elapsed += dt;
    frameCount++;

    if (!isSlowRenderer && frameCount > 2) {
      if (frameGapMs > 55 && frameGapMs < 2000) {
        consecutiveSlowFrames++;
      } else {
        consecutiveSlowFrames = 0;
      }
      if (consecutiveSlowFrames >= 2) {
        isSlowRenderer = true;
        if (pixelRatio > 1) {
          pixelRatio = 1;
          renderer.setPixelRatio(1);
        }
        renderer.shadowMap.autoUpdate = false;
      }
    }

    if (state.spinning && !state.isDragging) {
      globeGroup.rotation.y += GLOBE_CONFIG.baseRotationSpeed * dt;
    }

    const { rotX, rotZ } = wobble.step(dt);
    globeGroup.rotation.x = rotX;
    globeGroup.rotation.z = rotZ;

    snowSim.step(dt, state.snowPreset);
    updateScene(elapsed, state, pixelRatio);

    if (resetAnim) {
      const lerpAlpha = 1 - Math.exp(-6.5 * dt);
      camera.position.lerp(resetAnim.targetPos, lerpAlpha);
      controls.target.lerp(resetAnim.targetLook, lerpAlpha);
      if (
        camera.position.distanceTo(resetAnim.targetPos) < 0.03 &&
        controls.target.distanceTo(resetAnim.targetLook) < 0.02
      ) {
        camera.position.copy(resetAnim.targetPos);
        controls.target.copy(resetAnim.targetLook);
        resetAnim = null;
      }
    }

    controls.update();

    if (isSlowRenderer) {
      slowFrameCount++;
      if (slowFrameCount % 12 === 0) {
        renderer.shadowMap.needsUpdate = true;
      }
    }

    renderer.render(scene, camera);

    if (!firstFrameRendered) {
      firstFrameRendered = true;
      loadingOverlay?.classList.add('is-hidden');
    }

    if (isSlowRenderer) {
      setTimeout(() => requestAnimationFrame(animate), 120);
    } else {
      requestAnimationFrame(animate);
    }
  }

  requestAnimationFrame(animate);
}

init();
