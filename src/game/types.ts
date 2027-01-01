import type { PersistedQuestData, QuestHudState } from './quests.ts';

export type CharacterGender = 'male' | 'female';

export type CameraMode = 'follow' | 'overview';

export type GamePhase = 'start' | 'playing';

export type InventoryKey =
  | 'cups'
  | 'coffeePowder'
  | 'milk'
  | 'sugar'
  | 'rawFries'
  | 'rawPatties'
  | 'buns'
  | 'coffeeMachines';

export type CafeStaffRole = 'orderManager' | 'cook' | 'waiter' | 'cleaner';

export type OfficeWorkerTier = 'analyst' | 'strategist' | 'operations' | 'vp';

export type CustomerState =
  | 'entering'
  | 'ordering'
  | 'waiting'
  | 'drinking'
  | 'leaving';

export type AnimClip = 'idle' | 'walk' | 'run' | 'work' | 'sit' | 'type' | 'eat' | 'tap';

export type ShiftPhase = 'off' | 'arriving' | 'working' | 'leaving' | 'gone';

export type OwnerUpgradeId = 'speed' | 'work';

export interface OwnerUpgradeInfo {
  id: OwnerUpgradeId;
  label: string;
  description: string;
  level: number;
  maxLevel: number;
  bonusPct: number;
  nextLevel: number | null;
  nextBonusPct: number | null;
  nextCost: number | null;
  isMaxed: boolean;
  canAfford: boolean;
}

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface AabbCollider {
  id: string;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  minY: number;
  maxY: number;
}

export interface SeatSpot {
  id: number;
  label: string;
  x: number;
  z: number;
  facingYaw: number;
  tableX: number;
  tableZ: number;
  tableY: number;
  style: 'booth' | 'bistro' | 'lounge' | 'bar';
}

export interface DeskSpot {
  index: number;
  label: string;
  x: number;
  z: number;
  facingYaw: number;
  unlockCost: number;
}

export interface InventoryState {
  cups: number;
  coffeePowder: number;
  milk: number;
  sugar: number;
  rawFries: number;
  rawPatties: number;
  buns: number;
  coffeeMachines: number;
}

export type CookingSlotState = 'idle' | 'cooking' | 'ready' | 'burnt';

export type CookingPhase = 'idle' | 'cooking' | 'perfect' | 'warning' | 'burnt';

export type CookedItemQuality = 'normal' | 'perfect' | 'burnt';

export type CarriedItemQuality = 'normal' | 'perfect' | 'burnt';

export type CookingSlotId = 'fryer-1' | 'fryer-2' | 'grill-1' | 'grill-2';

export type GrillQuality = 'raw' | 'undercooked' | 'good' | 'overcooked' | 'burnt';

export interface EspressoDisplayState {
  phase: CookingPhase;
  progress: number;
}

export type HeldItemKind =
  | 'none'
  | 'raw_patty'
  | 'bun'
  | 'wrapper'
  | 'cooked_patty'
  | 'fries_basket'
  | 'burger_tray'
  | 'coffee_cup'
  | 'burnt_item';

export interface HeldTrayContents {
  hasBurger: boolean;
  hasFries: boolean;
  hasCoffee: boolean;
  quality: GrillQuality;
  drinkName?: string;
  perfect?: boolean;
}

export interface CarriedItem {
  id: number;
  kind: Exclude<HeldItemKind, 'none'>;
  label: string;
  quality: CarriedItemQuality;
  heldQuality: GrillQuality;
  drinkName?: string;
  tray?: HeldTrayContents | null;
}

export interface ServingTrayUpgradeInfo {
  level: number;
  maxLevel: number;
  capacity: number;
  nextLevel: number | null;
  nextCapacity: number | null;
  nextCost: number | null;
  isMaxed: boolean;
  canAfford: boolean;
}

export interface DeliveryBox {
  id: string;
  inventoryKey: InventoryKey;
  label: string;
  quantity: number;
  slotIndex: number;
}

export type CheckoutMode = 'quick' | 'register';

