import type {
  CafeStaffRole,
  DeskSpot,
  InventoryKey,
  OfficeWorkerTier,
  OwnerUpgradeId,
  SeatSpot,
} from './types.ts';

export const WORLD = {
  minX: -10,
  maxX: 10,
  minZ: -9,
  maxZ: 9,
  floor1Y: 0,
  floor2Y: 4.2,
  wallHeight: 8.1,
  wallThickness: 0.35,
  stairMinX: -9.45,
  stairMaxX: -6.75,
  stairStartZ: 2.5,
  stairEndZ: -4.3,
  mezzanineEdgeZ: -0.5,
  doorMinX: -2.1,
  doorMaxX: 2.1,
  doorZ: 9,
  playerRadius: 0.42,
} as const;

export const ZONES = {
  spawnPoint: { x: 0, y: 0, z: 7.3 },
  customerEntry: { x: 0, z: 12.2 },
  counterFront: { x: -1.0, z: -0.2 },
  counterBehind: { x: -1.0, z: -2.65 },
  espressoStation: { x: -0.8, z: -4.55 },
  assemblyStation: { x: 2.35, z: -7.1 },
  trashBin: { x: -4.45, z: -7.1 },
  prepRack: { x: -5.55, z: -7.1 },
  storageStation: { x: 7.0, z: -5.0 },
  officePc: { x: 6.1, y: WORLD.floor2Y, z: -5.5 },
  officePcInteract: { x: 6.1, y: WORLD.floor2Y, z: -4.25 },
  ownerSeat: { x: 6.1, y: WORLD.floor2Y, z: -6.48 },
  ownerStand: { x: 5.05, y: WORLD.floor2Y, z: -6.85 },
  cashierSeat: { x: -3.15, y: 0, z: -2.78 },
  cashierStand: { x: -3.15, y: 0, z: -3.72 },
  cashierDesk: { x: -3.15, z: -2.12 },
  cleanerHome: { x: 4.2, z: 4.4 },
} as const;

/** Step 18A: glass owner's cabin on Floor 2 with a clear front doorway. */
export const OWNER_CABIN = {
  minX: 2.4,
  maxX: 9.0,
  minZ: -8.0,
  maxZ: -3.0,
  height: 2.75,
  doorMinX: 5.0,
  doorMaxX: 7.2,
  wallThickness: 0.16,
} as const;

/** Step 18A: Owner Skills tuning. Lv.1 is the starting baseline; Lv.5 is max. */
export const OWNER_UPGRADE_MAX_LEVEL = 5;
export const OWNER_UPGRADE_BONUS_PER_LEVEL = 0.1;
export const OWNER_UPGRADE_COSTS: Record<OwnerUpgradeId, readonly number[]> = {
  speed: [160, 300, 520, 800],
  work: [140, 260, 450, 720],
};
/** Step 18A: staff shift ends at 6:00 PM so everyone can walk home together. */
export const SHIFT_END_MINUTES = 18 * 60;

export const KITCHEN_SLOT_COORDS = {
  'fryer-1': { x: -3.28, z: -8.18, standZ: -7.05 },
  'fryer-2': { x: -2.32, z: -8.18, standZ: -7.05 },
  'grill-1': { x: -0.82, z: -8.18, standZ: -7.05 },
  'grill-2': { x: 0.22, z: -8.18, standZ: -7.05 },
} as const;

