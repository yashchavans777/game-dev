import { soundManager } from '../game/audio.ts';
import {
  CAFE_STAFF_CATALOG,
  INVENTORY_CATALOG,
  OFFICE_DESK_SPOTS,
  OFFICE_WORKER_CATALOG,
} from '../game/constants.ts';
import type {
  BusinessInsight,
  CafeStaffRole,
  InventoryKey,
  OfficePcTabData,
  OfficeWorkerTier,
  OwnerUpgradeId,
  OwnerUpgradeInfo,
} from '../game/types.ts';

type TabKey = 'inventory' | 'upgrades' | 'cafeStaff' | 'officeStaff' | 'overview';

export interface OfficePcModalCallbacks {
  onClose: () => void;
  onBuyInventory: (key: InventoryKey) => void;
  onUpgradeTray: () => void;
  onHireCafeStaff: (role: CafeStaffRole) => void;
  onToggleCafeStaff: (role: CafeStaffRole) => void;
  onUnlockDesk: () => void;
  onHireOfficeWorker: (tier: OfficeWorkerTier) => void;
  onDismissOfficeWorker: (workerId: string) => void;
  /** Step 17: rewarded free emergency restock box when low stock is detected. */
  onClaimEmergencyRestock?: () => void;
  /** Step 18A: Owner Skills upgrades (speed / work). */
  onBuyOwnerUpgrade?: (id: OwnerUpgradeId) => void;
}

const INVENTORY_KEYS: readonly InventoryKey[] = [
  'cups',
  'coffeePowder',
  'milk',
  'sugar',
  'rawFries',
  'rawPatties',
  'buns',
  'coffeeMachines',
];

const OFFICE_TIERS: readonly OfficeWorkerTier[] = ['analyst', 'strategist', 'operations', 'vp'];

