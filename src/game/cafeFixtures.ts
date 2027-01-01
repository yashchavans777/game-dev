import * as THREE from 'three';
import { ZONES } from './constants.ts';
import { createCafeMaterialLibrary } from './proceduralMaterials.ts';
import { createPcScreenTexture } from './signage.ts';

type V3 = [number, number, number];

function add(p: THREE.Object3D, geo: THREE.BufferGeometry, mat: THREE.Material, pos: V3, rot?: V3): THREE.Mesh {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(...pos);
  if (rot) m.rotation.set(...rot);
  m.castShadow = !(mat.transparent || mat instanceof THREE.MeshBasicMaterial);
  m.receiveShadow = true;
  p.add(m);
  return m;
}

const box = (w: number, h: number, d: number): THREE.BoxGeometry => new THREE.BoxGeometry(w, h, d);
const cyl = (rt: number, rb: number, h: number, s = 12): THREE.CylinderGeometry =>
  new THREE.CylinderGeometry(rt, rb, h, s);
const std = (color: number, roughness = 0.6, metalness = 0): THREE.MeshStandardMaterial =>
  new THREE.MeshStandardMaterial({ color, roughness, metalness });

/** Rounded, bevelled slab centred on the origin, exactly w x h x d. */
function slab(w: number, h: number, d: number, r = 0.05, b = 0.015): THREE.ExtrudeGeometry {
  const x = w / 2 - b;
  const z = d / 2 - b;
  const s = new THREE.Shape();
  s.moveTo(-x + r, -z);
  s.lineTo(x - r, -z);
  s.quadraticCurveTo(x, -z, x, -z + r);
  s.lineTo(x, z - r);
  s.quadraticCurveTo(x, z, x - r, z);
  s.lineTo(-x + r, z);
  s.quadraticCurveTo(-x, z, -x, z - r);
  s.lineTo(-x, -z + r);
  s.quadraticCurveTo(-x, -z, -x + r, -z);
  const g = new THREE.ExtrudeGeometry(s, {
    depth: h - 2 * b, bevelThickness: b, bevelSize: b, bevelSegments: 2, curveSegments: 4,
  });
  g.rotateX(-Math.PI / 2);
  g.translate(0, -h / 2 + b, 0);
  return g;
}

