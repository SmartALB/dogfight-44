'use strict';

/* ============================================================================
   2. PROCEDURAL WEB AUDIO ENGINE (Per-Aircraft Engine & Weapon Signatures)
   ============================================================================ */
const SOUND_PROFILES = {
  spitfire: {
    // Rolls-Royce Merlin V12: crisp, silky V12 purr + fast .303 wing chatter + sharp 20mm Hispano whip
    engBase: 46, engSpan: 64, harmMult: 2.0, subGain: 0.22, filtBase: 200, filtSpan: 310,
    chugRate: 26, chugDepth: 12,
    wave1: 'sawtooth', wave2: 'triangle',
    mg:     { freq: 1750, q: 1.4, dur: 0.044, vol: 0.16, thumpStart: 230, thumpEnd: 105, thumpVol: 0.06, snapFreq: 2800, snapVol: 0.42 },
    cannon: { freq: 480,  q: 0.9, dur: 0.145, vol: 0.34, thumpStart: 205, thumpEnd: 56,  thumpVol: 0.28, snapFreq: 1850, snapVol: 0.58 }
  },
  bf109: {
    // Daimler-Benz DB 605: gritty, aggressive detuned inverted V12 + tight 13mm nose hammer + heavy 20mm MG151
    engBase: 39, engSpan: 58, harmMult: 1.96, subGain: 0.44, filtBase: 165, filtSpan: 280,
    chugRate: 21, chugDepth: 24,
    wave1: 'sawtooth', wave2: 'sawtooth',
    mg:     { freq: 980,  q: 1.15,dur: 0.062, vol: 0.20, thumpStart: 190, thumpEnd: 74,  thumpVol: 0.14, snapFreq: 2300, snapVol: 0.45 },
    cannon: { freq: 265,  q: 0.80,dur: 0.175, vol: 0.40, thumpStart: 155, thumpEnd: 40,  thumpVol: 0.36, snapFreq: 1350, snapVol: 0.54 }
  },
  p51: {
    // Packard Merlin V12: deep, smooth baritone V12 + rhythmic heavy 6x .50 cal Browning M2
    engBase: 35, engSpan: 54, harmMult: 2.02, subGain: 0.48, filtBase: 150, filtSpan: 260,
    chugRate: 24, chugDepth: 14,
    wave1: 'sawtooth', wave2: 'triangle',
    mg:     { freq: 740,  q: 0.95,dur: 0.074, vol: 0.26, thumpStart: 172, thumpEnd: 58,  thumpVol: 0.22, snapFreq: 1950, snapVol: 0.48 },
    cannon: { freq: 740,  q: 0.95,dur: 0.074, vol: 0.26, thumpStart: 172, thumpEnd: 58,  thumpVol: 0.22, snapFreq: 1950, snapVol: 0.48 }
  },
  fw190: {
    // BMW 801 14-cyl Radial: choppy, throaty Sternmotor growl + massive 4x 20mm MG151 wing battery
    engBase: 30, engSpan: 48, harmMult: 1.5, subGain: 0.76, filtBase: 130, filtSpan: 240,
    chugRate: 16, chugDepth: 48,
    wave1: 'sawtooth', wave2: 'square',
    mg:     { freq: 960,  q: 1.15,dur: 0.062, vol: 0.19, thumpStart: 182, thumpEnd: 70,  thumpVol: 0.14, snapFreq: 2250, snapVol: 0.44 },
    cannon: { freq: 225,  q: 0.68,dur: 0.195, vol: 0.46, thumpStart: 142, thumpEnd: 34,  thumpVol: 0.44, snapFreq: 1250, snapVol: 0.60 }
  },
  p47: {
    // Pratt & Whitney R-2800 18-cyl Radial: massive deep bass thunder + 8x .50 cal wall-of-lead roar
    engBase: 24, engSpan: 40, harmMult: 1.5, subGain: 0.98, filtBase: 110, filtSpan: 205,
    chugRate: 13, chugDepth: 56,
    wave1: 'sawtooth', wave2: 'square',
    mg:     { freq: 610,  q: 0.80,dur: 0.082, vol: 0.32, thumpStart: 152, thumpEnd: 46,  thumpVol: 0.28, snapFreq: 1750, snapVol: 0.54 },
    cannon: { freq: 610,  q: 0.80,dur: 0.082, vol: 0.32, thumpStart: 152, thumpEnd: 46,  thumpVol: 0.28, snapFreq: 1750, snapVol: 0.54 }
  },
  me262: {
    // Twin Jumo 004 Jet Turbines: deep twin-jet roar + brutal 4x 30mm MK 108 "pneumatic hammer" boom
    jet: { engines: 2, whistle: 510, rise: 1460, tone: 0.029, exhaust: 1550, rumble: 0.85, spread: 0.44, split: 0.0032 },
    engBase: 26, engSpan: 30, harmMult: 1.5, subGain: 0.48, filtBase: 90, filtSpan: 135,
    chugRate: 0, chugDepth: 0,
    wave1: 'triangle', wave2: 'triangle',
    mg:     { freq: 175,  q: 0.60,dur: 0.245, vol: 0.52, thumpStart: 118, thumpEnd: 28,  thumpVol: 0.52, snapFreq: 1050, snapVol: 0.62 },
    cannon: { freq: 175,  q: 0.60,dur: 0.245, vol: 0.52, thumpStart: 118, thumpEnd: 28,  thumpVol: 0.52, snapFreq: 1050, snapVol: 0.62 }
  },
  yak3: {
    // Klimov VK-105PF2 V12: crisp, nimble high-revving Soviet inline + rapid 12.7mm UBS & 20mm ShVAK
    engBase: 44, engSpan: 66, harmMult: 2.02, subGain: 0.26, filtBase: 195, filtSpan: 300,
    chugRate: 25, chugDepth: 16,
    wave1: 'sawtooth', wave2: 'triangle',
    mg:     { freq: 1080, q: 1.2, dur: 0.058, vol: 0.20, thumpStart: 195, thumpEnd: 78,  thumpVol: 0.14, snapFreq: 2450, snapVol: 0.44 },
    cannon: { freq: 410,  q: 0.90,dur: 0.132, vol: 0.35, thumpStart: 180, thumpEnd: 52,  thumpVol: 0.29, snapFreq: 1750, snapVol: 0.54 }
  },
  la7: {
    // Shvetsov ASh-82FN 14-cyl Radial: punchy compact radial + rapid-fire 3x 20mm B-20 nose chatter
    engBase: 32, engSpan: 52, harmMult: 1.5, subGain: 0.70, filtBase: 142, filtSpan: 255,
    chugRate: 18, chugDepth: 44,
    wave1: 'sawtooth', wave2: 'square',
    mg:     { freq: 370,  q: 0.85,dur: 0.125, vol: 0.38, thumpStart: 172, thumpEnd: 48,  thumpVol: 0.32, snapFreq: 1650, snapVol: 0.56 },
    cannon: { freq: 370,  q: 0.85,dur: 0.125, vol: 0.38, thumpStart: 172, thumpEnd: 48,  thumpVol: 0.32, snapFreq: 1650, snapVol: 0.56 }
  },
  hurricane: {
    // Merlin XX V12: warmer older Merlin hum + heavy 4x 20mm Hispano wing battery
    engBase: 41, engSpan: 56, harmMult: 2.0, subGain: 0.32, filtBase: 180, filtSpan: 270,
    chugRate: 23, chugDepth: 18,
    wave1: 'sawtooth', wave2: 'triangle',
    mg:     { freq: 430,  q: 0.88,dur: 0.155, vol: 0.40, thumpStart: 192, thumpEnd: 52,  thumpVol: 0.34, snapFreq: 1700, snapVol: 0.58 },
    cannon: { freq: 430,  q: 0.88,dur: 0.155, vol: 0.40, thumpStart: 192, thumpEnd: 52,  thumpVol: 0.34, snapFreq: 1700, snapVol: 0.58 }
  },
  corsair: {
    // R-2800 Double Wasp + whistling/throaty naval radial roar + 6x .50 cal M2
    engBase: 26, engSpan: 44, harmMult: 1.5, subGain: 0.90, filtBase: 118, filtSpan: 225,
    chugRate: 14, chugDepth: 52,
    wave1: 'sawtooth', wave2: 'square',
    mg:     { freq: 690,  q: 0.88,dur: 0.076, vol: 0.27, thumpStart: 162, thumpEnd: 54,  thumpVol: 0.23, snapFreq: 1880, snapVol: 0.49 },
    cannon: { freq: 690,  q: 0.88,dur: 0.076, vol: 0.27, thumpStart: 162, thumpEnd: 54,  thumpVol: 0.23, snapFreq: 1880, snapVol: 0.49 }
  },
  zero: {
    // Nakajima Sakae 14-cyl light radial: lively lighter radial purr + fast 7.7mm + hollow 20mm Type 99 thump
    engBase: 36, engSpan: 54, harmMult: 1.5, subGain: 0.50, filtBase: 155, filtSpan: 265,
    chugRate: 19, chugDepth: 36,
    wave1: 'sawtooth', wave2: 'triangle',
    mg:     { freq: 1620, q: 1.45,dur: 0.045, vol: 0.16, thumpStart: 215, thumpEnd: 94,  thumpVol: 0.07, snapFreq: 2700, snapVol: 0.40 },
    cannon: { freq: 310,  q: 0.85,dur: 0.165, vol: 0.34, thumpStart: 160, thumpEnd: 44,  thumpVol: 0.29, snapFreq: 1450, snapVol: 0.48 }
  },
  ki84: {
    // Nakajima Homare 18-cyl Radial: muscular deep radial growl + crisp 12.7mm Ho-103 + punchy 20mm Ho-5
    engBase: 29, engSpan: 48, harmMult: 1.5, subGain: 0.76, filtBase: 132, filtSpan: 245,
    chugRate: 15, chugDepth: 48,
    wave1: 'sawtooth', wave2: 'square',
    mg:     { freq: 1020, q: 1.15,dur: 0.060, vol: 0.20, thumpStart: 186, thumpEnd: 74,  thumpVol: 0.14, snapFreq: 2350, snapVol: 0.44 },
    cannon: { freq: 345,  q: 0.86,dur: 0.148, vol: 0.36, thumpStart: 168, thumpEnd: 46,  thumpVol: 0.31, snapFreq: 1580, snapVol: 0.54 }
  },
  ta152: {
    // Jumo 213E inverted V12: deep, resonant high-altitude V12 growl + devastating 30mm MK 108 + 2x 20mm MG151
    engBase: 36, engSpan: 58, harmMult: 1.98, subGain: 0.48, filtBase: 158, filtSpan: 285,
    chugRate: 20, chugDepth: 26,
    wave1: 'sawtooth', wave2: 'sawtooth',
    mg:     { freq: 210,  q: 0.70,dur: 0.205, vol: 0.46, thumpStart: 136, thumpEnd: 32,  thumpVol: 0.44, snapFreq: 1200, snapVol: 0.58 },
    cannon: { freq: 210,  q: 0.70,dur: 0.205, vol: 0.46, thumpStart: 136, thumpEnd: 32,  thumpVol: 0.44, snapFreq: 1200, snapVol: 0.58 }
  },
  he162: {
    // Single dorsal BMW 003 Jet: brighter, tighter single-turbine rush + snappy twin 20mm MG151 nose cannons
    jet: { engines: 1, whistle: 690, rise: 1920, tone: 0.032, exhaust: 2200, rumble: 0.38, spread: 0, split: 0 },
    engBase: 36, engSpan: 40, harmMult: 1.5, subGain: 0.32, filtBase: 120, filtSpan: 180,
    chugRate: 0, chugDepth: 0,
    wave1: 'triangle', wave2: 'triangle',
    mg:     { freq: 300,  q: 0.85,dur: 0.155, vol: 0.37, thumpStart: 160, thumpEnd: 44,  thumpVol: 0.32, snapFreq: 1520, snapVol: 0.54 },
    cannon: { freq: 300,  q: 0.85,dur: 0.155, vol: 0.37, thumpStart: 160, thumpEnd: 44,  thumpVol: 0.32, snapFreq: 1520, snapVol: 0.54 }
  },
  me410: {
    // Twin Daimler-Benz DB 603 V12: deep, rumbling twin-engine beat + 20mm MG151 & brutal 30mm MK 103
    engBase: 31, engSpan: 48, harmMult: 1.94, subGain: 0.78, filtBase: 138, filtSpan: 245,
    chugRate: 17, chugDepth: 34,
    wave1: 'sawtooth', wave2: 'sawtooth',
    mg:     { freq: 270,  q: 0.80,dur: 0.165, vol: 0.40, thumpStart: 155, thumpEnd: 40,  thumpVol: 0.35, snapFreq: 1400, snapVol: 0.54 },
    cannon: { freq: 165,  q: 0.58,dur: 0.255, vol: 0.54, thumpStart: 122, thumpEnd: 26,  thumpVol: 0.54, snapFreq: 1150, snapVol: 0.64 }
  },
  p38: {
    // Twin Allison V-1710 turbosupercharged V12: smooth, deep synchronized twin hum + crisp nose .50 cal & 20mm
    engBase: 33, engSpan: 50, harmMult: 2.03, subGain: 0.62, filtBase: 148, filtSpan: 255,
    chugRate: 22, chugDepth: 20,
    wave1: 'sawtooth', wave2: 'triangle',
    mg:     { freq: 780,  q: 0.98,dur: 0.072, vol: 0.26, thumpStart: 176, thumpEnd: 60,  thumpVol: 0.21, snapFreq: 2050, snapVol: 0.48 },
    cannon: { freq: 450,  q: 0.88,dur: 0.150, vol: 0.36, thumpStart: 196, thumpEnd: 54,  thumpVol: 0.30, snapFreq: 1800, snapVol: 0.56 }
  }
};
const _heavy37Cannon = { ...SOUND_PROFILES.yak3.cannon, freq: 240, dur: 0.22, thumpVol: 0.48 };
Object.assign(SOUND_PROFILES, {
  fw190d9: { ...SOUND_PROFILES.ta152, mg: SOUND_PROFILES.fw190.mg, cannon: SOUND_PROFILES.fw190.cannon },
  beaufighter: { ...SOUND_PROFILES.p47, chugRate: 16, cannon: SOUND_PROFILES.hurricane.cannon },
  a36: { ...SOUND_PROFILES.p51, engSpan: 53 },
  il2: { ...SOUND_PROFILES.yak3, engBase: 34, mg: SOUND_PROFILES.spitfire.mg,
    cannon: { ...SOUND_PROFILES.yak3.cannon, freq: 295, thumpVol: 0.4 } },
  hs129: { ...SOUND_PROFILES.la7, mg: SOUND_PROFILES.spitfire.mg, cannon: SOUND_PROFILES.bf109.cannon },
  ki51: { ...SOUND_PROFILES.ki84, engSpan: 40 },
  tempest: { ...SOUND_PROFILES.hurricane, engBase: 36, engSpan: 69, harmMult: 3, chugRate: 31 },
  typhoon: { ...SOUND_PROFILES.hurricane, engBase: 34, engSpan: 65, harmMult: 3, chugRate: 29, subGain: 0.55 },
  mosquito: { ...SOUND_PROFILES.spitfire, subGain: 0.56, chugDepth: 36, cannon: SOUND_PROFILES.hurricane.cannon },
  la5fn: { ...SOUND_PROFILES.la7, cannon: SOUND_PROFILES.yak3.cannon },
  yak9t: { ...SOUND_PROFILES.yak3, engBase: 41, cannon: _heavy37Cannon },
  yak9u: { ...SOUND_PROFILES.yak3, engSpan: 73 },
  ki61: { ...SOUND_PROFILES.bf109, mg: SOUND_PROFILES.ki84.mg, cannon: SOUND_PROFILES.ki84.cannon },
  n1k1: { ...SOUND_PROFILES.ki84, cannon: SOUND_PROFILES.zero.cannon },
  ki44: { ...SOUND_PROFILES.ki84, engBase: 33, chugRate: 18 },
  meteor: { ...SOUND_PROFILES.me262, cannon: SOUND_PROFILES.hurricane.cannon,
    jet: { engines: 2, whistle: 390, rise: 1120, tone: 0.039, exhaust: 1720, rumble: 0.53, spread: 0.54, split: 0.0016 } },
  ho229: { ...SOUND_PROFILES.me262,
    jet: { engines: 2, whistle: 510, rise: 1460, tone: 0.037, exhaust: 1260, rumble: 1.05, spread: 0.36, split: 0.0022 } },
  hellcat: { ...SOUND_PROFILES.corsair, engBase: 30, chugRate: 17 },
  p39: { ...SOUND_PROFILES.p38, subGain: 0.48, cannon: _heavy37Cannon },
  mig3: { ...SOUND_PROFILES.yak3, engBase: 36, engSpan: 68, cannon: SOUND_PROFILES.p51.mg },
  ki45: { ...SOUND_PROFILES.ki84, subGain: 0.56, chugRate: 16, mg: SOUND_PROFILES.zero.cannon, cannon: _heavy37Cannon }
});

