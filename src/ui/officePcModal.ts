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
} from '../game/types.ts';

type TabKey = 'inventory' | 'cafeStaff' | 'officeStaff';

export interface OfficePcModalCallbacks {
  onClose: () => void;
  onBuyInventory: (key: InventoryKey) => void;
  onHireCafeStaff: (role: CafeStaffRole) => void;
  onToggleCafeStaff: (role: CafeStaffRole) => void;
  onUnlockDesk: () => void;
  onHireOfficeWorker: (tier: OfficeWorkerTier) => void;
  onDismissOfficeWorker: (workerId: string) => void;
}

export class OfficePcModal {
  private readonly backdrop: HTMLElement;
  private readonly bodyEl: HTMLElement;
  private readonly cashEl: HTMLElement;
  private readonly popEl: HTMLElement;
  private readonly multEl: HTMLElement;
  private readonly servedEl: HTMLElement;
  private readonly cleanEl: HTMLElement;
  private readonly insightHeadEl: HTMLElement;
  private readonly insightTipEl: HTMLElement;
  private readonly tabButtons = new Map<TabKey, HTMLButtonElement>();
  private activeTab: TabKey = 'inventory';
  private lastData: OfficePcTabData | null = null;
  private lastBodyKey = '';
  private readonly callbacks: OfficePcModalCallbacks;

  constructor(parent: HTMLElement, callbacks: OfficePcModalCallbacks) {
    this.callbacks = callbacks;

    this.backdrop = document.createElement('div');
    this.backdrop.className = 'pc-backdrop';
    this.backdrop.hidden = true;

    this.backdrop.innerHTML = `
      <section class="pc-window" role="dialog" aria-modal="true" aria-label="Office PC Management Console">
        <header class="pc-header">
          <div class="pc-brand">
            <span class="pc-dot"></span>
            <div>
              <strong>Manager's Office PC</strong>
              <small>Café OS v1.0 • Floor 2 HQ</small>
            </div>
          </div>
          <button type="button" class="pc-close" data-role="close-btn" aria-label="Close Office PC">Close (Esc)</button>
        </header>

        <div class="pc-kpis">
          <div class="pc-kpi"><span class="kpi-label">Cash</span><strong data-role="pc-cash">$0</strong></div>
          <div class="pc-kpi"><span class="kpi-label">Popularity</span><strong data-role="pc-pop">0</strong></div>
          <div class="pc-kpi"><span class="kpi-label">Profit Mult</span><strong data-role="pc-mult">1.00x</strong></div>
          <div class="pc-kpi"><span class="kpi-label">Served</span><strong data-role="pc-served">0</strong></div>
          <div class="pc-kpi"><span class="kpi-label">Cleanliness</span><strong data-role="pc-clean">100%</strong></div>
        </div>

        <div class="pc-insight">
          <strong data-role="insight-head">Startup Telemetry</strong>
          <span data-role="insight-tip">Loading café advisor summary...</span>
        </div>

        <nav class="pc-tabs">
          <button type="button" class="pc-tab is-active" data-tab="inventory">Inventory &amp; Ordering</button>
          <button type="button" class="pc-tab" data-tab="cafeStaff">Café Staffing</button>
          <button type="button" class="pc-tab" data-tab="officeStaff">Office Staffing (MBA)</button>
        </nav>

        <div class="pc-body" data-role="pc-body"></div>
      </section>
    `;

    parent.appendChild(this.backdrop);

    this.bodyEl = this.req('[data-role="pc-body"]');
    this.cashEl = this.req('[data-role="pc-cash"]');
    this.popEl = this.req('[data-role="pc-pop"]');
    this.multEl = this.req('[data-role="pc-mult"]');
    this.servedEl = this.req('[data-role="pc-served"]');
    this.cleanEl = this.req('[data-role="pc-clean"]');
    this.insightHeadEl = this.req('[data-role="insight-head"]');
    this.insightTipEl = this.req('[data-role="insight-tip"]');

    this.req('[data-role="close-btn"]').addEventListener('click', () => callbacks.onClose());
    this.backdrop.addEventListener('click', (e) => {
      if (e.target === this.backdrop) callbacks.onClose();
    });

    const tabs: TabKey[] = ['inventory', 'cafeStaff', 'officeStaff'];
    for (const tab of tabs) {
      const btn = this.backdrop.querySelector<HTMLButtonElement>(`[data-tab="${tab}"]`);
      if (!btn) continue;
      this.tabButtons.set(tab, btn);
      btn.addEventListener('click', () => {
        this.activeTab = tab;
        this.lastBodyKey = '';
        this.syncTabButtons();
        if (this.lastData) {
          this.lastBodyKey = this.computeBodyKey(this.lastData);
          this.renderBody(this.lastData);
        }
      });
    }

    this.bodyEl.addEventListener('click', this.handleBodyClick);
  }

