import * as THREE from 'three';

export interface CafeSkyHandle {
  update: (dt: number, elapsed: number) => void;
  dispose: () => void;
}

// Sky shader writes sRGB directly, so this hex matches the on-screen fog colour exactly.
const HORIZON_HEX = 0xd6e4ee;
const CLOUD_SIZE = 512;
const GROUND_HEX = 0x374151; // same as the ground plane in worldBuilder.ts

function srgb(hex: number): THREE.Vector3 {
  return new THREE.Vector3((hex >> 16) & 255, (hex >> 8) & 255, hex & 255).divideScalar(255);
}

function hash(x: number, y: number): number {
  let n = Math.imul(x, 374761393) + Math.imul(y, 668265263);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

/** Value noise that wraps every `cells`, so the cloud texture tiles seamlessly. */
function noise(u: number, v: number, cells: number): number {
  const x = u * cells;
  const y = v * cells;
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const tx = THREE.MathUtils.smoothstep(x - x0, 0, 1);
  const ty = THREE.MathUtils.smoothstep(y - y0, 0, 1);
  const at = (i: number, j: number): number => hash(i % cells, j % cells);
  return THREE.MathUtils.lerp(
    THREE.MathUtils.lerp(at(x0, y0), at(x0 + 1, y0), tx),
    THREE.MathUtils.lerp(at(x0, y0 + 1), at(x0 + 1, y0 + 1), tx),
    ty,
  );
}

function createCloudTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = CLOUD_SIZE;
  canvas.height = CLOUD_SIZE;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Could not initialize 2D context for cloud texture.');
  const img = ctx.createImageData(CLOUD_SIZE, CLOUD_SIZE);
  for (let y = 0; y < CLOUD_SIZE; y += 1) {
    for (let x = 0; x < CLOUD_SIZE; x += 1) {
      let value = 0;
      let amp = 0.5;
      for (let cells = 5; cells <= 80; cells *= 2) {
        value += noise(x / CLOUD_SIZE, y / CLOUD_SIZE, cells) * amp;
        amp *= 0.5;
      }
      const c = Math.round((value / 0.96875) * 255);
      img.data.set([c, c, c, 255], (y * CLOUD_SIZE + x) * 4);
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.NoColorSpace;
  return tex;
}

const VERTEX = /* glsl */ `
  varying vec3 vDir;
  void main() {
    vDir = position;
    // Rotation only: the sky never gets closer. z = w pins it to the far plane.
    vec4 clip = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0);
    gl_Position = clip.xyww;
  }
`;

const FRAGMENT = /* glsl */ `
  uniform sampler2D uCloud;
  uniform vec3 uDrift;
  uniform vec3 uHorizon;
  uniform vec3 uZenith;
  uniform vec3 uWarm;
  varying vec3 vDir;

  void main() {
    vec3 d = normalize(vDir);
    float h = max(d.y, 0.0);
    vec3 sky = mix(uHorizon, uZenith, pow(smoothstep(0.0, 0.75, h), 0.65));
    // Warm street bounce just above the horizon; zero at the horizon so fog still matches.
    sky = mix(sky, uWarm, smoothstep(0.0, 0.05, h) * (1.0 - smoothstep(0.05, 0.2, h)) * 0.5);

    vec2 p = d.xz / (h + 0.22); // flattened-ceiling projection for perspective
    float low  = texture2D(uCloud, p * 0.16 + vec2(uDrift.x, 0.0)).r;
    float mid  = texture2D(uCloud, p * 0.31 + vec2(uDrift.y, 0.37)).r;
    float high = texture2D(uCloud, p * 0.08 + vec2(uDrift.z, 0.71)).r;
    float fade = smoothstep(0.015, 0.14, d.y);

    sky = mix(sky, vec3(0.93, 0.95, 0.98), smoothstep(0.50, 0.80, high) * 0.35 * fade);
    float cumulus = smoothstep(0.53, 0.74, low * 0.72 + mid * 0.28);
    vec3 cloudColor = mix(vec3(1.0, 0.99, 0.97), vec3(0.80, 0.85, 0.92), smoothstep(0.62, 0.85, low));
    sky = mix(sky, cloudColor, cumulus * 0.92 * fade);

    gl_FragColor = vec4(sky, 1.0);
  }
`;

export function createCafeSky(scene: THREE.Scene): CafeSkyHandle {
  const cloudTex = createCloudTexture();
  const drift = new THREE.Vector3();

  const skyGeom = new THREE.SphereGeometry(150, 32, 16);
  const skyMat = new THREE.ShaderMaterial({
    uniforms: {
      uCloud: { value: cloudTex },
      uDrift: { value: drift },
      uHorizon: { value: srgb(HORIZON_HEX) },
      uZenith: { value: srgb(0x5b9bd8) },
      uWarm: { value: srgb(0xf6e3c8) },
    },
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
  });
  const dome = new THREE.Mesh(skyGeom, skyMat);
  dome.frustumCulled = false;
  dome.renderOrder = 1000; // after other opaque meshes, so only visible sky pixels are shaded
  dome.raycast = () => {};

  // Horizon helper: extends the street past the 90×90 ground so fog hides its edge.
  const horizonGeom = new THREE.RingGeometry(44, 118, 48);
  const horizonMat = new THREE.MeshStandardMaterial({ color: GROUND_HEX, roughness: 0.94 });
  const horizon = new THREE.Mesh(horizonGeom, horizonMat);
  horizon.rotation.x = -Math.PI / 2;
  horizon.position.y = -0.08;
  horizon.raycast = () => {};

  scene.add(dome, horizon);
  if (scene.fog) scene.fog.color.setHex(HORIZON_HEX);

  return {
    update: (_dt: number, elapsed: number) => {
      // Wrapped to 0..1 to keep shader precision; no allocations.
      drift.set((elapsed * 0.004) % 1, (elapsed * 0.007) % 1, (elapsed * 0.0018) % 1);
    },
    dispose: () => {
      scene.remove(dome, horizon);
      skyGeom.dispose();
      skyMat.dispose();
      cloudTex.dispose();
      horizonGeom.dispose();
      horizonMat.dispose();
    },
  };
}