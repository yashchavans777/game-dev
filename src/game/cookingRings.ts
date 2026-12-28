import * as THREE from 'three';
import { KITCHEN_SLOT_COORDS, ZONES } from './constants.ts';
import type { CookingPhase, CookingSlot, EspressoDisplayState } from './types.ts';

const RING_CANVAS_SIZE = 192;
const RING_CENTER = RING_CANVAS_SIZE / 2;
const RING_RADIUS = 64;
const RING_BASE_SCALE = 0.82;
const RING_FAR_OPACITY = 0.42;

const COLOR_OUTLINE = '#0b1324';
const COLOR_BACKDROP = 'rgba(11, 19, 36, 0.82)';
const COLOR_TRACK = 'rgba(255, 245, 230, 0.16)';
const COLOR_COOKING = '#facc15';
const COLOR_PERFECT = '#22c55e';
const COLOR_WARNING = '#ef4444';
const COLOR_BURNT = '#991b1b';
const COLOR_SPARKLE = '#fef9c3';

interface RingTarget {
  id: CookingSlot['id'] | 'espresso';
  x: number;
  y: number;
  z: number;
}

const RING_TARGETS: readonly RingTarget[] = [
  {
    id: 'fryer-1',
    x: KITCHEN_SLOT_COORDS['fryer-1'].x,
    y: 2.12,
    z: KITCHEN_SLOT_COORDS['fryer-1'].z,
  },
  {
    id: 'fryer-2',
    x: KITCHEN_SLOT_COORDS['fryer-2'].x,
    y: 2.12,
    z: KITCHEN_SLOT_COORDS['fryer-2'].z,
  },
  {
    id: 'grill-1',
    x: KITCHEN_SLOT_COORDS['grill-1'].x,
    y: 2.12,
    z: KITCHEN_SLOT_COORDS['grill-1'].z,
  },
  {
    id: 'grill-2',
    x: KITCHEN_SLOT_COORDS['grill-2'].x,
    y: 2.12,
    z: KITCHEN_SLOT_COORDS['grill-2'].z,
  },
  {
    id: 'espresso',
    x: ZONES.espressoStation.x,
    y: 2.12,
    z: ZONES.espressoStation.z - 0.65,
  },
];

