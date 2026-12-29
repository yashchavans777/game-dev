import { getAvatarPreset } from '../game/authCloud.ts';
import type { CharacterGender, CloudSyncState, GamerProfile } from '../game/types.ts';

export interface StartOverlayCallbacks {
  onLivePreviewChange: (cafeName: string, gender: CharacterGender) => void;
  onStart: (cafeName: string, gender: CharacterGender, resetProgress: boolean) => void;
  onOpenProfile: () => void;
}

export class StartOverlay {
  public readonly element: HTMLElement;
  private readonly nameInput: HTMLInputElement;
  private readonly maleBtn: HTMLButtonElement;
  private readonly femaleBtn: HTMLButtonElement;
  private readonly continueBtn: HTMLButtonElement;
  private readonly newBtn: HTMLButtonElement;
  private readonly profileChipBtn: HTMLButtonElement;
  private readonly profileAvatarEl: HTMLElement;
  private readonly profileNameEl: HTMLElement;
  private readonly profileStatusTextEl: HTMLElement;
  private readonly profileDotEl: HTMLElement;
  private readonly profileActionEl: HTMLElement;
  private selectedGender: CharacterGender;
  private readonly callbacks: StartOverlayCallbacks;

  constructor(
    parent: HTMLElement,
    initialName: string,
    initialGender: CharacterGender,
    hasSave: boolean,
    callbacks: StartOverlayCallbacks,
  ) {
    this.selectedGender = initialGender;
    this.callbacks = callbacks;

    this.element = document.createElement('section');
    this.element.className = 'start-overlay';
    this.element.innerHTML = `
      <div class="start-card">
        <div class="start-card-top">
          <div class="eyebrow">3D Café Startup &amp; Management</div>
          <button type="button" class="profile-chip start-profile-chip" data-role="profile-chip" title="Profile, Sign-In &amp; Cloud Save">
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
        <h1 class="brand-title">Build Your Café</h1>
        <p class="start-sub">
          Choose your founder, name your storefront, serve downstairs guests, and expand upstairs from your Manager's Office PC.
        </p>

        <div class="field-group">
          <label class="field-label" for="cafe-name-input">Café Name (live storefront sign)</label>
          <input
            id="cafe-name-input"
            class="text-input"
            type="text"
            maxlength="26"
            placeholder="e.g., Oak & Ember Café"
          />
        </div>

        <div class="field-group">
          <span class="field-label">Choose Founder Character</span>
          <div class="gender-grid">
            <button type="button" class="gender-card" data-gender="male">
              <span class="gender-avatar male-avatar" aria-hidden="true">M</span>
              <span class="gender-meta">
                <strong>Male</strong>
                <small>Teal Apron &amp; Short Crop</small>
              </span>
            </button>
            <button type="button" class="gender-card" data-gender="female">
              <span class="gender-avatar female-avatar" aria-hidden="true">F</span>
              <span class="gender-meta">
                <strong>Female</strong>
                <small>Amber Apron &amp; Ponytail</small>
              </span>
            </button>
          </div>
        </div>

        <div class="start-actions">
          <button type="button" class="primary-btn" data-role="continue-btn">
            ${hasSave ? 'Continue Café' : 'Open Café'}
          </button>
          <button type="button" class="secondary-btn" data-role="new-btn" ${hasSave ? '' : 'hidden'}>
            New Startup
          </button>
        </div>
      </div>
    `;

    parent.appendChild(this.element);

    const input = this.element.querySelector<HTMLInputElement>('#cafe-name-input');
    const maleBtn = this.element.querySelector<HTMLButtonElement>('[data-gender="male"]');
    const femaleBtn = this.element.querySelector<HTMLButtonElement>('[data-gender="female"]');
    const continueBtn = this.element.querySelector<HTMLButtonElement>('[data-role="continue-btn"]');
    const newBtn = this.element.querySelector<HTMLButtonElement>('[data-role="new-btn"]');
    const profileChipBtn = this.element.querySelector<HTMLButtonElement>('[data-role="profile-chip"]');
    const profileAvatarEl = this.element.querySelector<HTMLElement>('[data-r="profile-avatar"]');
    const profileNameEl = this.element.querySelector<HTMLElement>('[data-r="profile-name"]');
    const profileStatusTextEl = this.element.querySelector<HTMLElement>('[data-r="profile-status-text"]');
    const profileDotEl = this.element.querySelector<HTMLElement>('[data-r="profile-dot"]');
    const profileActionEl = this.element.querySelector<HTMLElement>('[data-r="profile-action"]');

    if (
      !input ||
      !maleBtn ||
      !femaleBtn ||
      !continueBtn ||
      !newBtn ||
      !profileChipBtn ||
      !profileAvatarEl ||
      !profileNameEl ||
      !profileStatusTextEl ||
      !profileDotEl ||
      !profileActionEl
    ) {
      throw new Error('StartOverlay missing required elements.');
    }

    this.nameInput = input;
    this.maleBtn = maleBtn;
    this.femaleBtn = femaleBtn;
    this.continueBtn = continueBtn;
    this.newBtn = newBtn;
    this.profileChipBtn = profileChipBtn;
    this.profileAvatarEl = profileAvatarEl;
    this.profileNameEl = profileNameEl;
    this.profileStatusTextEl = profileStatusTextEl;
    this.profileDotEl = profileDotEl;
    this.profileActionEl = profileActionEl;
    this.nameInput.value = initialName;

    this.syncGenderButtons();

    this.nameInput.addEventListener('input', () => {
      this.callbacks.onLivePreviewChange(this.nameInput.value, this.selectedGender);
    });

    this.maleBtn.addEventListener('click', () => {
      this.selectedGender = 'male';
      this.syncGenderButtons();
      this.callbacks.onLivePreviewChange(this.nameInput.value, this.selectedGender);
    });

    this.femaleBtn.addEventListener('click', () => {
      this.selectedGender = 'female';
      this.syncGenderButtons();
      this.callbacks.onLivePreviewChange(this.nameInput.value, this.selectedGender);
    });

    this.continueBtn.addEventListener('click', () => {
      this.callbacks.onStart(this.nameInput.value, this.selectedGender, false);
    });

    this.newBtn.addEventListener('click', () => {
      this.callbacks.onStart(this.nameInput.value, this.selectedGender, true);
    });

    this.profileChipBtn.addEventListener('click', () => {
      this.callbacks.onOpenProfile();
    });
  }

