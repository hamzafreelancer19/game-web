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
  public playSwitch(weapon: WeaponId = 'pulse'): void {
    const a = this.getOut();
    if (!a) return;
    const { ctx } = a;
    const target = this.sfxGain || a.out;
    const now = ctx.currentTime;
    const isHeavy = weapon === 'm40' || weapon === 'woodpecker';
    const isPistol = weapon === 'desert_eagle';
    const bpBase = isPistol ? 2200 : isHeavy ? 1250 : 1650;
    if (this.noiseBuffer) {
      const n = ctx.createBufferSource();
      n.buffer = this.noiseBuffer;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(bpBase, now);
      bp.frequency.exponentialRampToValueAtTime(bpBase * 1.65, now + 0.075);
      bp.Q.value = 2.2;
      const ng = ctx.createGain();
      ng.gain.setValueAtTime(isHeavy ? 0.21 : 0.17, now);
      ng.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
      n.connect(bp).connect(ng).connect(target);
      n.start(now);
      n.stop(now + 0.095);
    }
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(isPistol ? 480 : isHeavy ? 250 : 340, now + 0.045);
    osc.frequency.exponentialRampToValueAtTime(isPistol ? 240 : isHeavy ? 120 : 180, now + 0.115);
    g.gain.setValueAtTime(0.12, now + 0.045);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.125);
    osc.connect(g).connect(target);
    osc.start(now + 0.045);
    osc.stop(now + 0.135);
  }

  /** Tactile glove slide and mechanical action check during weapon inspection */
  public playInspect(weapon: WeaponId): void {
    const a = this.getOut();
    if (!a) return;
    const { ctx } = a;
    const target = this.sfxGain || a.out;
    const now = ctx.currentTime;

    const mechTap = (offset: number, fStart: number, fEnd: number, gainAmt: number) => {
      const t = now + offset;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(fStart, t);
      osc.frequency.exponentialRampToValueAtTime(fEnd, t + 0.045);
      g.gain.setValueAtTime(gainAmt, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.055);
      osc.connect(g).connect(target);
      osc.start(t);
      osc.stop(t + 0.06);
    };

    // Subtle fabric glove rustle at start
    if (this.noiseBuffer) {
      const n = ctx.createBufferSource();
      n.buffer = this.noiseBuffer;
      const lp = ctx.createBiquadFilter();
      lp.type = 'bandpass';
      lp.frequency.setValueAtTime(920, now);
      lp.Q.value = 1.1;
      const ng = ctx.createGain();
      ng.gain.setValueAtTime(0.001, now);
      ng.gain.linearRampToValueAtTime(0.075, now + 0.14);
      ng.gain.exponentialRampToValueAtTime(0.001, now + 0.34);
      n.connect(lp).connect(ng).connect(target);
      n.start(now);
      n.stop(now + 0.36);
    }

    if (weapon === 'm40') {
      mechTap(0.75, 580, 920, 0.1);
      mechTap(1.08, 420, 260, 0.09);
      mechTap(1.42, 760, 480, 0.12);
    } else if (weapon === 'desert_eagle') {
      mechTap(0.7, 940, 620, 0.1);
      mechTap(1.05, 1180, 740, 0.11);
    } else {
      mechTap(0.75, 720, 480, 0.09);
      mechTap(1.25, 960, 580, 0.1);
    }
  }

  /**
   * Layered original weapon synthesis per firearm class:
   * 1. Mechanical/ballistic noise crack
   * 2. Low punch body (barrel concussion)
   * 3. Distinct action resonance (plus delayed bolt-action cycle for M40)
   */
  public playShot(weapon: WeaponId): void {
    const a = this.getOut();
    if (!a) return;
    const { ctx } = a;
    const out = this.sfxGain || a.out;
    const now = ctx.currentTime;
    const jitter = 0.96 + Math.random() * 0.08;

    // Layer 1: Ballistic crack transient
    if (this.noiseBuffer) {
      const noise = ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      const ng = ctx.createGain();
      if (weapon === 'desert_eagle') {
        bp.frequency.setValueAtTime(1850 * jitter, now);
        bp.Q.value = 0.95;
        ng.gain.setValueAtTime(0.46, now);
        ng.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
      } else if (weapon === 'woodpecker') {
        bp.frequency.setValueAtTime(2450 * jitter, now);
        bp.Q.value = 1.15;
        ng.gain.setValueAtTime(0.42, now);
        ng.gain.exponentialRampToValueAtTime(0.001, now + 0.125);
      } else if (weapon === 'ump') {
        bp.frequency.setValueAtTime(2650 * jitter, now);
        bp.Q.value = 1.85;
        ng.gain.setValueAtTime(0.25, now);
        ng.gain.exponentialRampToValueAtTime(0.001, now + 0.052);
      } else if (weapon === 'm40') {
        bp.frequency.setValueAtTime(1450 * jitter, now);
        bp.Q.value = 0.85;
        ng.gain.setValueAtTime(0.52, now);
        ng.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
      } else {
        // pulse
        bp.frequency.setValueAtTime(2100 * jitter, now);
        bp.Q.value = 1.4;
        ng.gain.setValueAtTime(0.32, now);
        ng.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
      }
      noise.connect(bp).connect(ng).connect(out);
      noise.start(now);
      noise.stop(now + 0.24);
    }

    // Layer 2: Punchy barrel concussion body
    const sub = ctx.createOscillator();
    const sg = ctx.createGain();
    sub.type = 'sine';
    if (weapon === 'desert_eagle') {
      sub.frequency.setValueAtTime(160 * jitter, now);
      sub.frequency.exponentialRampToValueAtTime(34, now + 0.18);
      sg.gain.setValueAtTime(0.52, now);
      sg.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
    } else if (weapon === 'woodpecker') {
      sub.frequency.setValueAtTime(195 * jitter, now);
      sub.frequency.exponentialRampToValueAtTime(40, now + 0.16);
      sg.gain.setValueAtTime(0.45, now);
      sg.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    } else if (weapon === 'ump') {
      sub.frequency.setValueAtTime(235 * jitter, now);
      sub.frequency.exponentialRampToValueAtTime(64, now + 0.068);
      sg.gain.setValueAtTime(0.28, now);
      sg.gain.exponentialRampToValueAtTime(0.001, now + 0.078);
    } else if (weapon === 'm40') {
      sub.frequency.setValueAtTime(148 * jitter, now);
      sub.frequency.exponentialRampToValueAtTime(28, now + 0.28);
      sg.gain.setValueAtTime(0.58, now);
      sg.gain.exponentialRampToValueAtTime(0.001, now + 0.32);
    } else {
      sub.frequency.setValueAtTime(210 * jitter, now);
      sub.frequency.exponentialRampToValueAtTime(48, now + 0.11);
      sg.gain.setValueAtTime(0.38, now);
      sg.gain.exponentialRampToValueAtTime(0.001, now + 0.13);
    }
    sub.connect(sg).connect(out);
    sub.start(now);
    sub.stop(now + 0.34);

    // Layer 3: Signature mechanical / coil transient
    const coil = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const cg = ctx.createGain();
    filter.type = 'lowpass';

    if (weapon === 'desert_eagle') {
      coil.type = 'sawtooth';
      coil.frequency.setValueAtTime(920 * jitter, now);
      coil.frequency.exponentialRampToValueAtTime(125, now + 0.16);
      filter.frequency.setValueAtTime(3400, now);
      filter.frequency.exponentialRampToValueAtTime(520, now + 0.16);
      cg.gain.setValueAtTime(0.21, now);
      cg.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    } else if (weapon === 'woodpecker') {
      coil.type = 'sawtooth';
      coil.frequency.setValueAtTime(1180 * jitter, now);
      coil.frequency.exponentialRampToValueAtTime(110, now + 0.2);
      filter.frequency.setValueAtTime(3800, now);
      filter.frequency.exponentialRampToValueAtTime(480, now + 0.2);
      cg.gain.setValueAtTime(0.22, now);
      cg.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
    } else if (weapon === 'ump') {
      coil.type = 'triangle';
      coil.frequency.setValueAtTime(860 * jitter, now);
      coil.frequency.exponentialRampToValueAtTime(210, now + 0.065);
      filter.frequency.setValueAtTime(2800, now);
      filter.frequency.exponentialRampToValueAtTime(760, now + 0.065);
      cg.gain.setValueAtTime(0.15, now);
      cg.gain.exponentialRampToValueAtTime(0.001, now + 0.072);
    } else if (weapon === 'm40') {
      coil.type = 'sawtooth';
      coil.frequency.setValueAtTime(1380 * jitter, now);
      coil.frequency.exponentialRampToValueAtTime(76, now + 0.34);
      filter.frequency.setValueAtTime(4400, now);
      filter.frequency.exponentialRampToValueAtTime(380, now + 0.34);
      cg.gain.setValueAtTime(0.25, now);
      cg.gain.exponentialRampToValueAtTime(0.001, now + 0.36);
    } else {
      coil.type = 'sawtooth';
      coil.frequency.setValueAtTime(720 * jitter, now);
      coil.frequency.exponentialRampToValueAtTime(145, now + 0.12);
      filter.frequency.setValueAtTime(2600, now);
      filter.frequency.exponentialRampToValueAtTime(540, now + 0.12);
      cg.gain.setValueAtTime(0.18, now);
      cg.gain.exponentialRampToValueAtTime(0.001, now + 0.13);
    }

    coil.connect(filter).connect(cg).connect(out);
    coil.start(now);
    coil.stop(now + 0.38);

    // M40A5 post-shot bolt lift + pull + lock foley cadence
    if (weapon === 'm40') {
      const boltClick = (offset: number, fStart: number, fEnd: number, gainAmt: number) => {
        const t = now + offset;
        const bOsc = ctx.createOscillator();
        const bGain = ctx.createGain();
        bOsc.type = 'triangle';
        bOsc.frequency.setValueAtTime(fStart, t);
        bOsc.frequency.exponentialRampToValueAtTime(fEnd, t + 0.048);
        bGain.gain.setValueAtTime(gainAmt, t);
        bGain.gain.exponentialRampToValueAtTime(0.001, t + 0.055);
        bOsc.connect(bGain).connect(out);
        bOsc.start(t);
        bOsc.stop(t + 0.06);
      };
      boltClick(0.36, 720, 1080, 0.11); // bolt lift
      boltClick(0.54, 980, 560, 0.13);  // pull back & brass eject
      boltClick(0.78, 640, 390, 0.14);  // push forward & lock down
    }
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
   * Weapon-specific multi-stage reload foley synced to each weapon's animation:
   * - pistol slide-lock (Desert Eagle)
   * - HK slap (UMP-45)
   * - DMR rock-in (Woodpecker)
   * - Bolt-action magazine + action check (M40)
   * - Modular cell swap (SR-07)
   */
  public playReload(weaponOrDuration: WeaponId | number = 'pulse', durationMs = 1350): void {
    const a = this.getOut();
    if (!a) return;
    const { ctx, sfx } = a;
    const now = ctx.currentTime;
    const weapon: WeaponId = typeof weaponOrDuration === 'string' ? weaponOrDuration : 'pulse';
    const ms = typeof weaponOrDuration === 'number' ? weaponOrDuration : durationMs;
    const dur = Math.max(0.7, ms / 1000);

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

    if (weapon === 'desert_eagle') {
      mechClick(dur * 0.14, 620, 340, 0.14, 0.04); // mag catch click
      mechClick(dur * 0.52, 460, 820, 0.19, 0.055); // grip heel mag slam
      mechClick(dur * 0.8, 1280, 520, 0.22, 0.05); // heavy steel slide release snap
    } else if (weapon === 'ump') {
      mechClick(dur * 0.16, 520, 290, 0.13, 0.045); // paddle mag release
      mechClick(dur * 0.54, 410, 740, 0.18, 0.06); // stick mag seat
      mechClick(dur * 0.78, 1340, 480, 0.24, 0.065); // HK slap charging handle!
    } else if (weapon === 'm40') {
      mechClick(dur * 0.12, 410, 240, 0.14, 0.06); // floorplate box eject
      mechClick(dur * 0.48, 340, 620, 0.19, 0.075); // crisp steel mag lock
      mechClick(dur * 0.72, 760, 1080, 0.13, 0.05); // bolt handle lift/pull
      mechClick(dur * 0.88, 920, 420, 0.18, 0.065); // chamber round & bolt lock
    } else if (weapon === 'woodpecker') {
      mechClick(dur * 0.15, 450, 250, 0.14, 0.055);
      mechClick(dur * 0.52, 370, 710, 0.2, 0.07);
      mechClick(dur * 0.8, 1060, 460, 0.21, 0.06);
    } else {
      mechClick(dur * 0.16, 480, 260, 0.14, 0.05);
      mechClick(dur * 0.56, 360, 690, 0.18, 0.07);
      mechClick(dur * 0.76, 820, 540, 0.14, 0.045);
      mechClick(dur * 0.85, 1180, 420, 0.2, 0.06);
    }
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
