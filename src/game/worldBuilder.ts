import * as THREE from 'three';
import {
  ESPRESSO_MACHINE_SLOTS,
  OFFICE_DESK_SPOTS,
  SEAT_SPOTS,
  WORLD,
  ZONES,
} from './constants.ts';
import type { CollisionSystem } from './collision.ts';
import { buildKitchenStations } from './kitchenStations.ts';
import {
  createMenuBoardTexture,
  createOfficeFloorTexture,
  createPcScreenTexture,
  createStorefrontSignTexture,
  createWoodFloorTexture,
  createWoodSlatLabelTexture,
} from './signage.ts';
import type {
  AssemblyBoardState,
  CookingSlot,
  InventoryState,
  KitchenHoldingState,
} from './types.ts';

export interface CafeWorldHandle {
  root: THREE.Group;
  updateCafeName: (cafeName: string) => void;
  syncInventory: (inventory: InventoryState, isBrewing: boolean) => void;
  syncKitchen: (
    slots: CookingSlot[],
    holding: KitchenHoldingState,
    bunsCount: number,
    assemblyBoard: AssemblyBoardState,
  ) => void;
  syncSeats: (dirtyIds: Set<number>, drinkingIds: Set<number>) => void;
  syncOfficeDesks: (unlockedDesks: number) => void;
  updateAmbient: (dt: number, elapsed: number, pcNearby: boolean, slots: CookingSlot[]) => void;
}

interface SteamPuff {
  mesh: THREE.Mesh;
  baseX: number;
  baseZ: number;
  phase: number;
  slotIndex: number;
}