  private req(selector: string): HTMLElement {
    const el = this.backdrop.querySelector<HTMLElement>(selector);
    if (!el) throw new Error(`Missing OfficePC element: ${selector}`);
    return el;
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

  public setInsight(insight: BusinessInsight): void {
    this.insightHeadEl.textContent = insight.headline;
    this.insightTipEl.textContent = insight.tip;
  }

  private computeBodyKey(data: OfficePcTabData): string {
    if (this.activeTab === 'inventory') {
      const keys: InventoryKey[] = [
        'cups',
        'coffeePowder',
        'milk',
        'sugar',
        'rawFries',
        'rawPatties',
        'buns',
        'coffeeMachines',
      ];
      return `inv:${keys.map((k) => `${data.inventory[k]}:${data.cash >= INVENTORY_CATALOG[k].cost ? 1 : 0}`).join('|')}`;
    }
    if (this.activeTab === 'cafeStaff') {
      return `cafe:${data.cafeStaff.map((s) => `${s.id}:${s.hired ? 1 : 0}:${s.active ? 1 : 0}:${data.cash >= s.hireCost ? 1 : 0}`).join('|')}`;
    }
    const nextSpot = OFFICE_DESK_SPOTS[data.unlockedDesks];
    const tiers: OfficeWorkerTier[] = ['analyst', 'strategist', 'operations', 'vp'];
    return [
      `off:${data.unlockedDesks}`,
      nextSpot ? (data.cash >= nextSpot.unlockCost ? 'u1' : 'u0') : 'uM',
      data.officeWorkers.map((w) => `${w.id}@${w.deskIndex}`).join(','),
      tiers.map((t) => (data.cash >= OFFICE_WORKER_CATALOG[t].hireCost ? 1 : 0)).join(''),
    ].join('|');
  }

  public update(data: OfficePcTabData): void {
    this.lastData = data;
    this.cashEl.textContent = `$${data.cash}`;
    this.popEl.textContent = String(data.popularity);
    this.multEl.textContent = `${data.profitMultiplier.toFixed(2)}x`;
    this.servedEl.textContent = String(data.totalServed);
    this.cleanEl.textContent = `${data.cleanliness}%`;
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
      btn.classList.toggle('is-active', key === this.activeTab);
    }
  }

