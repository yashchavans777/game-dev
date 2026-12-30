import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

export interface CafeLightingHandle {
  update: (elapsed: number) => void;
  dispose: () => void;
}

// Matches lampGlowMat.emissive in worldBuilder.ts (used to locate the real bulb meshes)
const BULB_EMISSIVE_HEX = 0xffb85c;
const PENDANTS: ReadonlyArray<readonly [number, number]> = [
  [-5.2, 5.75],
  [2.9, 5.75],
  [-1.0, -1.6],
  [6.4, 4.3],
];
const PENDANT_FALLBACK_Y = 3.0;

// Sun offset from its target. The window shafts use the same vector so they line up with shadows.
const SUN_OFFSET = new THREE.Vector3(9, 17, 22);

function canvasTexture(
  size: number,
  alphaAt: (u: number, v: number) => number,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Could not initialize 2D context for lighting texture.');
  const img = ctx.createImageData(size, size);
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const i = (y * size + x) * 4;
      img.data[i] = 255;
      img.data[i + 1] = 255;
      img.data[i + 2] = 255;
      img.data[i + 3] = Math.round(255 * alphaAt(x / (size - 1), y / (size - 1)));
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// Slanted quad from a front window down to the floor, following the sun direction
function shaftGeometry(x: number, width: number): THREE.BufferGeometry {
  const topY = 3.6;
  const botY = 0.03;
  const topZ = 8.9;
  const drop = topY - botY;
  const botX = x - (SUN_OFFSET.x / SUN_OFFSET.y) * drop;
  const botZ = topZ - (SUN_OFFSET.z / SUN_OFFSET.y) * drop;
  const half = width / 2;
  const geom = new THREE.BufferGeometry();
  geom.setAttribute(
    'position',
    new THREE.Float32BufferAttribute(
      [
        x - half, topY, topZ,
        x + half, topY, topZ,
        botX - half * 1.3, botY, botZ,
        botX + half * 1.3, botY, botZ,
      ],
      3,
    ),
  );
  geom.setAttribute('uv', new THREE.Float32BufferAttribute([0, 1, 1, 1, 0, 0, 1, 0], 2));
  geom.setIndex([0, 2, 1, 2, 3, 1]);
  return geom;
}

// Call AFTER the café world has been added to the scene
export function setupCafeLighting(
  scene: THREE.Scene,
  renderer: THREE.WebGLRenderer,
): CafeLightingHandle {
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.91;
  renderer.shadowMap.enabled = true;
  // PCFSoftShadowMap was removed from WebGLRenderer; PCF + shadow.radius gives the soft edge
  renderer.shadowMap.type = THREE.PCFShadowMap;

  // ---- Image-based reflections ----
  const pmrem = new THREE.PMREMGenerator(renderer);
  const room = new RoomEnvironment();
  const envRT = pmrem.fromScene(room, 0.04);
  room.dispose();
  pmrem.dispose();
  scene.environment = envRT.texture;
  scene.environmentIntensity = 0.62;

  const group = new THREE.Group();
  group.name = 'cafe-lighting';

  // ---- Cool sky / warm ground bounce ----
  group.add(new THREE.HemisphereLight(0xdbeafe, 0x6b4c35, 0.8));

  // ---- Sun: the only shadow caster ----
  const sun = new THREE.DirectionalLight(0xffedcf, 2.15);
  sun.target.position.set(0, 0, 1);
  sun.position.copy(sun.target.position).add(SUN_OFFSET);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.radius = 2.5;
  const cam = sun.shadow.camera;
  cam.left = -16;
  cam.right = 16;
  cam.top = 16;
  cam.bottom = -14;
  cam.near = 6;
  cam.far = 60;
  cam.updateProjectionMatrix();
  sun.shadow.bias = -0.0003;
  sun.shadow.normalBias = 0.03;
  group.add(sun, sun.target);

  // ---- Warm pools (3 here + the existing kitchen-line light = 4) ----
  const addPool = (
    color: number,
    intensity: number,
    distance: number,
    x: number,
    y: number,
    z: number,
  ): THREE.PointLight => {
    const light = new THREE.PointLight(color, intensity, distance, 2);
    light.position.set(x, y, z);
    group.add(light);
    return light;
  };
  const counterPool = addPool(0xffc88a, 10, 9, -1.0, 2.7, -1.5);
  const seatingPool = addPool(0xffc88a, 16, 11, -1.15, 3.1, 5.6);
  const officeLight = addPool(0xfff1dc, 18, 11, 2.4, 7.0, -4.6);

  // ---- Bulb halos, placed at the real bulb height ----
  const haloTex = canvasTexture(64, (u, v) => {
    const d = Math.min(1, Math.hypot(u - 0.5, v - 0.5) * 2);
    return (1 - d) * (1 - d);
  });
  const haloMat = new THREE.SpriteMaterial({
    map: haloTex,
    color: 0xffc88a,
    transparent: true,
    opacity: 0.5,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    fog: false,
  });
  // Step 15: subtle wide warm bloom halo around each pendant without global post-processing.
  const bloomHaloMat = new THREE.SpriteMaterial({
    map: haloTex,
    color: 0xffb45c,
    transparent: true,
    opacity: 0.16,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    fog: false,
    toneMapped: false,
  });

  scene.updateMatrixWorld(true);
  const bulbs: THREE.Vector3[] = [];
  scene.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    const mat: unknown = obj.material;
    if (mat instanceof THREE.MeshStandardMaterial && mat.emissive.getHex() === BULB_EMISSIVE_HEX) {
      bulbs.push(obj.getWorldPosition(new THREE.Vector3()));
    }
  });
  for (const [x, z] of PENDANTS) {
    const bulb = bulbs.find((p) => p.y < 4.2 && Math.hypot(p.x - x, p.z - z) < 0.6);
    const haloPosY = bulb ? bulb.y : PENDANT_FALLBACK_Y;
    const halo = new THREE.Sprite(haloMat);
    halo.position.set(x, haloPosY, z);
    halo.scale.set(0.95, 0.95, 1);
    halo.raycast = () => {};
    const bloomHalo = new THREE.Sprite(bloomHaloMat);
    bloomHalo.position.set(x, haloPosY, z);
    bloomHalo.scale.set(2.25, 2.25, 1);
    bloomHalo.raycast = () => {};
    group.add(halo, bloomHalo);
  }

  // ---- Window sunbeams ----
  const shaftTex = canvasTexture(128, (u, v) => {
    const side = Math.sin(Math.PI * u) ** 2;
    const ends = Math.sin(Math.PI * v) ** 0.8; // fades at both window and floor
    return side * ends;
  });
  const shaftMat = new THREE.MeshBasicMaterial({
    map: shaftTex,
    color: 0xffe2b0,
    transparent: true,
    opacity: 0.1,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    fog: false,
  });
  const shaftGeoms = [shaftGeometry(-5.9, 1.5), shaftGeometry(-3.3, 1.0), shaftGeometry(6.0, 1.5)];
  for (const geom of shaftGeoms) {
    const shaft = new THREE.Mesh(geom, shaftMat);
    shaft.raycast = () => {};
    group.add(shaft);
  }

  scene.add(group);

  return {
    update: (elapsed: number) => {
      const breath = 1 + Math.sin(elapsed * 1.7) * 0.02;
      haloMat.opacity = 0.5 * breath;
      bloomHaloMat.opacity = 0.16 * (1 + Math.sin(elapsed * 1.7 + 0.6) * 0.06);
      counterPool.intensity = 10 * breath;
      seatingPool.intensity = 16 * breath;
    },
    dispose: () => {
      scene.remove(group);
      sun.dispose(); // also frees the shadow map
      counterPool.dispose();
      seatingPool.dispose();
      officeLight.dispose();
      for (const geom of shaftGeoms) geom.dispose();
      shaftMat.dispose();
      shaftTex.dispose();
      haloMat.dispose();
      bloomHaloMat.dispose();
      haloTex.dispose();
      scene.environment = null;
      envRT.dispose();
    },
  };
}