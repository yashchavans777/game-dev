import * as THREE from 'three';
import type { CharacterRigOptions } from './characterRig.ts';
import type { AnimClip } from './types.ts';

const STAND_HIP_Y = 0.76;
/** Seated hip height. Raise or lower this if guests float above or sink into cushions. */
const SIT_HIP_Y = 0.52;
const SEG = 0.36;
const HALF_PI = Math.PI / 2;

// Shared across all characters and deliberately never disposed per instance.
const geometries = new Map<string, THREE.BufferGeometry>();
const materials = new Map<string, THREE.Material>();

function geo(key: string, make: () => THREE.BufferGeometry): THREE.BufferGeometry {
  let g = geometries.get(key);
  if (!g) {
    g = make();
    g.userData.shared = true;
    geometries.set(key, g);
  }
  return g;
}

function mat(color: THREE.ColorRepresentation, roughness: number, doubleSide = false): THREE.MeshStandardMaterial {
  const key = `${new THREE.Color(color).getHex()}|${roughness}|${doubleSide}`;
  let m = materials.get(key) as THREE.MeshStandardMaterial | undefined;
  if (!m) {
    m = new THREE.MeshStandardMaterial({ color, roughness, side: doubleSide ? THREE.DoubleSide : THREE.FrontSide });
    m.userData.shared = true;
    materials.set(key, m);
  }
  return m;
}

const sphere = () => geo('sphere', () => new THREE.SphereGeometry(1, 14, 10));
const box = () => geo('box', () => new THREE.BoxGeometry(1, 1, 1));
const capsule = (r: number, len: number) => geo(`cap|${r}|${len}`, () => new THREE.CapsuleGeometry(r, len, 3, 10));
const tube = (top: number, bottom: number, h: number, start = 0, length = Math.PI * 2) =>
  geo(`tube|${top}|${bottom}|${h}|${start}|${length}`, () =>
    new THREE.CylinderGeometry(top, bottom, h, 16, 1, length < Math.PI * 2 || top > 0.1, start, length));

function add(
  parent: THREE.Object3D, g: THREE.BufferGeometry, m: THREE.Material,
  x: number, y: number, z: number, sx = 1, sy = 1, sz = 1, shadow = false,
): THREE.Mesh {
  const mesh = new THREE.Mesh(g, m);
  mesh.position.set(x, y, z);
  mesh.scale.set(sx, sy, sz);
  mesh.castShadow = shadow;
  mesh.receiveShadow = shadow;
  parent.add(mesh);
  return mesh;
}

function joint(parent: THREE.Object3D, x: number, y: number, z = 0): THREE.Group {
  const group = new THREE.Group();
  group.position.set(x, y, z);
  parent.add(group);
  return group;
}

export interface CharacterBody {
  torso: THREE.Group;
  chest: THREE.Group;
  head: THREE.Group;
  hips: [THREE.Group, THREE.Group];
  knees: [THREE.Group, THREE.Group];
  shoulders: [THREE.Group, THREE.Group];
  elbows: [THREE.Group, THREE.Group];
  typing: boolean;
}

