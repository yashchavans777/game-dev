import { soundManager } from '../game/audio.ts';
import { CHECKOUT_BONUS_RATE, REGISTER_BILL_DENOMINATIONS } from '../game/constants.ts';
import type { PendingCheckout } from '../game/types.ts';

export interface CashRegisterModalCallbacks {
  onClose: () => void;
  onQuickPay: (checkoutId: string) => void;
  onSubmitChange: (checkoutId: string, givenAmount: number) => { ok: boolean; bonus: number; diff: number };
}

type FeedbackTone = 'info' | 'warn' | 'ok';

const REGISTER_ICON = `<svg viewBox="0 0 48 48" fill="none" aria-hidden="true">
  <rect x="7" y="13" width="34" height="25" rx="7" fill="#F8FAFC" stroke="#0B1324" stroke-width="3"/>
  <rect x="11" y="6" width="26" height="10" rx="4" fill="#94A3B8" stroke="#0B1324" stroke-width="2.8"/>
  <rect x="17" y="2" width="14" height="6" rx="2.5" fill="#FDE047" stroke="#0B1324" stroke-width="2.4"/>
  <rect x="12" y="18" width="24" height="10" rx="3" fill="#0F2747" stroke="#0B1324" stroke-width="2.4"/>
  <text x="24" y="26.5" text-anchor="middle" font-family="Arial Black, Arial, sans-serif" font-size="9" font-weight="900" fill="#4ADE80">$0.00</text>
  <g fill="#E2E8F0" stroke="#0B1324" stroke-width="2">
    <rect x="12" y="31" width="5" height="4" rx="1.4"/>
    <rect x="19" y="31" width="5" height="4" rx="1.4"/>
    <rect x="26" y="31" width="5" height="4" rx="1.4"/>
    <rect x="33" y="31" width="4" height="4" rx="1.4"/>
  </g>
  <rect x="10" y="37" width="28" height="6" rx="3" fill="#22C55E" stroke="#0B1324" stroke-width="2.2"/>
</svg>`;

export class CashRegisterModal {
  private readonly backdrop: HTMLElement;
  private readonly orderLabelEl: HTMLElement;
  private readonly perfectChipEl: HTMLElement;
  private readonly comboChipEl: HTMLElement;
  private readonly subtitleEl: HTMLElement;
  private readonly orderTotalEl: HTMLElement;
  private readonly customerPaidEl: HTMLElement;
  private readonly changeDueEl: HTMLElement;
  private readonly yourChangeEl: HTMLElement;
  private readonly feedbackEl: HTMLElement;
  private readonly lcdEl: HTMLElement;
  private readonly quickBtn: HTMLButtonElement;
  private readonly quickSubEl: HTMLElement;
  private readonly changeBtn: HTMLButtonElement;
  private readonly clearBtn: HTMLButtonElement;

  private active: PendingCheckout | null = null;
  private givenAmount = 0;
  private pendingCount = 1;
  private lastRenderKey = '';
  private lastFeedbackKey = '';
  private readonly callbacks: CashRegisterModalCallbacks;