export function buildCafeWorld(
  initialCafeName: string,
  collision: CollisionSystem,
): CafeWorldHandle {
  const root = new THREE.Group();
  collision.clear();

  // Shared PBR materials
  const woodFloorTex = createWoodFloorTexture();
  const officeFloorTex = createOfficeFloorTexture();

  const floor1Mat = new THREE.MeshStandardMaterial({ map: woodFloorTex, roughness: 0.72, metalness: 0.04 });
  const floor2Mat = new THREE.MeshStandardMaterial({ map: officeFloorTex, roughness: 0.85, metalness: 0.05 });
  const plasterMat = new THREE.MeshStandardMaterial({ color: 0xf1e8dc, roughness: 0.88 });
  const accentWallMat = new THREE.MeshStandardMaterial({ color: 0x2f241d, roughness: 0.82 });
  const slatWoodMat = new THREE.MeshStandardMaterial({ color: 0x8f5b34, roughness: 0.62 });
  const darkWoodMat = new THREE.MeshStandardMaterial({ color: 0x4b2e1b, roughness: 0.56 });
  const marbleMat = new THREE.MeshStandardMaterial({ color: 0xf8f6f2, roughness: 0.28, metalness: 0.08 });
  const darkMetalMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.42, metalness: 0.65 });
  const chromeMat = new THREE.MeshStandardMaterial({ color: 0xdbe4ee, roughness: 0.22, metalness: 0.85 });
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0xdbeafe,
    transparent: true,
    opacity: 0.26,
    roughness: 0.08,
    metalness: 0.1,
    side: THREE.DoubleSide,
  });
  const warmFabricMat = new THREE.MeshStandardMaterial({ color: 0xb45309, roughness: 0.9 });
  const sageFabricMat = new THREE.MeshStandardMaterial({ color: 0x3f6f5e, roughness: 0.9 });
  const cushionCreamMat = new THREE.MeshStandardMaterial({ color: 0xe7dfd3, roughness: 0.88 });
  const leafMat = new THREE.MeshStandardMaterial({ color: 0x2f7d4d, roughness: 0.72 });
  const potMat = new THREE.MeshStandardMaterial({ color: 0xc26e45, roughness: 0.82 });
  const lampGlowMat = new THREE.MeshStandardMaterial({
    color: 0xfff0cc,
    emissive: 0xffb85c,
    emissiveIntensity: 1.5,
    roughness: 0.3,
  });

  // ---- Exterior ground & sidewalk ----
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(90, 90),
    new THREE.MeshStandardMaterial({ color: 0x374151, roughness: 0.96 }),
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.06;
  ground.receiveShadow = true;
  root.add(ground);

  const sidewalk = new THREE.Mesh(
    new THREE.BoxGeometry(28, 0.12, 5.5),
    new THREE.MeshStandardMaterial({ color: 0xc7c2b9, roughness: 0.92 }),
  );
  sidewalk.position.set(0, -0.05, 11.75);
  sidewalk.receiveShadow = true;
  root.add(sidewalk);

  // Subtle decorative street planters outside glass facade
  for (const px of [-5.8, -3.1, 3.1, 5.8]) {
    root.add(createPlanter(px, 0, 10.2, slatWoodMat, leafMat));
  }

  // ---- Floor 1 slab ----
  const floor1 = new THREE.Mesh(new THREE.BoxGeometry(20, 0.2, 18), floor1Mat);
  floor1.position.set(0, -0.1, 0);
  floor1.receiveShadow = true;
  root.add(floor1);

  // ---- Exterior Walls ----
  const H = WORLD.wallHeight;
  const T = WORLD.wallThickness;

  // Back wall (-Z)
  const backWall = new THREE.Mesh(new THREE.BoxGeometry(20 + T * 2, H, T), plasterMat);
  backWall.position.set(0, H / 2, WORLD.minZ - T / 2);
  backWall.receiveShadow = true;
  backWall.castShadow = true;
  root.add(backWall);
  collision.addBox('wall-back', -10.5, 10.5, -9.5, WORLD.minZ + 0.08, 0, H);

  // Vertical decorative wood slats along back wall (Floor 1 accent)
  for (let sx = -5.6; sx <= 4.0; sx += 0.42) {
    const slat = new THREE.Mesh(new THREE.BoxGeometry(0.14, 3.9, 0.1), slatWoodMat);
    slat.position.set(sx, 1.95, WORLD.minZ + 0.06);
    root.add(slat);
  }

  // West wall (-X)
  const westWall = new THREE.Mesh(new THREE.BoxGeometry(T, H, 18), plasterMat);
  westWall.position.set(WORLD.minX - T / 2, H / 2, 0);
  westWall.receiveShadow = true;
  westWall.castShadow = true;
  root.add(westWall);
  collision.addBox('wall-west', -10.5, WORLD.minX + 0.08, -9.5, 9.5, 0, H);

  // East wall (+X) lower solid rear + upper window band
  const eastLower = new THREE.Mesh(new THREE.BoxGeometry(T, H, 18), plasterMat);
  eastLower.position.set(WORLD.maxX + T / 2, H / 2, 0);
  eastLower.receiveShadow = true;
  eastLower.castShadow = true;
  root.add(eastLower);
  collision.addBox('wall-east', WORLD.maxX - 0.08, 10.5, -9.5, 9.5, 0, H);

  // Decorative wood slats on east interior wall (Floor 1)
  for (let sz = -1.2; sz <= 8.2; sz += 0.55) {
    const slat = new THREE.Mesh(new THREE.BoxGeometry(0.08, 3.9, 0.14), slatWoodMat);
    slat.position.set(WORLD.maxX - 0.06, 1.95, sz);
    root.add(slat);
  }

  // Front glass-and-slat facade (+Z = 9)
  const frontLeftGlass = new THREE.Mesh(new THREE.BoxGeometry(7.9, 3.9, 0.12), glassMat);
  frontLeftGlass.position.set(-6.05, 1.95, WORLD.doorZ);
  root.add(frontLeftGlass);

  const frontRightGlass = new THREE.Mesh(new THREE.BoxGeometry(7.9, 3.9, 0.12), glassMat);
  frontRightGlass.position.set(6.05, 1.95, WORLD.doorZ);
  root.add(frontRightGlass);

  // Upper facade wood-slat fascia (y: 4.1..8.1) with wide clerestory window
  const frontUpperGlass = new THREE.Mesh(new THREE.BoxGeometry(19.6, 2.2, 0.12), glassMat);
  frontUpperGlass.position.set(0, 6.2, WORLD.doorZ);
  root.add(frontUpperGlass);

  const frontBeam = new THREE.Mesh(new THREE.BoxGeometry(20.6, 1.1, 0.55), darkWoodMat);
  frontBeam.position.set(0, 4.45, WORLD.doorZ + 0.15);
  frontBeam.castShadow = true;
  root.add(frontBeam);

  const roofParapet = new THREE.Mesh(new THREE.BoxGeometry(20.8, 0.75, 0.6), darkWoodMat);
  roofParapet.position.set(0, H - 0.25, WORLD.doorZ + 0.1);
  roofParapet.castShadow = true;
  root.add(roofParapet);

  // Vertical mullions & signature wood slats framing entrance
  const mullionXs = [-9.9, -7.2, -4.6, -2.1, 2.1, 4.6, 7.2, 9.9];
  for (const mx of mullionXs) {
    const mullion = new THREE.Mesh(new THREE.BoxGeometry(0.18, H, 0.24), darkMetalMat);
    mullion.position.set(mx, H / 2, WORLD.doorZ);
    mullion.castShadow = true;
    root.add(mullion);
  }
  for (const sx of [-9.5, -9.15, -8.8, -8.45, 8.45, 8.8, 9.15, 9.5]) {
    const slat = new THREE.Mesh(new THREE.BoxGeometry(0.16, 4.0, 0.26), slatWoodMat);
    slat.position.set(sx, 2.0, WORLD.doorZ + 0.12);
    slat.castShadow = true;
    root.add(slat);
  }

  // Front facade colliders leaving doorway open (-2.1..2.1)
  collision.addBox('wall-front-left', -10.5, WORLD.doorMinX, WORLD.doorZ - 0.25, WORLD.doorZ + 0.25, 0, H);
  collision.addBox('wall-front-right', WORLD.doorMaxX, 10.5, WORLD.doorZ - 0.25, WORLD.doorZ + 0.25, 0, H);

  // Storefront wooden awning
  const awning = new THREE.Mesh(new THREE.BoxGeometry(20.6, 0.22, 2.2), darkWoodMat);
  awning.position.set(0, 3.95, WORLD.doorZ + 1.05);
  awning.castShadow = true;
  awning.receiveShadow = true;
  root.add(awning);

  // ---- Dynamic Storefront Sign & Interior Menu Sign ----
  const storefrontSignMat = new THREE.MeshStandardMaterial({
    map: createStorefrontSignTexture(initialCafeName),
    emissive: 0x3b230f,
    emissiveIntensity: 0.45,
    roughness: 0.4,
  });
  const storefrontSign = new THREE.Mesh(new THREE.BoxGeometry(8.8, 2.05, 0.22), storefrontSignMat);
  storefrontSign.position.set(0, 5.2, WORLD.doorZ + 0.52);
  storefrontSign.castShadow = true;
  root.add(storefrontSign);

  const menuBoardMat = new THREE.MeshStandardMaterial({
    map: createMenuBoardTexture(initialCafeName),
    emissive: 0x20150d,
    emissiveIntensity: 0.35,
    roughness: 0.5,
  });
  const menuBoard = new THREE.Mesh(new THREE.BoxGeometry(4.4, 1.9, 0.12), menuBoardMat);
  menuBoard.position.set(-1.0, 3.05, -0.58);
  root.add(menuBoard);

  // Rear storage directional sign
  const storageSign = new THREE.Mesh(
    new THREE.BoxGeometry(2.4, 0.56, 0.08),
    new THREE.MeshStandardMaterial({ map: createWoodSlatLabelTexture('STORAGE / RESTOCK'), roughness: 0.5 }),
  );
  storageSign.position.set(7.0, 2.85, -2.05);
  root.add(storageSign);

  // Subtle stair label
  const stairSign = new THREE.Mesh(
    new THREE.BoxGeometry(2.3, 0.52, 0.08),
    new THREE.MeshStandardMaterial({ map: createWoodSlatLabelTexture('↑ MANAGER OFFICE'), roughness: 0.5 }),
  );
  stairSign.position.set(-8.1, 3.15, 2.55);
  root.add(stairSign);

  // ---- Rear Roof (partial architectural cap so overview camera still sees cleanly) ----
  const roofTrimBack = new THREE.Mesh(new THREE.BoxGeometry(20.6, 0.28, 1.8), accentWallMat);
  roofTrimBack.position.set(0, H, WORLD.minZ + 0.55);
  root.add(roofTrimBack);

  // ---- Warm pendant lamps hanging over Floor 1 café seating ----
  const pendantPositions: Array<[number, number]> = [
    [-5.2, 5.75],
    [2.9, 5.75],
    [-1.0, -1.6],
    [6.4, 4.3],
  ];
  for (const [lx, lz] of pendantPositions) {
    const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 1.6, 8), darkMetalMat);
    cord.position.set(lx, 4.35, lz);
    const shade = new THREE.Mesh(new THREE.ConeGeometry(0.32, 0.28, 14, 1, true), darkMetalMat);
    shade.position.set(lx, 3.55, lz);
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 8), lampGlowMat);
    bulb.position.set(lx, 3.43, lz);
    root.add(cord, shade, bulb);
  }

  // ---- Floor 1: Front Counter / Order Station ----
  const counterGroup = new THREE.Group();
  const counterBase = new THREE.Mesh(new THREE.BoxGeometry(6.4, 1.0, 1.1), slatWoodMat);
  counterBase.position.set(-1.0, 0.5, -1.65);
  counterBase.castShadow = true;
  counterBase.receiveShadow = true;
  counterGroup.add(counterBase);

  const counterTop = new THREE.Mesh(new THREE.BoxGeometry(6.65, 0.12, 1.32), marbleMat);
  counterTop.position.set(-1.0, 1.06, -1.65);
  counterTop.castShadow = true;
  counterTop.receiveShadow = true;
  counterGroup.add(counterTop);

  // POS Register
  const posStand = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.28, 0.14), darkMetalMat);
  posStand.position.set(-1.0, 1.25, -1.65);
  const posScreen = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.32, 0.05), darkMetalMat);
  posScreen.position.set(-1.0, 1.42, -1.62);
  posScreen.rotation.x = -0.22;
  const posGlow = new THREE.Mesh(
    new THREE.PlaneGeometry(0.38, 0.24),
    new THREE.MeshBasicMaterial({ color: 0x38bdf8 }),
  );
  posGlow.position.set(-1.0, 1.42, -1.59);
  posGlow.rotation.x = -0.22;
  counterGroup.add(posStand, posScreen, posGlow);

  // Pastry display case
  const pastryGlass = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.56, 0.72), glassMat);
  pastryGlass.position.set(1.05, 1.4, -1.6);
  const pastryColors = [0xd97706, 0xfbbf24, 0x92400e, 0xfde68a];
  for (let i = 0; i < 4; i += 1) {
    const pastry = new THREE.Mesh(
      new THREE.CylinderGeometry(0.11, 0.13, 0.09, 10),
      new THREE.MeshStandardMaterial({ color: pastryColors[i] ?? 0xd97706, roughness: 0.8 }),
    );
    pastry.position.set(0.58 + i * 0.31, 1.18, -1.6);
    counterGroup.add(pastry);
  }
  counterGroup.add(pastryGlass);

  // Stacked cups on counter
  for (let i = 0; i < 3; i += 1) {
    const cup = new THREE.Mesh(
      new THREE.CylinderGeometry(0.06, 0.045, 0.18, 10),
      new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.4 }),
    );
    cup.position.set(-2.9 + i * 0.18, 1.21, -1.5);
    counterGroup.add(cup);
  }

  root.add(counterGroup);
  collision.addBox('counter-front', -4.25, 2.25, -2.25, -1.02, 0, 1.6);

  // ---- Floor 1: Back Kitchen / Espresso Prep Counter ----
  const prepBase = new THREE.Mesh(new THREE.BoxGeometry(6.8, 0.94, 1.05), darkWoodMat);
  prepBase.position.set(-0.8, 0.47, -5.5);
  prepBase.castShadow = true;
  prepBase.receiveShadow = true;
  const prepTop = new THREE.Mesh(new THREE.BoxGeometry(7.0, 0.1, 1.2), marbleMat);
  prepTop.position.set(-0.8, 0.99, -5.5);
  prepTop.receiveShadow = true;
  root.add(prepBase, prepTop);
  collision.addBox('counter-prep', -4.3, 2.7, -6.1, -4.9, 0, 1.5);

  // 4 placeable Espresso Machine slots
  const machineGroups: THREE.Group[] = [];
  const steamPuffs: SteamPuff[] = [];
  const steamMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.45,
    depthWrite: false,
  });

  ESPRESSO_MACHINE_SLOTS.forEach((slot, idx) => {
    const machine = createEspressoMachine(chromeMat, darkMetalMat);
    machine.position.set(slot.x, 1.04, slot.z);
    machine.visible = idx === 0;
    root.add(machine);
    machineGroups.push(machine);

    for (let p = 0; p < 2; p += 1) {
      const puff = new THREE.Mesh(new THREE.SphereGeometry(0.08, 8, 6), steamMat);
      puff.visible = false;
      puff.position.set(slot.x, 1.72, slot.z + 0.18);
      root.add(puff);
      steamPuffs.push({
        mesh: puff,
        baseX: slot.x + (p === 0 ? -0.14 : 0.14),
        baseZ: slot.z + 0.16,
        phase: p * Math.PI + idx * 0.7,
        slotIndex: idx,
      });
    }
  });

  // ---- Floor 1: Hot Kitchen Line (Twin Fryer, Flat-Top Grill, Assembly Pass) ----
  const kitchen = buildKitchenStations(collision, darkWoodMat, marbleMat, darkMetalMat, chromeMat);
  root.add(kitchen.root);

  // ---- Floor 1: Storage / Restock Area ----
  // Slatted room divider wall with wide doorway
  const dividerMesh = new THREE.Mesh(new THREE.BoxGeometry(0.22, 3.85, 4.6), darkWoodMat);
  dividerMesh.position.set(4.4, 1.92, -6.6);
  dividerMesh.castShadow = true;
  root.add(dividerMesh);
  collision.addBox('storage-divider', 4.2, 4.6, -8.95, -4.3, 0, 3.9);

  // Steel shelf rack along back storage wall
  const shelf = new THREE.Mesh(new THREE.BoxGeometry(4.4, 2.35, 0.72), darkMetalMat);
  shelf.position.set(7.1, 1.18, -8.25);
  shelf.castShadow = true;
  root.add(shelf);
  collision.addBox('storage-shelf', 4.85, 9.4, -8.75, -7.8, 0, 2.6);

  // Visual stock crate groups (scale vertically with inventory)
  const stockMeshes = {
    cups: createStockCrate(5.6, -8.1, 0xf8fafc, 'CUPS'),
    coffeePowder: createStockCrate(6.6, -8.1, 0x6b3e26, 'BEANS'),
    milk: createStockCrate(7.6, -8.1, 0x60a5fa, 'MILK'),
    sugar: createStockCrate(8.6, -8.1, 0xfbbf24, 'SUGAR'),
  };
  root.add(
    stockMeshes.cups.group,
    stockMeshes.coffeePowder.group,
    stockMeshes.milk.group,
    stockMeshes.sugar.group,
  );

  // Floor restock pallet marker
  const pallet = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.14, 1.2), slatWoodMat);
  pallet.position.set(7.0, 0.07, -5.0);
  pallet.receiveShadow = true;
  root.add(pallet);

  // ---- Floor 1: 7 Distinct Customer Seating Spots ----
  const dirtyIndicators = new Map<number, THREE.Group>();
  const servedCupIndicators = new Map<number, THREE.Mesh>();

  for (const spot of SEAT_SPOTS) {
    const { tableGroup, chairCollider, tableCollider } = createSeatingFurniture(
      spot,
      darkWoodMat,
      slatWoodMat,
      darkMetalMat,
      warmFabricMat,
      sageFabricMat,
      cushionCreamMat,
    );
    root.add(tableGroup);

    collision.addBox(
      `table-${spot.id}`,
      tableCollider.minX,
      tableCollider.maxX,
      tableCollider.minZ,
      tableCollider.maxZ,
      0,
      1.1,
    );
    if (chairCollider) {
      // Keep tiny chair collider off the player seat path for smooth navigation
    }

    // Dirty mug + napkin cluster (shown after guest leaves)
    const dirty = new THREE.Group();
    const mug = new THREE.Mesh(
      new THREE.CylinderGeometry(0.06, 0.05, 0.13, 10),
      new THREE.MeshStandardMaterial({ color: 0x92400e, roughness: 0.6 }),
    );
    mug.position.set(spot.tableX - 0.12, spot.tableY + 0.07, spot.tableZ + 0.08);
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.24, 0.34, 16),
      new THREE.MeshBasicMaterial({ color: 0xf59e0b, side: THREE.DoubleSide }),
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(spot.tableX, spot.tableY + 0.015, spot.tableZ);
    dirty.add(mug, ring);
    dirty.visible = false;
    root.add(dirty);
    dirtyIndicators.set(spot.id, dirty);

    // Fresh coffee cup shown while guest drinks
    const freshCup = new THREE.Mesh(
      new THREE.CylinderGeometry(0.065, 0.05, 0.16, 10),
      new THREE.MeshStandardMaterial({ color: 0xfef3c7, roughness: 0.3 }),
    );
    freshCup.position.set(spot.tableX, spot.tableY + 0.08, spot.tableZ);
    freshCup.visible = false;
    root.add(freshCup);
    servedCupIndicators.set(spot.id, freshCup);
  }

  // Decorative indoor plants on Floor 1
  root.add(createTallPlant(-9.1, 0, 7.6, potMat, leafMat));
  root.add(createTallPlant(9.0, 0, 7.6, potMat, leafMat));
  root.add(createTallPlant(4.0, 0, 7.8, potMat, leafMat));

  // ---- Staircase (West side: z=2.5 at y=0 up to z=-4.3 at y=4.2) ----
  const stairGroup = new THREE.Group();
  const steps = 16;
  const stairCenterX = (WORLD.stairMinX + WORLD.stairMaxX) / 2;
  const stairW = WORLD.stairMaxX - WORLD.stairMinX;
  const stairRun = WORLD.stairStartZ - WORLD.stairEndZ;
  const stepRun = stairRun / steps;
  const stepRise = WORLD.floor2Y / steps;

  for (let i = 0; i < steps; i += 1) {
    const tread = new THREE.Mesh(new THREE.BoxGeometry(stairW, stepRise, stepRun + 0.06), slatWoodMat);
    tread.position.set(
      stairCenterX,
      i * stepRise + stepRise / 2,
      WORLD.stairStartZ - i * stepRun - stepRun / 2,
    );
    tread.castShadow = true;
    tread.receiveShadow = true;
    stairGroup.add(tread);
  }

  // Handrail along east edge of stairs
  const railLength = Math.hypot(stairRun, WORLD.floor2Y);
  const railAngle = Math.atan2(WORLD.floor2Y, stairRun);
  const rail = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, railLength), darkMetalMat);
  rail.position.set(WORLD.stairMaxX + 0.08, WORLD.floor2Y / 2 + 0.95, (WORLD.stairStartZ + WORLD.stairEndZ) / 2);
  rail.rotation.x = railAngle;
  stairGroup.add(rail);

  const railGlass = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.95, railLength), glassMat);
  railGlass.position.set(WORLD.stairMaxX + 0.08, WORLD.floor2Y / 2 + 0.45, (WORLD.stairStartZ + WORLD.stairEndZ) / 2);
  railGlass.rotation.x = railAngle;
  stairGroup.add(railGlass);
  root.add(stairGroup);

  // Prevent walking sideways under stairs or off stair edge
  collision.addBox('stair-side-guard', WORLD.stairMaxX + 0.02, WORLD.stairMaxX + 0.25, WORLD.stairEndZ, WORLD.stairStartZ - 0.8, 0, WORLD.floor2Y + 1.4);

  // ---- Floor 2: Manager's Office & Rear Mezzanine (y = 4.2) ----
  const f2Y = WORLD.floor2Y;
  // Main mezzanine east of stairwell
  const mainF2Slab = new THREE.Mesh(new THREE.BoxGeometry(16.65, 0.28, 8.5), floor2Mat);
  mainF2Slab.position.set(1.67, f2Y - 0.14, -4.75);
  mainF2Slab.receiveShadow = true;
  mainF2Slab.castShadow = true;
  root.add(mainF2Slab);

  // West stair landing slab
  const landingSlab = new THREE.Mesh(new THREE.BoxGeometry(3.45, 0.28, 4.7), floor2Mat);
  landingSlab.position.set(-8.28, f2Y - 0.14, -6.65);
  landingSlab.receiveShadow = true;
  landingSlab.castShadow = true;
  root.add(landingSlab);

  // Ceiling underside wood finish visible from Floor 1
  const ceilingTrim = new THREE.Mesh(new THREE.BoxGeometry(16.65, 0.08, 8.5), darkWoodMat);
  ceilingTrim.position.set(1.67, f2Y - 0.28, -4.75);
  root.add(ceilingTrim);

  // Sleek oak-and-glass mezzanine railing overlooking Floor 1
  const railSpan = 16.5;
  const mezzGlass = new THREE.Mesh(new THREE.BoxGeometry(railSpan, 1.0, 0.08), glassMat);
  mezzGlass.position.set(1.72, f2Y + 0.5, WORLD.mezzanineEdgeZ);
  const mezzTopRail = new THREE.Mesh(new THREE.BoxGeometry(railSpan, 0.09, 0.16), darkWoodMat);
  mezzTopRail.position.set(1.72, f2Y + 1.02, WORLD.mezzanineEdgeZ);
  root.add(mezzGlass, mezzTopRail);
  collision.addBox('mezz-rail-front', -6.65, 10.0, WORLD.mezzanineEdgeZ - 0.15, WORLD.mezzanineEdgeZ + 0.15, f2Y, f2Y + 1.5);

  // Guardrail between Floor 2 office and stairwell void
  const stairwellGuard = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.0, 3.85), glassMat);
  stairwellGuard.position.set(-6.6, f2Y + 0.5, -2.4);
  const stairwellRailTop = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.09, 3.9), darkWoodMat);
  stairwellRailTop.position.set(-6.6, f2Y + 1.02, -2.4);
  root.add(stairwellGuard, stairwellRailTop);

  // Structural support columns holding up Floor 2 mezzanine
  for (const cx of [-6.5, 2.35, 9.5]) {
    const column = new THREE.Mesh(new THREE.BoxGeometry(0.28, f2Y - 0.2, 0.28), darkMetalMat);
    column.position.set(cx, (f2Y - 0.2) / 2, WORLD.mezzanineEdgeZ);
    column.castShadow = true;
    root.add(column);
  }

  // ---- Floor 2: Manager's Executive Desk & Interactive Office PC ----
  const rug = new THREE.Mesh(
    new THREE.BoxGeometry(5.0, 0.03, 3.6),
    new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.96 }),
  );
  rug.position.set(6.1, f2Y + 0.015, -5.2);
  rug.receiveShadow = true;
  root.add(rug);

  const execDesk = new THREE.Group();
  const execTop = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.12, 1.3), darkWoodMat);
  execTop.position.set(ZONES.officePc.x, f2Y + 0.8, ZONES.officePc.z);
  execTop.castShadow = true;
  execTop.receiveShadow = true;
  const execLegL = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.78, 1.1), darkMetalMat);
  execLegL.position.set(ZONES.officePc.x - 1.2, f2Y + 0.39, ZONES.officePc.z);
  const execLegR = execLegL.clone();
  execLegR.position.x = ZONES.officePc.x + 1.2;
  const execFront = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.6, 0.08), slatWoodMat);
  execFront.position.set(ZONES.officePc.x, f2Y + 0.44, ZONES.officePc.z + 0.52);

  // Executive Monitor with live dashboard texture
  const pcStand = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.24, 0.14), darkMetalMat);
  pcStand.position.set(ZONES.officePc.x, f2Y + 0.98, ZONES.officePc.z - 0.18);
  const pcBody = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.68, 0.08), darkMetalMat);
  pcBody.position.set(ZONES.officePc.x, f2Y + 1.34, ZONES.officePc.z - 0.16);
  const pcScreen = new THREE.Mesh(
    new THREE.PlaneGeometry(1.08, 0.58),
    new THREE.MeshBasicMaterial({ map: createPcScreenTexture() }),
  );
  pcScreen.position.set(ZONES.officePc.x, f2Y + 1.34, ZONES.officePc.z - 0.11);
  // Keyboard
  const kb = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.03, 0.2), darkMetalMat);
  kb.position.set(ZONES.officePc.x, f2Y + 0.88, ZONES.officePc.z + 0.22);
  // Desk chair
  const chairSeat = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.12, 0.64), accentWallMat);
  chairSeat.position.set(ZONES.officePc.x, f2Y + 0.52, ZONES.officePc.z - 0.95);
  const chairBack = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.78, 0.12), accentWallMat);
  chairBack.position.set(ZONES.officePc.x, f2Y + 0.95, ZONES.officePc.z - 1.24);

  execDesk.add(execTop, execLegL, execLegR, execFront, pcStand, pcBody, pcScreen, kb, chairSeat, chairBack);
  root.add(execDesk);
  collision.addBox('exec-desk', ZONES.officePc.x - 1.42, ZONES.officePc.x + 1.42, ZONES.officePc.z - 0.68, ZONES.officePc.z + 0.68, f2Y, f2Y + 1.5);

  // Floating pulsing cyan interaction ring in front of the Office PC
  const pcBeacon = new THREE.Mesh(
    new THREE.RingGeometry(0.45, 0.64, 24),
    new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.72,
      side: THREE.DoubleSide,
    }),
  );
  pcBeacon.rotation.x = -Math.PI / 2;
  pcBeacon.position.set(ZONES.officePcInteract.x, f2Y + 0.04, ZONES.officePcInteract.z);
  root.add(pcBeacon);

  // Wall-mounted AC Unit on East Wall (Floor 2)
  const acUnit = new THREE.Group();
  const acBody = new THREE.Mesh(
    new THREE.BoxGeometry(0.38, 0.58, 1.65),
    new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.35 }),
  );
  acBody.position.set(9.72, f2Y + 2.75, -4.4);
  acBody.castShadow = true;
  const acVent = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.14, 1.42), darkMetalMat);
  acVent.position.set(9.52, f2Y + 2.58, -4.4);
  const acLed = new THREE.Mesh(
    new THREE.SphereGeometry(0.035, 8, 6),
    new THREE.MeshBasicMaterial({ color: 0x38bdf8 }),
  );
  acLed.position.set(9.51, f2Y + 2.86, -3.76);
  acUnit.add(acBody, acVent, acLed);
  root.add(acUnit);

  // Decorative Bookshelf & framed growth chart on Floor 2 back wall
  const bookshelf = new THREE.Mesh(new THREE.BoxGeometry(2.2, 2.2, 0.48), darkWoodMat);
  bookshelf.position.set(3.2, f2Y + 1.1, WORLD.minZ + 0.35);
  bookshelf.castShadow = true;
  root.add(bookshelf);
  const bookColors = [0x38bdf8, 0xf59e0b, 0x34d399, 0xf43f5e, 0xa855f7];
  for (let row = 0; row < 3; row += 1) {
    for (let b = 0; b < 5; b += 1) {
      const book = new THREE.Mesh(
        new THREE.BoxGeometry(0.24, 0.38, 0.3),
        new THREE.MeshStandardMaterial({ color: bookColors[(row + b) % bookColors.length] ?? 0x38bdf8, roughness: 0.7 }),
      );
      book.position.set(2.52 + b * 0.32, f2Y + 0.65 + row * 0.62, WORLD.minZ + 0.42);
      root.add(book);
    }
  }
  collision.addBox('office-shelf', 2.05, 4.35, -9.1, -8.35, f2Y, f2Y + 2.3);

  // Office plants & growth poster
  root.add(createTallPlant(9.0, f2Y, -7.8, potMat, leafMat));
  root.add(createTallPlant(8.8, f2Y, -1.6, potMat, leafMat));

  const growthFrame = new THREE.Mesh(
    new THREE.BoxGeometry(2.2, 1.15, 0.08),
    new THREE.MeshStandardMaterial({ map: createPcScreenTexture(), roughness: 0.35 }),
  );
  growthFrame.position.set(6.1, f2Y + 2.15, WORLD.minZ + 0.1);
  root.add(growthFrame);

  // Floor lamp beside executive desk
  const lampPole = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 1.85, 8), darkMetalMat);
  lampPole.position.set(8.2, f2Y + 0.92, -6.4);
  const lampShade = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.32, 0.4, 12), lampGlowMat);
  lampShade.position.set(8.2, f2Y + 1.88, -6.4);
  root.add(lampPole, lampShade);

  // ---- Floor 2: 4 Unlockable / Expandable Worker Desks ----
  const officeDeskGroups: Array<{ active: THREE.Group; locked: THREE.Group }> = [];
  for (const spot of OFFICE_DESK_SPOTS) {
    const active = createWorkerDesk(spot.x, f2Y, spot.z, spot.facingYaw, darkWoodMat, marbleMat, darkMetalMat);
    const locked = createLockedDeskBlueprint(spot.x, f2Y, spot.z);
    root.add(active, locked);
    officeDeskGroups.push({ active, locked });
  }

  return {
    root,
    updateCafeName: (cafeName: string) => {
      if (storefrontSignMat.map) storefrontSignMat.map.dispose();
      storefrontSignMat.map = createStorefrontSignTexture(cafeName);
      storefrontSignMat.needsUpdate = true;

      if (menuBoardMat.map) menuBoardMat.map.dispose();
      menuBoardMat.map = createMenuBoardTexture(cafeName);
      menuBoardMat.needsUpdate = true;
    },
    syncInventory: (inventory: InventoryState, isBrewing: boolean) => {
      machineGroups.forEach((m, idx) => {
        m.visible = idx < inventory.coffeeMachines;
      });
      steamPuffs.forEach((puff) => {
        puff.mesh.visible = isBrewing && puff.slotIndex < inventory.coffeeMachines;
      });

      stockMeshes.cups.updateLevel(Math.min(1, inventory.cups / 60));
      stockMeshes.coffeePowder.updateLevel(Math.min(1, inventory.coffeePowder / 50));
      stockMeshes.milk.updateLevel(Math.min(1, inventory.milk / 50));
      stockMeshes.sugar.updateLevel(Math.min(1, inventory.sugar / 60));
    },
    syncKitchen: (
      slots: CookingSlot[],
      holding: KitchenHoldingState,
      bunsCount: number,
      assemblyBoard: AssemblyBoardState,
    ) => {
      kitchen.syncSlots(slots, holding, bunsCount, assemblyBoard);
    },
    syncSeats: (dirtyIds: Set<number>, drinkingIds: Set<number>) => {
      for (const spot of SEAT_SPOTS) {
        const d = dirtyIndicators.get(spot.id);
        if (d) d.visible = dirtyIds.has(spot.id);
        const c = servedCupIndicators.get(spot.id);
        if (c) c.visible = drinkingIds.has(spot.id) && !dirtyIds.has(spot.id);
      }
    },
    syncOfficeDesks: (unlockedDesks: number) => {
      officeDeskGroups.forEach((entry, idx) => {
        const isUnlocked = idx < unlockedDesks;
        entry.active.visible = isUnlocked;
        entry.locked.visible = !isUnlocked;
      });
    },
    updateAmbient: (dt: number, elapsed: number, pcNearby: boolean, slots: CookingSlot[]) => {
      const pulse = 1 + Math.sin(elapsed * 3.8) * 0.1;
      pcBeacon.scale.set(pulse, pulse, 1);
      const beaconMat = pcBeacon.material;
      if (beaconMat instanceof THREE.MeshBasicMaterial) {
        beaconMat.color.setHex(pcNearby ? 0x34d399 : 0x38bdf8);
        beaconMat.opacity = pcNearby ? 0.92 : 0.45 + Math.sin(elapsed * 2.5) * 0.18;
      }

      for (const puff of steamPuffs) {
        if (!puff.mesh.visible) continue;
        puff.phase += dt * 1.9;
        const cycle = (puff.phase % Math.PI) / Math.PI;
        puff.mesh.position.set(
          puff.baseX + Math.sin(puff.phase * 2) * 0.04,
          1.68 + cycle * 0.72,
          puff.baseZ,
        );
        const s = 0.7 + cycle * 1.2;
        puff.mesh.scale.set(s, s, s);
      }

      kitchen.updateAmbient(dt, elapsed, slots);
    },
  };
}