const PC_ICONS = {
  monitor: `<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><rect x="2.5" y="4" width="19" height="12.5" rx="2.5" fill="#7DD3FC" stroke="#0B1324" stroke-width="2.2"/><path d="M8.5 20.5h7M12 16.5v4" stroke="#FFFDF7" stroke-width="2.2" stroke-linecap="round"/><path d="M6.5 8.5h5M6.5 12h8" stroke="#0B1324" stroke-width="1.8" stroke-linecap="round"/></svg>`,
  cash: `<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><rect x="2.5" y="6" width="19" height="12" rx="3" fill="#DCFCE7" stroke="#0B1324" stroke-width="2.1"/><circle cx="12" cy="12" r="3.4" fill="#4ADE80" stroke="#0B1324" stroke-width="1.8"/></svg>`,
  advisor: `<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9L12 3z" fill="#FEF08A" stroke="#0B1324" stroke-width="2" stroke-linejoin="round"/><circle cx="18.5" cy="18.5" r="2.2" fill="#C4B5FD" stroke="#0B1324" stroke-width="1.6"/></svg>`,
  supplies: `<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M4 8l8-4 8 4v8l-8 4-8-4V8z" fill="#86EFAC" stroke="#0B1324" stroke-width="2" stroke-linejoin="round"/><path d="M4 8l8 4 8-4M12 12v8" stroke="#0B1324" stroke-width="1.9" stroke-linejoin="round"/></svg>`,
  staff: `<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><circle cx="12" cy="8" r="4" fill="#FDE68A" stroke="#0B1324" stroke-width="2"/><path d="M5 19.5c0-3.4 3.1-5.8 7-5.8s7 2.4 7 5.8" fill="#7DD3FC" stroke="#0B1324" stroke-width="2" stroke-linecap="round"/></svg>`,
  office: `<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><rect x="3" y="8" width="18" height="12" rx="2.5" fill="#FDE047" stroke="#0B1324" stroke-width="2"/><path d="M8.5 8V6a2 2 0 012-2h3a2 2 0 012 2v2M3 13h18" stroke="#0B1324" stroke-width="2"/></svg>`,
  desk: `<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><rect x="3" y="9" width="18" height="4" rx="1.2" fill="#F59E0B" stroke="#0B1324" stroke-width="2"/><path d="M5.5 13v7M18.5 13v7M14 5h4v4h-4z" fill="#BAE6FD" stroke="#0B1324" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  tray: `<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><rect x="2.5" y="8" width="19" height="9" rx="3" fill="#CBD5E1" stroke="#0B1324" stroke-width="2.2"/><path d="M5 11.5h14" stroke="#F8FAFC" stroke-width="1.8" stroke-linecap="round"/><path d="M6.5 17v2M17.5 17v2" stroke="#0B1324" stroke-width="2" stroke-linecap="round"/><circle cx="8.5" cy="5.8" r="1.5" fill="#FACC15" stroke="#0B1324" stroke-width="1.2"/><path d="M12 6.2l.5-1.8M15.5 5.8l-.3-1.5" stroke="#FACC15" stroke-width="1.6" stroke-linecap="round"/></svg>`,
  speed: `<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M13 2L4.5 13.5H11L9.5 22 19 10h-6.5L13 2z" fill="#FDE047" stroke="#0B1324" stroke-width="2" stroke-linejoin="round"/></svg>`,
  work: `<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><circle cx="12" cy="12" r="8.5" fill="#A7F3D0" stroke="#0B1324" stroke-width="2"/><path d="M12 7v5l3.5 2" stroke="#0B1324" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  chart: `<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><rect x="3.5" y="12" width="4" height="8" rx="1" fill="#A78BFA" stroke="#0B1324" stroke-width="1.8"/><rect x="10" y="8" width="4" height="12" rx="1" fill="#38BDF8" stroke="#0B1324" stroke-width="1.8"/><rect x="16.5" y="4" width="4" height="16" rx="1" fill="#4ADE80" stroke="#0B1324" stroke-width="1.8"/></svg>`,
} as const;

const INVENTORY_ICONS: Record<InventoryKey, string> = {
  cups: `<svg viewBox="0 0 36 36" fill="none" aria-hidden="true"><path d="M10 11h16l-2 19H12L10 11z" fill="#FFFDF7" stroke="#0B1324" stroke-width="2.4" stroke-linejoin="round"/><rect x="8.5" y="7" width="19" height="4.5" rx="2" fill="#F59E0B" stroke="#0B1324" stroke-width="2.2"/><path d="M11.3 17h13.4l-.8 7H12.1l-.8-7z" fill="#92400E" stroke="#0B1324" stroke-width="1.8"/></svg>`,
  coffeePowder: `<svg viewBox="0 0 36 36" fill="none" aria-hidden="true"><rect x="8" y="6" width="20" height="24" rx="5" fill="#92400E" stroke="#0B1324" stroke-width="2.4"/><rect x="11" y="13" width="14" height="9" rx="2.5" fill="#FEF3C7" stroke="#0B1324" stroke-width="1.8"/><ellipse cx="18" cy="17.5" rx="3.4" ry="2.2" fill="#451A03"/><path d="M14.5 17.5c2-1 5 1 7 0" stroke="#FEF3C7" stroke-width="1.2"/></svg>`,
  milk: `<svg viewBox="0 0 36 36" fill="none" aria-hidden="true"><path d="M12 6h12l2 6v17a2 2 0 01-2 2H12a2 2 0 01-2-2V12l2-6z" fill="#F0F9FF" stroke="#0B1324" stroke-width="2.4" stroke-linejoin="round"/><path d="M10 13h16v8H10z" fill="#38BDF8" stroke="#0B1324" stroke-width="1.8"/><path d="M14 6l-1 6M22 6l1 6" stroke="#0B1324" stroke-width="1.8"/></svg>`,
  sugar: `<svg viewBox="0 0 36 36" fill="none" aria-hidden="true"><rect x="7" y="12" width="13" height="13" rx="3" fill="#FFFDF7" stroke="#0B1324" stroke-width="2.2"/><rect x="16" y="16" width="13" height="13" rx="3" fill="#FEF08A" stroke="#0B1324" stroke-width="2.2"/><path d="M15 7l1.2 2.5L19 10l-2 1.8.5 2.7-2.5-1.3-2.5 1.3.5-2.7L11 10l2.8-.5L15 7z" fill="#F59E0B" stroke="#0B1324" stroke-width="1.4"/></svg>`,
  rawFries: `<svg viewBox="0 0 36 36" fill="none" aria-hidden="true"><path d="M11 17l-1.2-9M15.5 17V6M20.5 17V7M25 17l1.2-8.5" stroke="#FACC15" stroke-width="4" stroke-linecap="round"/><path d="M11 17l-1.2-9M15.5 17V6M20.5 17V7M25 17l1.2-8.5" stroke="#0B1324" stroke-width="1.2" stroke-linecap="round"/><path d="M8 16h20l-2.6 14H10.6L8 16z" fill="#EF4444" stroke="#0B1324" stroke-width="2.4" stroke-linejoin="round"/></svg>`,
  rawPatties: `<svg viewBox="0 0 36 36" fill="none" aria-hidden="true"><ellipse cx="18" cy="22" rx="11.5" ry="6" fill="#9A3412" stroke="#0B1324" stroke-width="2.4"/><ellipse cx="18" cy="18" rx="11.5" ry="5.5" fill="#F472B6" stroke="#0B1324" stroke-width="2.2"/><circle cx="14" cy="17.5" r="1.1" fill="#FFF1F2"/><circle cx="20" cy="19" r="1.2" fill="#FFF1F2"/><circle cx="22.5" cy="16.5" r="1" fill="#FFF1F2"/></svg>`,
  buns: `<svg viewBox="0 0 36 36" fill="none" aria-hidden="true"><path d="M6.5 21a11.5 10 0 0123 0H6.5z" fill="#F59E0B" stroke="#0B1324" stroke-width="2.4" stroke-linejoin="round"/><rect x="6.5" y="21.5" width="23" height="5" rx="2.5" fill="#FDE68A" stroke="#0B1324" stroke-width="2.2"/><ellipse cx="13.5" cy="15" rx="1.4" ry="0.9" fill="#FFFDF7"/><ellipse cx="18.5" cy="13.5" rx="1.4" ry="0.9" fill="#FFFDF7"/><ellipse cx="23" cy="16" rx="1.4" ry="0.9" fill="#FFFDF7"/></svg>`,
  coffeeMachines: `<svg viewBox="0 0 36 36" fill="none" aria-hidden="true"><rect x="6" y="7" width="24" height="10" rx="2.5" fill="#64748B" stroke="#0B1324" stroke-width="2.4"/><rect x="9" y="17" width="18" height="10" fill="#CBD5E1" stroke="#0B1324" stroke-width="2"/><rect x="5" y="26" width="26" height="5" rx="2" fill="#334155" stroke="#0B1324" stroke-width="2.2"/><circle cx="23.5" cy="12" r="2.2" fill="#4ADE80" stroke="#0B1324" stroke-width="1.5"/><path d="M13 17v4M18 17v4" stroke="#0B1324" stroke-width="2.2" stroke-linecap="round"/><rect x="12" y="22" width="10" height="4" rx="1.2" fill="#FFFDF7" stroke="#0B1324" stroke-width="1.6"/></svg>`,
};

const CAFE_STAFF_ICONS: Record<CafeStaffRole, string> = {
  orderManager: `<svg viewBox="0 0 36 36" fill="none" aria-hidden="true"><rect x="7" y="23" width="22" height="10" rx="5" fill="#0F766E" stroke="#0B1324" stroke-width="2.2"/><circle cx="18" cy="13.5" r="6" fill="#FDE68A" stroke="#0B1324" stroke-width="2.2"/><rect x="20" y="18" width="9" height="11" rx="2" fill="#FFFDF7" stroke="#0B1324" stroke-width="1.8"/><path d="M22.5 21.5h4M22.5 24.5h3" stroke="#0F766E" stroke-width="1.6" stroke-linecap="round"/></svg>`,
  cook: `<svg viewBox="0 0 36 36" fill="none" aria-hidden="true"><rect x="7" y="23" width="22" height="10" rx="5" fill="#D97706" stroke="#0B1324" stroke-width="2.2"/><circle cx="18" cy="16" r="5.5" fill="#FDE68A" stroke="#0B1324" stroke-width="2.2"/><path d="M11 11.5c0-2.6 2.1-4 4-4 .8-1.6 1.9-2.2 3-2.2s2.2.6 3 2.2c1.9 0 4 1.4 4 4 0 1-.5 1.8-1.4 2.2H12.4c-.9-.4-1.4-1.2-1.4-2.2z" fill="#FFFDF7" stroke="#0B1324" stroke-width="2"/></svg>`,
  waiter: `<svg viewBox="0 0 36 36" fill="none" aria-hidden="true"><rect x="7" y="23" width="22" height="10" rx="5" fill="#2563EB" stroke="#0B1324" stroke-width="2.2"/><circle cx="18" cy="13.5" r="6" fill="#FDE68A" stroke="#0B1324" stroke-width="2.2"/><path d="M14 23l4 3 4-3" fill="#FFFDF7" stroke="#0B1324" stroke-width="1.6"/><path d="M20 21h10" stroke="#0B1324" stroke-width="2.4" stroke-linecap="round"/><path d="M22 21a3.2 3.2 0 016.4 0" fill="#E2E8F0" stroke="#0B1324" stroke-width="1.6"/></svg>`,
  cleaner: `<svg viewBox="0 0 36 36" fill="none" aria-hidden="true"><rect x="7" y="23" width="22" height="10" rx="5" fill="#059669" stroke="#0B1324" stroke-width="2.2"/><circle cx="18" cy="13.5" r="6" fill="#FDE68A" stroke="#0B1324" stroke-width="2.2"/><path d="M27 7l-3 19" stroke="#78350F" stroke-width="2.6" stroke-linecap="round"/><path d="M20.5 26h7.5l1.5 5h-10.5l1.5-5z" fill="#38BDF8" stroke="#0B1324" stroke-width="1.8" stroke-linejoin="round"/></svg>`,
};

function makeOfficeWorkerIcon(suitHex: number, accentHex: number): string {
  const suit = `#${suitHex.toString(16).padStart(6, '0')}`;
  const accent = `#${accentHex.toString(16).padStart(6, '0')}`;
  return `<svg viewBox="0 0 36 36" fill="none" aria-hidden="true">
    <rect x="6" y="22.5" width="24" height="10.5" rx="5.2" fill="${suit}" stroke="#0B1324" stroke-width="2.2"/>
    <path d="M14 23l4 7 4-7" fill="#FFFDF7" stroke="#0B1324" stroke-width="1.6" stroke-linejoin="round"/>
    <path d="M18 24l1.8 4.8L18 31l-1.8-2.2L18 24z" fill="${accent}" stroke="#0B1324" stroke-width="1.3"/>
    <circle cx="18" cy="13.5" r="6.2" fill="#F6C8A0" stroke="#0B1324" stroke-width="2.2"/>
    <path d="M12 12c1.2-3.8 10.8-3.8 12 0" fill="#1E293B" stroke="#0B1324" stroke-width="1.8" stroke-linejoin="round"/>
  </svg>`;
}

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