export const SEAT_SPOTS: readonly SeatSpot[] = [
  {
    id: 0,
    label: 'Window Booth W',
    x: -5.2,
    z: 6.7,
    facingYaw: 0,
    tableX: -5.2,
    tableZ: 5.75,
    tableY: 0.74,
    style: 'booth',
  },
  {
    id: 1,
    label: 'Window Booth E',
    x: 2.9,
    z: 6.7,
    facingYaw: 0,
    tableX: 2.9,
    tableZ: 5.75,
    tableY: 0.74,
    style: 'booth',
  },
  {
    id: 2,
    label: 'Bistro Table A',
    x: -4.3,
    z: 2.6,
    facingYaw: Math.PI / 2,
    tableX: -3.35,
    tableZ: 2.6,
    tableY: 0.74,
    style: 'bistro',
  },
  {
    id: 3,
    label: 'Bistro Table B',
    x: 2.2,
    z: 2.6,
    facingYaw: -Math.PI / 2,
    tableX: 1.25,
    tableZ: 2.6,
    tableY: 0.74,
    style: 'bistro',
  },
  {
    id: 4,
    label: 'Lounge Chair S',
    x: 6.9,
    z: 6.1,
    facingYaw: -Math.PI * 0.65,
    tableX: 5.85,
    tableZ: 5.45,
    tableY: 0.56,
    style: 'lounge',
  },
  {
    id: 5,
    label: 'Lounge Chair N',
    x: 7.4,
    z: 2.7,
    facingYaw: -Math.PI * 0.5,
    tableX: 6.25,
    tableZ: 2.7,
    tableY: 0.56,
    style: 'lounge',
  },
  {
    id: 6,
    label: 'Front Glass Bar',
    x: 6.8,
    z: -0.35,
    facingYaw: -Math.PI / 2,
    tableX: 5.85,
    tableZ: -0.35,
    tableY: 0.92,
    style: 'bar',
  },
] as const;

export const OFFICE_DESK_SPOTS: readonly DeskSpot[] = [
  { index: 0, label: 'Growth Desk A', x: -3.5, z: -6.55, facingYaw: 0, unlockCost: 0 },
  { index: 1, label: 'Growth Desk B', x: -0.5, z: -6.55, facingYaw: 0, unlockCost: 140 },
  { index: 2, label: 'Strategy Desk C', x: -3.5, z: -2.75, facingYaw: Math.PI, unlockCost: 240 },
  { index: 3, label: 'Executive Pod D', x: -0.5, z: -2.75, facingYaw: Math.PI, unlockCost: 360 },
] as const;

export const ESPRESSO_MACHINE_SLOTS: readonly { x: number; z: number }[] = [
  { x: -2.9, z: -5.45 },
  { x: -1.4, z: -5.45 },
  { x: 0.1, z: -5.45 },
  { x: 1.6, z: -5.45 },
] as const;

export const SERVING_TRAY_CAPACITIES = [1, 2, 3, 4] as const;
export const SERVING_TRAY_UPGRADE_COSTS = [120, 280, 550] as const;
export const SERVING_TRAY_MAX_LEVEL = SERVING_TRAY_CAPACITIES.length - 1;

export const DELIVERY_CONFIG = {
  /** Exterior sidewalk apron clear of the entrance, customer lane, and planters. */
  spot: { x: 4.45, z: 12.0 },
  maxBoxes: 10,
  pickupRadius: 2.25,
  restockRadius: 2.4,
  gridColumns: 2,
  gridRows: 2,
  maxStack: 3,
  boxWidth: 0.58,
  boxHeight: 0.44,
  boxDepth: 0.46,
  gridSpacingX: 0.66,
  gridSpacingZ: 0.54,
  gridOffsetX: 0,
  gridOffsetZ: -0.12,
  stackGapY: 0.012,
  deliveryDecalWidth: 2.5,
  deliveryDecalDepth: 2.3,
  restockDecalWidth: 1.95,
  restockDecalHeight: 1.55,
} as const;

/** Step 10: Cash Register checkout tuning. */
export const CHECKOUT_BONUS_RATE = 0.30;
export const REGISTER_BILL_DENOMINATIONS = [1, 5, 10, 20] as const;
/** How long a seated guest enjoys their meal before lining up to pay. */
export const CHECKOUT_EAT_MIN_SEC = 4.2;
export const CHECKOUT_EAT_MAX_SEC = 5.8;
/** Hired waiter/order-manager auto-clears queued checkouts one at a time after this delay. */
export const CHECKOUT_STAFF_AUTO_DELAY_SEC = 6.0;
/** World anchor for the register checkout floating popup and overhead $ beacon. */
export const REGISTER_SPOT = {
  x: -1.0,
  z: -1.45,
  popupX: -1.0,
  popupY: 2.35,
  popupZ: -1.15,
  beaconX: -1.0,
  beaconY: 2.78,
  beaconZ: -0.12,
} as const;