function createEspressoMachine(chromeMat: THREE.Material, darkMat: THREE.Material): THREE.Group {
  const g = new THREE.Group();
  const base = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.16, 0.62), darkMat);
  base.position.y = 0.08;
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.56, 0.52), chromeMat);
  body.position.set(0, 0.42, -0.04);
  body.castShadow = true;
  const topTray = new THREE.Mesh(new THREE.BoxGeometry(0.82, 0.06, 0.44), darkMat);
  topTray.position.set(0, 0.72, -0.04);
  const headL = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.09, 0.16, 10), darkMat);
  headL.position.set(-0.22, 0.36, 0.24);
  const headR = headL.clone();
  headR.position.x = 0.22;
  const wand = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.26, 8), chromeMat);
  wand.position.set(0.36, 0.28, 0.22);
  wand.rotation.z = -0.35;
  g.add(base, body, topTray, headL, headR, wand);
  return g;
}

function createStockCrate(
  x: number,
  z: number,
  color: number,
  label: string,
): { group: THREE.Group; updateLevel: (ratio: number) => void } {
  const group = new THREE.Group();
  group.position.set(x, 0.42, z);
  const box = new THREE.Mesh(
    new THREE.BoxGeometry(0.68, 0.55, 0.52),
    new THREE.MeshStandardMaterial({ color, roughness: 0.65 }),
  );
  box.position.y = 0.275;
  box.castShadow = true;
  const tag = new THREE.Mesh(
    new THREE.PlaneGeometry(0.62, 0.18),
    new THREE.MeshBasicMaterial({ map: createWoodSlatLabelTexture(label) }),
  );
  tag.position.set(0, 0.9, 0.34);
  group.add(box, tag);

  return {
    group,
    updateLevel: (ratio: number) => {
      const clamped = Math.max(0.08, Math.min(1.6, ratio * 1.4));
      box.scale.y = clamped;
      box.position.y = (0.55 * clamped) / 2;
      box.visible = ratio > 0.005;
    },
  };
}

