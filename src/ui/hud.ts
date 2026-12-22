import type { CafeHudSnapshot, OrderTicketType } from '../game/types.ts';

export interface CafeHudCallbacks {
  onToggleCamera: () => void;
  onOpenOfficePc: () => void;
  onInteract: () => void;
  onEndDay: () => void;
}

const ICONS = {
  clock: `<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9.5" fill="#fef3c7" stroke="#78350f" stroke-width="2"/><path d="M12 7v5.5l3.8 2.2" fill="none" stroke="#92400e" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  coin: `<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9.5" fill="#fde047" stroke="#713f12" stroke-width="2"/><circle cx="12" cy="12" r="6" fill="#f59e0b" opacity="0.5"/><path d="M12 7.5v9M14.5 9.8c0-1-1.1-1.8-2.5-1.8s-2.5.8-2.5 1.8c0 1.2 1.2 1.6 2.5 2s2.5.8 2.5 2c0 1-1.1 1.8-2.5 1.8s-2.5-.8-2.5-1.8" fill="none" stroke="#451a03" stroke-width="2" stroke-linecap="round"/></svg>`,
  star: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.8l2.8 5.7 6.3.9-4.5 4.4 1.1 6.2L12 17l-5.7 3 1.1-6.2-4.5-4.4 6.3-.9L12 2.8z" fill="#fde047" stroke="#78350f" stroke-width="1.8" stroke-linejoin="round"/></svg>`,
  seats: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 12V6a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v6" fill="#e0f2fe" stroke="#0c4a6e" stroke-width="2"/><rect x="4" y="12" width="16" height="4.5" rx="2" fill="#38bdf8" stroke="#0c4a6e" stroke-width="2"/><path d="M7 16.5V20M17 16.5V20" stroke="#0c4a6e" stroke-width="2.2" stroke-linecap="round"/></svg>`,
  orders: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 4h12v16l-2.5-1.8L12 20l-3.5-1.8L6 20V4z" fill="#dcfce7" stroke="#14532d" stroke-width="2" stroke-linejoin="round"/><path d="M9 9h6M9 13h4" stroke="#15803d" stroke-width="2.2" stroke-linecap="round"/></svg>`,
  camera: `<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="6.5" width="18" height="12.5" rx="3" fill="#e2e8f0" stroke="#1e293b" stroke-width="2"/><circle cx="12" cy="12.8" r="3.4" fill="#38bdf8" stroke="#1e293b" stroke-width="1.8"/><path d="M8.5 6.5l1.2-2h4.6l1.2 2" fill="#e2e8f0" stroke="#1e293b" stroke-width="2" stroke-linejoin="round"/></svg>`,
  sunset: `<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="13" r="5" fill="#fdba74" stroke="#7c2d12" stroke-width="2"/><path d="M4 17h16M7 20h10M12 4v2.5M6.2 7.2l1.7 1.7M17.8 7.2l-1.7 1.7" stroke="#fef3c7" stroke-width="2" stroke-linecap="round"/></svg>`,
  pc: `<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="4.5" width="18" height="12" rx="2.5" fill="#bae6fd" stroke="#082f49" stroke-width="2"/><path d="M8 20h8M12 16.5V20" stroke="#e0f2fe" stroke-width="2.2" stroke-linecap="round"/></svg>`,
  coffee: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 8h12l-1.4 10.5a2 2 0 0 1-2 1.7H9.4a2 2 0 0 1-2-1.7L6 8z" fill="#fffaf0" stroke="#451a03" stroke-width="2"/><rect x="5" y="5.5" width="14" height="3" rx="1.2" fill="#92400e" stroke="#451a03" stroke-width="1.6"/><path d="M6.8 12h10.4l-.4 3.5H7.2L6.8 12z" fill="#d97706"/></svg>`,
  burger: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4.5 11.5a7.5 6 0 0 1 15 0z" fill="#f59e0b" stroke="#451a03" stroke-width="2"/><rect x="3.8" y="11.5" width="16.4" height="2.6" rx="1.2" fill="#22c55e"/><rect x="4" y="13.8" width="16" height="3" rx="1.2" fill="#7c2d12"/><rect x="4.5" y="16.8" width="15" height="3" rx="1.5" fill="#f59e0b" stroke="#451a03" stroke-width="1.8"/></svg>`,
  fries: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7.5 11L7 5.5M10.5 11V4.5M13.5 11V5.2M16.5 11L17 6" stroke="#fde047" stroke-width="2.6" stroke-linecap="round"/><path d="M5.5 10.5h13l-1.6 9.5H7.1l-1.6-9.5z" fill="#ef4444" stroke="#7f1d1d" stroke-width="2" stroke-linejoin="round"/></svg>`,
  combo: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3.5 13a6 5 0 0 1 12 0z" fill="#f59e0b" stroke="#451a03" stroke-width="1.8"/><rect x="3" y="13" width="13" height="2.6" rx="1" fill="#7c2d12"/><rect x="3.5" y="15.6" width="12" height="2.6" rx="1" fill="#f59e0b" stroke="#451a03" stroke-width="1.5"/><path d="M16 9h5l-.8 9.2h-3.4L16 9z" fill="#ef4444" stroke="#7f1d1d" stroke-width="1.6"/></svg>`,
} as const;