export class OfficePcModal {
  private readonly backdrop: HTMLElement;
  private readonly bodyEl: HTMLElement;
  private readonly cashEl: HTMLElement;
  private readonly advisorBadgeEl: HTMLButtonElement;
  private readonly advisorBadgeTextEl: HTMLElement;
  private readonly insightBannerEl: HTMLElement;
  private readonly insightHeadEl: HTMLElement;
  private readonly insightTipEl: HTMLElement;
  private readonly tabButtons = new Map<TabKey, HTMLButtonElement>();
  private activeTab: TabKey = 'inventory';
  private lastData: OfficePcTabData | null = null;
  private lastInsight: BusinessInsight | null = null;
  private lastBodyKey = '';
  private rewardPending = false;
  private readonly callbacks: OfficePcModalCallbacks;

  constructor(parent: HTMLElement, callbacks: OfficePcModalCallbacks) {
    this.callbacks = callbacks;

    this.backdrop = document.createElement('div');
    this.backdrop.className = 'pc-backdrop';
    this.backdrop.hidden = true;

    this.backdrop.innerHTML = `
      <section class="pc-window" role="dialog" aria-modal="true" aria-label="Office PC Management Console">
        <div class="pc-screen">
          <header class="pc-header">
            <div class="pc-header-left">
              <div class="pc-brand">
                <span class="pc-monitor-ico">${PC_ICONS.monitor}</span>
                <div class="pc-title-copy">
                  <strong>OFFICE PC</strong>
                  <small>Floor 2 HQ · Café OS</small>
                </div>
              </div>
              <div class="pc-cash-pill" aria-label="Current cash balance">
                <span class="pc-cash-ico">${PC_ICONS.cash}</span>
                <span data-role="pc-cash">$0</span>
              </div>
            </div>

            <div class="pc-header-right">
              <button type="button" class="pc-advisor-badge" data-role="advisor-badge" title="View Advisor & Overview">
                <span class="pc-badge-ico">${PC_ICONS.advisor}</span>
                <span data-role="advisor-badge-text">Advisor Ready</span>
              </button>
              <button type="button" class="pc-close" data-role="close-btn" aria-label="Close Office PC">
                <span aria-hidden="true">X</span>
                <small>ESC</small>
              </button>
            </div>
          </header>

          <div class="pc-insight" data-role="insight-banner" hidden>
            <span class="pc-insight-ico">${PC_ICONS.advisor}</span>
            <div class="pc-insight-copy">
              <strong data-role="insight-head">Business Advisor</strong>
              <span data-role="insight-tip"></span>
            </div>
          </div>

          <nav class="pc-tabs" aria-label="Office PC sections">
            <button type="button" class="pc-tab tab-supplies is-active" data-tab="inventory">
              <span class="tab-ico">${PC_ICONS.supplies}</span>
              <span>Supplies</span>
            </button>
            <button type="button" class="pc-tab tab-upgrades" data-tab="upgrades">
              <span class="tab-ico">${PC_ICONS.tray}</span>
              <span>Upgrades</span>
            </button>
            <button type="button" class="pc-tab tab-staff" data-tab="cafeStaff">
              <span class="tab-ico">${PC_ICONS.staff}</span>
              <span>Café Staff</span>
            </button>
            <button type="button" class="pc-tab tab-office" data-tab="officeStaff">
              <span class="tab-ico">${PC_ICONS.office}</span>
              <span>Upstairs Office</span>
            </button>
            <button type="button" class="pc-tab tab-overview" data-tab="overview">
              <span class="tab-ico">${PC_ICONS.chart}</span>
              <span>Advisor / Overview</span>
            </button>
          </nav>

          <div class="pc-body" data-role="pc-body"></div>
        </div>

        <div class="pc-monitor-chin" aria-hidden="true">
          <span class="pc-chin-bar"></span>
          <span class="pc-power-led"></span>
        </div>
      </section>
    `;

    parent.appendChild(this.backdrop);

    this.bodyEl = this.req('[data-role="pc-body"]');
    this.cashEl = this.req('[data-role="pc-cash"]');
    this.advisorBadgeEl = this.reqBtn('[data-role="advisor-badge"]');
    this.advisorBadgeTextEl = this.req('[data-role="advisor-badge-text"]');
    this.insightBannerEl = this.req('[data-role="insight-banner"]');
    this.insightHeadEl = this.req('[data-role="insight-head"]');
    this.insightTipEl = this.req('[data-role="insight-tip"]');

    this.req('[data-role="close-btn"]').addEventListener('click', () => {
      soundManager.playClick();
      callbacks.onClose();
    });
    this.backdrop.addEventListener('click', (e) => {
      if (e.target === this.backdrop) {
        soundManager.playClick();
        callbacks.onClose();
      }
    });

    this.advisorBadgeEl.addEventListener('click', () => {
      this.selectTab('overview');
    });

    const tabs: TabKey[] = ['inventory', 'upgrades', 'cafeStaff', 'officeStaff', 'overview'];
    for (const tab of tabs) {
      const btn = this.backdrop.querySelector<HTMLButtonElement>(`[data-tab="${tab}"]`);
      if (!btn) continue;
      this.tabButtons.set(tab, btn);
      btn.addEventListener('click', () => this.selectTab(tab));
    }

    this.bodyEl.addEventListener('click', this.handleBodyClick);
  }