function createSeatingFurniture(
  spot: (typeof SEAT_SPOTS)[number],
  darkWoodMat: THREE.Material,
  slatWoodMat: THREE.Material,
  metalMat: THREE.Material,
  warmFabricMat: THREE.Material,
  sageFabricMat: THREE.Material,
  creamMat: THREE.Material,
): {
  tableGroup: THREE.Group;
  tableCollider: { minX: number; maxX: number; minZ: number; maxZ: number };
  chairCollider: { minX: number; maxX: number; minZ: number; maxZ: number } | null;
} {
  const g = new THREE.Group();

  // Table
  const tableR = spot.style === 'bistro' ? 0.52 : spot.style === 'lounge' ? 0.46 : 0.62;
  const top =
    spot.style === 'booth'
      ? new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.08, 0.78), slatWoodMat)
      : new THREE.Mesh(new THREE.CylinderGeometry(tableR, tableR, 0.08, 16), spot.style === 'bar' ? darkWoodMat : slatWoodMat);
  top.position.set(spot.tableX, spot.tableY, spot.tableZ);
  top.castShadow = true;
  top.receiveShadow = true;
  g.add(top);

  const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, spot.tableY, 10), metalMat);
  leg.position.set(spot.tableX, spot.tableY / 2, spot.tableZ);
  const foot = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.34, 0.06, 12), metalMat);
  foot.position.set(spot.tableX, 0.03, spot.tableZ);
  g.add(leg, foot);

  // Chair / Booth / Armchair / Barstool
  const chairMat = spot.style === 'lounge' ? sageFabricMat : spot.style === 'booth' ? warmFabricMat : darkWoodMat;
  const chair = new THREE.Group();
  chair.position.set(spot.x, 0, spot.z);
  chair.rotation.y = spot.facingYaw;

  if (spot.style === 'booth') {
    const seat = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.42, 0.58), chairMat);
    seat.position.set(0, 0.21, -0.05);
    const back = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.92, 0.16), chairMat);
    back.position.set(0, 0.56, -0.28);
    const cushion = new THREE.Mesh(new THREE.BoxGeometry(1.08, 0.1, 0.48), creamMat);
    cushion.position.set(0, 0.46, -0.03);
    seat.castShadow = true;
    back.castShadow = true;
    chair.add(seat, back, cushion);
  } else if (spot.style === 'lounge') {
    const base = new THREE.Mesh(new THREE.BoxGeometry(0.78, 0.38, 0.72), chairMat);
    base.position.set(0, 0.24, 0);
    const back = new THREE.Mesh(new THREE.BoxGeometry(0.78, 0.65, 0.18), chairMat);
    back.position.set(0, 0.62, -0.28);
    const armL = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.28, 0.68), chairMat);
    armL.position.set(-0.34, 0.52, 0);
    const armR = armL.clone();
    armR.position.x = 0.34;
    base.castShadow = true;
    chair.add(base, back, armL, armR);
  } else if (spot.style === 'bar') {
    const stoolTop = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.08, 12), warmFabricMat);
    stoolTop.position.set(0, 0.64, 0);
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.64, 8), metalMat);
    stem.position.set(0, 0.32, 0);
    chair.add(stoolTop, stem);
  } else {
    const seat = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.08, 0.48), chairMat);
    seat.position.set(0, 0.46, 0);
    const back = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.44, 0.07), chairMat);
    back.position.set(0, 0.7, -0.22);
    for (const lx of [-0.2, 0.2]) {
      for (const lz of [-0.2, 0.2]) {
        const cl = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.46, 6), metalMat);
        cl.position.set(lx, 0.23, lz);
        chair.add(cl);
      }
    }
    chair.add(seat, back);
  }

  g.add(chair);

  const halfX = spot.style === 'booth' ? 0.66 : tableR;
  const halfZ = spot.style === 'booth' ? 0.4 : tableR;
  return {
    tableGroup: g,
    tableCollider: {
      minX: spot.tableX - halfX,
      maxX: spot.tableX + halfX,
      minZ: spot.tableZ - halfZ,
      maxZ: spot.tableZ + halfZ,
    },
    chairCollider: null,
  };
}

