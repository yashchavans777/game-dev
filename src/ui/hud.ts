import { soundManager } from '../game/audio.ts';
import { getAvatarPreset } from '../game/authCloud.ts';
import type { QuestHudState } from '../game/quests.ts';
import type {
  CafeHudSnapshot,
  CarriedItem,
  CarriedItemQuality,
  CheckoutMode,
  CloudSyncState,
  GamerProfile,
  OrderTicketType,
} from '../game/types.ts';

export type HudOrderKind = 'coffee' | 'burger' | 'fries' | 'combo' | 'pastry' | 'drink';

export interface HudOrderTicket {
  id: string;
  seatLabel: string;
  itemName: string;
  itemKind: HudOrderKind;
  patienceRatio: number; // 0..1
  isNew?: boolean;
}

export interface HudPrompt {
  key: string;
  title: string;
  subtitle?: string;
}

export interface HudToast {
  id?: number;
  text: string;
  tone?: 'info' | 'success' | 'warn';
}

export interface HudSnapshot {
  cafeName: string;
  floorLabel: string;
  dayLabel: string;
  clockLabel: string;
  cameraModeLabel?: string;
  level: number;
  xpRatio: number; // 0..1
  cash: number;
  seatsUsed: number;
  seatsTotal: number;
  activeOrders: number;
  popularity: number;
  multiplierLabel: string;
  heldItemLabel: string | null;
  heldBurnt?: boolean;
  heldPerfect?: boolean;
  trayLevel: number;
  maxCarryCapacity: number;
  carriedItems: HudCarriedItem[];
  lowStockWarning?: boolean;
  activeQuest?: QuestHudState | null;
  pendingDeliveryCount: number;
  heldBoxLabel: string | null;
  heldBoxQty: number;
  checkoutMode: CheckoutMode;
  pendingCheckoutsCount: number;
  frontCheckoutLabel: string | null;
  frontCheckoutBill: number | null;
  comboCount: number;
  comboMultiplier: number;
  comboLabel: string;
  comboTimerRatio: number;
  orders: HudOrderTicket[];
  prompt: HudPrompt | null;
  toast: HudToast | null;
  speedBoostRemainingSec: number;
  speedBoostCooldownRemainingSec: number;
  cashBonusCooldownRemainingSec: number;
}

export interface HudCarriedItem {
  id: number;
  kind: CarriedItem['kind'];
  label: string;
  quality: CarriedItemQuality;
}

export interface HudCallbacks {
  onEndDay: () => void;
  onToggleCamera: () => void;
  onOpenOfficePc: () => void;
  onInteract: () => void;
  onToggleCheckoutMode?: () => void;
  onMoveVector?: (x: number, y: number) => void;
  onSprintChange?: (sprinting: boolean) => void;
  onOpenProfile?: () => void;
  /** Step 17: rewarded ad triggers from compact HUD controls. */
  onClaimCashBonus?: () => void;
  onClaimSpeedBoost?: () => void;
}

export type CafeHudCallbacks = HudCallbacks;

const CHEF_AVATAR_SVG = `<svg viewBox="0 0 48 48" fill="none" aria-hidden="true">
  <rect x="6" y="31" width="36" height="17" rx="10" fill="#0F766E" stroke="#0B1324" stroke-width="2.4"/>
  <path d="M18 32l6 8 6-8" fill="#FFFDF7" stroke="#0B1324" stroke-width="2" stroke-linejoin="round"/>
  <path d="M19 32h10v6l-5 4-5-4v-6z" fill="#FDE047" stroke="#0B1324" stroke-width="1.8" stroke-linejoin="round"/>
  <circle cx="24" cy="23" r="9.5" fill="#F6C8A0" stroke="#0B1324" stroke-width="2.4"/>
  <path d="M13 15c0-4.2 3.2-6.5 6.3-6.5 1.1-2.5 3.1-3.5 4.7-3.5s3.6 1 4.7 3.5c3.1 0 6.3 2.3 6.3 6.5 0 2-1 3.3-2.5 4h-17c-1.5-.7-2.5-2-2.5-4z" fill="#FFFDF7" stroke="#0B1324" stroke-width="2.2" stroke-linejoin="round"/>
  <rect x="15" y="15.5" width="18" height="3.8" rx="1.6" fill="#E2E8F0" stroke="#0B1324" stroke-width="1.8"/>
  <circle cx="20.6" cy="23" r="1.5" fill="#0B1324"/>
  <circle cx="27.4" cy="23" r="1.5" fill="#0B1324"/>
  <path d="M20.8 27.3c1.8 1.5 4.6 1.5 6.4 0" stroke="#7C2D12" stroke-width="2" stroke-linecap="round"/>
</svg>`;

const SVG_ICONS: Record<
  | HudOrderKind
  | 'calendar'
  | 'cash'
  | 'star'
  | 'seat'
  | 'orders'
  | 'pop'
  | 'mult'
  | 'endDay'
  | 'camera'
  | 'pc'
  | 'delivery'
  | 'warn'
  | 'flame'
  | 'soundOn'
  | 'soundOff'
  | 'bolt',
  string