  private req(selector: string): HTMLElement {
    const el = this.backdrop.querySelector<HTMLElement>(selector);
    if (!el) throw new Error(`Missing OfficePC element: ${selector}`);
    return el;
  }

  private reqBtn(selector: string): HTMLButtonElement {
    const el = this.backdrop.querySelector<HTMLButtonElement>(selector);
    if (!el) throw new Error(`Missing OfficePC button: ${selector}`);
    return el;
  }

  private selectTab(tab: TabKey): void {
    if (this.activeTab === tab && this.lastBodyKey !== '') return;
    soundManager.playClick();
    this.activeTab = tab;
    this.lastBodyKey = '';
    this.syncTabButtons();
    if (this.lastData) {
      this.lastBodyKey = this.computeBodyKey(this.lastData);
      this.renderBody(this.lastData);
    }
  }

  public isOpen(): boolean {
    return !this.backdrop.hidden;
  }

  public open(data: OfficePcTabData): void {
    this.backdrop.hidden = false;
    this.lastBodyKey = '';
    this.syncTabButtons();
    this.update(data);
  }

  public close(): void {
    this.backdrop.hidden = true;
    this.lastBodyKey = '';
  }

  public setRewardPending(pending: boolean): void {
    if (this.rewardPending === pending) return;
    this.rewardPending = pending;
    this.lastBodyKey = '';
    if (!this.backdrop.hidden && this.lastData) {
      this.lastBodyKey = this.computeBodyKey(this.lastData);
      this.renderBody(this.lastData);
    }
  }

  public setInsight(insight: BusinessInsight): void {
    this.lastInsight = insight;
    this.insightHeadEl.textContent = insight.headline;
    this.insightTipEl.textContent = insight.tip;
    this.insightBannerEl.hidden = false;
    this.advisorBadgeTextEl.textContent = insight.headline;
    this.advisorBadgeEl.classList.add('has-tip');

    if (!this.backdrop.hidden && this.activeTab === 'overview' && this.lastData) {
      this.lastBodyKey = this.computeBodyKey(this.lastData);
      this.renderBody(this.lastData);
    }
  }