function createWorkerDesk(
  x: number,
  floorY: number,
  z: number,
  facingYaw: number,
  woodMat: THREE.Material,
  topMat: THREE.Material,
  metalMat: THREE.Material,
): THREE.Group {
  const g = new THREE.Group();
  g.position.set(x, floorY, z);
  g.rotation.y = facingYaw;

  const deskTop = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.09, 0.85), topMat);
  deskTop.position.set(0, 0.76, 0.62);
  deskTop.castShadow = true;
  deskTop.receiveShadow = true;
  const legL = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.74, 0.74), woodMat);
  legL.position.set(-0.78, 0.37, 0.62);
  const legR = legL.clone();
  legR.position.x = 0.78;

  const monitor = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.42, 0.05), metalMat);
  monitor.position.set(0, 1.06, 0.82);
  const glow = new THREE.Mesh(
    new THREE.PlaneGeometry(0.6, 0.34),
    new THREE.MeshBasicMaterial({ color: 0x38bdf8, side: THREE.DoubleSide }),
  );
  glow.position.set(0, 1.06, 0.78);

  const chair = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.1, 0.52), metalMat);
  chair.position.set(0, 0.46, 0);
  const back = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.56, 0.09), metalMat);
  back.position.set(0, 0.76, -0.24);

  g.add(deskTop, legL, legR, monitor, glow, chair, back);
  return g;
}