class SoundEngine {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.gearClips = new Map();
    this.gearVoices = new Set();
    this.gearDirection = null;
    this.started = false;
    this.profile = SOUND_PROFILES.spitfire;
    this.engineOsc1 = null;
    this.engineOsc2 = null;
    this.engineSub = null;
    this.engineSubGain = null;
    this.engineGain = null;
    this.engineFilter = null;
    this.whineOsc = null;
    this.whineGain = null;
    this.windGain = null;
    this.windFilter = null;
    this.buffetGain = null;
    this.stallOsc = null;
    this.stallGain = null;
    this.noiseBuf = null;
    this.lastImpactTime = -Infinity;
    this.flybys = [];
    this.turbines = [];
    this.lastDistantGunTime = 0;
    this.lastWhizTime = 0;
    this.airfieldSirens = new Map();
  }

  setAircraft(specId) {
    this.profile = SOUND_PROFILES[specId] || SOUND_PROFILES.spitfire;
    if (!this.started || !this.ctx) return;
    this.engineOsc1.type = this.profile.wave1;
    this.engineOsc2.type = this.profile.wave2;
    this.engineSubGain.gain.setTargetAtTime(this.profile.subGain, this.ctx.currentTime, 0.05);
  }

  init() {
    if (this.started) {
      if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.started = true;
    for (const name of ['unlock', 'lock', 'lock-short', 'hydraulic', 'electric', 'pneumatic']) {
      this.loadGearClip(name);
    }
    // Native audio also works when index.html is opened directly via file://.
    this.wilhelm = new Audio('./wilhelm.mp3');
    this.wilhelm.volume = 0.48;
    this.wilhelm.muted = this.muted;
    this.tireScreech = new Audio('./tire-screech.mp3');
    this.tireScreech.volume = 0.65;
    this.tireScreech.muted = this.muted;
    this.tireScreechBuf = null;
    if (typeof fetch === 'function') {
      fetch('./tire-screech.mp3')
        .then(r => (r.ok ? r.arrayBuffer() : null))
        .then(ab => (ab && this.ctx ? this.ctx.decodeAudioData(ab) : null))
        .then(buf => { if (buf) this.tireScreechBuf = buf; })
        .catch(() => {});
    }

    // White noise buffer (2s)
    const sr = this.ctx.sampleRate;
    this.noiseBuf = this.ctx.createBuffer(1, sr * 2, sr);
    const data = this.noiseBuf.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;

    // Master gain
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.55;
    // Leave normal levels untouched; soften peaks when gunfire and hits coincide.
    const headroom = this.ctx.createGain();
    headroom.gain.value = 0.5;
    const peakGuard = this.ctx.createWaveShaper();
    peakGuard.curve = Float32Array.from({ length: 1025 }, (_, i) => {
      const x = (i - 512) / 256;
      const excess = Math.abs(x) - 0.85;
      return excess <= 0 ? x : Math.sign(x) * (0.85 + 0.13 * Math.tanh(excess / 0.13));
    });
    this.master.connect(headroom);
    headroom.connect(peakGuard);
    peakGuard.connect(this.ctx.destination);

    // Soft-clipping overdrive for punchy WWII gun bark & cannon boom
    this.gunDrive = this.ctx.createWaveShaper();
    const curve = new Float32Array(256);
    for (let i = 0; i < 256; i++) {
      const x = (i * 2) / 255 - 1;
      curve[i] = Math.tanh(x * 2.6);
    }
    this.gunDrive.curve = curve;
    this.gunDrive.oversample = '2x';
    // Raise gunfire after saturation to preserve the existing weapon timbre.
    const gunLevel = this.ctx.createGain();
    gunLevel.gain.value = 10 ** (2 / 20); // +2 dB
    this.gunDrive.connect(gunLevel);
    gunLevel.connect(this.master);
    this.impactLevel = this.ctx.createGain();
    this.impactLevel.gain.value = 10 ** (3 / 20); // +3 dB
    this.impactLevel.connect(this.master);

    // Piston engine (3-layer: primary + harmonic + radial sub-rumble)
    this.engineFilter = this.ctx.createBiquadFilter();
    this.engineFilter.type = 'lowpass';
    this.engineFilter.frequency.value = 220;
    this.engineGain = this.ctx.createGain();
    this.engineGain.gain.value = 0.0;
    this.engineFilter.connect(this.engineGain);
    this.engineGain.connect(this.master);

    this.engineOsc1 = this.ctx.createOscillator();
    this.engineOsc1.type = this.profile.wave1;
    this.engineOsc1.frequency.value = 52;
    this.engineOsc1.connect(this.engineFilter);
    this.engineOsc1.start();

    this.engineOsc2 = this.ctx.createOscillator();
    this.engineOsc2.type = this.profile.wave2;
    this.engineOsc2.frequency.value = 104;
    const osc2Gain = this.ctx.createGain();
    osc2Gain.gain.value = 0.55;
    this.engineOsc2.connect(osc2Gain);
    osc2Gain.connect(this.engineFilter);
    this.engineOsc2.start();

    this.engineSub = this.ctx.createOscillator();
    this.engineSub.type = 'triangle';
    this.engineSub.frequency.value = 26;
    this.engineSubGain = this.ctx.createGain();
    this.engineSubGain.gain.value = this.profile.subGain;
    this.engineSub.connect(this.engineSubGain);
    this.engineSubGain.connect(this.engineFilter);
    this.engineSub.start();

    // Radial / prop-blade chug LFO modulating engine filter cutoff (distinct radial throb vs smooth V12!)
    this.chugOsc = this.ctx.createOscillator();
    this.chugOsc.type = 'sine';
    this.chugOsc.frequency.value = 18;
    this.chugGain = this.ctx.createGain();
    this.chugGain.gain.value = this.profile.chugDepth || 0;
    this.chugOsc.connect(this.chugGain);
    this.chugGain.connect(this.engineFilter.frequency);
    this.chugOsc.start();

    // Independent noise phases keep the two engines distinct even in mono.
    this.turbines = [this.createTurbine(0.31), this.createTurbine(1.17)];

    // Wind & Buffet noise
    const windSrc = this.ctx.createBufferSource();
    windSrc.buffer = this.noiseBuf;
    windSrc.loop = true;
    this.windFilter = this.ctx.createBiquadFilter();
    this.windFilter.type = 'bandpass';
    this.windFilter.frequency.value = 400;
    this.windFilter.Q.value = 0.9;
    this.windGain = this.ctx.createGain();
    this.windGain.gain.value = 0.0;
    windSrc.connect(this.windFilter);
    this.windFilter.connect(this.windGain);
    this.windGain.connect(this.master);
    // Reuse the wind source; give turbulent airflow a separate low rumble.
    const rumble = this.ctx.createBiquadFilter();
    rumble.type = 'bandpass';
    rumble.frequency.value = 145;
    rumble.Q.value = 0.75;
    this.buffetGain = this.ctx.createGain();
    this.buffetGain.gain.value = 0;
    windSrc.connect(rumble);
    rumble.connect(this.buffetGain);
    this.buffetGain.connect(this.master);
    windSrc.start();

    // Stall horn
    this.stallOsc = this.ctx.createOscillator();
    this.stallOsc.type = 'square';
    this.stallOsc.frequency.value = 420;
    const stallFilter = this.ctx.createBiquadFilter();
    stallFilter.type = 'lowpass';
    stallFilter.frequency.value = 900;
    this.stallGain = this.ctx.createGain();
    this.stallGain.gain.value = 0.0;
    this.stallOsc.connect(stallFilter);
    stallFilter.connect(this.stallGain);
    this.stallGain.connect(this.master);
    this.stallOsc.start();

    // 3-slot Spatialized Flyby Pool (Doppler Shift + Stereo Panning for nearest other aircraft)
    this.flybys = [];
    for (let i = 0; i < 3; i++) {
      const panner = this.ctx.createStereoPanner ? this.ctx.createStereoPanner() : null;
      const gain = this.ctx.createGain();
      gain.gain.value = 0.0;
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 340;

      const osc = this.ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.value = 60;
      const oscGain = this.ctx.createGain();
      oscGain.gain.value = 0;
      osc.connect(oscGain);
      oscGain.connect(filter);
      osc.start();

      const jetNoise = this.ctx.createBufferSource();
      jetNoise.buffer = this.noiseBuf;
      jetNoise.loop = true;
      const jetNoiseGain = this.ctx.createGain();
      jetNoiseGain.gain.value = 0.0;
      jetNoise.connect(jetNoiseGain);
      jetNoiseGain.connect(filter);
      jetNoise.start(0, 0.23 + i * 0.49);

      filter.connect(gain);
      if (panner) { gain.connect(panner); panner.connect(this.master); }
      else { gain.connect(this.master); }

      const compressor = this.ctx.createOscillator();
      const whistle = this.ctx.createGain();
      whistle.gain.value = 0;
      compressor.connect(whistle);
      whistle.connect(gain);
      compressor.start();
      this.flybys.push({ osc, oscGain, jetNoiseGain, filter, gain, panner, compressor, whistle });
    }
  }

  createTurbine(offset) {
    const ctx = this.ctx;
    const output = ctx.createGain();
    output.gain.value = 0;
    const pan = ctx.createStereoPanner?.();
    output.connect(pan || this.master);
    pan?.connect(this.master);
    const air = ctx.createBufferSource();
    air.buffer = this.noiseBuf;
    air.loop = true;
    const layer = (type, q) => {
      const filter = ctx.createBiquadFilter(), level = ctx.createGain();
      filter.type = type;
      filter.Q.value = q;
      level.gain.value = 0;
      air.connect(filter);
      filter.connect(level);
      level.connect(output);
      return { freq: filter.frequency, gain: level.gain };
    };
    const rumble = layer('lowpass', 0);
    const exhaust = layer('lowpass', 0);
    const intake = layer('bandpass', 9);
    air.start(0, offset);
    const rotor = ctx.createOscillator(), whistle = ctx.createGain();
    whistle.gain.value = 0;
    rotor.connect(whistle);
    whistle.connect(output);
    rotor.start();
    return { rumble, exhaust, intake, rotor, whistle, pan, output };
  }

  updateTurbines(jet, throttle, factor, parts, cockpit, now) {
    // effThrottle already follows the physical spool time. Smooth only the
    // audio transitions; damage affects each shaft independently.
    for (let i = 0; i < this.turbines.length; i++) {
      const t = this.turbines[i];
      if (!jet || i >= jet.engines || !factor) {
        t.output.gain.setTargetAtTime(0, now, 0.08);
        continue;
      }
      const key = jet.engines === 2 ? (i ? 'engineR' : 'engineL') : 'engine';
      const health = Math.max(0, Math.min(1, (parts?.[key] ?? 100) / 100));
      const rpm = Math.min(1.1, throttle) * (0.55 + 0.45 * health);
      const pitch = (jet.whistle + jet.rise * rpm) * (1 + i * jet.split);
      const lag = i ? 0.119 : 0.105;
      t.pan?.pan.setTargetAtTime((i ? 1 : -1) * jet.spread, now, 0.06);
      t.rotor.frequency.setTargetAtTime(pitch, now, lag);
      t.whistle.gain.setTargetAtTime(jet.tone * (cockpit ? 1 : 0.64), now, 0.08);
      t.intake.freq.setTargetAtTime(pitch, now, lag);
      t.intake.gain.setTargetAtTime(cockpit ? 0.72 : 0.55, now, 0.08);
      t.rumble.freq.setTargetAtTime(110 + rpm * 170, now, lag);
      t.rumble.gain.setTargetAtTime(jet.rumble, now, 0.08);
      t.exhaust.freq.setTargetAtTime((340 + rpm * jet.exhaust) * (cockpit ? 0.62 : 1), now, lag);
      t.exhaust.gain.setTargetAtTime((0.58 + 0.4 * rpm) * (cockpit ? 0.72 : 1), now, 0.08);
      t.output.gain.setTargetAtTime(factor * Math.sqrt(health / jet.engines) * (0.085 + 0.225 * rpm), now, 0.08);
    }
  }

  // Recorded CC0 mechanisms only. Loading never triggers playback: a late
  // response must not start a motor after a pause, crash or direction change.
  async loadGearClip(name) {
    const url = `./audio/gear/${name}.mp3`;
    if (location.protocol !== 'file:') {
      try {
        const response = await fetch(url);
        if (response.ok) {
          const buffer = await this.ctx.decodeAudioData(await response.arrayBuffer());
          this.gearClips.set(name, { buffer });
          return;
        }
      } catch { /* Local files and some browsers require native playback. */ }
    }
    this.gearClips.set(name, { audio: new Audio(url) });
  }

  playGearClip(name, level, loop = false, offset = 0) {
    const clip = this.gearClips.get(name);
    if (!clip) return;
    let stop;
    if (clip.buffer) {
      const source = this.ctx.createBufferSource();
      const gain = this.ctx.createGain();
      source.buffer = clip.buffer;
      source.loop = loop;
      source.connect(gain);
      gain.connect(this.master);
      const now = this.ctx.currentTime;
      gain.gain.value = loop ? 0 : level;
      if (loop) gain.gain.linearRampToValueAtTime(level, now + 0.045);
      stop = () => {
        const t = this.ctx.currentTime;
        gain.gain.cancelScheduledValues(t);
        gain.gain.setTargetAtTime(0, t, 0.006);
        source.stop(t + 0.03);
      };
      source.onended = () => {
        source.disconnect();
        gain.disconnect();
        this.gearVoices.delete(stop);
      };
      source.start(now, offset % clip.buffer.duration);
    } else {
      const audio = clip.audio;
      audio.volume = level * 0.55;
      audio.loop = loop;
      audio.currentTime = audio.duration ? offset % audio.duration : 0;
      stop = () => audio.pause();
      audio.onended = () => this.gearVoices.delete(stop);
      audio.play().catch(() => this.gearVoices.delete(stop));
    }
    this.gearVoices.add(stop);
  }

  stopGear() {
    for (const stop of this.gearVoices) stop();
    this.gearVoices.clear();
    this.gearDirection = null;
  }

  updateGear(spec, down, before, progress) {
    if (!this.started || this.muted || spec.fixedGear || before === progress) return;
    const shortDownLock = down && (spec.id === 'me262' || spec.id === 'he162');
    if (progress === Number(down)) {
      this.stopGear();
      this.playGearClip(shortDownLock ? 'lock-short' : 'lock', 0.85);
    } else if (shortDownLock && progress >= 0.96) {
      // Smoothstep leaves <0.5° of leg rotation. Silence the drive, but
      // keep the latch tied to actual down-lock, even after pause or reversal.
      if (this.gearDirection !== null) this.stopGear();
    } else if (this.gearDirection !== down) {
      this.stopGear();
      if (before === 0 || before === 1) this.playGearClip('unlock', 0.95);
      if (!this.gearClips.has(spec.gearType)) return;
      this.gearDirection = down;
      const elapsed = down ? before * spec.gearExtendTime : (1 - before) * spec.gearRetractTime;
      this.playGearClip(spec.gearType, spec.gearType === 'electric' ? 0.55 : 0.4, true, elapsed);
    }
  }

  setMuted(m) {
    this.muted = m;
    if (m) this.stopGear();
    if (this.wilhelm) this.wilhelm.muted = m;
    if (this.tireScreech) this.tireScreech.muted = m;
    if (this.master) this.master.gain.value = m ? 0 : 0.55;
  }

  playWilhelm() {
    if (this.muted || !this.wilhelm || !this.wilhelm.paused) return;
    this.wilhelm.currentTime = 0;
    this.wilhelm.play().catch(() => {});
  }

  playEngineStart(specId) {
    if (!this.started || !this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    const pr = SOUND_PROFILES[specId] || this.profile || SOUND_PROFILES.spitfire;
    const spec = (typeof AIRCRAFT_SPECS !== 'undefined' && AIRCRAFT_SPECS[specId]) || null;
    const isTwin = !!(spec && (spec.twinEngine || specId === 'me262' || spec.flyingWing));
    const isRadial = !!(spec ? spec.radial : (pr.chugDepth >= 34 && pr.harmMult <= 1.6));
    const isSabre = specId === 'tempest' || specId === 'typhoon';
    const isGermanV12 = specId === 'bf109' || specId === 'fw190d9' || specId === 'ta152' || specId === 'me410';

    const route = (pan) => {
      if (pan && this.ctx.createStereoPanner) {
        const p = this.ctx.createStereoPanner();
        p.pan.value = pan;
        p.connect(this.gunDrive);
        return p;
      }
      return this.gunDrive;
    };

    if (pr.jet) {
      // WWII early jet startup: raw Riedel 2-stroke mini-piston putter -> deep compressor rush -> kerosene WOOMPH
      const startTurbine = (delay, pan) => {
        const t0 = now + delay;
        const dest = route(pan);

        // 1) Riedel 2-stroke starter putter (gritty low mechanical pops, ~1.5 s spool-up)
        const starterPops = specId === 'meteor' ? 0 : 16;
        for (let i = 0; i < starterPops; i++) {
          const t = t0 + i * (0.105 - i * 0.0022);
          const src = this.ctx.createBufferSource();
          src.buffer = this.noiseBuf;
          const f = this.ctx.createBiquadFilter();
          f.type = 'bandpass';
          f.frequency.value = 110 + i * 7;
          f.Q.value = 1.4;
          const g = this.ctx.createGain();
          g.gain.setValueAtTime(0.001, t);
          g.gain.linearRampToValueAtTime(0.09, t + 0.012);
          g.gain.exponentialRampToValueAtTime(0.001, t + 0.065);
          src.connect(f); f.connect(g); g.connect(dest);
          src.start(t); src.stop(t + 0.07);
        }

        // 2) Deep hollow air-intake rush & kerosene ignition "WOOMPH" (~3.4 s total)
        const rush = this.ctx.createBufferSource();
        rush.buffer = this.noiseBuf;
        rush.loop = true;
        const rf = this.ctx.createBiquadFilter();
        rf.type = 'lowpass';
        rf.frequency.setValueAtTime(100, t0 + 0.85);
        rf.frequency.exponentialRampToValueAtTime(340, t0 + 2.35);
        rf.frequency.exponentialRampToValueAtTime(240, t0 + 3.35);
        rf.Q.value = 0.8;
        const rg = this.ctx.createGain();
        rg.gain.setValueAtTime(0.001, t0 + 0.85);
        rg.gain.linearRampToValueAtTime(0.24, t0 + 1.95);
        rg.gain.exponentialRampToValueAtTime(0.001, t0 + 3.4);
        rush.connect(rf); rf.connect(rg); rg.connect(dest);
        rush.start(t0 + 0.85); rush.stop(t0 + 3.45);

        const ign = this.ctx.createOscillator();
        ign.type = 'triangle';
        ign.frequency.setValueAtTime(58, t0 + 1.55);
        ign.frequency.exponentialRampToValueAtTime(26, t0 + 2.35);
        const ig = this.ctx.createGain();
        ig.gain.setValueAtTime(0.001, t0 + 1.55);
        ig.gain.linearRampToValueAtTime(0.22, t0 + 1.68);
        ig.gain.exponentialRampToValueAtTime(0.001, t0 + 2.4);
        ign.connect(ig); ig.connect(dest);
        ign.start(t0 + 1.55); ign.stop(t0 + 2.45);
      };
      if (pr.jet.engines === 2) { startTurbine(0, -0.35); startTurbine(0.42, 0.35); }
      else startTurbine(0, 0);
      return;
    }

    // Raw 1940s piston aircraft startup: no clean synth tones — mechanical compression thuds,
    // dry gear clacks, irregular open-exhaust gurgling coughs, and deep throaty catch.
    const base = pr.engBase || 36;
    const tScale = isRadial ? 1.55 : 1.35;
    const startPiston = (delay, pan, volScale) => {
      const t0 = now + delay;
      const dest = route(pan);

      // Subtle low mechanical flywheel/crank rumble (strictly low broadband noise, never high-pitched)
      const crank = this.ctx.createBufferSource();
      crank.buffer = this.noiseBuf;
      const cf = this.ctx.createBiquadFilter();
      cf.type = 'bandpass';
      cf.frequency.setValueAtTime(isRadial ? 78 : 98, t0);
      cf.frequency.linearRampToValueAtTime(isRadial ? 105 : 132, t0 + 1.15 * tScale);
      cf.Q.value = 1.2;
      const cg = this.ctx.createGain();
      cg.gain.setValueAtTime(0.001, t0);
      cg.gain.linearRampToValueAtTime(0.065 * volScale, t0 + 0.2);
      cg.gain.exponentialRampToValueAtTime(0.001, t0 + 1.28 * tScale);
      crank.connect(cf); cf.connect(cg); cg.connect(dest);
      crank.start(t0); crank.stop(t0 + 1.32 * tScale);

      // 1) Heavy compression chugs ("chug... chug... chug-chug...")
      const chugs = isRadial
        ? [0.05, 0.48, 0.88, 1.24, 1.54, 1.80]
        : isSabre
          ? [0.05, 0.36, 0.65, 0.91, 1.15, 1.37]
          : [0.05, 0.42, 0.75, 1.04, 1.30, 1.52];
      for (let i = 0; i < chugs.length; i++) {
        const t = t0 + chugs[i];
        // Low compression air-thud (noise + sub-bass, soft Q)
        const puff = this.ctx.createBufferSource();
        puff.buffer = this.noiseBuf;
        const pf = this.ctx.createBiquadFilter();
        pf.type = 'lowpass';
        pf.frequency.value = (isRadial ? 135 : 165) + i * 16;
        pf.Q.value = 0.85;
        const pg = this.ctx.createGain();
        pg.gain.setValueAtTime(0.001, t);
        pg.gain.linearRampToValueAtTime((0.18 + i * 0.015) * volScale, t + 0.025);
        pg.gain.exponentialRampToValueAtTime(0.001, t + 0.19);
        puff.connect(pf); pf.connect(pg); pg.connect(dest);
        puff.start(t); puff.stop(t + 0.21);

        const thud = this.ctx.createOscillator();
        thud.type = 'triangle';
        thud.frequency.setValueAtTime(Math.max(24, base * (isRadial ? 1.05 : 1.15)), t);
        thud.frequency.exponentialRampToValueAtTime(Math.max(16, base * 0.48), t + 0.16);
        const tg = this.ctx.createGain();
        tg.gain.setValueAtTime(0.001, t);
        tg.gain.linearRampToValueAtTime(0.16 * volScale, t + 0.018);
        tg.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
        thud.connect(tg); tg.connect(dest);
        thud.start(t); thud.stop(t + 0.19);

        // Dry mechanical valve/gear clack
        const clack = this.ctx.createBufferSource();
        clack.buffer = this.noiseBuf;
        const clf = this.ctx.createBiquadFilter();
        clf.type = 'bandpass';
        clf.frequency.value = isRadial ? 420 : 520;
        clf.Q.value = 2.0;
        const clg = this.ctx.createGain();
        clg.gain.setValueAtTime(0.001, t);
        clg.gain.linearRampToValueAtTime(0.032 * volScale, t + 0.006);
        clg.gain.exponentialRampToValueAtTime(0.001, t + 0.028);
        clack.connect(clf); clf.connect(clg); clg.connect(dest);
        clack.start(t); clack.stop(t + 0.032);
      }

      // 2) Irregular open-exhaust gurgling pops & cylinder coughs ("pff-BOP-bup-cough-BRRRUM!")
      const pops = isRadial
        ? [1.96, 2.14, 2.26, 2.43, 2.54, 2.66, 2.77]
        : [1.66, 1.81, 1.92, 2.06, 2.17, 2.28, 2.39];
      for (let i = 0; i < pops.length; i++) {
        const t = t0 + pops[i];
        const strong = i === 1 || i >= 4;
        const popN = this.ctx.createBufferSource();
        popN.buffer = this.noiseBuf;
        const nf = this.ctx.createBiquadFilter();
        nf.type = 'lowpass';
        nf.frequency.setValueAtTime(strong ? (isRadial ? 230 : 290) : (isRadial ? 150 : 190), t);
        nf.frequency.exponentialRampToValueAtTime(90, t + (strong ? 0.14 : 0.09));
        nf.Q.value = 0.9;
        const ng = this.ctx.createGain();
        ng.gain.setValueAtTime(0.001, t);
        ng.gain.linearRampToValueAtTime((strong ? 0.28 : 0.17) * volScale, t + 0.012);
        ng.gain.exponentialRampToValueAtTime(0.001, t + (strong ? 0.15 : 0.10));
        popN.connect(nf); nf.connect(ng); ng.connect(dest);
        popN.start(t); popN.stop(t + 0.16);

        const sub = this.ctx.createOscillator();
        sub.type = isGermanV12 || isRadial ? 'sawtooth' : 'triangle';
        sub.frequency.setValueAtTime(base * (strong ? 1.22 : 0.92), t);
        sub.frequency.exponentialRampToValueAtTime(Math.max(18, base * 0.62), t + 0.12);
        const sf = this.ctx.createBiquadFilter();
        sf.type = 'lowpass';
        sf.frequency.value = isRadial ? 150 : 210;
        const sg = this.ctx.createGain();
        sg.gain.setValueAtTime(0.001, t);
        sg.gain.linearRampToValueAtTime((strong ? 0.19 : 0.12) * volScale, t + 0.014);
        sg.gain.exponentialRampToValueAtTime(0.001, t + 0.13);
        sub.connect(sf); sf.connect(sg); sg.connect(dest);
        sub.start(t); sub.stop(t + 0.14);
      }

      // 3) Throaty exhaust rumble catch handing off into updateFlight
      const catchT = t0 + (isRadial ? 2.38 : 2.02);
      const rumble = this.ctx.createBufferSource();
      rumble.buffer = this.noiseBuf;
      const rf = this.ctx.createBiquadFilter();
      rf.type = 'lowpass';
      rf.frequency.setValueAtTime(160, catchT);
      rf.frequency.exponentialRampToValueAtTime(isRadial ? 260 : 320, catchT + 0.32);
      rf.frequency.exponentialRampToValueAtTime(pr.filtBase || 180, catchT + 0.75);
      rf.Q.value = 0.8;
      const rg = this.ctx.createGain();
      rg.gain.setValueAtTime(0.001, catchT);
      rg.gain.linearRampToValueAtTime(0.22 * volScale, catchT + 0.26);
      rg.gain.exponentialRampToValueAtTime(0.001, catchT + 0.80);
      rumble.connect(rf); rf.connect(rg); rg.connect(dest);
      rumble.start(catchT); rumble.stop(catchT + 0.84);
    };

    if (isTwin) {
      startPiston(0, -0.35, 0.8);
      startPiston(0.42, 0.35, 0.8);
    } else {
      startPiston(0, 0, 1.0);
    }
  }

  updateFlight(rpmNorm, speedNorm, stallLevel, active, engineFactor = 1, buffet = 0, parts, cockpit = false) {
    if (!this.started || !this.ctx) return;
    const now = this.ctx.currentTime;
    this.buffetGain.gain.setTargetAtTime(active ? buffet * 0.38 : 0, now, 0.035);
    if (!active) {
      this.stopGear();
      this.engineGain.gain.setTargetAtTime(0, now, 0.1);
      for (const t of this.turbines) t.output.gain.setTargetAtTime(0, now, 0.1);
      this.windGain.gain.setTargetAtTime(0, now, 0.1);
      this.stallGain.gain.setTargetAtTime(0, now, 0.05);
      for (const fb of this.flybys) fb.gain.gain.setTargetAtTime(0, now, 0.08);
      for (const siren of this.airfieldSirens.values()) {
        siren.hold = 0;
        siren.gain.gain.setTargetAtTime(0, now, 0.08);
      }
      return;
    }
    const pr = this.profile;
    const ef = Math.max(0, Math.min(1, engineFactor));
    this.updateTurbines(pr.jet, rpmNorm, ef, parts, cockpit, now);
    if (pr.jet) {
      this.engineGain.gain.setTargetAtTime(0, now, 0.035);
    } else {
      const baseFreq = pr.engBase + rpmNorm * pr.engSpan + speedNorm * 14;
      this.engineOsc1.frequency.setTargetAtTime(baseFreq, now, 0.05);
      this.engineOsc2.frequency.setTargetAtTime(baseFreq * pr.harmMult, now, 0.05);
      this.engineSub.frequency.setTargetAtTime(baseFreq * 0.5, now, 0.05);
      this.engineFilter.frequency.setTargetAtTime(pr.filtBase + rpmNorm * pr.filtSpan, now, 0.06);
      if (this.chugOsc && this.chugGain) {
        const chugF = (pr.chugRate || 0) * (0.65 + rpmNorm * 0.65);
        this.chugOsc.frequency.setTargetAtTime(Math.max(4, chugF), now, 0.06);
        this.chugGain.gain.setTargetAtTime((pr.chugDepth || 0) * (0.5 + rpmNorm * 0.7), now, 0.06);
      }
      this.engineGain.gain.setTargetAtTime((0.08 + rpmNorm * 0.10) * ef, now, 0.08);
    }

    const windVol = Math.min(0.22, speedNorm * speedNorm * 0.12 + stallLevel * 0.14);
    this.windFilter.frequency.setTargetAtTime(220 + speedNorm * 750 - stallLevel * 120, now, 0.06);
    this.windGain.gain.setTargetAtTime(windVol, now, 0.06);

    // Intermittent stall warning beep
    const beep = stallLevel > 0.45 && (Math.floor(performance.now() / 160) % 2 === 0);
    this.stallGain.gain.setTargetAtTime(beep ? 0.06 : 0, now, 0.02);
  }

  updateNearbyPlanes(player, allPlanes) {
    if (!this.started || !this.ctx || !this.flybys.length) return;
    const now = this.ctx.currentTime;
    if (!player || !player.alive) {
      for (const fb of this.flybys) fb.gain.gain.setTargetAtTime(0, now, 0.08);
      return;
    }

    // Find up to 3 closest live/dying other planes within 360m
    const near = [];
    for (let i = 0; i < allPlanes.length; i++) {
      const o = allPlanes[i];
      if (o === player || (!o.alive && !o.dyingMode)) continue;
      const d = o.pos.distanceTo(player.pos);
      if (d < 360) near.push({ plane: o, dist: d });
    }
    near.sort((a, b) => a.dist - b.dist);

    _right.set(1, 0, 0).applyQuaternion(player.quat);

    for (let i = 0; i < this.flybys.length; i++) {
      const fb = this.flybys[i];
      if (i >= near.length) {
        fb.gain.gain.setTargetAtTime(0, now, 0.08);
        continue;
      }
      const { plane: o, dist } = near[i];
      const pr = SOUND_PROFILES[o.spec.id] || SOUND_PROFILES.spitfire;

      // Direction from player to other plane + Stereo Pan
      _v1.copy(o.pos).sub(player.pos).normalize();
      const pan = Math.max(-1, Math.min(1, _v1.dot(_right)));
      if (fb.panner) fb.panner.pan.setTargetAtTime(pan, now, 0.04);

      // Real Doppler Shift from radial closing velocity!
      _v2.copy(o.vel).sub(player.vel);
      const closingSpeed = -_v2.dot(_v1); // >0 approaching, <0 receding
      const doppler = Math.max(0.55, Math.min(1.65, 340 / Math.max(120, 340 - closingSpeed)));

      // Distance attenuation (inverse falloff, dramatic close-pass swell!)
      const att = Math.max(0, 1 - dist / 360);
      const vol = att * att * (pr.jet ? 0.42 : 0.26);

      const jet = pr.jet;
      // Remote motion packets contain velocity but no throttle or engine state.
      const remote = jet && typeof gameMode !== 'undefined' && gameMode === 'flight' && !o.localBot;
      const rpm = remote ? Math.min(1, o.vel.length() / o.spec.cruiseSpeed * 0.82) : o.effThrottle ?? o.throttle;
      if (jet) {
        fb.compressor.frequency.setTargetAtTime((jet.whistle + jet.rise * rpm) * doppler, now, 0.04);
      } else {
        fb.osc.frequency.setTargetAtTime((pr.engBase + o.throttle * pr.engSpan) * doppler, now, 0.04);
      }
      fb.oscGain.gain.setTargetAtTime(jet ? 0 : 1, now, jet ? 0.008 : 0.05);
      fb.whistle.gain.setTargetAtTime(jet ? jet.tone * att : 0, now, 0.05);
      fb.jetNoiseGain.gain.setTargetAtTime(jet ? 0.65 + 0.55 * rpm : 0.12, now, 0.05);
      const cutoff = jet ? 340 + jet.exhaust * rpm : 280;
      fb.filter.frequency.setTargetAtTime(cutoff * doppler * (0.4 + 0.6 * att), now, 0.05);
      const silent = remote ? o.onGround && rpm < 0.01 : o.engineRunning === false;
      const power = jet ? (silent ? 0 : o.enginePower ?? 1) : 1;
      fb.gain.gain.setTargetAtTime(vol * power, now, 0.04);
    }
  }

  updateAirfieldSirens(player, allPlanes, airfields, dt) {
    if (!this.started || !this.ctx || !player || !player.alive) return;
    const now = this.ctx.currentTime;
    const right = new THREE.Vector3(1, 0, 0).applyQuaternion(player.quat);
    for (const af of airfields) {
      const neutralMode = typeof gameMode !== 'undefined' && gameMode === 'flight';
      const threatened = neutralMode
        ? (typeof isAirfieldFlakAlert === 'function' && isAirfieldFlakAlert(af.id))
        : allPlanes.some(p => isFlakHostile(af, p) && !p.onGround &&
            p.pos.y > af.y && p.pos.y < af.y + 1800 &&
            Math.hypot(p.pos.x - af.x, p.pos.z - af.z) < 1200);
      let siren = this.airfieldSirens.get(af.id);
      if (!siren && !threatened) continue;
      if (!siren) {
        const osc = this.ctx.createOscillator();
        osc.type = 'sawtooth';
        const filter = this.ctx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.value = 1400;
        const gain = this.ctx.createGain();
        gain.gain.value = 0;
        const panner = this.ctx.createStereoPanner ? this.ctx.createStereoPanner() : null;
        osc.connect(filter);
        filter.connect(gain);
        if (panner) { gain.connect(panner); panner.connect(this.master); }
        else gain.connect(this.master);
        osc.start();
        siren = { osc, gain, panner, hold: 0, phase: 0 };
        this.airfieldSirens.set(af.id, siren);
      }
      // Eight seconds of all-clear delay avoids chattering at the perimeter;
      // in neutral multiplayer, the siren directly mirrors the 3-minute Flak alert state.
      siren.hold = neutralMode ? (threatened ? 1 : 0) : (threatened ? 8 : Math.max(0, siren.hold - dt));
      siren.phase = (siren.phase + dt) % 6;
      const dx = af.x - player.pos.x, dy = af.y - player.pos.y, dz = af.z - player.pos.z;
      const distance = Math.hypot(dx, dy, dz);
      const attenuation = Math.max(0, 1 - distance / 2600);
      const volume = siren.hold > 0 ? 0.16 * attenuation * attenuation : 0;
      siren.osc.frequency.setTargetAtTime(480 - 220 * Math.cos(siren.phase * Math.PI / 3), now, 0.08);
      siren.gain.gain.setTargetAtTime(volume, now, 0.3);
      if (siren.panner) {
        const pan = distance > 0 ? (dx * right.x + dy * right.y + dz * right.z) / distance : 0;
        siren.panner.pan.setTargetAtTime(Math.max(-1, Math.min(1, pan)), now, 0.08);
      }
    }
  }

  playDistantGun(isCannon, specId, dist, pan) {
    if (!this.started || !this.ctx || this.muted || dist > 950) return;
    const nowMs = performance.now();
    if (nowMs - this.lastDistantGunTime < 35) return; // allow lively furball chatter without clipping
    this.lastDistantGunTime = nowMs;

    const now = this.ctx.currentTime;
    const pr = SOUND_PROFILES[specId] || SOUND_PROFILES.spitfire;
    const cfg = isCannon ? pr.cannon : pr.mg;
    const att = Math.max(0.08, Math.pow(1 - dist / 950, 1.25));
    const dur = cfg.dur * (isCannon ? 1.4 : 1.2);
    const dest = this.gunDrive || this.master;

    let out = dest;
    if (this.ctx.createStereoPanner) {
      const panner = this.ctx.createStereoPanner();
      panner.pan.value = Math.max(-1, Math.min(1, pan));
      panner.connect(dest);
      out = panner;
    }

    // 1. Spatialized distant muzzle blast (warmer & darker with distance)
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const filt = this.ctx.createBiquadFilter();
    filt.type = 'bandpass';
    filt.frequency.value = cfg.freq * (0.48 + 0.48 * att);
    filt.Q.value = Math.max(0.6, cfg.q * 0.72);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(Math.min(0.85, cfg.vol * att * (isCannon ? 1.25 : 1.05)), now);
    g.gain.exponentialRampToValueAtTime(0.001, now + dur);
    src.connect(filt);
    filt.connect(g);
    g.connect(out);
    src.start(now);
    src.stop(now + dur + 0.015);

    // 2. Low-end distant caliber thump (clearly audible over own engine!)
    const osc = this.ctx.createOscillator();
    osc.type = isCannon ? 'triangle' : 'sine';
    osc.frequency.setValueAtTime(cfg.thumpStart * 0.92, now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(30, cfg.thumpEnd * 0.8), now + dur * 0.85);
    const og = this.ctx.createGain();
    og.gain.setValueAtTime(Math.min(0.75, cfg.thumpVol * att * (isCannon ? 1.2 : 0.95)), now);
    og.gain.exponentialRampToValueAtTime(0.001, now + dur * 0.9);
    osc.connect(og);
    og.connect(out);
    osc.start(now);
    osc.stop(now + dur);
  }

  playBulletWhiz(pan) {
    if (!this.started || !this.ctx || this.muted) return;
    const nowMs = performance.now();
    if (nowMs - this.lastWhizTime < 90) return;
    this.lastWhizTime = nowMs;

    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const filt = this.ctx.createBiquadFilter();
    filt.type = 'bandpass';
    filt.frequency.setValueAtTime(2400, now);
    filt.frequency.exponentialRampToValueAtTime(650, now + 0.09);
    filt.Q.value = 3.0;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.22, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.095);

    src.connect(filt);
    filt.connect(g);
    if (this.ctx.createStereoPanner) {
      const panner = this.ctx.createStereoPanner();
      panner.pan.value = Math.max(-1, Math.min(1, pan));
      g.connect(panner);
      panner.connect(this.master);
    } else {
      g.connect(this.master);
    }
    src.start(now);
    src.stop(now + 0.1);
  }

  playGun(isCannon, specId) {
    if (!this.started || !this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    const pr = SOUND_PROFILES[specId] || this.profile;
    const cfg = isCannon ? pr.cannon : pr.mg;
    const dur = cfg.dur * (isCannon ? 1.35 : 1.18);
    const out = this.gunDrive || this.master;

    // 1. Heavy muzzle blast (fuller, wider band + overdrive saturation)
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const filt = this.ctx.createBiquadFilter();
    filt.type = 'bandpass';
    filt.frequency.setValueAtTime(cfg.freq * (0.94 + Math.random() * 0.12), now);
    filt.frequency.exponentialRampToValueAtTime(Math.max(120, cfg.freq * 0.42), now + dur);
    filt.Q.value = Math.max(0.55, cfg.q * 0.65);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(Math.min(1.15, cfg.vol * (isCannon ? 1.65 : 1.45)), now);
    g.gain.exponentialRampToValueAtTime(0.001, now + dur);
    src.connect(filt);
    filt.connect(g);
    g.connect(out);
    src.start(now);
    src.stop(now + dur + 0.015);

    // 2. Sharp mechanical breech crack (per-weapon caliber transient)
    const snap = this.ctx.createBufferSource();
    snap.buffer = this.noiseBuf;
    const snapFilt = this.ctx.createBiquadFilter();
    snapFilt.type = 'highpass';
    snapFilt.frequency.value = cfg.snapFreq || (isCannon ? 1400 : 2100);
    const sg = this.ctx.createGain();
    sg.gain.setValueAtTime(cfg.snapVol || (isCannon ? 0.55 : 0.36), now);
    sg.gain.exponentialRampToValueAtTime(0.001, now + (isCannon ? 0.022 : 0.015));
    snap.connect(snapFilt);
    snapFilt.connect(sg);
    sg.connect(out);
    snap.start(now);
    snap.stop(now + 0.028);

    // 3. Deep caliber body thump / cannon boom
    const osc = this.ctx.createOscillator();
    osc.type = isCannon ? 'sawtooth' : 'triangle';
    osc.frequency.setValueAtTime(cfg.thumpStart * (isCannon ? 1.1 : 1.05), now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(28, cfg.thumpEnd * 0.78), now + dur * 0.85);
    const oscLP = this.ctx.createBiquadFilter();
    oscLP.type = 'lowpass';
    oscLP.frequency.value = isCannon ? 340 : 480;
    const og = this.ctx.createGain();
    og.gain.setValueAtTime(Math.min(1.1, cfg.thumpVol * (isCannon ? 1.8 : 1.5)), now);
    og.gain.exponentialRampToValueAtTime(0.001, now + dur * 0.92);
    osc.connect(oscLP);
    oscLP.connect(og);
    og.connect(out);
    osc.start(now);
    osc.stop(now + dur);
  }

  playImpact(zone, heavy) {
    if (!this.started || !this.ctx || this.muted) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    // Merge simultaneous rounds from paired guns without losing the burst rhythm.
    if (now - this.lastImpactTime < 0.024) return;
    this.lastImpactTime = now;
    const pan = zone === 'wingL' ? -0.75 : zone === 'wingR' ? 0.75 : 0;
    const out = ctx.createStereoPanner ? ctx.createStereoPanner() : this.impactLevel;
    if (out !== this.impactLevel) {
      out.pan.value = pan;
      out.connect(this.impactLevel);
    }

    // Broad noise bands only: no sustained note or regular echo.
    const brightness = (0.9 + Math.random() * 0.2) * (heavy ? 0.88 : 1);
    const burst = (hz, q, level, duration, delay = 0) => {
      const start = now + delay;
      const source = ctx.createBufferSource();
      source.buffer = this.noiseBuf;
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = Math.min(hz * brightness, ctx.sampleRate * 0.45);
      filter.Q.value = q;
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(level, start);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
      source.connect(filter);
      filter.connect(gain);
      gain.connect(out);
      source.start(start, Math.random() * 1.5, duration);
    };

    // Dry crack, then the short body impact transmitted through the airframe.
    burst(7600, 0.65, heavy ? 0.67 : 0.56, 0.026);
    burst(zone === 'engine' ? 490 : 780, 0.7, heavy ? 0.76 : 0.47, heavy ? 0.14 : 0.085, 0.001);

    // Ragged tearing: several closely spaced, differently coloured fragments.
    const edge = pan ? 5400 : zone === 'engine' ? 3100 : 4400;
    let delay = 0.002;
    const fragments = heavy ? 6 : 4;
    for (let i = 0; i < fragments; i++) {
      const hz = edge * (0.65 + Math.random() * 0.9);
      const level = (0.32 + Math.random() * 0.12) * (1 - i / fragments);
      burst(hz, 0.85 + Math.random() * 0.7, level, 0.022 + Math.random() * 0.036, delay);
      delay += 0.002 + Math.random() * (0.005 + i * 0.003);
    }
  }

  playHit(onPlayer) {
    if (!this.started || !this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = onPlayer ? 'sawtooth' : 'triangle';
    osc.frequency.setValueAtTime(onPlayer ? 180 : 950, now);
    osc.frequency.exponentialRampToValueAtTime(onPlayer ? 55 : 420, now + 0.08);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(onPlayer ? 0.35 : 0.14, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
    osc.connect(g);
    g.connect(this.master);
    osc.start(now);
    osc.stop(now + 0.1);
  }

  playExplosion(dist) {
    if (!this.started || !this.ctx || this.muted) return;
    const vol = Math.max(0.03, Math.min(0.45, 220 / Math.max(80, dist)));
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const filt = this.ctx.createBiquadFilter();
    filt.type = 'lowpass';
    filt.frequency.setValueAtTime(480, now);
    filt.frequency.exponentialRampToValueAtTime(60, now + 0.85);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(vol, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.9);
    src.connect(filt);
    filt.connect(g);
    g.connect(this.master);
    src.start(now);
    src.stop(now + 0.95);
  }

  playFlakBurst(dist, pan = 0) {
    if (!this.started || !this.ctx || this.muted || dist > 1300) return;
    const prox = Math.max(0, 1 - dist / 1300);
    const vol = Math.min(0.58, 0.05 + prox * prox * 0.52);
    const now = this.ctx.currentTime;

    const out = this.ctx.createStereoPanner ? this.ctx.createStereoPanner() : null;
    if (out) {
      out.pan.value = Math.max(-1, Math.min(1, pan));
      out.connect(this.master);
    }
    const dest = out || this.master;

    // Sharp metallic airburst crack
    const crack = this.ctx.createBufferSource();
    crack.buffer = this.noiseBuf;
    const cFilt = this.ctx.createBiquadFilter();
    cFilt.type = 'bandpass';
    cFilt.frequency.setValueAtTime(950 - (1 - prox) * 450, now);
    cFilt.frequency.exponentialRampToValueAtTime(140, now + 0.34);
    cFilt.Q.value = 0.85;
    const cg = this.ctx.createGain();
    cg.gain.setValueAtTime(vol, now);
    cg.gain.exponentialRampToValueAtTime(0.001, now + 0.36);
    crack.connect(cFilt);
    cFilt.connect(cg);
    cg.connect(dest);
    crack.start(now);
    crack.stop(now + 0.38);

    // Concussive pressure thump ("WHUMP!")
    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(125, now);
    osc.frequency.exponentialRampToValueAtTime(32, now + 0.28);
    const og = this.ctx.createGain();
    og.gain.setValueAtTime(vol * 0.95, now);
    og.gain.exponentialRampToValueAtTime(0.001, now + 0.30);
    osc.connect(og);
    og.connect(dest);
    osc.start(now);
    osc.stop(now + 0.32);
  }

  playTireScreech(intensity = 1) {
    if (!this.started || !this.ctx || this.muted) return;
    const lvl = Math.max(0.35, Math.min(1.4, intensity));
    const now = this.ctx.currentTime;

    // 1. Real CC0 tire screech recording (Freesound #737192 by Sadiquecat)
    if (this.tireScreech) {
      this.tireScreech.volume = Math.min(0.85, Math.max(0.35, 0.55 * lvl));
      this.tireScreech.playbackRate = Math.max(0.92, Math.min(1.12, 0.94 + lvl * 0.10));
      this.tireScreech.currentTime = 0;
      this.tireScreech.play().catch(() => {});
    }

    // 2. Landing gear suspension thump on runway contact
    const thump = this.ctx.createOscillator();
    thump.type = 'sine';
    thump.frequency.setValueAtTime(105 + lvl * 18, now);
    thump.frequency.exponentialRampToValueAtTime(36, now + 0.16);
    const tg = this.ctx.createGain();
    tg.gain.setValueAtTime(Math.min(0.42, 0.24 * lvl), now);
    tg.gain.exponentialRampToValueAtTime(0.001, now + 0.17);
    thump.connect(tg);
    tg.connect(this.master);
    thump.start(now);
    thump.stop(now + 0.18);
  }

  playDistantTireScreech(intensity = 1, dist = 100, pan = 0) {
    if (!this.started || !this.ctx || this.muted) return;
    if (dist > 550) return;
    const now = this.ctx.currentTime;
    if (now - (this._lastDistantScreech || 0) < 0.2) return;
    this._lastDistantScreech = now;

    const lvl = Math.max(0.45, Math.min(1.4, intensity));
    const atten = Math.max(0.18, Math.pow(Math.max(0, 1 - dist / 550), 1.15));
    const rate = Math.max(0.92, Math.min(1.12, 0.94 + lvl * 0.10));

    const inCockpit = typeof inputOpts !== 'undefined' && inputOpts.cameraMode === 'cockpit';
    const cockpitGain = inCockpit ? 0.48 : 1.0;

    if (this.tireScreechBuf) {
      const src = this.ctx.createBufferSource();
      src.buffer = this.tireScreechBuf;
      src.playbackRate.value = rate;
      const g = this.ctx.createGain();
      g.gain.value = Math.min(0.85, 0.72 * lvl * atten * cockpitGain);
      let out = this.master;
      if (this.ctx.createStereoPanner) {
        const panner = this.ctx.createStereoPanner();
        panner.pan.value = Math.max(-1, Math.min(1, pan));
        panner.connect(this.master);
        out = panner;
      }
      if (inCockpit) {
        const lpf = this.ctx.createBiquadFilter();
        lpf.type = 'lowpass';
        lpf.frequency.value = 1100;
        src.connect(lpf);
        lpf.connect(g);
      } else {
        src.connect(g);
      }
      g.connect(out);
      src.start(now);
    } else if (this.tireScreech) {
      this.tireScreech.muted = this.muted;
      this.tireScreech.volume = Math.min(0.7, Math.max(0.08, 0.62 * lvl * atten * cockpitGain));
      this.tireScreech.playbackRate = rate;
      this.tireScreech.currentTime = 0;
      this.tireScreech.play().catch(() => {});
    }
  }

  playBellyScrape(intensity = 1) {
    if (!this.started || !this.ctx || this.muted) return;
    const lvl = Math.max(0.45, Math.min(1.4, intensity));
    const now = this.ctx.currentTime;
    const dur = 0.72;

    // 1. Abrasive metallic runway scrape noise
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const filt = this.ctx.createBiquadFilter();
    filt.type = 'bandpass';
    filt.frequency.setValueAtTime(920, now);
    filt.frequency.exponentialRampToValueAtTime(380, now + dur);
    filt.Q.value = 1.4;
    const ng = this.ctx.createGain();
    ng.gain.setValueAtTime(Math.min(0.42, 0.26 * lvl), now);
    ng.gain.exponentialRampToValueAtTime(0.001, now + dur);
    src.connect(filt);
    filt.connect(ng);
    ng.connect(this.master);
    src.start(now);
    src.stop(now + dur + 0.02);

    // 2. Heavy fuselage impact thump
    const thump = this.ctx.createOscillator();
    thump.type = 'triangle';
    thump.frequency.setValueAtTime(115, now);
    thump.frequency.exponentialRampToValueAtTime(30, now + 0.26);
    const tg = this.ctx.createGain();
    tg.gain.setValueAtTime(Math.min(0.48, 0.32 * lvl), now);
    tg.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
    thump.connect(tg);
    tg.connect(this.master);
    thump.start(now);
    thump.stop(now + 0.30);
  }
}

const sound = new SoundEngine();
