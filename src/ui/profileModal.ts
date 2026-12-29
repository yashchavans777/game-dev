import { AVATAR_PRESETS, getAvatarPreset, type ProfileCloudManager } from '../game/authCloud.ts';
import { soundManager } from '../game/audio.ts';
import type { CloudSyncState, GamerProfile } from '../game/types.ts';

export interface ProfileModalCallbacks {
  onClose: () => void;
  onRequestSync: () => void;
}

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function formatTime(ms: number | null): string {
  if (!ms || !Number.isFinite(ms)) return 'Never';
  return new Date(ms).toLocaleString([], {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function statusLabel(status: CloudSyncState['status']): string {
  switch (status) {
    case 'synced':
      return 'Synced';
    case 'syncing':
      return 'Syncing…';
    case 'offline':
      return 'Offline';
    case 'conflict':
      return 'Conflict';
    case 'error':
      return 'Sync Error';
    default:
      return 'Local';
  }
}

function avatarStyle(avatarId: string): string {
  const preset = getAvatarPreset(avatarId);
  return `background-color:${preset.color};background-image:linear-gradient(180deg, ${preset.color}, color-mix(in srgb, ${preset.color} 62%, #170c07));`;
}

export class ProfileModal {
  private readonly backdrop: HTMLElement;
  private readonly manager: ProfileCloudManager;
  private readonly callbacks: ProfileModalCallbacks;
  private readonly activeAvatarEl: HTMLElement;
  private readonly activeNameEl: HTMLElement;
  private readonly activeMetaEl: HTMLElement;
  private readonly syncPillEl: HTMLElement;
  private readonly syncLabelEl: HTMLElement;
  private readonly syncMessageEl: HTMLElement;
  private readonly providerPillEl: HTMLElement;
  private readonly googleConfigPillEl: HTMLElement;
  private readonly conflictEl: HTMLElement;
  private readonly conflictTextEl: HTMLElement;
  private readonly nameInput: HTMLInputElement;
  private readonly avatarPickerEl: HTMLElement;
  private readonly authAreaEl: HTMLElement;
  private readonly profileListEl: HTMLElement;
  private readonly profileCountEl: HTMLElement;
  private readonly syncBtnEl: HTMLButtonElement;
  private readonly resetBtnEl: HTMLButtonElement;
  private readonly cloudNoteEl: HTMLElement;
  private readonly actionNoteEl: HTMLElement;
  private draftProfileId = '';
  private draftName = '';
  private draftAvatar = '';
  private resetConfirm = false;
  private resetConfirmTimer: number | null = null;
  private signInBusy = false;
  private actionNoteTimer: number | null = null;

  constructor(parent: HTMLElement, manager: ProfileCloudManager, callbacks: ProfileModalCallbacks) {
    this.manager = manager;
    this.callbacks = callbacks;

    this.backdrop = document.createElement('div');
    this.backdrop.className = 'profile-backdrop';
    this.backdrop.hidden = true;
    this.backdrop.innerHTML = `
      <section class="profile-window" role="dialog" aria-modal="true" aria-label="Player Profile and Cloud Save">
        <header class="profile-header">
          <div class="profile-header-title">
            <span class="profile-header-ico" aria-hidden="true">👤</span>
            <div>
              <strong>Player Profile</strong>
              <small>Google Sign-In &amp; Cloud Save</small>
            </div>
          </div>
          <button type="button" class="profile-close" data-action="close" aria-label="Close profile window">
            <span aria-hidden="true">✕</span>
            <small>ESC</small>
          </button>
        </header>

        <div class="profile-body">
          <section class="profile-active-card">
            <span class="profile-avatar profile-avatar-lg" data-r="active-avatar" aria-hidden="true"></span>
            <div class="profile-active-copy">
              <strong data-r="active-name">Guest Player</strong>
              <small data-r="active-meta">Local guest profile</small>
              <div class="profile-status-row">
                <span class="sync-pill" data-r="sync-pill" data-status="local">
                  <span class="sync-dot" data-r="sync-dot"></span>
                  <span data-r="sync-label">Local</span>
                </span>
                <span class="profile-sync-message" data-r="sync-message"></span>
              </div>
            </div>
          </section>

          <section class="profile-conflict" data-r="conflict" hidden>
            <div class="profile-section-head">
              <strong>Save Conflict Detected</strong>
              <span class="sync-pill is-conflict">Choose a version</span>
            </div>
            <p data-r="conflict-text"></p>
            <div class="profile-conflict-actions">
              <button type="button" class="profile-btn is-gold" data-action="keep-cloud">Keep Cloud Save</button>
              <button type="button" class="profile-btn" data-action="keep-local">Keep Local Save</button>
            </div>
          </section>

          <div class="profile-grid">
            <section class="profile-section">
              <div class="profile-section-head">
                <strong>Edit Profile</strong>
                <span class="profile-provider-pill" data-r="provider-pill">Guest</span>
              </div>
              <label class="profile-field">
                <span>Display Name</span>
                <input
                  type="text"
                  class="text-input profile-name-input"
                  data-r="name-input"
                  maxlength="24"
                  placeholder="Your gamer tag"
                  autocomplete="off"
                />
              </label>
              <span class="profile-field-label">Avatar Preset</span>
              <div class="avatar-picker" data-r="avatar-picker"></div>
              <button type="button" class="profile-btn is-gold" data-action="save-profile">Save Profile</button>
            </section>

            <section class="profile-section">
              <div class="profile-section-head">
                <strong>Google Sign-In</strong>
                <span class="profile-provider-pill" data-r="google-config-pill"></span>
              </div>
              <div class="auth-area" data-r="auth-area"></div>
            </section>

            <section class="profile-section">
              <div class="profile-section-head">
                <strong>Profiles on This Device</strong>
                <span class="profile-count-pill" data-r="profile-count"></span>
              </div>
              <div class="profile-list" data-r="profile-list"></div>
              <button type="button" class="profile-btn" data-action="new-guest">+ New Guest Profile</button>
            </section>

            <section class="profile-section">
              <div class="profile-section-head">
                <strong>Cloud Save</strong>
              </div>
              <div class="cloud-actions">
                <button type="button" class="profile-btn is-gold" data-action="sync-now" data-r="sync-btn">Save &amp; Sync Now</button>
                <button type="button" class="profile-btn" data-action="export">Export Save</button>
                <button type="button" class="profile-btn is-danger" data-action="reset" data-r="reset-btn">Reset Save</button>
              </div>
              <small class="profile-note" data-r="cloud-note"></small>
              <small class="profile-note profile-action-note" data-r="action-note" hidden></small>
            </section>
          </div>
        </div>
      </section>
    `;
    parent.appendChild(this.backdrop);

    const q = <T extends HTMLElement>(selector: string): T => {
      const el = this.backdrop.querySelector<T>(selector);
      if (!el) throw new Error(`ProfileModal missing element: ${selector}`);
      return el;
    };

    this.activeAvatarEl = q('[data-r="active-avatar"]');
    this.activeNameEl = q('[data-r="active-name"]');
    this.activeMetaEl = q('[data-r="active-meta"]');
    this.syncPillEl = q('[data-r="sync-pill"]');
    this.syncLabelEl = q('[data-r="sync-label"]');
    this.syncMessageEl = q('[data-r="sync-message"]');
    this.providerPillEl = q('[data-r="provider-pill"]');
    this.googleConfigPillEl = q('[data-r="google-config-pill"]');
    this.conflictEl = q('[data-r="conflict"]');
    this.conflictTextEl = q('[data-r="conflict-text"]');
    this.nameInput = q<HTMLInputElement>('[data-r="name-input"]');
    this.avatarPickerEl = q('[data-r="avatar-picker"]');
    this.authAreaEl = q('[data-r="auth-area"]');
    this.profileListEl = q('[data-r="profile-list"]');
    this.profileCountEl = q('[data-r="profile-count"]');
    this.syncBtnEl = q<HTMLButtonElement>('[data-r="sync-btn"]');
    this.resetBtnEl = q<HTMLButtonElement>('[data-r="reset-btn"]');
    this.cloudNoteEl = q('[data-r="cloud-note"]');
    this.actionNoteEl = q('[data-r="action-note"]');

    this.nameInput.addEventListener('input', () => {
      this.draftName = this.nameInput.value;
    });

    this.backdrop.addEventListener('click', (event) => {
      if (event.target === this.backdrop) {
        this.callbacks.onClose();
        return;
      }
      const target = event.target as HTMLElement | null;
      const trigger = target?.closest<HTMLElement>('[data-action]');
      if (!trigger) return;
      this.handleAction(trigger.dataset.action ?? '', trigger);
    });
  }

  public isOpen(): boolean {
    return !this.backdrop.hidden;
  }

  public open(): void {
    this.backdrop.hidden = false;
    this.resetConfirm = false;
    this.draftProfileId = '';
    this.clearResetConfirmTimer();
    this.clearActionNoteTimer();
    this.actionNoteEl.hidden = true;
    this.refresh();
    this.manager.preloadGoogleSignIn();
  }

  public close(): void {
    this.backdrop.hidden = true;
    this.resetConfirm = false;
    this.clearResetConfirmTimer();
    this.clearActionNoteTimer();
  }

  public destroy(): void {
    this.clearResetConfirmTimer();
    this.clearActionNoteTimer();
    this.backdrop.remove();
  }

  private clearResetConfirmTimer(): void {
    if (this.resetConfirmTimer !== null) {
      window.clearTimeout(this.resetConfirmTimer);
      this.resetConfirmTimer = null;
    }
  }

  private clearActionNoteTimer(): void {
    if (this.actionNoteTimer !== null) {
      window.clearTimeout(this.actionNoteTimer);
      this.actionNoteTimer = null;
    }
  }

  private showActionNote(message: string): void {
    this.actionNoteEl.textContent = message;
    this.actionNoteEl.hidden = false;
    this.clearActionNoteTimer();
    this.actionNoteTimer = window.setTimeout(() => {
      this.actionNoteEl.hidden = true;
      this.actionNoteTimer = null;
    }, 3200);
  }

  private handleAction(action: string, trigger: HTMLElement): void {
    switch (action) {
      case 'close':
        soundManager.playClick();
        this.callbacks.onClose();
        return;
      case 'save-profile': {
        const trimmed = this.draftName.trim();
        if (trimmed.length === 0) {
          this.showActionNote('Enter a display name first.');
          this.nameInput.focus();
          return;
        }
        soundManager.playClick();
        this.manager.updateActiveProfile({ displayName: trimmed, avatarId: this.draftAvatar });
        this.draftName = trimmed;
        this.nameInput.value = trimmed;
        this.showActionNote('Profile updated.');
        this.refresh();
        return;
      }
      case 'pick-avatar': {
        const avatarId = trigger.dataset.avatar;
        if (!avatarId) return;
        soundManager.playClick();
        this.draftAvatar = avatarId;
        this.renderAvatarPicker();
        return;
      }
      case 'switch-profile': {
        const id = trigger.dataset.id;
        if (!id) return;
        soundManager.playClick();
        this.resetConfirm = false;
        this.manager.switchProfile(id);
        return;
      }
      case 'new-guest': {
        soundManager.playClick();
        this.resetConfirm = false;
        this.manager.createGuestProfile();
        return;
      }
      case 'sign-in-google': {
        if (this.signInBusy) return;
        soundManager.playClick();
        this.signInBusy = true;
        this.renderAuthArea();
        void this.manager.signInWithGoogle().finally(() => {
          this.signInBusy = false;
          this.refresh();
        });
        return;
      }
      case 'sign-in-dev': {
        if (this.signInBusy) return;
        soundManager.playClick();
        this.signInBusy = true;
        this.renderAuthArea();
        void this.manager.signInWithDevTestAccount().finally(() => {
          this.signInBusy = false;
          this.refresh();
        });
        return;
      }
      case 'sign-out': {
        soundManager.playClick();
        this.manager.signOut();
        return;
      }
      case 'keep-cloud': {
        soundManager.playClick();
        void this.manager.resolveConflict('cloud');
        return;
      }
      case 'keep-local': {
        soundManager.playClick();
        void this.manager.resolveConflict('local');
        return;
      }
      case 'sync-now': {
        soundManager.playClick();
        this.callbacks.onRequestSync();
        return;
      }
      case 'export': {
        soundManager.playClick();
        this.handleExport();
        return;
      }
      case 'reset': {
        soundManager.playClick();
        this.handleReset();
        return;
      }
      default:
        return;
    }
  }

  private handleReset(): void {
    if (!this.resetConfirm) {
      this.resetConfirm = true;
      this.resetBtnEl.textContent = 'Click Again to Reset';
      this.resetBtnEl.classList.add('is-armed');
      this.clearResetConfirmTimer();
      this.resetConfirmTimer = window.setTimeout(() => {
        this.resetConfirm = false;
        this.resetBtnEl.textContent = 'Reset Save';
        this.resetBtnEl.classList.remove('is-armed');
        this.resetConfirmTimer = null;
      }, 4000);
      return;
    }
    this.resetConfirm = false;
    this.clearResetConfirmTimer();
    this.resetBtnEl.textContent = 'Reset Save';
    this.resetBtnEl.classList.remove('is-armed');
    void this.manager.resetActiveSave();
    this.showActionNote('Save reset.');
  }

  private handleExport(): void {
    const payload = this.manager.exportActiveSave();
    if (!payload) {
      this.showActionNote('No local save to export yet — start a café first.');
      return;
    }
    const active = this.manager.getActiveProfile();
    const safeName = active.displayName.replace(/[^a-z0-9_-]+/gi, '-').toLowerCase() || 'save';
    const blob = new Blob([payload], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `brew-heights-${safeName}.json`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1500);
    this.showActionNote('Save exported as JSON.');
  }

  private renderAvatarPicker(): void {
    this.avatarPickerEl.innerHTML = AVATAR_PRESETS.map((preset) => {
      const selected = preset.id === this.draftAvatar ? ' is-selected' : '';
      return `
        <button
          type="button"
          class="avatar-option${selected}"
          data-action="pick-avatar"
          data-avatar="${escapeHtml(preset.id)}"
          title="${escapeHtml(preset.label)} avatar"
          aria-pressed="${preset.id === this.draftAvatar ? 'true' : 'false'}"
        >
          <span class="profile-avatar" style="${avatarStyle(preset.id)}" aria-hidden="true">${preset.emoji}</span>
          <small>${escapeHtml(preset.label)}</small>
        </button>
      `;
    }).join('');
  }

  private renderAuthArea(activeProfile?: GamerProfile): void {
    const active = activeProfile ?? this.manager.getActiveProfile();
    const configured = this.manager.isGoogleConfigured();
    const devAvailable = this.manager.canUseDevTestAccount();
    const lastError = this.manager.getLastAuthError();
    let html = '';

    if (active.provider === 'google') {
      const sourceLabel = configured ? 'Google Identity Services' : 'DEV test session (not real Google auth)';
      html += `
        <div class="auth-signed-in">
          <span class="profile-avatar" style="${avatarStyle(active.avatarId)}" aria-hidden="true">${getAvatarPreset(active.avatarId).emoji}</span>
          <div class="auth-signed-in-copy">
            <strong>${escapeHtml(active.displayName)}</strong>
            <small>${escapeHtml(active.email ?? 'Google account')} · ${escapeHtml(sourceLabel)}</small>
          </div>
        </div>
        <div class="auth-actions">
          <button type="button" class="profile-btn" data-action="sign-out">Sign Out</button>
          ${
            configured
              ? `<button type="button" class="profile-btn" data-action="sign-in-google" ${this.signInBusy ? 'disabled' : ''}>${
                  this.signInBusy ? 'Opening Google…' : 'Switch Google Account'
                }</button>`
              : ''
          }
        </div>
        <small class="profile-note">Switching to another profile keeps this Google save cached locally on this device.</small>
      `;
    } else if (configured) {
      html += `
        <p class="profile-copy">Sign in with Google to link your current guest save and sync it across devices. Guest play stays instant either way.</p>
        <button type="button" class="profile-btn is-gold" data-action="sign-in-google" ${this.signInBusy ? 'disabled' : ''}>${
          this.signInBusy ? 'Opening Google…' : 'Sign in with Google'
        }</button>
        <small class="profile-note">Your guest save is copied to the new Google profile on first sign-in.</small>
      `;
    } else {
      html += `
        <div class="auth-notice">
          <strong>Google Sign-In not configured yet</strong>
          <span>Set <code>VITE_GOOGLE_CLIENT_ID</code> to enable real Google login. Guest local play works immediately with zero setup.</span>
        </div>
        ${
          devAvailable
            ? `
              <button type="button" class="profile-btn" data-action="sign-in-dev" ${this.signInBusy ? 'disabled' : ''}>${
                this.signInBusy ? 'Signing in…' : 'Use Dev Test Google Account'
              }</button>
              <small class="profile-note">DEV ONLY — explicit local test identity, never shown in production builds and never silent.</small>
            `
            : ''
        }
      `;
    }

    if (lastError) {
      html += `<div class="auth-error" role="status">${escapeHtml(lastError)}</div>`;
    }
    this.authAreaEl.innerHTML = html;
  }

  public refresh(): void {
    if (this.backdrop.hidden) return;
    const active = this.manager.getActiveProfile();
    const sync = this.manager.getSyncState();
    const profiles = this.manager.getProfiles();
    const conflict = this.manager.getPendingConflict();

    if (this.draftProfileId !== active.id) {
      this.draftProfileId = active.id;
      this.draftName = active.displayName;
      this.draftAvatar = active.avatarId;
      this.nameInput.value = active.displayName;
    }
    if (document.activeElement !== this.nameInput) {
      this.nameInput.value = this.draftName;
    }

    const preset = getAvatarPreset(active.avatarId);
    this.activeAvatarEl.textContent = preset.emoji;
    this.activeAvatarEl.style.backgroundColor = preset.color;
    this.activeAvatarEl.style.background = `linear-gradient(180deg, ${preset.color}, color-mix(in srgb, ${preset.color} 62%, #170c07))`;
    this.activeNameEl.textContent = active.displayName;
    this.activeMetaEl.textContent =
      active.provider === 'google'
        ? `${active.email ?? 'Google account'} · Last sync ${formatTime(active.lastSyncAt)}`
        : 'Local guest profile · Stored on this device';

    this.syncPillEl.dataset.status = sync.status;
    this.syncPillEl.classList.toggle('is-conflict', sync.status === 'conflict');
    this.syncLabelEl.textContent = statusLabel(sync.status);
    this.syncMessageEl.textContent = sync.message;

    this.providerPillEl.textContent = active.provider === 'google' ? 'Google' : 'Guest';
    this.providerPillEl.dataset.provider = active.provider;
    const configured = this.manager.isGoogleConfigured();
    this.googleConfigPillEl.textContent = configured ? 'Configured' : 'Not configured';
    this.googleConfigPillEl.classList.toggle('is-off', !configured);

    this.renderAvatarPicker();

    this.profileListEl.innerHTML = profiles
      .map((profile) => {
        const isActive = profile.id === active.id;
        const p = getAvatarPreset(profile.avatarId);
        const detail =
          profile.provider === 'google'
            ? `Google${profile.email ? ` · ${profile.email}` : ''}${profile.lastSyncAt ? ` · Synced ${formatTime(profile.lastSyncAt)}` : ''}`
            : 'Guest · Local save';
        return `
          <button
            type="button"
            class="profile-row${isActive ? ' is-active' : ''}"
            data-action="switch-profile"
            data-id="${escapeHtml(profile.id)}"
            ${isActive ? 'aria-current="true"' : ''}
          >
            <span class="profile-avatar" style="background-color:${p.color};background-image:linear-gradient(180deg, ${p.color}, color-mix(in srgb, ${p.color} 62%, #170c07));" aria-hidden="true">${p.emoji}</span>
            <span class="profile-row-copy">
              <strong>${escapeHtml(profile.displayName)}</strong>
              <small>${escapeHtml(detail)}</small>
            </span>
            <span class="profile-row-tag">${isActive ? 'Active' : 'Switch'}</span>
          </button>
        `;
      })
      .join('');
    this.profileCountEl.textContent = `${profiles.length} profile${profiles.length === 1 ? '' : 's'}`;

    this.renderAuthArea(active);

    if (conflict) {
      this.conflictEl.hidden = false;
      const localNewer = conflict.localUpdatedAt >= conflict.cloudUpdatedAt;
      this.conflictTextEl.textContent =
        `Both saves changed independently. This device: ${formatTime(conflict.localUpdatedAt)} · Cloud: ${formatTime(conflict.cloudUpdatedAt)}. ` +
        `Newer timestamp: ${localNewer ? 'This device (Local)' : 'Cloud'}. Pick one version to keep.`;
    } else {
      this.conflictEl.hidden = true;
    }

    this.syncBtnEl.disabled = sync.status === 'syncing' || Boolean(conflict);
    this.syncBtnEl.textContent =
      sync.status === 'syncing'
        ? 'Syncing…'
        : active.provider === 'guest'
          ? 'Save Locally & Sync'
          : 'Save & Sync Now';

    if (!this.resetConfirm) {
      this.resetBtnEl.textContent = 'Reset Save';
      this.resetBtnEl.classList.remove('is-armed');
    }

    const backendNote = this.manager.isUsingRemoteCloud()
      ? `Cloud backend: ${this.manager.getCloudBackendLabel()}.`
      : 'No cloud backend configured — using a safe localStorage cloud mirror fallback. Set VITE_CLOUD_API_URL for remote sync.';
    const guestNote =
      active.provider === 'guest'
        ? ' Guest saves stay local; sign in with Google to enable cloud sync.'
        : '';
    this.cloudNoteEl.textContent = `${backendNote}${guestNote}`;
  }
}
