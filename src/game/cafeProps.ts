import * as THREE from 'three';
import type { SEAT_SPOTS } from './constants.ts';
import { createCafeMaterialLibrary } from './proceduralMaterials.ts';

type Mat = THREE.Material;
type V3 = [number, number, number];

// Shared geometry and prop-only materials, built once.
const geoCache = new Map<string, THREE.BufferGeometry>();
function geo(key: string, make: () => THREE.BufferGeometry): THREE.BufferGeometry {
  let g = geoCache.get(key);
  if (!g) {
    g = make();
    geoCache.set(key, g);
  }
  return g;
}

const std = (color: number, roughness: number, metalness = 0): THREE.MeshStandardMaterial =>
  new THREE.MeshStandardMaterial({ color, roughness, metalness, side: THREE.DoubleSide });
const ceramic = std(0xf6f1e7, 0.3);
const terracotta = std(0xc26e45, 0.82);
const soil = std(0x2c1d12, 0.95);
const stemMat = std(0x4d6b2f, 0.85);
const leafA = std(0x2f7d4d, 0.62);
const leafB = std(0x4a9a58, 0.62);
const brass = std(0xb98a3c, 0.35, 0.8);
const lining = std(0xf2d9a6, 0.5, 0.2);

function add(parent: THREE.Object3D, g: THREE.BufferGeometry, mat: Mat, pos: V3, rot: V3 = [0, 0, 0]): THREE.Mesh {
  const m = new THREE.Mesh(g, mat);
  m.position.set(...pos);
  m.rotation.set(...rot);
  m.castShadow = true;
  m.receiveShadow = true;
  parent.add(m);
  return m;
}

/** Beveled box with final size w x h x d, centred on its origin. */
function soft(w: number, h: number, d: number, r = 0.03): THREE.BufferGeometry {
  return geo(`soft:${w},${h},${d},${r}`, () => {
    const b = Math.min(r, w / 3, h / 3, d / 3);
    const x = w / 2 - b;
    const y = h / 2 - b;
    const c = Math.min(b * 2, x, y);
    const s = new THREE.Shape();
    s.moveTo(-x + c, -y);
    s.lineTo(x - c, -y);
    s.quadraticCurveTo(x, -y, x, -y + c);
    s.lineTo(x, y - c);
    s.quadraticCurveTo(x, y, x - c, y);
    s.lineTo(-x + c, y);
    s.quadraticCurveTo(-x, y, -x, y - c);
    s.lineTo(-x, -y + c);
    s.quadraticCurveTo(-x, -y, -x + c, -y);
    const g = new THREE.ExtrudeGeometry(s, {
      depth: d - b * 2, bevelThickness: b, bevelSize: b, bevelSegments: 2, curveSegments: 4,
    });
    g.center();
    return g;
  });
}

const cyl = (top: number, bottom: number, h: number, seg = 14): THREE.BufferGeometry =>
  geo(`cyl:${top},${bottom},${h},${seg}`, () => new THREE.CylinderGeometry(top, bottom, h, seg));
const torus = (r: number, tube: number, arc = Math.PI * 2): THREE.BufferGeometry =>
  geo(`torus:${r},${tube},${arc}`, () => new THREE.TorusGeometry(r, tube, 6, 18, arc));
const lathe = (key: string, pts: Array<[number, number]>): THREE.BufferGeometry =>
  geo(key, () => new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), 16));
const tube = (key: string, pts: V3[], r: number): THREE.BufferGeometry =>
  geo(key, () => new THREE.TubeGeometry(
    new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p))), 12, r, 8));

const cupGeo = (): THREE.BufferGeometry =>
  lathe('cup', [[0, 0], [0.028, 0], [0.042, 0.065], [0.035, 0.065], [0.024, 0.012], [0, 0.012]]);