export function createDetailedFrontCounter(): THREE.Group {
  const lib = createCafeMaterialLibrary();
  const g = new THREE.Group();
  const cream = std(0xf8fafc, 0.35);
  const lidMat = std(0x3f2d22, 0.5);
  const bake = std(0xc9822f, 0.75);
  const choc = std(0x5b3420, 0.6);
  const icing = std(0xf7c6cf, 0.5);

  // Toe kick, carcass, wood slats, bevelled marble top with edge moulding
  add(g, box(6.3, 0.12, 0.98), lib.darkMetal, [-1, 0.06, -1.68]);
  add(g, box(6.4, 0.88, 1.06), lib.woodTable, [-1, 0.56, -1.67]);
  const slat = box(0.07, 0.82, 0.04);
  for (let i = 0; i < 45; i += 1) add(g, slat, lib.woodCounter, [-4.08 + i * 0.14, 0.56, -1.12]);
  add(g, box(6.5, 0.04, 1.18), lib.darkMetal, [-1, 1.0, -1.65]);
  add(g, slab(6.65, 0.12, 1.32), lib.counterTop, [-1, 1.06, -1.65]);

  // Pastry case (counter surface y = 1.12)
  add(g, slab(1.54, 0.06, 0.74), lib.brushedSteel, [1.05, 1.15, -1.6]);
  const post = cyl(0.014, 0.014, 0.52, 10);
  for (const x of [0.31, 1.79]) {
    add(g, post, lib.brushedSteel, [x, 1.44, -1.93]);
    add(g, post, lib.brushedSteel, [x, 1.42, -1.29], [-0.14, 0, 0]);
  }
  add(g, box(1.48, 0.5, 0.012), lib.windowGlass, [1.05, 1.43, -1.29], [-0.14, 0, 0]);
  add(g, box(1.48, 0.012, 0.6), lib.windowGlass, [1.05, 1.7, -1.63]);
  const shelf = box(1.44, 0.012, 0.52);
  add(g, shelf, lib.windowGlass, [1.05, 1.25, -1.62]);
  add(g, shelf, lib.windowGlass, [1.05, 1.47, -1.66]);

  const platter = cyl(0.19, 0.16, 0.02, 16);
  for (const x of [0.6, 1.05, 1.5]) {
    add(g, platter, cream, [x, 1.268, -1.62]);
    add(g, platter, cream, [x, 1.488, -1.66]);
  }
  // Croissants: fat curved arc plus ridge rings
  const arc = new THREE.TorusGeometry(0.07, 0.033, 8, 12, Math.PI);
  const ridge = new THREE.TorusGeometry(0.036, 0.008, 6, 10);
  for (const x of [0.52, 0.68]) {
    add(g, arc, bake, [x, 1.31, -1.64], [-Math.PI / 2, 0, 0]);
    add(g, ridge, bake, [x, 1.31, -1.71], [0, Math.PI / 2, 0]);
  }
  // Muffins: fluted paper liner plus domed top
  const liner = cyl(0.058, 0.042, 0.07, 10);
  const dome = new THREE.SphereGeometry(0.068, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2);
  for (const x of [0.97, 1.13]) {
    add(g, liner, icing, [x, 1.313, -1.62]);
    add(g, dome, choc, [x, 1.348, -1.62]);
  }
  // Cake wedges and tarts
  const wedge = new THREE.CylinderGeometry(0.15, 0.15, 0.08, 6, 1, false, 0, Math.PI / 3);
  const frost = new THREE.CylinderGeometry(0.153, 0.153, 0.018, 6, 1, false, 0, Math.PI / 3);
  for (const x of [1.4, 1.53]) {
    add(g, wedge, bake, [x, 1.318, -1.7]);
    add(g, frost, icing, [x, 1.367, -1.7]);
  }
  const tart = cyl(0.07, 0.055, 0.035);
  const berry = new THREE.SphereGeometry(0.022, 8, 6);
  for (const x of [0.6, 1.05, 1.5]) {
    add(g, tart, bake, [x, 1.515, -1.66]);
    add(g, berry, icing, [x, 1.545, -1.66]);
  }

  // POS terminal, card reader, receipt printer
  add(g, slab(0.28, 0.04, 0.2), lib.darkMetal, [-1, 1.14, -1.68]);
  add(g, cyl(0.03, 0.04, 0.24), lib.brushedSteel, [-1, 1.27, -1.68]);
  const screen = new THREE.Group();
  screen.position.set(-1, 1.45, -1.64);
  screen.rotation.x = -0.22;
  add(screen, box(0.5, 0.33, 0.035), lib.darkMetal, [0, 0, 0]);
  add(screen, new THREE.PlaneGeometry(0.46, 0.29), new THREE.MeshBasicMaterial({ color: 0x0c4a6e }), [0, 0, 0.019]);
  const ui = new THREE.MeshBasicMaterial({ color: 0x7dd3fc });
  const tile = new THREE.PlaneGeometry(0.11, 0.07);
  for (let i = 0; i < 6; i += 1) add(screen, tile, ui, [-0.14 + (i % 3) * 0.14, 0.04 - Math.floor(i / 3) * 0.1, 0.021]);
  g.add(screen);
  add(g, slab(0.13, 0.05, 0.2, 0.025), lib.darkMetal, [-0.58, 1.145, -1.45]);
  add(g, box(0.09, 0.004, 0.08), ui, [-0.58, 1.172, -1.48]);
  add(g, slab(0.22, 0.13, 0.22, 0.04), lib.darkMetal, [-1.48, 1.185, -1.65]);
  add(g, box(0.15, 0.006, 0.02), cream, [-1.48, 1.253, -1.66]);
  add(g, box(0.13, 0.09, 0.004), cream, [-1.48, 1.295, -1.66], [-0.2, 0, 0]);

  // Takeaway cup stacks with lids
  const cup = cyl(0.062, 0.046, 0.09);
  const lid = cyl(0.066, 0.066, 0.02);
  [3, 2, 4].forEach((n, s) => {
    const x = -2.9 + s * 0.18;
    for (let i = 0; i < n; i += 1) add(g, cup, cream, [x, 1.165 + i * 0.05, -1.5]);
    add(g, lid, lidMat, [x, 1.22 + (n - 1) * 0.05, -1.5]);
  });
  return g;
}