> = {
  calendar: `<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="3.5" fill="#FFFDF7" stroke="#0B1324" stroke-width="2.2"/><path d="M3 9.5h18" stroke="#0B1324" stroke-width="2.2"/><path d="M3.5 8.5A3 3 0 016.5 5.5h11a3 3 0 013 3v1h-17v-1z" fill="#EF4444"/><path d="M8 3v4M16 3v4" stroke="#0B1324" stroke-width="2.4" stroke-linecap="round"/><rect x="7" y="13" width="4" height="3.5" rx="0.9" fill="#3B82F6"/><rect x="13" y="13" width="4" height="3.5" rx="0.9" fill="#93C5FD"/></svg>`,
  cash: `<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><rect x="2.5" y="6" width="19" height="12" rx="3" fill="#DCFCE7" stroke="#0B1324" stroke-width="2.1"/><circle cx="12" cy="12" r="3.4" fill="#4ADE80" stroke="#0B1324" stroke-width="1.8"/><path d="M6 9.5h.01M18 14.5h.01" stroke="#0B1324" stroke-width="2.2" stroke-linecap="round"/></svg>`,
  star: `<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M12 3l2.8 5.7 6.2.9-4.5 4.4 1.1 6.2L12 17.1 6.4 20l1.1-6.2L3 9.6l6.2-.9L12 3z" fill="#FEF08A" stroke="#0B1324" stroke-width="2" stroke-linejoin="round"/></svg>`,
  seat: `<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><rect x="5" y="5" width="14" height="9" rx="3.2" fill="#38BDF8" stroke="#0B1324" stroke-width="2"/><path d="M7 14v5M17 14v5M4 14h16" stroke="#0B1324" stroke-width="2.2" stroke-linecap="round"/></svg>`,
  orders: `<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><rect x="4" y="4" width="16" height="16" rx="3.5" fill="#DCFCE7" stroke="#0B1324" stroke-width="2"/><path d="M8 9h8M8 13h8M8 17h5" stroke="#15803D" stroke-width="2.2" stroke-linecap="round"/></svg>`,
  pop: `<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M12 20s-7.5-4.8-7.5-10.3A4.2 4.2 0 0112 6.8a4.2 4.2 0 017.5 2.9C19.5 15.2 12 20 12 20z" fill="#FB7185" stroke="#0B1324" stroke-width="2" stroke-linejoin="round"/></svg>`,
  mult: `<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M13 2L5 13h6l-1 9 9-12h-6l0-8z" fill="#FACC15" stroke="#0B1324" stroke-width="2" stroke-linejoin="round"/></svg>`,
  endDay: `<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><circle cx="12" cy="13" r="4.6" fill="#FEF08A" stroke="#0B1324" stroke-width="1.9"/><path d="M4 17.5h16M7.5 20.5h9M12 4v2.5M6.2 7.2l1.6 1.6M17.8 7.2l-1.6 1.6" stroke="#FFFDF7" stroke-width="2.1" stroke-linecap="round"/></svg>`,
  camera: `<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><rect x="3" y="6.5" width="18" height="12" rx="3" fill="#E0F2FE" stroke="#0B1324" stroke-width="2"/><circle cx="12" cy="12.5" r="3.2" fill="#38BDF8" stroke="#0B1324" stroke-width="1.8"/><path d="M8.5 6.5l1.2-2h4.6l1.2 2" fill="#E0F2FE" stroke="#0B1324" stroke-width="2" stroke-linejoin="round"/></svg>`,
  pc: `<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><rect x="3" y="4.5" width="18" height="11.5" rx="2.5" fill="#BAE6FD" stroke="#0B1324" stroke-width="2"/><path d="M8 20h8M12 16v4" stroke="#FFFDF7" stroke-width="2.2" stroke-linecap="round"/></svg>`,
  delivery: `<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M3.5 8.5L12 4l8.5 4.5v8L12 21l-8.5-4.5v-8z" fill="#F5C27B" stroke="#0B1324" stroke-width="2" stroke-linejoin="round"/><path d="M3.5 8.5L12 13l8.5-4.5M12 13v8" stroke="#0B1324" stroke-width="1.8" stroke-linejoin="round"/><path d="M12 4l8.5 4.5-4 2.1L8 6.1 12 4z" fill="#FDE68A" stroke="#0B1324" stroke-width="1.6" stroke-linejoin="round"/></svg>`,
  warn: `<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M12 3.5L21 19H3L12 3.5z" fill="#FEF08A" stroke="#0B1324" stroke-width="2" stroke-linejoin="round"/><path d="M12 9.5v4.5M12 16.5h.01" stroke="#0B1324" stroke-width="2.2" stroke-linecap="round"/></svg>`,
  flame: `<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M12.6 2.6c.4 3.1-1.9 4.7-1.6 7.3.8-1 1.9-1.7 2.8-2.6 2.5 2 4.3 4.8 4.3 7.7a6.1 6.1 0 11-12.2 0c0-2.7 1.3-5.2 3.5-7.4-.1 1.4.4 2.5 1.1 3.1-.5-2.8.5-5.6 2.1-8.1z" fill="#FEF08A" stroke="#0B1324" stroke-width="2" stroke-linejoin="round"/><path d="M12.1 14.3c1.6 1 2.4 2.4 1.6 3.9-.8 1.2-2.9 1.2-3.7 0-.8-1.3.2-2.9 2.1-3.9z" fill="#F97316"/></svg>`,
  soundOn: `<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M4 9.5h4l5-4v13l-5-4H4a1 1 0 01-1-1v-3a1 1 0 011-1z" fill="#FFFDF7" stroke="#0B1324" stroke-width="2" stroke-linejoin="round"/><path d="M16.5 8.5a5 5 0 010 7M19.2 6a8.5 8.5 0 010 12" stroke="#FFFDF7" stroke-width="2.2" stroke-linecap="round"/></svg>`,
  soundOff: `<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M4 9.5h4l5-4v13l-5-4H4a1 1 0 01-1-1v-3a1 1 0 011-1z" fill="#FFFDF7" stroke="#0B1324" stroke-width="2" stroke-linejoin="round"/><path d="M16.5 9.5l5 5M21.5 9.5l-5 5" stroke="#FEF08A" stroke-width="2.4" stroke-linecap="round"/></svg>`,
  bolt: `<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M13.4 2.2L5.2 13.1h5.3L9.2 21.8l9.6-12.4h-5.7l.3-7.2z" fill="#FDE047" stroke="#0B1324" stroke-width="2.1" stroke-linejoin="round"/></svg>`,
  coffee: `<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M5 10h11v5a4 4 0 01-4 4H9a4 4 0 01-4-4v-5z" fill="#D97706" stroke="#0B1324" stroke-width="2"/><path d="M16 11.5h2a2.5 2.5 0 010 5h-2" stroke="#0B1324" stroke-width="2"/></svg>`,
  burger: `<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M4 11a8 8 0 0116 0H4z" fill="#F59E0B" stroke="#0B1324" stroke-width="2"/><rect x="3" y="12.5" width="18" height="3" rx="1.5" fill="#4ADE80" stroke="#0B1324" stroke-width="1.6"/><rect x="4" y="16" width="16" height="3.5" rx="1.7" fill="#D97706" stroke="#0B1324" stroke-width="1.8"/></svg>`,
  fries: `<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M7.5 11L7 5.5M10.5 11V4.5M13.5 11V5.2M16.5 11L17 6" stroke="#FACC15" stroke-width="2.6" stroke-linecap="round"/><path d="M5.5 10.5h13l-1.6 9.5H7.1l-1.6-9.5z" fill="#EF4444" stroke="#0B1324" stroke-width="2" stroke-linejoin="round"/></svg>`,
  combo: `<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M3.5 13a6 5 0 0112 0z" fill="#F59E0B" stroke="#0B1324" stroke-width="1.8"/><rect x="3" y="13" width="13" height="2.6" rx="1" fill="#4ADE80" stroke="#0B1324" stroke-width="1.2"/><rect x="3.5" y="15.8" width="12" height="2.8" rx="1.2" fill="#D97706" stroke="#0B1324" stroke-width="1.5"/><path d="M16 9h5l-.8 9.4h-3.4L16 9z" fill="#EF4444" stroke="#0B1324" stroke-width="1.6" stroke-linejoin="round"/></svg>`,
  pastry: `<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M4 17l3-8h10l3 8H4z" fill="#FDE68A" stroke="#0B1324" stroke-width="2" stroke-linejoin="round"/><path d="M7 9c1.5-2.5 8.5-2.5 10 0" stroke="#FB7185" stroke-width="2.4" stroke-linecap="round"/></svg>`,
  drink: `<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M7 7h10l-1.3 12H8.3L7 7z" fill="#7DD3FC" stroke="#0B1324" stroke-width="2" stroke-linejoin="round"/><path d="M12 7l2.5-4" stroke="#0B1324" stroke-width="2" stroke-linecap="round"/></svg>`,
};

const TRAY_BAR_ICON = `<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><rect x="2.5" y="8" width="19" height="9" rx="3" fill="#CBD5E1" stroke="#0B1324" stroke-width="2"/><path d="M5 11.5h14" stroke="#F8FAFC" stroke-width="1.8" stroke-linecap="round"/><path d="M6.5 17v2M17.5 17v2" stroke="#0B1324" stroke-width="2" stroke-linecap="round"/></svg>`;

const CARRIED_ICONS: Record<CarriedItem['kind'], string> = {
  raw_patty: `<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><ellipse cx="12" cy="14.5" rx="8.5" ry="4.5" fill="#F472B6" stroke="#0B1324" stroke-width="2"/><ellipse cx="12" cy="12.5" rx="8.5" ry="4" fill="#F9A8D4" stroke="#0B1324" stroke-width="1.8"/><circle cx="9" cy="12" r="1" fill="#FFF1F2"/><circle cx="14" cy="13" r="1" fill="#FFF1F2"/></svg>`,
  bun: `<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M4 14a8 6 0 0116 0H4z" fill="#F59E0B" stroke="#0B1324" stroke-width="2"/><rect x="4" y="14" width="16" height="4.5" rx="2" fill="#FDE68A" stroke="#0B1324" stroke-width="1.8"/><circle cx="9" cy="10.5" r="1" fill="#FFFDF7"/><circle cx="14" cy="9.8" r="1" fill="#FFFDF7"/></svg>`,
  wrapper: `<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M4 6h16l-2 12H6L4 6z" fill="#FEF3C7" stroke="#0B1324" stroke-width="2" stroke-linejoin="round"/><path d="M6.5 10.5h11M8 15h8" stroke="#D97706" stroke-width="1.8" stroke-linecap="round"/></svg>`,
  cooked_patty: `<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><ellipse cx="12" cy="14" rx="8.5" ry="4.5" fill="#6D3B1D" stroke="#0B1324" stroke-width="2"/><path d="M7 13.5l2.5-1M11.5 14l2.5-1M16 13.5l1.5-.6" stroke="#3B2316" stroke-width="1.8" stroke-linecap="round"/></svg>`,
  fries_basket: `<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M7.5 11L7 5.5M10.5 11V4.5M13.5 11V5.2M16.5 11L17 6" stroke="#FACC15" stroke-width="2.6" stroke-linecap="round"/><path d="M5.5 10.5h13l-1.6 9.5H7.1L5.5 10.5z" fill="#EF4444" stroke="#0B1324" stroke-width="2" stroke-linejoin="round"/></svg>`,
  burger_tray: `<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><rect x="2.5" y="14" width="19" height="5" rx="2" fill="#CBD5E1" stroke="#0B1324" stroke-width="1.8"/><path d="M4.5 13a5 4 0 0110 0h-10z" fill="#F59E0B" stroke="#0B1324" stroke-width="1.5"/><path d="M16 7.5l.6-2.5M18.5 8l1-2.3M20.5 10l1.4-1.7" stroke="#FACC15" stroke-width="1.8" stroke-linecap="round"/></svg>`,
  coffee_cup: `<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M5 10h11v5a4 4 0 01-4 4H9a4 4 0 01-4-4v-5z" fill="#D97706" stroke="#0B1324" stroke-width="2"/><path d="M16 11.5h2a2.5 2.5 0 010 5h-2" stroke="#0B1324" stroke-width="2"/><path d="M8 7.5c0-1 .8-1.4.8-2.5M12 7.5c0-1 .8-1.4.8-2.5" stroke="#94A3B8" stroke-width="1.6" stroke-linecap="round"/></svg>`,
  burnt_item: `<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M12 3.5c1 3-2.6 4.2-1.2 7.2.7-1.4 2-2.2 2.6-3.5 2.6 2 4.6 4.7 4.6 8a6 6 0 01-12 0c0-2.6 1.3-5.4 3.2-7.4.2 1.6.9 2.4 1.8 2.8-.4-2.5.4-5 1-7.1z" fill="#1C1917" stroke="#0B1324" stroke-width="1.8" stroke-linejoin="round"/><path d="M12 17.5c1.6.8 2.2 2.2 1.4 3.3-.8.9-2.6.8-3.3-.1-.8-1 .1-2.4 1.9-3.2z" fill="#F97316"/></svg>`,
};

