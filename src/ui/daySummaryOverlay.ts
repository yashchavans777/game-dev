import type { DaySummary } from '../game/types.ts';

export class DaySummaryOverlay {
  private readonly backdrop: HTMLElement;
  private readonly dayTitleEl: HTMLElement;
  private readonly servedEl: HTMLElement;
  private readonly happyEl: HTMLElement;
  private readonly unhappyEl: HTMLElement;
  private readonly tipsEl: HTMLElement;
  private readonly netEl: HTMLElement;
  private readonly revExpEl: HTMLElement;
  private readonly xpTextEl: HTMLElement;
  private readonly xpFillEl: HTMLElement;
  private readonly nextBtn: HTMLButtonElement;
  private readonly doubleBtn: HTMLButtonElement;
  private readonly doubleTitleEl: HTMLElement;
  private readonly doubleSubEl: HTMLElement;
  private readonly onDoubleProfit: () => void;
  private lastSummary: DaySummary | null = null;
  private rewardPending = false;

  constructor(parent: HTMLElement, onStartNextDay: () => void, onDoubleProfit: () => void = () => {}) {
    this.onDoubleProfit = onDoubleProfit;
    this.backdrop = document.createElement('div');
    this.backdrop.className = 'day-summary-backdrop';
    this.backdrop.hidden = true;

    this.backdrop.innerHTML = `
      <section class="day-summary-card" role="dialog" aria-modal="true" aria-label="End of Day Summary">
        <div class="eyebrow">Shift Complete</div>
        <h2 class="day-summary-title" data-role="day-title">Day 01 Summary</h2>

        <div class="summary-stats-grid">
          <div class="sum-cell">
            <span class="kpi-label">Served</span>
            <strong data-role="served">0</strong>
          </div>
          <div class="sum-cell">
            <span class="kpi-label">Happy</span>
            <strong class="sum-good" data-role="happy">0</strong>
          </div>
          <div class="sum-cell">
            <span class="kpi-label">Unhappy</span>
            <strong class="sum-bad" data-role="unhappy">0</strong>
          </div>
          <div class="sum-cell">
            <span class="kpi-label">Tips</span>
            <strong class="sum-amber" data-role="tips">$0</strong>
          </div>
        </div>

        <div class="summary-profit-box">
          <div>
            <span class="kpi-label">Net Profit</span>
            <strong class="sum-net" data-role="net">$0</strong>
          </div>
          <small data-role="rev-exp">Rev $0 · Exp $0</small>
        </div>

        <button type="button" class="summary-double-btn" data-role="double-profit-btn">
          <span class="summary-double-ico" aria-hidden="true">⚡</span>
          <span class="summary-double-copy">
            <strong data-role="double-profit-title">2x Profit — Watch Ad</strong>
            <small data-role="double-profit-sub">Double today's net profit · once per day</small>
          </span>
        </button>

        <div class="summary-xp-box">
          <div class="summary-xp-top">
            <span data-role="xp-text">Lv. 1 · +0 XP today</span>
          </div>
          <div class="xp-track">
            <div class="xp-fill" data-role="xp-fill"></div>
          </div>
        </div>

        <button type="button" class="primary-btn" data-role="next-day-btn">Start Next Day</button>
      </section>
    `;

    parent.appendChild(this.backdrop);

    this.dayTitleEl = this.req('[data-role="day-title"]');
    this.servedEl = this.req('[data-role="served"]');
    this.happyEl = this.req('[data-role="happy"]');
    this.unhappyEl = this.req('[data-role="unhappy"]');
    this.tipsEl = this.req('[data-role="tips"]');
    this.netEl = this.req('[data-role="net"]');
    this.revExpEl = this.req('[data-role="rev-exp"]');
    this.xpTextEl = this.req('[data-role="xp-text"]');
    this.xpFillEl = this.req('[data-role="xp-fill"]');

    const btn = this.backdrop.querySelector<HTMLButtonElement>('[data-role="next-day-btn"]');
    if (!btn) throw new Error('Missing next-day-btn in DaySummaryOverlay');
    this.nextBtn = btn;
    this.nextBtn.addEventListener('click', onStartNextDay);

    const doubleBtn = this.backdrop.querySelector<HTMLButtonElement>('[data-role="double-profit-btn"]');
    if (!doubleBtn) throw new Error('Missing double-profit-btn in DaySummaryOverlay');
    this.doubleBtn = doubleBtn;
    this.doubleTitleEl = this.req('[data-role="double-profit-title"]');
    this.doubleSubEl = this.req('[data-role="double-profit-sub"]');
    this.doubleBtn.addEventListener('click', () => {
      if (this.rewardPending || this.doubleBtn.disabled) return;
      this.onDoubleProfit();
    });
  }

