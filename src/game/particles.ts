import * as THREE from 'three';
import { ESPRESSO_MACHINE_SLOTS, KITCHEN_SLOT_COORDS } from './constants.ts';
import type { CookingSlot, CookingSlotId, FeedbackTone } from './types.ts';

/**
 * Step 15: Pooled café particle system.
 *
 * Everything is pre-allocated: two bounded point clouds (soft alpha puffs and
 * additive warm glow specks) share one procedural soft-circle canvas texture.
 * Per-frame `update()` only mutates typed arrays — zero THREE.* allocations.
 *
 * The additive glow layer doubles as a selective, performance-friendly
 * "bloom" polish for brewing espresso, searing grills/fryers, sunlit window
 * shafts and payout/level bursts. Because it is composited at the particle
 * level, the existing ACES lighting pipeline, sky/glass polish, order tickets
 * (toneMapped: false sprites) and DOM HUD stay completely crisp and untouched.
 */

export interface CafeParticleContext {
  espressoMachines: number;
  espressoBrewing: boolean;
  cookingSlots: readonly CookingSlot[];
}

export interface CafeParticleHandle {
  update: (dt: number, elapsed: number, context: CafeParticleContext) => void;
  setViewport: (heightPx: number, pixelRatio: number, fovDeg?: number) => void;
  emitRewardBurst: (x: number, y: number, z: number, tone: FeedbackTone) => void;
  dispose: () => void;
}

const MAX_SOFT_PARTICLES = 220;
const MAX_GLOW_PARTICLES = 180;
const MOTE_COUNT = 22;
const WINDOW_HAZE_COUNT = 6;
const RESERVED_GLOW = MOTE_COUNT + WINDOW_HAZE_COUNT;

// Window shaft geometry mirrors cafeLighting.ts (sun offset 9, 17, 22).
const SHAFT_TOP_Y = 3.6;
const SHAFT_TOP_Z = 8.9;
const SUN_RATIO_X = 9 / 17;
const SUN_RATIO_Z = 22 / 17;
const WINDOW_SHAFTS: ReadonlyArray<readonly [number, number]> = [
  [-5.9, 1.5],
  [-3.3, 1.0],
  [6.0, 1.5],
];

const SLOT_INDEX: Record<CookingSlotId, number> = {
  'fryer-1': 0,
  'fryer-2': 1,
  'grill-1': 2,
  'grill-2': 3,
};

// Precomputed linear-light colours (rendered through colorspace_fragment only;
// materials are toneMapped: false so glows stay warm and predictable).
const COL_STEAM: readonly [number, number, number] = [1.0, 0.86, 0.68];
const COL_FRYER_WISP: readonly [number, number, number] = [0.95, 0.74, 0.4];
const COL_GRILL_WISP: readonly [number, number, number] = [0.78, 0.58, 0.34];
const COL_BURNT_SMOKE: readonly [number, number, number] = [0.11, 0.095, 0.085];
const COL_EMBER_GOLD: readonly [number, number, number] = [1.0, 0.58, 0.13];
const COL_EMBER_ORANGE: readonly [number, number, number] = [1.0, 0.34, 0.06];
const COL_AURA_BREW: readonly [number, number, number] = [1.0, 0.72, 0.4];
const COL_AURA_EMBER: readonly [number, number, number] = [1.0, 0.44, 0.13];
const COL_DUST: readonly [number, number, number] = [1.0, 0.74, 0.38];
const COL_REWARD_GOLD: readonly [number, number, number] = [1.0, 0.7, 0.2];
const COL_REWARD_TEAL: readonly [number, number, number] = [0.2, 0.84, 0.68];
const COL_REWARD_PINK: readonly [number, number, number] = [1.0, 0.42, 0.56];
const COL_REWARD_CREAM: readonly [number, number, number] = [1.0, 0.93, 0.76];

const TAU = Math.PI * 2;

function createSoftCircleTexture(size = 64): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Could not initialize 2D context for particle soft-circle texture.');
  }
  const half = size / 2;
  const gradient = ctx.createRadialGradient(half, half, 0, half, half, half);
  gradient.addColorStop(0, 'rgba(255, 255, 255, 1)');
  gradient.addColorStop(0.28, 'rgba(255, 255, 255, 0.82)');
  gradient.addColorStop(0.58, 'rgba(255, 255, 255, 0.36)');
  gradient.addColorStop(0.82, 'rgba(255, 255, 255, 0.1)');
  gradient.addColorStop(1, 'rgba(255, 255, 255, 0)');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.NoColorSpace;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}