export function buildCharacterBody(root: THREE.Group, parent: THREE.Group, o: CharacterRigOptions): CharacterBody {
  const female = o.gender === 'female';
  const hairHex = o.hairHex ?? (female ? 0x3b2314 : 0x1f2937);
  // Deterministic: the same appearance always gets the same style.
  const seed = Math.abs((o.shirtHex * 31 + hairHex * 17 + (o.skinHex ?? 0xe8bc96) * 7) | 0);
  const style = seed % 3;
  const customer = !o.roleApron && !o.blazer && !o.badgeColor;
  const outfit = customer ? Math.floor(seed / 3) % 3 : -1; // 0 jacket, 1 sweater, 2 shirt
  const jeans = [0x334e68, 0x3f3f46, 0x6b5b45, 0x1e293b];
  const pantsHex = o.pantsHex ?? (customer ? (jeans[seed % jeans.length] ?? 0x334e68) : 0x1e293b);

  const skin = mat(o.skinHex ?? 0xe8bc96, 0.63);
  const shirt = mat(o.shirtHex, 0.86);
  const pants = mat(pantsHex, 0.9);
  const accent = mat(o.accentHex ?? 0xfef3c7, 0.82, true);
  const hair = mat(hairHex, 0.7, true);
  const shoe = mat(customer && style === 1 ? 0x6b3f23 : 0x1f2937, 0.6);
  const sole = mat(0xe5e7eb, 0.8);
  const dark = mat(0x1f1713, 0.4);

  const shadowMat = materials.get('shadow') ?? new THREE.MeshBasicMaterial({
    color: 0x000000, transparent: true, opacity: 0.26, depthWrite: false,
    polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
  });
  shadowMat.userData.shared = true;
  materials.set('shadow', shadowMat);
  const disc = add(root, geo('disc', () => new THREE.CircleGeometry(0.32, 18)), shadowMat, 0, 0.02, 0);
  disc.rotation.x = -HALF_PI;

  // Legs: hip pivot > thigh > knee pivot > shin + shoe
  const leg = (side: number): [THREE.Group, THREE.Group] => {
    const hip = joint(parent, side * 0.1, STAND_HIP_Y);
    add(hip, capsule(0.078, 0.3), pants, 0, -0.18, 0, 1, 1, 1, true);
    const knee = joint(hip, 0, -SEG);
    add(knee, capsule(0.062, 0.28), pants, 0, -0.17, 0, 1, 1, 1, true);
    add(knee, capsule(0.06, 0.12), shoe, 0, -0.357, 0.045, 1.15, 1, 0.65).rotation.x = HALF_PI;
    add(knee, box(), sole, 0, -0.389, 0.045, 0.145, 0.022, 0.245);
    return [hip, knee];
  };
  const [leftHip, leftKnee] = leg(-1);
  const [rightHip, rightKnee] = leg(1);

  const torso = joint(parent, 0, STAND_HIP_Y);
  const chest = joint(torso, 0, 0);
  const w = female ? 0.88 : 1;
  add(torso, sphere(), pants, 0, 0.01, 0, 0.18, 0.1, 0.125);
  add(chest, tube(0.2, 0.165, 0.5), shirt, 0, 0.26, 0, w, 1, 0.65, true);
  add(chest, sphere(), shirt, 0, 0.5, 0, 0.2 * w, 0.07, 0.13, true);
  add(torso, tube(0.058, 0.062, 0.1), skin, 0, 0.58, 0);

  if (outfit === 0 || o.blazer) {
    const jacket = mat(o.blazer ? o.shirtHex : [0x44403c, 0x1e3a5f, 0x4d5b3a][style] ?? 0x44403c, 0.84, true);
    add(chest, tube(0.215, 0.185, 0.5, 0.42, Math.PI * 2 - 0.84), jacket, 0, 0.26, 0, w, 1, 0.69);
    add(chest, sphere(), jacket, 0, 0.5, -0.02, 0.215 * w, 0.075, 0.13);
  }
  if (outfit === 1) {
    add(torso, geo('collar', () => new THREE.TorusGeometry(0.068, 0.018, 6, 16)), shirt, 0, 0.555, 0).rotation.x = HALF_PI;
    add(chest, tube(0.174, 0.174, 0.05), shirt, 0, 0.04, 0, w, 1, 0.68);
  }
  if (outfit === 2 || o.blazer) {
    for (const s of [-1, 1]) {
      add(chest, box(), o.blazer ? accent : mat(0xf1f5f9, 0.84), s * 0.045, 0.49, 0.132, 0.045, 0.11, 0.015).rotation.z = s * 0.55;
    }
  }
  if (o.blazer) add(chest, box(), accent, 0, 0.33, 0.135, 0.036, 0.26, 0.015);

  if (o.roleApron) {
    add(chest, tube(0.206, 0.19, 0.3, -0.85, 1.7), accent, 0, 0.27, 0, w, 1, 0.69);
    add(torso, tube(0.19, 0.205, 0.22, -1.25, 2.5), accent, 0, 0.02, 0, w, 1, 0.72);
    for (const s of [-1, 1]) add(chest, box(), accent, s * 0.075, 0.47, 0.128, 0.022, 0.13, 0.012).rotation.z = s * 0.25;
    add(torso, tube(0.176, 0.176, 0.035), accent, 0, 0.12, 0, w, 1, 0.7);
    add(torso, box(), mat(0x3f2d20, 0.88), 0, 0.03, 0.15, 0.19, 0.08, 0.012);
  }
  if (o.badgeColor) add(chest, box(), mat(o.badgeColor, 0.35), 0.09, 0.42, 0.145, 0.09, 0.045, 0.015);

  // Arms: shoulder pivot > upper arm > elbow pivot > forearm + hand
  const longSleeve = outfit === 0 || outfit === 1 || Boolean(o.blazer);
  const sleeve = outfit === 0 ? mat([0x44403c, 0x1e3a5f, 0x4d5b3a][style] ?? 0x44403c, 0.84) : shirt;
  const arm = (side: number): [THREE.Group, THREE.Group] => {
    const shoulder = joint(chest, side * (female ? 0.225 : 0.25), 0.49);
    add(shoulder, capsule(0.052, 0.2), sleeve, 0, -0.13, 0, 1, 1, 1, true);
    const elbow = joint(shoulder, 0, -0.27);
    add(elbow, capsule(0.042, 0.17), longSleeve ? sleeve : skin, 0, -0.12, 0, 1, 1, 1, true);
    add(elbow, sphere(), skin, 0, -0.27, 0, 0.038, 0.052, 0.042);
    return [shoulder, elbow];
  };
  const [leftShoulder, leftElbow] = arm(-1);
  const [rightShoulder, rightElbow] = arm(1);

  // Head and face (+Z is forward)
  const head = joint(torso, 0, 0.56);
  add(head, sphere(), skin, 0, 0.2, 0, 0.141, 0.165, 0.146, true);
  add(head, sphere(), skin, 0, 0.175, 0.146, 0.018, 0.028, 0.018);
  for (const s of [-1, 1]) {
    add(head, sphere(), skin, s * 0.14, 0.19, 0, 0.018, 0.034, 0.024);
    add(head, sphere(), dark, s * 0.052, 0.21, 0.134, 0.015, 0.019, 0.01);
    add(head, box(), hair, s * 0.052, 0.25, 0.135, 0.045, 0.009, 0.012).rotation.z = -s * 0.1;
  }
  add(head, box(), mat(0x8f4f45, 0.6), 0, 0.125, 0.134, 0.042, 0.008, 0.008);

  add(head, geo('haircap', () => new THREE.SphereGeometry(1, 18, 10, 0, Math.PI * 2, 0, Math.PI * 0.42)),
    hair, 0, 0.205, -0.004, 0.151, 0.175, 0.157, true).rotation.x = -0.35;
  const back = geo('hairback', () => new THREE.SphereGeometry(1, 14, 10, Math.PI, Math.PI, 0, Math.PI * 0.72));
  const longBack = female && style === 0;
  add(head, back, hair, 0, longBack ? 0.19 : 0.21, -0.008, longBack ? 0.175 : 0.15, longBack ? 0.19 : 0.165, 0.163);
  if (female && style === 1) add(head, capsule(0.05, 0.17), hair, 0, 0.15, -0.19).rotation.x = 0.4;
  if (female && style === 2) add(head, sphere(), hair, 0, 0.33, -0.13, 0.075, 0.07, 0.075);
  if (!female && style === 1) add(head, sphere(), hair, 0.035, 0.34, 0.045, 0.125, 0.05, 0.11).rotation.z = -0.22;
  if (!female && style === 2) add(head, sphere(), hair, 0, 0.345, 0.01, 0.095, 0.052, 0.12);

  if (o.chefCap) {
    add(head, tube(0.135, 0.13, 0.08), accent, 0, 0.36, 0);
    add(head, sphere(), accent, 0, 0.42, 0, 0.17, 0.08, 0.17);
  }

  return {
    torso, chest, head,
    hips: [leftHip, rightHip],
    knees: [leftKnee, rightKnee],
    shoulders: [leftShoulder, rightShoulder],
    elbows: [leftElbow, rightElbow],
    typing: Boolean(o.blazer || o.typing),
  };
}

