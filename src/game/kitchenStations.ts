import * as THREE from 'three';
import { KITCHEN_SLOT_COORDS, ZONES } from './constants.ts';
import type { CollisionSystem } from './collision.ts';
import { createWoodSlatLabelTexture } from './signage.ts';
import type {
  AssemblyBoardState,
  CookingSlot,
  CookingSlotId,
  KitchenHoldingState,
} from './types.ts';

interface SlotVisual {
  id: CookingSlotId;
  station: 'fryer' | 'grill';
  basketGroup?: THREE.Group;
  friesMesh?: THREE.Mesh;
  pattyMesh?: THREE.Mesh;
  indicatorLed?: THREE.Mesh;
  badgeSprite: THREE.Sprite;
  badgeCanvas: HTMLCanvasElement;
  badgeCtx: CanvasRenderingContext2D;
  badgeTexture: THREE.CanvasTexture;
  lastBadgeKey: string;
  puffs: Array<{ mesh: THREE.Mesh; baseX: number; baseZ: number; phase: number }>;
  flipAnim: number;
  wasFlipped: boolean;
}

export interface KitchenStationsHandle {
  root: THREE.Group;
  syncSlots: (
    slots: CookingSlot[],
    holding: KitchenHoldingState,
    bunsCount: number,
    assemblyBoard: AssemblyBoardState,
  ) => void;
  updateAmbient: (dt: number, elapsed: number, slots: CookingSlot[]) => void;
}

function createBadgeCanvas(): {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  texture: THREE.CanvasTexture;
} {
  const canvas = document.createElement('canvas');
  canvas.width = 176;
  canvas.height = 176;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Could not create 2D context for kitchen progress badge.');
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return { canvas, ctx, texture };
}