  constructor(parent: HTMLElement, callbacks: CashRegisterModalCallbacks) {
    this.callbacks = callbacks;

    this.backdrop = document.createElement('div');
    this.backdrop.className = 'reg-backdrop';
    this.backdrop.hidden = true;

    const billCards = REGISTER_BILL_DENOMINATIONS.map((amount, index) => {
      const denomClass = `is-${amount}`;
      return `
        <button
          type="button"
          class="reg-bill ${denomClass}"
          data-role="bill"
          data-amount="${amount}"
          aria-label="Add $${amount} bill"
        >
          <span class="reg-bill-key">${index + 1}</span>
          <span class="reg-bill-value">$${amount}</span>
          <span class="reg-bill-label">Bill</span>
        </button>
      `;
    }).join('');

    this.backdrop.innerHTML = `
      <section class="reg-window" role="dialog" aria-modal="true" aria-label="Cash Register Checkout">
        <header class="reg-header">
          <div class="reg-header-left">
            <span class="reg-ico">${REGISTER_ICON}</span>
            <div class="reg-title-copy">
              <strong>CASH REGISTER</strong>
              <small data-role="subtitle">Checkout counter</small>
            </div>
            <span class="reg-bonus-badge">+${Math.round(CHECKOUT_BONUS_RATE * 100)}% BONUS</span>
          </div>
          <button type="button" class="reg-close" data-role="close-btn" aria-label="Close Cash Register">
            <span aria-hidden="true">X</span>
            <small>ESC</small>
          </button>
        </header>

        <div class="reg-lcd" data-role="lcd">
          <div class="reg-lcd-top">
            <span class="reg-order-label" data-role="order-label">#1 Coffee</span>
            <div class="reg-lcd-chips">
              <span class="reg-perfect-chip" data-role="perfect-chip" hidden>★ Perfect</span>
              <span class="reg-combo-chip" data-role="combo-chip" hidden>2x Combo</span>
            </div>
          </div>
          <div class="reg-lcd-rows">
            <div class="reg-lcd-row">
              <span>Order Total</span>
              <strong data-role="order-total">$0</strong>
            </div>
            <div class="reg-lcd-row">
              <span>Customer Paid</span>
              <strong data-role="customer-paid">$0</strong>
            </div>
            <div class="reg-lcd-row is-due">
              <span>Change Due</span>
              <strong data-role="change-due">$0</strong>
            </div>
          </div>
          <div class="reg-lcd-your">
            <div class="reg-your-top">
              <span>Your Change</span>
              <strong data-role="your-change">$0</strong>
            </div>
            <div class="reg-feedback" data-role="feedback" data-tone="info">Add $0 more</div>
          </div>
        </div>

        <div class="reg-bills" data-role="bills">${billCards}</div>

        <div class="reg-shortcuts">
          <span><kbd>1</kbd>–<kbd>4</kbd> Add bills</span>
          <span><kbd>Backspace</kbd>/<kbd>C</kbd> Clear</span>
          <span><kbd>Enter</kbd> Confirm</span>
          <span><kbd>Esc</kbd> Close</span>
        </div>

        <div class="reg-actions">
          <button type="button" class="reg-action reg-clear" data-role="clear-btn">
            <span>Clear</span>
            <small>C</small>
          </button>
          <button type="button" class="reg-action reg-quick" data-role="quick-btn">
            <span>Quick Pay</span>
            <small data-role="quick-sub">Base bill · no bonus</small>
          </button>
          <button type="button" class="reg-action reg-change" data-role="change-btn">
            <span>Give Change</span>
            <small>Enter</small>
          </button>
        </div>
      </section>
    `;

    parent.appendChild(this.backdrop);

    this.orderLabelEl = this.req('[data-role="order-label"]');
    this.perfectChipEl = this.req('[data-role="perfect-chip"]');
    this.comboChipEl = this.req('[data-role="combo-chip"]');
    this.subtitleEl = this.req('[data-role="subtitle"]');
    this.orderTotalEl = this.req('[data-role="order-total"]');
    this.customerPaidEl = this.req('[data-role="customer-paid"]');
    this.changeDueEl = this.req('[data-role="change-due"]');
    this.yourChangeEl = this.req('[data-role="your-change"]');
    this.feedbackEl = this.req('[data-role="feedback"]');
    this.lcdEl = this.req('[data-role="lcd"]');
    this.quickBtn = this.reqBtn('[data-role="quick-btn"]');
    this.quickSubEl = this.req('[data-role="quick-sub"]');
    this.changeBtn = this.reqBtn('[data-role="change-btn"]');
    this.clearBtn = this.reqBtn('[data-role="clear-btn"]');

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

    const billsEl = this.req('[data-role="bills"]');
    billsEl.addEventListener('click', (e) => {
      const target = e.target;
      if (!(target instanceof HTMLElement)) return;
      const btn = target.closest<HTMLButtonElement>('button[data-role="bill"]');
      if (!btn) return;
      const amount = Number(btn.dataset.amount);
      if (!Number.isFinite(amount) || amount <= 0) return;
      this.addBill(amount);
    });

    this.clearBtn.addEventListener('click', () => {
      this.clearChange();
    });
    this.quickBtn.addEventListener('click', () => {
      this.quickPay();
    });
    this.changeBtn.addEventListener('click', () => {
      this.confirmChange();
    });

    window.addEventListener('keydown', this.handleKeyDown);
  }

  private req(selector: string): HTMLElement {
    const el = this.backdrop.querySelector<HTMLElement>(selector);
    if (!el) throw new Error(`Missing CashRegister element: ${selector}`);
    return el;
  }

  private reqBtn(selector: string): HTMLButtonElement {
    const el = this.backdrop.querySelector<HTMLButtonElement>(selector);
    if (!el) throw new Error(`Missing CashRegister button: ${selector}`);
    return el;
  }

  public isOpen(): boolean {
    return !this.backdrop.hidden;
  }

  public get activeCheckoutId(): string | null {
    return this.active ? this.active.id : null;
  }

  public open(checkout: PendingCheckout, pendingCount = 1): void {
    this.active = { ...checkout };
    this.givenAmount = 0;
    this.pendingCount = Math.max(1, pendingCount);
    this.lastRenderKey = '';
    this.lastFeedbackKey = '';
    this.backdrop.hidden = false;
    this.render(true);
  }

  public close(): void {
    if (this.backdrop.hidden) return;
    this.backdrop.hidden = true;
    this.active = null;
    this.givenAmount = 0;
    this.lastRenderKey = '';
    this.lastFeedbackKey = '';
  }

  public update(checkout: PendingCheckout, pendingCount = 1): void {
    if (!this.isOpen()) return;
    const idChanged = !this.active || this.active.id !== checkout.id;
    if (idChanged) {
      this.givenAmount = 0;
      this.lastFeedbackKey = '';
    }
    this.active = { ...checkout };
    this.pendingCount = Math.max(1, pendingCount);
    this.render(idChanged);
  }

  private addBill(amount: number): void {
    if (!this.active) return;
    this.givenAmount = Math.min(999, Math.max(0, Math.round(this.givenAmount + amount)));
    soundManager.playClick();
    this.render(false);
  }