function getCarriedItemIcon(item: HudCarriedItem): string {
  if (item.quality === 'burnt') return CARRIED_ICONS.burnt_item;
  if (item.kind === 'burger_tray') {
    if (item.label === 'Burger') return SVG_ICONS.burger;
    if (item.label === 'Fries') return SVG_ICONS.fries;
    if (item.label === 'Coffee') return SVG_ICONS.coffee;
    return CARRIED_ICONS.burger_tray;
  }
  return CARRIED_ICONS[item.kind];
}

function formatRewardTimer(totalSeconds: number): string {
  const sec = Math.max(0, Math.ceil(totalSeconds));
  const minutes = Math.floor(sec / 60);
  const remainder = sec % 60;
  return `${minutes}:${String(remainder).padStart(2, '0')}`;
}

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function getOrderKind(type: OrderTicketType): HudOrderKind {
  if (type === 'burger' || type === 'fries' || type === 'combo') return type;
  return 'coffee';
}

function formatHeldLabel(snapshot: CafeHudSnapshot): string | null {
  switch (snapshot.heldItem) {
    case 'raw_patty':
      return 'Raw Patty';
    case 'bun':
      return 'Brioche Bun';
    case 'wrapper':
      return 'Wrapper';
    case 'cooked_patty':
      return `Patty (${snapshot.heldQuality})`;
    case 'fries_basket':
      return 'Fries Basket';
    case 'coffee_cup':
      return 'Coffee Cup';
    case 'burnt_item':
      return 'Burnt → Trash!';
    case 'burger_tray':
      return snapshot.heldTray
        ? [
            snapshot.heldTray.hasBurger ? `Burger (${snapshot.heldTray.quality})` : '',
            snapshot.heldTray.hasFries ? 'Fries' : '',
            snapshot.heldTray.hasCoffee ? 'Coffee' : '',
          ]
            .filter(Boolean)
            .join(' + ')
        : 'Order Tray';
    default:
      return null;
  }
}

export class CafeHud {
  private readonly root: HTMLElement;
  private readonly seenTicketIds = new Set<number>();

  private lastVisible: boolean | null = null;
  private lastBrand = '';
  private lastFloor = '';
  private lastDay = '';
  private lastClock = '';
  private lastLevel = -1;
  private lastXpPct = -1;
  private lastCash = Number.NaN;
  private lastPop = -1;
  private lastMult = '';
  private lastSeats = '';
  private lastOrders = -1;
  private lastWarn: boolean | null = null;
  private lastCamLabel = '';
  private lastHeldKey = '';
  private lastTrayKey = '';
  private lastPromptKey = '';
  private lastTicketsKey = '';
  private lastToastKey = '';
  private lastQuestKey = '';
  private lastQuestStep = -1;
  private lastQuestProgress = -1;
  private lastUpdateKey = '';
  private lastDeliveryCount = -1;
  private lastCheckoutKey = '';
  private lastCheckoutCount = -1;
  private lastCheckoutMode = '';
  private lastComboKey = '';
  private lastComboCount = -1;
  private lastComboRatioStep = -1;
  private lastBoostKey = '';
  private lastCashBonusKey = '';

  private readonly brandNameEl: HTMLElement;
  private readonly floorChipEl: HTMLElement;
  private readonly cashPillEl: HTMLElement;
  private readonly cashEl: HTMLElement;
  private readonly cashPlusBtn: HTMLButtonElement;
  private readonly boostBtn: HTMLButtonElement;
  private readonly boostLabelEl: HTMLElement;
  private readonly boostPillEl: HTMLElement;
  private readonly boostPillTimeEl: HTMLElement;
  private readonly audioBtn: HTMLButtonElement;
  private readonly scheduleEl: HTMLElement;
  private readonly dayEl: HTMLElement;
  private readonly clockEl: HTMLElement;
  private readonly levelEl: HTMLElement;
  private readonly xpFillEl: HTMLElement;
  private readonly popEl: HTMLElement;
  private readonly multEl: HTMLElement;
  private readonly seatsEl: HTMLElement;
  private readonly ordersPillEl: HTMLElement;
  private readonly ordersEl: HTMLElement;
  private readonly warnEl: HTMLElement;
  private readonly deliveryEl: HTMLElement;
  private readonly deliveryCountEl: HTMLElement;
  private readonly checkoutToggleEl: HTMLButtonElement;
  private readonly checkoutLabelEl: HTMLElement;
  private readonly checkoutCountEl: HTMLElement;
  private readonly comboBadgeEl: HTMLElement;
  private readonly comboMultEl: HTMLElement;
  private readonly comboLabelEl: HTMLElement;
  private readonly comboCountEl: HTMLElement;
  private readonly comboFillEl: HTMLElement;
  private readonly camBtn: HTMLButtonElement;
  private readonly camLabelEl: HTMLElement;
  private readonly heldEl: HTMLElement;
  private readonly trayBarEl: HTMLElement;
  private readonly traySlotsEl: HTMLElement;
  private readonly trayCapEl: HTMLElement;
  private readonly ticketsEl: HTMLElement;
  private readonly toastEl: HTMLElement;
  private readonly toastTextEl: HTMLElement;
  private readonly promptBtn: HTMLButtonElement;
  private readonly promptKeyEl: HTMLElement;
  private readonly promptTitleEl: HTMLElement;
  private readonly promptSubEl: HTMLElement;
  private readonly questBannerEl: HTMLElement;
  private readonly questTextEl: HTMLElement;
  private readonly questMetaEl: HTMLElement;
  private readonly questFillEl: HTMLElement;
  private readonly questCountEl: HTMLElement;
  private readonly questRewardEl: HTMLElement;
  private readonly profileChipBtn: HTMLButtonElement;
  private readonly profileAvatarEl: HTMLElement;
  private readonly profileNameEl: HTMLElement;
  private readonly profileStatusTextEl: HTMLElement;
  private readonly profileDotEl: HTMLElement;
  private readonly profileActionEl: HTMLElement;

