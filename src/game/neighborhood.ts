 import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { DELIVERY_CONFIG, WORLD, ZONES } from './constants.ts';

/**
 * Step G1: PBR neighborhood around the café.
 * Procedural geometry and canvas maps only. Static props are merged per material,
 * no dynamic lights, and `update()` performs no heap allocations.
 */
export interface NeighborhoodSystem {
  group: THREE.Group;
  update: (dt: number, elapsed: number) => void;
  dispose: () => void;
}

// Street layout, derived from the café door and DELIVERY SPOT (unchanged).
const NEAR_CURB_Z = DELIVERY_CONFIG.spot.z + 2.62; // 14.62
const ROAD_NEAR_Z = NEAR_CURB_Z + 0.28; // 14.9
const ROAD_FAR_Z = 23.0;
const FAR_CURB_Z = 22.88;
const FAR_SIDEWALK_Z = 25.0;
const ROAD_CENTER_Z = (ROAD_NEAR_Z + ROAD_FAR_Z) * 0.5;
const ROAD_WIDTH = ROAD_FAR_Z - ROAD_NEAR_Z;
const LANE_NEAR_Z = 16.85;
const LANE_FAR_Z = 20.75;
const CROSSWALK_START_X = WORLD.doorMinX - 10.5;
const TABBY_Z = ZONES.customerEntry.z + 0.45;
const ROAD_SPAN_X = 140;
const LOOP_MIN_X = -62;
const LOOP_MAX_X = 62;

const ROAD_TOP_Y = -0.02;
const MARKING_Y = -0.013;
const CROSSWALK_Y = -0.011;
const SIDEWALK_TOP_Y = 0.02;