  public setRewardPending(pending: boolean): void {
    if (this.rewardPending === pending) return;
    this.rewardPending = pending;
    this.syncDoubleButton();
  }

  private syncDoubleButton(): void {
    const summary = this.lastSummary;
    if (!summary) {
      this.doubleBtn.disabled = true;
      return;
    }
    const claimed = Boolean(summary.profitDoubled);
    const canDouble = summary.netProfit > 0;
    this.doubleBtn.classList.toggle('is-claimed', claimed);
    this.doubleBtn.classList.toggle('is-pending', this.rewardPending);
    if (claimed) {
      this.doubleBtn.disabled = true;
      this.doubleTitleEl.textContent = '2x Profit Claimed ✓';
      this.doubleSubEl.textContent =
        (summary.profitBonus ?? 0) > 0
          ? `+$${summary.profitBonus} bonus added to your cash`
          : 'Reward already claimed for this day';
      this.doubleBtn.setAttribute('aria-label', '2x day profit reward claimed');
    } else if (!canDouble) {
      this.doubleBtn.disabled = true;
      this.doubleTitleEl.textContent = '2x Profit Unavailable';
      this.doubleSubEl.textContent = 'No net profit to double today';
      this.doubleBtn.setAttribute('aria-label', '2x day profit unavailable: no profit');
    } else if (this.rewardPending) {
      this.doubleBtn.disabled = true;
      this.doubleTitleEl.textContent = 'Loading Reward Ad…';
      this.doubleSubEl.textContent = `Double today's net profit for +$${Math.max(0, Math.round(summary.netProfit))}`;
      this.doubleBtn.setAttribute('aria-label', 'Loading rewarded ad');
    } else {
      this.doubleBtn.disabled = false;
      this.doubleTitleEl.textContent = `2x Profit — Watch Ad (+$${Math.max(0, Math.round(summary.netProfit))})`;
      this.doubleSubEl.textContent = "Double today's net profit · once per day";
      this.doubleBtn.setAttribute(
        'aria-label',
        `Watch ad to double today's profit for a $${Math.max(0, Math.round(summary.netProfit))} bonus`,
      );
    }
  }

  private req(selector: string): HTMLElement {
    const el = this.backdrop.querySelector<HTMLElement>(selector);
    if (!el) throw new Error(`Missing DaySummaryOverlay element: ${selector}`);
    return el;
  }

  public update(summary: DaySummary | null): void {
    this.lastSummary = summary;
    if (!summary) {
      this.backdrop.hidden = true;
      return;
    }

    this.backdrop.hidden = false;
    this.dayTitleEl.textContent = `Day ${String(summary.dayNumber).padStart(2, '0')} Summary`;
    this.servedEl.textContent = String(summary.ordersServed);
    this.happyEl.textContent = String(summary.happyGuests);
    this.unhappyEl.textContent = String(summary.unhappyGuests);
    this.tipsEl.textContent = `$${summary.tips}`;
    this.netEl.textContent = `${summary.netProfit >= 0 ? '+' : '-'}$${Math.abs(summary.netProfit)}`;
    this.netEl.classList.toggle('sum-bad', summary.netProfit < 0);
    this.revExpEl.textContent = `Rev $${summary.revenue} · Exp $${summary.expenses}`;
    this.xpTextEl.textContent = `Lv. ${summary.level} (${summary.xp}/${summary.xpToNext} XP) · +${summary.xpEarned} XP today`;
    const pct = summary.xpToNext > 0 ? Math.min(100, Math.round((summary.xp / summary.xpToNext) * 100)) : 0;
    this.xpFillEl.style.width = `${pct}%`;
    this.syncDoubleButton();
  }

  public destroy(): void {
    this.backdrop.remove();
  }
}
