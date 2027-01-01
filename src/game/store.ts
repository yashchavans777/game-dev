import { soundManager } from './audio.ts';
import {
  CAFE_STAFF_CATALOG,
  CHECKOUT_BONUS_RATE,
  CHECKOUT_EAT_MAX_SEC,
  CHECKOUT_EAT_MIN_SEC,
  CHECKOUT_STAFF_AUTO_DELAY_SEC,
  COMBO_BASE_TIP_RATE,
  COMBO_REGISTER_EXTEND_SECONDS,
  COMBO_TIERS,
  COMBO_WINDOW_SECONDS,
  DELIVERY_CONFIG,
  INVENTORY_CATALOG,
  INVENTORY_SHORT_LABELS,
  MENU_DRINKS,
  OFFICE_DESK_SPOTS,
  OFFICE_WORKER_CATALOG,
  OWNER_UPGRADE_BONUS_PER_LEVEL,
  OWNER_UPGRADE_COSTS,
  OWNER_UPGRADE_MAX_LEVEL,
  REGISTER_SPOT,
  REWARD_BOOST_COOLDOWN_AFTER_SEC,
  REWARD_BOOST_DURATION_SEC,
  REWARD_BOOST_MULTIPLIER,
  REWARD_CASH_BONUS_AMOUNT,
  REWARD_CASH_BONUS_COOLDOWN_SEC,
  REWARD_RESTOCK_COOLDOWN_SEC,
  SEAT_SPOTS,
  SERVING_TRAY_CAPACITIES,
  SERVING_TRAY_MAX_LEVEL,
  SERVING_TRAY_UPGRADE_COSTS,
  SHIFT_END_MINUTES,
  WORLD,
  ZONES,
  type ComboTierDef,
} from './constants.ts';
import { ProfileCloudManager } from './authCloud.ts';
import {
  QUEST_LIST,
  getQuestHudState,
  type QuestDefinition,
  type QuestProgressMetrics,
} from './quests.ts';
import type {
  AssemblyBoardState,
  CafeHudSnapshot,
  CafeStaffMember,
  CafeStaffRole,
  CafeToast,
  CameraMode,
  CarriedItem,
  CarriedItemQuality,
  CharacterGender,
  CheckoutMode,
  CookingPhase,
  CookingSlot,
  CookingSlotId,
  CookedItemQuality,
  CustomerEntity,
  CustomerOrder,
  DaySummary,
  DeliveryBox,
  EspressoDisplayState,
  FeedbackEvent,
  GamePhase,
  GrillQuality,
  HeldItemKind,
  HeldTrayContents,
  InteractionPrompt,
  InventoryKey,
  InventoryState,
  KitchenHoldingState,
  OfficePcTabData,
  OfficeWorker,
  OfficeWorkerTier,
  OrderTicketType,
  OwnerUpgradeId,
  OwnerUpgradeInfo,
  PendingCheckout,
  PersistedCafeData,
  SeatRuntime,
  ServingTrayUpgradeInfo,
} from './types.ts';

const SHIRT_PALETTE = [0x3b82f6, 0xec4899, 0x10b981, 0xf59e0b, 0x8b5cf6, 0xef4444, 0x0ea5e9] as const;
const HAIR_PALETTE = [0x1f2937, 0x451a03, 0x78350f, 0x292524, 0x57331e] as const;
const SKIN_PALETTE = [0xf2c6a0, 0xe0ac82, 0xc68b59, 0xf6d5b8, 0xa86f44] as const;

const DAY_OPEN_MINUTES = 9 * 60;
const DAY_CLOSE_MINUTES = 22 * 60;
const CLOCK_MINUTES_PER_REAL_SEC = 4.2;
const COOK_DURATION_SEC = 8.0;
const BURN_GRACE_SEC = 10.0;
const GRILL_RATE_PER_SEC = 16.5;
const GRILL_GOOD_TEMP = 68;
const GRILL_OVER_TEMP = 102;
const GRILL_BURN_TEMP = 122;
const PERFECT_READY_FRACTION = 0.6;
const PERFECT_TIP_BONUS_RATE = 0.25;
const PERFECT_BONUS_XP = 5;
const MAX_PENDING_CHECKOUTS = 32;

interface CommuteWaypoint {
  x: number;
  z: number;
  y?: number;
}

/** Step 18A: front-door routes for morning arrivals and 6:00 PM walk-home. */
const STAFF_ARRIVE_ROUTES: Record<CafeStaffRole, readonly CommuteWaypoint[]> = {
  orderManager: [
    { x: 0, z: 9.35 },
    { x: 0.7, z: 6.6 },
    { x: 3.0, z: -0.2 },
    { x: 2.9, z: -3.35 },
    { x: ZONES.counterBehind.x, z: ZONES.counterBehind.z },
  ],
  cook: [
    { x: -0.5, z: 9.35 },
    { x: 0.7, z: 6.7 },
    { x: 3.0, z: -0.2 },
    { x: 2.9, z: -3.35 },
    { x: ZONES.espressoStation.x, z: ZONES.espressoStation.z },
  ],
  waiter: [
    { x: 0.2, z: 9.35 },
    { x: 0.2, z: 5.4 },
    { x: -1.8, z: 0.7 },
  ],
  cleaner: [
    { x: 0.9, z: 9.35 },
    { x: 2.4, z: 7.6 },
    { x: ZONES.cleanerHome.x, z: ZONES.cleanerHome.z },
  ],
};

const STAFF_LEAVE_ROUTES: Record<CafeStaffRole, readonly CommuteWaypoint[]> = {
  orderManager: [
    { x: 2.9, z: -3.35 },
    { x: 3.0, z: -0.2 },
    { x: 0.7, z: 6.7 },
    { x: 0, z: 9.35 },
    { x: -1.8, z: 12.1 },
    { x: -8.5, z: 12.1 },
  ],
  cook: [
    { x: 2.9, z: -3.35 },
    { x: 3.0, z: -0.2 },
    { x: 0.7, z: 6.7 },
    { x: 0, z: 9.35 },
    { x: -1.4, z: 12.55 },
    { x: -10.5, z: 12.55 },
  ],
  waiter: [
    { x: 0.4, z: 5.2 },
    { x: 0.1, z: 9.35 },
    { x: -0.9, z: 12.7 },
    { x: -9.5, z: 12.7 },
  ],
  cleaner: [
    { x: 2.2, z: 7.4 },
    { x: 0.7, z: 9.35 },
    { x: 2.2, z: 12.7 },
    { x: 10.5, z: 12.7 },
  ],
};

/** Step 18A: morning sidewalk spawn points just outside the front door. */
const STAFF_SPAWN_POINTS: Record<CafeStaffRole, CommuteWaypoint> = {
  orderManager: { x: -2.6, z: 12.05 },
  cook: { x: 2.7, z: 12.05 },
  waiter: { x: -1.2, z: 12.35 },
  cleaner: { x: 1.7, z: 12.45 },
};

/** Office commuters climb the west staircase; final desk is dynamic per worker. */
const OFFICE_ARRIVE_ROUTE: readonly CommuteWaypoint[] = [
  { x: 0, y: 0, z: 12.2 },
  { x: 0, y: 0, z: 9.35 },
  { x: 0, y: 0, z: 8.3 },
  { x: -8.1, y: 0, z: 3.2 },
  { x: -8.1, y: 0, z: WORLD.stairStartZ },
  { x: -8.1, y: WORLD.floor2Y, z: WORLD.stairEndZ },
  { x: -6.45, y: WORLD.floor2Y, z: -4.95 },
];

const OFFICE_LEAVE_ROUTE: readonly CommuteWaypoint[] = [
  { x: -6.45, y: WORLD.floor2Y, z: -4.95 },
  { x: -8.1, y: WORLD.floor2Y, z: WORLD.stairEndZ },
  { x: -8.1, y: 0, z: WORLD.stairStartZ },
  { x: -8.1, y: 0, z: 3.2 },
  { x: 0, y: 0, z: 8.3 },
  { x: 0, y: 0, z: 9.35 },
  { x: 0, y: 0, z: 12.25 },
];

interface PendingBillInfo {
  orderLabel: string;
  billDue: number;
  perfectBonusIncluded: number;
  comboBonusIncluded: number;
  comboMultiplier: number;
  tipIncluded: number;
  seatIndex?: number;
}

/** Next clean whole-dollar tender strictly above the bill, so changeDue is always positive. */
function computeCashTendered(billDue: number): number {
  const safe = Math.max(1, Math.ceil(billDue));
  if (safe < 5) return 5;
  if (safe < 10) return 10;
  if (safe < 20) return 20;
  if (safe < 50) return 50;
  return (Math.floor(safe / 50) + 1) * 50;
}

const INVENTORY_KEY_LIST: readonly InventoryKey[] = [
  'cups',
  'coffeePowder',
  'milk',
  'sugar',
  'rawFries',
  'rawPatties',
  'buns',
  'coffeeMachines',
];

function isInventoryKey(value: unknown): value is InventoryKey {
  return typeof value === 'string' && (INVENTORY_KEY_LIST as readonly string[]).includes(value);
}

function createEmptyInboundCounts(): Record<InventoryKey, number> {
  return {
    cups: 0,
    coffeePowder: 0,
    milk: 0,
    sugar: 0,
    rawFries: 0,
    rawPatties: 0,
    buns: 0,
    coffeeMachines: 0,
  };
}

type StoreListener = () => void;

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function formatClock(totalMinutes: number): string {
  const clamped = Math.floor(totalMinutes) % (24 * 60);
  const hours24 = Math.floor(clamped / 60);
  const mins = clamped % 60;
  const suffix = hours24 >= 12 ? 'PM' : 'AM';
  const hours12 = hours24 % 12 === 0 ? 12 : hours24 % 12;
  return `${String(hours12).padStart(2, '0')}:${String(mins).padStart(2, '0')} ${suffix}`;
}

export function computeGrillQuality(
  sideACook: number,
  sideBCook: number,
  isFlipped: boolean,
): GrillQuality {
  if (sideACook >= 122 || sideBCook >= 122) return 'burnt';
  if (sideACook >= 102 || sideBCook >= 102) return 'overcooked';
  if (isFlipped && sideACook >= 68 && sideBCook >= 68) return 'good';
  if (sideACook >= 20 || sideBCook >= 20) return 'undercooked';
  return 'raw';
}

function emptyAssemblyBoard(): AssemblyBoardState {
  return {
    hasWrapper: false,
    hasBun: false,
    hasPatty: false,
    pattyQuality: 'raw',
    pattyPerfect: false,
    hasFries: false,
    friesPerfect: false,
    hasCoffee: false,
    coffeePerfect: false,
  };
}

function createInitialCookingSlots(): CookingSlot[] {
  const definitions: ReadonlyArray<{
    id: CookingSlotId;
    station: 'fryer' | 'grill';
    label: string;
  }> = [
    { id: 'fryer-1', station: 'fryer', label: 'Fryer 1' },
    { id: 'fryer-2', station: 'fryer', label: 'Fryer 2' },
    { id: 'grill-1', station: 'grill', label: 'Grill 1' },
    { id: 'grill-2', station: 'grill', label: 'Grill 2' },
  ];
  return definitions.map(({ id, station, label }) => ({
    id,
    station,
    label,
    state: 'idle',
    elapsed: 0,
    duration: COOK_DURATION_SEC,
    burnElapsed: 0,
    burnDuration: BURN_GRACE_SEC,
    flipped: false,
    sideACook: 0,
    isFlipped: false,
    sideBCook: 0,
    quality: 'raw',
    progress: 0,
    phase: 'idle',
    itemQuality: 'normal',
  }));
}

function refreshSlotArcadeState(slot: CookingSlot): void {
  let phase: CookingPhase = 'idle';
  let progress = 0;
  let itemQuality: CookedItemQuality = 'normal';

  if (slot.state === 'burnt' || slot.quality === 'burnt') {
    phase = 'burnt';
    progress = 0;
    itemQuality = 'burnt';
  } else if (slot.state === 'idle') {
    phase = 'idle';
    progress = 0;
    itemQuality = 'normal';
  } else if (slot.station === 'fryer') {
    if (slot.state === 'cooking') {
      phase = 'cooking';
      progress = clamp(slot.elapsed / Math.max(slot.duration, 0.001), 0, 1);
      itemQuality = 'normal';
    } else if (slot.state === 'ready') {
      const readyRatio = clamp(slot.burnElapsed / Math.max(slot.burnDuration, 0.001), 0, 1);
      if (readyRatio < PERFECT_READY_FRACTION) {
        phase = 'perfect';
        progress = 1;
        itemQuality = 'perfect';
      } else {
        phase = 'warning';
        progress = clamp(
          1 - (readyRatio - PERFECT_READY_FRACTION) / (1 - PERFECT_READY_FRACTION),
          0,
          1,
        );
        itemQuality = 'normal';
      }
    } else {
      phase = 'burnt';
      progress = 0;
      itemQuality = 'burnt';
    }
  } else {
    // Two-sided grill: 68..102 is the generous perfect harvest window,
    // 102..122 is the burning warning window, >=122 burns the patty.
    const maxCook = Math.max(slot.sideACook, slot.sideBCook);
    if (maxCook >= GRILL_BURN_TEMP) {
      phase = 'burnt';
      progress = 0;
      itemQuality = 'burnt';
    } else if (!slot.isFlipped) {
      if (slot.sideACook < GRILL_GOOD_TEMP) {
        phase = 'cooking';
        progress = clamp(slot.sideACook / GRILL_GOOD_TEMP, 0, 1);
        itemQuality = 'normal';
      } else if (slot.sideACook < GRILL_OVER_TEMP) {
        phase = 'perfect';
        progress = 1;
        itemQuality = 'perfect';
      } else {
        phase = 'warning';
        progress = clamp(
          1 - (slot.sideACook - GRILL_OVER_TEMP) / (GRILL_BURN_TEMP - GRILL_OVER_TEMP),
          0,
          1,
        );
        itemQuality = 'normal';
      }
    } else {
      const quality = computeGrillQuality(slot.sideACook, slot.sideBCook, true);
      if (quality === 'good') {
        phase = 'perfect';
        progress = 1;
        itemQuality = 'perfect';
      } else if (quality === 'overcooked') {
        phase = 'warning';
        progress = clamp(
          1 - (maxCook - GRILL_OVER_TEMP) / (GRILL_BURN_TEMP - GRILL_OVER_TEMP),
          0,
          1,
        );
        itemQuality = 'normal';
      } else if (slot.sideBCook < GRILL_GOOD_TEMP) {
        phase = 'cooking';
        progress = clamp(slot.sideBCook / GRILL_GOOD_TEMP, 0, 1);
        itemQuality = 'normal';
      } else {
        // Undercooked (e.g. flipped too early): no more perfect window.
        phase = 'warning';
        progress = clamp(
          1 - (maxCook - GRILL_GOOD_TEMP) / (GRILL_BURN_TEMP - GRILL_GOOD_TEMP),
          0,
          1,
        );
        itemQuality = 'normal';
      }
    }
  }

  slot.phase = phase;
  slot.progress = progress;
  slot.itemQuality = itemQuality;
}

function resetCookingSlot(slot: CookingSlot): void {
  slot.state = 'idle';
  slot.elapsed = 0;
  slot.burnElapsed = 0;
  slot.flipped = false;
  slot.isFlipped = false;
  slot.sideACook = 0;
  slot.sideBCook = 0;
  slot.quality = 'raw';
  slot.progress = 0;
  slot.phase = 'idle';
  slot.itemQuality = 'normal';
}

const CARRIED_ITEM_KINDS: readonly Exclude<HeldItemKind, 'none'>[] = [
  'raw_patty',
  'bun',
  'wrapper',
  'cooked_patty',
  'fries_basket',
  'burger_tray',
  'coffee_cup',
  'burnt_item',
];

function isCarriedItemKind(value: unknown): value is Exclude<HeldItemKind, 'none'> {
  return typeof value === 'string' && (CARRIED_ITEM_KINDS as readonly string[]).includes(value);
}

function isGrillQuality(value: unknown): value is GrillQuality {
  return (
    value === 'raw' ||
    value === 'undercooked' ||
    value === 'good' ||
    value === 'overcooked' ||
    value === 'burnt'
  );
}

function sanitizeCarriedQuality(value: unknown): CarriedItemQuality {
  if (value === 'perfect' || value === 'burnt') return value;
  return 'normal';
}

function sanitizeTrayContents(value: unknown): HeldTrayContents | null {
  if (!value || typeof value !== 'object') return null;
  const raw = value as Partial<HeldTrayContents>;
  const hasBurger = Boolean(raw.hasBurger);
  const hasFries = Boolean(raw.hasFries);
  const hasCoffee = Boolean(raw.hasCoffee);
  if (!hasBurger && !hasFries && !hasCoffee) return null;
  const quality: GrillQuality = isGrillQuality(raw.quality) ? raw.quality : 'good';
  return {
    hasBurger,
    hasFries,
    hasCoffee,
    quality,
    ...(typeof raw.drinkName === 'string' && raw.drinkName.length > 0 ? { drinkName: raw.drinkName } : {}),
    ...(raw.perfect !== undefined ? { perfect: Boolean(raw.perfect) } : {}),
  };
}

function moveToward(
  x: number,
  z: number,
  tx: number,
  tz: number,
  speed: number,
  dt: number,
): { x: number; z: number; yaw: number; arrived: boolean } {
  const dx = tx - x;
  const dz = tz - z;
  const dist = Math.hypot(dx, dz);
  if (dist < 0.08) {
    return { x: tx, z: tz, yaw: Math.atan2(dx, dz), arrived: true };
  }
  const step = Math.min(dist, speed * dt);
  return {
    x: x + (dx / dist) * step,
    z: z + (dz / dist) * step,
    yaw: Math.atan2(dx, dz),
    arrived: dist - step < 0.08,
  };
}

export class CafeStore {
  public cafeName = 'Oak & Ember Café';
  public gender: CharacterGender = 'male';
  public phase: GamePhase = 'start';
  public cameraMode: CameraMode = 'follow';
  public cash = 320;
  public totalRevenue = 0;
  public totalServed = 0;
  public dayTime = 0;
  public dayNumber = 1;
  public clockMinutes = DAY_OPEN_MINUTES;
  public level = 1;
  public xp = 0;
  public cleanliness = 100;
  public unlockedDesks = 1;

  public inventory: InventoryState = {
    cups: 28,
    coffeePowder: 24,
    milk: 22,
    sugar: 28,
    rawFries: 20,
    rawPatties: 18,
    buns: 18,
    coffeeMachines: 1,
  };

  public kitchenHolding: KitchenHoldingState = {
    cookedFries: 0,
    cookedPatties: 0,
    assembledTrays: 0,
  };

  public heldItem: HeldItemKind = 'none';
  public heldQuality: GrillQuality = 'raw';
  public heldPerfect = false;
  public heldTray: HeldTrayContents | null = null;
  public heldDrinkName = '';
  public trayLevel = 0;
  public carriedItems: CarriedItem[] = [];
  public deliveryBoxes: DeliveryBox[] = [];
  public heldBox: DeliveryBox | null = null;
  private nextDeliveryBoxId = 1;
  public checkoutMode: CheckoutMode = 'quick';
  public pendingCheckouts: PendingCheckout[] = [];
  private nextCheckoutId = 1;
  private pendingBills = new Map<number, PendingBillInfo>();
  private checkoutStaffTimer = 0;
  public comboCount = 0;
  public comboTimer = 0;
  public readonly comboMaxWindow = COMBO_WINDOW_SECONDS;
  public bestStreak = 0;
  private comboPaused = false;
  public assemblyBoard: AssemblyBoardState = emptyAssemblyBoard();
  public espressoDisplay: EspressoDisplayState = { phase: 'idle', progress: 0 };
  public daySummary: DaySummary | null = null;
  // Step 17: rewarded placement state (sanitized on load/reset; cooldowns use epoch ms).
  public speedBoostTimer = 0;
  public dayProfitDoubled = false;
  private speedBoostCooldownUntil = 0;
  private cashBonusCooldownUntil = 0;
  private emergencyRestockCooldownUntil = 0;
  /** Step 18A: Owner Skills persisted levels (1..5). */
  public ownerSpeedLevel = 1;
  public ownerWorkLevel = 1;
  private shiftEndTriggered = false;
  private ratingPenalty = 0;
  private prepRackCursor = 0;
  private dayStats = {
    ordersServed: 0,
    happyGuests: 0,
    unhappyGuests: 0,
    tips: 0,
    revenue: 0,
    expenses: 0,
    xpEarned: 0,
  };

  public cookingSlots: CookingSlot[] = createInitialCookingSlots();
  public cafeStaff: CafeStaffMember[] = [];
  public officeWorkers: OfficeWorker[] = [];
  public customers: CustomerEntity[] = [];
  public orders: CustomerOrder[] = [];
  public seats: SeatRuntime[] = [];