  private computeBodyKey(data: OfficePcTabData): string {
    if (this.activeTab === 'inventory') {
      const emergencyKey = data.emergencyRestockKey ?? 'none';
      const emergencyCooldown = Math.ceil(data.emergencyRestockCooldownRemainingSec ?? 0);
      const lowStock = (data.lowStockKeys ?? []).join(',');
      const pending = this.rewardPending ? 1 : 0;
      const deliveryCap = data.deliveryCapacityLeft ?? 0;
      return `inv:${INVENTORY_KEYS.map(
        (k) =>
          `${data.inventory[k]}:${data.inboundInventory?.[k] ?? 0}:${data.cash >= INVENTORY_CATALOG[k].cost ? 1 : 0}`,
      ).join('|')}|em:${emergencyKey}:${emergencyCooldown}:${lowStock}:${pending}:${deliveryCap}`;
    }
    if (this.activeTab === 'upgrades') {
      const t = data.trayUpgrade;
      const ownerKey = (u: OwnerUpgradeInfo) =>
        `${u.id}:${u.level}:${u.nextCost ?? 'max'}:${u.isMaxed ? 1 : 0}:${u.canAfford ? 1 : 0}`;
      return [
        `tray:${data.trayLevel}:${data.maxCarryCapacity}:${data.carriedItems.length}`,
        t.level,
        t.capacity,
        t.nextLevel ?? 'max',
        t.nextCapacity ?? 'max',
        t.nextCost ?? 'max',
        t.isMaxed ? 1 : 0,
        data.cash >= (t.nextCost ?? Number.MAX_SAFE_INTEGER) ? 1 : 0,
        `owner:${data.ownerSpeedLevel}:${data.ownerWorkLevel}`,
        ownerKey(data.ownerSpeedUpgrade),
        ownerKey(data.ownerWorkUpgrade),
      ].join('|');
    }
    if (this.activeTab === 'cafeStaff') {
      return `cafe:${data.cafeStaff.map((s) => `${s.id}:${s.hired ? 1 : 0}:${s.active ? 1 : 0}:${data.cash >= s.hireCost ? 1 : 0}`).join('|')}`;
    }
    if (this.activeTab === 'officeStaff') {
      const nextSpot = OFFICE_DESK_SPOTS[data.unlockedDesks];
      return [
        `off:${data.unlockedDesks}`,
        nextSpot ? (data.cash >= nextSpot.unlockCost ? 'u1' : 'u0') : 'uM',
        data.officeWorkers.map((w) => `${w.id}@${w.deskIndex}`).join(','),
        OFFICE_TIERS.map((t) => (data.cash >= OFFICE_WORKER_CATALOG[t].hireCost ? 1 : 0)).join(''),
      ].join('|');
    }
    const activeCafeStaff = data.cafeStaff.filter((s) => s.hired && s.active).length;
    const hiredCafeStaff = data.cafeStaff.filter((s) => s.hired).length;
    return [
      `ov:${data.cash}`,
      data.popularity,
      data.profitMultiplier.toFixed(2),
      activeCafeStaff,
      hiredCafeStaff,
      data.officeWorkers.length,
      data.unlockedDesks,
      data.totalRevenue,
      data.totalServed,
      data.cleanliness,
      data.bestStreak,
      this.lastInsight?.headline ?? '',
      this.lastInsight?.tip ?? '',
    ].join('|');
  }

  public update(data: OfficePcTabData): void {
    this.lastData = data;
    this.cashEl.textContent = `$${data.cash.toLocaleString()}`;
    if (!this.backdrop.hidden) {
      const nextKey = this.computeBodyKey(data);
      if (nextKey !== this.lastBodyKey) {
        this.lastBodyKey = nextKey;
        this.renderBody(data);
      }
    }
  }

  private syncTabButtons(): void {
    for (const [key, btn] of this.tabButtons.entries()) {
      const active = key === this.activeTab;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
    }
  }

  private readonly handleBodyClick = (e: Event): void => {
    const target = e.target;
    if (!(target instanceof HTMLElement)) return;
    const btn = target.closest<HTMLButtonElement>('button[data-action]');
    if (!btn || btn.disabled) return;

    const action = btn.dataset.action;
    const id = btn.dataset.id ?? '';
    if (action === 'buy') {
      this.callbacks.onBuyInventory(id as InventoryKey);
    } else if (action === 'emergency-restock') {
      this.callbacks.onClaimEmergencyRestock?.();
    } else if (action === 'upgrade-tray') {
      this.callbacks.onUpgradeTray();
    } else if (action === 'upgrade-owner') {
      this.callbacks.onBuyOwnerUpgrade?.(id as OwnerUpgradeId);
    } else if (action === 'hire-cafe') {
      this.callbacks.onHireCafeStaff(id as CafeStaffRole);
    } else if (action === 'toggle-cafe') {
      this.callbacks.onToggleCafeStaff(id as CafeStaffRole);
    } else if (action === 'unlock-desk') {
      this.callbacks.onUnlockDesk();
    } else if (action === 'hire-office') {
      this.callbacks.onHireOfficeWorker(id as OfficeWorkerTier);
    } else if (action === 'dismiss-office') {
      this.callbacks.onDismissOfficeWorker(id);
    }
  };

