import * as THREE from 'three';
import {
  DELIVERY_CONFIG,
  ESPRESSO_MACHINE_SLOTS,
  INVENTORY_SHORT_LABELS,
  OFFICE_DESK_SPOTS,
  OWNER_CABIN,
  SEAT_SPOTS,
  WORLD,
  ZONES,
} from './constants.ts';
import type { CollisionSystem } from './collision.ts';
import { buildKitchenStations } from './kitchenStations.ts';
import {
  createDetailedEspressoMachine,
  createDetailedPendantLamp,
  createDetailedPlanter,
  createDetailedSeatingFurniture,
  createDetailedTallPlant,
} from './cafeProps.ts';
import {
  createDetailedCashierStation,
  createDetailedExecDesk,
  createDetailedFloorLamp,
  createDetailedFrontCounter,
  createDetailedWorkerDesk,
} from './cafeFixtures.ts';
import {
  createBrassNameplateTexture,
  createDeliveryBoxLabelTexture,
  createDeliverySpotTexture,
  createGoldenGlowTexture,
  createMenuBoardTexture,
  createPcScreenTexture,
  createRestockZoneTexture,
  createStorefrontSignTexture,
  createWoodSlatLabelTexture,
} from './signage.ts';
import {
  applyWorldScaleUVs,
  createCafeMaterialLibrary,
  disposeProceduralMaterials,
} from './proceduralMaterials.ts';
import type {
  AssemblyBoardState,
  CookingSlot,
  DeliveryBox,
  InventoryKey,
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
  syncDelivery: (boxes: DeliveryBox[], restockHighlight: boolean) => void;
  /** Step 18A: meshes that count as clicking the Owner PC monitor/tower. */
  pcClickTargets: THREE.Object3D[];
  updateAmbient: (dt: number, elapsed: number, pcNearby: boolean, slots: CookingSlot[]) => void;
  dispose: () => void;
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

  // Shared PBR materials (procedural, cached)
  const lib = createCafeMaterialLibrary();
  const floor1Mat = lib.woodFloor;
  const floor2Mat = lib.officeFloor;
  // Multiplies the roughness maps: slightly softer reflections, still far from a mirror
  floor1Mat.roughness = 0.9;
  floor2Mat.roughness = 0.92;
  const plasterMat = lib.wallPlaster;
  const accentWallMat = new THREE.MeshStandardMaterial({ color: 0x2f241d, roughness: 0.82 });
  const slatWoodMat = lib.woodCounter;
  const darkWoodMat = lib.woodTable;
  const marbleMat = lib.counterTop;
  const darkMetalMat = lib.darkMetal;
  const chromeMat = lib.brushedSteel;
  const glassMat = lib.windowGlass;
  glassMat.color.setHex(0x9fc4de); // darker diffuse = less milky
  glassMat.opacity = 0.14;
  glassMat.roughness = 0.04;
  glassMat.clearcoat = 1;
  glassMat.clearcoatRoughness = 0.04;
  glassMat.side = THREE.FrontSide; // boxes are closed, so this halves the haze layers

  // Sky-tinted sheen at grazing angles only; head-on view stays clear
  const glassSheen = { value: 0.5 };
  glassMat.onBeforeCompile = (shader) => {
    shader.uniforms['uGlassSheen'] = glassSheen;
    shader.fragmentShader = `uniform float uGlassSheen;\n${shader.fragmentShader}`.replace(
      '#include <opaque_fragment>',
      `float glassFresnel = pow(1.0 - saturate(dot(normal, geometryViewDir)), 4.0);
      outgoingLight += vec3(0.35, 0.55, 0.75) * glassFresnel * uGlassSheen;
      diffuseColor.a = mix(diffuseColor.a, 0.42, glassFresnel);
      #include <opaque_fragment>`,
    );
  };
  const lampGlowMat = new THREE.MeshStandardMaterial({
    color: 0xfff0cc,
    emissive: 0xffb85c,
    emissiveIntensity: 1.6,
    roughness: 0.3,
  });

  // ---- Exterior ground & sidewalk ----
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(90, 90),
    new THREE.MeshStandardMaterial({ color: 0x374151, roughness: 0.94, metalness: 0 }),
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.06;
  ground.receiveShadow = true;
  root.add(ground);

  const sidewalk = new THREE.Mesh(
    new THREE.BoxGeometry(28, 0.12, 5.5),
    new THREE.MeshStandardMaterial({ color: 0xc7c2b9, roughness: 0.88, metalness: 0 }),
  );
  sidewalk.position.set(0, -0.05, 11.75);
  sidewalk.receiveShadow = true;
  root.add(sidewalk);

  // Subtle decorative street planters outside glass facade
  for (const px of [-5.8, -3.1, 3.1, 5.8]) {
    root.add(createDetailedPlanter(px, 0, 10.2));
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
    emissive: 0xffffff,
    emissiveIntensity: 0.25,
    roughness: 0.4,
  });
  const storefrontSign = new THREE.Mesh(new THREE.BoxGeometry(8.8, 2.05, 0.22), storefrontSignMat);
  storefrontSign.position.set(0, 5.2, WORLD.doorZ + 0.52);
  storefrontSign.castShadow = true;
  root.add(storefrontSign);

  const menuBoardMat = new THREE.MeshStandardMaterial({
    map: createMenuBoardTexture(initialCafeName),
    emissive: 0xffffff,
    emissiveIntensity: 0.3,
    roughness: 0.5,
  });
  const menuBoard = new THREE.Mesh(new THREE.BoxGeometry(4.4, 1.9, 0.12), menuBoardMat);
  menuBoard.position.set(-1.0, 3.05, -0.58);
  storefrontSignMat.emissiveMap = storefrontSignMat.map;
  menuBoardMat.emissiveMap = menuBoardMat.map;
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
    root.add(createDetailedPendantLamp(lx, lz, lampGlowMat));
  }

  // ---- Floor 1: Front Counter / Order Station ----
  root.add(createDetailedFrontCounter());
  collision.addBox('counter-front', -4.25, 2.25, -2.25, -1.02, 0, 1.6);
  // Step 18A: dedicated Cashier Desk / Station with POS + cash drawer + stool.
  root.add(createDetailedCashierStation());
  collision.addBox('cashier-desk', ZONES.cashierDesk.x - 0.62, ZONES.cashierDesk.x + 0.78, -2.38, -1.02, 0, 1.66);
  collision.addBox(
    'cashier-stool',
    ZONES.cashierSeat.x - 0.3,
    ZONES.cashierSeat.x + 0.3,
    ZONES.cashierSeat.z - 0.32,
    ZONES.cashierSeat.z + 0.32,
    0,
    1.25,
  );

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
    const machine = createDetailedEspressoMachine();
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

  // Floor restock pallet marker (matches the RESTOCK zone decal footprint)
  const pallet = new THREE.Mesh(
    new THREE.BoxGeometry(DELIVERY_CONFIG.restockDecalWidth, 0.14, DELIVERY_CONFIG.restockDecalHeight),
    slatWoodMat,
  );
  pallet.position.set(ZONES.storageStation.x, 0.07, ZONES.storageStation.z);
  pallet.receiveShadow = true;
  root.add(pallet);

  // ---- Floor 1: 7 Distinct Customer Seating Spots ----
  const dirtyIndicators = new Map<number, THREE.Group>();
  const servedCupIndicators = new Map<number, THREE.Mesh>();

  for (const spot of SEAT_SPOTS) {
    root.add(createDetailedSeatingFurniture(spot));

    const tableR = spot.style === 'bistro' ? 0.52 : spot.style === 'lounge' ? 0.46 : 0.62;
    const halfX = spot.style === 'booth' ? 0.66 : tableR;
    const halfZ = spot.style === 'booth' ? 0.4 : tableR;
    collision.addBox(
      `table-${spot.id}`,
      spot.tableX - halfX,
      spot.tableX + halfX,
      spot.tableZ - halfZ,
      spot.tableZ + halfZ,
      0,
      1.1,
    );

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
  root.add(createDetailedTallPlant(-9.1, 0, 7.6));
  root.add(createDetailedTallPlant(9.0, 0, 7.6));
  root.add(createDetailedTallPlant(4.0, 0, 7.8));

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
    collision.addBox(
      `column-${cx}`,
      cx - 0.16,
      cx + 0.16,
      WORLD.mezzanineEdgeZ - 0.16,
      WORLD.mezzanineEdgeZ + 0.16,
      0,
      f2Y - 0.2,
    );
  }

  // ---- Floor 2: Manager's Executive Desk & Interactive Office PC ----
  const rug = new THREE.Mesh(
    new THREE.BoxGeometry(5.0, 0.03, 3.6),
    lib.fabricChair(0x1e293b),
  );
  rug.position.set(6.1, f2Y + 0.015, -5.2);
  rug.receiveShadow = true;
  root.add(rug);

  const execDesk = createDetailedExecDesk(f2Y);
  root.add(execDesk);
  const pcClickTargets: THREE.Object3D[] = [];
  execDesk.traverse((obj) => {
    if (obj.userData.pcClickTarget) pcClickTargets.push(obj);
  });
  collision.addBox('exec-desk', ZONES.officePc.x - 1.42, ZONES.officePc.x + 1.42, ZONES.officePc.z - 0.68, ZONES.officePc.z + 0.68, f2Y, f2Y + 1.5);
  // Step 18A: executive chair collider (sitter teleports onto seat via prompt).
  const execChairZ = ZONES.officePc.z - 0.98;
  collision.addBox(
    'exec-chair',
    ZONES.officePc.x - 0.34,
    ZONES.officePc.x + 0.34,
    execChairZ - 0.38,
    execChairZ + 0.38,
    f2Y,
    f2Y + 1.2,
  );

  // ---- Step 18A: Owner's modern glass cabin enclosing the executive desk zone ----
  {
    const cab = OWNER_CABIN;
    const t = cab.wallThickness;
    const cabY = f2Y;
    const h = cab.height;
    const glassWallMat = new THREE.MeshPhysicalMaterial({
      color: 0xa8d8f0,
      transparent: true,
      opacity: 0.16,
      roughness: 0.06,
      metalness: 0.02,
      transmission: 0.25,
      clearcoat: 1,
      clearcoatRoughness: 0.05,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const frameMat = new THREE.MeshStandardMaterial({ color: 0x1c222b, roughness: 0.34, metalness: 0.72 });
    const addPanel = (x0: number, x1: number, z0: number, z1: number, id: string, solid = false) => {
      const w = x1 - x0;
      const d = z1 - z0;
      const cx = (x0 + x1) / 2;
      const cz = (z0 + z1) / 2;
      // Low aluminum sill + top header + glass infill
      const sill = new THREE.Mesh(new THREE.BoxGeometry(w, 0.12, d), frameMat);
      sill.position.set(cx, cabY + 0.06, cz);
      sill.castShadow = true;
      sill.receiveShadow = true;
      root.add(sill);
      const header = new THREE.Mesh(new THREE.BoxGeometry(w, 0.1, d), frameMat);
      header.position.set(cx, cabY + h - 0.05, cz);
      header.castShadow = true;
      root.add(header);
      if (!solid) {
        const glass = new THREE.Mesh(
          new THREE.BoxGeometry(Math.max(0.025, w - 0.04), h - 0.22, Math.max(0.025, d - 0.04)),
          glassWallMat,
        );
        glass.position.set(cx, cabY + h / 2 + 0.01, cz);
        glass.renderOrder = 2;
        root.add(glass);
      }
      collision.addBox(id, x0, x1, z0, z1, f2Y, f2Y + h);
    };
    // Side and back walls
    addPanel(cab.minX, cab.minX + t, cab.minZ, cab.maxZ, 'cabin-wall-left');
    addPanel(cab.maxX - t, cab.maxX, cab.minZ, cab.maxZ, 'cabin-wall-right');
    addPanel(cab.minX, cab.maxX, cab.minZ, cab.minZ + t, 'cabin-wall-back');
    // Front wall split around the open doorway
    addPanel(cab.minX, cab.doorMinX, cab.maxZ - t, cab.maxZ, 'cabin-wall-front-left');
    addPanel(cab.doorMaxX, cab.maxX, cab.maxZ - t, cab.maxZ, 'cabin-wall-front-right');

    // Vertical dark aluminum mullions at corners, doorway jambs and along the glass walls
    const postGeom = new THREE.BoxGeometry(0.085, h, 0.085);
    const postAt = (x: number, z: number) => {
      const post = new THREE.Mesh(postGeom, frameMat);
      post.position.set(x, cabY + h / 2, z);
      post.castShadow = true;
      root.add(post);
    };
    for (const x of [cab.minX + 0.04, cab.doorMinX, cab.doorMaxX, cab.maxX - 0.04]) {
      postAt(x, cab.maxZ - 0.04);
    }
    for (const x of [cab.minX + 0.04, cab.maxX - 0.04]) {
      postAt(x, cab.minZ + 0.04);
    }
    for (const x of [cab.minX + t + 0.9, (cab.minX + cab.maxX) / 2, cab.maxX - t - 0.9]) {
      postAt(x, cab.minZ + 0.04);
    }
    for (const z of [cab.minZ + 1.2, (cab.minZ + cab.maxZ) / 2, cab.maxZ - 1.0]) {
      postAt(cab.minX + 0.04, z);
      postAt(cab.maxX - 0.04, z);
    }
    // Doorway header trim
    const doorHeader = new THREE.Mesh(
      new THREE.BoxGeometry(cab.doorMaxX - cab.doorMinX + 0.16, 0.12, 0.2),
      frameMat,
    );
    doorHeader.position.set((cab.doorMinX + cab.doorMaxX) / 2, cabY + h - 0.05, cab.maxZ - t / 2);
    doorHeader.castShadow = true;
    root.add(doorHeader);
    // Small glass cabin nameplate above the doorway
    const plate = new THREE.Mesh(
      new THREE.BoxGeometry(1.05, 0.2, 0.035),
      new THREE.MeshStandardMaterial({
        map: createBrassNameplateTexture(),
        color: 0xffffff,
        roughness: 0.3,
        metalness: 0.75,
      }),
    );
    plate.position.set((cab.doorMinX + cab.doorMaxX) / 2, cabY + h - 0.28, cab.maxZ + 0.02);
    root.add(plate);
  }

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
  root.add(createDetailedTallPlant(8.0, f2Y, -7.35));
  root.add(createDetailedTallPlant(8.8, f2Y, -1.6));

  const growthFrame = new THREE.Mesh(
    new THREE.BoxGeometry(2.2, 1.15, 0.08),
    new THREE.MeshStandardMaterial({ map: createPcScreenTexture(), roughness: 0.35 }),
  );
  growthFrame.position.set(6.1, f2Y + 2.15, WORLD.minZ + 0.1);
  root.add(growthFrame);

  // Floor lamp beside executive desk
  root.add(createDetailedFloorLamp(8.2, f2Y, -6.4, lampGlowMat));

  // ---- Floor 2: 4 Unlockable / Expandable Worker Desks ----
  const officeDeskGroups: Array<{ active: THREE.Group; locked: THREE.Group }> = [];
  for (const spot of OFFICE_DESK_SPOTS) {
    const active = createDetailedWorkerDesk(spot.x, f2Y, spot.z, spot.facingYaw);
    const locked = createLockedDeskBlueprint(spot.x, f2Y, spot.z);
    root.add(active, locked);
    officeDeskGroups.push({ active, locked });

    // Step 18A: all unlocked AND locked desk footprints + worker chairs block movement.
    // Desk top local footprint: x ±0.9, z 0.16..1.08, rotated by facingYaw (0 or π).
    const flip = Math.cos(spot.facingYaw) < 0;
    const zNear = flip ? spot.z - 1.08 : spot.z + 0.16;
    const zFar = flip ? spot.z - 0.16 : spot.z + 1.08;
    collision.addBox(
      `office-desk-${spot.index}`,
      spot.x - 0.9,
      spot.x + 0.9,
      Math.min(zNear, zFar),
      Math.max(zNear, zFar),
      f2Y,
      f2Y + 1.42,
    );
    collision.addBox(
      `office-chair-${spot.index}`,
      spot.x - 0.32,
      spot.x + 0.32,
      spot.z - 0.34,
      spot.z + 0.34,
      f2Y,
      f2Y + 1.05,
    );
  }

  // ---- Step 9: Delivery Spot (exterior) & Restock Zone (interior) ----
  const deliverySpotTex = createDeliverySpotTexture();
  const deliveryDecalMat = new THREE.MeshBasicMaterial({
    map: deliverySpotTex,
    transparent: true,
    opacity: 0.96,
    depthWrite: false,
    toneMapped: false,
    fog: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const deliveryDecal = new THREE.Mesh(
    new THREE.PlaneGeometry(DELIVERY_CONFIG.deliveryDecalWidth, DELIVERY_CONFIG.deliveryDecalDepth),
    deliveryDecalMat,
  );
  deliveryDecal.rotation.x = -Math.PI / 2;
  deliveryDecal.position.set(DELIVERY_CONFIG.spot.x, 0.024, DELIVERY_CONFIG.spot.z);
  deliveryDecal.renderOrder = 1;
  root.add(deliveryDecal);

  const restockTex = createRestockZoneTexture();
  const restockDecalMat = new THREE.MeshBasicMaterial({
    map: restockTex,
    transparent: true,
    opacity: 0.86,
    depthWrite: false,
    toneMapped: false,
    fog: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const restockDecal = new THREE.Mesh(
    new THREE.PlaneGeometry(DELIVERY_CONFIG.restockDecalWidth, DELIVERY_CONFIG.restockDecalHeight),
    restockDecalMat,
  );
  restockDecal.rotation.x = -Math.PI / 2;
  restockDecal.position.set(ZONES.storageStation.x, 0.151, ZONES.storageStation.z);
  restockDecal.renderOrder = 1;
  root.add(restockDecal);

  // Pooled stylized cardboard crates (no per-frame geometry/material allocation).
  const SIDEWALK_TOP_Y = 0.026;
  const deliveryGridSlots = DELIVERY_CONFIG.gridColumns * DELIVERY_CONFIG.gridRows;
  const boxBodyGeom = new THREE.BoxGeometry(
    DELIVERY_CONFIG.boxWidth,
    DELIVERY_CONFIG.boxHeight,
    DELIVERY_CONFIG.boxDepth,
  );
  const boxTapeGeom = new THREE.BoxGeometry(
    0.11,
    0.014,
    DELIVERY_CONFIG.boxDepth + 0.02,
  );
  const boxLabelGeom = new THREE.PlaneGeometry(
    DELIVERY_CONFIG.boxWidth * 0.66,
    DELIVERY_CONFIG.boxHeight * 0.58,
  );
  const boxBodyMat = new THREE.MeshStandardMaterial({ color: 0xc48a4f, roughness: 0.86, metalness: 0 });
  const boxTapeMat = new THREE.MeshStandardMaterial({ color: 0xf0d29b, roughness: 0.58, metalness: 0 });

  const boxLabelTextures = new Map<InventoryKey, THREE.CanvasTexture>();
  for (const key of Object.keys(INVENTORY_SHORT_LABELS) as InventoryKey[]) {
    boxLabelTextures.set(key, createDeliveryBoxLabelTexture(INVENTORY_SHORT_LABELS[key]));
  }

  interface PooledDeliveryBox {
    group: THREE.Group;
    labelMat: THREE.MeshBasicMaterial;
    lastKey: string;
  }
  const pooledDeliveryBoxes: PooledDeliveryBox[] = [];
  for (let i = 0; i < DELIVERY_CONFIG.maxBoxes; i += 1) {
    const group = new THREE.Group();
    const body = new THREE.Mesh(boxBodyGeom, boxBodyMat);
    body.position.y = DELIVERY_CONFIG.boxHeight / 2;
    body.castShadow = true;
    body.receiveShadow = true;

    const tape = new THREE.Mesh(boxTapeGeom, boxTapeMat);
    tape.position.set(0, DELIVERY_CONFIG.boxHeight + 0.002, 0);

    const labelMat = new THREE.MeshBasicMaterial({
      map: boxLabelTextures.get('cups') ?? null,
      transparent: true,
    });
    const frontLabel = new THREE.Mesh(boxLabelGeom, labelMat);
    frontLabel.position.set(0, DELIVERY_CONFIG.boxHeight * 0.5, DELIVERY_CONFIG.boxDepth / 2 + 0.004);
    const sideLabel = new THREE.Mesh(boxLabelGeom, labelMat);
    sideLabel.rotation.y = Math.PI / 2;
    sideLabel.position.set(DELIVERY_CONFIG.boxWidth / 2 + 0.004, DELIVERY_CONFIG.boxHeight * 0.5, 0);

    group.add(body, tape, frontLabel, sideLabel);
    group.visible = false;
    root.add(group);
    pooledDeliveryBoxes.push({ group, labelMat, lastKey: '' });
  }

  // Animated golden beacon above the Delivery Spot while boxes are waiting.
  const beaconGlowTex = createGoldenGlowTexture();
  const beaconGroup = new THREE.Group();
  beaconGroup.position.set(DELIVERY_CONFIG.spot.x, SIDEWALK_TOP_Y, DELIVERY_CONFIG.spot.z);
  const beaconGlowMat = new THREE.SpriteMaterial({
    map: beaconGlowTex,
    transparent: true,
    opacity: 0.45,
    depthWrite: false,
    toneMapped: false,
    fog: false,
    blending: THREE.AdditiveBlending,
  });
  const beaconGlow = new THREE.Sprite(beaconGlowMat);
  beaconGlow.scale.set(2.05, 2.05, 1);
  beaconGlow.position.y = 1.55;
  const beaconArrowMat = new THREE.MeshStandardMaterial({
    color: 0xfacc15,
    emissive: 0xf59e0b,
    emissiveIntensity: 0.9,
    roughness: 0.32,
  });
  const beaconArrow = new THREE.Group();
  const arrowShaft = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.3, 0.16), beaconArrowMat);
  arrowShaft.position.y = 0.18;
  const arrowHead = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.34, 4), beaconArrowMat);
  arrowHead.rotation.x = Math.PI;
  arrowHead.position.y = -0.14;
  beaconArrow.add(arrowShaft, arrowHead);
  beaconArrow.position.y = 2.25;
  const beaconRingMat = new THREE.MeshBasicMaterial({
    color: 0xfde047,
    transparent: true,
    opacity: 0.55,
    side: THREE.DoubleSide,
    depthWrite: false,
    toneMapped: false,
    fog: false,
    blending: THREE.AdditiveBlending,
  });
  const beaconRing = new THREE.Mesh(new THREE.RingGeometry(0.55, 0.75, 32), beaconRingMat);
  beaconRing.rotation.x = -Math.PI / 2;
  beaconRing.position.y = 0.03;
  beaconGroup.add(beaconGlow, beaconArrow, beaconRing);
  beaconGroup.visible = false;
  root.add(beaconGroup);

  applyWorldScaleUVs(root);

  let lastDeliveryHash = 0;
  let restockHighlighted = false;

  return {
    root,
    pcClickTargets,
    updateCafeName: (cafeName: string) => {
      if (storefrontSignMat.map) storefrontSignMat.map.dispose();
      storefrontSignMat.map = createStorefrontSignTexture(cafeName);
      storefrontSignMat.emissiveMap = storefrontSignMat.map;
      storefrontSignMat.needsUpdate = true;

      if (menuBoardMat.map) menuBoardMat.map.dispose();
      menuBoardMat.map = createMenuBoardTexture(cafeName);
      menuBoardMat.emissiveMap = menuBoardMat.map;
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
    syncDelivery: (boxes: DeliveryBox[], restockHighlight: boolean) => {
      restockHighlighted = restockHighlight;
      let hash = 2166136261 ^ boxes.length;
      for (const box of boxes) {
        for (let i = 0; i < box.id.length; i += 1) {
          hash = Math.imul(hash ^ box.id.charCodeAt(i), 16777619);
        }
        for (let i = 0; i < box.inventoryKey.length; i += 1) {
          hash = Math.imul(hash ^ box.inventoryKey.charCodeAt(i), 16777619);
        }
        hash = Math.imul(hash ^ box.slotIndex, 16777619);
        hash = Math.imul(hash ^ box.quantity, 16777619);
      }
      if (hash === lastDeliveryHash) return;
      lastDeliveryHash = hash;

      for (const pooled of pooledDeliveryBoxes) pooled.group.visible = false;
      const slotCounts = new Array<number>(deliveryGridSlots).fill(0);
      const limit = Math.min(boxes.length, pooledDeliveryBoxes.length);
      for (let i = 0; i < limit; i += 1) {
        const box = boxes[i];
        const pooled = pooledDeliveryBoxes[i];
        if (!box || !pooled) continue;
        const slot = Math.max(0, Math.min(deliveryGridSlots - 1, box.slotIndex));
        const layer = slotCounts[slot] ?? 0;
        slotCounts[slot] = layer + 1;
        const col = slot % DELIVERY_CONFIG.gridColumns;
        const row = Math.floor(slot / DELIVERY_CONFIG.gridColumns);
        const x =
          DELIVERY_CONFIG.spot.x +
          (col - (DELIVERY_CONFIG.gridColumns - 1) / 2) * DELIVERY_CONFIG.gridSpacingX +
          DELIVERY_CONFIG.gridOffsetX;
        const z =
          DELIVERY_CONFIG.spot.z +
          (row - (DELIVERY_CONFIG.gridRows - 1) / 2) * DELIVERY_CONFIG.gridSpacingZ +
          DELIVERY_CONFIG.gridOffsetZ;
        const y = SIDEWALK_TOP_Y + layer * (DELIVERY_CONFIG.boxHeight + DELIVERY_CONFIG.stackGapY);
        pooled.group.position.set(x, y, z);
        pooled.group.visible = true;
        if (pooled.lastKey !== box.inventoryKey) {
          pooled.lastKey = box.inventoryKey;
          pooled.labelMat.map = boxLabelTextures.get(box.inventoryKey) ?? null;
          pooled.labelMat.needsUpdate = true;
        }
      }
      beaconGroup.visible = boxes.length > 0;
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

      if (beaconGroup.visible) {
        beaconArrow.position.y = 2.25 + Math.sin(elapsed * 2.8) * 0.12;
        const glowPulse = 0.42 + Math.sin(elapsed * 3.6) * 0.14;
        beaconGlowMat.opacity = glowPulse;
        const glowSize = 2.0 + Math.sin(elapsed * 3.6) * 0.18;
        beaconGlow.scale.set(glowSize, glowSize, 1);
        beaconRingMat.opacity = 0.34 + (0.5 + 0.5 * Math.sin(elapsed * 2.6)) * 0.34;
        const ringScale = 1 + ((elapsed * 0.85) % 1) * 0.42;
        beaconRing.scale.setScalar(ringScale);
      }
      if (restockHighlighted) {
        const restockPulse = 0.5 + 0.5 * Math.sin(elapsed * 4.4);
        restockDecalMat.opacity = 0.84 + restockPulse * 0.16;
        restockDecalMat.color.setHex(restockPulse > 0.5 ? 0x7dd3fc : 0xbae6fd);
      } else {
        restockDecalMat.opacity = 0.84;
        restockDecalMat.color.setHex(0xffffff);
      }

      glassSheen.value = 0.5 + Math.sin(elapsed * 0.35) * 0.08;
      kitchen.updateAmbient(dt, elapsed, slots);
    },
    dispose: () => {
      const geometries = new Set<THREE.BufferGeometry>();
      const materials = new Set<THREE.Material>();
      const textures = new Set<THREE.Texture>();
      const collectMaterial = (mat: THREE.Material | THREE.Material[] | undefined): void => {
        if (!mat) return;
        const list = Array.isArray(mat) ? mat : [mat];
        for (const m of list) {
          materials.add(m);
          const map = (m as THREE.MeshBasicMaterial).map;
          if (map) textures.add(map);
        }
      };
      root.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          if (obj.geometry) geometries.add(obj.geometry);
          collectMaterial(obj.material);
        } else if (obj instanceof THREE.Sprite) {
          collectMaterial(obj.material);
        }
      });
      for (const tex of boxLabelTextures.values()) textures.add(tex);
      for (const tex of textures) tex.dispose();
      for (const mat of materials) mat.dispose();
      for (const geom of geometries) geom.dispose();
      disposeProceduralMaterials();
    },
  };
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
  box.receiveShadow = true;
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