/** Five-star task chair. Sitter faces +Z; seat centre sits at seatY. */
function createChair(seatY: number, backH: number, fabric: THREE.Material): THREE.Group {
  const lib = createCafeMaterialLibrary();
  const c = new THREE.Group();
  const spoke = box(0.04, 0.03, 0.28);
  const wheel = cyl(0.035, 0.035, 0.04, 10);
  for (let i = 0; i < 5; i += 1) {
    const a = (i / 5) * Math.PI * 2;
    add(c, spoke, lib.darkMetal, [Math.sin(a) * 0.14, 0.085, Math.cos(a) * 0.14], [0, a, 0]);
    add(c, wheel, lib.darkMetal, [Math.sin(a) * 0.27, 0.04, Math.cos(a) * 0.27], [0, 0, Math.PI / 2]);
  }
  add(c, cyl(0.03, 0.04, seatY - 0.12), lib.brushedSteel, [0, (seatY + 0.04) / 2, 0]);
  add(c, slab(0.56, 0.11, 0.52, 0.12, 0.03), fabric, [0, seatY, 0]);
  add(c, box(0.08, 0.26, 0.04), lib.darkMetal, [0, seatY + 0.12, -0.27]);
  const back = slab(0.52, 0.09, backH, 0.14, 0.03);
  add(c, back, fabric, [0, seatY + 0.14 + backH / 2, -0.29], [Math.PI / 2 - 0.08, 0, 0]);
  const rest = new THREE.CapsuleGeometry(0.03, 0.24, 4, 10);
  const stem = box(0.03, 0.2, 0.04);
  for (const x of [-0.31, 0.31]) {
    add(c, stem, lib.darkMetal, [x, seatY + 0.09, -0.06]);
    add(c, rest, lib.darkMetal, [x, seatY + 0.2, 0], [Math.PI / 2, 0, 0]);
  }
  return c;
}

/** Keyboard with individual keycaps, mouse + pad, centred on the origin at desk surface height. */
function createDeskSet(): THREE.Group {
  const lib = createCafeMaterialLibrary();
  const s = new THREE.Group();
  const keys = std(0x94a3b8, 0.5);
  add(s, slab(0.94, 0.008, 0.35, 0.04, 0.002), std(0x1f2937, 0.9), [0.06, 0.004, 0]);
  add(s, slab(0.56, 0.028, 0.21, 0.02, 0.005), lib.darkMetal, [-0.06, 0.024, 0]);
  // Instanced keycaps keep the detailed keyboard to a single draw call per desk.
  const keyGeom = new THREE.BoxGeometry(0.028, 0.008, 0.03);
  const keyCount = 5 * 12;
  const keyMesh = new THREE.InstancedMesh(keyGeom, keys, keyCount);
  const dummy = new THREE.Object3D();
  let idx = 0;
  for (let row = 0; row < 5; row += 1) {
    for (let col = 0; col < 12; col += 1) {
      const wide = row === 4 && col >= 4 && col <= 7;
      dummy.position.set(-0.31 + col * 0.045, 0.043, -0.075 + row * 0.036);
      dummy.scale.set(wide ? 2.2 : 1, 1, 1);
      dummy.updateMatrix();
      keyMesh.setMatrixAt(idx, dummy.matrix);
      idx += 1;
    }
  }
  keyMesh.instanceMatrix.needsUpdate = true;
  keyMesh.castShadow = false;
  keyMesh.receiveShadow = true;
  s.add(keyMesh);
  // Wrist rest
  add(s, slab(0.54, 0.012, 0.065, 0.025, 0.004), std(0x334155, 0.8), [-0.06, 0.012, 0.145]);
  // Mouse pad + optical mouse with scroll wheel
  add(s, slab(0.36, 0.006, 0.28, 0.03, 0.002), std(0x0f172a, 0.82), [0.47, 0.004, 0.0]);
  add(s, new THREE.CapsuleGeometry(0.044, 0.075, 4, 10), lib.darkMetal, [0.47, 0.036, 0.0], [Math.PI / 2, 0, 0]);
  add(s, box(0.014, 0.006, 0.026), keys, [0.47, 0.076, -0.015]);
  return s;
}