function getOrderIcon(type: OrderTicketType): string {
  if (type === 'burger') return ICONS.burger;
  if (type === 'fries') return ICONS.fries;
  if (type === 'combo') return ICONS.combo;
  return ICONS.coffee;
}

function formatHeldText(snapshot: CafeHudSnapshot): string {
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
      return '';
  }
}

export class CafeHud {
  private readonly root: HTMLElement;
  private readonly nameEl: HTMLElement;
  private readonly floorEl: HTMLElement;
  private readonly dayClockEl: HTMLElement;
  private readonly levelEl: HTMLElement;
  private readonly xpFillEl: HTMLElement;
  private readonly cashEl: HTMLElement;
  private readonly popEl: HTMLElement;
  private readonly multEl: HTMLElement;
  private readonly guestsEl: HTMLElement;
  private readonly queueEl: HTMLElement;
  private readonly heldEl: HTMLElement;
  private readonly stockWarnEl: HTMLElement;
  private readonly ticketsEl: HTMLElement;
  private readonly camBtn: HTMLButtonElement;
  private readonly camLabelEl: HTMLElement;
  private readonly promptBtn: HTMLButtonElement;
  private readonly promptKeyEl: HTMLElement;
  private readonly promptTitleEl: HTMLElement;
  private readonly promptDetailEl: HTMLElement;
  private readonly toastEl: HTMLElement;
  private readonly toastTextEl: HTMLElement;

  // Value-diff cache to prevent per-frame DOM thrashing
  private lastVisible: boolean | null = null;
  private lastName = '';
  private lastFloor = '';
  private lastDayClock = '';
  private lastLevel = -1;
  private lastXpPct = -1;
  private lastCash = -1;
  private lastPop = -1;
  private lastMult = '';
  private lastGuests = '';
  private lastQueue = -1;
  private lastHeldKey = '';
  private lastLowStock: boolean | null = null;
  private lastCamLabel = '';
  private lastPromptKey = '';
  private lastToastKey = '';
  private lastTicketsKey = '';