/** Step 11: Service Streak & Tip Combo Multiplier tuning. */
export const COMBO_WINDOW_SECONDS = 28;
export const COMBO_BASE_TIP_RATE = 0.1;
export const COMBO_REGISTER_EXTEND_SECONDS = 6;

/** Step 17: Rewarded ad placements tuning (opt-in boosts, bonuses, cooldowns). */
export const REWARD_BOOST_DURATION_SEC = 120;
export const REWARD_BOOST_MULTIPLIER = 1.5;
/** Extra cooldown after the 2-minute boost ends before it can be claimed again. */
export const REWARD_BOOST_COOLDOWN_AFTER_SEC = 60;
export const REWARD_CASH_BONUS_AMOUNT = 100;
export const REWARD_CASH_BONUS_COOLDOWN_SEC = 120;
export const REWARD_RESTOCK_COOLDOWN_SEC = 180;
/** Upper bound used when sanitizing persisted cooldown timestamps. */
export const REWARD_MAX_COOLDOWN_HORIZON_SEC = 600;

export interface ComboTierDef {
  minStreak: number;
  multiplier: number;
  label: string;
}

export const COMBO_TIERS: readonly ComboTierDef[] = [
  { minStreak: 9, multiplier: 5, label: 'On Fire!' },
  { minStreak: 6, multiplier: 4, label: 'Rush Hour' },
  { minStreak: 4, multiplier: 3, label: 'Hot Streak' },
  { minStreak: 2, multiplier: 2, label: 'Warming Up' },
  { minStreak: 0, multiplier: 1, label: '' },
] as const;

export const INVENTORY_SHORT_LABELS: Record<InventoryKey, string> = {
  cups: 'Cups',
  coffeePowder: 'Beans',
  milk: 'Milk',
  sugar: 'Sugar',
  rawFries: 'Fries',
  rawPatties: 'Patties',
  buns: 'Buns',
  coffeeMachines: 'Espresso',
};

export const INVENTORY_CATALOG: Record<
  InventoryKey,
  {
    label: string;
    packSize: number;
    cost: number;
    lowThreshold: number;
    maxCount: number;
    unit: string;
    description: string;
  }
> = {
  cups: {
    label: 'Paper Cups',
    packSize: 20,
    cost: 18,
    lowThreshold: 8,
    maxCount: 200,
    unit: 'cups',
    description: 'Branded double-wall takeaway cups.',
  },
  coffeePowder: {
    label: 'Espresso Beans',
    packSize: 15,
    cost: 28,
    lowThreshold: 6,
    maxCount: 150,
    unit: 'shots',
    description: 'Single-origin medium roast beans.',
  },
  milk: {
    label: 'Steamed Milk',
    packSize: 15,
    cost: 22,
    lowThreshold: 6,
    maxCount: 150,
    unit: 'pours',
    description: 'Chilled barista-grade whole milk.',
  },
  sugar: {
    label: 'Cane Sugar',
    packSize: 20,
    cost: 12,
    lowThreshold: 6,
    maxCount: 200,
    unit: 'packs',
    description: 'Fine golden syrup & sugar packs.',
  },
  rawFries: {
    label: 'Raw Fries',
    packSize: 20,
    cost: 16,
    lowThreshold: 6,
    maxCount: 150,
    unit: 'baskets',
    description: 'Hand-cut potato baskets for the twin fryer.',
  },
  rawPatties: {
    label: 'Burger Patties',
    packSize: 15,
    cost: 26,
    lowThreshold: 5,
    maxCount: 120,
    unit: 'patties',
    description: 'Seasoned café-blend patties for the flat-top grill.',
  },
  buns: {
    label: 'Brioche Buns',
    packSize: 15,
    cost: 14,
    lowThreshold: 5,
    maxCount: 120,
    unit: 'buns',
    description: 'Toasted artisan buns for the assembly counter.',
  },
  coffeeMachines: {
    label: 'Espresso Machine',
    packSize: 1,
    cost: 190,
    lowThreshold: 0,
    maxCount: 4,
    unit: 'units',
    description: 'Adds a placed counter machine & boosts brew speed.',
  },
};

