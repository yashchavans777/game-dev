import type { CharacterGender } from '../game/types.ts';

export interface StartOverlayCallbacks {
  onLivePreviewChange: (cafeName: string, gender: CharacterGender) => void;
  onStart: (cafeName: string, gender: CharacterGender, resetProgress: boolean) => void;
}

export class StartOverlay {
  public readonly element: HTMLElement;
  private readonly nameInput: HTMLInputElement;
  private readonly maleBtn: HTMLButtonElement;
  private readonly femaleBtn: HTMLButtonElement;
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
        <div class="eyebrow">3D Café Startup &amp; Management</div>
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
          ${
            hasSave
              ? '<button type="button" class="secondary-btn" data-role="new-btn">New Startup</button>'
              : ''
          }
        </div>
      </div>
    `;

    parent.appendChild(this.element);

    const input = this.element.querySelector<HTMLInputElement>('#cafe-name-input');
    const maleBtn = this.element.querySelector<HTMLButtonElement>('[data-gender="male"]');
    const femaleBtn = this.element.querySelector<HTMLButtonElement>('[data-gender="female"]');
    const continueBtn = this.element.querySelector<HTMLButtonElement>('[data-role="continue-btn"]');
    const newBtn = this.element.querySelector<HTMLButtonElement>('[data-role="new-btn"]');

    if (!input || !maleBtn || !femaleBtn || !continueBtn) {
      throw new Error('StartOverlay missing required elements.');
    }

    this.nameInput = input;
    this.maleBtn = maleBtn;
    this.femaleBtn = femaleBtn;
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

    continueBtn.addEventListener('click', () => {
      this.callbacks.onStart(this.nameInput.value, this.selectedGender, false);
    });

    newBtn?.addEventListener('click', () => {
      this.callbacks.onStart(this.nameInput.value, this.selectedGender, true);
    });
  }

  private syncGenderButtons(): void {
    this.maleBtn.classList.toggle('is-selected', this.selectedGender === 'male');
    this.femaleBtn.classList.toggle('is-selected', this.selectedGender === 'female');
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