export function createDetailedExecDesk(floorY: number): THREE.Group {
  const lib = createCafeMaterialLibrary();
  const g = new THREE.Group();
  g.position.set(ZONES.officePc.x, floorY, ZONES.officePc.z);
  add(g, slab(2.8, 0.12, 1.3, 0.06, 0.025), lib.woodTable, [0, 0.8, 0]);
  const leg = slab(0.14, 0.74, 1.1);
  add(g, leg, lib.darkMetal, [-1.2, 0.37, 0]);
  add(g, leg, lib.darkMetal, [1.2, 0.37, 0]);
  add(g, box(2.26, 0.56, 0.05), lib.woodTable, [0, 0.45, 0.48]);
  add(g, box(2.26, 0.025, 0.012), std(0xc9a227, 0.3, 0.9), [0, 0.62, 0.511]);
  // Modesty panel on the sitter side plus cable grommet
  add(g, box(2.1, 0.38, 0.04), lib.woodTable, [0, 0.48, -0.48]);
  add(g, cyl(0.055, 0.055, 0.012, 18), lib.darkMetal, [-0.9, 0.866, -0.42]);

  // Step 18A: workstation gear is oriented for the owner seated on the
  // north/back side of the desk (chair at -Z), facing south toward the PC.
  const work = new THREE.Group();
  work.rotation.y = Math.PI;
  g.add(work);

  // Dual-monitor stand: base, riser, crossbar, ultrawide main + angled secondary screen
  add(work, slab(0.46, 0.03, 0.26, 0.05, 0.008), lib.darkMetal, [0, 0.872, -0.24]);
  add(work, box(0.08, 0.34, 0.055), lib.brushedSteel, [0, 1.03, -0.25], [0.08, 0, 0]);
  add(work, box(1.52, 0.045, 0.05), lib.darkMetal, [0, 1.16, -0.2]);
  // Ultrawide curved-look main display (two angled wings + center)
  const screenMat = new THREE.MeshBasicMaterial({ map: createPcScreenTexture() });
  const mainFrame = add(work, box(1.56, 0.62, 0.045), lib.darkMetal, [0, 1.38, -0.19]);
  mainFrame.userData.pcClickTarget = true;
  const mainScreen = add(work, new THREE.PlaneGeometry(1.5, 0.56), screenMat, [0, 1.38, -0.164]);
  mainScreen.userData.pcClickTarget = true;
  const wingMat = new THREE.MeshBasicMaterial({ color: 0x0b2135 });
  for (const side of [-1, 1]) {
    const wing = add(work, box(0.3, 0.58, 0.04), lib.darkMetal, [side * 0.79, 1.38, -0.13], [0, side * 0.42, 0]);
    wing.userData.pcClickTarget = true;
    const wingScreen = add(
      g,
      new THREE.PlaneGeometry(0.26, 0.52),
      wingMat,
      [side * 0.79, 1.38, -0.106],
      [0, side * 0.42, 0],
    );
    wingScreen.userData.pcClickTarget = true;
  }
  // Secondary angled monitor on the left for spreadsheets / tickets
  const sideFrame = add(work, box(0.66, 0.46, 0.04), lib.darkMetal, [-1.08, 1.3, -0.04], [0, 0.52, 0]);
  sideFrame.userData.pcClickTarget = true;
  const sideScreen = add(
    g,
    new THREE.PlaneGeometry(0.6, 0.4),
    new THREE.MeshBasicMaterial({ color: 0x123a52 }),
    [-1.064, 1.3, -0.016],
    [0, 0.52, 0],
  );
  sideScreen.userData.pcClickTarget = true;
  add(work, box(0.06, 0.22, 0.045), lib.brushedSteel, [-1.04, 1.06, -0.1]);

  const set = createDeskSet();
  set.position.set(0, 0.861, 0.3);
  work.add(set);

  // Detailed PC tower with glass side, RGB intake fans and front I/O
  const tower = new THREE.Group();
  tower.position.set(1.08, 0.86, -0.02);
  const towerBody = add(tower, box(0.26, 0.56, 0.48), lib.darkMetal, [0, 0.28, 0]);
  towerBody.userData.pcClickTarget = true;
  add(tower, box(0.006, 0.48, 0.4), std(0x0f172a, 0.2, 0.4), [-0.132, 0.3, 0]);
  const fanGlow = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
  const fanRing = new THREE.TorusGeometry(0.07, 0.012, 6, 16);
  for (const fz of [-0.12, 0.04, 0.16]) {
    add(tower, fanRing, fanGlow, [-0.136, 0.36, fz], [0, Math.PI / 2, 0]);
  }
  if (towerBody instanceof THREE.Mesh) towerBody.castShadow = true;
  add(tower, box(0.2, 0.02, 0.012), std(0x94a3b8, 0.4), [0, 0.52, 0.242]);
  add(tower, new THREE.CylinderGeometry(0.012, 0.012, 0.012, 12), fanGlow, [0.07, 0.4, 0.242], [Math.PI / 2, 0, 0]);
  add(tower, new THREE.CylinderGeometry(0.012, 0.012, 0.012, 12), std(0x34d399, 0.4), [0.03, 0.4, 0.242], [Math.PI / 2, 0, 0]);
  work.add(tower);

  // Architect desk lamp with warm shade
  add(work, cyl(0.095, 0.11, 0.025, 16), lib.darkMetal, [-1.12, 0.874, 0.32]);
  add(work, box(0.032, 0.34, 0.032), lib.brushedSteel, [-1.12, 1.03, 0.32], [0.0, 0, -0.22]);
  add(work, box(0.032, 0.22, 0.032), lib.brushedSteel, [-0.98, 1.17, 0.3], [0, 0, 1.0]);
  const shade = add(work, new THREE.ConeGeometry(0.13, 0.16, 16, 1, true), lib.darkMetal, [-0.86, 1.18, 0.28]);
  shade.rotation.z = 0.5;
  add(work, new THREE.SphereGeometry(0.04, 10, 8), new THREE.MeshBasicMaterial({ color: 0xffe4a3 }), [-0.86, 1.17, 0.28]);

  const mug = std(0xf1f5f9, 0.3);
  add(work, cyl(0.055, 0.048, 0.12), mug, [0.78, 0.92, 0.26]);
  add(work, new THREE.TorusGeometry(0.032, 0.009, 6, 12), mug, [0.84, 0.92, 0.26]);
  add(work, cyl(0.048, 0.048, 0.004), std(0x3b2316, 0.25), [0.78, 0.981, 0.26]);

  const chair = createChair(0.52, 0.72, lib.fabricChair(0x2f241d));
  chair.position.set(0, 0, -0.98);
  g.add(chair);
  return g;
}

