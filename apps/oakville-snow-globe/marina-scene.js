import * as THREE from 'three';
import {
  GLOBE_CONFIG,
  FESTIVE_PALETTE,
  maxHeightInsideGlobe,
  isInsideDiorama,
  shapeFromWorldXZ,
  computeLightState,
} from './globe-logic.js';

function createDeterministicRng(seed = 20261225) {
  let s = seed >>> 0;
  return () => {
    s = (1664525 * s + 1013904223) >>> 0;
    return s / 0x100000000;
  };
}

// ---------------------------------------------------------------------------
// Procedural Canvas Textures (zero external texture files required)
// ---------------------------------------------------------------------------

function createFrozenIceTextures() {
  const size = 1024;
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const cCtx = colorCanvas.getContext('2d');

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rCtx = roughCanvas.getContext('2d');

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bCtx = bumpCanvas.getContext('2d');

  // Deep arctic lake ice radial base
  const grad = cCtx.createRadialGradient(size * 0.5, size * 0.52, 40, size * 0.5, size * 0.5, size * 0.52);
  grad.addColorStop(0.0, '#1e425e');
  grad.addColorStop(0.55, '#193952');
  grad.addColorStop(0.86, '#234a66');
  grad.addColorStop(1.0, '#2e5874');
  cCtx.fillStyle = grad;
  cCtx.fillRect(0, 0, size, size);

  rCtx.fillStyle = '#323232';
  rCtx.fillRect(0, 0, size, size);

  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);

  const rng = createDeterministicRng(77123);

  // Subtle frost drifts & milky frozen patches across the ice
  for (let i = 0; i < 160; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const rad = 28 + rng() * 110;
    const alpha = 0.04 + rng() * 0.12;

    const pGrad = cCtx.createRadialGradient(x, y, 2, x, y, rad);
    pGrad.addColorStop(0, `rgba(218, 238, 252, ${alpha})`);
    pGrad.addColorStop(0.65, `rgba(182, 214, 238, ${alpha * 0.45})`);
    pGrad.addColorStop(1, 'rgba(182, 214, 238, 0)');
    cCtx.fillStyle = pGrad;
    cCtx.beginPath();
    cCtx.arc(x, y, rad, 0, Math.PI * 2);
    cCtx.fill();

    // Slightly rougher where snow/frost collects
    const rGrad = rCtx.createRadialGradient(x, y, 2, x, y, rad);
    rGrad.addColorStop(0, `rgba(165, 165, 165, ${alpha * 1.4})`);
    rGrad.addColorStop(1, 'rgba(50, 50, 50, 0)');
    rCtx.fillStyle = rGrad;
    rCtx.beginPath();
    rCtx.arc(x, y, rad, 0, Math.PI * 2);
    rCtx.fill();
  }

  // Crystalline hairline fracture network
  cCtx.lineCap = 'round';
  bCtx.lineCap = 'round';
  for (let c = 0; c < 46; c++) {
    let x = size * (0.14 + rng() * 0.72);
    let y = size * (0.14 + rng() * 0.72);
    let angle = rng() * Math.PI * 2;
    const segments = 5 + Math.floor(rng() * 7);

    cCtx.strokeStyle = `rgba(215, 240, 255, ${0.14 + rng() * 0.22})`;
    cCtx.lineWidth = 0.8 + rng() * 1.3;
    bCtx.strokeStyle = 'rgba(220, 220, 220, 0.35)';
    bCtx.lineWidth = cCtx.lineWidth + 0.5;

    cCtx.beginPath();
    bCtx.beginPath();
    cCtx.moveTo(x, y);
    bCtx.moveTo(x, y);

    for (let s = 0; s < segments; s++) {
      angle += (rng() - 0.5) * 0.9;
      const len = 16 + rng() * 44;
      x += Math.cos(angle) * len;
      y += Math.sin(angle) * len;
      cCtx.lineTo(x, y);
      bCtx.lineTo(x, y);
    }
    cCtx.stroke();
    bCtx.stroke();
  }

  // Shoreline frosted rim halo
  const rimGrad = cCtx.createRadialGradient(size * 0.5, size * 0.5, size * 0.38, size * 0.5, size * 0.5, size * 0.5);
  rimGrad.addColorStop(0, 'rgba(235, 246, 255, 0)');
  rimGrad.addColorStop(1, 'rgba(220, 238, 252, 0.32)');
  cCtx.fillStyle = rimGrad;
  cCtx.fillRect(0, 0, size, size);

  const map = new THREE.CanvasTexture(colorCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  const bumpMap = new THREE.CanvasTexture(bumpCanvas);

  return { map, roughnessMap, bumpMap };
}

function createSnowTexture() {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#eef5fc';
  ctx.fillRect(0, 0, size, size);

  const rng = createDeterministicRng(5521);
  for (let i = 0; i < 420; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const r = 6 + rng() * 28;
    const shade = rng() > 0.45 ? 'rgba(255, 255, 255, 0.16)' : 'rgba(196, 218, 240, 0.14)';
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, shade);
    g.addColorStop(1, 'rgba(238, 245, 252, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Micro crystalline snow glints
  for (let i = 0; i < 900; i++) {
    const x = rng() * size;
    const y = rng() * size;
    ctx.fillStyle = rng() > 0.3 ? 'rgba(255,255,255,0.55)' : 'rgba(205,226,248,0.45)';
    ctx.fillRect(x, y, 1.5, 1.5);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 3);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createWalnutWoodTextures() {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#2d1810';
  ctx.fillRect(0, 0, size, size);

  const rng = createDeterministicRng(9981);
  for (let y = 0; y < size; y += 2) {
    const wave = Math.sin(y * 0.045) * 0.5 + 0.5;
    const dark = Math.floor(24 + wave * 24 + rng() * 14);
    const r = Math.min(255, dark + 22);
    const g = Math.min(255, Math.floor(dark * 0.72));
    const b = Math.min(255, Math.floor(dark * 0.48));
    ctx.fillStyle = `rgb(${r}, ${g}, ${b})`;
    ctx.fillRect(0, y, size, 2);
  }

  // Rich horizontal turned-grain streaks
  for (let i = 0; i < 180; i++) {
    const y = rng() * size;
    const h = 1 + rng() * 3;
    ctx.fillStyle = rng() > 0.5 ? 'rgba(18, 8, 4, 0.25)' : 'rgba(92, 50, 28, 0.16)';
    ctx.fillRect(0, y, size, h);
  }

  const map = new THREE.CanvasTexture(canvas);
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.colorSpace = THREE.SRGBColorSpace;
  return map;
}

function createBrassPlaqueTexture() {
  const w = 1024;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');

  const grad = ctx.createLinearGradient(0, 0, w, h);
  grad.addColorStop(0.0, '#b98b3c');
  grad.addColorStop(0.28, '#e8c775');
  grad.addColorStop(0.5, '#f6de99');
  grad.addColorStop(0.75, '#d2a24c');
  grad.addColorStop(1.0, '#9f722c');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Brushed horizontal grain
  const rng = createDeterministicRng(3344);
  for (let y = 0; y < h; y += 2) {
    ctx.fillStyle = rng() > 0.5 ? 'rgba(255,255,255,0.06)' : 'rgba(55,34,10,0.06)';
    ctx.fillRect(0, y, w, 1);
  }

  // Engraved recessed border
  ctx.strokeStyle = '#3b240c';
  ctx.lineWidth = 7;
  ctx.strokeRect(20, 20, w - 40, h - 40);
  ctx.lineWidth = 2.5;
  ctx.strokeRect(32, 32, w - 64, h - 64);

  // Engraved serif typography
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  ctx.fillStyle = 'rgba(255, 240, 195, 0.38)';
  ctx.font = '700 66px Georgia, "Times New Roman", serif';
  ctx.fillText('OAKVILLE MARINA', w / 2, h * 0.42 + 2);

  ctx.fillStyle = '#2d1a07';
  ctx.font = '700 66px Georgia, "Times New Roman", serif';
  ctx.fillText('OAKVILLE MARINA', w / 2, h * 0.42);

  ctx.fillStyle = '#472b0f';
  ctx.font = '600 26px Georgia, "Times New Roman", serif';
  ctx.fillText('LAKE ONTARIO  ·  WINTER', w / 2, h * 0.72);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function createEnvironmentMap(renderer) {
  const w = 512;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');

  const skyGrad = ctx.createLinearGradient(0, 0, 0, h);
  skyGrad.addColorStop(0.0, '#132645');
  skyGrad.addColorStop(0.45, '#1e3a5f');
  skyGrad.addColorStop(0.55, '#0f233b');
  skyGrad.addColorStop(1.0, '#07101f');
  ctx.fillStyle = skyGrad;
  ctx.fillRect(0, 0, w, h);

  // Soft studio highlight patches for realistic metallic brass & ice sheen
  const addPatch = (cx, cy, r, color) => {
    const g = ctx.createRadialGradient(cx, cy, 2, cx, cy, r);
    g.addColorStop(0, color);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
  };
  addPatch(140, 62, 85, 'rgba(205, 228, 255, 0.75)');
  addPatch(380, 72, 75, 'rgba(255, 226, 175, 0.60)');
  addPatch(256, 128, 120, 'rgba(130, 185, 230, 0.35)');

  const equirect = new THREE.CanvasTexture(canvas);
  equirect.mapping = THREE.EquirectangularReflectionMapping;
  equirect.colorSpace = THREE.SRGBColorSpace;

  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();
  const envRT = pmrem.fromEquirectangular(equirect);
  equirect.dispose();
  pmrem.dispose();
  return envRT.texture;
}

// ---------------------------------------------------------------------------
// Geometry Helpers
// ---------------------------------------------------------------------------

function makeExtrudedXZ(pointsXZ, depth, bevel = { thickness: 0.04, size: 0.04, segments: 2 }) {
  const pts2D = shapeFromWorldXZ(pointsXZ);
  const shape = new THREE.Shape();
  shape.moveTo(pts2D[0].x, pts2D[0].y);
  for (let i = 1; i < pts2D.length; i++) {
    shape.lineTo(pts2D[i].x, pts2D[i].y);
  }
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: bevel.thickness > 0,
    bevelThickness: bevel.thickness,
    bevelSize: bevel.size,
    bevelSegments: bevel.segments,
    curveSegments: 16,
  });
  geo.rotateX(-Math.PI / 2);
  return geo;
}

function addArcPoints(list, radius, startAngle, endAngle, steps) {
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const a = startAngle + (endAngle - startAngle) * t;
    list.push([Math.cos(a) * radius, Math.sin(a) * radius]);
  }
}