const PARTICLE_VERTEX = /* glsl */ `
  attribute float aSize;
  attribute float aAlpha;
  attribute vec3 aColor;
  uniform float uFocalPx;
  varying vec3 vColor;
  varying float vAlpha;

  void main() {
    vColor = aColor;
    vAlpha = aAlpha;
    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mvPosition;
    float depth = max(0.2, -mvPosition.z);
    gl_PointSize = clamp(aSize * uFocalPx / depth, 0.0, 260.0);
  }
`;

const PARTICLE_FRAGMENT = /* glsl */ `
  uniform sampler2D uSoftCircle;
  varying vec3 vColor;
  varying float vAlpha;

  void main() {
    float falloff = texture2D(uSoftCircle, gl_PointCoord).a;
    float alpha = falloff * vAlpha;
    if (alpha < 0.003) discard;
    gl_FragColor = vec4(vColor, alpha);
    #include <colorspace_fragment>
  }
`;

interface ParticlePoolOptions {
  scene: THREE.Scene;
  capacity: number;
  startIndex: number;
  additive: boolean;
  texture: THREE.CanvasTexture;
  renderOrder: number;
}

class ParticlePool {
  readonly capacity: number;
  readonly startIndex: number;
  readonly points: THREE.Points;

  private readonly geometry: THREE.BufferGeometry;
  private readonly material: THREE.ShaderMaterial;
  private readonly positionAttr: THREE.BufferAttribute;
  private readonly colorAttr: THREE.BufferAttribute;
  private readonly sizeAttr: THREE.BufferAttribute;
  private readonly alphaAttr: THREE.BufferAttribute;
  private readonly focalUniform: { value: number };

  private readonly renderPositions: Float32Array;
  private readonly renderColors: Float32Array;
  private readonly renderSizes: Float32Array;
  private readonly renderAlphas: Float32Array;

  private readonly px: Float32Array;
  private readonly py: Float32Array;
  private readonly pz: Float32Array;
  private readonly vx: Float32Array;
  private readonly vy: Float32Array;
  private readonly vz: Float32Array;
  private readonly life: Float32Array;
  private readonly maxLife: Float32Array;
  private readonly size0: Float32Array;
  private readonly size1: Float32Array;
  private readonly alpha0: Float32Array;
  private readonly drag: Float32Array;
  private readonly gravity: Float32Array;
  private readonly active: Uint8Array;
  private readonly additive: boolean;

  private cursor: number;
  private colorsDirty = true;