// ---- Seating & tables ----
export function createDetailedSeatingFurniture(spot: (typeof SEAT_SPOTS)[number]): THREE.Group {
  const lib = createCafeMaterialLibrary();
  const metal = lib.darkMetal;
  const g = new THREE.Group();
  const { tableX: tx, tableY: ty, tableZ: tz } = spot;

  if (spot.style === 'booth') {
    add(g, soft(1.3, 0.08, 0.78, 0.025), lib.woodCounter, [tx, ty, tz]);
  } else {
    const r = spot.style === 'bistro' ? 0.52 : spot.style === 'lounge' ? 0.46 : 0.62;
    const wood = spot.style === 'bar' ? lib.woodTable : lib.woodCounter;
    add(g, cyl(r - 0.015, r - 0.015, 0.08, 18), wood, [tx, ty, tz]);
    add(g, torus(r - 0.02, 0.02), lib.woodTable, [tx, ty, tz], [Math.PI / 2, 0, 0]);
  }
  add(g, cyl(0.045, 0.075, ty), metal, [tx, ty / 2, tz]);
  add(g, lathe('foot', [[0, 0], [0.34, 0], [0.33, 0.025], [0.14, 0.05], [0.08, 0.12], [0, 0.12]]), metal, [tx, 0, tz]);
  add(g, soft(0.1, 0.08, 0.035, 0.008), ceramic, [tx + 0.22, ty + 0.08, tz - 0.16]); // menu tent

  const chair = new THREE.Group();
  chair.position.set(spot.x, 0, spot.z);
  chair.rotation.y = spot.facingYaw;
  g.add(chair);

  const legs = (x: number, z: number, h: number, mat: Mat): void => {
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        add(chair, cyl(0.028, 0.016, h, 10), mat, [sx * x, h / 2, sz * z], [-sz * 0.08, 0, sx * 0.08]);
      }
    }
  };

  if (spot.style === 'booth') {
    const fabric = lib.fabricChair(0xb45309);
    add(chair, soft(1.15, 0.42, 0.58, 0.05), fabric, [0, 0.21, -0.05]);
    add(chair, soft(1.08, 0.1, 0.48, 0.045), lib.fabricChair(0xe7dfd3), [0, 0.46, -0.03]);
    for (const x of [-0.38, 0, 0.38]) {
      add(chair, soft(0.37, 0.58, 0.16, 0.06), fabric, [x, 0.73, -0.29], [-0.08, 0, 0]);
    }
  } else if (spot.style === 'lounge') {
    const fabric = lib.fabricChair(0x3f6f5e);
    legs(0.3, 0.28, 0.13, lib.woodTable);
    add(chair, soft(0.76, 0.2, 0.7, 0.05), fabric, [0, 0.21, 0]);
    add(chair, soft(0.56, 0.13, 0.6, 0.055), fabric, [0, 0.37, 0.04]);
    add(chair, soft(0.76, 0.6, 0.18, 0.08), fabric, [0, 0.62, -0.29], [-0.12, 0, 0]);
    for (const x of [-0.34, 0.34]) add(chair, soft(0.14, 0.28, 0.68, 0.065), fabric, [x, 0.45, 0]);
    add(chair, soft(0.34, 0.24, 0.1, 0.045), lib.fabricChair(0xe7dfd3), [0, 0.57, -0.18], [-0.15, 0, 0]);
  } else if (spot.style === 'bar') {
    add(chair, lathe('pad', [[0, 0], [0.22, 0], [0.245, 0.04], [0.21, 0.08], [0, 0.085]]), lib.fabricChair(0xb45309), [0, 0.595, 0]);
    add(chair, cyl(0.035, 0.045, 0.6), lib.brushedSteel, [0, 0.3, 0]);
    add(chair, torus(0.18, 0.016), lib.brushedSteel, [0, 0.24, 0], [Math.PI / 2, 0, 0]);
    add(chair, soft(0.36, 0.014, 0.02, 0.004), lib.brushedSteel, [0, 0.24, 0]); // ring spoke
    add(chair, cyl(0.19, 0.22, 0.04, 18), metal, [0, 0.02, 0]);
  } else {
    legs(0.2, 0.2, 0.46, metal);
    add(chair, soft(0.5, 0.48, 0.08, 0.025), lib.woodTable, [0, 0.46, 0], [Math.PI / 2, 0, 0]);
    for (const x of [-0.21, 0.21]) add(chair, cyl(0.018, 0.022, 0.4, 10), metal, [x, 0.68, -0.21]);
    for (const x of [-0.07, 0.07]) add(chair, cyl(0.012, 0.012, 0.36, 8), metal, [x, 0.68, -0.22]);
    add(chair, torus(0.21, 0.028, Math.PI), lib.woodTable, [0, 0.84, -0.21]); // arched rail
  }
  return g;
}