  constructor(container: HTMLElement, callbacks: HudCallbacks) {
    this.root = document.createElement('div');
    this.root.className = 'hud-layer';
    this.root.innerHTML = `
      <header class="hud-top">
        <div class="hud-left-stack">
          <div class="hud-row-primary">
            <div class="pill-badge pill-schedule" data-role="status-widget">
              <span class="pill-icon pill-icon-lg">${SVG_ICONS.calendar}</span>
              <div class="schedule-body">
                <div class="schedule-top">
                  <span class="schedule-day" data-r="day">Day 1</span>
                  <span class="schedule-sep" aria-hidden="true">·</span>
                  <span class="schedule-clock" data-r="clock">09:00 AM</span>
                </div>
                <div class="schedule-xp-row">
                  <span class="xp-level" data-r="level">Lv. 1</span>
                  <div class="xp-gloss-track"><div class="xp-gloss-fill" data-r="xp"></div></div>
                </div>
              </div>
            </div>

            <div class="pill-badge pill-cash" data-hud="cash" data-role="cash-pill">
              <span class="pill-icon pill-icon-cash">${SVG_ICONS.cash}</span>
              <span class="pill-cash-val" data-role="cash" data-r="cash">$0</span>
              <button type="button" class="cash-plus" data-act="cash-boost" data-role="cash-boost-btn" aria-label="Watch ad for instant cash bonus" title="Watch Ad: Instant +$100 cash bonus">+</button>
            </div>

            <button type="button" class="hud-boost-btn" data-act="boost" data-role="boost-btn" aria-label="Watch ad for +50% Speed and Instant Cook boost" title="Watch Ad: +50% Speed &amp; Instant Cook for 2 min">
              <span class="boost-ico" aria-hidden="true">${SVG_ICONS.bolt}</span>
              <span class="boost-label" data-r="boost-label">+50%</span>
            </button>

            <button type="button" class="hud-audio-btn" data-act="mute" aria-label="Mute sound" aria-pressed="false" title="Mute sound">
              <span class="audio-ico" data-r="audio-ico">${SVG_ICONS.soundOn}</span>
            </button>

            <button type="button" class="profile-chip hud-profile-chip" data-act="profile" title="Profile, Sign-In &amp; Cloud Save">
              <span class="profile-avatar" data-r="profile-avatar" aria-hidden="true"></span>
              <span class="profile-chip-copy">
                <strong data-r="profile-name">Guest Player</strong>
                <small class="profile-chip-status">
                  <span class="sync-dot" data-r="profile-dot"></span>
                  <span data-r="profile-status-text">Local</span>
                </small>
              </span>
              <span class="profile-chip-action" data-r="profile-action">Sign in</span>
            </button>
          </div>

          <div class="hud-row-secondary hud-mini-stats">
            <span class="mini-pill mini-brand">
              <span class="mini-ico">${SVG_ICONS.coffee}</span>
              <span class="brand-name" data-r="brand">Oak &amp; Ember Café</span>
              <span class="floor-chip" data-r="floor">F1</span>
            </span>
            <span class="mini-pill mini-pop">
              <span class="mini-ico">${SVG_ICONS.pop}</span>
              Pop <strong data-r="pop">0</strong>
            </span>
            <span class="mini-pill mini-mult">
              <span class="mini-ico">${SVG_ICONS.mult}</span>
              Profit <strong data-r="mult">1.00x</strong>
            </span>
            <span class="mini-pill mini-held" data-r="held" hidden></span>
            <span class="mini-pill mini-boost" data-role="boost-pill" hidden>
              <span class="mini-ico">${SVG_ICONS.bolt}</span>
              <span>Boost <strong data-r="boost-pill-time">2:00</strong></span>
            </span>
          </div>
          <div class="hud-row-sub">
            <span class="mini-pill mini-delivery" data-r="delivery" hidden>
              <span class="mini-ico">${SVG_ICONS.delivery}</span>
              <span>Delivery: <strong data-r="delivery-count">0</strong></span>
            </span>
            <button
              type="button"
              class="hud-checkout-toggle"
              data-act="checkout-mode"
              data-role="checkout-toggle"
              aria-label="Toggle checkout mode"
              aria-pressed="false"
              title="Checkout mode: Quick Checkout"
            >
              <span class="checkout-toggle-ico" aria-hidden="true">$</span>
              <span data-r="checkout-label">Quick $</span>
              <span class="checkout-count-badge" data-r="checkout-count" hidden>0</span>
            </button>
          </div>
          <aside class="hud-combo-badge tier-2" data-role="combo-badge" hidden aria-live="polite">
            <span class="combo-flame" aria-hidden="true">${SVG_ICONS.flame}</span>
            <span class="combo-mult-chip" data-r="combo-mult">2x</span>
            <div class="combo-copy">
              <strong data-r="combo-label">Warming Up</strong>
              <small data-r="combo-count">2 streak</small>
            </div>
            <div class="combo-timer-track" aria-hidden="true">
              <div class="combo-timer-fill" data-r="combo-fill"></div>
            </div>
          </aside>
        </div>

        <div class="hud-cluster hud-right" aria-label="Café status and controls">
          <div class="pill-badge pill-stat pill-seats">
            <span class="pill-icon">${SVG_ICONS.seat}</span>
            <div class="pill-stat-copy"><small>Seats</small><strong data-r="seats">0/0</strong></div>
          </div>
          <div class="pill-badge pill-stat pill-orders" data-hud="orders">
            <span class="pill-icon">${SVG_ICONS.orders}</span>
            <div class="pill-stat-copy"><small>Orders</small><strong data-r="orders">0</strong></div>
          </div>
          <span class="pill-warn" data-r="warn" hidden>
            <span class="warn-ico">${SVG_ICONS.warn}</span>
            Low Stock
          </span>
          <button type="button" class="game-btn btn-end-day" data-act="end">
            <span class="btn-ico">${SVG_ICONS.endDay}</span>
            <span>End Day</span>
          </button>
          <button type="button" class="game-btn btn-cam" data-act="cam">
            <span class="btn-ico">${SVG_ICONS.camera}</span>
            <span data-r="cam-label">V · Follow</span>
          </button>
          <button type="button" class="game-btn btn-pc" data-act="pc">
            <span class="btn-ico">${SVG_ICONS.pc}</span>
            <span>Office PC</span>
          </button>
        </div>
      </header>

      <div class="toast-pill" data-role="toast" data-tone="info" hidden>
        <span class="toast-dot"></span>
        <span data-role="toast-text"></span>
      </div>

      <div class="hud-right-rail">
        <aside class="sim-quest-banner" data-role="quest-banner" hidden>
          <div class="sim-quest-body">
            <div class="sim-quest-line" data-role="quest-text"></div>
            <div class="sim-quest-meta" data-role="quest-meta">
              <div class="quest-progress-wrap">
                <div class="quest-progress-track">
                  <div class="quest-progress-fill" data-r="quest-fill"></div>
                </div>
                <span class="quest-count" data-r="quest-count">0 / 1</span>
              </div>
              <span class="quest-reward" data-r="quest-reward">+$25 · +20 XP</span>
            </div>
          </div>
          <div class="sim-quest-avatar" aria-hidden="true">${CHEF_AVATAR_SVG}</div>
        </aside>

        <aside class="tickets-rail" data-role="tickets" data-r="tickets" hidden></aside>
      </div>

      <button type="button" class="interact-prompt" data-role="prompt" data-r="prompt" hidden>
        <span class="prompt-key" data-r="prompt-key">E</span>
        <span class="prompt-copy">
          <strong data-r="prompt-title">Interact</strong>
          <small data-r="prompt-sub"></small>
        </span>
      </button>

      <div class="hud-tray-bar" data-role="tray-bar" data-r="tray-bar" hidden>
        <span class="tray-bar-label">
          <span class="tray-bar-ico">${TRAY_BAR_ICON}</span>
          Tray
        </span>
        <div class="tray-slots" data-r="tray-slots"></div>
        <span class="tray-cap-chip" data-r="tray-cap">0 / 1</span>
      </div>

      <footer class="controls-strip">
        <span class="ctrl-chip"><kbd>WASD</kbd> Move</span>
        <span class="ctrl-chip"><kbd>Shift</kbd> Run</span>
        <span class="ctrl-chip"><kbd>Drag</kbd> Look</span>
        <span class="ctrl-chip"><kbd>E</kbd> Use</span>
        <span class="ctrl-chip"><kbd>V</kbd> View</span>
      </footer>

      <div class="mobile-controls" aria-hidden="true">
        <div class="touch-pad" data-r="pad"><div class="touch-knob" data-r="knob"></div></div>
        <div class="touch-actions">
          <button type="button" class="touch-btn touch-sprint" data-act="sprint">Sprint</button>
          <button type="button" class="touch-btn touch-interact" data-act="interact">E</button>
        </div>
      </div>
    `;
    container.appendChild(this.root);

    const q = <T extends HTMLElement>(sel: string): T => {
      const el = this.root.querySelector<T>(sel);
      if (!el) throw new Error(`Missing HUD element: ${sel}`);
      return el;
    };

    this.brandNameEl = q('[data-r="brand"]');
    this.floorChipEl = q('[data-r="floor"]');
    this.cashPillEl = q('[data-role="cash-pill"]');
    this.cashEl = q('[data-r="cash"]');
    this.cashPlusBtn = q<HTMLButtonElement>('[data-role="cash-boost-btn"]');
    this.boostBtn = q<HTMLButtonElement>('[data-role="boost-btn"]');
    this.boostLabelEl = q('[data-r="boost-label"]');
    this.boostPillEl = q('[data-role="boost-pill"]');
    this.boostPillTimeEl = q('[data-r="boost-pill-time"]');
    this.audioBtn = q<HTMLButtonElement>('[data-act="mute"]');
    this.scheduleEl = q('[data-role="status-widget"]');
    this.dayEl = q('[data-r="day"]');
    this.clockEl = q('[data-r="clock"]');
    this.levelEl = q('[data-r="level"]');
    this.xpFillEl = q('[data-r="xp"]');
    this.popEl = q('[data-r="pop"]');
    this.multEl = q('[data-r="mult"]');
    this.seatsEl = q('[data-r="seats"]');
    this.ordersPillEl = q('[data-hud="orders"]');
    this.ordersEl = q('[data-r="orders"]');
    this.warnEl = q('[data-r="warn"]');
    this.deliveryEl = q('[data-r="delivery"]');
    this.deliveryCountEl = q('[data-r="delivery-count"]');
    this.checkoutToggleEl = q<HTMLButtonElement>('[data-role="checkout-toggle"]');
    this.checkoutLabelEl = q('[data-r="checkout-label"]');
    this.checkoutCountEl = q('[data-r="checkout-count"]');
    this.comboBadgeEl = q('[data-role="combo-badge"]');
    this.comboMultEl = q('[data-r="combo-mult"]');
    this.comboLabelEl = q('[data-r="combo-label"]');
    this.comboCountEl = q('[data-r="combo-count"]');
    this.comboFillEl = q('[data-r="combo-fill"]');
    this.camBtn = q<HTMLButtonElement>('[data-act="cam"]');
    this.camLabelEl = q('[data-r="cam-label"]');
    this.heldEl = q('[data-r="held"]');
    this.trayBarEl = q('[data-r="tray-bar"]');
    this.traySlotsEl = q('[data-r="tray-slots"]');
    this.trayCapEl = q('[data-r="tray-cap"]');
    this.ticketsEl = q('[data-r="tickets"]');
    this.toastEl = q('[data-role="toast"]');
    this.toastTextEl = q('[data-role="toast-text"]');
    this.promptBtn = q<HTMLButtonElement>('[data-r="prompt"]');
    this.promptKeyEl = q('[data-r="prompt-key"]');
    this.promptTitleEl = q('[data-r="prompt-title"]');
    this.promptSubEl = q('[data-r="prompt-sub"]');
    this.questBannerEl = q('[data-role="quest-banner"]');
    this.questTextEl = q('[data-role="quest-text"]');
    this.questMetaEl = q('[data-role="quest-meta"]');
    this.questFillEl = q('[data-r="quest-fill"]');
    this.questCountEl = q('[data-r="quest-count"]');
    this.questRewardEl = q('[data-r="quest-reward"]');
    this.profileChipBtn = q<HTMLButtonElement>('[data-act="profile"]');
    this.profileAvatarEl = q('[data-r="profile-avatar"]');
    this.profileNameEl = q('[data-r="profile-name"]');
    this.profileStatusTextEl = q('[data-r="profile-status-text"]');
    this.profileDotEl = q('[data-r="profile-dot"]');
    this.profileActionEl = q('[data-r="profile-action"]');

    this.cashPlusBtn.addEventListener('click', () => {
      if (this.cashPlusBtn.disabled) return;
      soundManager.playClick();
      callbacks.onClaimCashBonus?.();
    });
    this.boostBtn.addEventListener('click', () => {
      if (this.boostBtn.disabled) return;
      soundManager.playClick();
      callbacks.onClaimSpeedBoost?.();
    });

    this.syncAudioButton();
    this.audioBtn.addEventListener('click', () => {
      soundManager.unlock();
      const muted = soundManager.toggleMute();
      this.syncAudioButton();
      if (!muted) {
        soundManager.playClick();
      }
    });

    q('[data-act="end"]').addEventListener('click', () => {
      soundManager.playClick();
      callbacks.onEndDay();
    });
    this.camBtn.addEventListener('click', () => {
      soundManager.playClick();
      callbacks.onToggleCamera();
    });
    q('[data-act="pc"]').addEventListener('click', () => {
      soundManager.playClick();
      callbacks.onOpenOfficePc();
    });
    q('[data-act="interact"]').addEventListener('click', () => {
      callbacks.onInteract();
    });
    this.profileChipBtn.addEventListener('click', () => {
      soundManager.playClick();
      callbacks.onOpenProfile?.();
    });
    this.checkoutToggleEl.addEventListener('click', () => {
      callbacks.onToggleCheckoutMode?.();
    });
    this.promptBtn.addEventListener('click', () => {
      soundManager.playClick();
      callbacks.onInteract();
    });

    const sprintBtn = q<HTMLButtonElement>('[data-act="sprint"]');
    const setSprint = (on: boolean): void => callbacks.onSprintChange?.(on);
    sprintBtn.addEventListener('pointerdown', () => setSprint(true));
    sprintBtn.addEventListener('pointerup', () => setSprint(false));
    sprintBtn.addEventListener('pointercancel', () => setSprint(false));
    sprintBtn.addEventListener('pointerleave', () => setSprint(false));

    this.bindJoystick(q('[data-r="pad"]'), q('[data-r="knob"]'), callbacks.onMoveVector);
  }