  private syncGenderButtons(): void {
    this.maleBtn.classList.toggle('is-selected', this.selectedGender === 'male');
    this.femaleBtn.classList.toggle('is-selected', this.selectedGender === 'female');
  }

  public refresh(initialName: string, initialGender: CharacterGender, hasSave: boolean): void {
    if (document.activeElement !== this.nameInput) {
      this.nameInput.value = initialName;
    }
    this.selectedGender = initialGender;
    this.syncGenderButtons();
    this.continueBtn.textContent = hasSave ? 'Continue Café' : 'Open Café';
    this.newBtn.hidden = !hasSave;
  }

  public updateProfile(profile: GamerProfile, sync: CloudSyncState): void {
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
                : profile.provider === 'google'
                  ? 'Local'
                  : 'Local';
    this.profileStatusTextEl.textContent = statusLabel;
    this.profileDotEl.dataset.status = sync.status;
    this.profileActionEl.textContent = profile.provider === 'google' ? 'Account' : 'Sign in';
    this.profileChipBtn.dataset.provider = profile.provider;
    this.profileChipBtn.title = `${profile.displayName} · ${sync.message}`;
  }

  public setVisible(visible: boolean): void {
    if (!visible) {
      this.nameInput.blur();
    }
    this.element.hidden = !visible;
  }

  public destroy(): void {
    this.element.remove();
  }
}
