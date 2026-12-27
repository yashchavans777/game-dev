import * as THREE from 'three';

export type FloatingTextTone = 'cash' | 'xp' | 'perfect' | 'warn' | 'level';

const MAX_ACTIVE_POPUPS = 16;
const POPUP_TTL_MS = 1150;
const HORIZONTAL_JITTER_PX = 14;

interface ActivePopup {
  el: HTMLDivElement;
  timerId: number;
}

/**
 * Lightweight 3D-to-2D arcade floating popup manager.
 * Projects world positions with the active Three.js camera, caps active DOM nodes,
 * and cleans every element on animationend or timeout fallback.
 */
export class FloatingTextManager {
  private readonly layer: HTMLDivElement;
  private readonly projVec = new THREE.Vector3();
  private readonly active: ActivePopup[] = [];
  private camera: THREE.PerspectiveCamera | null = null;
  private disposed = false;

  constructor(container: HTMLElement) {
    this.layer = document.createElement('div');
    this.layer.className = 'floating-text-layer';
    this.layer.setAttribute('aria-hidden', 'true');
    container.appendChild(this.layer);
  }

  public setCamera(camera: THREE.PerspectiveCamera): void {
    this.camera = camera;
  }

  public spawnAtWorld(worldPos: THREE.Vector3, text: string, tone: FloatingTextTone): void {
    if (this.disposed || !this.camera || !text) return;

    this.camera.updateMatrixWorld();
    this.projVec.copy(worldPos).project(this.camera);

    // Skip projections behind the camera or outside NDC depth bounds.
    if (this.projVec.z < -1 || this.projVec.z > 1) return;

    const width = this.layer.clientWidth || window.innerWidth;
    const height = this.layer.clientHeight || window.innerHeight;
    const jitterX = (Math.random() * 2 - 1) * HORIZONTAL_JITTER_PX;
    const screenX = (this.projVec.x * 0.5 + 0.5) * width + jitterX;
    const screenY = (-this.projVec.y * 0.5 + 0.5) * height;

    // Skip wildly off-screen coordinates.
    if (screenX < -96 || screenX > width + 96 || screenY < -96 || screenY > height + 96) {
      return;
    }

    this.spawnAtScreen(screenX, screenY, text, tone);
  }

  public spawnAtScreen(x: number, y: number, text: string, tone: FloatingTextTone): void {
    if (this.disposed || !text) return;

    while (this.active.length >= MAX_ACTIVE_POPUPS) {
      const oldest = this.active.shift();
      if (oldest) {
        window.clearTimeout(oldest.timerId);
        oldest.el.remove();
      }
    }

    const el = document.createElement('div');
    el.className = `floating-popup tone-${tone}`;
    el.textContent = text;
    el.style.left = `${Math.round(x)}px`;
    el.style.top = `${Math.round(y)}px`;

    let removed = false;
    const cleanup = (): void => {
      if (removed) return;
      removed = true;
      window.clearTimeout(record.timerId);
      el.remove();
      const idx = this.active.indexOf(record);
      if (idx >= 0) {
        this.active.splice(idx, 1);
      }
    };

    const record: ActivePopup = {
      el,
      timerId: window.setTimeout(cleanup, POPUP_TTL_MS),
    };

    el.addEventListener('animationend', cleanup, { once: true });
    this.active.push(record);
    this.layer.appendChild(el);
  }

  public destroy(): void {
    if (this.disposed) return;
    this.disposed = true;
    for (const item of this.active) {
      window.clearTimeout(item.timerId);
      item.el.remove();
    }
    this.active.length = 0;
    this.camera = null;
    this.layer.remove();
  }
}
