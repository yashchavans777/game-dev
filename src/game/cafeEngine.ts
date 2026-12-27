import * as THREE from 'three';
import { KITCHEN_SLOT_COORDS, OFFICE_DESK_SPOTS, SEAT_SPOTS, WORLD, ZONES } from './constants.ts';
import { CollisionSystem } from './collision.ts';
import { CharacterRig } from './characterRig.ts';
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

export interface CafeEngineCallbacks {
  onOpenOfficePc: () => void;
}

interface CustomerVisual {
  rig: CharacterRig;
  statusOrb: THREE.Mesh;
  ticketSprite: THREE.Sprite;
  ticketCtx: CanvasRenderingContext2D;
  ticketTex: THREE.CanvasTexture;
  lastTicketKey: string;
}

function createTicketBadge(): {
  sprite: THREE.Sprite;
  ctx: CanvasRenderingContext2D;
  tex: THREE.CanvasTexture;
} {
  const canvas = document.createElement('canvas');
  canvas.width = 192;
  canvas.height = 96;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Could not initialize 2D context for seat ticket sprite.');
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false }),
  );
  sprite.position.set(0, 2.38, 0);
  sprite.scale.set(1.22, 0.61, 1);
  sprite.visible = false;
  return { sprite, ctx, tex };
}

