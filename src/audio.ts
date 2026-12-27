import type { WeaponId } from './types.ts';

class GameAudio {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private masterFilter: BiquadFilterNode | null = null;
  private sfxGain: GainNode | null = null;
  private reverbSend: GainNode | null = null;
  private convolver: ConvolverNode | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private soundEnabled = true;
  private soundVolume = 0.65;
  private musicEnabled = false;
  private musicVolume = 0.25;
  private musicGain: GainNode | null = null;
  private musicOscA: OscillatorNode | null = null;
  private musicOscB: OscillatorNode | null = null;

  public configure(soundEnabled: boolean, soundVolume: number, musicEnabled: boolean, musicVolume: number): void {
    this.soundEnabled = soundEnabled;
    this.soundVolume = soundVolume;
    this.musicEnabled = musicEnabled;
    this.musicVolume = musicVolume;
    if (this.masterGain && this.ctx) {
      const target = this.soundEnabled ? Math.max(0, Math.min(1, this.soundVolume)) : 0;
      this.masterGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.02);
    }
    this.syncMusic();
  }

  /** Smoothly ducks high frequencies when paused without cutting active audio tails */
  public setPausedMix(paused: boolean): void {
    if (!this.ctx || !this.masterFilter) return;
    this.masterFilter.frequency.setTargetAtTime(paused ? 1150 : 18500, this.ctx.currentTime, 0.08);
  }

  public unlock(): void {
    if (typeof window === 'undefined') return;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();

      // Master gentle low-pass (for smooth pause ducking) + compressor/limiter
      this.masterFilter = this.ctx.createBiquadFilter();
      this.masterFilter.type = 'lowpass';
      this.masterFilter.frequency.value = 18500;
      this.masterFilter.Q.value = 0.6;

      this.compressor = this.ctx.createDynamicsCompressor();
      this.compressor.threshold.value = -16;
      this.compressor.knee.value = 14;
      this.compressor.ratio.value = 5.5;
      this.compressor.attack.value = 0.0025;
      this.compressor.release.value = 0.14;

      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.soundEnabled ? Math.max(0, Math.min(1, this.soundVolume)) : 0;

      this.sfxGain = this.ctx.createGain();
      this.sfxGain.gain.value = 0.92;

      // Subtle procedural short room reflection impulse (0.28s) for crisp realistic weapon air
      const irLen = Math.floor(this.ctx.sampleRate * 0.28);
      const irBuf = this.ctx.createBuffer(2, irLen, this.ctx.sampleRate);
      for (let ch = 0; ch < 2; ch++) {
        const chData = irBuf.getChannelData(ch);
        for (let i = 0; i < irLen; i++) {
          const t = i / irLen;
          chData[i] = (Math.random() * 2 - 1) * Math.pow(1 - t, 3.2) * (i < 160 ? 0.6 : 1);
        }
      }
      this.convolver = this.ctx.createConvolver();
      this.convolver.buffer = irBuf;
      this.reverbSend = this.ctx.createGain();
      this.reverbSend.gain.value = 0.18;

      this.sfxGain.connect(this.masterGain);
      this.sfxGain.connect(this.reverbSend);
      this.reverbSend.connect(this.convolver);
      this.convolver.connect(this.masterGain);

      this.masterGain.connect(this.masterFilter);
      this.masterFilter.connect(this.compressor);
      this.compressor.connect(this.ctx.destination);

      // Pre-generate 0.5s white noise buffer once for crisp gun transients & reload foley
      const len = Math.floor(this.ctx.sampleRate * 0.5);
      const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) {
        data[i] = Math.random() * 2 - 1;
      }
      this.noiseBuffer = buf;
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    this.syncMusic();
  }

  private getOut(): { ctx: AudioContext; out: AudioNode; sfx: AudioNode; vol: number } | null {
    if (!this.soundEnabled || !this.ctx || !this.masterGain) return null;
    const vol = Math.max(0, Math.min(1, this.soundVolume));
    if (vol <= 0.001) return null;
    return { ctx: this.ctx, out: this.masterGain, sfx: this.sfxGain || this.masterGain, vol };
  }

  public playClick(): void {
    const a = this.getOut();
    if (!a) return;
    const { ctx, out } = a;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(520, now);
    osc.frequency.exponentialRampToValueAtTime(840, now + 0.032);
    g.gain.setValueAtTime(0.09, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.045);
    osc.connect(g).connect(out);
    osc.start(now);
    osc.stop(now + 0.052);
  }

  /** Metallic receiver click-clack when swapping weapons */
  public playSwitch(): void {
    const a = this.getOut();
    if (!a) return;
    const { ctx } = a;
    const target = this.sfxGain || a.out;
    const now = ctx.currentTime;
    if (this.noiseBuffer) {
      const n = ctx.createBufferSource();
      n.buffer = this.noiseBuffer;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(1650, now);
      bp.frequency.exponentialRampToValueAtTime(2950, now + 0.07);
      bp.Q.value = 2.2;
      const ng = ctx.createGain();
      ng.gain.setValueAtTime(0.18, now);
      ng.gain.exponentialRampToValueAtTime(0.001, now + 0.085);
      n.connect(bp).connect(ng).connect(target);
      n.start(now);
      n.stop(now + 0.09);
    }
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(340, now + 0.05);
    osc.frequency.exponentialRampToValueAtTime(180, now + 0.11);
    g.gain.setValueAtTime(0.12, now + 0.05);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
    osc.connect(g).connect(target);
    osc.start(now + 0.05);
    osc.stop(now + 0.13);
  }

  /**
   * Layered original procedural sci-fi tactical rifle audio:
   * 1. Mechanical transient crack (filtered noise burst)
   * 2. Low punch body (fast sine/triangle pitch drop)
   * 3. Distinct harmonic energy signature per weapon class
   */
  public playShot(weapon: WeaponId): void {
    const a = this.getOut();
    if (!a) return;
    const { ctx } = a;
    const out = this.sfxGain || a.out;
    const now = ctx.currentTime;
    // Slight organic pitch randomization so rapid fire sounds alive, never robotic
    const jitter = 0.96 + Math.random() * 0.08;

    // Layer 1: Crisp mechanical noise transient
    if (this.noiseBuffer) {
      const noise = ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      const ng = ctx.createGain();
      if (weapon === 'pulse') {
        bp.frequency.setValueAtTime(2100 * jitter, now);
        bp.Q.value = 1.4;
        ng.gain.setValueAtTime(0.32, now);
        ng.gain.exponentialRampToValueAtTime(0.001, now + 0.075);
      } else if (weapon === 'rapid') {
        bp.frequency.setValueAtTime(2900 * jitter, now);
        bp.Q.value = 1.8;
        ng.gain.setValueAtTime(0.24, now);
        ng.gain.exponentialRampToValueAtTime(0.001, now + 0.048);
      } else {
        bp.frequency.setValueAtTime(1600 * jitter, now);
        bp.Q.value = 1.0;
        ng.gain.setValueAtTime(0.42, now);
        ng.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
      }
      noise.connect(bp).connect(ng).connect(out);
      noise.start(now);
      noise.stop(now + 0.16);
    }

    // Layer 2: Punchy sub-thump body
    const sub = ctx.createOscillator();
    const sg = ctx.createGain();
    sub.type = 'sine';
    if (weapon === 'pulse') {
      sub.frequency.setValueAtTime(210 * jitter, now);
      sub.frequency.exponentialRampToValueAtTime(48, now + 0.11);
      sg.gain.setValueAtTime(0.38, now);
      sg.gain.exponentialRampToValueAtTime(0.001, now + 0.13);
    } else if (weapon === 'rapid') {
      sub.frequency.setValueAtTime(240 * jitter, now);
      sub.frequency.exponentialRampToValueAtTime(62, now + 0.065);
      sg.gain.setValueAtTime(0.26, now);
      sg.gain.exponentialRampToValueAtTime(0.001, now + 0.075);
    } else {
      sub.frequency.setValueAtTime(175 * jitter, now);
      sub.frequency.exponentialRampToValueAtTime(34, now + 0.24);
      sg.gain.setValueAtTime(0.5, now);
      sg.gain.exponentialRampToValueAtTime(0.001, now + 0.27);
    }
    sub.connect(sg).connect(out);
    sub.start(now);
    sub.stop(now + 0.29);

    // Layer 3: Tactical energy coil harmonic sweep
    const coil = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const cg = ctx.createGain();
    filter.type = 'lowpass';

    if (weapon === 'pulse') {
      coil.type = 'sawtooth';
      coil.frequency.setValueAtTime(720 * jitter, now);
      coil.frequency.exponentialRampToValueAtTime(145, now + 0.12);
      filter.frequency.setValueAtTime(2600, now);
      filter.frequency.exponentialRampToValueAtTime(540, now + 0.12);
      cg.gain.setValueAtTime(0.18, now);
      cg.gain.exponentialRampToValueAtTime(0.001, now + 0.13);
    } else if (weapon === 'rapid') {
      coil.type = 'triangle';
      coil.frequency.setValueAtTime(980 * jitter, now);
      coil.frequency.exponentialRampToValueAtTime(220, now + 0.068);
      filter.frequency.setValueAtTime(3100, now);
      filter.frequency.exponentialRampToValueAtTime(780, now + 0.068);
      cg.gain.setValueAtTime(0.16, now);
      cg.gain.exponentialRampToValueAtTime(0.001, now + 0.075);
    } else {
      // LR-4 Rail DMR metallic whip + deep harmonic tail
      coil.type = 'sawtooth';
      coil.frequency.setValueAtTime(1320 * jitter, now);
      coil.frequency.exponentialRampToValueAtTime(92, now + 0.28);
      filter.frequency.setValueAtTime(4200, now);
      filter.frequency.exponentialRampToValueAtTime(420, now + 0.28);
      cg.gain.setValueAtTime(0.24, now);
      cg.gain.exponentialRampToValueAtTime(0.001, now + 0.3);
    }

    coil.connect(filter).connect(cg).connect(out);
    coil.start(now);
    coil.stop(now + 0.32);
  }

  /** Dry-fire metallic click when pressing fire with an empty magazine */
  public playEmptyClick(): void {
    const a = this.getOut();
    if (!a) return;
    const { ctx, sfx } = a;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(1650, now);
    osc.frequency.exponentialRampToValueAtTime(620, now + 0.028);
    g.gain.setValueAtTime(0.095, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.036);
    osc.connect(g).connect(sfx);
    osc.start(now);
    osc.stop(now + 0.042);

    if (this.noiseBuffer) {
      const n = ctx.createBufferSource();
      n.buffer = this.noiseBuffer;
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 3400;
      const ng = ctx.createGain();
      ng.gain.setValueAtTime(0.11, now);
      ng.gain.exponentialRampToValueAtTime(0.001, now + 0.024);
      n.connect(hp).connect(ng).connect(sfx);
      n.start(now);
      n.stop(now + 0.03);
    }
  }

  /** Crisp commercial FPS hitmarker tick + harmonic confirmation chime on target destruction */
  public playHit(eliminated = false): void {
    const a = this.getOut();
    if (!a) return;
    const { ctx, sfx } = a;
    const now = ctx.currentTime;

    const tick = ctx.createOscillator();
    const tg = ctx.createGain();
    tick.type = 'triangle';
    tick.frequency.setValueAtTime(eliminated ? 1480 : 1920, now);
    tick.frequency.exponentialRampToValueAtTime(eliminated ? 960 : 1120, now + 0.042);
    tg.gain.setValueAtTime(eliminated ? 0.21 : 0.16, now);
    tg.gain.exponentialRampToValueAtTime(0.001, now + 0.055);
    tick.connect(tg).connect(sfx);
    tick.start(now);
    tick.stop(now + 0.065);

    if (eliminated) {
      // Bright harmonic confirmation chord ping for destroyed virtual target
      const chime = ctx.createOscillator();
      const cg = ctx.createGain();
      chime.type = 'sine';
      chime.frequency.setValueAtTime(880, now + 0.035);
      chime.frequency.exponentialRampToValueAtTime(1760, now + 0.15);
      cg.gain.setValueAtTime(0.2, now + 0.035);
      cg.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
      chime.connect(cg).connect(sfx);
      chime.start(now + 0.035);
      chime.stop(now + 0.26);
    }
  }

  /**
   * 3-stage tactical reload foley synced roughly to the weapon's reload animation:
   * 1) Mag latch release  2) Fresh cell lock-in clack  3) Charging-handle rack snap
   */
  public playReload(durationMs = 1350): void {
    const a = this.getOut();
    if (!a) return;
    const { ctx, sfx } = a;
    const now = ctx.currentTime;
    const dur = Math.max(0.7, durationMs / 1000);

    const mechClick = (offsetSec: number, freqStart: number, freqEnd: number, gainAmt: number, len = 0.055) => {
      const t = now + offsetSec;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freqStart, t);
      osc.frequency.exponentialRampToValueAtTime(freqEnd, t + len);
      g.gain.setValueAtTime(gainAmt, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + len + 0.02);
      osc.connect(g).connect(sfx);
      osc.start(t);
      osc.stop(t + len + 0.025);

      if (this.noiseBuffer) {
        const n = ctx.createBufferSource();
        n.buffer = this.noiseBuffer;
        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.value = freqStart * 2.2;
        bp.Q.value = 2.0;
        const ng = ctx.createGain();
        ng.gain.setValueAtTime(gainAmt * 0.72, t);
        ng.gain.exponentialRampToValueAtTime(0.001, t + len);
        n.connect(bp).connect(ng).connect(sfx);
        n.start(t);
        n.stop(t + len + 0.015);
      }
    };

    // Stage 1: Mag release click (18%)
    mechClick(dur * 0.16, 480, 260, 0.14, 0.05);
    // Stage 2: Fresh energy cell slide & solid seat clack (58%)
    mechClick(dur * 0.56, 360, 690, 0.18, 0.07);
    // Stage 3: Charging handle pull & crisp spring-return snap (78% & 86%)
    mechClick(dur * 0.76, 820, 540, 0.14, 0.045);
    mechClick(dur * 0.85, 1180, 420, 0.2, 0.06);
  }

  public playJump(): void {
    const a = this.getOut();
    if (!a) return;
    const { ctx, sfx } = a;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(190, now);
    osc.frequency.exponentialRampToValueAtTime(410, now + 0.12);
    g.gain.setValueAtTime(0.09, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.13);
    osc.connect(g).connect(sfx);
    osc.start(now);
    osc.stop(now + 0.14);
  }

  public playCountdown(go = false): void {
    const a = this.getOut();
    if (!a) return;
    const { ctx, sfx } = a;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(go ? 880 : 440, now);
    g.gain.setValueAtTime(0.16, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + (go ? 0.28 : 0.14));
    osc.connect(g).connect(sfx);
    osc.start(now);
    osc.stop(now + (go ? 0.3 : 0.16));
  }

  public playResult(victory: boolean): void {
    const a = this.getOut();
    if (!a) return;
    const { ctx, sfx } = a;
    const now = ctx.currentTime;
    const seq = victory ? [523.25, 659.25, 783.99, 1046.5] : [392.0, 349.23, 293.66, 220.0];
    seq.forEach((f, i) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      const t = now + i * 0.12;
      osc.type = victory ? 'triangle' : 'sawtooth';
      osc.frequency.setValueAtTime(f, t);
      g.gain.setValueAtTime(0.13, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.34);
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(victory ? 2800 : 900, t);
      osc.connect(filter).connect(g).connect(sfx);
      osc.start(t);
      osc.stop(t + 0.36);
    });
  }

  private syncMusic(): void {
    if (!this.ctx) return;
    if (!this.musicEnabled || this.musicVolume <= 0.001) {
      if (this.musicGain) {
        this.musicGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.12);
      }
      return;
    }
    if (!this.musicOscA) {
      const gain = this.ctx.createGain();
      gain.gain.value = 0;
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 340;
      const oscA = this.ctx.createOscillator();
      oscA.type = 'sawtooth';
      oscA.frequency.value = 55;
      const oscB = this.ctx.createOscillator();
      oscB.type = 'triangle';
      oscB.frequency.value = 82.41;
      oscA.connect(filter);
      oscB.connect(filter);
      filter.connect(gain).connect(this.masterFilter || this.ctx.destination);
      oscA.start();
      oscB.start();
      this.musicGain = gain;
      this.musicOscA = oscA;
      this.musicOscB = oscB;
    }
    if (this.musicGain) {
      this.musicGain.gain.setTargetAtTime(this.musicVolume * 0.06, this.ctx.currentTime, 0.2);
    }
  }

  public dispose(): void {
    try {
      this.musicOscA?.stop();
      this.musicOscB?.stop();
      this.ctx?.close();
    } catch {
      // ignore
    }
    this.ctx = null;
    this.masterGain = null;
    this.masterFilter = null;
    this.sfxGain = null;
    this.reverbSend = null;
    this.convolver = null;
    this.compressor = null;
    this.noiseBuffer = null;
    this.musicOscA = null;
    this.musicOscB = null;
    this.musicGain = null;
  }
}

export const gameAudio = new GameAudio();

/** Optional mobile haptic vibration with graceful no-op fallback on unsupported browsers */
export function triggerHaptic(pattern: number | number[], enabled: boolean): void {
  if (!enabled || typeof navigator === 'undefined') return;
  try {
    if (typeof navigator.vibrate === 'function') {
      navigator.vibrate(pattern);
    }
  } catch {
    // ignore unsupported or blocked vibration API
  }
}