export const CAFE_STAFF_CATALOG: Record<
  CafeStaffRole,
  {
    name: string;
    roleLabel: string;
    hireCost: number;
    wagePerMinute: number;
    badgeColor: string;
    uniformHex: number;
    accentHex: number;
    summary: string;
  }
> = {
  orderManager: {
    name: 'Aarav',
    roleLabel: 'Order Manager',
    hireCost: 95,
    wagePerMinute: 6,
    badgeColor: '#0d9488',
    uniformHex: 0x0f766e,
    accentHex: 0x99f6e4,
    summary: 'Greets seated guests and takes orders automatically.',
  },
  cook: {
    name: 'Maya',
    roleLabel: 'Head Barista',
    hireCost: 115,
    wagePerMinute: 8,
    badgeColor: '#d97706',
    uniformHex: 0xb45309,
    accentHex: 0xfde68a,
    summary: 'Brews queued espresso orders using active machines.',
  },
  waiter: {
    name: 'Leo',
    roleLabel: 'Server / Waiter',
    hireCost: 85,
    wagePerMinute: 5,
    badgeColor: '#2563eb',
    uniformHex: 0x1d4ed8,
    accentHex: 0xbfdbfe,
    summary: 'Delivers ready drinks straight to seated tables.',
  },
  cleaner: {
    name: 'Zoya',
    roleLabel: 'Floor Cleaner',
    hireCost: 70,
    wagePerMinute: 4,
    badgeColor: '#059669',
    uniformHex: 0x047857,
    accentHex: 0xa7f3d0,
    summary: 'Wipes finished tables to keep tips & popularity high.',
  },
};

export const OFFICE_WORKER_CATALOG: Record<
  OfficeWorkerTier,
  {
    name: string;
    title: string;
    hireCost: number;
    popularityBonus: number;
    profitMultiplierBonus: number;
    suitHex: number;
    accentHex: number;
    gender: 'male' | 'female';
    summary: string;
  }
> = {
  analyst: {
    name: 'Rohan (MBA)',
    title: 'Growth Analyst',
    hireCost: 160,
    popularityBonus: 14,
    profitMultiplierBonus: 0.15,
    suitHex: 0x334155,
    accentHex: 0x38bdf8,
    gender: 'male',
    summary: 'Optimizes pricing & local search visibility.',
  },
  strategist: {
    name: 'Ananya (MBA)',
    title: 'Brand Strategist',
    hireCost: 220,
    popularityBonus: 22,
    profitMultiplierBonus: 0.22,
    suitHex: 0x581c87,
    accentHex: 0xe879f9,
    gender: 'female',
    summary: 'Boosts café hype and repeat customer traffic.',
  },
  operations: {
    name: 'Kabir (MBA)',
    title: 'Ops Manager',
    hireCost: 290,
    popularityBonus: 12,
    profitMultiplierBonus: 0.34,
    suitHex: 0x1e3a5f,
    accentHex: 0x34d399,
    gender: 'male',
    summary: 'Improves margins & order turnaround efficiency.',
  },
  vp: {
    name: 'Nadia (MBA)',
    title: 'VP of Growth',
    hireCost: 390,
    popularityBonus: 30,
    profitMultiplierBonus: 0.48,
    suitHex: 0x7f1d1d,
    accentHex: 0xfbbf24,
    gender: 'female',
    summary: 'Unlocks flagship café buzz & premium pricing.',
  },
};

export const MENU_DRINKS: readonly { name: string; basePrice: number }[] = [
  { name: 'Flat White', basePrice: 12 },
  { name: 'Vanilla Latte', basePrice: 14 },
  { name: 'Cappuccino', basePrice: 11 },
  { name: 'Caramel Mocha', basePrice: 15 },
  { name: 'Cortado', basePrice: 10 },
  { name: 'Iced Americano', basePrice: 11 },
] as const;

export const STORAGE_KEY = 'brew_heights_cafe_save_v1';