function createLockedDeskBlueprint(x: number, floorY: number, z: number): THREE.Group {
  const g = new THREE.Group();
  g.position.set(x, floorY + 0.03, z);
  const pad = new THREE.Mesh(
    new THREE.PlaneGeometry(1.9, 1.45),
    new THREE.MeshBasicMaterial({
      color: 0xf59e0b,
      transparent: true,
      opacity: 0.2,
      side: THREE.DoubleSide,
    }),
  );
  pad.rotation.x = -Math.PI / 2;
  const edgeMat = new THREE.MeshBasicMaterial({ color: 0xfbbf24 });
  const topEdge = new THREE.Mesh(new THREE.BoxGeometry(1.94, 0.04, 0.06), edgeMat);
  topEdge.position.set(0, 0.02, -0.72);
  const botEdge = topEdge.clone();
  botEdge.position.z = 0.72;
  const leftEdge = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.04, 1.44), edgeMat);
  leftEdge.position.set(-0.94, 0.02, 0);
  const rightEdge = leftEdge.clone();
  rightEdge.position.x = 0.94;
  const label = new THREE.Mesh(
    new THREE.PlaneGeometry(1.65, 0.48),
    new THREE.MeshBasicMaterial({
      map: createWoodSlatLabelTexture('UNLOCK DESK'),
      side: THREE.DoubleSide,
    }),
  );
  label.rotation.x = -Math.PI / 2;
  label.position.y = 0.035;
  g.add(pad, topEdge, botEdge, leftEdge, rightEdge, label);
  return g;
}

