import type { CafeHudSnapshot, OrderTicketType } from '../game/types.ts';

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
  lowStockWarning?: boolean;
  orders: HudOrderTicket[];
  prompt: HudPrompt | null;
  toast: HudToast | null;
}

export interface HudCallbacks {
  onEndDay: () => void;
  onToggleCamera: () => void;
  onOpenOfficePc: () => void;
  onInteract: () => void;
  onMoveVector?: (x: number, y: number) => void;
  onSprintChange?: (sprinting: boolean) => void;
}

export type CafeHudCallbacks = HudCallbacks;

const SVG_ICONS: Record<HudOrderKind | 'coin' | 'clock' | 'star' | 'seat' | 'orders' | 'pop' | 'mult', string> = {
  coin: `<svg viewBox="0 0 24 24" fill="none"><circle cx="12" cy="12" r="9.5" fill="#FACC15" stroke="#170C07" stroke-width="2.2"/><circle cx="12" cy="12" r="6" stroke="#B45309" stroke-width="1.6"/><path d="M12 7.5v9M9.8 10c0-1 1-1.6 2.2-1.6s2.2.6 2.2 1.6-1 1.5-2.2 1.8-2.2.8-2.2 1.8 1 1.6 2.2 1.6 2.2-.6 2.2-1.6" stroke="#78350F" stroke-width="1.8" stroke-linecap="round"/></svg>`,
  clock: `<svg viewBox="0 0 24 24" fill="none"><circle cx="12" cy="12" r="9.5" fill="#FFFDF7" stroke="#170C07" stroke-width="2.2"/><path d="M12 7v5.3l3.5 2.1" stroke="#EA580C" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  star: `<svg viewBox="0 0 24 24" fill="none"><path d="M12 3l2.8 5.7 6.2.9-4.5 4.4 1.1 6.2L12 17.1 6.4 20l1.1-6.2L3 9.6l6.2-.9L12 3z" fill="#FEF08A" stroke="#170C07" stroke-width="2" stroke-linejoin="round"/></svg>`,
  seat: `<svg viewBox="0 0 24 24" fill="none"><rect x="5" y="5" width="14" height="9" rx="3.5" fill="#38BDF8" stroke="#0C4A6E" stroke-width="2"/><path d="M7 14v5M17 14v5M4 14h16" stroke="#0C4A6E" stroke-width="2.2" stroke-linecap="round"/></svg>`,
  orders: `<svg viewBox="0 0 24 24" fill="none"><rect x="4" y="4" width="16" height="16" rx="4" fill="#DCFCE7" stroke="#052E16" stroke-width="2"/><path d="M8 9h8M8 13h8M8 17h5" stroke="#15803D" stroke-width="2.2" stroke-linecap="round"/></svg>`,
  pop: `<svg viewBox="0 0 24 24" fill="none"><path d="M12 20s-7.5-4.8-7.5-10.3A4.2 4.2 0 0112 6.8a4.2 4.2 0 017.5 2.9C19.5 15.2 12 20 12 20z" fill="#FB7185" stroke="#4C0519" stroke-width="2" stroke-linejoin="round"/></svg>`,
  mult: `<svg viewBox="0 0 24 24" fill="none"><path d="M13 2L5 13h6l-1 9 9-12h-6l0-8z" fill="#38BDF8" stroke="#0C4A6E" stroke-width="2" stroke-linejoin="round"/></svg>`,
  coffee: `<svg viewBox="0 0 24 24" fill="none"><path d="M5 10h11v5a4 4 0 01-4 4H9a4 4 0 01-4-4v-5z" fill="#D97706" stroke="#170C07" stroke-width="2"/><path d="M16 11.5h2a2.5 2.5 0 010 5h-2" stroke="#170C07" stroke-width="2"/></svg>`,
  burger: `<svg viewBox="0 0 24 24" fill="none"><path d="M4 11a8 8 0 0116 0H4z" fill="#F59E0B" stroke="#170C07" stroke-width="2"/><rect x="3" y="12.5" width="18" height="3" rx="1.5" fill="#4ADE80" stroke="#170C07" stroke-width="1.6"/><rect x="4" y="16" width="16" height="3.5" rx="1.7" fill="#D97706" stroke="#170C07" stroke-width="1.8"/></svg>`,
  fries: `<svg viewBox="0 0 24 24" fill="none"><path d="M7.5 11L7 5.5M10.5 11V4.5M13.5 11V5.2M16.5 11L17 6" stroke="#FACC15" stroke-width="2.6" stroke-linecap="round"/><path d="M5.5 10.5h13l-1.6 9.5H7.1l-1.6-9.5z" fill="#EF4444" stroke="#170C07" stroke-width="2" stroke-linejoin="round"/></svg>`,
  combo: `<svg viewBox="0 0 24 24" fill="none"><path d="M3.5 13a6 5 0 0112 0z" fill="#F59E0B" stroke="#170C07" stroke-width="1.8"/><rect x="3" y="13" width="13" height="2.6" rx="1" fill="#4ADE80" stroke="#170C07" stroke-width="1.2"/><rect x="3.5" y="15.8" width="12" height="2.8" rx="1.2" fill="#D97706" stroke="#170C07" stroke-width="1.5"/><path d="M16 9h5l-.8 9.4h-3.4L16 9z" fill="#EF4444" stroke="#170C07" stroke-width="1.6" stroke-linejoin="round"/></svg>`,
  pastry: `<svg viewBox="0 0 24 24" fill="none"><path d="M4 17l3-8h10l3 8H4z" fill="#FDE68A" stroke="#170C07" stroke-width="2" stroke-linejoin="round"/><path d="M7 9c1.5-2.5 8.5-2.5 10 0" stroke="#FB7185" stroke-width="2.4" stroke-linecap="round"/></svg>`,
  drink: `<svg viewBox="0 0 24 24" fill="none"><path d="M7 7h10l-1.3 12H8.3L7 7z" fill="#7DD3FC" stroke="#170C07" stroke-width="2" stroke-linejoin="round"/><path d="M12 7l2.5-4" stroke="#170C07" stroke-width="2" stroke-linecap="round"/></svg>`,
};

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
  private lastKey = '';
  private lastToastKey = '';
  private lastVisible: boolean | null = null;
  private readonly seenTicketIds = new Set<number>();

  private readonly brandNameEl: HTMLElement;
  private readonly floorChipEl: HTMLElement;
  private readonly cashEl: HTMLElement;
  private readonly clockEl: HTMLElement;
  private readonly levelEl: HTMLElement;
  private readonly xpFillEl: HTMLElement;
  private readonly popEl: HTMLElement;
  private readonly multEl: HTMLElement;
  private readonly seatsEl: HTMLElement;
  private readonly ordersEl: HTMLElement;
  private readonly warnEl: HTMLElement;
  private readonly camBtn: HTMLButtonElement;
  private readonly heldEl: HTMLElement;
  private readonly ticketsEl: HTMLElement;
  private readonly toastEl: HTMLElement;
  private readonly toastTextEl: HTMLElement;
  private readonly promptBtn: HTMLButtonElement;
  private readonly promptKeyEl: HTMLElement;
  private readonly promptTitleEl: HTMLElement;
  private readonly promptSubEl: HTMLElement;
  private readonly questBannerEl: HTMLElement;
  private readonly questTextEl: HTMLElement;

  constructor(container: HTMLElement, callbacks: HudCallbacks) {
    this.root = document.createElement('div');
    this.root.className = 'hud-layer';
    this.root.innerHTML = `
      <header class="hud-top">
        <div class="hud-left-stack">
          <div class="hud-row-primary">
            <div class="pill-badge pill-brand" data-role="status-widget">
              <span class="pill-icon">${SVG_ICONS.coffee}</span>
              <span class="brand-name" data-r="brand">my cafe</span>
              <span class="floor-chip" data-r="floor">F1</span>
            </div>
            <div class="pill-badge pill-cash" data-hud="cash" data-role="cash-pill">
              <span class="pill-icon">${SVG_ICONS.coin}</span>
              <span class="pill-cash-val" data-role="cash" data-r="cash">$0</span>
            </div>
          </div>
          <div class="hud-row-secondary">
            <div class="pill-badge pill-clock">
              <span class="pill-icon">${SVG_ICONS.clock}</span>
              <span class="pill-clock-val" data-r="clock">Day 01 · 09:00 AM</span>
            </div>
            <div class="pill-badge pill-xp">
              <span class="pill-icon pill-icon-star">${SVG_ICONS.star}</span>
              <span class="xp-level" data-r="level">Lv. 1</span>
              <div class="xp-gloss-track"><div class="xp-gloss-fill" data-r="xp"></div></div>
            </div>
          </div>
          <div class="hud-mini-stats">
            <span class="mini-pill mini-pop">
              <span class="mini-ico">${SVG_ICONS.pop}</span>
              Pop <strong data-r="pop">0</strong>
            </span>
            <span class="mini-pill mini-mult">
              <span class="mini-ico">${SVG_ICONS.mult}</span>
              Profit <strong data-r="mult">1.00x</strong>
            </span>
            <span class="mini-pill mini-held" data-r="held" hidden></span>
          </div>
        </div>

        <div class="hud-cluster hud-right">
          <div class="pill-badge pill-stat pill-seats">
            <span class="pill-icon">${SVG_ICONS.seat}</span>
            <div class="pill-stat-copy"><small>Seats</small><strong data-r="seats">0/0</strong></div>
          </div>
          <div class="pill-badge pill-stat pill-orders" data-hud="orders">
            <span class="pill-icon">${SVG_ICONS.orders}</span>
            <div class="pill-stat-copy"><small>Orders</small><strong data-r="orders">0</strong></div>
          </div>
          <span class="pill-warn" data-r="warn" hidden>Low Stock</span>
          <button type="button" class="game-btn btn-end-day" data-act="end">End Day</button>
          <button type="button" class="game-btn btn-cam" data-act="cam">V · Follow</button>
          <button type="button" class="game-btn btn-pc" data-act="pc">Office PC</button>
        </div>
      </header>

      <div class="toast-pill" data-role="toast" data-tone="info" hidden>
        <span class="toast-dot"></span>
        <span data-role="toast-text"></span>
      </div>

      <aside class="tickets-rail" data-role="tickets" data-r="tickets"></aside>

      <aside class="sim-quest-banner" data-role="quest-banner" hidden>
        <div data-role="quest-text"></div>
        <div class="sim-quest-avatar" aria-hidden="true">GM</div>
      </aside>

      <button type="button" class="interact-prompt" data-role="prompt" data-r="prompt" hidden>
        <span class="prompt-key" data-r="prompt-key">E</span>
        <span class="prompt-copy">
          <strong data-r="prompt-title">Interact</strong>
          <small data-r="prompt-sub"></small>
        </span>
      </button>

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

    const q = <T extends HTMLElement>(sel: string) => this.root.querySelector<T>(sel)!;
    this.brandNameEl = q('[data-r="brand"]');
    this.floorChipEl = q('[data-r="floor"]');
    this.cashEl = q('[data-r="cash"]');
    this.clockEl = q('[data-r="clock"]');
    this.levelEl = q('[data-r="level"]');
    this.xpFillEl = q('[data-r="xp"]');
    this.popEl = q('[data-r="pop"]');
    this.multEl = q('[data-r="mult"]');
    this.seatsEl = q('[data-r="seats"]');
    this.ordersEl = q('[data-r="orders"]');
    this.warnEl = q('[data-r="warn"]');
    this.camBtn = q<HTMLButtonElement>('[data-act="cam"]');
    this.heldEl = q('[data-r="held"]');
    this.ticketsEl = q('[data-r="tickets"]');
    this.toastEl = q('[data-role="toast"]');
    this.toastTextEl = q('[data-role="toast-text"]');
    this.promptBtn = q<HTMLButtonElement>('[data-r="prompt"]');
    this.promptKeyEl = q('[data-r="prompt-key"]');
    this.promptTitleEl = q('[data-r="prompt-title"]');
    this.promptSubEl = q('[data-r="prompt-sub"]');
    this.questBannerEl = q('[data-role="quest-banner"]');
    this.questTextEl = q('[data-role="quest-text"]');

    q('[data-act="end"]').addEventListener('click', callbacks.onEndDay);
    this.camBtn.addEventListener('click', callbacks.onToggleCamera);
    q('[data-act="pc"]').addEventListener('click', callbacks.onOpenOfficePc);
    q('[data-act="interact"]').addEventListener('click', callbacks.onInteract);
    this.promptBtn.addEventListener('click', callbacks.onInteract);

    const sprintBtn = q<HTMLButtonElement>('[data-act="sprint"]');
    const setSprint = (on: boolean) => callbacks.onSprintChange?.(on);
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

    const update = (e: PointerEvent) => {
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

    const reset = () => {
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

  setQuestObjective(objectiveText: string | null, highlight?: string): void {
    if (!objectiveText) {
      this.questBannerEl.hidden = true;
      this.questTextEl.replaceChildren();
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
    this.questBannerEl.hidden = false;
  }

  public update(snapshot: CafeHudSnapshot): void {
    const visible = snapshot.phase === 'playing';
    if (visible !== this.lastVisible) {
      this.lastVisible = visible;
      this.root.hidden = !visible;
    }
    if (!visible) return;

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
      dayLabel: `Day ${String(snapshot.dayNumber).padStart(2, '0')}`,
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
      lowStockWarning: snapshot.lowStockKeys.length > 0,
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
    };
  }

  render(snap: HudSnapshot): void {
    const patienceBuckets = snap.orders
      .map((o) => `${o.id}:${Math.round(o.patienceRatio * 10)}`)
      .join('|');
    const key = [
      snap.cafeName,
      snap.floorLabel,
      snap.dayLabel,
      snap.clockLabel,
      snap.cameraModeLabel ?? '',
      snap.cash,
      snap.level,
      Math.round(snap.xpRatio * 100),
      snap.popularity,
      snap.multiplierLabel,
      snap.seatsUsed,
      snap.seatsTotal,
      snap.activeOrders,
      snap.heldItemLabel ?? '',
      snap.heldBurnt ? 1 : 0,
      snap.lowStockWarning ? 1 : 0,
      snap.prompt ? `${snap.prompt.key}:${snap.prompt.title}:${snap.prompt.subtitle ?? ''}` : '',
      patienceBuckets,
    ].join('||');

    if (key !== this.lastKey) {
      this.lastKey = key;
      this.brandNameEl.textContent = snap.cafeName;
      this.floorChipEl.textContent = snap.floorLabel;
      this.cashEl.textContent = `$${snap.cash.toLocaleString()}`;
      this.clockEl.textContent = `${snap.dayLabel} · ${snap.clockLabel}`;
      if (snap.cameraModeLabel) {
        this.camBtn.textContent = snap.cameraModeLabel;
      }
      this.levelEl.textContent = `Lv. ${snap.level}`;
      this.xpFillEl.style.width = `${Math.max(0, Math.min(100, snap.xpRatio * 100))}%`;
      this.popEl.textContent = String(snap.popularity);
      this.multEl.textContent = snap.multiplierLabel;
      this.seatsEl.textContent = `${snap.seatsUsed}/${snap.seatsTotal}`;
      this.ordersEl.textContent = String(snap.activeOrders);
      this.warnEl.hidden = !snap.lowStockWarning;

      if (snap.heldItemLabel) {
        this.heldEl.hidden = false;
        this.heldEl.textContent = `Holding: ${snap.heldItemLabel}`;
        this.heldEl.classList.toggle('is-burnt', Boolean(snap.heldBurnt));
      } else {
        this.heldEl.hidden = true;
      }

      if (snap.prompt) {
        this.promptBtn.hidden = false;
        this.promptKeyEl.textContent = snap.prompt.key;
        this.promptTitleEl.textContent = snap.prompt.title;
        this.promptSubEl.textContent = snap.prompt.subtitle ?? '';
      } else {
        this.promptBtn.hidden = true;
      }

      const visibleOrders = snap.orders.slice(0, 4);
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
      this.toastEl.hidden = false;
      this.toastEl.dataset.tone = snap.toast.tone ?? 'info';
      const toastKey = snap.toast.id !== undefined ? `id:${snap.toast.id}` : snap.toast.text;
      if (toastKey !== this.lastToastKey) {
        this.lastToastKey = toastKey;
        this.toastTextEl.textContent = snap.toast.text;
        this.toastEl.classList.remove('is-pop');
        void this.toastEl.offsetWidth;
        this.toastEl.classList.add('is-pop');
      }
    } else {
      this.toastEl.hidden = true;
      this.lastToastKey = '';
    }
  }

  destroy(): void {
    this.root.remove();
  }
}