import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { ESPRESSO_MACHINE_SLOTS, KITCHEN_SLOT_COORDS } from './constants.ts';
import type { CookingSlot } from './types.ts';

export type BurstTone = 'cash' | 'level' | 'perfect';

export interface CafeParticleContext {
  espressoMachines: number;
  espressoBrewing: boolean;
  cookingSlots: CookingSlot[];
}

export interface CafeParticleHandle {
  update: (dt: number, elapsed: number, context: CafeParticleContext) => void;
  emitBurst: (worldPos: THREE.Vector3, tone: BurstTone) => void;
  emitRewardBurst: (x: number, y: number, z: number, tone: BurstTone) => void;
  /** Point size is read from the live viewport, so this needs no work. */
  setViewport: (height: number, pixelRatio: number, fov: number) => void;
  dispose: () => void;
}
export type CafeParticlesHandle = CafeParticleHandle;

// Tune these if the emitters sit above or below your models.
const ESPRESSO_STEAM_Y = 1.6;
const FRYER_Y = 1.08;
const GRILL_Y = 1.12;
// Matches the window shafts in cafeLighting.ts
const SHAFT_XS = [-5.9, -3.3, 6.0] as const;
const DUST_COUNT = 90;

const VERTEX = /* glsl */ `
  attribute float aSize;
  attribute float aAlpha;
  attribute vec3 aTint;
  uniform float uScale;
  varying float vAlpha;
  varying vec3 vTint;
  void main() {
    vAlpha = aAlpha;
    vTint = aTint;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_PointSize = min(aSize * uScale / max(-mv.z, 0.1), 96.0);
    gl_Position = projectionMatrix * mv;
  }
`;