  private bindJoystick(
    pad: HTMLElement,
    knob: HTMLElement,
    onMove?: (x: number, y: number) => void,
  ): void {
    let activeId: number | null = null;
    const radius = 34;

    const update = (e: PointerEvent): void => {
      const rect = pad.getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      let dx = e.clientX - cx;
      let dy = e.clientY - cy;
      const dist = Math.hypot(dx, dy);
      if (dist > radius) {
        dx = (dx / dist) * radius;
        dy = (dy / dist) * radius;
      }
      knob.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`;
      onMove?.(dx / radius, dy / radius);
    };

    const reset = (): void => {
      activeId = null;
      knob.style.transform = 'translate(-50%, -50%)';
      onMove?.(0, 0);
    };

    pad.addEventListener('pointerdown', (e) => {
      activeId = e.pointerId;
      pad.setPointerCapture(e.pointerId);
      update(e);
    });
    pad.addEventListener('pointermove', (e) => {
      if (e.pointerId === activeId) update(e);
    });
    pad.addEventListener('pointerup', (e) => {
      if (e.pointerId === activeId) reset();
    });
    pad.addEventListener('pointercancel', reset);
  }

  private syncAudioButton(): void {
    const muted = soundManager.isMuted();
    this.audioBtn.classList.toggle('is-muted', muted);
    this.audioBtn.setAttribute('aria-pressed', muted ? 'true' : 'false');
    const label = muted ? 'Unmute sound' : 'Mute sound';
    this.audioBtn.setAttribute('aria-label', label);
    this.audioBtn.title = label;
    const ico = this.audioBtn.querySelector<HTMLElement>('[data-r="audio-ico"]');
    if (ico) {
      ico.innerHTML = muted ? SVG_ICONS.soundOff : SVG_ICONS.soundOn;
    }
  }

  private triggerPop(el: HTMLElement): void {
    el.classList.remove('is-pop');
    void el.offsetWidth;
    el.classList.add('is-pop');
  }

  setQuestObjective(objectiveText: string | null, highlight?: string): void {
    if (!objectiveText) {
      this.questBannerEl.hidden = true;
      this.questTextEl.replaceChildren();
      this.lastQuestKey = '';
      return;
    }

    const strong = document.createElement('strong');
    strong.textContent = objectiveText;
    if (highlight) {
      const span = document.createElement('span');
      span.className = 'sim-highlight';
      span.textContent = ` ${highlight}`;
      strong.appendChild(span);
    }
    this.questTextEl.replaceChildren(strong);
    this.questMetaEl.hidden = true;
    this.questBannerEl.hidden = false;
  }

  private buildUpdateKey(snapshot: CafeHudSnapshot): string {
    const ordersKey = snapshot.activeTickets
      .map(
        (ticket) =>
          `${ticket.id}:${ticket.status}:${ticket.orderType}:${ticket.seatNumber}:${ticket.patience.toFixed(1)}:${ticket.maxPatience.toFixed(1)}:${ticket.drinkName}`,
      )
      .join(',');
    const quest = snapshot.activeQuest;
    const prompt = snapshot.prompt;
    const toast = snapshot.toast;
    return [
      snapshot.phase,
      snapshot.cafeName,
      snapshot.playerFloor,
      snapshot.dayNumber,
      snapshot.clockLabel,
      snapshot.cameraMode,
      snapshot.level,
      snapshot.xp,
      snapshot.xpToNext,
      snapshot.cash,
      snapshot.activeCustomers,
      snapshot.maxSeats,
      snapshot.popularity,
      snapshot.profitMultiplier,
      snapshot.heldItem,
      snapshot.heldQuality,
      snapshot.heldPerfect ? 1 : 0,
      snapshot.heldTray
        ? `${snapshot.heldTray.hasBurger ? 1 : 0}${snapshot.heldTray.hasFries ? 1 : 0}${snapshot.heldTray.hasCoffee ? 1 : 0}:${snapshot.heldTray.quality}`
        : '',
      snapshot.heldBoxLabel ?? '',
      snapshot.heldBoxQty,
      snapshot.pendingDeliveryCount,
      snapshot.checkoutMode,
      snapshot.pendingCheckoutsCount,
      snapshot.frontCheckout
        ? `${snapshot.frontCheckout.id}:${snapshot.frontCheckout.orderLabel}:${snapshot.frontCheckout.billDue}:${snapshot.frontCheckout.changeDue}`
        : '',
      snapshot.comboCount,
      snapshot.comboMultiplier,
      snapshot.comboLabel,
      Math.ceil(snapshot.speedBoostRemainingSec),
      Math.ceil(snapshot.speedBoostCooldownRemainingSec),
      Math.ceil(snapshot.cashBonusCooldownRemainingSec),
      snapshot.trayLevel,
      snapshot.maxCarryCapacity,
      snapshot.carriedItems
        .map((item) => `${item.id}:${item.kind}:${item.label}:${item.quality}`)
        .join(','),
      snapshot.lowStockKeys.length,
      quest
        ? `${quest.stepNumber}:${quest.progress}:${quest.target}:${quest.textBefore}:${quest.highlight}:${quest.textAfter}:${quest.rewardCash}:${quest.rewardXp}`
        : '',
      ordersKey,
      prompt ? `${prompt.id}:${prompt.keyLabel}:${prompt.actionLabel}:${prompt.detail}` : '',
      toast ? `${toast.id}:${toast.text}:${toast.tone}` : '',
    ].join('|');
  }

  private syncComboBar(comboCount: number, comboTimerRatio: number): void {
    if (comboCount < 2) {
      this.lastComboRatioStep = -1;
      return;
    }
    const clamped = Math.max(0, Math.min(1, comboTimerRatio));
    const step = Math.round(clamped * 200);
    if (step === this.lastComboRatioStep) return;
    this.lastComboRatioStep = step;
    this.comboFillEl.style.transform = `scaleX(${(step / 200).toFixed(3)})`;
  }

  public update(snapshot: CafeHudSnapshot): void {
    const visible = snapshot.phase === 'playing';
    if (visible !== this.lastVisible) {
      this.lastVisible = visible;
      this.root.hidden = !visible;
    }
    if (!visible) return;

    // Update only transform: scaleX(...) on the combo drain bar without rebuilding DOM.
    this.syncComboBar(snapshot.comboCount, snapshot.comboTimerRatio);

    const updateKey = this.buildUpdateKey(snapshot);
    if (updateKey === this.lastUpdateKey) return;
    this.lastUpdateKey = updateKey;
    this.render(this.toHudSnapshot(snapshot));
  }

  private toHudSnapshot(snapshot: CafeHudSnapshot): HudSnapshot {
    const activeIds = new Set<number>();
    for (const ticket of snapshot.activeTickets) {
      activeIds.add(ticket.id);
    }
    for (const id of this.seenTicketIds) {
      if (!activeIds.has(id)) {
        this.seenTicketIds.delete(id);
      }
    }

    const orders: HudOrderTicket[] = snapshot.activeTickets.slice(0, 4).map((ticket) => {
      const isNew = !this.seenTicketIds.has(ticket.id);
      this.seenTicketIds.add(ticket.id);
      const itemName =
        ticket.orderType === 'combo'
          ? 'Combo Meal'
          : ticket.orderType === 'burger'
            ? 'Café Burger'
            : ticket.orderType === 'fries'
              ? 'Crispy Fries'
              : ticket.drinkName || 'Coffee';

      return {
        id: String(ticket.id),
        seatLabel: String(ticket.seatNumber),
        itemName,
        itemKind: getOrderKind(ticket.orderType),
        patienceRatio:
          ticket.maxPatience > 0 ? Math.max(0, Math.min(1, ticket.patience / ticket.maxPatience)) : 0,
        isNew,
      };
    });

    return {
      cafeName: snapshot.cafeName,
      floorLabel: snapshot.playerFloor === 2 ? 'F2' : 'F1',
      dayLabel: `Day ${snapshot.dayNumber}`,
      clockLabel: snapshot.clockLabel,
      cameraModeLabel: snapshot.cameraMode === 'overview' ? 'V · Overview' : 'V · Follow',
      level: snapshot.level,
      xpRatio: snapshot.xpToNext > 0 ? Math.max(0, Math.min(1, snapshot.xp / snapshot.xpToNext)) : 0,
      cash: snapshot.cash,
      seatsUsed: snapshot.activeCustomers,
      seatsTotal: snapshot.maxSeats,
      activeOrders: snapshot.activeTickets.length,
      popularity: snapshot.popularity,
      multiplierLabel: `${snapshot.profitMultiplier.toFixed(2)}x`,
      heldItemLabel: formatHeldLabel(snapshot),
      heldBurnt: snapshot.heldItem === 'burnt_item',
      heldPerfect: Boolean(snapshot.heldPerfect) && snapshot.heldItem !== 'burnt_item',
      trayLevel: snapshot.trayLevel,
      maxCarryCapacity: snapshot.maxCarryCapacity,
      carriedItems: snapshot.carriedItems.map((item) => ({
        id: item.id,
        kind: item.kind,
        label: item.label,
        quality: item.quality,
      })),
      lowStockWarning: snapshot.lowStockKeys.length > 0,
      activeQuest: snapshot.activeQuest,
      pendingDeliveryCount: snapshot.pendingDeliveryCount,
      heldBoxLabel: snapshot.heldBoxLabel,
      heldBoxQty: snapshot.heldBoxQty,
      checkoutMode: snapshot.checkoutMode,
      pendingCheckoutsCount: snapshot.pendingCheckoutsCount,
      frontCheckoutLabel: snapshot.frontCheckout ? snapshot.frontCheckout.orderLabel : null,
      frontCheckoutBill: snapshot.frontCheckout ? snapshot.frontCheckout.billDue : null,
      comboCount: snapshot.comboCount,
      comboMultiplier: snapshot.comboMultiplier,
      comboLabel: snapshot.comboLabel,
      comboTimerRatio: snapshot.comboTimerRatio,
      orders,
      prompt: snapshot.prompt
        ? {
            key: snapshot.prompt.keyLabel,
            title: snapshot.prompt.actionLabel,
            subtitle: snapshot.prompt.detail,
          }
        : null,
      toast: snapshot.toast
        ? {
            id: snapshot.toast.id,
            text: snapshot.toast.text,
            tone: snapshot.toast.tone,
          }
        : null,
      speedBoostRemainingSec: snapshot.speedBoostRemainingSec,
      speedBoostCooldownRemainingSec: snapshot.speedBoostCooldownRemainingSec,
      cashBonusCooldownRemainingSec: snapshot.cashBonusCooldownRemainingSec,
    };
  }

  private syncRewardControls(snap: HudSnapshot): void {
    const boostRemaining = Math.max(0, snap.speedBoostRemainingSec);
    const boostActive = boostRemaining > 0.05;
    const boostCooldown = Math.max(0, snap.speedBoostCooldownRemainingSec);
    const boostKey = `${boostActive ? 1 : 0}:${Math.ceil(boostRemaining)}:${Math.ceil(boostCooldown)}`;
    if (boostKey !== this.lastBoostKey) {
      this.lastBoostKey = boostKey;
      this.boostBtn.classList.toggle('is-active', boostActive);
      this.boostBtn.classList.toggle('is-cooldown', !boostActive && boostCooldown > 0);
      this.boostPillEl.hidden = !boostActive;
      if (boostActive) {
        const timer = formatRewardTimer(boostRemaining);
        this.boostBtn.disabled = true;
        this.boostLabelEl.textContent = timer;
        this.boostPillTimeEl.textContent = timer;
        const title = `Speed & Instant Cook Boost active — ${timer} remaining`;
        this.boostBtn.title = title;
        this.boostBtn.setAttribute('aria-label', title);
        this.boostBtn.setAttribute('aria-pressed', 'true');
      } else if (boostCooldown > 0) {
        const timer = formatRewardTimer(boostCooldown);
        this.boostBtn.disabled = true;
        this.boostLabelEl.textContent = timer;
        this.boostBtn.title = `Next boost available in ${timer} (watch a short ad)`;
        this.boostBtn.setAttribute('aria-label', `Speed boost cooling down, ${timer} remaining`);
        this.boostBtn.setAttribute('aria-pressed', 'false');
      } else {
        this.boostBtn.disabled = false;
        this.boostLabelEl.textContent = '+50%';
        this.boostBtn.title = 'Watch Ad: +50% Speed & Instant Cook for 2 min';
        this.boostBtn.setAttribute('aria-label', 'Watch ad for +50% Speed and Instant Cook boost');
        this.boostBtn.setAttribute('aria-pressed', 'false');
      }
    }

    const cashCooldown = Math.max(0, snap.cashBonusCooldownRemainingSec);
    const cashKey = String(Math.ceil(cashCooldown));
    if (cashKey !== this.lastCashBonusKey) {
      this.lastCashBonusKey = cashKey;
      if (cashCooldown > 0) {
        const timer = formatRewardTimer(cashCooldown);
        this.cashPlusBtn.disabled = true;
        this.cashPlusBtn.classList.add('is-cooldown');
        this.cashPlusBtn.dataset.cooldown = timer;
        this.cashPlusBtn.textContent = timer;
        this.cashPlusBtn.title = `Cash bonus ready in ${timer}`;
        this.cashPlusBtn.setAttribute('aria-label', `Instant cash bonus cooling down, ${timer} remaining`);
      } else {
        this.cashPlusBtn.disabled = false;
        this.cashPlusBtn.classList.remove('is-cooldown');
        delete this.cashPlusBtn.dataset.cooldown;
        this.cashPlusBtn.textContent = '+';
        this.cashPlusBtn.title = 'Watch Ad: Instant +$100 cash bonus';
        this.cashPlusBtn.setAttribute('aria-label', 'Watch ad for instant cash bonus');
      }
    }
  }

  render(snap: HudSnapshot): void {
    this.syncRewardControls(snap);

    if (snap.cafeName !== this.lastBrand) {
      this.lastBrand = snap.cafeName;
      this.brandNameEl.textContent = snap.cafeName;
      this.brandNameEl.title = snap.cafeName;
    }

    if (snap.floorLabel !== this.lastFloor) {
      this.lastFloor = snap.floorLabel;
      this.floorChipEl.textContent = snap.floorLabel;
    }

    if (snap.dayLabel !== this.lastDay) {
      this.lastDay = snap.dayLabel;
      this.dayEl.textContent = snap.dayLabel;
    }

    if (snap.clockLabel !== this.lastClock) {
      this.lastClock = snap.clockLabel;
      this.clockEl.textContent = snap.clockLabel;
    }

    if (snap.level !== this.lastLevel) {
      const leveledUp = this.lastLevel > 0 && snap.level > this.lastLevel;
      this.lastLevel = snap.level;
      this.levelEl.textContent = `Lv. ${snap.level}`;
      if (leveledUp) this.triggerPop(this.scheduleEl);
    }

    const xpPct = Math.max(0, Math.min(100, Math.round(snap.xpRatio * 100)));
    if (xpPct !== this.lastXpPct) {
      this.lastXpPct = xpPct;
      this.xpFillEl.style.width = `${xpPct}%`;
    }

    if (snap.cash !== this.lastCash) {
      const prevCash = this.lastCash;
      const changed = !Number.isNaN(prevCash);
      this.lastCash = snap.cash;
      this.cashEl.textContent = `$${snap.cash.toLocaleString()}`;
      if (changed) {
        if (snap.cash > prevCash) {
          this.cashPillEl.classList.remove('is-pop', 'is-bump');
          void this.cashPillEl.offsetWidth;
          this.cashPillEl.classList.add('is-bump');
        } else {
          this.cashPillEl.classList.remove('is-bump');
          this.triggerPop(this.cashPillEl);
        }
      }
    }

    if (snap.popularity !== this.lastPop) {
      this.lastPop = snap.popularity;
      this.popEl.textContent = String(snap.popularity);
    }

    if (snap.multiplierLabel !== this.lastMult) {
      this.lastMult = snap.multiplierLabel;
      this.multEl.textContent = snap.multiplierLabel;
    }

    const seatsText = `${snap.seatsUsed}/${snap.seatsTotal}`;
    if (seatsText !== this.lastSeats) {
      this.lastSeats = seatsText;
      this.seatsEl.textContent = seatsText;
    }

    if (snap.activeOrders !== this.lastOrders) {
      const increased = this.lastOrders >= 0 && snap.activeOrders > this.lastOrders;
      this.lastOrders = snap.activeOrders;
      this.ordersEl.textContent = String(snap.activeOrders);
      if (increased) this.triggerPop(this.ordersPillEl);
    }

    const hasWarn = Boolean(snap.lowStockWarning);
    if (hasWarn !== this.lastWarn) {
      this.lastWarn = hasWarn;
      this.warnEl.hidden = !hasWarn;
    }

    const pendingDelivery = Math.max(0, snap.pendingDeliveryCount ?? 0);
    if (pendingDelivery !== this.lastDeliveryCount) {
      const increased = this.lastDeliveryCount >= 0 && pendingDelivery > this.lastDeliveryCount;
      this.lastDeliveryCount = pendingDelivery;
      this.deliveryEl.hidden = pendingDelivery <= 0;
      this.deliveryCountEl.textContent = String(pendingDelivery);
      if (pendingDelivery > 0) {
        this.deliveryEl.title = `${pendingDelivery} shipment${pendingDelivery === 1 ? '' : 's'} waiting at the Delivery Spot`;
      }
      if (increased) {
        this.deliveryEl.classList.remove('is-pop');
        void this.deliveryEl.offsetWidth;
        this.deliveryEl.classList.add('is-pop');
      }
    }

    const checkoutPending = Math.max(0, snap.pendingCheckoutsCount ?? 0);
    const checkoutKey = `${snap.checkoutMode}:${checkoutPending}:${snap.frontCheckoutLabel ?? ''}:${snap.frontCheckoutBill ?? ''}`;
    if (checkoutKey !== this.lastCheckoutKey) {
      const increased = this.lastCheckoutCount >= 0 && checkoutPending > this.lastCheckoutCount;
      const modeChanged = this.lastCheckoutMode !== '' && this.lastCheckoutMode !== snap.checkoutMode;
      this.lastCheckoutKey = checkoutKey;
      this.lastCheckoutCount = checkoutPending;
      this.lastCheckoutMode = snap.checkoutMode;
      const isRegister = snap.checkoutMode === 'register';
      this.checkoutLabelEl.textContent = isRegister ? 'Register +30%' : 'Quick $';
      this.checkoutToggleEl.classList.toggle('is-register', isRegister);
      this.checkoutCountEl.hidden = checkoutPending <= 0;
      this.checkoutCountEl.textContent = checkoutPending > 99 ? '99+' : String(checkoutPending);
      this.checkoutToggleEl.setAttribute('aria-pressed', isRegister ? 'true' : 'false');
      const frontHint = snap.frontCheckoutLabel
        ? ` Front: ${snap.frontCheckoutLabel} ($${snap.frontCheckoutBill ?? 0}).`
        : '';
      this.checkoutToggleEl.title = isRegister
        ? `Checkout mode: Cash Register (+30% exact-change bonus).${frontHint} ${checkoutPending} waiting to pay. Click to switch to Quick Checkout.`
        : `Checkout mode: Quick Checkout (1-press E).${frontHint} ${checkoutPending} waiting to pay. Click to switch to Cash Register.`;
      if (increased || modeChanged) {
        this.checkoutToggleEl.classList.remove('is-pop');
        void this.checkoutToggleEl.offsetWidth;
        this.checkoutToggleEl.classList.add('is-pop');
      }
    }

    const comboActive = snap.comboCount >= 2 && snap.comboMultiplier >= 2;
    const comboKey = comboActive
      ? `${snap.comboCount}:${snap.comboMultiplier}:${snap.comboLabel}`
      : 'off';
    if (comboKey !== this.lastComboKey) {
      const increased = this.lastComboCount >= 0 && snap.comboCount > this.lastComboCount;
      this.lastComboKey = comboKey;
      this.lastComboCount = snap.comboCount;
      this.comboBadgeEl.hidden = !comboActive;
      if (comboActive) {
        const tier = Math.max(2, Math.min(5, snap.comboMultiplier));
        this.comboBadgeEl.classList.remove('tier-2', 'tier-3', 'tier-4', 'tier-5');
        this.comboBadgeEl.classList.add(`tier-${tier}`);
        this.comboMultEl.textContent = `${tier}x`;
        this.comboLabelEl.textContent = snap.comboLabel || 'Combo Streak';
        this.comboCountEl.textContent = `${snap.comboCount} streak`;
        this.comboBadgeEl.title = `${tier}x tip combo (${snap.comboCount} consecutive serves)`;
        this.syncComboBar(snap.comboCount, snap.comboTimerRatio);
        if (increased) {
          this.comboBadgeEl.classList.remove('is-combo-pop');
          void this.comboBadgeEl.offsetWidth;
          this.comboBadgeEl.classList.add('is-combo-pop');
        }
      } else {
        this.comboBadgeEl.classList.remove('is-combo-pop');
      }
    }

    const camLabel = snap.cameraModeLabel ?? 'V · Follow';
    if (camLabel !== this.lastCamLabel) {
      this.lastCamLabel = camLabel;
      this.camLabelEl.textContent = camLabel;
    }

    const heldBoxLabel = snap.heldBoxLabel ?? '';
    const heldKey = `${snap.heldItemLabel ?? ''}:${snap.heldBurnt ? 1 : 0}:${snap.heldPerfect ? 1 : 0}:${heldBoxLabel}:${snap.heldBoxQty ?? 0}`;
    if (heldKey !== this.lastHeldKey) {
      this.lastHeldKey = heldKey;
      if (heldBoxLabel) {
        this.heldEl.hidden = false;
        this.heldEl.classList.remove('is-burnt', 'is-perfect');
        this.heldEl.classList.add('is-box');
        const boxIcon = document.createElement('span');
        boxIcon.className = 'mini-ico held-box-ico';
        boxIcon.innerHTML = SVG_ICONS.delivery;
        this.heldEl.replaceChildren(
          boxIcon,
          document.createTextNode(`${heldBoxLabel} ×${snap.heldBoxQty} · Restock`),
        );
        this.triggerPop(this.heldEl);
      } else if (snap.heldItemLabel) {
        this.heldEl.hidden = false;
        this.heldEl.classList.remove('is-box');
        this.heldEl.replaceChildren(document.createTextNode(`Holding: ${snap.heldItemLabel}`));
        if (snap.heldPerfect) {
          const badge = document.createElement('span');
          badge.className = 'held-perfect-badge';
          badge.textContent = '★ Perfect';
          this.heldEl.append(' ', badge);
        }
        this.heldEl.classList.toggle('is-burnt', Boolean(snap.heldBurnt));
        this.heldEl.classList.toggle('is-perfect', Boolean(snap.heldPerfect));
        this.triggerPop(this.heldEl);
      } else {
        this.heldEl.hidden = true;
        this.heldEl.classList.remove('is-box');
      }
    }

    const trayItems = snap.carriedItems.slice(0, snap.maxCarryCapacity);
    const trayKey = [
      snap.trayLevel,
      snap.maxCarryCapacity,
      snap.heldBoxLabel ?? '',
      snap.carriedItems
        .map((item) => `${item.id}:${item.kind}:${item.label}:${item.quality}`)
        .join(','),
    ].join('|');
    if (trayKey !== this.lastTrayKey) {
      this.lastTrayKey = trayKey;
      const showTrayBar =
        !snap.heldBoxLabel && (snap.carriedItems.length > 0 || snap.trayLevel > 0);
      this.trayBarEl.hidden = !showTrayBar;
      if (showTrayBar) {
        this.trayBarEl.classList.toggle('is-unlocked', snap.trayLevel > 0);
        this.trayBarEl.title = `Serving Tray Lv. ${snap.trayLevel} · Carry up to ${snap.maxCarryCapacity} items`;
        this.trayCapEl.textContent = `${snap.carriedItems.length} / ${snap.maxCarryCapacity}`;
        const slots: string[] = [];
        for (let i = 0; i < snap.maxCarryCapacity; i += 1) {
          const item = trayItems[i];
          if (!item) {
            slots.push('<span class="tray-slot is-empty" aria-hidden="true"></span>');
            continue;
          }
          const stateClass =
            item.quality === 'burnt'
              ? ' is-burnt'
              : item.quality === 'perfect'
                ? ' is-perfect'
                : '';
          const star = item.quality === 'perfect' ? '<span class="tray-slot-star" aria-hidden="true">★</span>' : '';
          slots.push(
            `<span class="tray-slot${stateClass}" title="${escapeHtml(item.label)}">` +
              `<span class="tray-slot-ico">${getCarriedItemIcon(item)}</span>` +
              `<span class="tray-slot-name">${escapeHtml(item.label)}</span>` +
              star +
              `</span>`,
          );
        }
        this.traySlotsEl.innerHTML = slots.join('');
        this.triggerPop(this.trayBarEl);
      }
    }

    const promptKey = snap.prompt
      ? `${snap.prompt.key}:${snap.prompt.title}:${snap.prompt.subtitle ?? ''}`
      : '';
    if (promptKey !== this.lastPromptKey) {
      this.lastPromptKey = promptKey;
      if (snap.prompt) {
        this.promptBtn.hidden = false;
        this.promptKeyEl.textContent = snap.prompt.key;
        this.promptTitleEl.textContent = snap.prompt.title;
        this.promptSubEl.textContent = snap.prompt.subtitle ?? '';
      } else {
        this.promptBtn.hidden = true;
      }
    }

    if (snap.activeQuest !== undefined) {
      const q = snap.activeQuest;
      const questKey = q ? `${q.stepNumber}:${q.progress}:${q.target}` : 'none';
      if (questKey !== this.lastQuestKey) {
        this.lastQuestKey = questKey;
        if (q) {
          const strong = document.createElement('strong');
          strong.append(document.createTextNode(`#${q.stepNumber}. ${q.textBefore} `));
          const hi = document.createElement('span');
          hi.className = 'sim-highlight';
          hi.textContent = q.highlight;
          strong.append(hi);
          if (q.textAfter) {
            strong.append(document.createTextNode(` ${q.textAfter}`));
          }
          this.questTextEl.replaceChildren(strong);

          const pct = q.target > 0 ? Math.max(0, Math.min(100, (q.progress / q.target) * 100)) : 0;
          this.questFillEl.style.width = `${pct.toFixed(0)}%`;
          this.questCountEl.textContent = `${q.progress.toLocaleString()} / ${q.target.toLocaleString()}`;
          this.questRewardEl.textContent = `+$${q.rewardCash.toLocaleString()} · +${q.rewardXp} XP`;
          this.questMetaEl.hidden = false;
          this.questBannerEl.hidden = false;

          const advancedStep = this.lastQuestStep > 0 && q.stepNumber > this.lastQuestStep;
          const gainedProgress =
            this.lastQuestStep === q.stepNumber &&
            this.lastQuestProgress >= 0 &&
            q.progress > this.lastQuestProgress;
          if (advancedStep || gainedProgress) {
            this.triggerPop(this.questBannerEl);
          }
          this.lastQuestStep = q.stepNumber;
          this.lastQuestProgress = q.progress;
        } else {
          this.questBannerEl.hidden = true;
          this.questTextEl.replaceChildren();
          this.lastQuestStep = -1;
          this.lastQuestProgress = -1;
        }
      }
    }

    const visibleOrders = snap.orders.slice(0, 4);
    const ticketsKey = visibleOrders
      .map((o) => `${o.id}:${Math.round(o.patienceRatio * 10)}`)
      .join('|');
    if (ticketsKey !== this.lastTicketsKey) {
      this.lastTicketsKey = ticketsKey;
      this.ticketsEl.hidden = visibleOrders.length === 0;
      this.ticketsEl.innerHTML = visibleOrders
        .map((o) => {
          const pct = Math.max(0, Math.min(100, o.patienceRatio * 100));
          const tone = pct < 30 ? ' tone-low' : pct < 60 ? ' tone-mid' : '';
          const fresh = o.isNew ? ' is-new' : '';
          return `
            <div class="order-card${tone}${fresh}">
              <span class="order-seat">#${escapeHtml(o.seatLabel)}</span>
              <span class="order-icon">${SVG_ICONS[o.itemKind]}</span>
              <div class="order-body">
                <div class="order-title">${escapeHtml(o.itemName)}</div>
                <div class="order-patience"><span style="width:${pct.toFixed(0)}%"></span></div>
              </div>
            </div>
          `;
        })
        .join('');
    }

    if (snap.toast && snap.toast.text) {
      const toastKey =
        snap.toast.id !== undefined
          ? `id:${snap.toast.id}:${snap.toast.tone ?? 'info'}`
          : `${snap.toast.tone ?? 'info'}:${snap.toast.text}`;
      if (toastKey !== this.lastToastKey) {
        this.lastToastKey = toastKey;
        this.toastEl.hidden = false;
        this.toastEl.dataset.tone = snap.toast.tone ?? 'info';
        this.toastTextEl.textContent = snap.toast.text;
        this.triggerPop(this.toastEl);
      }
    } else if (this.lastToastKey !== '') {
      this.toastEl.hidden = true;
      this.lastToastKey = '';
    }
  }

  setProfile(profile: GamerProfile, sync: CloudSyncState): void {
    const preset = getAvatarPreset(profile.avatarId);
    this.profileAvatarEl.textContent = preset.emoji;
    this.profileAvatarEl.style.backgroundColor = preset.color;
    this.profileAvatarEl.style.background = `linear-gradient(180deg, ${preset.color}, color-mix(in srgb, ${preset.color} 62%, #170c07))`;
    this.profileNameEl.textContent = profile.displayName;
    const statusLabel =
      sync.status === 'synced'
        ? 'Synced'
        : sync.status === 'syncing'
          ? 'Syncing…'
          : sync.status === 'offline'
            ? 'Offline'
            : sync.status === 'conflict'
              ? 'Conflict'
              : sync.status === 'error'
                ? 'Sync error'
                : 'Local';
    this.profileStatusTextEl.textContent = statusLabel;
    this.profileDotEl.dataset.status = sync.status;
    this.profileActionEl.textContent = profile.provider === 'google' ? 'Account' : 'Sign in';
    this.profileChipBtn.dataset.provider = profile.provider;
    this.profileChipBtn.dataset.status = sync.status;
    this.profileChipBtn.title = `${profile.displayName} · ${sync.message}`;
  }

  destroy(): void {
    this.root.remove();
  }
}