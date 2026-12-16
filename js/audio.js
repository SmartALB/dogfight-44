'use strict';

/* ============================================================================
   2. PROCEDURAL WEB AUDIO ENGINE (Per-Aircraft Engine & Weapon Signatures)
   ============================================================================ */
const SOUND_PROFILES = {
  spitfire: {
    // Rolls-Royce Merlin V12: crisp, tighter mid-high V12 purr
    engBase: 46, engSpan: 64, harmMult: 2.0, subGain: 0.22, filtBase: 200, filtSpan: 310,
    wave1: 'sawtooth', wave2: 'triangle',
    mg:     { freq: 1550, q: 1.6, dur: 0.048, vol: 0.14, thumpStart: 220, thumpEnd: 95,  thumpVol: 0.06 },
    cannon: { freq: 440,  q: 1.0, dur: 0.135, vol: 0.30, thumpStart: 195, thumpEnd: 58,  thumpVol: 0.24 }
  },
  bf109: {
    // Daimler-Benz DB 605: gritty, aggressive detuned inverted V12 roar
    engBase: 39, engSpan: 58, harmMult: 1.96, subGain: 0.42, filtBase: 165, filtSpan: 280,
    wave1: 'sawtooth', wave2: 'sawtooth',
    mg:     { freq: 940,  q: 1.2, dur: 0.065, vol: 0.17, thumpStart: 185, thumpEnd: 75,  thumpVol: 0.11 },
    cannon: { freq: 270,  q: 0.85,dur: 0.165, vol: 0.36, thumpStart: 155, thumpEnd: 42,  thumpVol: 0.32 }
  },
  p51: {
    // Packard Merlin V12: deep, smooth baritone V12 hum
    engBase: 35, engSpan: 54, harmMult: 2.02, subGain: 0.48, filtBase: 150, filtSpan: 260,
    wave1: 'sawtooth', wave2: 'triangle',
    mg:     { freq: 780,  q: 1.05,dur: 0.068, vol: 0.21, thumpStart: 170, thumpEnd: 62,  thumpVol: 0.16 },
    cannon: { freq: 780,  q: 1.05,dur: 0.068, vol: 0.21, thumpStart: 170, thumpEnd: 62,  thumpVol: 0.16 }
  },
  fw190: {
    // BMW 801 14-cyl Radial: choppy, throaty Sternmotor growl
    engBase: 30, engSpan: 48, harmMult: 1.5, subGain: 0.72, filtBase: 130, filtSpan: 240,
    wave1: 'sawtooth', wave2: 'square',
    mg:     { freq: 960,  q: 1.2, dur: 0.062, vol: 0.17, thumpStart: 180, thumpEnd: 72,  thumpVol: 0.11 },
    cannon: { freq: 240,  q: 0.72,dur: 0.185, vol: 0.42, thumpStart: 145, thumpEnd: 36,  thumpVol: 0.38 }
  },
  p47: {
    // Pratt & Whitney R-2800 18-cyl Radial: massive deep bass thunder
    engBase: 24, engSpan: 40, harmMult: 1.5, subGain: 0.95, filtBase: 110, filtSpan: 205,
    wave1: 'sawtooth', wave2: 'square',
    mg:     { freq: 660,  q: 0.9, dur: 0.072, vol: 0.25, thumpStart: 150, thumpEnd: 52,  thumpVol: 0.21 },
    cannon: { freq: 660,  q: 0.9, dur: 0.072, vol: 0.25, thumpStart: 150, thumpEnd: 52,  thumpVol: 0.21 }
  },
  me262: {
    // Twin Jumo 004 Jet Turbines: smooth roaring jet rush (no piston buzz, no harsh sine whine!)
    jet: true,
    engBase: 28, engSpan: 32, harmMult: 1.5, subGain: 0.45, filtBase: 95, filtSpan: 140,
    wave1: 'triangle', wave2: 'triangle',
    mg:     { freq: 190,  q: 0.65,dur: 0.22,  vol: 0.46, thumpStart: 125, thumpEnd: 30,  thumpVol: 0.44 },
    cannon: { freq: 190,  q: 0.65,dur: 0.22,  vol: 0.46, thumpStart: 125, thumpEnd: 30,  thumpVol: 0.44 }
  },
  yak3: {
    // Klimov VK-105PF2 V12: crisp, nimble high-revving Soviet inline growl
    engBase: 43, engSpan: 64, harmMult: 2.02, subGain: 0.26, filtBase: 195, filtSpan: 300,
    wave1: 'sawtooth', wave2: 'triangle',
    mg:     { freq: 1020, q: 1.25,dur: 0.06,  vol: 0.18, thumpStart: 190, thumpEnd: 78,  thumpVol: 0.12 },
    cannon: { freq: 380,  q: 0.95,dur: 0.13,  vol: 0.30, thumpStart: 175, thumpEnd: 52,  thumpVol: 0.25 }
  },
  la7: {
    // Shvetsov ASh-82FN 14-cyl Radial: punchy, compact radial growl + rapid B-20 20mm nose chatter
    engBase: 32, engSpan: 52, harmMult: 1.5, subGain: 0.66, filtBase: 142, filtSpan: 255,
    wave1: 'sawtooth', wave2: 'square',
    mg:     { freq: 350,  q: 0.9, dur: 0.12,  vol: 0.34, thumpStart: 168, thumpEnd: 48,  thumpVol: 0.28 },
    cannon: { freq: 350,  q: 0.9, dur: 0.12,  vol: 0.34, thumpStart: 168, thumpEnd: 48,  thumpVol: 0.28 }
  },
  hurricane: {
    engBase: 42, engSpan: 58, harmMult: 2.0, subGain: 0.28, filtBase: 185, filtSpan: 280,
    wave1: 'sawtooth', wave2: 'triangle',
    mg:     { freq: 420,  q: 0.95,dur: 0.14,  vol: 0.34, thumpStart: 190, thumpEnd: 54,  thumpVol: 0.28 },
    cannon: { freq: 420,  q: 0.95,dur: 0.14,  vol: 0.34, thumpStart: 190, thumpEnd: 54,  thumpVol: 0.28 }
  },
  corsair: {
    engBase: 26, engSpan: 44, harmMult: 1.5, subGain: 0.88, filtBase: 118, filtSpan: 220,
    wave1: 'sawtooth', wave2: 'square',
    mg:     { freq: 720,  q: 0.95,dur: 0.07,  vol: 0.22, thumpStart: 160, thumpEnd: 58,  thumpVol: 0.18 },
    cannon: { freq: 720,  q: 0.95,dur: 0.07,  vol: 0.22, thumpStart: 160, thumpEnd: 58,  thumpVol: 0.18 }
  },
  zero: {
    engBase: 36, engSpan: 54, harmMult: 1.5, subGain: 0.48, filtBase: 155, filtSpan: 265,
    wave1: 'sawtooth', wave2: 'triangle',
    mg:     { freq: 1480, q: 1.5, dur: 0.048, vol: 0.14, thumpStart: 210, thumpEnd: 90,  thumpVol: 0.06 },
    cannon: { freq: 330,  q: 0.9, dur: 0.15,  vol: 0.30, thumpStart: 165, thumpEnd: 46,  thumpVol: 0.24 }
  },
  ki84: {
    engBase: 29, engSpan: 48, harmMult: 1.5, subGain: 0.72, filtBase: 132, filtSpan: 245,
    wave1: 'sawtooth', wave2: 'square',
    mg:     { freq: 980,  q: 1.2, dur: 0.06,  vol: 0.17, thumpStart: 182, thumpEnd: 74,  thumpVol: 0.11 },
    cannon: { freq: 340,  q: 0.9, dur: 0.14,  vol: 0.32, thumpStart: 168, thumpEnd: 48,  thumpVol: 0.26 }
  },
  ta152: {
    engBase: 37, engSpan: 58, harmMult: 1.98, subGain: 0.44, filtBase: 160, filtSpan: 285,
    wave1: 'sawtooth', wave2: 'sawtooth',
    mg:     { freq: 230,  q: 0.75,dur: 0.18,  vol: 0.40, thumpStart: 142, thumpEnd: 36,  thumpVol: 0.36 },
    cannon: { freq: 230,  q: 0.75,dur: 0.18,  vol: 0.40, thumpStart: 142, thumpEnd: 36,  thumpVol: 0.36 }
  },
  he162: {
    jet: true,
    engBase: 34, engSpan: 38, harmMult: 1.5, subGain: 0.35, filtBase: 115, filtSpan: 170,
    wave1: 'triangle', wave2: 'triangle',
    mg:     { freq: 310,  q: 0.9, dur: 0.14,  vol: 0.33, thumpStart: 160, thumpEnd: 46,  thumpVol: 0.27 },
    cannon: { freq: 310,  q: 0.9, dur: 0.14,  vol: 0.33, thumpStart: 160, thumpEnd: 46,  thumpVol: 0.27 }
  }
};

