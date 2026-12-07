import type { NocActivityPhaseId } from "./nocActivityDirector";

export type AudioSilenceReason = "hidden" | "modal" | "docs" | "disposed";

export interface MinimalAudioParam {
  value: number;
  setValueAtTime(value: number, startTime: number): void;
  linearRampToValueAtTime(value: number, endTime: number): void;
  exponentialRampToValueAtTime(value: number, endTime: number): void;
}

export interface MinimalGainNode {
  readonly gain: MinimalAudioParam;
  connect(dest: unknown): void;
  disconnect(): void;
}

export interface MinimalOscillatorNode {
  type: OscillatorType;
  readonly frequency: MinimalAudioParam;
  connect(dest: unknown): void;
  disconnect(): void;
  start(when?: number): void;
  stop(when?: number): void;
}

export interface MinimalBiquadFilterNode {
  type: BiquadFilterType;
  readonly frequency: MinimalAudioParam;
  readonly Q: MinimalAudioParam;
  connect(dest: unknown): void;
  disconnect(): void;
}

export interface MinimalAudioContext {
  readonly currentTime: number;
  readonly state: AudioContextState;
  readonly destination: unknown;
  createGain(): MinimalGainNode;
  createOscillator(): MinimalOscillatorNode;
  createBiquadFilter(): MinimalBiquadFilterNode;
  resume(): Promise<void>;
  suspend(): Promise<void>;
  close(): Promise<void>;
}

export type AudioContextCtor = new () => MinimalAudioContext;

export interface BgpAudioFoleyOptions {
  readonly audioContextCtor?: AudioContextCtor | null;
  readonly masterVolume?: number;
}

export interface BgpAudioFoleySnapshot {
  readonly enabled: boolean;
  readonly supported: boolean;
  readonly contextCreated: boolean;
  readonly silenced: boolean;
  readonly activeSilenceReasons: readonly AudioSilenceReason[];
  readonly disposed: boolean;
}

interface AmbientBedRig {
  readonly oscLow: MinimalOscillatorNode;
  readonly oscFifth: MinimalOscillatorNode;
  readonly lfo: MinimalOscillatorNode;
  readonly lfoGain: MinimalGainNode;
  readonly filter: MinimalBiquadFilterNode;
  readonly bedGain: MinimalGainNode;
}

function resolveDefaultAudioContextCtor(): AudioContextCtor | null {
  if (typeof window === "undefined") {
    return null;
  }
  const win = window as unknown as {
    AudioContext?: AudioContextCtor;
    webkitAudioContext?: AudioContextCtor;
  };
  return win.AudioContext ?? win.webkitAudioContext ?? null;
}

/**
 * Opt-in Procedural Web Audio Global BGP Anycast NOC Foley Engine.
 * - Muted by default: allocates ZERO AudioContext until user explicitly enables sound.
 * - Zero external audio assets or CDN URLs ($0, CSP default-src 'self' safe).
 * - Immediately silences on tvt:pause-bg-webgl, document.hidden, Docs drawer open, or unmount.
 */
export class BgpAudioFoleyEngine {
  private readonly ctor: AudioContextCtor | null;
  private readonly masterVolume: number;
  private ctx: MinimalAudioContext | null = null;
  private masterGain: MinimalGainNode | null = null;
  private ambientBed: AmbientBedRig | null = null;
  private enabled = false;
  private disposed = false;
  private readonly silenceReasons = new Set<AudioSilenceReason>();
  private lifecycleAttached = false;

  public constructor(options?: BgpAudioFoleyOptions) {
    this.ctor =
      options && "audioContextCtor" in options
        ? options.audioContextCtor ?? null
        : resolveDefaultAudioContextCtor();
    this.masterVolume = Math.max(0.02, Math.min(0.45, options?.masterVolume ?? 0.22));
  }

  public get isEnabled(): boolean {
    return this.enabled && !this.disposed;
  }

  public get isSupported(): boolean {
    return this.ctor !== null;
  }

  public get isContextCreated(): boolean {
    return this.ctx !== null;
  }

  public get isSilenced(): boolean {
    return this.disposed || !this.enabled || this.silenceReasons.size > 0;
  }

  public getSnapshot(): BgpAudioFoleySnapshot {
    return {
      enabled: this.enabled,
      supported: this.isSupported,
      contextCreated: this.ctx !== null,
      silenced: this.isSilenced,
      activeSilenceReasons: Array.from(this.silenceReasons),
      disposed: this.disposed,
    };
  }