  constructor(options: ParticlePoolOptions) {
    this.capacity = options.capacity;
    this.startIndex = options.startIndex;
    this.additive = options.additive;
    this.cursor = options.startIndex;

    const n = this.capacity;
    this.renderPositions = new Float32Array(n * 3);
    this.renderColors = new Float32Array(n * 3);
    this.renderSizes = new Float32Array(n);
    this.renderAlphas = new Float32Array(n);
    this.px = new Float32Array(n);
    this.py = new Float32Array(n);
    this.pz = new Float32Array(n);
    this.vx = new Float32Array(n);
    this.vy = new Float32Array(n);
    this.vz = new Float32Array(n);
    this.life = new Float32Array(n);
    this.maxLife = new Float32Array(n);
    this.size0 = new Float32Array(n);
    this.size1 = new Float32Array(n);
    this.alpha0 = new Float32Array(n);
    this.drag = new Float32Array(n);
    this.gravity = new Float32Array(n);
    this.active = new Uint8Array(n);

    this.geometry = new THREE.BufferGeometry();
    this.positionAttr = new THREE.BufferAttribute(this.renderPositions, 3);
    this.positionAttr.setUsage(THREE.DynamicDrawUsage);
    this.colorAttr = new THREE.BufferAttribute(this.renderColors, 3);
    this.colorAttr.setUsage(THREE.DynamicDrawUsage);
    this.sizeAttr = new THREE.BufferAttribute(this.renderSizes, 1);
    this.sizeAttr.setUsage(THREE.DynamicDrawUsage);
    this.alphaAttr = new THREE.BufferAttribute(this.renderAlphas, 1);
    this.alphaAttr.setUsage(THREE.DynamicDrawUsage);
    this.geometry.setAttribute('position', this.positionAttr);
    this.geometry.setAttribute('aColor', this.colorAttr);
    this.geometry.setAttribute('aSize', this.sizeAttr);
    this.geometry.setAttribute('aAlpha', this.alphaAttr);
    this.geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, 0), 12);

    this.focalUniform = { value: 760 };
    this.material = new THREE.ShaderMaterial({
      uniforms: {
        uSoftCircle: { value: options.texture },
        uFocalPx: this.focalUniform,
      },
      vertexShader: PARTICLE_VERTEX,
      fragmentShader: PARTICLE_FRAGMENT,
      transparent: true,
      depthTest: true,
      depthWrite: false,
      blending: options.additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      // Keep designed warm colours; never tone-map particle glows.
      toneMapped: false,
    });

    this.points = new THREE.Points(this.geometry, this.material);
    this.points.frustumCulled = false;
    this.points.renderOrder = options.renderOrder;
    this.points.raycast = () => {};
    options.scene.add(this.points);
  }

  setFocalPx(focalPx: number): void {
    this.focalUniform.value = focalPx;
  }

  spawn(
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    life: number,
    size0: number,
    size1: number,
    alpha0: number,
    r: number,
    g: number,
    b: number,
    drag: number,
    gravity: number,
  ): void {
    const idx = this.cursor;
    this.cursor += 1;
    if (this.cursor >= this.capacity) this.cursor = this.startIndex;

    this.px[idx] = x;
    this.py[idx] = y;
    this.pz[idx] = z;
    this.vx[idx] = vx;
    this.vy[idx] = vy;
    this.vz[idx] = vz;
    this.life[idx] = life;
    this.maxLife[idx] = life;
    this.size0[idx] = size0;
    this.size1[idx] = size1;
    this.alpha0[idx] = alpha0;
    this.drag[idx] = drag;
    this.gravity[idx] = gravity;
    this.active[idx] = 1;

    const i3 = idx * 3;
    this.renderPositions[i3] = x;
    this.renderPositions[i3 + 1] = y;
    this.renderPositions[i3 + 2] = z;
    this.renderColors[i3] = r;
    this.renderColors[i3 + 1] = g;
    this.renderColors[i3 + 2] = b;
    this.renderSizes[idx] = size0;
    this.renderAlphas[idx] = 0;
    this.colorsDirty = true;
  }

  writeVertex(index: number, x: number, y: number, z: number, size: number, alpha: number): void {
    const i3 = index * 3;
    this.renderPositions[i3] = x;
    this.renderPositions[i3 + 1] = y;
    this.renderPositions[i3 + 2] = z;
    this.renderSizes[index] = size;
    this.renderAlphas[index] = alpha;
  }

  writeColor(index: number, r: number, g: number, b: number): void {
    const i3 = index * 3;
    this.renderColors[i3] = r;
    this.renderColors[i3 + 1] = g;
    this.renderColors[i3 + 2] = b;
    this.colorsDirty = true;
  }

  updatePhysics(dt: number): void {
    const fadePower = this.additive ? 1.35 : 0.78;
    for (let i = this.startIndex; i < this.capacity; i += 1) {
      if (this.active[i] === 0) continue;
      const remaining = this.life[i]! - dt;
      if (remaining <= 0) {
        this.active[i] = 0;
        this.renderAlphas[i] = 0;
        this.renderSizes[i] = 0;
        continue;
      }
      this.life[i] = remaining;
      const age = 1 - remaining / this.maxLife[i]!;
      const dragFactor = Math.exp(-this.drag[i]! * dt);
      const vx = this.vx[i]! * dragFactor;
      const vz = this.vz[i]! * dragFactor;
      const vy = this.vy[i]! * dragFactor + this.gravity[i]! * dt;
      this.vx[i] = vx;
      this.vy[i] = vy;
      this.vz[i] = vz;

      const x = this.px[i]! + vx * dt;
      const y = this.py[i]! + vy * dt;
      const z = this.pz[i]! + vz * dt;
      this.px[i] = x;
      this.py[i] = y;
      this.pz[i] = z;

      const s = this.size0[i]! + (this.size1[i]! - this.size0[i]!) * age;
      let a: number;
      if (this.additive) {
        a = this.alpha0[i]! * Math.pow(1 - age, fadePower);
      } else {
        a = this.alpha0[i]! * Math.pow(Math.max(0, Math.sin(Math.PI * age)), fadePower);
      }

      const i3 = i * 3;
      this.renderPositions[i3] = x;
      this.renderPositions[i3 + 1] = y;
      this.renderPositions[i3 + 2] = z;
      this.renderSizes[i] = s;
      this.renderAlphas[i] = a;
    }
  }

  commit(): void {
    this.positionAttr.needsUpdate = true;
    this.sizeAttr.needsUpdate = true;
    this.alphaAttr.needsUpdate = true;
    if (this.colorsDirty) {
      this.colorAttr.needsUpdate = true;
      this.colorsDirty = false;
    }
  }

  dispose(): void {
    this.points.removeFromParent();
    this.geometry.dispose();
    this.material.dispose();
  }
}