interface Vehicle {
  root: THREE.Group;
  wheels: THREE.Group[];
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

type RGB = [number, number, number];
/** color 0..255, h = height 0..1, rough 0..1 */
interface Sample { c: RGB; k: number; h: number; rough: number; }
interface Maps { map: THREE.CanvasTexture; normalMap: THREE.CanvasTexture; roughnessMap: THREE.CanvasTexture; }

function hash2(x: number, y: number): number {
  let n = Math.imul(x, 374761393) + Math.imul(y, 668265263);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

/** Tileable value noise. */
function noise(u: number, v: number, f: number): number {
  const x = u * f;
  const y = v * f;
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const tx = THREE.MathUtils.smoothstep(x - x0, 0, 1);
  const ty = THREE.MathUtils.smoothstep(y - y0, 0, 1);
  const at = (i: number, j: number): number => hash2(((i % f) + f) % f, ((j % f) + f) % f);
  return THREE.MathUtils.lerp(
    THREE.MathUtils.lerp(at(x0, y0), at(x0 + 1, y0), tx),
    THREE.MathUtils.lerp(at(x0, y0 + 1), at(x0 + 1, y0 + 1), tx),
    ty,
  );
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
  const scratch = new Set<THREE.BufferGeometry>(); // merge sources, freed after building

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.add(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    materials.add(m);
    return m;
  };
  const std = (p: THREE.MeshStandardMaterialParameters): THREE.MeshStandardMaterial =>
    trackMat(new THREE.MeshStandardMaterial(p));
  const color = (c: number, roughness = 0.85, metalness = 0): THREE.MeshStandardMaterial =>
    std({ color: c, roughness, metalness });

  // ---- Canvas textures ----
  const canvasTex = (
    w: number,
    h: number,
    draw: (ctx: CanvasRenderingContext2D) => void,
    colorSpace: THREE.ColorSpace = THREE.SRGBColorSpace,
  ): THREE.CanvasTexture => {
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Could not initialize 2D context for neighborhood texture.');
    draw(ctx);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = colorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.anisotropy = 8;
    textures.add(tex);
    return tex;
  };

  const pbr = (size: number, strength: number, paint: (u: number, v: number) => Sample): Maps => {
    const heights = new Float32Array(size * size);
    const albedo = new ImageData(size, size);
    const rough = new ImageData(size, size);
    const normal = new ImageData(size, size);
    for (let y = 0; y < size; y += 1) {
      for (let x = 0; x < size; x += 1) {
        const s = paint(x / size, y / size);
        const i = y * size + x;
        heights[i] = s.h;
        albedo.data.set([s.c[0] * s.k, s.c[1] * s.k, s.c[2] * s.k, 255], i * 4);
        const q = s.rough * 255;
        rough.data.set([q, q, q, 255], i * 4);
      }
    }
    const at = (x: number, y: number): number =>
      heights[((y + size) % size) * size + ((x + size) % size)] ?? 0;
    const n = new THREE.Vector3();
    for (let y = 0; y < size; y += 1) {
      for (let x = 0; x < size; x += 1) {
        n.set((at(x - 1, y) - at(x + 1, y)) * strength, (at(x, y + 1) - at(x, y - 1)) * strength, 1).normalize();
        normal.data.set([(n.x + 1) * 127.5, (n.y + 1) * 127.5, (n.z + 1) * 127.5, 255], (y * size + x) * 4);
      }
    }
    const put = (img: ImageData) => (ctx: CanvasRenderingContext2D) => ctx.putImageData(img, 0, 0);
    return {
      map: canvasTex(size, size, put(albedo)),
      normalMap: canvasTex(size, size, put(normal), THREE.NoColorSpace),
      roughnessMap: canvasTex(size, size, put(rough), THREE.NoColorSpace),
    };
  };

  const textMat = (text: string, bg: string, fg: string, w = 512, h = 128): THREE.MeshStandardMaterial =>
    std({
      roughness: 0.45,
      map: canvasTex(w, h, (ctx) => {
        ctx.fillStyle = bg;
        ctx.fillRect(0, 0, w, h);
        ctx.strokeStyle = fg;
        ctx.lineWidth = 6;
        ctx.strokeRect(8, 8, w - 16, h - 16);
        ctx.fillStyle = fg;
        ctx.font = `800 ${Math.round(h * 0.4)}px "Segoe UI", system-ui, sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(text, w / 2, h / 2, w - 40);
      }),
    });

  // ---- Geometry helpers ----
  const put = (
    parent: THREE.Object3D,
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    x = 0,
    y = 0,
    z = 0,
  ): THREE.Mesh => {
    scratch.add(geo);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(x, y, z);
    parent.add(mesh);
    return mesh;
  };

  /** Box with UVs in world units: `tile` metres per texture repeat. */
  const box = (
    parent: THREE.Object3D,
    mat: THREE.Material,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    tile = 2,
  ): THREE.Mesh => {
    const geo = new THREE.BoxGeometry(w, h, d);
    const uv = geo.getAttribute('uv');
    const nor = geo.getAttribute('normal');
    for (let i = 0; i < uv.count; i += 1) {
      const su = Math.abs(nor.getX(i)) > 0.5 ? d : w;
      const sv = Math.abs(nor.getY(i)) > 0.5 ? d : h;
      uv.setXY(i, (uv.getX(i) * su) / tile, (uv.getY(i) * sv) / tile);
    }
    return put(parent, geo, mat, x, y, z);
  };

  const cyl = (
    parent: THREE.Object3D,
    mat: THREE.Material,
    x: number,
    y: number,
    z: number,
    top: number,
    bottom: number,
    h: number,
    seg = 12,
  ): THREE.Mesh => put(parent, new THREE.CylinderGeometry(top, bottom, h, seg), mat, x, y, z);

  /** Merge every mesh under `source` into one mesh per material. */
  const bake = (source: THREE.Group, receiveShadow = false): THREE.Group => {
    source.updateMatrixWorld(true);
    const buckets = new Map<THREE.Material, THREE.BufferGeometry[]>();
    source.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;
      const src = obj.geometry as THREE.BufferGeometry;
      const geo = src.index ? src.toNonIndexed() : src.clone();
      geo.applyMatrix4(obj.matrixWorld);
      const mat = obj.material as THREE.Material;
      const list = buckets.get(mat);
      if (list) list.push(geo);
      else buckets.set(mat, [geo]);
    });
    const out = new THREE.Group();
    for (const [mat, list] of buckets) {
      const merged = mergeGeometries(list, false);
      for (const g of list) g.dispose();
      if (!merged) continue;
      const mesh = new THREE.Mesh(trackGeo(merged), mat);
      mesh.receiveShadow = receiveShadow;
      out.add(mesh);
    }
    return out;
  };

  // ---- Surface maps ----
  const roadMaps = pbr(512, 1.6, (u, v) => {
    const grit = hash2(Math.floor(u * 512), Math.floor(v * 512));
    const patch = noise(u, v, 7);
    const z = ROAD_NEAR_Z + v * ROAD_WIDTH;
    let wear = 0;
    for (const lane of [LANE_NEAR_Z, LANE_FAR_Z]) {
      for (const side of [-0.76, 0.76]) wear = Math.max(wear, 1 - Math.abs(z - lane - side) / 0.35);
    }
    return { c: [62, 65, 70], k: 0.82 + grit * 0.24 + patch * 0.12 - wear * 0.14, h: grit, rough: 0.95 - wear * 0.2 };
  });
  const pavingMaps = pbr(256, 2.5, (u, v) => {
    const joint = (u * 2) % 1 < 0.018 || (v * 2) % 1 < 0.018;
    const speck = noise(u, v, 96);
    const tone = 0.93 + hash2(Math.floor(u * 2), Math.floor(v * 2)) * 0.1;
    return joint
      ? { c: [118, 114, 106], k: 1, h: 0, rough: 0.98 }
      : { c: [196, 191, 180], k: tone * (0.93 + speck * 0.12), h: 0.7 + speck * 0.15, rough: 0.85 };
  });
  const brickMaps = pbr(256, 2.5, (u, v) => {
    const row = Math.floor(v * 24);
    const x = u * 8 + (row % 2) * 0.5;
    const grain = noise(u, v, 96);
    const mortar = (v * 24) % 1 < 0.14 || x % 1 < 0.05;
    return mortar
      ? { c: [196, 185, 168], k: 0.95 + grain * 0.1, h: 0.1, rough: 0.95 }
      : { c: [164, 86, 62], k: 0.8 + hash2(Math.floor(x) % 8, row) * 0.3 + grain * 0.1, h: 0.8, rough: 0.82 };
  });
  const stoneMaps = pbr(256, 3, (u, v) => {
    const row = Math.floor(v * 6);
    const x = u * 3 + (row % 2) * 0.5;
    const cloud = noise(u, v, 24);
    const joint = (v * 6) % 1 < 0.05 || x % 1 < 0.02;
    return joint
      ? { c: [128, 120, 106], k: 1, h: 0, rough: 0.95 }
      : { c: [205, 193, 168], k: 0.86 + cloud * 0.18 + hash2(Math.floor(x) % 3, row) * 0.08, h: 0.6 + cloud * 0.3, rough: 0.8 };
  });
  const stuccoMaps = pbr(256, 1.8, (u, v) => {
    const g = noise(u, v, 128);
    return { c: [244, 240, 232], k: 0.88 + noise(u, v, 8) * 0.08 + g * 0.05, h: g, rough: 0.92 };
  });

  const barkMaps = pbr(128, 3, (u, v) => {
    const ridge = noise(u, v * 0.25, 32);
    return { c: [112, 82, 58], k: 0.6 + ridge * 0.7, h: ridge, rough: 0.95 };
  });
  const leafMaps = pbr(128, 3, (u, v) => {
    const leaf = noise(u, v, 24);
    return { c: [255, 255, 255], k: 0.55 + leaf * 0.55, h: leaf, rough: 0.8 };
  });

  const asphaltMat = std({ ...roadMaps });
  const roadMap = [roadMaps.map, roadMaps.normalMap, roadMaps.roughnessMap];
  for (const t of roadMap) t.repeat.set(ROAD_SPAN_X / ROAD_WIDTH, 1);
  const sidewalkMat = std({ ...pavingMaps });
  const curbMat = color(0xd6d1c6, 0.8);
  const paint = (c: number): THREE.MeshStandardMaterial =>
    std({ color: c, roughness: 0.7, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  const markingMat = paint(0xe9e6da);
  const yellowMat = paint(0xe2b64a);
  const metalMat = color(0x1f2a37, 0.45, 0.7);
  const chromeMat = color(0xd5dbe3, 0.18, 1);
  const rubberMat = color(0x121212, 0.92);
  const woodMat = color(0x7a4d2c, 0.65);
  const trimMat = color(0xd9d0bd, 0.75);
  const mullionMat = color(0x252d36, 0.5, 0.4);

  // ---- Ground, road, sidewalks, curbs ----
  const ground = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(240, 240)), color(0x374151, 0.95));
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.07;
  ground.receiveShadow = true;
  group.add(ground);

  const road = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(ROAD_SPAN_X, ROAD_WIDTH)), asphaltMat);
  road.rotation.x = -Math.PI / 2;
  road.position.set(0, ROAD_TOP_Y, ROAD_CENTER_Z);
  road.receiveShadow = true;
  group.add(road);

  const street = new THREE.Group();
  for (const sx of [-23, 23]) box(street, sidewalkMat, sx, -0.04, 11.75, 18, 0.1, 5.5);
  box(street, sidewalkMat, 0, -0.03, FAR_SIDEWALK_Z, ROAD_SPAN_X, 0.1, 4);

  // Beveled curb: a chamfered profile extruded along the street.
  const curbShape = new THREE.Shape();
  curbShape.moveTo(-0.14, -0.06);
  curbShape.lineTo(0.14, -0.06);
  curbShape.lineTo(0.14, 0.07);
  curbShape.lineTo(0.1, 0.1);
  curbShape.lineTo(-0.1, 0.1);
  curbShape.lineTo(-0.14, 0.07);
  for (const cz of [NEAR_CURB_Z, FAR_CURB_Z]) {
    for (let x = -70; x < 70; x += 2) {
      const geo = new THREE.ExtrudeGeometry(curbShape, { depth: 1.98, bevelEnabled: false });
      put(street, geo, curbMat, x, 0, cz).rotation.y = Math.PI / 2;
    }
  }
  box(street, curbMat, 0, -0.04, (NEAR_CURB_Z + 0.14 + ROAD_NEAR_Z) / 2, ROAD_SPAN_X, 0.04, 0.14);

  // Markings
  const stripe = (mat: THREE.Material, x: number, y: number, z: number, w: number, d: number): void => {
    box(street, mat, x, y, z, w, 0.004, d);
  };
  const crossEndX = CROSSWALK_START_X + 5 * 0.72;
  for (let x = -64; x <= 64; x += 5.2) {
    if (x > CROSSWALK_START_X - 2.4 && x < crossEndX + 2.4) continue;
    stripe(yellowMat, x, MARKING_Y, ROAD_CENTER_Z, 2.4, 0.13);
  }
  stripe(markingMat, 0, MARKING_Y, ROAD_NEAR_Z + 0.28, ROAD_SPAN_X, 0.1);
  stripe(markingMat, 0, MARKING_Y, ROAD_FAR_Z - 0.28, ROAD_SPAN_X, 0.1);
  for (let i = 0; i < 6; i += 1) {
    stripe(markingMat, CROSSWALK_START_X + i * 0.72, CROSSWALK_Y, ROAD_CENTER_Z, 0.46, ROAD_WIDTH - 0.7);
  }
  stripe(markingMat, CROSSWALK_START_X - 0.8, MARKING_Y, LANE_NEAR_Z, 0.28, 3.4);
  stripe(markingMat, crossEndX + 0.8, MARKING_Y, LANE_FAR_Z, 0.28, 3.4);

  // Storm drain grates in the gutters
  for (const gx of [-27, -8, 14, 32]) {
    for (const gz of [ROAD_NEAR_Z + 0.02, ROAD_FAR_Z - 0.14]) {
      box(street, metalMat, gx, -0.015, gz, 0.7, 0.01, 0.24);
      for (let i = -3; i <= 3; i += 1) box(street, rubberMat, gx + i * 0.09, -0.008, gz, 0.035, 0.006, 0.19);
    }
  }
  group.add(bake(street, true));

  // ---- Street props ----
  const props = new THREE.Group();
  const lensMat = std({ color: 0xfff4d8, emissive: 0xffedc8, emissiveIntensity: 1.35, roughness: 0.2 });
  const lampSpots: Array<[number, number]> = [
    [-15.5, 14.35], [-6.5, 14.35], [10.5, 14.35], [19.5, 14.35],
    [-17.5, 23.35], [-7.5, 23.35], [8.5, 23.35], [18.5, 23.35],
  ];
  for (const [lx, lz] of lampSpots) {
    const f = lz < 18 ? 1 : -1;
    cyl(props, metalMat, lx, 0.22, lz, 0.13, 0.18, 0.4);
    cyl(props, metalMat, lx, 2.05, lz, 0.055, 0.095, 3.7);
    const arm = new THREE.QuadraticBezierCurve3(
      new THREE.Vector3(0, 3.85, 0),
      new THREE.Vector3(0, 4.65, 0.1 * f),
      new THREE.Vector3(0, 4.3, 0.95 * f),
    );
    put(props, new THREE.TubeGeometry(arm, 16, 0.045, 8), metalMat, lx, 0, lz);
    cyl(props, metalMat, lx, 4.23, lz + 0.95 * f, 0.07, 0.22, 0.18);
    put(props, new THREE.SphereGeometry(0.14, 12, 8), lensMat, lx, 4.13, lz + 0.95 * f).scale.y = 0.55;
  }

  // Bench: slatted timber on metal frames
  for (let i = 0; i < 3; i += 1) {
    box(props, woodMat, -12.6, 0.49, 13.04 + i * 0.17, 1.7, 0.05, 0.14);
    box(props, woodMat, -12.6, 0.68 + i * 0.16, 12.95, 1.7, 0.13, 0.04);
  }
  for (const bx of [-13.3, -11.9]) {
    for (const bz of [13.0, 13.4]) box(props, metalMat, bx, 0.25, bz, 0.06, 0.48, 0.06);
    box(props, metalMat, bx, 0.45, 13.2, 0.07, 0.05, 0.5);
    box(props, metalMat, bx, 0.74, 12.92, 0.06, 0.58, 0.05);
  }
  // Slatted trash bin
  cyl(props, rubberMat, -13.9, 0.42, 13.2, 0.21, 0.19, 0.78);
  for (let i = 0; i < 14; i += 1) {
    const a = (i / 14) * Math.PI * 2;
    box(props, metalMat, -13.9 + Math.cos(a) * 0.235, 0.43, 13.2 + Math.sin(a) * 0.235, 0.04, 0.76, 0.04);
  }
  cyl(props, chromeMat, -13.9, 0.85, 13.2, 0.2, 0.27, 0.1);
  // Bollards, well clear of the door and DELIVERY SPOT
  for (const bx of [-19, -17.8, 12.2, 13.4, 14.6]) {
    cyl(props, metalMat, bx, 0.4, 14.25, 0.075, 0.095, 0.76);
    cyl(props, chromeMat, bx, 0.68, 14.25, 0.083, 0.083, 0.07);
    put(props, new THREE.SphereGeometry(0.085, 10, 6), metalMat, bx, 0.8, 14.25);
  }
  // Signs (faces readable from both sides)
  const sign = (text: string, bg: string, x: number, y: number, z: number, w: number): void => {
    const mat = textMat(text, bg, '#f8fafc');
    cyl(props, chromeMat, x, y / 2 + 0.1, z, 0.04, 0.05, y);
    box(props, metalMat, x, y, z, w + 0.06, w / 4 + 0.06, 0.04);
    put(props, new THREE.PlaneGeometry(w, w / 4), mat, x, y, z + 0.025);
    put(props, new THREE.PlaneGeometry(w, w / 4), mat, x, y, z - 0.025).rotation.y = Math.PI;
  };
  sign('OAK AVENUE', '#1e5631', -14.6, 3.05, 14.35, 1.4);
  sign('BUS STOP', '#1d4ed8', -3.6, 2.55, 24.1, 1.0);

  // Trees: bark trunk, branches, clustered leaf crowns
  const barkMat = std({ ...barkMaps });
  const leafMats = [0x5a9a56, 0x3f7d4b, 0x6ea852, 0x4a8a5c].map((c) =>
    std({ ...leafMaps, color: c }),
  );
  const clumpGeo = trackGeo(new THREE.IcosahedronGeometry(1, 2));
  const cp = clumpGeo.getAttribute('position');
  for (let i = 0; i < cp.count; i += 1) {
    const x = cp.getX(i);
    const y = cp.getY(i);
    const z = cp.getZ(i);
    const k = 0.82 + hash2(Math.round(x * 97) + Math.round(z * 31), Math.round(y * 89)) * 0.34;
    cp.setXYZ(i, x * k, y * k, z * k);
  }
  clumpGeo.computeVertexNormals();
  const clumps: Array<[number, number, number, number]> = [
    [0, 2.75, 0, 0.8], [0.62, 2.5, 0.15, 0.55], [-0.6, 2.55, -0.1, 0.6], [0.1, 2.5, 0.6, 0.55],
    [-0.1, 2.55, -0.62, 0.55], [0.3, 3.35, -0.2, 0.6], [-0.35, 3.2, 0.25, 0.55],
  ];
  const treeSpots: Array<[number, number, number]> = [
    [-18.5, 12.6, 1.0], [17.5, 12.4, 0.95], [-22.0, 25.5, 1.15], [-11.0, 25.6, 1.0],
    [12.5, 25.5, 1.1], [22.5, 25.4, 0.95], [-16.2, 2.0, 0.9], [16.4, 1.5, 0.9],
  ];
  treeSpots.forEach(([tx, tz, scale], idx) => {
    const tree = new THREE.Group();
    tree.position.set(tx, SIDEWALK_TOP_Y, tz);
    tree.scale.setScalar(scale);
    tree.rotation.y = idx * 1.7;
    cyl(tree, barkMat, 0, 1.1, 0, 0.1, 0.19, 2.2, 10);
    for (const side of [-1, 1]) {
      cyl(tree, barkMat, side * 0.26, 2.2, 0, 0.04, 0.08, 0.9, 6).rotation.z = -side * 0.65;
    }
    box(tree, metalMat, 0, 0.01, 0, 0.9, 0.02, 0.9);
    const leaf = leafMats[idx % leafMats.length] ?? barkMat;
    for (const [x, y, z, r] of clumps) {
      const m = new THREE.Mesh(clumpGeo, leaf);
      m.position.set(x, y, z);
      m.scale.setScalar(r);
      m.rotation.set(x * 3, y * 2, z * 3);
      tree.add(m);
    }
    props.add(tree);
  });
  group.add(bake(props));

  // ---- Buildings ----
  const city = new THREE.Group();
  const wallMats = [
    std({ ...brickMaps }),
    std({ ...stoneMaps }),
    std({ ...stuccoMaps, color: 0xe3b999 }),
    std({ ...stuccoMaps, color: 0xaeb4b3 }), // concrete
  ];
  const paneMat = std({ color: 0x1d2d3c, roughness: 0.06, metalness: 0.6 });
  const litMat = std({ color: 0xf3d9a4, emissive: 0xffc878, emissiveIntensity: 0.55, roughness: 0.3 });
  const blindMat = color(0xd8d2c4, 0.9);
  const roofMat = color(0x4e5661, 0.9);
  const hvacMat = color(0xaab2bb, 0.5, 0.6);
  const awningMats = ['#a93f35', '#27607d', '#b57a2c', '#346b50'].map((c) =>
    std({
      roughness: 0.9,
      map: canvasTex(128, 32, (ctx) => {
        for (let i = 0; i < 8; i += 1) {
          ctx.fillStyle = i % 2 ? '#efe7d6' : c;
          ctx.fillRect(i * 16, 0, 16, 32);
        }
      }),
    }),
  );
  const shopSigns = ['BOOKS & CO', 'GREEN GROCER', 'BAKERY', 'FLORIST', 'PHARMACY'].map((t) =>
    textMat(t, '#1f2933', '#f3e7c9'),
  );

  let shopIndex = 0;
  const addBuilding = (
    x: number,
    z: number,
    w: number,
    d: number,
    h: number,
    style: number,
    frontAxis: 'z-' | 'x-' | 'x+',
  ): void => {
    const b = new THREE.Group();
    b.position.set(x, SIDEWALK_TOP_Y, z);
    b.rotation.y = frontAxis === 'z-' ? Math.PI : frontAxis === 'x+' ? Math.PI / 2 : -Math.PI / 2;
    const width = frontAxis === 'z-' ? w : d;
    const depth = frontAxis === 'z-' ? d : w;
    const front = depth / 2;
    const wall = wallMats[style % wallMats.length] ?? trimMat;
    const awning = awningMats[style % awningMats.length] ?? trimMat;

    box(b, wall, 0, h / 2, 0, width, h, depth);
    // Cornice, parapet and floor band
    box(b, trimMat, 0, h - 0.15, 0, width + 0.45, 0.18, depth + 0.45);
    box(b, trimMat, 0, h + 0.02, 0, width + 0.25, 0.16, depth + 0.25);
    box(b, roofMat, 0, h + 0.25, 0, width, 0.3, depth);
    box(b, trimMat, 0, 3.55, front + 0.08, width + 0.1, 0.22, 0.16);

    // Upper-floor windows: protruding surrounds leave the glass recessed
    const cols = Math.floor(width / 2.5);
    const floors = Math.floor((h - 4) / 2.6);
    for (let r = 0; r < floors; r += 1) {
      for (let c = 0; c < cols; c += 1) {
        const wx = (c - (cols - 1) / 2) * (width / cols);
        const wy = 5 + r * 2.6;
        const seed = hash2(c + style * 13 + shopIndex * 7, r);
        box(b, seed > 0.68 ? litMat : paneMat, wx, wy, front + 0.02, 1.2, 1.6, 0.02);
        if (seed > 0.35) {
          const drop = 0.25 + seed * 0.45;
          box(b, blindMat, wx, wy + 0.8 - drop / 2, front + 0.035, 1.14, drop, 0.01);
        }
        box(b, mullionMat, wx, wy, front + 0.05, 0.06, 1.6, 0.03);
        box(b, mullionMat, wx, wy + 0.15, front + 0.05, 1.2, 0.06, 0.03);
        for (const sx of [-0.68, 0.68]) box(b, trimMat, wx + sx, wy, front + 0.1, 0.16, 1.6, 0.2);
        box(b, trimMat, wx, wy + 0.9, front + 0.12, 1.66, 0.2, 0.24);
        box(b, trimMat, wx, wy - 0.86, front + 0.16, 1.7, 0.12, 0.32);
      }
    }

    // Shopfront: framed glass, door, signboard, fabric awning
    const shopW = width * 0.86;
    box(b, mullionMat, 0, 1.3, front + 0.03, shopW, 2.6, 0.06);
    const bays = Math.floor(shopW / 1.8);
    const bayW = shopW / bays;
    for (let i = 0; i < bays; i += 1) {
      const bx = (i - (bays - 1) / 2) * bayW;
      const door = i === Math.floor(bays / 2);
      box(b, paneMat, bx, door ? 1.18 : 1.45, front + 0.07, door ? 1 : bayW - 0.14, door ? 2.2 : 1.9, 0.02);
      if (door) box(b, chromeMat, bx + 0.34, 1.1, front + 0.11, 0.05, 0.5, 0.04);
    }
    const signMat = shopSigns[shopIndex % shopSigns.length] ?? trimMat;
    put(b, new THREE.PlaneGeometry(4, 0.55), signMat, 0, 3.15, front + 0.17);
    box(b, awning, 0, 2.72, front + 0.56, shopW, 0.06, 1.15, 3).rotation.x = 0.28;
    box(b, awning, 0, 2.46, front + 1.11, shopW, 0.22, 0.03, 3);

    // Rooftop HVAC and pipes
    for (const sx of [-width * 0.22, width * 0.2]) {
      box(b, hvacMat, sx, h + 0.75, -1, 1.6, 0.8, 1.2);
      cyl(b, roofMat, sx, h + 1.18, -1, 0.42, 0.42, 0.06);
      cyl(b, hvacMat, sx + 1.1, h + 1.0, 0.4, 0.09, 0.09, 1.4, 8);
    }
    shopIndex += 1;
    city.add(b);
  };

  addBuilding(-28, 32.5, 13, 9, 11, 0, 'z-');
  addBuilding(-14, 33.5, 12, 10, 14, 1, 'z-');
  addBuilding(-1.5, 32.0, 11, 9, 9.5, 2, 'z-');
  addBuilding(11.5, 33.0, 12, 10, 13, 3, 'z-');
  addBuilding(25, 32.5, 13, 9, 10.5, 0, 'z-');
  addBuilding(38, 33.5, 12, 10, 15, 1, 'z-');
  addBuilding(-21.5, 3.0, 11, 15, 12, 3, 'x+');
  addBuilding(-21.5, -12.0, 11, 11, 9, 0, 'x+');
  addBuilding(21.5, 3.0, 11, 15, 13.5, 2, 'x-');
  addBuilding(21.5, -12.0, 11, 11, 10, 1, 'x-');

  // Distant skyline, softened by scene fog
  const distantMat = std({
    roughness: 0.8,
    map: canvasTex(128, 128, (ctx) => {
      ctx.fillStyle = '#a7b4c3';
      ctx.fillRect(0, 0, 128, 128);
      ctx.fillStyle = '#72849a';
      for (let y = 8; y < 128; y += 32) for (let x = 8; x < 128; x += 32) ctx.fillRect(x, y, 14, 18);
    }),
  });
  const distant: Array<[number, number, number, number, number]> = [
    [-42, 52, 14, 10, 19], [-22, 55, 12, 10, 22], [0, 58, 16, 10, 18], [22, 54, 13, 10, 24],
    [44, 52, 15, 10, 20], [-46, 24, 12, 14, 16], [46, 24, 12, 14, 17],
  ];
  for (const [x, z, w, d, h] of distant) {
    box(city, distantMat, x, h / 2 - 0.05, z, w, h, d, 8);
    box(city, distantMat, x, h + 0.8, z, w * 0.5, 1.6, d * 0.5, 8);
  }
  group.add(bake(city));

  // ---- Vehicles ----
  const carPaint = (c: number, metalness: number): THREE.MeshPhysicalMaterial =>
    trackMat(new THREE.MeshPhysicalMaterial({
      color: c, metalness, roughness: 0.34, clearcoat: 1, clearcoatRoughness: 0.1,
    }));
  const slate = carPaint(0x3b4a5a, 0.7);
  const silver = carPaint(0xb8c0c8, 0.85);
  const midnight = carPaint(0x14284b, 0.65);
  const crimson = carPaint(0x8f1423, 0.55);
  const pearl = carPaint(0xebe9e2, 0.25);
  const forest = carPaint(0x1d4a34, 0.55);
  const glassMat = trackMat(new THREE.MeshPhysicalMaterial({
    color: 0x0e1a24, roughness: 0.05, metalness: 0.4, clearcoat: 1, clearcoatRoughness: 0.05,
  }));
  const headMat = std({ color: 0xfff6e0, emissive: 0xfff1d0, emissiveIntensity: 1.35, roughness: 0.15 });
  const tailMat = std({ color: 0x7a0a0a, emissive: 0xff1a12, emissiveIntensity: 1.4, roughness: 0.2 });
  const plateMat = textMat('MH 26 CF 2026', '#f4f4ef', '#111827', 256, 64);
  const brandMat = textMat('BEAN & CO.  CAFÉ DELIVERY', '#f1ead9', '#5a3418', 512, 160);
  const shadowMat = trackMat(new THREE.MeshBasicMaterial({
    transparent: true,
    depthWrite: false,
    map: canvasTex(64, 64, (ctx) => {
      const g = ctx.createRadialGradient(32, 32, 8, 32, 32, 32);
      g.addColorStop(0, 'rgba(0,0,0,0.6)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 64, 64);
    }),
  }));
  const shadowGeo = trackGeo(new THREE.PlaneGeometry(1, 1));
  shadowGeo.rotateX(-Math.PI / 2);

  // Shared wheel: tyre, alloy spokes, brake disc and hub (axle along Z)
  const wheelSrc = new THREE.Group();
  put(wheelSrc, new THREE.TorusGeometry(0.25, 0.09, 10, 24), rubberMat);
  cyl(wheelSrc, metalMat, 0, 0, 0, 0.2, 0.2, 0.1, 20).rotation.x = Math.PI / 2;
  for (const z of [-0.075, 0.075]) {
    put(wheelSrc, new THREE.TorusGeometry(0.2, 0.018, 6, 24), chromeMat, 0, 0, z);
    for (let i = 0; i < 5; i += 1) box(wheelSrc, chromeMat, 0, 0, z, 0.39, 0.042, 0.025).rotation.z = (i * Math.PI) / 5;
    cyl(wheelSrc, chromeMat, 0, 0, z * 1.2, 0.06, 0.06, 0.03).rotation.x = Math.PI / 2;
  }
  const wheelProto = bake(wheelSrc);

  /** Side-profile shell extruded across the car's width, with rounded edges. */
  const shell = (parent: THREE.Object3D, mat: THREE.Material, shape: THREE.Shape, width: number, bevel = 0.07): void => {
    const geo = new THREE.ExtrudeGeometry(shape, {
      depth: width - bevel * 2,
      bevelThickness: bevel,
      bevelSize: bevel,
      bevelOffset: -bevel,
      bevelSegments: 3,
      curveSegments: 10,
    });
    geo.translate(0, 0, -(width - bevel * 2) / 2);
    put(parent, geo, mat);
  };
  const poly = (pts: Array<[number, number]>): THREE.Shape =>
    new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x, y)));

  const lamps = (body: THREE.Group, front: number, rear: number, y: number, half: number): void => {
    for (const s of [-1, 1]) {
      box(body, chromeMat, front - 0.02, y, s * half, 0.05, 0.17, 0.38);
      box(body, headMat, front + 0.01, y, s * half, 0.03, 0.11, 0.31);
    }
    box(body, tailMat, rear, y + 0.08, 0, 0.04, 0.07, half * 2 + 0.2);
    box(body, chromeMat, front - 0.01, y - 0.08, 0, 0.04, 0.2, 0.6);
    for (let i = 0; i < 3; i += 1) box(body, rubberMat, front + 0.015, y - 0.14 + i * 0.06, 0, 0.01, 0.03, 0.54);
    put(body, new THREE.PlaneGeometry(0.42, 0.11), plateMat, front + 0.03, y - 0.28, 0).rotation.y = Math.PI / 2;
    put(body, new THREE.PlaneGeometry(0.42, 0.11), plateMat, rear - 0.04, y - 0.16, 0).rotation.y = -Math.PI / 2;
  };

  const vehicles: Vehicle[] = [];
  const spawn = (
    body: THREE.Group,
    x: number,
    z: number,
    dir: 1 | -1,
    speed: number,
    axles: number[],
    track: number,
    radius: number,
    length: number,
  ): void => {
    const root = bake(body);
    root.position.set(x, ROAD_TOP_Y, z);
    if (dir === -1) root.rotation.y = Math.PI;
    const shadow = new THREE.Mesh(shadowGeo, shadowMat);
    shadow.position.y = 0.016;
    shadow.scale.set(length * 1.2, 1, 2.6);
    root.add(shadow);
    const wheels: THREE.Group[] = [];
    for (const wx of axles) {
      for (const wz of [-track, track]) {
        const w = wheelProto.clone();
        w.position.set(wx, radius, wz);
        w.scale.setScalar(radius / 0.34);
        root.add(w);
        wheels.push(w);
      }
    }
    group.add(root);
    vehicles.push({ root, wheels, wheelRadius: radius, speed, dir, wheelSpin: 0 });
  };

  const buildCar = (
    mat: THREE.Material,
    x: number,
    z: number,
    dir: 1 | -1,
    speed: number,
    kind: 'sedan' | 'hatch' | 'crossover',
  ): void => {
    const body = new THREE.Group();
    const lift = kind === 'crossover' ? 0.08 : 0;
    const lower = new THREE.Shape();
    lower.moveTo(-1.76, 0.28);
    lower.lineTo(-1.55, 0.28);
    lower.absarc(-1.12, 0.32, 0.43, Math.PI, 0, true);
    lower.lineTo(0.69, 0.28);
    lower.absarc(1.12, 0.32, 0.43, Math.PI, 0, true);
    lower.lineTo(1.72, 0.28);
    lower.quadraticCurveTo(1.82, 0.4, 1.8, 0.6);
    lower.quadraticCurveTo(1.78, 0.76 + lift, 1.45, 0.8 + lift);
    lower.lineTo(0.75, 0.93 + lift);
    lower.lineTo(-1.45, 0.98 + lift);
    lower.quadraticCurveTo(-1.8, 0.94 + lift, -1.8, 0.7);
    lower.lineTo(-1.76, 0.28);
    shell(body, mat, lower, 1.7, 0.09);

    const long = kind !== 'sedan';
    const top = 1.42 + lift;
    const back = long ? -1.3 : -0.72;
    const tail = long ? -1.7 : -1.32;
    shell(body, glassMat, poly([[0.8, 0.9 + lift], [0.18, top], [back, top], [tail, 0.93 + lift]]), 1.5);
    shell(body, mat, poly([[0.25, top - 0.03], [0.05, top + 0.08], [back + 0.1, top + 0.08], [back - 0.1, top - 0.03]]), 1.46, 0.05);
    for (const s of [-1, 1]) {
      box(body, mat, -0.33, (top + 0.93 + lift) / 2, s * 0.745, 0.1, top - 0.93 - lift, 0.03);
      box(body, mat, 0.62, 0.99 + lift, s * 0.92, 0.17, 0.13, 0.22);
      box(body, metalMat, 0.64, 0.95 + lift, s * 0.82, 0.06, 0.05, 0.1);
      box(body, chromeMat, -0.12, 0.83 + lift, s * 0.855, 0.2, 0.035, 0.02);
      box(body, metalMat, 0, 0.34, s * 0.82, 1.3, 0.1, 0.08);
    }
    for (const bx of [-1.77, 1.77]) box(body, rubberMat, bx, 0.36, 0, 0.1, 0.18, 1.6);
    lamps(body, 1.82, -1.83, 0.66, 0.56);
    spawn(body, x, z, dir, speed, [-1.12, 1.12], 0.77, 0.34, 3.7);
  };

  const buildVan = (mat: THREE.Material, x: number, z: number, dir: 1 | -1, speed: number): void => {
    const body = new THREE.Group();
    const cab = new THREE.Shape();
    cab.moveTo(0.95, 0.45);
    cab.lineTo(1.42, 0.45);
    cab.absarc(1.95, 0.45, 0.53, Math.PI, 0, true);
    cab.lineTo(2.68, 0.45);
    cab.quadraticCurveTo(2.78, 0.6, 2.74, 1.05);
    cab.quadraticCurveTo(2.7, 1.28, 2.45, 1.36);
    cab.lineTo(1.98, 2.08);
    cab.quadraticCurveTo(1.85, 2.22, 1.6, 2.22);
    cab.lineTo(0.95, 2.22);
    cab.lineTo(0.95, 0.45);
    shell(body, mat, cab, 1.96, 0.1);
    shell(body, glassMat, poly([[2.42, 1.42], [2.0, 2.04], [1.3, 2.04], [1.3, 1.42]]), 1.99, 0.03);
    shell(body, glassMat, poly([[2.47, 1.43], [2.02, 2.11], [1.98, 2.09], [2.43, 1.41]]), 1.7, 0.01);

    box(body, pearl, -1.1, 1.7, 0, 3.9, 1.6, 2.02);
    box(body, metalMat, -0.2, 0.72, 0, 3.6, 0.3, 1.5);
    box(body, chromeMat, -1.1, 2.52, 0, 3.94, 0.07, 2.06);
    box(body, chromeMat, -1.1, 0.9, 0, 3.94, 0.09, 2.06);
    box(body, metalMat, -3.06, 1.7, 0, 0.02, 1.5, 0.04); // rear door split
    for (const s of [-1, 1]) {
      for (let rx = -2.9; rx <= 0.71; rx += 0.6) box(body, pearl, rx, 1.7, s * 1.02, 0.05, 1.52, 0.03);
      const decal = put(body, new THREE.PlaneGeometry(2.7, 0.84), brandMat, -1.1, 1.75, s * 1.042);
      if (s < 0) decal.rotation.y = Math.PI;
      box(body, rubberMat, 2.25, 1.55, s * 1.14, 0.12, 0.34, 0.18);
      box(body, metalMat, 2.25, 1.45, s * 1.03, 0.06, 0.05, 0.14);
    }
    box(body, rubberMat, 2.73, 0.55, 0, 0.16, 0.26, 2);
    box(body, rubberMat, -3.05, 0.6, 0, 0.14, 0.18, 1.9);
    lamps(body, 2.77, -3.08, 0.86, 0.66);
    spawn(body, x, z, dir, speed, [-2.05, 1.95], 0.9, 0.43, 5.9);
  };

  // Near lane (+X), far lane (-X); equal speed per lane keeps spacing constant.
  buildCar(slate, -42, LANE_NEAR_Z, 1, 6.2, 'sedan');
  buildVan(forest, -8, LANE_NEAR_Z, 1, 6.2);
  buildCar(silver, 30, LANE_NEAR_Z, 1, 6.2, 'hatch');
  buildCar(crimson, -24, LANE_FAR_Z, -1, 6.8, 'crossover');
  buildVan(midnight, 24, LANE_FAR_Z, -1, 6.8);

  // ---- Animated life (shared unit primitives) ----
  const unitBox = trackGeo(new THREE.BoxGeometry(1, 1, 1));
  const sphereGeo = trackGeo(new THREE.SphereGeometry(0.5, 10, 8));
  const coneGeo = trackGeo(new THREE.ConeGeometry(1, 1, 6));
  const addBox = (
    parent: THREE.Object3D, material: THREE.Material,
    x: number, y: number, z: number, w: number, h: number, d: number,
  ): THREE.Mesh => {
    const mesh = new THREE.Mesh(unitBox, material);
    mesh.position.set(x, y, z);
    mesh.scale.set(w, h, d);
    parent.add(mesh);
    return mesh;
  };
  const ball = (
    parent: THREE.Object3D, material: THREE.Material,
    x: number, y: number, z: number, w: number, h: number, d: number,
  ): THREE.Mesh => {
    const mesh = addBox(parent, material, x, y, z, w, h, d);
    mesh.geometry = sphereGeo;
    return mesh;
  };

  const skinMats = [0xf2c6a0, 0xd9a078, 0x8d5524, 0xf7d6b5].map((c) => color(c, 0.78));
  const hairMats = [0x1f2937, 0x4b2e1e, 0x9a5b2c, 0x2b1b12].map((c) => color(c, 0.88));
  const jacketMats = [0x2563eb, 0xdc2626, 0x059669, 0x7c3aed, 0xd97706, 0x0f766e, 0xdb2777, 0x475569].map(
    (c) => color(c, 0.82),
  );
  const pantsMats = [0x1e293b, 0x334155, 0x3f3f46, 0x4c1d95].map((c) => color(c, 0.86));
  const toteMat = color(0xe7d3ad, 0.9);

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
    const jacket = jacketMats[style % jacketMats.length] ?? toteMat;
    const pants = pantsMats[style % pantsMats.length] ?? toteMat;
    const skin = skinMats[style % skinMats.length] ?? toteMat;
    const hair = hairMats[style % hairMats.length] ?? toteMat;

    addBox(root, jacket, 0, 1.16, 0, 0.44, 0.62, 0.26);
    ball(root, skin, 0, 1.66, 0, 0.34, 0.36, 0.34);
    ball(root, hair, 0, 1.76, -0.02, 0.36, 0.2, 0.36);
    const leftArm = addBox(root, jacket, -0.3, 1.18, 0, 0.14, 0.54, 0.15);
    const rightArm = addBox(root, jacket, 0.3, 1.18, 0, 0.14, 0.54, 0.15);
    const leftLeg = addBox(root, pants, -0.12, 0.43, 0, 0.16, 0.86, 0.17);
    const rightLeg = addBox(root, pants, 0.12, 0.43, 0, 0.16, 0.86, 0.17);
    if (style % 3 === 0) addBox(root, toteMat, 0.36, 0.86, 0.05, 0.22, 0.28, 0.12);

    let dogTail: THREE.Mesh | undefined;
    if (withDog) {
      const dog = new THREE.Group();
      dog.position.set(0.55, 0, -0.35);
      addBox(dog, pants, 0, 0.28, 0, 0.52, 0.28, 0.24);
      addBox(dog, pants, 0.28, 0.42, 0, 0.24, 0.24, 0.22);
      for (const dx of [-0.18, 0.18]) {
        for (const dz of [-0.08, 0.08]) addBox(dog, pants, dx, 0.1, dz, 0.08, 0.2, 0.08);
      }
      dogTail = addBox(dog, pants, -0.3, 0.4, 0, 0.2, 0.08, 0.08);
      root.add(dog);
    }

    root.position.set(axis === 'x' ? pos : fixed, SIDEWALK_TOP_Y, axis === 'x' ? fixed : pos);
    const yaw = axis === 'x' ? (dir > 0 ? Math.PI / 2 : -Math.PI / 2) : dir > 0 ? 0 : Math.PI;
    root.rotation.y = yaw;
    group.add(root);
    pedestrians.push({
      root, leftLeg, rightLeg, leftArm, rightArm,
      axis, fixed, pos, min, max, dir, speed, phase: style * 1.3, yaw, dogTail,
    });
  };

  addPedestrian('x', 24.5, -26, -32, 32, 1, 1.15, 0);
  addPedestrian('x', 25.2, 18, -32, 32, -1, 0.95, 2);
  addPedestrian('x', 24.1, -6, -32, 32, -1, 1.25, 4);
  addPedestrian('x', 25.4, 6, -32, 32, 1, 1.05, 6, true);
  addPedestrian('x', 24.3, 30, -32, 32, -1, 1.35, 1);
  addPedestrian('x', 13.15, -20, -30, -15.5, 1, 1.0, 3);
  addPedestrian('x', 13.15, 17, 14.5, 30, -1, 1.1, 5);
  addPedestrian('z', -15.6, -6, -8, 13, 1, 1.05, 7);
  addPedestrian('z', 15.6, 10, -8, 13, -1, 0.9, 1);

  const catFur = [0xf59e0b, 0x1e293b, 0xf8fafc].map((c) => color(c));
  const catAccent = color(0xf8fafc);
  const catNose = color(0xf472b6, 0.8);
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
    root.rotation.y = dir > 0 ? 0 : Math.PI; // the cat model faces +X
    const lounge = mode === 'lounge';
    const body = addBox(root, fur, 0, lounge ? 0.14 : 0.24, 0, 0.54, 0.26, 0.24);
    ball(root, fur, 0.34, lounge ? 0.24 : 0.38, 0, 0.24, 0.22, 0.24);
    for (const ez of [-0.08, 0.08]) {
      const ear = addBox(root, fur, 0.34, lounge ? 0.39 : 0.54, ez, 0.07, 0.14, 0.07);
      ear.geometry = coneGeo;
    }
    addBox(root, catNose, 0.46, lounge ? 0.22 : 0.36, 0, 0.04, 0.04, 0.05);
    for (const lx of [-0.18, 0.18]) {
      for (const lz of [-0.09, 0.09]) addBox(root, lounge ? fur : catAccent, lx, 0.07, lz, 0.08, 0.14, 0.08);
    }
    const tailPivot = new THREE.Group();
    tailPivot.position.set(-0.28, lounge ? 0.18 : 0.3, 0);
    addBox(tailPivot, fur, -0.12, 0.08, 0, 0.26, 0.07, 0.07);
    const tailTip = new THREE.Group();
    tailTip.position.set(-0.24, 0.08, 0);
    addBox(tailTip, fur, -0.08, 0.1, 0, 0.07, 0.22, 0.07);
    tailPivot.add(tailTip);
    root.add(tailPivot);
    group.add(root);
    cats.push({ root, tailPivot, tailTip, body, mode, posX: x, minX, maxX, dir, speed, phase });
  };
  const [tabby, tuxedo, calico] = catFur;
  if (tabby) addCat(tabby, -8.4, TABBY_Z, 'trot', -10.8, -6.6, 0.5, 1, 0.4);
  if (tuxedo) addCat(tuxedo, -11.5, 12.35, 'lounge', -11.5, -11.5, 0, 1, 1.7);
  if (calico) addCat(calico, 7.6, 24.85, 'sit', 5.4, 10.8, 0.32, -1, 2.9);

  const birdMat = color(0x94a3b8, 0.9);
  const beakMat = color(0xf59e0b, 0.8);
  const birds: Bird[] = [];
  const addBird = (x: number, z: number, phase: number): void => {
    const root = new THREE.Group();
    root.position.set(x, SIDEWALK_TOP_Y, z);
    ball(root, birdMat, 0, 0.09, 0, 0.22, 0.17, 0.16);
    const head = ball(root, birdMat, 0.09, 0.2, 0, 0.12, 0.12, 0.12);
    const beak = addBox(root, beakMat, 0.18, 0.19, 0, 0.035, 0.09, 0.035);
    beak.geometry = coneGeo;
    beak.rotation.z = -Math.PI / 2;
    group.add(root);
    birds.push({ root, head, phase });
  };
  addBird(-4.3, 25.35, 0.2);
  addBird(-3.6, 25.65, 1.4);
  addBird(-14.4, 13.45, 2.6);

  for (const g of scratch) g.dispose();
  scratch.clear();

  // ---- Frame update: zero allocations ----
  const update = (dt: number, elapsed: number): void => {
    const step = Math.min(Math.max(dt, 0), 0.05);

    for (let i = 0; i < vehicles.length; i += 1) {
      const v = vehicles[i];
      if (!v) continue;
      v.root.position.x += v.speed * v.dir * step;
      if (v.dir > 0 && v.root.position.x > LOOP_MAX_X) v.root.position.x -= LOOP_MAX_X - LOOP_MIN_X;
      else if (v.dir < 0 && v.root.position.x < LOOP_MIN_X) v.root.position.x += LOOP_MAX_X - LOOP_MIN_X;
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
      p.root.position.x = p.axis === 'x' ? p.pos : p.fixed;
      p.root.position.z = p.axis === 'x' ? p.fixed : p.pos;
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
          c.root.rotation.y = Math.PI;
        } else if (c.posX < c.minX) {
          c.posX = c.minX;
          c.dir = 1;
          c.root.rotation.y = 0;
        }
        c.root.position.x = c.posX;
        c.root.position.y = SIDEWALK_TOP_Y + Math.abs(Math.sin(c.phase)) * 0.02;
      } else {
        c.body.scale.y = 0.26 * (1 + Math.sin(elapsed * 2.4 + c.phase) * 0.035);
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
      b.head.position.y = 0.2 - peck * 0.06;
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