function ease(obj: THREE.Object3D, x: number, z: number, k: number): void {
  obj.rotation.x += (x - obj.rotation.x) * k;
  obj.rotation.z += (z - obj.rotation.z) * k;
}

/** Allocation-free. Returns the vertical bob for carried items. */
export function poseCharacter(
  b: CharacterBody, anim: AnimClip, phase: number, carrying: boolean, box_: boolean, dt: number,
): number {
  const k = 1 - Math.exp(-dt * 25);
  const s = Math.sin(phase);
  const c = Math.cos(phase);
  const moving = anim === 'walk' || anim === 'run';
  const run = anim === 'run';
  const typing = anim === 'type';
  const tapping = anim === 'tap';
  const eating = anim === 'eat';
  const sit = anim === 'sit' || typing || eating;
  let bob = 0;
  let twist = 0;
  let lean = 0;
  let hipY = STAND_HIP_Y;

  if (moving) {
    bob = Math.abs(c) * (run ? 0.055 : 0.028);
    hipY += bob;
    twist = s * (run ? 0.09 : 0.05);
    lean = run ? 0.14 : 0.04;
  } else if (sit) {
    hipY = SIT_HIP_Y;
    lean = typing ? 0.08 : eating ? 0.09 : 0.03;
    if (typing) twist = Math.sin(phase * 0.7) * 0.025;
  } else if (anim === 'work') {
    lean = 0.1;
  } else if (tapping) {
    lean = 0.07;
    twist = Math.sin(phase * 0.7) * 0.025;
  }

  for (let i = 0; i < 2; i += 1) {
    const side = i === 0 ? -1 : 1;
    const hip = b.hips[i as 0 | 1];
    const knee = b.knees[i as 0 | 1];
    const shoulder = b.shoulders[i as 0 | 1];
    const elbow = b.elbows[i as 0 | 1];
    let hipX = 0;
    let kneeX = 0.03;
    let armX = Math.sin(phase * 0.5) * 0.02 * side;
    let armZ = side * 0.07; // positive x-offset on the right, negative on the left
    let elbowX = -0.12;

    if (moving) {
      const swing = -side * s;
      hipX = swing * (run ? 0.7 : 0.46);
      kneeX = 0.07 + Math.max(0, side * c) * (run ? 1.25 : 0.7);
      armX = -swing * (run ? 0.65 : 0.4);
      elbowX = run ? -1.2 : -0.28 + Math.min(0, armX) * 0.4;
    } else if (sit) {
      hipX = -1.4;
      kneeX = 1.45;
      if (typing) {
        // Seated office worker: alternating forearms/hands tapping keys, torso/head scanning monitor.
        const tap = Math.sin(phase * 5.2 + i * Math.PI);
        armX = -0.82 + tap * 0.055;
        armZ = side * 0.04;
        elbowX = -1.2 + Math.sin(phase * 7.4 + i * Math.PI) * 0.14;
      } else if (eating) {
        // Seated guest in drinking/eating state: right hand raises cup/food to mouth.
        const lift = Math.sin(phase * 2.7);
        if (side === 1) {
          armX = -0.96 + lift * 0.16;
          armZ = 0.17;
          elbowX = -1.82 + lift * 0.22;
        } else {
          armX = -0.4;
          armZ = -0.1;
          elbowX = -1.08;
        }
      } else {
        armX = -0.3;
        elbowX = -0.95;
        if (b.typing) elbowX = -1.25 + Math.sin(phase * 4 + i * Math.PI) * 0.07;
      }
    } else if (tapping) {
      // Standing POS operator: elbows lifted, alternating finger taps + head nods.
      const tap = Math.sin(phase * 5.2 + i * Math.PI);
      armX = -0.86 + tap * 0.06;
      armZ = side * 0.05;
      elbowX = -1.22 + Math.sin(phase * 7.2 + i * Math.PI) * 0.16;
    } else if (anim === 'work') {
      armX = -0.45;
      elbowX = -1.0 + side * Math.sin(phase * 1.4) * 0.18;
    }

    if (carrying) {
      armX = box_ ? -0.25 : -0.35;
      armZ = side * (box_ ? 0.36 : 0.15);
      elbowX = box_ ? -1.2 : -1.3;
    }

    hip.position.y += (hipY - hip.position.y) * k;
    ease(hip, hipX, 0, k);
    ease(knee, kneeX, 0, k);
    ease(shoulder, armX, armZ, k);
    ease(elbow, elbowX, 0, k);
  }

  b.torso.position.y += (hipY - b.torso.position.y) * k;
  b.torso.rotation.x += (lean - b.torso.rotation.x) * k;
  b.torso.rotation.y += (twist - b.torso.rotation.y) * k;
  const breathe = moving
    ? 0
    : Math.sin(anim === 'work' ? phase * 0.35 : anim === 'eat' ? phase * 1.1 : phase) * 0.012;
  b.chest.scale.set(1 + breathe, 1 + breathe * 0.4, 1 + breathe * 1.6);
  let headX = run ? -0.08 : anim === 'work' ? 0.14 : 0;
  let headY = moving ? -twist : Math.sin(phase * 0.23) * 0.09;
  if (typing) {
    // Glance between keyboard and monitor with subtle head nods.
    headX = 0.11 + Math.sin(phase * 1.35) * 0.035;
    headY = Math.sin(phase * 0.42) * 0.16 + Math.sin(phase * 1.1) * 0.025;
  } else if (tapping) {
    headX = 0.1 + Math.sin(phase * 1.5) * 0.045;
    headY = Math.sin(phase * 0.55) * 0.08;
  } else if (eating) {
    headX = 0.08 + Math.sin(phase * 2.7) * 0.055;
    headY = Math.sin(phase * 0.31) * 0.07;
  }
  b.head.rotation.x += (headX - b.head.rotation.x) * k;
  b.head.rotation.y += (headY - b.head.rotation.y) * k;

  return moving ? bob : breathe * 0.5;
}