function drawProgressBadge(
  ctx: CanvasRenderingContext2D,
  texture: THREE.CanvasTexture,
  slot: CookingSlot,
): void {
  const w = ctx.canvas.width;
  const h = ctx.canvas.height;
  const cx = w / 2;
  const cy = h / 2;
  const r = 64;

  ctx.clearRect(0, 0, w, h);

  ctx.fillStyle = 'rgba(20, 15, 12, 0.9)';
  ctx.beginPath();
  ctx.arc(cx, cy, r + 10, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = 'rgba(255, 245, 230, 0.16)';
  ctx.lineWidth = 13;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.stroke();

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  // Two-sided grill badge
  if (slot.station === 'grill') {
    const pct = Math.min(100, Math.round(slot.isFlipped ? slot.sideBCook : slot.sideACook));
    const progress = Math.max(0, Math.min(1, pct / 100));
    const ringColor =
      slot.quality === 'burnt'
        ? '#ef4444'
        : slot.quality === 'overcooked'
          ? '#f97316'
          : slot.quality === 'good'
            ? '#34d399'
            : '#fbbf24';

    ctx.strokeStyle = ringColor;
    ctx.lineWidth = 13;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(cx, cy, r, -Math.PI / 2, -Math.PI / 2 + progress * Math.PI * 2);
    ctx.stroke();

    if (slot.quality === 'burnt') {
      ctx.fillStyle = '#fecaca';
      ctx.font = '800 28px system-ui, sans-serif';
      ctx.fillText('BURNT', cx, cy - 10);
      ctx.fillStyle = '#fca5a5';
      ctx.font = '700 20px ui-monospace, monospace';
      ctx.fillText('TRASH', cx, cy + 24);
    } else if (!slot.isFlipped) {
      ctx.fillStyle = slot.sideACook >= 68 ? '#fde68a' : '#fff8ee';
      ctx.font = '800 28px system-ui, sans-serif';
      ctx.fillText(slot.sideACook >= 68 ? 'FLIP!' : `A ${pct}%`, cx, cy - 10);
      ctx.fillStyle = '#cbd5e1';
      ctx.font = '700 20px ui-monospace, monospace';
      ctx.fillText(slot.sideACook >= 25 ? '[E] FLIP' : 'SIDE A', cx, cy + 24);
    } else {
      ctx.fillStyle = slot.quality === 'good' ? '#d1fae5' : '#fff8ee';
      ctx.font = '800 26px system-ui, sans-serif';
      const label =
        slot.quality === 'good'
          ? 'GOOD'
          : slot.quality === 'overcooked'
            ? 'OVER'
            : `B ${pct}%`;
      ctx.fillText(label, cx, cy - 10);
      ctx.fillStyle = slot.quality === 'good' ? '#6ee7b7' : '#fde68a';
      ctx.font = '700 20px ui-monospace, monospace';
      ctx.fillText(slot.sideBCook >= 25 ? '[E] TAKE' : 'SIDE B', cx, cy + 24);
    }

    texture.needsUpdate = true;
    return;
  }

  // Twin fryer badge
  if (slot.state === 'cooking') {
    const progress = Math.max(0, Math.min(1, slot.elapsed / slot.duration));
    ctx.strokeStyle = '#fbbf24';
    ctx.lineWidth = 13;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(cx, cy, r, -Math.PI / 2, -Math.PI / 2 + progress * Math.PI * 2);
    ctx.stroke();

    const left = Math.max(1, Math.ceil(slot.duration - slot.elapsed));
    ctx.fillStyle = '#fff8ee';
    ctx.font = '800 46px ui-monospace, monospace';
    ctx.fillText(`${left}s`, cx, cy);
  } else if (slot.state === 'ready') {
    const burnRatio = Math.max(0, Math.min(1, slot.burnElapsed / slot.burnDuration));
    ctx.strokeStyle = burnRatio > 0.65 ? '#f59e0b' : '#34d399';
    ctx.lineWidth = 13;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = '#d1fae5';
    ctx.font = '800 28px system-ui, sans-serif';
    ctx.fillText('READY', cx, cy - 10);
    ctx.fillStyle = '#6ee7b7';
    ctx.font = '700 22px ui-monospace, monospace';
    ctx.fillText('[E]', cx, cy + 24);
  } else if (slot.state === 'burnt') {
    ctx.strokeStyle = '#ef4444';
    ctx.lineWidth = 13;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = '#fecaca';
    ctx.font = '800 27px system-ui, sans-serif';
    ctx.fillText('BURNT', cx, cy - 10);
    ctx.fillStyle = '#fca5a5';
    ctx.font = '700 20px ui-monospace, monospace';
    ctx.fillText('TRASH', cx, cy + 24);
  }

  texture.needsUpdate = true;
}

export function buildKitchenStations(
  collision: CollisionSystem,
  woodMat: THREE.Material,
  marbleMat: THREE.Material,
  darkMetalMat: THREE.Material,
  chromeMat: THREE.Material,
): KitchenStationsHandle {
  const root = new THREE.Group();

  const redHandleMat = new THREE.MeshStandardMaterial({ color: 0xc92a2a, roughness: 0.42 });
  const oilMat = new THREE.MeshStandardMaterial({
    color: 0xd98a1c,
    emissive: 0x6b3804,
    emissiveIntensity: 0.45,
    roughness: 0.16,
  });
  const griddleMat = new THREE.MeshStandardMaterial({
    color: 0x26292e,
    roughness: 0.55,
    metalness: 0.55,
  });
  const wireMat = new THREE.MeshStandardMaterial({
    color: 0xd1d5db,
    roughness: 0.35,
    metalness: 0.85,
  });
  const steamMat = new THREE.MeshBasicMaterial({
    color: 0xfff5e4,
    transparent: true,
    opacity: 0.46,
    depthWrite: false,
  });
  const smokeMat = new THREE.MeshBasicMaterial({
    color: 0x3b3532,
    transparent: true,
    opacity: 0.62,
    depthWrite: false,
  });
  const bunMat = new THREE.MeshStandardMaterial({ color: 0xd99b52, roughness: 0.85 });
  const wrapperMat = new THREE.MeshStandardMaterial({ color: 0xfef3c7, roughness: 0.88 });

  // Back wall label strip above the commercial line
  const kitchenSign = new THREE.Mesh(
    new THREE.PlaneGeometry(6.8, 0.54),
    new THREE.MeshBasicMaterial({ map: createWoodSlatLabelTexture('HOT KITCHEN  •  PREP / TRASH / FRY / GRILL / PASS') }),
  );
  kitchenSign.position.set(-0.7, 2.75, -8.88);
  root.add(kitchenSign);

  const lineLight = new THREE.PointLight(0xffe1b5, 12, 12, 1.5);
  lineLight.position.set(-0.8, 3.15, -7.25);
  root.add(lineLight);

  // ---- 0a. Prep Dispenser Rack (x: -5.55, z: -8.32) ----
  const prepRackBase = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.92, 0.92), woodMat);
  prepRackBase.position.set(-5.55, 0.46, -8.32);
  prepRackBase.castShadow = true;
  prepRackBase.receiveShadow = true;
  const prepRackTop = new THREE.Mesh(new THREE.BoxGeometry(1.22, 0.08, 1.0), marbleMat);
  prepRackTop.position.set(-5.55, 0.96, -8.32);
  // Display props: raw patties tray, bun pile, wrapper stack
  const rackPatty = new THREE.Mesh(
    new THREE.CylinderGeometry(0.16, 0.16, 0.08, 12),
    new THREE.MeshStandardMaterial({ color: 0xe88b84, roughness: 0.75 }),
  );
  rackPatty.position.set(-5.88, 1.04, -8.25);
  const rackBun = new THREE.Mesh(new THREE.SphereGeometry(0.14, 12, 8), bunMat);
  rackBun.scale.y = 0.65;
  rackBun.position.set(-5.55, 1.06, -8.25);
  const rackWrap = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.06, 0.24), wrapperMat);
  rackWrap.position.set(-5.2, 1.03, -8.25);
  const prepTag = new THREE.Mesh(
    new THREE.PlaneGeometry(1.06, 0.24),
    new THREE.MeshBasicMaterial({ map: createWoodSlatLabelTexture('PREP RACK') }),
  );
  prepTag.position.set(-5.55, 1.32, -8.78);
  root.add(prepRackBase, prepRackTop, rackPatty, rackBun, rackWrap, prepTag);
  collision.addBox('kitchen-prep-rack', -6.18, -4.92, -8.85, -7.78, 0, 1.5);

  // ---- 0b. Kitchen Trash Bin (x: -4.45, z: -8.3) ----
  const binGroup = new THREE.Group();
  const binBody = new THREE.Mesh(
    new THREE.BoxGeometry(0.68, 0.92, 0.68),
    new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.55, metalness: 0.45 }),
  );
  binBody.position.set(-4.45, 0.46, -8.28);
  binBody.castShadow = true;
  const binLid = new THREE.Mesh(
    new THREE.BoxGeometry(0.74, 0.1, 0.72),
    new THREE.MeshStandardMaterial({ color: 0x991b1b, roughness: 0.42 }),
  );
  binLid.position.set(-4.45, 0.96, -8.28);
  const binTag = new THREE.Mesh(
    new THREE.PlaneGeometry(0.62, 0.2),
    new THREE.MeshBasicMaterial({ map: createWoodSlatLabelTexture('TRASH') }),
  );
  binTag.position.set(-4.45, 1.28, -8.68);
  binGroup.add(binBody, binLid, binTag);
  root.add(binGroup);
  collision.addBox('kitchen-trash', -4.85, -4.05, -8.75, -7.85, 0, 1.25);

  // ---- 1. Twin Basket Fryer (x: -3.75 .. -1.85, z: -8.35) ----
  const fryerBody = new THREE.Mesh(new THREE.BoxGeometry(1.9, 1.0, 1.05), chromeMat);
  fryerBody.position.set(-2.8, 0.5, -8.32);
  fryerBody.castShadow = true;
  fryerBody.receiveShadow = true;
  root.add(fryerBody);

  const fryerBack = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.52, 0.16), darkMetalMat);
  fryerBack.position.set(-2.8, 1.24, -8.76);
  root.add(fryerBack);

  const fryerFrontPanel = new THREE.Mesh(new THREE.BoxGeometry(1.78, 0.24, 0.08), darkMetalMat);
  fryerFrontPanel.position.set(-2.8, 0.78, -7.78);
  root.add(fryerFrontPanel);

  const fryerTag = new THREE.Mesh(
    new THREE.PlaneGeometry(1.42, 0.28),
    new THREE.MeshBasicMaterial({ map: createWoodSlatLabelTexture('TWIN FRYER') }),
  );
  fryerTag.position.set(-2.8, 1.32, -8.66);
  root.add(fryerTag);

  collision.addBox('kitchen-fryer', -3.78, -1.82, -8.9, -7.75, 0, 1.6);

  // ---- 2. Flat-Top Grill (x: -1.35 .. +0.75, z: -8.32) ----
  const grillBody = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.94, 1.05), chromeMat);
  grillBody.position.set(-0.3, 0.47, -8.32);
  grillBody.castShadow = true;
  grillBody.receiveShadow = true;
  root.add(grillBody);

  const griddlePlate = new THREE.Mesh(new THREE.BoxGeometry(1.96, 0.08, 0.9), griddleMat);
  griddlePlate.position.set(-0.3, 0.98, -8.3);
  griddlePlate.receiveShadow = true;
  root.add(griddlePlate);

  const grillSplash = new THREE.Mesh(new THREE.BoxGeometry(2.06, 0.46, 0.14), darkMetalMat);
  grillSplash.position.set(-0.3, 1.24, -8.76);
  root.add(grillSplash);

  for (const kx of [-0.95, -0.52, -0.08, 0.35]) {
    const knob = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.07, 10), redHandleMat);
    knob.rotation.x = Math.PI / 2;
    knob.position.set(kx, 0.78, -7.77);
    root.add(knob);
  }

  const grillTag = new THREE.Mesh(
    new THREE.PlaneGeometry(1.48, 0.28),
    new THREE.MeshBasicMaterial({ map: createWoodSlatLabelTexture('FLAT-TOP GRILL') }),
  );
  grillTag.position.set(-0.3, 1.32, -8.66);
  root.add(grillTag);

  collision.addBox('kitchen-grill', -1.38, 0.78, -8.9, -7.75, 0, 1.6);

  // ---- 3. Assembly / Pass-Through Counter (x: +1.3 .. +3.5, z: -8.32) ----
  const asmBase = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.96, 1.05), woodMat);
  asmBase.position.set(2.4, 0.48, -8.32);
  asmBase.castShadow = true;
  asmBase.receiveShadow = true;
  const asmTop = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.1, 1.15), marbleMat);
  asmTop.position.set(2.4, 1.0, -8.32);
  asmTop.receiveShadow = true;
  root.add(asmBase, asmTop);

  const board = new THREE.Mesh(
    new THREE.BoxGeometry(1.06, 0.04, 0.68),
    new THREE.MeshStandardMaterial({ color: 0xb07c4a, roughness: 0.75 }),
  );
  board.position.set(2.4, 1.07, -8.25);
  root.add(board);

  // Bun & wrapper stacks on left end of assembly counter
  const bunStackGroup = new THREE.Group();
  bunStackGroup.position.set(1.56, 1.05, -8.3);
  for (let i = 0; i < 3; i += 1) {
    const bun = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.14, 0.08, 12), bunMat);
    bun.position.set(0, 0.04 + i * 0.085, 0);
    bunStackGroup.add(bun);
  }
  root.add(bunStackGroup);

  // Live staged Assembly Board props
  const stagedTray = new THREE.Mesh(
    new THREE.BoxGeometry(0.78, 0.03, 0.5),
    new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.5 }),
  );
  stagedTray.position.set(2.42, 1.1, -8.24);
  const stagedWrapper = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.02, 0.28), wrapperMat);
  stagedWrapper.position.set(2.26, 1.13, -8.24);
  const stagedBunBot = new THREE.Mesh(new THREE.CylinderGeometry(0.125, 0.125, 0.05, 12), bunMat);
  stagedBunBot.position.set(2.26, 1.16, -8.24);
  const stagedPattyMat = new THREE.MeshStandardMaterial({ color: 0x6b3a1d, roughness: 0.8 });
  const stagedPatty = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.05, 12), stagedPattyMat);
  stagedPatty.position.set(2.26, 1.21, -8.24);
  const stagedBunTop = new THREE.Mesh(new THREE.SphereGeometry(0.125, 12, 8), bunMat);
  stagedBunTop.scale.y = 0.55;
  stagedBunTop.position.set(2.26, 1.26, -8.24);
  const stagedFries = new THREE.Mesh(
    new THREE.BoxGeometry(0.2, 0.18, 0.18),
    new THREE.MeshStandardMaterial({ color: 0xfbbf24, roughness: 0.7 }),
  );
  stagedFries.position.set(2.58, 1.2, -8.32);
  const stagedCoffee = new THREE.Mesh(
    new THREE.CylinderGeometry(0.065, 0.05, 0.2, 10),
    new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.35 }),
  );
  stagedCoffee.position.set(2.62, 1.21, -8.1);
  root.add(
    stagedTray,
    stagedWrapper,
    stagedBunBot,
    stagedPatty,
    stagedBunTop,
    stagedFries,
    stagedCoffee,
  );

  // Assembly badge sprite
  const asmBadge = createBadgeCanvas();
  const asmSprite = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: asmBadge.texture, transparent: true, depthWrite: false }),
  );
  asmSprite.position.set(ZONES.assemblyStation.x, 2.08, -8.2);
  asmSprite.scale.set(0.84, 0.84, 1);
  asmSprite.visible = false;
  root.add(asmSprite);

  const asmTag = new THREE.Mesh(
    new THREE.PlaneGeometry(1.75, 0.28),
    new THREE.MeshBasicMaterial({ map: createWoodSlatLabelTexture('ASSEMBLY PASS') }),
  );
  asmTag.position.set(2.4, 1.32, -8.8);
  root.add(asmTag);

  collision.addBox('kitchen-assembly', 1.25, 3.55, -8.9, -7.75, 0, 1.6);

  // ---- Per-slot visuals & world-space progress badges ----
  const slotVisuals = new Map<CookingSlotId, SlotVisual>();
  const slotIds: CookingSlotId[] = ['fryer-1', 'fryer-2', 'grill-1', 'grill-2'];

  for (const id of slotIds) {
    const coord = KITCHEN_SLOT_COORDS[id];
    const station = id.startsWith('fryer') ? 'fryer' : 'grill';
    const badge = createBadgeCanvas();
    const sprite = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: badge.texture, transparent: true, depthWrite: false }),
    );
    sprite.position.set(coord.x, 2.08, coord.z);
    sprite.scale.set(0.8, 0.8, 1);
    sprite.visible = false;
    root.add(sprite);

    const puffs: SlotVisual['puffs'] = [];
    for (let i = 0; i < 2; i += 1) {
      const puff = new THREE.Mesh(new THREE.SphereGeometry(0.085, 8, 6), steamMat);
      puff.visible = false;
      puff.position.set(coord.x, 1.35, coord.z);
      root.add(puff);
      puffs.push({
        mesh: puff,
        baseX: coord.x + (i === 0 ? -0.1 : 0.1),
        baseZ: coord.z,
        phase: i * Math.PI + coord.x * 0.5,
      });
    }

    if (station === 'fryer') {
      const vat = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.06, 0.62), oilMat);
      vat.position.set(coord.x, 1.0, coord.z);
      root.add(vat);

      const led = new THREE.Mesh(
        new THREE.SphereGeometry(0.045, 8, 6),
        new THREE.MeshBasicMaterial({ color: 0x64748b }),
      );
      led.position.set(coord.x, 0.79, -7.73);
      root.add(led);

      const basketGroup = new THREE.Group();
      basketGroup.position.set(coord.x, 1.18, coord.z);
      const cage = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.24, 0.48), wireMat);
      cage.position.y = -0.02;
      const handleShaft = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.05, 0.42), wireMat);
      handleShaft.position.set(0, 0.12, 0.34);
      const redGrip = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.08, 0.24), redHandleMat);
      redGrip.position.set(0, 0.14, 0.52);

      const friesMesh = new THREE.Mesh(
        new THREE.BoxGeometry(0.46, 0.16, 0.38),
        new THREE.MeshStandardMaterial({ color: 0xf4df8c, roughness: 0.75 }),
      );
      friesMesh.position.y = 0.02;
      friesMesh.visible = false;

      basketGroup.add(cage, handleShaft, redGrip, friesMesh);
      root.add(basketGroup);

      slotVisuals.set(id, {
        id,
        station,
        basketGroup,
        friesMesh,
        indicatorLed: led,
        badgeSprite: sprite,
        badgeCanvas: badge.canvas,
        badgeCtx: badge.ctx,
        badgeTexture: badge.texture,
        lastBadgeKey: '',
        puffs,
        flipAnim: 0,
        wasFlipped: false,
      });
    } else {
      const pattyMesh = new THREE.Mesh(
        new THREE.CylinderGeometry(0.24, 0.24, 0.08, 16),
        new THREE.MeshStandardMaterial({ color: 0xe88b84, roughness: 0.72 }),
      );
      pattyMesh.position.set(coord.x, 1.06, coord.z);
      pattyMesh.visible = false;
      pattyMesh.castShadow = true;
      root.add(pattyMesh);

      slotVisuals.set(id, {
        id,
        station,
        pattyMesh,
        badgeSprite: sprite,
        badgeCanvas: badge.canvas,
        badgeCtx: badge.ctx,
        badgeTexture: badge.texture,
        lastBadgeKey: '',
        puffs,
        flipAnim: 0,
        wasFlipped: false,
      });
    }
  }

  let lastAsmKey = '';

  return {
    root,
    syncSlots: (
      slots: CookingSlot[],
      _holding: KitchenHoldingState,
      bunsCount: number,
      board: AssemblyBoardState,
    ) => {
      bunStackGroup.visible = bunsCount > 0;

      // Sync staged assembly board props
      const anyStaged =
        board.hasWrapper || board.hasBun || board.hasPatty || board.hasFries || board.hasCoffee;
      stagedTray.visible = anyStaged;
      stagedWrapper.visible = board.hasWrapper;
      stagedBunBot.visible = board.hasBun;
      stagedPatty.visible = board.hasPatty;
      stagedBunTop.visible = board.hasBun && board.hasPatty;
      stagedFries.visible = board.hasFries;
      stagedCoffee.visible = board.hasCoffee;

      stagedPattyMat.color.setHex(
        board.pattyQuality === 'burnt'
          ? 0x1f1916
          : board.pattyQuality === 'overcooked'
            ? 0x3b2316
            : board.pattyQuality === 'undercooked'
              ? 0xb86f5c
              : 0x6d3b1d,
      );

      const hasBurger = board.hasWrapper && board.hasBun && board.hasPatty;
      const asmReady = hasBurger || board.hasFries || board.hasCoffee;
      const asmKey = `${asmReady ? 1 : 0}:${hasBurger ? 1 : 0}:${board.hasFries ? 1 : 0}:${board.hasCoffee ? 1 : 0}`;
      asmSprite.visible = asmReady;
      if (asmReady && asmKey !== lastAsmKey) {
        lastAsmKey = asmKey;
        const ctx = asmBadge.ctx;
        ctx.clearRect(0, 0, 176, 176);
        ctx.fillStyle = 'rgba(20, 15, 12, 0.9)';
        ctx.beginPath();
        ctx.arc(88, 88, 74, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#34d399';
        ctx.lineWidth = 12;
        ctx.beginPath();
        ctx.arc(88, 88, 62, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = '#d1fae5';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.font = '800 24px system-ui, sans-serif';
        ctx.fillText(hasBurger && board.hasFries ? 'COMBO' : hasBurger ? 'TRAY' : 'READY', 88, 76);
        ctx.fillStyle = '#6ee7b7';
        ctx.font = '700 20px ui-monospace, monospace';
        ctx.fillText('[E] TAKE', 88, 108);
        asmBadge.texture.needsUpdate = true;
      }

      for (const slot of slots) {
        const vis = slotVisuals.get(slot.id);
        if (!vis) continue;

        vis.badgeSprite.visible = slot.state !== 'idle';
        if (slot.state !== 'idle') {
          const key =
            slot.station === 'grill'
              ? `g:${slot.state}:${slot.quality}:${slot.isFlipped ? 1 : 0}:${Math.round(slot.isFlipped ? slot.sideBCook / 5 : slot.sideACook / 5)}`
              : `f:${slot.state}:${Math.ceil(slot.duration - slot.elapsed)}:${slot.burnElapsed / slot.burnDuration > 0.65 ? 1 : 0}`;
          if (key !== vis.lastBadgeKey) {
            vis.lastBadgeKey = key;
            drawProgressBadge(vis.badgeCtx, vis.badgeTexture, slot);
          }
        } else {
          vis.lastBadgeKey = '';
        }

        if (vis.station === 'fryer' && vis.basketGroup && vis.friesMesh) {
          vis.friesMesh.visible = slot.state !== 'idle';
          const mat = vis.friesMesh.material;
          if (mat instanceof THREE.MeshStandardMaterial) {
            if (slot.state === 'burnt') mat.color.setHex(0x261d19);
            else if (slot.state === 'ready') mat.color.setHex(0xfbbf24);
            else mat.color.setHex(0xf3df9a);
          }

          if (vis.indicatorLed && vis.indicatorLed.material instanceof THREE.MeshBasicMaterial) {
            const ledHex =
              slot.state === 'burnt'
                ? 0xef4444
                : slot.state === 'ready'
                  ? 0x34d399
                  : slot.state === 'cooking'
                    ? 0xf59e0b
                    : 0x64748b;
            vis.indicatorLed.material.color.setHex(ledHex);
          }
        }

        if (vis.station === 'grill' && vis.pattyMesh) {
          vis.pattyMesh.visible = slot.state !== 'idle';
          if (slot.isFlipped && !vis.wasFlipped) {
            vis.flipAnim = 0.36;
          }
          vis.wasFlipped = slot.isFlipped;

          const mat = vis.pattyMesh.material;
          if (mat instanceof THREE.MeshStandardMaterial) {
            if (slot.quality === 'burnt') {
              mat.color.setHex(0x1f1916);
            } else if (slot.quality === 'overcooked') {
              mat.color.setHex(0x3b2316);
            } else if (slot.quality === 'good') {
              mat.color.setHex(0x6d3b1d);
            } else {
              const t = Math.min(1, (slot.sideACook + slot.sideBCook) / 140);
              const rawColor = new THREE.Color(0xe88b84);
              const cookedColor = new THREE.Color(0x7c4523);
              mat.color.copy(rawColor).lerp(cookedColor, t);
            }
          }
        }
      }
    },
    updateAmbient: (dt: number, elapsed: number, slots: CookingSlot[]) => {
      for (const slot of slots) {
        const vis = slotVisuals.get(slot.id);
        if (!vis) continue;

        if (vis.station === 'fryer' && vis.basketGroup) {
          const targetY = slot.state === 'cooking' ? 0.94 : 1.18;
          vis.basketGroup.position.y += (targetY - vis.basketGroup.position.y) * Math.min(1, dt * 8);
        }

        if (vis.station === 'grill' && vis.pattyMesh) {
          const coord = KITCHEN_SLOT_COORDS[slot.id];
          if (vis.flipAnim > 0) {
            vis.flipAnim = Math.max(0, vis.flipAnim - dt);
            const p = 1 - vis.flipAnim / 0.36;
            vis.pattyMesh.position.y = 1.06 + Math.sin(p * Math.PI) * 0.36;
            vis.pattyMesh.rotation.z = p * Math.PI;
          } else {
            vis.pattyMesh.position.set(coord.x, 1.06, coord.z);
            vis.pattyMesh.rotation.z = 0;
          }
        }

        if (vis.badgeSprite.visible && slot.state === 'ready') {
          const s = 0.8 + Math.sin(elapsed * 5.2) * 0.05;
          vis.badgeSprite.scale.set(s, s, 1);
        } else if (vis.badgeSprite.visible) {
          vis.badgeSprite.scale.set(0.8, 0.8, 1);
        }

        const active = slot.state === 'cooking' || slot.state === 'ready' || slot.state === 'burnt';
        for (const puff of vis.puffs) {
          puff.mesh.visible = active;
          if (!active) continue;
          puff.mesh.material = slot.state === 'burnt' ? smokeMat : steamMat;
          puff.phase += dt * (slot.state === 'cooking' ? 2.8 : 1.7);
          const cycle = (puff.phase % Math.PI) / Math.PI;
          puff.mesh.position.set(
            puff.baseX + Math.sin(puff.phase * 2.1) * 0.06,
            1.2 + cycle * 0.65,
            puff.baseZ,
          );
          const s = 0.65 + cycle * 1.15;
          puff.mesh.scale.set(s, s, s);
        }
      }
    },
  };
}
