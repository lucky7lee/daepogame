// ==========================================
// TANK CLASH (탱크 클래시) - PC & Smartphone Client (game.js)
// Single (1~4P AI Zeroing / Local Pass-and-Play / Practice)
// & Online Multi (2~4P Dynamic Room Lobby via WS + Serverless Fallback)
// ==========================================

(function () {
  'use strict';

  const Engine = window.DaepoEngine;
  const I18n = window.TankI18n;
  const Ranks = window.TankRanks;
  const t = (key, vars) => (I18n ? I18n.t(key, vars) : key);
  const TURN_LIMIT_SEC = 30;
  const REMATCH_LIMIT_SEC = 30;
  const STORAGE_KEY = 'daepo_fortress_save_v1';

  // ==========================================
  // Application State
  // ==========================================
  const app = {
    lang: I18n ? I18n.detectDeviceLanguage() : 'en',
    langChosenManually: false,
    screen: 'menu', // 'menu' | 'single-setup' | 'lobby' | 'room' | 'game'
    mode: 'single', // 'single' | 'multi'
    singleSubMode: 'ai', // 'ai' | 'local'
    aiCount: 1, // 1->Ch.1(1:1), 2->Ch.2(1:2), 3->Ch.3(1:3), 0->1P practice
    aiLevel: 1, // 1~30 level progression in Single AI mode
    selectedChapter: 1, // 1 | 2 | 3
    selectedStage: 1, // 1~30
    campaign: {
      maxChapter: 1,
      maxStage: 1,
      ch1Cleared: false,
      ch2Cleared: false,
      ch3Cleared: false
    },
    lastSingleAiOutcome: null, // 'win' | 'lose' | 'draw'
    localCount: 2, // 2~4P pass-and-play
    myTankType: 'cannon',
    selectedMapType: 'random',

    nickname: '',
    myClientId: 'u_' + Math.random().toString(36).slice(2, 9),
    soundEnabled: true,
    stats: { wins: 0, losses: 0, draws: 0 },
    bonusSupplyArmed: false,
    completedMatchesCount: 0,
    pendingAbnormalLoss: false,
    hadAbnormalLossOnBoot: false,
    matchLossRecorded: false,

    // Turn Countdown & Post-Game Rematch State
    turnCountdownActive: false,
    turnDeadlineMs: 0,
    lastTickSecondBeep: -1,
    rematchVoted: false,
    rematchVotedCount: 0,
    rematchTotalPlayers: 2,
    rematchDeadlineMs: 0,

    // Multiplayer Room State
    currentRoom: null,

    // Active Match State (Client Render Copy + Local Single Engine Instance)
    localEngineMatch: null,
    renderMatch: null, // { mapType, terrain: Float32Array, wind, turnIndex, turnNumber, isPractice, practiceScore, practiceTargets, players, status, winnerId }
    isAnimatingTurn: false,
    spaceCharging: false,
    spaceChargeStartPower: 10,

    // Camera (Fixed vertical height = WORLD_HEIGHT 900, horizontal scroll camera.x)
    camera: {
      x: 0,
      targetX: 0,
      mode: 'followTank', // 'followTank' | 'followShell' | 'manual'
      shake: 0,
      isDragging: false,
      dragStartClientX: 0,
      dragStartCamX: 0
    },

    // Active Animations (Flying Projectiles, Explosions, Particles, Floating Texts)
    activeShell: null,
    explosions: [],
    particles: [],
    floatingTexts: [],
    windFlakes: [],
    scorchMarks: []
  };

  let turnTimerInterval = null;
  let turnSecondsLeft = TURN_LIMIT_SEC;
  let rematchTimerInterval = null;
  let toastTimeoutId = null;
  let globalToastTimeoutId = null;
  let aiActionTimerId = null;
  let lastAimSyncAt = 0;

  // ==========================================
  // Web Audio API Synthesized Sound Effects
  // ==========================================
  let audioCtx = null;
  let distortionCurveCache = null;
  let activeFlightSound = null;

  function ensureAudio() {
    if (!app.soundEnabled) return null;
    if (!audioCtx) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (Ctx) audioCtx = new Ctx();
    }
    if (audioCtx && audioCtx.state === 'suspended') {
      audioCtx.resume().catch(() => {});
    }
    return audioCtx;
  }

  function getSoftClipCurve() {
    if (distortionCurveCache) return distortionCurveCache;
    const samples = 1024;
    const curve = new Float32Array(samples);
    for (let i = 0; i < samples; i++) {
      const x = (i * 2) / samples - 1;
      curve[i] = Math.tanh(x * 2.4);
    }
    distortionCurveCache = curve;
    return curve;
  }

  function playUiClick(freq = 520) {
    const ctx = ensureAudio();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, now);
    osc.frequency.exponentialRampToValueAtTime(freq * 1.25, now + 0.05);
    gain.gain.setValueAtTime(0.08, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.06);
    osc.connect(gain).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.065);
  }

  function stopShellFlightSound() {
    if (!activeFlightSound) return;
    const snd = activeFlightSound;
    activeFlightSound = null;
    try {
      const now = snd.ctx.currentTime;
      snd.masterGain.gain.cancelScheduledValues(now);
      snd.masterGain.gain.setValueAtTime(Math.max(0.0001, snd.masterGain.gain.value || 0.08), now);
      snd.masterGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.035);
      setTimeout(() => {
        for (const node of snd.sources) {
          try {
            node.stop();
          } catch (e) {}
          try {
            node.disconnect();
          } catch (e) {}
        }
        try {
          snd.masterGain.disconnect();
        } catch (e) {}
      }, 45);
    } catch (e) {}
  }

  function startShellFlightSound(weaponId = 'normal', pointCount = 55) {
    stopShellFlightSound();
    const ctx = ensureAudio();
    if (!ctx) return;

    const now = ctx.currentTime;
    const dur = Math.min(3.4, Math.max(0.26, pointCount / 46));
    const apexTime = now + dur * 0.36;
    const endTime = now + dur;

    const masterGain = ctx.createGain();
    masterGain.gain.setValueAtTime(0.001, now);
    masterGain.gain.linearRampToValueAtTime(0.22, now + Math.min(0.08, dur * 0.25));
    masterGain.gain.setValueAtTime(0.22, Math.max(now + 0.09, endTime - 0.06));
    masterGain.gain.exponentialRampToValueAtTime(0.001, endTime + 0.04);
    masterGain.connect(ctx.destination);

    const sources = [];

    // 1. Aerodynamic Wind / Propulsion Rush (Bandpass-filtered noise tracking trajectory)
    const bufLen = Math.max(1, Math.floor(ctx.sampleRate * (dur + 0.1)));
    const noiseBuf = ctx.createBuffer(1, bufLen, ctx.sampleRate);
    const ch = noiseBuf.getChannelData(0);
    let prev = 0;
    for (let i = 0; i < bufLen; i++) {
      const white = Math.random() * 2 - 1;
      prev = (prev + 0.08 * white) / 1.08;
      ch[i] = (white * 0.55 + prev * 1.6) * 0.7;
    }
    const noiseSrc = ctx.createBufferSource();
    noiseSrc.buffer = noiseBuf;

    const aeroFilter = ctx.createBiquadFilter();
    aeroFilter.type = 'bandpass';
    aeroFilter.Q.value = weaponId === 'double' ? 2.4 : weaponId === 'power' ? 3.2 : 4.0;
    const startBand = weaponId === 'double' ? 1450 : weaponId === 'power' ? 680 : 1050;
    const apexBand = weaponId === 'double' ? 1850 : weaponId === 'power' ? 520 : 780;
    const endBand = weaponId === 'double' ? 920 : weaponId === 'power' ? 1180 : 1380;
    aeroFilter.frequency.setValueAtTime(startBand, now);
    aeroFilter.frequency.exponentialRampToValueAtTime(apexBand, apexTime);
    aeroFilter.frequency.exponentialRampToValueAtTime(endBand, endTime);

    const aeroGain = ctx.createGain();
    aeroGain.gain.value = weaponId === 'double' ? 0.85 : weaponId === 'power' ? 0.72 : 0.52;
    noiseSrc.connect(aeroFilter).connect(aeroGain).connect(masterGain);
    noiseSrc.start(now);
    noiseSrc.stop(endTime + 0.05);
    sources.push(noiseSrc);

    // 2. Weapon-Specific Ballistic Whistle / Thruster / Warp Tone
    if (weaponId === 'teleport') {
      // Sci-Fi Warp Phase Shimmer (FM modulated dual sine)
      const carrier = ctx.createOscillator();
      const modOsc = ctx.createOscillator();
      const modGain = ctx.createGain();
      const toneGain = ctx.createGain();

      carrier.type = 'sine';
      carrier.frequency.setValueAtTime(520, now);
      carrier.frequency.exponentialRampToValueAtTime(1180, apexTime);
      carrier.frequency.exponentialRampToValueAtTime(640, endTime);

      modOsc.type = 'sine';
      modOsc.frequency.setValueAtTime(16, now);
      modOsc.frequency.linearRampToValueAtTime(28, endTime);
      modGain.gain.value = 55;

      toneGain.gain.value = 0.38;
      modOsc.connect(modGain).connect(carrier.frequency);
      carrier.connect(toneGain).connect(masterGain);

      carrier.start(now);
      modOsc.start(now);
      carrier.stop(endTime + 0.05);
      modOsc.stop(endTime + 0.05);
      sources.push(carrier, modOsc);
    } else if (weaponId === 'power') {
      // Heavy High-Explosive Warhead Scream + Pulsing Core Hum
      const whistle = ctx.createOscillator();
      const subHowl = ctx.createOscillator();
      const lfo = ctx.createOscillator();
      const lfoGain = ctx.createGain();
      const wGain = ctx.createGain();

      whistle.type = 'sawtooth';
      whistle.frequency.setValueAtTime(640, now);
      whistle.frequency.exponentialRampToValueAtTime(760, apexTime);
      whistle.frequency.exponentialRampToValueAtTime(215, endTime);

      subHowl.type = 'triangle';
      subHowl.frequency.setValueAtTime(320, now);
      subHowl.frequency.exponentialRampToValueAtTime(380, apexTime);
      subHowl.frequency.exponentialRampToValueAtTime(108, endTime);

      lfo.type = 'sine';
      lfo.frequency.value = 18;
      lfoGain.gain.value = 26;
      lfo.connect(lfoGain).connect(whistle.frequency);

      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 1550;

      wGain.gain.value = 0.34;
      whistle.connect(lp);
      subHowl.connect(lp);
      lp.connect(wGain).connect(masterGain);

      whistle.start(now);
      subHowl.start(now);
      lfo.start(now);
      whistle.stop(endTime + 0.05);
      subHowl.stop(endTime + 0.05);
      lfo.stop(endTime + 0.05);
      sources.push(whistle, subHowl, lfo);
    } else if (weaponId === 'double') {
      // High-Velocity Rocket Booster Turbine Whistle
      const osc1 = ctx.createOscillator();
      const osc2 = ctx.createOscillator();
      const rGain = ctx.createGain();

      osc1.type = 'triangle';
      osc1.frequency.setValueAtTime(680, now);
      osc1.frequency.exponentialRampToValueAtTime(1060, apexTime);
      osc1.frequency.exponentialRampToValueAtTime(420, endTime);

      osc2.type = 'sawtooth';
      osc2.frequency.setValueAtTime(1020, now);
      osc2.frequency.exponentialRampToValueAtTime(1480, apexTime);
      osc2.frequency.exponentialRampToValueAtTime(590, endTime);

      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 1100;
      bp.Q.value = 1.8;

      rGain.gain.value = 0.28;
      osc1.connect(bp);
      osc2.connect(bp);
      bp.connect(rGain).connect(masterGain);

      osc1.start(now);
      osc2.start(now);
      osc1.stop(endTime + 0.05);
      osc2.stop(endTime + 0.05);
      sources.push(osc1, osc2);
    } else {
      // Classic Artillery Shell Whistle (피유우우웅~ Doppler descent arc)
      const whistle = ctx.createOscillator();
      const harmonic = ctx.createOscillator();
      const wGain = ctx.createGain();
      const hGain = ctx.createGain();

      whistle.type = 'sine';
      whistle.frequency.setValueAtTime(840, now);
      whistle.frequency.exponentialRampToValueAtTime(980, apexTime);
      whistle.frequency.exponentialRampToValueAtTime(310, endTime);

      harmonic.type = 'triangle';
      harmonic.frequency.setValueAtTime(1680, now);
      harmonic.frequency.exponentialRampToValueAtTime(1920, apexTime);
      harmonic.frequency.exponentialRampToValueAtTime(620, endTime);

      wGain.gain.value = 0.34;
      hGain.gain.value = 0.09;

      whistle.connect(wGain).connect(masterGain);
      harmonic.connect(hGain).connect(masterGain);

      whistle.start(now);
      harmonic.start(now);
      whistle.stop(endTime + 0.05);
      harmonic.stop(endTime + 0.05);
      sources.push(whistle, harmonic);
    }

    activeFlightSound = { ctx, masterGain, sources };
  }

  function playCannonFireSound(weaponOrHeavy = 'normal') {
    const ctx = ensureAudio();
    if (!ctx) return;
    const now = ctx.currentTime;
    const wpnId =
      weaponOrHeavy === true
        ? 'power'
        : typeof weaponOrHeavy === 'string'
        ? weaponOrHeavy
        : 'normal';
    const isHeavy = wpnId === 'power';
    const isRocket = wpnId === 'double';

    // 1. Sharp Muzzle Crack / Breech Snap
    const crackOsc = ctx.createOscillator();
    const crackGain = ctx.createGain();
    crackOsc.type = 'triangle';
    crackOsc.frequency.setValueAtTime(isHeavy ? 420 : isRocket ? 620 : 510, now);
    crackOsc.frequency.exponentialRampToValueAtTime(68, now + 0.065);
    crackGain.gain.setValueAtTime(0.32, now);
    crackGain.gain.exponentialRampToValueAtTime(0.001, now + 0.07);
    crackOsc.connect(crackGain).connect(ctx.destination);
    crackOsc.start(now);
    crackOsc.stop(now + 0.075);

    // 2. Deep Saturated Cannon Barrel Thump
    const bodyOsc = ctx.createOscillator();
    const subOsc = ctx.createOscillator();
    const shaper = ctx.createWaveShaper();
    shaper.curve = getSoftClipCurve();
    const bodyGain = ctx.createGain();

    const bodyDur = isHeavy ? 0.46 : isRocket ? 0.28 : 0.34;
    bodyOsc.type = 'sawtooth';
    bodyOsc.frequency.setValueAtTime(isHeavy ? 155 : isRocket ? 210 : 180, now);
    bodyOsc.frequency.exponentialRampToValueAtTime(isHeavy ? 24 : 32, now + bodyDur);

    subOsc.type = 'sine';
    subOsc.frequency.setValueAtTime(isHeavy ? 110 : 135, now);
    subOsc.frequency.exponentialRampToValueAtTime(22, now + bodyDur);

    bodyGain.gain.setValueAtTime(isHeavy ? 0.38 : 0.32, now);
    bodyGain.gain.exponentialRampToValueAtTime(0.001, now + bodyDur + 0.02);

    bodyOsc.connect(shaper);
    subOsc.connect(shaper);
    shaper.connect(bodyGain).connect(ctx.destination);
    bodyOsc.start(now);
    subOsc.start(now);
    bodyOsc.stop(now + bodyDur + 0.03);
    subOsc.stop(now + bodyDur + 0.03);

    // 3. Gunpowder Propellant Blast Roar
    const noiseDur = isHeavy ? 0.34 : 0.25;
    const bufSize = Math.floor(ctx.sampleRate * noiseDur);
    const noiseBuf = ctx.createBuffer(1, bufSize, ctx.sampleRate);
    const out = noiseBuf.getChannelData(0);
    for (let i = 0; i < bufSize; i++) {
      const env = Math.pow(1 - i / bufSize, 1.35);
      out[i] = (Math.random() * 2 - 1) * env;
    }
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.Q.value = 2.2;
    filter.frequency.setValueAtTime(isHeavy ? 1250 : isRocket ? 1800 : 1450, now);
    filter.frequency.exponentialRampToValueAtTime(140, now + noiseDur);
    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(isHeavy ? 0.34 : 0.28, now);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + noiseDur);
    src.connect(filter).connect(nGain).connect(ctx.destination);
    src.start(now);
  }

  function playExplosionSound(radius = 48, weaponId = 'normal') {
    stopShellFlightSound();
    const ctx = ensureAudio();
    if (!ctx) return;
    const now = ctx.currentTime;
    const isPower = weaponId === 'power' || radius >= 68;
    const isDouble = weaponId === 'double';
    const dur = Math.min(1.25, (isPower ? 0.68 : 0.44) + radius * 0.0065);

    const shaper = ctx.createWaveShaper();
    shaper.curve = getSoftClipCurve();

    // Layer 1: Detonation Impact Crack (Initial high-energy transient snap)
    const snapOsc = ctx.createOscillator();
    const snapGain = ctx.createGain();
    snapOsc.type = 'sawtooth';
    snapOsc.frequency.setValueAtTime(isPower ? 520 : isDouble ? 640 : 460, now);
    snapOsc.frequency.exponentialRampToValueAtTime(38, now + 0.085);
    snapGain.gain.setValueAtTime(isPower ? 0.42 : 0.34, now);
    snapGain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
    snapOsc.connect(shaper);
    snapOsc.connect(snapGain).connect(ctx.destination);
    snapOsc.start(now);
    snapOsc.stop(now + 0.095);

    // Layer 2: Deep Sub-Bass Shockwave Boom (Chest-thumping low frequency wave)
    const subOsc = ctx.createOscillator();
    const punchOsc = ctx.createOscillator();
    const subGain = ctx.createGain();
    const subDur = Math.min(1.1, dur * 0.92);

    subOsc.type = 'sine';
    subOsc.frequency.setValueAtTime(isPower ? 155 : 130, now);
    subOsc.frequency.exponentialRampToValueAtTime(isPower ? 18 : 24, now + subDur);

    punchOsc.type = 'triangle';
    punchOsc.frequency.setValueAtTime(isPower ? 220 : 185, now);
    punchOsc.frequency.exponentialRampToValueAtTime(28, now + subDur * 0.65);

    subGain.gain.setValueAtTime(isPower ? 0.48 : 0.38, now);
    subGain.gain.exponentialRampToValueAtTime(0.001, now + subDur);

    subOsc.connect(shaper);
    punchOsc.connect(shaper);
    shaper.connect(subGain).connect(ctx.destination);
    subOsc.start(now);
    punchOsc.start(now);
    subOsc.stop(now + subDur + 0.02);
    punchOsc.stop(now + subDur * 0.68);

    // Layer 3: Fiery Blast Roar (Full-bodied textured explosion noise)
    const bufSize = Math.floor(ctx.sampleRate * dur);
    const noiseBuf = ctx.createBuffer(1, bufSize, ctx.sampleRate);
    const data = noiseBuf.getChannelData(0);
    let brown = 0;
    for (let i = 0; i < bufSize; i++) {
      const t = i / bufSize;
      const white = Math.random() * 2 - 1;
      brown = (brown + 0.06 * white) / 1.06;
      const attack = Math.min(1, i / (ctx.sampleRate * 0.008));
      const decay = Math.pow(1 - t, isPower ? 1.15 : 1.45);
      // Add subtle rumble modulation in the tail
      const rumbleMod = 0.82 + 0.18 * Math.sin(i * 0.015);
      data[i] = (white * 0.55 + brown * 2.1) * attack * decay * rumbleMod;
    }
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.Q.value = isPower ? 3.0 : 2.1;
    filter.frequency.setValueAtTime(isPower ? 1850 : 1450, now);
    filter.frequency.exponentialRampToValueAtTime(isPower ? 52 : 68, now + dur);

    const gain = ctx.createGain();
    const peakGain = Math.min(0.52, (isPower ? 0.36 : 0.28) + radius * 0.0025);
    gain.gain.setValueAtTime(peakGain, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + dur);

    src.connect(filter).connect(gain).connect(ctx.destination);
    src.start(now);

    // Layer 4: Secondary Debris & Earth/Rock Crumble Tail
    const debrisCount = isPower ? 4 : 2;
    for (let d = 0; d < debrisCount; d++) {
      const delay = 0.07 + d * 0.085 + Math.random() * 0.04;
      const dDur = 0.12 + Math.random() * 0.1;
      const dLen = Math.floor(ctx.sampleRate * dDur);
      const dBuf = ctx.createBuffer(1, dLen, ctx.sampleRate);
      const dCh = dBuf.getChannelData(0);
      for (let i = 0; i < dLen; i++) {
        dCh[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / dLen, 1.8);
      }
      const dSrc = ctx.createBufferSource();
      dSrc.buffer = dBuf;
      const dBp = ctx.createBiquadFilter();
      dBp.type = 'bandpass';
      dBp.frequency.value = 320 + d * 190;
      dBp.Q.value = 1.6;
      const dGain = ctx.createGain();
      dGain.gain.setValueAtTime(0.14 * Math.pow(0.78, d), now + delay);
      dGain.gain.exponentialRampToValueAtTime(0.001, now + delay + dDur);
      dSrc.connect(dBp).connect(dGain).connect(ctx.destination);
      dSrc.start(now + delay);
    }

    // Layer 5: High-Explosive (고폭탄) Seismic Aftershock & Plasma Crackle
    if (isPower) {
      const quakeOsc = ctx.createOscillator();
      const quakeGain = ctx.createGain();
      quakeOsc.type = 'sawtooth';
      quakeOsc.frequency.setValueAtTime(86, now + 0.05);
      quakeOsc.frequency.exponentialRampToValueAtTime(16, now + 1.05);
      const quakeLp = ctx.createBiquadFilter();
      quakeLp.type = 'lowpass';
      quakeLp.frequency.value = 140;
      quakeGain.gain.setValueAtTime(0.28, now + 0.05);
      quakeGain.gain.exponentialRampToValueAtTime(0.001, now + 1.08);
      quakeOsc.connect(quakeLp).connect(quakeGain).connect(ctx.destination);
      quakeOsc.start(now + 0.05);
      quakeOsc.stop(now + 1.1);
    }
  }

  function playWaterSplashSound() {
    stopShellFlightSound();
    const ctx = ensureAudio();
    if (!ctx) return;
    const now = ctx.currentTime;

    // 1. Plunge Bubble Pitch-Up ("풍덩!")
    const plungeOsc = ctx.createOscillator();
    const plungeGain = ctx.createGain();
    plungeOsc.type = 'sine';
    plungeOsc.frequency.setValueAtTime(145, now);
    plungeOsc.frequency.exponentialRampToValueAtTime(520, now + 0.19);
    plungeGain.gain.setValueAtTime(0.26, now);
    plungeGain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
    plungeOsc.connect(plungeGain).connect(ctx.destination);
    plungeOsc.start(now);
    plungeOsc.stop(now + 0.23);

    // 2. Water Spray Splash ("쏴아아~")
    const dur = 0.45;
    const bufSize = Math.floor(ctx.sampleRate * dur);
    const noiseBuf = ctx.createBuffer(1, bufSize, ctx.sampleRate);
    const data = noiseBuf.getChannelData(0);
    for (let i = 0; i < bufSize; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / bufSize, 1.3);
    }
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.Q.value = 1.5;
    bp.frequency.setValueAtTime(1150, now);
    bp.frequency.exponentialRampToValueAtTime(280, now + dur);
    const sGain = ctx.createGain();
    sGain.gain.setValueAtTime(0.24, now);
    sGain.gain.exponentialRampToValueAtTime(0.001, now + dur);
    src.connect(bp).connect(sGain).connect(ctx.destination);
    src.start(now);
  }

  function playHealOrTeleportSound(isTeleport = false) {
    const ctx = ensureAudio();
    if (!ctx) return;
    const now = ctx.currentTime;
    const notes = isTeleport ? [360, 540, 780, 1040] : [440, 554, 659, 880];
    notes.forEach((f, idx) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f, now + idx * 0.06);
      g.gain.setValueAtTime(0.11, now + idx * 0.06);
      g.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.06 + 0.16);
      osc.connect(g).connect(ctx.destination);
      osc.start(now + idx * 0.06);
      osc.stop(now + idx * 0.06 + 0.17);
    });
  }

  function playFanfareSound(result) {
    const ctx = ensureAudio();
    if (!ctx) return;
    const now = ctx.currentTime;
    const seq =
      result === 'win'
        ? [523, 659, 784, 1046]
        : result === 'lose'
        ? [392, 349, 311, 261]
        : [440, 523, 440, 523];
    seq.forEach((f, i) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f, now + i * 0.11);
      g.gain.setValueAtTime(0.14, now + i * 0.11);
      g.gain.exponentialRampToValueAtTime(0.001, now + i * 0.11 + 0.28);
      osc.connect(g).connect(ctx.destination);
      osc.start(now + i * 0.11);
      osc.stop(now + i * 0.11 + 0.3);
    });
  }

  function playGrandCelebrationFanfare(chapter = 1) {
    const ctx = ensureAudio();
    if (!ctx) return;
    const now = ctx.currentTime;
    // Triumphant brass-like arpeggio + grand final chord (even grander for Chapter 3!)
    const melody =
      chapter >= 3
        ? [
            { f: 523.25, t: 0.0, d: 0.14 },
            { f: 659.25, t: 0.11, d: 0.14 },
            { f: 783.99, t: 0.22, d: 0.14 },
            { f: 1046.5, t: 0.34, d: 0.22 },
            { f: 987.77, t: 0.56, d: 0.14 },
            { f: 1046.5, t: 0.70, d: 0.18 },
            { f: 1318.5, t: 0.90, d: 0.22 },
            { f: 1567.98, t: 1.12, d: 0.55 }
          ]
        : [
            { f: 523.25, t: 0.0, d: 0.14 },
            { f: 659.25, t: 0.12, d: 0.14 },
            { f: 783.99, t: 0.24, d: 0.14 },
            { f: 1046.5, t: 0.38, d: 0.26 },
            { f: 1318.5, t: 0.66, d: 0.45 }
          ];

    melody.forEach((n) => {
      const osc = ctx.createOscillator();
      const harm = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'triangle';
      harm.type = 'sawtooth';
      osc.frequency.setValueAtTime(n.f, now + n.t);
      harm.frequency.setValueAtTime(n.f * 0.5, now + n.t);
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 2600;
      g.gain.setValueAtTime(0.001, now + n.t);
      g.gain.linearRampToValueAtTime(0.14, now + n.t + 0.03);
      g.gain.exponentialRampToValueAtTime(0.001, now + n.t + n.d);
      osc.connect(lp);
      harm.connect(lp);
      lp.connect(g).connect(ctx.destination);
      osc.start(now + n.t);
      harm.start(now + n.t);
      osc.stop(now + n.t + n.d + 0.04);
      harm.stop(now + n.t + n.d + 0.04);
    });

    // Final shimmering chord
    const chordStart = chapter >= 3 ? 1.12 : 0.66;
    const chordNotes = chapter >= 3 ? [523.25, 659.25, 783.99, 1046.5, 1318.5] : [523.25, 659.25, 783.99, 1046.5];
    chordNotes.forEach((freq) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + chordStart);
      g.gain.setValueAtTime(0.07, now + chordStart);
      g.gain.exponentialRampToValueAtTime(0.001, now + chordStart + (chapter >= 3 ? 1.15 : 0.78));
      osc.connect(g).connect(ctx.destination);
      osc.start(now + chordStart);
      osc.stop(now + chordStart + (chapter >= 3 ? 1.2 : 0.82));
    });
  }

  // ==========================================
  // Campaign Progression Helpers (Chapters 1~3, Stages 1~30)
  // ==========================================
  function toLinearStage(chapter, stage) {
    const ch = Engine.clamp(Math.round(Number(chapter) || 1), 1, 3);
    const st = Engine.clamp(Math.round(Number(stage) || 1), 1, 30);
    return (ch - 1) * 30 + st;
  }

  function sanitizeCampaignState(raw) {
    const c = raw && typeof raw === 'object' ? raw : {};
    let ch1Cleared = Boolean(c.ch1Cleared);
    let ch2Cleared = Boolean(c.ch2Cleared);
    let ch3Cleared = Boolean(c.ch3Cleared);
    let maxChapter = Engine.clamp(Math.round(Number(c.maxChapter) || 1), 1, 3);
    let maxStage = Engine.clamp(Math.round(Number(c.maxStage) || 1), 1, 30);

    if (ch3Cleared) {
      ch1Cleared = true;
      ch2Cleared = true;
      maxChapter = 3;
      maxStage = 30;
    } else if (ch2Cleared) {
      ch1Cleared = true;
      if (maxChapter < 3) {
        maxChapter = 3;
        maxStage = 1;
      }
    } else if (ch1Cleared) {
      if (maxChapter < 2) {
        maxChapter = 2;
        maxStage = 1;
      }
    } else {
      if (maxChapter > 1) {
        ch1Cleared = true;
        if (maxChapter > 2) ch2Cleared = true;
      }
    }

    return { maxChapter, maxStage, ch1Cleared, ch2Cleared, ch3Cleared };
  }

  function getMaxLinearStage() {
    if (app.campaign.ch3Cleared) return 90;
    return toLinearStage(app.campaign.maxChapter, app.campaign.maxStage);
  }

  function isChapterUnlocked(chapter) {
    if (chapter <= 1) return true;
    if (chapter === 2) return Boolean(app.campaign.ch1Cleared || app.campaign.maxChapter >= 2);
    if (chapter === 3) return Boolean(app.campaign.ch2Cleared || app.campaign.maxChapter >= 3);
    return false;
  }

  function isStageUnlocked(chapter, stage) {
    return toLinearStage(chapter, stage) <= getMaxLinearStage();
  }

  function getHighestStageInChapter(chapter) {
    if (!isChapterUnlocked(chapter)) return 0;
    if (chapter < app.campaign.maxChapter) return 30;
    if (chapter === 3 && app.campaign.ch3Cleared) return 30;
    return app.campaign.maxStage;
  }

  function setSelectedCampaignStage(chapter, stage) {
    const ch = Engine.clamp(Math.round(Number(chapter) || 1), 1, 3);
    const st = Engine.clamp(Math.round(Number(stage) || 1), 1, 30);
    if (!isStageUnlocked(ch, st)) return false;
    app.selectedChapter = ch;
    app.selectedStage = st;
    app.aiLevel = st;
    if (app.singleSubMode === 'ai' && app.aiCount > 0) {
      app.aiCount = ch;
    }
    syncCampaignUI();
    return true;
  }

  function recordSingleStageVictory(chapter, stage) {
    const ch = Engine.clamp(Math.round(Number(chapter) || 1), 1, 3);
    const st = Engine.clamp(Math.round(Number(stage) || 1), 1, 30);
    const maxLv = Engine.MAX_AI_LEVEL || 30;

    if (st < maxLv) {
      const nextSt = st + 1;
      if (toLinearStage(ch, nextSt) > getMaxLinearStage()) {
        app.campaign.maxChapter = ch;
        app.campaign.maxStage = nextSt;
      }
      app.selectedChapter = ch;
      app.selectedStage = nextSt;
      app.aiCount = ch;
      app.aiLevel = nextSt;
      saveProfile();
      syncCampaignUI();
      return { clearedChapter: 0, newlyUnlockedChapter: 0, isGrandClear: false, nextStage: nextSt };
    }

    // Cleared Stage 30 of this chapter!
    let newlyUnlockedChapter = 0;
    if (ch === 1) {
      const wasCleared = app.campaign.ch1Cleared;
      app.campaign.ch1Cleared = true;
      if (app.campaign.maxChapter < 2) {
        app.campaign.maxChapter = 2;
        app.campaign.maxStage = 1;
      }
      if (!wasCleared) newlyUnlockedChapter = 2;
    } else if (ch === 2) {
      const wasCleared = app.campaign.ch2Cleared;
      app.campaign.ch2Cleared = true;
      if (app.campaign.maxChapter < 3) {
        app.campaign.maxChapter = 3;
        app.campaign.maxStage = 1;
      }
      if (!wasCleared) newlyUnlockedChapter = 3;
    } else if (ch === 3) {
      app.campaign.ch3Cleared = true;
      app.campaign.maxChapter = 3;
      app.campaign.maxStage = 30;
    }

    app.selectedChapter = app.campaign.maxChapter;
    app.selectedStage = app.campaign.maxStage;
    app.aiCount = app.selectedChapter;
    app.aiLevel = app.selectedStage;
    saveProfile();
    syncCampaignUI();

    return {
      clearedChapter: ch,
      newlyUnlockedChapter,
      isGrandClear: ch === 3,
      nextStage: app.selectedStage
    };
  }

  let stagePickerViewChapter = 1;

  function openStagePickerModal() {
    const modal = document.getElementById('stage-picker-modal');
    if (!modal) return;
    stagePickerViewChapter = isChapterUnlocked(app.selectedChapter) ? app.selectedChapter : 1;
    renderStagePickerModal();
    modal.classList.remove('hidden');
  }

  function closeStagePickerModal() {
    const modal = document.getElementById('stage-picker-modal');
    if (modal) modal.classList.add('hidden');
  }

  function renderStagePickerModal() {
    const viewCh = isChapterUnlocked(stagePickerViewChapter) ? stagePickerViewChapter : 1;
    stagePickerViewChapter = viewCh;

    const bestLabel = document.getElementById('sp-best-label');
    if (bestLabel) {
      const maxRank = Ranks ? Ranks.getRankTitle(app.campaign.maxStage, app.lang) : `Lv.${app.campaign.maxStage}`;
      bestLabel.textContent = app.campaign.ch3Cleared
        ? t('setup_camp_sub_allclear')
        : t('sp_best_fmt', { maxCh: app.campaign.maxChapter, maxLv: app.campaign.maxStage, maxRank });
    }

    // 1. Update 3 Chapter Tabs
    document.querySelectorAll('#sp-chapter-tabs .sp-ch-tab').forEach((tab) => {
      const tabCh = Number(tab.getAttribute('data-sp-ch') || 1);
      const unlocked = isChapterUnlocked(tabCh);
      tab.classList.toggle('active', tabCh === viewCh);
      tab.classList.toggle('locked', !unlocked);
      const titleEl = tab.querySelector('strong');
      if (titleEl) {
        const baseLbl = t(`sp_ch${tabCh}_tab`);
        titleEl.textContent = unlocked ? baseLbl : `🔒 ${baseLbl}`;
      }
    });

    // 2. Preview Strip for viewed chapter
    const previewStrip = document.getElementById('sp-preview-strip');
    const previewSvg = document.getElementById('sp-preview-svg');
    const previewTitle = document.getElementById('sp-preview-title');
    const previewSub = document.getElementById('sp-preview-sub');
    const highestInView = Math.max(1, getHighestStageInChapter(viewCh));
    const previewLv = viewCh === app.selectedChapter ? app.selectedStage : highestInView;
    const previewRank = Ranks ? Ranks.getRankTitle(previewLv, app.lang) : `Lv.${previewLv}`;

    if (previewStrip) previewStrip.className = `sp-preview-strip ch-${viewCh}`;
    if (previewSvg) previewSvg.innerHTML = Ranks ? Ranks.renderRankBadgeSvg(viewCh, previewLv) : '🎖️';
    if (previewTitle) {
      previewTitle.textContent = t('setup_camp_title_fmt', { ch: viewCh, lv: previewLv, rank: previewRank });
    }
    if (previewSub) {
      previewSub.textContent = t('sp_ch_progress_fmt', { ch: viewCh, hi: highestInView });
    }

    // 3. Render 5x6 Grid (Stages 1..30 at a single glance!)
    const grid = document.getElementById('sp-stage-grid');
    if (!grid) return;
    grid.className = `sp-stage-grid ch-${viewCh}`;
    grid.innerHTML = '';

    const maxLin = getMaxLinearStage();
    for (let lv = 1; lv <= 30; lv++) {
      const btn = document.createElement('button');
      btn.type = 'button';
      const unlocked = isStageUnlocked(viewCh, lv);
      const isSelected = viewCh === app.selectedChapter && lv === app.selectedStage;
      const isCleared = unlocked && (toLinearStage(viewCh, lv) < maxLin || app.campaign.ch3Cleared);
      const rankName = Ranks ? Ranks.getRankTitle(lv, app.lang) : `Lv.${lv}`;

      let cls = 'sp-stage-cell';
      if (!unlocked) cls += ' locked';
      if (isSelected) cls += ' selected';
      if (isCleared) cls += ' cleared';
      if (lv >= 15 && lv < 30) cls += ' elite';
      if (lv === 30) cls += ' boss';
      btn.className = cls;
      btn.disabled = !unlocked;

      const numPrefix = !unlocked ? '🔒' : lv === 30 ? '👑' : lv >= 15 ? '🔥' : '';
      btn.innerHTML = `
        <span class="sp-cell-num">${numPrefix ? `<i class="sp-cell-ico">${numPrefix}</i>` : ''}${lv}</span>
        <span class="sp-cell-rank">${escapeHtml(rankName)}</span>
      `;

      if (unlocked) {
        btn.addEventListener('click', () => {
          setSelectedCampaignStage(viewCh, lv);
          if (app.aiCount === 0) {
            app.aiCount = viewCh;
            syncCampaignUI();
          }
          playUiClick(620);
          closeStagePickerModal();
          showGlobalToast(t('sp_selected_toast', { ch: viewCh, lv, rank: rankName }), 2200);
        });
      }
      grid.appendChild(btn);
    }
  }

  function syncCampaignUI() {
    const ch = Engine.clamp(app.selectedChapter || 1, 1, 3);
    const st = Engine.clamp(app.selectedStage || 1, 1, 30);
    const rankName = Ranks ? Ranks.getRankTitle(st, app.lang) : `Lv.${st}`;
    const svgMarkup = Ranks ? Ranks.renderRankBadgeSvg(ch, st) : '🎖️';
    const isGrand = Boolean(app.campaign.ch3Cleared && ch === 3 && st === 30);
    const tierCls = `ch-${ch}${st >= 15 ? ' rank-elite' : ''}${st >= 30 ? ' rank-max' : ''}${isGrand ? ' grand-master' : ''}`;

    // 1. Home Menu Rank Badge Slot & Title
    const badgeSlot = document.getElementById('rank-badge-slot');
    const badgeSvg = document.getElementById('rank-badge-svg');
    const badgeLv = document.getElementById('rank-badge-lv');
    const rankTitlePill = document.getElementById('rank-title-pill');
    const menuCampPill = document.getElementById('menu-campaign-pill');

    if (badgeSlot) {
      badgeSlot.className = `rank-badge-slot ${tierCls}`;
      badgeSlot.title = t('rank_badge_tooltip', {
        ch,
        lv: st,
        rank: rankName,
        maxCh: app.campaign.maxChapter,
        maxLv: app.campaign.maxStage
      });
    }
    if (badgeSvg) badgeSvg.innerHTML = svgMarkup;
    if (badgeLv) badgeLv.textContent = `Lv.${st}`;
    if (rankTitlePill) {
      rankTitlePill.className = `rank-title-pill ch-${ch}`;
      rankTitlePill.textContent = `CH.${ch} · ${rankName}`;
    }
    if (menuCampPill) {
      menuCampPill.className = `menu-campaign-pill ch-${ch}`;
      menuCampPill.textContent = isGrand
        ? `👑 CH.3 · Lv.30`
        : `CH.${ch} · Lv.${st}`;
    }

    // 2. Stage Picker Trigger Buttons (Home Menu & Single Setup)
    const homeTrigBtn = document.getElementById('btn-open-stage-picker');
    const homeTrigVal = document.getElementById('stage-picker-trigger-val');
    const setupTrigBtn = document.getElementById('btn-setup-stage-picker');
    const setupTrigVal = document.getElementById('setup-stage-picker-val');
    const trigLabel = `CH.${ch} · Lv.${st} ▾`;

    if (homeTrigBtn) homeTrigBtn.className = `stage-picker-trigger ch-${ch}`;
    if (homeTrigVal) homeTrigVal.textContent = trigLabel;
    if (setupTrigBtn) setupTrigBtn.className = `stage-picker-trigger setup-sp-btn ch-${ch}`;
    if (setupTrigVal) setupTrigVal.textContent = trigLabel;

    const spModal = document.getElementById('stage-picker-modal');
    if (spModal && !spModal.classList.contains('hidden')) {
      renderStagePickerModal();
    }

    // 3. Single Setup Chapter Cards (Lock/Unlock states)
    const ch2Unlocked = isChapterUnlocked(2);
    const ch3Unlocked = isChapterUnlocked(3);

    document.querySelectorAll('#panel-ai-count .count-card').forEach((card) => {
      const cnt = Number(card.getAttribute('data-ai-count'));
      const cardCh = Number(card.getAttribute('data-chapter') || 0);
      const locked = (cardCh === 2 && !ch2Unlocked) || (cardCh === 3 && !ch3Unlocked);
      card.classList.toggle('locked-chapter', locked);
      card.classList.toggle('active', app.aiCount === cnt);
    });

    const ch2Sub = document.getElementById('ch2-sub-text');
    const ch3Sub = document.getElementById('ch3-sub-text');
    const ch2Badge = document.getElementById('ch2-badge-tag');
    const ch3Badge = document.getElementById('ch3-badge-tag');
    if (ch2Sub) {
      ch2Sub.textContent = ch2Unlocked
        ? t('ai_2_sub_unlocked', { lv: getHighestStageInChapter(2) })
        : t('ai_2_sub');
    }
    if (ch3Sub) {
      ch3Sub.textContent = ch3Unlocked
        ? t('ai_3_sub_unlocked', { lv: getHighestStageInChapter(3) })
        : t('ai_3_sub');
    }
    if (ch2Badge) {
      ch2Badge.textContent = ch2Unlocked ? t('ch2_badge') : `🔒 ${t('ch2_badge')}`;
    }
    if (ch3Badge) {
      ch3Badge.textContent = ch3Unlocked ? t('ch3_badge') : `🔒 ${t('ch3_badge')}`;
    }

    // 4. Single Setup Campaign Summary Bar
    const setupBar = document.getElementById('setup-campaign-bar');
    const setupSvg = document.getElementById('setup-rank-svg');
    const setupTitle = document.getElementById('setup-camp-title');
    const setupSub = document.getElementById('setup-camp-sub');
    const showSetupBar = app.singleSubMode === 'ai' && app.aiCount > 0;
    if (setupBar) {
      setupBar.classList.toggle('hidden', !showSetupBar);
      setupBar.className = `setup-campaign-bar ch-${ch}${showSetupBar ? '' : ' hidden'}`;
    }
    if (setupSvg) setupSvg.innerHTML = svgMarkup;
    if (setupTitle) {
      setupTitle.textContent = t('setup_camp_title_fmt', { ch, lv: st, rank: rankName });
    }
    if (setupSub) {
      const maxRank = Ranks ? Ranks.getRankTitle(app.campaign.maxStage, app.lang) : `Lv.${app.campaign.maxStage}`;
      setupSub.textContent = app.campaign.ch3Cleared
        ? t('setup_camp_sub_allclear')
        : t('setup_camp_sub_fmt', {
            maxCh: app.campaign.maxChapter,
            maxLv: app.campaign.maxStage,
            maxRank
          });
    }
  }

  // ==========================================
  // Local Storage Persistence & Abnormal Exit Loss Guard
  // ==========================================
  function loadSavedProfile() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) {
        if (I18n) {
          app.lang = I18n.detectDeviceLanguage();
          I18n.setLang(app.lang);
        }
        app.campaign = sanitizeCampaignState(null);
        app.selectedChapter = app.campaign.maxChapter;
        app.selectedStage = app.campaign.maxStage;
        app.aiCount = app.selectedChapter;
        app.aiLevel = app.selectedStage;
        return;
      }
      const parsed = JSON.parse(raw);
      if (parsed.lang && I18n && I18n.SUPPORTED.includes(parsed.lang)) {
        app.lang = parsed.lang;
        app.langChosenManually = true;
        I18n.setLang(parsed.lang);
      } else if (I18n) {
        app.lang = I18n.detectDeviceLanguage();
        I18n.setLang(app.lang);
      }
      if (parsed.nickname) app.nickname = String(parsed.nickname).slice(0, 10);
      if (parsed.myTankType && Engine.TANK_TYPES[parsed.myTankType]) {
        app.myTankType = parsed.myTankType;
      }
      if (parsed.stats) {
        app.stats = {
          wins: Math.max(0, Number(parsed.stats.wins) || 0),
          losses: Math.max(0, Number(parsed.stats.losses) || 0),
          draws: Math.max(0, Number(parsed.stats.draws) || 0)
        };
      }
      if (typeof parsed.soundEnabled === 'boolean') {
        app.soundEnabled = parsed.soundEnabled;
      }
      app.campaign = sanitizeCampaignState(parsed.campaign);
      // Always default to the player's highest reached chapter & stage!
      app.selectedChapter = app.campaign.maxChapter;
      app.selectedStage = app.campaign.maxStage;
      app.aiCount = app.selectedChapter;
      app.aiLevel = app.selectedStage;

      // If previous game was force-closed or abnormally terminated mid-match, add +1 loss unconditionally
      if (parsed.pendingAbnormalLoss === true) {
        app.stats.losses += 1;
        app.pendingAbnormalLoss = false;
        app.hadAbnormalLossOnBoot = true;
        saveProfile();
      }
    } catch (e) {}
  }

  function saveProfile() {
    try {
      const payload = {
        nickname: app.nickname,
        myTankType: app.myTankType,
        stats: app.stats,
        soundEnabled: app.soundEnabled,
        campaign: app.campaign,
        pendingAbnormalLoss: Boolean(app.pendingAbnormalLoss)
      };
      if (app.langChosenManually) {
        payload.lang = app.lang;
      }
      localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    } catch (e) {}
    renderHeaderStats();
  }

  function setActiveMatchLossGuard(active) {
    app.pendingAbnormalLoss = Boolean(active);
    app.matchLossRecorded = !active;
    saveProfile();
  }

  function penalizeMidGameExit() {
    if (
      app.renderMatch &&
      app.renderMatch.status === 'playing' &&
      !app.renderMatch.isPractice &&
      !app.matchLossRecorded
    ) {
      app.matchLossRecorded = true;
      app.pendingAbnormalLoss = false;
      app.stats.losses += 1;
      saveProfile();
      return true;
    }
    if (app.pendingAbnormalLoss) {
      app.pendingAbnormalLoss = false;
      saveProfile();
    }
    return false;
  }

  function renderHeaderStats() {
    const w = app.stats.wins;
    const l = app.stats.losses;
    const d = app.stats.draws;
    const total = w + l + d;
    const rate = total > 0 ? Math.round((w / total) * 100) : 0;

    const elW = document.getElementById('hdr-stat-w');
    const elL = document.getElementById('hdr-stat-l');
    const elR = document.getElementById('hdr-stat-r');
    if (elW) elW.textContent = String(w);
    if (elL) elL.textContent = String(l);
    if (elR) elR.textContent = `${rate}%`;

    const sIcon = app.soundEnabled ? '🔊' : '🔇';
    const b1 = document.getElementById('btn-sound-toggle');
    const b2 = document.getElementById('btn-battle-sound');
    if (b1) b1.textContent = sIcon;
    if (b2) b2.textContent = sIcon;
  }

  // ==========================================
  // Screen Navigation
  // ==========================================
  function showScreen(name) {
    if (name !== 'game') {
      stopShellFlightSound();
    }
    app.screen = name;
    const screens = ['menu', 'single-setup', 'lobby', 'room', 'guide', 'game'];
    for (const s of screens) {
      const el = document.getElementById(`screen-${s}`);
      if (el) el.classList.toggle('hidden', s !== name);
    }
    const hdr = document.getElementById('global-header');
    if (hdr) hdr.classList.toggle('hidden', name === 'game');

    // AdMob Banner visibility: show on Menu / Setup / Lobby / Room / Guide, hide during active battle
    const showBanner = name !== 'game';
    if (window.TankClashAndroid && typeof window.TankClashAndroid.setBannerVisible === 'function') {
      try {
        window.TankClashAndroid.setBannerVisible(showBanner);
      } catch (e) {}
    }
    const webBanner = document.getElementById('web-ad-banner');
    if (webBanner) {
      webBanner.classList.toggle('hidden', isNativeAndroidApp() || !showBanner);
    }

    syncRewardSupplyUI();
    if (name === 'menu' || name === 'single-setup') {
      syncCampaignUI();
    }

    if (name === 'game') {
      requestAnimationFrame(() => {
        resizeBattleCanvas();
      });
    }
  }

  // ==========================================
  // Google AdMob Bridge (Banner + Interstitial + Rewarded Ads)
  // ==========================================
  let pendingInterstitialCb = null;
  let pendingRewardedCb = null;
  let testAdTimerInterval = null;

  window.onNativeAdClosed = function (callbackId, adType, shown) {
    if (pendingInterstitialCb) {
      const fn = pendingInterstitialCb;
      pendingInterstitialCb = null;
      fn(Boolean(shown));
    }
  };

  window.onNativeRewardEarned = function (rewardType, earned) {
    if (pendingRewardedCb) {
      const fn = pendingRewardedCb;
      pendingRewardedCb = null;
      fn(Boolean(earned));
    }
  };

  function showWebTestAdModal(kind, durationSec, onComplete) {
    const modal = document.getElementById('test-ad-modal');
    const badge = document.getElementById('test-ad-badge');
    const timerEl = document.getElementById('test-ad-timer');
    const titleEl = document.getElementById('test-ad-title');
    const kindEl = document.getElementById('test-ad-kind-label');
    const unitEl = document.getElementById('test-ad-unit-id');
    const closeBtn = document.getElementById('btn-test-ad-close');

    if (!modal || !closeBtn) {
      if (onComplete) onComplete();
      return;
    }

    if (testAdTimerInterval) {
      clearInterval(testAdTimerInterval);
      testAdTimerInterval = null;
    }

    const isRewarded = kind === 'rewarded';
    if (badge) badge.textContent = isRewarded ? t('ad_badge_rewarded') : t('ad_badge_interstitial');
    if (titleEl) {
      titleEl.textContent = isRewarded ? t('ad_title_rewarded') : t('ad_title_interstitial');
    }
    if (kindEl) {
      kindEl.textContent = isRewarded ? t('ad_kind_rewarded') : t('ad_kind_interstitial');
    }
    if (unitEl) {
      unitEl.textContent = isRewarded
        ? 'ca-app-pub-6785485516818041/3652961979'
        : 'ca-app-pub-6785485516818041/6578508218';
    }

    let left = durationSec;
    closeBtn.disabled = true;
    closeBtn.textContent = t('ad_watching', { s: left });
    if (timerEl) timerEl.textContent = t('ad_left', { s: left });
    modal.classList.remove('hidden');

    testAdTimerInterval = setInterval(() => {
      left -= 1;
      if (left > 0) {
        closeBtn.textContent = t('ad_watching', { s: left });
        if (timerEl) timerEl.textContent = t('ad_left', { s: left });
      } else {
        clearInterval(testAdTimerInterval);
        testAdTimerInterval = null;
        closeBtn.disabled = false;
        closeBtn.textContent = isRewarded ? t('ad_close_rewarded') : t('ad_close_interstitial');
        if (timerEl) timerEl.textContent = t('ad_done');
      }
    }, 1000);

    closeBtn.onclick = () => {
      if (closeBtn.disabled) return;
      modal.classList.add('hidden');
      playUiClick(640);
      if (onComplete) onComplete();
    };
  }

  function requestInterstitialAd(onDone) {
    if (window.TankClashAndroid && typeof window.TankClashAndroid.showInterstitialAd === 'function') {
      pendingInterstitialCb = () => {
        if (onDone) onDone();
      };
      try {
        window.TankClashAndroid.showInterstitialAd('inter_' + Date.now());
        return;
      } catch (e) {
        pendingInterstitialCb = null;
      }
    }
    showWebTestAdModal('interstitial', 2, () => {
      if (onDone) onDone();
    });
  }

  function requestRewardedAd(rewardType, onRewardEarned) {
    if (window.TankClashAndroid && typeof window.TankClashAndroid.showRewardedAd === 'function') {
      pendingRewardedCb = (earned) => {
        if (earned && onRewardEarned) onRewardEarned();
      };
      try {
        window.TankClashAndroid.showRewardedAd(rewardType || 'supply');
        return;
      } catch (e) {
        pendingRewardedCb = null;
      }
    }
    showWebTestAdModal('rewarded', 3, () => {
      if (onRewardEarned) onRewardEarned();
    });
  }

  function syncRewardSupplyUI() {
    const armed = Boolean(app.bonusSupplyArmed);
    const btnSingle = document.getElementById('btn-reward-supply-single');
    const txtSingle = document.getElementById('reward-supply-status-single');
    const btnRoom = document.getElementById('btn-reward-supply-room');
    const txtRoom = document.getElementById('reward-supply-status-room');
    const btnModal = document.getElementById('btn-modal-reward-retry');

    if (btnSingle) {
      btnSingle.classList.toggle('supplied', armed);
      btnSingle.textContent = armed ? t('supply_btn_armed') : t('supply_btn_idle');
    }
    if (txtSingle) {
      txtSingle.textContent = armed ? t('supply_single_armed') : t('supply_single_idle');
    }
    if (btnRoom) {
      btnRoom.classList.toggle('supplied', armed);
      btnRoom.textContent = armed ? t('supply_room_btn_armed') : t('supply_room_btn_idle');
    }
    if (txtRoom) {
      txtRoom.textContent = armed ? t('supply_room_armed') : t('supply_room_idle');
    }
    if (btnModal) {
      btnModal.classList.toggle('supplied', armed);
      btnModal.textContent = armed ? t('modal_reward_armed') : t('modal_reward_idle');
    }
  }

  function showToast(text, durationMs = 2400) {
    const el = document.getElementById('battle-toast');
    if (!el) return;
    if (toastTimeoutId) clearTimeout(toastTimeoutId);
    el.textContent = text;
    el.classList.remove('hidden');
    toastTimeoutId = setTimeout(() => {
      el.classList.add('hidden');
    }, durationMs);
  }

  function showGlobalToast(text, durationMs = 3400) {
    const el = document.getElementById('global-toast');
    if (!el) return;
    if (globalToastTimeoutId) clearTimeout(globalToastTimeoutId);
    el.textContent = text;
    el.classList.remove('hidden');
    globalToastTimeoutId = setTimeout(() => {
      el.classList.add('hidden');
    }, durationMs);
  }

  function validateNickname() {
    const input = document.getElementById('input-nickname');
    const val = (input ? input.value : app.nickname).trim();
    const pill = document.getElementById('name-input-pill');
    const warn = document.getElementById('id-warning-msg');

    if (!val) {
      if (pill) {
        pill.classList.remove('input-error');
        void pill.offsetWidth;
        pill.classList.add('input-error');
      }
      if (warn) warn.classList.remove('hidden');
      if (input) input.focus();
      return false;
    }

    app.nickname = val.slice(0, 10);
    if (pill) pill.classList.remove('input-error');
    if (warn) warn.classList.add('hidden');
    saveProfile();
    return true;
  }

  // ==========================================
  // Canvas & Camera Sizing (Fixed Height + Horizontal Scroll!)
  // ==========================================
  const gameCanvas = document.getElementById('game-canvas');
  const ctx = gameCanvas.getContext('2d');
  const minimapCanvas = document.getElementById('minimap-canvas');
  const miniCtx = minimapCanvas.getContext('2d');

  let viewCssW = 800;
  let viewCssH = 500;
  let viewDpr = 1;

  function resizeBattleCanvas() {
    const stage = document.getElementById('battle-stage');
    if (!stage) return;
    const rect = stage.getBoundingClientRect();
    if (rect.width < 10 || rect.height < 10) return;

    viewCssW = rect.width;
    viewCssH = rect.height;
    viewDpr = Math.min(window.devicePixelRatio || 1, 2);

    gameCanvas.width = Math.round(viewCssW * viewDpr);
    gameCanvas.height = Math.round(viewCssH * viewDpr);

    // Minimap HiDPI
    const mRect = minimapCanvas.getBoundingClientRect();
    if (mRect.width > 10 && mRect.height > 10) {
      minimapCanvas.width = Math.round(mRect.width * viewDpr);
      minimapCanvas.height = Math.round(mRect.height * viewDpr);
    }

    clampCamera();
  }

  window.addEventListener('resize', resizeBattleCanvas);

  // Height is strictly fixed to WORLD_HEIGHT (900).
  // Scale = viewCssH / 900. Horizontal visible world width = viewCssW / scale.
  function getWorldScale() {
    return viewCssH / Engine.WORLD_HEIGHT;
  }

  // Detect smartphone screens so tanks & nicknames are boosted ONLY on smartphones (PC unchanged!)
  function isSmartphoneScreen() {
    const w = window.innerWidth || viewCssW;
    const h = window.innerHeight || viewCssH;
    const shortSide = Math.min(w, h);
    const coarse = Boolean(window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
    return shortSide <= 680 || (coarse && shortSide <= 920);
  }

  function getMobileTankBoost() {
    if (!isSmartphoneScreen()) return 1.0; // PC keeps exact original 1.0 ratio
    const ws = Math.max(0.24, getWorldScale());
    // Balanced smartphone boost (~1.48x in portrait, up to ~1.82x in compact landscape) so tanks look crisp without distortion
    return Engine.clamp(0.74 / ws, 1.48, 1.82);
  }

  function getVisibleWorldWidth() {
    return viewCssW / getWorldScale();
  }

  function getMaxCameraX() {
    return Math.max(0, Engine.WORLD_WIDTH - getVisibleWorldWidth());
  }

  function clampCamera() {
    const maxCam = getMaxCameraX();
    app.camera.x = Engine.clamp(app.camera.x, 0, maxCam);
    app.camera.targetX = Engine.clamp(app.camera.targetX, 0, maxCam);
  }

  function centerCameraOnWorldX(worldX, immediate = false) {
    const visW = getVisibleWorldWidth();
    const maxCam = getMaxCameraX();
    const goal = Engine.clamp(worldX - visW * 0.5, 0, maxCam);
    app.camera.targetX = goal;
    if (immediate) app.camera.x = goal;
  }

  function focusActiveTank(immediate = false) {
    if (!app.renderMatch) return;
    const active = app.renderMatch.players[app.renderMatch.turnIndex];
    if (!active) return;
    app.camera.mode = 'followTank';
    centerCameraOnWorldX(active.x, immediate);
    updateFloatingRecenterBtn();
  }

  function updateFloatingRecenterBtn() {
    const btn = document.getElementById('btn-floating-recenter');
    if (!btn) return;
    const show = app.screen === 'game' && app.camera.mode === 'manual' && !app.isAnimatingTurn;
    btn.classList.toggle('hidden', !show);
  }

  // ==========================================
  // Turn Control Helpers
  // ==========================================
  function getActivePlayer() {
    if (!app.renderMatch) return null;
    return app.renderMatch.players[app.renderMatch.turnIndex] || null;
  }

  function isMyControllableTurn() {
    if (app.screen !== 'game' || !app.renderMatch || app.renderMatch.status !== 'playing') return false;
    if (app.isAnimatingTurn) return false;
    const active = getActivePlayer();
    if (!active || !active.alive) return false;

    if (app.mode === 'single') {
      return !active.isAi;
    }
    return active.id === app.myClientId;
  }

  function initWindParticles() {
    app.windFlakes = [];
    for (let i = 0; i < 42; i++) {
      app.windFlakes.push({
        x: Math.random() * Engine.WORLD_WIDTH,
        y: 40 + Math.random() * (Engine.WATER_LEVEL - 120),
        r: 1.4 + Math.random() * 2.2,
        vy: 14 + Math.random() * 22,
        alpha: 0.2 + Math.random() * 0.45
      });
    }
  }

  function hydrateRenderMatchFromExport(exported) {
    app.renderMatch = {
      seed: exported.seed,
      mapType: exported.mapType,
      aiLevel: exported.aiLevel || app.aiLevel || 1,
      aiCoopTeam: Boolean(exported.aiCoopTeam),
      chapter: exported.chapter || app.selectedChapter || 1,
      terrain: new Float32Array(exported.terrain),
      wind: exported.wind,
      windRoundsLeft:
        typeof exported.windRoundsLeft === 'number'
          ? exported.windRoundsLeft
          : Engine.WIND_CHANGE_ROUNDS || 3,
      windChanged: Boolean(exported.windChanged),
      roundNumber: exported.roundNumber || 1,
      turnIndex: exported.turnIndex,
      turnNumber: exported.turnNumber,
      isPractice: Boolean(exported.isPractice),
      practiceScore: exported.practiceScore || 0,
      practiceTargets: exported.practiceTargets ? JSON.parse(JSON.stringify(exported.practiceTargets)) : [],
      status: exported.status,
      winnerId: exported.winnerId,
      players: JSON.parse(JSON.stringify(exported.players))
    };
    app.isAnimatingTurn = false;
    app.activeShell = null;
    app.explosions = [];
    app.particles = [];
    app.floatingTexts = [];
    app.scorchMarks = [];
    initWindParticles();
  }

  // ==========================================
  // Single Player Match Launch (1~4P AI / Local / Practice)
  // ==========================================
  function startSingleGame() {
    clearAiTimer();
    clearTurnCountdown();
    closeCelebrationModal();
    document.getElementById('gameover-modal').classList.add('hidden');

    app.mode = 'single';
    const maxLv = Engine.MAX_AI_LEVEL || 30;
    const isAiCampaign = app.singleSubMode === 'ai' && app.aiCount > 0;
    if (isAiCampaign) {
      const curCh = Engine.clamp(Math.round(Number(app.selectedChapter) || app.aiCount || 1), 1, 3);
      app.selectedChapter = isChapterUnlocked(curCh) ? curCh : 1;
      app.aiCount = app.selectedChapter;
      const maxForCh = Math.max(1, getHighestStageInChapter(app.selectedChapter));
      app.selectedStage = Engine.clamp(Math.round(Number(app.selectedStage) || maxForCh), 1, maxForCh);
      app.aiLevel = app.selectedStage;
    } else {
      app.aiLevel = Engine.clamp(Math.round(Number(app.aiLevel) || 1), 1, maxLv);
    }

    const aiSpec = Engine.getAiLevelSpec ? Engine.getAiLevelSpec(app.aiLevel) : { level: app.aiLevel, tierName: 'AI' };
    const playerConfigs = [];

    const useBonusSupply = Boolean(app.bonusSupplyArmed);
    app.bonusSupplyArmed = false;
    syncRewardSupplyUI();

    if (app.singleSubMode === 'ai') {
      // Player 1 = Human
      playerConfigs.push({
        id: app.myClientId,
        nickname: app.nickname || t('default_nick'),
        isAi: false,
        tankType: app.myTankType,
        bonusSupply: useBonusSupply
      });

      const aiTankPool = ['cannon', 'duke', 'multi', 'laser'];
      const aiBaseNames = [t('ai_name_1'), t('ai_name_2'), t('ai_name_3')];
      for (let i = 0; i < app.aiCount; i++) {
        const baseName = aiBaseNames[i] || `AI-${i + 1}`;
        playerConfigs.push({
          id: `ai_${i + 1}`,
          nickname: `Lv.${app.aiLevel} ${baseName}`,
          isAi: true,
          tankType: aiTankPool[(i + 1 + app.aiLevel) % aiTankPool.length]
        });
      }
    } else {
      // Local Pass-and-Play (2~4 human players taking turns on one device)
      const localTankPool = [app.myTankType, 'duke', 'multi', 'laser'];
      for (let i = 0; i < app.localCount; i++) {
        playerConfigs.push({
          id: i === 0 ? app.myClientId : `local_${i + 1}`,
          nickname: i === 0 ? app.nickname || '1P' : t('local_player_fmt', { n: i + 1 }),
          isAi: false,
          tankType: localTankPool[i % localTankPool.length]
        });
      }
    }

    app.localEngineMatch = Engine.createMatch({
      mapType: app.selectedMapType,
      aiLevel: app.aiLevel,
      chapter: isAiCampaign ? app.selectedChapter : 1,
      aiCoopTeam: isAiCampaign,
      players: playerConfigs
    });

    hydrateRenderMatchFromExport(Engine.exportMatchState(app.localEngineMatch));
    if (!app.renderMatch.isPractice) {
      setActiveMatchLossGuard(true);
    } else {
      setActiveMatchLossGuard(false);
    }
    showScreen('game');
    resizeBattleCanvas();
    focusActiveTank(true);
    syncAllBattleHud();

    const totalP = playerConfigs.length;
    const themeName = I18n
      ? I18n.mapName(app.renderMatch.mapType)
      : (Engine.MAP_THEMES[app.renderMatch.mapType] || {}).name || 'Random';
    const localizedTier = I18n ? I18n.tierName(aiSpec.tierName) : aiSpec.tierName;
    const supplyTag = useBonusSupply ? t('toast_supply_tag') : '';
    if (app.renderMatch.isPractice) {
      showToast(t('toast_practice_start', { theme: themeName }), 3200);
    } else if (app.singleSubMode === 'ai') {
      showToast(
        t('toast_ai_start_ch', {
          ch: app.selectedChapter,
          lv: app.aiLevel,
          maxLv,
          tier: localizedTier,
          supply: supplyTag,
          aiN: app.aiCount,
          theme: themeName
        }),
        3000
      );
    } else {
      showToast(t('toast_local_start', { n: totalP, theme: themeName }), 2600);
    }

    beginTurnPhase();
  }

  function clearAiTimer() {
    if (aiActionTimerId) {
      clearTimeout(aiActionTimerId);
      aiActionTimerId = null;
    }
  }

  function clearTurnCountdown() {
    app.turnCountdownActive = false;
    if (turnTimerInterval) {
      clearInterval(turnTimerInterval);
      turnTimerInterval = null;
    }
  }

  function beginTurnPhase() {
    clearTurnCountdown();
    clearAiTimer();
    if (!app.renderMatch || app.renderMatch.status !== 'playing') return;

    const active = getActivePlayer();
    if (!active) return;

    focusActiveTank(false);
    syncAllBattleHud();

    // Start 30s turn timer (skip countdown in 1P practice mode)
    const cdWrap = document.getElementById('turn-countdown-wrap');
    if (app.renderMatch.isPractice) {
      if (cdWrap) cdWrap.classList.add('hidden');
      return;
    }

    if (cdWrap) cdWrap.classList.remove('hidden');
    turnSecondsLeft = TURN_LIMIT_SEC;
    app.turnCountdownActive = true;
    app.turnDeadlineMs = performance.now() + TURN_LIMIT_SEC * 1000;
    app.lastTickSecondBeep = -1;
    updateTurnCountdownVisual(TURN_LIMIT_SEC);

    // If Single Player & Active Player is AI -> run AI Zeroing-In sequence!
    if (app.mode === 'single' && active.isAi) {
      scheduleSingleAiTurn();
    } else if (app.mode === 'single' && app.singleSubMode === 'local') {
      showToast(t('toast_local_turn', { badge: active.badge, nick: active.nickname }), 1800);
    }
  }

  function updateTurnCountdownVisual(remSecFloat) {
    const remClamped = Math.max(0, Math.min(TURN_LIMIT_SEC, remSecFloat));
    const secCeil = Math.ceil(remClamped);
    turnSecondsLeft = secCeil;

    const wrap = document.getElementById('turn-countdown-wrap');
    const fill = document.getElementById('turn-cd-fill');
    const spark = document.getElementById('turn-cd-spark');
    const timeEl = document.getElementById('turn-cd-time');
    const labelEl = document.getElementById('turn-cd-label');

    const pct = (remClamped / TURN_LIMIT_SEC) * 100;
    if (fill) fill.style.width = `${pct.toFixed(2)}%`;
    if (spark) spark.style.left = `${pct.toFixed(2)}%`;
    if (timeEl) timeEl.textContent = `${remClamped.toFixed(1)}s`;

    if (wrap) {
      wrap.classList.toggle('warn', remClamped <= 10 && remClamped > 5);
      wrap.classList.toggle('urgent', remClamped <= 5);
    }
    if (labelEl) {
      const myTurn = isMyControllableTurn();
      if (myTurn) {
        labelEl.textContent = remClamped <= 5 ? t('turn_cd_urgent') : t('turn_cd_label');
      } else {
        labelEl.textContent = t('turn_cd_enemy');
      }
    }
  }

  function renderTimerBadge() {
    updateTurnCountdownVisual(turnSecondsLeft);
  }

  // Animate AI moving, calculating zeroing adjustment, aiming barrel, and firing!
  function scheduleSingleAiTurn() {
    if (!app.localEngineMatch || !app.renderMatch) return;
    const aiIdx = app.localEngineMatch.turnIndex;
    const aiPlan = Engine.computeAiTurn(app.localEngineMatch, aiIdx);
    if (!aiPlan) return;

    const renderAi = app.renderMatch.players[aiIdx];
    if (aiPlan.aiNote) {
      const noteText = I18n ? I18n.formatAiNote(aiPlan.aiNote) : aiPlan.aiNote;
      showToast(`🤖 ${renderAi.nickname}: ${noteText}`, 2700);
    }

    let stepDelay = 550;

    // 1. Replay AI movement steps smoothly on client
    if (aiPlan.moves && aiPlan.moves.length > 0) {
      aiPlan.moves.forEach((mv, idx) => {
        setTimeout(() => {
          if (app.screen !== 'game' || !app.renderMatch) return;
          renderAi.x = mv.x;
          renderAi.y = mv.y;
          renderAi.facing = mv.facing;
          renderAi.fuel = mv.fuel;
          centerCameraOnWorldX(renderAi.x, false);
          syncControlDeckUI();
        }, 300 + idx * 55);
      });
      stepDelay += aiPlan.moves.length * 55 + 220;
    }

    // 2. Smoothly rotate AI turret to chosen angle
    aiActionTimerId = setTimeout(() => {
      if (app.screen !== 'game' || !app.renderMatch || !app.localEngineMatch) return;
      renderAi.facing = aiPlan.facing;
      renderAi.angle = aiPlan.angle;
      renderAi.power = aiPlan.power;
      renderAi.selectedWeapon = aiPlan.weapon;
      syncControlDeckUI();

      // 3. Fire after brief aim lock pause
      aiActionTimerId = setTimeout(() => {
        if (app.screen !== 'game' || !app.localEngineMatch) return;
        const result = Engine.executeTurnAction(app.localEngineMatch, aiPlan);
        if (result) {
          if (aiPlan.aiScatterStepIndex) {
            result.aiScatterStepIndex = aiPlan.aiScatterStepIndex;
          }
          playTurnResultAnimation(result, () => {
            if (app.localEngineMatch.status === 'finished') {
              handleSingleMatchFinished();
            } else {
              beginTurnPhase();
            }
          });
        }
      }, 520);
    }, stepDelay);
  }

  // ==========================================
  // Player Controls: Move, Angle, Weapon, Power, Fire
  // ==========================================
  function performTankMove(dir) {
    if (!isMyControllableTurn()) return;
    const active = getActivePlayer();
    if (!active) return;

    app.camera.mode = 'followTank';
    updateFloatingRecenterBtn();

    if (app.mode === 'single') {
      const moved = Engine.moveTank(app.localEngineMatch, app.localEngineMatch.turnIndex, dir, 4.0);
      const src = app.localEngineMatch.players[app.localEngineMatch.turnIndex];
      active.x = src.x;
      active.y = src.y;
      active.facing = src.facing;
      active.fuel = src.fuel;
      active.alive = src.alive;
      centerCameraOnWorldX(active.x, false);
      syncAllBattleHud();

      if (!src.alive) {
        // Sank into water while moving!
        Engine.executeTurnAction(app.localEngineMatch, {
          facing: src.facing,
          angle: src.angle,
          power: 10,
          weapon: 'normal'
        });
        // Check alive players
        const alive = app.localEngineMatch.players.filter((p) => p.alive);
        if (!app.localEngineMatch.isPractice && alive.length <= 1) {
          app.localEngineMatch.status = 'finished';
          app.localEngineMatch.winnerId = alive.length === 1 ? alive[0].id : null;
          handleSingleMatchFinished();
        } else {
          hydrateRenderMatchFromExport(Engine.exportMatchState(app.localEngineMatch));
          beginTurnPhase();
        }
      } else if (moved) {
        playUiClick(240);
      }
    } else {
      // Multiplayer: optimistic smooth local step + send move_tank to server
      Engine.moveTank(app.renderMatch, app.renderMatch.turnIndex, dir, 4.0);
      centerCameraOnWorldX(active.x, false);
      syncAllBattleHud();
      netSend({ type: 'move_tank', dir, dist: 4.0 });
    }
  }

  function adjustCannonAngle(delta) {
    if (!isMyControllableTurn()) return;
    const active = getActivePlayer();
    if (!active) return;
    const spec = Engine.TANK_TYPES[active.tankType] || Engine.TANK_TYPES.cannon;
    const nextAng = Engine.clamp(active.angle + delta, spec.minAngle, spec.maxAngle);
    if (nextAng === active.angle) return;

    active.angle = nextAng;
    if (app.mode === 'single' && app.localEngineMatch) {
      app.localEngineMatch.players[app.localEngineMatch.turnIndex].angle = nextAng;
    } else {
      throttledAimSync();
    }
    app.camera.mode = 'followTank';
    centerCameraOnWorldX(active.x, false);
    updateFloatingRecenterBtn();
    syncControlDeckUI();
    playUiClick(430 + nextAng * 3);
  }

  function adjustPower(delta) {
    if (!isMyControllableTurn()) return;
    const active = getActivePlayer();
    if (!active) return;
    active.power = Engine.clamp(Math.round(active.power + delta), 10, 100);
    if (app.mode === 'single' && app.localEngineMatch) {
      app.localEngineMatch.players[app.localEngineMatch.turnIndex].power = active.power;
    }
    syncControlDeckUI();
  }

  function setPowerDirect(val) {
    if (!isMyControllableTurn()) return;
    const active = getActivePlayer();
    if (!active) return;
    active.power = Engine.clamp(Math.round(val), 10, 100);
    if (app.mode === 'single' && app.localEngineMatch) {
      app.localEngineMatch.players[app.localEngineMatch.turnIndex].power = active.power;
    }
    syncControlDeckUI();
  }

  function selectWeapon(wpnId) {
    if (!isMyControllableTurn()) return;
    const active = getActivePlayer();
    if (!active || !Engine.WEAPONS[wpnId]) return;
    if (wpnId !== 'normal' && (!active.ammo || active.ammo[wpnId] <= 0)) {
      showToast(t('toast_empty_ammo'), 1500);
      return;
    }
    active.selectedWeapon = wpnId;
    if (app.mode === 'single' && app.localEngineMatch) {
      app.localEngineMatch.players[app.localEngineMatch.turnIndex].selectedWeapon = wpnId;
    } else {
      throttledAimSync(true);
    }
    playUiClick(620);
    syncControlDeckUI();
  }

  function throttledAimSync(force = false) {
    if (app.mode !== 'multi') return;
    const active = getActivePlayer();
    if (!active) return;
    const now = performance.now();
    if (!force && now - lastAimSyncAt < 90) return;
    lastAimSyncAt = now;
    netSend({
      type: 'aim_sync',
      facing: active.facing,
      angle: active.angle,
      weapon: active.selectedWeapon
    });
  }

  function triggerPlayerFire(isAutoTimeout = false) {
    if (!isMyControllableTurn()) return;
    const active = getActivePlayer();
    if (!active) return;

    app.spaceCharging = false;
    clearTurnCountdown();

    let fireAngle = active.angle;
    let firePower = active.power;
    let fireWeapon = active.selectedWeapon || 'normal';

    if (isAutoTimeout) {
      const spec = Engine.TANK_TYPES[active.tankType] || Engine.TANK_TYPES.cannon;
      fireAngle = Engine.clamp(
        Math.round(active.angle + (Math.random() * 18 - 9)),
        spec.minAngle,
        spec.maxAngle
      );
      firePower = Engine.clamp(Math.round(32 + Math.random() * 54), 15, 95);
      fireWeapon = 'normal';
      active.angle = fireAngle;
      active.power = firePower;
      active.selectedWeapon = 'normal';
      syncControlDeckUI();
    }

    const payload = {
      facing: active.facing,
      angle: fireAngle,
      power: firePower,
      weapon: fireWeapon
    };

    if (app.mode === 'single') {
      const result = Engine.executeTurnAction(app.localEngineMatch, payload);
      if (!result) return;
      playTurnResultAnimation(result, () => {
        if (app.localEngineMatch.status === 'finished') {
          handleSingleMatchFinished();
        } else {
          beginTurnPhase();
        }
      });
    } else {
      app.isAnimatingTurn = true;
      syncControlDeckUI();
      netSend({
        type: 'fire_turn',
        ...payload
      });
    }
  }

  // ==========================================
  // Turn Shot & Crater Playback Sequencer
  // ==========================================
  function spawnExplosionVisual(x, y, radius, weaponId = 'normal') {
    const isTeleport = weaponId === 'teleport' || weaponId === true;
    if (isTeleport) {
      playHealOrTeleportSound(true);
      app.explosions.push({ x, y, maxR: 54, age: 0, dur: 0.52, kind: 'teleport', color: '#22d3ee' });
      for (let i = 0; i < 28; i++) {
        const ang = (Math.PI * 2 * i) / 28;
        const spd = 65 + Math.random() * 150;
        app.particles.push({
          x,
          y,
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd,
          r: 2.5 + Math.random() * 2.8,
          color: i % 3 === 0 ? '#c084fc' : i % 2 === 0 ? '#22d3ee' : '#ecfeff',
          life: 0.58,
          maxLife: 0.58,
          gravity: 0
        });
      }
      return;
    }

    const isPower = weaponId === 'power';
    const isDouble = weaponId === 'double';
    playExplosionSound(radius, weaponId);
    app.camera.shake = Math.min(isPower ? 24 : 18, (isPower ? 10 : 6) + radius * 0.16);
    app.explosions.push({
      x,
      y,
      maxR: radius * (isPower ? 1.55 : 1.35),
      age: 0,
      dur: isPower ? 0.68 : 0.52,
      kind: isPower ? 'power' : isDouble ? 'double' : 'normal',
      color: isPower ? '#ef4444' : '#f97316'
    });
    app.scorchMarks.push({ x, y, r: radius * 1.08 });
    if (app.scorchMarks.length > 40) app.scorchMarks.shift();

    const count = Math.min(isPower ? 64 : 48, 18 + Math.round(radius * (isPower ? 0.62 : 0.45)));
    for (let i = 0; i < count; i++) {
      const ang = -Math.PI + Math.random() * Math.PI * 2;
      const spd = 70 + Math.random() * (180 + radius * (isPower ? 2.8 : 2.2));
      const fire = i % 3 !== 0;
      let pCol = '#78350f';
      if (fire) {
        if (isPower) {
          pCol = i % 2 === 0 ? '#fde047' : '#ef4444';
        } else if (isDouble) {
          pCol = i % 2 === 0 ? '#38bdf8' : '#fb923c';
        } else {
          pCol = Math.random() > 0.45 ? '#fbbf24' : '#ef4444';
        }
      }
      app.particles.push({
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 65,
        r: fire ? 2.5 + Math.random() * (isPower ? 4.4 : 3.5) : 3 + Math.random() * 3,
        color: pCol,
        life: 0.55 + Math.random() * 0.45,
        maxLife: 0.95,
        gravity: 340
      });
    }
  }

  function playTurnResultAnimation(result, onComplete) {
    if (!app.renderMatch) {
      if (onComplete) onComplete();
      return;
    }

    app.isAnimatingTurn = true;
    app.currentTurnAnimResult = result;
    app.currentTurnAnimCallback = onComplete || null;
    syncControlDeckUI();

    const shooter = app.renderMatch.players.find((p) => p.id === result.shooterId);
    if (shooter) {
      if (result.facing) shooter.facing = result.facing;
      if (result.angle) shooter.angle = result.angle;
      if (result.power) shooter.power = result.power;
    }

    if (result.aiNote) {
      const noteTxt = I18n ? I18n.formatAiNote(result.aiNote) : result.aiNote;
      if (shooter && shooter.isAi) {
        showToast(`🤖 ${shooter.nickname}: ${noteTxt}`, 2400);
      } else if (result.aiNote.includes('30초')) {
        showToast(noteTxt, 2400);
      }
    }

    // Case A: Heal Kit
    if (result.kind === 'heal') {
      playHealOrTeleportSound(false);
      if (shooter) {
        shooter.hp = Math.min(shooter.maxHp || 100, shooter.hp + (result.healed || 0));
        syncPlayersStripUI();
        centerCameraOnWorldX(shooter.x, false);
        app.floatingTexts.push({
          x: shooter.x,
          y: shooter.y - 42,
          text: t('flt_heal', { n: result.healed || 0 }),
          color: '#4ade80',
          age: 0,
          dur: 1.3
        });
      }
      setTimeout(() => {
        applyPostTurnSnapshot(result);
        const cb = app.currentTurnAnimCallback;
        app.currentTurnAnimCallback = null;
        if (cb) cb();
      }, 950);
      return;
    }

    // Case B: Projectile Sequence (1 or 2 shells)
    const projectiles = result.projectiles || [];
    if (projectiles.length === 0) {
      applyPostTurnSnapshot(result);
      const cb = app.currentTurnAnimCallback;
      app.currentTurnAnimCallback = null;
      if (cb) cb();
      return;
    }

    let projIdx = 0;

    function runNextProjectile() {
      const curResult = app.currentTurnAnimResult || result;
      const curProjectiles = curResult.projectiles || [];
      if (!app.renderMatch || projIdx >= curProjectiles.length) {
        setTimeout(() => {
          applyPostTurnSnapshot(app.currentTurnAnimResult || result);
          const cb = app.currentTurnAnimCallback;
          app.currentTurnAnimCallback = null;
          if (cb) cb();
        }, 680);
        return;
      }

      const currentShotIndex = projIdx;
      const proj = curProjectiles[projIdx++];
      const pts = proj.points || [];
      if (pts.length === 0) {
        runNextProjectile();
        return;
      }

      const wpnId = curResult.weaponId || 'normal';
      playCannonFireSound(wpnId);
      startShellFlightSound(wpnId, pts.length);
      app.camera.mode = 'followShell';
      updateFloatingRecenterBtn();

      // Weapon-specific Muzzle Flash Particles
      const startPt = pts[0];
      const muzzleColor =
        wpnId === 'teleport'
          ? '#67e8f9'
          : wpnId === 'power'
          ? '#fde047'
          : wpnId === 'double'
          ? '#fb923c'
          : '#e2e8f0';
      for (let i = 0; i < 12; i++) {
        app.particles.push({
          x: startPt.x,
          y: startPt.y,
          vx: (Math.random() * 2 - 1) * 85,
          vy: (Math.random() * 2 - 1) * 85,
          r: 2.8 + Math.random() * 3.2,
          color: i % 2 === 0 ? muzzleColor : '#ffffff',
          life: 0.36,
          maxLife: 0.36,
          gravity: -20
        });
      }

      const initAng =
        pts.length > 1 ? Math.atan2(pts[1].y - pts[0].y, pts[1].x - pts[0].x) : 0;

      const isMyShot =
        app.mode === 'single'
          ? !(shooter && shooter.isAi)
          : Boolean(shooter && shooter.id === app.myClientId);
      const maxScatterUses = Engine.MAX_SCATTER_USES || 5;
      const shooterScatterLeft =
        shooter && typeof shooter.scatterUsesLeft === 'number'
          ? shooter.scatterUsesLeft
          : maxScatterUses;
      const canScatterThisShell =
        isMyShot &&
        shooterScatterLeft > 0 &&
        !proj.isScattered &&
        (wpnId === 'normal' || wpnId === 'double' || wpnId === 'power');
      const aiAutoScatterStep =
        shooter &&
        shooter.isAi &&
        shooterScatterLeft > 0 &&
        currentShotIndex === 0 &&
        curResult.aiScatterStepIndex
          ? curResult.aiScatterStepIndex
          : null;

      app.activeShell = {
        points: pts,
        cursor: 0,
        weaponId: wpnId,
        shooterId: curResult.shooterId,
        shotIndex: currentShotIndex,
        shotNumber: projIdx,
        canScatter: canScatterThisShell,
        aiScatterStepIndex: aiAutoScatterStep,
        isScattered: false,
        subShells: null,
        head: { x: startPt.x, y: startPt.y, angle: initAng },
        trail: [{ x: startPt.x, y: startPt.y, angle: initAng }],
        onImpact: () => {
          stopShellFlightSound();
          app.activeShell = null;
          syncControlDeckUI();

          // Carve crater right at the exact impact moment!
          if (proj.craterRadius > 0) {
            Engine.carveCrater(app.renderMatch.terrain, proj.hitX, proj.hitY, proj.craterRadius);
            // Settle tanks visually onto newly carved crater
            for (const p of app.renderMatch.players) {
              if (!p.alive) continue;
              p.y = Engine.getTerrainY(app.renderMatch.terrain, p.x);
            }
          }

          if (wpnId === 'teleport') {
            spawnExplosionVisual(proj.hitX, proj.hitY, 36, 'teleport');
            if (shooter && proj.hitType !== 'water' && proj.hitType !== 'out') {
              shooter.x = Engine.clamp(proj.hitX, 45, Engine.WORLD_WIDTH - 45);
              shooter.y = Engine.getTerrainY(app.renderMatch.terrain, shooter.x);
            }
          } else if (proj.hitType === 'water') {
            playWaterSplashSound();
            app.floatingTexts.push({
              x: proj.hitX,
              y: Engine.WATER_LEVEL - 18,
              text: t('flt_splash'),
              color: '#7dd3fc',
              age: 0,
              dur: 1.0
            });
          } else if (proj.hitType !== 'out') {
            spawnExplosionVisual(proj.hitX, proj.hitY, proj.craterRadius || 42, wpnId);
          }

          // Show floating damage numbers for this projectile
          if (proj.damages && proj.damages.length > 0) {
            for (const d of proj.damages) {
              const victim = app.renderMatch.players.find((p) => p.id === d.playerId);
              if (victim && !d.sank) {
                victim.hp = Math.max(0, victim.hp - d.damage);
                if (d.killed) victim.alive = false;
              } else if (victim && d.sank) {
                victim.hp = 0;
                victim.alive = false;
              }
              app.floatingTexts.push({
                x: d.x,
                y: d.y - 16,
                text: d.sank
                  ? t('flt_sink')
                  : d.killed
                  ? t('flt_kill', { n: d.damage })
                  : `-${d.damage}`,
                color: d.killed ? '#fbbf24' : '#f87171',
                age: 0,
                dur: 1.45
              });
            }
          }

          // Practice mode target hit feedback
          if (curResult.practiceHits && curResult.practiceHits.length > 0 && projIdx === 1) {
            for (const ph of curResult.practiceHits) {
              spawnExplosionVisual(ph.x, ph.y, 44, false);
              app.floatingTexts.push({
                x: ph.x,
                y: ph.y - 24,
                text: t('flt_target_hit'),
                color: '#fde047',
                age: 0,
                dur: 1.5
              });
            }
          }

          syncPlayersStripUI();
          setTimeout(runNextProjectile, curProjectiles.length > 1 ? 320 : 120);
        }
      };
      syncControlDeckUI();
    }

    runNextProjectile();
  }

  function playClusterSplitSound() {
    const ctx = ensureAudio();
    if (!ctx) return;
    const now = ctx.currentTime;
    const freqs = [620, 880, 1180, 1480, 1760];
    freqs.forEach((f, i) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(f, now + i * 0.018);
      osc.frequency.exponentialRampToValueAtTime(f * 0.42, now + i * 0.018 + 0.11);
      g.gain.setValueAtTime(0.11, now + i * 0.018);
      g.gain.exponentialRampToValueAtTime(0.001, now + i * 0.018 + 0.12);
      osc.connect(g).connect(ctx.destination);
      osc.start(now + i * 0.018);
      osc.stop(now + i * 0.018 + 0.125);
    });
  }

  function transitionActiveShellToScatter(scatterResult) {
    if (!app.renderMatch || !scatterResult) return;
    app.currentTurnAnimResult = scatterResult;

    // Immediately sync shooter's decremented scatterUsesLeft (5 -> 4 -> ... -> 0) on renderMatch
    if (scatterResult.playersSnapshot) {
      const snapShooter = scatterResult.playersSnapshot.find(
        (p) => p.id === scatterResult.shooterId
      );
      const renderShooter = app.renderMatch.players.find(
        (p) => p.id === scatterResult.shooterId
      );
      if (
        snapShooter &&
        renderShooter &&
        typeof snapShooter.scatterUsesLeft === 'number'
      ) {
        renderShooter.scatterUsesLeft = snapShooter.scatterUsesLeft;
      }
    }

    const scatProj =
      (scatterResult.projectiles || []).find((p) => p.isScattered && p.subProjectiles) ||
      (scatterResult.projectiles || [])[0];
    if (!scatProj || !scatProj.subProjectiles || scatProj.subProjectiles.length === 0) return;

    const wpnId = scatterResult.weaponId || 'normal';
    const splitX = scatProj.splitX;
    const splitY = scatProj.splitY;

    playClusterSplitSound();
    app.camera.shake = Math.max(app.camera.shake, 7);
    app.explosions.push({
      x: splitX,
      y: splitY,
      maxR: 46,
      age: 0,
      dur: 0.4,
      kind: 'power',
      color: '#fbbf24'
    });
    for (let i = 0; i < 20; i++) {
      const ang = (Math.PI * 2 * i) / 20;
      const spd = 60 + Math.random() * 120;
      app.particles.push({
        x: splitX,
        y: splitY,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        r: 2.2 + Math.random() * 2.5,
        color: i % 2 === 0 ? '#fde047' : '#fb923c',
        life: 0.42,
        maxLife: 0.42,
        gravity: 160
      });
    }
    app.floatingTexts.push({
      x: splitX,
      y: splitY - 18,
      text: t('flt_scatter_split'),
      color: '#fde047',
      age: 0,
      dur: 1.25
    });

    const subShells = scatProj.subProjectiles.map((sp, idx) => {
      const pts = sp.points && sp.points.length > 0 ? sp.points : [{ x: splitX, y: splitY }];
      const p0 = pts[0];
      const initAng =
        pts.length > 1 ? Math.atan2(pts[1].y - pts[0].y, pts[1].x - pts[0].x) : Math.PI * 0.5;
      return {
        subIndex: idx,
        points: pts,
        cursor: 0,
        done: false,
        head: { x: p0.x, y: p0.y, angle: initAng },
        trail: [{ x: p0.x, y: p0.y, angle: initAng }],
        projData: sp
      };
    });

    app.activeShell = {
      isScattered: true,
      canScatter: false,
      weaponId: wpnId,
      shooterId: scatterResult.shooterId,
      shotIndex: scatterResult.scatterShotIndex || 0,
      points: scatProj.points || [],
      cursor: Math.max(0, (scatProj.points || []).length - 1),
      head: { x: splitX, y: splitY, angle: Math.PI * 0.5 },
      trail: [{ x: splitX, y: splitY, angle: Math.PI * 0.5 }],
      subShells,
      onSubShellImpact: (sub) => {
        const sp = sub.projData;
        if (!sp || !app.renderMatch) return;

        if (sp.craterRadius > 0) {
          Engine.carveCrater(app.renderMatch.terrain, sp.hitX, sp.hitY, sp.craterRadius);
          for (const p of app.renderMatch.players) {
            if (!p.alive) continue;
            p.y = Engine.getTerrainY(app.renderMatch.terrain, p.x);
          }
        }

        if (sp.hitType === 'water') {
          playWaterSplashSound();
        } else if (sp.hitType !== 'out') {
          spawnExplosionVisual(sp.hitX, sp.hitY, sp.craterRadius || 22, wpnId);
        }

        if (sp.damages && sp.damages.length > 0) {
          for (const d of sp.damages) {
            const victim = app.renderMatch.players.find((p) => p.id === d.playerId);
            if (victim && !d.sank) {
              victim.hp = Math.max(0, victim.hp - d.damage);
              if (d.killed) victim.alive = false;
            } else if (victim && d.sank) {
              victim.hp = 0;
              victim.alive = false;
            }
            app.floatingTexts.push({
              x: d.x + (sub.subIndex - 2) * 12,
              y: d.y - 14 - (sub.subIndex % 2) * 14,
              text: d.sank
                ? t('flt_sink')
                : d.killed
                ? t('flt_kill', { n: d.damage })
                : `-${d.damage}`,
              color: d.killed ? '#fbbf24' : '#fb923c',
              age: 0,
              dur: 1.35
            });
          }
        }
        syncPlayersStripUI();
      },
      onAllSubShellsDone: () => {
        stopShellFlightSound();
        app.activeShell = null;
        syncControlDeckUI();

        if (scatterResult.practiceHits && scatterResult.practiceHits.length > 0) {
          for (const ph of scatterResult.practiceHits) {
            spawnExplosionVisual(ph.x, ph.y, 32, false);
            app.floatingTexts.push({
              x: ph.x,
              y: ph.y - 24,
              text: t('flt_scatter_hit', { n: ph.points }),
              color: '#fde047',
              age: 0,
              dur: 1.5
            });
          }
        }

        setTimeout(() => {
          applyPostTurnSnapshot(scatterResult);
          const cb = app.currentTurnAnimCallback;
          app.currentTurnAnimCallback = null;
          if (cb) cb();
        }, 680);
      }
    };

    syncControlDeckUI();
  }

  function triggerPlayerScatter() {
    if (!app.activeShell || !app.activeShell.canScatter || app.activeShell.isScattered) return;
    const sh = app.activeShell;
    const maxSplit = Math.max(1, sh.points.length - 2);
    const splitStepIndex = Engine.clamp(Math.floor(sh.cursor), 1, maxSplit);
    const shotIndex = sh.shotIndex || 0;

    sh.canScatter = false;
    syncControlDeckUI();

    if (app.mode === 'single') {
      if (!app.localEngineMatch) return;
      const scatterResult = Engine.executeScatterOnLastTurn(
        app.localEngineMatch,
        splitStepIndex,
        shotIndex
      );
      if (scatterResult) {
        transitionActiveShellToScatter(scatterResult);
      }
    } else {
      netSend({
        type: 'scatter_turn',
        splitStepIndex,
        shotIndex
      });
    }
  }

  function applyPostTurnSnapshot(result) {
    if (!app.renderMatch) return;
    if (result.playersSnapshot) {
      app.renderMatch.players = JSON.parse(JSON.stringify(result.playersSnapshot));
    }
    if (typeof result.wind === 'number') app.renderMatch.wind = result.wind;
    if (typeof result.windRoundsLeft === 'number') app.renderMatch.windRoundsLeft = result.windRoundsLeft;
    if (typeof result.roundNumber === 'number') app.renderMatch.roundNumber = result.roundNumber;
    if ('windChanged' in result) app.renderMatch.windChanged = Boolean(result.windChanged);
    if (typeof result.turnIndex === 'number') app.renderMatch.turnIndex = result.turnIndex;
    if (typeof result.turnNumber === 'number') app.renderMatch.turnNumber = result.turnNumber;
    if (result.status) app.renderMatch.status = result.status;
    if ('winnerId' in result) app.renderMatch.winnerId = result.winnerId;
    if (typeof result.practiceScore === 'number') app.renderMatch.practiceScore = result.practiceScore;
    if (result.practiceTargets) {
      app.renderMatch.practiceTargets = JSON.parse(JSON.stringify(result.practiceTargets));
    }

    app.isAnimatingTurn = false;
    syncAllBattleHud();
  }

  // ==========================================
  // Match Completion & Result Modal
  // ==========================================
  function clearPostGameRematchCountdown() {
    if (rematchTimerInterval) {
      clearInterval(rematchTimerInterval);
      rematchTimerInterval = null;
    }
  }

  function updateRematchVoteUI() {
    const voteTxt = document.getElementById('modal-rematch-vote-text');
    if (voteTxt) {
      voteTxt.textContent = t('modal_rematch_vote', {
        v: app.rematchVotedCount,
        t: app.rematchTotalPlayers
      });
    }
  }

  function startPostGameRematchCountdown(totalPlayers, timeoutSec = REMATCH_LIMIT_SEC) {
    clearPostGameRematchCountdown();
    app.rematchVoted = false;
    app.rematchVotedCount = 0;
    app.rematchTotalPlayers = Math.max(2, Number(totalPlayers) || 2);
    const durSec = Number(timeoutSec) || REMATCH_LIMIT_SEC;
    app.rematchDeadlineMs = performance.now() + durSec * 1000;

    updateRematchVoteUI();
    const timerTxt = document.getElementById('modal-rematch-timer-text');
    const timerFill = document.getElementById('modal-rematch-timer-fill');
    if (timerTxt) timerTxt.textContent = t('modal_rematch_timer', { n: durSec });
    if (timerFill) timerFill.style.width = '100%';

    rematchTimerInterval = setInterval(() => {
      const remMs = Math.max(0, app.rematchDeadlineMs - performance.now());
      const remSec = Math.ceil(remMs / 1000);
      const pct = Math.max(0, Math.min(100, (remMs / (durSec * 1000)) * 100));
      if (timerTxt) timerTxt.textContent = t('modal_rematch_timer', { n: remSec });
      if (timerFill) timerFill.style.width = `${pct.toFixed(1)}%`;

      if (remMs <= 0) {
        clearPostGameRematchCountdown();
        const modal = document.getElementById('gameover-modal');
        if (app.mode === 'multi' && modal && !modal.classList.contains('hidden')) {
          modal.classList.add('hidden');
          netSend({ type: 'post_game_exit', target: 'lobby' });
          showScreen('lobby');
          netSend({ type: 'get_rooms' });
          showGlobalToast(t('toast_rematch_timeout'));
        }
      }
    }, 200);
  }

  // ==========================================
  // Chapter 30 Clear & Grand Conquest Fireworks Overlay
  // ==========================================
  let celebRafId = null;
  let celebParticles = [];
  let celebRockets = [];
  let celebBurstTimer = 0;

  function closeCelebrationModal() {
    if (celebRafId) {
      cancelAnimationFrame(celebRafId);
      celebRafId = null;
    }
    celebParticles = [];
    celebRockets = [];
    const modal = document.getElementById('celebration-modal');
    if (modal) modal.classList.add('hidden');
  }

  function openCelebrationModal(clearedChapter, isGrandClear) {
    closeCelebrationModal();
    const ch = Engine.clamp(Math.round(Number(clearedChapter) || 1), 1, 3);
    const modal = document.getElementById('celebration-modal');
    const card = document.getElementById('celebration-card');
    const badge = document.getElementById('celebration-badge');
    const showcase = document.getElementById('celebration-rank-showcase');
    const title = document.getElementById('celebration-title');
    const desc = document.getElementById('celebration-desc');
    const unlockPill = document.getElementById('celebration-unlock-pill');
    const homeBtn = document.getElementById('btn-celebration-home');

    if (!modal) return;
    playGrandCelebrationFanfare(ch);

    if (card) {
      card.className = `modal-card celebration-card ch-${ch}${isGrandClear ? ' grand-clear' : ''}`;
    }
    if (badge) {
      badge.textContent = isGrandClear
        ? t('celeb_grand_badge')
        : t('celeb_ch_badge', { ch });
    }
    if (showcase) {
      showcase.className = `celebration-rank-showcase ch-${ch}${isGrandClear ? ' grand-clear' : ''}`;
      showcase.innerHTML = Ranks ? Ranks.renderRankBadgeSvg(ch, 30) : '🏆';
    }
    if (title) {
      title.textContent = isGrandClear
        ? t('celeb_grand_title')
        : t(`celeb_ch${ch}_title`);
    }
    if (desc) {
      desc.textContent = isGrandClear
        ? t('celeb_grand_desc')
        : t(`celeb_ch${ch}_desc`);
    }
    if (unlockPill) {
      unlockPill.textContent = isGrandClear
        ? t('celeb_grand_pill')
        : t(`celeb_ch${ch}_unlock_pill`);
    }
    if (homeBtn) {
      homeBtn.textContent = t('celebration_btn_home');
    }

    modal.classList.remove('hidden');
    startCelebrationFireworks(ch, isGrandClear);
  }

  function startCelebrationFireworks(chapter, isGrandClear) {
    const cvs = document.getElementById('celebration-canvas');
    if (!cvs) return;
    const c = cvs.getContext('2d');
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    const resizeCvs = () => {
      cvs.width = Math.round(window.innerWidth * dpr);
      cvs.height = Math.round(window.innerHeight * dpr);
    };
    resizeCvs();

    const palettes =
      chapter >= 3
        ? ['#fde047', '#fb7185', '#f97316', '#38bdf8', '#c084fc', '#4ade80', '#ffffff']
        : chapter === 2
        ? ['#34d399', '#38bdf8', '#fde047', '#818cf8', '#a7f3d0', '#ffffff']
        : ['#fde047', '#38bdf8', '#fb923c', '#f8fafc', '#fbbf24'];

    const spawnBurst = (bx, by, count) => {
      for (let i = 0; i < count; i++) {
        const ang = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.25;
        const spd = (isGrandClear ? 110 : 85) + Math.random() * (isGrandClear ? 260 : 195);
        celebParticles.push({
          x: bx,
          y: by,
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd - 35,
          r: 2.2 + Math.random() * 3.4,
          color: palettes[Math.floor(Math.random() * palettes.length)],
          life: 1.0 + Math.random() * 0.9,
          maxLife: 1.9,
          shape: Math.random() < 0.45 ? 'confetti' : 'spark',
          rot: Math.random() * Math.PI * 2,
          vrot: (Math.random() - 0.5) * 9
        });
      }
    };

    const wCss = () => cvs.width / dpr;
    const hCss = () => cvs.height / dpr;

    // Immediate opening salvo!
    spawnBurst(wCss() * 0.25, hCss() * 0.28, isGrandClear ? 58 : 38);
    spawnBurst(wCss() * 0.75, hCss() * 0.26, isGrandClear ? 58 : 38);
    if (isGrandClear) {
      spawnBurst(wCss() * 0.5, hCss() * 0.2, 72);
    }

    let prevTs = performance.now();
    celebBurstTimer = 0;

    const tick = (nowTs) => {
      const modal = document.getElementById('celebration-modal');
      if (!modal || modal.classList.contains('hidden')) {
        celebRafId = null;
        return;
      }
      const dt = Math.min(0.05, (nowTs - prevTs) / 1000);
      prevTs = nowTs;

      if (cvs.width !== Math.round(window.innerWidth * dpr) || cvs.height !== Math.round(window.innerHeight * dpr)) {
        resizeCvs();
      }

      celebBurstTimer += dt;
      const burstInterval = isGrandClear ? 0.42 : 0.68;
      if (celebBurstTimer >= burstInterval) {
        celebBurstTimer = 0;
        const rx = wCss() * (0.14 + Math.random() * 0.72);
        const ry = hCss() * (0.14 + Math.random() * 0.42);
        spawnBurst(rx, ry, isGrandClear ? 52 : 34);
      }

      c.save();
      c.scale(dpr, dpr);
      c.clearRect(0, 0, wCss(), hCss());

      for (let i = celebParticles.length - 1; i >= 0; i--) {
        const p = celebParticles[i];
        p.life -= dt;
        if (p.life <= 0) {
          celebParticles.splice(i, 1);
          continue;
        }
        p.vx *= Math.pow(0.42, dt);
        p.vy += (p.shape === 'confetti' ? 140 : 210) * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.rot += p.vrot * dt;

        const alpha = Math.max(0, Math.min(1, p.life / 0.65));
        c.save();
        c.globalAlpha = alpha;
        c.translate(p.x, p.y);
        c.fillStyle = p.color;
        if (p.shape === 'confetti') {
          c.rotate(p.rot);
          c.fillRect(-p.r * 1.4, -p.r * 0.65, p.r * 2.8, p.r * 1.3);
        } else {
          c.beginPath();
          c.arc(0, 0, p.r, 0, Math.PI * 2);
          c.fill();
        }
        c.restore();
      }

      c.restore();
      celebRafId = requestAnimationFrame(tick);
    };

    celebRafId = requestAnimationFrame(tick);
  }

  function handleSingleMatchFinished() {
    clearTurnCountdown();
    clearAiTimer();
    setActiveMatchLossGuard(false);
    if (!app.localEngineMatch) return;

    const match = app.localEngineMatch;
    const sorted = [...match.players].sort((a, b) => {
      if (a.alive !== b.alive) return a.alive ? -1 : 1;
      if (a.deathOrder !== b.deathOrder) return b.deathOrder - a.deathOrder;
      return b.damageDealt - a.damageDealt;
    });

    const rankings = sorted.map((p, i) => ({
      rank: i + 1,
      id: p.id,
      nickname: p.nickname,
      badge: p.badge,
      damageDealt: p.damageDealt,
      kills: p.kills,
      alive: p.alive
    }));

    let outcome = 'draw';
    let titleText = t('modal_local_draw');
    let subText = '';
    let customBadgeText = null;
    let customRematchText = null;

    if (app.singleSubMode === 'local') {
      app.lastSingleAiOutcome = null;
      const winner = match.players.find((p) => p.id === match.winnerId);
      outcome = winner ? 'win' : 'draw';
      titleText = winner
        ? t('modal_local_win', { nick: winner.nickname })
        : t('modal_local_draw');
      subText = t('modal_local_sub', { n: match.players.length });
    } else {
      const maxLv = Engine.MAX_AI_LEVEL || 30;
      const curCh = Engine.clamp(Math.round(Number(match.chapter || app.selectedChapter) || 1), 1, 3);
      const curLv = Engine.clamp(Math.round(Number(match.aiLevel || app.aiLevel) || 1), 1, maxLv);

      if (!match.winnerId) {
        outcome = 'draw';
        app.stats.draws += 1;
        app.lastSingleAiOutcome = 'draw';
        customBadgeText = `DRAW · CH.${curCh} LV.${curLv}/${maxLv}`;
        titleText = t('modal_ai_draw_title', { lv: curLv });
        subText = t('modal_ai_draw_sub', { lv: curLv });
        customRematchText = t('modal_ai_retry_btn', { lv: curLv });
        saveProfile();
      } else if (match.winnerId === app.myClientId) {
        outcome = 'win';
        app.stats.wins += 1;
        app.lastSingleAiOutcome = 'win';

        const prog = recordSingleStageVictory(curCh, curLv);
        app.completedMatchesCount = (app.completedMatchesCount || 0) + 1;

        // Stage 30 Clear -> Trigger Grand Chapter Celebration Overlay!
        if (prog.clearedChapter > 0) {
          openCelebrationModal(prog.clearedChapter, prog.isGrandClear);
          return;
        }

        const nextLv = prog.nextStage;
        const nextSpec = Engine.getAiLevelSpec ? Engine.getAiLevelSpec(nextLv) : { tierName: 'AI' };
        const nextTier = I18n ? I18n.tierName(nextSpec.tierName) : nextSpec.tierName;
        const nextRank = Ranks ? Ranks.getRankTitle(nextLv, app.lang) : `Lv.${nextLv}`;
        customBadgeText = `CH.${curCh} CLEAR · LV.${curLv}/${maxLv}`;
        titleText = t('modal_ai_win_title', { lv: curLv });
        subText =
          nextLv === 15
            ? t('modal_ai_win_sub_elite15', { ch: curCh, nextLv, rank: nextRank })
            : t('modal_ai_win_sub_ch', { ch: curCh, c: app.aiCount, nextLv, tier: nextTier, rank: nextRank });
        customRematchText = t('modal_ai_next_btn', { nextLv });
      } else {
        outcome = 'lose';
        app.stats.losses += 1;
        app.lastSingleAiOutcome = 'lose';
        const winAi = match.players.find((p) => p.id === match.winnerId);
        customBadgeText = `DEFEAT · CH.${curCh} LV.${curLv}/${maxLv}`;
        titleText = t('modal_ai_lose_title', { lv: curLv });
        subText = t('modal_ai_lose_sub', { nick: winAi ? winAi.nickname : 'AI', lv: curLv });
        customRematchText = t('modal_ai_retry_btn', { lv: curLv });
        saveProfile();
      }
    }

    app.completedMatchesCount = (app.completedMatchesCount || 0) + 1;
    openResultModal(outcome, titleText, subText, rankings, customBadgeText, customRematchText);
  }

  function openResultModal(
    outcome,
    titleText,
    subText,
    rankings,
    customBadgeText,
    customRematchText,
    multiMeta = null
  ) {
    playFanfareSound(outcome);
    syncRewardSupplyUI();
    const modal = document.getElementById('gameover-modal');
    const badge = document.getElementById('modal-result-badge');
    const title = document.getElementById('modal-result-title');
    const sub = document.getElementById('modal-result-sub');
    const list = document.getElementById('modal-ranking-list');
    const rematchBox = document.getElementById('modal-rematch-box');
    const actionsRow = document.getElementById('modal-actions-row');
    const rematchBtn = document.getElementById('btn-modal-rematch');
    const lobbyBtn = document.getElementById('btn-modal-lobby');
    const exitBtn = document.getElementById('btn-modal-exit');

    badge.className = `result-badge ${outcome}`;
    badge.textContent =
      customBadgeText || (outcome === 'win' ? 'VICTORY' : outcome === 'lose' ? 'DEFEAT' : 'DRAW');
    title.textContent = titleText;
    sub.textContent = subText;

    const isMulti = app.mode === 'multi';
    if (rematchBox) rematchBox.classList.toggle('hidden', !isMulti);
    if (lobbyBtn) lobbyBtn.classList.toggle('hidden', !isMulti);
    if (actionsRow) actionsRow.classList.toggle('multi-three', isMulti);

    if (rematchBtn) {
      rematchBtn.disabled = false;
      if (isMulti) {
        rematchBtn.textContent = t('modal_btn_rematch_multi');
      } else if (customRematchText) {
        rematchBtn.textContent = customRematchText;
      } else {
        rematchBtn.textContent = t('modal_btn_rematch_single');
      }
    }
    if (lobbyBtn) {
      lobbyBtn.disabled = false;
      lobbyBtn.textContent = t('modal_btn_lobby');
    }
    if (exitBtn) {
      exitBtn.disabled = false;
      exitBtn.textContent = isMulti ? t('modal_btn_exit_multi') : t('modal_btn_exit_single');
    }

    if (isMulti) {
      const pCount =
        (multiMeta && multiMeta.roomPlayerCount) ||
        (app.currentRoom && app.currentRoom.players && app.currentRoom.players.length) ||
        (rankings && rankings.length) ||
        2;
      const tSec = (multiMeta && multiMeta.rematchTimeoutSec) || REMATCH_LIMIT_SEC;
      startPostGameRematchCountdown(pCount, tSec);
    } else {
      clearPostGameRematchCountdown();
    }

    list.innerHTML = '';
    (rankings || []).forEach((r) => {
      const row = document.createElement('div');
      row.className = `rank-row ${r.rank === 1 ? 'first' : ''}`;
      const medal = r.rank === 1 ? '🥇' : r.rank === 2 ? '🥈' : r.rank === 3 ? '🥉' : t('modal_rank_4th');
      row.innerHTML = `
        <span><strong>${medal} ${escapeHtml(r.nickname)}</strong></span>
        <span class="rank-meta">${escapeHtml(t('modal_rank_meta', { k: r.kills, d: r.damageDealt }))}</span>
      `;
      list.appendChild(row);
    });

    modal.classList.remove('hidden');
  }

  // ==========================================
  // HUD Sync Functions
  // ==========================================
  function syncAllBattleHud() {
    syncTopTurnAndWindUI();
    syncPlayersStripUI();
    syncControlDeckUI();
  }

  function syncTopTurnAndWindUI() {
    if (!app.renderMatch) return;
    const active = getActivePlayer();
    const dotEl = document.getElementById('turn-badge-dot');
    const nameEl = document.getElementById('turn-player-name');
    const lvBadge = document.getElementById('battle-level-badge');

    if (lvBadge) {
      const showLv =
        app.mode === 'single' && app.singleSubMode === 'ai' && !app.renderMatch.isPractice;
      if (showLv) {
        const maxLv = Engine.MAX_AI_LEVEL || 30;
        const curCh = Engine.clamp(Math.round(Number(app.renderMatch.chapter || app.selectedChapter) || 1), 1, 3);
        const curLv = Engine.clamp(Math.round(Number(app.renderMatch.aiLevel || app.aiLevel) || 1), 1, maxLv);
        const aiSpec = Engine.getAiLevelSpec ? Engine.getAiLevelSpec(curLv) : { tierName: 'AI' };
        const tierLbl = I18n ? I18n.tierName(aiSpec.tierName) : aiSpec.tierName;
        lvBadge.textContent = `CH.${curCh} LV.${curLv}/${maxLv}`;
        lvBadge.title = `CH.${curCh} · LV.${curLv}/${maxLv} (${tierLbl})`;
        lvBadge.className = `level-pill ch-${curCh}`;
      } else {
        lvBadge.classList.add('hidden');
      }
    }

    if (active) {
      if (dotEl) dotEl.textContent = active.badge || '🔵';
      if (nameEl) {
        if (app.renderMatch.isPractice) {
          nameEl.textContent = t('hud_practice_turn', { score: app.renderMatch.practiceScore || 0 });
        } else if (app.mode === 'multi') {
          nameEl.textContent =
            active.id === app.myClientId
              ? t('hud_my_turn')
              : t('hud_other_turn', { nick: active.nickname });
        } else if (app.singleSubMode === 'ai') {
          nameEl.textContent = active.isAi
            ? t('hud_other_turn', { nick: active.nickname })
            : t('hud_my_turn');
        } else {
          nameEl.textContent = t('hud_other_turn', { nick: active.nickname });
        }
      }
    }

    // Wind Meter
    const w = app.renderMatch.wind || 0;
    const leftBar = document.getElementById('wind-fill-left');
    const rightBar = document.getElementById('wind-fill-right');
    const valTxt = document.getElementById('wind-value-text');
    const windBox = document.querySelector('.wind-box');
    const pct = Math.min(100, Math.round((Math.abs(w) / Engine.MAX_WIND) * 100));

    if (leftBar) leftBar.style.width = w < 0 ? `${pct}%` : '0%';
    if (rightBar) rightBar.style.width = w > 0 ? `${pct}%` : '0%';
    if (valTxt) {
      if (w === 0) valTxt.textContent = t('hud_wind_calm');
      else if (w < 0) valTxt.textContent = `◀ ${Math.abs(w)}`;
      else valTxt.textContent = `${w} ▶`;
    }
    if (windBox) {
      const roundsLeft =
        typeof app.renderMatch.windRoundsLeft === 'number'
          ? app.renderMatch.windRoundsLeft
          : Engine.WIND_CHANGE_ROUNDS || 3;
      windBox.title = t('hud_wind_title', { n: roundsLeft });
    }
  }

  function syncPlayersStripUI() {
    const strip = document.getElementById('hud-players-strip');
    if (!strip || !app.renderMatch) return;

    const isLocalPass = app.mode === 'single' && app.singleSubMode === 'local';
    const myPlayer = !isLocalPass
      ? app.renderMatch.players.find((p) => p.id === app.myClientId) || app.renderMatch.players[0]
      : null;
    const myRef = myPlayer || getActivePlayer();

    // Order cards so MY HP is always shown first (left/top), followed by opponents' HP!
    const entries = app.renderMatch.players.map((p, idx) => ({ p, idx }));
    if (myPlayer) {
      entries.sort((a, b) => {
        const aMe = a.p.id === myPlayer.id ? 0 : 1;
        const bMe = b.p.id === myPlayer.id ? 0 : 1;
        return aMe !== bMe ? aMe - bMe : a.idx - b.idx;
      });
    }

    strip.setAttribute('data-count', String(entries.length));
    strip.innerHTML = '';

    entries.forEach(({ p, idx }) => {
      const card = document.createElement('button');
      card.type = 'button';
      const isMe = Boolean(myPlayer && p.id === myPlayer.id);
      const isTurn = idx === app.renderMatch.turnIndex && app.renderMatch.status === 'playing';
      const sideCls = isLocalPass ? 'is-local' : isMe ? 'is-me' : 'is-enemy';

      card.className = `p-hud-card ${sideCls} ${isTurn ? 'active-turn' : ''} ${!p.alive ? 'dead' : ''}`;

      const curHp = Math.max(0, Math.round(p.hp));
      const maxHp = Math.max(1, Math.round(p.maxHp || 100));
      const hpPct = p.alive ? Engine.clamp(Math.round((curHp / maxHp) * 100), 0, 100) : 0;

      const hpBarGrad =
        hpPct > 55
          ? 'linear-gradient(90deg, #16a34a, #4ade80)'
          : hpPct > 28
          ? 'linear-gradient(90deg, #d97706, #fde047)'
          : 'linear-gradient(90deg, #dc2626, #fb7185)';

      const hpTextColor = !p.alive
        ? '#fca5a5'
        : hpPct > 55
        ? '#4ade80'
        : hpPct > 28
        ? '#fde047'
        : '#fda4af';

      let roleLabel = t('hud_role_enemy');
      let roleCls = 'role-enemy';
      if (app.renderMatch.isPractice) {
        roleLabel = t('hud_role_practice');
        roleCls = 'role-me';
      } else if (isLocalPass) {
        roleLabel = `${idx + 1}P`;
        roleCls = 'role-local';
      } else if (isMe) {
        roleLabel = t('hud_role_me');
        roleCls = 'role-me';
      }

      let subMetaHtml = '';
      if (app.renderMatch.isPractice && isMe) {
        subMetaHtml = `<span class="p-hud-dist">🎯 ${escapeHtml(t('hud_score_unit', { n: app.renderMatch.practiceScore || 0 }))}</span>`;
      } else if (myRef && myRef.id !== p.id && p.alive) {
        subMetaHtml = `<span class="p-hud-dist">${Math.round(Math.abs(p.x - myRef.x))}m</span>`;
      }

      card.innerHTML = `
        <div class="p-hud-top">
          <div class="p-hud-ident">
            <span class="p-role-badge ${roleCls}">${escapeHtml(roleLabel)}</span>
            <span class="p-color-dot" style="background:${p.color};"></span>
            <span class="p-hud-name">${escapeHtml(p.nickname)}</span>
            ${isTurn ? `<span class="p-turn-tag">${escapeHtml(t('hud_turn_tag'))}</span>` : ''}
          </div>
          <div class="p-hud-nums">
            ${subMetaHtml}
            <span class="p-hud-hpval" style="color:${hpTextColor};">
              ${p.alive ? `HP <strong>${curHp}</strong><small>/${maxHp}</small>` : escapeHtml(t('hud_dead'))}
            </span>
          </div>
        </div>
        <div class="p-hud-hpbar">
          <div class="p-hud-hpfill" style="width:${hpPct}%;background:${hpBarGrad};"></div>
        </div>
      `;

      card.addEventListener('click', () => {
        if (app.isAnimatingTurn) return;
        app.camera.mode = 'manual';
        centerCameraOnWorldX(p.x, false);
        updateFloatingRecenterBtn();
        if (myRef && myRef.id !== p.id) {
          const dx = Math.round(Math.abs(p.x - myRef.x));
          showToast(t('toast_inspect_dist', { nick: p.nickname, hp: curHp, maxHp, dx }), 1900);
        } else {
          focusActiveTank(false);
        }
      });

      strip.appendChild(card);
    });
  }

  function syncControlDeckUI() {
    const deck = document.getElementById('control-deck');
    const active = getActivePlayer();
    if (!deck || !active) return;

    // Show my own tank stats when waiting in multiplayer, or active controllable player on my turn
    const myTank =
      app.mode === 'multi'
        ? app.renderMatch.players.find((p) => p.id === app.myClientId) || active
        : active;

    const canAct = isMyControllableTurn();
    deck.classList.toggle('disabled-turn', !canAct);

    const fireBtn = document.getElementById('btn-fire');
    if (fireBtn) {
      fireBtn.disabled = !canAct;
      const isHeal = myTank.selectedWeapon === 'heal';
      fireBtn.querySelector('.fire-ico').textContent = isHeal ? '🔧' : '🔥';
      fireBtn.querySelector('.fire-txt').textContent = isHeal ? t('btn_heal_fire') : t('btn_fire');
    }

    // Scatter ("산개") Button: max 5 uses per match, disabled normally & when 5 uses are exhausted,
    // enabled ONLY while my normal/double/power shell is flying in mid-air and uses remain!
    const scatterBtn = document.getElementById('btn-scatter');
    const scatterCntEl = document.getElementById('lbl-scatter-cnt');
    const maxScatter = Engine.MAX_SCATTER_USES || 5;
    const myScatterLeft =
      typeof myTank.scatterUsesLeft === 'number' ? myTank.scatterUsesLeft : maxScatter;
    if (scatterCntEl) {
      scatterCntEl.textContent = t('scatter_cnt_fmt', {
        n: Math.max(0, myScatterLeft),
        max: maxScatter
      });
    }
    if (scatterBtn) {
      const canScatterNow = Boolean(
        myScatterLeft > 0 &&
          app.activeShell &&
          app.activeShell.canScatter &&
          !app.activeShell.isScattered
      );
      scatterBtn.disabled = !canScatterNow;
      scatterBtn.classList.toggle('scatter-armed', canScatterNow);
    }

    const lblFacing = document.getElementById('lbl-facing');
    if (lblFacing) lblFacing.textContent = myTank.facing < 0 ? t('facing_left') : t('facing_right');

    const lblFuel = document.getElementById('lbl-fuel');
    const fuelFill = document.getElementById('fuel-bar-fill');
    if (lblFuel) lblFuel.textContent = String(Math.round(myTank.fuel));
    if (fuelFill) {
      fuelFill.style.width = `${Math.max(0, Math.min(100, (myTank.fuel / myTank.maxFuel) * 100))}%`;
    }

    const lblAngle = document.getElementById('lbl-angle');
    if (lblAngle) lblAngle.textContent = `${myTank.angle}°`;

    const lblPower = document.getElementById('lbl-power');
    const pFill = document.getElementById('power-gauge-fill');
    const pThumb = document.getElementById('power-thumb');
    const pLast = document.getElementById('power-last-marker');

    const pct = ((myTank.power - 10) / 90) * 100;
    if (lblPower) lblPower.textContent = String(Math.round(myTank.power));
    if (pFill) pFill.style.width = `${pct}%`;
    if (pThumb) pThumb.style.left = `${pct}%`;

    if (pLast) {
      if (typeof myTank.lastPower === 'number') {
        const lastPct = ((myTank.lastPower - 10) / 90) * 100;
        pLast.style.left = `${lastPct}%`;
        pLast.classList.remove('hidden');
      } else {
        pLast.classList.add('hidden');
      }
    }

    // Weapon buttons & ammo counts
    document.querySelectorAll('.wpn-btn').forEach((btn) => {
      const wId = btn.getAttribute('data-wpn');
      const count = myTank.ammo ? myTank.ammo[wId] : 0;
      const cntEl = document.getElementById(`ammo-${wId}`);
      if (cntEl) cntEl.textContent = wId === 'normal' ? '∞' : String(Math.max(0, count));

      btn.classList.toggle('active', myTank.selectedWeapon === wId);
      btn.classList.toggle('empty-ammo', wId !== 'normal' && count <= 0);
    });
  }

  // ==========================================
  // Main 60FPS Render & Animation Loop
  // ==========================================
  let prevFrameTime = performance.now();

  function frameLoop(now) {
    const dt = Math.min(0.05, (now - prevFrameTime) / 1000);
    prevFrameTime = now;

    if (app.screen === 'game' && app.renderMatch) {
      updateSimulationVisuals(dt);
      renderBattlefield(now);
      renderMinimap();
    }

    requestAnimationFrame(frameLoop);
  }

  function updateSimulationVisuals(dt) {
    // 30-Second Visual Turn Countdown Animation & Auto-Fire Trigger
    if (
      app.turnCountdownActive &&
      app.screen === 'game' &&
      app.renderMatch &&
      app.renderMatch.status === 'playing' &&
      !app.isAnimatingTurn &&
      !app.renderMatch.isPractice
    ) {
      const remSec = Math.max(0, (app.turnDeadlineMs - performance.now()) / 1000);
      updateTurnCountdownVisual(remSec);

      const secInt = Math.ceil(remSec);
      if (secInt <= 5 && secInt > 0 && secInt !== app.lastTickSecondBeep && isMyControllableTurn()) {
        app.lastTickSecondBeep = secInt;
        playUiClick(760);
      }

      if (remSec <= 0) {
        clearTurnCountdown();
        if (isMyControllableTurn()) {
          showToast(t('toast_timeout_fire'));
          triggerPlayerFire(true);
        }
      }
    }

    // Spacebar Hold-to-Charge sweep
    if (app.spaceCharging && isMyControllableTurn()) {
      const active = getActivePlayer();
      if (active) {
        active.power = Engine.clamp(active.power + 68 * dt, 10, 100);
        const rounded = Math.round(active.power);
        if (app.mode === 'single' && app.localEngineMatch) {
          app.localEngineMatch.players[app.localEngineMatch.turnIndex].power = rounded;
        }
        syncControlDeckUI();
      }
    }

    // Flying Projectile Playback (Single shell or 5 mid-air scattered sub-shells)
    if (app.activeShell) {
      const sh = app.activeShell;
      if (sh.isScattered && sh.subShells && sh.subShells.length > 0) {
        let activeCount = 0;
        let sumX = 0;
        let sumY = 0;
        for (const sub of sh.subShells) {
          if (sub.done) continue;
          sub.cursor += dt * 46;
          const maxIdx = sub.points.length - 1;
          const clampedCursor = Math.min(maxIdx, sub.cursor);
          const idx = Math.floor(clampedCursor);
          const nextIdx = Math.min(maxIdx, idx + 1);
          const frac = clampedCursor - idx;

          const p0 = sub.points[idx];
          const p1 = sub.points[nextIdx];
          const curX = p0.x + (p1.x - p0.x) * frac;
          const curY = p0.y + (p1.y - p0.y) * frac;

          const angA = sub.points[Math.max(0, idx - 1)];
          const angB = sub.points[Math.min(maxIdx, idx + 1)];
          const dAngX = angB.x - angA.x;
          const dAngY = angB.y - angA.y;
          const curAngle =
            Math.abs(dAngX) + Math.abs(dAngY) > 0.01
              ? Math.atan2(dAngY, dAngX)
              : sub.head
              ? sub.head.angle
              : Math.PI * 0.5;

          sub.head = { x: curX, y: curY, angle: curAngle };
          sub.trail.push({ x: curX, y: curY, angle: curAngle });
          if (sub.trail.length > 20) sub.trail.shift();

          activeCount++;
          sumX += curX;
          sumY += curY;

          if (sub.cursor >= maxIdx) {
            sub.done = true;
            if (sh.onSubShellImpact) sh.onSubShellImpact(sub);
          }
        }

        if (activeCount > 0) {
          const avgX = sumX / activeCount;
          const avgY = sumY / activeCount;
          sh.head = { x: avgX, y: avgY, angle: Math.PI * 0.5 };
          if (app.camera.mode === 'followShell') {
            centerCameraOnWorldX(avgX, false);
          }
        } else {
          const allDoneCb = sh.onAllSubShellsDone;
          if (allDoneCb) allDoneCb();
        }
      } else {
        sh.cursor += dt * 46;
        const maxIdx = sh.points.length - 1;
        const clampedCursor = Math.min(maxIdx, sh.cursor);
        const idx = Math.floor(clampedCursor);
        const nextIdx = Math.min(maxIdx, idx + 1);
        const frac = clampedCursor - idx;

        const p0 = sh.points[idx];
        const p1 = sh.points[nextIdx];
        const curX = p0.x + (p1.x - p0.x) * frac;
        const curY = p0.y + (p1.y - p0.y) * frac;

        const angA = sh.points[Math.max(0, idx - 1)];
        const angB = sh.points[Math.min(maxIdx, idx + 1)];
        const dAngX = angB.x - angA.x;
        const dAngY = angB.y - angA.y;
        const curAngle =
          Math.abs(dAngX) + Math.abs(dAngY) > 0.01
            ? Math.atan2(dAngY, dAngX)
            : sh.head
            ? sh.head.angle
            : 0;

        sh.head = { x: curX, y: curY, angle: curAngle };
        sh.trail.push({ x: curX, y: curY, angle: curAngle });
        if (sh.trail.length > 30) sh.trail.shift();

        // Smooth horizontal camera scroll following projectile!
        if (app.camera.mode === 'followShell') {
          centerCameraOnWorldX(curX, false);
        }

        // If AI scheduled a mid-air 5-way scatter ("산개") at this point in flight, trigger it now!
        if (
          sh.aiScatterStepIndex &&
          sh.cursor >= sh.aiScatterStepIndex &&
          app.mode === 'single' &&
          app.localEngineMatch
        ) {
          const aiSplitStep = sh.aiScatterStepIndex;
          sh.aiScatterStepIndex = null;
          const aiScatterRes = Engine.executeScatterOnLastTurn(
            app.localEngineMatch,
            aiSplitStep,
            sh.shotIndex || 0
          );
          if (aiScatterRes) {
            transitionActiveShellToScatter(aiScatterRes);
            return;
          }
        }

        if (sh.cursor >= maxIdx) {
          const cb = sh.onImpact;
          if (cb) cb();
        }
      }
    } else if (app.camera.mode === 'followTank') {
      const active = getActivePlayer();
      if (active) {
        centerCameraOnWorldX(active.x, false);
      }
    }

    // Smooth Horizontal Camera Interpolation
    const lerpSpeed = app.camera.mode === 'followShell' ? 11.5 : 7.5;
    app.camera.x += (app.camera.targetX - app.camera.x) * Math.min(1, lerpSpeed * dt);
    clampCamera();

    if (app.camera.shake > 0.1) {
      app.camera.shake *= Math.pow(0.04, dt);
    } else {
      app.camera.shake = 0;
    }

    // Wind flakes drift
    const windSpeedX = (app.renderMatch.wind || 0) * 18;
    for (const wf of app.windFlakes) {
      wf.x += windSpeedX * dt;
      wf.y += wf.vy * dt;
      if (wf.x < 0) wf.x += Engine.WORLD_WIDTH;
      if (wf.x > Engine.WORLD_WIDTH) wf.x -= Engine.WORLD_WIDTH;
      if (wf.y > Engine.WATER_LEVEL - 20) {
        wf.y = 20;
        wf.x = Math.random() * Engine.WORLD_WIDTH;
      }
    }

    // Explosions
    for (let i = app.explosions.length - 1; i >= 0; i--) {
      app.explosions[i].age += dt;
      if (app.explosions[i].age >= app.explosions[i].dur) {
        app.explosions.splice(i, 1);
      }
    }

    // Debris & Spark Particles
    for (let i = app.particles.length - 1; i >= 0; i--) {
      const p = app.particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        app.particles.splice(i, 1);
        continue;
      }
      p.vy += p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
    }

    // Floating Damage / Heal Popups
    for (let i = app.floatingTexts.length - 1; i >= 0; i--) {
      const ft = app.floatingTexts[i];
      ft.age += dt;
      ft.y -= 28 * dt;
      if (ft.age >= ft.dur) {
        app.floatingTexts.splice(i, 1);
      }
    }
  }

  function renderBattlefield(nowMs) {
    const match = app.renderMatch;
    if (!match) return;
    const theme = Engine.MAP_THEMES[match.mapType] || Engine.MAP_THEMES.hills;

    ctx.save();
    ctx.scale(viewDpr, viewDpr);

    // 1. Atmospheric Sky Gradient (Full Viewport)
    const skyGrad = ctx.createLinearGradient(0, 0, 0, viewCssH);
    skyGrad.addColorStop(0, theme.skyTop);
    skyGrad.addColorStop(0.52, theme.skyMid);
    skyGrad.addColorStop(1, theme.skyBot);
    ctx.fillStyle = skyGrad;
    ctx.fillRect(0, 0, viewCssW, viewCssH);

    const scale = getWorldScale();
    const visWorldW = viewCssW / scale;

    // 1B. Celestial Starfield, Glowing Sun/Moon/Volcanic Orb & Soft Atmospheric Clouds
    ctx.save();
    const isNightish = match.mapType === 'mountains' || match.mapType === 'twinpeaks' || match.mapType === 'canyon';
    if (isNightish) {
      const starCount = match.mapType === 'twinpeaks' ? 42 : 34;
      for (let i = 0; i < starCount; i++) {
        const sx = (((i * 197.3 + (match.seed || 7) * 13) % 1000) / 1000) * viewCssW;
        const sy = (((i * 89.7 + 41) % 1000) / 1000) * (viewCssH * 0.48);
        const tw = 0.35 + 0.65 * Math.abs(Math.sin(nowMs * 0.0018 + i * 1.7));
        const sr = i % 5 === 0 ? 1.8 : 1.1;
        ctx.fillStyle = match.mapType === 'twinpeaks' && i % 4 === 0
          ? `rgba(251, 146, 60, ${tw * 0.8})`
          : `rgba(241, 245, 249, ${tw * 0.78})`;
        ctx.beginPath();
        ctx.arc(sx, sy, sr, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Celestial Body (Sun / Moon / Crimson Dusk Sun) with soft atmospheric halo
    const celX = viewCssW * (match.mapType === 'hills' ? 0.78 : match.mapType === 'terrace' ? 0.72 : 0.22);
    const celY = viewCssH * (match.mapType === 'canyon' ? 0.34 : 0.21);
    const celR = Math.max(26, Math.min(54, viewCssH * 0.078));
    const haloGrad = ctx.createRadialGradient(celX, celY, celR * 0.15, celX, celY, celR * 3.8);
    if (match.mapType === 'canyon') {
      haloGrad.addColorStop(0, 'rgba(254, 240, 138, 0.92)');
      haloGrad.addColorStop(0.28, 'rgba(251, 146, 60, 0.42)');
      haloGrad.addColorStop(1, 'rgba(251, 146, 60, 0)');
    } else if (match.mapType === 'twinpeaks') {
      haloGrad.addColorStop(0, 'rgba(245, 208, 254, 0.85)');
      haloGrad.addColorStop(0.3, 'rgba(192, 132, 252, 0.36)');
      haloGrad.addColorStop(1, 'rgba(139, 92, 246, 0)');
    } else if (match.mapType === 'mountains') {
      haloGrad.addColorStop(0, 'rgba(241, 245, 249, 0.92)');
      haloGrad.addColorStop(0.28, 'rgba(125, 211, 252, 0.32)');
      haloGrad.addColorStop(1, 'rgba(56, 189, 248, 0)');
    } else {
      haloGrad.addColorStop(0, 'rgba(254, 249, 195, 0.95)');
      haloGrad.addColorStop(0.28, 'rgba(253, 224, 71, 0.34)');
      haloGrad.addColorStop(1, 'rgba(253, 224, 71, 0)');
    }
    ctx.fillStyle = haloGrad;
    ctx.beginPath();
    ctx.arc(celX, celY, celR * 3.8, 0, Math.PI * 2);
    ctx.fill();

    // Crisp core disc
    ctx.fillStyle =
      match.mapType === 'mountains'
        ? 'rgba(248, 250, 252, 0.94)'
        : match.mapType === 'twinpeaks'
        ? 'rgba(250, 232, 255, 0.9)'
        : 'rgba(254, 249, 195, 0.95)';
    ctx.beginPath();
    ctx.arc(celX, celY, celR * 0.52, 0, Math.PI * 2);
    ctx.fill();

    // Drifting Layered Clouds (driven subtly by wind!)
    const windDrift = ((nowMs * 0.008 * ((match.wind || 0) * 0.35 + 0.4)) % (viewCssW + 260));
    const cloudColor =
      match.mapType === 'canyon'
        ? 'rgba(253, 186, 116, 0.14)'
        : match.mapType === 'twinpeaks'
        ? 'rgba(216, 180, 254, 0.12)'
        : 'rgba(241, 245, 249, 0.16)';
    ctx.fillStyle = cloudColor;
    for (let ci = 0; ci < 5; ci++) {
      let cx = ((ci * 240 + windDrift - app.camera.x * 0.08) % (viewCssW + 260));
      if (cx < -130) cx += viewCssW + 260;
      const cy = viewCssH * (0.14 + (ci % 3) * 0.095);
      const cw = 52 + (ci % 3) * 22;
      ctx.beginPath();
      ctx.ellipse(cx, cy, cw, cw * 0.28, 0, 0, Math.PI * 2);
      ctx.ellipse(cx - cw * 0.42, cy + 4, cw * 0.62, cw * 0.22, 0, 0, Math.PI * 2);
      ctx.ellipse(cx + cw * 0.44, cy + 5, cw * 0.56, cw * 0.21, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    // Center world horizontally if ultrawide monitor is wider than WORLD_WIDTH
    let extraMarginPx = 0;
    if (visWorldW > Engine.WORLD_WIDTH) {
      extraMarginPx = (viewCssW - Engine.WORLD_WIDTH * scale) * 0.5;
    }

    const shakeX = app.camera.shake ? (Math.random() * 2 - 1) * app.camera.shake : 0;
    const shakeY = app.camera.shake ? (Math.random() * 2 - 1) * app.camera.shake : 0;

    // 2. Dual-Layer Parallax Distant Mountain Ridges with Atmospheric Depth
    ctx.save();
    // Far ridge (slower parallax, lighter atmospheric haze)
    ctx.fillStyle =
      match.mapType === 'canyon'
        ? 'rgba(67, 20, 7, 0.34)'
        : match.mapType === 'twinpeaks'
        ? 'rgba(59, 7, 100, 0.42)'
        : 'rgba(15, 23, 42, 0.28)';
    ctx.beginPath();
    ctx.moveTo(0, viewCssH);
    for (let sx = 0; sx <= viewCssW + 24; sx += 24) {
      const wx = sx / scale + app.camera.x * 0.18;
      const py = (475 + Math.sin(wx * 0.0021 + 1.2) * 115 + Math.cos(wx * 0.0048) * 48) * scale;
      ctx.lineTo(sx, py);
    }
    ctx.lineTo(viewCssW, viewCssH);
    ctx.closePath();
    ctx.fill();

    // Mid ridge (deeper contrast + subtle horizon glow rim)
    ctx.fillStyle =
      match.mapType === 'canyon'
        ? 'rgba(45, 14, 10, 0.48)'
        : match.mapType === 'twinpeaks'
        ? 'rgba(24, 10, 44, 0.52)'
        : 'rgba(15, 23, 42, 0.46)';
    ctx.beginPath();
    ctx.moveTo(0, viewCssH);
    for (let sx = 0; sx <= viewCssW + 24; sx += 24) {
      const wx = sx / scale + app.camera.x * 0.38;
      const py = (555 + Math.sin(wx * 0.0029) * 92 + Math.cos(wx * 0.0067) * 42) * scale;
      ctx.lineTo(sx, py);
    }
    ctx.lineTo(viewCssW, viewCssH);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    // Enter World Coordinate Space (Fixed Vertical Height = 0..900!)
    ctx.save();
    ctx.translate(extraMarginPx + shakeX, shakeY);
    ctx.scale(scale, scale);
    ctx.translate(-app.camera.x, 0);

    const xStart = Math.max(0, Math.floor(app.camera.x - 20));
    const xEnd = Math.min(Engine.WORLD_WIDTH, Math.ceil(app.camera.x + visWorldW + 20));

    // 3. Wind Particles in Sky (sleek angled streaks when wind is strong)
    const windVal = match.wind || 0;
    ctx.strokeStyle =
      match.mapType === 'twinpeaks'
        ? 'rgba(253, 186, 116, 0.42)'
        : 'rgba(255, 255, 255, 0.36)';
    ctx.fillStyle =
      match.mapType === 'twinpeaks'
        ? 'rgba(253, 186, 116, 0.45)'
        : 'rgba(255, 255, 255, 0.38)';
    for (const wf of app.windFlakes) {
      if (wf.x < xStart || wf.x > xEnd) continue;
      if (Math.abs(windVal) >= 4) {
        ctx.lineWidth = Math.max(1.2, wf.r * 0.7);
        ctx.beginPath();
        ctx.moveTo(wf.x, wf.y);
        ctx.lineTo(wf.x - windVal * 1.4, wf.y - 3);
        ctx.stroke();
      } else {
        ctx.beginPath();
        ctx.arc(wf.x, wf.y, wf.r, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // 4. Deep Water / Lava Back Layer
    ctx.fillStyle = theme.water;
    ctx.globalAlpha = 0.58;
    ctx.fillRect(xStart, Engine.WATER_LEVEL, xEnd - xStart, Engine.WORLD_HEIGHT - Engine.WATER_LEVEL);
    ctx.globalAlpha = 1;

    // 5. Destructible Terrain Polygon + Geological Strata + Top Crust Highlight
    const terrain = match.terrain;
    const soilGrad = ctx.createLinearGradient(0, 260, 0, Engine.WORLD_HEIGHT);
    soilGrad.addColorStop(0, theme.soilTop);
    soilGrad.addColorStop(0.55, theme.soilBot);
    soilGrad.addColorStop(1, '#090d16');

    ctx.save();
    ctx.beginPath();
    ctx.moveTo(xStart, Engine.WORLD_HEIGHT);
    for (let x = xStart; x <= xEnd; x += 2) {
      ctx.lineTo(x, terrain[x]);
    }
    ctx.lineTo(xEnd, terrain[xEnd]);
    ctx.lineTo(xEnd, Engine.WORLD_HEIGHT);
    ctx.closePath();
    ctx.fillStyle = soilGrad;
    ctx.fill();

    // Subtle geological strata contours clipped inside the destructible terrain
    ctx.clip();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.065)';
    ctx.lineWidth = 10;
    for (let band = 0; band < 4; band++) {
      const yOff = 54 + band * 88;
      ctx.beginPath();
      for (let x = xStart; x <= xEnd; x += 24) {
        const sy = terrain[x] + yOff + Math.sin(x * 0.012 + band * 1.9) * 14;
        if (x === xStart) ctx.moveTo(x, sy);
        else ctx.lineTo(x, sy);
      }
      ctx.stroke();
    }
    // Deep subsurface dark shadow right under top crust
    ctx.beginPath();
    for (let x = xStart; x <= xEnd; x += 4) {
      if (x === xStart) ctx.moveTo(x, terrain[x] + 15);
      else ctx.lineTo(x, terrain[x] + 15);
    }
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.28)';
    ctx.lineWidth = 12;
    ctx.stroke();
    ctx.restore();

    // Top Crust Stroke (Grass / Snow / Sand / Obsidian) + Sunlit Rim Highlight
    ctx.beginPath();
    for (let x = xStart; x <= xEnd; x += 2) {
      if (x === xStart) ctx.moveTo(x, terrain[x] + 5);
      else ctx.lineTo(x, terrain[x] + 5);
    }
    ctx.strokeStyle = theme.crustSub;
    ctx.lineWidth = 10;
    ctx.lineJoin = 'round';
    ctx.stroke();

    ctx.beginPath();
    for (let x = xStart; x <= xEnd; x += 2) {
      if (x === xStart) ctx.moveTo(x, terrain[x] + 1);
      else ctx.lineTo(x, terrain[x] + 1);
    }
    ctx.strokeStyle = theme.crust;
    ctx.lineWidth = 5.5;
    ctx.stroke();

    ctx.beginPath();
    for (let x = xStart; x <= xEnd; x += 3) {
      if (x === xStart) ctx.moveTo(x, terrain[x] - 0.8);
      else ctx.lineTo(x, terrain[x] - 0.8);
    }
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.36)';
    ctx.lineWidth = 1.6;
    ctx.stroke();

    // 6. Practice Targets (if 1P Practice Mode)
    if (match.isPractice && match.practiceTargets) {
      for (const tgt of match.practiceTargets) {
        drawPracticeBullseye(ctx, tgt, nowMs);
      }
    }

    // 7. Alive Tanks + Aiming Reticle
    const activePlayer = getActivePlayer();
    for (let i = 0; i < match.players.length; i++) {
      const p = match.players[i];
      if (!p.alive) continue;
      const isTurn = i === match.turnIndex && match.status === 'playing';
      drawTank(ctx, p, terrain, isTurn, nowMs);
    }

    // 8. Active Flying Projectile + Weapon-Specific Trail (Distinct Silhouette per Shell Type!)
    if (app.activeShell && (app.activeShell.trail.length > 0 || app.activeShell.isScattered)) {
      drawActiveProjectile(ctx, app.activeShell, nowMs);
    }

    // 9. Explosion Shockwaves & Particles
    for (const ex of app.explosions) {
      const t = ex.age / ex.dur;
      const r = ex.maxR * Math.pow(t, 0.45);
      const alpha = Math.max(0, 1 - t);
      const grad = ctx.createRadialGradient(ex.x, ex.y, 0, ex.x, ex.y, r);

      if (ex.kind === 'teleport') {
        grad.addColorStop(0, `rgba(236, 254, 255, ${alpha})`);
        grad.addColorStop(0.45, `rgba(34, 211, 238, ${alpha * 0.85})`);
        grad.addColorStop(0.8, `rgba(168, 85, 247, ${alpha * 0.55})`);
        grad.addColorStop(1, 'rgba(139, 92, 246, 0)');
      } else if (ex.kind === 'power') {
        grad.addColorStop(0, `rgba(255, 255, 255, ${alpha})`);
        grad.addColorStop(0.35, `rgba(254, 240, 138, ${alpha * 0.95})`);
        grad.addColorStop(0.68, `rgba(239, 68, 68, ${alpha * 0.85})`);
        grad.addColorStop(1, 'rgba(153, 27, 27, 0)');
      } else {
        grad.addColorStop(0, `rgba(254, 249, 195, ${alpha})`);
        grad.addColorStop(0.5, `rgba(249, 115, 22, ${alpha * 0.8})`);
        grad.addColorStop(1, 'rgba(239, 68, 68, 0)');
      }

      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(ex.x, ex.y, r, 0, Math.PI * 2);
      ctx.fill();

      // Expanding crisp outer shockwave ring for Power Bomb & Teleport Warp
      if (ex.kind === 'power' || ex.kind === 'teleport') {
        ctx.save();
        ctx.strokeStyle =
          ex.kind === 'teleport'
            ? `rgba(103, 232, 249, ${alpha * 0.9})`
            : `rgba(254, 240, 138, ${alpha * 0.9})`;
        ctx.lineWidth = ex.kind === 'power' ? 4 : 2.8;
        ctx.beginPath();
        ctx.arc(ex.x, ex.y, r * 1.14, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
    }

    for (const pt of app.particles) {
      ctx.globalAlpha = Math.max(0, pt.life / pt.maxLife);
      ctx.fillStyle = pt.color;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, pt.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    // 10. Foreground Animated Water / Magma Surface Waves with Specular Crest
    ctx.beginPath();
    ctx.moveTo(xStart, Engine.WORLD_HEIGHT);
    for (let x = xStart; x <= xEnd; x += 16) {
      const waveY = Engine.WATER_LEVEL + Math.sin(x * 0.03 + nowMs * 0.004) * 3.5;
      ctx.lineTo(x, waveY);
    }
    ctx.lineTo(xEnd, Engine.WORLD_HEIGHT);
    ctx.closePath();
    const waterGrad = ctx.createLinearGradient(0, Engine.WATER_LEVEL - 4, 0, Engine.WORLD_HEIGHT);
    waterGrad.addColorStop(0, theme.water);
    waterGrad.addColorStop(1, '#020617');
    ctx.fillStyle = waterGrad;
    ctx.globalAlpha = 0.78;
    ctx.fill();
    ctx.globalAlpha = 1;

    ctx.beginPath();
    for (let x = xStart; x <= xEnd; x += 16) {
      const waveY = Engine.WATER_LEVEL + Math.sin(x * 0.03 + nowMs * 0.004) * 3.5;
      if (x === xStart) ctx.moveTo(x, waveY);
      else ctx.lineTo(x, waveY);
    }
    ctx.strokeStyle =
      match.mapType === 'twinpeaks'
        ? 'rgba(253, 224, 71, 0.72)'
        : 'rgba(186, 230, 253, 0.65)';
    ctx.lineWidth = 2.4;
    ctx.stroke();

    // 11. Floating Damage / Heal Popups (clamped horizontally inside screen bounds so text never clips)
    ctx.textAlign = 'center';
    const popupFontPx = isSmartphoneScreen() ? Math.round(Engine.clamp(14 / Math.max(0.24, scale), 20, 36)) : 22;
    ctx.font = `900 ${popupFontPx}px Pretendard, Malgun Gothic, sans-serif`;
    for (const ft of app.floatingTexts) {
      const alpha = Math.max(0, 1 - ft.age / ft.dur);
      ctx.globalAlpha = alpha;
      const halfTxtW = ctx.measureText(ft.text).width * 0.5 + 8;
      const minPopupX = Math.max(halfTxtW, app.camera.x + halfTxtW);
      const maxPopupX = Math.min(Engine.WORLD_WIDTH - halfTxtW, app.camera.x + visWorldW - halfTxtW);
      const drawPopupX = maxPopupX >= minPopupX ? Engine.clamp(ft.x, minPopupX, maxPopupX) : ft.x;
      ctx.lineWidth = isSmartphoneScreen() ? 4.5 : 4;
      ctx.strokeStyle = 'rgba(0,0,0,0.88)';
      ctx.strokeText(ft.text, drawPopupX, ft.y);
      ctx.fillStyle = ft.color;
      ctx.fillText(ft.text, drawPopupX, ft.y);
    }
    ctx.globalAlpha = 1;

    ctx.restore(); // Exit World Space

    // 12. Off-Screen Opponent Edge Pointers (crucial for Smartphone Horizontal Scroll!)
    drawOffscreenEnemyPointers(ctx, match, activePlayer, scale, extraMarginPx);

    ctx.restore();
  }

  // Distinct Flying Projectile & Trail Renderer per Shell Type ('normal' | 'double' | 'power' | 'teleport')
  function drawActiveProjectile(ctx, sh, nowMs) {
    if (sh.isScattered && sh.subShells && sh.subShells.length > 0) {
      for (const sub of sh.subShells) {
        if (sub.done || !sub.trail || sub.trail.length === 0) continue;
        drawSingleProjectileBody(
          ctx,
          sub.trail,
          sub.head || sub.trail[sub.trail.length - 1],
          sh.weaponId || 'normal',
          sub.subIndex + 1,
          0.76,
          nowMs
        );
      }
      return;
    }

    const trail = sh.trail;
    const head = sh.head || (trail && trail[trail.length - 1]);
    if (!head || !trail) return;
    drawSingleProjectileBody(ctx, trail, head, sh.weaponId || 'normal', sh.shotNumber || 1, 1.0, nowMs);
  }

  function drawSingleProjectileBody(ctx, trail, head, wpn, shotNumber, scaleMult, nowMs) {
    const baseScale = isSmartphoneScreen()
      ? Engine.clamp(getMobileTankBoost() * 0.86, 1.28, 1.58)
      : 1.15;
    const pScale = baseScale * (scaleMult || 1.0);

    ctx.save();

    // ==========================================
    // 1. WEAPON-SPECIFIC FLIGHT TRAIL
    // ==========================================
    if (wpn === 'teleport') {
      // Teleport Orb Trail: Alternating Neon Cyan & Electric Violet Dimensional Portal Rings!
      for (let i = 0; i < trail.length; i += 2) {
        const pt = trail[i];
        const ratio = (i + 1) / trail.length;
        ctx.save();
        ctx.translate(pt.x, pt.y);
        ctx.rotate((pt.angle || 0) + i * 0.35);
        ctx.strokeStyle =
          i % 4 === 0
            ? `rgba(34, 211, 238, ${ratio * 0.82})`
            : `rgba(192, 132, 252, ${ratio * 0.78})`;
        ctx.lineWidth = (1.4 + ratio * 1.4) * pScale * 0.8;
        ctx.beginPath();
        ctx.ellipse(0, 0, (2.5 + ratio * 6.5) * pScale * 0.85, (1.4 + ratio * 3.8) * pScale * 0.85, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
    } else if (wpn === 'power') {
      // Heavy High-Explosive Nuke Trail: Thick Dark Charcoal Smoke + Expanding Fiery Magma Shock Rings!
      for (let i = 0; i < trail.length; i++) {
        const pt = trail[i];
        const ratio = (i + 1) / trail.length;
        ctx.fillStyle =
          ratio > 0.68
            ? `rgba(239, 68, 68, ${ratio * 0.65})`
            : `rgba(30, 41, 59, ${ratio * 0.58})`;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, (3.2 + (1 - ratio) * 5.5) * pScale * 0.85, 0, Math.PI * 2);
        ctx.fill();

        if (i % 5 === 0) {
          ctx.strokeStyle = `rgba(250, 204, 21, ${ratio * 0.72})`;
          ctx.lineWidth = 1.8;
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, (5 + (1 - ratio) * 7) * pScale * 0.82, 0, Math.PI * 2);
          ctx.stroke();
        }
      }
    } else if (wpn === 'double') {
      // Double-Shot Rocket Trail: Crisp Twin Parallel Supersonic Jet Contrails!
      const offset = 3.4 * pScale;
      for (const side of [-1, 1]) {
        ctx.beginPath();
        for (let i = 0; i < trail.length; i++) {
          const pt = trail[i];
          const nx = -Math.sin(pt.angle || 0) * offset * side;
          const ny = Math.cos(pt.angle || 0) * offset * side;
          if (i === 0) ctx.moveTo(pt.x + nx, pt.y + ny);
          else ctx.lineTo(pt.x + nx, pt.y + ny);
        }
        ctx.strokeStyle = side < 0 ? 'rgba(56, 189, 248, 0.78)' : 'rgba(251, 146, 60, 0.82)';
        ctx.lineWidth = 2.4 * pScale * 0.85;
        ctx.lineCap = 'round';
        ctx.stroke();
      }
      // Bright inner jet sparks
      for (let i = Math.max(0, trail.length - 10); i < trail.length; i += 2) {
        const pt = trail[i];
        const ratio = (i + 1) / trail.length;
        ctx.fillStyle = `rgba(254, 240, 138, ${ratio * 0.8})`;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, 2.2 * pScale * 0.85, 0, Math.PI * 2);
        ctx.fill();
      }
    } else {
      // Normal Cannon Shell Trail: Classic Artillery White-Gray Propellant Smoke Puffs
      for (let i = 0; i < trail.length; i++) {
        const pt = trail[i];
        const ratio = (i + 1) / trail.length;
        ctx.fillStyle =
          ratio > 0.78
            ? `rgba(251, 191, 36, ${ratio * 0.62})`
            : `rgba(226, 232, 240, ${ratio * 0.5})`;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, (1.8 + ratio * 3.8) * pScale * 0.85, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // ==========================================
    // 2. WEAPON-SPECIFIC PROJECTILE HEAD BODY
    // ==========================================
    ctx.translate(head.x, head.y);

    if (wpn === 'teleport') {
      // === TELEPORT ORB: Spinning Dual-Ring Dimensional Warp Gyroscope ===
      ctx.scale(pScale, pScale);
      const spin = (nowMs || 0) * 0.011;

      // Outer warp glow
      const aura = ctx.createRadialGradient(0, 0, 1, 0, 0, 15);
      aura.addColorStop(0, 'rgba(236, 254, 255, 0.95)');
      aura.addColorStop(0.5, 'rgba(34, 211, 238, 0.55)');
      aura.addColorStop(1, 'rgba(168, 85, 247, 0)');
      ctx.fillStyle = aura;
      ctx.beginPath();
      ctx.arc(0, 0, 15, 0, Math.PI * 2);
      ctx.fill();

      // Tilted Orbital Ring 1 (Neon Cyan)
      ctx.save();
      ctx.rotate(spin);
      ctx.strokeStyle = '#22d3ee';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.ellipse(0, 0, 12.5, 4.8, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();

      // Counter-Rotating Orbital Ring 2 (Electric Violet)
      ctx.save();
      ctx.rotate(-spin * 1.25 + Math.PI * 0.38);
      ctx.strokeStyle = '#c084fc';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.ellipse(0, 0, 12.5, 4.8, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();

      // Spinning 4-point Star / Quantum Diamond Core
      ctx.save();
      ctx.rotate(spin * 1.8);
      ctx.fillStyle = '#ffffff';
      ctx.strokeStyle = '#0891b2';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(0, -6.5);
      ctx.lineTo(4.2, 0);
      ctx.lineTo(0, 6.5);
      ctx.lineTo(-4.2, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    } else if (wpn === 'power') {
      // === HIGH-EXPLOSIVE POWER BOMB: Giant Bulbous "Fat-Man" Heavy Warhead ===
      ctx.rotate(head.angle || 0);
      ctx.scale(pScale, pScale);

      // Pulsing danger red shock aura
      const pulse = 1 + Math.sin((nowMs || 0) * 0.025) * 0.14;
      ctx.fillStyle = 'rgba(239, 68, 68, 0.28)';
      ctx.beginPath();
      ctx.arc(0, 0, 16 * pulse, 0, Math.PI * 2);
      ctx.fill();

      // Rear boxy bomb stabilizer tail assembly
      ctx.fillStyle = '#475569';
      ctx.strokeStyle = '#090d16';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(-16, -8.5);
      ctx.lineTo(-9, -5.5);
      ctx.lineTo(-9, 5.5);
      ctx.lineTo(-16, 8.5);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Fat armored charcoal warhead body
      ctx.fillStyle = '#1e293b';
      ctx.beginPath();
      ctx.ellipse(0, 0, 12.5, 8.8, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Vivid Yellow Hazard Warning Band around belly
      ctx.fillStyle = '#facc15';
      ctx.fillRect(-3.5, -8.2, 6.5, 16.4);
      ctx.strokeRect(-3.5, -8.2, 6.5, 16.4);

      // Glowing Red-Hot Armed Nose Fuse
      ctx.fillStyle = '#ef4444';
      ctx.beginPath();
      ctx.arc(10.5, 0, 4.2, -Math.PI * 0.5, Math.PI * 0.5);
      ctx.fill();
      ctx.stroke();

      // Blinking White-Yellow Fuse Tip Spark
      ctx.fillStyle = '#fef08a';
      ctx.beginPath();
      ctx.arc(13.5, 0, 2.2 * pulse, 0, Math.PI * 2);
      ctx.fill();

      // Center Hazard Core Dot
      ctx.fillStyle = '#dc2626';
      ctx.beginPath();
      ctx.arc(-0.2, 0, 2.5, 0, Math.PI * 2);
      ctx.fill();
    } else if (wpn === 'double') {
      // === DOUBLE-SHOT MISSILE: Sleek Winged Supersonic Guided Rocket ===
      ctx.rotate(head.angle || 0);
      ctx.scale(pScale, pScale);

      // Flickering Jet Thruster Flame at Rear Nozzle
      const jetLen = 10 + Math.sin((nowMs || 0) * 0.06) * 4;
      ctx.fillStyle = '#f97316';
      ctx.beginPath();
      ctx.moveTo(-11, -3.4);
      ctx.lineTo(-11 - jetLen, 0);
      ctx.lineTo(-11, 3.4);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = '#fef08a';
      ctx.beginPath();
      ctx.moveTo(-11, -1.8);
      ctx.lineTo(-11 - jetLen * 0.62, 0);
      ctx.lineTo(-11, 1.8);
      ctx.closePath();
      ctx.fill();

      ctx.strokeStyle = '#090d16';
      ctx.lineWidth = 1.6;

      // Swept Delta Rear Tail Fins (Top & Bottom)
      ctx.fillStyle = '#dc2626';
      ctx.beginPath();
      ctx.moveTo(-11, -3.5);
      ctx.lineTo(-14, -8.5);
      ctx.lineTo(-5, -3.5);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(-11, 3.5);
      ctx.lineTo(-14, 8.5);
      ctx.lineTo(-5, 3.5);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Slender White-Silver Rocket Fuselage
      ctx.fillStyle = '#f8fafc';
      ctx.beginPath();
      ctx.roundRect(-11, -3.6, 17, 7.2, 2);
      ctx.fill();
      ctx.stroke();

      // Cyan/Blue Tactical Stripe (1st vs 2nd shot accent)
      ctx.fillStyle = shotNumber === 2 ? '#a855f7' : '#0ea5e9';
      ctx.fillRect(-3, -3.2, 4.5, 6.4);

      // Sharp Pointed Scarlet Nose Cone
      ctx.fillStyle = '#ef4444';
      ctx.beginPath();
      ctx.moveTo(6, -3.8);
      ctx.lineTo(15.5, 0);
      ctx.lineTo(6, 3.8);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else {
      // === NORMAL SHELL: Classic Pointed Brass & Gunmetal Artillery Projectile ===
      ctx.rotate(head.angle || 0);
      ctx.scale(pScale, pScale);

      // Subtle hot base tracer glow
      ctx.fillStyle = 'rgba(251, 146, 60, 0.75)';
      ctx.beginPath();
      ctx.arc(-8.5, 0, 3.2, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = '#090d16';
      ctx.lineWidth = 1.7;

      // Cylindrical Gunmetal Shell Casing
      ctx.fillStyle = '#475569';
      ctx.beginPath();
      ctx.roundRect(-8, -4.2, 9.5, 8.4, 2);
      ctx.fill();
      ctx.stroke();

      // Copper/Gold Driving Band
      ctx.fillStyle = '#f59e0b';
      ctx.fillRect(-2, -4.1, 3, 8.2);

      // Pointed Ogive Steel-Gold Warhead Tip
      ctx.fillStyle = '#fde047';
      ctx.beginPath();
      ctx.moveTo(1.5, -4.2);
      ctx.quadraticCurveTo(8.5, -3.6, 11.5, 0);
      ctx.quadraticCurveTo(8.5, 3.6, 1.5, 4.2);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }

    ctx.restore();
  }

  function drawPracticeBullseye(ctx, tgt, nowMs) {
    const bob = Math.sin(nowMs * 0.004 + tgt.slotIdx) * 5;
    const cy = tgt.y + bob;
    const r = tgt.radius;

    ctx.save();
    // Stand pole
    ctx.strokeStyle = '#94a3b8';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(tgt.x, cy + r);
    ctx.lineTo(tgt.x, tgt.y + 30);
    ctx.stroke();

    const rings = [
      { rad: r, col: '#ef4444' },
      { rad: r * 0.68, col: '#ffffff' },
      { rad: r * 0.36, col: '#ef4444' }
    ];
    for (const rg of rings) {
      ctx.fillStyle = rg.col;
      ctx.beginPath();
      ctx.arc(tgt.x, cy, rg.rad, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // Draw distinct metallic barrel per tankType ('cannon' | 'duke' | 'multi' | 'laser')
  function drawTankBarrelByType(ctx, tankType, color, colorLight, nowMs) {
    const len = Engine.BARREL_LENGTH;
    ctx.strokeStyle = '#090d16';
    ctx.lineWidth = 1.9;

    const steelGrad = ctx.createLinearGradient(0, -8, 0, 8);
    steelGrad.addColorStop(0, '#f8fafc');
    steelGrad.addColorStop(0.42, '#cbd5e1');
    steelGrad.addColorStop(0.75, '#64748b');
    steelGrad.addColorStop(1, '#334155');

    const muzzleGrad = ctx.createLinearGradient(0, -9, 0, 9);
    muzzleGrad.addColorStop(0, colorLight || color);
    muzzleGrad.addColorStop(0.55, color);
    muzzleGrad.addColorStop(1, '#1e293b');

    if (tankType === 'duke') {
      // Heavy Duke: Twin armored siege barrels + recoil jacket + heavy muzzle brake
      ctx.fillStyle = '#334155';
      ctx.beginPath();
      ctx.roundRect(-2, -9, 15, 18, 3);
      ctx.fill();
      ctx.stroke();

      // Upper & lower metallic barrels
      ctx.fillStyle = steelGrad;
      ctx.beginPath();
      ctx.roundRect(6, -7.4, len - 1, 6.2, 2);
      ctx.roundRect(6, 1.2, len - 1, 6.2, 2);
      ctx.fill();
      ctx.stroke();

      // Cooling vent slits
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(15, -5.5, 4, 2);
      ctx.fillRect(15, 3.2, 4, 2);

      // Flared siege muzzle block with amber accent
      ctx.fillStyle = muzzleGrad;
      ctx.beginPath();
      ctx.roundRect(len - 3, -9.2, 8.5, 18.4, 2.4);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#fde047';
      ctx.fillRect(len + 1.5, -7.2, 2, 14.4);
    } else if (tankType === 'multi') {
      // Crater Multi: Armored 3-tube rocket pod + hazard stripe + glowing warhead cones
      const podGrad = ctx.createLinearGradient(0, -9, 0, 9);
      podGrad.addColorStop(0, '#64748b');
      podGrad.addColorStop(0.45, '#334155');
      podGrad.addColorStop(1, '#0f172a');
      ctx.fillStyle = podGrad;
      ctx.beginPath();
      ctx.roundRect(0, -9, len - 2, 18, 4);
      ctx.fill();
      ctx.stroke();

      // Metallic trim & caution band
      ctx.fillStyle = color;
      ctx.fillRect(5, -7.8, 6.5, 15.6);
      ctx.fillStyle = '#fde047';
      ctx.fillRect(12.5, -7.8, 2.2, 15.6);

      // 3 glowing rocket warhead tips peeking out
      const ys = [-5.2, 0, 5.2];
      for (const wy of ys) {
        ctx.fillStyle = '#fb923c';
        ctx.beginPath();
        ctx.arc(len - 1.5, wy, 2.8, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#fef08a';
        ctx.beginPath();
        ctx.arc(len - 0.8, wy - 0.6, 1.1, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (tankType === 'laser') {
      // Speed Laser: Long futuristic twin-prong railgun with pulsing plasma core
      const longLen = len + 6;
      const pulse = 0.65 + 0.35 * Math.sin((nowMs || 0) * 0.012);

      // Outer plasma glow
      ctx.strokeStyle = `rgba(34, 211, 238, ${0.42 * pulse})`;
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.moveTo(4, 0);
      ctx.lineTo(longLen, 0);
      ctx.stroke();

      // Inner incandescent beam
      ctx.strokeStyle = '#e0f2fe';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(4, 0);
      ctx.lineTo(longLen, 0);
      ctx.stroke();

      // Top & bottom electromagnetic rails
      ctx.strokeStyle = '#090d16';
      ctx.lineWidth = 1.5;
      ctx.fillStyle = steelGrad;
      ctx.beginPath();
      ctx.roundRect(2, -6.2, longLen - 2, 3.6, 1.6);
      ctx.roundRect(2, 2.6, longLen - 2, 3.6, 1.6);
      ctx.fill();
      ctx.stroke();

      // Glowing magnetic coil rings
      ctx.fillStyle = muzzleGrad;
      ctx.fillRect(10, -7, 3.6, 14);
      ctx.fillRect(19, -7, 3.6, 14);
      ctx.fillStyle = '#67e8f9';
      ctx.fillRect(11.2, -5.8, 1.2, 11.6);
      ctx.fillRect(20.2, -5.8, 1.2, 11.6);
    } else {
      // Classic Cannon: Bold 3D metallic cylindrical barrel + heavy muzzle brake (matched to other 3 tanks!)
      const cannonLen = len + 2.5;
      ctx.fillStyle = steelGrad;
      ctx.beginPath();
      ctx.roundRect(0, -5.2, cannonLen, 10.4, 3.2);
      ctx.fill();
      ctx.stroke();

      // Specular highlight along top of barrel
      ctx.fillStyle = 'rgba(255, 255, 255, 0.58)';
      ctx.fillRect(3, -3.6, cannonLen - 9.5, 1.6);

      ctx.fillStyle = muzzleGrad;
      ctx.beginPath();
      ctx.roundRect(cannonLen - 6.5, -7.2, 8.2, 14.4, 2.4);
      ctx.fill();
      ctx.stroke();
    }
  }

  // Draw distinct metallic 3D hull, treads/hover-pads, highlights, and turret per tankType
  // Drawn in local tank coordinates where (0,0) is ground contact and +X is forward!
  function drawTankBodyByType(ctx, tankType, color, colorDark, colorLight, nowMs) {
    // Soft grounded shadow under tank
    ctx.fillStyle = 'rgba(2, 6, 23, 0.42)';
    ctx.beginPath();
    ctx.ellipse(0, 0.5, 23, 3.8, 0, 0, Math.PI * 2);
    ctx.fill();

    const hullGrad = ctx.createLinearGradient(0, -24, 0, -6);
    hullGrad.addColorStop(0, colorLight || color);
    hullGrad.addColorStop(0.45, color);
    hullGrad.addColorStop(1, colorDark || color);

    const turretGrad = ctx.createLinearGradient(0, -32, 0, -14);
    turretGrad.addColorStop(0, '#ffffff');
    turretGrad.addColorStop(0.28, colorLight || color);
    turretGrad.addColorStop(0.85, color);
    turretGrad.addColorStop(1, colorDark || color);

    ctx.strokeStyle = '#090d16';
    ctx.lineWidth = 1.9;

    if (tankType === 'duke') {
      // === HEAVY DUKE (Armored Siege Fortress Tank) ===
      // Rear twin chrome exhaust stacks
      ctx.fillStyle = '#475569';
      ctx.beginPath();
      ctx.roundRect(-22.5, -26, 5.2, 12, 2);
      ctx.roundRect(-16.2, -23.5, 4.2, 9.5, 2);
      ctx.fill();
      ctx.stroke();

      // Extra-wide armored caterpillar treads
      ctx.fillStyle = '#0f172a';
      ctx.beginPath();
      ctx.roundRect(-24.5, -11.2, 49, 11.2, 4.2);
      ctx.fill();
      ctx.stroke();

      // 6 metallic road wheels with hubcaps
      for (let wx = -18; wx <= 18; wx += 7.2) {
        ctx.fillStyle = '#64748b';
        ctx.beginPath();
        ctx.arc(wx, -5.2, 3.0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#e2e8f0';
        ctx.beginPath();
        ctx.arc(wx, -5.2, 1.3, 0, Math.PI * 2);
        ctx.fill();
      }

      // Armored side skirt plate with rivets
      ctx.fillStyle = colorDark || color;
      ctx.beginPath();
      ctx.roundRect(-23.5, -12.4, 47, 5.4, 2);
      ctx.fill();
      ctx.stroke();

      // Tall beveled heavy siege hull
      ctx.fillStyle = hullGrad;
      ctx.beginPath();
      ctx.moveTo(-21.5, -11);
      ctx.lineTo(-19, -20.5);
      ctx.lineTo(18.5, -20.5);
      ctx.lineTo(23.5, -11);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Top metallic rim & hazard stripe
      ctx.strokeStyle = 'rgba(255,255,255,0.45)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(-17, -19.2);
      ctx.lineTo(17, -19.2);
      ctx.stroke();

      ctx.fillStyle = '#fbbf24';
      ctx.fillRect(13.5, -18.2, 4.5, 5.2);
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(15.2, -18.2, 1.4, 5.2);

      // Angular composite heavy turret
      ctx.strokeStyle = '#090d16';
      ctx.lineWidth = 1.9;
      ctx.fillStyle = turretGrad;
      ctx.beginPath();
      ctx.moveTo(-14.5, -19.2);
      ctx.lineTo(-10.5, -29.8);
      ctx.lineTo(10.5, -29.8);
      ctx.lineTo(14.5, -19.2);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Turret optic visor
      ctx.fillStyle = '#fef08a';
      ctx.beginPath();
      ctx.roundRect(5.5, -27.2, 5.5, 2.8, 1.2);
      ctx.fill();
    } else if (tankType === 'multi') {
      // === CRATER MULTI (Heavy Artillery & Rocket Carrier) ===
      ctx.fillStyle = '#0f172a';
      ctx.beginPath();
      ctx.roundRect(-22.5, -10.2, 45, 10.2, 5);
      ctx.fill();
      ctx.stroke();

      // Rugged gold-hubbed caterpillar rollers
      for (let wx = -15; wx <= 15; wx += 7.5) {
        ctx.fillStyle = '#d97706';
        ctx.beginPath();
        ctx.arc(wx, -5, 3.0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#fef08a';
        ctx.beginPath();
        ctx.arc(wx, -5, 1.2, 0, Math.PI * 2);
        ctx.fill();
      }

      // Flat armored artillery deck + rear munition pack
      ctx.fillStyle = hullGrad;
      ctx.beginPath();
      ctx.roundRect(-21.5, -16.4, 43, 7.8, 3);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = colorDark || '#334155';
      ctx.beginPath();
      ctx.roundRect(-20.5, -23, 8.8, 7.6, 2.2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#fb923c';
      ctx.fillRect(-19, -21, 5.8, 2);

      // Tall beveled launcher turret dome
      ctx.fillStyle = turretGrad;
      ctx.beginPath();
      ctx.roundRect(-11.5, -29.5, 23, 14.5, 7);
      ctx.fill();
      ctx.stroke();

      // Animated pulsing radar dish beacon on top
      const radarPulse = 0.55 + 0.45 * Math.sin((nowMs || 0) * 0.01);
      ctx.strokeStyle = '#fde047';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-3, -29.5);
      ctx.lineTo(-3, -34.5);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(-3, -35.5, 4.4, Math.PI * 0.15, Math.PI * 0.9);
      ctx.stroke();
      ctx.fillStyle = `rgba(254, 240, 138, ${radarPulse})`;
      ctx.beginPath();
      ctx.arc(-1.8, -35.8, 1.8, 0, Math.PI * 2);
      ctx.fill();
    } else if (tankType === 'laser') {
      // === SPEED LASER (Futuristic Hover-Railgun Tank) ===
      const hoverBob = Math.sin((nowMs || 0) * 0.008) * 1.5;
      const glowPulse = 0.72 + 0.28 * Math.sin((nowMs || 0) * 0.014);
      ctx.save();
      ctx.translate(0, -1.6 + hoverBob);

      // Pulsing plasma hover thrusters underneath
      ctx.fillStyle = `rgba(56, 189, 248, ${0.78 * glowPulse})`;
      ctx.beginPath();
      ctx.ellipse(-11, -1.2, 9, 3.0, 0, 0, Math.PI * 2);
      ctx.ellipse(11, -1.2, 9, 3.0, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(224, 242, 254, 0.92)';
      ctx.beginPath();
      ctx.ellipse(-11, -1.4, 4.5, 1.4, 0, 0, Math.PI * 2);
      ctx.ellipse(11, -1.4, 4.5, 1.4, 0, 0, Math.PI * 2);
      ctx.fill();

      // Sleek sci-fi hover skids with neon cyan edge
      ctx.fillStyle = '#0f172a';
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(-22.5, -4);
      ctx.lineTo(-17.5, -9.2);
      ctx.lineTo(19.5, -9.2);
      ctx.lineTo(24.5, -4);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Forward-swept metallic stealth wedge hull
      ctx.strokeStyle = '#090d16';
      ctx.lineWidth = 1.9;
      ctx.fillStyle = hullGrad;
      ctx.beginPath();
      ctx.moveTo(-21.5, -8.2);
      ctx.lineTo(-15.5, -16.6);
      ctx.lineTo(13.5, -16.6);
      ctx.lineTo(25.5, -9.2);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Energy strip along flank
      ctx.strokeStyle = '#67e8f9';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(-13, -12.4);
      ctx.lineTo(18, -11.4);
      ctx.stroke();

      // Stealth prism turret + glowing cyan optic visor
      ctx.strokeStyle = '#090d16';
      ctx.lineWidth = 1.9;
      ctx.fillStyle = turretGrad;
      ctx.beginPath();
      ctx.moveTo(-12.5, -15.5);
      ctx.lineTo(-5.5, -25.6);
      ctx.lineTo(8.5, -24.6);
      ctx.lineTo(13.5, -15.5);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#22d3ee';
      ctx.beginPath();
      ctx.roundRect(1.5, -22.5, 8, 3.6, 1.5);
      ctx.fill();
      ctx.fillStyle = '#ecfeff';
      ctx.fillRect(3.2, -21.7, 4.5, 1.2);

      ctx.restore();
    } else {
      // === CLASSIC CANNON (Refined Balanced Main Battle Tank — visually sized to match Duke/Crater/Speed!) ===
      // Wide sturdy treads
      ctx.fillStyle = '#0f172a';
      ctx.beginPath();
      ctx.roundRect(-23, -10.8, 46, 10.8, 5.2);
      ctx.fill();
      ctx.stroke();

      // 5 metallic road wheels
      for (let wx = -15; wx <= 15; wx += 7.5) {
        ctx.fillStyle = '#64748b';
        ctx.beginPath();
        ctx.arc(wx, -5.2, 3.0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#e2e8f0';
        ctx.beginPath();
        ctx.arc(wx, -5.2, 1.25, 0, Math.PI * 2);
        ctx.fill();
      }

      // Metallic rounded armored hull + specular highlight + warm LED headlight
      ctx.fillStyle = hullGrad;
      ctx.beginPath();
      ctx.roundRect(-21, -19.2, 42, 11.0, 5.2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = 'rgba(255, 255, 255, 0.38)';
      ctx.beginPath();
      ctx.roundRect(-16, -17.4, 28, 2.4, 1.1);
      ctx.fill();

      ctx.fillStyle = '#fef08a';
      ctx.beginPath();
      ctx.arc(16.2, -13.8, 2.6, 0, Math.PI * 2);
      ctx.fill();

      // Bold hemispherical metallic dome turret + commander hatch + whip antenna
      ctx.fillStyle = turretGrad;
      ctx.beginPath();
      ctx.arc(0, -17.8, 13.6, Math.PI, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Whip antenna on rear turret
      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(-9, -25.2);
      ctx.lineTo(-13.5, -36);
      ctx.stroke();
      ctx.fillStyle = '#38bdf8';
      ctx.beginPath();
      ctx.arc(-13.5, -36, 1.7, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = '#090d16';
      ctx.lineWidth = 1.85;
      ctx.fillStyle = colorDark || color;
      ctx.beginPath();
      ctx.roundRect(-6, -33.2, 10, 3.6, 1.6);
      ctx.fill();
      ctx.stroke();
    }
  }

  function getTankLocalPivotY(tankType) {
    if (tankType === 'duke') return 23;
    if (tankType === 'multi') return 22;
    if (tankType === 'laser') return 19;
    return 20;
  }

  function renderTankCardPreviews() {
    const colors = {
      cannon: { main: '#38bdf8', dark: '#0284c7', light: '#bae6fd' },
      duke: { main: '#fb7185', dark: '#e11d48', light: '#fecdd3' },
      multi: { main: '#fbbf24', dark: '#d97706', light: '#fde68a' },
      laser: { main: '#34d399', dark: '#059669', light: '#a7f3d0' }
    };

    function makeTankPreviewCanvas(tType) {
      const cvs = document.createElement('canvas');
      cvs.width = 148;
      cvs.height = 88;
      cvs.style.width = '74px';
      cvs.style.height = '44px';
      cvs.style.display = 'block';

      const c = cvs.getContext('2d');
      c.scale(2, 2);
      const pal = colors[tType] || colors.cannon;
      const pivY = getTankLocalPivotY(tType);
      const s = tType === 'cannon' ? 0.85 : tType === 'laser' ? 0.83 : 0.82;

      c.save();
      c.translate(33, 40 - pivY * s);
      c.rotate((-28 * Math.PI) / 180);
      c.scale(s, s);
      drawTankBarrelByType(c, tType, pal.main, pal.light, 0);
      c.restore();

      c.save();
      c.translate(33, 40);
      c.scale(s, s);
      drawTankBodyByType(c, tType, pal.main, pal.dark, pal.light, 0);
      c.restore();
      return cvs;
    }

    document.querySelectorAll('#single-tank-grid .tank-card').forEach((card) => {
      const tType = card.getAttribute('data-tank') || 'cannon';
      const icoSpan = card.querySelector('.t-icon');
      if (!icoSpan) return;
      icoSpan.innerHTML = '';
      icoSpan.appendChild(makeTankPreviewCanvas(tType));
    });

    document.querySelectorAll('#guide-tank-cards [data-tank-preview]').forEach((box) => {
      const tType = box.getAttribute('data-tank-preview') || 'cannon';
      box.innerHTML = '';
      box.appendChild(makeTankPreviewCanvas(tType));
    });
  }

  function drawTank(ctx, p, terrain, isActiveTurn, nowMs) {
    const slope = Engine.clamp(Engine.getTerrainSlopeAngle(terrain, p.x), -0.55, 0.55);
    const isMobile = isSmartphoneScreen();
    const worldScale = Math.max(0.24, getWorldScale());
    const visWorldW = viewCssW / worldScale;
    const tankBoost = getMobileTankBoost(); // 1.0 on PC, ~1.48x-1.82x on Smartphone!
    const localPivotY = getTankLocalPivotY(p.tankType);
    const turretOffsetY = localPivotY * tankBoost;

    // Draw Fortress Aiming Arc & Sight Line behind active controllable tank
    if (isActiveTurn && !app.isAnimatingTurn) {
      ctx.save();
      const pivotX = p.x;
      const pivotY = p.y - turretOffsetY;
      const arcR = 56 * (isMobile ? tankBoost * 0.82 : 1);

      // Subtle angle fan
      ctx.strokeStyle = 'rgba(251, 191, 36, 0.32)';
      ctx.lineWidth = isMobile ? 2.6 : 2;
      ctx.setLineDash([5, 5]);
      ctx.beginPath();
      if (p.facing > 0) {
        ctx.arc(pivotX, pivotY, arcR, (-85 * Math.PI) / 180, (-5 * Math.PI) / 180);
      } else {
        ctx.arc(pivotX, pivotY, arcR, (-175 * Math.PI) / 180, (-95 * Math.PI) / 180);
      }
      ctx.stroke();

      // Aiming vector dotted guide
      const rad = (p.angle * Math.PI) / 180;
      const dx = Math.cos(rad) * p.facing;
      const dy = -Math.sin(rad);
      const startR = 28 * tankBoost;
      const endR = (46 + p.power * 0.55) * (isMobile ? tankBoost * 0.85 : 1);
      ctx.strokeStyle = 'rgba(254, 240, 138, 0.85)';
      ctx.lineWidth = isMobile ? 3.2 : 2.5;
      ctx.beginPath();
      ctx.moveTo(pivotX + dx * startR, pivotY + dy * startR);
      ctx.lineTo(pivotX + dx * endR, pivotY + dy * endR);
      ctx.stroke();
      ctx.setLineDash([]);

      // Bouncing Turn Arrow above active tank
      const bounce = Math.sin(nowMs * 0.007) * (5 * (isMobile ? 1.2 : 1));
      const arrowBaseY = p.y - (isMobile ? 46 * tankBoost + 28 : 64) + bounce;
      const arrowSize = isMobile ? 11 : 8;
      ctx.fillStyle = '#fbbf24';
      ctx.beginPath();
      ctx.moveTo(p.x, arrowBaseY);
      ctx.lineTo(p.x - arrowSize, arrowBaseY - arrowSize * 1.55);
      ctx.lineTo(p.x + arrowSize, arrowBaseY - arrowSize * 1.55);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    // 1. Draw Distinct Cannon Barrel in World Angle (scaled by tankBoost on Smartphone)
    const turretBaseX = p.x;
    const turretBaseY = p.y - turretOffsetY;
    const rad = (p.angle * Math.PI) / 180;
    const barrelWorldAngle = Math.atan2(-Math.sin(rad), Math.cos(rad) * p.facing);

    ctx.save();
    ctx.translate(turretBaseX, turretBaseY);
    ctx.rotate(barrelWorldAngle);
    ctx.scale(tankBoost, tankBoost);
    drawTankBarrelByType(ctx, p.tankType, p.color, p.colorLight, nowMs);
    ctx.restore();

    // 2. Draw Distinct Chassis & Turret Tilted with Terrain Slope (anchored at ground p.x, p.y)
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(slope * 0.75);
    ctx.scale(tankBoost * (p.facing < 0 ? -1 : 1), tankBoost);
    drawTankBodyByType(ctx, p.tankType, p.color, p.colorDark, p.colorLight, nowMs);
    ctx.restore();

    // 3. Overhead HP Bar & Nickname Tag (Cleanly sized & horizontally edge-clamped so left/right borders never slice labels!)
    const barW = isMobile ? Math.round(42 * tankBoost * 0.86) : 46;
    const barH = isMobile ? Math.round(5.5 * tankBoost * 0.82) : 6;
    const fontWorldPx = isMobile ? Math.round(Engine.clamp(12 / worldScale, 18, 30)) : 13;
    ctx.font = `800 ${fontWorldPx}px Pretendard, Malgun Gothic, sans-serif`;
    ctx.textAlign = 'center';

    const textW = ctx.measureText(p.nickname).width;
    const pillPadX = isMobile ? fontWorldPx * 0.42 : 6;
    const halfLabelW = Math.max(barW * 0.5 + 3, textW * 0.5 + pillPadX + 3);

    // Keep overhead label safely inside world borders and (when tank is visible on screen) inside left/right screen borders
    let labelCenterX = Engine.clamp(p.x, halfLabelW + 6, Engine.WORLD_WIDTH - halfLabelW - 6);
    const isTankOnScreen = p.x >= app.camera.x - 24 && p.x <= app.camera.x + visWorldW + 24;
    if (isTankOnScreen && visWorldW > halfLabelW * 2 + 16) {
      labelCenterX = Engine.clamp(
        labelCenterX,
        app.camera.x + halfLabelW + 8,
        app.camera.x + visWorldW - halfLabelW - 8
      );
    }

    const bx = labelCenterX - barW * 0.5;
    const by = p.y - (isMobile ? 38 * tankBoost + barH : 44);

    // Keep overhead tank HP bar intact right above the tank!
    ctx.fillStyle = 'rgba(7, 13, 25, 0.86)';
    ctx.fillRect(bx - 1.5, by - 1.5, barW + 3, barH + 3);
    const hpRatio = Engine.clamp(p.hp / p.maxHp, 0, 1);
    ctx.fillStyle = hpRatio > 0.55 ? '#22c55e' : hpRatio > 0.28 ? '#f59e0b' : '#ef4444';
    ctx.fillRect(bx, by, barW * hpRatio, barH);

    // High-contrast bright nickname pill with player team border so nicknames never look dark or hard to read
    const pillH = isMobile ? fontWorldPx * 1.34 : 18;
    const pillY = by - pillH - (isMobile ? 4 : 3.5);
    ctx.fillStyle = 'rgba(15, 34, 66, 0.9)';
    ctx.strokeStyle = isActiveTurn ? '#fbbf24' : p.color;
    ctx.lineWidth = isMobile ? Math.max(1.8, fontWorldPx * 0.09) : 1.4;
    ctx.beginPath();
    ctx.roundRect(labelCenterX - textW * 0.5 - pillPadX, pillY, textW + pillPadX * 2, pillH, pillH * 0.48);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = isActiveTurn ? '#fef08a' : '#ffffff';
    ctx.fillText(p.nickname, labelCenterX, pillY + pillH * 0.76);
  }

  function drawOffscreenEnemyPointers(ctx, match, activePlayer, scale, extraMarginPx) {
    if (!activePlayer) return;
    const isMobile = isSmartphoneScreen();
    let leftIdx = 0;
    let rightIdx = 0;

    for (const p of match.players) {
      if (!p.alive || p.id === activePlayer.id) continue;
      const screenX = extraMarginPx + (p.x - app.camera.x) * scale;
      const distMeters = Math.round(Math.abs(p.x - activePlayer.x));
      const shortNick = isMobile && p.nickname.length > 6 ? `${p.nickname.slice(0, 6)}…` : p.nickname;

      if (screenX < -12) {
        const py = 26 + leftIdx * 26;
        leftIdx++;
        drawEdgeBadge(ctx, 8, py, `◀ ${p.badge} ${shortNick} ${distMeters}m`, p.color, 'left');
      } else if (screenX > viewCssW + 12) {
        const py = 26 + rightIdx * 26;
        rightIdx++;
        drawEdgeBadge(ctx, viewCssW - 8, py, `${p.badge} ${shortNick} ${distMeters}m ▶`, p.color, 'right');
      }
    }
  }

  function drawEdgeBadge(ctx, x, y, label, borderColor, align) {
    ctx.save();
    ctx.font = '800 10.5px Pretendard, Malgun Gothic, sans-serif';
    const maxBadgeW = Math.max(96, Math.floor(viewCssW * 0.45));
    let displayLabel = label;
    while (displayLabel.length > 5 && ctx.measureText(displayLabel).width + 14 > maxBadgeW) {
      displayLabel = displayLabel.slice(0, -2) + '…';
    }
    const tw = Math.min(maxBadgeW, ctx.measureText(displayLabel).width + 14);
    const rx = align === 'left' ? x : x - tw;
    ctx.fillStyle = 'rgba(20, 38, 70, 0.92)';
    ctx.strokeStyle = borderColor;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.roundRect(rx, y - 10.5, tw, 21, 10.5);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(displayLabel, rx + 7, y);
    ctx.restore();
  }

  // Minimap Radar Renderer (Auto-syncs bitmap resolution to actual CSS flex width/height so aspect ratio never stretches!)
  function renderMinimap() {
    const match = app.renderMatch;
    if (!match) return;
    const cssW = minimapCanvas.clientWidth;
    const cssH = minimapCanvas.clientHeight;
    if (cssW > 10 && cssH > 10) {
      const targetW = Math.round(cssW * viewDpr);
      const targetH = Math.round(cssH * viewDpr);
      if (minimapCanvas.width !== targetW || minimapCanvas.height !== targetH) {
        minimapCanvas.width = targetW;
        minimapCanvas.height = targetH;
      }
    }
    const w = minimapCanvas.width;
    const h = minimapCanvas.height;
    if (w < 10 || h < 10) return;

    miniCtx.clearRect(0, 0, w, h);
    miniCtx.fillStyle = '#070d19';
    miniCtx.fillRect(0, 0, w, h);

    // Terrain silhouette
    miniCtx.fillStyle = '#334155';
    miniCtx.beginPath();
    miniCtx.moveTo(0, h);
    const step = 28;
    for (let wx = 0; wx <= Engine.WORLD_WIDTH; wx += step) {
      const mx = (wx / Engine.WORLD_WIDTH) * w;
      const my = (match.terrain[wx] / Engine.WORLD_HEIGHT) * h;
      miniCtx.lineTo(mx, my);
    }
    miniCtx.lineTo(w, h);
    miniCtx.closePath();
    miniCtx.fill();

    // Practice targets
    if (match.isPractice && match.practiceTargets) {
      miniCtx.fillStyle = '#f87171';
      for (const t of match.practiceTargets) {
        const mx = (t.x / Engine.WORLD_WIDTH) * w;
        const my = (t.y / Engine.WORLD_HEIGHT) * h;
        miniCtx.beginPath();
        miniCtx.arc(mx, my, 2.5 * viewDpr, 0, Math.PI * 2);
        miniCtx.fill();
      }
    }

    // Alive tanks
    for (const p of match.players) {
      if (!p.alive) continue;
      const mx = (p.x / Engine.WORLD_WIDTH) * w;
      const my = Math.max(3, (p.y / Engine.WORLD_HEIGHT) * h - 2);
      miniCtx.fillStyle = p.color;
      miniCtx.beginPath();
      miniCtx.arc(mx, my, 3.2 * viewDpr, 0, Math.PI * 2);
      miniCtx.fill();
    }

    // Active shell dot on minimap (color-coded by shell type)
    if (app.activeShell && app.activeShell.trail.length > 0) {
      const hd = app.activeShell.head || app.activeShell.trail[app.activeShell.trail.length - 1];
      const wId = app.activeShell.weaponId;
      miniCtx.fillStyle =
        wId === 'teleport'
          ? '#22d3ee'
          : wId === 'power'
          ? '#ef4444'
          : wId === 'double'
          ? '#fb923c'
          : '#fef08a';
      miniCtx.beginPath();
      miniCtx.arc((hd.x / Engine.WORLD_WIDTH) * w, (hd.y / Engine.WORLD_HEIGHT) * h, 2.8 * viewDpr, 0, Math.PI * 2);
      miniCtx.fill();
    }

    // Current Horizontal Camera Viewport Box
    const visW = Math.min(Engine.WORLD_WIDTH, getVisibleWorldWidth());
    const vx = (app.camera.x / Engine.WORLD_WIDTH) * w;
    const vw = (visW / Engine.WORLD_WIDTH) * w;
    miniCtx.strokeStyle = 'rgba(56, 189, 248, 0.9)';
    miniCtx.lineWidth = Math.max(1.5, 1.5 * viewDpr);
    miniCtx.strokeRect(vx, 1, vw, h - 2);
  }

  // ==========================================
  // Online Multiplayer Networking (WebSocket + Serverless MQTT Fallback)
  // Supports 2~4 Player Dynamic Rooms!
  // ==========================================
  let ws = null;
  let transportMode = 'none'; // 'none' | 'server' | 'serverless'
  let mqttRxBuffer = new Uint8Array(0);
  let mqttPingTimer = null;
  let hostAnnounceTimer = null;

  const TOPIC_LOBBY = 'daepo_fortress_v1/lobby';
  const TOPIC_PEER_PREFIX = 'daepo_fortress_v1/peer/';
  const MQTT_BROKERS = [
    'wss://broker.emqx.io:8084/mqtt',
    'wss://broker.hivemq.com:8884/mqtt'
  ];
  let mqttBrokerIdx = 0;
  let mqttConnectedOnce = false;
  const pendingNetQueue = [];
  const serverlessRooms = new Map();
  let hostedServerlessRoom = null;
  let joinedHostPeerId = null;

  function isNativeAndroidApp() {
    const h = (location.hostname || '').toLowerCase();
    return (
      Boolean(window.TankClashAndroid) ||
      location.protocol === 'file:' ||
      location.protocol === 'capacitor:' ||
      h === 'appassets.androidplatform.net'
    );
  }

  function isStaticCloudHost() {
    if (isNativeAndroidApp()) return true;
    const h = (location.hostname || '').toLowerCase();
    return (
      h.endsWith('.github.io') ||
      h.endsWith('.vercel.app') ||
      h.endsWith('.netlify.app') ||
      h.endsWith('.pages.dev')
    );
  }

  function flushPendingNetQueue() {
    while (pendingNetQueue.length > 0) {
      const item = pendingNetQueue.shift();
      netSend(item);
    }
  }

  function setWsBadge(cls, labelKey) {
    const el = document.getElementById('ws-status-badge');
    if (!el) return;
    el.className = `ws-badge ${cls}`;
    el.textContent = t(labelKey);
  }

  function ensureNetworkConnected() {
    if (ws && (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING)) {
      return;
    }

    setWsBadge('connecting', 'ws_connecting');

    // On GitHub Pages / static cloud hosts, connect directly to Serverless WSS Relay with 0ms delay!
    if (isStaticCloudHost()) {
      connectServerlessMqtt();
      return;
    }

    const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${proto}//${location.host}`;
    let fallbackTriggered = false;

    try {
      ws = new WebSocket(wsUrl);
    } catch (e) {
      connectServerlessMqtt();
      return;
    }

    const fallbackTimer = setTimeout(() => {
      if (!ws || ws.readyState !== WebSocket.OPEN) {
        fallbackTriggered = true;
        try {
          ws.close();
        } catch (e) {}
        connectServerlessMqtt();
      }
    }, 1500);

    ws.onopen = () => {
      if (fallbackTriggered) return;
      clearTimeout(fallbackTimer);
      transportMode = 'server';
      setWsBadge('connected', 'ws_online');
      netSend({
        type: 'set_profile',
        nickname: app.nickname,
        tankType: app.myTankType,
        stats: app.stats
      });
      netSend({ type: 'get_rooms' });
      flushPendingNetQueue();
    };

    ws.onmessage = (ev) => {
      try {
        const msg = JSON.parse(ev.data);
        if (msg.type === 'welcome' && msg.clientId) {
          app.myClientId = msg.clientId;
        }
        handleIncomingNetMessage(msg);
      } catch (e) {}
    };

    ws.onclose = () => {
      if (!fallbackTriggered && transportMode !== 'server') {
        fallbackTriggered = true;
        clearTimeout(fallbackTimer);
        connectServerlessMqtt();
        return;
      }
      setWsBadge('disconnected', 'ws_disconnected');
    };

    ws.onerror = () => {
      if (!fallbackTriggered && transportMode !== 'server') {
        fallbackTriggered = true;
        clearTimeout(fallbackTimer);
        connectServerlessMqtt();
      }
    };
  }

  // Lightweight MQTT over WSS codec for static cloud deployments
  function encodeMqttLen(len) {
    const out = [];
    do {
      let d = len % 128;
      len = Math.floor(len / 128);
      if (len > 0) d |= 0x80;
      out.push(d);
    } while (len > 0);
    return out;
  }

  function encodeMqttStr(str) {
    const u8 = new TextEncoder().encode(str);
    const res = new Uint8Array(2 + u8.length);
    res[0] = (u8.length >> 8) & 0xff;
    res[1] = u8.length & 0xff;
    res.set(u8, 2);
    return res;
  }

  function buildMqttConnect(clientId) {
    const proto = new Uint8Array([0x00, 0x04, 0x4d, 0x51, 0x54, 0x54, 0x04, 0x02, 0x00, 0x3c]);
    const idBytes = encodeMqttStr(clientId);
    const rem = proto.length + idBytes.length;
    const lenB = encodeMqttLen(rem);
    const pkt = new Uint8Array(1 + lenB.length + rem);
    pkt[0] = 0x10;
    pkt.set(lenB, 1);
    pkt.set(proto, 1 + lenB.length);
    pkt.set(idBytes, 1 + lenB.length + proto.length);
    return pkt;
  }

  function buildMqttSub(topic, pid) {
    const tb = encodeMqttStr(topic);
    const rem = 2 + tb.length + 1;
    const lenB = encodeMqttLen(rem);
    const pkt = new Uint8Array(1 + lenB.length + rem);
    pkt[0] = 0x82;
    pkt.set(lenB, 1);
    let o = 1 + lenB.length;
    pkt[o++] = (pid >> 8) & 0xff;
    pkt[o++] = pid & 0xff;
    pkt.set(tb, o);
    pkt[o + tb.length] = 0x00;
    return pkt;
  }

  function buildMqttPub(topic, obj) {
    const tb = encodeMqttStr(topic);
    const pb = new TextEncoder().encode(JSON.stringify(obj));
    const rem = tb.length + pb.length;
    const lenB = encodeMqttLen(rem);
    const pkt = new Uint8Array(1 + lenB.length + rem);
    pkt[0] = 0x30;
    pkt.set(lenB, 1);
    pkt.set(tb, 1 + lenB.length);
    pkt.set(pb, 1 + lenB.length + tb.length);
    return pkt;
  }

  function mqttPub(topic, obj) {
    if (!ws || ws.readyState !== WebSocket.OPEN || transportMode !== 'serverless') return;
    try {
      ws.send(buildMqttPub(topic, obj));
    } catch (e) {}
  }

  function connectServerlessMqtt() {
    transportMode = 'serverless';
    mqttConnectedOnce = false;
    mqttRxBuffer = new Uint8Array(0);
    if (mqttPingTimer) clearInterval(mqttPingTimer);

    const brokerUrl = MQTT_BROKERS[mqttBrokerIdx % MQTT_BROKERS.length];
    try {
      ws = new WebSocket(brokerUrl, 'mqtt');
      ws.binaryType = 'arraybuffer';
    } catch (e) {
      setWsBadge('disconnected', 'ws_offline');
      return;
    }

    ws.onopen = () => {
      ws.send(buildMqttConnect(app.myClientId));
    };

    ws.onmessage = (ev) => {
      const chunk = new Uint8Array(ev.data);
      const merged = new Uint8Array(mqttRxBuffer.length + chunk.length);
      merged.set(mqttRxBuffer, 0);
      merged.set(chunk, mqttRxBuffer.length);
      mqttRxBuffer = merged;
      drainMqttPackets();
    };

    ws.onclose = () => {
      if (!mqttConnectedOnce && mqttBrokerIdx < MQTT_BROKERS.length - 1) {
        mqttBrokerIdx++;
        connectServerlessMqtt();
        return;
      }
      setWsBadge('disconnected', 'ws_offline');
    };
    ws.onerror = () => {
      if (!mqttConnectedOnce && mqttBrokerIdx < MQTT_BROKERS.length - 1) {
        try {
          ws.close();
        } catch (e) {}
      } else {
        setWsBadge('disconnected', 'ws_offline');
      }
    };
  }

  function drainMqttPackets() {
    while (mqttRxBuffer.length >= 2) {
      const type = mqttRxBuffer[0] >> 4;
      let mult = 1;
      let remLen = 0;
      let idx = 1;
      let d = 0;
      do {
        if (idx >= mqttRxBuffer.length) return;
        d = mqttRxBuffer[idx++];
        remLen += (d & 127) * mult;
        mult *= 128;
      } while ((d & 128) !== 0);

      const total = idx + remLen;
      if (mqttRxBuffer.length < total) return;

      const body = mqttRxBuffer.slice(idx, total);
      mqttRxBuffer = mqttRxBuffer.slice(total);

      if (type === 2) {
        mqttConnectedOnce = true;
        setWsBadge('connected', 'ws_online');
        ws.send(buildMqttSub(TOPIC_LOBBY, 1));
        ws.send(buildMqttSub(TOPIC_PEER_PREFIX + app.myClientId, 2));
        mqttPub(TOPIC_LOBBY, { kind: 'discover', fromId: app.myClientId });
        flushPendingNetQueue();

        if (mqttPingTimer) clearInterval(mqttPingTimer);
        mqttPingTimer = setInterval(() => {
          if (ws && ws.readyState === WebSocket.OPEN) {
            ws.send(new Uint8Array([0xc0, 0x00]));
          }
        }, 25000);
      } else if (type === 3) {
        const tLen = (body[0] << 8) | body[1];
        const topic = new TextDecoder().decode(body.slice(2, 2 + tLen));
        const str = new TextDecoder().decode(body.slice(2 + tLen));
        try {
          onServerlessPacket(topic, JSON.parse(str));
        } catch (e) {}
      }
    }
  }

  // Serverless 2~4P Host-Authoritative Relay Handler
  let serverlessWatchdogTimer = null;
  let lastHostSeenAt = Date.now();

  function startServerlessWatchdog() {
    if (serverlessWatchdogTimer) return;
    serverlessWatchdogTimer = setInterval(() => {
      if (transportMode !== 'serverless') return;
      const now = Date.now();

      if (hostedServerlessRoom) {
        const r = hostedServerlessRoom;
        for (const p of [...r.players]) {
          if (p.id === app.myClientId) continue;
          sendToServerlessPeer(p.id, { type: 'host_heartbeat' });
          if (now - (p.lastSeenAt || now) > 9500) {
            handleServerlessPlayerLeave(r, p.id);
          }
        }
      } else if (joinedHostPeerId && joinedHostPeerId !== app.myClientId) {
        mqttPub(TOPIC_PEER_PREFIX + joinedHostPeerId, {
          kind: 'cmd',
          fromId: app.myClientId,
          payload: { type: 'peer_heartbeat' }
        });
        const modalOpen = !document.getElementById('gameover-modal').classList.contains('hidden');
        if ((app.screen === 'game' || modalOpen) && now - lastHostSeenAt > 9500) {
          handleServerlessHostDisconnected();
        }
      }
    }, 3000);
  }

  function clearServerlessRoomTimers(r) {
    if (!r) return;
    if (r.turnTimer) {
      clearTimeout(r.turnTimer);
      r.turnTimer = null;
    }
    if (r.rematchTimer) {
      clearTimeout(r.rematchTimer);
      r.rematchTimer = null;
    }
  }

  function scheduleServerlessTurnTimer(r, extraDelayMs = 0) {
    if (!r) return;
    if (r.turnTimer) {
      clearTimeout(r.turnTimer);
      r.turnTimer = null;
    }
    if (r.status !== 'playing' || !r.match || r.match.status !== 'playing') return;

    const waitMs = TURN_LIMIT_SEC * 1000 + 600 + Math.max(0, extraDelayMs);
    r.turnTimer = setTimeout(() => {
      if (hostedServerlessRoom !== r || r.status !== 'playing' || !r.match) return;
      const active = r.match.players[r.match.turnIndex];
      if (!active || !active.alive) return;
      const spec = Engine.TANK_TYPES[active.tankType] || Engine.TANK_TYPES.cannon;
      const randAng = Engine.clamp(
        Math.round(active.angle + (Math.random() * 16 - 8)),
        spec.minAngle,
        spec.maxAngle
      );
      const randPow = Engine.clamp(Math.round(35 + Math.random() * 50), 15, 95);
      const res = Engine.executeTurnAction(r.match, {
        facing: active.facing,
        angle: randAng,
        power: randPow,
        weapon: 'normal',
        aiNote: '⏰ 30초 제한시간 초과 자동 발사!'
      });
      if (res) {
        resolveServerlessTurnResult(r, res);
      }
    }, waitMs);
  }

  function startServerlessRoomMatch(r) {
    if (!r || r.players.length < 2) return;
    clearServerlessRoomTimers(r);
    r.rematchVotes = new Set();

    r.match = Engine.createMatch({
      mapType: r.mapType,
      players: r.players.map((p, idx) => {
        const useBonus = Boolean(p.bonusSupply);
        p.bonusSupply = false;
        return {
          id: p.id,
          nickname: p.nickname,
          isAi: false,
          tankType: p.tankType || 'cannon',
          bonusSupply: useBonus,
          slotIndex: idx
        };
      })
    });
    r.status = 'playing';

    const exported = Engine.exportMatchState(r.match);
    for (const p of r.players) {
      sendToServerlessPeer(p.id, {
        type: 'match_started',
        myId: p.id,
        roomId: r.id,
        roomTitle: r.title,
        playerCount: r.players.length,
        match: exported
      });
    }
    scheduleServerlessTurnTimer(r, 600);
    announceServerlessRoom();
  }

  function dissolveServerlessPostGameRoom(r, reason, leaverNickname = null, excludePeerId = null) {
    if (!r) return;
    clearServerlessRoomTimers(r);
    if (hostAnnounceTimer) {
      clearInterval(hostAnnounceTimer);
      hostAnnounceTimer = null;
    }
    const members = [...r.players];
    r.players = [];
    r.match = null;
    mqttPub(TOPIC_LOBBY, { kind: 'remove', roomId: r.id });
    serverlessRooms.delete(r.id);
    if (hostedServerlessRoom === r) {
      hostedServerlessRoom = null;
      joinedHostPeerId = null;
    }

    const freshRooms = getFreshServerlessRooms();
    for (const p of members) {
      if (excludePeerId && p.id === excludePeerId) continue;
      sendToServerlessPeer(p.id, {
        type: 'rematch_cancelled',
        reason,
        leaverNickname,
        rooms: freshRooms
      });
    }
  }

  function finalizeServerlessMatch(r) {
    if (!r || !r.match) return;
    clearServerlessRoomTimers(r);

    if (r.players.length <= 1) {
      const survivor = r.players[0];
      if (hostAnnounceTimer) {
        clearInterval(hostAnnounceTimer);
        hostAnnounceTimer = null;
      }
      mqttPub(TOPIC_LOBBY, { kind: 'remove', roomId: r.id });
      serverlessRooms.delete(r.id);
      if (hostedServerlessRoom === r) {
        hostedServerlessRoom = null;
        joinedHostPeerId = null;
      }
      if (survivor) {
        survivor.stats.wins += 1;
        sendToServerlessPeer(survivor.id, {
          type: 'match_forfeit_win',
          leaverNickname: '상대방',
          meStats: survivor.stats,
          rooms: getFreshServerlessRooms()
        });
      }
      return;
    }

    const sorted = [...r.match.players].sort((a, b) => {
      if (a.alive !== b.alive) return a.alive ? -1 : 1;
      if (a.deathOrder !== b.deathOrder) return b.deathOrder - a.deathOrder;
      return b.damageDealt - a.damageDealt;
    });
    const rankings = sorted.map((pl, idx) => ({
      rank: idx + 1,
      id: pl.id,
      nickname: pl.nickname,
      badge: pl.badge,
      kills: pl.kills,
      damageDealt: pl.damageDealt
    }));
    const winnerId = r.match.winnerId;

    r.status = 'post_game';
    r.match = null;
    r.rematchVotes = new Set();

    for (const pl of r.players) {
      const out = !winnerId ? 'draw' : pl.id === winnerId ? 'win' : 'lose';
      if (out === 'win') pl.stats.wins += 1;
      else if (out === 'lose') pl.stats.losses += 1;
      else pl.stats.draws += 1;
      sendToServerlessPeer(pl.id, {
        type: 'match_over',
        result: out,
        winnerId,
        rankings,
        meStats: pl.stats,
        roomPlayerCount: r.players.length,
        rematchTimeoutSec: REMATCH_LIMIT_SEC
      });
    }

    r.rematchTimer = setTimeout(() => {
      if (hostedServerlessRoom === r && r.status === 'post_game') {
        dissolveServerlessPostGameRoom(r, 'timeout');
      }
    }, REMATCH_LIMIT_SEC * 1000);

    announceServerlessRoom();
  }

  function resolveServerlessTurnResult(r, res) {
    for (const p of r.players) {
      sendToServerlessPeer(p.id, { type: 'turn_resolved', result: res });
    }
    let maxPts = 0;
    for (const pr of res.projectiles || []) {
      if (pr.points && pr.points.length > maxPts) maxPts = pr.points.length;
    }
    const animDelayMs = res.projectiles && res.projectiles.length > 0
      ? Math.min(7500, maxPts * 25 + 1600)
      : 900;

    if (r.match.status === 'finished') {
      clearServerlessRoomTimers(r);
      r.turnTimer = setTimeout(() => {
        if (hostedServerlessRoom === r && r.match && r.match.status === 'finished') {
          finalizeServerlessMatch(r);
        }
      }, animDelayMs);
    } else {
      scheduleServerlessTurnTimer(r, animDelayMs);
    }
  }

  function handleServerlessPlayerLeave(r, leaverId) {
    if (!r) return;
    const leaverObj = r.players.find((p) => p.id === leaverId);
    const leavingName = leaverObj ? leaverObj.nickname : '상대방';

    if (r.status === 'post_game') {
      dissolveServerlessPostGameRoom(r, 'player_exit', leavingName, leaverId);
      return;
    }

    const wasPlaying = r.status === 'playing' && Boolean(r.match);
    r.players = r.players.filter((p) => p.id !== leaverId);

    if (wasPlaying) {
      if (leaverObj && r.match.status === 'playing') {
        leaverObj.stats.losses += 1;
      }

      if (r.players.length === 0) {
        clearServerlessRoomTimers(r);
        mqttPub(TOPIC_LOBBY, { kind: 'remove', roomId: r.id });
        serverlessRooms.delete(r.id);
        if (hostedServerlessRoom === r) {
          hostedServerlessRoom = null;
          joinedHostPeerId = null;
        }
        return;
      }

      const match = r.match;
      const pIdx = match.players.findIndex((p) => p.id === leaverId);
      if (pIdx !== -1 && match.players[pIdx].alive) {
        match.players[pIdx].hp = 0;
        match.players[pIdx].alive = false;
        match.players[pIdx].leftMatch = true;
        match.deathCounter = (match.deathCounter || 0) + 1;
        match.players[pIdx].deathOrder = match.deathCounter;
      }

      if (r.players.length === 1) {
        clearServerlessRoomTimers(r);
        if (hostAnnounceTimer) {
          clearInterval(hostAnnounceTimer);
          hostAnnounceTimer = null;
        }
        const survivor = r.players[0];
        r.players = [];
        r.match = null;
        mqttPub(TOPIC_LOBBY, { kind: 'remove', roomId: r.id });
        serverlessRooms.delete(r.id);
        if (hostedServerlessRoom === r) {
          hostedServerlessRoom = null;
          joinedHostPeerId = null;
        }
        survivor.stats.wins += 1;
        sendToServerlessPeer(survivor.id, {
          type: 'match_forfeit_win',
          leaverNickname: leavingName,
          meStats: survivor.stats,
          rooms: getFreshServerlessRooms()
        });
        return;
      }

      const alivePlayers = match.players.filter(
        (p) => p.alive && r.players.some((rp) => rp.id === p.id)
      );
      for (const p of r.players) {
        sendToServerlessPeer(p.id, {
          type: 'player_left_match',
          playerId: leaverId,
          nickname: leavingName,
          remainingCount: r.players.length,
          playersSnapshot: Engine.serializePlayers(match.players)
        });
      }

      if (alivePlayers.length <= 1) {
        match.status = 'finished';
        match.winnerId = alivePlayers.length === 1 ? alivePlayers[0].id : null;
        finalizeServerlessMatch(r);
      } else if (match.turnIndex === pIdx) {
        Engine.advanceTurnAndCheckWinner(match);
        for (const p of r.players) {
          sendToServerlessPeer(p.id, {
            type: 'turn_skipped',
            wind: match.wind,
            windRoundsLeft: match.windRoundsLeft,
            windChanged: Boolean(match.windChanged),
            roundNumber: match.roundNumber,
            turnIndex: match.turnIndex,
            turnNumber: match.turnNumber,
            playersSnapshot: Engine.serializePlayers(match.players)
          });
        }
        scheduleServerlessTurnTimer(r, 300);
      }
      announceServerlessRoom();
      return;
    }

    if (r.players.length === 0) {
      clearServerlessRoomTimers(r);
      mqttPub(TOPIC_LOBBY, { kind: 'remove', roomId: r.id });
      serverlessRooms.delete(r.id);
      if (hostedServerlessRoom === r) {
        hostedServerlessRoom = null;
        joinedHostPeerId = null;
      }
      return;
    }

    broadcastHostedWaitingRoom();
    for (const p of r.players) {
      sendToServerlessPeer(p.id, {
        type: 'room_notice',
        text: `🚪 ${leavingName}님이 퇴장했습니다. (현재 ${r.players.length}명)`
      });
    }
  }

  function handleServerlessHostDisconnected(leaverNickOpt = null) {
    const oldHostId = joinedHostPeerId;
    if (!oldHostId || oldHostId === app.myClientId) return;

    const modal = document.getElementById('gameover-modal');
    if (modal && !modal.classList.contains('hidden')) {
      joinedHostPeerId = null;
      handleIncomingNetMessage({
        type: 'rematch_cancelled',
        reason: 'player_exit',
        leaverNickname: leaverNickOpt || '방장',
        rooms: getFreshServerlessRooms()
      });
      return;
    }

    if (app.screen === 'game' && app.renderMatch && app.renderMatch.status === 'playing') {
      const hostPlayer = app.renderMatch.players.find((p) => p.id === oldHostId);
      const hostName = leaverNickOpt || (hostPlayer ? hostPlayer.nickname : '상대방');

      let remainingRoomPlayers = [];
      if (app.currentRoom && Array.isArray(app.currentRoom.players)) {
        remainingRoomPlayers = app.currentRoom.players.filter((p) => p.id !== oldHostId);
      } else {
        remainingRoomPlayers = app.renderMatch.players
          .filter((p) => p.id !== oldHostId && !p.leftMatch)
          .map((p) => ({
            id: p.id,
            nickname: p.nickname,
            tankType: p.tankType || 'cannon',
            stats: p.id === app.myClientId ? { ...app.stats } : { wins: 0, losses: 0, draws: 0 }
          }));
      }

      if (remainingRoomPlayers.length <= 1) {
        joinedHostPeerId = null;
        handleIncomingNetMessage({
          type: 'match_forfeit_win',
          leaverNickname: hostName,
          rooms: getFreshServerlessRooms()
        });
        return;
      }

      // 2 or more players remain in 3P/4P: promote remainingRoomPlayers[0] to new host seamlessly!
      const newHost = remainingRoomPlayers[0];
      joinedHostPeerId = newHost.id;
      lastHostSeenAt = Date.now();
      if (app.currentRoom) {
        app.currentRoom.hostId = newHost.id;
        app.currentRoom.players = remainingRoomPlayers;
      }

      if (newHost.id === app.myClientId) {
        const clonedMatch = {
          seed: app.renderMatch.seed || 12345,
          aiLevel: 1,
          rngState: (app.renderMatch.seed || 12345) + app.renderMatch.turnNumber * 97,
          mapType: app.renderMatch.mapType,
          terrain: new Float32Array(app.renderMatch.terrain),
          wind: app.renderMatch.wind,
          turnIndex: app.renderMatch.turnIndex,
          turnNumber: app.renderMatch.turnNumber,
          roundNumber: app.renderMatch.roundNumber || 1,
          windRoundsLeft: app.renderMatch.windRoundsLeft || 3,
          windChanged: false,
          isPractice: false,
          practiceScore: 0,
          practiceTargets: [],
          players: JSON.parse(JSON.stringify(app.renderMatch.players)),
          deathCounter: app.renderMatch.players.filter((p) => !p.alive).length,
          status: 'playing',
          winnerId: null
        };
        hostedServerlessRoom = {
          id: 'room_' + app.myClientId,
          title: (app.currentRoom && app.currentRoom.title) || `${app.nickname}의 탱크 클래시 방`,
          mapType: app.renderMatch.mapType || 'random',
          status: 'playing',
          players: remainingRoomPlayers.map((rp) => ({
            id: rp.id,
            nickname: rp.nickname,
            tankType: rp.tankType || 'cannon',
            stats: rp.id === app.myClientId ? { ...app.stats } : rp.stats || { wins: 0, losses: 0, draws: 0 },
            lastSeenAt: Date.now()
          })),
           prod: true,
          match: clonedMatch
        };
        // Include oldHostId temporarily so handleServerlessPlayerLeave eliminates old host & notifies peers
        hostedServerlessRoom.players.unshift({
          id: oldHostId,
          nickname: hostName,
          tankType: 'cannon',
          stats: { wins: 0, losses: 0, draws: 0 }
        });
        handleServerlessPlayerLeave(hostedServerlessRoom, oldHostId);
      }
    }
  }

  function sendToServerlessPeer(peerId, serverMsg) {
    if (peerId === app.myClientId) {
      handleIncomingNetMessage(serverMsg);
    } else {
      mqttPub(TOPIC_PEER_PREFIX + peerId, { kind: 'srv', msg: serverMsg });
    }
  }

  function announceServerlessRoom() {
    if (!hostedServerlessRoom) return;
    mqttPub(TOPIC_LOBBY, {
      kind: 'announce',
      room: {
        id: hostedServerlessRoom.id,
        title: hostedServerlessRoom.title,
        hostId: app.myClientId,
        hostName: hostedServerlessRoom.players[0] ? hostedServerlessRoom.players[0].nickname : app.nickname,
        playerCount: hostedServerlessRoom.players.length,
        maxPlayers: 4,
        mapType: hostedServerlessRoom.mapType,
        status: hostedServerlessRoom.status
      }
    });
  }

  function broadcastHostedWaitingRoom() {
    if (!hostedServerlessRoom) return;
    const roomObj = {
      id: hostedServerlessRoom.id,
      title: hostedServerlessRoom.title,
      status: hostedServerlessRoom.status,
      hostId: hostedServerlessRoom.players[0] ? hostedServerlessRoom.players[0].id : null,
      mapType: hostedServerlessRoom.mapType,
      maxPlayers: 4,
      players: hostedServerlessRoom.players.map((p, idx) => ({
        id: p.id,
        slot: idx,
        nickname: p.nickname,
        tankType: p.tankType || 'cannon',
        stats: p.stats,
        isHost: idx === 0
      }))
    };
    for (const p of hostedServerlessRoom.players) {
      sendToServerlessPeer(p.id, { type: 'room_update', myId: p.id, room: roomObj });
    }
    announceServerlessRoom();
  }

  function onServerlessPacket(topic, pkt) {
    if (topic === TOPIC_LOBBY) {
      if (pkt.kind === 'discover' && hostedServerlessRoom) {
        announceServerlessRoom();
      } else if (pkt.kind === 'announce' && pkt.room) {
        serverlessRooms.set(pkt.room.id, { ...pkt.room, updatedAt: Date.now() });
        if (app.screen === 'lobby') renderLobbyList(getFreshServerlessRooms());
      } else if (pkt.kind === 'remove' && pkt.roomId) {
        serverlessRooms.delete(pkt.roomId);
        if (app.screen === 'lobby') renderLobbyList(getFreshServerlessRooms());
      }
      return;
    }

    if (topic === TOPIC_PEER_PREFIX + app.myClientId) {
      if (pkt.kind === 'srv') {
        lastHostSeenAt = Date.now();
        handleIncomingNetMessage(pkt.msg);
      } else if (pkt.kind === 'cmd' && hostedServerlessRoom) {
        const peer = hostedServerlessRoom.players.find((p) => p.id === pkt.fromId);
        if (peer) peer.lastSeenAt = Date.now();
        handleServerlessHostCmd(pkt.fromId, pkt.payload);
      }
    }
  }

  function getFreshServerlessRooms() {
    const now = Date.now();
    const arr = [];
    for (const [k, v] of serverlessRooms.entries()) {
      if (now - v.updatedAt > 15000) serverlessRooms.delete(k);
      else arr.push(v);
    }
    return arr;
  }

  function handleServerlessHostCmd(fromId, msg) {
    const r = hostedServerlessRoom;
    if (!r || !msg) return;

    if (msg.type === 'peer_heartbeat') {
      const p = r.players.find((x) => x.id === fromId);
      if (p) p.lastSeenAt = Date.now();
      return;
    }

    if (msg.type === 'join_room') {
      if (r.status !== 'waiting') {
        sendToServerlessPeer(fromId, { type: 'error', message: t('err_room_playing') });
        return;
      }
      if (r.players.length >= 4) {
        sendToServerlessPeer(fromId, { type: 'error', message: t('err_room_full') });
        return;
      }
      if (!r.players.some((p) => p.id === fromId)) {
        r.players.push({
          id: fromId,
          nickname: (msg.nickname || t('fallback_user')).slice(0, 10),
          tankType: msg.tankType || 'cannon',
          bonusSupply: Boolean(msg.bonusSupply),
          stats: msg.stats || { wins: 0, losses: 0, draws: 0 },
          lastSeenAt: Date.now()
        });
      }
      broadcastHostedWaitingRoom();
      for (const p of r.players) {
        sendToServerlessPeer(p.id, {
          type: 'room_notice',
          noticeType: 'enter',
          nickname: msg.nickname || t('fallback_user'),
          playerCount: r.players.length,
          text: `👋 ${msg.nickname || '유저'}님이 입장했습니다! (현재 ${r.players.length}인용)`
        });
      }
    } else if (msg.type === 'select_tank') {
      const p = r.players.find((x) => x.id === fromId);
      if (p && Engine.TANK_TYPES[msg.tankType]) {
        p.tankType = msg.tankType;
        broadcastHostedWaitingRoom();
      }
    } else if (msg.type === 'set_bonus') {
      const p = r.players.find((x) => x.id === fromId);
      if (p) {
        p.bonusSupply = Boolean(msg.bonusSupply);
      }
    } else if (msg.type === 'select_map' && fromId === app.myClientId) {
      r.mapType = msg.mapType || 'random';
      broadcastHostedWaitingRoom();
    } else if (msg.type === 'room_chat') {
      const p = r.players.find((x) => x.id === fromId);
      if (!p) return;
      for (const peer of r.players) {
        sendToServerlessPeer(peer.id, {
          type: 'room_chat',
          senderId: fromId,
          nickname: p.nickname,
          text: String(msg.text || '').slice(0, 40)
        });
      }
    } else if (msg.type === 'start_match' && fromId === app.myClientId) {
      if (r.players.length < 2) return;
      const hostP = r.players.find((x) => x.id === fromId);
      if (hostP && typeof msg.bonusSupply === 'boolean') {
        hostP.bonusSupply = msg.bonusSupply;
      }
      startServerlessRoomMatch(r);
    } else if (msg.type === 'move_tank' && r.status === 'playing' && r.match) {
      const active = r.match.players[r.match.turnIndex];
      if (!active || active.id !== fromId) return;
      Engine.moveTank(r.match, r.match.turnIndex, msg.dir, msg.dist || 4);
      for (const p of r.players) {
        if (p.id === fromId) continue;
        sendToServerlessPeer(p.id, {
          type: 'tank_moved',
          playerId: active.id,
          x: +active.x.toFixed(1),
          y: +active.y.toFixed(1),
          facing: active.facing,
          fuel: +active.fuel.toFixed(1),
          alive: active.alive
        });
      }
      if (!active.alive) {
        const sinkRes = {
          kind: 'sink_move',
          shooterId: active.id,
          weaponId: 'normal',
          projectiles: [],
          craters: [],
          damages: [{ playerId: active.id, damage: 999, killed: true, sank: true, x: active.x, y: active.y }],
          practiceHits: []
        };
        Engine.advanceTurnAndCheckWinner(r.match);
        sinkRes.wind = r.match.wind;
        sinkRes.windRoundsLeft = r.match.windRoundsLeft;
        sinkRes.windChanged = Boolean(r.match.windChanged);
        sinkRes.roundNumber = r.match.roundNumber;
        sinkRes.turnIndex = r.match.turnIndex;
        sinkRes.turnNumber = r.match.turnNumber;
        sinkRes.status = r.match.status;
        sinkRes.winnerId = r.match.winnerId;
        sinkRes.playersSnapshot = Engine.serializePlayers(r.match.players);
        resolveServerlessTurnResult(r, sinkRes);
      }
    } else if (msg.type === 'aim_sync' && r.status === 'playing' && r.match) {
      const active = r.match.players[r.match.turnIndex];
      if (!active || active.id !== fromId) return;
      if (msg.facing) active.facing = msg.facing;
      if (typeof msg.angle === 'number') active.angle = msg.angle;
      if (msg.weapon) active.selectedWeapon = msg.weapon;
      for (const p of r.players) {
        if (p.id === fromId) continue;
        sendToServerlessPeer(p.id, {
          type: 'tank_aimed',
          playerId: active.id,
          facing: active.facing,
          angle: active.angle,
          weapon: active.selectedWeapon
        });
      }
    } else if (msg.type === 'fire_turn' && r.status === 'playing' && r.match) {
      const active = r.match.players[r.match.turnIndex];
      if (!active || active.id !== fromId) return;
      if (r.turnTimer) {
        clearTimeout(r.turnTimer);
        r.turnTimer = null;
      }
      const res = Engine.executeTurnAction(r.match, msg);
      if (!res) return;
      resolveServerlessTurnResult(r, res);
    } else if (msg.type === 'scatter_turn' && r.status === 'playing' && r.match && r.match.lastPreTurnState) {
      const snap = r.match.lastPreTurnState;
      const shooter = snap.players && snap.players[snap.turnIndex];
      if (!shooter || shooter.id !== fromId) return;
      if (r.turnTimer) {
        clearTimeout(r.turnTimer);
        r.turnTimer = null;
      }
      const scatterRes = Engine.executeScatterOnLastTurn(
        r.match,
        msg.splitStepIndex,
        msg.shotIndex || 0
      );
      if (!scatterRes) return;
      for (const p of r.players) {
        sendToServerlessPeer(p.id, { type: 'turn_scattered', result: scatterRes });
      }
      if (r.match.status === 'finished') {
        clearServerlessRoomTimers(r);
        r.turnTimer = setTimeout(() => {
          if (hostedServerlessRoom === r && r.match && r.match.status === 'finished') {
            finalizeServerlessMatch(r);
          }
        }, 3400);
      } else {
        scheduleServerlessTurnTimer(r, 3400);
      }
    } else if (msg.type === 'rematch_vote' && r.status === 'post_game') {
      const voter = r.players.find((x) => x.id === fromId);
      if (voter && typeof msg.bonusSupply === 'boolean') {
        voter.bonusSupply = msg.bonusSupply;
      }
      if (!r.rematchVotes) r.rematchVotes = new Set();
      r.rematchVotes.add(fromId);
      for (const p of r.players) {
        sendToServerlessPeer(p.id, {
          type: 'rematch_vote_update',
          votedIds: Array.from(r.rematchVotes),
          votedCount: r.rematchVotes.size,
          totalCount: r.players.length
        });
      }
      if (r.rematchVotes.size >= r.players.length && r.players.length >= 2) {
        startServerlessRoomMatch(r);
      }
    } else if (msg.type === 'post_game_exit') {
      const leaver = r.players.find((x) => x.id === fromId);
      dissolveServerlessPostGameRoom(r, 'player_exit', leaver ? leaver.nickname : '상대방', fromId);
    } else if (msg.type === 'back_to_room') {
      if (r.status === 'waiting') broadcastHostedWaitingRoom();
    } else if (msg.type === 'leave_room') {
      handleServerlessPlayerLeave(r, fromId);
    }
  }

  function netSend(obj) {
    const isReady =
      ws &&
      ws.readyState === WebSocket.OPEN &&
      (transportMode === 'server' || (transportMode === 'serverless' && mqttConnectedOnce));
    if (!isReady) {
      if (obj.type !== 'aim_sync' && obj.type !== 'move_tank' && obj.type !== 'peer_heartbeat') {
        pendingNetQueue.push(obj);
      }
      ensureNetworkConnected();
      return;
    }

    if (transportMode === 'server') {
      ws.send(JSON.stringify(obj));
      return;
    }

    if (transportMode !== 'serverless') return;
    startServerlessWatchdog();

    if (obj.type === 'get_rooms') {
      mqttPub(TOPIC_LOBBY, { kind: 'discover', fromId: app.myClientId });
      renderLobbyList(getFreshServerlessRooms());
    } else if (obj.type === 'create_room') {
      hostedServerlessRoom = {
        id: 'room_' + app.myClientId,
        title: obj.title || t('default_room_title', { nick: app.nickname }),
        mapType: obj.mapType || 'random',
        status: 'waiting',
        players: [
          {
            id: app.myClientId,
            nickname: app.nickname,
            tankType: app.myTankType,
            bonusSupply: Boolean(obj.bonusSupply),
            stats: { ...app.stats },
            lastSeenAt: Date.now()
          }
        ],
        match: null
      };
      joinedHostPeerId = app.myClientId;
      broadcastHostedWaitingRoom();
      if (hostAnnounceTimer) clearInterval(hostAnnounceTimer);
      hostAnnounceTimer = setInterval(announceServerlessRoom, 4000);
    } else if (obj.type === 'join_room') {
      const target = serverlessRooms.get(obj.roomId);
      joinedHostPeerId = target ? target.hostId : obj.roomId.replace('room_', '');
      lastHostSeenAt = Date.now();
      mqttPub(TOPIC_PEER_PREFIX + joinedHostPeerId, {
        kind: 'cmd',
        fromId: app.myClientId,
        payload: obj
      });
    } else if (obj.type === 'leave_room' || obj.type === 'post_game_exit') {
      if (hostedServerlessRoom) {
        const r = hostedServerlessRoom;
        if (r.status === 'post_game') {
          dissolveServerlessPostGameRoom(r, 'player_exit', app.nickname, app.myClientId);
        } else if (r.status === 'playing' && r.match) {
          for (const p of r.players) {
            if (p.id !== app.myClientId) {
              sendToServerlessPeer(p.id, {
                type: 'host_left_match',
                hostId: app.myClientId,
                hostNickname: app.nickname
              });
            }
          }
          clearServerlessRoomTimers(r);
          if (hostAnnounceTimer) clearInterval(hostAnnounceTimer);
          mqttPub(TOPIC_LOBBY, { kind: 'remove', roomId: r.id });
          serverlessRooms.delete(r.id);
          hostedServerlessRoom = null;
          joinedHostPeerId = null;
        } else {
          if (hostAnnounceTimer) clearInterval(hostAnnounceTimer);
          for (const p of r.players) {
            if (p.id !== app.myClientId) {
              sendToServerlessPeer(p.id, { type: 'left_room', rooms: [] });
            }
          }
          mqttPub(TOPIC_LOBBY, { kind: 'remove', roomId: r.id });
          serverlessRooms.delete(r.id);
          hostedServerlessRoom = null;
          joinedHostPeerId = null;
        }
        if (obj.target === 'menu') showScreen('menu');
        else showScreen('lobby');
      } else if (joinedHostPeerId) {
        mqttPub(TOPIC_PEER_PREFIX + joinedHostPeerId, {
          kind: 'cmd',
          fromId: app.myClientId,
          payload: { type: obj.type, target: obj.target }
        });
        joinedHostPeerId = null;
        if (obj.target === 'menu') showScreen('menu');
        else showScreen('lobby');
      }
    } else if (joinedHostPeerId) {
      if (joinedHostPeerId === app.myClientId) {
        handleServerlessHostCmd(app.myClientId, obj);
      } else {
        mqttPub(TOPIC_PEER_PREFIX + joinedHostPeerId, {
          kind: 'cmd',
          fromId: app.myClientId,
          payload: obj
        });
      }
    }
  }

  // ==========================================
  // Handle Server / Host Messages
  // ==========================================
  function handleIncomingNetMessage(msg) {
    switch (msg.type) {
      case 'host_heartbeat':
        lastHostSeenAt = Date.now();
        break;

      case 'host_left_match':
        handleServerlessHostDisconnected(msg.hostNickname || '방장');
        break;

      case 'welcome':
      case 'room_list':
        renderLobbyList(msg.rooms || []);
        break;

      case 'error':
        alert(msg.message || t('toast_no_error'));
        break;

      case 'left_room':
        app.currentRoom = null;
        clearTurnCountdown();
        clearPostGameRematchCountdown();
        document.getElementById('gameover-modal').classList.add('hidden');
        renderLobbyList(msg.rooms || []);
        if (msg.target === 'menu') {
          showScreen('menu');
        } else {
          showScreen('lobby');
        }
        break;

      case 'room_update':
        if (msg.myId) app.myClientId = msg.myId;
        app.currentRoom = msg.room;
        clearPostGameRematchCountdown();
        document.getElementById('gameover-modal').classList.add('hidden');
        renderWaitingRoomUI(msg.room);
        if (app.screen !== 'room') {
          document.getElementById('room-chat-log').innerHTML = '';
          showScreen('room');
        }
        break;

      case 'room_notice': {
        let noticeText = msg.text;
        if (msg.noticeType === 'enter' && msg.nickname) {
          noticeText = t('room_notice_enter', {
            nick: msg.nickname,
            n: msg.playerCount || 2
          });
        } else if (typeof msg.text === 'string' && I18n && I18n.getLang() !== 'ko') {
          const mEnter = msg.text.match(/👋\s*(.+?)님이 입장했습니다!\s*\(현재\s*(\d+)인용\)/);
          const mLeave = msg.text.match(/🚪\s*(.+?)님이 퇴장했습니다\.\s*\(현재\s*(\d+)명\)/);
          if (mEnter) noticeText = t('room_notice_enter', { nick: mEnter[1], n: mEnter[2] });
          else if (mLeave) noticeText = t('room_notice_leave', { nick: mLeave[1], n: mLeave[2] });
        }
        appendRoomChatLine(null, noticeText, true);
        break;
      }

      case 'room_chat':
        appendRoomChatLine(msg.nickname, msg.text, false);
        break;

      case 'match_started':
        clearPostGameRematchCountdown();
        if (msg.myId) app.myClientId = msg.myId;
        app.mode = 'multi';
        app.bonusSupplyArmed = false;
        syncRewardSupplyUI();
        document.getElementById('gameover-modal').classList.add('hidden');
        hydrateRenderMatchFromExport(msg.match);
        setActiveMatchLossGuard(true);
        showScreen('game');
        resizeBattleCanvas();
        focusActiveTank(true);
        syncAllBattleHud();
        showToast(t('toast_multi_start', { n: msg.playerCount }), 2600);
        beginTurnPhase();
        break;

      case 'tank_moved': {
        if (!app.renderMatch) break;
        const p = app.renderMatch.players.find((x) => x.id === msg.playerId);
        if (p) {
          p.x = msg.x;
          p.y = msg.y;
          p.facing = msg.facing;
          p.fuel = msg.fuel;
          p.alive = msg.alive;
          if (app.camera.mode === 'followTank') centerCameraOnWorldX(p.x, false);
          syncAllBattleHud();
        }
        break;
      }

      case 'tank_aimed': {
        if (!app.renderMatch) break;
        const p = app.renderMatch.players.find((x) => x.id === msg.playerId);
        if (p) {
          p.facing = msg.facing;
          p.angle = msg.angle;
          if (msg.weapon) p.selectedWeapon = msg.weapon;
        }
        break;
      }

      case 'turn_resolved':
        clearTurnCountdown();
        playTurnResultAnimation(msg.result, () => {
          if (app.renderMatch && app.renderMatch.status === 'playing') {
            beginTurnPhase();
          }
        });
        break;

      case 'turn_scattered':
        if (msg.result) {
          transitionActiveShellToScatter(msg.result);
        }
        break;

      case 'player_left_match':
        if (app.renderMatch && msg.playersSnapshot) {
          app.renderMatch.players = msg.playersSnapshot;
          if (app.currentRoom && Array.isArray(app.currentRoom.players)) {
            app.currentRoom.players = app.currentRoom.players.filter((p) => p.id !== msg.playerId);
          }
          syncAllBattleHud();
          showToast(t('toast_player_left', { nick: msg.nickname }), 2800);
        }
        break;

      case 'turn_skipped':
        if (app.renderMatch) {
          if (typeof msg.wind === 'number') app.renderMatch.wind = msg.wind;
          if (typeof msg.windRoundsLeft === 'number') app.renderMatch.windRoundsLeft = msg.windRoundsLeft;
          if (typeof msg.roundNumber === 'number') app.renderMatch.roundNumber = msg.roundNumber;
          app.renderMatch.turnIndex = msg.turnIndex;
          app.renderMatch.turnNumber = msg.turnNumber;
          if (msg.playersSnapshot) app.renderMatch.players = msg.playersSnapshot;
          beginTurnPhase();
        }
        break;

      case 'match_forfeit_win': {
        clearTurnCountdown();
        clearPostGameRematchCountdown();
        clearAiTimer();
        stopShellFlightSound();
        app.activeShell = null;
        app.isAnimatingTurn = false;
        setActiveMatchLossGuard(false);

        if (msg.meStats) {
          app.stats = {
            wins: Math.max(app.stats.wins + 1, Number(msg.meStats.wins) || 0),
            losses: Math.max(app.stats.losses, Number(msg.meStats.losses) || 0),
            draws: Math.max(app.stats.draws, Number(msg.meStats.draws) || 0)
          };
        } else {
          app.stats.wins += 1;
        }
        saveProfile();

        app.currentRoom = null;
        app.renderMatch = null;
        joinedHostPeerId = null;
        document.getElementById('gameover-modal').classList.add('hidden');
        if (msg.rooms) renderLobbyList(msg.rooms);
        showScreen('lobby');
        netSend({ type: 'get_rooms' });
        playFanfareSound('win');
        const leaverName =
          msg.leaverNickname && msg.leaverNickname !== '상대방'
            ? msg.leaverNickname
            : t('fallback_opponent');
        showGlobalToast(t('toast_forfeit_win', { nick: leaverName }), 4200);
        break;
      }

      case 'rematch_vote_update': {
        app.rematchVotedCount = Number(msg.votedCount) || 0;
        if (msg.totalCount) app.rematchTotalPlayers = Number(msg.totalCount);
        updateRematchVoteUI();
        break;
      }

      case 'rematch_cancelled': {
        clearTurnCountdown();
        clearPostGameRematchCountdown();
        app.currentRoom = null;
        app.renderMatch = null;
        joinedHostPeerId = null;
        document.getElementById('gameover-modal').classList.add('hidden');
        if (msg.rooms) renderLobbyList(msg.rooms);
        showScreen('lobby');
        netSend({ type: 'get_rooms' });
        const exitNick =
          msg.leaverNickname && msg.leaverNickname !== '상대방'
            ? msg.leaverNickname
            : t('fallback_opponent');
        const noticeTxt =
          msg.reason === 'timeout'
            ? t('toast_rematch_timeout')
            : t('toast_rematch_exit', { nick: exitNick });
        showGlobalToast(noticeTxt, 3800);
        break;
      }

      case 'match_over': {
        clearTurnCountdown();
        setActiveMatchLossGuard(false);
        app.completedMatchesCount = (app.completedMatchesCount || 0) + 1;
        if (msg.meStats) {
          app.stats = {
            wins: Number(msg.meStats.wins) || 0,
            losses: Number(msg.meStats.losses) || 0,
            draws: Number(msg.meStats.draws) || 0
          };
          saveProfile();
        }
        const winnerRow = (msg.rankings || [])[0];
        const titleTxt =
          msg.result === 'win'
            ? t('modal_multi_win')
            : msg.result === 'lose'
            ? t('modal_multi_lose', {
                sub: winnerRow
                  ? t('modal_multi_lose_winner', { nick: winnerRow.nickname })
                  : t('modal_multi_lose_none')
              })
            : t('modal_multi_draw');
        const subTxt = t('modal_multi_sub');

        const showNow = () =>
          openResultModal(msg.result, titleTxt, subTxt, msg.rankings || [], null, null, {
            roomPlayerCount: msg.roomPlayerCount || 2,
            rematchTimeoutSec: msg.rematchTimeoutSec || REMATCH_LIMIT_SEC
          });
        if (app.isAnimatingTurn) {
          setTimeout(showNow, 900);
        } else {
          showNow();
        }
        break;
      }
    }
  }

  // ==========================================
  // Lobby & 2~4P Waiting Room UI Rendering
  // ==========================================
  let lastLobbyRooms = [];

  function renderLobbyList(rooms) {
    lastLobbyRooms = Array.isArray(rooms) ? rooms : [];
    const container = document.getElementById('room-list-container');
    const badge = document.getElementById('room-count-badge');
    if (!container || !badge) return;

    badge.textContent = String(lastLobbyRooms.length);
    if (lastLobbyRooms.length === 0) {
      container.innerHTML = `<div class="empty-room-msg">${escapeHtml(t('empty_room_msg'))}</div>`;
      return;
    }

    container.innerHTML = '';
    const mapNames = {
      random: I18n ? I18n.mapName('random', true) : '🎲 랜덤',
      mountains: I18n ? I18n.mapName('mountains', true) : '🏔️ 설산',
      canyon: I18n ? I18n.mapName('canyon', true) : '🏜️ 계곡',
      hills: I18n ? I18n.mapName('hills', true) : '🌿 구릉',
      twinpeaks: I18n ? I18n.mapName('twinpeaks', true) : '🌋 쌍봉',
      terrace: I18n ? I18n.mapName('terrace', true) : '🏛️ 고원'
    };

    const compactUi = isSmartphoneScreen();
    lastLobbyRooms.forEach((r) => {
      const isBusy = r.status !== 'waiting' || r.playerCount >= r.maxPlayers;
      const row = document.createElement('div');
      row.className = 'room-row-card';

      const statusLabel =
        r.status === 'playing'
          ? t(compactUi ? 'lobby_status_playing_sm' : 'lobby_status_playing_lg', { n: r.playerCount })
          : r.playerCount >= 2
          ? t(compactUi ? 'lobby_status_open_sm' : 'lobby_status_open_lg', {
              n: r.playerCount,
              max: r.maxPlayers
            })
          : t(compactUi ? 'lobby_status_wait_sm' : 'lobby_status_wait_lg', {
              n: r.playerCount,
              max: r.maxPlayers
            });

      row.innerHTML = `
        <div class="room-row-left">
          <div class="room-row-title">${escapeHtml(r.title)}</div>
          <div class="room-row-meta">
            <span>👑 ${escapeHtml(r.hostName)}</span>
            <span>${escapeHtml(mapNames[r.mapType] || mapNames.random)}</span>
          </div>
        </div>
        <div class="room-row-right">
          <span class="cap-badge ${isBusy ? 'busy' : 'open'}">${escapeHtml(statusLabel)}</span>
          <button class="join-room-btn" type="button" ${isBusy ? 'disabled' : ''}>
            ${escapeHtml(
              r.status === 'playing'
                ? t('lobby_btn_playing')
                : isBusy
                ? t('lobby_btn_full')
                : t('lobby_btn_join')
            )}
          </button>
        </div>
      `;

      const joinBtn = row.querySelector('.join-room-btn');
      if (!isBusy) {
        joinBtn.addEventListener('click', () => {
          playUiClick(580);
          netSend({
            type: 'join_room',
            roomId: r.id,
            nickname: app.nickname,
            tankType: app.myTankType,
            bonusSupply: Boolean(app.bonusSupplyArmed),
            stats: app.stats
          });
        });
      }
      container.appendChild(row);
    });
  }

  function renderWaitingRoomUI(room) {
    if (!room) return;
    const titleEl = document.getElementById('room-view-title');
    const modePill = document.getElementById('room-mode-pill');
    const slotsEl = document.getElementById('room-player-slots');
    const startBtn = document.getElementById('btn-host-start-match');
    const guestBanner = document.getElementById('guest-wait-banner');
    const mapLockHint = document.getElementById('room-map-lock-hint');

    const count = room.players.length;
    const isHost = room.hostId === app.myClientId;

    if (titleEl) titleEl.textContent = room.title;
    if (modePill) {
      const compactUi = isSmartphoneScreen();
      modePill.textContent =
        count >= 2
          ? t(compactUi ? 'room_mode_ready_sm' : 'room_mode_ready_lg', { n: count })
          : t(compactUi ? 'room_mode_wait_sm' : 'room_mode_wait_lg', { n: count });
    }

    // Render 4 Player Slots
    slotsEl.innerHTML = '';
    for (let i = 0; i < 4; i++) {
      const p = room.players[i];
      const pal = Engine.PLAYER_PALETTE[i];
      const card = document.createElement('div');

      if (p) {
        const tankId = Engine.TANK_TYPES[p.tankType] ? p.tankType : 'cannon';
        const tankSpec = Engine.TANK_TYPES[tankId];
        const tankLabel = I18n ? I18n.tankName(tankId) : tankSpec.name;
        const tankSubLbl = I18n ? I18n.tankSub(tankId) : tankSpec.subtitle;
        const isMe = p.id === app.myClientId;
        card.className = `slot-card occupied ${isMe ? 'me-slot' : ''}`;
        const w = (p.stats && p.stats.wins) || 0;
        const l = (p.stats && p.stats.losses) || 0;

        card.innerHTML = `
          <div class="slot-top">
            <span class="slot-name">${pal.badge} ${escapeHtml(p.nickname)} ${isMe ? escapeHtml(t('room_me_tag')) : ''}</span>
            ${p.isHost ? `<span class="host-crown">${escapeHtml(t('room_host_badge'))}</span>` : ''}
          </div>
          <div class="slot-sub">
            <span>${tankSpec.icon} ${escapeHtml(tankLabel)} (${escapeHtml(tankSubLbl)})</span>
            <span>${escapeHtml(t('room_wl_fmt', { w, l }))}</span>
          </div>
        `;
      } else {
        card.className = 'slot-card empty';
        card.innerHTML = `
          <div><strong>${escapeHtml(t('room_empty_slot', { n: i + 1 }))}</strong></div>
          <div>${escapeHtml(t('room_empty_wait'))}</div>
        `;
      }
      slotsEl.appendChild(card);
    }

    // Highlight my tank button & room map button
    const meObj = room.players.find((p) => p.id === app.myClientId);
    const myTank = meObj ? meObj.tankType : app.myTankType;
    document.querySelectorAll('#room-tank-selector .mini-tank-btn').forEach((b) => {
      b.classList.toggle('active', b.getAttribute('data-tank') === myTank);
    });

    if (mapLockHint) mapLockHint.textContent = isHost ? t('room_map_host_edit') : t('room_map_host_only');
    document.querySelectorAll('#room-map-selector .mini-map-btn').forEach((b) => {
      b.classList.toggle('active', b.getAttribute('data-map') === (room.mapType || 'random'));
      b.disabled = !isHost;
    });

    // Dynamic 2~4P Start Button for Host vs Waiting Banner for Guest
    if (isHost) {
      startBtn.classList.remove('hidden');
      guestBanner.classList.add('hidden');
      if (count < 2) {
        startBtn.disabled = true;
        startBtn.textContent = t('room_start_need');
      } else {
        startBtn.disabled = false;
        startBtn.textContent = t('room_start_ok', { n: count });
      }
    } else {
      startBtn.classList.add('hidden');
      guestBanner.classList.remove('hidden');
      guestBanner.textContent = t('room_guest_wait', { n: count });
    }
  }

  function appendRoomChatLine(nick, text, isNotice) {
    const log = document.getElementById('room-chat-log');
    if (!log) return;
    const div = document.createElement('div');
    div.className = `chat-line ${isNotice ? 'notice' : ''}`;
    div.textContent = isNotice ? text : `[${nick}] ${text}`;
    log.appendChild(div);
    log.scrollTop = log.scrollHeight;
  }

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  // ==========================================
  // Hold-Repeat Button Binding & Touch/Mouse Panning
  // ==========================================
  function bindHoldButton(btnId, stepFn, intervalMs = 65) {
    const el = document.getElementById(btnId);
    if (!el) return;
    let holdTimer = null;

    const stop = () => {
      if (holdTimer) {
        clearInterval(holdTimer);
        holdTimer = null;
      }
    };

    el.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      ensureAudio();
      stepFn();
      stop();
      holdTimer = setInterval(stepFn, intervalMs);
    });
    el.addEventListener('pointerup', stop);
    el.addEventListener('pointercancel', stop);
    el.addEventListener('pointerleave', stop);
  }

  function setupBattleCanvasDragAndMinimap() {
    // 1. Horizontal Touch/Mouse Drag on Battlefield Canvas to inspect distant enemies!
    gameCanvas.addEventListener('pointerdown', (e) => {
      ensureAudio();
      if (app.isAnimatingTurn) return;
      app.camera.isDragging = true;
      app.camera.dragStartClientX = e.clientX;
      app.camera.dragStartCamX = app.camera.x;
      gameCanvas.setPointerCapture(e.pointerId);
    });

    gameCanvas.addEventListener('pointermove', (e) => {
      if (!app.camera.isDragging) return;
      const deltaPx = e.clientX - app.camera.dragStartClientX;
      if (Math.abs(deltaPx) > 5) {
        app.camera.mode = 'manual';
        const scale = getWorldScale();
        const nextCam = app.camera.dragStartCamX - deltaPx / scale;
        app.camera.x = Engine.clamp(nextCam, 0, getMaxCameraX());
        app.camera.targetX = app.camera.x;
        updateFloatingRecenterBtn();
      }
    });

    const endDrag = () => {
      app.camera.isDragging = false;
    };
    gameCanvas.addEventListener('pointerup', endDrag);
    gameCanvas.addEventListener('pointercancel', endDrag);

    // 2. Minimap Tap/Drag to jump horizontally anywhere across the 2800m battlefield
    let miniDragging = false;
    const scrubMinimap = (e) => {
      if (app.isAnimatingTurn) return;
      const rect = minimapCanvas.getBoundingClientRect();
      if (rect.width <= 0) return;
      const ratio = Engine.clamp((e.clientX - rect.left) / rect.width, 0, 1);
      app.camera.mode = 'manual';
      centerCameraOnWorldX(ratio * Engine.WORLD_WIDTH, false);
      updateFloatingRecenterBtn();
    };

    minimapCanvas.addEventListener('pointerdown', (e) => {
      miniDragging = true;
      minimapCanvas.setPointerCapture(e.pointerId);
      scrubMinimap(e);
    });
    minimapCanvas.addEventListener('pointermove', (e) => {
      if (miniDragging) scrubMinimap(e);
    });
    minimapCanvas.addEventListener('pointerup', () => {
      miniDragging = false;
    });
    minimapCanvas.addEventListener('pointercancel', () => {
      miniDragging = false;
    });

    // 3. Interactive Power Gauge Track (Touch/Drag)
    const powerTrack = document.getElementById('power-gauge-track');
    let pwrDragging = false;
    const updatePwrFromEvent = (e) => {
      const rect = powerTrack.getBoundingClientRect();
      if (rect.width <= 0) return;
      const ratio = Engine.clamp((e.clientX - rect.left) / rect.width, 0, 1);
      setPowerDirect(10 + ratio * 90);
    };

    powerTrack.addEventListener('pointerdown', (e) => {
      if (!isMyControllableTurn()) return;
      pwrDragging = true;
      powerTrack.setPointerCapture(e.pointerId);
      updatePwrFromEvent(e);
    });
    powerTrack.addEventListener('pointermove', (e) => {
      if (pwrDragging) updatePwrFromEvent(e);
    });
    powerTrack.addEventListener('pointerup', () => {
      pwrDragging = false;
    });
    powerTrack.addEventListener('pointercancel', () => {
      pwrDragging = false;
    });
  }

  function setupKeyboardControls() {
    window.addEventListener('keydown', (e) => {
      if (app.screen !== 'game') return;
      const tag = document.activeElement && document.activeElement.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;

      if (!isMyControllableTurn()) return;

      if (e.code === 'ArrowLeft') {
        e.preventDefault();
        performTankMove(-1);
      } else if (e.code === 'ArrowRight') {
        e.preventDefault();
        performTankMove(1);
      } else if (e.code === 'ArrowUp') {
        e.preventDefault();
        adjustCannonAngle(e.shiftKey ? 3 : 1);
      } else if (e.code === 'ArrowDown') {
        e.preventDefault();
        adjustCannonAngle(e.shiftKey ? -3 : -1);
      } else if (e.code === 'Digit1') {
        selectWeapon('normal');
      } else if (e.code === 'Digit2') {
        selectWeapon('double');
      } else if (e.code === 'Digit3') {
        selectWeapon('power');
      } else if (e.code === 'Digit4') {
        selectWeapon('teleport');
      } else if (e.code === 'Digit5') {
        selectWeapon('heal');
      } else if (e.code === 'Space') {
        e.preventDefault();
        const active = getActivePlayer();
        if (active && active.selectedWeapon === 'heal') {
          triggerPlayerFire();
          return;
        }
        if (!app.spaceCharging && active) {
          app.spaceCharging = true;
          active.power = 10;
          syncControlDeckUI();
        }
      } else if (e.code === 'Enter') {
        e.preventDefault();
        triggerPlayerFire();
      }
    });

    window.addEventListener('keyup', (e) => {
      if (e.code === 'Space' && app.spaceCharging) {
        e.preventDefault();
        app.spaceCharging = false;
        triggerPlayerFire();
      }
    });
  }

  // ==========================================
  // Clear legacy Service Worker caches (no shortcut/PWA prompt)
  // ==========================================
  function clearLegacyServiceWorkers() {
    if (isNativeAndroidApp() || !('serviceWorker' in navigator)) return;
    navigator.serviceWorker
      .getRegistrations()
      .then((regs) => regs.forEach((reg) => reg.unregister()))
      .catch(() => {});
  }

  // ==========================================
  // Wire All UI Event Listeners
  // ==========================================
  document.addEventListener('DOMContentLoaded', () => {
    loadSavedProfile();
    if (I18n) {
      I18n.setLang(app.lang);
    }
    const nickInput = document.getElementById('input-nickname');
    if (nickInput) nickInput.value = app.nickname;
    // Sync saved tank selection active card on boot
    document.querySelectorAll('#single-tank-grid .tank-card').forEach((card) => {
      card.classList.toggle('active', card.getAttribute('data-tank') === app.myTankType);
    });
    renderHeaderStats();
    syncCampaignUI();
    showScreen('menu');
    if (app.hadAbnormalLossOnBoot) {
      app.hadAbnormalLossOnBoot = false;
      setTimeout(() => {
        showGlobalToast(t('toast_boot_abnormal'), 4000);
      }, 450);
    }

    // Rank Badge Info Tap (shows current rank & highest device record)
    const rankBadgeBtn = document.getElementById('rank-badge-slot');
    if (rankBadgeBtn) {
      rankBadgeBtn.addEventListener('click', () => {
        playUiClick(620);
        const curRank = Ranks ? Ranks.getRankTitle(app.selectedStage, app.lang) : `Lv.${app.selectedStage}`;
        const maxRank = Ranks ? Ranks.getRankTitle(app.campaign.maxStage, app.lang) : `Lv.${app.campaign.maxStage}`;
        showGlobalToast(
          t('rank_badge_toast', {
            ch: app.selectedChapter,
            lv: app.selectedStage,
            rank: curRank,
            maxCh: app.campaign.maxChapter,
            maxLv: app.campaign.maxStage,
            maxRank
          }),
          3200
        );
      });
    }

    // 2-Step Chapter & Stage Picker Modal Triggers & Tabs
    const btnHomePicker = document.getElementById('btn-open-stage-picker');
    const btnSetupPicker = document.getElementById('btn-setup-stage-picker');
    const btnSpClose = document.getElementById('btn-sp-close');
    const spBackdrop = document.getElementById('stage-picker-modal');

    if (btnHomePicker) {
      btnHomePicker.addEventListener('click', () => {
        playUiClick(560);
        openStagePickerModal();
      });
    }
    if (btnSetupPicker) {
      btnSetupPicker.addEventListener('click', () => {
        playUiClick(560);
        openStagePickerModal();
      });
    }
    if (btnSpClose) {
      btnSpClose.addEventListener('click', () => {
        playUiClick(440);
        closeStagePickerModal();
      });
    }
    if (spBackdrop) {
      spBackdrop.addEventListener('click', (e) => {
        if (e.target === spBackdrop) {
          playUiClick(440);
          closeStagePickerModal();
        }
      });
    }
    document.querySelectorAll('#sp-chapter-tabs .sp-ch-tab').forEach((tab) => {
      tab.addEventListener('click', () => {
        const tabCh = Number(tab.getAttribute('data-sp-ch') || 1);
        if (!isChapterUnlocked(tabCh)) {
          playUiClick(240);
          tab.classList.remove('shake-locked');
          void tab.offsetWidth;
          tab.classList.add('shake-locked');
          showGlobalToast(t(tabCh === 2 ? 'toast_ch2_locked' : 'toast_ch3_locked'), 2600);
          return;
        }
        stagePickerViewChapter = tabCh;
        playUiClick(540);
        renderStagePickerModal();
      });
    });

    // Language Selector (한글 / ENG / ESP)
    document.querySelectorAll('#lang-selector .lang-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const nextLang = btn.getAttribute('data-lang');
        if (!nextLang || nextLang === app.lang) return;
        app.lang = I18n ? I18n.setLang(nextLang) : nextLang;
        app.langChosenManually = true;
        saveProfile();
        syncRewardSupplyUI();
        syncCampaignUI();
        if (app.screen === 'lobby') {
          if (transportMode === 'server') {
            setWsBadge(
              ws && ws.readyState === WebSocket.OPEN ? 'connected' : 'disconnected',
              ws && ws.readyState === WebSocket.OPEN ? 'ws_online' : 'ws_disconnected'
            );
          } else if (transportMode === 'serverless') {
            setWsBadge(
              mqttConnectedOnce && ws && ws.readyState === WebSocket.OPEN ? 'connected' : 'disconnected',
              mqttConnectedOnce && ws && ws.readyState === WebSocket.OPEN ? 'ws_online' : 'ws_offline'
            );
          } else {
            setWsBadge('connecting', 'ws_connecting');
          }
          renderLobbyList(lastLobbyRooms);
        }
        if (app.currentRoom) renderWaitingRoomUI(app.currentRoom);
        if (app.renderMatch) syncAllBattleHud();
        playUiClick(600);
      });
    });

    // Sound Toggle
    const toggleSound = () => {
      app.soundEnabled = !app.soundEnabled;
      saveProfile();
      if (app.soundEnabled) {
        playUiClick(600);
      } else {
        stopShellFlightSound();
      }
    };
    document.getElementById('btn-sound-toggle').addEventListener('click', toggleSound);
    document.getElementById('btn-battle-sound').addEventListener('click', toggleSound);

    // Nickname live clear error
    nickInput.addEventListener('input', () => {
      if (nickInput.value.trim()) {
        document.getElementById('name-input-pill').classList.remove('input-error');
        document.getElementById('id-warning-msg').classList.add('hidden');
      }
    });

    // Home Menu -> Single Setup / Multi Lobby
    document.getElementById('btn-go-single').addEventListener('click', () => {
      if (!validateNickname()) return;
      playUiClick(540);
      syncCampaignUI();
      showScreen('single-setup');
    });

    document.getElementById('btn-go-multi').addEventListener('click', () => {
      if (!validateNickname()) return;
      playUiClick(580);
      app.mode = 'multi';
      showScreen('lobby');
      ensureNetworkConnected();
      netSend({ type: 'get_rooms' });
    });

    // Home Menu -> Game Guide & Spec Encyclopedia
    const btnGoGuide = document.getElementById('btn-go-guide');
    if (btnGoGuide) {
      btnGoGuide.addEventListener('click', () => {
        playUiClick(560);
        showScreen('guide');
        const guideScroll = document.querySelector('#screen-guide .guide-scroll');
        if (guideScroll) guideScroll.scrollTop = 0;
      });
    }

    const btnGuideBack = document.getElementById('btn-guide-back');
    if (btnGuideBack) {
      btnGuideBack.addEventListener('click', () => {
        playUiClick(420);
        showScreen('menu');
      });
    }

    const btnGuideBottomBack = document.getElementById('btn-guide-bottom-back');
    if (btnGuideBottomBack) {
      btnGuideBottomBack.addEventListener('click', () => {
        playUiClick(420);
        showScreen('menu');
      });
    }

    // Single Setup Navigation & Selections
    document.getElementById('btn-single-back').addEventListener('click', () => {
      playUiClick(420);
      showScreen('menu');
    });

    const tabAi = document.getElementById('tab-single-ai');
    const tabLocal = document.getElementById('tab-single-local');
    const panelAi = document.getElementById('panel-ai-count');
    const panelLocal = document.getElementById('panel-local-count');

    tabAi.addEventListener('click', () => {
      app.singleSubMode = 'ai';
      tabAi.classList.add('active');
      tabLocal.classList.remove('active');
      panelAi.classList.remove('hidden');
      panelLocal.classList.add('hidden');
      syncCampaignUI();
      playUiClick(520);
    });

    tabLocal.addEventListener('click', () => {
      app.singleSubMode = 'local';
      tabLocal.classList.add('active');
      tabAi.classList.remove('active');
      panelLocal.classList.remove('hidden');
      panelAi.classList.add('hidden');
      syncCampaignUI();
      playUiClick(520);
    });

    document.querySelectorAll('#panel-ai-count .count-card').forEach((card) => {
      card.addEventListener('click', () => {
        const cnt = Number(card.getAttribute('data-ai-count'));
        const cardCh = Number(card.getAttribute('data-chapter') || 0);
        if (cardCh > 0 && !isChapterUnlocked(cardCh)) {
          playUiClick(240);
          card.classList.remove('shake-locked');
          void card.offsetWidth;
          card.classList.add('shake-locked');
          showGlobalToast(t(cardCh === 2 ? 'toast_ch2_locked' : 'toast_ch3_locked'), 2800);
          return;
        }
        app.aiCount = cnt;
        if (cardCh > 0) {
          app.selectedChapter = cardCh;
          const highestInCh = Math.max(1, getHighestStageInChapter(cardCh));
          app.selectedStage = highestInCh;
          app.aiLevel = highestInCh;
        }
        syncCampaignUI();
        playUiClick(550);
      });
    });

    document.querySelectorAll('#panel-local-count .count-card').forEach((card) => {
      card.addEventListener('click', () => {
        app.localCount = Number(card.getAttribute('data-local-count'));
        document.querySelectorAll('#panel-local-count .count-card').forEach((c) => c.classList.remove('active'));
        card.classList.add('active');
        playUiClick(550);
      });
    });

    document.querySelectorAll('#single-tank-grid .tank-card').forEach((card) => {
      card.addEventListener('click', () => {
        app.myTankType = card.getAttribute('data-tank');
        document.querySelectorAll('#single-tank-grid .tank-card').forEach((c) => c.classList.remove('active'));
        card.classList.add('active');
        saveProfile();
        playUiClick(560);
      });
    });

    document.querySelectorAll('#single-map-chips .map-chip').forEach((chip) => {
      chip.addEventListener('click', () => {
        app.selectedMapType = chip.getAttribute('data-map');
        document.querySelectorAll('#single-map-chips .map-chip').forEach((c) => c.classList.remove('active'));
        chip.classList.add('active');
        playUiClick(560);
      });
    });

    const btnRewardSingle = document.getElementById('btn-reward-supply-single');
    if (btnRewardSingle) {
      btnRewardSingle.addEventListener('click', () => {
        playUiClick(600);
        if (app.bonusSupplyArmed) {
          alert(t('alert_already_supplied'));
          return;
        }
        requestRewardedAd('single_supply', () => {
          app.bonusSupplyArmed = true;
          syncRewardSupplyUI();
          playFanfareSound('win');
        });
      });
    }

    const btnRewardRoom = document.getElementById('btn-reward-supply-room');
    if (btnRewardRoom) {
      btnRewardRoom.addEventListener('click', () => {
        playUiClick(600);
        if (app.bonusSupplyArmed) {
          alert(t('alert_already_supplied'));
          return;
        }
        requestRewardedAd('room_supply', () => {
          app.bonusSupplyArmed = true;
          syncRewardSupplyUI();
          netSend({ type: 'set_bonus', bonusSupply: true });
          playFanfareSound('win');
        });
      });
    }

    document.getElementById('btn-start-single').addEventListener('click', () => {
      playUiClick(660);
      app.lastSingleAiOutcome = null;
      if (app.singleSubMode === 'ai' && app.aiCount > 0) {
        app.aiLevel = app.selectedStage;
      }
      startSingleGame();
    });

    // Multiplayer Lobby Actions
    document.getElementById('btn-lobby-back').addEventListener('click', () => {
      playUiClick(420);
      showScreen('menu');
    });

    document.getElementById('btn-refresh-rooms').addEventListener('click', () => {
      playUiClick(500);
      ensureNetworkConnected();
      netSend({ type: 'get_rooms' });
    });

    document.getElementById('btn-create-room').addEventListener('click', () => {
      playUiClick(620);
      ensureNetworkConnected();
      const titleInput = document.getElementById('input-room-title');
      const title = titleInput.value.trim() || t('default_room_title', { nick: app.nickname });
      netSend({
        type: 'create_room',
        title,
        nickname: app.nickname,
        tankType: app.myTankType,
        bonusSupply: Boolean(app.bonusSupplyArmed),
        mapType: 'random',
        stats: app.stats
      });
      titleInput.value = '';
    });

    // Multiplayer Waiting Room Actions
    document.getElementById('btn-room-leave').addEventListener('click', () => {
      playUiClick(420);
      netSend({ type: 'leave_room' });
      if (transportMode !== 'server') showScreen('lobby');
    });

    document.querySelectorAll('#room-tank-selector .mini-tank-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const t = btn.getAttribute('data-tank');
        app.myTankType = t;
        saveProfile();
        playUiClick(540);
        netSend({ type: 'select_tank', tankType: t });
      });
    });

    document.querySelectorAll('#room-map-selector .mini-map-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (btn.disabled) return;
        const m = btn.getAttribute('data-map');
        playUiClick(540);
        netSend({ type: 'select_map', mapType: m });
      });
    });

    document.querySelectorAll('.stamp-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        playUiClick(580);
        netSend({ type: 'room_chat', text: btn.getAttribute('data-msg') });
      });
    });

    document.getElementById('btn-host-start-match').addEventListener('click', () => {
      playUiClick(700);
      netSend({ type: 'start_match', bonusSupply: Boolean(app.bonusSupplyArmed) });
    });

    // Battle Screen Top & Camera Controls
    document.getElementById('btn-battle-exit').addEventListener('click', () => {
      const penalized = penalizeMidGameExit();
      clearTurnCountdown();
      clearPostGameRematchCountdown();
      clearAiTimer();
      stopShellFlightSound();
      app.activeShell = null;
      app.isAnimatingTurn = false;
      document.getElementById('gameover-modal').classList.add('hidden');
      if (app.mode === 'multi') {
        netSend({ type: 'leave_room', reason: 'mid_game_exit' });
        showScreen('lobby');
        netSend({ type: 'get_rooms' });
      } else {
        showScreen('single-setup');
      }
      if (penalized) {
        showGlobalToast(t('toast_mid_exit'), 3500);
      }
    });

    document.getElementById('btn-focus-me').addEventListener('click', () => {
      playUiClick(520);
      focusActiveTank(false);
    });
    document.getElementById('btn-floating-recenter').addEventListener('click', () => {
      playUiClick(520);
      focusActiveTank(false);
    });

    // Weapon Strip Buttons
    document.querySelectorAll('.wpn-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        selectWeapon(btn.getAttribute('data-wpn'));
      });
    });

    // Hold-Repeat Move / Angle / Power Fine Controls
    bindHoldButton('btn-move-left', () => performTankMove(-1), 60);
    bindHoldButton('btn-move-right', () => performTankMove(1), 60);
    bindHoldButton('btn-angle-up', () => adjustCannonAngle(1), 75);
    bindHoldButton('btn-angle-down', () => adjustCannonAngle(-1), 75);
    bindHoldButton('btn-power-minus', () => adjustPower(-1), 70);
    bindHoldButton('btn-power-plus', () => adjustPower(1), 70);

    document.getElementById('btn-fire').addEventListener('click', () => {
      ensureAudio();
      triggerPlayerFire();
    });

    const btnScatter = document.getElementById('btn-scatter');
    if (btnScatter) {
      btnScatter.addEventListener('click', () => {
        ensureAudio();
        triggerPlayerScatter();
      });
    }

    // Game Over Modal Buttons
    const voteMultiRematch = () => {
      if (app.rematchVoted) return;
      app.rematchVoted = true;
      const rematchBtn = document.getElementById('btn-modal-rematch');
      if (rematchBtn) {
        rematchBtn.disabled = true;
        rematchBtn.textContent = t('modal_btn_rematch_waiting');
      }
      netSend({
        type: 'rematch_vote',
        bonusSupply: Boolean(app.bonusSupplyArmed)
      });
    };

    const proceedSingleRematch = () => {
      document.getElementById('gameover-modal').classList.add('hidden');
      // Note: recordSingleStageVictory() already advanced app.selectedStage/app.aiLevel on victory!
      if (app.singleSubMode === 'ai' && app.aiCount > 0) {
        app.aiLevel = app.selectedStage;
        app.lastSingleAiOutcome = null;
      }
      startSingleGame();
    };

    const btnCelebrationHome = document.getElementById('btn-celebration-home');
    if (btnCelebrationHome) {
      btnCelebrationHome.addEventListener('click', () => {
        playUiClick(560);
        clearTurnCountdown();
        clearPostGameRematchCountdown();
        clearAiTimer();
        closeCelebrationModal();
        syncCampaignUI();
        showScreen('menu');
      });
    }

    const btnModalRewardRetry = document.getElementById('btn-modal-reward-retry');
    if (btnModalRewardRetry) {
      btnModalRewardRetry.addEventListener('click', () => {
        playUiClick(620);
        if (app.bonusSupplyArmed) {
          if (app.mode === 'multi') voteMultiRematch();
          else proceedSingleRematch();
          return;
        }
        requestRewardedAd('modal_boost', () => {
          app.bonusSupplyArmed = true;
          syncRewardSupplyUI();
          if (app.mode === 'multi') voteMultiRematch();
          else proceedSingleRematch();
        });
      });
    }

    document.getElementById('btn-modal-rematch').addEventListener('click', () => {
      playUiClick(620);
      if (app.mode === 'multi') {
        voteMultiRematch();
        return;
      }
      document.getElementById('gameover-modal').classList.add('hidden');
      // Show Interstitial Ad every 2 completed single matches
      if (app.completedMatchesCount > 0 && app.completedMatchesCount % 2 === 0) {
        requestInterstitialAd(() => {
          proceedSingleRematch();
        });
      } else {
        proceedSingleRematch();
      }
    });

    const btnModalLobby = document.getElementById('btn-modal-lobby');
    if (btnModalLobby) {
      btnModalLobby.addEventListener('click', () => {
        playUiClick(520);
        clearTurnCountdown();
        clearPostGameRematchCountdown();
        clearAiTimer();
        document.getElementById('gameover-modal').classList.add('hidden');
        if (app.mode === 'multi') {
          netSend({ type: 'post_game_exit', target: 'lobby' });
          showScreen('lobby');
          netSend({ type: 'get_rooms' });
        } else {
          showScreen('single-setup');
        }
      });
    }

    document.getElementById('btn-modal-exit').addEventListener('click', () => {
      playUiClick(460);
      clearTurnCountdown();
      clearPostGameRematchCountdown();
      clearAiTimer();
      document.getElementById('gameover-modal').classList.add('hidden');
      if (app.mode === 'multi') {
        netSend({ type: 'post_game_exit', target: 'menu' });
        showScreen('menu');
      } else {
        showScreen('menu');
      }
    });

    // Handle Abnormal Exit / Tab Close / App Force-Close
    const handleAbnormalUnload = () => {
      if (app.screen === 'game') {
        penalizeMidGameExit();
      }
      if (app.mode === 'multi' && (app.screen === 'game' || app.screen === 'room' || app.currentRoom || hostedServerlessRoom || joinedHostPeerId)) {
        try {
          netSend({ type: 'leave_room', reason: 'abnormal' });
        } catch (e) {}
      }
    };
    window.onAppForceClosing = handleAbnormalUnload;
    window.addEventListener('pagehide', handleAbnormalUnload);
    window.addEventListener('beforeunload', handleAbnormalUnload);

    renderTankCardPreviews();
    setupBattleCanvasDragAndMinimap();
    setupKeyboardControls();
    clearLegacyServiceWorkers();
    requestAnimationFrame(frameLoop);

    // Native Android hardware Back button / gesture handler
    window.handleAndroidBack = function () {
      const spModal = document.getElementById('stage-picker-modal');
      if (spModal && !spModal.classList.contains('hidden')) {
        closeStagePickerModal();
        return true;
      }
      const celebModal = document.getElementById('celebration-modal');
      if (celebModal && !celebModal.classList.contains('hidden')) {
        const homeBtn = document.getElementById('btn-celebration-home');
        if (homeBtn) homeBtn.click();
        return true;
      }
      const gameoverModal = document.getElementById('gameover-modal');
      if (gameoverModal && !gameoverModal.classList.contains('hidden')) {
        if (app.mode === 'multi') {
          const lobbyBtn = document.getElementById('btn-modal-lobby');
          if (lobbyBtn) lobbyBtn.click();
        } else {
          const exitBtn = document.getElementById('btn-modal-exit');
          if (exitBtn) exitBtn.click();
        }
        return true;
      }
      if (app.screen === 'game') {
        const battleExit = document.getElementById('btn-battle-exit');
        if (battleExit) battleExit.click();
        return true;
      }
      if (app.screen === 'room') {
        const roomLeave = document.getElementById('btn-room-leave');
        if (roomLeave) roomLeave.click();
        return true;
      }
      if (app.screen === 'lobby' || app.screen === 'single-setup' || app.screen === 'guide') {
        playUiClick(420);
        showScreen('menu');
        return true;
      }
      return false;
    };
  });
})();