export class CafeParticleSystem implements CafeParticleHandle {
  private readonly texture: THREE.CanvasTexture;
  private readonly softPool: ParticlePool;
  private readonly glowPool: ParticlePool;

  private readonly espressoTimers = new Float32Array(4);
  private readonly auraTimers = new Float32Array(4);
  private readonly slotWispTimers = new Float32Array(4);
  private readonly slotSparkTimers = new Float32Array(4);
  private readonly slotAuraTimers = new Float32Array(4);
  private readonly lastSlotStates = new Uint8Array(4);
  private hasContextSnapshot = false;

  // Persistent sunlit dust motes + soft warm window haze.
  private readonly moteBaseX = new Float32Array(MOTE_COUNT);
  private readonly moteBaseY = new Float32Array(MOTE_COUNT);
  private readonly moteBaseZ = new Float32Array(MOTE_COUNT);
  private readonly motePhase = new Float32Array(MOTE_COUNT);
  private readonly moteSpeed = new Float32Array(MOTE_COUNT);
  private readonly moteAmpX = new Float32Array(MOTE_COUNT);
  private readonly moteAmpY = new Float32Array(MOTE_COUNT);
  private readonly moteAmpZ = new Float32Array(MOTE_COUNT);
  private readonly moteSize = new Float32Array(MOTE_COUNT);
  private readonly moteAlpha = new Float32Array(MOTE_COUNT);
  private readonly hazeX = new Float32Array(WINDOW_HAZE_COUNT);
  private readonly hazeY = new Float32Array(WINDOW_HAZE_COUNT);
  private readonly hazeZ = new Float32Array(WINDOW_HAZE_COUNT);
  private readonly hazePhase = new Float32Array(WINDOW_HAZE_COUNT);
  private readonly hazeSize = new Float32Array(WINDOW_HAZE_COUNT);
  private readonly hazeAlpha = new Float32Array(WINDOW_HAZE_COUNT);

  private focalHeight = 720;
  private focalPixelRatio = 1;
  private focalFov = 52;
  private disposed = false;

  constructor(scene: THREE.Scene) {
    this.texture = createSoftCircleTexture(64);
    this.softPool = new ParticlePool({
      scene,
      capacity: MAX_SOFT_PARTICLES,
      startIndex: 0,
      additive: false,
      texture: this.texture,
      renderOrder: 4,
    });
    this.glowPool = new ParticlePool({
      scene,
      capacity: MAX_GLOW_PARTICLES,
      startIndex: RESERVED_GLOW,
      additive: true,
      texture: this.texture,
      renderOrder: 5,
    });

    for (let i = 0; i < 4; i += 1) {
      this.lastSlotStates[i] = 0;
    }
    this.initWindowParticles();
  }

  setViewport(heightPx: number, pixelRatio: number, fovDeg = 52): void {
    this.focalHeight = Math.max(1, heightPx);
    this.focalPixelRatio = Math.max(0.5, pixelRatio);
    this.focalFov = fovDeg;
    this.applyFocal();
  }

  private applyFocal(): void {
    const fovRad = (this.focalFov * Math.PI) / 180;
    const focalPx = (this.focalHeight * this.focalPixelRatio) / (2 * Math.tan(fovRad / 2));
    this.softPool.setFocalPx(focalPx);
    this.glowPool.setFocalPx(focalPx);
  }

