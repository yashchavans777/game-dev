const MUTE_STORAGE_KEY = 'cafe_audio_muted';
const MASTER_VOLUME = 0.28;

type AudioContextCtor = typeof AudioContext;

function getAudioContextConstructor(): AudioContextCtor | null {
  if (typeof window === 'undefined') return null;
  if (typeof AudioContext !== 'undefined') return AudioContext;
  const win = window as Window & { webkitAudioContext?: AudioContextCtor };
  return win.webkitAudioContext ?? null;
}

function readStoredMuted(): boolean {
  try {
    return window.localStorage.getItem(MUTE_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

function writeStoredMuted(muted: boolean): void {
  try {
    window.localStorage.setItem(MUTE_STORAGE_KEY, muted ? '1' : '0');
  } catch {
    // Ignore storage errors in sandboxed/private contexts.
  }
}

export class CafeAudio {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private muted: boolean;
  private adMuted = false;

  constructor() {
    this.muted = readStoredMuted();
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public isAdMuted(): boolean {
    return this.adMuted;
  }

  /**
   * Step 16: temporary mute for commercial/rewarded breaks. This never writes
   * to localStorage and never changes the player's saved mute preference.
   */
  public setAdMuted(muted: boolean): void {
    if (this.adMuted === muted) return;
    this.adMuted = muted;
    this.applyOutputGain();
  }

  private isEffectivelyMuted(): boolean {
    return this.muted || this.adMuted;
  }

  private applyOutputGain(): void {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    this.masterGain.gain.cancelScheduledValues(now);
    this.masterGain.gain.setTargetAtTime(
      this.isEffectivelyMuted() ? 0 : MASTER_VOLUME,
      now,
      0.015,
    );
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    writeStoredMuted(muted);
    this.applyOutputGain();
  }

  public toggleMute(): boolean {
    this.setMuted(!this.muted);
    return this.muted;
  }

  public unlock(): void {
    try {
      if (!this.ctx) {
        const Ctor = getAudioContextConstructor();
        if (!Ctor) return;
        const ctx = new Ctor();
        const master = ctx.createGain();
        master.gain.value = this.isEffectivelyMuted() ? 0 : MASTER_VOLUME;
        master.connect(ctx.destination);
        this.ctx = ctx;
        this.masterGain = master;
      }
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume().catch(() => {
          // Safe ignore if browser still blocks autoplay until another gesture.
        });
      }
    } catch {
      // Safe fallback when Web Audio is unavailable.
    }
  }

  private getReadyNodes(): { ctx: AudioContext; out: GainNode } | null {
    if (this.isEffectivelyMuted() || !this.ctx || !this.masterGain) return null;
    if (this.ctx.state !== 'running') return null;
    return { ctx: this.ctx, out: this.masterGain };
  }

  private playTone(
    ctx: AudioContext,
    out: GainNode,
    opts: {
      type?: OscillatorType;
      freq: number;
      endFreq?: number;
      start: number;
      duration: number;
      gain: number;
    },
  ): void {
    const osc = ctx.createOscillator();
    const env = ctx.createGain();
    osc.type = opts.type ?? 'sine';
    osc.frequency.setValueAtTime(opts.freq, opts.start);
    if (opts.endFreq !== undefined) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, opts.endFreq), opts.start + opts.duration);
    }
    env.gain.setValueAtTime(0.0001, opts.start);
    env.gain.linearRampToValueAtTime(opts.gain, opts.start + 0.01);
    env.gain.exponentialRampToValueAtTime(0.0001, opts.start + opts.duration);

    osc.connect(env);
    env.connect(out);
    osc.start(opts.start);
    osc.stop(opts.start + opts.duration + 0.02);
  }

  private getNoiseBuffer(ctx: AudioContext): AudioBuffer {
    if (this.noiseBuffer && this.noiseBuffer.sampleRate === ctx.sampleRate) {
      return this.noiseBuffer;
    }
    const len = Math.floor(ctx.sampleRate * 0.28);
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i += 1) {
      data[i] = Math.random() * 2 - 1;
    }
    this.noiseBuffer = buffer;
    return buffer;
  }

  public playClick(): void {
    const ready = this.getReadyNodes();
    if (!ready) return;
    const t = ready.ctx.currentTime;
    this.playTone(ready.ctx, ready.out, {
      type: 'triangle',
      freq: 660,
      endFreq: 420,
      start: t,
      duration: 0.055,
      gain: 0.32,
    });
  }

  public playCash(): void {
    const ready = this.getReadyNodes();
    if (!ready) return;
    const t = ready.ctx.currentTime;
    // Bright two-tone metallic cha-ching
    this.playTone(ready.ctx, ready.out, {
      type: 'triangle',
      freq: 987.77, // B5
      start: t,
      duration: 0.14,
      gain: 0.35,
    });
    this.playTone(ready.ctx, ready.out, {
      type: 'sine',
      freq: 1318.51, // E6
      start: t + 0.06,
      duration: 0.28,
      gain: 0.38,
    });
    this.playTone(ready.ctx, ready.out, {
      type: 'sine',
      freq: 2637.02, // E7 shimmer
      start: t + 0.06,
      duration: 0.18,
      gain: 0.12,
    });
  }

  public playOrderBell(): void {
    const ready = this.getReadyNodes();
    if (!ready) return;
    const t = ready.ctx.currentTime;
    // Classic counter ding
    this.playTone(ready.ctx, ready.out, {
      type: 'sine',
      freq: 1567.98, // G6
      start: t,
      duration: 0.48,
      gain: 0.32,
    });
    this.playTone(ready.ctx, ready.out, {
      type: 'triangle',
      freq: 3135.96, // G7 overtone
      start: t,
      duration: 0.22,
      gain: 0.1,
    });
  }

  public playCookStart(): void {
    const ready = this.getReadyNodes();
    if (!ready) return;
    const t = ready.ctx.currentTime;
    // Short warm sizzle / pour burst
    const src = ready.ctx.createBufferSource();
    src.buffer = this.getNoiseBuffer(ready.ctx);

    const filter = ready.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1700, t);
    filter.frequency.exponentialRampToValueAtTime(2800, t + 0.22);
    filter.Q.value = 1.4;

    const env = ready.ctx.createGain();
    env.gain.setValueAtTime(0.0001, t);
    env.gain.linearRampToValueAtTime(0.28, t + 0.025);
    env.gain.exponentialRampToValueAtTime(0.0001, t + 0.24);

    src.connect(filter);
    filter.connect(env);
    env.connect(ready.out);
    src.start(t);
    src.stop(t + 0.26);
  }

  public playServeSuccess(): void {
    const ready = this.getReadyNodes();
    if (!ready) return;
    const t = ready.ctx.currentTime;
    const notes = [523.25, 659.25, 783.99]; // C5 - E5 - G5
    notes.forEach((freq, i) => {
      this.playTone(ready.ctx, ready.out, {
        type: 'triangle',
        freq,
        start: t + i * 0.065,
        duration: 0.22,
        gain: 0.3,
      });
    });
  }

  public playLevelUp(): void {
    const ready = this.getReadyNodes();
    if (!ready) return;
    const t = ready.ctx.currentTime;
    const notes = [523.25, 659.25, 783.99, 1046.5]; // C5 - E5 - G5 - C6
    notes.forEach((freq, i) => {
      const isFinal = i === notes.length - 1;
      this.playTone(ready.ctx, ready.out, {
        type: 'triangle',
        freq,
        start: t + i * 0.08,
        duration: isFinal ? 0.42 : 0.2,
        gain: isFinal ? 0.38 : 0.3,
      });
    });
  }

  public playError(): void {
    const ready = this.getReadyNodes();
    if (!ready) return;
    const t = ready.ctx.currentTime;
    // Subtle low double-thud
    this.playTone(ready.ctx, ready.out, {
      type: 'triangle',
      freq: 185,
      endFreq: 120,
      start: t,
      duration: 0.095,
      gain: 0.32,
    });
    this.playTone(ready.ctx, ready.out, {
      type: 'triangle',
      freq: 160,
      endFreq: 105,
      start: t + 0.11,
      duration: 0.11,
      gain: 0.32,
    });
  }

  public playDeliveryChime(): void {
    const ready = this.getReadyNodes();
    if (!ready) return;
    const t = ready.ctx.currentTime;
    // Soft doorbell-like shimmer layered after the cash register sound.
    this.playTone(ready.ctx, ready.out, {
      type: 'sine',
      freq: 1174.66, // D6
      start: t + 0.08,
      duration: 0.34,
      gain: 0.14,
    });
    this.playTone(ready.ctx, ready.out, {
      type: 'triangle',
      freq: 1567.98, // G6
      start: t + 0.16,
      duration: 0.28,
      gain: 0.08,
    });
  }

  public playWarningTick(): void {
    const ready = this.getReadyNodes();
    if (!ready) return;
    const t = ready.ctx.currentTime;
    // Short urgent warning blip for the final ready window.
    this.playTone(ready.ctx, ready.out, {
      type: 'square',
      freq: 880,
      endFreq: 740,
      start: t,
      duration: 0.065,
      gain: 0.14,
    });
  }

  public playComboChime(multiplier: number): void {
    const ready = this.getReadyNodes();
    if (!ready) return;
    const t = ready.ctx.currentTime;
    const clamped = Math.max(2, Math.min(5, Math.floor(multiplier)));
    // Gentle rising root/fifth steps for 2x -> 5x.
    const roots = [587.33, 659.25, 783.99, 880.0]; // D5, E5, G5, A5
    const root = roots[clamped - 2] ?? 587.33;
    const fifth = root * 1.498;
    this.playTone(ready.ctx, ready.out, {
      type: 'triangle',
      freq: root,
      start: t,
      duration: 0.16,
      gain: 0.24,
    });
    this.playTone(ready.ctx, ready.out, {
      type: 'sine',
      freq: fifth,
      start: t + 0.065,
      duration: 0.28,
      gain: 0.28,
    });
    if (clamped >= 5) {
      this.playTone(ready.ctx, ready.out, {
        type: 'sine',
        freq: root * 2,
        start: t + 0.12,
        duration: 0.3,
        gain: 0.14,
      });
    }
  }

  public playComboBreak(): void {
    const ready = this.getReadyNodes();
    if (!ready) return;
    const t = ready.ctx.currentTime;
    // Soft, brief downward two-note fade (gentler than playError).
    this.playTone(ready.ctx, ready.out, {
      type: 'triangle',
      freq: 392.0, // G4
      endFreq: 311.13, // Eb4
      start: t,
      duration: 0.13,
      gain: 0.18,
    });
    this.playTone(ready.ctx, ready.out, {
      type: 'sine',
      freq: 261.63, // C4
      endFreq: 196.0, // G3
      start: t + 0.11,
      duration: 0.19,
      gain: 0.15,
    });
  }
}

export const soundManager = new CafeAudio();