  public prompt: InteractionPrompt | null = null;
  public playerFloor: 1 | 2 = 1;
  public toast: CafeToast | null = null;

  private listeners = new Set<StoreListener>();
  private nextCustomerId = 1;
  private nextOrderId = 1;
  private nextWorkerId = 1;
  private nextToastId = 1;
  private nextCarriedItemId = 1;
  private spawnTimer = 2.0;
  private saveTimer = 0;
  private wageTimer = 0;
  private warningTickTimer = 0;
  private hasSavedRun = false;
  private brewingFlashTimer = 0;
  private currentQuestIndex = 0;
  private questOfficePcOpened = 0;
  private questInventoryBought = 0;
  private questDaysCompleted = 0;
  private isCheckingQuests = false;
  private feedbackQueue: FeedbackEvent[] = [];
  public readonly profiles: ProfileCloudManager;

  constructor(profiles?: ProfileCloudManager) {
    this.profiles = profiles ?? new ProfileCloudManager();
    this.initFreshCollections();
    this.profiles.setReloadHandler((data) => {
      this.applyProfileSave(data);
    });
    const saved = this.profiles.readActiveSave();
    if (saved) {
      this.applyPersistedData(saved);
      this.hasSavedRun = true;
    }
  }

  private resetToFreshState(): void {
    this.cafeName = 'Oak & Ember Café';
    this.gender = 'male';
    this.phase = 'start';
    this.cameraMode = 'follow';
    this.cash = 320;
    this.totalRevenue = 0;
    this.totalServed = 0;
    this.dayTime = 0;
    this.dayNumber = 1;
    this.clockMinutes = DAY_OPEN_MINUTES;
    this.level = 1;
    this.xp = 0;
    this.cleanliness = 100;
    this.unlockedDesks = 1;
    this.inventory = {
      cups: 28,
      coffeePowder: 24,
      milk: 22,
      sugar: 28,
      rawFries: 20,
      rawPatties: 18,
      buns: 18,
      coffeeMachines: 1,
    };
    this.bestStreak = 0;
    this.ratingPenalty = 0;
    this.prepRackCursor = 0;
    this.currentQuestIndex = 0;
    this.questOfficePcOpened = 0;
    this.questInventoryBought = 0;
    this.questDaysCompleted = 0;
    this.isCheckingQuests = false;
    this.feedbackQueue = [];
    this.nextCustomerId = 1;
    this.nextOrderId = 1;
    this.nextWorkerId = 1;
    this.spawnTimer = 2.0;
    this.saveTimer = 0;
    this.wageTimer = 0;
    this.warningTickTimer = 0;
    this.brewingFlashTimer = 0;
    this.prompt = null;
    this.playerFloor = 1;
    this.toast = null;
    this.ownerSpeedLevel = 1;
    this.ownerWorkLevel = 1;
    this.shiftEndTriggered = false;
    this.hasSavedRun = false;
    this.initFreshCollections();
  }

  private applyProfileSave(data: PersistedCafeData | null): void {
    const wasPlaying = this.phase === 'playing';
    this.resetToFreshState();
    if (data) {
      this.applyPersistedData(data);
      this.hasSavedRun = true;
    }
    if (wasPlaying) {
      this.phase = 'playing';
      this.spawnTimer = 1.0;
    }
    this.notify();
  }

  public saveAndSync(): Promise<void> {
    if (this.hasSavedRun) {
      this.save();
    }
    return this.profiles.syncNow(true);
  }

  private emitFeedback(event: FeedbackEvent): void {
    if (this.feedbackQueue.length >= 32) {
      this.feedbackQueue.shift();
    }
    this.feedbackQueue.push(event);
  }

  public consumeFeedbackEvents(): FeedbackEvent[] {
    if (this.feedbackQueue.length === 0) return [];
    const batch = this.feedbackQueue;
    this.feedbackQueue = [];
    return batch;
  }

  private initFreshCollections(): void {
    this.seats = SEAT_SPOTS.map((spot) => ({
      seatId: spot.id,
      occupiedBy: null,
      isDirty: false,
    }));

    const roles: CafeStaffRole[] = ['orderManager', 'cook', 'waiter', 'cleaner'];
    this.cafeStaff = roles.map((role) => {
      const def = CAFE_STAFF_CATALOG[role];
      const home = this.getStaffHome(role);
      return {
        id: role,
        name: def.name,
        roleLabel: def.roleLabel,
        hired: false,
        active: false,
        hireCost: def.hireCost,
        wagePerMinute: def.wagePerMinute,
        badgeColor: def.badgeColor,
        uniformHex: def.uniformHex,
        accentHex: def.accentHex,
        x: home.x,
        z: home.z,
        yaw: home.yaw,
        targetX: home.x,
        targetZ: home.z,
        anim: 'idle',
        workTimer: 0,
        shiftPhase: 'off',
        routeStep: 0,
      };
    });

    this.cookingSlots = createInitialCookingSlots();
    this.kitchenHolding = {
      cookedFries: 0,
      cookedPatties: 0,
      assembledTrays: 0,
    };
    this.trayLevel = 0;
    this.carriedItems = [];
    this.nextCarriedItemId = 1;
    this.deliveryBoxes = [];
    this.heldBox = null;
    this.nextDeliveryBoxId = 1;
    this.checkoutMode = 'quick';
    this.pendingCheckouts = [];
    this.nextCheckoutId = 1;
    this.pendingBills.clear();
    this.checkoutStaffTimer = 0;
    this.comboCount = 0;
    this.comboTimer = 0;
    this.heldItem = 'none';
    this.heldQuality = 'raw';
    this.heldPerfect = false;
    this.heldTray = null;
    this.heldDrinkName = '';
    this.assemblyBoard = emptyAssemblyBoard();
    this.espressoDisplay = { phase: 'idle', progress: 0 };
    this.warningTickTimer = 0;
    this.daySummary = null;
    this.speedBoostTimer = 0;
    this.dayProfitDoubled = false;
    this.speedBoostCooldownUntil = 0;
    this.cashBonusCooldownUntil = 0;
    this.emergencyRestockCooldownUntil = 0;
    this.ownerSpeedLevel = 1;
    this.ownerWorkLevel = 1;
    this.shiftEndTriggered = false;
    this.ratingPenalty = 0;
    this.resetDayStats();
    this.officeWorkers = [];
    this.customers = [];
    this.orders = [];
  }

  public setComboPaused(paused: boolean): void {
    this.comboPaused = paused;
  }

  private getComboTier(streak: number): ComboTierDef {
    for (const tier of COMBO_TIERS) {
      if (streak >= tier.minStreak) return tier;
    }
    return { minStreak: 0, multiplier: 1, label: '' };
  }

  private breakCombo(
    reason: 'burnt' | 'angry' | 'expired',
    target: FeedbackEvent['target'],
    offsetY = 0,
  ): void {
    if (this.comboCount <= 0 && this.comboTimer <= 0) return;
    const prevCount = this.comboCount;
    const prevTier = this.getComboTier(prevCount);
    this.comboCount = 0;
    this.comboTimer = 0;

    if (prevTier.multiplier >= 2) {
      soundManager.playComboBreak();
      this.emitFeedback({
        text: 'STREAK LOST',
        tone: 'warn',
        target,
        offsetY,
      });
      const detail =
        reason === 'burnt'
          ? 'burnt dish served'
          : reason === 'angry'
            ? 'guest walked out'
            : 'timer expired';
      this.pushToast(`${prevTier.multiplier}x streak lost (${detail}).`, 'warn');
    }
    if (reason === 'expired') {
      this.save();
      this.notify();
    }
  }

  private resetDayStats(): void {
    this.dayStats = {
      ordersServed: 0,
      happyGuests: 0,
      unhappyGuests: 0,
      tips: 0,
      revenue: 0,
      expenses: 0,
      xpEarned: 0,
    };
  }

  private getStaffHome(role: CafeStaffRole): { x: number; z: number; yaw: number } {
    if (role === 'orderManager') return { x: ZONES.counterBehind.x, z: ZONES.counterBehind.z, yaw: 0 };
    if (role === 'cook') return { x: ZONES.espressoStation.x, z: ZONES.espressoStation.z, yaw: Math.PI };
    if (role === 'waiter') return { x: -1.8, z: 0.7, yaw: 0 };
    return { x: ZONES.cleanerHome.x, z: ZONES.cleanerHome.z, yaw: Math.PI };
  }

  public hasSave(): boolean {
    return this.hasSavedRun;
  }

