import { EngineProfile, GameSettings, MapId, SurfaceType } from '../types/game';

export type MusicMode = 'menu' | 'gameover' | MapId | 'none';

interface MusicThemeConfig {
  bpm: number;
  bassNotes: number[]; // MIDI notes
  leadNotes: number[];
  bassWave: OscillatorType;
  leadWave: OscillatorType;
  filterCutoff: number;
}

const THEME_CONFIGS: Record<Exclude<MusicMode, 'none' | 'gameover'>, MusicThemeConfig> = {
  menu: {
    bpm: 112,
    bassNotes: [40, 40, 43, 45, 40, 40, 47, 45],
    leadNotes: [64, 67, 71, 69, 67, 64, 62, 64],
    bassWave: 'sawtooth',
    leadWave: 'triangle',
    filterCutoff: 950,
  },
  green_hills: {
    bpm: 120,
    bassNotes: [48, 48, 55, 55, 50, 50, 53, 55],
    leadNotes: [72, 76, 79, 76, 74, 72, 74, 79],
    bassWave: 'triangle',
    leadWave: 'sine',
    filterCutoff: 1400,
  },
  desert_dunes: {
    bpm: 114,
    bassNotes: [38, 38, 39, 43, 38, 38, 45, 44],
    leadNotes: [62, 63, 66, 69, 67, 66, 63, 62],
    bassWave: 'sawtooth',
    leadWave: 'triangle',
    filterCutoff: 1100,
  },
  snow_mountains: {
    bpm: 102,
    bassNotes: [45, 45, 48, 52, 43, 43, 47, 50],
    leadNotes: [76, 79, 84, 83, 79, 76, 74, 76],
    bassWave: 'sine',
    leadWave: 'sine',
    filterCutoff: 1600,
  },
  night_city: {
    bpm: 128,
    bassNotes: [36, 36, 43, 43, 39, 39, 41, 43],
    leadNotes: [60, 67, 72, 70, 67, 63, 67, 65],
    bassWave: 'sawtooth',
    leadWave: 'square',
    filterCutoff: 1250,
  },
  jungle_road: {
    bpm: 118,
    bassNotes: [41, 41, 46, 48, 41, 41, 44, 46],
    leadNotes: [65, 68, 72, 70, 68, 65, 63, 65],
    bassWave: 'triangle',
    leadWave: 'triangle',
    filterCutoff: 1200,
  },
  volcano_valley: {
    bpm: 132,
    bassNotes: [34, 34, 35, 38, 34, 34, 40, 39],
    leadNotes: [58, 59, 62, 65, 64, 62, 59, 58],
    bassWave: 'sawtooth',
    leadWave: 'sawtooth',
    filterCutoff: 850,
  },
  red_canyon: {
    bpm: 122,
    bassNotes: [43, 43, 46, 48, 43, 43, 50, 48],
    leadNotes: [67, 70, 74, 72, 70, 67, 65, 67],
    bassWave: 'sawtooth',
    leadWave: 'triangle',
    filterCutoff: 1180,
  },
  neon_highway: {
    bpm: 136,
    bassNotes: [36, 36, 44, 44, 41, 41, 43, 43],
    leadNotes: [60, 67, 72, 75, 72, 68, 67, 72],
    bassWave: 'sawtooth',
    leadWave: 'square',
    filterCutoff: 1550,
  },
  lunar_crater: {
    bpm: 96,
    bassNotes: [42, 42, 49, 47, 42, 42, 45, 49],
    leadNotes: [73, 76, 80, 78, 76, 73, 71, 73],
    bassWave: 'sine',
    leadWave: 'sine',
    filterCutoff: 1700,
  },
};