export interface PendingCheckout {
  id: string;
  /** Short ticket label shown in prompts and the register LCD, e.g. "#4 Burger". */
  orderLabel: string;
  /** Whole-dollar order total including any Step 7 perfect-serve bonus already earned. */
  billDue: number;
  /** Portion of billDue awarded by the Step 7 perfect-serve bonus (0 when not perfect). */
  perfectBonusIncluded: number;
  /** Realistic whole-dollar amount handed over, strictly above billDue. */
  cashTendered: number;
  /** changeDue = cashTendered - billDue (always a positive integer). */
  changeDue: number;
  seatIndex?: number;
  /** Base + perfect + combo tip bundled into billDue (kept for day-summary tip breakdown). */
  tipIncluded?: number;
  /** Portion of billDue awarded by the Step 11 service streak combo bonus. */
  comboBonusIncluded?: number;
  /** Service streak multiplier (2–5) active when this bill was served. */
  comboMultiplier?: number;
}

export interface AssemblyBoardState {
  hasWrapper: boolean;
  hasBun: boolean;
  hasPatty: boolean;
  pattyQuality: GrillQuality;
  pattyPerfect: boolean;
  hasFries: boolean;
  friesPerfect: boolean;
  hasCoffee: boolean;
  coffeePerfect: boolean;
}

export interface CookingSlot {
  id: CookingSlotId;
  station: 'fryer' | 'grill';
  label: string;
  state: CookingSlotState;
  elapsed: number;
  duration: number;
  burnElapsed: number;
  burnDuration: number;
  flipped: boolean;
  sideACook: number;
  isFlipped: boolean;
  sideBCook: number;
  quality: GrillQuality;
  progress: number;
  phase: CookingPhase;
  itemQuality: CookedItemQuality;
}

export interface KitchenHoldingState {
  cookedFries: number;
  cookedPatties: number;
  assembledTrays: number;
}

export interface CafeStaffMember {
  id: CafeStaffRole;
  name: string;
  roleLabel: string;
  hired: boolean;
  active: boolean;
  hireCost: number;
  wagePerMinute: number;
  badgeColor: string;
  uniformHex: number;
  accentHex: number;
  x: number;
  z: number;
  yaw: number;
  targetX: number;
  targetZ: number;
  anim: AnimClip;
  workTimer: number;
  shiftPhase: ShiftPhase;
  routeStep: number;
}

export interface OfficeWorker {
  id: string;
  deskIndex: number;
  tier: OfficeWorkerTier;
  name: string;
  title: string;
  hireCost: number;
  popularityBonus: number;
  profitMultiplierBonus: number;
  suitHex: number;
  accentHex: number;
  gender: CharacterGender;
  x: number;
  y: number;
  z: number;
  yaw: number;
  anim: AnimClip;
  shiftPhase: ShiftPhase;
  routeStep: number;
}

export type OrderTicketType = 'coffee' | 'fries' | 'burger' | 'combo';

export interface CustomerOrder {
  id: number;
  customerId: number;
  seatId: number;
  seatNumber: number;
  orderType: OrderTicketType;
  label: string;
  drinkName: string;
  needsBurger: boolean;
  needsFries: boolean;
  needsCoffee: boolean;
  basePrice: number;
  status: 'needs_order' | 'queued' | 'brewing' | 'ready' | 'served';
  brewProgress: number;
  patience: number;
  maxPatience: number;
}

export interface CustomerEntity {
  id: number;
  seatId: number;
  gender: CharacterGender;
  shirtHex: number;
  hairHex: number;
  skinHex: number;
  state: CustomerState;
  x: number;
  y: number;
  z: number;
  yaw: number;
  anim: AnimClip;
  drinkName: string;
  orderType: OrderTicketType;
  stateTimer: number;
  patience: number;
  maxPatience: number;
  dirtyLeft: boolean;
}

export interface SeatRuntime {
  seatId: number;
  occupiedBy: number | null;
  isDirty: boolean;
}

