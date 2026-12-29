/**
 * Step 16: Unified monetization & Poki SDK adapter.
 *
 * The service is provider-safe: when `window.PokiSDK` is present and
 * initialized it forwards lifecycle and ad calls to Poki. Outside Poki
 * (local dev, Cloudflare preview, tests) it never injects external scripts
 * and instead runs a compact 3-second simulated countdown modal so reward
 * flows can be exercised end to end.
 *
 * Every ad invocation pauses gameplay/input and mutes audio through the
 * supplied (and/or default) callbacks before the break starts, then restores
 * both in `finally` regardless of success, skip, or SDK failure. Rewarded
 * results only report `success === true` when the ad provider explicitly
 * confirms completion.
 */

export type RewardType =
  | 'double_day_profit'
  | 'speed_boost'
  | 'emergency_restock'
  | 'cash_bonus';

export const REWARD_TYPES: readonly RewardType[] = [
  'double_day_profit',
  'speed_boost',
  'emergency_restock',
  'cash_bonus',
];

export const REWARD_LABELS: Record<RewardType, string> = {
  double_day_profit: 'Double Day Profit',
  speed_boost: 'Speed Boost',
  emergency_restock: 'Emergency Restock',
  cash_bonus: 'Cash Bonus',
};

export interface AdCallbacks {
  onPause?: () => void;
  onResume?: () => void;
  onMuteChange?: (muted: boolean) => void;
}

export type AdProvider = 'poki' | 'simulated' | 'blocked';

export interface CommercialBreakResult {
  completed: boolean;
  provider: AdProvider;
  reason?: 'error' | 'in-progress' | 'skipped';
}

export interface RewardedAdResult {
  success: boolean;
  rewardType: RewardType;
  provider: AdProvider;
  reason?: 'error' | 'in-progress' | 'skipped';
}

interface PokiSdkLike {
  init?: () => unknown;
  gameLoadingFinished?: () => void;
  gameplayStart?: () => void;
  gameplayStop?: () => void;
  commercialBreak?: (onStart?: () => void) => unknown;
  rewardedBreak?: (onStart?: () => void) => unknown;
}

interface SimulatedAdRequest {
  kind: 'commercial' | 'rewarded';
  rewardType: RewardType | null;
}

const SIMULATED_AD_DURATION_MS = 3000;

function getPokiSdk(): PokiSdkLike | null {
  if (typeof window === 'undefined') return null;
  const sdk = (window as Window & { PokiSDK?: unknown }).PokiSDK;
  if (!sdk || (typeof sdk !== 'object' && typeof sdk !== 'function')) {
    return null;
  }
  return sdk as PokiSdkLike;
}

function isInitFailureResult(result: unknown): boolean {
  return Boolean(
    result &&
      typeof result === 'object' &&
      'success' in result &&
      (result as { success?: unknown }).success === false,
  );
}

function isAdFailureResult(result: unknown): boolean {
  if (result === false) return true;
  return Boolean(
    result &&
      typeof result === 'object' &&
      'success' in result &&
      (result as { success?: unknown }).success === false,
  );
}

/**
 * Strictly extracts a rewarded-ad success flag. Only an explicit boolean
 * `true` or an object with `success: true` / `withReward: true` counts.
 * Truthy non-boolean values never grant a reward.
 */
function extractRewardedSuccess(result: unknown): boolean {
  if (result === true) return true;
  if (result && typeof result === 'object') {
    const record = result as { success?: unknown; withReward?: unknown };
    if (record.success === true || record.withReward === true) return true;
  }
  return false;
}

export class MonetizationService {
  private initPromise: Promise<boolean> | null = null;
  private pokiReady = false;
  private gameplayActive = false;
  private adInProgress = false;
  private defaultCallbacks: AdCallbacks = {};

  private adModal: HTMLElement | null = null;
  private adTitleEl: HTMLElement | null = null;
  private adCopyEl: HTMLElement | null = null;
  private adCountEl: HTMLElement | null = null;
  private adRewardEl: HTMLElement | null = null;
  private adProgressEl: HTMLElement | null = null;
  private adSkipBtn: HTMLButtonElement | null = null;
  private activeAdCancel: (() => void) | null = null;
  private adModalBuilt = false;

  /** Default callbacks wired once at boot (engine pause + audio mute). */
  public setDefaultCallbacks(callbacks: AdCallbacks): void {
    this.defaultCallbacks = { ...callbacks };
  }