  private renderBody(data: OfficePcTabData): void {
    if (this.activeTab === 'inventory') {
      const lowStockKeys = data.lowStockKeys ?? [];
      const emergencyKey = data.emergencyRestockKey ?? null;
      const capacityLeft = Math.max(0, data.deliveryCapacityLeft ?? 0);
      const cooldownSec = Math.ceil(Math.max(0, data.emergencyRestockCooldownRemainingSec ?? 0));
      const showEmergency = lowStockKeys.length > 0;
      const emergencyEligible =
        showEmergency && emergencyKey !== null && capacityLeft > 0 && cooldownSec <= 0 && !this.rewardPending;
      const emergencyLabel = this.rewardPending
        ? 'Loading Ad…'
        : capacityLeft <= 0
          ? 'Delivery Spot Full'
          : cooldownSec > 0
            ? `Next Box ${Math.floor(cooldownSec / 60)}:${String(cooldownSec % 60).padStart(2, '0')}`
            : 'Watch Ad · Free Box';
      const emergencyDef = emergencyKey ? INVENTORY_CATALOG[emergencyKey] : null;
      const emergencyCopy =
        capacityLeft <= 0 && emergencyDef
          ? `Delivery Spot is full — unpack a box to make room for a free ${emergencyDef.label} ×${emergencyDef.packSize} pack.`
          : emergencyDef
            ? `Free ${emergencyDef.label} ×${emergencyDef.packSize} box delivered to the Delivery Spot.`
            : 'Restock soon — check Supplies below.';
      const emergencyBanner = showEmergency
        ? `
          <div class="pc-emergency-banner ${emergencyEligible ? 'is-ready' : 'is-blocked'}" data-role="emergency-restock-banner">
            <span class="pc-emergency-ico" aria-hidden="true">⚡</span>
            <div class="pc-emergency-copy">
              <span class="pc-emergency-kicker">Low Stock Alert · Sponsored Reward</span>
              <strong>Free Emergency Restock Box</strong>
              <small>${escapeHtml(emergencyCopy)}</small>
            </div>
            <button
              type="button"
              class="pc-action-btn pc-emergency-btn"
              data-action="emergency-restock"
              ${emergencyEligible ? '' : 'disabled'}
            >
              ${escapeHtml(emergencyLabel)}
            </button>
          </div>
        `
        : '';
      this.bodyEl.innerHTML = `
        ${emergencyBanner}
        <div class="pc-grid is-supplies">
          ${INVENTORY_KEYS.map((key) => {
            const def = INVENTORY_CATALOG[key];
            const count = data.inventory[key];
            const pct = Math.min(100, Math.round((count / def.maxCount) * 100));
            const isMax = count >= def.maxCount;
            const isLow = def.lowThreshold > 0 && count <= def.lowThreshold;
            const canAfford = data.cash >= def.cost;
            const inbound = data.inboundInventory?.[key] ?? 0;
            const btnLabel = isMax
              ? key === 'coffeeMachines'
                ? 'Max Installed'
                : 'Max Stock'
              : canAfford
                ? `Buy +${def.packSize} · $${def.cost.toLocaleString()}`
                : `Need $${def.cost.toLocaleString()}`;
            return `
              <article class="pc-card ${isLow ? 'is-low' : ''}">
                <div class="pc-card-head">
                  <span class="pc-item-ico">${INVENTORY_ICONS[key]}</span>
                  <div class="pc-card-titles">
                    <strong>${escapeHtml(def.label)}</strong>
                    <div class="pc-badge-row">
                      <span class="stock-pill">${count}/${def.maxCount} ${escapeHtml(def.unit)}</span>
                      ${inbound > 0 ? `<span class="stock-pill pill-inbound" title="Waiting outside at the Delivery Spot">Inbound: +${inbound}</span>` : ''}
                      ${isLow ? '<span class="stock-pill pill-low">Low Stock</span>' : ''}
                    </div>
                  </div>
                </div>
                <p class="pc-desc">${escapeHtml(def.description)}</p>
                <div class="pc-bar ${isLow ? 'is-low' : ''}"><span style="width:${pct}%"></span></div>
                <div class="pc-card-footer">
                  <span class="pc-price-tag">$${def.cost.toLocaleString()}</span>
                  <button
                    type="button"
                    class="pc-action-btn ${!isMax && canAfford ? 'is-ok' : ''}"
                    data-action="buy"
                    data-id="${key}"
                    ${isMax || !canAfford ? 'disabled' : ''}
                  >
                    ${btnLabel}
                  </button>
                </div>
              </article>
            `;
          }).join('')}
        </div>
      `;
      return;
    }

    if (this.activeTab === 'upgrades') {
      const t = data.trayUpgrade;
      const pct = t.maxLevel > 0 ? Math.round((t.level / t.maxLevel) * 100) : 0;
      const capacityPct = Math.min(100, Math.round((t.capacity / 4) * 100));
      const capacityPreview =
        t.nextLevel !== null && t.nextCapacity !== null
          ? `Carry ${t.capacity} \u2192 ${t.nextCapacity}`
          : `Carry up to ${t.capacity} items`;
      const btnClass = t.isMaxed ? 'is-gold' : t.canAfford ? 'is-ok' : '';
      const btnLabel = t.isMaxed
        ? 'MAXED'
        : t.canAfford
          ? `Upgrade \u00b7 $${(t.nextCost ?? 0).toLocaleString()}`
          : `Need $${(t.nextCost ?? 0).toLocaleString()}`;
      const disabled = t.isMaxed || !t.canAfford;
      const ownerCard = (u: OwnerUpgradeInfo, icon: string) => {
        const levelPct = Math.round((u.level / u.maxLevel) * 100);
        const oBtnClass = u.isMaxed ? 'is-gold' : u.canAfford ? 'is-ok' : '';
        const oBtnLabel = u.isMaxed
          ? 'MAXED'
          : u.canAfford
            ? `Upgrade · $${(u.nextCost ?? 0).toLocaleString()}`
            : `Need $${(u.nextCost ?? 0).toLocaleString()}`;
        const oDisabled = u.isMaxed || !u.canAfford;
        return `
          <article class="pc-card is-upgrade-card owner-upgrade-card ${u.isMaxed ? 'is-maxed' : ''}" data-owner-upgrade="${u.id}">
            <div class="pc-card-head">
              <span class="pc-item-ico is-owner-skill">${icon}</span>
              <div class="pc-card-titles">
                <strong>${escapeHtml(u.label)}</strong>
                <div class="pc-badge-row">
                  <span class="stock-pill pill-owner-level">Lv. ${u.level} / ${u.maxLevel}</span>
                  <span class="stock-pill pill-buff">+${u.bonusPct}% ${u.id === 'speed' ? 'Move Speed' : 'Work Speed'}</span>
                </div>
              </div>
            </div>
            <p class="pc-desc">${escapeHtml(u.description)}${u.isMaxed ? ' Maximum level reached!' : u.nextLevel !== null ? ` Next: Lv. ${u.nextLevel} (+${u.nextBonusPct ?? 0}%).` : ''}</p>
            <div class="pc-bar is-owner-progress"><span style="width:${levelPct}%"></span></div>
            <div class="pc-card-footer">
              <span class="pc-price-tag">${u.isMaxed ? 'Max Level' : u.nextCost !== null ? `$${u.nextCost.toLocaleString()}` : ''}</span>
              <button
                type="button"
                class="pc-action-btn pc-tray-upgrade-btn ${oBtnClass}"
                data-action="upgrade-owner"
                data-id="${u.id}"
                ${oDisabled ? 'disabled' : ''}
              >
                ${oBtnLabel}
              </button>
            </div>
          </article>
        `;
      };
      this.bodyEl.innerHTML = `
        <div class="pc-grid is-upgrade">
          <article class="pc-card is-upgrade-card ${t.isMaxed ? 'is-maxed' : ''}">
            <div class="pc-card-head">
              <span class="pc-item-ico is-tray">${PC_ICONS.tray}</span>
              <div class="pc-card-titles">
                <strong>Serving Tray</strong>
                <div class="pc-badge-row">
                  <span class="stock-pill pill-tray-level">Lv. ${t.level} / ${t.maxLevel}</span>
                  <span class="stock-pill pill-buff">${escapeHtml(capacityPreview)}</span>
                </div>
              </div>
            </div>
            <p class="pc-desc">Upgrade your serving tray to carry more dishes at once. Stack ingredients, perfect dishes, and combo trays without running back and forth.${t.isMaxed ? ' Maximum capacity reached!' : ''}</p>
            <div class="pc-bar is-tray-progress"><span style="width:${pct}%"></span></div>
            <div class="pc-bar is-tray-capacity"><span style="width:${capacityPct}%"></span></div>
            <div class="pc-card-footer">
              <span class="pc-price-tag">${t.isMaxed ? 'Max Capacity' : t.nextCost !== null ? `$${t.nextCost.toLocaleString()}` : ''}</span>
              <button
                type="button"
                class="pc-action-btn pc-tray-upgrade-btn ${btnClass}"
                data-action="upgrade-tray"
                ${disabled ? 'disabled' : ''}
              >
                ${btnLabel}
              </button>
            </div>
          </article>
          <div class="pc-section-label owner-skills-label">
            <strong>Owner Skills</strong>
            <span>Level up your own speed &amp; station actions — saved locally and in the cloud.</span>
          </div>
          ${ownerCard(data.ownerSpeedUpgrade, PC_ICONS.speed)}
          ${ownerCard(data.ownerWorkUpgrade, PC_ICONS.work)}
        </div>
      `;
      return;
    }

    if (this.activeTab === 'cafeStaff') {
      this.bodyEl.innerHTML = `
        <div class="pc-grid is-2col">
          ${data.cafeStaff
            .map((member) => {
              const def = CAFE_STAFF_CATALOG[member.id];
              const canAfford = data.cash >= member.hireCost;
              const statusBadge = member.hired
                ? `<span class="stock-pill ${member.active ? 'pill-on' : 'pill-off'}">${member.active ? 'Active' : 'Paused'}</span>`
                : `<span class="stock-pill pill-price">Hire: $${member.hireCost.toLocaleString()}</span>`;
              return `
                <article class="pc-card ${member.hired && member.active ? 'is-active-staff' : ''}">
                  <div class="pc-card-head">
                    <span class="pc-item-ico" style="border-color:${member.badgeColor}">${CAFE_STAFF_ICONS[member.id]}</span>
                    <div class="pc-card-titles">
                      <strong>${escapeHtml(member.roleLabel)}</strong>
                      <div class="pc-badge-row">
                        <span class="stock-pill">${escapeHtml(member.name)}</span>
                        ${statusBadge}
                      </div>
                    </div>
                  </div>
                  <p class="pc-desc">${escapeHtml(def.summary)}</p>
                  <div class="pc-card-footer">
                    <span class="pc-wage-tag">$${member.wagePerMinute}/min wage</span>
                    ${
                      member.hired
                        ? `<button
                            type="button"
                            class="pc-action-btn ${member.active ? 'is-amber' : 'is-blue'}"
                            data-action="toggle-cafe"
                            data-id="${member.id}"
                          >
                            ${member.active ? 'Pause Shift' : 'Resume Shift'}
                          </button>`
                        : `<button
                            type="button"
                            class="pc-action-btn ${canAfford ? 'is-ok' : ''}"
                            data-action="hire-cafe"
                            data-id="${member.id}"
                            ${canAfford ? '' : 'disabled'}
                          >
                            ${canAfford ? `Hire · $${member.hireCost.toLocaleString()}` : `Need $${member.hireCost.toLocaleString()}`}
                          </button>`
                    }
                  </div>
                </article>
              `;
            })
            .join('')}
        </div>
      `;
      return;
    }

    if (this.activeTab === 'officeStaff') {
      const nextSpot = OFFICE_DESK_SPOTS[data.unlockedDesks];
      const openDesks = Math.max(0, data.unlockedDesks - data.officeWorkers.length);
      const deskPct = data.maxDesks > 0 ? Math.round((data.unlockedDesks / data.maxDesks) * 100) : 0;

      this.bodyEl.innerHTML = `
        <div class="desk-banner">
          <div class="desk-banner-left">
            <span class="pc-item-ico is-amber">${PC_ICONS.desk}</span>
            <div class="desk-banner-copy">
              <strong>Floor 2 Office Desks: ${data.unlockedDesks}/${data.maxDesks} Unlocked</strong>
              <small>${data.officeWorkers.length} occupied · ${openDesks} open — every hired worker boosts Popularity &amp; Profit live.</small>
              <div class="pc-bar is-desk"><span style="width:${deskPct}%"></span></div>
            </div>
          </div>
          ${
            nextSpot
              ? `<button
                  type="button"
                  class="pc-action-btn ${data.cash >= nextSpot.unlockCost ? 'is-ok' : ''}"
                  data-action="unlock-desk"
                  ${data.cash >= nextSpot.unlockCost ? '' : 'disabled'}
                >
                  ${
                    data.cash >= nextSpot.unlockCost
                      ? `Unlock Desk · $${nextSpot.unlockCost.toLocaleString()}`
                      : `Need $${nextSpot.unlockCost.toLocaleString()}`
                  }
                </button>`
              : '<span class="stock-pill pill-on">All Desks Unlocked</span>'
          }
        </div>

        ${
          data.officeWorkers.length > 0
            ? `<div class="hired-strip">
                ${data.officeWorkers
                  .map(
                    (w) => `
                    <div class="hired-chip">
                      <span><strong>${escapeHtml(w.name)}</strong> (Desk ${w.deskIndex + 1}) · +${w.popularityBonus} Pop · +${Math.round(w.profitMultiplierBonus * 100)}%</span>
                      <button type="button" class="chip-close" data-action="dismiss-office" data-id="${escapeHtml(w.id)}" aria-label="Dismiss ${escapeHtml(w.name)}">Dismiss</button>
                    </div>
                  `,
                  )
                  .join('')}
              </div>`
            : ''
        }

        <div class="pc-grid is-2col">
          ${OFFICE_TIERS.map((tier) => {
            const def = OFFICE_WORKER_CATALOG[tier];
            const canAfford = data.cash >= def.hireCost;
            const disabled = openDesks === 0 || !canAfford;
            const label =
              openDesks === 0
                ? 'Unlock Desk First'
                : canAfford
                  ? `Hire · $${def.hireCost.toLocaleString()}`
                  : `Need $${def.hireCost.toLocaleString()}`;
            return `
              <article class="pc-card">
                <div class="pc-card-head">
                  <span class="pc-item-ico">${makeOfficeWorkerIcon(def.suitHex, def.accentHex)}</span>
                  <div class="pc-card-titles">
                    <strong>${escapeHtml(def.title)}</strong>
                    <div class="pc-badge-row">
                      <span class="stock-pill pill-buff">+${def.popularityBonus} Pop</span>
                      <span class="stock-pill pill-on">+${Math.round(def.profitMultiplierBonus * 100)}% Profit</span>
                    </div>
                  </div>
                </div>
                <p class="pc-desc">${escapeHtml(def.name)} — ${escapeHtml(def.summary)}</p>
                <div class="pc-card-footer">
                  <span class="pc-price-tag">$${def.hireCost.toLocaleString()}</span>
                  <button
                    type="button"
                    class="pc-action-btn ${!disabled ? 'is-ok' : ''}"
                    data-action="hire-office"
                    data-id="${tier}"
                    ${disabled ? 'disabled' : ''}
                  >
                    ${label}
                  </button>
                </div>
              </article>
            `;
          }).join('')}
        </div>
      `;
      return;
    }

    // Advisor / Overview tab
    const activeCafeStaff = data.cafeStaff.filter((s) => s.hired && s.active).length;
    const hiredCafeStaff = data.cafeStaff.filter((s) => s.hired).length;
    const insightHead = this.lastInsight?.headline ?? 'Café Advisor Online';
    const insightTip =
      this.lastInsight?.tip ??
      'Open the Office PC during your shift to get live recommendations on restocking, hygiene, and growth hires.';
    const insightSource = this.lastInsight?.source === 'ai' ? 'AI Advisor' : 'Local Telemetry';

    this.bodyEl.innerHTML = `
      <section class="pc-overview-advisor">
        <span class="pc-overview-ico">${PC_ICONS.advisor}</span>
        <div class="pc-overview-copy">
          <div class="pc-badge-row">
            <strong>${escapeHtml(insightHead)}</strong>
            <span class="stock-pill pill-buff">${insightSource}</span>
          </div>
          <p>${escapeHtml(insightTip)}</p>
        </div>
      </section>

      <div class="pc-stats-grid">
        <div class="pc-stat-tile is-pop">
          <span>Popularity</span>
          <strong>${data.popularity}</strong>
        </div>
        <div class="pc-stat-tile is-mult">
          <span>Profit Multiplier</span>
          <strong>${data.profitMultiplier.toFixed(2)}x</strong>
        </div>
        <div class="pc-stat-tile is-staff">
          <span>Active Café Staff</span>
          <strong>${activeCafeStaff}/${data.cafeStaff.length}</strong>
          <small>${hiredCafeStaff} hired on roster</small>
        </div>
        <div class="pc-stat-tile is-desks">
          <span>Unlocked Desks</span>
          <strong>${data.unlockedDesks}/${data.maxDesks}</strong>
          <small>${data.officeWorkers.length} office staff seated</small>
        </div>
        <div class="pc-stat-tile is-cash">
          <span>Total Revenue</span>
          <strong>$${data.totalRevenue.toLocaleString()}</strong>
        </div>
        <div class="pc-stat-tile is-served">
          <span>Orders Served</span>
          <strong>${data.totalServed.toLocaleString()}</strong>
        </div>
        <div class="pc-stat-tile is-clean">
          <span>Cleanliness</span>
          <strong>${data.cleanliness}%</strong>
        </div>
        <div class="pc-stat-tile is-machines">
          <span>Espresso Machines</span>
          <strong>${data.inventory.coffeeMachines}/${INVENTORY_CATALOG.coffeeMachines.maxCount}</strong>
        </div>
        <div class="pc-stat-tile is-streak">
          <span>Best Streak</span>
          <strong>${data.bestStreak} ${data.bestStreak === 1 ? 'serve' : 'serves'}</strong>
        </div>
      </div>
    `;
  }

  public destroy(): void {
    this.backdrop.remove();
  }
}