function drawSeatTicket(
  ctx: CanvasRenderingContext2D,
  tex: THREE.CanvasTexture,
  order: CustomerOrder,
): void {
  ctx.clearRect(0, 0, 192, 96);
  const ratio = Math.max(0, Math.min(1, order.patience / order.maxPatience));
  const barColor = ratio > 0.5 ? '#34d399' : ratio > 0.25 ? '#f59e0b' : '#ef4444';

  ctx.fillStyle = 'rgba(20, 15, 12, 0.9)';
  ctx.beginPath();
  ctx.roundRect(8, 8, 176, 80, 16);
  ctx.fill();
  ctx.strokeStyle = barColor;
  ctx.lineWidth = 4;
  ctx.stroke();

  ctx.fillStyle = '#f5c27b';
  ctx.font = '800 28px ui-monospace, monospace';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(`#${order.seatNumber}`, 24, 38);

  const shortTag =
    order.orderType === 'combo'
      ? 'B+F+C'
      : order.orderType === 'burger'
        ? 'BURGER'
        : order.orderType === 'fries'
          ? 'FRIES'
          : 'COFFEE';
  ctx.fillStyle = '#fff8ee';
  ctx.font = '700 22px system-ui, sans-serif';
  ctx.textAlign = 'right';
  ctx.fillText(shortTag, 168, 38);

  // Patience bar
  ctx.fillStyle = 'rgba(255,255,255,0.16)';
  ctx.fillRect(24, 62, 144, 10);
  ctx.fillStyle = barColor;
  ctx.fillRect(24, 62, 144 * ratio, 10);

  tex.needsUpdate = true;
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
  private readonly floatingText: FloatingTextManager;
  private readonly feedbackPos = new THREE.Vector3();

  private playerRig: CharacterRig;
  private playerGenderBuilt: CharacterGender;
  private playerPos = new THREE.Vector3(ZONES.spawnPoint.x, ZONES.spawnPoint.y, ZONES.spawnPoint.z);
  private playerYaw = Math.PI;
  private playerAnim: AnimClip = 'idle';
  private playerWorkTimer = 0;

  private readonly staffRigs = new Map<CafeStaffRole, CharacterRig>();
  private readonly officeWorkerRigs = new Map<string, CharacterRig>();
  private readonly customerVisuals = new Map<number, CustomerVisual>();

  private readonly keysDown = new Set<string>();
  private isDraggingCamera = false;
  private lastPointerX = 0;
  private lastPointerY = 0;
  private cameraYaw = 0;
  private cameraPitch = 0.28;
  private readonly smoothCamPos = new THREE.Vector3(0, 5.5, 19.5);
  private readonly smoothCamLook = new THREE.Vector3(0, 2.8, 4.0);
  private modalOpen = false;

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
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    this.renderer.setSize(width, height);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.1;
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0xcde2f5);
    this.scene.fog = new THREE.Fog(0xcde2f5, 32, 78);

    this.camera = new THREE.PerspectiveCamera(52, width / height, 0.2, 120);
    this.camera.position.copy(this.smoothCamPos);
    this.camera.lookAt(this.smoothCamLook);

    this.floatingText = new FloatingTextManager(container.parentElement ?? container);
    this.floatingText.setCamera(this.camera);

    this.setupLighting();

    this.world = buildCafeWorld(this.store.cafeName, this.collision);
    this.scene.add(this.world.root);

    this.playerGenderBuilt = this.store.gender;
    this.playerRig = this.createPlayerRig(this.store.gender);
    this.playerRig.root.position.copy(this.playerPos);
    this.playerRig.root.rotation.y = this.playerYaw;
    this.scene.add(this.playerRig.root);

    this.initStaffRigs();
    this.syncDynamicWorld();
    this.bindEvents();

    this.rafId = requestAnimationFrame(this.loop);
  }

  public setModalOpen(open: boolean): void {
    this.modalOpen = open;
    if (open) {
      this.keysDown.clear();
      this.isDraggingCamera = false;
    }
  }

  public triggerInteract(): void {
    if (this.store.phase !== 'playing') return;
    const prompt = this.store.prompt;
    if (!prompt) return;

    if (prompt.id === 'office-pc' || prompt.id === 'storage') {
      this.playerWorkTimer = 0.6;
      this.callbacks.onOpenOfficePc();
      return;
    }
    if (prompt.id === 'counter') {
      this.playerWorkTimer = 0.7;
      this.store.manualTakeNextOrder();
      return;
    }
    if (prompt.id === 'espresso') {
      this.playerWorkTimer = 0.9;
      this.store.manualBrewOrServe();
      return;
    }
    if (prompt.id === 'table-serve' && typeof prompt.targetSeatId === 'number') {
      this.playerWorkTimer = 0.65;
      this.store.serveSeat(prompt.targetSeatId);
      return;
    }
    if (prompt.id === 'table-clean' && typeof prompt.targetSeatId === 'number') {
      this.playerWorkTimer = 0.8;
      this.store.manualCleanSeat(prompt.targetSeatId);
      return;
    }
    if (prompt.id === 'trash') {
      this.playerWorkTimer = 0.5;
      this.store.interactTrashBin();
      return;
    }
    if (prompt.id === 'prep-rack') {
      this.playerWorkTimer = 0.45;
      this.store.interactPrepRack();
      return;
    }
    if ((prompt.id === 'fryer' || prompt.id === 'grill') && prompt.targetSlotId) {
      this.playerWorkTimer = 0.7;
      this.store.interactKitchenSlot(prompt.targetSlotId);
      return;
    }
    if (prompt.id === 'assembly') {
      this.playerWorkTimer = 0.75;
      this.store.interactAssemblyCounter();
    }
  }

  public refreshBranding(cafeName: string, gender: CharacterGender): void {
    this.world.updateCafeName(cafeName);
    if (gender !== this.playerGenderBuilt) {
      this.scene.remove(this.playerRig.root);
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
      });
      rig.root.visible = member.hired;
      rig.root.position.set(member.x, 0, member.z);
      rig.root.rotation.y = member.yaw;
      this.scene.add(rig.root);
      this.staffRigs.set(member.id, rig);
    }
  }

  private setupLighting(): void {
    const hemi = new THREE.HemisphereLight(0xfff6e5, 0x6b5646, 0.92);
    this.scene.add(hemi);

    const sun = new THREE.DirectionalLight(0xfff1d6, 1.55);
    sun.position.set(16, 26, 20);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    sun.shadow.camera.near = 4;
    sun.shadow.camera.far = 62;
    sun.shadow.camera.left = -15;
    sun.shadow.camera.right = 15;
    sun.shadow.camera.top = 15;
    sun.shadow.camera.bottom = -15;
    sun.shadow.bias = -0.0008;
    this.scene.add(sun);

    // Warm interior café lights
    const counterLight = new THREE.PointLight(0xffd099, 18, 16, 1.5);
    counterLight.position.set(-1.0, 3.2, -0.5);
    this.scene.add(counterLight);

    const seatingLight = new THREE.PointLight(0xffe1b5, 14, 15, 1.5);
    seatingLight.position.set(2.5, 3.3, 5.2);
    this.scene.add(seatingLight);

    // Upstairs office lights
    const officeLight = new THREE.PointLight(0xfff4df, 18, 18, 1.4);
    officeLight.position.set(2.5, 7.2, -4.8);
    this.scene.add(officeLight);

    const pcGlow = new THREE.PointLight(0x7dd3fc, 6, 6, 1.6);
    pcGlow.position.set(ZONES.officePc.x, WORLD.floor2Y + 1.55, ZONES.officePc.z + 0.45);
    this.scene.add(pcGlow);
  }

  private bindEvents(): void {
    window.addEventListener('resize', this.handleResize);
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);

    const dom = this.renderer.domElement;
    dom.addEventListener('pointerdown', this.handlePointerDown);
    window.addEventListener('pointermove', this.handlePointerMove);
    window.addEventListener('pointerup', this.handlePointerUp);
    dom.addEventListener('contextmenu', this.handleContextMenu);
  }

  private readonly handleResize = (): void => {
    const width = Math.max(320, this.container.clientWidth || window.innerWidth);
    const height = Math.max(240, this.container.clientHeight || window.innerHeight);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
  };

  private readonly handleKeyDown = (e: KeyboardEvent): void => {
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) {
      return;
    }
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
    if (this.store.phase !== 'playing' || this.modalOpen) return;
    this.isDraggingCamera = true;
    this.lastPointerX = e.clientX;
    this.lastPointerY = e.clientY;
  };

  private readonly handlePointerMove = (e: PointerEvent): void => {
    if (!this.isDraggingCamera || this.store.phase !== 'playing' || this.modalOpen) return;
    const dx = e.clientX - this.lastPointerX;
    const dy = e.clientY - this.lastPointerY;
    this.lastPointerX = e.clientX;
    this.lastPointerY = e.clientY;

    this.cameraYaw -= dx * 0.0055;
    this.cameraPitch = Math.max(0.14, Math.min(0.72, this.cameraPitch + dy * 0.0038));
  };

  private readonly handlePointerUp = (): void => {
    this.isDraggingCamera = false;
  };

  private readonly handleContextMenu = (e: MouseEvent): void => {
    e.preventDefault();
  };

  private readonly loop = (nowMs: number): void => {
    if (this.disposed) return;
    const dt = Math.min((nowMs - this.lastFrameMs) / 1000, 0.05);
    this.lastFrameMs = nowMs;
    this.elapsed += dt;

    this.store.tick(dt);

    if (this.store.phase === 'playing' && !this.modalOpen && !this.store.daySummary) {
      this.updatePlayer(dt);
    } else {
      this.playerRig.update(dt, 'idle');
    }

    this.updateCamera(dt);
    this.syncDynamicWorld();
    this.updatePrompts();

    const pcNearby = this.store.prompt?.id === 'office-pc';
    this.world.updateAmbient(dt, this.elapsed, pcNearby, this.store.cookingSlots);

    this.renderer.render(this.scene, this.camera);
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

  private spawnFeedbackEvent(ev: FeedbackEvent, width: number, height: number): void {
    const offsetY = ev.offsetY ?? 0;
    const t = ev.target;

    if (t.kind === 'screen') {
      const yRatio = t.yRatio ?? 0.24;
      this.floatingText.spawnAtScreen(width * 0.5, height * yRatio, ev.text, ev.tone);
      return;
    }

    if (t.kind === 'world') {
      this.feedbackPos.set(t.x, t.y + offsetY, t.z);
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
      this.floatingText.spawnAtWorld(this.feedbackPos, ev.text, ev.tone);
      return;
    }

    if (t.kind === 'slot') {
      const coord = KITCHEN_SLOT_COORDS[t.slotId];
      this.feedbackPos.set(coord.x, 1.85 + offsetY, coord.z);
      this.floatingText.spawnAtWorld(this.feedbackPos, ev.text, ev.tone);
      return;
    }

    if (t.kind === 'espresso') {
      this.feedbackPos.set(ZONES.espressoStation.x, 2.0 + offsetY, ZONES.espressoStation.z - 0.65);
      this.floatingText.spawnAtWorld(this.feedbackPos, ev.text, ev.tone);
      return;
    }

    this.feedbackPos.set(this.playerPos.x, this.playerPos.y + 2.2 + offsetY, this.playerPos.z);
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

    if (this.playerWorkTimer > 0) {
      this.playerWorkTimer = Math.max(0, this.playerWorkTimer - dt);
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
      const speed = isRunning ? 6.4 : 3.85;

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
    const desiredPos = new THREE.Vector3();
    const desiredLook = new THREE.Vector3();

    if (this.store.phase === 'start') {
      // Framing hero storefront shot showcasing wood-slat facade + custom Café Name sign
      const sway = Math.sin(this.elapsed * 0.28) * 3.8;
      desiredPos.set(sway, 6.4, 21.5);
      desiredLook.set(0, 3.6, 4.0);
    } else if (this.store.cameraMode === 'overview') {
      desiredPos.set(this.playerPos.x * 0.28 + 1.2, 18.8, 22.8);
      desiredLook.set(this.playerPos.x * 0.25, 2.0, -0.6);
    } else {
      // Free Fire-style smooth damped third-person follow camera
      const dist = 6.2;
      const shoulderOffset = 0.65;
      const heightOffset = 1.65;

      const rightX = Math.cos(this.cameraYaw);
      const rightZ = -Math.sin(this.cameraYaw);

      desiredPos.set(
        this.playerPos.x + Math.sin(this.cameraYaw) * Math.cos(this.cameraPitch) * dist + rightX * shoulderOffset,
        this.playerPos.y + heightOffset + Math.sin(this.cameraPitch) * dist,
        this.playerPos.z + Math.cos(this.cameraYaw) * Math.cos(this.cameraPitch) * dist + rightZ * shoulderOffset,
      );

      // Keep camera gently within view bounds so it doesn't dip below floor
      desiredPos.y = Math.max(this.playerPos.y + 1.4, desiredPos.y);

      desiredLook.set(
        this.playerPos.x + rightX * 0.35,
        this.playerPos.y + 1.45,
        this.playerPos.z + rightZ * 0.35,
      );
    }

    const blend = 1 - Math.exp(-7.5 * dt);
    this.smoothCamPos.lerp(desiredPos, blend);
    this.smoothCamLook.lerp(desiredLook, blend);

    this.camera.position.copy(this.smoothCamPos);
    this.camera.lookAt(this.smoothCamLook);
  }

  private syncDynamicWorld(): void {
    // Sync player 3D held prop
    this.playerRig.setHeldItem(
      this.store.heldItem,
      this.store.heldQuality,
      this.store.heldTray,
    );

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
      rig.root.visible = member.hired;
      if (!member.hired) continue;
      rig.root.position.set(member.x, 0, member.z);
      rig.root.rotation.y = member.yaw;
      rig.update(dtApprox, member.active ? member.anim : 'idle');
    }

    // Sync office worker rigs (seated at unlocked desks)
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
        });
        this.scene.add(rig.root);
        this.officeWorkerRigs.set(worker.id, rig);
      }
      const desk = OFFICE_DESK_SPOTS[worker.deskIndex];
      if (desk) {
        rig.root.position.set(desk.x, WORLD.floor2Y, desk.z);
        rig.root.rotation.y = desk.facingYaw;
        rig.update(dtApprox, 'sit');
      }
    }
    for (const [id, rig] of this.officeWorkerRigs.entries()) {
      if (!activeWorkerIds.has(id)) {
        this.scene.remove(rig.root);
        this.officeWorkerRigs.delete(id);
      }
    }

    // Sync customer rigs & numbered order ticket sprites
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
          lastTicketKey: '',
        };
        this.customerVisuals.set(customer.id, vis);
      }

      vis.rig.root.position.set(customer.x, customer.y, customer.z);
      vis.rig.root.rotation.y = customer.yaw;
      vis.rig.update(dtApprox, customer.anim);

      const order = this.store.orders.find((o) => o.customerId === customer.id);
      if (order && (customer.state === 'ordering' || customer.state === 'waiting')) {
        vis.ticketSprite.visible = true;
        const pBucket = Math.round((order.patience / order.maxPatience) * 20);
        const key = `${order.id}:${order.status}:${pBucket}`;
        if (key !== vis.lastTicketKey) {
          vis.lastTicketKey = key;
          drawSeatTicket(vis.ticketCtx, vis.ticketTex, order);
        }
      } else {
        vis.ticketSprite.visible = false;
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
        this.scene.remove(vis.rig.root);
        this.customerVisuals.delete(id);
      }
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
      if (distPc <= 2.45) {
        prompt = {
          id: 'office-pc',
          keyLabel: 'E',
          actionLabel: 'Open Office PC',
          detail: 'Inventory, café staff & MBA office growth team',
        };
      }
    } else {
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
          prompt = {
            id: 'trash',
            keyLabel: 'E',
            actionLabel: this.store.heldItem !== 'none' ? 'Discard Held Item' : 'Trash Bin',
            detail:
              this.store.heldItem !== 'none'
                ? `Toss ${this.store.getHeldLabel()}`
                : 'Dispose burnt patties, fries, or waste here',
          };
        } else if (distAsm <= 1.5 && distAsm <= nearestDist) {
          const b = this.store.assemblyBoard;
          const hasBurger = b.hasWrapper && b.hasBun && b.hasPatty;
          const held = this.store.heldItem;
          const parts = [
            b.hasWrapper ? 'Wrap' : '',
            b.hasBun ? 'Bun' : '',
            b.hasPatty ? `Patty(${b.pattyQuality})` : '',
            b.hasFries ? 'Fries' : '',
            b.hasCoffee ? 'Coffee' : '',
          ].filter(Boolean);

          let actionLabel = 'Assembly Pass';
          if (held === 'wrapper' || held === 'bun' || held === 'cooked_patty' || held === 'fries_basket' || held === 'coffee_cup') {
            actionLabel = `Place ${this.store.getHeldLabel()}`;
          } else if (held === 'none' && (hasBurger || b.hasFries || b.hasCoffee)) {
            actionLabel = 'Pick Up Order Tray';
          } else if (held === 'none' && !b.hasWrapper) {
            actionLabel = 'Lay Wrapper';
          } else if (held === 'none' && !b.hasBun) {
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
        if (distCounter <= 2.55) {
          prompt = {
            id: 'counter',
            keyLabel: 'E',
            actionLabel: pending > 0 ? `Take Order (${pending})` : 'Order Counter',
            detail: pending > 0 ? 'Send guest order ticket to kitchen' : 'Waiting for seated guests',
          };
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
        if (distStorage <= 2.4) {
          prompt = {
            id: 'storage',
            keyLabel: 'E',
            actionLabel: 'Open Supply Console',
            detail: 'Order drinks, fries, patties, buns & machines',
          };
        }
      }

      // Serve occupied tables (#1..#7)
      if (!prompt) {
        for (const order of this.store.orders) {
          const spot = SEAT_SPOTS[order.seatId];
          if (!spot) continue;
          const d = Math.hypot(px - spot.tableX, pz - spot.tableZ);
          if (d <= 2.3) {
            prompt = {
              id: 'table-serve',
              keyLabel: 'E',
              actionLabel:
                this.store.heldItem !== 'none'
                  ? `Serve Seat #${order.seatNumber}`
                  : order.status === 'needs_order'
                    ? `Take Seat #${order.seatNumber} Order`
                    : `Seat #${order.seatNumber}`,
              detail: `${order.label} • Holding: ${this.store.getHeldLabel()}`,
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

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.rafId);
    window.removeEventListener('resize', this.handleResize);
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('pointermove', this.handlePointerMove);
    window.removeEventListener('pointerup', this.handlePointerUp);
    this.renderer.domElement.removeEventListener('pointerdown', this.handlePointerDown);
    this.renderer.domElement.removeEventListener('contextmenu', this.handleContextMenu);
    this.floatingText.destroy();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}