  public isPokiAvailable(): boolean {
    return this.pokiReady && getPokiSdk() !== null;
  }

  public isAdInProgress(): boolean {
    return this.adInProgress;
  }

  /**
   * Initializes PokiSDK when present. Never rejects and never blocks startup;
   * resolves `true` when the Poki SDK is ready for lifecycle/ad calls.
   */
  public init(): Promise<boolean> {
    if (this.initPromise) return this.initPromise;

    const sdk = getPokiSdk();
    if (!sdk) {
      this.pokiReady = false;
      return Promise.resolve(false);
    }

    const pending = this.initializeSdk(sdk);
    this.initPromise = pending;
    void pending.then((ready) => {
      // Allow a later retry if a host-provided SDK failed transiently, while
      // keeping startup resolution non-blocking and rejection-free.
      if (!ready && this.initPromise === pending) {
        this.initPromise = null;
      }
    });
    return pending;
  }

  private async initializeSdk(sdk: PokiSdkLike): Promise<boolean> {
    try {
      if (typeof sdk.init === 'function') {
        const result = await Promise.resolve(sdk.init());
        if (isInitFailureResult(result)) {
          this.pokiReady = false;
          return false;
        }
      }
      this.pokiReady = true;
      return true;
    } catch {
      this.pokiReady = false;
      return false;
    }
  }

  public gameLoadingFinished(): void {
    const sdk = this.getReadyPokiSdk();
    if (!sdk || typeof sdk.gameLoadingFinished !== 'function') return;
    try {
      sdk.gameLoadingFinished();
    } catch {
      // Provider errors must never break the host game.
    }
  }

  public gameplayStart(): void {
    this.gameplayActive = true;
    this.invokePokiGameplay('gameplayStart');
  }

  public gameplayStop(): void {
    this.gameplayActive = false;
    this.invokePokiGameplay('gameplayStop');
  }

  public async showCommercialBreak(callbacks?: AdCallbacks): Promise<CommercialBreakResult> {
    if (this.adInProgress) {
      return { completed: false, provider: 'blocked', reason: 'in-progress' };
    }
    this.adInProgress = true;
    const wasGameplayActive = this.gameplayActive;
    let provider: AdProvider = 'simulated';
    let completed = false;
    let reason: 'error' | 'skipped' | undefined;

    try {
      await this.init();
      const sdk = this.getReadyPokiSdk();
      const commercialBreak =
        sdk && typeof sdk.commercialBreak === 'function'
          ? sdk.commercialBreak.bind(sdk)
          : null;
      const canUsePoki = commercialBreak !== null;
      provider = canUsePoki ? 'poki' : 'simulated';

      this.enterAd(callbacks);
      if (wasGameplayActive) this.invokePokiGameplay('gameplayStop');

      if (commercialBreak) {
        try {
          const raw = await Promise.resolve(
            commercialBreak(() => {
              // Gameplay is already paused/muted before invoking the break.
            }),
          );
          completed = !isAdFailureResult(raw);
          if (!completed) reason = 'error';
        } catch {
          completed = false;
          reason = 'error';
        }
      } else {
        completed = await this.runSimulatedAd({ kind: 'commercial', rewardType: null });
        if (!completed) reason = 'skipped';
      }
    } catch {
      completed = false;
      reason = 'error';
    } finally {
      if (wasGameplayActive) {
        this.gameplayActive = true;
        this.invokePokiGameplay('gameplayStart');
      }
      this.exitAd(callbacks);
      this.adInProgress = false;
    }

    const result: CommercialBreakResult = { completed: completed === true, provider };
    if (reason) result.reason = reason;
    return result;
  }

