import { soundManager } from './audio.ts';
import {
  CAFE_STAFF_CATALOG,
  INVENTORY_CATALOG,
  MENU_DRINKS,
  OFFICE_DESK_SPOTS,
  OFFICE_WORKER_CATALOG,
  SEAT_SPOTS,
  STORAGE_KEY,
  ZONES,
} from './constants.ts';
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
  CharacterGender,
  CookingPhase,
  CookingSlot,
  CookingSlotId,
  CookedItemQuality,
  CustomerEntity,
  CustomerOrder,
  DaySummary,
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
  PersistedCafeData,
  SeatRuntime,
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

function safeReadStorage(): PersistedCafeData | null {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PersistedCafeData>;
    if (parsed.version !== 1 || typeof parsed.cash !== 'number') return null;
    return parsed as PersistedCafeData;
  } catch {
    return null;
  }
}

function safeWriteStorage(data: PersistedCafeData): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  } catch {
    // Ignore storage errors in sandboxed/private contexts.
  }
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
  public assemblyBoard: AssemblyBoardState = emptyAssemblyBoard();
  public espressoDisplay: EspressoDisplayState = { phase: 'idle', progress: 0 };
  public daySummary: DaySummary | null = null;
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

  constructor() {
    this.initFreshCollections();
    const saved = safeReadStorage();
    if (saved) {
      this.applyPersistedData(saved);
      this.hasSavedRun = true;
    }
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
      };
    });

    this.cookingSlots = createInitialCookingSlots();
    this.kitchenHolding = {
      cookedFries: 0,
      cookedPatties: 0,
      assembledTrays: 0,
    };
    this.heldItem = 'none';
    this.heldQuality = 'raw';
    this.heldPerfect = false;
    this.heldTray = null;
    this.heldDrinkName = '';
    this.assemblyBoard = emptyAssemblyBoard();
    this.espressoDisplay = { phase: 'idle', progress: 0 };
    this.warningTickTimer = 0;
    this.daySummary = null;
    this.ratingPenalty = 0;
    this.resetDayStats();
    this.officeWorkers = [];
    this.customers = [];
    this.orders = [];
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
      this.currentQuestIndex = 0;
      this.questOfficePcOpened = 0;
      this.questInventoryBought = 0;
      this.questDaysCompleted = 0;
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
    this.spawnTimer = 1.2;

    if (this.customers.length === 0) {
      this.trySpawnCustomer();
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

  public buyInventory(key: InventoryKey): boolean {
    const item = INVENTORY_CATALOG[key];
    if (this.inventory[key] >= item.maxCount) {
      soundManager.playError();
      this.pushToast(`${item.label} is already at max capacity.`, 'warn');
      return false;
    }
    if (this.cash < item.cost) {
      soundManager.playError();
      this.pushToast(`Not enough cash for ${item.label} ($${item.cost}).`, 'warn');
      return false;
    }
    this.cash -= item.cost;
    this.dayStats.expenses += item.cost;
    this.inventory[key] = Math.min(item.maxCount, this.inventory[key] + item.packSize);
    this.questInventoryBought += 1;
    soundManager.playCash();
    this.pushToast(
      key === 'coffeeMachines'
        ? `Installed Espresso Machine #${this.inventory.coffeeMachines}! Brew speed up.`
        : `Restocked +${item.packSize} ${item.label}.`,
      'success',
    );
    this.checkQuestProgress();
    this.save();
    this.notify();
    return true;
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
      if (this.heldItem === 'none') {
        this.heldItem = 'coffee_cup';
        this.heldDrinkName = ready.drinkName;
        this.heldQuality = 'good';
        this.heldPerfect = true;
        this.emitFeedback({
          text: 'PERFECT!',
          tone: 'perfect',
          target: { kind: 'espresso' },
        });
        this.pushToast(
          `Picked up ${ready.drinkName}! ★ Perfect — deliver to Seat #${ready.seatNumber} or add to Assembly.`,
          'success',
        );
        this.notify();
        return true;
      }
      if (this.heldItem === 'coffee_cup') {
        const wasPerfect = this.heldPerfect;
        this.heldItem = 'none';
        this.heldPerfect = false;
        this.heldDrinkName = '';
        const bonus = this.deliverOrder(ready, wasPerfect);
        this.pushToast(
          wasPerfect
            ? `Served ${ready.drinkName}! PERFECT +$${bonus} bonus tip.`
            : `Served ${ready.drinkName}!`,
          'success',
        );
        this.notify();
        return true;
      }
      this.pushToast(`Hands busy (${this.getHeldLabel()}). Place at Assembly or Trash first.`, 'warn');
      return false;
    }

    const brewing = this.orders.find((o) => o.status === 'brewing');
    if (brewing) {
      brewing.brewProgress = Math.min(1, brewing.brewProgress + 0.55);
      this.brewingFlashTimer = 0.7;
      if (brewing.brewProgress >= 1) {
        brewing.status = 'ready';
        soundManager.playOrderBell();
        this.emitFeedback({
          text: 'READY!',
          tone: 'perfect',
          target: { kind: 'espresso' },
        });
        if (this.heldItem === 'none') {
          this.heldItem = 'coffee_cup';
          this.heldDrinkName = brewing.drinkName;
          this.heldQuality = 'good';
          this.heldPerfect = true;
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
          this.pushToast(`${brewing.drinkName} is ready on the bar!`, 'success');
        }
      } else {
        this.pushToast(`Pouring ${brewing.drinkName}...`, 'info');
      }
      this.notify();
      return true;
    }

    const queued = this.orders.find((o) => o.status === 'queued' && o.needsCoffee);
    if (!queued) {
      // Allow pouring a standalone coffee cup for combo trays or quick service
      if (this.heldItem === 'none' && this.consumeOneDrinkStock()) {
        this.heldItem = 'coffee_cup';
        this.heldDrinkName = 'House Brew';
        this.heldQuality = 'good';
        this.heldPerfect = true;
        this.brewingFlashTimer = 1.0;
        soundManager.playCookStart();
        this.pushToast('Poured fresh coffee cup! ★ Perfect — bring to Assembly or a coffee guest.', 'success');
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
    this.heldPerfect = false;
    this.brewingFlashTimer = 1.2;
    soundManager.playCookStart();
    this.pushToast(`Brewing ${queued.drinkName} for Seat #${queued.seatNumber}...`, 'success');
    this.notify();
    return true;
  }

  public getHeldLabel(): string {
    switch (this.heldItem) {
      case 'raw_patty':
        return 'Raw Patty';
      case 'bun':
        return 'Brioche Bun';
      case 'wrapper':
        return 'Burger Wrapper';
      case 'cooked_patty':
        return `Patty (${this.heldQuality})`;
      case 'fries_basket':
        return 'Fries Basket';
      case 'burger_tray':
        return this.heldTray
          ? [
              this.heldTray.hasBurger ? `Burger (${this.heldTray.quality})` : '',
              this.heldTray.hasFries ? 'Fries' : '',
              this.heldTray.hasCoffee ? 'Coffee' : '',
            ]
              .filter(Boolean)
              .join(' + ')
          : 'Order Tray';
      case 'coffee_cup':
        return this.heldDrinkName || 'Coffee Cup';
      case 'burnt_item':
        return 'Burnt Item (Trash!)';
      default:
        return 'Empty Hands';
    }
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
    if (this.heldItem !== 'none') {
      soundManager.playError();
      this.pushToast(`Hands full (${this.getHeldLabel()}). Drop off or use Trash Bin.`, 'warn');
      return false;
    }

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
      this.heldItem = 'raw_patty';
      this.heldQuality = 'raw';
      this.heldPerfect = false;
      soundManager.playClick();
      this.pushToast('Picked up Raw Patty. Place on Grill 1 or 2.', 'info');
    } else if (pick === 'bun') {
      if (this.inventory.buns < 1) {
        soundManager.playError();
        this.pushToast('Out of brioche buns! Restock on Office PC.', 'warn');
        return false;
      }
      this.inventory.buns -= 1;
      this.heldItem = 'bun';
      this.heldPerfect = false;
      soundManager.playClick();
      this.pushToast('Picked up Brioche Bun. Place at Assembly Counter.', 'info');
    } else {
      this.heldItem = 'wrapper';
      this.heldPerfect = false;
      soundManager.playClick();
      this.pushToast('Picked up Burger Wrapper. Place at Assembly Counter.', 'info');
    }

    this.notify();
    return true;
  }

  public interactTrashBin(): boolean {
    if (this.heldItem === 'none') {
      this.pushToast('Hands are empty — nothing to discard.', 'info');
      return false;
    }
    const label = this.getHeldLabel();
    const wasBurnt = this.heldItem === 'burnt_item';
    this.heldItem = 'none';
    this.heldQuality = 'raw';
    this.heldPerfect = false;
    this.heldTray = null;
    this.heldDrinkName = '';
    soundManager.playClick();
    this.pushToast(
      wasBurnt ? 'Disposed burnt item in Kitchen Trash Bin.' : `Discarded ${label}.`,
      wasBurnt ? 'success' : 'info',
    );
    this.notify();
    return true;
  }

  public interactKitchenSlot(slotId: CookingSlotId): boolean {
    const slot = this.cookingSlots.find((s) => s.id === slotId);
    if (!slot) return false;

    // ---- Two-sided Grill ----
    if (slot.station === 'grill') {
      if (slot.state === 'idle') {
        if (this.heldItem === 'raw_patty') {
          this.heldItem = 'none';
          this.heldQuality = 'raw';
          this.heldPerfect = false;
        } else if (this.heldItem === 'none') {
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
        if (this.heldItem !== 'none') {
          soundManager.playError();
          this.pushToast('Empty hands first (or use Trash Bin) to remove burnt patty.', 'warn');
          return false;
        }
        this.heldItem = 'burnt_item';
        this.heldQuality = 'burnt';
        this.heldPerfect = false;
        resetCookingSlot(slot);
        soundManager.playError();
        this.pushToast(`Picked up burnt patty from ${slot.label} — toss in Trash Bin!`, 'warn');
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
      if (this.heldItem !== 'none') {
        soundManager.playError();
        this.pushToast(`Hands full (${this.getHeldLabel()}). Drop at Assembly first.`, 'warn');
        return false;
      }
      if (slot.sideBCook < 25) {
        this.pushToast(`${slot.label} Side B still raw (${Math.round(slot.sideBCook)}%).`, 'info');
        return false;
      }

      const finalQuality = computeGrillQuality(slot.sideACook, slot.sideBCook, true);
      const isPerfect = finalQuality === 'good' && slot.itemQuality === 'perfect';
      this.heldItem = finalQuality === 'burnt' ? 'burnt_item' : 'cooked_patty';
      this.heldQuality = finalQuality;
      this.heldPerfect = isPerfect;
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
      if (this.heldItem !== 'none') {
        soundManager.playError();
        this.pushToast(`Hands full (${this.getHeldLabel()}). Place at Assembly first.`, 'warn');
        return false;
      }
      const isPerfect = slot.itemQuality === 'perfect';
      this.heldItem = 'fries_basket';
      this.heldQuality = 'good';
      this.heldPerfect = isPerfect;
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
    if (this.heldItem !== 'none') {
      soundManager.playError();
      this.pushToast('Empty hands first to remove burnt fries.', 'warn');
      return false;
    }
    this.heldItem = 'burnt_item';
    this.heldQuality = 'burnt';
    this.heldPerfect = false;
    resetCookingSlot(slot);
    soundManager.playError();
    this.pushToast(`Picked up burnt fries from ${slot.label} — toss in Trash Bin!`, 'warn');
    this.notify();
    return true;
  }

  public interactAssemblyCounter(): boolean {
    const b = this.assemblyBoard;

    // 1. Place held ingredients onto the Assembly Board
    if (this.heldItem === 'wrapper') {
      if (b.hasWrapper) {
        this.pushToast('Wrapper is already laid out on the board.', 'info');
        return false;
      }
      b.hasWrapper = true;
      this.heldItem = 'none';
      this.heldPerfect = false;
      this.pushToast('Placed Burger Wrapper on Assembly board.', 'info');
      this.notify();
      return true;
    }
    if (this.heldItem === 'bun') {
      if (b.hasBun) {
        this.pushToast('Bun is already placed on the board.', 'info');
        return false;
      }
      b.hasBun = true;
      this.heldItem = 'none';
      this.heldPerfect = false;
      this.pushToast('Placed Brioche Bun on Assembly board.', 'info');
      this.notify();
      return true;
    }
    if (this.heldItem === 'cooked_patty') {
      if (b.hasPatty) {
        this.pushToast('A cooked patty is already on the board.', 'info');
        return false;
      }
      const pattyPerfect = this.heldPerfect && this.heldQuality === 'good';
      b.hasPatty = true;
      b.pattyQuality = this.heldQuality;
      b.pattyPerfect = pattyPerfect;
      this.heldItem = 'none';
      this.heldQuality = 'raw';
      this.heldPerfect = false;
      this.kitchenHolding.cookedPatties += 1;
      this.pushToast(
        pattyPerfect
          ? 'Added ★ perfect patty to Assembly board!'
          : `Added patty (${b.pattyQuality}) to Assembly board!`,
        'success',
      );
      this.notify();
      return true;
    }
    if (this.heldItem === 'fries_basket') {
      if (b.hasFries) {
        this.pushToast('Fries are already on the tray.', 'info');
        return false;
      }
      b.hasFries = true;
      b.friesPerfect = this.heldPerfect;
      this.heldItem = 'none';
      this.heldPerfect = false;
      this.pushToast(
        b.friesPerfect ? 'Added ★ perfect crispy fries to Assembly tray!' : 'Added crispy fries to Assembly tray!',
        'success',
      );
      this.notify();
      return true;
    }
    if (this.heldItem === 'coffee_cup') {
      if (b.hasCoffee) {
        this.pushToast('Coffee cup is already on the tray.', 'info');
        return false;
      }
      b.hasCoffee = true;
      b.coffeePerfect = this.heldPerfect;
      this.heldItem = 'none';
      this.heldPerfect = false;
      this.heldDrinkName = '';
      this.pushToast(
        b.coffeePerfect ? 'Added ★ perfect coffee cup to Assembly tray!' : 'Added coffee cup to Assembly tray!',
        'success',
      );
      this.notify();
      return true;
    }
    if (this.heldItem !== 'none') {
      this.pushToast(`Can't assemble with ${this.getHeldLabel()}.`, 'warn');
      return false;
    }

    // 2. Empty hands at Assembly: pick up finished tray OR auto-lay wrapper/bun
    const hasBurger = b.hasWrapper && b.hasBun && b.hasPatty;
    if (hasBurger || b.hasFries || b.hasCoffee) {
      const perfectParts: boolean[] = [];
      if (hasBurger) perfectParts.push(b.pattyPerfect && b.pattyQuality === 'good');
      if (b.hasFries) perfectParts.push(b.friesPerfect);
      if (b.hasCoffee) perfectParts.push(b.coffeePerfect);
      const trayPerfect = perfectParts.length > 0 && perfectParts.every(Boolean);
      this.heldItem = 'burger_tray';
      this.heldQuality = hasBurger ? b.pattyQuality : 'good';
      this.heldPerfect = trayPerfect;
      this.heldTray = {
        hasBurger,
        hasFries: b.hasFries,
        hasCoffee: b.hasCoffee,
        quality: hasBurger ? b.pattyQuality : 'good',
        perfect: trayPerfect,
      };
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

    if (this.heldItem === 'none') {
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

    // Serving a burnt item upsets the guest immediately!
    if (this.heldItem === 'burnt_item') {
      this.heldItem = 'none';
      this.heldQuality = 'raw';
      this.heldPerfect = false;
      this.heldTray = null;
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
      this.pushToast(`Served burnt food to Seat #${seatId + 1}! Guest walked out (-6 Pop).`, 'warn');
      this.notify();
      return true;
    }

    const tray: HeldTrayContents =
      this.heldItem === 'burger_tray' && this.heldTray
        ? this.heldTray
        : {
            hasBurger: this.heldItem === 'cooked_patty',
            hasFries: this.heldItem === 'fries_basket',
            hasCoffee: this.heldItem === 'coffee_cup',
            quality: this.heldQuality,
            perfect: this.heldPerfect,
          };

    const matchesBurger = !order.needsBurger || tray.hasBurger;
    const matchesFries = !order.needsFries || tray.hasFries;
    const matchesCoffee = !order.needsCoffee || tray.hasCoffee;
    const isFullMatch = matchesBurger && matchesFries && matchesCoffee;

    if (!isFullMatch) {
      const missing = [
        !matchesBurger ? 'Burger' : '',
        !matchesFries ? 'Fries' : '',
        !matchesCoffee ? 'Coffee' : '',
      ]
        .filter(Boolean)
        .join(' + ');
      this.pushToast(`Seat #${seatId + 1} also needs: ${missing}`, 'warn');
      return false;
    }

    // Complete delivery with quality & speed tip calculation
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

    const isPerfectServe = quality === 'good' && Boolean(tray.perfect);
    if (isPerfectServe) xpGain += PERFECT_BONUS_XP;
    const baseTip = Math.round(baseEarned * tipMult);
    const perfectBonus = isPerfectServe ? Math.round(baseEarned * PERFECT_TIP_BONUS_RATE) : 0;
    const tip = baseTip + perfectBonus;
    const totalEarned = baseEarned + tip;

    this.cash += totalEarned;
    this.totalRevenue += totalEarned;
    this.totalServed += 1;
    this.dayStats.ordersServed += 1;
    this.dayStats.tips += tip;
    this.dayStats.revenue += totalEarned;
    if (quality === 'burnt') {
      this.emitFeedback({
        text: 'BURNT!',
        tone: 'warn',
        target: { kind: 'seat', seatId },
      });
    } else {
      this.emitFeedback({
        text: `+$${baseEarned}`,
        tone: 'cash',
        target: { kind: 'seat', seatId },
      });
      let popupOffset = 0;
      if (tip > 0) {
        popupOffset += 0.42;
        this.emitFeedback({
          text: `TIP +$${tip}`,
          tone: 'perfect',
          target: { kind: 'seat', seatId },
          offsetY: popupOffset,
        });
      }
      if (isPerfectServe && perfectBonus > 0) {
        popupOffset += 0.42;
        this.emitFeedback({
          text: `PERFECT +$${perfectBonus}`,
          tone: 'perfect',
          target: { kind: 'seat', seatId },
          offsetY: popupOffset,
        });
      }
      this.emitFeedback({
        text: `+${xpGain} XP`,
        tone: 'xp',
        target: { kind: 'seat', seatId },
        offsetY: popupOffset + 0.42,
      });
    }
    this.awardXp(xpGain);

    this.orders = this.orders.filter((o) => o.id !== order.id);
    customer.state = 'drinking';
    customer.stateTimer = 8.0 + Math.random() * 4.0;

    // Clear player's hands
    this.heldItem = 'none';
    this.heldQuality = 'raw';
    this.heldPerfect = false;
    this.heldTray = null;
    this.heldDrinkName = '';

    this.pushToast(
      `Seat #${seatId + 1} served (${quality})! +$${baseEarned}${tip > 0 ? ` + $${tip} tip` : ''}${
        isPerfectServe ? ` · ★ PERFECT +$${perfectBonus}` : ''
      } · +${xpGain} XP`,
      quality === 'good' ? 'success' : 'warn',
    );
    soundManager.playServeSuccess();
    soundManager.playCash();
    this.checkQuestProgress();
    this.save();
    this.notify();
    return true;
  }

  public endDayNow(): void {
    if (this.daySummary) return;
    this.questDaysCompleted += 1;
    this.checkQuestProgress();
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
    this.notify();
  }

  public startNextDay(): void {
    this.daySummary = null;
    this.dayNumber += 1;
    this.clockMinutes = DAY_OPEN_MINUTES;
    this.resetDayStats();
    this.orders = [];
    this.customers = [];
    this.seats.forEach((s) => {
      s.occupiedBy = null;
    });
    this.spawnTimer = 1.4;
    this.pushToast(`Day ${String(this.dayNumber).padStart(2, '0')} open! Fresh morning shift.`, 'success');
    this.save();
    this.notify();
  }

  private updateCookingSlots(dt: number): void {
    for (const slot of this.cookingSlots) {
      if (slot.state === 'idle' || slot.state === 'burnt') {
        refreshSlotArcadeState(slot);
        continue;
      }
      const prevPhase = slot.phase;

      if (slot.station === 'grill') {
        if (!slot.isFlipped) {
          const prevSideA = slot.sideACook;
          slot.sideACook = Math.min(130, slot.sideACook + GRILL_RATE_PER_SEC * dt);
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
          slot.sideBCook = Math.min(130, slot.sideBCook + GRILL_RATE_PER_SEC * dt);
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
        slot.elapsed += dt;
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

    this.brewingFlashTimer = Math.max(0, this.brewingFlashTimer - dt);
    this.updateCookingSlots(dt);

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

    // Spawner scaled by popularity
    this.spawnTimer -= dt;
    if (this.spawnTimer <= 0) {
      this.trySpawnCustomer();
      const pop = this.getPopularity();
      this.spawnTimer = clamp(9.5 - pop * 0.045, 2.8, 9.0);
    }

    // Keep coffee machines progressing orders once started
    const brewRate = 0.22 + (this.inventory.coffeeMachines - 1) * 0.14;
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
          this.pushToast(`Seat #${c.seatId + 1} walked out! Rating -4 Pop.`, 'warn');
        }
      } else if (c.state === 'drinking') {
        c.anim = 'sit';
        c.stateTimer -= dt;
        if (c.stateTimer <= 0) {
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

  private updateCafeStaff(dt: number): void {
    for (const member of this.cafeStaff) {
      if (!member.hired || !member.active) continue;

      if (member.id === 'orderManager') {
        const home = this.getStaffHome('orderManager');
        const mv = moveToward(member.x, member.z, home.x, home.z, 2.5, dt);
        member.x = mv.x;
        member.z = mv.z;
        member.yaw = mv.arrived ? home.yaw : mv.yaw;
        const pending = this.orders.find((o) => o.status === 'needs_order');
        if (mv.arrived && pending) {
          member.anim = 'work';
          member.workTimer += dt;
          if (member.workTimer >= 1.7) {
            member.workTimer = 0;
            pending.status = 'queued';
            const c = this.customers.find((cust) => cust.id === pending.customerId);
            if (c) c.state = 'waiting';
          }
        } else {
          member.anim = mv.arrived ? 'idle' : 'walk';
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
          brewing.brewProgress = Math.min(1, brewing.brewProgress + 0.16 * dt);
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
            const mv = moveToward(member.x, member.z, tx, tz, 3.1, dt);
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
              member.workTimer += dt;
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

  private deliverOrder(order: CustomerOrder, perfect = false): number {
    const idx = this.orders.findIndex((o) => o.id === order.id);
    if (idx >= 0) {
      this.orders.splice(idx, 1);
    }
    const customer = this.customers.find((c) => c.id === order.customerId);
    if (customer) {
      customer.state = 'drinking';
      customer.stateTimer = 8.5 + Math.random() * 4.5;
    }
    const mult = this.getProfitMultiplier();
    const earned = Math.round(order.basePrice * mult);
    const baseTip = Math.round(earned * 0.12);
    const perfectBonus = perfect ? Math.round(earned * PERFECT_TIP_BONUS_RATE) : 0;
    const tip = baseTip + perfectBonus;
    const xpGain = 15 + (perfect ? PERFECT_BONUS_XP : 0);
    this.cash += earned + tip;
    this.totalRevenue += earned + tip;
    this.totalServed += 1;
    this.dayStats.ordersServed += 1;
    this.dayStats.happyGuests += 1;
    this.dayStats.tips += tip;
    this.dayStats.revenue += earned + tip;
    soundManager.playServeSuccess();
    this.emitFeedback({
      text: `+$${earned}`,
      tone: 'cash',
      target: { kind: 'seat', seatId: order.seatId },
    });
    let popupOffset = 0;
    if (tip > 0) {
      popupOffset += 0.42;
      this.emitFeedback({
        text: `TIP +$${tip}`,
        tone: 'perfect',
        target: { kind: 'seat', seatId: order.seatId },
        offsetY: popupOffset,
      });
    }
    if (perfect && perfectBonus > 0) {
      popupOffset += 0.42;
      this.emitFeedback({
        text: `PERFECT +$${perfectBonus}`,
        tone: 'perfect',
        target: { kind: 'seat', seatId: order.seatId },
        offsetY: popupOffset,
      });
      soundManager.playCash();
    }
    this.emitFeedback({
      text: `+${xpGain} XP`,
      tone: 'xp',
      target: { kind: 'seat', seatId: order.seatId },
      offsetY: popupOffset + 0.42,
    });
    this.awardXp(xpGain);
    this.checkQuestProgress();
    this.save();
    return perfectBonus;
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
    };
    safeWriteStorage(data);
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
    if (data.hiredCafeStaff) {
      for (const member of this.cafeStaff) {
        const entry = data.hiredCafeStaff[member.id];
        if (entry) {
          member.hired = Boolean(entry.hired);
          member.active = Boolean(entry.active && entry.hired);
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
  }
}