export interface InteractionPrompt {
  id:
    | 'office-pc'
    | 'counter'
    | 'espresso'
    | 'storage'
    | 'table-clean'
    | 'table-serve'
    | 'fryer'
    | 'grill'
    | 'assembly'
    | 'trash'
    | 'prep-rack'
    | 'delivery'
    | 'restock'
    | 'register'
    | 'owner-sit'
    | 'owner-seated'
    | 'cashier-sit'
    | 'cashier-register'
    | 'cashier-stand';
  keyLabel: string;
  actionLabel: string;
  detail: string;
  targetSeatId?: number;
  targetSlotId?: CookingSlotId;
  targetCheckoutId?: string;
}

export interface CafeToast {
  id: number;
  text: string;
  tone: 'info' | 'success' | 'warn';
  ttl: number;
}

export type FeedbackTone = 'cash' | 'xp' | 'perfect' | 'warn' | 'level';

export type FeedbackTarget =
  | { kind: 'world'; x: number; y: number; z: number }
  | { kind: 'seat'; seatId: number }
  | { kind: 'slot'; slotId: CookingSlotId }
  | { kind: 'espresso' }
  | { kind: 'player' }
  | { kind: 'screen'; yRatio?: number };

export interface FeedbackEvent {
  text: string;
  tone: FeedbackTone;
  target: FeedbackTarget;
  offsetY?: number;
}

export interface DaySummary {
  dayNumber: number;
  ordersServed: number;
  happyGuests: number;
  unhappyGuests: number;
  tips: number;
  revenue: number;
  expenses: number;
  netProfit: number;
  xpEarned: number;
  level: number;
  xp: number;
  xpToNext: number;
  /** Step 17: rewarded 2x profit bonus claimed for this day summary. */
  profitDoubled?: boolean;
  /** Step 17: extra profit granted on top of netProfit when doubled. */
  profitBonus?: number;
}

export interface PersistedCafeData {
  version: 1;
  cafeName: string;
  gender: CharacterGender;
  cash: number;
  totalRevenue: number;
  totalServed: number;
  dayTime: number;
  dayNumber?: number;
  clockMinutes?: number;
  level?: number;
  xp?: number;
  cleanliness: number;
  inventory: Partial<InventoryState>;
  kitchenHolding?: Partial<KitchenHoldingState>;
  trayLevel?: number;
  carriedItems?: CarriedItem[];
  deliveryBoxes?: DeliveryBox[];
  heldBox?: DeliveryBox | null;
  nextDeliveryBoxId?: number;
  checkoutMode?: CheckoutMode;
  pendingCheckouts?: PendingCheckout[];
  bestStreak?: number;
  comboCount?: number;
  comboTimer?: number;
  /** Legacy single-item carry snapshot fields migrated on load. */
  heldItem?: HeldItemKind;
  heldQuality?: GrillQuality;
  heldPerfect?: boolean;
  heldTray?: HeldTrayContents | null;
  heldDrinkName?: string;
  hiredCafeStaff: Partial<Record<CafeStaffRole, { hired: boolean; active: boolean }>>;
  unlockedDesks: number;
  officeWorkers: Array<{ deskIndex: number; tier: OfficeWorkerTier }>;
  questState?: PersistedQuestData;
  /** Step 17: rewarded boost/cooldown state, sanitized on load. */
  speedBoostTimer?: number;
  dayProfitDoubled?: boolean;
  speedBoostCooldownUntil?: number;
  cashBonusCooldownUntil?: number;
  emergencyRestockCooldownUntil?: number;
  /** Step 18A: Owner Skills levels (1..5), sanitized on load for legacy saves. */
  ownerSpeedLevel?: number;
  ownerWorkLevel?: number;
}

export type ProfileProvider = 'guest' | 'google';

export interface GamerProfile {
  id: string;
  displayName: string;
  avatarId: string;
  provider: ProfileProvider;
  email?: string;
  createdAt: number;
  lastSyncAt: number | null;
}

export type CloudSyncStatus = 'local' | 'syncing' | 'synced' | 'offline' | 'conflict' | 'error';