  private initWindowParticles(): void {
    for (let i = 0; i < MOTE_COUNT; i += 1) {
      const shaft = WINDOW_SHAFTS[i % WINDOW_SHAFTS.length]!;
      const shaftX = shaft[0];
      const shaftWidth = shaft[1];
      const y = 0.5 + Math.random() * 2.7;
      const drop = SHAFT_TOP_Y - y;
      const xCenter = shaftX - SUN_RATIO_X * drop;
      const zCenter = SHAFT_TOP_Z - SUN_RATIO_Z * drop;
      this.moteBaseX[i] = xCenter + (Math.random() - 0.5) * shaftWidth * 0.72;
      this.moteBaseY[i] = y;
      this.moteBaseZ[i] = zCenter + (Math.random() - 0.5) * 0.9;
      this.motePhase[i] = Math.random() * TAU;
      this.moteSpeed[i] = 0.16 + Math.random() * 0.22;
      this.moteAmpX[i] = 0.12 + Math.random() * 0.14;
      this.moteAmpY[i] = 0.08 + Math.random() * 0.12;
      this.moteAmpZ[i] = 0.14 + Math.random() * 0.16;
      this.moteSize[i] = 0.035 + Math.random() * 0.045;
      this.moteAlpha[i] = 0.26 + Math.random() * 0.24;
      this.glowPool.writeColor(i, COL_DUST[0], COL_DUST[1], COL_DUST[2]);
    }

    for (let i = 0; i < WINDOW_HAZE_COUNT; i += 1) {
      const shaft = WINDOW_SHAFTS[i % WINDOW_SHAFTS.length]!;
      const shaftX = shaft[0];
      const y = 1.25 + Math.random() * 1.5;
      const drop = SHAFT_TOP_Y - y;
      const index = MOTE_COUNT + i;
      this.hazeX[index - MOTE_COUNT] = shaftX - SUN_RATIO_X * drop + (Math.random() - 0.5) * 0.35;
      this.hazeY[index - MOTE_COUNT] = y;
      this.hazeZ[index - MOTE_COUNT] = SHAFT_TOP_Z - SUN_RATIO_Z * drop;
      this.hazePhase[index - MOTE_COUNT] = Math.random() * TAU;
      this.hazeSize[index - MOTE_COUNT] = 0.9 + Math.random() * 0.55;
      this.hazeAlpha[index - MOTE_COUNT] = 0.02 + Math.random() * 0.015;
      this.glowPool.writeColor(index, 1.0, 0.68, 0.34);
    }
  }

  private updateWindowParticles(elapsed: number): void {
    for (let i = 0; i < MOTE_COUNT; i += 1) {
      const phase = this.motePhase[i]!;
      const speed = this.moteSpeed[i]!;
      const x =
        this.moteBaseX[i]! +
        Math.sin(elapsed * speed + phase) * this.moteAmpX[i]! +
        Math.sin(elapsed * speed * 0.37 + phase * 2.1) * this.moteAmpX[i]! * 0.4;
      const y =
        this.moteBaseY[i]! +
        Math.sin(elapsed * speed * 0.62 + phase * 1.3) * this.moteAmpY[i]!;
      const z =
        this.moteBaseZ[i]! +
        Math.cos(elapsed * speed * 0.8 + phase * 0.6) * this.moteAmpZ[i]!;
      const twinkle = 0.55 + 0.45 * Math.sin(elapsed * (0.8 + (i % 5) * 0.12) + phase * 2.3);
      const alpha = this.moteAlpha[i]! * Math.max(0.12, twinkle);
      const size = this.moteSize[i]! * (0.86 + 0.14 * Math.sin(elapsed * speed * 1.7 + phase));
      this.glowPool.writeVertex(i, x, y, z, size, alpha);
    }

    for (let i = 0; i < WINDOW_HAZE_COUNT; i += 1) {
      const phase = this.hazePhase[i]!;
      const pulse = 0.72 + 0.28 * Math.sin(elapsed * 0.42 + phase);
      const x = this.hazeX[i]! + Math.sin(elapsed * 0.14 + phase) * 0.18;
      const y = this.hazeY[i]! + Math.sin(elapsed * 0.19 + phase * 1.4) * 0.1;
      const z = this.hazeZ[i]!;
      this.glowPool.writeVertex(
        MOTE_COUNT + i,
        x,
        y,
        z,
        this.hazeSize[i]! * (0.94 + 0.06 * pulse),
        this.hazeAlpha[i]! * pulse,
      );
    }
  }

