"use client";

/**
 * Procedural Web Audio API tactical sound synthesizer for DEADFALL.
 * Zero external audio files — generates restrained, physical hardware clicks,
 * ascending Balatro-style path lock-in tones, Aegis Shield charge sweeps,
 * Deadfall trap thuds, and Core breach harmonic chords.
 */

const MUTE_KEY = "deadfall:sfx-muted";

class TacticalAudio {
  private ctx: AudioContext | null = null;
  private muted = false;

  constructor() {
    if (typeof window !== "undefined") {
      try {
        this.muted = window.localStorage.getItem(MUTE_KEY) === "1";
      } catch {
        this.muted = false;
      }
    }
  }

  isMuted(): boolean {
    return this.muted;
  }

  setMuted(next: boolean): void {
    this.muted = next;
    if (typeof window !== "undefined") {
      try {
        window.localStorage.setItem(MUTE_KEY, next ? "1" : "0");
      } catch {
        // ignore storage errors
      }
    }
  }

  private ensureContext(): AudioContext | null {
    if (this.muted || typeof window === "undefined") return null;
    if (!this.ctx) {
      const Ctor =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return null;
      this.ctx = new Ctor();
    }
    if (this.ctx.state === "suspended") {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  private tone(opts: {
    freq: number;
    endFreq?: number;
    duration: number;
    type?: OscillatorType;
    gain?: number;
    delay?: number;
    filterFreq?: number;
  }) {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime + (opts.delay ?? 0);
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = opts.type ?? "triangle";
    osc.frequency.setValueAtTime(opts.freq, now);
    if (opts.endFreq !== undefined) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, opts.endFreq), now + opts.duration);
    }

    const peak = opts.gain ?? 0.08;
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(peak, now + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, now + opts.duration);

    if (opts.filterFreq) {
      const filter = ctx.createBiquadFilter();
      filter.type = "lowpass";
      filter.frequency.setValueAtTime(opts.filterFreq, now);
      osc.connect(filter);
      filter.connect(g);
    } else {
      osc.connect(g);
    }

    g.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + opts.duration + 0.02);
  }

  click(): void {
    this.tone({ freq: 860, endFreq: 420, duration: 0.028, type: "triangle", gain: 0.045 });
  }

  hover(): void {
    // Only play subtle hover ticks once a user gesture has already unlocked Web Audio.
    if (this.ctx?.state !== "running") return;
    this.tone({ freq: 1200, endFreq: 900, duration: 0.018, type: "sine", gain: 0.018 });
  }

  stepSelect(stepIndex: number): void {
    // Ascending harmonic progression across steps 1 -> 4
    const pitches = [329.63, 440.0, 554.37, 659.25];
    const base = pitches[Math.min(Math.max(stepIndex, 0), 3)]!;
    // Low mechanical switch thud + crystalline pitch lock
    this.tone({ freq: 140, endFreq: 68, duration: 0.055, type: "sine", gain: 0.085 });
    this.tone({ freq: base, endFreq: base * 1.015, duration: 0.14, type: "triangle", gain: 0.07 });
    if (stepIndex === 3) {
      // Full 4-step vector armed harmonic overtone
      this.tone({
        freq: 987.77,
        duration: 0.22,
        type: "sine",
        gain: 0.045,
        delay: 0.045,
      });
    }
  }

  stepUndo(): void {
    this.tone({ freq: 340, endFreq: 190, duration: 0.06, type: "triangle", gain: 0.05 });
  }

  shieldToggle(armed: boolean): void {
    if (armed) {
      this.tone({ freq: 190, endFreq: 540, duration: 0.18, type: "sawtooth", gain: 0.05, filterFreq: 1400 });
      this.tone({ freq: 540, endFreq: 660, duration: 0.16, type: "sine", gain: 0.055, delay: 0.08 });
    } else {
      this.tone({ freq: 440, endFreq: 160, duration: 0.14, type: "triangle", gain: 0.05 });
    }
  }

  shieldAbsorb(): void {
    // Crisp metallic kinetic deflection ring + damped sub-impact
    this.tone({ freq: 165, endFreq: 72, duration: 0.14, type: "sine", gain: 0.1 });
    this.tone({ freq: 920, endFreq: 1380, duration: 0.18, type: "triangle", gain: 0.065, delay: 0.015 });
    this.tone({ freq: 1480, endFreq: 1120, duration: 0.22, type: "sine", gain: 0.045, delay: 0.05 });
  }

  breachLaunch(): void {
    // Heavy sub-bass drop + high-tech cipher uplink burst
    this.tone({ freq: 125, endFreq: 42, duration: 0.34, type: "sine", gain: 0.13 });
    this.tone({ freq: 520, endFreq: 1040, duration: 0.12, type: "triangle", gain: 0.045, delay: 0.03 });
    this.tone({ freq: 780, endFreq: 1560, duration: 0.14, type: "sine", gain: 0.035, delay: 0.11 });
  }

  intelSafe(): void {
    this.tone({ freq: 523.25, duration: 0.14, type: "sine", gain: 0.07 });
    this.tone({ freq: 783.99, duration: 0.24, type: "triangle", gain: 0.065, delay: 0.07 });
  }

  intelTrap(): void {
    // Heavy deadfall detonation thud + filtered crimson alarm
    this.tone({ freq: 135, endFreq: 38, duration: 0.32, type: "sawtooth", gain: 0.11, filterFreq: 360 });
    this.tone({ freq: 210, endFreq: 115, duration: 0.22, type: "square", gain: 0.045, delay: 0.05, filterFreq: 650 });
  }

  coreVictory(): void {
    const chord = [523.25, 659.25, 783.99, 1046.5];
    chord.forEach((freq, idx) => {
      this.tone({
        freq,
        duration: 0.45,
        type: idx === 3 ? "sine" : "triangle",
        gain: 0.075,
        delay: idx * 0.065,
      });
    });
  }
}

export const sfx = new TacticalAudio();
