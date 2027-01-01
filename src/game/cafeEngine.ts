import * as THREE from 'three';
import {
  CHECKOUT_BONUS_RATE,
  DELIVERY_CONFIG,
  KITCHEN_SLOT_COORDS,
  OFFICE_DESK_SPOTS,
  REGISTER_SPOT,
  SEAT_SPOTS,
  WORLD,
  ZONES,
} from './constants.ts';
import { CollisionSystem } from './collision.ts';
import { ProCameraController } from './cameraController.ts';
import { CharacterRig } from './characterRig.ts';
import { CookingRingOverlay } from './cookingRings.ts';
import { FloatingTextManager } from '../ui/floatingText.ts';
import type { CafeStore } from './store.ts';
import type {
  AnimClip,
  CafeStaffRole,
  CharacterGender,
  CustomerOrder,
  FeedbackEvent,
  InteractionPrompt,
} from './types.ts';
import { buildCafeWorld } from './worldBuilder.ts';
import type { CafeWorldHandle } from './worldBuilder.ts';
import { setupCafeLighting } from './cafeLighting.ts';
import type { CafeLightingHandle } from './cafeLighting.ts';
import { createCafeSky } from './cafeSky.ts';
import type { CafeSkyHandle } from './cafeSky.ts';
import { createNeighborhood } from './neighborhood.ts';
import type { NeighborhoodSystem } from './neighborhood.ts';
import { createCafeParticles, createCafeBloom } from './particles.ts';
import type {
  CafeParticleContext,
  CafeParticleHandle,
  CafeBloomHandle,
} from './particles.ts';

export interface CafeEngineCallbacks {
  onOpenOfficePc: () => void;
  onOpenCashRegister: (checkoutId: string) => void;
}

interface CustomerVisual {
  rig: CharacterRig;
  statusOrb: THREE.Mesh;
  ticketSprite: THREE.Sprite;
  ticketCtx: CanvasRenderingContext2D;
  ticketTex: THREE.CanvasTexture;
  ticketMat: THREE.SpriteMaterial;
  lastTicketKey: string;
  displayOpacity: number;
  displayScale: number;
  patienceRatio: number;
}

const TICKET_CANVAS_W = 256;
const TICKET_CANVAS_H = 128;
// Compact 2:1 pill (~35% smaller than the old 1.22 x 0.61 oversized ticket)
const TICKET_BASE_W = 0.8;
const TICKET_BASE_H = 0.4;
const TICKET_Y_OFFSET = 2.36;
const TICKET_OUTLINE = '#0b1324';
const TICKET_FAR_OPACITY = 0.42;
const SEAT_STAND_DURATION = 0.26;