  private emitEspresso(dt: number, context: CafeParticleContext): void {
    const machines = Math.max(0, Math.min(4, Math.floor(context.espressoMachines)));
    const brewing = context.espressoBrewing;
    for (let i = 0; i < 4; i += 1) {
      if (i >= machines) {
        this.espressoTimers[i] = 0;
        this.auraTimers[i] = 0;
        continue;
      }
      const slot = ESPRESSO_MACHINE_SLOTS[i]!;
      const steamRate = brewing ? 13.5 : 1.7;
      let steamAcc = this.espressoTimers[i]! + dt * steamRate;
      let emitted = 0;
      while (steamAcc >= 1 && emitted < 4) {
        steamAcc -= 1;
        emitted += 1;
        const x = slot.x + (Math.random() - 0.5) * 0.34;
        const y = 1.68 + Math.random() * 0.12;
        const z = slot.z + 0.14 + (Math.random() - 0.5) * 0.14;
        const life = 1.05 + Math.random() * 1.1;
        const size0 = 0.11 + Math.random() * 0.06;
        this.softPool.spawn(
          x,
          y,
          z,
          (Math.random() - 0.5) * 0.12,
          0.28 + Math.random() * 0.36,
          (Math.random() - 0.5) * 0.09,
          life,
          size0,
          size0 * (2.0 + Math.random() * 0.7),
          (brewing ? 0.2 : 0.075) + Math.random() * (brewing ? 0.12 : 0.05),
          COL_STEAM[0],
          COL_STEAM[1],
          COL_STEAM[2],
          0.5,
          0.02,
        );
      }
      this.espressoTimers[i] = steamAcc;

      if (brewing) {
        let auraAcc = this.auraTimers[i]! + dt * 3.4;
        let auras = 0;
        while (auraAcc >= 1 && auras < 2) {
          auraAcc -= 1;
          auras += 1;
          this.glowPool.spawn(
            slot.x + (Math.random() - 0.5) * 0.22,
            1.86 + Math.random() * 0.1,
            slot.z + 0.18,
            (Math.random() - 0.5) * 0.04,
            0.05 + Math.random() * 0.05,
            0,
            0.85 + Math.random() * 0.55,
            0.72,
            1.05,
            0.05 + Math.random() * 0.025,
            COL_AURA_BREW[0],
            COL_AURA_BREW[1],
            COL_AURA_BREW[2],
            0.2,
            0,
          );
        }
        this.auraTimers[i] = auraAcc;
      } else {
        this.auraTimers[i] = 0;
      }
    }
  }