class SoundEngine {
  constructor() {
    this.ctx = null;
    this.muted = false;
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
    this.stallOsc = null;
    this.stallGain = null;
    this.noiseBuf = null;
    this.flybys = [];
    this.lastDistantGunTime = 0;
    this.lastWhizTime = 0;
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

    // White noise buffer (2s)
    const sr = this.ctx.sampleRate;
    this.noiseBuf = this.ctx.createBuffer(1, sr * 2, sr);
    const data = this.noiseBuf.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;

    // Master gain
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.55;
    this.master.connect(this.ctx.destination);

    // Soft-clipping overdrive for punchy WWII gun bark & cannon boom
    this.gunDrive = this.ctx.createWaveShaper();
    const curve = new Float32Array(256);
    for (let i = 0; i < 256; i++) {
      const x = (i * 2) / 255 - 1;
      curve[i] = Math.tanh(x * 2.6);
    }
    this.gunDrive.curve = curve;
    this.gunDrive.oversample = '2x';
    this.gunDrive.connect(this.master);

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

    // Jet Turbine Roar (filtered noise rush — only active for jet aircraft like Me 262)
    const jetSrc = this.ctx.createBufferSource();
    jetSrc.buffer = this.noiseBuf;
    jetSrc.loop = true;
    this.jetFilter = this.ctx.createBiquadFilter();
    this.jetFilter.type = 'lowpass';
    this.jetFilter.frequency.value = 650;
    this.jetGain = this.ctx.createGain();
    this.jetGain.gain.value = 0.0;
    jetSrc.connect(this.jetFilter);
    this.jetFilter.connect(this.jetGain);
    this.jetGain.connect(this.master);
    jetSrc.start();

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
      oscGain.gain.value = 1.0;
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
      jetNoise.start();

      filter.connect(gain);
      if (panner) { gain.connect(panner); panner.connect(this.master); }
      else { gain.connect(this.master); }

      this.flybys.push({ osc, oscGain, jetNoiseGain, filter, gain, panner });
    }
  }

  setMuted(m) {
    this.muted = m;
    if (this.master) this.master.gain.value = m ? 0 : 0.55;
  }

  updateFlight(rpmNorm, speedNorm, stallLevel, active) {
    if (!this.started || !this.ctx) return;
    const now = this.ctx.currentTime;
    if (!active) {
      this.engineGain.gain.setTargetAtTime(0, now, 0.1);
      if (this.jetGain) this.jetGain.gain.setTargetAtTime(0, now, 0.1);
      this.windGain.gain.setTargetAtTime(0, now, 0.1);
      this.stallGain.gain.setTargetAtTime(0, now, 0.05);
      for (const fb of this.flybys) fb.gain.gain.setTargetAtTime(0, now, 0.08);
      return;
    }
    const pr = this.profile;
    const baseFreq = pr.engBase + rpmNorm * pr.engSpan + speedNorm * 14;
    this.engineOsc1.frequency.setTargetAtTime(baseFreq, now, 0.05);
    this.engineOsc2.frequency.setTargetAtTime(baseFreq * pr.harmMult, now, 0.05);
    this.engineSub.frequency.setTargetAtTime(baseFreq * 0.5, now, 0.05);
    this.engineFilter.frequency.setTargetAtTime(pr.filtBase + rpmNorm * pr.filtSpan, now, 0.06);
    if (pr.jet) {
      // Smooth turbine rush + subtle deep jet rumble (no propeller buzz)
      this.engineGain.gain.setTargetAtTime(0.03 + rpmNorm * 0.04, now, 0.08);
      if (this.jetFilter && this.jetGain) {
        this.jetFilter.frequency.setTargetAtTime(340 + rpmNorm * 1250 + speedNorm * 350, now, 0.08);
        this.jetGain.gain.setTargetAtTime(0.07 + rpmNorm * 0.17, now, 0.08);
      }
    } else {
      this.engineGain.gain.setTargetAtTime(0.08 + rpmNorm * 0.10, now, 0.06);
      if (this.jetGain) this.jetGain.gain.setTargetAtTime(0, now, 0.08);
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

      const basePitch = (pr.engBase + o.throttle * pr.engSpan) * doppler;
      fb.osc.frequency.setTargetAtTime(basePitch, now, 0.04);
      fb.oscGain.gain.setTargetAtTime(pr.jet ? 0.18 : 1.0, now, 0.05);
      fb.jetNoiseGain.gain.setTargetAtTime(pr.jet ? 1.2 : 0.12, now, 0.05);
      fb.filter.frequency.setTargetAtTime((pr.jet ? 950 : 280) * doppler * (0.4 + 0.6 * att), now, 0.05);
      fb.gain.gain.setTargetAtTime(vol, now, 0.04);
    }
  }

  playDistantGun(isCannon, specId, dist, pan) {
    if (!this.started || !this.ctx || this.muted || dist > 560) return;
    const nowMs = performance.now();
    if (nowMs - this.lastDistantGunTime < 55) return; // avoid clipping in dense furballs
    this.lastDistantGunTime = nowMs;

    const now = this.ctx.currentTime;
    const pr = SOUND_PROFILES[specId] || SOUND_PROFILES.spitfire;
    const cfg = isCannon ? pr.cannon : pr.mg;
    const att = Math.max(0.05, Math.pow(1 - dist / 560, 1.6));

    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const filt = this.ctx.createBiquadFilter();
    filt.type = 'bandpass';
    filt.frequency.value = cfg.freq * (0.65 + 0.35 * att);
    filt.Q.value = cfg.q;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(cfg.vol * att * 0.55, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + cfg.dur * 1.15);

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
    src.stop(now + cfg.dur * 1.2);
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

    // 2. Sharp mechanical breech crack (crisp 14-20ms transient)
    const snap = this.ctx.createBufferSource();
    snap.buffer = this.noiseBuf;
    const snapFilt = this.ctx.createBiquadFilter();
    snapFilt.type = 'highpass';
    snapFilt.frequency.value = isCannon ? 1400 : 2100;
    const sg = this.ctx.createGain();
    sg.gain.setValueAtTime(isCannon ? 0.55 : 0.36, now);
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
}

const sound = new SoundEngine();
