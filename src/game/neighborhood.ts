import * as THREE from 'three';
import { DELIVERY_CONFIG, WORLD, ZONES } from './constants.ts';

/**
 * Step 13: Living real-world neighborhood around the café.
 *
 * All geometry, textures, and animations are procedural and pooled. `update()`
 * performs zero heap allocations; no dynamic PointLight/SpotLight is added and
 * the existing directional shadow frustum stays tight around the café/apron.
 */
export interface NeighborhoodSystem {
  group: THREE.Group;
  update: (dt: number, elapsed: number) => void;
  dispose: () => void;
}

// Street layout derived from the café footprint:
//   café front door z = 9, awning to z ≈ 11.15, sidewalk z = 9..14.5,
//   DELIVERY SPOT = (4.45, 12.0), customer entry = (0, 12.2), player max z = 13.4.
// Derived from the café door and DELIVERY SPOT so the road never encroaches on the apron.
const NEAR_CURB_Z = DELIVERY_CONFIG.spot.z + 2.62; // 14.62
const ROAD_NEAR_Z = NEAR_CURB_Z + 0.28; // 14.9
const ROAD_FAR_Z = 23.0;
const FAR_CURB_Z = 22.88;
const FAR_SIDEWALK_Z = 25.0;
const ROAD_CENTER_Z = (ROAD_NEAR_Z + ROAD_FAR_Z) * 0.5;
const LANE_NEAR_Z = 16.85;
const LANE_FAR_Z = 20.75;
const CROSSWALK_START_X = WORLD.doorMinX - 10.5; // -12.6, well left of the entrance
const STOP_LINE_X = CROSSWALK_START_X - 0.8;
const TABBY_Z = ZONES.customerEntry.z + 0.45;
const ROAD_SPAN_X = 140;
const LOOP_MIN_X = -62;
const LOOP_MAX_X = 62;

// Distinct y layers prevent any road/curb/decal z-fighting.
const ROAD_TOP_Y = -0.02;
const MARKING_Y = -0.013;
const CROSSWALK_Y = -0.011;
const SIDEWALK_TOP_Y = 0.02;

interface Vehicle {
  root: THREE.Group;
  wheels: THREE.Mesh[];
  wheelRadius: number;
  speed: number;
  dir: 1 | -1;
  wheelSpin: number;
}

interface Pedestrian {
  root: THREE.Group;
  leftLeg: THREE.Mesh;
  rightLeg: THREE.Mesh;
  leftArm: THREE.Mesh;
  rightArm: THREE.Mesh;
  axis: 'x' | 'z';
  fixed: number;
  pos: number;
  min: number;
  max: number;
  dir: 1 | -1;
  speed: number;
  phase: number;
  yaw: number;
  dogTail?: THREE.Mesh;
}

interface Cat {
  root: THREE.Group;
  tailPivot: THREE.Group;
  tailTip: THREE.Group;
  body: THREE.Mesh;
  mode: 'trot' | 'lounge' | 'sit';
  posX: number;
  minX: number;
  maxX: number;
  dir: 1 | -1;
  speed: number;
  phase: number;
}

interface Bird {
  root: THREE.Group;
  head: THREE.Mesh;
  phase: number;
}

function hash2(x: number, y: number): number {
  let n = Math.imul(x, 374761393) + Math.imul(y, 668265263);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

function makeCanvasTexture(
  width: number,
  height: number,
  draw: (ctx: CanvasRenderingContext2D) => void,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Could not initialize 2D context for neighborhood texture.');
  draw(ctx);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  return tex;
}

function facadeTexture(
  wall: string,
  trim: string,
  windowTint: string,
  seed: number,
): THREE.CanvasTexture {
  return makeCanvasTexture(256, 256, (ctx) => {
    ctx.fillStyle = wall;
    ctx.fillRect(0, 0, 256, 256);

    // Subtle siding courses
    ctx.fillStyle = 'rgba(0, 0, 0, 0.06)';
    for (let y = 0; y < 256; y += 16) ctx.fillRect(0, y, 256, 2);

    // Floor cornice bands
    ctx.fillStyle = trim;
    for (const y of [6, 84, 164, 244]) ctx.fillRect(0, y, 256, 6);

    const cols = 4;
    const rows = 3;
    for (let row = 0; row < rows; row += 1) {
      for (let col = 0; col < cols; col += 1) {
        const wx = 14 + col * 60;
        const wy = 20 + row * 80;
        ctx.fillStyle = trim;
        ctx.fillRect(wx - 3, wy - 3, 46, 52);
        const lit = hash2(col + seed * 7, row + seed * 11) > 0.62;
        ctx.fillStyle = lit ? '#fde9bb' : windowTint;
        ctx.fillRect(wx, wy, 40, 46);
        ctx.fillStyle = 'rgba(255, 255, 255, 0.24)';
        ctx.fillRect(wx + 2, wy + 2, 13, 42);
        ctx.fillStyle = trim;
        ctx.fillRect(wx + 19, wy, 2, 46);
        ctx.fillRect(wx, wy + 22, 40, 2);
        // Sill
        ctx.fillStyle = 'rgba(255, 255, 255, 0.55)';
        ctx.fillRect(wx - 5, wy + 46, 50, 4);
      }
    }
  });
}

function signTexture(text: string, bg: string, fg: string): THREE.CanvasTexture {
  return makeCanvasTexture(256, 96, (ctx) => {
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, 256, 96);
    ctx.strokeStyle = fg;
    ctx.lineWidth = 5;
    ctx.strokeRect(6, 6, 244, 84);
    ctx.fillStyle = fg;
    ctx.font = '800 30px "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, 128, 50);
  });
}