  private clearChange(): void {
    if (!this.active) return;
    if (this.givenAmount !== 0) {
      this.givenAmount = 0;
      soundManager.playClick();
      this.render(false);
    } else {
      soundManager.playClick();
    }
  }

  private quickPay(): void {
    if (!this.active) return;
    this.callbacks.onQuickPay(this.active.id);
  }

  private confirmChange(): void {
    if (!this.active) return;
    const id = this.active.id;
    const result = this.callbacks.onSubmitChange(id, this.givenAmount);
    if (result.ok) return;
    const feedback = this.describeDiff(result.diff);
    this.applyFeedback(feedback.text, feedback.tone === 'ok' ? 'warn' : feedback.tone, true);
  }

  private describeDiff(diff: number): { text: string; tone: FeedbackTone } {
    if (diff === 0) return { text: 'Exact!', tone: 'ok' };
    if (diff < 0) return { text: `Add $${-diff} more`, tone: 'info' };
    return { text: `$${diff} too high`, tone: 'warn' };
  }

  private applyFeedback(text: string, tone: FeedbackTone, shake: boolean): void {
    const key = `${text}:${tone}`;
    this.feedbackEl.textContent = text;
    this.feedbackEl.dataset.tone = tone;
    if (key !== this.lastFeedbackKey || shake) {
      this.lastFeedbackKey = key;
      if (shake) {
        this.feedbackEl.classList.remove('is-shake');
        this.lcdEl.classList.remove('is-wrong');
        void this.feedbackEl.offsetWidth;
        this.feedbackEl.classList.add('is-shake');
        this.lcdEl.classList.add('is-wrong');
        window.setTimeout(() => {
          this.lcdEl.classList.remove('is-wrong');
        }, 420);
      }
    }
  }

  private render(force: boolean): void {
    const checkout = this.active;
    if (!checkout) return;
    const comboBonus = checkout.comboBonusIncluded ?? 0;
    const comboMult = checkout.comboMultiplier ?? 1;
    const key = [
      checkout.id,
      checkout.orderLabel,
      checkout.billDue,
      checkout.cashTendered,
      checkout.changeDue,
      checkout.perfectBonusIncluded,
      comboBonus,
      comboMult,
      this.givenAmount,
      this.pendingCount,
    ].join('|');
    if (!force && key === this.lastRenderKey) return;
    this.lastRenderKey = key;

    this.orderLabelEl.textContent = checkout.orderLabel;
    this.perfectChipEl.hidden = checkout.perfectBonusIncluded <= 0;
    if (comboBonus > 0) {
      this.comboChipEl.hidden = false;
      this.comboChipEl.textContent = `${comboMult}x Combo +$${comboBonus}`;
      this.comboChipEl.title = `${comboMult}x streak combo tip included in Order Total`;
    } else {
      this.comboChipEl.hidden = true;
    }
    this.subtitleEl.textContent =
      this.pendingCount > 1
        ? `Checkout counter · ${this.pendingCount} guests waiting`
        : 'Checkout counter';

    this.orderTotalEl.textContent = `$${checkout.billDue}`;
    this.customerPaidEl.textContent = `$${checkout.cashTendered}`;
    this.changeDueEl.textContent = `$${checkout.changeDue}`;
    this.yourChangeEl.textContent = `$${this.givenAmount}`;

    const exact = this.givenAmount === checkout.changeDue;
    const live = this.describeDiff(this.givenAmount - checkout.changeDue);
    this.applyFeedback(live.text, live.tone, false);

    this.changeBtn.classList.toggle('is-ready', exact);
    this.changeBtn.setAttribute('aria-disabled', exact ? 'false' : 'true');
    this.quickSubEl.textContent = `$${checkout.billDue} · no bonus`;
    this.clearBtn.classList.toggle('has-value', this.givenAmount > 0);
  }

  private readonly handleKeyDown = (e: KeyboardEvent): void => {
    if (!this.isOpen() || !this.active) return;
    const target = e.target;
    if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement) return;
    const code = e.code;

    if (code === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      soundManager.playClick();
      this.callbacks.onClose();
      return;
    }

    const digitMap: Record<string, number> = {
      Digit1: 0,
      Numpad1: 0,
      Digit2: 1,
      Numpad2: 1,
      Digit3: 2,
      Numpad3: 2,
      Digit4: 3,
      Numpad4: 3,
    };
    if (code in digitMap) {
      const idx = digitMap[code] ?? -1;
      const amount = REGISTER_BILL_DENOMINATIONS[idx];
      if (amount !== undefined) {
        e.preventDefault();
        this.addBill(amount);
      }
      return;
    }

    if (code === 'Backspace' || code === 'KeyC') {
      e.preventDefault();
      this.clearChange();
      return;
    }

    if (code === 'Enter' || code === 'NumpadEnter') {
      e.preventDefault();
      this.confirmChange();
    }
  };

  public destroy(): void {
    window.removeEventListener('keydown', this.handleKeyDown);
    this.backdrop.remove();
  }
}