  public attachLifecycleListeners(): void {
    if (this.lifecycleAttached || this.disposed) return;
    this.lifecycleAttached = true;

    if (typeof document !== "undefined") {
      if (document.hidden) {
        this.silenceReasons.add("hidden");
      }
      document.addEventListener("visibilitychange", this.handleVisibilityChange);
    }
    if (typeof window !== "undefined") {
      window.addEventListener("tvt:pause-bg-webgl", this.handleModalPauseEvent);
    }
  }

  public detachLifecycleListeners(): void {
    if (!this.lifecycleAttached) return;
    this.lifecycleAttached = false;
    if (typeof document !== "undefined") {
      document.removeEventListener("visibilitychange", this.handleVisibilityChange);
    }
    if (typeof window !== "undefined") {
      window.removeEventListener("tvt:pause-bg-webgl", this.handleModalPauseEvent);
    }
  }

  private readonly handleVisibilityChange = (): void => {
    if (typeof document === "undefined") return;
    this.setSilenceReason("hidden", document.hidden);
  };

  private readonly handleModalPauseEvent = (ev: Event): void => {
    const paused = Boolean((ev as CustomEvent<{ paused?: boolean }>).detail?.paused);
    this.setSilenceReason("modal", paused);
  };

  public setSilenceReason(reason: AudioSilenceReason, active: boolean): void {
    if (this.disposed) return;
    if (active) {
      this.silenceReasons.add(reason);
    } else {
      this.silenceReasons.delete(reason);
    }
    this.syncAudioOutputState();
  }

  public setEnabled(nextEnabled: boolean): boolean {
    if (this.disposed) return false;
    this.enabled = nextEnabled;

    if (nextEnabled) {
      if (!this.ensureContextInitialized()) {
        // Safe no-op fallback if Web Audio API is unavailable
        this.enabled = false;
        return false;
      }
      this.syncAudioOutputState();
      if (!this.isSilenced) {
        this.playBgpUpdatePing("cyan");
      }
      return true;
    }

    this.syncAudioOutputState();
    return false;
  }

  public toggle(): boolean {
    return this.setEnabled(!this.enabled);
  }

  private ensureContextInitialized(): boolean {
    if (this.ctx && this.masterGain) {
      return true;
    }
    if (!this.ctor) {
      return false;
    }
    try {
      const ctx = new this.ctor();
      const masterGain = ctx.createGain();
      masterGain.gain.setValueAtTime(0.0001, ctx.currentTime);
      masterGain.connect(ctx.destination);

      // Quiet tactical NOC war-room ambient hum (55 Hz A1 + 82.41 Hz E2 + subtle breathing LFO)
      const filter = ctx.createBiquadFilter();
      filter.type = "lowpass";
      filter.frequency.setValueAtTime(185, ctx.currentTime);
      filter.Q.setValueAtTime(1.15, ctx.currentTime);

      const bedGain = ctx.createGain();
      bedGain.gain.setValueAtTime(0.14, ctx.currentTime);

      const oscLow = ctx.createOscillator();
      oscLow.type = "sine";
      oscLow.frequency.setValueAtTime(55.0, ctx.currentTime);

      const oscFifth = ctx.createOscillator();
      oscFifth.type = "triangle";
      oscFifth.frequency.setValueAtTime(82.41, ctx.currentTime);

      const lfo = ctx.createOscillator();
      lfo.type = "sine";
      lfo.frequency.setValueAtTime(0.18, ctx.currentTime);

      const lfoGain = ctx.createGain();
      lfoGain.gain.setValueAtTime(24.0, ctx.currentTime);

      lfo.connect(lfoGain);
      lfoGain.connect(filter.frequency);

      oscLow.connect(filter);
      oscFifth.connect(filter);
      filter.connect(bedGain);
      bedGain.connect(masterGain);

      oscLow.start(ctx.currentTime);
      oscFifth.start(ctx.currentTime);
      lfo.start(ctx.currentTime);

      this.ctx = ctx;
      this.masterGain = masterGain;
      this.ambientBed = {
        oscLow,
        oscFifth,
        lfo,
        lfoGain,
        filter,
        bedGain,
      };
      return true;
    } catch {
      return false;
    }
  }