export function createDetailedWorkerDesk(x: number, floorY: number, z: number, facingYaw: number): THREE.Group {
  const lib = createCafeMaterialLibrary();
  const g = new THREE.Group();
  g.position.set(x, floorY, z);
  g.rotation.y = facingYaw;
  add(g, slab(1.75, 0.09, 0.85, 0.05), lib.woodTable, [0, 0.76, 0.62]);
  const leg = cyl(0.035, 0.022, 0.73, 10);
  for (const lx of [-0.78, 0.78]) {
    for (const lz of [0.29, 0.95]) add(g, leg, lib.brushedSteel, [lx, 0.365, lz]);
  }
  add(g, slab(0.26, 0.02, 0.18), lib.darkMetal, [0, 0.815, 0.9]);
  add(g, box(0.05, 0.22, 0.035), lib.brushedSteel, [0, 0.91, 0.89], [-0.14, 0, 0]);
  add(g, box(0.68, 0.42, 0.035), lib.darkMetal, [0, 1.11, 0.84]);
  add(g, new THREE.PlaneGeometry(0.64, 0.38), new THREE.MeshBasicMaterial({ color: 0x38bdf8 }), [0, 1.11, 0.82], [0, Math.PI, 0]);
  const set = createDeskSet();
  set.scale.setScalar(0.85);
  set.position.set(0, 0.806, 0.42);
  g.add(set);
  g.add(createChair(0.46, 0.5, lib.fabricChair(0x334155)));
  return g;
}