function normalizeAngle(a: number): number {
  let d = a;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

export function createNeighborhood(): NeighborhoodSystem {
  const group = new THREE.Group();
  group.name = 'neighborhood';

  const geometries = new Set<THREE.BufferGeometry>();
  const materials = new Set<THREE.Material>();
  const textures = new Set<THREE.Texture>();

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.add(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    materials.add(m);
    return m;
  };
  const trackTex = (t: THREE.CanvasTexture): THREE.CanvasTexture => {
    textures.add(t);
    return t;
  };

  // Shared unit primitives keep draw calls cheap and geometry count tiny.
  const unitBox = trackGeo(new THREE.BoxGeometry(1, 1, 1));
  const unitCylinder = trackGeo(new THREE.CylinderGeometry(0.5, 0.5, 1, 10));
  const carWheelGeo = trackGeo(new THREE.CylinderGeometry(0.34, 0.34, 0.22, 12));
  carWheelGeo.rotateX(Math.PI / 2); // axle along local Z, so wheel.rotation.z spins it
  const truckWheelGeo = trackGeo(new THREE.CylinderGeometry(0.43, 0.43, 0.28, 12));
  truckWheelGeo.rotateX(Math.PI / 2);
  const headSphere = trackGeo(new THREE.SphereGeometry(0.5, 10, 8));
  const foliageGeo = trackGeo(new THREE.IcosahedronGeometry(1, 0));
  const coneGeo = trackGeo(new THREE.ConeGeometry(1, 1, 6));

  const addBox = (
    parent: THREE.Object3D,
    material: THREE.Material,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    receiveShadow = false,
  ): THREE.Mesh => {
    const mesh = new THREE.Mesh(unitBox, material);
    mesh.position.set(x, y, z);
    mesh.scale.set(w, h, d);
    mesh.receiveShadow = receiveShadow;
    parent.add(mesh);
    return mesh;
  };

  const addCylinder = (
    parent: THREE.Object3D,
    material: THREE.Material,
    x: number,
    y: number,
    z: number,
    radius: number,
    height: number,
  ): THREE.Mesh => {
    const mesh = new THREE.Mesh(unitCylinder, material);
    mesh.position.set(x, y, z);
    mesh.scale.set(radius * 2, height, radius * 2);
    parent.add(mesh);
    return mesh;
  };

  // ---- Shared material palette ----
  const extendedGroundMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x374151, roughness: 0.95 }),
  );
  const asphaltMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x2b313c, roughness: 0.96, metalness: 0 }),
  );
  const sidewalkMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xc7c2b9, roughness: 0.9 }),
  );
  const curbMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xe2ddd3, roughness: 0.84 }),
  );
  const markingMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xf6f2e8,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    }),
  );
  const yellowLineMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xe8c15a,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    }),
  );
  const darkMetalMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.55, metalness: 0.35 }),
  );
  const woodMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x6b452a, roughness: 0.82 }));
  const lampLensMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xfff4cf,
      emissive: 0xffd889,
      emissiveIntensity: 2.0,
      roughness: 0.25,
    }),
  );
  const trunkMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x6b4a32, roughness: 0.9 }));
  const foliageMats = [
    0x4d8f5e, 0x3f7d52, 0x5ca16b, 0x487d58,
  ].map((c) => trackMat(new THREE.MeshStandardMaterial({ color: c, roughness: 0.9, flatShading: true })));

  // ---- Extended fog-blended ground ----
  // Sits above cafeSky's horizon ring (-0.08) and below worldBuilder's ground (-0.06).
  const extendedGround = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(240, 240)),
    extendedGroundMat,
  );
  extendedGround.rotation.x = -Math.PI / 2;
  extendedGround.position.y = -0.07;
  extendedGround.receiveShadow = true;
  group.add(extendedGround);

  // ---- Two-lane road, curbs, sidewalks ----
  const road = addBox(
    group,
    asphaltMat,
    0,
    ROAD_TOP_Y - 0.02,
    ROAD_CENTER_Z,
    ROAD_SPAN_X,
    0.04,
    ROAD_FAR_Z - ROAD_NEAR_Z,
    true,
  );
  road.castShadow = false;

  // Near sidewalk extensions beyond the existing 28×5.5 café sidewalk (no overlap).
  const nearExtendW = 18;
  for (const sx of [-23, 23]) {
    addBox(group, sidewalkMat, sx, -0.04, 11.75, nearExtendW, 0.1, 5.5, true);
  }
  // Far sidewalk across the street (z = 23..27).
  addBox(group, sidewalkMat, 0, -0.03, FAR_SIDEWALK_Z, ROAD_SPAN_X, 0.1, 4.0, true);
  // Crisp raised curbs with distinct heights from road/sidewalk surfaces.
  addBox(group, curbMat, 0, 0.035, NEAR_CURB_Z, ROAD_SPAN_X, 0.13, 0.28, true);
  addBox(group, curbMat, 0, 0.035, FAR_CURB_Z, ROAD_SPAN_X, 0.13, 0.28, true);

  // Dashed center line + edge lines.
  const dashGeo = trackGeo(new THREE.BoxGeometry(2.0, 0.006, 0.14));
  for (let x = -64; x <= 64; x += 5.2) {
    const dash = new THREE.Mesh(dashGeo, markingMat);
    dash.position.set(x, MARKING_Y, ROAD_CENTER_Z);
    group.add(dash);
  }
  addBox(group, markingMat, 0, MARKING_Y, ROAD_NEAR_Z + 0.28, ROAD_SPAN_X, 0.006, 0.1);
  addBox(group, markingMat, 0, MARKING_Y, ROAD_FAR_Z - 0.28, ROAD_SPAN_X, 0.006, 0.1);

  // Off-center zebra crosswalk well clear of the café entrance (x≈0) and delivery spot (x≈4.45).
  const crosswalkBarGeo = trackGeo(new THREE.BoxGeometry(0.46, 0.006, ROAD_FAR_Z - ROAD_NEAR_Z - 0.7));
  for (let i = 0; i < 6; i += 1) {
    const bar = new THREE.Mesh(crosswalkBarGeo, markingMat);
    bar.position.set(CROSSWALK_START_X + i * 0.72, CROSSWALK_Y, ROAD_CENTER_Z);
    group.add(bar);
  }
  // Stop line for near lane traffic before the crosswalk.
  addBox(group, yellowLineMat, STOP_LINE_X, MARKING_Y, LANE_NEAR_Z, 0.22, 0.006, 3.3);

  // ---- Streetlamps (emissive lenses only, zero dynamic lights) ----
  const lampPositions: Array<[number, number]> = [
    [-15.5, 14.35],
    [-6.5, 14.35],
    [10.5, 14.35],
    [19.5, 14.35],
    [-17.5, 23.35],
    [-7.5, 23.35],
    [8.5, 23.35],
    [18.5, 23.35],
  ];
  for (const [lx, lz] of lampPositions) {
    const lamp = new THREE.Group();
    lamp.position.set(lx, 0.02, lz);
    const facing = lz < 18 ? 1 : -1; // arm reaches over the road
    addCylinder(lamp, darkMetalMat, 0, 2.15, 0, 0.09, 4.3);
    addBox(lamp, darkMetalMat, 0, 0.12, 0, 0.32, 0.2, 0.32);
    addBox(lamp, darkMetalMat, 0, 4.22, facing * 0.45, 0.11, 0.11, 0.95);
    addBox(lamp, darkMetalMat, 0, 4.12, facing * 0.88, 0.34, 0.12, 0.34);
    const lens = addBox(lamp, lampLensMat, 0, 4.02, facing * 0.88, 0.28, 0.09, 0.28);
    lens.castShadow = false;
    group.add(lamp);
  }

  // ---- Stylized low-poly trees ----
  const treeSpots: Array<[number, number, number]> = [
    [-18.5, 12.6, 1.0],
    [17.5, 12.4, 0.95],
    [-22.0, 25.5, 1.15],
    [-11.0, 25.6, 1.0],
    [12.5, 25.5, 1.1],
    [22.5, 25.4, 0.95],
    [-16.2, 2.0, 0.9],
    [16.4, 1.5, 0.9],
  ];
  treeSpots.forEach(([tx, tz, scale], idx) => {
    const tree = new THREE.Group();
    tree.position.set(tx, 0.02, tz);
    tree.scale.setScalar(scale);
    addCylinder(tree, trunkMat, 0, 0.95, 0, 0.16, 1.9);
    const canopyMat = foliageMats[idx % foliageMats.length] ?? foliageMats[0];
    if (canopyMat) {
      const crown = new THREE.Mesh(foliageGeo, canopyMat);
      crown.position.set(0, 2.6, 0);
      crown.scale.set(1.15, 1.25, 1.15);
      crown.rotation.y = idx * 0.7;
      tree.add(crown);
      const upper = new THREE.Mesh(foliageGeo, canopyMat);
      upper.position.set(0.25, 3.45, -0.15);
      upper.scale.set(0.75, 0.85, 0.75);
      upper.rotation.y = idx * 1.1;
      tree.add(upper);
    }
    group.add(tree);
  });

  // ---- Bench, trash bin & street signs ----
  const bench = new THREE.Group();
  bench.position.set(-12.6, 0.02, 13.2);
  addBox(bench, woodMat, 0, 0.48, 0, 1.65, 0.1, 0.52);
  addBox(bench, woodMat, 0, 0.82, -0.22, 1.65, 0.56, 0.09);
  for (const bx of [-0.68, 0.68]) {
    addBox(bench, darkMetalMat, bx, 0.24, 0, 0.09, 0.48, 0.46);
  }
  group.add(bench);

  const bin = new THREE.Group();
  bin.position.set(-13.9, 0.02, 13.2);
  addCylinder(bin, darkMetalMat, 0, 0.4, 0, 0.23, 0.8);
  addCylinder(bin, curbMat, 0, 0.84, 0, 0.26, 0.08);
  group.add(bin);

  const streetSignMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: trackTex(signTexture('OAK AVENUE', '#1e5631', '#f8fafc')),
      roughness: 0.55,
    }),
  );
  const busSignMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: trackTex(signTexture('BUS STOP', '#1d4ed8', '#f8fafc')),
      roughness: 0.55,
    }),
  );
  const signPole = new THREE.Group();
  signPole.position.set(-14.6, 0.02, 14.35);
  addCylinder(signPole, darkMetalMat, 0, 1.65, 0, 0.055, 3.3);
  addBox(signPole, streetSignMat, 0, 3.05, 0, 1.3, 0.42, 0.07);
  group.add(signPole);

  const busStop = new THREE.Group();
  busStop.position.set(-3.6, 0.02, 24.1);
  addCylinder(busStop, darkMetalMat, 0, 1.4, 0, 0.05, 2.8);
  addBox(busStop, busSignMat, 0, 2.55, 0, 0.85, 0.55, 0.07);
  group.add(busStop);

  // ---- Buildings: shared cached façade textures, awnings, parapets ----
  const facades = [
    facadeTexture('#d9c7ad', '#8b6a4e', '#5b7487', 1),
    facadeTexture('#c9d3dc', '#5b6d80', '#4c6579', 2),
    facadeTexture('#e0b9a0', '#9e6a52', '#5c788c', 3),
    facadeTexture('#cfd6c3', '#6b7a63', '#4d6c82', 4),
  ].map(trackTex);
  const facadeMats = facades.map((tex) =>
    trackMat(new THREE.MeshStandardMaterial({ map: tex, roughness: 0.86 })),
  );
  const awningMats = [0xb94a3e, 0x2f6b8a, 0xc48a3a, 0x3e7a5d].map((c) =>
    trackMat(new THREE.MeshStandardMaterial({ color: c, roughness: 0.82 })),
  );
  const roofMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x5c6470, roughness: 0.88 }));
  const distantMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xa9b7c6, roughness: 0.95 }),
  );

  const addBuilding = (
    x: number,
    z: number,
    w: number,
    d: number,
    h: number,
    style: number,
    frontAxis: 'z-' | 'z+' | 'x-' | 'x+',
  ): void => {
    const b = new THREE.Group();
    const facadeMat = facadeMats[style % facadeMats.length] ?? facadeMats[0];
    const awningMat = awningMats[style % awningMats.length] ?? awningMats[0];
    if (!facadeMat || !awningMat) return;
    addBox(b, facadeMat, x, h * 0.5 + 0.02, z, w, h, d);
    // Parapet + roof trim
    addBox(b, roofMat, x, h + 0.16, z, w + 0.25, 0.3, d + 0.25);
    addBox(b, roofMat, x, h - 0.12, z, w + 0.12, 0.16, d + 0.12);
    // Ground-floor awning + shopfront door
    const awningY = 2.85;
    if (frontAxis === 'z-') {
      addBox(b, awningMat, x, awningY, z - d * 0.5 - 0.45, w * 0.86, 0.14, 1.05);
      addBox(b, darkMetalMat, x, 1.15, z - d * 0.5 - 0.03, 1.25, 2.3, 0.08);
    } else if (frontAxis === 'z+') {
      addBox(b, awningMat, x, awningY, z + d * 0.5 + 0.45, w * 0.86, 0.14, 1.05);
    } else if (frontAxis === 'x+') {
      addBox(b, awningMat, x + w * 0.5 + 0.45, awningY, z, 1.05, 0.14, d * 0.86);
    } else {
      addBox(b, awningMat, x - w * 0.5 - 0.45, awningY, z, 1.05, 0.14, d * 0.86);
    }
    group.add(b);
  };

  // Across-the-street storefronts (visible through the café's front glass).
  addBuilding(-28, 32.5, 13, 9, 11, 0, 'z-');
  addBuilding(-14, 33.5, 12, 10, 14, 1, 'z-');
  addBuilding(-1.5, 32.0, 11, 9, 9.5, 2, 'z-');
  addBuilding(11.5, 33.0, 12, 10, 13, 3, 'z-');
  addBuilding(25, 32.5, 13, 9, 10.5, 1, 'z-');
  addBuilding(38, 33.5, 12, 10, 15, 0, 'z-');

  // Flanking lot buildings (clear of café side walls x = ±10 and camera sightlines).
  addBuilding(-21.5, 3.0, 11, 15, 12, 3, 'x+');
  addBuilding(-21.5, -12.0, 11, 11, 9, 0, 'x+');
  addBuilding(21.5, 3.0, 11, 15, 13.5, 2, 'x-');
  addBuilding(21.5, -12.0, 11, 11, 10, 1, 'x-');

  // Distant fog-blended skyline blocks (no detail, low cost).
  const distantBlocks: Array<[number, number, number, number, number]> = [
    [-42, 52, 14, 10, 19],
    [-22, 55, 12, 10, 22],
    [0, 58, 16, 10, 18],
    [22, 54, 13, 10, 24],
    [44, 52, 15, 10, 20],
    [-46, 24, 12, 14, 16],
    [46, 24, 12, 14, 17],
  ];
  for (const [bx, bz, bw, bd, bh] of distantBlocks) {
    addBox(group, distantMat, bx, bh * 0.5 - 0.05, bz, bw, bh, bd);
  }

  // ---- Traffic: 5 multi-part vehicles across opposite lanes ----
  const tireMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x171717, roughness: 0.95 }));
  const rimMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.35, metalness: 0.6 }),
  );
  const glassCarMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x2b5876,
      roughness: 0.18,
      metalness: 0.25,
      transparent: true,
      opacity: 0.85,
    }),
  );
  const headlightMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xfff8d6,
      emissive: 0xffe49a,
      emissiveIntensity: 1.7,
      roughness: 0.2,
    }),
  );
  const taillightMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xff6b6b,
      emissive: 0xef4444,
      emissiveIntensity: 1.5,
      roughness: 0.25,
    }),
  );
  const carPaints = [0xd94b4b, 0x3b82f6, 0xeab308, 0x10b981].map((c) =>
    trackMat(new THREE.MeshStandardMaterial({ color: c, roughness: 0.42, metalness: 0.22 })),
  );
  const truckCabMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x2563eb, roughness: 0.45, metalness: 0.15 }),
  );
  const cargoMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.72 }),
  );
  const truckStripeMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: trackTex(signTexture('EXPRESS', '#1e3a8a', '#fef08a')),
      roughness: 0.6,
    }),
  );

  const vehicles: Vehicle[] = [];

  const buildCar = (paint: THREE.Material, x: number, laneZ: number, dir: 1 | -1, speed: number): void => {
    const root = new THREE.Group();
    root.position.set(x, SIDEWALK_TOP_Y, laneZ);
    if (dir === -1) root.rotation.y = Math.PI;
    const wheels: THREE.Mesh[] = [];

    addBox(root, paint, 0, 0.55, 0, 3.55, 0.62, 1.68);
    addBox(root, paint, -0.15, 1.07, 0, 1.85, 0.5, 1.5);
    addBox(root, glassCarMat, -0.15, 1.07, 0, 1.62, 0.36, 1.54);
    addBox(root, darkMetalMat, 1.78, 0.42, 0, 0.1, 0.22, 1.55);
    addBox(root, darkMetalMat, -1.78, 0.42, 0, 0.1, 0.22, 1.55);
    // Headlights at +X, taillights at -X (group rotation flips them for -X lane).
    addBox(root, headlightMat, 1.8, 0.61, 0.55, 0.05, 0.16, 0.28);
    addBox(root, headlightMat, 1.8, 0.61, -0.55, 0.05, 0.16, 0.28);
    addBox(root, taillightMat, -1.8, 0.61, 0.55, 0.05, 0.16, 0.28);
    addBox(root, taillightMat, -1.8, 0.61, -0.55, 0.05, 0.16, 0.28);

    for (const wx of [-1.12, 1.12]) {
      for (const wz of [-0.88, 0.88]) {
        const w = new THREE.Mesh(carWheelGeo, tireMat);
        w.position.set(wx, 0.34, wz);
        root.add(w);
        wheels.push(w);
        const hub = new THREE.Mesh(carWheelGeo, rimMat);
        hub.position.set(wx, 0.34, wz + (wz > 0 ? 0.01 : -0.01));
        hub.scale.set(0.48, 0.48, 0.6);
        root.add(hub);
      }
    }
    group.add(root);
    vehicles.push({ root, wheels, wheelRadius: 0.34, speed, dir, wheelSpin: 0 });
  };

  const buildTruck = (x: number, laneZ: number, dir: 1 | -1, speed: number): void => {
    const root = new THREE.Group();
    root.position.set(x, SIDEWALK_TOP_Y, laneZ);
    if (dir === -1) root.rotation.y = Math.PI;
    const wheels: THREE.Mesh[] = [];

    addBox(root, truckCabMat, 1.85, 1.05, 0, 1.75, 1.65, 1.95);
    addBox(root, glassCarMat, 1.92, 1.48, 0, 1.1, 0.45, 1.98);
    addBox(root, cargoMat, -1.15, 1.35, 0, 3.8, 2.2, 2.05);
    addBox(root, darkMetalMat, -1.15, 0.32, 0, 3.7, 0.25, 1.9);
    addBox(root, truckStripeMat, -1.15, 1.45, 1.035, 2.6, 0.72, 0.03);
    addBox(root, truckStripeMat, -1.15, 1.45, -1.035, 2.6, 0.72, 0.03);
    addBox(root, headlightMat, 2.74, 0.65, 0.65, 0.05, 0.2, 0.32);
    addBox(root, headlightMat, 2.74, 0.65, -0.65, 0.05, 0.2, 0.32);
    addBox(root, taillightMat, -3.07, 0.7, 0.68, 0.05, 0.22, 0.28);
    addBox(root, taillightMat, -3.07, 0.7, -0.68, 0.05, 0.22, 0.28);

    for (const wx of [-2.05, 0.65, 1.95]) {
      for (const wz of [-1.06, 1.06]) {
        const w = new THREE.Mesh(truckWheelGeo, tireMat);
        w.position.set(wx, 0.43, wz);
        root.add(w);
        wheels.push(w);
        const hub = new THREE.Mesh(truckWheelGeo, rimMat);
        hub.position.set(wx, 0.43, wz + (wz > 0 ? 0.01 : -0.01));
        hub.scale.set(0.45, 0.45, 0.6);
        root.add(hub);
      }
    }
    group.add(root);
    vehicles.push({ root, wheels, wheelRadius: 0.43, speed, dir, wheelSpin: 0 });
  };

  // Near lane (+X), far lane (-X); generous spacing prevents overlap at all times.
  const nearSpeed = 6.2;
  const farSpeed = 6.8;
  buildCar(carPaints[0] ?? carPaints[0], -42, LANE_NEAR_Z, 1, nearSpeed);
  buildTruck(-8, LANE_NEAR_Z, 1, nearSpeed);
  buildCar(carPaints[2] ?? carPaints[0], 30, LANE_NEAR_Z, 1, nearSpeed);
  buildCar(carPaints[1] ?? carPaints[0], -24, LANE_FAR_Z, -1, farSpeed);
  buildTruck(24, LANE_FAR_Z, -1, farSpeed);

  // ---- Pedestrians: distinct ambient walkers clear of door & DELIVERY SPOT ----
  const skinMats = [0xf2c6a0, 0xd9a078, 0x8d5524, 0xf7d6b5].map((c) =>
    trackMat(new THREE.MeshStandardMaterial({ color: c, roughness: 0.78 })),
  );
  const hairMats = [0x1f2937, 0x4b2e1e, 0x9a5b2c, 0x2b1b12].map((c) =>
    trackMat(new THREE.MeshStandardMaterial({ color: c, roughness: 0.88 })),
  );
  const jacketMats = [0x2563eb, 0xdc2626, 0x059669, 0x7c3aed, 0xd97706, 0x0f766e, 0xdb2777, 0x475569].map(
    (c) => trackMat(new THREE.MeshStandardMaterial({ color: c, roughness: 0.82 })),
  );
  const pantsMats = [0x1e293b, 0x334155, 0x3f3f46, 0x4c1d95].map((c) =>
    trackMat(new THREE.MeshStandardMaterial({ color: c, roughness: 0.86 })),
  );
  const toteMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xe7d3ad, roughness: 0.9 }));

  const pedestrians: Pedestrian[] = [];
  const addPedestrian = (
    axis: 'x' | 'z',
    fixed: number,
    pos: number,
    min: number,
    max: number,
    dir: 1 | -1,
    speed: number,
    style: number,
    withDog = false,
  ): void => {
    const root = new THREE.Group();
    const jacket = jacketMats[style % jacketMats.length] ?? jacketMats[0];
    const pants = pantsMats[style % pantsMats.length] ?? pantsMats[0];
    const skin = skinMats[style % skinMats.length] ?? skinMats[0];
    const hair = hairMats[style % hairMats.length] ?? hairMats[0];
    if (!jacket || !pants || !skin || !hair) return;

    addBox(root, jacket, 0, 1.16, 0, 0.44, 0.62, 0.26);
    const head = new THREE.Mesh(headSphere, skin);
    head.position.set(0, 1.66, 0);
    head.scale.set(0.34, 0.36, 0.34);
    root.add(head);
    const hairCap = new THREE.Mesh(headSphere, hair);
    hairCap.position.set(0, 1.76, -0.02);
    hairCap.scale.set(0.36, 0.2, 0.36);
    root.add(hairCap);

    const leftArm = addBox(root, jacket, -0.3, 1.18, 0, 0.14, 0.54, 0.15);
    const rightArm = addBox(root, jacket, 0.3, 1.18, 0, 0.14, 0.54, 0.15);
    const leftLeg = addBox(root, pants, -0.12, 0.52, 0, 0.16, 0.86, 0.17);
    const rightLeg = addBox(root, pants, 0.12, 0.52, 0, 0.16, 0.86, 0.17);
    if (style % 3 === 0) {
      addBox(root, toteMat, 0.36, 0.86, 0.05, 0.22, 0.28, 0.12);
    }

    let dogTail: THREE.Mesh | undefined;
    if (withDog) {
      const dog = new THREE.Group();
      dog.position.set(0.55, 0, -0.35);
      const furMat = pantsMats[style % pantsMats.length] ?? pantsMats[0];
      if (furMat) {
        addBox(dog, furMat, 0, 0.28, 0, 0.52, 0.28, 0.24);
        addBox(dog, furMat, 0.28, 0.42, 0, 0.24, 0.24, 0.22);
        for (const dx of [-0.18, 0.18]) {
          for (const dz of [-0.08, 0.08]) addBox(dog, furMat, dx, 0.1, dz, 0.08, 0.2, 0.08);
        }
        dogTail = addBox(dog, furMat, -0.3, 0.4, 0, 0.2, 0.08, 0.08);
      }
      root.add(dog);
    }

    root.position.set(axis === 'x' ? pos : fixed, SIDEWALK_TOP_Y, axis === 'x' ? fixed : pos);
    const yaw = axis === 'x' ? (dir > 0 ? Math.PI / 2 : -Math.PI / 2) : dir > 0 ? 0 : Math.PI;
    root.rotation.y = yaw;
    group.add(root);
    pedestrians.push({
      root,
      leftLeg,
      rightLeg,
      leftArm,
      rightArm,
      axis,
      fixed,
      pos,
      min,
      max,
      dir,
      speed,
      phase: style * 1.3,
      yaw,
      dogTail,
    });
  };

  // Far sidewalk strollers (visible through café front glass).
  addPedestrian('x', 24.5, -26, -32, 32, 1, 1.15, 0);
  addPedestrian('x', 25.2, 18, -32, 32, -1, 0.95, 2);
  addPedestrian('x', 24.1, -6, -32, 32, -1, 1.25, 4);
  addPedestrian('x', 25.4, 6, -32, 32, 1, 1.05, 6, true);
  addPedestrian('x', 24.3, 30, -32, 32, -1, 1.35, 1);
  // Outer near-sidewalk walkers (far from the door x∈[-2.1,2.1] and delivery x≈4.45).
  addPedestrian('x', 13.15, -20, -30, -15.5, 1, 1.0, 3);
  addPedestrian('x', 13.15, 17, 14.5, 30, -1, 1.1, 5);
  // Side-path walkers flanking the lot.
  addPedestrian('z', -15.6, -6, -8, 13, 1, 1.05, 7);
  addPedestrian('z', 15.6, 10, -8, 13, -1, 0.9, 1);

  // ---- Cats: orange tabby (trot), tuxedo (lounge), calico (sit/stroll) ----
  const catFur = [0xf59e0b, 0x1e293b, 0xf8fafc].map((c) =>
    trackMat(new THREE.MeshStandardMaterial({ color: c, roughness: 0.85 })),
  );
  const catAccent = trackMat(new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.85 }));
  const catNose = trackMat(new THREE.MeshStandardMaterial({ color: 0xf472b6, roughness: 0.8 }));
  const cats: Cat[] = [];

  const addCat = (
    fur: THREE.Material,
    x: number,
    z: number,
    mode: Cat['mode'],
    minX: number,
    maxX: number,
    speed: number,
    dir: 1 | -1,
    phase: number,
  ): void => {
    const root = new THREE.Group();
    root.position.set(x, SIDEWALK_TOP_Y, z);
    root.rotation.y = dir > 0 ? Math.PI / 2 : -Math.PI / 2;
    const body = addBox(root, fur, 0, mode === 'lounge' ? 0.14 : 0.24, 0, 0.54, 0.26, 0.24);
    const head = new THREE.Mesh(headSphere, fur);
    head.position.set(0.34, mode === 'lounge' ? 0.24 : 0.38, 0);
    head.scale.set(0.24, 0.22, 0.24);
    root.add(head);
    for (const ez of [-0.08, 0.08]) {
      const ear = new THREE.Mesh(coneGeo, fur);
      ear.position.set(0.34, mode === 'lounge' ? 0.39 : 0.54, ez);
      ear.scale.set(0.07, 0.14, 0.07);
      root.add(ear);
    }
    addBox(root, catNose, 0.46, mode === 'lounge' ? 0.22 : 0.36, 0, 0.04, 0.04, 0.05);
    for (const lx of [-0.18, 0.18]) {
      for (const lz of [-0.09, 0.09]) {
        addBox(root, mode === 'lounge' ? fur : catAccent, lx, 0.07, lz, 0.08, 0.14, 0.08);
      }
    }
    const tailPivot = new THREE.Group();
    tailPivot.position.set(-0.28, mode === 'lounge' ? 0.18 : 0.3, 0);
    addBox(tailPivot, fur, -0.12, 0.08, 0, 0.26, 0.07, 0.07);
    const tailTip = new THREE.Group();
    tailTip.position.set(-0.24, 0.08, 0);
    addBox(tailTip, fur, -0.08, 0.1, 0, 0.07, 0.22, 0.07);
    tailPivot.add(tailTip);
    root.add(tailPivot);
    group.add(root);
    cats.push({ root, tailPivot, tailTip, body, mode, posX: x, minX, maxX, dir, speed, phase });
  };

  const tabbyFur = catFur[0];
  const tuxedoFur = catFur[1];
  const calicoFur = catFur[2];
  if (tabbyFur) addCat(tabbyFur, -8.4, TABBY_Z, 'trot', -10.8, -6.6, 0.5, 1, 0.4);
  if (tuxedoFur) addCat(tuxedoFur, -11.5, 12.35, 'lounge', -11.5, -11.5, 0, 1, 1.7);
  if (calicoFur) addCat(calicoFur, 7.6, 24.85, 'sit', 5.4, 10.8, 0.32, -1, 2.9);

  // ---- Sidewalk pecking birds ----
  const birdMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.9 }));
  const beakMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.8 }));
  const birds: Bird[] = [];
  const addBird = (x: number, z: number, phase: number): void => {
    const root = new THREE.Group();
    root.position.set(x, SIDEWALK_TOP_Y, z);
    const body = new THREE.Mesh(headSphere, birdMat);
    body.position.set(0, 0.12, 0);
    body.scale.set(0.22, 0.17, 0.16);
    root.add(body);
    const head = new THREE.Mesh(headSphere, birdMat);
    head.position.set(0.09, 0.23, 0);
    head.scale.set(0.12, 0.12, 0.12);
    root.add(head);
    const beak = new THREE.Mesh(coneGeo, beakMat);
    beak.position.set(0.18, 0.22, 0);
    beak.rotation.z = -Math.PI / 2;
    beak.scale.set(0.035, 0.09, 0.035);
    root.add(beak);
    group.add(root);
    birds.push({ root, head, phase });
  };
  addBird(-4.3, 25.35, 0.2);
  addBird(-3.6, 25.65, 1.4);
  addBird(-14.4, 13.45, 2.6);

  // ---- Frame update: zero allocations ----
  const update = (dt: number, elapsed: number): void => {
    const step = Math.min(Math.max(dt, 0), 0.05);

    for (let i = 0; i < vehicles.length; i += 1) {
      const v = vehicles[i];
      if (!v) continue;
      v.root.position.x += v.speed * v.dir * step;
      if (v.dir > 0 && v.root.position.x > LOOP_MAX_X) {
        v.root.position.x -= LOOP_MAX_X - LOOP_MIN_X;
      } else if (v.dir < 0 && v.root.position.x < LOOP_MIN_X) {
        v.root.position.x += LOOP_MAX_X - LOOP_MIN_X;
      }
      v.wheelSpin -= (v.speed * step) / v.wheelRadius;
      for (let w = 0; w < v.wheels.length; w += 1) {
        const wheel = v.wheels[w];
        if (wheel) wheel.rotation.z = v.wheelSpin;
      }
    }

    for (let i = 0; i < pedestrians.length; i += 1) {
      const p = pedestrians[i];
      if (!p) continue;
      p.pos += p.dir * p.speed * step;
      if (p.pos > p.max) {
        p.pos = p.max;
        p.dir = -1;
      } else if (p.pos < p.min) {
        p.pos = p.min;
        p.dir = 1;
      }
      if (p.axis === 'x') {
        p.root.position.x = p.pos;
        p.root.position.z = p.fixed;
      } else {
        p.root.position.x = p.fixed;
        p.root.position.z = p.pos;
      }
      const targetYaw = p.axis === 'x'
        ? p.dir > 0 ? Math.PI / 2 : -Math.PI / 2
        : p.dir > 0 ? 0 : Math.PI;
      p.yaw += normalizeAngle(targetYaw - p.yaw) * Math.min(1, step * 7);
      p.root.rotation.y = p.yaw;

      p.phase += step * p.speed * 4.6;
      const swing = Math.sin(p.phase) * 0.46;
      p.leftLeg.rotation.x = swing;
      p.rightLeg.rotation.x = -swing;
      p.leftArm.rotation.x = -swing * 0.8;
      p.rightArm.rotation.x = swing * 0.8;
      p.root.position.y = SIDEWALK_TOP_Y + Math.abs(Math.sin(p.phase)) * 0.025;
      if (p.dogTail) p.dogTail.rotation.y = Math.sin(elapsed * 9 + p.phase) * 0.5;
    }

    for (let i = 0; i < cats.length; i += 1) {
      const c = cats[i];
      if (!c) continue;
      c.phase += step * (c.mode === 'trot' ? 6.0 : 2.0);
      if (c.mode !== 'lounge' && c.speed > 0) {
        c.posX += c.dir * c.speed * step;
        if (c.posX > c.maxX) {
          c.posX = c.maxX;
          c.dir = -1;
          c.root.rotation.y = -Math.PI / 2;
        } else if (c.posX < c.minX) {
          c.posX = c.minX;
          c.dir = 1;
          c.root.rotation.y = Math.PI / 2;
        }
        c.root.position.x = c.posX;
        c.root.position.y = SIDEWALK_TOP_Y + Math.abs(Math.sin(c.phase)) * 0.02;
      } else {
        c.body.scale.y = 1 + Math.sin(elapsed * 2.4 + c.phase) * 0.035;
      }
      c.tailPivot.rotation.y = Math.sin(elapsed * 2.2 + c.phase) * 0.42;
      c.tailTip.rotation.z = Math.cos(elapsed * 2.6 + c.phase) * 0.28;
    }

    for (let i = 0; i < birds.length; i += 1) {
      const b = birds[i];
      if (!b) continue;
      b.phase += step;
      const peck = Math.max(0, Math.sin(b.phase * 3.2 + b.root.position.x));
      b.head.rotation.z = -peck * 0.7;
      b.head.position.y = 0.23 - peck * 0.06;
    }
  };

  const dispose = (): void => {
    for (const tex of textures) tex.dispose();
    for (const mat of materials) mat.dispose();
    for (const g of geometries) g.dispose();
    textures.clear();
    materials.clear();
    geometries.clear();
    group.clear();
  };

  return { group, update, dispose };
}