  constructor(parent: HTMLElement, callbacks: CafeHudCallbacks) {
    this.root = document.createElement('div');
    this.root.className = 'hud-layer';
    this.root.hidden = true;

    this.root.innerHTML = `
      <header class="hud-top">
        <div class="hud-left-stack">
          <div class="hud-row-primary">
            <div class="pill-badge pill-brand" data-role="status-widget">
              <span class="brand-name" data-role="cafe-name">Oak &amp; Ember Café</span>
              <span class="floor-chip" data-role="floor-badge">F1</span>
            </div>
            <div class="pill-badge pill-cash">
              <span class="pill-icon">${ICONS.coin}</span>
              <span class="pill-cash-val" data-role="cash">$320</span>
            </div>
          </div>

          <div class="hud-row-secondary">
            <div class="pill-badge pill-clock">
              <span class="pill-icon">${ICONS.clock}</span>
              <span class="pill-clock-val" data-role="day-clock">Day 01 · 09:00 AM</span>
            </div>
            <div class="pill-badge pill-xp">
              <span class="pill-icon pill-icon-star">${ICONS.star}</span>
              <span class="xp-level" data-role="level">Lv. 1</span>
              <div class="xp-gloss-track">
                <div class="xp-gloss-fill" data-role="xp-fill"></div>
              </div>
            </div>
          </div>

          <div class="hud-mini-stats">
            <span class="mini-pill mini-pop">Pop <strong data-role="pop">36</strong></span>
            <span class="mini-pill mini-mult">Profit <strong data-role="mult">1.00x</strong></span>
            <span class="mini-pill mini-held" data-role="held-pill" hidden></span>
          </div>
        </div>

        <div class="hud-cluster hud-right">
          <div class="pill-badge pill-stat pill-seats">
            <span class="pill-icon">${ICONS.seats}</span>
            <div class="pill-stat-copy">
              <small>Seats</small>
              <strong data-role="guests">0/7</strong>
            </div>
          </div>
          <div class="pill-badge pill-stat pill-orders">
            <span class="pill-icon">${ICONS.orders}</span>
            <div class="pill-stat-copy">
              <small>Orders</small>
              <strong data-role="queue">0</strong>
            </div>
          </div>
          <div class="pill-warn" data-role="stock-warn" hidden>Low Stock</div>
          <button type="button" class="game-btn btn-end-day" data-role="end-day-btn">
            <span class="pill-icon">${ICONS.sunset}</span>
            <span>End Day</span>
          </button>
          <button type="button" class="game-btn btn-cam" data-role="cam-btn">
            <span class="pill-icon">${ICONS.camera}</span>
            <span data-role="cam-label">V · Follow</span>
          </button>
          <button type="button" class="game-btn btn-pc" data-role="pc-btn">
            <span class="pill-icon">${ICONS.pc}</span>
            <span>Office PC</span>
          </button>
        </div>
      </header>

      <aside class="tickets-rail" data-role="tickets" hidden></aside>

      <div class="toast-pill" data-role="toast" hidden>
        <span class="toast-dot"></span>
        <span data-role="toast-text"></span>
      </div>

      <button type="button" class="interact-prompt" data-role="prompt" hidden>
        <span class="prompt-key" data-role="prompt-key">E</span>
        <span class="prompt-copy">
          <strong data-role="prompt-title">Interact</strong>
          <small data-role="prompt-detail"></small>
        </span>
      </button>

      <footer class="controls-strip">
        <span class="ctrl-chip"><kbd>WASD</kbd> Move</span>
        <span class="ctrl-chip"><kbd>Shift</kbd> Run</span>
        <span class="ctrl-chip"><kbd>Drag</kbd> Look</span>
        <span class="ctrl-chip"><kbd>E</kbd> Use</span>
        <span class="ctrl-chip"><kbd>V</kbd> View</span>
      </footer>
    `;

    parent.appendChild(this.root);

    this.nameEl = this.req('[data-role="cafe-name"]');
    this.floorEl = this.req('[data-role="floor-badge"]');
    this.dayClockEl = this.req('[data-role="day-clock"]');
    this.levelEl = this.req('[data-role="level"]');
    this.xpFillEl = this.req('[data-role="xp-fill"]');
    this.cashEl = this.req('[data-role="cash"]');
    this.popEl = this.req('[data-role="pop"]');
    this.multEl = this.req('[data-role="mult"]');
    this.guestsEl = this.req('[data-role="guests"]');
    this.queueEl = this.req('[data-role="queue"]');
    this.heldEl = this.req('[data-role="held-pill"]');
    this.stockWarnEl = this.req('[data-role="stock-warn"]');
    this.ticketsEl = this.req('[data-role="tickets"]');
    this.camBtn = this.reqBtn('[data-role="cam-btn"]');
    this.camLabelEl = this.req('[data-role="cam-label"]');
    this.promptBtn = this.reqBtn('[data-role="prompt"]');
    this.promptKeyEl = this.req('[data-role="prompt-key"]');
    this.promptTitleEl = this.req('[data-role="prompt-title"]');
    this.promptDetailEl = this.req('[data-role="prompt-detail"]');
    this.toastEl = this.req('[data-role="toast"]');
    this.toastTextEl = this.req('[data-role="toast-text"]');

    this.camBtn.addEventListener('click', callbacks.onToggleCamera);
    this.reqBtn('[data-role="pc-btn"]').addEventListener('click', callbacks.onOpenOfficePc);
    this.reqBtn('[data-role="end-day-btn"]').addEventListener('click', callbacks.onEndDay);
    this.promptBtn.addEventListener('click', callbacks.onInteract);
  }