function createOrientedBox(w, h, d, startX, startZ, endX, endZ, yBottom, material) {
  const dx = endX - startX;
  const dz = endZ - startZ;
  const len = Math.hypot(dx, dz);
  const angle = Math.atan2(dx, dz);

  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, len), material);
  mesh.position.set((startX + endX) * 0.5, yBottom + h * 0.5, (startZ + endZ) * 0.5);
  mesh.rotation.y = angle;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

// ---------------------------------------------------------------------------
// Scene Component Builders
// ---------------------------------------------------------------------------

function buildPedestal(woodTex, plaqueTex) {
  const group = new THREE.Group();
  group.name = 'Pedestal';

  const woodMat = new THREE.MeshStandardMaterial({
    map: woodTex,
    roughness: 0.42,
    metalness: 0.06,
  });

  const brassMat = new THREE.MeshStandardMaterial({
    color: 0xdab25c,
    roughness: 0.24,
    metalness: 0.88,
  });

  // Lathe profile from bottom felt up to glass bezel rim (y: -1.94 .. +0.26)
  const profile = [
    new THREE.Vector2(0.0, -1.94),
    new THREE.Vector2(5.42, -1.94),
    new THREE.Vector2(5.48, -1.86),
    new THREE.Vector2(5.48, -1.66),
    new THREE.Vector2(5.30, -1.56),
    new THREE.Vector2(5.08, -1.48),
    new THREE.Vector2(4.92, -1.32),
    new THREE.Vector2(4.86, -0.78),
    new THREE.Vector2(5.02, -0.58),
    new THREE.Vector2(5.16, -0.44),
    new THREE.Vector2(5.04, -0.28),
    new THREE.Vector2(4.92, -0.14),
    new THREE.Vector2(4.84, 0.04),
    new THREE.Vector2(4.88, 0.20),
    new THREE.Vector2(4.70, 0.24),
    new THREE.Vector2(4.56, 0.14),
    new THREE.Vector2(0.0, 0.14),
  ];

  const baseGeo = new THREE.LatheGeometry(profile, 72);
  const baseMesh = new THREE.Mesh(baseGeo, woodMat);
  baseMesh.castShadow = true;
  baseMesh.receiveShadow = true;
  group.add(baseMesh);

  // Antique brass bezel collar hugging the base of the glass dome
  const collarRing = new THREE.Mesh(new THREE.TorusGeometry(4.83, 0.105, 20, 84), brassMat);
  collarRing.rotation.x = Math.PI / 2;
  collarRing.position.y = 0.22;
  collarRing.castShadow = true;
  group.add(collarRing);

  // Decorative lower & mid brass molding rings
  const midRing = new THREE.Mesh(new THREE.TorusGeometry(5.16, 0.042, 14, 84), brassMat);
  midRing.rotation.x = Math.PI / 2;
  midRing.position.y = -0.44;
  group.add(midRing);

  const footRing = new THREE.Mesh(new THREE.TorusGeometry(5.46, 0.048, 14, 84), brassMat);
  footRing.rotation.x = Math.PI / 2;
  footRing.position.y = -1.68;
  group.add(footRing);

  // Curved brass nameplate on front (+Z) waist of the pedestal
  const arcAngle = 0.62;
  const plaqueGeo = new THREE.CylinderGeometry(
    4.92,
    4.94,
    0.58,
    48,
    1,
    true,
    -arcAngle * 0.5,
    arcAngle
  );
  const plaqueMat = new THREE.MeshStandardMaterial({
    map: plaqueTex,
    roughness: 0.28,
    metalness: 0.72,
  });
  const plaqueMesh = new THREE.Mesh(plaqueGeo, plaqueMat);
  plaqueMesh.position.y = -1.04;
  group.add(plaqueMesh);

  // Backing bevel trim behind plaque
  const trimGeo = new THREE.CylinderGeometry(
    4.89,
    4.91,
    0.63,
    48,
    1,
    true,
    -(arcAngle + 0.03) * 0.5,
    arcAngle + 0.03
  );
  const trimMesh = new THREE.Mesh(trimGeo, brassMat);
  trimMesh.position.y = -1.04;
  group.add(trimMesh);

  // Dark recessed felt base disc
  const felt = new THREE.Mesh(
    new THREE.CylinderGeometry(5.38, 5.38, 0.04, 64),
    new THREE.MeshStandardMaterial({ color: 0x0b0f14, roughness: 0.95 })
  );
  felt.position.y = -1.96;
  group.add(felt);

  return group;
}

function buildFrozenWater(iceMaps) {
  const group = new THREE.Group();
  group.name = 'FrozenWater';

  // Deep sub-ice dark lake floor cylinder for rich depth beneath translucent coat
  const underIce = new THREE.Mesh(
    new THREE.CylinderGeometry(4.62, 4.55, 0.36, 72),
    new THREE.MeshStandardMaterial({
      color: 0x0b1f33,
      roughness: 0.75,
      metalness: 0.1,
    })
  );
  underIce.position.y = 0.06;
  underIce.receiveShadow = true;
  group.add(underIce);

  // Semi-glossy crystalline frozen ice surface at y = GLOBE_CONFIG.iceY (0.25)
  const iceGeo = new THREE.CircleGeometry(GLOBE_CONFIG.dioramaRadius, 84);
  iceGeo.rotateX(-Math.PI / 2);

  const iceMat = new THREE.MeshStandardMaterial({
    map: iceMaps.map,
    roughnessMap: iceMaps.roughnessMap,
    bumpMap: iceMaps.bumpMap,
    bumpScale: 0.014,
    color: 0xd0e8fb,
    roughness: 0.17,
    metalness: 0.16,
    envMapIntensity: 1.35,
  });

  const iceMesh = new THREE.Mesh(iceGeo, iceMat);
  iceMesh.position.y = GLOBE_CONFIG.iceY;
  iceMesh.receiveShadow = true;
  group.add(iceMesh);

  return group;
}