  public async showRewardedAd(
    rewardType: RewardType,
    callbacks?: AdCallbacks,
  ): Promise<RewardedAdResult> {
    if (this.adInProgress) {
      return { success: false, rewardType, provider: 'blocked', reason: 'in-progress' };
    }
    this.adInProgress = true;
    const wasGameplayActive = this.gameplayActive;
    let provider: AdProvider = 'simulated';
    let success = false;
    let reason: 'error' | 'skipped' | undefined;

    try {
      await this.init();
      const sdk = this.getReadyPokiSdk();
      const rewardedBreak =
        sdk && typeof sdk.rewardedBreak === 'function' ? sdk.rewardedBreak.bind(sdk) : null;
      const canUsePoki = rewardedBreak !== null;
      provider = canUsePoki ? 'poki' : 'simulated';

      this.enterAd(callbacks);
      if (wasGameplayActive) this.invokePokiGameplay('gameplayStop');

      if (rewardedBreak) {
        try {
          const raw = await Promise.resolve(
            rewardedBreak(() => {
              // Gameplay is already paused/muted before invoking the break.
            }),
          );
          success = extractRewardedSuccess(raw) === true;
          if (!success) reason = 'skipped';
        } catch {
          success = false;
          reason = 'error';
        }
      } else {
        success = (await this.runSimulatedAd({ kind: 'rewarded', rewardType })) === true;
        if (!success) reason = 'skipped';
      }
    } catch {
      success = false;
      reason = 'error';
    } finally {
      if (wasGameplayActive) {
        this.gameplayActive = true;
        this.invokePokiGameplay('gameplayStart');
      }
      this.exitAd(callbacks);
      this.adInProgress = false;
    }

    const result: RewardedAdResult = {
      success: success === true,
      rewardType,
      provider,
    };
    if (reason) result.reason = reason;
    return result;
  }

  private getReadyPokiSdk(): PokiSdkLike | null {
    if (!this.pokiReady) return null;
    return getPokiSdk();
  }

  private invokePokiGameplay(method: 'gameplayStart' | 'gameplayStop'): void {
    const sdk = this.getReadyPokiSdk();
    if (!sdk) return;
    const fn = sdk[method];
    if (typeof fn !== 'function') return;
    try {
      fn.call(sdk);
    } catch {
      // Provider errors must never break the host game.
    }
  }

  private enterAd(callbacks?: AdCallbacks): void {
    this.invokeSimple(this.defaultCallbacks.onPause);
    if (callbacks?.onPause && callbacks.onPause !== this.defaultCallbacks.onPause) {
      this.invokeSimple(callbacks.onPause);
    }
    this.invokeMuteChange(true, callbacks);
  }

  private exitAd(callbacks?: AdCallbacks): void {
    this.invokeMuteChange(false, callbacks);
    this.invokeSimple(this.defaultCallbacks.onResume);
    if (callbacks?.onResume && callbacks.onResume !== this.defaultCallbacks.onResume) {
      this.invokeSimple(callbacks.onResume);
    }
  }

  private invokeMuteChange(muted: boolean, callbacks?: AdCallbacks): void {
    const defaultFn = this.defaultCallbacks.onMuteChange;
    if (defaultFn) {
      try {
        defaultFn(muted);
      } catch {
        // Isolate callback errors so ad cleanup always finishes.
      }
    }
    const extraFn = callbacks?.onMuteChange;
    if (extraFn && extraFn !== defaultFn) {
      try {
        extraFn(muted);
      } catch {
        // Isolate callback errors so ad cleanup always finishes.
      }
    }
  }

  private invokeSimple(fn: (() => void) | undefined): void {
    if (!fn) return;
    try {
      fn();
    } catch {
      // Isolate callback errors so ad cleanup always finishes.
    }
  }

  private ensureAdModal(): HTMLElement | null {
    if (this.adModal) return this.adModal;
    if (typeof document === 'undefined' || !document.body) return null;

    const backdrop = document.createElement('div');
    backdrop.className = 'ad-break-backdrop';
    backdrop.hidden = true;
    backdrop.innerHTML = `
      <section class="ad-break-card" role="dialog" aria-modal="true" aria-labelledby="ad-break-title" aria-describedby="ad-break-copy" tabindex="-1">
        <div class="ad-break-topline">
          <span class="ad-break-badge">Simulated Ad</span>
          <span class="ad-break-provider">Poki SDK not active</span>
        </div>
        <div class="ad-break-icon" aria-hidden="true">🎬</div>
        <h2 class="ad-break-title" id="ad-break-title" data-r="title">Sponsored Break</h2>
        <p class="ad-break-copy" id="ad-break-copy" data-r="copy">Your café is briefly paused.</p>
        <div class="ad-break-countdown-row">
          <div class="ad-break-countdown" aria-live="polite" aria-label="Countdown seconds remaining">
            <span class="ad-break-count" data-r="count">3</span>
            <small>sec</small>
          </div>
          <span class="ad-break-reward" data-r="reward" hidden></span>
        </div>
        <div class="ad-break-progress" aria-hidden="true">
          <span class="ad-break-progress-fill" data-r="progress"></span>
        </div>
        <div class="ad-break-actions">
          <button type="button" class="ad-break-skip-btn" data-r="skip">Skip</button>
        </div>
      </section>
    `;
    document.body.appendChild(backdrop);

    this.adModal = backdrop;
    this.adTitleEl = backdrop.querySelector<HTMLElement>('[data-r="title"]');
    this.adCopyEl = backdrop.querySelector<HTMLElement>('[data-r="copy"]');
    this.adCountEl = backdrop.querySelector<HTMLElement>('[data-r="count"]');
    this.adRewardEl = backdrop.querySelector<HTMLElement>('[data-r="reward"]');
    this.adProgressEl = backdrop.querySelector<HTMLElement>('[data-r="progress"]');
    this.adSkipBtn = backdrop.querySelector<HTMLButtonElement>('[data-r="skip"]');
    this.adModalBuilt = true;

    if (this.adSkipBtn) {
      this.adSkipBtn.addEventListener('click', () => {
        this.activeAdCancel?.();
      });
    }
    return backdrop;
  }