/** Step 18A: dedicated cashier station (POS + drawer + stool) at the front counter. */
export function createDetailedCashierStation(): THREE.Group {
  const lib = createCafeMaterialLibrary();
  const g = new THREE.Group();
  const x = ZONES.cashierDesk.x;
  const z = ZONES.cashierDesk.z;
  const cream = std(0xf8fafc, 0.35);
  const ui = new THREE.MeshBasicMaterial({ color: 0x7dd3fc });
  const uiGreen = new THREE.MeshBasicMaterial({ color: 0x34d399 });

  // Cash drawer built into the counter back (cashier side) with handle + keyhole
  add(g, slab(0.7, 0.22, 0.09, 0.03, 0.012), std(0x334155, 0.35, 0.25), [x, 0.74, z - 0.16]);
  add(g, box(0.32, 0.035, 0.035), lib.brushedSteel, [x, 0.74, z - 0.21]);
  add(g, cyl(0.028, 0.028, 0.02, 12), lib.brushedSteel, [x, 0.74, z - 0.215], [Math.PI / 2, 0, 0]);
  // Cash tray / bill slots under the drawer lip
  add(g, box(0.62, 0.012, 0.05), std(0x0f172a, 0.6), [x, 0.635, z - 0.15]);

  // POS terminal on counter top, angled toward the cashier (faces -Z)
  add(g, slab(0.34, 0.045, 0.24, 0.03, 0.006), lib.darkMetal, [x, 1.14, z + 0.02]);
  add(g, cyl(0.028, 0.04, 0.2, 12), lib.brushedSteel, [x, 1.25, z + 0.02]);
  const screen = new THREE.Group();
  screen.position.set(x, 1.43, z - 0.02);
  screen.rotation.y = Math.PI;
  screen.rotation.x = 0.2;
  add(screen, slab(0.54, 0.36, 0.035, 0.03, 0.01), lib.darkMetal, [0, 0, 0]);
  add(screen, new THREE.PlaneGeometry(0.48, 0.3), new THREE.MeshBasicMaterial({ color: 0x0c4a6e }), [0, 0, 0.024]);
  for (let i = 0; i < 6; i += 1) {
    add(screen, new THREE.PlaneGeometry(0.12, 0.075), i === 0 ? uiGreen : ui, [-0.155 + (i % 3) * 0.155, 0.068 - Math.floor(i / 3) * 0.13, 0.027]);
  }
  g.add(screen);

  // Receipt printer, card reader, and service bell
  add(g, slab(0.24, 0.14, 0.24, 0.035, 0.008), lib.darkMetal, [x + 0.52, 1.19, z + 0.05]);
  add(g, box(0.17, 0.008, 0.024), cream, [x + 0.52, 1.265, z + 0.05]);
  add(g, box(0.13, 0.09, 0.004), cream, [x + 0.52, 1.3, z + 0.05], [-0.2, 0, 0]);
  add(g, slab(0.16, 0.05, 0.24, 0.025, 0.006), lib.darkMetal, [x + 0.34, 1.145, z + 0.25]);
  add(g, box(0.11, 0.004, 0.1), ui, [x + 0.34, 1.172, z + 0.24]);
  add(g, cyl(0.075, 0.09, 0.045, 16), lib.brushedSteel, [x - 0.42, 1.145, z + 0.16]);
  add(g, new THREE.SphereGeometry(0.028, 10, 8), std(0xfef3c7, 0.25, 0.3), [x - 0.42, 1.185, z + 0.16]);

  // Tall cashier stool/chair behind the counter, facing +Z toward the POS
  const stool = createChair(0.66, 0.28, lib.fabricChair(0x1e3a5f));
  stool.position.set(ZONES.cashierSeat.x, 0, ZONES.cashierSeat.z);
  g.add(stool);

  // Small station mat on the counter
  add(g, slab(1.18, 0.008, 0.56, 0.04, 0.002), std(0x1e293b, 0.88), [x, 1.126, z + 0.12]);
  return g;
}

export function createDetailedFloorLamp(x: number, floorY: number, z: number, glowMat: THREE.Material): THREE.Group {
  const lib = createCafeMaterialLibrary();
  const g = new THREE.Group();
  g.position.set(x, floorY, z);
  add(g, cyl(0.22, 0.25, 0.05, 16), lib.darkMetal, [0, 0.025, 0]);
  add(g, cyl(0.022, 0.022, 1.75, 10), lib.brushedSteel, [0, 0.92, 0]);
  const shade = lib.fabricChair(0xd9b98c).clone();
  shade.side = THREE.DoubleSide;
  shade.emissive.setHex(0x6b4a22);
  add(g, new THREE.CylinderGeometry(0.21, 0.32, 0.4, 16, 1, true), shade, [0, 1.9, 0]);
  add(g, new THREE.SphereGeometry(0.09, 12, 8), glowMat, [0, 1.84, 0]);
  return g;
}