  private readonly handleBodyClick = (e: Event): void => {
    const target = e.target;
    if (!(target instanceof HTMLElement)) return;
    const btn = target.closest<HTMLButtonElement>('button[data-action]');
    if (!btn) return;

    const action = btn.dataset.action;
    const id = btn.dataset.id ?? '';
    if (action === 'buy') {
      this.callbacks.onBuyInventory(id as InventoryKey);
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
      const keys: InventoryKey[] = [
        'cups',
        'coffeePowder',
        'milk',
        'sugar',
        'rawFries',
        'rawPatties',
        'buns',
        'coffeeMachines',
      ];
      this.bodyEl.innerHTML = `
        <div class="pc-grid">
          ${keys
            .map((key) => {
              const def = INVENTORY_CATALOG[key];
              const count = data.inventory[key];
              const pct = Math.min(100, Math.round((count / def.maxCount) * 100));
              const isMax = count >= def.maxCount;
              const isLow = def.lowThreshold > 0 && count <= def.lowThreshold;
              const canAfford = data.cash >= def.cost;
              return `
                <article class="pc-card ${isLow ? 'is-low' : ''}">
                  <div class="pc-card-top">
                    <strong>${def.label}</strong>
                    <span class="stock-pill">${count}/${def.maxCount} ${def.unit}</span>
                  </div>
                  <p class="pc-desc">${def.description}</p>
                  <div class="pc-bar"><span style="width:${pct}%"></span></div>
                  <button
                    type="button"
                    class="pc-action-btn"
                    data-action="buy"
                    data-id="${key}"
                    ${isMax || !canAfford ? 'disabled' : ''}
                  >
                    ${isMax ? 'Max Installed' : `Order +${def.packSize} · $${def.cost}`}
                  </button>
                </article>
              `;
            })
            .join('')}
        </div>
      `;
      return;
    }

    if (this.activeTab === 'cafeStaff') {
      this.bodyEl.innerHTML = `
        <div class="pc-grid">
          ${data.cafeStaff
            .map((member) => {
              const def = CAFE_STAFF_CATALOG[member.id];
              const canAfford = data.cash >= member.hireCost;
              return `
                <article class="pc-card">
                  <div class="pc-card-top">
                    <span class="staff-title">
                      <span class="uniform-dot" style="background:${member.badgeColor}"></span>
                      <strong>${member.roleLabel}</strong>
                    </span>
                    <span class="stock-pill ${member.hired ? (member.active ? 'pill-on' : 'pill-off') : ''}">
                      ${member.hired ? (member.active ? 'On Duty' : 'On Break') : `$${member.hireCost}`}
                    </span>
                  </div>
                  <p class="pc-desc">${member.name} — ${def.summary} ($${member.wagePerMinute}/min payroll)</p>
                  ${
                    member.hired
                      ? `<button type="button" class="pc-action-btn is-toggle" data-action="toggle-cafe" data-id="${member.id}">
                          ${member.active ? 'Set On Break' : 'Activate Staff'}
                        </button>`
                      : `<button type="button" class="pc-action-btn" data-action="hire-cafe" data-id="${member.id}" ${
                          canAfford ? '' : 'disabled'
                        }>
                          Hire ${member.name} · $${member.hireCost}
                        </button>`
                  }
                </article>
              `;
            })
            .join('')}
        </div>
      `;
      return;
    }

    // Office Staffing tab
    const nextSpot = OFFICE_DESK_SPOTS[data.unlockedDesks];
    const openDesks = Math.max(0, data.unlockedDesks - data.officeWorkers.length);
    const tiers: OfficeWorkerTier[] = ['analyst', 'strategist', 'operations', 'vp'];

    this.bodyEl.innerHTML = `
      <div class="desk-banner">
        <div>
          <strong>Floor 2 Office Desks: ${data.officeWorkers.length} occupied · ${openDesks} open · ${data.unlockedDesks}/${data.maxDesks} unlocked</strong>
          <small>Each hired MBA / growth worker takes a desk and boosts Popularity &amp; Profit Multiplier live.</small>
        </div>
        ${
          nextSpot
            ? `<button type="button" class="pc-action-btn" data-action="unlock-desk" ${
                data.cash >= nextSpot.unlockCost ? '' : 'disabled'
              }>Unlock ${nextSpot.label} · $${nextSpot.unlockCost}</button>`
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
                    <span><strong>${w.name}</strong> (Desk ${w.deskIndex + 1}) · +${w.popularityBonus} Pop · +${Math.round(w.profitMultiplierBonus * 100)}%</span>
                    <button type="button" class="chip-close" data-action="dismiss-office" data-id="${w.id}" aria-label="Dismiss ${w.name}">×</button>
                  </div>
                `,
                )
                .join('')}
            </div>`
          : ''
      }

      <div class="pc-grid">
        ${tiers
          .map((tier) => {
            const def = OFFICE_WORKER_CATALOG[tier];
            const disabled = openDesks === 0 || data.cash < def.hireCost;
            return `
              <article class="pc-card">
                <div class="pc-card-top">
                  <strong>${def.title}</strong>
                  <span class="stock-pill pill-buff">+${def.popularityBonus} Pop · +${Math.round(def.profitMultiplierBonus * 100)}%</span>
                </div>
                <p class="pc-desc">${def.name} — ${def.summary}</p>
                <button type="button" class="pc-action-btn" data-action="hire-office" data-id="${tier}" ${
                  disabled ? 'disabled' : ''
                }>
                  ${openDesks === 0 ? 'Unlock a Desk First' : `Hire · $${def.hireCost}`}
                </button>
              </article>
            `;
          })
          .join('')}
      </div>
    `;
  }

  public destroy(): void {
    this.backdrop.remove();
  }
}