  private emitKitchen(dt: number, context: CafeParticleContext): void {
    const slots = context.cookingSlots;
    for (let s = 0; s < slots.length; s += 1) {
      const slot = slots[s]!;
      const idx = SLOT_INDEX[slot.id];
      const coord = KITCHEN_SLOT_COORDS[slot.id];
      const isFryer = slot.station === 'fryer';
      const state = slot.state === 'cooking' ? 1 : slot.state === 'ready' ? 2 : slot.state === 'burnt' ? 3 : 0;
      const prevState = this.lastSlotStates[idx]!;

      if (this.hasContextSnapshot) {
        if (prevState === 1 && state === 2) {
          this.emitSlotBurst(coord.x, isFryer ? 1.12 : 1.16, coord.z + 0.05, isFryer, false);
        } else if (prevState !== 3 && state === 3) {
          this.emitSlotBurst(coord.x, isFryer ? 1.12 : 1.16, coord.z + 0.05, isFryer, true);
        }
      }
      this.lastSlotStates[idx] = state;

      let wispRate = 0;
      let sparkRate = 0;
      let auraRate = 0;
      if (state === 1) {
        wispRate = isFryer ? 9.5 : 6.2;
        sparkRate = isFryer ? 15 : 8;
        auraRate = isFryer ? 7 : 5;
      } else if (state === 2) {
        wispRate = isFryer ? 2.6 : 1.9;
        sparkRate = 0.45;
      } else if (state === 3) {
        wispRate = 7.2;
      }

      let wispAcc = this.slotWispTimers[idx]! + dt * wispRate;
      let wisps = 0;
      while (wispAcc >= 1 && wisps < 3) {
        wispAcc -= 1;
        wisps += 1;
        if (state === 3) {
          this.softPool.spawn(
            coord.x + (Math.random() - 0.5) * 0.5,
            1.14 + Math.random() * 0.08,
            coord.z + 0.04 + (Math.random() - 0.5) * 0.3,
            (Math.random() - 0.5) * 0.12,
            0.32 + Math.random() * 0.3,
            (Math.random() - 0.5) * 0.1,
            0.95 + Math.random() * 0.8,
            0.1 + Math.random() * 0.06,
            0.3 + Math.random() * 0.16,
            0.24 + Math.random() * 0.1,
            COL_BURNT_SMOKE[0],
            COL_BURNT_SMOKE[1],
            COL_BURNT_SMOKE[2],
            0.7,
            -0.02,
          );
        } else {
          const palette = isFryer ? COL_FRYER_WISP : COL_GRILL_WISP;
          const x = coord.x + (Math.random() - 0.5) * (isFryer ? 0.62 : 0.72);
          const z = coord.z + 0.04 + (Math.random() - 0.5) * 0.34;
          const size0 = 0.065 + Math.random() * 0.05;
          this.softPool.spawn(
            x,
            1.12 + Math.random() * 0.08,
            z,
            (Math.random() - 0.5) * 0.14,
            0.24 + Math.random() * 0.34,
            (Math.random() - 0.5) * 0.12,
            0.5 + Math.random() * 0.56,
            size0,
            size0 * (2.0 + Math.random() * 0.6),
            (state === 1 ? 0.16 : 0.09) + Math.random() * 0.08,
            palette[0],
            palette[1],
            palette[2],
            0.8,
            -0.03,
          );
        }
      }
      this.slotWispTimers[idx] = wispAcc;

      let sparkAcc = this.slotSparkTimers[idx]! + dt * sparkRate;
      let sparks = 0;
      while (sparkAcc >= 1 && sparks < 3) {
        sparkAcc -= 1;
        sparks += 1;
        const color = isFryer ? COL_EMBER_GOLD : COL_EMBER_ORANGE;
        const x = coord.x + (Math.random() - 0.5) * (isFryer ? 0.54 : 0.64);
        const z = coord.z + 0.05 + (Math.random() - 0.5) * 0.28;
        this.glowPool.spawn(
          x,
          1.12 + Math.random() * 0.06,
          z,
          (Math.random() - 0.5) * 0.55,
          0.45 + Math.random() * 0.95,
          (Math.random() - 0.5) * 0.38,
          0.24 + Math.random() * 0.42,
          0.032 + Math.random() * 0.036,
          0.01,
          0.8 + Math.random() * 0.15,
          color[0],
          color[1],
          color[2],
          1.4,
          -1.7,
        );
      }
      this.slotSparkTimers[idx] = sparkAcc;

      if (auraRate > 0) {
        let slotAuraAcc = this.slotAuraTimers[idx]! + dt * auraRate;
        let auras = 0;
        while (slotAuraAcc >= 1 && auras < 2) {
          slotAuraAcc -= 1;
          auras += 1;
          this.glowPool.spawn(
            coord.x + (Math.random() - 0.5) * 0.3,
            1.26 + Math.random() * 0.12,
            coord.z + 0.08,
            (Math.random() - 0.5) * 0.06,
            0.08 + Math.random() * 0.08,
            0,
            0.38 + Math.random() * 0.34,
            0.38,
            0.58,
            0.06 + Math.random() * 0.035,
            COL_AURA_EMBER[0],
            COL_AURA_EMBER[1],
            COL_AURA_EMBER[2],
            0.3,
            0,
          );
        }
        this.slotAuraTimers[idx] = slotAuraAcc;
      } else {
        this.slotAuraTimers[idx] = 0;
      }
    }
  }

  private emitSlotBurst(x: number, y: number, z: number, isFryer: boolean, burnt: boolean): void {
    const sparkColor = isFryer ? COL_EMBER_GOLD : COL_EMBER_ORANGE;
    const sparkCount = burnt ? 7 : 11;
    for (let i = 0; i < sparkCount; i += 1) {
      const angle = Math.random() * TAU;
      const speed = 0.35 + Math.random() * 0.85;
      this.glowPool.spawn(
        x + (Math.random() - 0.5) * 0.28,
        y + Math.random() * 0.08,
        z + (Math.random() - 0.5) * 0.2,
        Math.cos(angle) * speed,
        0.55 + Math.random() * 1.15,
        Math.sin(angle) * speed * 0.6,
        0.4 + Math.random() * 0.55,
        0.034 + Math.random() * 0.042,
        0.01,
        0.92,
        burnt ? 1.0 : sparkColor[0],
        burnt ? 0.3 : sparkColor[1],
        burnt ? 0.08 : sparkColor[2],
        1.2,
        -2.0,
      );
    }

    const puffCount = burnt ? 8 : 5;
    for (let i = 0; i < puffCount; i += 1) {
      const palette = burnt ? COL_BURNT_SMOKE : isFryer ? COL_FRYER_WISP : COL_GRILL_WISP;
      const size0 = 0.1 + Math.random() * 0.08;
      this.softPool.spawn(
        x + (Math.random() - 0.5) * 0.36,
        y + 0.04 + Math.random() * 0.12,
        z + (Math.random() - 0.5) * 0.22,
        (Math.random() - 0.5) * 0.3,
        0.34 + Math.random() * 0.36,
        (Math.random() - 0.5) * 0.16,
        0.7 + Math.random() * 0.55,
        size0,
        size0 * (2.3 + Math.random() * 0.4),
        burnt ? 0.28 : 0.22,
        palette[0],
        palette[1],
        palette[2],
        1.0,
        -0.04,
      );
    }
  }