function buildLandmassesAndPiers(snowTex) {
  const group = new THREE.Group();
  group.name = 'OakvilleWaterfront';

  const snowMat = new THREE.MeshStandardMaterial({
    map: snowTex,
    color: 0xdce9f7,
    roughness: 0.84,
    metalness: 0.02,
  });

  const beachSnowMat = new THREE.MeshStandardMaterial({
    map: snowTex,
    color: 0xd9e3ee,
    roughness: 0.9,
    metalness: 0.02,
  });

  const concreteMat = new THREE.MeshStandardMaterial({
    color: 0xc6cfd9,
    roughness: 0.78,
    metalness: 0.05,
  });

  const darkConcreteMat = new THREE.MeshStandardMaterial({
    color: 0x73808e,
    roughness: 0.84,
    metalness: 0.06,
  });

  const graniteMat = new THREE.MeshStandardMaterial({
    color: 0x8b949e,
    roughness: 0.88,
    metalness: 0.04,
    flatShading: true,
  });

  const woodTimberMat = new THREE.MeshStandardMaterial({
    color: 0x5d4433,
    roughness: 0.85,
  });

  const iceY = GLOBE_CONFIG.iceY;

  // -------------------------------------------------------------------------
  // 1. West Landmass: Tannery Park, Crescent Beach & Breakwater Peninsula
  // -------------------------------------------------------------------------
  const westShorePoints = [
    [-4.16, 1.82],
    [-3.90, 1.98],
    [-3.62, 2.02],
    [-3.42, 1.84],
    [-2.85, 1.62],
    [-2.20, 1.60],
    [-1.62, 1.76],
    [-1.25, 2.08],
    [-1.45, 2.38],
    [-0.78, 2.54],
    [0.05, 2.50],
    [0.54, 2.34],
    [0.54, 1.84],
    [0.48, 1.08],
    [0.08, 0.34],
    [-0.36, -0.45],
    [-0.68, -1.35],
    [-0.98, -2.28],
    [-1.25, -3.20],
    [-1.55, -4.26],
  ];
  // Close along perimeter arc r = 4.54 from angle(-1.55, -4.26) around West to (-4.16, 1.82)
  const startWestAngle = Math.atan2(-4.26, -1.55); // ~ -1.919
  const endWestAngle = Math.atan2(1.82, -4.16) - Math.PI * 2; // ~ -3.554
  addArcPoints(westShorePoints, 4.54, startWestAngle, endWestAngle, 24);

  const westBaseGeo = makeExtrudedXZ(westShorePoints, 0.16, { thickness: 0.035, size: 0.04, segments: 2 });
  const westBase = new THREE.Mesh(westBaseGeo, snowMat);
  westBase.position.y = iceY - 0.02;
  westBase.receiveShadow = true;
  westBase.castShadow = true;
  group.add(westBase);

  // Elevated grassy/snowy Tannery Park upper terrace (set back gently from beach)
  const westParkPoints = [
    [-4.12, 1.72],
    [-3.45, 1.56],
    [-2.55, 1.38],
    [-1.65, 1.44],
    [-0.95, 1.62],
    [-0.25, 1.52],
    [0.24, 1.05],
    [-0.08, 0.32],
    [-0.48, -0.46],
    [-0.78, -1.38],
    [-1.08, -2.30],
    [-1.36, -3.22],
    [-1.66, -4.16],
  ];
  addArcPoints(westParkPoints, 4.46, Math.atan2(-4.16, -1.66), Math.atan2(1.72, -4.12) - Math.PI * 2, 22);
  const westParkGeo = makeExtrudedXZ(westParkPoints, 0.14, { thickness: 0.04, size: 0.05, segments: 2 });
  const westPark = new THREE.Mesh(westParkGeo, snowMat);
  westPark.position.y = iceY + 0.12;
  westPark.receiveShadow = true;
  westPark.castShadow = true;
  group.add(westPark);

  // Crescent pebble beach strip (distinct frosted sandy-grey tone along cove)
  const crescentBeachPts = [
    [-3.72, 2.02],
    [-3.38, 1.82],
    [-2.82, 1.60],
    [-2.18, 1.58],
    [-1.62, 1.74],
    [-1.22, 2.08],
    [-1.44, 2.26],
    [-1.82, 1.92],
    [-2.35, 1.78],
    [-2.95, 1.80],
    [-3.48, 2.00],
  ];
  const crescentBeach = new THREE.Mesh(
    makeExtrudedXZ(crescentBeachPts, 0.06, { thickness: 0.02, size: 0.02, segments: 1 }),
    beachSnowMat
  );
  crescentBeach.position.y = iceY + 0.01;
  crescentBeach.receiveShadow = true;
  group.add(crescentBeach);

  // -------------------------------------------------------------------------
  // 2. East Landmass: Lakeside Park & Sweeping East Beach
  // -------------------------------------------------------------------------
  const eastShorePoints = [
    [-0.40, -4.51],
    [-0.12, -3.52],
    [0.20, -2.68],
    [0.52, -1.90],
    [0.90, -1.20],
    [1.38, -0.52],
    [1.92, 0.12],
    [2.28, 0.72],
    [2.64, 0.68],
    [3.12, 0.42],
    [3.68, 0.02],
    [4.46, -0.82],
  ];
  const startEastAngle = Math.atan2(-0.82, 4.46); // ~ -0.182
  const endEastAngle = Math.atan2(-4.51, -0.40); // ~ -1.659
  addArcPoints(eastShorePoints, 4.54, startEastAngle, endEastAngle, 20);

  const eastBaseGeo = makeExtrudedXZ(eastShorePoints, 0.16, { thickness: 0.035, size: 0.04, segments: 2 });
  const eastBase = new THREE.Mesh(eastBaseGeo, snowMat);
  eastBase.position.y = iceY - 0.02;
  eastBase.receiveShadow = true;
  eastBase.castShadow = true;
  group.add(eastBase);

  // Elevated Lakeside Park bank behind East Beach
  const eastParkPoints = [
    [-0.42, -4.42],
    [-0.18, -3.52],
    [0.14, -2.68],
    [0.46, -1.92],
    [0.84, -1.24],
    [1.32, -0.56],
    [1.82, 0.06],
    [2.16, 0.56],
    [2.68, 0.34],
    [3.38, -0.22],
    [4.28, -1.10],
  ];
  addArcPoints(eastParkPoints, 4.42, Math.atan2(-1.10, 4.28), Math.atan2(-4.42, -0.42), 18);
  const eastPark = new THREE.Mesh(
    makeExtrudedXZ(eastParkPoints, 0.15, { thickness: 0.04, size: 0.05, segments: 2 }),
    snowMat
  );
  eastPark.position.y = iceY + 0.12;
  eastPark.receiveShadow = true;
  eastPark.castShadow = true;
  group.add(eastPark);

  // East sandy/snow pebble beach strip
  const eastBeachPts = [
    [2.54, 0.70],
    [3.08, 0.44],
    [3.68, 0.02],
    [4.42, -0.80],
    [4.22, -1.06],
    [3.42, -0.26],
    [2.72, 0.28],
    [2.38, 0.52],
  ];
  const eastBeach = new THREE.Mesh(
    makeExtrudedXZ(eastBeachPts, 0.05, { thickness: 0.02, size: 0.02, segments: 1 }),
    beachSnowMat
  );
  eastBeach.position.y = iceY + 0.01;
  eastBeach.receiveShadow = true;
  group.add(eastBeach);

  // -------------------------------------------------------------------------
  // 3. Tannery Park Snowy Knoll
  // -------------------------------------------------------------------------
  const knoll = new THREE.Mesh(new THREE.SphereGeometry(0.75, 24, 16), snowMat);
  knoll.scale.set(1.2, 0.28, 0.95);
  knoll.position.set(-0.78, iceY + 0.28, 0.92);
  knoll.receiveShadow = true;
  knoll.castShadow = true;
  group.add(knoll);

  // -------------------------------------------------------------------------
  // 4. Concrete East Pier & West Pier + Turnaround Apron
  // -------------------------------------------------------------------------
  // East Pier: long straight concrete pier extending SSW into frozen Lake Ontario
  const eastPierMain = createOrientedBox(0.34, 0.18, 2.94, 2.25, 0.70, 1.88, 3.58, iceY - 0.01, concreteMat);
  group.add(eastPierMain);

  // Snow ribbon along East Pier edges
  const eastPierSnow = createOrientedBox(0.24, 0.03, 2.86, 2.25, 0.72, 1.88, 3.55, iceY + 0.165, snowMat);
  group.add(eastPierSnow);

  // Widened octagonal/chamfered East Pierhead platform at lighthouse tip
  const eastPierhead = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.2, 0.54), concreteMat);
  eastPierhead.position.set(1.88, iceY + 0.09, 3.56);
  eastPierhead.rotation.y = -0.14;
  eastPierhead.castShadow = true;
  eastPierhead.receiveShadow = true;
  group.add(eastPierhead);

  // West Pier: shorter straight concrete pier guarding west side of channel
  const westPierMain = createOrientedBox(0.30, 0.18, 2.12, 0.50, 1.12, 0.92, 3.18, iceY - 0.01, concreteMat);
  group.add(westPierMain);

  const westPierSnow = createOrientedBox(0.21, 0.03, 2.02, 0.51, 1.16, 0.91, 3.14, iceY + 0.165, snowMat);
  group.add(westPierSnow);

  // West Pier turnaround plaza & snow-cleared parking apron
  const apron = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.50, 0.08, 24), darkConcreteMat);
  apron.scale.set(0.9, 1, 1.35);
  apron.position.set(0.18, iceY + 0.22, 1.65);
  apron.rotation.y = -0.2;
  apron.receiveShadow = true;
  group.add(apron);

  // -------------------------------------------------------------------------
  // 5. Armour-Stone Riprap Breakwater, West Groyne & Inner Jetty (Instanced)
  // -------------------------------------------------------------------------
  const boulderGeo = new THREE.DodecahedronGeometry(0.11, 0);
  const boulderPositions = [];
  const rng = createDeterministicRng(4411);

  // Curving southern breakwater wall (-1.62, 1.82 -> -1.45, 2.38 -> -0.65, 2.55 -> +0.54, 2.34)
  const breakwaterSpine = [
    [-1.56, 1.88],
    [-1.44, 2.26],
    [-1.12, 2.46],
    [-0.65, 2.55],
    [-0.12, 2.53],
    [0.36, 2.42],
    [0.58, 2.34],
  ];
  for (let i = 0; i < breakwaterSpine.length - 1; i++) {
    const [ax, az] = breakwaterSpine[i];
    const [bx, bz] = breakwaterSpine[i + 1];
    const steps = 6;
    for (let s = 0; s < steps; s++) {
      const t = s / steps;
      const cx = ax + (bx - ax) * t;
      const cz = az + (bz - az) * t;
      for (let row = 0; row < 2; row++) {
        boulderPositions.push({
          x: cx + (rng() - 0.5) * 0.14,
          y: iceY + 0.04 + row * 0.05,
          z: cz + (rng() - 0.5) * 0.16 + row * 0.04,
          sx: 0.75 + rng() * 0.65,
          sy: 0.55 + rng() * 0.4,
          sz: 0.75 + rng() * 0.65,
        });
      }
    }
  }

  // Small western rounded groyne at (-3.55, 2.05)
  for (let a = 0; a < 10; a++) {
    const ang = (a / 10) * Math.PI * 2;
    boulderPositions.push({
      x: -3.55 + Math.cos(ang) * (0.14 + rng() * 0.05),
      y: iceY + 0.04,
      z: 2.04 + Math.sin(ang) * (0.14 + rng() * 0.05),
      sx: 0.7 + rng() * 0.4,
      sy: 0.5 + rng() * 0.35,
      sz: 0.7 + rng() * 0.4,
    });
  }

  // Small inner harbour rock jetty jutting east from West Pier (+0.82, 1.55 -> +1.24, 1.52)
  for (let j = 0; j < 9; j++) {
    const t = j / 8;
    boulderPositions.push({
      x: 0.72 + t * 0.54 + (rng() - 0.5) * 0.06,
      y: iceY + 0.04 + (rng() > 0.5 ? 0.03 : 0),
      z: 1.56 - t * 0.04 + (rng() - 0.5) * 0.12,
      sx: 0.7 + rng() * 0.5,
      sy: 0.55 + rng() * 0.35,
      sz: 0.7 + rng() * 0.5,
    });
  }

  // Riprap rocks along East Pier base cove (+2.38, 0.78 -> +2.78, 0.58)
  for (let k = 0; k < 10; k++) {
    const t = k / 9;
    boulderPositions.push({
      x: 2.36 + t * 0.48 + (rng() - 0.5) * 0.08,
      y: iceY + 0.04,
      z: 0.80 - t * 0.24 + (rng() - 0.5) * 0.08,
      sx: 0.65 + rng() * 0.5,
      sy: 0.48 + rng() * 0.32,
      sz: 0.65 + rng() * 0.5,
    });
  }

  const boulderMesh = new THREE.InstancedMesh(boulderGeo, graniteMat, boulderPositions.length);
  boulderMesh.castShadow = true;
  boulderMesh.receiveShadow = true;
  const dummy = new THREE.Object3D();
  boulderPositions.forEach((b, idx) => {
    dummy.position.set(b.x, b.y, b.z);
    dummy.rotation.set(rng() * Math.PI, rng() * Math.PI, rng() * Math.PI);
    dummy.scale.set(b.sx, b.sy, b.sz);
    dummy.updateMatrix();
    boulderMesh.setMatrixAt(idx, dummy.matrix);
  });
  boulderMesh.instanceMatrix.needsUpdate = true;
  group.add(boulderMesh);

  // -------------------------------------------------------------------------
  // 6. Low Lakeshore Waterfront Bridge across Sixteen Mile Creek (z ≈ -3.05)
  // -------------------------------------------------------------------------
  const bridgeStart = [-1.42, -3.12];
  const bridgeEnd = [0.18, -2.96];
  const bridgeGroup = new THREE.Group();
  const bridgeDeck = createOrientedBox(
    0.36,
    0.1,
    1.72,
    bridgeStart[0],
    bridgeStart[1],
    bridgeEnd[0],
    bridgeEnd[1],
    iceY + 0.28,
    concreteMat
  );
  bridgeGroup.add(bridgeDeck);

  // Subtle low bridge parapets
  const bDx = bridgeEnd[0] - bridgeStart[0];
  const bDz = bridgeEnd[1] - bridgeStart[1];
  const bLen = Math.hypot(bDx, bDz);
  const bNx = -bDz / bLen;
  const bNz = bDx / bLen;
  for (const side of [-0.15, 0.15]) {
    bridgeGroup.add(
      createOrientedBox(
        0.035,
        0.075,
        1.72,
        bridgeStart[0] + bNx * side,
        bridgeStart[1] + bNz * side,
        bridgeEnd[0] + bNx * side,
        bridgeEnd[1] + bNz * side,
        iceY + 0.37,
        concreteMat
      )
    );
  }

  // Stone bridge abutments & two low river piers
  for (const t of [0.12, 0.38, 0.62, 0.88]) {
    const px = bridgeStart[0] + (bridgeEnd[0] - bridgeStart[0]) * t;
    const pz = bridgeStart[1] + (bridgeEnd[1] - bridgeStart[1]) * t;
    const pier = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.34, 0.26), darkConcreteMat);
    pier.position.set(px, iceY + 0.14, pz);
    pier.castShadow = true;
    bridgeGroup.add(pier);
  }
  group.add(bridgeGroup);

  return {
    group,
    anchors: {
      eastPierStart: [2.25, 0.72],
      eastPierEnd: [1.88, 3.52],
      westPierStart: [0.52, 1.14],
      westPierEnd: [0.90, 3.12],
      crescentPath: [
        [-3.45, 1.88],
        [-2.75, 1.68],
        [-2.05, 1.66],
        [-1.35, 1.90],
        [-0.75, 2.38],
        [-0.08, 2.40],
        [0.48, 2.26],
      ],
      bridgeStart,
      bridgeEnd,
      bridgeY: iceY + 0.42,
    },
  };
}