  public subscribe(listener: StoreListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private notify(): void {
    for (const listener of this.listeners) {
      listener();
    }
  }

  public isMachineBrewing(): boolean {
    return (
      this.brewingFlashTimer > 0 ||
      this.orders.some((order) => order.status === 'brewing')
    );
  }

  private updateEspressoDisplay(): void {
    const brewing = this.orders.find((order) => order.status === 'brewing');
    if (brewing) {
      this.espressoDisplay.phase = 'cooking';
      this.espressoDisplay.progress = clamp(brewing.brewProgress, 0, 1);
      return;
    }
    const ready = this.orders.find((order) => order.status === 'ready');
    if (ready) {
      this.espressoDisplay.phase = 'perfect';
      this.espressoDisplay.progress = 1;
      return;
    }
    this.espressoDisplay.phase = 'idle';
    this.espressoDisplay.progress = 0;
  }

  private updateWarningTicks(dt: number): void {
    const hasWarning = this.cookingSlots.some((slot) => slot.phase === 'warning');
    if (!hasWarning) {
      this.warningTickTimer = 0;
      return;
    }
    this.warningTickTimer -= dt;
    if (this.warningTickTimer <= 0) {
      this.warningTickTimer = 0.52;
      soundManager.playWarningTick();
    }
  }

  public getPopularity(): number {
    const base = 36;
    const workerPop = this.officeWorkers.reduce((sum, w) => sum + w.popularityBonus, 0);
    const machinePop = (this.inventory.coffeeMachines - 1) * 6;
    const cleanMod = Math.round((this.cleanliness - 65) * 0.25);
    return clamp(base + workerPop + machinePop + cleanMod - this.ratingPenalty, 10, 160);
  }

  public getProfitMultiplier(): number {
    const workerMult = this.officeWorkers.reduce((sum, w) => sum + w.profitMultiplierBonus, 0);
    const cleanBonus = this.cleanliness >= 85 ? 0.1 : 0;
    return Number((1 + workerMult + cleanBonus).toFixed(2));
  }

  public getXpToNext(): number {
    return 100 + (this.level - 1) * 60;
  }

  public getMaxCarryCapacity(): number {
    const level = clamp(Math.floor(this.trayLevel), 0, SERVING_TRAY_MAX_LEVEL);
    return SERVING_TRAY_CAPACITIES[level] ?? 1;
  }

  public getTrayUpgradeInfo(): ServingTrayUpgradeInfo {
    const level = clamp(Math.floor(this.trayLevel), 0, SERVING_TRAY_MAX_LEVEL);
    const capacity = SERVING_TRAY_CAPACITIES[level] ?? 1;
    const isMaxed = level >= SERVING_TRAY_MAX_LEVEL;
    const nextLevel = isMaxed ? null : level + 1;
    const nextCapacity = nextLevel !== null ? (SERVING_TRAY_CAPACITIES[nextLevel] ?? capacity) : null;
    const nextCost = isMaxed ? null : (SERVING_TRAY_UPGRADE_COSTS[level] ?? null);
    return {
      level,
      maxLevel: SERVING_TRAY_MAX_LEVEL,
      capacity,
      nextLevel,
      nextCapacity,
      nextCost,
      isMaxed,
      canAfford: nextCost !== null && this.cash >= nextCost,
    };
  }

  public hasCarriedItem(kind: Exclude<HeldItemKind, 'none'>): boolean {
    return this.carriedItems.some((item) => item.kind === kind);
  }

  public hasBurntCarriedItem(): boolean {
    return this.carriedItems.some((item) => item.quality === 'burnt');
  }

  public isTrayFull(): boolean {
    return this.carriedItems.length >= this.getMaxCarryCapacity();
  }

  private syncLegacyHeldFields(): void {
    const top = this.carriedItems[this.carriedItems.length - 1] ?? null;
    if (!top) {
      this.heldItem = 'none';
      this.heldQuality = 'raw';
      this.heldPerfect = false;
      this.heldTray = null;
      this.heldDrinkName = '';
      return;
    }
    this.heldItem = top.quality === 'burnt' ? 'burnt_item' : top.kind;
    this.heldQuality = top.heldQuality;
    this.heldPerfect = top.quality === 'perfect';
    this.heldTray = top.kind === 'burger_tray' && top.tray ? { ...top.tray } : null;
    this.heldDrinkName = top.drinkName ?? '';
  }

  private getCarriedItemDisplayLabel(item: CarriedItem): string {
    if (item.quality === 'burnt') {
      if (item.kind === 'cooked_patty') return 'Burnt Patty (Trash!)';
      if (item.kind === 'fries_basket') return 'Burnt Fries (Trash!)';
      return 'Burnt Item (Trash!)';
    }
    switch (item.kind) {
      case 'raw_patty':
        return 'Raw Patty';
      case 'bun':
        return 'Brioche Bun';
      case 'wrapper':
        return 'Burger Wrapper';
      case 'cooked_patty':
        return `Patty (${item.heldQuality})`;
      case 'fries_basket':
        return 'Fries Basket';
      case 'burger_tray':
        return item.tray
          ? [
              item.tray.hasBurger ? `Burger (${item.tray.quality})` : '',
              item.tray.hasFries ? 'Fries' : '',
              item.tray.hasCoffee ? 'Coffee' : '',
            ]
              .filter(Boolean)
              .join(' + ')
          : 'Order Tray';
      case 'coffee_cup':
        return item.drinkName || 'Coffee Cup';
      case 'burnt_item':
        return 'Burnt Item (Trash!)';
      default:
        return 'Item';
    }
  }

  private getTrayShortLabel(tray: HeldTrayContents): string {
    const parts: string[] = [];
    if (tray.hasBurger) parts.push('Burger');
    if (tray.hasFries) parts.push('Fries');
    if (tray.hasCoffee) parts.push('Coffee');
    if (parts.length === 0) return 'Order Tray';
    if (parts.length === 1) return parts[0] ?? 'Order Tray';
    return 'Combo';
  }

  private buildCarriedShortLabel(
    kind: Exclude<HeldItemKind, 'none'>,
    tray: HeldTrayContents | null,
  ): string {
    switch (kind) {
      case 'raw_patty':
        return 'Raw Patty';
      case 'bun':
        return 'Bun';
      case 'wrapper':
        return 'Wrapper';
      case 'cooked_patty':
        return 'Patty';
      case 'fries_basket':
        return 'Fries';
      case 'coffee_cup':
        return 'Coffee';
      case 'burnt_item':
        return 'Burnt';
      case 'burger_tray':
        return tray ? this.getTrayShortLabel(tray) : 'Tray';
      default:
        return 'Item';
    }
  }

  private createCarriedItem(input: {
    kind: Exclude<HeldItemKind, 'none'>;
    quality: CarriedItemQuality;
    heldQuality?: GrillQuality;
    drinkName?: string;
    tray?: HeldTrayContents | null;
  }): CarriedItem {
    const tray = input.tray ? { ...input.tray } : null;
    const heldQuality: GrillQuality =
      input.heldQuality ??
      (input.quality === 'burnt'
        ? 'burnt'
        : tray
          ? tray.quality
          : input.kind === 'raw_patty' || input.kind === 'bun' || input.kind === 'wrapper'
            ? 'raw'
            : 'good');
    const item: CarriedItem = {
      id: this.nextCarriedItemId++,
      kind: input.kind,
      label: input.quality === 'burnt' ? 'Burnt' : this.buildCarriedShortLabel(input.kind, tray),
      quality: input.quality,
      heldQuality,
      ...(input.drinkName ? { drinkName: input.drinkName } : {}),
      ...(tray ? { tray } : {}),
    };
    return item;
  }

  private appendCarriedItem(input: {
    kind: Exclude<HeldItemKind, 'none'>;
    quality: CarriedItemQuality;
    heldQuality?: GrillQuality;
    drinkName?: string;
    tray?: HeldTrayContents | null;
  }): CarriedItem {
    const item = this.createCarriedItem(input);
    this.carriedItems.push(item);
    this.syncLegacyHeldFields();
    return item;
  }

  private canPickUpCarriedItem(): boolean {
    if (this.heldBox) {
      soundManager.playError();
      this.pushToast('Carrying a delivery box — restock it or set it down first.', 'warn');
      return false;
    }
    if (this.carriedItems.length < this.getMaxCarryCapacity()) return true;
    soundManager.playError();
    this.pushToast(
      `Tray full (${this.carriedItems.length}/${this.getMaxCarryCapacity()})! Serve or trash an item.`,
      'warn',
    );
    return false;
  }

  private removeCarriedItemAt(index: number): CarriedItem | null {
    if (index < 0 || index >= this.carriedItems.length) return null;
    const [removed] = this.carriedItems.splice(index, 1);
    this.syncLegacyHeldFields();
    return removed ?? null;
  }

  private copyCarriedItemsForSnapshot(): CarriedItem[] {
    return this.carriedItems.map((item) => {
      const tray = item.tray ? { ...item.tray } : null;
      return {
        ...item,
        ...(tray ? { tray } : {}),
      };
    });
  }

  private getCarriedItemTray(item: CarriedItem): HeldTrayContents {
    if (item.kind === 'burger_tray' && item.tray) {
      const tray = item.tray;
      return {
        hasBurger: tray.hasBurger,
        hasFries: tray.hasFries,
        hasCoffee: tray.hasCoffee,
        quality: tray.quality,
        ...(tray.drinkName ? { drinkName: tray.drinkName } : {}),
        perfect: item.quality === 'perfect' && Boolean(tray.perfect) && tray.quality === 'good',
      };
    }
    return {
      hasBurger: item.kind === 'cooked_patty',
      hasFries: item.kind === 'fries_basket',
      hasCoffee: item.kind === 'coffee_cup',
      quality: item.heldQuality,
      ...(item.drinkName ? { drinkName: item.drinkName } : {}),
      perfect: item.quality === 'perfect',
    };
  }

  private getCarriedItemScore(item: CarriedItem): number {
    if (item.quality === 'burnt') return -1;
    let score = item.quality === 'perfect' ? 100 : 50;
    const tray = this.getCarriedItemTray(item);
    if (tray.quality === 'good') score += 10;
    else if (tray.quality === 'overcooked' || tray.quality === 'undercooked') score += 4;
    return score;
  }

  private trayMatchesOrder(tray: HeldTrayContents, order: CustomerOrder): boolean {
    return (
      (!order.needsBurger || tray.hasBurger) &&
      (!order.needsFries || tray.hasFries) &&
      (!order.needsCoffee || tray.hasCoffee)
    );
  }

  private combineCarriedTrays(items: CarriedItem[]): HeldTrayContents {
    const trays = items.map((item) => this.getCarriedItemTray(item));
    const hasBurger = trays.some((tray) => tray.hasBurger);
    const hasFries = trays.some((tray) => tray.hasFries);
    const hasCoffee = trays.some((tray) => tray.hasCoffee);
    const burgerTray = trays.find((tray) => tray.hasBurger);
    const coffeeTray = trays.find((tray) => tray.hasCoffee);
    const quality: GrillQuality = hasBurger ? (burgerTray?.quality ?? 'good') : 'good';
    const perfect =
      trays.length > 0 &&
      trays.every((tray) => Boolean(tray.perfect)) &&
      (!hasBurger || quality === 'good');
    return {
      hasBurger,
      hasFries,
      hasCoffee,
      quality,
      ...(coffeeTray?.drinkName ? { drinkName: coffeeTray.drinkName } : {}),
      perfect,
    };
  }

  private findServingSelection(order: CustomerOrder): {
    indices: number[];
    tray: HeldTrayContents;
  } | null {
    const candidates = this.carriedItems
      .map((item, index) => ({ item, index }))
      .filter((entry) => entry.item.quality !== 'burnt');
    if (candidates.length === 0) return null;

    let best: { indices: number[]; tray: HeldTrayContents; score: number } | null = null;
    const total = 1 << candidates.length;
    for (let mask = 1; mask < total; mask += 1) {
      const chosen: { item: CarriedItem; index: number }[] = [];
      for (let i = 0; i < candidates.length; i += 1) {
        if ((mask & (1 << i)) !== 0) {
          const entry = candidates[i];
          if (entry) chosen.push(entry);
        }
      }
      if (chosen.length === 0) continue;
      if (best && chosen.length > best.indices.length) continue;
      const tray = this.combineCarriedTrays(chosen.map((entry) => entry.item));
      if (!this.trayMatchesOrder(tray, order)) continue;
      const score = chosen.reduce((sum, entry) => sum + this.getCarriedItemScore(entry.item), 0);
      const isBetter =
        !best ||
        chosen.length < best.indices.length ||
        (chosen.length === best.indices.length &&
          (score > best.score ||
            (score === best.score && Boolean(tray.perfect) && !best.tray.perfect)));
      if (isBetter) {
        best = {
          indices: chosen.map((entry) => entry.index),
          tray,
          score,
        };
      }
    }
    return best ? { indices: best.indices, tray: best.tray } : null;
  }

  private removeCarriedItemsAt(indices: number[]): void {
    const unique = [...new Set(indices)].sort((a, b) => b - a);
    for (const index of unique) {
      if (index >= 0 && index < this.carriedItems.length) {
        this.carriedItems.splice(index, 1);
      }
    }
    this.syncLegacyHeldFields();
  }

  private findBestCoffeeCupIndex(): number {
    let bestIndex = -1;
    let bestScore = -Infinity;
    for (let i = 0; i < this.carriedItems.length; i += 1) {
      const item = this.carriedItems[i];
      if (!item || item.kind !== 'coffee_cup' || item.quality === 'burnt') continue;
      const score = this.getCarriedItemScore(item);
      if (score > bestScore) {
        bestScore = score;
        bestIndex = i;
      }
    }
    return bestIndex;
  }

  public upgradeServingTray(): boolean {
    if (this.trayLevel >= SERVING_TRAY_MAX_LEVEL) {
      soundManager.playError();
      this.pushToast(`Serving Tray is already maxed at Lv. ${SERVING_TRAY_MAX_LEVEL}!`, 'info');
      return false;
    }
    const cost = SERVING_TRAY_UPGRADE_COSTS[this.trayLevel] ?? 0;
    if (this.cash < cost) {
      soundManager.playError();
      this.pushToast(
        `Need $${cost.toLocaleString()} to upgrade Serving Tray to Lv. ${this.trayLevel + 1}.`,
        'warn',
      );
      return false;
    }
    this.cash -= cost;
    this.trayLevel += 1;
    soundManager.playCash();
    this.pushToast(
      `Serving Tray Lv. ${this.trayLevel}! Carry up to ${this.getMaxCarryCapacity()} items.`,
      'success',
    );
    this.save();
    this.notify();
    return true;
  }

  private getQuestMetrics(): QuestProgressMetrics {
    return {
      ordersServed: this.totalServed,
      officePcOpened: this.questOfficePcOpened,
      inventoryBought: this.questInventoryBought,
      cafeStaffHired: this.cafeStaff.filter((s) => s.hired).length,
      desksUnlocked: Math.max(0, this.unlockedDesks - 1),
      officeWorkersHired: this.officeWorkers.length,
      daysCompleted: this.questDaysCompleted,
      cashEarned: Math.round(this.totalRevenue),
      levelReached: this.level,
    };
  }

  private checkQuestProgress(): boolean {
    if (this.isCheckingQuests || this.currentQuestIndex >= QUEST_LIST.length) {
      return false;
    }

    this.isCheckingQuests = true;
    let completedCount = 0;
    let totalCash = 0;
    let totalXp = 0;
    let lastCompleted: QuestDefinition | null = null;

    try {
      while (this.currentQuestIndex < QUEST_LIST.length) {
        const quest = QUEST_LIST[this.currentQuestIndex];
        const value = this.getQuestMetrics()[quest.metric];
        if (value < quest.target) break;

        this.currentQuestIndex += 1;
        completedCount += 1;
        totalCash += quest.rewardCash;
        totalXp += quest.rewardXp;
        lastCompleted = quest;

        // Grant real wallet cash & XP without counting quest cash as café sales revenue.
        this.cash += quest.rewardCash;
        this.awardXp(quest.rewardXp);
      }
    } finally {
      this.isCheckingQuests = false;
    }

    if (completedCount > 0 && lastCompleted) {
      soundManager.playLevelUp();
      this.emitFeedback({
        text: completedCount === 1 ? `QUEST #${lastCompleted.stepNumber}! +$${totalCash}` : `QUESTS! +$${totalCash}`,
        tone: 'level',
        target: { kind: 'screen', yRatio: 0.29 },
      });
      const doneSuffix =
        this.currentQuestIndex >= QUEST_LIST.length ? ' All 25 quests complete!' : '';
      if (completedCount === 1) {
        this.pushToast(
          `Quest #${lastCompleted.stepNumber} Complete! +$${lastCompleted.rewardCash} · +${lastCompleted.rewardXp} XP${doneSuffix}`,
          'success',
        );
      } else {
        this.pushToast(
          `${completedCount} Quests Complete (to #${lastCompleted.stepNumber})! +$${totalCash} · +${totalXp} XP${doneSuffix}`,
          'success',
        );
      }
      return true;
    }

    return false;
  }

  public recordOfficePcOpened(): void {
    if (this.phase !== 'playing') return;
    this.questOfficePcOpened += 1;
    this.checkQuestProgress();
    this.save();
    this.notify();
  }

  public awardXp(amount: number): void {
    if (amount <= 0) return;
    const prevLevel = this.level;
    this.xp += amount;
    this.dayStats.xpEarned += amount;
    while (this.xp >= this.getXpToNext()) {
      this.xp -= this.getXpToNext();
      this.level += 1;
      this.cash += 25;
      this.dayStats.revenue += 25;
      this.emitFeedback({
        text: 'LEVEL UP!',
        tone: 'level',
        target: { kind: 'screen', yRatio: 0.21 },
      });
      this.pushToast(`Café reached Level ${this.level}! +$25 milestone bonus.`, 'success');
    }
    if (this.level > prevLevel && !this.isCheckingQuests) {
      soundManager.playLevelUp();
      this.checkQuestProgress();
    }
  }

  public getLowStockKeys(): InventoryKey[] {
    const keys: InventoryKey[] = [
      'cups',
      'coffeePowder',
      'milk',
      'sugar',
      'rawFries',
      'rawPatties',
      'buns',
    ];
    return keys.filter((k) => this.inventory[k] <= INVENTORY_CATALOG[k].lowThreshold);
  }

  // ---- Step 17: Rewarded ad placements (stores apply rewards only after ad success) ----

  private secondsUntil(timestamp: number): number {
    return Math.max(0, (timestamp - Date.now()) / 1000);
  }

  private sanitizeCooldownUntil(value: unknown, now: number, maxHorizonMs: number): number {
    const numeric = Number(value);
    if (!Number.isFinite(numeric) || numeric <= 0) return 0;
    if (numeric <= now) return numeric;
    return Math.min(numeric, now + maxHorizonMs);
  }

  public isSpeedBoostActive(): boolean {
    return this.speedBoostTimer > 0;
  }

  public getSpeedBoostMultiplier(): number {
    return this.speedBoostTimer > 0 ? REWARD_BOOST_MULTIPLIER : 1;
  }

  // ---- Step 18A: Owner Skills (Walk/Run Speed & Work/Action Speed) ----

  public getOwnerSpeedLevel(): number {
    return clamp(Math.floor(this.ownerSpeedLevel), 1, OWNER_UPGRADE_MAX_LEVEL);
  }

  public getOwnerWorkLevel(): number {
    return clamp(Math.floor(this.ownerWorkLevel), 1, OWNER_UPGRADE_MAX_LEVEL);
  }

  public getOwnerSpeedMultiplier(): number {
    return Number(
      (1 + (this.getOwnerSpeedLevel() - 1) * OWNER_UPGRADE_BONUS_PER_LEVEL).toFixed(2),
    );
  }

  public getOwnerWorkSpeedMultiplier(): number {
    return Number(
      (1 + (this.getOwnerWorkLevel() - 1) * OWNER_UPGRADE_BONUS_PER_LEVEL).toFixed(2),
    );
  }

  private buildOwnerUpgradeInfo(id: OwnerUpgradeId): OwnerUpgradeInfo {
    const isSpeed = id === 'speed';
    const level = isSpeed ? this.getOwnerSpeedLevel() : this.getOwnerWorkLevel();
    const maxLevel = OWNER_UPGRADE_MAX_LEVEL;
    const costs = OWNER_UPGRADE_COSTS[id];
    const isMaxed = level >= maxLevel;
    const nextLevel = isMaxed ? null : level + 1;
    const nextCost = nextLevel !== null ? (costs[level - 1] ?? null) : null;
    const bonusPct = Math.round((level - 1) * OWNER_UPGRADE_BONUS_PER_LEVEL * 100);
    const nextBonusPct =
      nextLevel !== null
        ? Math.round((nextLevel - 1) * OWNER_UPGRADE_BONUS_PER_LEVEL * 100)
        : null;
    return {
      id,
      label: isSpeed ? 'Walk & Run Speed' : 'Work & Action Speed',
      description: isSpeed
        ? 'Move faster around the café and on deliveries. Every level boosts walk and sprint speed.'
        : 'Speeds up brewing, cooking & flipping, cleaning, restocking, and serving actions.',
      level,
      maxLevel,
      bonusPct,
      nextLevel,
      nextBonusPct,
      nextCost,
      isMaxed,
      canAfford: nextCost !== null && this.cash >= nextCost,
    };
  }

  public getOwnerSpeedUpgradeInfo(): OwnerUpgradeInfo {
    return this.buildOwnerUpgradeInfo('speed');
  }

  public getOwnerWorkUpgradeInfo(): OwnerUpgradeInfo {
    return this.buildOwnerUpgradeInfo('work');
  }

  public buyOwnerUpgrade(id: OwnerUpgradeId): boolean {
    if (this.phase !== 'playing' || this.daySummary !== null) return false;
    const info = this.buildOwnerUpgradeInfo(id);
    if (info.isMaxed || info.nextCost === null) {
      soundManager.playError();
      this.pushToast(`${info.label} is already maxed at Lv. ${info.maxLevel}.`, 'info');
      return false;
    }
    if (this.cash < info.nextCost) {
      soundManager.playError();
      this.pushToast(
        `Need $${info.nextCost.toLocaleString()} for ${info.label} Lv. ${info.nextLevel}.`,
        'warn',
      );
      return false;
    }
    this.cash -= info.nextCost;
    if (id === 'speed') {
      this.ownerSpeedLevel = clamp(this.getOwnerSpeedLevel() + 1, 1, OWNER_UPGRADE_MAX_LEVEL);
    } else {
      this.ownerWorkLevel = clamp(this.getOwnerWorkLevel() + 1, 1, OWNER_UPGRADE_MAX_LEVEL);
    }
    const updated = this.buildOwnerUpgradeInfo(id);
    soundManager.playLevelUp();
    this.emitFeedback({
      text: `${id === 'speed' ? 'SPEED' : 'WORK'} LV.${updated.level}!`,
      tone: 'level',
      target: { kind: 'player' },
    });
    this.pushToast(
      `${updated.label} Lv. ${updated.level}! +${updated.bonusPct}% ${id === 'speed' ? 'movement speed' : 'work speed'}.`,
      'success',
    );
    this.save();
    this.notify();
    return true;
  }

  public getSpeedBoostRemainingSec(): number {
    return Math.max(0, this.speedBoostTimer);
  }

  public getSpeedBoostCooldownRemainingSec(): number {
    return this.secondsUntil(this.speedBoostCooldownUntil);
  }

  public getCashBonusCooldownRemainingSec(): number {
    return this.secondsUntil(this.cashBonusCooldownUntil);
  }

  public getEmergencyRestockCooldownRemainingSec(): number {
    return this.secondsUntil(this.emergencyRestockCooldownUntil);
  }

  public getDeliveryCapacityLeft(): number {
    const liveBoxes = this.deliveryBoxes.length + (this.heldBox ? 1 : 0);
    return Math.max(0, DELIVERY_CONFIG.maxBoxes - liveBoxes);
  }

  private getEmergencyRestockKey(): InventoryKey | null {
    const low = this.getLowStockKeys();
    if (low.length === 0) return null;
    let best: InventoryKey | null = null;
    let bestRatio = Number.POSITIVE_INFINITY;
    for (const key of low) {
      const max = INVENTORY_CATALOG[key].maxCount;
      const ratio = max > 0 ? this.inventory[key] / max : 0;
      if (ratio < bestRatio) {
        bestRatio = ratio;
        best = key;
      }
    }
    return best;
  }

  public canClaimCashBonus(): boolean {
    return (
      this.phase === 'playing' &&
      this.daySummary === null &&
      this.getCashBonusCooldownRemainingSec() <= 0
    );
  }

  public canClaimSpeedBoost(): boolean {
    return (
      this.phase === 'playing' &&
      this.daySummary === null &&
      !this.isSpeedBoostActive() &&
      this.getSpeedBoostCooldownRemainingSec() <= 0
    );
  }

  public canClaimEmergencyRestock(): boolean {
    return (
      this.phase === 'playing' &&
      this.daySummary === null &&
      this.getLowStockKeys().length > 0 &&
      this.getDeliveryCapacityLeft() > 0 &&
      this.getEmergencyRestockCooldownRemainingSec() <= 0
    );
  }

  /** Instant Cash Bonus: adds bonus cash without touching sales/revenue stats. */
  public grantCashBonus(): boolean {
    if (!this.canClaimCashBonus()) return false;
    this.cash += REWARD_CASH_BONUS_AMOUNT;
    this.cashBonusCooldownUntil = Date.now() + REWARD_CASH_BONUS_COOLDOWN_SEC * 1000;
    soundManager.playCash();
    this.emitFeedback({
      text: `+$${REWARD_CASH_BONUS_AMOUNT} BONUS!`,
      tone: 'cash',
      target: { kind: 'player' },
    });
    this.pushToast(`Reward unlocked: +$${REWARD_CASH_BONUS_AMOUNT} instant cash bonus!`, 'success');
    this.save();
    this.notify();
    return true;
  }

  /** +50% Speed & Instant Cook Boost for 2 minutes (player, kitchen & brew pacing). */
  public activateSpeedBoost(): boolean {
    if (!this.canClaimSpeedBoost()) return false;
    const now = Date.now();
    this.speedBoostTimer = REWARD_BOOST_DURATION_SEC;
    this.speedBoostCooldownUntil =
      now + (REWARD_BOOST_DURATION_SEC + REWARD_BOOST_COOLDOWN_AFTER_SEC) * 1000;
    soundManager.playLevelUp();
    this.emitFeedback({
      text: '+50% BOOST!',
      tone: 'perfect',
      target: { kind: 'player' },
    });
    this.pushToast(
      'Reward unlocked: +50% Speed & Instant Cook for 2:00!',
      'success',
    );
    this.save();
    this.notify();
    return true;
  }

  /** 2x End-of-Day Profit: one-time bonus equal to the day's net profit. */
  public claimDayProfitDouble(): boolean {
    const summary = this.daySummary;
    if (
      this.phase !== 'playing' ||
      !summary ||
      this.dayProfitDoubled ||
      summary.profitDoubled ||
      summary.netProfit <= 0
    ) {
      return false;
    }
    const bonus = Math.max(0, Math.round(summary.netProfit));
    this.dayProfitDoubled = true;
    summary.profitDoubled = true;
    summary.profitBonus = bonus;
    // Bonus cash is kept out of dayStats.revenue/totalRevenue so it can never
    // be double-counted in the summary, next day's profit, or quest revenue.
    this.cash += bonus;
    soundManager.playCash();
    this.emitFeedback({
      text: `2x PROFIT +$${bonus}`,
      tone: 'cash',
      target: { kind: 'screen', yRatio: 0.36 },
    });
    this.pushToast(`2x Day Profit claimed! +$${bonus} bonus added to cash.`, 'success');
    this.save();
    void this.profiles.syncNow(false);
    this.notify();
    return true;
  }

  /** Free Emergency Restock Box: delivers a pack of the most depleted low-stock item. */
  public grantEmergencyRestockBox(): boolean {
    if (this.phase !== 'playing' || this.daySummary !== null) return false;
    const key = this.getEmergencyRestockKey();
    if (!key) {
      this.pushToast('Stock levels look healthy — no emergency box needed.', 'info');
      return false;
    }
    if (this.getDeliveryCapacityLeft() <= 0) {
      this.pushToast('Delivery Spot full — unpack boxes first!', 'warn');
      return false;
    }
    if (this.getEmergencyRestockCooldownRemainingSec() > 0) return false;
    const def = INVENTORY_CATALOG[key];
    const box: DeliveryBox = {
      id: `box-${this.nextDeliveryBoxId++}`,
      inventoryKey: key,
      label: INVENTORY_SHORT_LABELS[key],
      quantity: def.packSize,
      slotIndex: this.allocateDeliveryBoxSlot(),
    };
    this.deliveryBoxes.push(box);
    this.emergencyRestockCooldownUntil = Date.now() + REWARD_RESTOCK_COOLDOWN_SEC * 1000;
    soundManager.playDeliveryChime();
    this.pushToast(
      `Free emergency restock! ${box.label} ×${box.quantity} waiting at the Delivery Spot.`,
      'success',
    );
    this.save();
    this.notify();
    return true;
  }

  public startNewOrContinue(cafeName: string, gender: CharacterGender, resetProgress = false): void {
    if (resetProgress) {
      this.cash = 320;
      this.totalRevenue = 0;
      this.totalServed = 0;
      this.dayTime = 0;
      this.dayNumber = 1;
      this.clockMinutes = DAY_OPEN_MINUTES;
      this.level = 1;
      this.xp = 0;
      this.cleanliness = 100;
      this.unlockedDesks = 1;
      this.bestStreak = 0;
      this.currentQuestIndex = 0;
      this.questOfficePcOpened = 0;
      this.questInventoryBought = 0;
      this.questDaysCompleted = 0;
      this.ownerSpeedLevel = 1;
      this.ownerWorkLevel = 1;
      this.shiftEndTriggered = false;
      this.inventory = {
        cups: 28,
        coffeePowder: 24,
        milk: 22,
        sugar: 28,
        rawFries: 20,
        rawPatties: 18,
        buns: 18,
        coffeeMachines: 1,
      };
      this.initFreshCollections();
    }

    const trimmed = cafeName.trim().slice(0, 26);
    this.cafeName = trimmed.length > 0 ? trimmed : 'Oak & Ember Café';
    this.gender = gender;
    this.phase = 'playing';
    this.hasSavedRun = true;
    this.spawnTimer = 1.0;

    // Step 18A: hired workers walk in from the street sidewalk before the first guest.
    if (this.clockMinutes < SHIFT_END_MINUTES) {
      this.beginShiftCommute();
    } else {
      this.shiftEndTriggered = true;
    }

    this.pushToast(`Welcome to ${this.cafeName}! Try the fryer & grill behind the bar.`, 'success');
    this.save();
    this.notify();
  }

  public setCameraMode(mode: CameraMode): void {
    if (this.cameraMode === mode) return;
    this.cameraMode = mode;
    this.notify();
  }

  public toggleCameraMode(): CameraMode {
    this.cameraMode = this.cameraMode === 'follow' ? 'overview' : 'follow';
    this.pushToast(
      this.cameraMode === 'overview' ? 'Camera: Elevated Overview' : 'Camera: Third-Person Follow',
      'info',
    );
    this.notify();
    return this.cameraMode;
  }

  public setPrompt(prompt: InteractionPrompt | null, playerFloor: 1 | 2): void {
    const floorChanged = this.playerFloor !== playerFloor;
    const prevKey = this.prompt
      ? `${this.prompt.id}:${this.prompt.targetSlotId ?? ''}:${this.prompt.actionLabel}:${this.prompt.detail}`
      : '';
    const nextKey = prompt
      ? `${prompt.id}:${prompt.targetSlotId ?? ''}:${prompt.actionLabel}:${prompt.detail}`
      : '';
    this.playerFloor = playerFloor;
    if (floorChanged || prevKey !== nextKey) {
      this.prompt = prompt;
      this.notify();
    }
  }

  public pushToast(text: string, tone: CafeToast['tone'] = 'info'): void {
    this.toast = {
      id: this.nextToastId++,
      text,
      tone,
      ttl: 2.5,
    };
    this.notify();
  }

  private allocateDeliveryBoxSlot(): number {
    const slotCount = DELIVERY_CONFIG.gridColumns * DELIVERY_CONFIG.gridRows;
    const occupancy = new Array<number>(slotCount).fill(0);
    for (const box of this.deliveryBoxes) {
      if (box.slotIndex >= 0 && box.slotIndex < slotCount) {
        occupancy[box.slotIndex] += 1;
      }
    }
    for (let i = 0; i < slotCount; i += 1) {
      if ((occupancy[i] ?? 0) < DELIVERY_CONFIG.maxStack) return i;
    }
    return this.deliveryBoxes.length % Math.max(1, slotCount);
  }

  public getInboundInventoryCounts(): Record<InventoryKey, number> {
    const counts = createEmptyInboundCounts();
    for (const box of this.deliveryBoxes) {
      counts[box.inventoryKey] += box.quantity;
    }
    if (this.heldBox) {
      counts[this.heldBox.inventoryKey] += this.heldBox.quantity;
    }
    return counts;
  }

  public buyInventory(key: InventoryKey): boolean {
    const item = INVENTORY_CATALOG[key];
    if (this.inventory[key] >= item.maxCount) {
      soundManager.playError();
      this.pushToast(`${item.label} is already at max capacity.`, 'warn');
      return false;
    }
    const outstandingDeliveries = this.deliveryBoxes.length + (this.heldBox ? 1 : 0);
    if (outstandingDeliveries >= DELIVERY_CONFIG.maxBoxes) {
      soundManager.playError();
      this.pushToast('Delivery Spot full — unpack boxes first!', 'warn');
      return false;
    }
    if (this.cash < item.cost) {
      soundManager.playError();
      this.pushToast(`Not enough cash for ${item.label} ($${item.cost}).`, 'warn');
      return false;
    }
    this.cash -= item.cost;
    this.dayStats.expenses += item.cost;
    this.questInventoryBought += 1;
    const label = INVENTORY_SHORT_LABELS[key];
    const box: DeliveryBox = {
      id: `box-${this.nextDeliveryBoxId++}`,
      inventoryKey: key,
      label,
      quantity: item.packSize,
      slotIndex: this.allocateDeliveryBoxSlot(),
    };
    this.deliveryBoxes.push(box);
    soundManager.playCash();
    soundManager.playDeliveryChime();
    this.pushToast(`Shipment arrived at Delivery Spot! ${label} ×${item.packSize}`, 'success');
    this.checkQuestProgress();
    this.save();
    this.notify();
    return true;
  }

  public interactDeliverySpot(): boolean {
    if (this.heldBox) {
      if (this.deliveryBoxes.length >= DELIVERY_CONFIG.maxBoxes) {
        soundManager.playError();
        this.pushToast('Delivery Spot full — unpack boxes first!', 'warn');
        return false;
      }
      const box = this.heldBox;
      this.heldBox = null;
      box.slotIndex = this.allocateDeliveryBoxSlot();
      this.deliveryBoxes.push(box);
      soundManager.playClick();
      this.pushToast(`Put ${box.label} back at Delivery Spot.`, 'info');
      this.save();
      this.notify();
      return true;
    }
    if (this.deliveryBoxes.length === 0) return false;
    if (this.carriedItems.length > 0) {
      soundManager.playError();
      this.pushToast('Serve or trash food before carrying a box', 'warn');
      return false;
    }
    const box = this.deliveryBoxes.pop();
    if (!box) return false;
    this.heldBox = box;
    soundManager.playClick();
    this.pushToast(`Picked up ${box.label} ×${box.quantity} — carry it inside to RESTOCK!`, 'info');
    this.save();
    this.notify();
    return true;
  }

  private restockDeliveryBox(box: DeliveryBox): void {
    const item = INVENTORY_CATALOG[box.inventoryKey];
    const nextValue = Math.min(item.maxCount, this.inventory[box.inventoryKey] + box.quantity);
    this.inventory[box.inventoryKey] = nextValue;
    this.heldBox = null;
    soundManager.playServeSuccess();
    this.emitFeedback({
      text: `+${box.quantity} ${box.label}`,
      tone: 'cash',
      target: { kind: 'world', x: ZONES.storageStation.x, y: 1.55, z: ZONES.storageStation.z },
    });
    this.pushToast(`Restocked +${box.quantity} ${box.label}!`, 'success');
    this.checkQuestProgress();
    this.save();
    this.notify();
  }

  public interactRestockZone(): boolean {
    if (!this.heldBox) return false;
    this.restockDeliveryBox(this.heldBox);
    return true;
  }

  /** Future Stocker AI hook: picks up and unpacks the next waiting delivery box. */
  public unloadNextDeliveryBox(): boolean {
    if (!this.heldBox) {
      if (this.deliveryBoxes.length === 0) return false;
      const box = this.deliveryBoxes.pop();
      if (!box) return false;
      this.heldBox = box;
    }
    return this.interactRestockZone();
  }

  public hireCafeStaff(role: CafeStaffRole): boolean {
    const member = this.cafeStaff.find((s) => s.id === role);
    if (!member) return false;
    if (member.hired) {
      return this.toggleCafeStaffActive(role);
    }
    if (this.cash < member.hireCost) {
      soundManager.playError();
      this.pushToast(`Need $${member.hireCost} to hire ${member.roleLabel}.`, 'warn');
      return false;
    }
    this.cash -= member.hireCost;
    member.hired = true;
    member.active = true;
    const home = this.getStaffHome(role);
    member.x = home.x;
    member.z = home.z;
    member.yaw = home.yaw;
    member.shiftPhase = this.clockMinutes >= SHIFT_END_MINUTES ? 'off' : 'working';
    member.routeStep = 0;
    member.anim = role === 'orderManager' ? 'tap' : 'idle';
    member.workTimer = 0;
    soundManager.playCash();
    this.pushToast(`Hired ${member.name} (${member.roleLabel}).`, 'success');
    this.checkQuestProgress();
    this.save();
    this.notify();
    return true;
  }

  public toggleCafeStaffActive(role: CafeStaffRole): boolean {
    const member = this.cafeStaff.find((s) => s.id === role);
    if (!member || !member.hired) return false;
    member.active = !member.active;
    if (!member.active) {
      member.anim = 'idle';
      if (member.shiftPhase === 'arriving' || member.shiftPhase === 'leaving') {
        member.shiftPhase = 'off';
      }
    } else if (member.shiftPhase === 'off' && this.clockMinutes < SHIFT_END_MINUTES) {
      const home = this.getStaffHome(role);
      member.x = home.x;
      member.z = home.z;
      member.yaw = home.yaw;
      member.anim = role === 'orderManager' ? 'tap' : 'idle';
      member.shiftPhase = 'working';
    }
    soundManager.playClick();
    this.pushToast(
      `${member.name} is now ${member.active ? 'ON DUTY' : 'ON BREAK'}.`,
      member.active ? 'success' : 'info',
    );
    this.save();
    this.notify();
    return true;
  }

  public unlockNextDesk(): boolean {
    if (this.unlockedDesks >= OFFICE_DESK_SPOTS.length) {
      soundManager.playError();
      this.pushToast('All 4 office desks are already unlocked.', 'info');
      return false;
    }
    const spot = OFFICE_DESK_SPOTS[this.unlockedDesks];
    if (!spot) return false;
    if (this.cash < spot.unlockCost) {
      soundManager.playError();
      this.pushToast(`Need $${spot.unlockCost} to unlock ${spot.label}.`, 'warn');
      return false;
    }
    this.cash -= spot.unlockCost;
    this.unlockedDesks += 1;
    soundManager.playCash();
    this.pushToast(`Unlocked ${spot.label} on Floor 2!`, 'success');
    this.checkQuestProgress();
    this.save();
    this.notify();
    return true;
  }

  public hireOfficeWorker(tier: OfficeWorkerTier): boolean {
    if (this.officeWorkers.length >= this.unlockedDesks) {
      soundManager.playError();
      this.pushToast('Unlock another Floor 2 desk before hiring more office staff.', 'warn');
      return false;
    }
    const usedIndices = new Set(this.officeWorkers.map((w) => w.deskIndex));
    const freeSpot = OFFICE_DESK_SPOTS.find(
      (s) => s.index < this.unlockedDesks && !usedIndices.has(s.index),
    );
    if (!freeSpot) {
      soundManager.playError();
      this.pushToast('No open desk available.', 'warn');
      return false;
    }
    const def = OFFICE_WORKER_CATALOG[tier];
    if (this.cash < def.hireCost) {
      soundManager.playError();
      this.pushToast(`Need $${def.hireCost} to hire ${def.title}.`, 'warn');
      return false;
    }

    this.cash -= def.hireCost;
    const worker: OfficeWorker = {
      id: `office-${this.nextWorkerId++}`,
      deskIndex: freeSpot.index,
      tier,
      name: def.name,
      title: def.title,
      hireCost: def.hireCost,
      popularityBonus: def.popularityBonus,
      profitMultiplierBonus: def.profitMultiplierBonus,
      suitHex: def.suitHex,
      accentHex: def.accentHex,
      gender: def.gender,
      x: freeSpot.x,
      y: WORLD.floor2Y,
      z: freeSpot.z,
      yaw: freeSpot.facingYaw,
      anim: this.clockMinutes >= SHIFT_END_MINUTES ? 'idle' : 'type',
      shiftPhase: this.clockMinutes >= SHIFT_END_MINUTES ? 'gone' : 'working',
      routeStep: 0,
    };
    this.officeWorkers.push(worker);
    soundManager.playCash();
    this.pushToast(
      `Hired ${worker.name}: +${worker.popularityBonus} Pop, +${Math.round(worker.profitMultiplierBonus * 100)}% Profit!`,
      'success',
    );
    this.checkQuestProgress();
    this.save();
    this.notify();
    return true;
  }

  public dismissOfficeWorker(workerId: string): void {
    const idx = this.officeWorkers.findIndex((w) => w.id === workerId);
    if (idx < 0) return;
    const [removed] = this.officeWorkers.splice(idx, 1);
    if (removed) {
      soundManager.playClick();
      this.pushToast(`Released ${removed.name} from desk #${removed.deskIndex + 1}.`, 'info');
    }
    this.save();
    this.notify();
  }

  public hasStockForOneDrink(): boolean {
    return (
      this.inventory.cups >= 1 &&
      this.inventory.coffeePowder >= 1 &&
      this.inventory.milk >= 1 &&
      this.inventory.sugar >= 1
    );
  }

  private consumeOneDrinkStock(): boolean {
    if (!this.hasStockForOneDrink()) return false;
    this.inventory.cups -= 1;
    this.inventory.coffeePowder -= 1;
    this.inventory.milk -= 1;
    this.inventory.sugar -= 1;
    return true;
  }

  // Manual player actions triggered via [E]
  public manualTakeNextOrder(): boolean {
    const order = this.orders.find((o) => o.status === 'needs_order');
    if (!order) {
      this.pushToast('No waiting orders at the counter right now.', 'info');
      return false;
    }
    order.status = 'queued';
    const customer = this.customers.find((c) => c.id === order.customerId);
    if (customer) {
      customer.state = 'waiting';
    }
    this.pushToast(`Took order: ${order.drinkName} (Seat ${order.seatId + 1}).`, 'success');
    this.notify();
    return true;
  }

  public manualBrewOrServe(): boolean {
    const ready = this.orders.find((o) => o.status === 'ready');
    if (ready) {
      const coffeeIndex = this.findBestCoffeeCupIndex();
      if (coffeeIndex >= 0) {
        const servedCoffee = this.removeCarriedItemAt(coffeeIndex);
        const wasPerfect = servedCoffee?.quality === 'perfect';
        const bonus = this.deliverOrder(ready, wasPerfect);
        this.pushToast(
          wasPerfect
            ? `Served ${ready.drinkName}! PERFECT +$${bonus} bonus tip.`
            : `Served ${ready.drinkName}!`,
          'success',
        );
        this.save();
        this.notify();
        return true;
      }
      if (!this.canPickUpCarriedItem()) return false;
      this.appendCarriedItem({
        kind: 'coffee_cup',
        quality: 'perfect',
        heldQuality: 'good',
        drinkName: ready.drinkName,
      });
      this.emitFeedback({
        text: 'PERFECT!',
        tone: 'perfect',
        target: { kind: 'espresso' },
      });
      this.pushToast(
        `Picked up ${ready.drinkName}! ★ Perfect — deliver to Seat #${ready.seatNumber} or add to Assembly.`,
        'success',
      );
      this.save();
      this.notify();
      return true;
    }

    const brewing = this.orders.find((o) => o.status === 'brewing');
    if (brewing) {
      brewing.brewProgress = Math.min(
        1,
        brewing.brewProgress + 0.55 * this.getOwnerWorkSpeedMultiplier(),
      );
      this.brewingFlashTimer = 0.7;
      if (brewing.brewProgress >= 1) {
        brewing.status = 'ready';
        soundManager.playOrderBell();
        this.emitFeedback({
          text: 'READY!',
          tone: 'perfect',
          target: { kind: 'espresso' },
        });
        if (this.carriedItems.length < this.getMaxCarryCapacity()) {
          this.appendCarriedItem({
            kind: 'coffee_cup',
            quality: 'perfect',
            heldQuality: 'good',
            drinkName: brewing.drinkName,
          });
          this.emitFeedback({
            text: 'PERFECT!',
            tone: 'perfect',
            target: { kind: 'espresso' },
          });
          this.pushToast(
            `${brewing.drinkName} ready & picked up! ★ Perfect for Seat #${brewing.seatNumber}`,
            'success',
          );
        } else {
          this.canPickUpCarriedItem();
        }
      } else {
        this.pushToast(`Pouring ${brewing.drinkName}...`, 'info');
      }
      this.save();
      this.notify();
      return true;
    }

    const queued = this.orders.find((o) => o.status === 'queued' && o.needsCoffee);
    if (!queued) {
      // Allow pouring a standalone coffee cup for combo trays or quick service
      if (!this.canPickUpCarriedItem()) return false;
      if (this.consumeOneDrinkStock()) {
        this.appendCarriedItem({
          kind: 'coffee_cup',
          quality: 'perfect',
          heldQuality: 'good',
          drinkName: 'House Brew',
        });
        this.brewingFlashTimer = 1.0;
        soundManager.playCookStart();
        this.pushToast('Poured fresh coffee cup! ★ Perfect — bring to Assembly or a coffee guest.', 'success');
        this.save();
        this.notify();
        return true;
      }
      this.pushToast('No queued coffee orders right now.', 'info');
      return false;
    }
    if (!this.consumeOneDrinkStock()) {
      soundManager.playError();
      this.pushToast('Out of coffee stock! Restock via the Office PC.', 'warn');
      return false;
    }
    queued.status = 'brewing';
    queued.brewProgress = 0.45;
    this.brewingFlashTimer = 1.2;
    soundManager.playCookStart();
    this.pushToast(`Brewing ${queued.drinkName} for Seat #${queued.seatNumber}...`, 'success');
    this.save();
    this.notify();
    return true;
  }

  public getHeldLabel(): string {
    const top = this.carriedItems[this.carriedItems.length - 1];
    if (!top) return 'Empty Hands';
    return this.getCarriedItemDisplayLabel(top);
  }

  public manualCleanSeat(seatId: number): boolean {
    const seat = this.seats.find((s) => s.seatId === seatId);
    if (!seat || !seat.isDirty) return false;
    seat.isDirty = false;
    this.cleanliness = clamp(this.cleanliness + 16, 0, 100);
    this.cash += 3;
    this.dayStats.tips += 3;
    this.dayStats.revenue += 3;
    soundManager.playCash();
    this.emitFeedback({
      text: 'TIP +$3',
      tone: 'cash',
      target: { kind: 'seat', seatId },
    });
    this.emitFeedback({
      text: '+8 XP',
      tone: 'xp',
      target: { kind: 'seat', seatId },
      offsetY: 0.42,
    });
    this.awardXp(8);
    this.pushToast(`Table #${seatId + 1} cleaned! +$3 tip · +8 XP`, 'success');
    this.notify();
    return true;
  }

  public interactPrepRack(): boolean {
    if (!this.canPickUpCarriedItem()) return false;

    const cycle: Array<'raw_patty' | 'bun' | 'wrapper'> = ['raw_patty', 'bun', 'wrapper'];
    const pick = cycle[this.prepRackCursor % cycle.length] ?? 'raw_patty';
    this.prepRackCursor += 1;

    if (pick === 'raw_patty') {
      if (this.inventory.rawPatties < 1) {
        soundManager.playError();
        this.pushToast('Out of raw patties! Restock on Office PC.', 'warn');
        return false;
      }
      this.inventory.rawPatties -= 1;
      this.appendCarriedItem({ kind: 'raw_patty', quality: 'normal', heldQuality: 'raw' });
      soundManager.playClick();
      this.pushToast('Picked up Raw Patty. Place on Grill 1 or 2.', 'info');
    } else if (pick === 'bun') {
      if (this.inventory.buns < 1) {
        soundManager.playError();
        this.pushToast('Out of brioche buns! Restock on Office PC.', 'warn');
        return false;
      }
      this.inventory.buns -= 1;
      this.appendCarriedItem({ kind: 'bun', quality: 'normal', heldQuality: 'raw' });
      soundManager.playClick();
      this.pushToast('Picked up Brioche Bun. Place at Assembly Counter.', 'info');
    } else {
      this.appendCarriedItem({ kind: 'wrapper', quality: 'normal', heldQuality: 'raw' });
      soundManager.playClick();
      this.pushToast('Picked up Burger Wrapper. Place at Assembly Counter.', 'info');
    }

    this.save();
    this.notify();
    return true;
  }

  public interactTrashBin(): boolean {
    if (this.carriedItems.length === 0) {
      this.pushToast('Hands are empty — nothing to discard.', 'info');
      return false;
    }
    const burntIndex = this.carriedItems.findIndex((item) => item.quality === 'burnt');
    const removeIndex = burntIndex >= 0 ? burntIndex : this.carriedItems.length - 1;
    const removed = this.removeCarriedItemAt(removeIndex);
    const wasBurnt = removed?.quality === 'burnt';
    const label = removed ? this.getCarriedItemDisplayLabel(removed) : 'Item';
    soundManager.playClick();
    this.pushToast(
      wasBurnt ? 'Disposed burnt item in Kitchen Trash Bin.' : `Discarded ${label}.`,
      wasBurnt ? 'success' : 'info',
    );
    this.save();
    this.notify();
    return true;
  }

  public interactKitchenSlot(slotId: CookingSlotId): boolean {
    const slot = this.cookingSlots.find((s) => s.id === slotId);
    if (!slot) return false;

    // ---- Two-sided Grill ----
    if (slot.station === 'grill') {
      if (slot.state === 'idle') {
        const rawPattyIndex = this.carriedItems.findIndex(
          (item) => item.kind === 'raw_patty' && item.quality !== 'burnt',
        );
        if (rawPattyIndex >= 0) {
          this.removeCarriedItemAt(rawPattyIndex);
        } else if (this.carriedItems.length === 0) {
          if (this.inventory.rawPatties < 1) {
            soundManager.playError();
            this.pushToast('Out of Burger Patties! Restock via the Office PC.', 'warn');
            return false;
          }
          this.inventory.rawPatties -= 1;
        } else {
          soundManager.playError();
          this.pushToast(`Cannot place ${this.getHeldLabel()} on grill.`, 'warn');
          return false;
        }
        resetCookingSlot(slot);
        slot.state = 'cooking';
        refreshSlotArcadeState(slot);
        soundManager.playCookStart();
        this.pushToast(`${slot.label}: raw patty placed (Side A searing).`, 'info');
        this.save();
        this.notify();
        return true;
      }

      if (slot.state === 'burnt' || slot.quality === 'burnt') {
        if (!this.canPickUpCarriedItem()) return false;
        this.appendCarriedItem({ kind: 'cooked_patty', quality: 'burnt', heldQuality: 'burnt' });
        resetCookingSlot(slot);
        soundManager.playError();
        this.pushToast(`Picked up burnt patty from ${slot.label} — toss in Trash Bin!`, 'warn');
        this.save();
        this.notify();
        return true;
      }

      // Flip Side A -> Side B
      if (!slot.isFlipped) {
        if (slot.sideACook < 25) {
          this.pushToast(`${slot.label} Side A barely heated (${Math.round(slot.sideACook)}%).`, 'info');
          return false;
        }
        slot.isFlipped = true;
        slot.flipped = true;
        refreshSlotArcadeState(slot);
        soundManager.playCookStart();
        this.pushToast(
          `Flipped ${slot.label}! Side A: ${Math.round(slot.sideACook)}% — searing Side B.`,
          'success',
        );
        this.notify();
        return true;
      }

      // Retrieve cooked patty from Side B
      if (!this.canPickUpCarriedItem()) return false;
      if (slot.sideBCook < 25) {
        this.pushToast(`${slot.label} Side B still raw (${Math.round(slot.sideBCook)}%).`, 'info');
        return false;
      }

      const finalQuality = computeGrillQuality(slot.sideACook, slot.sideBCook, true);
      const isPerfect = finalQuality === 'good' && slot.itemQuality === 'perfect';
      this.appendCarriedItem({
        kind: 'cooked_patty',
        quality: finalQuality === 'burnt' ? 'burnt' : isPerfect ? 'perfect' : 'normal',
        heldQuality: finalQuality,
      });
      if (finalQuality === 'good') {
        soundManager.playClick();
        this.awardXp(14);
        if (isPerfect) {
          this.emitFeedback({
            text: 'PERFECT!',
            tone: 'perfect',
            target: { kind: 'slot', slotId: slot.id },
          });
          this.pushToast(`★ Perfect patty from ${slot.label}! Bring to Assembly.`, 'success');
        } else {
          this.pushToast(`Good patty from ${slot.label}! Bring to Assembly.`, 'success');
        }
      } else if (finalQuality === 'overcooked') {
        soundManager.playClick();
        this.awardXp(8);
        this.pushToast(`Overcooked patty from ${slot.label}. Still edible, smaller tip.`, 'warn');
      } else if (finalQuality === 'undercooked') {
        soundManager.playClick();
        this.awardXp(6);
        this.pushToast(`Undercooked patty from ${slot.label}. Guests prefer seared!`, 'warn');
      } else {
        soundManager.playError();
        this.pushToast(`Burnt patty from ${slot.label}! Toss it in the Trash Bin.`, 'warn');
      }
      resetCookingSlot(slot);
      this.save();
      this.notify();
      return true;
    }

    // ---- Twin Basket Fryer ----
    if (slot.state === 'idle') {
      if (this.inventory.rawFries < 1) {
        soundManager.playError();
        this.pushToast('Out of Raw Fries! Restock via the Office PC.', 'warn');
        return false;
      }
      this.inventory.rawFries -= 1;
      resetCookingSlot(slot);
      slot.state = 'cooking';
      refreshSlotArcadeState(slot);
      soundManager.playCookStart();
      this.pushToast(`${slot.label} started frying`, 'info');
      this.save();
      this.notify();
      return true;
    }

    if (slot.state === 'cooking') {
      const left = Math.max(1, Math.ceil(slot.duration - slot.elapsed));
      this.pushToast(`${slot.label} frying (${left}s left)...`, 'info');
      return false;
    }

    if (slot.state === 'ready') {
      if (!this.canPickUpCarriedItem()) return false;
      const isPerfect = slot.itemQuality === 'perfect';
      this.appendCarriedItem({
        kind: 'fries_basket',
        quality: isPerfect ? 'perfect' : 'normal',
        heldQuality: 'good',
      });
      this.kitchenHolding.cookedFries += 1;
      soundManager.playClick();
      this.awardXp(10);
      if (isPerfect) {
        this.emitFeedback({
          text: 'PERFECT!',
          tone: 'perfect',
          target: { kind: 'slot', slotId: slot.id },
        });
      }
      resetCookingSlot(slot);
      this.pushToast(
        isPerfect
          ? `★ Perfect golden fries from ${slot.label}! Bring to Assembly or Seat.`
          : `Picked up golden fries from ${slot.label}! Bring to Assembly or Seat.`,
        'success',
      );
      this.save();
      this.notify();
      return true;
    }

    // burnt fries
    if (!this.canPickUpCarriedItem()) return false;
    this.appendCarriedItem({ kind: 'fries_basket', quality: 'burnt', heldQuality: 'burnt' });
    resetCookingSlot(slot);
    soundManager.playError();
    this.pushToast(`Picked up burnt fries from ${slot.label} — toss in Trash Bin!`, 'warn');
    this.save();
    this.notify();
    return true;
  }

  public interactAssemblyCounter(): boolean {
    const b = this.assemblyBoard;
    type PlaceableKind = 'wrapper' | 'bun' | 'cooked_patty' | 'fries_basket' | 'coffee_cup';
    const isPlaceable = (kind: CarriedItem['kind']): kind is PlaceableKind =>
      kind === 'wrapper' ||
      kind === 'bun' ||
      kind === 'cooked_patty' ||
      kind === 'fries_basket' ||
      kind === 'coffee_cup';
    const slotFree = (kind: PlaceableKind): boolean => {
      if (kind === 'wrapper') return !b.hasWrapper;
      if (kind === 'bun') return !b.hasBun;
      if (kind === 'cooked_patty') return !b.hasPatty;
      if (kind === 'fries_basket') return !b.hasFries;
      return !b.hasCoffee;
    };

    // 1. Place a matching carried ingredient onto the Assembly Board (topmost first)
    let occupiedKind: PlaceableKind | null = null;
    for (let i = this.carriedItems.length - 1; i >= 0; i -= 1) {
      const item = this.carriedItems[i];
      if (!item || item.quality === 'burnt' || !isPlaceable(item.kind)) continue;
      if (!slotFree(item.kind)) {
        if (occupiedKind === null) occupiedKind = item.kind;
        continue;
      }
      if (item.kind === 'wrapper') {
        b.hasWrapper = true;
        this.removeCarriedItemAt(i);
        this.pushToast('Placed Burger Wrapper on Assembly board.', 'info');
      } else if (item.kind === 'bun') {
        b.hasBun = true;
        this.removeCarriedItemAt(i);
        this.pushToast('Placed Brioche Bun on Assembly board.', 'info');
      } else if (item.kind === 'cooked_patty') {
        const pattyPerfect = item.quality === 'perfect' && item.heldQuality === 'good';
        b.hasPatty = true;
        b.pattyQuality = item.heldQuality;
        b.pattyPerfect = pattyPerfect;
        this.removeCarriedItemAt(i);
        this.kitchenHolding.cookedPatties += 1;
        this.pushToast(
          pattyPerfect
            ? 'Added ★ perfect patty to Assembly board!'
            : `Added patty (${b.pattyQuality}) to Assembly board!`,
          'success',
        );
      } else if (item.kind === 'fries_basket') {
        b.hasFries = true;
        b.friesPerfect = item.quality === 'perfect';
        this.removeCarriedItemAt(i);
        this.pushToast(
          b.friesPerfect ? 'Added ★ perfect crispy fries to Assembly tray!' : 'Added crispy fries to Assembly tray!',
          'success',
        );
      } else {
        b.hasCoffee = true;
        b.coffeePerfect = item.quality === 'perfect';
        this.removeCarriedItemAt(i);
        this.pushToast(
          b.coffeePerfect ? 'Added ★ perfect coffee cup to Assembly tray!' : 'Added coffee cup to Assembly tray!',
          'success',
        );
      }
      this.save();
      this.notify();
      return true;
    }

    if (occupiedKind !== null) {
      if (occupiedKind === 'wrapper') {
        this.pushToast('Wrapper is already laid out on the board.', 'info');
      } else if (occupiedKind === 'bun') {
        this.pushToast('Bun is already placed on the board.', 'info');
      } else if (occupiedKind === 'cooked_patty') {
        this.pushToast('A cooked patty is already on the board.', 'info');
      } else if (occupiedKind === 'fries_basket') {
        this.pushToast('Fries are already on the tray.', 'info');
      } else {
        this.pushToast('Coffee cup is already on the tray.', 'info');
      }
      return false;
    }

    if (this.carriedItems.length > 0) {
      this.pushToast(`Can't assemble with ${this.getHeldLabel()}.`, 'warn');
      return false;
    }

    // 2. Empty hands at Assembly: pick up finished tray OR auto-lay wrapper/bun
    const hasBurger = b.hasWrapper && b.hasBun && b.hasPatty;
    if (hasBurger || b.hasFries || b.hasCoffee) {
      if (!this.canPickUpCarriedItem()) return false;
      const perfectParts: boolean[] = [];
      if (hasBurger) perfectParts.push(b.pattyPerfect && b.pattyQuality === 'good');
      if (b.hasFries) perfectParts.push(b.friesPerfect);
      if (b.hasCoffee) perfectParts.push(b.coffeePerfect);
      const trayPerfect = perfectParts.length > 0 && perfectParts.every(Boolean);
      const trayQuality: GrillQuality = hasBurger ? b.pattyQuality : 'good';
      this.appendCarriedItem({
        kind: 'burger_tray',
        quality: trayPerfect ? 'perfect' : 'normal',
        heldQuality: trayQuality,
        tray: {
          hasBurger,
          hasFries: b.hasFries,
          hasCoffee: b.hasCoffee,
          quality: trayQuality,
          perfect: trayPerfect,
        },
      });
      if (b.hasPatty && this.kitchenHolding.cookedPatties > 0) this.kitchenHolding.cookedPatties -= 1;
      if (b.hasFries && this.kitchenHolding.cookedFries > 0) this.kitchenHolding.cookedFries -= 1;
      this.kitchenHolding.assembledTrays += 1;
      this.assemblyBoard = emptyAssemblyBoard();
      this.pushToast(
        trayPerfect
          ? `Picked up ★ Perfect tray: ${this.getHeldLabel()}! Deliver to a seated guest.`
          : `Picked up tray: ${this.getHeldLabel()}! Deliver to a seated guest.`,
        'success',
      );
      this.save();
      this.notify();
      return true;
    }

    if (!b.hasWrapper) {
      b.hasWrapper = true;
      this.pushToast('Laid Wrapper on Assembly board (add Bun + Patty next).', 'info');
      this.notify();
      return true;
    }
    if (!b.hasBun) {
      if (this.inventory.buns < 1) {
        soundManager.playError();
        this.pushToast('Out of Brioche Buns! Order via Office PC.', 'warn');
        return false;
      }
      this.inventory.buns -= 1;
      b.hasBun = true;
      soundManager.playClick();
      this.pushToast('Placed Brioche Bun on board (now add a grilled patty!).', 'info');
      this.notify();
      return true;
    }

    this.pushToast('Bring a grilled patty (or fries / coffee) to finish the tray!', 'info');
    return false;
  }

  public serveSeat(seatId: number): boolean {
    const order = this.orders.find((o) => o.seatId === seatId);
    const customer = this.customers.find((c) => c.seatId === seatId && c.state !== 'leaving');
    if (!order || !customer) {
      this.pushToast(`No active order at Seat #${seatId + 1}.`, 'info');
      return false;
    }

    if (this.carriedItems.length === 0) {
      if (order.status === 'needs_order') {
        order.status = 'queued';
        customer.state = 'waiting';
        soundManager.playClick();
        this.pushToast(`Took Seat #${seatId + 1} ticket: ${order.label}`, 'success');
        this.notify();
        return true;
      }
      this.pushToast(`Bring ${order.label} to Seat #${seatId + 1}!`, 'info');
      return false;
    }

    const selection = this.findServingSelection(order);

    if (!selection) {
      const nonBurntCount = this.carriedItems.filter((item) => item.quality !== 'burnt').length;
      // Legacy behavior: a single/only burnt item served to a guest makes them walk out.
      if (nonBurntCount === 0) {
        const burntIndex = this.carriedItems.findIndex((item) => item.quality === 'burnt');
        if (burntIndex >= 0) {
          this.removeCarriedItemAt(burntIndex);
          this.dayStats.unhappyGuests += 1;
          this.ratingPenalty = clamp(this.ratingPenalty + 6, 0, 40);
          this.removeCustomerOrders(customer.id);
          customer.state = 'leaving';
          const seat = this.seats.find((s) => s.seatId === seatId);
          if (seat) {
            seat.occupiedBy = null;
            seat.isDirty = true;
          }
          soundManager.playError();
          this.emitFeedback({
            text: 'BURNT!',
            tone: 'warn',
            target: { kind: 'seat', seatId },
          });
          const hadActiveStreak = this.getComboTier(this.comboCount).multiplier >= 2;
          this.breakCombo('burnt', { kind: 'seat', seatId }, 0.42);
          this.pushToast(
            `Served burnt food to Seat #${seatId + 1}! Guest walked out (-6 Pop)${
              hadActiveStreak ? ' · Streak lost!' : ''
            }.`,
            'warn',
          );
          this.save();
          this.notify();
          return true;
        }
      }
      const nonBurnt = this.carriedItems.filter((item) => item.quality !== 'burnt');
      const combined = nonBurnt.length > 0 ? this.combineCarriedTrays(nonBurnt) : null;
      const missing = [
        order.needsBurger && !combined?.hasBurger ? 'Burger' : '',
        order.needsFries && !combined?.hasFries ? 'Fries' : '',
        order.needsCoffee && !combined?.hasCoffee ? 'Coffee' : '',
      ]
        .filter(Boolean)
        .join(' + ');
      this.pushToast(`Seat #${seatId + 1} also needs: ${missing}`, 'warn');
      return false;
    }

    const tray: HeldTrayContents = selection.tray;

    // Complete delivery with quality, speed & streak combo tip calculation
    const quality: GrillQuality = order.needsBurger ? tray.quality : 'good';
    const patienceRatio = clamp(customer.patience / customer.maxPatience, 0, 1);
    const mult = this.getProfitMultiplier();
    const baseEarned = Math.round(order.basePrice * mult);

    let tipMult = 0.0;
    let xpGain = 16;
    if (quality === 'good') {
      tipMult = 0.25 + patienceRatio * 0.2;
      xpGain = 24;
      this.dayStats.happyGuests += 1;
      this.ratingPenalty = Math.max(0, this.ratingPenalty - 1);
    } else if (quality === 'overcooked' || quality === 'undercooked') {
      tipMult = patienceRatio > 0.5 ? 0.08 : 0;
      xpGain = 12;
      this.dayStats.unhappyGuests += 1;
      this.ratingPenalty = clamp(this.ratingPenalty + 2, 0, 40);
    } else {
      tipMult = 0;
      xpGain = 4;
      this.dayStats.unhappyGuests += 1;
      this.ratingPenalty = clamp(this.ratingPenalty + 5, 0, 40);
    }

    let comboMultiplier = 1;
    let comboTipBonus = 0;
    let leveledUpCombo = false;
    let comboTierLabel = '';
    let hadActiveStreakOnBurnt = false;
    if (quality === 'burnt') {
      hadActiveStreakOnBurnt = this.getComboTier(this.comboCount).multiplier >= 2;
    } else {
      const prevTier = this.getComboTier(this.comboCount);
      this.comboCount += 1;
      this.comboTimer = this.comboMaxWindow;
      if (this.comboCount > this.bestStreak) {
        this.bestStreak = this.comboCount;
      }
      const nextTier = this.getComboTier(this.comboCount);
      comboMultiplier = nextTier.multiplier;
      comboTierLabel = nextTier.label;
      leveledUpCombo = nextTier.multiplier > prevTier.multiplier;
      if (comboMultiplier >= 2) {
        const baseComboTip = Math.max(1, Math.round(order.basePrice * COMBO_BASE_TIP_RATE));
        comboTipBonus = baseComboTip * comboMultiplier;
      }
    }

    const isPerfectServe = quality === 'good' && Boolean(tray.perfect);
    if (isPerfectServe) xpGain += PERFECT_BONUS_XP;
    const baseTip = Math.round(baseEarned * tipMult);
    const perfectBonus = isPerfectServe ? Math.round(baseEarned * PERFECT_TIP_BONUS_RATE) : 0;
    const tip = baseTip + perfectBonus + comboTipBonus;
    const billDue = baseEarned + tip;

    // Payment is collected once at the register checkout, never at serve time.
    this.totalServed += 1;
    this.dayStats.ordersServed += 1;
    if (quality === 'burnt') {
      this.emitFeedback({
        text: 'BURNT!',
        tone: 'warn',
        target: { kind: 'seat', seatId },
      });
      this.breakCombo('burnt', { kind: 'seat', seatId }, 0.42);
    } else {
      let popupOffset = 0;
      if (isPerfectServe) {
        this.emitFeedback({
          text: '★ PERFECT',
          tone: 'perfect',
          target: { kind: 'seat', seatId },
        });
        popupOffset += 0.42;
      }
      if (leveledUpCombo) {
        this.emitFeedback({
          text: `${comboMultiplier}x TIP COMBO!`,
          tone: comboMultiplier >= 5 ? 'level' : 'perfect',
          target: { kind: 'seat', seatId },
          offsetY: popupOffset,
        });
        popupOffset += 0.42;
      }
      if (comboTipBonus > 0) {
        this.emitFeedback({
          text: `COMBO +$${comboTipBonus}`,
          tone: 'perfect',
          target: { kind: 'seat', seatId },
          offsetY: popupOffset,
        });
        popupOffset += 0.42;
      }
      this.emitFeedback({
        text: `+${xpGain} XP`,
        tone: 'xp',
        target: { kind: 'seat', seatId },
        offsetY: popupOffset,
      });
    }
    this.awardXp(xpGain);

    this.orders = this.orders.filter((o) => o.id !== order.id);
    customer.state = 'drinking';
    customer.stateTimer =
      CHECKOUT_EAT_MIN_SEC + Math.random() * (CHECKOUT_EAT_MAX_SEC - CHECKOUT_EAT_MIN_SEC);
    this.registerPendingBill(
      customer.id,
      order,
      billDue,
      perfectBonus,
      tip,
      comboTipBonus,
      comboMultiplier,
    );

    // Remove only the carried item(s) used for this order
    this.removeCarriedItemsAt(selection.indices);

    const comboNote =
      comboTipBonus > 0
        ? ` · ${comboMultiplier}x ${leveledUpCombo ? `${comboTierLabel} ` : ''}Combo +$${comboTipBonus}`
        : hadActiveStreakOnBurnt
          ? ' · Streak lost!'
          : '';
    this.pushToast(
      `Seat #${seatId + 1} served (${quality})! Bill $${billDue} due at register${
        isPerfectServe ? ` · ★ PERFECT +$${perfectBonus}` : ''
      }${comboNote} · +${xpGain} XP`,
      quality === 'good' ? 'success' : 'warn',
    );
    soundManager.playServeSuccess();
    if (leveledUpCombo) {
      soundManager.playComboChime(comboMultiplier);
    }
    this.checkQuestProgress();
    this.save();
    this.notify();
    return true;
  }

  public endDayNow(): void {
    if (this.daySummary) return;
    const autoCollected = this.autoCollectBillsAtClosing();
    if (autoCollected > 0) {
      this.emitRegisterPopup(`+$${autoCollected}`, 'cash', 0);
    }
    this.questDaysCompleted += 1;
    this.checkQuestProgress();
    this.dayProfitDoubled = false;
    this.daySummary = {
      dayNumber: this.dayNumber,
      ordersServed: this.dayStats.ordersServed,
      happyGuests: this.dayStats.happyGuests,
      unhappyGuests: this.dayStats.unhappyGuests,
      tips: Math.round(this.dayStats.tips),
      revenue: Math.round(this.dayStats.revenue),
      expenses: Math.round(this.dayStats.expenses),
      netProfit: Math.round(this.dayStats.revenue - this.dayStats.expenses),
      xpEarned: this.dayStats.xpEarned,
      level: this.level,
      xp: this.xp,
      xpToNext: this.getXpToNext(),
    };
    this.save();
    // Day completion is a natural cloud-save checkpoint (no-op for guests).
    void this.profiles.syncNow(false);
    this.notify();
  }

  public startNextDay(): void {
    this.daySummary = null;
    this.dayProfitDoubled = false;
    this.dayNumber += 1;
    this.clockMinutes = DAY_OPEN_MINUTES;
    this.resetDayStats();
    this.orders = [];
    this.customers = [];
    this.pendingCheckouts = [];
    this.pendingBills.clear();
    this.checkoutStaffTimer = 0;
    this.comboCount = 0;
    this.comboTimer = 0;
    this.seats.forEach((s) => {
      s.occupiedBy = null;
    });
    this.spawnTimer = 1.4;
    this.beginShiftCommute();
    this.pushToast(`Day ${String(this.dayNumber).padStart(2, '0')} open! Fresh morning shift.`, 'success');
    this.save();
    this.notify();
  }

  private updateCookingSlots(dt: number, boostMultiplier: number): void {
    // Step 17: boost speeds active cooking/grill progress by +50%, while the
    // post-cook burn grace timer stays on real time so ready food isn't punished.
    const cookDt = dt * boostMultiplier;
    for (const slot of this.cookingSlots) {
      if (slot.state === 'idle' || slot.state === 'burnt') {
        refreshSlotArcadeState(slot);
        continue;
      }
      const prevPhase = slot.phase;

      if (slot.station === 'grill') {
        if (!slot.isFlipped) {
          const prevSideA = slot.sideACook;
          slot.sideACook = Math.min(130, slot.sideACook + GRILL_RATE_PER_SEC * cookDt);
          slot.elapsed = Math.min(slot.duration, (slot.sideACook / 100) * (slot.duration * 0.55));
          slot.quality = computeGrillQuality(slot.sideACook, slot.sideBCook, false);
          if (prevSideA < 72 && slot.sideACook >= 72) {
            this.emitFeedback({
              text: 'FLIP!',
              tone: 'perfect',
              target: { kind: 'slot', slotId: slot.id },
            });
            this.pushToast(`Flip ${slot.label} now! Side A ready.`, 'info');
          }
          if (slot.sideACook >= 122) {
            slot.state = 'burnt';
            slot.quality = 'burnt';
            soundManager.playError();
            this.emitFeedback({
              text: 'BURNT!',
              tone: 'warn',
              target: { kind: 'slot', slotId: slot.id },
            });
            this.pushToast(`${slot.label} burnt on Side A! Discard in Trash Bin.`, 'warn');
          } else if (slot.sideACook >= 68) {
            slot.state = 'ready';
          }
        } else {
          slot.sideBCook = Math.min(130, slot.sideBCook + GRILL_RATE_PER_SEC * cookDt);
          slot.elapsed = Math.min(
            slot.duration,
            slot.duration * 0.5 + (slot.sideBCook / 100) * (slot.duration * 0.5),
          );
          const prevState = slot.state;
          slot.quality = computeGrillQuality(slot.sideACook, slot.sideBCook, true);
          if (slot.quality === 'burnt') {
            slot.state = 'burnt';
            soundManager.playError();
            this.emitFeedback({
              text: 'BURNT!',
              tone: 'warn',
              target: { kind: 'slot', slotId: slot.id },
            });
            this.pushToast(`${slot.label} burnt! Take to Trash Bin.`, 'warn');
          } else if (slot.quality === 'good') {
            slot.state = 'ready';
            if (prevState !== 'ready') {
              this.emitFeedback({
                text: 'READY!',
                tone: 'perfect',
                target: { kind: 'slot', slotId: slot.id },
              });
              this.pushToast(`Patty ready on ${slot.label}! Press E to pick up.`, 'success');
            }
          } else if (slot.quality === 'overcooked') {
            slot.state = 'ready';
          } else {
            slot.state = 'cooking';
          }
        }
      } else if (slot.state === 'cooking') {
        // Twin Fryer timer
        slot.elapsed += cookDt;
        if (slot.elapsed >= slot.duration) {
          slot.elapsed = slot.duration;
          slot.state = 'ready';
          slot.quality = 'good';
          slot.burnElapsed = 0;
          this.emitFeedback({
            text: 'READY!',
            tone: 'perfect',
            target: { kind: 'slot', slotId: slot.id },
          });
          this.pushToast(`${slot.label} is ready!`, 'success');
        }
      } else if (slot.state === 'ready') {
        slot.burnElapsed += dt;
        if (slot.burnElapsed >= slot.burnDuration) {
          slot.burnElapsed = slot.burnDuration;
          slot.state = 'burnt';
          slot.quality = 'burnt';
          soundManager.playError();
          this.emitFeedback({
            text: 'BURNT!',
            tone: 'warn',
            target: { kind: 'slot', slotId: slot.id },
          });
          this.pushToast(`${slot.label} burnt! Pick up and toss in Trash Bin.`, 'warn');
        }
      }

      refreshSlotArcadeState(slot);
      if (prevPhase !== slot.phase && slot.phase === 'perfect') {
        soundManager.playOrderBell();
      }
    }
  }

  public tick(rawDt: number): void {
    const dt = Math.min(rawDt, 0.05);
    if (this.toast) {
      this.toast.ttl -= dt;
      if (this.toast.ttl <= 0) {
        this.toast = null;
        this.notify();
      }
    }

    if (this.phase !== 'playing' || this.daySummary !== null) return;

    this.dayTime += dt;
    this.clockMinutes += dt * CLOCK_MINUTES_PER_REAL_SEC;
    if (this.clockMinutes >= DAY_CLOSE_MINUTES) {
      this.clockMinutes = DAY_CLOSE_MINUTES;
      this.endDayNow();
      return;
    }
    // Step 18A: café staff + upstairs office workers clock out at 6:00 PM and
    // walk home while the storefront can still serve until 10:00 PM close.
    if (!this.shiftEndTriggered && this.clockMinutes >= SHIFT_END_MINUTES) {
      this.beginShiftEnd();
    }

    const boostMultiplier = this.getSpeedBoostMultiplier();
    const workMult = this.getOwnerWorkSpeedMultiplier();
    if (this.speedBoostTimer > 0) {
      this.speedBoostTimer = Math.max(0, this.speedBoostTimer - dt);
    }

    this.brewingFlashTimer = Math.max(0, this.brewingFlashTimer - dt);
    if (this.comboCount > 0 && !this.comboPaused) {
      this.comboTimer = Math.max(0, this.comboTimer - dt);
      if (this.comboTimer <= 0) {
        this.breakCombo('expired', { kind: 'player' });
      }
    }
    this.updateCookingSlots(dt, boostMultiplier * workMult);

    // Dirty table penalty drifts cleanliness gently downward
    const dirtyCount = this.seats.filter((s) => s.isDirty).length;
    if (dirtyCount > 0) {
      this.cleanliness = clamp(this.cleanliness - dirtyCount * 0.45 * dt, 20, 100);
    } else {
      this.cleanliness = clamp(this.cleanliness + 0.6 * dt, 20, 100);
    }

    // Periodic staff wages (every 60s of active play)
    this.wageTimer += dt;
    if (this.wageTimer >= 60) {
      this.wageTimer = 0;
      const wageTotal = this.cafeStaff
        .filter((s) => s.hired && s.active)
        .reduce((sum, s) => sum + s.wagePerMinute, 0);
      if (wageTotal > 0) {
        this.cash = Math.max(0, this.cash - wageTotal);
        this.dayStats.expenses += wageTotal;
        this.pushToast(`Hourly staff payroll: -$${wageTotal}`, 'info');
      }
    }

    // Spawner scaled by popularity. Step 18A holds the first guest until the
    // morning commuters have reached their stations.
    const commutersArriving = this.hasArrivingCommuters();
    if (commutersArriving) {
      this.spawnTimer = Math.max(this.spawnTimer, 0.6);
    } else {
      this.spawnTimer -= dt;
    }
    if (this.spawnTimer <= 0) {
      this.trySpawnCustomer();
      const pop = this.getPopularity();
      this.spawnTimer = clamp(9.5 - pop * 0.045, 2.8, 9.0);
    }

    // Keep coffee machines progressing orders once started
    const brewRate =
      (0.22 + (this.inventory.coffeeMachines - 1) * 0.14) * boostMultiplier * workMult;
    for (const order of this.orders) {
      if (order.status === 'brewing') {
        order.brewProgress = Math.min(1, order.brewProgress + brewRate * dt);
        if (order.brewProgress >= 1) {
          order.status = 'ready';
          soundManager.playOrderBell();
          this.emitFeedback({
            text: 'READY!',
            tone: 'perfect',
            target: { kind: 'espresso' },
          });
        }
      }
    }

    this.updateCustomers(dt);
    this.updateCafeStaff(dt);
    this.updateOfficeWorkers(dt);
    this.updateCheckoutStaff(dt);
    this.updateEspressoDisplay();
    this.updateWarningTicks(dt);

    // Auto-save every 8 seconds
    this.saveTimer += dt;
    if (this.saveTimer >= 8) {
      this.saveTimer = 0;
      this.save();
    }
  }

  private pickOrderType(): OrderTicketType {
    const roll = Math.random();
    if (roll < 0.32) return 'coffee';
    if (roll < 0.52) return 'fries';
    if (roll < 0.78) return 'burger';
    return 'combo';
  }

  private trySpawnCustomer(): void {
    const openSeats = this.seats.filter((s) => s.occupiedBy === null && !s.isDirty);
    if (openSeats.length === 0) return;

    const chosen = openSeats[Math.floor(Math.random() * openSeats.length)];
    if (!chosen) return;

    const drink = MENU_DRINKS[Math.floor(Math.random() * MENU_DRINKS.length)] ?? MENU_DRINKS[0];
    if (!drink) return;

    const orderType = this.pickOrderType();
    const id = this.nextCustomerId++;
    const maxPatience = orderType === 'combo' ? 88 : orderType === 'burger' ? 76 : 66;
    const customer: CustomerEntity = {
      id,
      seatId: chosen.seatId,
      gender: Math.random() > 0.5 ? 'female' : 'male',
      shirtHex: SHIRT_PALETTE[id % SHIRT_PALETTE.length] ?? 0x3b82f6,
      hairHex: HAIR_PALETTE[id % HAIR_PALETTE.length] ?? 0x1f2937,
      skinHex: SKIN_PALETTE[id % SKIN_PALETTE.length] ?? 0xf2c6a0,
      state: 'entering',
      x: ZONES.customerEntry.x + (Math.random() - 0.5) * 1.4,
      y: 0,
      z: ZONES.customerEntry.z,
      yaw: Math.PI,
      anim: 'walk',
      drinkName: drink.name,
      orderType,
      stateTimer: 0,
      patience: maxPatience,
      maxPatience,
      dirtyLeft: false,
    };

    chosen.occupiedBy = id;
    this.customers.push(customer);
  }

  private updateCustomers(dt: number): void {
    for (let i = this.customers.length - 1; i >= 0; i -= 1) {
      const c = this.customers[i];
      if (!c) continue;
      const spot = SEAT_SPOTS[c.seatId];
      if (!spot) continue;

      if (c.state === 'entering') {
        const res = moveToward(c.x, c.z, spot.x, spot.z, 2.35, dt);
        c.x = res.x;
        c.z = res.z;
        c.yaw = res.yaw;
        c.anim = 'walk';
        if (res.arrived) {
          c.state = 'ordering';
          c.yaw = spot.facingYaw;
          c.anim = 'sit';
          const drink = MENU_DRINKS.find((d) => d.name === c.drinkName) ?? MENU_DRINKS[0];
          const needsBurger = c.orderType === 'burger' || c.orderType === 'combo';
          const needsFries = c.orderType === 'fries' || c.orderType === 'combo';
          const needsCoffee = c.orderType === 'coffee' || c.orderType === 'combo';
          const basePrice =
            c.orderType === 'combo'
              ? 28
              : c.orderType === 'burger'
                ? 17
                : c.orderType === 'fries'
                  ? 10
                  : drink
                    ? drink.basePrice
                    : 12;
          const label =
            c.orderType === 'combo'
              ? 'Combo (Burger + Fries + Coffee)'
              : c.orderType === 'burger'
                ? 'Café Burger'
                : c.orderType === 'fries'
                  ? 'Crispy Fries'
                  : c.drinkName;
          this.orders.push({
            id: this.nextOrderId++,
            customerId: c.id,
            seatId: c.seatId,
            seatNumber: c.seatId + 1,
            orderType: c.orderType,
            label,
            drinkName: c.drinkName,
            needsBurger,
            needsFries,
            needsCoffee,
            basePrice,
            status: 'needs_order',
            brewProgress: 0,
            patience: c.patience,
            maxPatience: c.maxPatience,
          });
          soundManager.playOrderBell();
        }
      } else if (c.state === 'ordering' || c.state === 'waiting') {
        c.anim = 'sit';
        c.yaw = spot.facingYaw;
        c.patience -= dt * 0.65;
        const order = this.orders.find((o) => o.customerId === c.id);
        if (order) {
          order.patience = Math.max(0, c.patience);
        }
        if (c.patience <= 0) {
          this.removeCustomerOrders(c.id);
          c.state = 'leaving';
          c.dirtyLeft = false;
          this.dayStats.unhappyGuests += 1;
          this.ratingPenalty = clamp(this.ratingPenalty + 4, 0, 40);
          const seat = this.seats.find((s) => s.seatId === c.seatId);
          if (seat && seat.occupiedBy === c.id) seat.occupiedBy = null;
          const hadActiveStreak = this.getComboTier(this.comboCount).multiplier >= 2;
          this.breakCombo('angry', { kind: 'seat', seatId: c.seatId });
          this.pushToast(
            `Seat #${c.seatId + 1} walked out! Rating -4 Pop${
              hadActiveStreak ? ' · Streak lost!' : ''
            }.`,
            'warn',
          );
        }
      } else if (c.state === 'drinking') {
        c.anim = 'eat';
        c.stateTimer -= dt;
        if (c.stateTimer <= 0) {
          this.enqueueCheckoutForCustomer(c);
          c.state = 'leaving';
          c.dirtyLeft = true;
          const seat = this.seats.find((s) => s.seatId === c.seatId);
          if (seat) {
            seat.occupiedBy = null;
            seat.isDirty = true;
          }
        }
      } else if (c.state === 'leaving') {
        const res = moveToward(c.x, c.z, ZONES.customerEntry.x, ZONES.customerEntry.z + 1.5, 2.5, dt);
        c.x = res.x;
        c.z = res.z;
        c.yaw = res.yaw;
        c.anim = 'walk';
        if (res.arrived) {
          const seat = this.seats.find((s) => s.seatId === c.seatId);
          if (seat && seat.occupiedBy === c.id) {
            seat.occupiedBy = null;
          }
          this.customers.splice(i, 1);
        }
      }
    }
  }

  private hasArrivingCommuters(): boolean {
    for (const member of this.cafeStaff) {
      if (member.hired && member.active && member.shiftPhase === 'arriving') return true;
    }
    for (const worker of this.officeWorkers) {
      if (worker.shiftPhase === 'arriving') return true;
    }
    return false;
  }

  /** Step 18A: every hired on-duty worker starts the day on the street sidewalk and walks in. */
  private beginShiftCommute(): void {
    this.shiftEndTriggered = false;
    for (const member of this.cafeStaff) {
      if (member.hired && member.active) {
        const spawn = STAFF_SPAWN_POINTS[member.id];
        member.x = spawn.x;
        member.z = spawn.z;
        member.yaw = Math.PI;
        member.targetX = spawn.x;
        member.targetZ = spawn.z;
        member.anim = 'walk';
        member.workTimer = 0;
        member.routeStep = 0;
        member.shiftPhase = 'arriving';
      } else {
        member.shiftPhase = 'off';
        member.anim = 'idle';
        member.workTimer = 0;
      }
    }
    for (const worker of this.officeWorkers) {
      worker.x = 0.5 + worker.deskIndex * 0.42;
      worker.y = 0;
      worker.z = 12.45 + worker.deskIndex * 0.18;
      worker.yaw = Math.PI;
      worker.anim = 'walk';
      worker.routeStep = 0;
      worker.shiftPhase = 'arriving';
    }
  }

  /** Step 18A: 6:00 PM — everyone stands up and walks down/out along the sidewalk home. */
  private beginShiftEnd(): void {
    this.shiftEndTriggered = true;
    for (const member of this.cafeStaff) {
      if (member.hired && member.active && member.shiftPhase !== 'gone') {
        member.shiftPhase = 'leaving';
        member.routeStep = 0;
        member.workTimer = 0;
        member.anim = 'walk';
      }
    }
    for (const worker of this.officeWorkers) {
      if (worker.shiftPhase !== 'gone') {
        worker.shiftPhase = 'leaving';
        worker.routeStep = 0;
        worker.anim = 'walk';
      }
    }
  }

  private updateCafeStaff(dt: number): void {
    const workMult = this.getOwnerWorkSpeedMultiplier();
    for (const member of this.cafeStaff) {
      if (!member.hired) continue;
      if (!member.active) {
        member.anim = 'idle';
        continue;
      }

      if (member.shiftPhase === 'arriving' || member.shiftPhase === 'leaving') {
        const route =
          member.shiftPhase === 'arriving'
            ? STAFF_ARRIVE_ROUTES[member.id]
            : STAFF_LEAVE_ROUTES[member.id];
        const wp = route[member.routeStep];
        if (wp) {
          const speed = member.shiftPhase === 'arriving' ? 4.05 : 3.85;
          const mv = moveToward(member.x, member.z, wp.x, wp.z, speed, dt);
          member.x = mv.x;
          member.z = mv.z;
          member.yaw = mv.yaw;
          member.anim = 'walk';
          if (mv.arrived) {
            member.routeStep += 1;
          }
        } else if (member.shiftPhase === 'arriving') {
          const home = this.getStaffHome(member.id);
          member.x = home.x;
          member.z = home.z;
          member.yaw = home.yaw;
          member.anim = member.id === 'orderManager' ? 'tap' : 'idle';
          member.workTimer = 0;
          member.shiftPhase = 'working';
        } else {
          member.anim = 'idle';
          member.shiftPhase = 'gone';
        }
        continue;
      }
      if (member.shiftPhase === 'gone') {
        member.anim = 'idle';
        continue;
      }
      if (member.shiftPhase === 'off') {
        member.shiftPhase = 'working';
      }

      if (member.id === 'orderManager') {
        const home = this.getStaffHome('orderManager');
        const mv = moveToward(member.x, member.z, home.x, home.z, 2.5, dt);
        member.x = mv.x;
        member.z = mv.z;
        member.yaw = mv.arrived ? home.yaw : mv.yaw;
        const pending = this.orders.find((o) => o.status === 'needs_order');
        if (mv.arrived) {
          // Stationed at the POS terminal across the counter: typing/tapping + head nods.
          member.anim = 'tap';
          if (pending) {
            member.workTimer += dt * workMult;
            if (member.workTimer >= 1.7) {
              member.workTimer = 0;
              pending.status = 'queued';
              const c = this.customers.find((cust) => cust.id === pending.customerId);
              if (c) c.state = 'waiting';
            }
          } else {
            member.workTimer = 0;
          }
        } else {
          member.anim = 'walk';
          member.workTimer = 0;
        }
      } else if (member.id === 'cook') {
        const home = this.getStaffHome('cook');
        const mv = moveToward(member.x, member.z, home.x, home.z, 2.7, dt);
        member.x = mv.x;
        member.z = mv.z;
        member.yaw = mv.arrived ? home.yaw : mv.yaw;

        const brewing = this.orders.find((o) => o.status === 'brewing' && o.orderType === 'coffee');
        if (mv.arrived && brewing) {
          member.anim = 'work';
          brewing.brewProgress = Math.min(1, brewing.brewProgress + 0.16 * dt * workMult);
        } else {
          const queued = this.orders.find((o) => o.status === 'queued' && o.orderType === 'coffee');
          if (mv.arrived && queued && this.consumeOneDrinkStock()) {
            queued.status = 'brewing';
            queued.brewProgress = 0.08;
            member.anim = 'work';
          } else {
            member.anim = mv.arrived ? 'idle' : 'walk';
          }
        }
      } else if (member.id === 'waiter') {
        const ready = this.orders.find((o) => o.status === 'ready' && o.orderType === 'coffee');
        if (ready) {
          const seatSpot = SEAT_SPOTS[ready.seatId];
          if (seatSpot) {
            const tx = seatSpot.tableX;
            const tz = seatSpot.tableZ + 0.55;
            const mv = moveToward(member.x, member.z, tx, tz, 3.1 * workMult, dt);
            member.x = mv.x;
            member.z = mv.z;
            member.yaw = mv.yaw;
            member.anim = mv.arrived ? 'work' : 'walk';
            if (mv.arrived) {
              this.deliverOrder(ready);
            }
          }
        } else {
          const home = this.getStaffHome('waiter');
          const mv = moveToward(member.x, member.z, home.x, home.z, 2.4, dt);
          member.x = mv.x;
          member.z = mv.z;
          member.yaw = mv.arrived ? home.yaw : mv.yaw;
          member.anim = mv.arrived ? 'idle' : 'walk';
        }
      } else if (member.id === 'cleaner') {
        const dirtySeat = this.seats.find((s) => s.isDirty);
        if (dirtySeat) {
          const seatSpot = SEAT_SPOTS[dirtySeat.seatId];
          if (seatSpot) {
            const mv = moveToward(member.x, member.z, seatSpot.tableX, seatSpot.tableZ + 0.65, 2.75, dt);
            member.x = mv.x;
            member.z = mv.z;
            member.yaw = mv.yaw;
            if (mv.arrived) {
              member.anim = 'work';
              member.workTimer += dt * workMult;
              if (member.workTimer >= 1.8) {
                member.workTimer = 0;
                dirtySeat.isDirty = false;
                this.cleanliness = clamp(this.cleanliness + 12, 0, 100);
              }
            } else {
              member.anim = 'walk';
            }
          }
        } else {
          const home = this.getStaffHome('cleaner');
          const mv = moveToward(member.x, member.z, home.x, home.z, 2.2, dt);
          member.x = mv.x;
          member.z = mv.z;
          member.yaw = mv.arrived ? home.yaw : mv.yaw;
          member.anim = mv.arrived ? 'idle' : 'walk';
          member.workTimer = 0;
        }
      }
    }
  }

  private updateOfficeWorkers(dt: number): void {
    const speed = 4.2;
    for (const worker of this.officeWorkers) {
      const desk = OFFICE_DESK_SPOTS[worker.deskIndex];
      if (worker.shiftPhase === 'working') {
        if (desk) {
          worker.x = desk.x;
          worker.y = WORLD.floor2Y;
          worker.z = desk.z;
          worker.yaw = desk.facingYaw;
        }
        worker.anim = 'type';
        continue;
      }
      if (worker.shiftPhase === 'gone' || worker.shiftPhase === 'off') {
        worker.anim = 'idle';
        continue;
      }

      const isArriving = worker.shiftPhase === 'arriving';
      let targetX = 0;
      let targetY = 0;
      let targetZ = 0;
      let isDeskTarget = false;
      let hasTarget = true;
      if (isArriving) {
        if (worker.routeStep < OFFICE_ARRIVE_ROUTE.length) {
          const wp = OFFICE_ARRIVE_ROUTE[worker.routeStep]!;
          targetX = wp.x;
          targetY = wp.y ?? 0;
          targetZ = wp.z;
        } else if (desk) {
          // Step 18A: walk via the central aisle, around the desk's side lane,
          // then to the chair so commuters never clip through desks.
          const extra = worker.routeStep - OFFICE_ARRIVE_ROUTE.length;
          if (extra === 0) {
            targetX = desk.x - 1.15;
            targetY = WORLD.floor2Y;
            targetZ = -4.65;
          } else if (extra === 1) {
            targetX = desk.x - 1.15;
            targetY = WORLD.floor2Y;
            targetZ = desk.z;
          } else if (extra === 2) {
            targetX = desk.x;
            targetY = WORLD.floor2Y;
            targetZ = desk.z;
            isDeskTarget = true;
          } else {
            hasTarget = false;
          }
        } else {
          hasTarget = false;
        }
      } else {
        // Leaving: reverse the side-lane detour before walking down the stairs.
        if (worker.routeStep < 2 && desk) {
          if (worker.routeStep === 0) {
            targetX = desk.x - 1.15;
            targetY = WORLD.floor2Y;
            targetZ = desk.z;
          } else {
            targetX = desk.x - 1.15;
            targetY = WORLD.floor2Y;
            targetZ = -4.65;
          }
        } else {
          const leaveIndex = worker.routeStep - 2;
          if (leaveIndex < OFFICE_LEAVE_ROUTE.length) {
            const wp = OFFICE_LEAVE_ROUTE[leaveIndex]!;
            targetX = wp.x;
            targetY = wp.y ?? 0;
            targetZ = wp.z;
          } else {
            hasTarget = false;
          }
        }
      }
      if (!hasTarget) {
        worker.anim = 'idle';
        worker.shiftPhase = 'gone';
        continue;
      }

      const dx = targetX - worker.x;
      const dz = targetZ - worker.z;
      const dist = Math.hypot(dx, dz);
      if (dist < 0.08) {
        worker.x = targetX;
        worker.y = targetY;
        worker.z = targetZ;
        if (isDeskTarget) {
          worker.shiftPhase = 'working';
          worker.anim = 'type';
          if (desk) worker.yaw = desk.facingYaw;
        } else {
          worker.routeStep += 1;
        }
        continue;
      }
      const step = Math.min(dist, speed * dt);
      worker.x += (dx / dist) * step;
      worker.z += (dz / dist) * step;
      worker.y += (targetY - worker.y) * Math.min(1, step / dist);
      worker.yaw = Math.atan2(dx, dz);
      worker.anim = 'walk';
      if (dist - step < 0.08) {
        worker.x = targetX;
        worker.y = targetY;
        worker.z = targetZ;
        if (isDeskTarget) {
          worker.shiftPhase = 'working';
          worker.anim = 'type';
          if (desk) worker.yaw = desk.facingYaw;
        } else {
          worker.routeStep += 1;
        }
      }
    }
  }

  private deliverOrder(order: CustomerOrder, perfect = false): number {
    const idx = this.orders.findIndex((o) => o.id === order.id);
    if (idx >= 0) {
      this.orders.splice(idx, 1);
    }
    const customer = this.customers.find((c) => c.id === order.customerId);
    if (customer) {
      customer.state = 'drinking';
      customer.stateTimer =
        CHECKOUT_EAT_MIN_SEC + Math.random() * (CHECKOUT_EAT_MAX_SEC - CHECKOUT_EAT_MIN_SEC);
    }
    const mult = this.getProfitMultiplier();
    const earned = Math.round(order.basePrice * mult);
    const baseTip = Math.round(earned * 0.12);
    const perfectBonus = perfect ? Math.round(earned * PERFECT_TIP_BONUS_RATE) : 0;
    const tip = baseTip + perfectBonus;
    const billDue = earned + tip;
    const xpGain = 15 + (perfect ? PERFECT_BONUS_XP : 0);

    // Payment is collected once at the register checkout, never at delivery time.
    this.totalServed += 1;
    this.dayStats.ordersServed += 1;
    this.dayStats.happyGuests += 1;
    if (customer) {
      this.registerPendingBill(customer.id, order, billDue, perfectBonus, tip);
    }
    soundManager.playServeSuccess();
    let popupOffset = 0;
    if (perfect && perfectBonus > 0) {
      this.emitFeedback({
        text: '★ PERFECT',
        tone: 'perfect',
        target: { kind: 'seat', seatId: order.seatId },
      });
      popupOffset += 0.42;
    }
    this.emitFeedback({
      text: `+${xpGain} XP`,
      tone: 'xp',
      target: { kind: 'seat', seatId: order.seatId },
      offsetY: popupOffset,
    });
    this.awardXp(xpGain);
    this.pushToast(
      `Delivered ${order.drinkName} to Seat #${order.seatNumber}! Bill $${billDue} due at register${
        perfect ? ` · ★ PERFECT +$${perfectBonus}` : ''
      }.`,
      'success',
    );
    this.checkQuestProgress();
    this.save();
    return perfectBonus;
  }

  private buildCheckoutLabel(order: CustomerOrder): string {
    let short = 'Coffee';
    if (order.orderType === 'combo') {
      short = 'Combo';
    } else if (order.orderType === 'burger') {
      short = 'Burger';
    } else if (order.orderType === 'fries') {
      short = 'Fries';
    } else {
      const drink = order.drinkName.trim() || 'Coffee';
      short = drink.charAt(0).toUpperCase() + drink.slice(1);
    }
    return `#${order.seatNumber} ${short}`;
  }

  private registerPendingBill(
    customerId: number,
    order: CustomerOrder,
    billDue: number,
    perfectBonusIncluded: number,
    tipIncluded: number,
    comboBonusIncluded = 0,
    comboMultiplier = 1,
  ): void {
    const safeBill = Math.max(1, Math.round(billDue));
    this.pendingBills.set(customerId, {
      orderLabel: this.buildCheckoutLabel(order),
      billDue: safeBill,
      perfectBonusIncluded: Math.max(0, Math.min(safeBill, Math.round(perfectBonusIncluded))),
      comboBonusIncluded: Math.max(0, Math.min(safeBill, Math.round(comboBonusIncluded))),
      comboMultiplier: Math.max(1, Math.min(5, Math.round(comboMultiplier))),
      tipIncluded: Math.max(0, Math.min(safeBill, Math.round(tipIncluded))),
      seatIndex: order.seatId,
    });
  }

  private enqueueCheckoutForCustomer(customer: CustomerEntity): void {
    const bill = this.pendingBills.get(customer.id);
    if (!bill) return;
    this.pendingBills.delete(customer.id);
    if (this.pendingCheckouts.length >= MAX_PENDING_CHECKOUTS) {
      // Queue is at its persistence safety cap: settle this bill at base value instead of dropping it.
      this.cash += bill.billDue;
      this.totalRevenue += bill.billDue;
      this.dayStats.revenue += bill.billDue;
      this.dayStats.tips += bill.tipIncluded;
      this.save();
      this.notify();
      return;
    }
    const cashTendered = computeCashTendered(bill.billDue);
    const checkout: PendingCheckout = {
      id: `chk-${this.nextCheckoutId++}`,
      orderLabel: bill.orderLabel,
      billDue: bill.billDue,
      perfectBonusIncluded: bill.perfectBonusIncluded,
      cashTendered,
      changeDue: cashTendered - bill.billDue,
      ...(bill.seatIndex !== undefined ? { seatIndex: bill.seatIndex } : {}),
      tipIncluded: bill.tipIncluded,
      ...(bill.comboBonusIncluded > 0
        ? {
            comboBonusIncluded: bill.comboBonusIncluded,
            comboMultiplier: bill.comboMultiplier,
          }
        : {}),
    };
    const wasEmpty = this.pendingCheckouts.length === 0;
    this.pendingCheckouts.push(checkout);
    if (wasEmpty) {
      soundManager.playOrderBell();
      this.pushToast(`${checkout.orderLabel} is ready to pay at the counter register!`, 'success');
    }
    this.save();
    this.notify();
  }

  private emitRegisterPopup(text: string, tone: FeedbackEvent['tone'], offsetY = 0): void {
    this.emitFeedback({
      text,
      tone,
      target: {
        kind: 'world',
        x: REGISTER_SPOT.popupX,
        y: REGISTER_SPOT.popupY,
        z: REGISTER_SPOT.popupZ,
      },
      offsetY,
    });
  }

  private settleCheckoutBill(checkout: PendingCheckout, bonusTip: number): void {
    const safeBonus = Math.max(0, Math.round(bonusTip));
    const total = checkout.billDue + safeBonus;
    this.cash += total;
    this.totalRevenue += total;
    this.dayStats.revenue += total;
    this.dayStats.tips += (checkout.tipIncluded ?? 0) + safeBonus;
  }

  private collectCheckoutAt(
    index: number,
    bonusTip: number,
    opts: { playSounds: boolean; toastText?: string },
  ): PendingCheckout | null {
    const [checkout] = this.pendingCheckouts.splice(index, 1);
    if (!checkout) return null;
    this.settleCheckoutBill(checkout, bonusTip);
    if (opts.playSounds) {
      soundManager.playCash();
      if (bonusTip > 0) soundManager.playServeSuccess();
    }
    this.emitRegisterPopup(`+$${checkout.billDue}`, 'cash', 0);
    if (bonusTip > 0) {
      this.emitRegisterPopup(`CHANGE +$${bonusTip}`, 'perfect', 0.44);
    }
    if (opts.toastText) {
      this.pushToast(opts.toastText, bonusTip > 0 ? 'success' : 'info');
    }
    this.checkQuestProgress();
    this.save();
    this.notify();
    return checkout;
  }

  public setCheckoutMode(mode: CheckoutMode): void {
    if (mode !== 'quick' && mode !== 'register') return;
    if (this.checkoutMode === mode) return;
    this.checkoutMode = mode;
    soundManager.playClick();
    this.pushToast(
      mode === 'register'
        ? 'Checkout mode: Cash Register (+30% exact change bonus)'
        : 'Checkout mode: Quick Checkout (1-press E)',
      'info',
    );
    this.save();
    this.notify();
  }

  public toggleCheckoutMode(): CheckoutMode {
    this.setCheckoutMode(this.checkoutMode === 'quick' ? 'register' : 'quick');
    return this.checkoutMode;
  }

  public quickCheckout(checkoutId?: string): boolean {
    const index = checkoutId
      ? this.pendingCheckouts.findIndex((c) => c.id === checkoutId)
      : 0;
    const checkout = index >= 0 ? this.pendingCheckouts[index] : undefined;
    if (!checkout) {
      this.pushToast('No pending checkout to collect.', 'info');
      return false;
    }
    const paid = checkout.billDue;
    const removed = this.collectCheckoutAt(index, 0, {
      playSounds: true,
      toastText: `Quick checkout: ${checkout.orderLabel} paid $${paid}.`,
    });
    return removed !== null;
  }

  public submitRegisterChange(
    checkoutId: string,
    givenAmount: number,
  ): { ok: boolean; bonus: number; diff: number } {
    const index = this.pendingCheckouts.findIndex((c) => c.id === checkoutId);
    const checkout = index >= 0 ? this.pendingCheckouts[index] : undefined;
    if (!checkout) {
      soundManager.playError();
      return { ok: false, bonus: 0, diff: 0 };
    }
    const given = Number.isFinite(givenAmount) ? Math.max(0, Math.round(givenAmount)) : 0;
    const diff = given - checkout.changeDue;
    if (diff !== 0) {
      soundManager.playError();
      return { ok: false, bonus: 0, diff };
    }
    const bonus = Math.max(1, Math.round(checkout.billDue * CHECKOUT_BONUS_RATE));
    const paid = checkout.billDue;
    if (this.comboCount > 0) {
      this.comboTimer = Math.min(this.comboMaxWindow, this.comboTimer + COMBO_REGISTER_EXTEND_SECONDS);
    }
    this.collectCheckoutAt(index, bonus, {
      playSounds: true,
      toastText: `Exact change! ${checkout.orderLabel} paid $${paid} + $${bonus} register bonus${
        this.comboCount > 0 ? ` · +${COMBO_REGISTER_EXTEND_SECONDS}s streak` : ''
      }!`,
    });
    return { ok: true, bonus, diff: 0 };
  }

  private updateCheckoutStaff(dt: number): void {
    if (this.pendingCheckouts.length === 0) {
      this.checkoutStaffTimer = 0;
      return;
    }
    const staff = this.cafeStaff.find(
      (s) =>
        (s.id === 'waiter' || s.id === 'orderManager') &&
        s.hired &&
        s.active &&
        s.shiftPhase === 'working',
    );
    if (!staff) {
      this.checkoutStaffTimer = 0;
      return;
    }
    this.checkoutStaffTimer += dt;
    if (this.checkoutStaffTimer < CHECKOUT_STAFF_AUTO_DELAY_SEC) return;
    this.checkoutStaffTimer = 0;
    const checkout = this.pendingCheckouts[0];
    if (!checkout) return;
    this.collectCheckoutAt(0, 0, {
      playSounds: true,
      toastText: `${staff.name} auto-cleared ${checkout.orderLabel} checkout +$${checkout.billDue}.`,
    });
  }

  private autoCollectBillsAtClosing(): number {
    let total = 0;
    while (this.pendingCheckouts.length > 0) {
      const checkout = this.pendingCheckouts.shift();
      if (!checkout) break;
      total += checkout.billDue;
      this.cash += checkout.billDue;
      this.totalRevenue += checkout.billDue;
      this.dayStats.revenue += checkout.billDue;
      this.dayStats.tips += checkout.tipIncluded ?? 0;
    }
    for (const bill of this.pendingBills.values()) {
      total += bill.billDue;
      this.cash += bill.billDue;
      this.totalRevenue += bill.billDue;
      this.dayStats.revenue += bill.billDue;
      this.dayStats.tips += bill.tipIncluded;
    }
    this.pendingBills.clear();
    this.checkoutStaffTimer = 0;
    return total;
  }

  private removeCustomerOrders(customerId: number): void {
    this.orders = this.orders.filter((o) => o.customerId !== customerId);
  }

  public getHudSnapshot(): CafeHudSnapshot {
    this.updateEspressoDisplay();
    return {
      cafeName: this.cafeName,
      gender: this.gender,
      phase: this.phase,
      cameraMode: this.cameraMode,
      cash: Math.round(this.cash),
      totalRevenue: Math.round(this.totalRevenue),
      totalServed: this.totalServed,
      popularity: this.getPopularity(),
      profitMultiplier: this.getProfitMultiplier(),
      cleanliness: Math.round(this.cleanliness),
      dayNumber: this.dayNumber,
      clockLabel: formatClock(this.clockMinutes),
      level: this.level,
      xp: this.xp,
      xpToNext: this.getXpToNext(),
      activeCustomers: this.customers.filter((c) => c.state !== 'leaving').length,
      maxSeats: SEAT_SPOTS.length,
      pendingOrders: this.orders.filter((o) => o.status === 'needs_order').length,
      brewingOrders: this.orders.filter((o) => o.status === 'queued' || o.status === 'brewing').length,
      readyOrders: this.orders.filter((o) => o.status === 'ready').length,
      dirtyTables: this.seats.filter((s) => s.isDirty).length,
      inventory: { ...this.inventory },
      kitchenHolding: { ...this.kitchenHolding },
      heldItem: this.heldItem,
      heldQuality: this.heldQuality,
      heldPerfect: this.heldPerfect,
      heldTray: this.heldTray ? { ...this.heldTray } : null,
      trayLevel: this.trayLevel,
      maxCarryCapacity: this.getMaxCarryCapacity(),
      carriedItems: this.copyCarriedItemsForSnapshot(),
      trayUpgrade: this.getTrayUpgradeInfo(),
      assemblyBoard: { ...this.assemblyBoard },
      activeTickets: this.orders.map((o) => ({ ...o })),
      cookingSlots: this.cookingSlots.map((s) => ({ ...s })),
      espressoDisplay: { ...this.espressoDisplay },
      daySummary: this.daySummary ? { ...this.daySummary } : null,
      cafeStaff: this.cafeStaff.map((s) => ({ ...s })),
      officeWorkers: this.officeWorkers.map((w) => ({ ...w })),
      unlockedDesks: this.unlockedDesks,
      maxDesks: OFFICE_DESK_SPOTS.length,
      prompt: this.prompt ? { ...this.prompt } : null,
      playerFloor: this.playerFloor,
      toast: this.toast ? { ...this.toast } : null,
      lowStockKeys: this.getLowStockKeys(),
      activeQuest: getQuestHudState(this.currentQuestIndex, this.getQuestMetrics()),
      pendingDeliveryCount: this.deliveryBoxes.length,
      heldBoxLabel: this.heldBox ? this.heldBox.label : null,
      heldBoxQty: this.heldBox ? this.heldBox.quantity : 0,
      checkoutMode: this.checkoutMode,
      pendingCheckoutsCount: this.pendingCheckouts.length,
      frontCheckout: this.pendingCheckouts[0] ? { ...this.pendingCheckouts[0] } : null,
      comboCount: this.comboCount,
      comboMultiplier: this.getComboTier(this.comboCount).multiplier,
      comboLabel: this.getComboTier(this.comboCount).label,
      comboTimerRatio:
        this.comboCount > 0 && this.comboMaxWindow > 0
          ? clamp(this.comboTimer / this.comboMaxWindow, 0, 1)
          : 0,
      bestStreak: this.bestStreak,
      speedBoostRemainingSec: this.getSpeedBoostRemainingSec(),
      speedBoostCooldownRemainingSec: this.getSpeedBoostCooldownRemainingSec(),
      cashBonusCooldownRemainingSec: this.getCashBonusCooldownRemainingSec(),
      ownerSpeedLevel: this.getOwnerSpeedLevel(),
      ownerWorkLevel: this.getOwnerWorkLevel(),
      ownerSpeedMultiplier: this.getOwnerSpeedMultiplier(),
      ownerWorkMultiplier: this.getOwnerWorkSpeedMultiplier(),
    };
  }

  public getOfficePcData(): OfficePcTabData {
    return {
      cash: Math.round(this.cash),
      popularity: this.getPopularity(),
      profitMultiplier: this.getProfitMultiplier(),
      inventory: { ...this.inventory },
      cafeStaff: this.cafeStaff.map((s) => ({ ...s })),
      officeWorkers: this.officeWorkers.map((w) => ({ ...w })),
      unlockedDesks: this.unlockedDesks,
      maxDesks: OFFICE_DESK_SPOTS.length,
      totalRevenue: Math.round(this.totalRevenue),
      totalServed: this.totalServed,
      cleanliness: Math.round(this.cleanliness),
      trayLevel: this.trayLevel,
      maxCarryCapacity: this.getMaxCarryCapacity(),
      carriedItems: this.copyCarriedItemsForSnapshot(),
      trayUpgrade: this.getTrayUpgradeInfo(),
      inboundInventory: this.getInboundInventoryCounts(),
      bestStreak: this.bestStreak,
      lowStockKeys: this.getLowStockKeys(),
      emergencyRestockKey: this.getEmergencyRestockKey(),
      emergencyRestockCooldownRemainingSec: this.getEmergencyRestockCooldownRemainingSec(),
      deliveryCapacityLeft: this.getDeliveryCapacityLeft(),
      ownerSpeedLevel: this.getOwnerSpeedLevel(),
      ownerWorkLevel: this.getOwnerWorkLevel(),
      ownerSpeedMultiplier: this.getOwnerSpeedMultiplier(),
      ownerWorkMultiplier: this.getOwnerWorkSpeedMultiplier(),
      ownerSpeedUpgrade: this.getOwnerSpeedUpgradeInfo(),
      ownerWorkUpgrade: this.getOwnerWorkUpgradeInfo(),
    };
  }

  public save(): void {
    const hiredCafeStaff: PersistedCafeData['hiredCafeStaff'] = {};
    for (const member of this.cafeStaff) {
      hiredCafeStaff[member.id] = { hired: member.hired, active: member.active };
    }
    const data: PersistedCafeData = {
      version: 1,
      cafeName: this.cafeName,
      gender: this.gender,
      cash: Math.round(this.cash),
      totalRevenue: Math.round(this.totalRevenue),
      totalServed: this.totalServed,
      dayTime: this.dayTime,
      dayNumber: this.dayNumber,
      clockMinutes: this.clockMinutes,
      level: this.level,
      xp: this.xp,
      cleanliness: Math.round(this.cleanliness),
      inventory: { ...this.inventory },
      kitchenHolding: { ...this.kitchenHolding },
      heldItem: this.heldItem,
      heldQuality: this.heldQuality,
      heldPerfect: this.heldPerfect,
      heldTray: this.heldTray ? { ...this.heldTray } : null,
      heldDrinkName: this.heldDrinkName,
      trayLevel: this.trayLevel,
      carriedItems: this.copyCarriedItemsForSnapshot(),
      deliveryBoxes: this.deliveryBoxes.map((box) => ({ ...box })),
      heldBox: this.heldBox ? { ...this.heldBox } : null,
      nextDeliveryBoxId: this.nextDeliveryBoxId,
      checkoutMode: this.checkoutMode,
      pendingCheckouts: this.pendingCheckouts.map((checkout) => ({ ...checkout })),
      bestStreak: this.bestStreak,
      comboCount: this.comboCount,
      comboTimer: Number(this.comboTimer.toFixed(2)),
      hiredCafeStaff,
      unlockedDesks: this.unlockedDesks,
      officeWorkers: this.officeWorkers.map((w) => ({
        deskIndex: w.deskIndex,
        tier: w.tier,
      })),
      questState: {
        currentStepIndex: this.currentQuestIndex,
        officePcOpened: this.questOfficePcOpened,
        inventoryBought: this.questInventoryBought,
        daysCompleted: this.questDaysCompleted,
      },
      speedBoostTimer: Number(this.speedBoostTimer.toFixed(2)),
      dayProfitDoubled: this.dayProfitDoubled,
      speedBoostCooldownUntil: Math.round(this.speedBoostCooldownUntil),
      cashBonusCooldownUntil: Math.round(this.cashBonusCooldownUntil),
      emergencyRestockCooldownUntil: Math.round(this.emergencyRestockCooldownUntil),
      ownerSpeedLevel: this.getOwnerSpeedLevel(),
      ownerWorkLevel: this.getOwnerWorkLevel(),
    };
    this.profiles.writeActiveSave(data);
  }

  private applyPersistedData(data: PersistedCafeData): void {
    if (typeof data.cafeName === 'string' && data.cafeName.trim().length > 0) {
      this.cafeName = data.cafeName.trim().slice(0, 26);
    }
    if (data.gender === 'male' || data.gender === 'female') {
      this.gender = data.gender;
    }
    if (Number.isFinite(data.cash)) this.cash = Math.max(0, data.cash);
    if (Number.isFinite(data.totalRevenue)) this.totalRevenue = Math.max(0, data.totalRevenue);
    if (Number.isFinite(data.totalServed)) this.totalServed = Math.max(0, data.totalServed);
    if (Number.isFinite(data.dayTime)) this.dayTime = Math.max(0, data.dayTime);
    if (Number.isFinite(data.dayNumber) && (data.dayNumber ?? 0) >= 1) {
      this.dayNumber = Math.floor(data.dayNumber ?? 1);
    }
    if (Number.isFinite(data.clockMinutes)) {
      this.clockMinutes = clamp(data.clockMinutes ?? DAY_OPEN_MINUTES, DAY_OPEN_MINUTES, DAY_CLOSE_MINUTES);
    }
    if (Number.isFinite(data.level) && (data.level ?? 0) >= 1) {
      this.level = Math.floor(data.level ?? 1);
    }
    if (Number.isFinite(data.xp) && (data.xp ?? 0) >= 0) {
      this.xp = Math.floor(data.xp ?? 0);
    }
    if (Number.isFinite(data.cleanliness)) this.cleanliness = clamp(data.cleanliness, 20, 100);
    if (data.inventory) {
      this.inventory = {
        cups: clamp(Number(data.inventory.cups) || 0, 0, INVENTORY_CATALOG.cups.maxCount),
        coffeePowder: clamp(Number(data.inventory.coffeePowder) || 0, 0, INVENTORY_CATALOG.coffeePowder.maxCount),
        milk: clamp(Number(data.inventory.milk) || 0, 0, INVENTORY_CATALOG.milk.maxCount),
        sugar: clamp(Number(data.inventory.sugar) || 0, 0, INVENTORY_CATALOG.sugar.maxCount),
        rawFries: clamp(
          data.inventory.rawFries !== undefined ? Number(data.inventory.rawFries) : 20,
          0,
          INVENTORY_CATALOG.rawFries.maxCount,
        ),
        rawPatties: clamp(
          data.inventory.rawPatties !== undefined ? Number(data.inventory.rawPatties) : 18,
          0,
          INVENTORY_CATALOG.rawPatties.maxCount,
        ),
        buns: clamp(
          data.inventory.buns !== undefined ? Number(data.inventory.buns) : 18,
          0,
          INVENTORY_CATALOG.buns.maxCount,
        ),
        coffeeMachines: clamp(Number(data.inventory.coffeeMachines) || 1, 1, INVENTORY_CATALOG.coffeeMachines.maxCount),
      };
    }
    if (data.kitchenHolding) {
      this.kitchenHolding = {
        cookedFries: Math.max(0, Math.floor(Number(data.kitchenHolding.cookedFries) || 0)),
        cookedPatties: Math.max(0, Math.floor(Number(data.kitchenHolding.cookedPatties) || 0)),
        assembledTrays: Math.max(0, Math.floor(Number(data.kitchenHolding.assembledTrays) || 0)),
      };
    }
    const savedTrayLevel = Number.isFinite(data.trayLevel)
      ? Math.floor(Number(data.trayLevel))
      : 0;
    this.trayLevel = clamp(savedTrayLevel, 0, SERVING_TRAY_MAX_LEVEL);
    this.carriedItems = [];
    this.nextCarriedItemId = 1;
    if (Array.isArray(data.carriedItems)) {
      const usedIds = new Set<number>();
      for (const raw of data.carriedItems) {
        if (!raw || typeof raw !== 'object') continue;
        if (!isCarriedItemKind(raw.kind)) continue;
        if (this.carriedItems.length >= this.getMaxCarryCapacity()) break;
        const quality = sanitizeCarriedQuality(raw.quality);
        const tray = sanitizeTrayContents(raw.tray);
        const requestedId = Number.isFinite(raw.id) ? Math.max(1, Math.floor(raw.id)) : this.nextCarriedItemId;
        let id = requestedId;
        if (usedIds.has(id)) {
          id = this.nextCarriedItemId;
          while (usedIds.has(id)) id += 1;
        }
        usedIds.add(id);
        const heldQuality: GrillQuality = isGrillQuality(raw.heldQuality)
          ? raw.heldQuality
          : quality === 'burnt'
            ? 'burnt'
            : tray
              ? tray.quality
              : raw.kind === 'raw_patty' || raw.kind === 'bun' || raw.kind === 'wrapper'
                ? 'raw'
                : 'good';
        const label =
          quality === 'burnt'
            ? 'Burnt'
            : typeof raw.label === 'string' && raw.label.trim().length > 0
              ? raw.label.trim().slice(0, 24)
              : this.buildCarriedShortLabel(raw.kind, tray);
        const item: CarriedItem = {
          id,
          kind: raw.kind,
          label,
          quality,
          heldQuality,
          ...(typeof raw.drinkName === 'string' && raw.drinkName ? { drinkName: raw.drinkName } : {}),
          ...(tray ? { tray } : {}),
        };
        this.carriedItems.push(item);
        this.nextCarriedItemId = Math.max(this.nextCarriedItemId, id + 1);
      }
    } else if (isCarriedItemKind(data.heldItem) && data.heldItem !== 'burnt_item') {
      // Migrate legacy single-item carried state into the stack.
      const quality: CarriedItemQuality =
        data.heldQuality === 'burnt' ? 'burnt' : data.heldPerfect ? 'perfect' : 'normal';
      const tray = sanitizeTrayContents(data.heldTray);
      const migrated = this.createCarriedItem({
        kind: data.heldItem,
        quality,
        ...(isGrillQuality(data.heldQuality) ? { heldQuality: data.heldQuality } : {}),
        ...(typeof data.heldDrinkName === 'string' && data.heldDrinkName
          ? { drinkName: data.heldDrinkName }
          : {}),
        ...(tray ? { tray } : {}),
      });
      this.carriedItems.push(migrated);
    } else if (data.heldItem === 'burnt_item') {
      const migrated = this.createCarriedItem({
        kind: 'cooked_patty',
        quality: 'burnt',
        heldQuality: 'burnt',
      });
      this.carriedItems.push(migrated);
    }
    const maxCapacity = this.getMaxCarryCapacity();
    if (this.carriedItems.length > maxCapacity) {
      this.carriedItems.length = maxCapacity;
    }
    this.syncLegacyHeldFields();

    // Delivery boxes: clean defaults for older saves that predate Step 9.
    this.deliveryBoxes = [];
    this.heldBox = null;
    this.nextDeliveryBoxId = 1;
    if (Number.isFinite(data.nextDeliveryBoxId) && (data.nextDeliveryBoxId ?? 0) >= 1) {
      this.nextDeliveryBoxId = Math.floor(data.nextDeliveryBoxId ?? 1);
    }
    const maxSlots = DELIVERY_CONFIG.gridColumns * DELIVERY_CONFIG.gridRows;
    const usedDeliveryIds = new Set<string>();
    const sanitizeDeliveryBox = (raw: unknown): DeliveryBox | null => {
      if (!raw || typeof raw !== 'object') return null;
      const entry = raw as Partial<DeliveryBox>;
      if (!isInventoryKey(entry.inventoryKey)) return null;
      const rawQty = Number(entry.quantity);
      const quantity = Number.isFinite(rawQty) ? Math.min(999, Math.floor(rawQty)) : 0;
      if (quantity <= 0) return null;
      let id =
        typeof entry.id === 'string' && entry.id.trim().length > 0
          ? entry.id.trim().slice(0, 48)
          : '';
      if (!id || usedDeliveryIds.has(id)) {
        id = `box-${this.nextDeliveryBoxId++}`;
        while (usedDeliveryIds.has(id)) id = `box-${this.nextDeliveryBoxId++}`;
      }
      const idMatch = /^box-(\d+)$/.exec(id);
      if (idMatch) {
        this.nextDeliveryBoxId = Math.max(this.nextDeliveryBoxId, Number(idMatch[1]) + 1);
      }
      usedDeliveryIds.add(id);
      const rawSlot = Number((entry as { slotIndex?: unknown }).slotIndex);
      const slotIndex = Number.isFinite(rawSlot)
        ? Math.max(0, Math.min(maxSlots - 1, Math.floor(rawSlot)))
        : this.deliveryBoxes.length % Math.max(1, maxSlots);
      const rawLabel = typeof entry.label === 'string' ? entry.label.trim().slice(0, 24) : '';
      return {
        id,
        inventoryKey: entry.inventoryKey,
        label: rawLabel.length > 0 ? rawLabel : INVENTORY_SHORT_LABELS[entry.inventoryKey],
        quantity,
        slotIndex,
      };
    };
    if (Array.isArray(data.deliveryBoxes)) {
      for (const raw of data.deliveryBoxes) {
        if (this.deliveryBoxes.length >= DELIVERY_CONFIG.maxBoxes) break;
        const box = sanitizeDeliveryBox(raw);
        if (box) this.deliveryBoxes.push(box);
      }
    }
    if (data.heldBox) {
      const held = sanitizeDeliveryBox(data.heldBox);
      if (held) this.heldBox = held;
    }
    // Keep the total live delivery count within the configured cap.
    if (this.heldBox && this.deliveryBoxes.length > DELIVERY_CONFIG.maxBoxes - 1) {
      this.deliveryBoxes.length = Math.max(0, DELIVERY_CONFIG.maxBoxes - 1);
    }
    // Keep the one-loadout invariant: food on the tray and a held box never coexist.
    if (this.heldBox && this.carriedItems.length > 0) {
      if (this.deliveryBoxes.length < DELIVERY_CONFIG.maxBoxes) {
        this.heldBox.slotIndex = this.allocateDeliveryBoxSlot();
        this.deliveryBoxes.push(this.heldBox);
      }
      this.heldBox = null;
    }
    // Checkout mode & pending register queue (Step 10; safe defaults for legacy saves).
    this.checkoutMode = data.checkoutMode === 'register' ? 'register' : 'quick';
    this.pendingCheckouts = [];
    this.pendingBills.clear();
    this.nextCheckoutId = 1;
    this.checkoutStaffTimer = 0;
    const usedCheckoutIds = new Set<string>();
    if (Array.isArray(data.pendingCheckouts)) {
      for (const raw of data.pendingCheckouts) {
        if (this.pendingCheckouts.length >= MAX_PENDING_CHECKOUTS) break;
        if (!raw || typeof raw !== 'object') continue;
        const entry = raw as Partial<PendingCheckout>;
        const rawBill = Number(entry.billDue);
        const billDue = Number.isFinite(rawBill) ? Math.max(0, Math.round(rawBill)) : 0;
        if (billDue <= 0) continue;
        const rawBonus = Number(entry.perfectBonusIncluded);
        const perfectBonusIncluded = Number.isFinite(rawBonus)
          ? clamp(Math.round(rawBonus), 0, billDue)
          : 0;
        const rawTendered = Number(entry.cashTendered);
        let cashTendered = Number.isFinite(rawTendered)
          ? Math.round(rawTendered)
          : computeCashTendered(billDue);
        if (cashTendered <= billDue) cashTendered = computeCashTendered(billDue);
        const rawChange = Number(entry.changeDue);
        const changeDue =
          Number.isFinite(rawChange) && Math.round(rawChange) > 0
            ? Math.round(rawChange)
            : cashTendered - billDue;
        cashTendered = billDue + changeDue;
        let id =
          typeof entry.id === 'string' && entry.id.trim().length > 0
            ? entry.id.trim().slice(0, 48)
            : '';
        if (!id || usedCheckoutIds.has(id)) {
          id = `chk-${this.nextCheckoutId++}`;
          while (usedCheckoutIds.has(id)) id = `chk-${this.nextCheckoutId++}`;
        }
        const idMatch = /^chk-(\d+)$/.exec(id);
        if (idMatch) {
          this.nextCheckoutId = Math.max(this.nextCheckoutId, Number(idMatch[1]) + 1);
        }
        usedCheckoutIds.add(id);
        const rawLabel = typeof entry.orderLabel === 'string' ? entry.orderLabel.trim().slice(0, 40) : '';
        const seatIndex =
          typeof entry.seatIndex === 'number' && Number.isFinite(entry.seatIndex)
            ? clamp(Math.floor(entry.seatIndex), 0, SEAT_SPOTS.length - 1)
            : undefined;
        const rawTip = Number(entry.tipIncluded);
        const tipIncluded = Number.isFinite(rawTip)
          ? clamp(Math.round(rawTip), 0, billDue)
          : perfectBonusIncluded;
        const rawComboBonus = Number(entry.comboBonusIncluded);
        const comboBonusIncluded = Number.isFinite(rawComboBonus)
          ? clamp(Math.round(rawComboBonus), 0, billDue)
          : 0;
        const rawComboMult = Number(entry.comboMultiplier);
        const comboMultiplier = Number.isFinite(rawComboMult)
          ? clamp(Math.round(rawComboMult), 1, 5)
          : 1;
        this.pendingCheckouts.push({
          id,
          orderLabel: rawLabel.length > 0 ? rawLabel : 'Order',
          billDue,
          perfectBonusIncluded,
          cashTendered,
          changeDue,
          ...(seatIndex !== undefined ? { seatIndex } : {}),
          tipIncluded,
          ...(comboBonusIncluded > 0
            ? { comboBonusIncluded, comboMultiplier: Math.max(2, comboMultiplier) }
            : {}),
        });
      }
    }
    this.bestStreak = Number.isFinite(data.bestStreak)
      ? Math.max(0, Math.floor(Number(data.bestStreak)))
      : 0;
    const savedComboCount = Number.isFinite(data.comboCount)
      ? Math.max(0, Math.floor(Number(data.comboCount)))
      : 0;
    const savedComboTimer = Number.isFinite(data.comboTimer)
      ? clamp(Number(data.comboTimer), 0, this.comboMaxWindow)
      : 0;
    if (savedComboCount > 0 && savedComboTimer > 0) {
      this.comboCount = savedComboCount;
      this.comboTimer = savedComboTimer;
    } else {
      this.comboCount = 0;
      this.comboTimer = 0;
    }
    if (this.comboCount > this.bestStreak) {
      this.bestStreak = this.comboCount;
    }
    if (data.hiredCafeStaff) {
      for (const member of this.cafeStaff) {
        const entry = data.hiredCafeStaff[member.id];
        if (entry) {
          member.hired = Boolean(entry.hired);
          member.active = Boolean(entry.active && entry.hired);
        }
        const home = this.getStaffHome(member.id);
        member.x = home.x;
        member.z = home.z;
        member.yaw = home.yaw;
        member.targetX = home.x;
        member.targetZ = home.z;
        member.workTimer = 0;
        member.routeStep = 0;
        if (member.hired && member.active && this.clockMinutes < SHIFT_END_MINUTES) {
          member.shiftPhase = 'working';
          member.anim = member.id === 'orderManager' ? 'tap' : 'idle';
        } else if (member.hired && member.active) {
          member.shiftPhase = 'gone';
          member.anim = 'idle';
        } else {
          member.shiftPhase = 'off';
          member.anim = 'idle';
        }
      }
    }
    if (Number.isFinite(data.unlockedDesks)) {
      this.unlockedDesks = clamp(Math.floor(data.unlockedDesks), 1, OFFICE_DESK_SPOTS.length);
    }
    this.officeWorkers = [];
    if (Array.isArray(data.officeWorkers)) {
      for (const entry of data.officeWorkers) {
        const def = OFFICE_WORKER_CATALOG[entry.tier];
        if (!def) continue;
        if (entry.deskIndex < 0 || entry.deskIndex >= this.unlockedDesks) continue;
        if (this.officeWorkers.some((w) => w.deskIndex === entry.deskIndex)) continue;
        const spot = OFFICE_DESK_SPOTS[entry.deskIndex];
        const working = this.clockMinutes < SHIFT_END_MINUTES;
        this.officeWorkers.push({
          id: `office-${this.nextWorkerId++}`,
          deskIndex: entry.deskIndex,
          tier: entry.tier,
          name: def.name,
          title: def.title,
          hireCost: def.hireCost,
          popularityBonus: def.popularityBonus,
          profitMultiplierBonus: def.profitMultiplierBonus,
          suitHex: def.suitHex,
          accentHex: def.accentHex,
          gender: def.gender,
          x: spot ? spot.x : 0,
          y: WORLD.floor2Y,
          z: spot ? spot.z : 0,
          yaw: spot ? spot.facingYaw : 0,
          anim: working ? 'type' : 'idle',
          shiftPhase: working ? 'working' : 'gone',
          routeStep: 0,
        });
      }
    }
    if (data.questState) {
      this.currentQuestIndex = clamp(
        Math.floor(Number(data.questState.currentStepIndex) || 0),
        0,
        QUEST_LIST.length,
      );
      this.questOfficePcOpened = Math.max(0, Math.floor(Number(data.questState.officePcOpened) || 0));
      this.questInventoryBought = Math.max(0, Math.floor(Number(data.questState.inventoryBought) || 0));
      this.questDaysCompleted = Math.max(0, Math.floor(Number(data.questState.daysCompleted) || 0));
    } else {
      this.currentQuestIndex = 0;
      this.questOfficePcOpened = 0;
      this.questInventoryBought = 0;
      this.questDaysCompleted = Math.max(0, this.dayNumber - 1);
    }

    // Step 17: sanitize rewarded timers/cooldowns so corrupted saves can never
    // grant permanent boosts or lock a placement forever. Day summaries are
    // not persisted, so any stale day-profit claim flag is cleared on load.
    const now = Date.now();
    const rawBoostTimer = Number(data.speedBoostTimer);
    this.speedBoostTimer = Number.isFinite(rawBoostTimer)
      ? clamp(rawBoostTimer, 0, REWARD_BOOST_DURATION_SEC)
      : 0;
    this.dayProfitDoubled = false;
    this.speedBoostCooldownUntil = this.sanitizeCooldownUntil(
      data.speedBoostCooldownUntil,
      now,
      (REWARD_BOOST_DURATION_SEC + REWARD_BOOST_COOLDOWN_AFTER_SEC) * 1000,
    );
    this.cashBonusCooldownUntil = this.sanitizeCooldownUntil(
      data.cashBonusCooldownUntil,
      now,
      REWARD_CASH_BONUS_COOLDOWN_SEC * 1000,
    );
    this.emergencyRestockCooldownUntil = this.sanitizeCooldownUntil(
      data.emergencyRestockCooldownUntil,
      now,
      REWARD_RESTOCK_COOLDOWN_SEC * 1000,
    );

    // Step 18A: Owner Skills levels (legacy saves default cleanly to Lv. 1).
    const rawSpeedLevel = Number(data.ownerSpeedLevel);
    const rawWorkLevel = Number(data.ownerWorkLevel);
    this.ownerSpeedLevel = Number.isFinite(rawSpeedLevel)
      ? clamp(Math.floor(rawSpeedLevel), 1, OWNER_UPGRADE_MAX_LEVEL)
      : 1;
    this.ownerWorkLevel = Number.isFinite(rawWorkLevel)
      ? clamp(Math.floor(rawWorkLevel), 1, OWNER_UPGRADE_MAX_LEVEL)
      : 1;
    this.shiftEndTriggered = this.clockMinutes >= SHIFT_END_MINUTES;
  }
}