const FRAGMENT = /* glsl */ `
  uniform sampler2D uMap;
  varying float vAlpha;
  varying vec3 vTint;
  void main() {
    float a = texture2D(uMap, gl_PointCoord).a * vAlpha;
    if (a < 0.004) discard;
    gl_FragColor = vec4(vTint, a);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

function createSoftCircle(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Could not initialize 2D context for particle texture.');
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.45, 'rgba(255,255,255,0.55)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(canvas);
}

/** Fixed-size ring buffer of point sprites. spawn() and step() never allocate. */
class Pool {
  readonly points: THREE.Points;
  private readonly count: number;
  private readonly gravity: number;
  private readonly grow: number;
  private readonly fadeIn: boolean;
  private readonly geometry = new THREE.BufferGeometry();
  private readonly material: THREE.ShaderMaterial;
  private readonly pos: Float32Array;
  private readonly tint: Float32Array;
  private readonly size: Float32Array;
  private readonly alpha: Float32Array;
  private readonly vel: Float32Array;
  private readonly life: Float32Array;
  private readonly maxLife: Float32Array;
  private readonly baseSize: Float32Array;
  private readonly baseAlpha: Float32Array;
  private readonly viewport = new THREE.Vector4();
  private cursor = 0;
  private dirty = true;

  constructor(
    count: number,
    map: THREE.Texture,
    blending: THREE.Blending,
    gravity: number,
    grow: number,
    fadeIn: boolean,
  ) {
    this.count = count;
    this.gravity = gravity;
    this.grow = grow;
    this.fadeIn = fadeIn;
    this.pos = new Float32Array(count * 3);
    this.tint = new Float32Array(count * 3);
    this.vel = new Float32Array(count * 3);
    this.size = new Float32Array(count);
    this.alpha = new Float32Array(count);
    this.life = new Float32Array(count);
    this.maxLife = new Float32Array(count);
    this.baseSize = new Float32Array(count);
    this.baseAlpha = new Float32Array(count);
    const attr = (name: string, data: Float32Array, itemSize: number): void => {
      const a = new THREE.BufferAttribute(data, itemSize);
      a.setUsage(THREE.DynamicDrawUsage);
      this.geometry.setAttribute(name, a);
    };
    attr('position', this.pos, 3);
    attr('aTint', this.tint, 3);
    attr('aSize', this.size, 1);
    attr('aAlpha', this.alpha, 1);
    this.material = new THREE.ShaderMaterial({
      uniforms: { uMap: { value: map }, uScale: { value: 500 } },
      vertexShader: VERTEX,
      fragmentShader: FRAGMENT,
      transparent: true,
      depthWrite: false,
      blending,
    });
    this.points = new THREE.Points(this.geometry, this.material);
    this.points.frustumCulled = false;
    this.points.raycast = () => {};
    this.points.onBeforeRender = (renderer, _scene, camera) => {
      renderer.getCurrentViewport(this.viewport);
      const u = this.material.uniforms.uScale;
      if (u) u.value = this.viewport.w * 0.5 * (camera.projectionMatrix.elements[5] ?? 1);
      this.material.uniformsNeedUpdate = true;
    };
  }

  spawn(
    x: number, y: number, z: number,
    vx: number, vy: number, vz: number,
    color: THREE.Color, size: number, alpha: number, life: number,
  ): void {
    const i = this.cursor;
    const j = i * 3;
    this.cursor = (i + 1) % this.count;
    this.pos[j] = x;
    this.pos[j + 1] = y;
    this.pos[j + 2] = z;
    this.vel[j] = vx;
    this.vel[j + 1] = vy;
    this.vel[j + 2] = vz;
    this.tint[j] = color.r;
    this.tint[j + 1] = color.g;
    this.tint[j + 2] = color.b;
    this.baseSize[i] = size;
    this.baseAlpha[i] = alpha;
    this.life[i] = life;
    this.maxLife[i] = life;
    this.dirty = true;
  }

  isDead(i: number): boolean {
    return this.life[i]! <= 0;
  }

  step(dt: number): void {
    let alive = false;
    for (let i = 0; i < this.count; i += 1) {
      if (this.life[i]! <= 0) continue;
      alive = true;
      this.life[i]! -= dt;
      const left = Math.max(0, this.life[i]! / this.maxLife[i]!);
      const j = i * 3;
      this.vel[j + 1]! += this.gravity * dt;
      this.pos[j]! += this.vel[j]! * dt;
      this.pos[j + 1]! += this.vel[j + 1]! * dt;
      this.pos[j + 2]! += this.vel[j + 2]! * dt;
      this.size[i] = this.baseSize[i]! * (1 + this.grow * (1 - left));
      const envelope = this.fadeIn ? Math.sin(Math.PI * left) : left;
      this.alpha[i] = this.baseAlpha[i]! * Math.max(0, envelope);
    }
    if (!alive && !this.dirty) return;
    this.dirty = alive;
    for (const name in this.geometry.attributes) {
      this.geometry.attributes[name]!.needsUpdate = true;
    }
  }

  dispose(): void {
    this.geometry.dispose();
    this.material.dispose();
  }
}

const rand = (min: number, max: number): number => min + Math.random() * (max - min);

export function createCafeParticles(scene: THREE.Scene): CafeParticleHandle {
  const map = createSoftCircle();
  const steam = new Pool(140, map, THREE.NormalBlending, 0.05, 2.0, true);
  const sparks = new Pool(120, map, THREE.AdditiveBlending, -2.4, -0.5, false);
  const dust = new Pool(DUST_COUNT, map, THREE.AdditiveBlending, 0, 0, true);
  const bursts = new Pool(160, map, THREE.AdditiveBlending, -3.2, -0.4, false);
  const pools = [steam, sparks, dust, bursts];

  const group = new THREE.Group();
  group.name = 'cafe-particles';
  for (const pool of pools) group.add(pool.points);
  scene.add(group);

  const steamColor = new THREE.Color(0xfff4e6);
  const smokeColor = new THREE.Color(0x3b3532);
  // Values above 1.0 are what the bloom threshold picks up.
  const sparkColor = new THREE.Color(0xffa53a).multiplyScalar(2.4);
  const dustColor = new THREE.Color(0xffe2b0);
  const toneColors: Record<BurstTone, THREE.Color> = {
    cash: new THREE.Color(0xffd24a).multiplyScalar(2.0),
    level: new THREE.Color(0xc084fc).multiplyScalar(2.0),
    perfect: new THREE.Color(0x4ade80).multiplyScalar(1.8),
  };

  const espressoAcc = new Float32Array(ESPRESSO_MACHINE_SLOTS.length);
  const sparkAcc = new Map<CookingSlot['id'], number>();
  const wispAcc = new Map<CookingSlot['id'], number>();
  const lastState = new Map<CookingSlot['id'], CookingSlot['state']>();

  const burst = (x: number, y: number, z: number, color: THREE.Color, n: number): void => {
    for (let i = 0; i < n; i += 1) {
      const angle = Math.random() * Math.PI * 2;
      const r = rand(0.3, 1.3);
      bursts.spawn(
        x, y, z,
        Math.cos(angle) * r, rand(0.8, 2.2), Math.sin(angle) * r,
        color, rand(0.05, 0.1), 0.95, rand(0.5, 0.9),
      );
    }
  };

  const spawnDust = (life: number): void => {
    const shaftX = SHAFT_XS[Math.floor(Math.random() * SHAFT_XS.length)] ?? 0;
    const t = Math.random(); // 0 = window, 1 = floor
    dust.spawn(
      shaftX - 1.89 * t + rand(-0.7, 0.7),
      3.6 - 3.3 * t + rand(-0.25, 0.25),
      8.8 - 4.5 * t + rand(-0.3, 0.2),
      rand(-0.04, 0.04), rand(-0.03, 0.025), rand(-0.04, 0.04),
      dustColor, rand(0.018, 0.04), rand(0.25, 0.55), life,
    );
  };
  for (let i = 0; i < DUST_COUNT; i += 1) spawnDust(rand(1, 12));

  const emitRewardBurst = (x: number, y: number, z: number, tone: BurstTone): void => {
    burst(x, y, z, toneColors[tone], tone === 'level' ? 36 : 20);
  };

  return {
    update: (dt, _elapsed, context) => {
      // 1. Espresso steam
      const machines = Math.min(context.espressoMachines, ESPRESSO_MACHINE_SLOTS.length);
      const brewing = context.espressoBrewing;
      for (let m = 0; m < machines; m += 1) {
        const slot = ESPRESSO_MACHINE_SLOTS[m]!;
        espressoAcc[m]! += dt * (brewing ? 9 : 2);
        while (espressoAcc[m]! >= 1) {
          espressoAcc[m]! -= 1;
          steam.spawn(
            slot.x + rand(-0.12, 0.12), ESPRESSO_STEAM_Y, slot.z + rand(-0.08, 0.08),
            rand(-0.05, 0.05), brewing ? rand(0.4, 0.65) : rand(0.18, 0.3), rand(-0.04, 0.04),
            steamColor, rand(0.09, 0.14), brewing ? 0.34 : 0.18, rand(0.9, 1.5),
          );
        }
      }

      // 2. Grill and fryer sizzle
      for (let s = 0; s < context.cookingSlots.length; s += 1) {
        const slot = context.cookingSlots[s]!;
        const coord = KITCHEN_SLOT_COORDS[slot.id];
        const y = slot.id.startsWith('fryer') ? FRYER_Y : GRILL_Y;
        const prev = lastState.get(slot.id);
        lastState.set(slot.id, slot.state);
        if (prev !== undefined && prev !== slot.state) {
          if (slot.state === 'ready') burst(coord.x, y + 0.15, coord.z, sparkColor, 16);
          if (slot.state === 'burnt') burst(coord.x, y + 0.15, coord.z, smokeColor, 16);
        }
        if (slot.state === 'idle') continue;

        const burnt = slot.state === 'burnt';
        let sparkCount = (sparkAcc.get(slot.id) ?? 0) + dt * (slot.state === 'cooking' ? 14 : burnt ? 0 : 4);
        while (sparkCount >= 1) {
          sparkCount -= 1;
          sparks.spawn(
            coord.x + rand(-0.22, 0.22), y, coord.z + rand(-0.18, 0.18),
            rand(-0.35, 0.35), rand(0.45, 1.1), rand(-0.35, 0.35),
            sparkColor, rand(0.025, 0.05), 0.9, rand(0.25, 0.55),
          );
        }
        sparkAcc.set(slot.id, sparkCount);

        let wispCount = (wispAcc.get(slot.id) ?? 0) + dt * (burnt ? 6 : 2.5);
        while (wispCount >= 1) {
          wispCount -= 1;
          steam.spawn(
            coord.x + rand(-0.18, 0.18), y + 0.1, coord.z + rand(-0.12, 0.12),
            rand(-0.06, 0.06), rand(0.25, 0.45), rand(-0.04, 0.04),
            burnt ? smokeColor : steamColor, rand(0.11, 0.17), burnt ? 0.4 : 0.14, rand(1, 1.6),
          );
        }
        wispAcc.set(slot.id, wispCount);
      }

      // 3. Dust motes: keep the population constant
      for (let i = 0; i < DUST_COUNT; i += 1) {
        if (dust.isDead(i)) spawnDust(rand(6, 12));
      }

      for (let i = 0; i < pools.length; i += 1) pools[i]!.step(dt);
    },
    // 4. Feedback bursts
    emitBurst: (p, tone) => emitRewardBurst(p.x, p.y, p.z, tone),
    emitRewardBurst,
    setViewport: () => {},
    dispose: () => {
      scene.remove(group);
      for (const pool of pools) pool.dispose();
      map.dispose();
    },
  };
}

// ---------------- Selective (threshold) bloom ----------------

export interface CafeBloomHandle {
  render: (dt: number) => void;
  setSize: (width: number, height: number, pixelRatio: number) => void;
  setBloomEnabled: (enabled: boolean) => void;
  dispose: () => void;
}

const MAX_BLOOM_PIXEL_RATIO = 1.5;

export function createCafeBloom(
  renderer: THREE.WebGLRenderer,
  scene: THREE.Scene,
  camera: THREE.Camera,
): CafeBloomHandle {
  const size = renderer.getSize(new THREE.Vector2());
  // Multisampled HDR target keeps the anti-aliasing that a default composer loses.
  const target = new THREE.WebGLRenderTarget(size.x, size.y, {
    type: THREE.HalfFloatType,
    samples: 4,
  });
  const composer = new EffectComposer(renderer, target);
  const renderPass = new RenderPass(scene, camera);
  // strength, radius, threshold
  const bloomPass = new UnrealBloomPass(size.clone(), 0.22, 0.4, 1.05);
  const outputPass = new OutputPass(); // applies ACES tone mapping and sRGB once
  composer.addPass(renderPass);
  composer.addPass(bloomPass);
  composer.addPass(outputPass);

  let enabled = true;
  const setSize = (width: number, height: number, pixelRatio: number): void => {
    composer.setPixelRatio(Math.min(pixelRatio, MAX_BLOOM_PIXEL_RATIO));
    composer.setSize(width, height);
  };
  setSize(size.x, size.y, renderer.getPixelRatio());

  return {
    render: (dt) => {
      if (enabled) composer.render(dt);
      else renderer.render(scene, camera);
    },
    setSize,
    setBloomEnabled: (value) => {
      enabled = value;
    },
    dispose: () => {
      renderPass.dispose();
      bloomPass.dispose();
      outputPass.dispose();
      composer.dispose(); // also frees both render targets
    },
  };
}