  private syncAudioOutputState(): void {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;

    if (this.isSilenced) {
      try {
        this.masterGain.gain.setValueAtTime(Math.max(0.0001, this.masterGain.gain.value), now);
        this.masterGain.gain.linearRampToValueAtTime(0.0001, now + 0.04);
        if (this.ctx.state === "running") {
          void this.ctx.suspend().catch(() => {});
        }
      } catch {
        // Ignore platform suspension edge cases
      }
      return;
    }

    try {
      if (this.ctx.state === "suspended") {
        void this.ctx.resume().catch(() => {});
      }
      this.masterGain.gain.setValueAtTime(Math.max(0.0001, this.masterGain.gain.value), now);
      this.masterGain.gain.linearRampToValueAtTime(this.masterVolume, now + 0.08);
    } catch {
      // Ignore platform resume edge cases
    }
  }

  private canEmitFoley(): boolean {
    return !this.isSilenced && this.ctx !== null && this.masterGain !== null;
  }

  private triggerTone(params: {
    readonly freqStart: number;
    readonly freqEnd?: number;
    readonly type: OscillatorType;
    readonly delaySec: number;
    readonly durationSec: number;
    readonly peakGain: number;
    readonly filterFreq?: number;
  }): void {
    if (!this.canEmitFoley() || !this.ctx || !this.masterGain) return;

    const now = this.ctx.currentTime + params.delaySec;
    const osc = this.ctx.createOscillator();
    const env = this.ctx.createGain();
    osc.type = params.type;
    osc.frequency.setValueAtTime(params.freqStart, now);
    if (params.freqEnd !== undefined && params.freqEnd !== params.freqStart) {
      osc.frequency.exponentialRampToValueAtTime(
        Math.max(20, params.freqEnd),
        now + params.durationSec
      );
    }

    env.gain.setValueAtTime(0.0001, now);
    env.gain.linearRampToValueAtTime(params.peakGain, now + Math.min(0.014, params.durationSec * 0.25));
    env.gain.exponentialRampToValueAtTime(0.0001, now + params.durationSec);

    if (params.filterFreq) {
      const flt = this.ctx.createBiquadFilter();
      flt.type = "bandpass";
      flt.frequency.setValueAtTime(params.filterFreq, now);
      flt.Q.setValueAtTime(1.8, now);
      osc.connect(flt);
      flt.connect(env);
    } else {
      osc.connect(env);
    }

    env.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + params.durationSec + 0.02);
  }

  /** Crisp BGP UPDATE announcement telemetry ping */
  public playBgpUpdatePing(tone: "cyan" | "amber" = "cyan"): void {
    if (!this.canEmitFoley()) return;
    const baseFreq = tone === "cyan" ? 987.77 : 783.99;
    this.triggerTone({
      freqStart: baseFreq,
      type: "sine",
      delaySec: 0,
      durationSec: 0.09,
      peakGain: 0.24,
    });
    this.triggerTone({
      freqStart: baseFreq * 1.5,
      type: "sine",
      delaySec: 0.045,
      durationSec: 0.085,
      peakGain: 0.14,
    });
  }

  /** Crystalline ascending RPKI ROA cryptographic validation sweep */
  public playRpkiValidationSweep(): void {
    if (!this.canEmitFoley()) return;
    const notes = [523.25, 659.25, 783.99, 1046.5];
    for (let i = 0; i < notes.length; i++) {
      this.triggerTone({
        freqStart: notes[i],
        type: "sine",
        delaySec: i * 0.068,
        durationSec: 0.18,
        peakGain: 0.22 - i * 0.02,
      });
    }
    this.triggerTone({
      freqStart: 420,
      freqEnd: 1680,
      type: "triangle",
      delaySec: 0.02,
      durationSec: 0.32,
      peakGain: 0.12,
      filterFreq: 1120,
    });
  }

  /** Distinct tactical double-pulse Route-Hijack / Subsea-Cut alert chime */
  public playHijackAlertChime(): void {
    if (!this.canEmitFoley()) return;
    // Two restrained tactical minor/tritone alert pulses (Bb4 -> E4)
    this.triggerTone({
      freqStart: 466.16,
      freqEnd: 440.0,
      type: "triangle",
      delaySec: 0,
      durationSec: 0.13,
      peakGain: 0.26,
      filterFreq: 680,
    });
    this.triggerTone({
      freqStart: 329.63,
      freqEnd: 311.13,
      type: "triangle",
      delaySec: 0.16,
      durationSec: 0.16,
      peakGain: 0.24,
      filterFreq: 520,
    });
  }

  /** Resolved Anycast Failover <80ms convergence chime */
  public playFailoverConvergenceChime(): void {
    if (!this.canEmitFoley()) return;
    this.triggerTone({
      freqStart: 440.0,
      type: "sine",
      delaySec: 0,
      durationSec: 0.2,
      peakGain: 0.2,
    });
    this.triggerTone({
      freqStart: 659.25,
      type: "sine",
      delaySec: 0.075,
      durationSec: 0.22,
      peakGain: 0.22,
    });
    this.triggerTone({
      freqStart: 880.0,
      type: "triangle",
      delaySec: 0.145,
      durationSec: 0.24,
      peakGain: 0.15,
      filterFreq: 1320,
    });
  }

  /** Crisp optical laser-fence lock-on cue when twin RPKI turrets pin AS64512 */
  public playRpkiLaserFenceLock(): void {
    if (!this.canEmitFoley()) return;
    this.triggerTone({
      freqStart: 1240,
      freqEnd: 620,
      type: "sawtooth",
      delaySec: 0,
      durationSec: 0.14,
      peakGain: 0.12,
      filterFreq: 1480,
    });
    this.triggerTone({
      freqStart: 220,
      freqEnd: 185,
      type: "triangle",
      delaySec: 0.06,
      durationSec: 0.22,
      peakGain: 0.16,
      filterFreq: 360,
    });
  }

  /** Orbital LEO satellite downlink handoff + interceptor BGP WITHDRAW pulse */
  public playLeoSatelliteReroute(): void {
    if (!this.canEmitFoley()) return;
    this.triggerTone({
      freqStart: 1174.66,
      freqEnd: 1567.98,
      type: "sine",
      delaySec: 0,
      durationSec: 0.14,
      peakGain: 0.16,
    });
    this.triggerTone({
      freqStart: 783.99,
      freqEnd: 1046.5,
      type: "triangle",
      delaySec: 0.08,
      durationSec: 0.18,
      peakGain: 0.15,
      filterFreq: 1260,
    });
  }

  /** Subtle telemetry cue when Guided Tour arrives at a new viewpoint */
  public playTourStopCue(stopIndex: number): void {
    if (!this.canEmitFoley()) return;
    const stopFreqs = [659.25, 783.99, 880.0, 987.77];
    const freq = stopFreqs[Math.abs(stopIndex) % stopFreqs.length];
    this.triggerTone({
      freqStart: freq,
      type: "sine",
      delaySec: 0,
      durationSec: 0.11,
      peakGain: 0.16,
    });
  }

  /** Phase-aware transition foley router matching the 4 autonomous hardware NOC phases */
  public playPhaseTransition(phase: NocActivityPhaseId): void {
    if (!this.canEmitFoley()) return;
    switch (phase) {
      case "anycast_flow":
        this.playBgpUpdatePing("cyan");
        break;
      case "hijack_cut":
        this.playHijackAlertChime();
        this.playRpkiLaserFenceLock();
        break;
      case "bgp_reroute":
        this.playFailoverConvergenceChime();
        this.playLeoSatelliteReroute();
        break;
      case "rpki_valid":
        this.playRpkiValidationSweep();
        break;
    }
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.enabled = false;
    this.silenceReasons.add("disposed");
    this.detachLifecycleListeners();

    if (this.ambientBed) {
      try {
        this.ambientBed.oscLow.stop();
        this.ambientBed.oscFifth.stop();
        this.ambientBed.lfo.stop();
        this.ambientBed.oscLow.disconnect();
        this.ambientBed.oscFifth.disconnect();
        this.ambientBed.lfo.disconnect();
        this.ambientBed.lfoGain.disconnect();
        this.ambientBed.filter.disconnect();
        this.ambientBed.bedGain.disconnect();
      } catch {
        // Ignore teardown race conditions
      }
      this.ambientBed = null;
    }

    if (this.masterGain) {
      try {
        this.masterGain.disconnect();
      } catch {
        // Ignore disconnect errors
      }
      this.masterGain = null;
    }

    if (this.ctx) {
      const ctx = this.ctx;
      this.ctx = null;
      try {
        void ctx.close().catch(() => {});
      } catch {
        // Ignore close errors
      }
    }
  }
}