function buildOakvilleLighthouse() {
  const group = new THREE.Group();
  const iceY = GLOBE_CONFIG.iceY;
  const deckY = iceY + 0.19;
  group.position.set(1.88, deckY, 3.56);

  const whitePaint = new THREE.MeshStandardMaterial({
    color: 0xf6f8fb,
    roughness: 0.45,
    metalness: 0.05,
  });
  const redRoofMat = new THREE.MeshStandardMaterial({
    color: 0xd92638,
    roughness: 0.35,
    metalness: 0.15,
  });
  const darkIronMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    roughness: 0.55,
    metalness: 0.55,
  });
  const lanternGlowMat = new THREE.MeshStandardMaterial({
    color: 0xfff3c4,
    emissive: 0xffcf70,
    emissiveIntensity: 2.2,
    roughness: 0.2,
  });

  // Concrete plinth
  const plinth = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.08, 0.32), new THREE.MeshStandardMaterial({ color: 0xb8c2cc, roughness: 0.75 }));
  plinth.position.y = 0.04;
  plinth.castShadow = true;
  group.add(plinth);

  // Iconic tapered square white tower
  const tower = new THREE.Mesh(new THREE.CylinderGeometry(0.115, 0.17, 0.56, 4), whitePaint);
  tower.rotation.y = Math.PI / 4;
  tower.position.y = 0.36;
  tower.castShadow = true;
  tower.receiveShadow = true;
  group.add(tower);

  // Red doorframe & dark door facing pier
  const door = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.14, 0.04), redRoofMat);
  door.position.set(0.02, 0.16, -0.11);
  group.add(door);

  // Gallery platform & iron railing
  const gallery = new THREE.Mesh(new THREE.CylinderGeometry(0.155, 0.14, 0.035, 8), whitePaint);
  gallery.position.y = 0.65;
  gallery.castShadow = true;
  group.add(gallery);

  const rail = new THREE.Mesh(new THREE.TorusGeometry(0.145, 0.008, 8, 16), darkIronMat);
  rail.rotation.x = Math.PI / 2;
  rail.position.y = 0.70;
  group.add(rail);

  // Glowing glass lantern room
  const lantern = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, 0.15, 8), lanternGlowMat);
  lantern.position.y = 0.74;
  group.add(lantern);

  // Bright red dome roof & finial
  const dome = new THREE.Mesh(new THREE.ConeGeometry(0.115, 0.13, 8), redRoofMat);
  dome.position.y = 0.87;
  dome.castShadow = true;
  group.add(dome);

  const finial = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.012, 0.08, 6), darkIronMat);
  finial.position.y = 0.96;
  group.add(finial);

  return group;
}

function buildSmallWaterfrontBuildings(snowTex) {
  const group = new THREE.Group();
  const iceY = GLOBE_CONFIG.iceY;

  const whiteClapboard = new THREE.MeshStandardMaterial({ color: 0xedf2f7, roughness: 0.75 });
  const timberSiding = new THREE.MeshStandardMaterial({ color: 0x6c7a89, roughness: 0.8 });
  const slateRoof = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.78 });
  const snowRoofMat = new THREE.MeshStandardMaterial({ map: snowTex, color: 0xf4f8fd, roughness: 0.82 });
  const warmWinMat = new THREE.MeshStandardMaterial({
    color: 0xffdf8e,
    emissive: 0xffb74d,
    emissiveIntensity: 1.85,
    roughness: 0.25,
  });

  const chimneyMat = new THREE.MeshStandardMaterial({ color: 0x7c2d12, roughness: 0.85 });

  const makeCottage = ({ x, z, rotY, w, h, d, wallMat, baseY = iceY + 0.23 }) => {
    const cottage = new THREE.Group();
    cottage.position.set(x, baseY, z);
    cottage.rotation.y = rotY;

    const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), wallMat);
    body.position.y = h * 0.5;
    body.castShadow = true;
    body.receiveShadow = true;
    cottage.add(body);

    // Pitched roof prism (4-sided cone rotated 45 deg, scaled cleanly)
    const roofH = h * 0.68;
    const roof = new THREE.Mesh(new THREE.ConeGeometry(Math.hypot(w, d) * 0.58, roofH, 4), slateRoof);
    roof.rotation.y = Math.PI / 4;
    roof.scale.set(w / d, 1, 1);
    roof.position.y = h + roofH * 0.48;
    roof.castShadow = true;
    cottage.add(roof);

    // Snow cap on roof
    const snowCap = new THREE.Mesh(new THREE.ConeGeometry(Math.hypot(w, d) * 0.54, roofH * 0.85, 4), snowRoofMat);
    snowCap.rotation.y = Math.PI / 4;
    snowCap.scale.set(w / d, 1, 1);
    snowCap.position.y = h + roofH * 0.53;
    cottage.add(snowCap);

    // Small brick chimney
    const chimney = new THREE.Mesh(new THREE.BoxGeometry(w * 0.14, roofH * 0.65, d * 0.16), chimneyMat);
    chimney.position.set(w * 0.22, h + roofH * 0.65, -d * 0.12);
    chimney.castShadow = true;
    cottage.add(chimney);

    // Warm glowing front, back & side windows
    const winFront = new THREE.Mesh(new THREE.PlaneGeometry(w * 0.22, h * 0.34), warmWinMat);
    winFront.position.set(-w * 0.22, h * 0.52, d * 0.5 + 0.004);
    cottage.add(winFront);

    const winFront2 = new THREE.Mesh(new THREE.PlaneGeometry(w * 0.22, h * 0.34), warmWinMat);
    winFront2.position.set(w * 0.22, h * 0.52, d * 0.5 + 0.004);
    cottage.add(winFront2);

    const winBack = winFront.clone();
    winBack.position.set(0, h * 0.52, -d * 0.5 - 0.004);
    winBack.rotation.y = Math.PI;
    cottage.add(winBack);

    const winLeft = new THREE.Mesh(new THREE.PlaneGeometry(d * 0.28, h * 0.34), warmWinMat);
    winLeft.position.set(-w * 0.5 - 0.004, h * 0.52, 0);
    winLeft.rotation.y = -Math.PI / 2;
    cottage.add(winLeft);

    const winRight = winLeft.clone();
    winRight.position.set(w * 0.5 + 0.004, h * 0.52, 0);
    winRight.rotation.y = Math.PI / 2;
    cottage.add(winRight);

    group.add(cottage);

    const cosR = Math.cos(rotY);
    const sinR = Math.sin(rotY);
    const toWorldEave = (lx, lz) => [
      x + lx * cosR + lz * sinR,
      baseY + h,
      z - lx * sinR + lz * cosR,
    ];

    return {
      eaves: [
        toWorldEave(-w * 0.48, d * 0.48),
        toWorldEave(0, d * 0.48),
        toWorldEave(w * 0.48, d * 0.48),
        toWorldEave(w * 0.48, -d * 0.48),
        toWorldEave(-w * 0.48, -d * 0.48),
      ],
    };
  };

  // 1. Historic Pierhead Cottage (1.5-story tiny white house near East Pier base)
  const pierCottage = makeCottage({
    x: 2.24,
    z: 0.16,
    rotY: -0.35,
    w: 0.34,
    h: 0.24,
    d: 0.28,
    wallMat: whiteClapboard,
  });

  // 2. Tiny 1-story West Marina Boathouse
  const westBoathouse = makeCottage({
    x: -0.68,
    z: -0.78,
    rotY: 0.42,
    w: 0.38,
    h: 0.19,
    d: 0.24,
    wallMat: timberSiding,
  });

  // 3. Tiny 1-story East Bank Boathouse
  const eastBoathouse = makeCottage({
    x: 0.86,
    z: -1.58,
    rotY: -0.45,
    w: 0.34,
    h: 0.18,
    d: 0.22,
    wallMat: whiteClapboard,
  });

  // 4. Cozy waterfront cottage seated on the gray flat rock plaza
  const apronCottage = makeCottage({
    x: 0.18,
    z: 1.65,
    baseY: iceY + 0.258,
    rotY: -0.2,
    w: 0.42,
    h: 0.25,
    d: 0.3,
    wallMat: whiteClapboard,
  });

  return {
    group,
    eavePoints: [
      ...pierCottage.eaves,
      ...westBoathouse.eaves,
      ...eastBoathouse.eaves,
      ...apronCottage.eaves,
    ],
  };
}