// ---- Espresso machine (origin on counter surface, front = +z) ----
export function createDetailedEspressoMachine(): THREE.Group {
  const lib = createCafeMaterialLibrary();
  const steel = lib.brushedSteel;
  const dark = lib.darkMetal;
  const g = new THREE.Group();
  add(g, soft(0.95, 0.1, 0.62, 0.02), dark, [0, 0.05, 0]);
  add(g, soft(0.9, 0.52, 0.34, 0.04), steel, [0, 0.36, -0.12]);
  add(g, soft(0.92, 0.18, 0.5, 0.045), steel, [0, 0.54, -0.04]);
  for (const x of [-0.455, 0.455]) add(g, soft(0.04, 0.56, 0.46, 0.015), dark, [x, 0.37, -0.05]);
  // Cup-warmer rail
  for (const x of [-0.41, 0.41]) add(g, cyl(0.01, 0.01, 0.08, 8), steel, [x, 0.66, -0.2]);
  add(g, cyl(0.01, 0.01, 0.82, 8), steel, [0, 0.7, -0.2], [0, 0, Math.PI / 2]);
  for (const x of [-0.27, -0.09, 0.09, 0.27]) add(g, cupGeo(), ceramic, [x, 0.63, -0.08]);
  for (const x of [-0.22, 0.14]) {
    add(g, cyl(0.075, 0.065, 0.08), dark, [x, 0.41, 0.15]);
    add(g, cyl(0.055, 0.045, 0.045), steel, [x, 0.35, 0.15]);
    add(g, geo('handle', () => new THREE.CapsuleGeometry(0.022, 0.13, 4, 10)), dark,
      [x + 0.04, 0.33, 0.25], [Math.PI / 2, 0, -0.4]);
  }
  for (const x of [-0.14, 0.06]) {
    add(g, cyl(0.055, 0.055, 0.025, 18), dark, [x, 0.54, 0.215], [Math.PI / 2, 0, 0]);
    add(g, cyl(0.044, 0.044, 0.008, 18), ceramic, [x, 0.54, 0.23], [Math.PI / 2, 0, 0]);
    add(g, soft(0.006, 0.038, 0.004, 0.001), dark, [x + 0.008, 0.552, 0.237], [0, 0, -0.6]);
  }
  add(g, tube('wand', [[0, 0, 0], [0.04, -0.03, 0.08], [0.06, -0.14, 0.11], [0.065, -0.27, 0.12]], 0.014), steel, [0.33, 0.46, 0.14]);
  add(g, cyl(0.038, 0.038, 0.045), dark, [0.36, 0.55, 0.23], [Math.PI / 2, 0, 0]);
  add(g, soft(0.66, 0.012, 0.2, 0.004), dark, [-0.05, 0.106, 0.19]);
  for (let i = 0; i < 9; i += 1) add(g, soft(0.014, 0.012, 0.18, 0.003), steel, [-0.33 + i * 0.07, 0.117, 0.19]);
  return g;
}