interface RingEntry {
  target: RingTarget;
  sprite: THREE.Sprite;
  material: THREE.SpriteMaterial;
  ctx: CanvasRenderingContext2D;
  texture: THREE.CanvasTexture;
  lastDrawKey: string;
  displayOpacity: number;
  displayScale: number;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  if (edge1 <= edge0) return x >= edge1 ? 1 : 0;
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

function drawArc(
  ctx: CanvasRenderingContext2D,
  color: string,
  lineWidth: number,
  progress: number,
): void {
  const clamped = Math.max(0.001, Math.min(1, progress));
  ctx.strokeStyle = color;
  ctx.lineWidth = lineWidth;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(
    RING_CENTER,
    RING_CENTER,
    RING_RADIUS,
    -Math.PI / 2,
    -Math.PI / 2 + clamped * Math.PI * 2,
  );
  ctx.stroke();
}

function drawSparkle(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  radius: number,
  color: string,
): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = color;
  ctx.beginPath();
  for (let i = 0; i < 8; i += 1) {
    const angle = (i * Math.PI) / 4;
    const r = i % 2 === 0 ? radius : radius * 0.34;
    const px = Math.cos(angle) * r;
    const py = Math.sin(angle) * r;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawRing(ctx: CanvasRenderingContext2D, phase: CookingPhase, progress: number): void {
  ctx.clearRect(0, 0, RING_CANVAS_SIZE, RING_CANVAS_SIZE);

  // Dark glassy backdrop so rings stay legible over bright kitchen props
  ctx.fillStyle = COLOR_BACKDROP;
  ctx.beginPath();
  ctx.arc(RING_CENTER, RING_CENTER, RING_RADIUS + 17, 0, Math.PI * 2);
  ctx.fill();

  // Signature dark outline + recessed track
  ctx.strokeStyle = COLOR_OUTLINE;
  ctx.lineWidth = 22;
  ctx.beginPath();
  ctx.arc(RING_CENTER, RING_CENTER, RING_RADIUS, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = COLOR_TRACK;
  ctx.lineWidth = 14;
  ctx.beginPath();
  ctx.arc(RING_CENTER, RING_CENTER, RING_RADIUS, 0, Math.PI * 2);
  ctx.stroke();

  const cx = RING_CENTER;
  const cy = RING_CENTER;

  if (phase === 'cooking') {
    drawArc(ctx, COLOR_COOKING, 14, progress);
    if (progress > 0.02) {
      const tipAngle = -Math.PI / 2 + Math.max(0.001, Math.min(1, progress)) * Math.PI * 2;
      const tipX = cx + Math.cos(tipAngle) * RING_RADIUS;
      const tipY = cy + Math.sin(tipAngle) * RING_RADIUS;
      ctx.fillStyle = '#fef9c3';
      ctx.beginPath();
      ctx.arc(tipX, tipY, 4.2, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (phase === 'perfect') {
    drawArc(ctx, COLOR_PERFECT, 14, 1);
    // Soft inner highlight arc on the green ring
    ctx.save();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.38)';
    ctx.lineWidth = 4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(cx, cy, RING_RADIUS, -Math.PI * 0.82, -Math.PI * 0.48);
    ctx.stroke();
    ctx.restore();

    // Four twinkling sparkles orbiting the ready ring
    const sparkleAngles = [-2.25, -0.78, 0.62, 2.42];
    const sparkleRadii = [6.4, 8.2, 5.8, 7.4];
    for (let i = 0; i < sparkleAngles.length; i += 1) {
      const angle = sparkleAngles[i] ?? 0;
      const radius = sparkleRadii[i] ?? 6;
      drawSparkle(
        ctx,
        cx + Math.cos(angle) * (RING_RADIUS + 15),
        cy + Math.sin(angle) * (RING_RADIUS + 15),
        radius,
        COLOR_SPARKLE,
      );
    }

    // Center check-ish star accent
    drawSparkle(ctx, cx, cy, 17, COLOR_PERFECT);
    drawSparkle(ctx, cx, cy, 8, '#dcfce7');
  } else if (phase === 'warning') {
    drawArc(ctx, COLOR_WARNING, 14, progress);
    // Center exclamation mark
    ctx.strokeStyle = '#fecaca';
    ctx.lineWidth = 9;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(cx, cy - 22);
    ctx.lineTo(cx, cy + 4);
    ctx.stroke();
    ctx.fillStyle = '#fecaca';
    ctx.beginPath();
    ctx.arc(cx, cy + 21, 5.4, 0, Math.PI * 2);
    ctx.fill();
  } else if (phase === 'burnt') {
    drawArc(ctx, COLOR_BURNT, 16, 1);
    // Bold X badge
    ctx.lineCap = 'round';
    ctx.strokeStyle = COLOR_OUTLINE;
    ctx.lineWidth = 20;
    ctx.beginPath();
    ctx.moveTo(cx - 23, cy - 23);
    ctx.lineTo(cx + 23, cy + 23);
    ctx.moveTo(cx + 23, cy - 23);
    ctx.lineTo(cx - 23, cy + 23);
    ctx.stroke();
    ctx.strokeStyle = '#fecaca';
    ctx.lineWidth = 12;
    ctx.beginPath();
    ctx.moveTo(cx - 23, cy - 23);
    ctx.lineTo(cx + 23, cy + 23);
    ctx.moveTo(cx + 23, cy - 23);
    ctx.lineTo(cx - 23, cy + 23);
    ctx.stroke();
  }
}

/**
 * Pooled, camera-aware 3D cooking rings rendered as cached canvas sprites.
 * Canvas textures are only redrawn on phase changes or >= 4% progress steps.
 */
export class CookingRingOverlay {
  private readonly group = new THREE.Group();
  private readonly rings = new Map<RingTarget['id'], RingEntry>();
  private readonly worldPos = new THREE.Vector3();
  private readonly ndc = new THREE.Vector3();
  private disposed = false;

  constructor(scene: THREE.Scene) {
    this.group.renderOrder = 4;
    for (const target of RING_TARGETS) {
      const canvas = document.createElement('canvas');
      canvas.width = RING_CANVAS_SIZE;
      canvas.height = RING_CANVAS_SIZE;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        throw new Error('Could not create 2D context for cooking progress ring.');
      }
      const texture = new THREE.CanvasTexture(canvas);
      texture.colorSpace = THREE.SRGBColorSpace;
      const material = new THREE.SpriteMaterial({
        map: texture,
        transparent: true,
        depthWrite: false,
        depthTest: false,
        toneMapped: false,
        fog: false,
      });
      const sprite = new THREE.Sprite(material);
      sprite.position.set(target.x, target.y, target.z);
      sprite.scale.set(RING_BASE_SCALE, RING_BASE_SCALE, 1);
      sprite.renderOrder = 4;
      sprite.visible = false;
      this.group.add(sprite);
      this.rings.set(target.id, {
        target,
        sprite,
        material,
        ctx,
        texture,
        lastDrawKey: '',
        displayOpacity: 0,
        displayScale: 1,
      });
    }
    scene.add(this.group);
  }

  public update(
    dt: number,
    elapsed: number,
    camera: THREE.PerspectiveCamera,
    cameraForward: THREE.Vector3,
    slots: CookingSlot[],
    espresso: EspressoDisplayState,
  ): void {
    if (this.disposed) return;

    const opacityBlend = 1 - Math.exp(-11 * dt);
    const scaleBlend = 1 - Math.exp(-9 * dt);

    for (const slot of slots) {
      const entry = this.rings.get(slot.id);
      if (!entry) continue;
      this.updateEntry(
        entry,
        slot.phase,
        slot.progress,
        dt,
        elapsed,
        camera,
        cameraForward,
        opacityBlend,
        scaleBlend,
      );
    }

    const espressoEntry = this.rings.get('espresso');
    if (espressoEntry) {
      this.updateEntry(
        espressoEntry,
        espresso.phase,
        espresso.progress,
        dt,
        elapsed,
        camera,
        cameraForward,
        opacityBlend,
        scaleBlend,
      );
    }
  }

  private updateEntry(
    entry: RingEntry,
    phase: CookingPhase,
    progress: number,
    _dt: number,
    elapsed: number,
    camera: THREE.PerspectiveCamera,
    cameraForward: THREE.Vector3,
    opacityBlend: number,
    scaleBlend: number,
  ): void {
    if (phase === 'idle') {
      entry.sprite.visible = false;
      entry.material.opacity = 0;
      entry.material.rotation = 0;
      entry.displayOpacity = 0;
      entry.displayScale = 1;
      entry.lastDrawKey = '';
      return;
    }

    const clamped = Math.max(0, Math.min(1, progress));
    const bucket = phase === 'cooking' || phase === 'warning' ? Math.round(clamped * 25) : 0;
    const drawKey = `${phase}:${bucket}`;
    if (entry.lastDrawKey !== drawKey) {
      entry.lastDrawKey = drawKey;
      drawRing(entry.ctx, phase, clamped);
      entry.texture.needsUpdate = true;
    }

    const camX = camera.position.x;
    const camY = camera.position.y;
    const camZ = camera.position.z;
    const { x, y, z } = entry.target;
    const dx = x - camX;
    const dy = y - camY;
    const dz = z - camZ;
    const dist = Math.hypot(dx, dy, dz);

    let targetOpacity = 1;
    let targetScale = 1;

    // Step 6 bubble rules: smoothly shrink and fade distant rings
    if (dist > 10) {
      const farT = smoothstep(10, 28, dist);
      targetOpacity *= 1 + (RING_FAR_OPACITY - 1) * farT;
      targetScale *= 1 + (0.68 - 1) * farT;
    }

    // Very close to camera: fade out smoothly
    if (dist < 2.8) {
      const nearT = smoothstep(1.55, 2.8, dist);
      targetOpacity *= nearT;
      targetScale *= 0.72 + 0.28 * nearT;
    }

    // Behind or nearly behind the camera: fade out smoothly
    if (dist > 0.0001) {
      const facing = (dx * cameraForward.x + dy * cameraForward.y + dz * cameraForward.z) / dist;
      if (facing <= 0) {
        targetOpacity = 0;
      } else if (facing < 0.16) {
        targetOpacity *= smoothstep(0, 0.16, facing);
      }
    }

    // Center-screen protection so rings never cover the player view
    if (dist < 6) {
      this.worldPos.set(x, y, z);
      this.ndc.copy(this.worldPos).project(camera);
      if (this.ndc.z > -1 && this.ndc.z < 1) {
        const centerRadius = Math.hypot(this.ndc.x / 0.26, this.ndc.y / 0.34);
        const centerClear = smoothstep(0.55, 1, centerRadius);
        const nearBlend = 1 - smoothstep(3.8, 6, dist);
        targetOpacity *= 1 + (centerClear - 1) * nearBlend;
      }
    }

    entry.displayOpacity += (targetOpacity - entry.displayOpacity) * opacityBlend;
    entry.displayScale += (targetScale - entry.displayScale) * scaleBlend;

    let pulseScale = 1;
    let pulseOpacity = 1;
    let rotation = 0;
    if (phase === 'perfect') {
      const wave = Math.sin(elapsed * 6.4);
      pulseScale = 1 + wave * 0.055;
      pulseOpacity = 0.9 + 0.1 * (0.5 + 0.5 * wave);
      rotation = elapsed * 0.85;
    } else if (phase === 'warning') {
      const wave = 0.5 + 0.5 * Math.sin(elapsed * 11.5);
      pulseScale = 1 + wave * 0.055;
      pulseOpacity = 0.62 + 0.38 * wave;
    }

    const finalOpacity = entry.displayOpacity * pulseOpacity;
    entry.material.opacity = finalOpacity;
    entry.material.rotation = rotation;
    const scale = RING_BASE_SCALE * entry.displayScale * pulseScale;
    entry.sprite.scale.set(scale, scale, 1);
    entry.sprite.visible = finalOpacity > 0.015;
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    for (const entry of this.rings.values()) {
      this.group.remove(entry.sprite);
      entry.texture.dispose();
      entry.material.dispose();
    }
    this.rings.clear();
    this.group.removeFromParent();
  }
}