function createTallPlant(
  x: number,
  y: number,
  z: number,
  potMat: THREE.Material,
  leafMat: THREE.Material,
): THREE.Group {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.24, 0.56, 12), potMat);
  pot.position.y = 0.28;
  pot.castShadow = true;
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.07, 0.9, 8), new THREE.MeshStandardMaterial({ color: 0x5c3a21 }));
  trunk.position.y = 0.85;
  const foliageA = new THREE.Mesh(new THREE.DodecahedronGeometry(0.46, 0), leafMat);
  foliageA.position.set(0, 1.4, 0);
  foliageA.castShadow = true;
  const foliageB = new THREE.Mesh(new THREE.DodecahedronGeometry(0.32, 0), leafMat);
  foliageB.position.set(0.22, 1.72, 0.12);
  g.add(pot, trunk, foliageA, foliageB);
  return g;
}

function createPlanter(
  x: number,
  y: number,
  z: number,
  woodMat: THREE.Material,
  leafMat: THREE.Material,
): THREE.Group {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  const box = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.62, 0.68), woodMat);
  box.position.y = 0.31;
  box.castShadow = true;
  const bush = new THREE.Mesh(new THREE.DodecahedronGeometry(0.42, 0), leafMat);
  bush.position.set(-0.35, 0.78, 0);
  bush.scale.set(1.2, 0.85, 0.8);
  const bush2 = bush.clone();
  bush2.position.x = 0.35;
  g.add(box, bush, bush2);
  return g;
}