function buildMarinaDocksAndBoats(snowTex) {
  const group = new THREE.Group();
  const iceY = GLOBE_CONFIG.iceY;

  const dockWoodMat = new THREE.MeshStandardMaterial({ color: 0x8b6c52, roughness: 0.82 });
  const dockSnowMat = new THREE.MeshStandardMaterial({ map: snowTex, color: 0xedf4fb, roughness: 0.85 });
  const pilingMat = new THREE.MeshStandardMaterial({ color: 0x473628, roughness: 0.9 });

  // Main floating dock spine running NNW along the west side of the marina basin
  const dockStart = [0.46, 0.72];
  const dockEnd = [-0.82, -2.28];
  const mainDock = createOrientedBox(0.14, 0.045, 3.26, dockStart[0], dockStart[1], dockEnd[0], dockEnd[1], iceY + 0.01, dockWoodMat);
  group.add(mainDock);

  const mainDockSnow = createOrientedBox(0.10, 0.016, 3.18, dockStart[0], dockStart[1], dockEnd[0], dockEnd[1], iceY + 0.055, dockSnowMat);
  group.add(mainDockSnow);

  // Short finger piers & wooden pilings along the dock spine
  const fingerCount = 11;
  const dockDx = dockEnd[0] - dockStart[0];
  const dockDz = dockEnd[1] - dockStart[1];
  const dockLen = Math.hypot(dockDx, dockDz);
  // Perpendicular vector pointing ENE into the calm basin: (+dz, -dx) -> flip sign!
  // Let's check: dock goes from (+0.46, +0.72) to (-0.82, -2.28) => dx = -1.28, dz = -3.00.
  // (-dz, +dx) = (+3.00, -1.28), normalized points +X (east) and -Z (north)!
  const perpX = -dockDz / dockLen;
  const perpZ = dockDx / dockLen;

  const dockLightPositions = [];
  for (let i = 0; i < fingerCount; i++) {
    const t = 0.06 + (i / (fingerCount - 1)) * 0.88;
    const bx = dockStart[0] + dockDx * t;
    const bz = dockStart[1] + dockDz * t;

    const fingerEndX = bx + perpX * 0.34;
    const fingerEndZ = bz + perpZ * 0.34;

    const finger = createOrientedBox(0.065, 0.036, 0.34, bx, bz, fingerEndX, fingerEndZ, iceY + 0.01, dockWoodMat);
    group.add(finger);

    // Piling post
    const piling = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.025, 0.16, 8), pilingMat);
    piling.position.set(bx - perpX * 0.06, iceY + 0.08, bz - perpZ * 0.06);
    piling.castShadow = true;
    group.add(piling);

    dockLightPositions.push([bx - perpX * 0.06, iceY + 0.17, bz - perpZ * 0.06]);
  }

  // -------------------------------------------------------------------------
  // Strictly 6 Sparsely Placed Winter Boats Frozen Cleanly in Harbour Ice
  // -------------------------------------------------------------------------
  const hullWhite = new THREE.MeshStandardMaterial({ color: 0xf4f7fb, roughness: 0.38, metalness: 0.08 });
  const tarpBlue = new THREE.MeshStandardMaterial({ color: 0x3b638b, roughness: 0.72 });
  const mastAlum = new THREE.MeshStandardMaterial({ color: 0xd1dae3, roughness: 0.35, metalness: 0.75 });
  const accentMaterials = [
    new THREE.MeshStandardMaterial({ color: 0x1e3a5f, roughness: 0.45 }),
    new THREE.MeshStandardMaterial({ color: 0x8c2334, roughness: 0.45 }),
    new THREE.MeshStandardMaterial({ color: 0x205744, roughness: 0.45 }),
    new THREE.MeshStandardMaterial({ color: 0x3f546b, roughness: 0.45 }),
  ];

  const riggedLightAnchors = [];

  const createSailboat = ({ x, z, yaw, scale = 1.0, stripeMat, addFestiveRigging = false }) => {
    const boat = new THREE.Group();
    boat.position.set(x, iceY + 0.02, z);
    boat.rotation.y = yaw;
    boat.scale.setScalar(scale);

    // Tapered hull profile extruded/lathed cleanly
    const hullShape = new THREE.Shape();
    hullShape.moveTo(0, 0.24);
    hullShape.quadraticCurveTo(0.082, 0.08, 0.072, -0.18);
    hullShape.lineTo(0.048, -0.23);
    hullShape.lineTo(-0.048, -0.23);
    hullShape.lineTo(-0.072, -0.18);
    hullShape.quadraticCurveTo(-0.082, 0.08, 0, 0.24);

    const hullGeo = new THREE.ExtrudeGeometry(hullShape, {
      depth: 0.07,
      bevelEnabled: true,
      bevelThickness: 0.015,
      bevelSize: 0.01,
      bevelSegments: 2,
    });
    hullGeo.rotateX(-Math.PI / 2);
    const hull = new THREE.Mesh(hullGeo, hullWhite);
    hull.castShadow = true;
    hull.receiveShadow = true;
    boat.add(hull);

    // Winterized snow-covered canvas tarp/cabin
    const cabin = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.045, 0.24), tarpBlue);
    cabin.position.set(0, 0.095, -0.02);
    cabin.castShadow = true;
    boat.add(cabin);

    const snowDeck = new THREE.Mesh(new THREE.BoxGeometry(0.078, 0.014, 0.23), dockSnowMat);
    snowDeck.position.set(0, 0.12, -0.02);
    boat.add(snowDeck);

    // Sheer trim band
    const trim = new THREE.Mesh(new THREE.BoxGeometry(0.135, 0.018, 0.30), stripeMat);
    trim.position.set(0, 0.065, -0.02);
    boat.add(trim);

    // Slim bare winter mast + boom
    const mastH = 0.54;
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.011, mastH, 8), mastAlum);
    mast.position.set(0, 0.08 + mastH * 0.5, 0.02);
    mast.castShadow = true;
    boat.add(mast);

    const boom = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.007, 0.22, 6), mastAlum);
    boom.rotation.x = Math.PI / 2;
    boom.position.set(0, 0.19, -0.09);
    boat.add(boom);

    if (addFestiveRigging) {
      boat.updateMatrixWorld(true);
      const localPoints = [
        new THREE.Vector3(0, 0.10, 0.23), // bow
        new THREE.Vector3(0, 0.28, 0.14),
        new THREE.Vector3(0, 0.45, 0.07),
        new THREE.Vector3(0, 0.61, 0.02), // masthead
        new THREE.Vector3(0, 0.44, -0.09),
        new THREE.Vector3(0, 0.27, -0.16),
        new THREE.Vector3(0, 0.11, -0.22), // stern
      ];
      for (const lp of localPoints) {
        const wp = lp.clone().applyMatrix4(boat.matrixWorld);
        riggedLightAnchors.push([wp.x, wp.y, wp.z]);
      }
    }

    group.add(boat);
  };

  const createCruiser = ({ x, z, yaw, scale = 1.0, stripeMat }) => {
    const boat = new THREE.Group();
    boat.position.set(x, iceY + 0.02, z);
    boat.rotation.y = yaw;
    boat.scale.setScalar(scale);

    const hull = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.075, 0.34), hullWhite);
    hull.position.y = 0.038;
    hull.castShadow = true;
    boat.add(hull);

    const bow = new THREE.Mesh(new THREE.ConeGeometry(0.095, 0.14, 4), hullWhite);
    bow.rotation.y = Math.PI / 4;
    bow.rotation.x = Math.PI / 2;
    bow.scale.set(1, 1, 0.55);
    bow.position.set(0, 0.038, 0.22);
    boat.add(bow);

    const cabin = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.065, 0.18), stripeMat);
    cabin.position.set(0, 0.095, 0.02);
    cabin.castShadow = true;
    boat.add(cabin);

    const roofSnow = new THREE.Mesh(new THREE.BoxGeometry(0.105, 0.014, 0.175), dockSnowMat);
    roofSnow.position.set(0, 0.132, 0.02);
    boat.add(roofSnow);

    group.add(boat);
  };

  // Sparse 6 boats placed cleanly along the basin east of the main dock
  createSailboat({ x: 0.65, z: 0.54, yaw: 1.15, scale: 1.22, stripeMat: accentMaterials[0], addFestiveRigging: true });
  createSailboat({ x: 0.37, z: -0.06, yaw: 1.16, scale: 1.14, stripeMat: accentMaterials[1], addFestiveRigging: false });
  createCruiser({ x: 0.05, z: -0.66, yaw: 1.14, scale: 1.16, stripeMat: accentMaterials[0] });
  createSailboat({ x: -0.23, z: -1.18, yaw: 1.18, scale: 1.20, stripeMat: accentMaterials[2], addFestiveRigging: true });
  createCruiser({ x: -0.49, z: -1.72, yaw: 1.15, scale: 1.12, stripeMat: accentMaterials[3] });
  createSailboat({ x: -0.71, z: -2.22, yaw: 1.16, scale: 1.14, stripeMat: accentMaterials[0], addFestiveRigging: false });

  return {
    group,
    dockLightPositions,
    riggedLightAnchors,
  };
}