  private runSimulatedAd(request: SimulatedAdRequest): Promise<boolean> {
    const modal = this.ensureAdModal();
    if (!modal || !this.adModalBuilt) {
      return Promise.resolve(false);
    }

    const card = modal.querySelector<HTMLElement>('.ad-break-card');
    const isRewarded = request.kind === 'rewarded';
    const rewardLabel = request.rewardType ? REWARD_LABELS[request.rewardType] : '';
    if (this.adTitleEl) {
      this.adTitleEl.textContent = isRewarded ? 'Rewarded Break' : 'Sponsored Break';
    }
    if (this.adCopyEl) {
      this.adCopyEl.textContent = isRewarded
        ? `Watching a simulated 3-second preview to unlock ${rewardLabel}.`
        : 'Quick simulated break — your café is paused.';
    }
    if (this.adRewardEl) {
      this.adRewardEl.textContent = rewardLabel;
      this.adRewardEl.hidden = !isRewarded;
    }
    if (this.adSkipBtn) {
      this.adSkipBtn.textContent = isRewarded ? 'Skip Reward' : 'Skip Ad';
    }
    if (this.adCountEl) this.adCountEl.textContent = '3';
    if (this.adProgressEl) this.adProgressEl.style.transform = 'scaleX(0)';

    modal.dataset.adKind = request.kind;
    modal.hidden = false;

    const previousFocus =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    if (card) {
      try {
        card.focus({ preventScroll: true });
      } catch {
        // Focus is a non-critical enhancement.
      }
    }

    return new Promise<boolean>((resolve) => {
      let settled = false;
      let timerId = 0;
      const startedAt = performance.now();

      const finish = (success: boolean): void => {
        if (settled) return;
        settled = true;
        if (timerId) {
          window.clearInterval(timerId);
          timerId = 0;
        }
        window.removeEventListener('keydown', onKeyDown, true);
        this.activeAdCancel = null;
        modal.hidden = true;
        if (previousFocus && previousFocus.isConnected) {
          try {
            previousFocus.focus({ preventScroll: true });
          } catch {
            // Ignore focus restoration errors.
          }
        }
        resolve(success === true);
      };

      const onKeyDown = (e: KeyboardEvent): void => {
        // Keep game controls (and Escape modal closers) from firing behind the ad.
        e.stopImmediatePropagation();
        if (e.key === 'Escape' || e.code === 'Escape') {
          e.preventDefault();
          finish(false);
        }
      };

      const update = (): void => {
        if (settled) return;
        const elapsed = Math.max(0, performance.now() - startedAt);
        const remaining = Math.max(0, SIMULATED_AD_DURATION_MS - elapsed);
        const count = Math.ceil(remaining / 1000);
        if (this.adCountEl) {
          this.adCountEl.textContent = String(count);
        }
        if (this.adProgressEl) {
          const ratio = Math.min(1, elapsed / SIMULATED_AD_DURATION_MS);
          this.adProgressEl.style.transform = `scaleX(${ratio.toFixed(4)})`;
        }
        if (remaining <= 0) {
          finish(true);
        }
      };

      this.activeAdCancel = () => finish(false);
      window.addEventListener('keydown', onKeyDown, true);
      timerId = window.setInterval(update, 50);
      update();
    });
  }
}

let sharedMonetizationService: MonetizationService | null = null;

export function getMonetizationService(): MonetizationService {
  if (!sharedMonetizationService) {
    sharedMonetizationService = new MonetizationService();
  }
  return sharedMonetizationService;
}