  emitRewardBurst(x: number, y: number, z: number, tone: FeedbackTone): void {
    if (this.disposed) return;
    if (tone === 'level') {
      const count = 30;
      for (let i = 0; i < count; i += 1) {
        const angle = (i / count) * TAU + Math.random() * 0.35;
        const radial = 0.45 + Math.random() * 1.75;
        const colorRoll = i % 4;
        const color =
          colorRoll === 0
            ? COL_REWARD_GOLD
            : colorRoll === 1
              ? COL_REWARD_TEAL
              : colorRoll === 2
                ? COL_REWARD_PINK
                : COL_REWARD_CREAM;
        this.glowPool.spawn(
          x,
          y,
          z,
          Math.cos(angle) * radial,
          1.7 + Math.random() * 2.2,
          Math.sin(angle) * radial * 0.7,
          0.85 + Math.random() * 0.7,
          0.045 + Math.random() * 0.065,
          0.016,
          0.95,
          color[0],
          color[1],
          color[2],
          0.9,
          -3.4,
        );
      }
      this.glowPool.spawn(x, y, z, 0, 0.1, 0, 0.7, 0.9, 1.6, 0.34, 1.0, 0.78, 0.38, 0.2, 0);
      for (let i = 0; i < 4; i += 1) {
        const size0 = 0.14 + Math.random() * 0.08;
        this.softPool.spawn(
          x + (Math.random() - 0.5) * 0.5,
          y + (Math.random() - 0.5) * 0.3,
          z + (Math.random() - 0.5) * 0.4,
          (Math.random() - 0.5) * 0.3,
          0.25 + Math.random() * 0.3,
          (Math.random() - 0.5) * 0.2,
          0.9 + Math.random() * 0.5,
          size0,
          size0 * 2.2,
          0.16,
          COL_REWARD_CREAM[0],
          COL_REWARD_CREAM[1],
          COL_REWARD_CREAM[2],
          0.8,
          -0.05,
        );
      }
      return;
    }

    if (tone === 'cash') {
      const count = 10;
      for (let i = 0; i < count; i += 1) {
        const angle = Math.random() * TAU;
        const radial = 0.25 + Math.random() * 0.7;
        this.glowPool.spawn(
          x,
          y,
          z,
          Math.cos(angle) * radial,
          0.75 + Math.random() * 1.15,
          Math.sin(angle) * radial * 0.6,
          0.55 + Math.random() * 0.45,
          0.04 + Math.random() * 0.05,
          0.012,
          0.9,
          COL_REWARD_GOLD[0],
          COL_REWARD_GOLD[1],
          COL_REWARD_GOLD[2],
          1.1,
          -1.9,
        );
      }
      this.glowPool.spawn(x, y, z, 0, 0.08, 0, 0.45, 0.5, 0.95, 0.2, 1.0, 0.76, 0.32, 0.2, 0);
      return;
    }

    if (tone === 'perfect') {
      const count = 8;
      for (let i = 0; i < count; i += 1) {
        const angle = Math.random() * TAU;
        const radial = 0.2 + Math.random() * 0.55;
        this.glowPool.spawn(
          x,
          y,
          z,
          Math.cos(angle) * radial,
          0.55 + Math.random() * 0.8,
          Math.sin(angle) * radial * 0.5,
          0.45 + Math.random() * 0.35,
          0.032 + Math.random() * 0.038,
          0.01,
          0.88,
          COL_REWARD_CREAM[0],
          COL_REWARD_CREAM[1],
          COL_REWARD_CREAM[2],
          1.0,
          -1.4,
        );
      }
    }
  }

  update(dt: number, elapsed: number, context: CafeParticleContext): void {
    if (this.disposed) return;
    this.emitEspresso(dt, context);
    this.emitKitchen(dt, context);
    this.softPool.updatePhysics(dt);
    this.glowPool.updatePhysics(dt);
    this.updateWindowParticles(elapsed);
    this.softPool.commit();
    this.glowPool.commit();
    this.hasContextSnapshot = true;
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.softPool.dispose();
    this.glowPool.dispose();
    this.texture.dispose();
  }
}

export function createCafeParticles(scene: THREE.Scene): CafeParticleSystem {
  return new CafeParticleSystem(scene);
}