function buildWinterTreesAndProps(snowTex) {
  const group = new THREE.Group();
  const iceY = GLOBE_CONFIG.iceY;
  const rng = createDeterministicRng(8842);

  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x3e2a1e, roughness: 0.92 });
  const pineMat = new THREE.MeshStandardMaterial({ color: 0x16422c, roughness: 0.85 });
  const snowCapMat = new THREE.MeshStandardMaterial({ map: snowTex, color: 0xf1f7fe, roughness: 0.84 });
  const bareBranchMat = new THREE.MeshStandardMaterial({ color: 0x5c4f46, roughness: 0.9 });
  const starGoldMat = new THREE.MeshStandardMaterial({
    color: 0xffd55a,
    emissive: 0xffaa1d,
    emissiveIntensity: 1.5,
    roughness: 0.2,
    metalness: 0.6,
  });

  const makeConifer = (x, z, baseY, scale, isHeroChristmasTree = false) => {
    const safeMaxY = maxHeightInsideGlobe(x, z, 0.25);
    const treeH = 0.72 * scale;
    if (safeMaxY <= baseY + treeH + 0.1) return null;

    const tree = new THREE.Group();
    tree.position.set(x, baseY, z);

    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.024 * scale, 0.036 * scale, 0.16 * scale, 7), trunkMat);
    trunk.position.y = 0.08 * scale;
    trunk.castShadow = true;
    tree.add(trunk);

    const tiers = [
      { r: 0.21 * scale, h: 0.28 * scale, y: 0.24 * scale },
      { r: 0.16 * scale, h: 0.25 * scale, y: 0.42 * scale },
      { r: 0.11 * scale, h: 0.22 * scale, y: 0.58 * scale },
    ];

    for (const tier of tiers) {
      const cone = new THREE.Mesh(new THREE.ConeGeometry(tier.r, tier.h, 8), pineMat);
      cone.position.y = tier.y;
      cone.castShadow = true;
      cone.receiveShadow = true;
      tree.add(cone);

      const snowCone = new THREE.Mesh(new THREE.ConeGeometry(tier.r * 0.92, tier.h * 0.48, 8), snowCapMat);
      snowCone.position.y = tier.y + tier.h * 0.26;
      tree.add(snowCone);
    }

    if (isHeroChristmasTree) {
      const star = new THREE.Mesh(new THREE.OctahedronGeometry(0.045 * scale, 0), starGoldMat);
      star.position.y = 0.72 * scale;
      tree.add(star);
    }

    group.add(tree);
    return { x, y: baseY, z, scale };
  };

  const makeFrostedDeciduous = (x, z, baseY, scale) => {
    const safeMaxY = maxHeightInsideGlobe(x, z, 0.25);
    if (safeMaxY <= baseY + 0.65 * scale) return;

    const tree = new THREE.Group();
    tree.position.set(x, baseY, z);

    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.018 * scale, 0.03 * scale, 0.22 * scale, 6), bareBranchMat);
    trunk.position.y = 0.11 * scale;
    trunk.castShadow = true;
    tree.add(trunk);

    const crown = new THREE.Mesh(new THREE.IcosahedronGeometry(0.16 * scale, 1), snowCapMat);
    crown.scale.set(1.1, 0.85, 1.1);
    crown.position.y = 0.30 * scale;
    crown.castShadow = true;
    tree.add(crown);

    group.add(tree);
  };

  // 7 prominent shoreline Christmas trees decorated with colorful lights + gold stars
  const heroLocations = [
    [-2.55, 1.25, iceY + 0.28, 1.15],
    [-1.42, 1.28, iceY + 0.28, 1.10],
    [-0.18, 0.85, iceY + 0.28, 1.18],
    [-0.58, -0.35, iceY + 0.28, 1.06],
    [1.82, 0.38, iceY + 0.28, 1.12],
    [2.85, -0.15, iceY + 0.28, 1.14],
    [1.18, -1.05, iceY + 0.28, 1.08],
  ];

  const christmasTreeAnchors = [];
  for (const [x, z, by, sc] of heroLocations) {
    const res = makeConifer(x, z, by, sc, true);
    if (res) christmasTreeAnchors.push(res);
  }

  // Snow-capped conifer atop Tannery Park knoll (replacing former obelisk)
  makeConifer(-0.74, 0.94, iceY + 0.45, 1.18, false);

  // Parkland conifers across Tannery Park (West) & Lakeside Park (East)
  const westParkCoords = [
    [-3.75, 1.18], [-3.45, 0.55], [-3.82, -0.25], [-3.25, -0.75], [-2.85, -1.55],
    [-3.55, -1.85], [-2.55, -2.45], [-3.10, -2.85], [-2.10, -3.15], [-2.50, -3.55],
    [-1.78, -3.75], [-1.95, 0.65], [-2.95, 0.20], [-2.35, -0.35], [-1.62, -0.18],
    [-1.45, -1.05], [-1.85, -1.75], [-1.35, -2.25], [-1.72, -2.75], [-1.18, 0.42],
    [-3.18, 1.18], [-2.12, 1.05], [-1.12, -1.58], [-2.68, -0.88], [-3.98, 0.48],
  ];

  const eastParkCoords = [
    [2.65, -0.68], [3.35, -0.72], [3.88, -1.25], [3.15, -1.45], [2.42, -1.35],
    [1.88, -1.12], [1.55, -1.75], [2.25, -2.18], [2.95, -2.35], [3.55, -2.05],
    [2.65, -2.95], [1.95, -2.92], [1.18, -2.35], [0.78, -2.85], [1.35, -3.45],
    [2.05, -3.68], [0.42, -3.55], [0.85, -4.02], [0.05, -4.08], [3.22, -0.22],
  ];

  for (const [cx, cz] of [...westParkCoords, ...eastParkCoords]) {
    if (!isInsideDiorama(cx, cz, 0.35)) continue;
    const sc = 0.72 + rng() * 0.42;
    if (rng() > 0.24) {
      makeConifer(cx, cz, iceY + 0.27, sc, false);
    } else {
      makeFrostedDeciduous(cx, cz, iceY + 0.27, sc);
    }
  }

  // Waterfront promenade benches along Crescent Beach path
  const benchMat = new THREE.MeshStandardMaterial({ color: 0x5d4037, roughness: 0.85 });
  const benchSpots = [
    [-2.75, 1.56, 0.12],
    [-2.05, 1.54, -0.08],
    [-1.35, 1.72, -0.45],
  ];
  for (const [bx, bz, rot] of benchSpots) {
    const bench = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.05, 0.06), benchMat);
    bench.position.set(bx, iceY + 0.29, bz);
    bench.rotation.y = rot;
    bench.castShadow = true;
    group.add(bench);
  }

  return { group, christmasTreeAnchors };
}