export interface CloudSyncState {
  status: CloudSyncStatus;
  message: string;
  lastSyncAt: number | null;
}

export interface CloudConflictInfo {
  profileId: string;
  localUpdatedAt: number;
  cloudUpdatedAt: number;
}

export interface CafeHudSnapshot {
  cafeName: string;
  gender: CharacterGender;
  phase: GamePhase;
  cameraMode: CameraMode;
  cash: number;
  totalRevenue: number;
  totalServed: number;
  popularity: number;
  profitMultiplier: number;
  cleanliness: number;
  dayNumber: number;
  clockLabel: string;
  level: number;
  xp: number;
  xpToNext: number;
  activeCustomers: number;
  maxSeats: number;
  pendingOrders: number;
  brewingOrders: number;
  readyOrders: number;
  dirtyTables: number;
  inventory: InventoryState;
  kitchenHolding: KitchenHoldingState;
  heldItem: HeldItemKind;
  heldQuality: GrillQuality;
  heldPerfect?: boolean;
  heldTray: HeldTrayContents | null;
  trayLevel: number;
  maxCarryCapacity: number;
  carriedItems: CarriedItem[];
  trayUpgrade: ServingTrayUpgradeInfo;
  assemblyBoard: AssemblyBoardState;
  activeTickets: CustomerOrder[];
  cookingSlots: CookingSlot[];
  espressoDisplay?: EspressoDisplayState;
  daySummary: DaySummary | null;
  cafeStaff: CafeStaffMember[];
  officeWorkers: OfficeWorker[];
  unlockedDesks: number;
  maxDesks: number;
  prompt: InteractionPrompt | null;
  playerFloor: 1 | 2;
  toast: CafeToast | null;
  lowStockKeys: InventoryKey[];
  activeQuest: QuestHudState | null;
  pendingDeliveryCount: number;
  heldBoxLabel: string | null;
  heldBoxQty: number;
  checkoutMode: CheckoutMode;
  pendingCheckoutsCount: number;
  frontCheckout: PendingCheckout | null;
  comboCount: number;
  comboMultiplier: number;
  comboLabel: string;
  comboTimerRatio: number;
  bestStreak: number;
  /** Step 17: rewarded ad timers/cooldowns for HUD triggers. */
  speedBoostRemainingSec: number;
  speedBoostCooldownRemainingSec: number;
  cashBonusCooldownRemainingSec: number;
  /** Step 18A: Owner Skills levels and live multipliers. */
  ownerSpeedLevel: number;
  ownerWorkLevel: number;
  ownerSpeedMultiplier: number;
  ownerWorkMultiplier: number;
}

export interface OfficePcTabData {
  cash: number;
  popularity: number;
  profitMultiplier: number;
  inventory: InventoryState;
  cafeStaff: CafeStaffMember[];
  officeWorkers: OfficeWorker[];
  unlockedDesks: number;
  maxDesks: number;
  totalRevenue: number;
  totalServed: number;
  cleanliness: number;
  trayLevel: number;
  maxCarryCapacity: number;
  carriedItems: CarriedItem[];
  trayUpgrade: ServingTrayUpgradeInfo;
  inboundInventory: Record<InventoryKey, number>;
  bestStreak: number;
  /** Step 17: free emergency restock box eligibility (low stock + delivery cap + cooldown). */
  lowStockKeys: InventoryKey[];
  emergencyRestockKey: InventoryKey | null;
  emergencyRestockCooldownRemainingSec: number;
  deliveryCapacityLeft: number;
  /** Step 18A: Owner Skills upgrade cards. */
  ownerSpeedLevel: number;
  ownerWorkLevel: number;
  ownerSpeedMultiplier: number;
  ownerWorkMultiplier: number;
  ownerSpeedUpgrade: OwnerUpgradeInfo;
  ownerWorkUpgrade: OwnerUpgradeInfo;
}

export interface BusinessInsight {
  headline: string;
  tip: string;
  source: 'fallback' | 'ai';
}