  private req(selector: string): HTMLElement {
    const el = this.root.querySelector<HTMLElement>(selector);
    if (!el) throw new Error(`Missing HUD element: ${selector}`);
    return el;
  }

  private reqBtn(selector: string): HTMLButtonElement {
    const el = this.root.querySelector<HTMLButtonElement>(selector);
    if (!el) throw new Error(`Missing HUD button: ${selector}`);
    return el;
  }

  public update(snapshot: CafeHudSnapshot): void {
    const visible = snapshot.phase === 'playing';
    if (visible !== this.lastVisible) {
      this.lastVisible = visible;
      this.root.hidden = !visible;
    }
    if (!visible) return;

    if (snapshot.cafeName !== this.lastName) {
      this.lastName = snapshot.cafeName;
      this.nameEl.textContent = snapshot.cafeName;
    }

    const floorLabel = snapshot.playerFloor === 2 ? 'F2' : 'F1';
    if (floorLabel !== this.lastFloor) {
      this.lastFloor = floorLabel;
      this.floorEl.textContent = floorLabel;
    }

    const dayClock = `Day ${String(snapshot.dayNumber).padStart(2, '0')} · ${snapshot.clockLabel}`;
    if (dayClock !== this.lastDayClock) {
      this.lastDayClock = dayClock;
      this.dayClockEl.textContent = dayClock;
    }

    if (snapshot.level !== this.lastLevel) {
      this.lastLevel = snapshot.level;
      this.levelEl.textContent = `Lv. ${snapshot.level}`;
    }

    const xpPct =
      snapshot.xpToNext > 0 ? Math.min(100, Math.round((snapshot.xp / snapshot.xpToNext) * 100)) : 0;
    if (xpPct !== this.lastXpPct) {
      this.lastXpPct = xpPct;
      this.xpFillEl.style.width = `${xpPct}%`;
    }

    if (snapshot.cash !== this.lastCash) {
      this.lastCash = snapshot.cash;
      this.cashEl.textContent = `$${snapshot.cash}`;
    }

    if (snapshot.popularity !== this.lastPop) {
      this.lastPop = snapshot.popularity;
      this.popEl.textContent = String(snapshot.popularity);
    }

    const multText = `${snapshot.profitMultiplier.toFixed(2)}x`;
    if (multText !== this.lastMult) {
      this.lastMult = multText;
      this.multEl.textContent = multText;
    }

    const guestsText = `${snapshot.activeCustomers}/${snapshot.maxSeats}`;
    if (guestsText !== this.lastGuests) {
      this.lastGuests = guestsText;
      this.guestsEl.textContent = guestsText;
    }

    const queueCount = snapshot.activeTickets.length;
    if (queueCount !== this.lastQueue) {
      this.lastQueue = queueCount;
      this.queueEl.textContent = String(queueCount);
    }

    const heldLabel = formatHeldText(snapshot);
    const heldKey = `${heldLabel}:${snapshot.heldItem === 'burnt_item' ? 1 : 0}`;
    if (heldKey !== this.lastHeldKey) {
      this.lastHeldKey = heldKey;
      if (heldLabel) {
        this.heldEl.hidden = false;
        this.heldEl.textContent = `Holding · ${heldLabel}`;
        this.heldEl.classList.toggle('is-burnt', snapshot.heldItem === 'burnt_item');
      } else {
        this.heldEl.hidden = true;
      }
    }

    const isLowStock = snapshot.lowStockKeys.length > 0;
    if (isLowStock !== this.lastLowStock) {
      this.lastLowStock = isLowStock;
      this.stockWarnEl.hidden = !isLowStock;
    }

    const camLabel = snapshot.cameraMode === 'overview' ? 'V · Overview' : 'V · Follow';
    if (camLabel !== this.lastCamLabel) {
      this.lastCamLabel = camLabel;
      this.camLabelEl.textContent = camLabel;
    }

    // Compact numbered order tickets rail (max 4 visible)
    const visibleTickets = snapshot.activeTickets.slice(0, 4);
    const tKey =
      visibleTickets.length === 0
        ? ''
        : visibleTickets
            .map((t) => `${t.id}:${t.seatNumber}:${t.orderType}:${Math.round((t.patience / t.maxPatience) * 16)}`)
            .join('|');
    if (tKey !== this.lastTicketsKey) {
      this.lastTicketsKey = tKey;
      if (visibleTickets.length === 0) {
        this.ticketsEl.hidden = true;
      } else {
        this.ticketsEl.hidden = false;
        this.ticketsEl.innerHTML = visibleTickets
          .map((t) => {
            const pct = Math.max(0, Math.min(100, Math.round((t.patience / t.maxPatience) * 100)));
            const tone = pct > 52 ? 'ok' : pct > 25 ? 'mid' : 'low';
            const shortItem =
              t.orderType === 'combo'
                ? 'Combo Meal'
                : t.orderType === 'burger'
                  ? 'Café Burger'
                  : t.orderType === 'fries'
                    ? 'Crispy Fries'
                    : t.drinkName;
            return `
              <div class="order-card tone-${tone}">
                <span class="order-seat">#${t.seatNumber}</span>
                <span class="order-icon">${getOrderIcon(t.orderType)}</span>
                <div class="order-body">
                  <strong class="order-title">${shortItem}</strong>
                  <div class="order-patience"><span style="width:${pct}%"></span></div>
                </div>
              </div>
            `;
          })
          .join('');
      }
    }

    const promptKey = snapshot.prompt
      ? `${snapshot.prompt.id}:${snapshot.prompt.keyLabel}:${snapshot.prompt.actionLabel}:${snapshot.prompt.detail}`
      : '';
    if (promptKey !== this.lastPromptKey) {
      this.lastPromptKey = promptKey;
      if (snapshot.prompt) {
        this.promptBtn.hidden = false;
        this.promptKeyEl.textContent = snapshot.prompt.keyLabel;
        this.promptTitleEl.textContent = snapshot.prompt.actionLabel;
        this.promptDetailEl.textContent = snapshot.prompt.detail;
      } else {
        this.promptBtn.hidden = true;
      }
    }

    const toastKey = snapshot.toast ? `${snapshot.toast.id}:${snapshot.toast.tone}` : '';
    if (toastKey !== this.lastToastKey) {
      this.lastToastKey = toastKey;
      if (snapshot.toast) {
        this.toastEl.hidden = false;
        this.toastTextEl.textContent = snapshot.toast.text;
        this.toastEl.dataset.tone = snapshot.toast.tone;
      } else {
        this.toastEl.hidden = true;
      }
    }
  }

  public destroy(): void {
    this.root.remove();
  }
}