function buildWaterfrontChristmasLights(anchors) {
  const group = new THREE.Group();
  const bulbs = [];
  const postMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.6, metalness: 0.5 });
  const wireMat = new THREE.LineBasicMaterial({ color: 0x263445, transparent: true, opacity: 0.75 });
  const rng = createDeterministicRng(1225);

  const pushBulb = (x, y, z, colorOffset = bulbs.length) => {
    bulbs.push({
      x,
      y,
      z,
      phase: rng() * Math.PI * 2,
      colorIndex: colorOffset % FESTIVE_PALETTE.length,
    });
  };

  // Helper: strung catenary festoon between lamp posts along a path
  const addFestoonPath = (pts, postHeight, bulbsPerSpan, addPosts = true) => {
    for (let i = 0; i < pts.length; i++) {
      const [px, py, pz] = pts[i];
      if (addPosts) {
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.016, postHeight, 6), postMat);
        post.position.set(px, py + postHeight * 0.5, pz);
        group.add(post);
      }

      if (i < pts.length - 1) {
        const [nx, ny, nz] = pts[i + 1];
        const curvePts = [];
        const wireSegs = 10;
        for (let s = 0; s <= wireSegs; s++) {
          const t = s / wireSegs;
          const sag = Math.sin(t * Math.PI) * 0.065;
          curvePts.push(
            new THREE.Vector3(
              px + (nx - px) * t,
              py + postHeight + (ny - py) * t - sag,
              pz + (nz - pz) * t
            )
          );
        }
        const wireGeo = new THREE.BufferGeometry().setFromPoints(curvePts);
        group.add(new THREE.Line(wireGeo, wireMat));

        for (let b = 0; b < bulbsPerSpan; b++) {
          const t = (b + 0.5) / bulbsPerSpan;
          const sag = Math.sin(t * Math.PI) * 0.065;
          pushBulb(
            px + (nx - px) * t,
            py + postHeight + (ny - py) * t - sag - 0.012,
            pz + (nz - pz) * t,
            bulbs.length
          );
        }
      }
    }
  };

  const iceY = GLOBE_CONFIG.iceY;
  const pierDeckY = iceY + 0.19;

  // 1. East Pier lampposts & festoon string lights all the way to the lighthouse
  const eastPierPosts = [];
  for (let i = 0; i <= 7; i++) {
    const t = i / 7;
    eastPierPosts.push([
      anchors.eastPierStart[0] + (anchors.eastPierEnd[0] - anchors.eastPierStart[0]) * t,
      pierDeckY,
      anchors.eastPierStart[1] + (anchors.eastPierEnd[1] - anchors.eastPierStart[1]) * t,
    ]);
  }
  addFestoonPath(eastPierPosts, 0.25, 5, true);

  // 2. West Pier lampposts & festoon string lights
  const westPierPosts = [];
  for (let i = 0; i <= 5; i++) {
    const t = i / 5;
    westPierPosts.push([
      anchors.westPierStart[0] + (anchors.westPierEnd[0] - anchors.westPierStart[0]) * t,
      pierDeckY,
      anchors.westPierStart[1] + (anchors.westPierEnd[1] - anchors.westPierStart[1]) * t,
    ]);
  }
  addFestoonPath(westPierPosts, 0.24, 5, true);

  // 3. Crescent Beach & Breakwater boardwalk garland lights
  const crescentPts = anchors.crescentPath.map(([cx, cz]) => [cx, iceY + 0.16, cz]);
  addFestoonPath(crescentPts, 0.22, 6, true);

  // 4. Oakville Pierhead Lighthouse festive wrap around gallery railing + warm lantern beacon
  const lhX = 1.88;
  const lhZ = 3.56;
  const lhY = pierDeckY + 0.69;
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    pushBulb(lhX + Math.cos(a) * 0.155, lhY, lhZ + Math.sin(a) * 0.155, i);
  }
  pushBulb(lhX, pierDeckY + 0.74, lhZ, 2); // Gold-warm glowing lantern room beacon

  // 5. Marina main dock piling string lights
  const dockPts = anchors.dockLightPositions.map(([dx, dy, dz]) => [dx, dy - 0.12, dz]);
  addFestoonPath(dockPts, 0.14, 3, false);

  // 6. Winterized Sailboat rigging festive lights (on 2 hero sailboats)
  for (const [rx, ry, rz] of anchors.riggedLightAnchors) {
    pushBulb(rx, ry, rz, bulbs.length);
  }

  // 7. 7 Waterfront Christmas Trees wrapped spirally in glowing ornaments
  for (const tree of anchors.christmasTreeAnchors) {
    const wraps = 10;
    for (let i = 0; i < wraps; i++) {
      const t = i / (wraps - 1);
      const h = (0.16 + t * 0.48) * tree.scale;
      const rad = (0.20 * (1 - t * 0.72)) * tree.scale;
      const ang = t * Math.PI * 4.5;
      pushBulb(tree.x + Math.cos(ang) * rad, tree.y + h, tree.z + Math.sin(ang) * rad, i);
    }
  }

  // 8. Tiny cottage/boathouse eaves & low creek bridge parapet lights
  for (const [ex, ey, ez] of anchors.eavePoints) {
    pushBulb(ex, ey, ez, bulbs.length);
  }
  for (let i = 0; i < 10; i++) {
    const t = i / 9;
    pushBulb(
      anchors.bridgeStart[0] + (anchors.bridgeEnd[0] - anchors.bridgeStart[0]) * t,
      anchors.bridgeY,
      anchors.bridgeStart[1] + (anchors.bridgeEnd[1] - anchors.bridgeStart[1]) * t,
      i
    );
  }

  const totalBulbs = bulbs.length;

  // Instanced physical bulbs (initialized with setColorAt so instanceColor buffer exists)
  const bulbGeo = new THREE.SphereGeometry(0.035, 10, 8);
  const bulbMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const bulbMesh = new THREE.InstancedMesh(bulbGeo, bulbMat, totalBulbs);
  const dummy = new THREE.Object3D();
  const initColor = new THREE.Color(0xffffff);

  const haloPositions = new Float32Array(totalBulbs * 3);
  const haloColors = new Float32Array(totalBulbs * 3);
  const haloSizes = new Float32Array(totalBulbs);

  for (let i = 0; i < totalBulbs; i++) {
    const b = bulbs[i];
    dummy.position.set(b.x, b.y, b.z);
    dummy.scale.setScalar(1);
    dummy.updateMatrix();
    bulbMesh.setMatrixAt(i, dummy.matrix);
    bulbMesh.setColorAt(i, initColor);

    const i3 = i * 3;
    haloPositions[i3] = b.x;
    haloPositions[i3 + 1] = b.y;
    haloPositions[i3 + 2] = b.z;
    haloSizes[i] = 1.0;
  }
  bulbMesh.instanceMatrix.needsUpdate = true;
  if (bulbMesh.instanceColor) bulbMesh.instanceColor.needsUpdate = true;
  group.add(bulbMesh);

  // Additive radial halo glow around every bulb
  const haloGeo = new THREE.BufferGeometry();
  haloGeo.setAttribute('position', new THREE.BufferAttribute(haloPositions, 3));
  const colorAttr = new THREE.BufferAttribute(haloColors, 3);
  colorAttr.setUsage(THREE.DynamicDrawUsage);
  haloGeo.setAttribute('aColor', colorAttr);
  haloGeo.setAttribute('aSize', new THREE.BufferAttribute(haloSizes, 1));

  const haloMat = new THREE.ShaderMaterial({
    uniforms: {
      uPixelRatio: { value: 1.0 },
    },
    vertexShader: /* glsl */ `
      attribute vec3 aColor;
      attribute float aSize;
      varying vec3 vColor;
      uniform float uPixelRatio;
      void main() {
        vColor = aColor;
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        float dist = max(1.0, -mvPosition.z);
        gl_PointSize = clamp((175.0 * aSize * uPixelRatio) / dist, 5.0, 54.0);
        gl_Position = projectionMatrix * mvPosition;
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 vColor;
      void main() {
        vec2 cxy = 2.0 * gl_PointCoord - 1.0;
        float r2 = dot(cxy, cxy);
        if (r2 > 1.0) discard;
        float glow = exp(-r2 * 4.0);
        gl_FragColor = vec4(vColor * glow * 1.2, glow * 0.94);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });

  const haloPoints = new THREE.Points(haloGeo, haloMat);
  haloPoints.renderOrder = 35;
  group.add(haloPoints);

  // 4 dynamic colored PointLights casting shimmering holiday reflections onto the frozen harbour ice
  const pointLightSpecs = [
    { pos: [1.92, 1.15, 3.25], dist: 5.2, idx: 0, baseColorIdx: 0 }, // East Pier & Lighthouse ruby/warm
    { pos: [0.15, 0.90, 2.35], dist: 4.8, idx: 44, baseColorIdx: 3 }, // West Pier & Crescent cove cyan/emerald
    { pos: [0.10, 0.85, -0.35], dist: 5.0, idx: 88, baseColorIdx: 4 }, // Marina dock & rigged boats magenta/gold
    { pos: [1.10, 0.85, -1.25], dist: 4.6, idx: 28, baseColorIdx: 1 }, // Cottage & upstream marina emerald/gold
  ];

  const pointLights = pointLightSpecs.map((spec) => {
    const light = new THREE.PointLight(0xffffff, 1.2, spec.dist, 1.8);
    light.position.set(...spec.pos);
    group.add(light);
    return { light, spec };
  });

  const scratchColor = new THREE.Color();

  const update = (timeSec, mode, pixelRatio) => {
    haloMat.uniforms.uPixelRatio.value = pixelRatio;

    for (let i = 0; i < totalBulbs; i++) {
      const b = bulbs[i];
      const state = computeLightState(i, totalBulbs, timeSec, mode, b.phase, b.colorIndex);
      scratchColor.setRGB(
        Math.min(1.8, state.r * 1.15),
        Math.min(1.8, state.g * 1.15),
        Math.min(1.8, state.b * 1.15)
      );
      bulbMesh.setColorAt(i, scratchColor);

      const i3 = i * 3;
      haloColors[i3] = state.r;
      haloColors[i3 + 1] = state.g;
      haloColors[i3 + 2] = state.b;
    }

    if (bulbMesh.instanceColor) bulbMesh.instanceColor.needsUpdate = true;
    colorAttr.needsUpdate = true;

    // Update shimmering waterfront PointLights for vivid ice reflections
    for (let p = 0; p < pointLights.length; p++) {
      const { light, spec } = pointLights[p];
      const st = computeLightState(spec.idx, totalBulbs, timeSec, mode, p * 1.1, spec.baseColorIdx);
      light.color.setRGB(Math.min(1, st.r), Math.min(1, st.g), Math.min(1, st.b));
      light.intensity = 0.85 + st.brightness * 1.45;
    }
  };

  return { group, bulbCount: totalBulbs, update };
}

function buildSnowSystem(snowSim) {
  const geo = new THREE.BufferGeometry();
  const posAttr = new THREE.BufferAttribute(snowSim.positions, 3);
  posAttr.setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('position', posAttr);
  geo.setAttribute('aSize', new THREE.BufferAttribute(snowSim.sizes, 1));
  geo.setAttribute('aPhase', new THREE.BufferAttribute(snowSim.phases, 1));

  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uPixelRatio: { value: 1.0 },
    },
    vertexShader: /* glsl */ `
      attribute float aSize;
      attribute float aPhase;
      varying float vAlpha;
      uniform float uTime;
      uniform float uPixelRatio;

      void main() {
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        float dist = max(1.5, -mvPosition.z);
        float twinkle = 0.78 + 0.22 * sin(uTime * 2.5 + aPhase);
        vAlpha = 0.56 + 0.28 * twinkle;
        gl_PointSize = clamp((aSize * 15.0 * uPixelRatio) / dist, 1.2, 7.5);
        gl_Position = projectionMatrix * mvPosition;
      }
    `,
    fragmentShader: /* glsl */ `
      varying float vAlpha;
      void main() {
        vec2 cxy = 2.0 * gl_PointCoord - 1.0;
        float r2 = dot(cxy, cxy);
        if (r2 > 1.0) discard;
        float soft = smoothstep(1.0, 0.04, r2);
        gl_FragColor = vec4(0.95, 0.98, 1.0, soft * vAlpha * 0.85);
      }
    `,
    transparent: true,
    depthWrite: false,
  });

  const points = new THREE.Points(geo, mat);
  points.renderOrder = 30;
  points.frustumCulled = false;

  const update = (timeSec, presetKey, pixelRatio) => {
    mat.uniforms.uTime.value = timeSec;
    mat.uniforms.uPixelRatio.value = pixelRatio;
    geo.setDrawRange(0, snowSim.getActiveCount(presetKey));
    posAttr.needsUpdate = true;
  };

  return { points, update };
}

function buildCrystalGlassDome() {
  const { centerY, radius } = GLOBE_CONFIG;
  const bottomClipY = 0.18;
  const thetaLength = Math.acos((bottomClipY - centerY) / radius);

  const geo = new THREE.SphereGeometry(radius, 76, 56, 0, Math.PI * 2, 0, thetaLength);

  // Fresnel + studio specular highlights evaluated in world-space so glass reflections
  // stay anchored to room lights even while the globe rotates smoothly inside!
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uLightDir1: { value: new THREE.Vector3(0.48, 0.75, 0.45).normalize() },
      uLightDir2: { value: new THREE.Vector3(-0.62, 0.42, 0.66).normalize() },
    },
    vertexShader: /* glsl */ `
      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;
      void main() {
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vWorldPos = worldPos.xyz;
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;
      uniform vec3 uLightDir1;
      uniform vec3 uLightDir2;

      void main() {
        vec3 N = normalize(vWorldNormal);
        vec3 V = normalize(cameraPosition - vWorldPos);
        float ndotv = clamp(dot(N, V), 0.0, 1.0);
        float fresnel = pow(1.0 - ndotv, 3.6);

        vec3 H1 = normalize(uLightDir1 + V);
        vec3 H2 = normalize(uLightDir2 + V);
        float spec1 = pow(max(dot(N, H1), 0.0), 92.0) * 0.85;
        float spec2 = pow(max(dot(N, H2), 0.0), 42.0) * 0.36;

        // Subtle curved studio window band reflection
        float band = smoothstep(0.76, 0.90, dot(N, normalize(vec3(-0.35, 0.65, 0.65)))) * 0.11;

        vec3 glassColor = mix(vec3(0.72, 0.88, 1.0), vec3(0.95, 0.98, 1.0), fresnel);
        glassColor += vec3(1.0, 0.99, 0.96) * (spec1 + spec2 + band);

        float alpha = clamp(0.03 + fresnel * 0.48 + spec1 * 0.85 + spec2 * 0.45 + band, 0.02, 0.82);
        gl_FragColor = vec4(glassColor, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    side: THREE.FrontSide,
  });

  const dome = new THREE.Mesh(geo, mat);
  dome.position.y = centerY;
  dome.renderOrder = 50;
  return dome;
}

function buildOuterStage() {
  const stage = new THREE.Group();

  // Soft radial floor shadow grounding the walnut pedestal
  const shadowCanvas = document.createElement('canvas');
  shadowCanvas.width = 256;
  shadowCanvas.height = 256;
  const sCtx = shadowCanvas.getContext('2d');
  const sGrad = sCtx.createRadialGradient(128, 128, 30, 128, 128, 126);
  sGrad.addColorStop(0, 'rgba(2, 6, 18, 0.72)');
  sGrad.addColorStop(0.55, 'rgba(2, 6, 18, 0.34)');
  sGrad.addColorStop(1, 'rgba(2, 6, 18, 0.0)');
  sCtx.fillStyle = sGrad;
  sCtx.fillRect(0, 0, 256, 256);

  const shadowTex = new THREE.CanvasTexture(shadowCanvas);
  const shadowPlane = new THREE.Mesh(
    new THREE.PlaneGeometry(16, 16),
    new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false })
  );
  shadowPlane.rotation.x = -Math.PI / 2;
  shadowPlane.position.y = -1.97;
  stage.add(shadowPlane);

  // Distant winter night starfield backdrop outside the globe
  const starCount = 320;
  const starPositions = new Float32Array(starCount * 3);
  const rng = createDeterministicRng(2026);
  for (let i = 0; i < starCount; i++) {
    const r = 42 + rng() * 28;
    const u = rng() * 2 - 1;
    const phi = rng() * Math.PI * 2;
    const s = Math.sqrt(Math.max(0, 1 - u * u));
    starPositions[i * 3] = r * s * Math.cos(phi);
    starPositions[i * 3 + 1] = Math.abs(r * u) - 4;
    starPositions[i * 3 + 2] = r * s * Math.sin(phi);
  }
  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute('position', new THREE.BufferAttribute(starPositions, 3));
  const starMat = new THREE.PointsMaterial({
    color: 0xdbeafe,
    size: 0.24,
    transparent: true,
    opacity: 0.58,
    sizeAttenuation: true,
  });
  stage.add(new THREE.Points(starGeo, starMat));

  return stage;
}