// ---- Plants ----
function leafGeo(): THREE.BufferGeometry {
  return geo('leaf', () => {
    const s = new THREE.Shape();
    s.moveTo(0, 0);
    s.bezierCurveTo(0.16, 0.08, 0.14, 0.28, 0, 0.4);
    s.bezierCurveTo(-0.14, 0.28, -0.16, 0.08, 0, 0);
    const g = new THREE.ShapeGeometry(s, 8);
    const p = g.getAttribute('position');
    for (let i = 0; i < p.count; i += 1) {
      p.setZ(i, Math.abs(p.getX(i)) * 0.35 - p.getY(i) * p.getY(i) * 0.45); // fold + droop
    }
    g.computeVertexNormals();
    return g;
  });
}

function foliage(parent: THREE.Group, x: number, baseY: number, count: number, height: number, size: number): void {
  for (let i = 0; i < count; i += 1) {
    const stem = new THREE.Group();
    stem.position.set(x, baseY, 0);
    stem.rotation.y = i * 2.4; // golden angle
    const h = height * (0.45 + 0.55 * ((i * 0.37) % 1));
    add(stem, cyl(0.008, 0.014, h, 6), stemMat, [0, h / 2, 0.04], [0.09, 0, 0]);
    const leaf = add(stem, leafGeo(), i % 2 ? leafA : leafB, [0, h, 0.08], [0.55 + (i % 3) * 0.22, 0, 0]);
    leaf.scale.setScalar(size);
    parent.add(stem);
  }
}

export function createDetailedTallPlant(x: number, y: number, z: number): THREE.Group {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  add(g, lathe('pot', [[0, 0], [0.23, 0], [0.31, 0.48], [0.35, 0.49], [0.35, 0.57], [0.29, 0.57], [0.28, 0.5]]), terracotta, [0, 0, 0]);
  add(g, cyl(0.29, 0.29, 0.02), soil, [0, 0.5, 0]);
  foliage(g, 0, 0.5, 18, 1.15, 1.15);
  return g;
}

export function createDetailedPlanter(x: number, y: number, z: number): THREE.Group {
  const lib = createCafeMaterialLibrary();
  const g = new THREE.Group();
  g.position.set(x, y, z);
  add(g, soft(1.42, 0.54, 0.6, 0.02), lib.woodTable, [0, 0.29, 0]);
  for (let i = 0; i < 4; i += 1) {
    for (const sz of [-0.32, 0.32]) add(g, soft(1.46, 0.11, 0.035, 0.012), lib.woodCounter, [0, 0.09 + i * 0.14, sz]);
  }
  add(g, soft(1.36, 0.03, 0.54, 0.01), soil, [0, 0.57, 0]);
  for (const px of [-0.45, 0, 0.45]) foliage(g, px, 0.57, 8, 0.36, 0.7);
  return g;
}

// ---- Pendant lamp ----
export function createDetailedPendantLamp(x: number, z: number, glowMat: Mat): THREE.Group {
  const dark = createCafeMaterialLibrary().darkMetal;
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  add(g, cyl(0.09, 0.11, 0.05), dark, [0, 5.15, 0]);
  add(g, cyl(0.012, 0.012, 1.44, 8), dark, [0, 4.42, 0]);
  add(g, cyl(0.05, 0.06, 0.12), brass, [0, 3.68, 0]);
  const dome: Array<[number, number]> = [[0.34, 0], [0.32, 0.08], [0.24, 0.19], [0.12, 0.25], [0.05, 0.27]];
  add(g, lathe('dome', dome), dark, [0, 3.4, 0]).castShadow = false;
  add(g, lathe('domeIn', dome), lining, [0, 3.395, 0]).scale.set(0.95, 0.95, 0.95);
  add(g, lathe('bulb', [[0, 0], [0.06, 0.02], [0.08, 0.07], [0.055, 0.13], [0.03, 0.18], [0.03, 0.22]]), glowMat, [0, 3.4, 0]).castShadow = false;
  return g;
}