function midiToFreq(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

class SoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;

  // Continuous gameplay loops
  private engineActive = false;
  private engineOsc1: OscillatorNode | null = null;
  private engineOsc2: OscillatorNode | null = null;
  private engineTurboOsc: OscillatorNode | null = null;
  private engineFilter: BiquadFilterNode | null = null;
  private engineGain: GainNode | null = null;
  private engineTurboGain: GainNode | null = null;

  private tireNoise: AudioBufferSourceNode | null = null;
  private tireFilter: BiquadFilterNode | null = null;
  private tireGain: GainNode | null = null;

  private windNoise: AudioBufferSourceNode | null = null;
  private windFilter: BiquadFilterNode | null = null;
  private windGain: GainNode | null = null;

  // Sequencer
  private currentMusicMode: MusicMode = 'none';
  private musicTimer: number | null = null;
  private musicStep = 0;

  private settings: GameSettings = {
    musicVolume: 0.55,
    sfxVolume: 0.75,
    muted: false,
    touchControls: 'auto',
  };

  private unlocked = false;

  public unlock(): void {
    if (typeof window === 'undefined') return;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.musicGain = this.ctx.createGain();
      this.sfxGain = this.ctx.createGain();

      this.musicGain.connect(this.masterGain);
      this.sfxGain.connect(this.masterGain);
      this.masterGain.connect(this.ctx.destination);

      this.noiseBuffer = this.createNoiseBuffer(this.ctx);
      this.applySettings();
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    this.unlocked = true;
    if (this.currentMusicMode !== 'none' && this.musicTimer === null) {
      this.startSequencer();
    }
  }

  public isReady(): boolean {
    return this.unlocked && this.ctx !== null;
  }

  private createNoiseBuffer(ctx: AudioContext): AudioBuffer {
    const length = ctx.sampleRate * 2;
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.99765 * b0 + white * 0.099046;
      b1 = 0.963 * b1 + white * 0.2965164;
      b2 = 0.57 * b2 + white * 1.0526913;
      data[i] = Math.max(-1, Math.min(1, (b0 + b1 + b2 + white * 0.1848) * 0.18));
    }
    return buffer;
  }

  public updateSettings(settings: GameSettings): void {
    this.settings = { ...settings };
    this.applySettings();
  }

  private applySettings(): void {
    if (!this.ctx || !this.masterGain || !this.musicGain || !this.sfxGain) return;
    const t = this.ctx.currentTime;
    this.masterGain.gain.setTargetAtTime(this.settings.muted ? 0 : 1, t, 0.03);
    this.musicGain.gain.setTargetAtTime(this.settings.musicVolume * 0.36, t, 0.04);
    this.sfxGain.gain.setTargetAtTime(this.settings.sfxVolume * 0.85, t, 0.03);
  }

  public setMusicMode(mode: MusicMode): void {
    if (this.currentMusicMode === mode) return;
    this.currentMusicMode = mode;
    this.stopSequencer();
    if (mode === 'none') return;
    if (mode === 'gameover') {
      this.playGameOverSting();
      return;
    }
    if (this.unlocked && this.ctx) {
      this.startSequencer();
    }
  }

  private stopSequencer(): void {
    if (this.musicTimer !== null) {
      window.clearInterval(this.musicTimer);
      this.musicTimer = null;
    }
  }

  private startSequencer(): void {
    this.stopSequencer();
    if (
      this.currentMusicMode === 'none' ||
      this.currentMusicMode === 'gameover' ||
      !this.ctx ||
      !this.musicGain
    ) {
      return;
    }

    const cfg = THEME_CONFIGS[this.currentMusicMode];
    const stepMs = (60 / cfg.bpm / 2) * 1000; // eighth notes
    this.musicStep = 0;

    const tick = () => {
      if (!this.ctx || !this.musicGain || this.ctx.state !== 'running') return;
      if (this.settings.muted || this.settings.musicVolume <= 0.01) return;

      const idx = this.musicStep % cfg.bassNotes.length;
      const now = this.ctx.currentTime;

      // Bass note
      const bassOsc = this.ctx.createOscillator();
      const bassFilter = this.ctx.createBiquadFilter();
      const bassEnv = this.ctx.createGain();
      bassOsc.type = cfg.bassWave;
      bassOsc.frequency.setValueAtTime(midiToFreq(cfg.bassNotes[idx]), now);
      bassFilter.type = 'lowpass';
      bassFilter.frequency.setValueAtTime(cfg.filterCutoff, now);
      bassEnv.gain.setValueAtTime(0.001, now);
      bassEnv.gain.linearRampToValueAtTime(0.24, now + 0.02);
      bassEnv.gain.exponentialRampToValueAtTime(0.001, now + stepMs / 1000 * 0.9);
      bassOsc.connect(bassFilter);
      bassFilter.connect(bassEnv);
      bassEnv.connect(this.musicGain);
      bassOsc.start(now);
      bassOsc.stop(now + stepMs / 1000);

      // Lead note on rhythmic pattern
      if (this.musicStep % 2 === 0 || this.musicStep % 8 === 5) {
        const leadOsc = this.ctx.createOscillator();
        const leadEnv = this.ctx.createGain();
        leadOsc.type = cfg.leadWave;
        leadOsc.frequency.setValueAtTime(midiToFreq(cfg.leadNotes[idx]), now);
        leadEnv.gain.setValueAtTime(0.001, now);
        leadEnv.gain.linearRampToValueAtTime(0.11, now + 0.02);
        leadEnv.gain.exponentialRampToValueAtTime(0.001, now + (stepMs / 1000) * 1.4);
        leadOsc.connect(leadEnv);
        leadEnv.connect(this.musicGain);
        leadOsc.start(now);
        leadOsc.stop(now + (stepMs / 1000) * 1.45);
      }

      // Soft percussive pulse
      if (this.musicStep % 2 === 0 && this.noiseBuffer) {
        const hat = this.ctx.createBufferSource();
        hat.buffer = this.noiseBuffer;
        const hatFilter = this.ctx.createBiquadFilter();
        hatFilter.type = this.musicStep % 4 === 0 ? 'lowpass' : 'highpass';
        hatFilter.frequency.setValueAtTime(this.musicStep % 4 === 0 ? 180 : 4200, now);
        const hatGain = this.ctx.createGain();
        hatGain.gain.setValueAtTime(this.musicStep % 4 === 0 ? 0.22 : 0.06, now);
        hatGain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
        hat.connect(hatFilter);
        hatFilter.connect(hatGain);
        hatGain.connect(this.musicGain);
        hat.start(now);
        hat.stop(now + 0.1);
      }

      this.musicStep++;
    };

    tick();
    this.musicTimer = window.setInterval(tick, stepMs);
  }

  public startDrivingLoops(profile: EngineProfile): void {
    if (!this.ctx || !this.sfxGain || this.engineActive) return;
    this.engineActive = true;
    const now = this.ctx.currentTime;

    this.engineOsc1 = this.ctx.createOscillator();
    this.engineOsc2 = this.ctx.createOscillator();
    this.engineTurboOsc = this.ctx.createOscillator();
    this.engineFilter = this.ctx.createBiquadFilter();
    this.engineGain = this.ctx.createGain();
    this.engineTurboGain = this.ctx.createGain();

    if (profile === 'ev_whine') {
      this.engineOsc1.type = 'sine';
      this.engineOsc2.type = 'triangle';
    } else if (profile === 'v8_muscle' || profile === 'diesel_monster' || profile === 'frost_diesel') {
      this.engineOsc1.type = 'sawtooth';
      this.engineOsc2.type = profile === 'frost_diesel' ? 'triangle' : 'sawtooth';
    } else {
      this.engineOsc1.type = 'sawtooth';
      this.engineOsc2.type = 'triangle';
    }
    this.engineTurboOsc.type = 'sine';

    this.engineFilter.type = 'lowpass';
    this.engineFilter.frequency.setValueAtTime(280, now);
    this.engineFilter.Q.setValueAtTime(2.5, now);

    this.engineGain.gain.setValueAtTime(0.05, now);
    this.engineTurboGain.gain.setValueAtTime(0.0, now);

    this.engineOsc1.connect(this.engineFilter);
    this.engineOsc2.connect(this.engineFilter);
    this.engineFilter.connect(this.engineGain);
    this.engineGain.connect(this.sfxGain);

    this.engineTurboOsc.connect(this.engineTurboGain);
    this.engineTurboGain.connect(this.sfxGain);

    this.engineOsc1.start(now);
    this.engineOsc2.start(now);
    this.engineTurboOsc.start(now);

    if (this.noiseBuffer) {
      this.tireNoise = this.ctx.createBufferSource();
      this.tireNoise.buffer = this.noiseBuffer;
      this.tireNoise.loop = true;
      this.tireFilter = this.ctx.createBiquadFilter();
      this.tireFilter.type = 'bandpass';
      this.tireFilter.frequency.setValueAtTime(900, now);
      this.tireFilter.Q.setValueAtTime(2.0, now);
      this.tireGain = this.ctx.createGain();
      this.tireGain.gain.setValueAtTime(0, now);
      this.tireNoise.connect(this.tireFilter);
      this.tireFilter.connect(this.tireGain);
      this.tireGain.connect(this.sfxGain);
      this.tireNoise.start(now);

      this.windNoise = this.ctx.createBufferSource();
      this.windNoise.buffer = this.noiseBuffer;
      this.windNoise.loop = true;
      this.windFilter = this.ctx.createBiquadFilter();
      this.windFilter.type = 'bandpass';
      this.windFilter.frequency.setValueAtTime(520, now);
      this.windFilter.Q.setValueAtTime(0.9, now);
      this.windGain = this.ctx.createGain();
      this.windGain.gain.setValueAtTime(0, now);
      this.windNoise.connect(this.windFilter);
      this.windFilter.connect(this.windGain);
      this.windGain.connect(this.sfxGain);
      this.windNoise.start(now);
    }
  }

  public updateDrivingLoops(
    profile: EngineProfile,
    speedKmh: number,
    throttle: number,
    braking: boolean,
    grounded: boolean,
    surface: SurfaceType,
    airTime: number,
    hasFuel = true
  ): void {
    if (!this.ctx || !this.engineActive || !this.engineOsc1 || !this.engineOsc2 || !this.engineFilter || !this.engineGain) {
      return;
    }

    const now = this.ctx.currentTime;
    const normSpeed = Math.min(1.3, Math.abs(speedKmh) / 140);

    let baseHz = 44;
    let maxHz = 165;
    let detuneRatio = 1.5;

    switch (profile) {
      case 'ev_whine':
        baseHz = 140;
        maxHz = 720;
        detuneRatio = 2.0;
        break;
      case 'v8_muscle':
        baseHz = 36;
        maxHz = 142;
        detuneRatio = 1.25;
        break;
      case 'diesel_monster':
        baseHz = 32;
        maxHz = 115;
        detuneRatio = 1.33;
        break;
      case 'sports_twin':
        baseHz = 56;
        maxHz = 230;
        detuneRatio = 1.5;
        break;
      case 'turbo_rally':
        baseHz = 52;
        maxHz = 210;
        detuneRatio = 1.49;
        break;
      case 'heavy_4x4':
        baseHz = 38;
        maxHz = 132;
        detuneRatio = 1.34;
        break;
      case 'frost_diesel':
        baseHz = 41;
        maxHz = 148;
        detuneRatio = 1.42;
        break;
      case 'suv_v6':
        baseHz = 46;
        maxHz = 170;
        detuneRatio = 1.5;
        break;
      default:
        baseHz = 44;
        maxHz = 162;
        detuneRatio = 1.5;
        break;
    }

    const rpmPitch = baseHz + (maxHz - baseHz) * (normSpeed * 0.72 + Math.abs(throttle) * 0.28);
    this.engineOsc1.frequency.setTargetAtTime(rpmPitch, now, 0.05);
    this.engineOsc2.frequency.setTargetAtTime(rpmPitch * detuneRatio, now, 0.05);

    const cutoff = profile === 'ev_whine' ? 1600 : 240 + normSpeed * 520 + Math.abs(throttle) * 420;
    this.engineFilter.frequency.setTargetAtTime(cutoff, now, 0.05);
    const engineVol = !hasFuel
      ? 0.0001
      : profile === 'ev_whine'
        ? 0.05 + normSpeed * 0.08
        : 0.065 + Math.abs(throttle) * 0.075 + normSpeed * 0.04;
    this.engineGain.gain.setTargetAtTime(engineVol, now, 0.05);

    if (this.engineTurboOsc && this.engineTurboGain) {
      const turboActive = hasFuel && (profile === 'turbo_rally' || profile === 'sports_twin' || profile === 'frost_diesel');
      const turboVol = turboActive ? Math.max(0, (normSpeed - 0.35) * (profile === 'frost_diesel' ? 0.032 : 0.045)) : 0;
      this.engineTurboOsc.frequency.setTargetAtTime(950 + normSpeed * 1800, now, 0.08);
      this.engineTurboGain.gain.setTargetAtTime(turboVol, now, 0.08);
    }

    // Tire friction & braking noise
    if (this.tireGain && this.tireFilter) {
      let tireVol = 0;
      let tireFreq = 900;
      if (grounded && Math.abs(speedKmh) > 8) {
        if (braking) {
          tireVol = surface === 'ice' ? 0.09 : surface === 'snow' ? 0.12 : 0.14;
          tireFreq = surface === 'ice' ? 2400 : surface === 'snow' ? 1650 : surface === 'road' ? 1350 : 620;
        } else if (surface === 'dirt' || surface === 'sand' || surface === 'mud') {
          tireVol = Math.min(0.065, normSpeed * 0.05);
          tireFreq = surface === 'sand' ? 780 : 480;
        } else if (surface === 'snow') {
          tireVol = Math.min(0.06, normSpeed * 0.048);
          tireFreq = 1480;
        } else if (surface === 'ice') {
          tireVol = Math.min(0.05, normSpeed * 0.04);
          tireFreq = 2100;
        }
      }
      this.tireFilter.frequency.setTargetAtTime(tireFreq, now, 0.04);
      this.tireGain.gain.setTargetAtTime(tireVol, now, 0.04);
    }

    // Wind rush during jumps and high speeds
    if (this.windGain && this.windFilter) {
      const windLevel = !grounded
        ? Math.min(0.18, 0.04 + airTime * 0.1 + normSpeed * 0.06)
        : Math.max(0, (normSpeed - 0.65) * 0.08);
      this.windFilter.frequency.setTargetAtTime(360 + normSpeed * 650, now, 0.08);
      this.windGain.gain.setTargetAtTime(windLevel, now, 0.08);
    }
  }

  public stopDrivingLoops(): void {
    this.engineActive = false;
    try {
      this.engineOsc1?.stop();
      this.engineOsc2?.stop();
      this.engineTurboOsc?.stop();
      this.tireNoise?.stop();
      this.windNoise?.stop();
    } catch {
      // Ignore already-stopped nodes
    }
    this.engineOsc1 = null;
    this.engineOsc2 = null;
    this.engineTurboOsc = null;
    this.engineFilter = null;
    this.engineGain = null;
    this.engineTurboGain = null;
    this.tireNoise = null;
    this.tireFilter = null;
    this.tireGain = null;
    this.windNoise = null;
    this.windFilter = null;
    this.windGain = null;
  }

  public playLanding(intensity: number): void {
    if (!this.ctx || !this.sfxGain || this.settings.muted) return;
    const clamped = Math.max(0.15, Math.min(1, intensity));
    const now = this.ctx.currentTime;

    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(115 + clamped * 45, now);
    osc.frequency.exponentialRampToValueAtTime(36, now + 0.16);
    gain.gain.setValueAtTime(0.28 * clamped, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.19);
  }

  public playCrash(intensity: number): void {
    if (!this.ctx || !this.sfxGain || this.settings.muted) return;
    const clamped = Math.max(0.2, Math.min(1, intensity));
    const now = this.ctx.currentTime;

    if (this.noiseBuffer) {
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(600 + clamped * 500, now);
      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.45 * clamped, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
      src.connect(filter);
      filter.connect(gain);
      gain.connect(this.sfxGain);
      src.start(now);
      src.stop(now + 0.3);
    }

    // Metallic crunch clang
    const clang = this.ctx.createOscillator();
    const clangGain = this.ctx.createGain();
    clang.type = 'square';
    clang.frequency.setValueAtTime(240 + Math.random() * 90, now);
    clang.frequency.exponentialRampToValueAtTime(68, now + 0.22);
    clangGain.gain.setValueAtTime(0.18 * clamped, now);
    clangGain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
    clang.connect(clangGain);
    clangGain.connect(this.sfxGain);
    clang.start(now);
    clang.stop(now + 0.25);
  }

  public playCoin(): void {
    if (!this.ctx || !this.sfxGain || this.settings.muted) return;
    const now = this.ctx.currentTime;
    const o1 = this.ctx.createOscillator();
    const g1 = this.ctx.createGain();
    o1.type = 'sine';
    o1.frequency.setValueAtTime(987.77, now); // B5
    o1.frequency.setValueAtTime(1318.51, now + 0.055); // E6
    g1.gain.setValueAtTime(0.16, now);
    g1.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
    o1.connect(g1);
    g1.connect(this.sfxGain);
    o1.start(now);
    o1.stop(now + 0.25);
  }

  public playFuel(): void {
    if (!this.ctx || !this.sfxGain || this.settings.muted) return;
    const now = this.ctx.currentTime;
    const freqs = [330, 440, 554.37];
    freqs.forEach((f, idx) => {
      if (!this.ctx || !this.sfxGain) return;
      const o = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      o.type = 'triangle';
      o.frequency.setValueAtTime(f, now + idx * 0.05);
      g.gain.setValueAtTime(0.14, now + idx * 0.05);
      g.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.05 + 0.18);
      o.connect(g);
      g.connect(this.sfxGain);
      o.start(now + idx * 0.05);
      o.stop(now + idx * 0.05 + 0.19);
    });
  }

  public playRepair(): void {
    if (!this.ctx || !this.sfxGain || this.settings.muted) return;
    const now = this.ctx.currentTime;
    const freqs = [523.25, 659.25, 783.99];
    freqs.forEach((f, idx) => {
      if (!this.ctx || !this.sfxGain) return;
      const o = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      o.type = 'sine';
      o.frequency.setValueAtTime(f, now + idx * 0.045);
      g.gain.setValueAtTime(0.15, now + idx * 0.045);
      g.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.045 + 0.22);
      o.connect(g);
      g.connect(this.sfxGain);
      o.start(now + idx * 0.045);
      o.stop(now + idx * 0.045 + 0.23);
    });
  }

  public playUpgrade(): void {
    if (!this.ctx || !this.sfxGain || this.settings.muted) return;
    const now = this.ctx.currentTime;
    [440, 554.37, 659.25, 880].forEach((f, idx) => {
      if (!this.ctx || !this.sfxGain) return;
      const o = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      o.type = 'triangle';
      o.frequency.setValueAtTime(f, now + idx * 0.04);
      g.gain.setValueAtTime(0.16, now + idx * 0.04);
      g.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.04 + 0.24);
      o.connect(g);
      g.connect(this.sfxGain);
      o.start(now + idx * 0.04);
      o.stop(now + idx * 0.04 + 0.25);
    });
  }

  public playLowFuelBeep(): void {
    if (!this.ctx || !this.sfxGain || this.settings.muted) return;
    const now = this.ctx.currentTime;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = 'triangle';
    o.frequency.setValueAtTime(880, now);
    o.frequency.setValueAtTime(660, now + 0.08);
    g.gain.setValueAtTime(0.11, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    o.connect(g);
    g.connect(this.sfxGain);
    o.start(now);
    o.stop(now + 0.19);
  }

  public playStunt(combo = 1): void {
    if (!this.ctx || !this.sfxGain || this.settings.muted) return;
    const now = this.ctx.currentTime;
    const rootMult = combo >= 2 ? 1.122 : 1;
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((f, idx) => {
      if (!this.ctx || !this.sfxGain) return;
      const o = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      o.type = idx === notes.length - 1 ? 'triangle' : 'sine';
      o.frequency.setValueAtTime(f * rootMult, now + idx * 0.045);
      g.gain.setValueAtTime(0.18, now + idx * 0.045);
      g.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.045 + 0.28);
      o.connect(g);
      g.connect(this.sfxGain);
      o.start(now + idx * 0.045);
      o.stop(now + idx * 0.045 + 0.3);
    });
  }

  public playUiClick(): void {
    if (!this.ctx || !this.sfxGain || this.settings.muted) return;
    const now = this.ctx.currentTime;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(620, now);
    o.frequency.exponentialRampToValueAtTime(420, now + 0.045);
    g.gain.setValueAtTime(0.1, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.05);
    o.connect(g);
    g.connect(this.sfxGain);
    o.start(now);
    o.stop(now + 0.055);
  }

  private playGameOverSting(): void {
    if (!this.ctx || !this.musicGain || this.settings.muted) return;
    const now = this.ctx.currentTime;
    const notes = [60, 58, 55, 48];
    notes.forEach((n, idx) => {
      if (!this.ctx || !this.musicGain) return;
      const o = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      o.type = 'sawtooth';
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(750, now);
      o.frequency.setValueAtTime(midiToFreq(n), now + idx * 0.14);
      g.gain.setValueAtTime(0.001, now + idx * 0.14);
      g.gain.linearRampToValueAtTime(0.24, now + idx * 0.14 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.14 + 0.48);
      o.connect(filter);
      filter.connect(g);
      g.connect(this.musicGain);
      o.start(now + idx * 0.14);
      o.stop(now + idx * 0.14 + 0.5);
    });
  }
}

export const audioEngine = new SoundEngine();