// ---------------------------------------------------------------------------
// Public Scene Factory
// ---------------------------------------------------------------------------

export function createOakvilleSnowGlobeScene(renderer, snowSim) {
  const scene = new THREE.Scene();

  const envMap = createEnvironmentMap(renderer);
  scene.environment = envMap;
  scene.environmentIntensity = 0.72;

  const iceMaps = createFrozenIceTextures();
  const snowTex = createSnowTexture();
  const woodTex = createWalnutWoodTextures();
  const plaqueTex = createBrassPlaqueTexture();

  // Outer stage (floor grounding shadow + distant winter stars)
  scene.add(buildOuterStage());

  // Main rotating snow globe group
  const globeGroup = new THREE.Group();
  globeGroup.name = 'SnowGlobeRoot';

  globeGroup.add(buildPedestal(woodTex, plaqueTex));
  globeGroup.add(buildFrozenWater(iceMaps));

  const waterfront = buildLandmassesAndPiers(snowTex);
  globeGroup.add(waterfront.group);

  globeGroup.add(buildOakvilleLighthouse());

  const buildings = buildSmallWaterfrontBuildings(snowTex);
  globeGroup.add(buildings.group);

  const marina = buildMarinaDocksAndBoats(snowTex);
  globeGroup.add(marina.group);

  const parkland = buildWinterTreesAndProps(snowTex);
  globeGroup.add(parkland.group);

  const lightsSystem = buildWaterfrontChristmasLights({
    ...waterfront.anchors,
    dockLightPositions: marina.dockLightPositions,
    riggedLightAnchors: marina.riggedLightAnchors,
    christmasTreeAnchors: parkland.christmasTreeAnchors,
    eavePoints: buildings.eavePoints,
  });
  globeGroup.add(lightsSystem.group);

  const snowSystem = buildSnowSystem(snowSim);
  globeGroup.add(snowSystem.points);

  globeGroup.add(buildCrystalGlassDome());

  scene.add(globeGroup);

  const update = (timeSec, state, pixelRatio) => {
    lightsSystem.update(timeSec, state.lightMode, pixelRatio);
    snowSystem.update(timeSec, state.snowPreset, pixelRatio);
  };

  const stats = {
    bulbCount: lightsSystem.bulbCount,
    boatCount: 6,
    snowCount: snowSim.count,
  };

  return { scene, globeGroup, update, stats };
}