function smoothstep(edge0: number, edge1: number, x: number): number {
  if (edge1 <= edge0) return x >= edge1 ? 1 : 0;
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

function mixChannel(a: number, b: number, t: number): number {
  return Math.round(a + (b - a) * t);
}

function patienceColor(ratio: number): string {
  const r = Math.max(0, Math.min(1, ratio));
  if (r >= 0.5) {
    // amber #f59e0b -> green #22c55e
    const t = (r - 0.5) / 0.5;
    return `rgb(${mixChannel(245, 34, t)}, ${mixChannel(158, 197, t)}, ${mixChannel(11, 94, t)})`;
  }
  // red #ef4444 -> amber #f59e0b
  const t = r / 0.5;
  return `rgb(${mixChannel(239, 245, t)}, ${mixChannel(68, 158, t)}, ${mixChannel(68, 11, t)})`;
}

function traceSpeechBubble(ctx: CanvasRenderingContext2D): void {
  const x = 8;
  const y = 4;
  const w = 240;
  const h = 98;
  const r = 26;
  const bottom = y + h;

  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, bottom - r);
  ctx.quadraticCurveTo(x + w, bottom, x + w - r, bottom);
  ctx.lineTo(88, bottom);
  ctx.lineTo(70, 121);
  ctx.lineTo(58, bottom);
  ctx.lineTo(x + r, bottom);
  ctx.quadraticCurveTo(x, bottom, x, bottom - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function drawCoffeeIcon(ctx: CanvasRenderingContext2D): void {
  ctx.save();
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  // Steam
  ctx.strokeStyle = '#64748b';
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.moveTo(-5, -13);
  ctx.bezierCurveTo(-8, -16, -2, -18, -5, -21);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(4, -13);
  ctx.bezierCurveTo(1, -16, 7, -18, 4, -21);
  ctx.stroke();

  // Handle
  ctx.strokeStyle = TICKET_OUTLINE;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(10, 2, 6, -Math.PI * 0.45, Math.PI * 0.45);
  ctx.stroke();

  // Saucer
  ctx.fillStyle = '#ffffff';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.roundRect(-15, 9, 30, 4.5, 2.2);
  ctx.fill();
  ctx.stroke();

  // Cup body
  const cupPath = () => {
    ctx.beginPath();
    ctx.moveTo(-11, -6);
    ctx.lineTo(11, -6);
    ctx.lineTo(8.5, 8.5);
    ctx.quadraticCurveTo(8, 10.5, 6, 10.5);
    ctx.lineTo(-6, 10.5);
    ctx.quadraticCurveTo(-8, 10.5, -8.5, 8.5);
    ctx.closePath();
  };
  cupPath();
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.stroke();

  // Warm coffee sleeve
  ctx.save();
  cupPath();
  ctx.clip();
  ctx.fillStyle = '#f59e0b';
  ctx.fillRect(-12, -1, 24, 6);
  ctx.restore();
  cupPath();
  ctx.stroke();

  // Lid
  ctx.fillStyle = '#fde68a';
  ctx.beginPath();
  ctx.roundRect(-12, -10, 24, 4.5, 2);
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

function drawBurgerIcon(ctx: CanvasRenderingContext2D): void {
  ctx.save();
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.strokeStyle = TICKET_OUTLINE;
  ctx.lineWidth = 2.4;

  // Bottom bun
  ctx.fillStyle = '#f59e0b';
  ctx.beginPath();
  ctx.roundRect(-13, 6, 26, 7.5, 3.8);
  ctx.fill();
  ctx.stroke();

  // Patty
  ctx.fillStyle = '#7c2d12';
  ctx.beginPath();
  ctx.roundRect(-14.5, 1.5, 29, 5.5, 2.7);
  ctx.fill();
  ctx.stroke();

  // Cheese
  ctx.fillStyle = '#fde047';
  ctx.beginPath();
  ctx.moveTo(-13, 0);
  ctx.lineTo(13, 0);
  ctx.lineTo(8, 4.5);
  ctx.lineTo(-8, 4.5);
  ctx.closePath();
  ctx.fill();
  ctx.lineWidth = 1.8;
  ctx.stroke();

  // Lettuce ruffle
  ctx.fillStyle = '#22c55e';
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.moveTo(-14.5, -2.5);
  ctx.quadraticCurveTo(-10.5, -5.5, -7, -2);
  ctx.quadraticCurveTo(-3.5, -5.5, 0, -2);
  ctx.quadraticCurveTo(3.5, -5.5, 7, -2);
  ctx.quadraticCurveTo(10.5, -5.5, 14.5, -2.5);
  ctx.lineTo(13, 1.2);
  ctx.lineTo(-13, 1.2);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Top bun dome
  ctx.fillStyle = '#f59e0b';
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(-14, -3);
  ctx.bezierCurveTo(-14, -16, 14, -16, 14, -3);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Sesame seeds
  ctx.fillStyle = '#fffbeb';
  ctx.beginPath();
  ctx.ellipse(-6, -8, 1.8, 1, -0.4, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(0.5, -10.5, 1.8, 1, 0.15, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(6.5, -7.5, 1.8, 1, 0.45, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawFriesIcon(ctx: CanvasRenderingContext2D): void {
  ctx.save();
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.strokeStyle = TICKET_OUTLINE;
  ctx.lineWidth = 2;

  // Golden fries sticking out of the carton
  const sticks: ReadonlyArray<readonly [number, number, number]> = [
    [-9, -12, -0.14],
    [-3.5, -16, 0.04],
    [2, -14.5, 0.1],
    [7.5, -11.5, -0.04],
  ];
  for (const [x, y, rot] of sticks) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot);
    ctx.fillStyle = '#fde047';
    ctx.beginPath();
    ctx.roundRect(-2.3, -6, 4.6, 20, 1.4);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  // Red carton
  ctx.fillStyle = '#ef4444';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(-12, 0);
  ctx.lineTo(12, 0);
  ctx.lineTo(9, 15);
  ctx.lineTo(-9, 15);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Carton shine stripe
  ctx.fillStyle = '#fde047';
  ctx.beginPath();
  ctx.roundRect(-8.5, 6, 17, 3.2, 1.6);
  ctx.fill();

  ctx.restore();
}

function drawOrderIcon(
  ctx: CanvasRenderingContext2D,
  order: CustomerOrder,
): void {
  const cx = 41;
  const cy = 44;

  ctx.save();
  ctx.translate(cx, cy);

  if (order.orderType === 'combo') {
    ctx.save();
    ctx.translate(-7.5, 2.5);
    ctx.scale(0.64, 0.64);
    drawBurgerIcon(ctx);
    ctx.restore();
    ctx.save();
    ctx.translate(9, 1.5);
    ctx.scale(0.66, 0.66);
    drawFriesIcon(ctx);
    ctx.restore();
  } else if (order.orderType === 'burger') {
    ctx.scale(0.95, 0.95);
    drawBurgerIcon(ctx);
  } else if (order.orderType === 'fries') {
    ctx.scale(0.95, 0.95);
    drawFriesIcon(ctx);
  } else {
    ctx.scale(0.95, 0.95);
    drawCoffeeIcon(ctx);
  }

  ctx.restore();
}

function getOrderShortLabel(order: CustomerOrder): string {
  if (order.orderType === 'combo') return 'Combo';
  if (order.orderType === 'burger') return 'Burger';
  if (order.orderType === 'fries') return 'Fries';
  const drink = order.drinkName.trim() || 'Coffee';
  return drink.charAt(0).toUpperCase() + drink.slice(1);
}

function createTicketBadge(): {
  sprite: THREE.Sprite;
  ctx: CanvasRenderingContext2D;
  tex: THREE.CanvasTexture;
  mat: THREE.SpriteMaterial;
} {
  const canvas = document.createElement('canvas');
  canvas.width = TICKET_CANVAS_W;
  canvas.height = TICKET_CANVAS_H;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Could not initialize 2D context for seat ticket sprite.');
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  const mat = new THREE.SpriteMaterial({
    map: tex,
    transparent: true,
    depthWrite: false,
    toneMapped: false,
    fog: false,
  });
  const sprite = new THREE.Sprite(mat);
  sprite.position.set(0, TICKET_Y_OFFSET, 0);
  sprite.scale.set(TICKET_BASE_W, TICKET_BASE_H, 1);
  sprite.visible = false;
  return { sprite, ctx, tex, mat };
}

function drawSeatTicket(
  ctx: CanvasRenderingContext2D,
  tex: THREE.CanvasTexture,
  order: CustomerOrder,
): void {
  const W = TICKET_CANVAS_W;
  const H = TICKET_CANVAS_H;
  ctx.clearRect(0, 0, W, H);

  const ratio = Math.max(0, Math.min(1, order.patience / Math.max(order.maxPatience, 0.001)));

  // Drop shadow + glossy white pill with chunky dark outline
  ctx.save();
  ctx.shadowColor = 'rgba(11, 19, 36, 0.30)';
  ctx.shadowBlur = 7;
  ctx.shadowOffsetY = 4;
  traceSpeechBubble(ctx);
  const fillGrad = ctx.createLinearGradient(0, 4, 0, 102);
  fillGrad.addColorStop(0, '#ffffff');
  fillGrad.addColorStop(0.62, '#f8fbff');
  fillGrad.addColorStop(1, '#e2edfb');
  ctx.fillStyle = fillGrad;
  ctx.fill();
  ctx.restore();

  ctx.save();
  ctx.lineJoin = 'round';
  traceSpeechBubble(ctx);
  ctx.strokeStyle = TICKET_OUTLINE;
  ctx.lineWidth = 6;
  ctx.stroke();
  ctx.restore();

  // Clip to pill for gloss + inner effects
  ctx.save();
  traceSpeechBubble(ctx);
  ctx.clip();
  const gloss = ctx.createLinearGradient(0, 4, 0, 52);
  gloss.addColorStop(0, 'rgba(255, 255, 255, 0.95)');
  gloss.addColorStop(0.55, 'rgba(255, 255, 255, 0.18)');
  gloss.addColorStop(1, 'rgba(255, 255, 255, 0)');
  ctx.fillStyle = gloss;
  ctx.beginPath();
  ctx.ellipse(128, 10, 132, 34, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.9)';
  ctx.lineWidth = 3;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(44, 18);
  ctx.quadraticCurveTo(128, 10, 212, 18);
  ctx.stroke();
  ctx.restore();

  // Left icon badge
  const badgeFill =
    order.orderType === 'coffee'
      ? '#e0f2fe'
      : order.orderType === 'fries'
        ? '#fef3c7'
        : order.orderType === 'combo'
          ? '#fce7f3'
          : '#ffedd5';
  ctx.save();
  ctx.fillStyle = badgeFill;
  ctx.strokeStyle = 'rgba(11, 19, 36, 0.16)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(19, 22, 44, 44, 12);
  ctx.fill();
  ctx.stroke();
  drawOrderIcon(ctx, order);
  ctx.restore();

  // Compact order text: "#3 Burger"
  const text = `#${order.seatNumber} ${getOrderShortLabel(order)}`;
  let fontSize = 25;
  const fontFamily = '"Avenir Next", "Trebuchet MS", system-ui, sans-serif';
  const maxTextW = 164;
  ctx.font = `800 ${fontSize}px ${fontFamily}`;
  while (fontSize > 17 && ctx.measureText(text).width > maxTextW) {
    fontSize -= 1;
    ctx.font = `800 ${fontSize}px ${fontFamily}`;
  }
  ctx.fillStyle = TICKET_OUTLINE;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 72, 44, maxTextW);

  // Slim patience bar along bottom of pill
  const barX = 24;
  const barY = 81;
  const barW = 208;
  const barH = 9;
  const barR = barH / 2;
  const barColor = patienceColor(ratio);

  ctx.fillStyle = '#d7e2f0';
  ctx.beginPath();
  ctx.roundRect(barX, barY, barW, barH, barR);
  ctx.fill();

  const fillW = barW * ratio;
  if (fillW > 0.5) {
    ctx.save();
    ctx.fillStyle = barColor;
    ctx.beginPath();
    ctx.roundRect(barX, barY, Math.max(fillW, barH), barH, barR);
    ctx.fill();
    // Top gloss on the fill
    ctx.fillStyle = 'rgba(255, 255, 255, 0.28)';
    ctx.beginPath();
    ctx.roundRect(barX + 1.5, barY + 1, Math.max(fillW - 3, 1), barH * 0.4, 1.5);
    ctx.fill();
    ctx.restore();
  }
  // Crisp subtle inner border on track
  ctx.strokeStyle = 'rgba(11, 19, 36, 0.14)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.roundRect(barX, barY, barW, barH, barR);
  ctx.stroke();

  tex.needsUpdate = true;
}

const REGISTER_BEACON_CANVAS_SIZE = 192;
const REGISTER_BEACON_BASE_SCALE = 0.64;

function drawRegisterBeaconTexture(
  ctx: CanvasRenderingContext2D,
  canvas: HTMLCanvasElement,
  count: number,
): void {
  const w = canvas.width;
  const h = canvas.height;
  const cx = w * 0.5;
  const cy = h * 0.5;
  ctx.clearRect(0, 0, w, h);

  // Soft golden halo
  const glow = ctx.createRadialGradient(cx, cy, 4, cx, cy, w * 0.5);
  glow.addColorStop(0, 'rgba(254, 249, 195, 0.95)');
  glow.addColorStop(0.5, 'rgba(250, 204, 21, 0.52)');
  glow.addColorStop(1, 'rgba(245, 158, 11, 0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(cx, cy, w * 0.5, 0, Math.PI * 2);
  ctx.fill();

  // Glossy gold coin
  const r = w * 0.31;
  ctx.save();
  const coin = ctx.createLinearGradient(0, cy - r, 0, cy + r);
  coin.addColorStop(0, '#fff7b2');
  coin.addColorStop(0.46, '#fde047');
  coin.addColorStop(1, '#d97706');
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fillStyle = coin;
  ctx.fill();
  ctx.lineWidth = 9;
  ctx.strokeStyle = '#0b1324';
  ctx.stroke();

  ctx.beginPath();
  ctx.ellipse(cx, cy - r * 0.42, r * 0.6, r * 0.24, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.46)';
  ctx.fill();
  ctx.restore();

  // Bold dollar sign
  ctx.save();
  ctx.font = '900 100px "Arial Black", "Avenir Next", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  ctx.lineWidth = 11;
  ctx.strokeStyle = '#0b1324';
  ctx.strokeText('$', cx, cy + 6);
  ctx.fillStyle = '#fffdf7';
  ctx.fillText('$', cx, cy + 6);
  ctx.lineWidth = 3;
  ctx.strokeStyle = '#b45309';
  ctx.strokeText('$', cx, cy + 6);
  ctx.restore();

  // Count badge when more than one guest is waiting
  if (count > 1) {
    const bx = w - 44;
    const by = 44;
    const br = 31;
    ctx.save();
    ctx.beginPath();
    ctx.arc(bx, by, br, 0, Math.PI * 2);
    ctx.fillStyle = '#ef4444';
    ctx.fill();
    ctx.lineWidth = 7;
    ctx.strokeStyle = '#0b1324';
    ctx.stroke();
    const label = count > 9 ? '9+' : String(count);
    ctx.font = '900 34px "Arial Black", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = 5;
    ctx.strokeStyle = '#7f1d1d';
    ctx.strokeText(label, bx, by + 1);
    ctx.fillStyle = '#fffdf7';
    ctx.fillText(label, bx, by + 1);
    ctx.restore();
  }
}

export class CafeEngine {
  private readonly container: HTMLElement;
  private readonly store: CafeStore;
  private readonly callbacks: CafeEngineCallbacks;

  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly collision = new CollisionSystem();
  private readonly world: CafeWorldHandle;
  private readonly cookingRings: CookingRingOverlay;
  private readonly floatingText: FloatingTextManager;
  private readonly feedbackPos = new THREE.Vector3();
  private readonly bubbleWorldPos = new THREE.Vector3();
  private readonly bubbleNdc = new THREE.Vector3();
  private readonly cameraForward = new THREE.Vector3();

  private playerRig: CharacterRig;
  private playerGenderBuilt: CharacterGender;
  private playerPos = new THREE.Vector3(ZONES.spawnPoint.x, ZONES.spawnPoint.y, ZONES.spawnPoint.z);
  private playerYaw = Math.PI;
  private playerAnim: AnimClip = 'idle';
  private playerWorkTimer = 0;
  private seatMode: 'none' | 'owner' | 'cashier' = 'none';
  private standTimer = 0;
  private standFromYaw = 0;
  private standToYaw = 0;
  private readonly standFrom = new THREE.Vector3();
  private readonly standTo = new THREE.Vector3();
  private readonly raycaster = new THREE.Raycaster();
  private readonly pointerNdc = new THREE.Vector2();
  private pointerDownX = 0;
  private pointerDownY = 0;

  private readonly staffRigs = new Map<CafeStaffRole, CharacterRig>();
  private readonly officeWorkerRigs = new Map<string, CharacterRig>();
  private readonly customerVisuals = new Map<number, CustomerVisual>();

  private readonly keysDown = new Set<string>();
  private isDraggingCamera = false;
  private lastPointerX = 0;
  private lastPointerY = 0;
  private cameraYaw = 0;
  private cameraPitch = 0.28;
  private cameraZoom = 1.0;
  private playerRunning = false;
  private readonly cameraController = new ProCameraController();
  private readonly lighting: CafeLightingHandle;
  private readonly sky: CafeSkyHandle;
  private readonly neighborhood: NeighborhoodSystem;
  private readonly particles: CafeParticleHandle;
  private readonly bloom: CafeBloomHandle;
  private readonly particleContext: CafeParticleContext = {
    espressoMachines: 1,
    espressoBrewing: false,
    cookingSlots: [],
  };
  private modalOpen = false;
  private adPaused = false;

  private readonly registerBeaconSprite: THREE.Sprite;
  private readonly registerBeaconMat: THREE.SpriteMaterial;
  private readonly registerBeaconTex: THREE.CanvasTexture;
  private readonly registerBeaconCtx: CanvasRenderingContext2D;
  private readonly registerBeaconCanvas: HTMLCanvasElement;
  private registerBeaconLastCount = 0;
  private registerBeaconOpacity = 0;
  private readonly registerBeaconPos = new THREE.Vector3(
    REGISTER_SPOT.beaconX,
    REGISTER_SPOT.beaconY,
    REGISTER_SPOT.beaconZ,
  );
  private readonly registerBeaconNdc = new THREE.Vector3();

  private rafId = 0;
  private lastFrameMs = performance.now();
  private elapsed = 0;
  private disposed = false;

  constructor(
    container: HTMLElement,
    store: CafeStore,
    callbacks: CafeEngineCallbacks,
  ) {
    this.container = container;
    this.store = store;
    this.callbacks = callbacks;

    const width = Math.max(320, container.clientWidth || window.innerWidth);
    const height = Math.max(240, container.clientHeight || window.innerHeight);

    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(width, height);
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.Fog(0xd7e8f7, 30, 82); // colour is re-matched by cafeSky

    this.camera = new THREE.PerspectiveCamera(52, width / height, 0.2, 120);
    this.camera.position.set(0, 5.5, 19.5);
    this.camera.lookAt(0, 2.8, 4.0);

    this.floatingText = new FloatingTextManager(container.parentElement ?? container);
    this.floatingText.setCamera(this.camera);

    this.world = buildCafeWorld(this.store.cafeName, this.collision);
    this.scene.add(this.world.root);
    this.lighting = setupCafeLighting(this.scene, this.renderer);
    this.sky = createCafeSky(this.scene);
    this.neighborhood = createNeighborhood();
    this.scene.add(this.neighborhood.group);
    this.cookingRings = new CookingRingOverlay(this.scene);
    this.particles = createCafeParticles(this.scene);
    this.particles.setViewport(
      height,
      this.renderer.getPixelRatio(),
      this.camera.fov,
    );
    this.bloom = createCafeBloom(this.renderer, this.scene, this.camera);

    this.registerBeaconCanvas = document.createElement('canvas');
    this.registerBeaconCanvas.width = REGISTER_BEACON_CANVAS_SIZE;
    this.registerBeaconCanvas.height = REGISTER_BEACON_CANVAS_SIZE;
    const beaconCtx = this.registerBeaconCanvas.getContext('2d');
    if (!beaconCtx) {
      throw new Error('Could not initialize 2D context for register beacon sprite.');
    }
    this.registerBeaconCtx = beaconCtx;
    this.registerBeaconTex = new THREE.CanvasTexture(this.registerBeaconCanvas);
    this.registerBeaconTex.colorSpace = THREE.SRGBColorSpace;
    this.registerBeaconTex.minFilter = THREE.LinearMipmapLinearFilter;
    this.registerBeaconTex.magFilter = THREE.LinearFilter;
    this.registerBeaconMat = new THREE.SpriteMaterial({
      map: this.registerBeaconTex,
      transparent: true,
      depthWrite: false,
      toneMapped: false,
      fog: false,
      opacity: 0,
    });
    this.registerBeaconSprite = new THREE.Sprite(this.registerBeaconMat);
    this.registerBeaconSprite.position.copy(this.registerBeaconPos);
    this.registerBeaconSprite.scale.set(REGISTER_BEACON_BASE_SCALE, REGISTER_BEACON_BASE_SCALE, 1);
    this.registerBeaconSprite.visible = false;
    this.scene.add(this.registerBeaconSprite);

    this.playerGenderBuilt = this.store.gender;
    this.playerRig = this.createPlayerRig(this.store.gender);
    this.playerRig.root.position.copy(this.playerPos);
    this.playerRig.root.rotation.y = this.playerYaw;
    this.scene.add(this.playerRig.root);

    this.initStaffRigs();
    this.syncDynamicWorld(1 / 60);
    this.bindEvents();

    this.rafId = requestAnimationFrame(this.loop);
  }

  public setModalOpen(open: boolean): void {
    this.modalOpen = open;
    this.store.setComboPaused(open);
    if (open) {
      this.keysDown.clear();
      this.isDraggingCamera = false;
    }
  }

  /** Step 16: freeze gameplay simulation and input while an ad break is shown. */
  public setAdPaused(paused: boolean): void {
    if (this.adPaused === paused) return;
    this.adPaused = paused;
    if (paused) {
      this.keysDown.clear();
      this.isDraggingCamera = false;
      this.playerRunning = false;
    }
  }

  public triggerInteract(): void {
    if (this.adPaused || this.store.phase !== 'playing') return;
    const prompt = this.store.prompt;
    if (!prompt) return;
    const workSpeed = this.store.getOwnerWorkSpeedMultiplier();

    if (prompt.id === 'owner-sit') {
      this.sitAt('owner');
      return;
    }
    if (prompt.id === 'owner-seated') {
      this.playerWorkTimer = 0;
      this.callbacks.onOpenOfficePc();
      return;
    }
    if (prompt.id === 'cashier-sit') {
      this.sitAt('cashier');
      return;
    }
    if (prompt.id === 'cashier-stand') {
      this.standUp();
      return;
    }
    if (prompt.id === 'cashier-register') {
      const checkoutId = prompt.targetCheckoutId ?? this.store.pendingCheckouts[0]?.id ?? '';
      this.playerWorkTimer = 0.55 / workSpeed;
      if (this.store.checkoutMode === 'register') {
        this.callbacks.onOpenCashRegister(checkoutId);
      } else {
        this.store.quickCheckout(checkoutId || undefined);
      }
      return;
    }
    if (prompt.id === 'office-pc' || prompt.id === 'storage') {
      this.playerWorkTimer = 0.6 / workSpeed;
      this.callbacks.onOpenOfficePc();
      return;
    }
    if (prompt.id === 'register') {
      this.playerWorkTimer = 0.75 / workSpeed;
      const checkoutId = prompt.targetCheckoutId ?? this.store.pendingCheckouts[0]?.id ?? '';
      if (this.store.checkoutMode === 'register') {
        this.callbacks.onOpenCashRegister(checkoutId);
      } else {
        this.store.quickCheckout(checkoutId || undefined);
      }
      return;
    }
    if (prompt.id === 'counter') {
      this.playerWorkTimer = 0.7 / workSpeed;
      this.store.manualTakeNextOrder();
      return;
    }
    if (prompt.id === 'espresso') {
      this.playerWorkTimer = 0.9 / workSpeed;
      this.store.manualBrewOrServe();
      return;
    }
    if (prompt.id === 'table-serve' && typeof prompt.targetSeatId === 'number') {
      this.playerWorkTimer = 0.65 / workSpeed;
      this.store.serveSeat(prompt.targetSeatId);
      return;
    }
    if (prompt.id === 'table-clean' && typeof prompt.targetSeatId === 'number') {
      this.playerWorkTimer = 0.8 / workSpeed;
      this.store.manualCleanSeat(prompt.targetSeatId);
      return;
    }
    if (prompt.id === 'delivery') {
      this.playerWorkTimer = 0.45 / workSpeed;
      this.store.interactDeliverySpot();
      return;
    }
    if (prompt.id === 'restock') {
      this.playerWorkTimer = 0.65 / workSpeed;
      this.store.interactRestockZone();
      return;
    }
    if (prompt.id === 'trash') {
      this.playerWorkTimer = 0.5 / workSpeed;
      this.store.interactTrashBin();
      return;
    }
    if (prompt.id === 'prep-rack') {
      this.playerWorkTimer = 0.45 / workSpeed;
      this.store.interactPrepRack();
      return;
    }
    if ((prompt.id === 'fryer' || prompt.id === 'grill') && prompt.targetSlotId) {
      this.playerWorkTimer = 0.7 / workSpeed;
      this.store.interactKitchenSlot(prompt.targetSlotId);
      return;
    }
    if (prompt.id === 'assembly') {
      this.playerWorkTimer = 0.75 / workSpeed;
      this.store.interactAssemblyCounter();
    }
  }

  private sitAt(mode: 'owner' | 'cashier'): void {
    this.seatMode = mode;
    this.standTimer = 0;
    this.playerRunning = false;
    this.playerWorkTimer = 0;
    this.keysDown.delete('KeyW');
    this.keysDown.delete('KeyA');
    this.keysDown.delete('KeyS');
    this.keysDown.delete('KeyD');
    if (mode === 'owner') {
      this.playerPos.set(ZONES.ownerSeat.x, ZONES.ownerSeat.y, ZONES.ownerSeat.z);
      this.playerYaw = 0;
      this.playerAnim = 'type';
    } else {
      this.playerPos.set(ZONES.cashierSeat.x, ZONES.cashierSeat.y, ZONES.cashierSeat.z);
      this.playerYaw = 0;
      this.playerAnim = 'sit';
    }
    this.playerRig.root.position.copy(this.playerPos);
    this.playerRig.root.rotation.y = this.playerYaw;
  }

  private standUp(): void {
    if (this.seatMode === 'none') return;
    const mode = this.seatMode;
    this.seatMode = 'none';
    const stand = mode === 'owner' ? ZONES.ownerStand : ZONES.cashierStand;
    this.standFrom.copy(this.playerPos);
    this.standFromYaw = this.playerYaw;
    this.standTo.set(stand.x, stand.y, stand.z);
    this.standToYaw = 0;
    this.standTimer = SEAT_STAND_DURATION;
    this.playerAnim = 'idle';
  }

  public refreshBranding(cafeName: string, gender: CharacterGender): void {
    this.world.updateCafeName(cafeName);
    if (gender !== this.playerGenderBuilt) {
      this.scene.remove(this.playerRig.root);
      this.playerRig.dispose();
      this.playerGenderBuilt = gender;
      this.playerRig = this.createPlayerRig(gender);
      this.playerRig.root.position.copy(this.playerPos);
      this.playerRig.root.rotation.y = this.playerYaw;
      this.scene.add(this.playerRig.root);
    }
  }

  private createPlayerRig(gender: CharacterGender): CharacterRig {
    return new CharacterRig({
      gender,
      shirtHex: gender === 'female' ? 0xd97706 : 0x0f766e,
      pantsHex: 0x1e293b,
      accentHex: 0xfef3c7,
      roleApron: true,
      badgeColor: '#fbbf24',
    });
  }

  private initStaffRigs(): void {
    for (const member of this.store.cafeStaff) {
      const rig = new CharacterRig({
        gender: member.id === 'cook' || member.id === 'cleaner' ? 'female' : 'male',
        shirtHex: member.uniformHex,
        accentHex: member.accentHex,
        roleApron: member.id === 'cook' || member.id === 'orderManager',
        chefCap: member.id === 'cook',
        badgeColor: member.badgeColor,
        typing: member.id === 'orderManager',
      });
      rig.root.visible = member.hired;
      rig.root.position.set(member.x, 0, member.z);
      rig.root.rotation.y = member.yaw;
      this.scene.add(rig.root);
      this.staffRigs.set(member.id, rig);
    }
  }

  private bindEvents(): void {
    window.addEventListener('resize', this.handleResize);
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);

    const dom = this.renderer.domElement;
    dom.addEventListener('pointerdown', this.handlePointerDown);
    dom.addEventListener('wheel', this.handleWheel, { passive: false });
    window.addEventListener('pointermove', this.handlePointerMove);
    window.addEventListener('pointerup', this.handlePointerUp);
    dom.addEventListener('contextmenu', this.handleContextMenu);
  }

  private readonly handleResize = (): void => {
    const width = Math.max(320, this.container.clientWidth || window.innerWidth);
    const height = Math.max(240, this.container.clientHeight || window.innerHeight);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    const pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
    if (this.renderer.getPixelRatio() !== pixelRatio) {
      this.renderer.setPixelRatio(pixelRatio);
    }
    this.renderer.setSize(width, height);
    this.particles.setViewport(height, this.renderer.getPixelRatio(), this.camera.fov);
    this.bloom.setSize(width, height, this.renderer.getPixelRatio());
  };

  private readonly handleKeyDown = (e: KeyboardEvent): void => {
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) {
      return;
    }
    if (this.adPaused) return;
    const code = e.code;

    if (this.store.phase !== 'playing') return;

    if (code === 'KeyV') {
      this.store.toggleCameraMode();
      return;
    }
    if (code === 'KeyE') {
      if (!this.modalOpen) {
        this.triggerInteract();
      }
      return;
    }
    if (this.modalOpen) return;

    this.keysDown.add(code);
  };

  private readonly handleKeyUp = (e: KeyboardEvent): void => {
    this.keysDown.delete(e.code);
  };

  private readonly handlePointerDown = (e: PointerEvent): void => {
    if (this.store.phase !== 'playing' || this.modalOpen || this.adPaused) return;
    this.isDraggingCamera = true;
    this.lastPointerX = e.clientX;
    this.lastPointerY = e.clientY;
    this.pointerDownX = e.clientX;
    this.pointerDownY = e.clientY;
  };

  private readonly handlePointerMove = (e: PointerEvent): void => {
    if (!this.isDraggingCamera || this.store.phase !== 'playing' || this.modalOpen || this.adPaused) {
      return;
    }
    const dx = e.clientX - this.lastPointerX;
    const dy = e.clientY - this.lastPointerY;
    this.lastPointerX = e.clientX;
    this.lastPointerY = e.clientY;

    this.cameraYaw -= dx * 0.0055;
    this.cameraPitch = Math.max(0.16, Math.min(0.78, this.cameraPitch + dy * 0.0038));
  };

  private readonly handleWheel = (e: WheelEvent): void => {
    if (this.store.phase !== 'playing' || this.modalOpen || this.adPaused) return;
    e.preventDefault();
    this.cameraZoom = Math.max(0.78, Math.min(1.38, this.cameraZoom + e.deltaY * 0.0008));
  };

  private readonly handlePointerUp = (e: PointerEvent): void => {
    const wasDragging = this.isDraggingCamera;
    this.isDraggingCamera = false;
    if (!wasDragging) return;
    if (this.store.phase !== 'playing' || this.modalOpen || this.adPaused) return;
    const moved = Math.abs(e.clientX - this.pointerDownX) + Math.abs(e.clientY - this.pointerDownY);
    if (moved > 7) return;
    // Step 18A: clicking the 3D Owner PC monitor/tower opens the Office PC modal.
    const onFloor2 = this.playerPos.y >= WORLD.floor2Y - 1.2;
    if (this.seatMode !== 'owner' && !onFloor2) return;
    const rect = this.renderer.domElement.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    this.pointerNdc.set(
      ((e.clientX - rect.left) / rect.width) * 2 - 1,
      -((e.clientY - rect.top) / rect.height) * 2 + 1,
    );
    this.camera.updateMatrixWorld();
    this.raycaster.setFromCamera(this.pointerNdc, this.camera);
    const hits = this.raycaster.intersectObjects(this.world.pcClickTargets, false);
    if (hits.length > 0) {
      this.playerWorkTimer = 0.3;
      this.callbacks.onOpenOfficePc();
    }
  };

  private readonly handleContextMenu = (e: MouseEvent): void => {
    e.preventDefault();
  };

  private readonly loop = (nowMs: number): void => {
    if (this.disposed) return;
    const dt = Math.min((nowMs - this.lastFrameMs) / 1000, 0.05);
    this.lastFrameMs = nowMs;
    this.elapsed += dt;

    if (!this.adPaused) {
      this.store.tick(dt);
    }

    if (this.store.phase === 'playing' && !this.modalOpen && !this.adPaused && !this.store.daySummary) {
      this.updatePlayer(dt);
    } else {
      this.playerRunning = false;
      this.playerRig.update(dt, 'idle');
    }

    this.updateCamera(dt);
    this.syncDynamicWorld(dt);
    this.updatePrompts();
    this.updateRegisterBeacon(dt);

    const pcNearby = this.store.prompt?.id === 'office-pc';
    this.world.updateAmbient(dt, this.elapsed, pcNearby, this.store.cookingSlots);

    this.lighting.update(this.elapsed);
    this.sky.update(dt, this.elapsed);
    // Ambient neighborhood life keeps moving even behind the Start overlay.
    this.neighborhood.update(dt, this.elapsed);
    this.particleContext.espressoMachines = this.store.inventory.coffeeMachines;
    this.particleContext.espressoBrewing = this.store.isMachineBrewing();
    this.particleContext.cookingSlots = this.store.cookingSlots;
    this.particles.update(dt, this.elapsed, this.particleContext);
    this.bloom.render(dt);
    this.flushFeedbackEvents();
    this.rafId = requestAnimationFrame(this.loop);
  };

  private flushFeedbackEvents(): void {
    const events = this.store.consumeFeedbackEvents();
    if (events.length === 0) return;

    const width = this.container.clientWidth || window.innerWidth;
    const height = this.container.clientHeight || window.innerHeight;

    for (const ev of events) {
      this.spawnFeedbackEvent(ev, width, height);
    }
  }

  private maybeEmitParticleBurst(ev: FeedbackEvent, x: number, y: number, z: number): void {
    if (ev.tone === 'cash' || ev.tone === 'level') {
      this.particles.emitRewardBurst(x, y, z, ev.tone);
      return;
    }
    // Slot finishes are already celebrated by the particle system's state
    // transition burst, so only seat / espresso perfect serves pulse here.
    if (ev.tone === 'perfect' && (ev.target.kind === 'seat' || ev.target.kind === 'espresso')) {
      this.particles.emitRewardBurst(x, y, z, ev.tone);
    }
  }

  private spawnFeedbackEvent(ev: FeedbackEvent, width: number, height: number): void {
    const offsetY = ev.offsetY ?? 0;
    const t = ev.target;

    if (t.kind === 'screen') {
      const yRatio = t.yRatio ?? 0.24;
      this.feedbackPos.set(this.playerPos.x, this.playerPos.y + 2.35 + offsetY, this.playerPos.z);
      this.maybeEmitParticleBurst(ev, this.feedbackPos.x, this.feedbackPos.y, this.feedbackPos.z);
      this.floatingText.spawnAtScreen(width * 0.5, height * yRatio, ev.text, ev.tone);
      return;
    }

    if (t.kind === 'world') {
      this.feedbackPos.set(t.x, t.y + offsetY, t.z);
      this.maybeEmitParticleBurst(ev, this.feedbackPos.x, this.feedbackPos.y, this.feedbackPos.z);
      this.floatingText.spawnAtWorld(this.feedbackPos, ev.text, ev.tone);
      return;
    }

    if (t.kind === 'seat') {
      const spot = SEAT_SPOTS[t.seatId];
      if (!spot) {
        this.feedbackPos.set(this.playerPos.x, this.playerPos.y + 2.2 + offsetY, this.playerPos.z);
      } else {
        this.feedbackPos.set(spot.x, spot.tableY + 1.55 + offsetY, spot.z);
      }
      this.maybeEmitParticleBurst(ev, this.feedbackPos.x, this.feedbackPos.y, this.feedbackPos.z);
      this.floatingText.spawnAtWorld(this.feedbackPos, ev.text, ev.tone);
      return;
    }

    if (t.kind === 'slot') {
      const coord = KITCHEN_SLOT_COORDS[t.slotId];
      this.feedbackPos.set(coord.x, 1.85 + offsetY, coord.z);
      this.maybeEmitParticleBurst(ev, this.feedbackPos.x, this.feedbackPos.y, this.feedbackPos.z);
      this.floatingText.spawnAtWorld(this.feedbackPos, ev.text, ev.tone);
      return;
    }

    if (t.kind === 'espresso') {
      this.feedbackPos.set(ZONES.espressoStation.x, 2.0 + offsetY, ZONES.espressoStation.z - 0.65);
      this.maybeEmitParticleBurst(ev, this.feedbackPos.x, this.feedbackPos.y, this.feedbackPos.z);
      this.floatingText.spawnAtWorld(this.feedbackPos, ev.text, ev.tone);
      return;
    }

    this.feedbackPos.set(this.playerPos.x, this.playerPos.y + 2.2 + offsetY, this.playerPos.z);
    this.maybeEmitParticleBurst(ev, this.feedbackPos.x, this.feedbackPos.y, this.feedbackPos.z);
    this.floatingText.spawnAtWorld(this.feedbackPos, ev.text, ev.tone);
  }

  private updatePlayer(dt: number): void {
    // Optional keyboard camera orbit with left/right arrow keys
    if (this.keysDown.has('ArrowLeft')) this.cameraYaw += 1.9 * dt;
    if (this.keysDown.has('ArrowRight')) this.cameraYaw -= 1.9 * dt;

    let forward = 0;
    let strafe = 0;
    if (this.keysDown.has('KeyW') || this.keysDown.has('ArrowUp')) forward += 1;
    if (this.keysDown.has('KeyS') || this.keysDown.has('ArrowDown')) forward -= 1;
    if (this.keysDown.has('KeyA')) strafe -= 1;
    if (this.keysDown.has('KeyD')) strafe += 1;

    const hasMove = forward !== 0 || strafe !== 0;
    const isRunning = hasMove && (this.keysDown.has('ShiftLeft') || this.keysDown.has('ShiftRight'));
    this.playerRunning = isRunning;

    if (this.playerWorkTimer > 0) {
      this.playerWorkTimer = Math.max(0, this.playerWorkTimer - dt);
    }

    // Step 18A: seated at Owner Desk or Cashier Desk — WASD stands smoothly.
    if (this.seatMode !== 'none') {
      this.playerRunning = false;
      if (hasMove) {
        this.standUp();
      } else {
        if (this.seatMode === 'owner') {
          this.playerPos.set(ZONES.ownerSeat.x, ZONES.ownerSeat.y, ZONES.ownerSeat.z);
          this.playerYaw = 0;
          this.playerAnim = 'type';
        } else {
          this.playerPos.set(ZONES.cashierSeat.x, ZONES.cashierSeat.y, ZONES.cashierSeat.z);
          this.playerYaw = 0;
          this.playerAnim = 'sit';
        }
        this.playerRig.root.position.copy(this.playerPos);
        this.playerRig.root.rotation.y = this.playerYaw;
        this.playerRig.update(dt, this.playerAnim);
        return;
      }
    }

    if (this.standTimer > 0) {
      this.standTimer = Math.max(0, this.standTimer - dt);
      const t = 1 - this.standTimer / SEAT_STAND_DURATION;
      const e = t * t * (3 - 2 * t);
      this.playerPos.set(
        this.standFrom.x + (this.standTo.x - this.standFrom.x) * e,
        this.standFrom.y + (this.standTo.y - this.standFrom.y) * e,
        this.standFrom.z + (this.standTo.z - this.standFrom.z) * e,
      );
      let yawDiff = this.standToYaw - this.standFromYaw;
      while (yawDiff > Math.PI) yawDiff -= Math.PI * 2;
      while (yawDiff < -Math.PI) yawDiff += Math.PI * 2;
      this.playerYaw = this.standFromYaw + yawDiff * e;
      this.playerAnim = 'idle';
      if (this.standTimer <= 0) this.playerPos.copy(this.standTo);
      this.playerRig.root.position.copy(this.playerPos);
      this.playerRig.root.rotation.y = this.playerYaw;
      this.playerRig.update(dt, this.playerAnim);
      return;
    }

    if (hasMove) {
      const len = Math.hypot(forward, strafe);
      const nf = forward / len;
      const ns = strafe / len;

      // Camera forward flattened to XZ plane
      const camForwardX = -Math.sin(this.cameraYaw);
      const camForwardZ = -Math.cos(this.cameraYaw);
      const camRightX = Math.cos(this.cameraYaw);
      const camRightZ = -Math.sin(this.cameraYaw);

      const moveX = camForwardX * nf + camRightX * ns;
      const moveZ = camForwardZ * nf + camRightZ * ns;
      const boostMultiplier =
        this.store.getSpeedBoostMultiplier() * this.store.getOwnerSpeedMultiplier();
      const speed = (isRunning ? 6.4 : 3.85) * boostMultiplier;

      const nextX = this.playerPos.x + moveX * speed * dt;
      const nextZ = this.playerPos.z + moveZ * speed * dt;
      const resolved = this.collision.resolve(nextX, nextZ, this.playerPos.y, WORLD.playerRadius);

      this.playerPos.x = resolved.x;
      this.playerPos.z = resolved.z;

      const targetYaw = Math.atan2(moveX, moveZ);
      let diff = targetYaw - this.playerYaw;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      this.playerYaw += diff * Math.min(1, dt * 12);

      this.playerAnim = isRunning ? 'run' : 'walk';
    } else if (this.playerWorkTimer > 0) {
      this.playerAnim = 'work';
    } else {
      this.playerAnim = 'idle';
    }

    const groundY = this.collision.getGroundHeight(this.playerPos.x, this.playerPos.z, this.playerPos.y);
    this.playerPos.y += (groundY - this.playerPos.y) * Math.min(1, dt * 16);

    this.playerRig.root.position.copy(this.playerPos);
    this.playerRig.root.rotation.y = this.playerYaw;
    this.playerRig.update(dt, this.playerAnim);
  }

  private updateCamera(dt: number): void {
    const px = this.playerPos.x;
    const pz = this.playerPos.z;
    const playerFloor: 1 | 2 = this.playerPos.y > WORLD.floor2Y - 1.2 ? 2 : 1;
    const promptId = this.store.prompt?.id;

    const nearStation =
      (playerFloor === 1 &&
        (promptId === 'fryer' ||
          promptId === 'grill' ||
          promptId === 'espresso' ||
          promptId === 'assembly' ||
          promptId === 'register' ||
          promptId === 'cashier-sit' ||
          promptId === 'cashier-register' ||
          promptId === 'cashier-stand' ||
          promptId === 'counter' ||
          promptId === 'prep-rack' ||
          promptId === 'trash' ||
          Math.hypot(px - ZONES.counterFront.x, pz - ZONES.counterFront.z) <= 2.3 ||
          Math.hypot(px - ZONES.counterBehind.x, pz - ZONES.counterBehind.z) <= 2.3 ||
          Math.hypot(px - ZONES.cashierSeat.x, pz - ZONES.cashierSeat.z) <= 2.2 ||
          Math.hypot(px - ZONES.espressoStation.x, pz - ZONES.espressoStation.z) <= 2.4 ||
          Math.hypot(px - ZONES.assemblyStation.x, pz - ZONES.assemblyStation.z) <= 2.4 ||
          Math.hypot(px - KITCHEN_SLOT_COORDS['fryer-1'].x, pz - KITCHEN_SLOT_COORDS['fryer-1'].z) <= 2.4 ||
          Math.hypot(px - KITCHEN_SLOT_COORDS['fryer-2'].x, pz - KITCHEN_SLOT_COORDS['fryer-2'].z) <= 2.4 ||
          Math.hypot(px - KITCHEN_SLOT_COORDS['grill-1'].x, pz - KITCHEN_SLOT_COORDS['grill-1'].z) <= 2.4 ||
          Math.hypot(px - KITCHEN_SLOT_COORDS['grill-2'].x, pz - KITCHEN_SLOT_COORDS['grill-2'].z) <= 2.4)) ||
      (playerFloor === 2 &&
        (promptId === 'office-pc' ||
          promptId === 'owner-sit' ||
          promptId === 'owner-seated' ||
          Math.hypot(px - ZONES.officePc.x, pz - ZONES.officePc.z) <= 2.9));

    const nearDeliverySpot =
      Math.hypot(px - DELIVERY_CONFIG.spot.x, pz - DELIVERY_CONFIG.spot.z) <=
      DELIVERY_CONFIG.pickupRadius + 1.6;

    this.cameraController.update(this.camera, {
      dt,
      phase: this.store.phase,
      mode: this.store.cameraMode,
      elapsed: this.elapsed,
      playerPos: this.playerPos,
      playerFloor,
      yaw: this.cameraYaw,
      pitch: this.cameraPitch,
      zoom: this.cameraZoom,
      isRunning: this.playerRunning,
      isCarryingTray: this.store.carriedItems.length > 0,
      isCarryingBox: this.store.heldBox !== null,
      nearStation,
      nearDeliverySpot,
      seatMode: this.seatMode,
    });
  }

  private syncDynamicWorld(dt: number): void {
    // Sync player 3D serving tray + carried item meshes + held cardboard box
    const heldBoxLabel = this.store.heldBox ? this.store.heldBox.label : null;
    this.playerRig.setCarriedItems(this.store.carriedItems, this.store.trayLevel, heldBoxLabel);
    const nearRestock =
      Boolean(this.store.heldBox) &&
      Math.hypot(this.playerPos.x - ZONES.storageStation.x, this.playerPos.z - ZONES.storageStation.z) <=
        DELIVERY_CONFIG.restockRadius + 0.5;
    this.world.syncDelivery(this.store.deliveryBoxes, nearRestock);

    // World fixtures
    this.world.syncInventory(this.store.inventory, this.store.isMachineBrewing());
    this.world.syncKitchen(
      this.store.cookingSlots,
      this.store.kitchenHolding,
      this.store.inventory.buns,
      this.store.assemblyBoard,
    );
    this.world.syncOfficeDesks(this.store.unlockedDesks);

    const dirtyIds = new Set<number>();
    const drinkingIds = new Set<number>();
    for (const s of this.store.seats) {
      if (s.isDirty) dirtyIds.add(s.seatId);
    }
    for (const c of this.store.customers) {
      if (c.state === 'drinking') drinkingIds.add(c.seatId);
    }
    this.world.syncSeats(dirtyIds, drinkingIds);

    // Sync café staff NPC rigs
    const dtApprox = 1 / 60;
    for (const member of this.store.cafeStaff) {
      const rig = this.staffRigs.get(member.id);
      if (!rig) continue;
      const visible = member.hired && member.shiftPhase !== 'gone';
      rig.root.visible = visible;
      if (!visible) continue;
      const memberY = member.id === 'cook' || member.id === 'cleaner' ? 0 : 0;
      rig.root.position.set(member.x, memberY, member.z);
      rig.root.rotation.y = member.yaw;
      rig.update(dtApprox, member.active ? member.anim : 'idle');
    }

    // Sync office worker rigs (arriving/leaving commute, or typing at their desk)
    const activeWorkerIds = new Set<string>();
    for (const worker of this.store.officeWorkers) {
      activeWorkerIds.add(worker.id);
      let rig = this.officeWorkerRigs.get(worker.id);
      if (!rig) {
        rig = new CharacterRig({
          gender: worker.gender,
          shirtHex: worker.suitHex,
          pantsHex: 0x0f172a,
          accentHex: worker.accentHex,
          blazer: true,
          typing: true,
        });
        this.scene.add(rig.root);
        this.officeWorkerRigs.set(worker.id, rig);
      }
      const visible = worker.shiftPhase !== 'gone';
      rig.root.visible = visible;
      if (!visible) continue;
      const desk = OFFICE_DESK_SPOTS[worker.deskIndex];
      const wx = Number.isFinite(worker.x) ? worker.x : desk?.x ?? 0;
      const wy = Number.isFinite(worker.y) ? worker.y : WORLD.floor2Y;
      const wz = Number.isFinite(worker.z) ? worker.z : desk?.z ?? 0;
      const wyaw = Number.isFinite(worker.yaw) ? worker.yaw : desk?.facingYaw ?? 0;
      rig.root.position.set(wx, wy, wz);
      rig.root.rotation.y = wyaw;
      rig.update(dtApprox, worker.shiftPhase === 'working' ? 'type' : worker.anim || 'idle');
    }
    for (const [id, rig] of this.officeWorkerRigs.entries()) {
      if (!activeWorkerIds.has(id)) {
        this.scene.remove(rig.root);
        rig.dispose();
        this.officeWorkerRigs.delete(id);
      }
    }

    // Sync customer rigs & numbered order ticket sprites
    this.camera.updateMatrixWorld();
    this.camera.getWorldDirection(this.cameraForward);
    this.cookingRings.update(
      dt,
      this.elapsed,
      this.camera,
      this.cameraForward,
      this.store.cookingSlots,
      this.store.espressoDisplay,
    );
    const camX = this.camera.position.x;
    const camY = this.camera.position.y;
    const camZ = this.camera.position.z;
    const opacityBlend = 1 - Math.exp(-11 * dt);
    const scaleBlend = 1 - Math.exp(-9 * dt);
    const activeCustomerIds = new Set<number>();
    for (const customer of this.store.customers) {
      activeCustomerIds.add(customer.id);
      let vis = this.customerVisuals.get(customer.id);
      if (!vis) {
        const rig = new CharacterRig({
          gender: customer.gender,
          shirtHex: customer.shirtHex,
          hairHex: customer.hairHex,
          skinHex: customer.skinHex,
        });
        const statusOrb = new THREE.Mesh(
          new THREE.SphereGeometry(0.11, 10, 8),
          new THREE.MeshBasicMaterial({ color: 0xf59e0b }),
        );
        statusOrb.position.set(0, 1.98, 0);
        const ticket = createTicketBadge();
        rig.root.add(statusOrb, ticket.sprite);
        this.scene.add(rig.root);
        vis = {
          rig,
          statusOrb,
          ticketSprite: ticket.sprite,
          ticketCtx: ticket.ctx,
          ticketTex: ticket.tex,
          ticketMat: ticket.mat,
          lastTicketKey: '',
          displayOpacity: 1,
          displayScale: 1,
          patienceRatio: 1,
        };
        this.customerVisuals.set(customer.id, vis);
      }

      vis.rig.root.position.set(customer.x, customer.y, customer.z);
      vis.rig.root.rotation.y = customer.yaw;
      vis.rig.update(dtApprox, customer.anim);

      const order = this.store.orders.find((o) => o.customerId === customer.id);
      if (order && (customer.state === 'ordering' || customer.state === 'waiting')) {
        const rawRatio = order.patience / Math.max(order.maxPatience, 0.001);
        const ratio = Math.max(0, Math.min(1, rawRatio));
        vis.patienceRatio = ratio;

        // Redraw canvas texture only when the order or a 5% patience band changes
        const pBucket = Math.round(ratio * 20);
        const key = `${order.id}:${order.orderType}:${order.seatNumber}:${order.status}:${pBucket}`;
        if (key !== vis.lastTicketKey) {
          vis.lastTicketKey = key;
          drawSeatTicket(vis.ticketCtx, vis.ticketTex, order);
        }

        // Distance / behind-camera / center-screen visibility
        this.bubbleWorldPos.set(customer.x, customer.y + TICKET_Y_OFFSET, customer.z);
        const dx = this.bubbleWorldPos.x - camX;
        const dy = this.bubbleWorldPos.y - camY;
        const dz = this.bubbleWorldPos.z - camZ;
        const dist = Math.hypot(dx, dy, dz);

        let targetOpacity = 1;
        let targetScale = 1;

        // Far range: smoothly shrink and fade distant bubbles
        if (dist > 10) {
          const farT = smoothstep(10, 28, dist);
          targetOpacity *= 1 + (TICKET_FAR_OPACITY - 1) * farT;
          targetScale *= 1 + (0.68 - 1) * farT;
        }

        // Very close to camera (< ~2.8 units): fade out smoothly
        if (dist < 2.8) {
          const nearT = smoothstep(1.55, 2.8, dist);
          targetOpacity *= nearT;
          targetScale *= 0.72 + 0.28 * nearT;
        }

        // Behind or nearly behind the camera: fade out smoothly
        if (dist > 0.0001) {
          const facing = (dx * this.cameraForward.x + dy * this.cameraForward.y + dz * this.cameraForward.z) / dist;
          if (facing <= 0) {
            targetOpacity = 0;
          } else if (facing < 0.16) {
            targetOpacity *= smoothstep(0, 0.16, facing);
          }
        }

        // Close center-screen protection so bubbles never cover the player view
        if (dist < 6) {
          this.bubbleNdc.copy(this.bubbleWorldPos).project(this.camera);
          if (this.bubbleNdc.z > -1 && this.bubbleNdc.z < 1) {
            const centerRadius = Math.hypot(this.bubbleNdc.x / 0.26, this.bubbleNdc.y / 0.34);
            const centerClear = smoothstep(0.55, 1, centerRadius);
            const nearBlend = 1 - smoothstep(3.8, 6, dist);
            targetOpacity *= 1 + (centerClear - 1) * nearBlend;
          }
        }

        vis.displayOpacity += (targetOpacity - vis.displayOpacity) * opacityBlend;
        vis.displayScale += (targetScale - vis.displayScale) * scaleBlend;

        const urgentPulse =
          ratio < 0.25 ? 1 + Math.sin(this.elapsed * 10.5) * 0.035 : 1;
        const finalScale = vis.displayScale * urgentPulse;
        vis.ticketSprite.scale.set(
          TICKET_BASE_W * finalScale,
          TICKET_BASE_H * finalScale,
          1,
        );
        vis.ticketMat.opacity = vis.displayOpacity;
        vis.ticketSprite.visible = vis.displayOpacity > 0.015;
      } else {
        vis.ticketSprite.visible = false;
        vis.displayOpacity = 1;
        vis.displayScale = 1;
      }

      const orbMat = vis.statusOrb.material;
      if (orbMat instanceof THREE.MeshBasicMaterial) {
        if (customer.state === 'ordering') {
          vis.statusOrb.visible = true;
          orbMat.color.setHex(0xf59e0b);
        } else if (customer.state === 'waiting') {
          vis.statusOrb.visible = true;
          orbMat.color.setHex(0x38bdf8);
        } else if (customer.state === 'drinking') {
          vis.statusOrb.visible = true;
          orbMat.color.setHex(0x34d399);
        } else {
          vis.statusOrb.visible = false;
        }
      }
    }
    for (const [id, vis] of this.customerVisuals.entries()) {
      if (!activeCustomerIds.has(id)) {
        this.disposeCustomerVisual(vis);
        this.customerVisuals.delete(id);
      }
    }
  }

  private disposeCustomerVisual(vis: CustomerVisual): void {
    this.scene.remove(vis.rig.root);
    vis.rig.dispose();
    vis.ticketSprite.visible = false;
    vis.ticketMat.dispose();
    vis.ticketTex.dispose();
    vis.statusOrb.geometry.dispose();
    const orbMat = vis.statusOrb.material;
    if (Array.isArray(orbMat)) {
      for (const mat of orbMat) mat.dispose();
    } else {
      orbMat.dispose();
    }
  }

  private updatePrompts(): void {
    const px = this.playerPos.x;
    const py = this.playerPos.y;
    const pz = this.playerPos.z;
    const floor: 1 | 2 = py >= WORLD.floor2Y - 1.2 ? 2 : 1;

    let prompt: InteractionPrompt | null = null;

    if (floor === 2) {
      const distPc = Math.hypot(px - ZONES.officePcInteract.x, pz - ZONES.officePcInteract.z);
      const distChair = Math.hypot(px - ZONES.ownerSeat.x, pz - ZONES.ownerSeat.z);
      if (this.seatMode === 'owner') {
        prompt = {
          id: 'owner-seated',
          keyLabel: 'E',
          actionLabel: 'Open Office PC',
          detail: 'Press E or click the 3D PC · WASD to stand up',
        };
      } else if (distChair <= 1.65 && distChair < distPc) {
        prompt = {
          id: 'owner-sit',
          keyLabel: 'E',
          actionLabel: 'Sit at Owner Desk',
          detail: 'Sit down facing the PC to work in your glass office cabin',
        };
      } else if (distPc <= 2.45) {
        prompt = {
          id: 'office-pc',
          keyLabel: 'E',
          actionLabel: 'Open Office PC',
          detail: 'Supplies, tray upgrades, staff & MBA office team',
        };
      }
    } else if (this.seatMode === 'cashier') {
      const front = this.store.pendingCheckouts[0];
      if (front) {
        const queueCount = this.store.pendingCheckouts.length;
        const extra = queueCount > 1 ? ` (+${queueCount - 1} more)` : '';
        if (this.store.checkoutMode === 'register') {
          const bonus = Math.max(1, Math.round(front.billDue * CHECKOUT_BONUS_RATE));
          prompt = {
            id: 'cashier-register',
            keyLabel: 'E',
            actionLabel: `Cashier: Register ${front.orderLabel} ($${front.billDue} · +30%)${extra}`,
            detail: `Seated at Cashier Desk · exact change earns +$${bonus} bonus tip`,
            targetCheckoutId: front.id,
          };
        } else {
          prompt = {
            id: 'cashier-register',
            keyLabel: 'E',
            actionLabel: `Cashier: Checkout ${front.orderLabel} ($${front.billDue})${extra}`,
            detail:
              queueCount > 1
                ? `Quick Checkout · ${queueCount} guests waiting to pay`
                : 'Quick Checkout · press E to collect cash',
            targetCheckoutId: front.id,
          };
        }
      } else {
        prompt = {
          id: 'cashier-stand',
          keyLabel: 'E',
          actionLabel: 'Stand Up',
          detail: 'WASD or E to stand up from the Cashier Desk',
        };
      }
    } else if (Math.hypot(px - ZONES.cashierSeat.x, pz - ZONES.cashierSeat.z) <= 1.5) {
      prompt = {
        id: 'cashier-sit',
        keyLabel: 'E',
        actionLabel: 'Sit at Cashier Desk',
        detail: 'Take payments at the register while seated — cash drawer & POS ready',
      };
    } else {
      // Exterior Delivery Spot (pick up / drop physical cardboard boxes)
      const distDelivery = Math.hypot(px - DELIVERY_CONFIG.spot.x, pz - DELIVERY_CONFIG.spot.z);
      if (distDelivery <= DELIVERY_CONFIG.pickupRadius) {
        const heldBox = this.store.heldBox;
        if (heldBox) {
          prompt = {
            id: 'delivery',
            keyLabel: 'E',
            actionLabel: `Drop ${heldBox.label}`,
            detail: `Set the ${heldBox.quantity} × ${heldBox.label} box back on the Delivery Spot`,
          };
        } else if (this.store.deliveryBoxes.length > 0) {
          const topBox = this.store.deliveryBoxes[this.store.deliveryBoxes.length - 1];
          if (topBox) {
            prompt = {
              id: 'delivery',
              keyLabel: 'E',
              actionLabel: `Pick up ${topBox.label} (+${topBox.quantity})`,
              detail:
                this.store.carriedItems.length > 0
                  ? 'Serve or trash food before carrying a box'
                  : 'Carry the shipment inside to RESTOCK',
            };
          }
        }
      }

      // Back kitchen line (Prep Rack, Trash Bin, Twin Fryer, Two-Sided Grill, Assembly Pass)
      if (pz <= -6.15 && px >= -6.4 && px <= 4.1) {
        const distPrep = Math.hypot(px - ZONES.prepRack.x, pz - ZONES.prepRack.z);
        const distTrash = Math.hypot(px - ZONES.trashBin.x, pz - ZONES.trashBin.z);
        const distAsm = Math.hypot(px - ZONES.assemblyStation.x, pz - ZONES.assemblyStation.z);

        let nearestSlot = this.store.cookingSlots[0];
        let nearestDist = Infinity;
        for (const slot of this.store.cookingSlots) {
          const coord = KITCHEN_SLOT_COORDS[slot.id];
          const d = Math.hypot(px - coord.x, pz - coord.standZ);
          if (d < nearestDist) {
            nearestDist = d;
            nearestSlot = slot;
          }
        }

        if (distPrep <= 1.2 && distPrep <= distTrash && distPrep <= nearestDist) {
          prompt = {
            id: 'prep-rack',
            keyLabel: 'E',
            actionLabel: 'Prep Rack',
            detail: 'Pick up Raw Patty, Brioche Bun, or Wrapper',
          };
        } else if (distTrash <= 1.15 && distTrash <= nearestDist) {
          const carrying = this.store.carriedItems.length > 0;
          const hasBurnt = this.store.hasBurntCarriedItem();
          prompt = {
            id: 'trash',
            keyLabel: 'E',
            actionLabel: carrying
              ? hasBurnt
                ? 'Discard Burnt Item'
                : 'Discard Held Item'
              : 'Trash Bin',
            detail: carrying
              ? hasBurnt
                ? 'Toss burnt item first — protects other dishes'
                : `Toss ${this.store.getHeldLabel()}`
              : 'Dispose burnt patties, fries, or waste here',
          };
        } else if (distAsm <= 1.5 && distAsm <= nearestDist) {
          const b = this.store.assemblyBoard;
          const hasBurger = b.hasWrapper && b.hasBun && b.hasPatty;
          const carried = this.store.carriedItems;
          const carrying = carried.length > 0;
          let placeableLabel = '';
          for (let i = carried.length - 1; i >= 0; i -= 1) {
            const item = carried[i];
            if (!item || item.quality === 'burnt') continue;
            if (item.kind === 'wrapper' && !b.hasWrapper) {
              placeableLabel = 'Wrapper';
              break;
            }
            if (item.kind === 'bun' && !b.hasBun) {
              placeableLabel = 'Bun';
              break;
            }
            if (item.kind === 'cooked_patty' && !b.hasPatty) {
              placeableLabel = 'Patty';
              break;
            }
            if (item.kind === 'fries_basket' && !b.hasFries) {
              placeableLabel = 'Fries';
              break;
            }
            if (item.kind === 'coffee_cup' && !b.hasCoffee) {
              placeableLabel = 'Coffee';
              break;
            }
          }
          const parts = [
            b.hasWrapper ? 'Wrap' : '',
            b.hasBun ? 'Bun' : '',
            b.hasPatty ? `Patty(${b.pattyQuality})` : '',
            b.hasFries ? 'Fries' : '',
            b.hasCoffee ? 'Coffee' : '',
          ].filter(Boolean);

          let actionLabel = 'Assembly Pass';
          if (placeableLabel) {
            actionLabel = `Place ${placeableLabel}`;
          } else if (!carrying && (hasBurger || b.hasFries || b.hasCoffee)) {
            actionLabel = 'Pick Up Order Tray';
          } else if (!carrying && !b.hasWrapper) {
            actionLabel = 'Lay Wrapper';
          } else if (!carrying && !b.hasBun) {
            actionLabel = 'Place Brioche Bun';
          }

          prompt = {
            id: 'assembly',
            keyLabel: 'E',
            actionLabel,
            detail: parts.length > 0 ? `On board: ${parts.join(' · ')}` : 'Combine Wrapper + Bun + Patty (+ Fries/Coffee)',
          };
        } else if (nearestSlot && nearestDist <= 1.45) {
          let actionLabel = nearestSlot.label;
          let detail = '';

          if (nearestSlot.station === 'grill') {
            if (nearestSlot.state === 'idle') {
              actionLabel = `Place Patty (${nearestSlot.label})`;
              detail = `${this.store.inventory.rawPatties} raw patties available`;
            } else if (nearestSlot.quality === 'burnt' || nearestSlot.state === 'burnt') {
              actionLabel = `Remove Burnt (${nearestSlot.label})`;
              detail = 'Take burnt patty to Trash Bin';
            } else if (!nearestSlot.isFlipped) {
              actionLabel =
                nearestSlot.sideACook >= 25
                  ? `Flip ${nearestSlot.label}`
                  : `Searing Side A (${Math.round(nearestSlot.sideACook)}%)`;
              detail = `Side A: ${Math.round(nearestSlot.sideACook)}% · Flip around 70–95%`;
            } else {
              actionLabel =
                nearestSlot.sideBCook >= 25
                  ? `Take Patty (${nearestSlot.quality})`
                  : `Searing Side B (${Math.round(nearestSlot.sideBCook)}%)`;
              detail = `A: ${Math.round(nearestSlot.sideACook)}% · B: ${Math.round(nearestSlot.sideBCook)}%`;
            }
          } else {
            const left = Math.max(1, Math.ceil(nearestSlot.duration - nearestSlot.elapsed));
            if (nearestSlot.state === 'idle') {
              actionLabel = `Drop ${nearestSlot.label}`;
              detail = `${this.store.inventory.rawFries} raw fry baskets`;
            } else if (nearestSlot.state === 'cooking') {
              actionLabel = `${nearestSlot.label} (${left}s)`;
              detail = 'Frying in hot oil...';
            } else if (nearestSlot.state === 'ready') {
              actionLabel = `Pick Up ${nearestSlot.label}`;
              detail = 'Golden fries ready!';
            } else {
              actionLabel = `Remove Burnt (${nearestSlot.label})`;
              detail = 'Toss in Kitchen Trash Bin';
            }
          }

          prompt = {
            id: nearestSlot.station,
            keyLabel: 'E',
            actionLabel,
            detail,
            targetSlotId: nearestSlot.id,
          };
        }
      }

      if (!prompt) {
        const distCounter = Math.hypot(px - ZONES.counterFront.x, pz - ZONES.counterFront.z);
        const pending = this.store.orders.filter((o) => o.status === 'needs_order').length;
        const frontCheckout = this.store.pendingCheckouts[0];
        if (distCounter <= 2.55) {
          if (frontCheckout) {
            const queueCount = this.store.pendingCheckouts.length;
            const extra = queueCount > 1 ? ` (+${queueCount - 1} more)` : '';
            if (this.store.checkoutMode === 'register') {
              const bonus = Math.max(1, Math.round(frontCheckout.billDue * CHECKOUT_BONUS_RATE));
              prompt = {
                id: 'register',
                keyLabel: 'E',
                actionLabel: `Register ${frontCheckout.orderLabel} ($${frontCheckout.billDue} · +30%)${extra}`,
                detail:
                  queueCount > 1
                    ? `Cash Register · ${queueCount} waiting · exact change earns +$${bonus} bonus`
                    : `Cash Register mini-game · exact change earns +$${bonus} bonus tip`,
                targetCheckoutId: frontCheckout.id,
              };
            } else {
              prompt = {
                id: 'register',
                keyLabel: 'E',
                actionLabel: `Checkout ${frontCheckout.orderLabel} ($${frontCheckout.billDue})${extra}`,
                detail:
                  queueCount > 1
                    ? `Quick Checkout · ${queueCount} guests waiting to pay`
                    : 'Quick Checkout · press E to collect cash',
                targetCheckoutId: frontCheckout.id,
              };
            }
          } else {
            prompt = {
              id: 'counter',
              keyLabel: 'E',
              actionLabel: pending > 0 ? `Take Order (${pending})` : 'Order Counter',
              detail: pending > 0 ? 'Send guest order ticket to kitchen' : 'Waiting for seated guests',
            };
          }
        }
      }

      if (!prompt) {
        const distEspresso = Math.hypot(px - ZONES.espressoStation.x, pz - ZONES.espressoStation.z);
        if (distEspresso <= 2.3) {
          const ready = this.store.orders.filter((o) => o.status === 'ready').length;
          const queued = this.store.orders.filter(
            (o) => (o.status === 'queued' || o.status === 'brewing') && o.needsCoffee,
          ).length;
          prompt = {
            id: 'espresso',
            keyLabel: 'E',
            actionLabel: ready > 0 ? `Pick Up Coffee (${ready})` : queued > 0 ? 'Brew Coffee' : 'Pour House Brew',
            detail: `${this.store.inventory.coffeeMachines} active machine(s) • ${this.store.inventory.coffeePowder} beans`,
          };
        }
      }

      if (!prompt) {
        const distStorage = Math.hypot(px - ZONES.storageStation.x, pz - ZONES.storageStation.z);
        if (distStorage <= DELIVERY_CONFIG.restockRadius) {
          const heldBox = this.store.heldBox;
          if (heldBox) {
            prompt = {
              id: 'restock',
              keyLabel: 'E',
              actionLabel: `Restock ${heldBox.label} (+${heldBox.quantity})`,
              detail: `Unpack +${heldBox.quantity} ${heldBox.label} into stock`,
            };
          } else {
            prompt = {
              id: 'storage',
              keyLabel: 'E',
              actionLabel: 'Open Supply Console',
              detail: 'Order drinks, fries, patties, buns & machines',
            };
          }
        }
      }

      // Serve occupied tables (#1..#7)
      if (!prompt) {
        for (const order of this.store.orders) {
          const spot = SEAT_SPOTS[order.seatId];
          if (!spot) continue;
          const d = Math.hypot(px - spot.tableX, pz - spot.tableZ);
          if (d <= 2.3) {
            const carriedCount = this.store.carriedItems.length;
            prompt = {
              id: 'table-serve',
              keyLabel: 'E',
              actionLabel:
                carriedCount > 0
                  ? `Serve Seat #${order.seatNumber}`
                  : order.status === 'needs_order'
                    ? `Take Seat #${order.seatNumber} Order`
                    : `Seat #${order.seatNumber}`,
              detail:
                carriedCount > 0
                  ? `${order.label} • Carrying ${carriedCount}/${this.store.getMaxCarryCapacity()} (${this.store.getHeldLabel()})`
                  : `${order.label} • Carry the matching dish`,
              targetSeatId: order.seatId,
            };
            break;
          }
        }
      }

      if (!prompt) {
        for (const seat of this.store.seats) {
          if (!seat.isDirty) continue;
          const spot = SEAT_SPOTS[seat.seatId];
          if (!spot) continue;
          const d = Math.hypot(px - spot.tableX, pz - spot.tableZ);
          if (d <= 2.2) {
            prompt = {
              id: 'table-clean',
              keyLabel: 'E',
              actionLabel: `Clean Table #${seat.seatId + 1}`,
              detail: `${spot.label} • +$3 tip bonus`,
              targetSeatId: seat.seatId,
            };
            break;
          }
        }
      }
    }

    this.store.setPrompt(prompt, floor);
  }

  private updateRegisterBeacon(dt: number): void {
    const count = this.store.pendingCheckouts.length;
    if (count > 0 && count !== this.registerBeaconLastCount) {
      this.registerBeaconLastCount = count;
      drawRegisterBeaconTexture(this.registerBeaconCtx, this.registerBeaconCanvas, count);
      this.registerBeaconTex.needsUpdate = true;
    }

    const active =
      count > 0 && this.store.phase === 'playing' && this.store.daySummary === null;
    const bob = Math.sin(this.elapsed * 2.7) * 0.11;
    this.registerBeaconPos.set(
      REGISTER_SPOT.beaconX,
      REGISTER_SPOT.beaconY + bob,
      REGISTER_SPOT.beaconZ,
    );
    this.registerBeaconSprite.position.copy(this.registerBeaconPos);

    const camX = this.camera.position.x;
    const camY = this.camera.position.y;
    const camZ = this.camera.position.z;
    const dx = this.registerBeaconPos.x - camX;
    const dy = this.registerBeaconPos.y - camY;
    const dz = this.registerBeaconPos.z - camZ;
    const dist = Math.hypot(dx, dy, dz);

    let targetOpacity = active ? 1 : 0;
    if (targetOpacity > 0) {
      // Smooth far fade
      if (dist > 13) {
        targetOpacity *= 1 - smoothstep(13, 30, dist);
      }
      // Very close to camera fade
      if (dist < 3) {
        targetOpacity *= smoothstep(1.8, 3, dist);
      }
      // Hidden when behind / nearly behind the camera
      if (dist > 0.0001) {
        const facing =
          (dx * this.cameraForward.x + dy * this.cameraForward.y + dz * this.cameraForward.z) / dist;
        if (facing <= 0) {
          targetOpacity = 0;
        } else if (facing < 0.18) {
          targetOpacity *= smoothstep(0, 0.18, facing);
        }
      }
      // Near center-screen protection
      if (dist < 7) {
        this.registerBeaconNdc.copy(this.registerBeaconPos).project(this.camera);
        if (this.registerBeaconNdc.z > -1 && this.registerBeaconNdc.z < 1) {
          const centerRadius = Math.hypot(this.registerBeaconNdc.x / 0.22, this.registerBeaconNdc.y / 0.28);
          const centerClear = smoothstep(0.45, 1, centerRadius);
          const nearBlend = 1 - smoothstep(4.2, 7, dist);
          targetOpacity *= 1 + (centerClear - 1) * nearBlend;
        }
      }
    }

    const blend = 1 - Math.exp(-10 * Math.max(0.001, dt));
    this.registerBeaconOpacity += (targetOpacity - this.registerBeaconOpacity) * blend;
    this.registerBeaconMat.opacity = Math.max(0, Math.min(1, this.registerBeaconOpacity));
    const scale = REGISTER_BEACON_BASE_SCALE * (1 + Math.sin(this.elapsed * 4.2) * 0.05);
    this.registerBeaconSprite.scale.set(scale, scale, 1);
    this.registerBeaconSprite.visible = this.registerBeaconOpacity > 0.015;
  }

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.rafId);
    window.removeEventListener('resize', this.handleResize);
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('pointermove', this.handlePointerMove);
    window.removeEventListener('pointerup', this.handlePointerUp);
    this.renderer.domElement.removeEventListener('pointerdown', this.handlePointerDown);
    this.renderer.domElement.removeEventListener('wheel', this.handleWheel);
    this.renderer.domElement.removeEventListener('contextmenu', this.handleContextMenu);
    this.floatingText.destroy();
    this.cookingRings.dispose();
    this.particles.dispose();
    this.bloom.dispose();
    for (const vis of this.customerVisuals.values()) {
      this.disposeCustomerVisual(vis);
    }
    this.customerVisuals.clear();
    for (const rig of this.staffRigs.values()) {
      rig.dispose();
    }
    this.staffRigs.clear();
    for (const rig of this.officeWorkerRigs.values()) {
      rig.dispose();
    }
    this.officeWorkerRigs.clear();
    this.scene.remove(this.registerBeaconSprite);
    this.registerBeaconMat.dispose();
    this.registerBeaconTex.dispose();
    this.scene.remove(this.world.root);
    this.world.dispose();
    this.playerRig.dispose();
    this.scene.remove(this.neighborhood.group);
    this.neighborhood.dispose();
    this.sky.dispose();
    this.lighting.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}