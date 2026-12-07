// ==========================================
// DAEPO FORTRESS - Shared Deterministic Game Engine (engine.js)
// Works in both Node.js (server.js) and Browser (game.js)
// ==========================================

(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.DaepoEngine = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const WORLD_WIDTH = 2800;
  const WORLD_HEIGHT = 900;
  const WATER_LEVEL = 862;
  const GRAVITY = 380;
  const WIND_ACCEL_SCALE = 8.5;
  const POWER_VELOCITY_SCALE = 10.2;
  const MAX_WIND = 15;
  const TANK_HIT_RADIUS = 22;
  const BARREL_LENGTH = 28;
  const TURN_FUEL_DEFAULT = 120;
  const MAX_AI_LEVEL = 30;
  const WIND_CHANGE_ROUNDS = 3; // 모든 참가 탱크가 3턴(3라운드) 진행할 때마다 바람 변경
  const MAX_SCATTER_USES = 5; // 게임당 산개 기술 최대 사용 횟수 (AI 및 모든 유저 동일 5회)

  function getAiLevelSpec(rawLevel) {
    const level = clamp(Math.round(Number(rawLevel) || 1), 1, MAX_AI_LEVEL);
    const t = (level - 1) / (MAX_AI_LEVEL - 1); // 0.0 at Lv.1 -> 1.0 at Lv.30
    const isElite = level >= 15;
    // Normalized progress inside Lv.1~14 (0..1) and inside Lv.15~30 (0..1)
    const earlyT = clamp((level - 1) / 13, 0, 1);
    const eliteT = isElite ? clamp((level - 15) / 15, 0, 1) : 0;

    let tierName = '훈련병';
    if (level >= 30) tierName = '전설보스';
    else if (level >= 26) tierName = '마스터';
    else if (level >= 21) tierName = '에이스';
    else if (level >= 15) tierName = '정예병';
    else if (level >= 10) tierName = '숙련병';
    else if (level >= 5) tierName = '일반병';

    // Sharp difficulty jump starting at Lv.15, escalating to supreme AI at Lv.30!
    if (!isElite) {
      return {
        level,
        t,
        isElite: false,
        tierName,
        hpScale: +(0.78 + 0.24 * earlyT).toFixed(2), // 0.78 -> 1.02
        dmgScale: +(0.70 + 0.26 * earlyT).toFixed(2), // 0.70 -> 0.96
        initAngleScatter: +(18.5 - 9.5 * earlyT).toFixed(2), // 18.5 -> 9.0 deg
        initPowerScatterMin: +(18.0 - 11.5 * earlyT).toFixed(2), // 18.0 -> 6.5
        initPowerScatterMax: +(31.0 - 18.5 * earlyT).toFixed(2), // 31.0 -> 12.5
        windFactor: +clamp((level - 1) / 18, 0, 0.72).toFixed(2), // 0 -> 0.72
        zeroingDecayBase: +(0.82 - 0.28 * earlyT).toFixed(2), // 0.82 -> 0.54
        baseZeroAngErr: +(13.5 - 7.0 * earlyT).toFixed(2), // 13.5 -> 6.5
        baseZeroPowErr: +(24.0 - 12.5 * earlyT).toFixed(2), // 24.0 -> 11.5
        minPowerNoiseFloor: +(7.5 * Math.pow(1 - earlyT * 0.65, 1.2)).toFixed(2),
        healChance: level <= 4 ? 0 : +(0.18 + 0.34 * earlyT).toFixed(2),
        specialWeaponChance: level <= 5 ? 0 : +(0.18 + 0.34 * earlyT).toFixed(2),
        scatterChance: level <= 6 ? 0.08 : +(0.14 + 0.18 * earlyT).toFixed(2),
        humanTargetBonus: Math.round(90 + 110 * earlyT)
      };
    }

    // Elite & Supreme AI (Lv.15 ~ Lv.30): dramatically stronger tactics, ballistic wind solver from shot 1, rapid zeroing!
    return {
      level,
      t,
      isElite: true,
      tierName,
      hpScale: +(1.12 + 0.33 * Math.pow(eliteT, 1.05)).toFixed(2), // 1.12 -> 1.45
      dmgScale: +(1.08 + 0.30 * Math.pow(eliteT, 1.05)).toFixed(2), // 1.08 -> 1.38
      initAngleScatter: +(4.6 - 4.1 * Math.pow(eliteT, 0.9)).toFixed(2), // 4.6 -> 0.5 deg
      initPowerScatterMin: +(2.6 - 2.5 * Math.pow(eliteT, 0.95)).toFixed(2), // 2.6 -> 0.1
      initPowerScatterMax: +(6.0 - 5.2 * Math.pow(eliteT, 0.95)).toFixed(2), // 6.0 -> 0.8
      windFactor: +clamp(0.82 + 0.18 * eliteT, 0.82, 1.0).toFixed(2), // 0.82 -> 1.00
      zeroingDecayBase: +(0.40 - 0.28 * Math.pow(eliteT, 0.9)).toFixed(2), // 0.40 -> 0.12
      baseZeroAngErr: +(3.6 - 3.2 * Math.pow(eliteT, 0.95)).toFixed(2), // 3.6 -> 0.4
      baseZeroPowErr: +(6.2 - 5.3 * Math.pow(eliteT, 0.95)).toFixed(2), // 6.2 -> 0.9
      minPowerNoiseFloor: +(1.8 * Math.pow(1 - eliteT * 0.92, 1.25)).toFixed(2), // 1.8 -> ~0.08
      healChance: +(0.62 + 0.34 * eliteT).toFixed(2), // 0.62 -> 0.96
      specialWeaponChance: +(0.60 + 0.34 * eliteT).toFixed(2), // 0.60 -> 0.94
      scatterChance: +(0.44 + 0.30 * eliteT).toFixed(2), // 0.44 -> 0.74
      humanTargetBonus: 500
    };
  }

  const PLAYER_PALETTE = [
    { name: '1P 블루', main: '#38bdf8', dark: '#0284c7', light: '#bae6fd', badge: '🔵' },
    { name: '2P 레드', main: '#fb7185', dark: '#e11d48', light: '#fecdd3', badge: '🔴' },
    { name: '3P 골드', main: '#fbbf24', dark: '#d97706', light: '#fde68a', badge: '🟡' },
    { name: '4P 그린', main: '#34d399', dark: '#059669', light: '#a7f3d0', badge: '🟢' }
  ];

  const TANK_TYPES = {
    cannon: {
      id: 'cannon',
      name: '캐논',
      subtitle: '밸런스형',
      icon: '🛡️',
      maxHp: 100,
      maxFuel: 120,
      dmgMult: 1.05,
      craterMult: 1.05,
      minAngle: 8,
      maxAngle: 84
    },
    duke: {
      id: 'duke',
      name: '헤비듀크',
      subtitle: '고화력형',
      icon: '💥',
      maxHp: 110,
      maxFuel: 95,
      dmgMult: 1.18,
      craterMult: 0.96,
      minAngle: 10,
      maxAngle: 80
    },
    multi: {
      id: 'multi',
      name: '크레이터',
      subtitle: '지형파괴형',
      icon: '🌋',
      maxHp: 100,
      maxFuel: 110,
      dmgMult: 0.95,
      craterMult: 1.38,
      minAngle: 6,
      maxAngle: 86
    },
    laser: {
      id: 'laser',
      name: '스피드',
      subtitle: '기동강화형',
      icon: '⚡',
      maxHp: 95,
      maxFuel: 165,
      dmgMult: 1.02,
      craterMult: 0.90,
      minAngle: 5,
      maxAngle: 85
    }
  };

  const WEAPONS = {
    normal: {
      id: 'normal',
      name: '일반탄',
      icon: '💣',
      ammo: -1, // unlimited
      shots: 1,
      baseDamage: 42,
      splashRadius: 68,
      craterRadius: 46,
      desc: '기본 포탄 (무제한)'
    },
    double: {
      id: 'double',
      name: '더블샷',
      icon: '🚀',
      ammo: 2,
      shots: 2,
      baseDamage: 29,
      splashRadius: 58,
      craterRadius: 36,
      desc: '연속 2발 발사'
    },
    power: {
      id: 'power',
      name: '고폭탄',
      icon: '☢️',
      ammo: 2,
      shots: 1,
      baseDamage: 62,
      splashRadius: 96,
      craterRadius: 74,
      desc: '강력한 폭발과 거대 크레이터'
    },
    teleport: {
      id: 'teleport',
      name: '이동탄',
      icon: '🌀',
      ammo: 1,
      shots: 1,
      baseDamage: 0,
      splashRadius: 0,
      craterRadius: 0,
      desc: '탄착 지점으로 내 탱크 순간이동'
    },
    heal: {
      id: 'heal',
      name: '수리키트',
      icon: '🔧',
      ammo: 1,
      shots: 0,
      healAmount: 35,
      desc: '즉시 체력 +35 회복 (턴 소모)'
    }
  };

  const MAP_THEMES = {
    mountains: {
      id: 'mountains',
      name: '험준한 설산',
      skyTop: '#0b1528',
      skyMid: '#1d3557',
      skyBot: '#457b9d',
      crust: '#e2e8f0',
      crustSub: '#94a3b8',
      soilTop: '#475569',
      soilBot: '#1e293b',
      water: '#0284c7'
    },
    canyon: {
      id: 'canyon',
      name: '붉은 대계곡',
      skyTop: '#1c1018',
      skyMid: '#4a1d24',
      skyBot: '#9a3412',
      crust: '#fb923c',
      crustSub: '#ea580c',
      soilTop: '#9a3412',
      soilBot: '#431407',
      water: '#ea580c'
    },
    hills: {
      id: 'hills',
      name: '초원 구릉지',
      skyTop: '#09192f',
      skyMid: '#153e63',
      skyBot: '#38bdf8',
      crust: '#4ade80',
      crustSub: '#16a34a',
      soilTop: '#78350f',
      soilBot: '#3f1d0b',
      water: '#0369a1'
    },
    twinpeaks: {
      id: 'twinpeaks',
      name: '쌍봉 화산분지',
      skyTop: '#0f0f1a',
      skyMid: '#2b193d',
      skyBot: '#6b21a8',
      crust: '#a855f7',
      crustSub: '#6b21a8',
      soilTop: '#334155',
      soilBot: '#0f172a',
      water: '#dc2626'
    },
    terrace: {
      id: 'terrace',
      name: '사막 단차고원',
      skyTop: '#172554',
      skyMid: '#1e40af',
      skyBot: '#f59e0b',
      crust: '#fcd34d',
      crustSub: '#d97706',
      soilTop: '#92400e',
      soilBot: '#451a03',
      water: '#0284c7'
    }
  };

  const MAP_TYPE_LIST = Object.keys(MAP_THEMES);

  // Deterministic Seeded PRNG (Mulberry32)
  function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
      a |= 0;
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function clamp(val, min, max) {
    return Math.max(min, Math.min(max, val));
  }

  // Generate diverse terrain heightmap (Float32Array of length WORLD_WIDTH + 1)
  // Remember: y=0 is top of sky, y=900 is bottom, WATER_LEVEL=862.
  // Smaller y = higher mountain peak; larger y = deeper valley.
  function generateTerrain(seed, requestedMapType) {
    const rng = mulberry32(seed || 12345);
    let mapType = requestedMapType;
    if (!mapType || mapType === 'random' || !MAP_THEMES[mapType]) {
      mapType = MAP_TYPE_LIST[Math.floor(rng() * MAP_TYPE_LIST.length)];
    }

    const terrain = new Float32Array(WORLD_WIDTH + 1);
    const p1 = rng() * Math.PI * 2;
    const p2 = rng() * Math.PI * 2;
    const p3 = rng() * Math.PI * 2;
    const p4 = rng() * Math.PI * 2;

    if (mapType === 'mountains') {
      // Rugged alpine peaks + valleys
      const numPeaks = 3 + Math.floor(rng() * 2);
      const peaks = [];
      for (let i = 0; i < numPeaks; i++) {
        peaks.push({
          cx: 380 + ((WORLD_WIDTH - 760) * (i + 0.2 + rng() * 0.6)) / numPeaks,
          amp: 170 + rng() * 145,
          sigma: 135 + rng() * 115
        });
      }
      for (let x = 0; x <= WORLD_WIDTH; x++) {
        const nx = x / WORLD_WIDTH;
        let y =
          655 +
          Math.sin(nx * Math.PI * 3.2 + p1) * 48 +
          Math.sin(nx * Math.PI * 7.5 + p2) * 24 +
          Math.sin(nx * Math.PI * 15 + p3) * 9;
        for (const pk of peaks) {
          const d = (x - pk.cx) / pk.sigma;
          y -= pk.amp * Math.exp(-0.5 * d * d);
        }
        terrain[x] = clamp(y, 235, 790);
      }
    } else if (mapType === 'canyon') {
      // High flanks, deep central gorge + central spire/island
      const gorgeCenter = WORLD_WIDTH * (0.44 + rng() * 0.12);
      const gorgeWidth = 340 + rng() * 120;
      const hasIsland = rng() > 0.35;
      for (let x = 0; x <= WORLD_WIDTH; x++) {
        const nx = x / WORLD_WIDTH;
        let y =
          500 +
          Math.sin(nx * Math.PI * 4.0 + p1) * 38 +
          Math.cos(nx * Math.PI * 9.0 + p2) * 18;
        const gd = (x - gorgeCenter) / gorgeWidth;
        // Carve deep canyon
        y += 285 * Math.exp(-0.5 * gd * gd);
        // Optional rocky pillar in the middle of the canyon
        if (hasIsland) {
          const id = (x - gorgeCenter) / 95;
          y -= 210 * Math.exp(-0.5 * id * id);
        }
        // Secondary side valley
        const v2 = (x - WORLD_WIDTH * (rng() > 0.5 ? 0.23 : 0.77)) / 180;
        y += 95 * Math.exp(-0.5 * v2 * v2);
        terrain[x] = clamp(y, 280, 815);
      }
    } else if (mapType === 'hills') {
      // Rolling hills and flat plains mix
      const flatCenter = WORLD_WIDTH * (0.3 + rng() * 0.4);
      for (let x = 0; x <= WORLD_WIDTH; x++) {
        const nx = x / WORLD_WIDTH;
        const wave =
          Math.sin(nx * Math.PI * 2.6 + p1) * 85 +
          Math.sin(nx * Math.PI * 5.8 + p2) * 42 +
          Math.sin(nx * Math.PI * 11.5 + p3) * 14;
        const fd = (x - flatCenter) / 340;
        const flatten = 1 - 0.72 * Math.exp(-0.5 * fd * fd);
        const y = 605 + wave * flatten;
        terrain[x] = clamp(y, 350, 775);
      }
    } else if (mapType === 'twinpeaks') {
      // Twin dramatic mountain peaks creating 3 distinct basins
      const pk1 = WORLD_WIDTH * (0.31 + rng() * 0.06);
      const pk2 = WORLD_WIDTH * (0.63 + rng() * 0.06);
      const a1 = 230 + rng() * 80;
      const a2 = 230 + rng() * 80;
      for (let x = 0; x <= WORLD_WIDTH; x++) {
        const nx = x / WORLD_WIDTH;
        let y =
          675 +
          Math.sin(nx * Math.PI * 5 + p1) * 30 +
          Math.sin(nx * Math.PI * 12 + p2) * 12;
        const d1 = (x - pk1) / 165;
        const d2 = (x - pk2) / 165;
        y -= a1 * Math.exp(-0.5 * d1 * d1);
        y -= a2 * Math.exp(-0.5 * d2 * d2);
        terrain[x] = clamp(y, 240, 800);
      }
    } else {
      // 'terrace': Stepped desert mesas, plains, and valleys
      const steps = 5 + Math.floor(rng() * 3);
      const stepHeights = [];
      for (let i = 0; i <= steps; i++) {
        stepHeights.push(410 + rng() * 320);
      }
      for (let x = 0; x <= WORLD_WIDTH; x++) {
        const nx = x / WORLD_WIDTH;
        const pos = nx * steps;
        const idx = Math.min(steps - 1, Math.floor(pos));
        const frac = pos - idx;
        // Smooth steep cliff S-curve between flat terraces
        const smooth = clamp((frac - 0.35) / 0.3, 0, 1);
        const sCurve = smooth * smooth * (3 - 2 * smooth);
        let y = stepHeights[idx] * (1 - sCurve) + stepHeights[idx + 1] * sCurve;
        y += Math.sin(nx * Math.PI * 10 + p4) * 10;
        terrain[x] = clamp(y, 310, 785);
      }
    }

    // Raise extreme left/right edges slightly so tanks don't immediately roll off the world border
    for (let x = 0; x < 90; x++) {
      const t = 1 - x / 90;
      terrain[x] = clamp(terrain[x] - t * t * 55, 220, 800);
      const rx = WORLD_WIDTH - x;
      terrain[rx] = clamp(terrain[rx] - t * t * 55, 220, 800);
    }

    // Light smoothing pass for clean rendering
    smoothTerrainSegment(terrain, 0, WORLD_WIDTH, 2);

    return { terrain, mapType };
  }

  function smoothTerrainSegment(terrain, startX, endX, passes) {
    const s = clamp(Math.floor(startX), 1, WORLD_WIDTH - 1);
    const e = clamp(Math.ceil(endX), 1, WORLD_WIDTH - 1);
    const tmp = new Float32Array(e - s + 1);
    for (let p = 0; p < passes; p++) {
      for (let x = s; x <= e; x++) {
        tmp[x - s] = (terrain[x - 1] + terrain[x] * 2 + terrain[x + 1]) * 0.25;
      }
      for (let x = s; x <= e; x++) {
        terrain[x] = tmp[x - s];
      }
    }
  }

  function flattenSpawnPad(terrain, cx, halfWidth) {
    const x0 = clamp(Math.round(cx), 80, WORLD_WIDTH - 80);
    const targetY = clamp(terrain[x0], 270, 775);
    const outer = halfWidth + 28;
    for (let x = Math.max(0, x0 - outer); x <= Math.min(WORLD_WIDTH, x0 + outer); x++) {
      const dist = Math.abs(x - x0);
      if (dist <= halfWidth) {
        terrain[x] = targetY;
      } else {
        const t = (dist - halfWidth) / (outer - halfWidth);
        const s = t * t * (3 - 2 * t);
        terrain[x] = targetY * (1 - s) + terrain[x] * s;
      }
    }
  }

  function getTerrainY(terrain, x) {
    const cx = clamp(x, 0, WORLD_WIDTH);
    const i0 = Math.floor(cx);
    const i1 = Math.min(WORLD_WIDTH, i0 + 1);
    const f = cx - i0;
    return terrain[i0] * (1 - f) + terrain[i1] * f;
  }

  function getTerrainSlopeAngle(terrain, x) {
    const x1 = clamp(x - 8, 0, WORLD_WIDTH);
    const x2 = clamp(x + 8, 0, WORLD_WIDTH);
    const dy = getTerrainY(terrain, x2) - getTerrainY(terrain, x1);
    return Math.atan2(dy, x2 - x1);
  }

  function createInitialAmmo() {
    return {
      normal: -1,
      double: WEAPONS.double.ammo,
      power: WEAPONS.power.ammo,
      teleport: WEAPONS.teleport.ammo,
      heal: WEAPONS.heal.ammo
    };
  }

  function nextWind(rng, currentWind) {
    if (typeof currentWind !== 'number') {
      return Math.round((rng() * 2 - 1) * 11);
    }
    // Gradual shift most turns, occasional strong gust
    if (rng() < 0.22) {
      return Math.round((rng() * 2 - 1) * MAX_WIND);
    }
    const delta = Math.round((rng() * 2 - 1) * 6);
    return clamp(currentWind + delta, -MAX_WIND, MAX_WIND);
  }

  // Create a full match state for 1~4 players
  // playersConfig: [{ id, nickname, isAi, tankType, slotIndex }]
  function createMatch(options) {
    const seed = (options && options.seed) || Math.floor(Math.random() * 2147483640) + 1;
    const aiLevel = clamp(Math.round(Number(options && options.aiLevel) || 1), 1, MAX_AI_LEVEL);
    const aiSpec = getAiLevelSpec(aiLevel);
    const rng = mulberry32(seed + 7919);
    const gen = generateTerrain(seed, options && options.mapType);
    const terrain = gen.terrain;
    const mapType = gen.mapType;

    const configs = (options && options.players) || [];
    const count = configs.length;

    // Distribute spawn X positions across WORLD_WIDTH with randomized distance tiers:
    // 40% Far (멀게), 30% Medium (중간 거리), 30% Close (가까이에)
    const minMargin = 160;
    const maxSpanAllowed = WORLD_WIDTH - minMargin * 2;
    const zoneOrder = Array.from({ length: count }, (_, i) => i);
    for (let i = zoneOrder.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      const tmp = zoneOrder[i];
      zoneOrder[i] = zoneOrder[j];
      zoneOrder[j] = tmp;
    }

    let spawnDistanceTier = 'far';
    let spanWidth = maxSpanAllowed;
    let spanStartX = minMargin;
    if (count >= 2) {
      const distRoll = rng();
      if (distRoll < 0.4) {
        // 40% probability: Far distance (멀게 배치)
        spawnDistanceTier = 'far';
        spanWidth = 1850 + rng() * 570;
      } else if (distRoll < 0.7) {
        // 30% probability: Medium distance (중간 거리 배치)
        spawnDistanceTier = 'medium';
        spanWidth = 1020 + rng() * 600;
      } else {
        // 30% probability: Close distance (가까이에 배치)
        spawnDistanceTier = 'close';
        const minClose = count === 2 ? 360 : count === 3 ? 480 : 600;
        const maxClose = count === 2 ? 780 : count === 3 ? 900 : 1020;
        spanWidth = minClose + rng() * (maxClose - minClose);
      }
      const minRequiredSpan = (count - 1) * 150;
      spanWidth = clamp(spanWidth, minRequiredSpan, maxSpanAllowed);
      spanStartX = minMargin + rng() * Math.max(0, maxSpanAllowed - spanWidth);
    }

    const players = configs.map((cfg, idx) => {
      const tankSpec = TANK_TYPES[cfg.tankType] || TANK_TYPES.cannon;
      const palette = PLAYER_PALETTE[idx % PLAYER_PALETTE.length];
      let spawnX;
      if (count === 1) {
        spawnX = 320 + Math.round(rng() * 180);
      } else {
        const zone = zoneOrder[idx];
        const base = spanStartX + (spanWidth * zone) / (count - 1);
        const stepSpan = spanWidth / (count - 1);
        const maxJitter = Math.min(90, stepSpan * 0.24);
        spawnX = clamp(
          Math.round(base + (rng() * 2 - 1) * maxJitter),
          minMargin,
          WORLD_WIDTH - minMargin
        );
      }
      flattenSpawnPad(terrain, spawnX, 24);
      const groundY = getTerrainY(terrain, spawnX);
      const facing = spawnX > WORLD_WIDTH * 0.5 ? -1 : 1;

      const isAiPlayer = Boolean(cfg.isAi);
      const hasBonusSupply = !isAiPlayer && Boolean(cfg.bonusSupply);
      const scaledMaxHp = isAiPlayer
        ? Math.max(60, Math.round((tankSpec.maxHp * aiSpec.hpScale) / 5) * 5)
        : tankSpec.maxHp + (hasBonusSupply ? 15 : 0);
      const initAmmo = createInitialAmmo();
      if (hasBonusSupply) {
        initAmmo.power += 1;
        initAmmo.double += 1;
        initAmmo.heal += 1;
      }

      return {
        id: String(cfg.id || `p_${idx + 1}`),
        slot: idx,
        nickname: cfg.nickname || (isAiPlayer ? `AI-${idx}` : `P${idx + 1}`),
        isAi: isAiPlayer,
        aiLevel: isAiPlayer ? aiLevel : 0,
        aiDmgScale: isAiPlayer ? aiSpec.dmgScale : 1.0,
        tankType: tankSpec.id,
        color: palette.main,
        colorDark: palette.dark,
        colorLight: palette.light,
        badge: palette.badge,
        x: spawnX,
        y: groundY,
        facing,
        angle: 45,
        power: 58,
        lastPower: null,
        hp: scaledMaxHp,
        maxHp: scaledMaxHp,
        fuel: tankSpec.maxFuel,
        maxFuel: tankSpec.maxFuel,
        alive: true,
        selectedWeapon: 'normal',
        ammo: initAmmo,
        scatterUsesLeft: MAX_SCATTER_USES,
        damageDealt: 0,
        kills: 0,
        deathOrder: 0,
        aiMemory: {}
      };
    });

    const aiCoopTeam = Boolean(
      options && options.aiCoopTeam !== undefined
        ? options.aiCoopTeam
        : players.some((p) => p.isAi) && players.filter((p) => !p.isAi).length === 1
    );

    // Face nearest opponent initially (in AI coop chapters, all AIs face the human player!)
    if (players.length >= 2) {
      for (const p of players) {
        let nearest = null;
        let bestD = Infinity;
        for (const other of players) {
          if (other.id === p.id) continue;
          if (aiCoopTeam && p.isAi && other.isAi) continue;
          const d = Math.abs(other.x - p.x);
          if (d < bestD) {
            bestD = d;
            nearest = other;
          }
        }
        if (nearest) {
          p.facing = nearest.x >= p.x ? 1 : -1;
        }
      }
    }

    // Practice targets if count === 1 (1인 영점 연습 모드)
    const practiceTargets = [];
    if (count === 1) {
      for (let i = 0; i < 3; i++) {
        practiceTargets.push(spawnPracticeTarget(terrain, rng, i));
      }
    }

    const wind = nextWind(rng, undefined);

    return {
      seed,
      aiLevel,
      aiCoopTeam,
      chapter: clamp(Math.round(Number(options && options.chapter) || 1), 1, 3),
      rngState: Math.floor(rng() * 2147483640) + 1,
      mapType,
      spawnDistanceTier,
      terrain,
      wind,
      turnIndex: 0,
      turnNumber: 1,
      roundNumber: 1,
      windRoundsLeft: WIND_CHANGE_ROUNDS,
      windChanged: false,
      isPractice: count === 1,
      practiceScore: 0,
      practiceTargets,
      players,
      deathCounter: 0,
      status: 'playing',
      winnerId: null
    };
  }

  function spawnPracticeTarget(terrain, rng, slotIdx) {
    const minX = 850 + slotIdx * 580;
    const maxX = Math.min(WORLD_WIDTH - 160, minX + 460);
    const tx = Math.round(minX + rng() * (maxX - minX));
    const ty = getTerrainY(terrain, tx) - 18;
    return {
      id: `target_${slotIdx}_${Math.floor(rng() * 10000)}`,
      slotIdx,
      x: tx,
      y: ty,
      radius: 26
    };
  }

  function stepMatchRng(match) {
    const r = mulberry32(match.rngState || 1);
    const val = r();
    match.rngState = Math.floor(r() * 2147483640) + 1;
    return val;
  }

  function getMuzzlePosition(player, terrain, overrideAngleDeg) {
    const slope = terrain ? getTerrainSlopeAngle(terrain, player.x) : 0;
    const turretBaseX = player.x;
    const turretBaseY = player.y - 16;
    const ang = typeof overrideAngleDeg === 'number' ? overrideAngleDeg : player.angle;
    const rad = (ang * Math.PI) / 180;
    const dirX = Math.cos(rad) * player.facing;
    const dirY = -Math.sin(rad);
    return {
      x: turretBaseX + dirX * BARREL_LENGTH,
      y: turretBaseY + dirY * BARREL_LENGTH,
      dirX,
      dirY,
      slope
    };
  }

  // Move active tank horizontally along terrain
  function moveTank(match, playerIdx, dir, distanceUnits) {
    const p = match.players[playerIdx];
    if (!p || !p.alive) return false;
    const stepDir = dir >= 0 ? 1 : -1;
    p.facing = stepDir;

    if (p.fuel <= 0) return false;
    const dist = clamp(distanceUnits || 3.2, 0.5, 16);
    const actualDist = Math.min(dist, p.fuel);
    const steps = Math.max(1, Math.ceil(actualDist));
    const perStep = actualDist / steps;

    let moved = 0;
    for (let i = 0; i < steps; i++) {
      const nextX = clamp(p.x + stepDir * perStep, 45, WORLD_WIDTH - 45);
      if (Math.abs(nextX - p.x) < 0.01) break;
      const curY = getTerrainY(match.terrain, p.x);
      const nextY = getTerrainY(match.terrain, nextX);
      const climb = curY - nextY; // positive means climbing uphill
      if (climb > perStep * 1.95) {
        // Cliff too steep to climb
        break;
      }
      p.x = nextX;
      p.y = nextY;
      moved += perStep;
      if (p.y >= WATER_LEVEL) {
        eliminatePlayer(match, p);
        break;
      }
    }

    p.fuel = Math.max(0, +(p.fuel - moved).toFixed(2));
    return moved > 0;
  }

  function eliminatePlayer(match, p) {
    if (!p.alive) return;
    p.hp = 0;
    p.alive = false;
    match.deathCounter = (match.deathCounter || 0) + 1;
    p.deathOrder = match.deathCounter;
  }

  // Carve circular crater into 1D terrain heightmap seamlessly
  function carveCrater(terrain, cx, cy, radius) {
    if (!radius || radius <= 0) return;
    const xStart = Math.max(1, Math.floor(cx - radius));
    const xEnd = Math.min(WORLD_WIDTH - 1, Math.ceil(cx + radius));
    const r2 = radius * radius;

    for (let x = xStart; x <= xEnd; x++) {
      const dx = x - cx;
      const d2 = dx * dx;
      if (d2 >= r2) continue;
      const halfChord = Math.sqrt(r2 - d2);
      const yTop = cy - halfChord;
      const yBot = cy + halfChord;

      if (yBot > terrain[x]) {
        if (terrain[x] >= yTop) {
          terrain[x] = yBot;
        } else {
          // Overhanging cliff collapses into carved cavity
          terrain[x] = terrain[x] + (yBot - yTop);
        }
        terrain[x] = Math.min(WORLD_HEIGHT + 30, terrain[x]);
      }
    }

    smoothTerrainSegment(terrain, xStart - 3, xEnd + 3, 2);
  }

  // Settle all alive tanks onto carved terrain; handle water/abyss deaths
  function settleTanks(match, attacker) {
    const events = [];
    for (const p of match.players) {
      if (!p.alive) continue;
      const newGroundY = getTerrainY(match.terrain, p.x);
      const fallDist = newGroundY - p.y;
      if (Math.abs(fallDist) > 0.2) {
        p.y = newGroundY;
      }
      if (p.y >= WATER_LEVEL) {
        const wasAlive = p.alive;
        eliminatePlayer(match, p);
        if (wasAlive && attacker && attacker.id !== p.id) {
          attacker.kills += 1;
        }
        events.push({ type: 'sink', playerId: p.id, x: p.x, y: p.y });
      }
    }
    if (match.isPractice && match.practiceTargets) {
      for (const t of match.practiceTargets) {
        t.y = Math.min(t.y, getTerrainY(match.terrain, t.x) - 18);
      }
    }
    return events;
  }

  // Simulate a single projectile flight from arbitrary position & velocity
  function traceProjectileFromPosition(
    match,
    shooter,
    startX,
    startY,
    startVx,
    startVy,
    windVal,
    ignoreSelfSteps = 22
  ) {
    let vx = startVx;
    let vy = startVy;
    const ax = windVal * WIND_ACCEL_SCALE;
    const ay = GRAVITY;

    let x = startX;
    let y = startY;

    const dt = 1 / 120;
    const maxTime = 11.0;
    const points = [{ x: +x.toFixed(1), y: +y.toFixed(1) }];
    let hitType = 'out';
    let hitTankId = null;
    let hitTargetId = null;

    let step = 0;
    const maxSteps = Math.ceil(maxTime / dt);

    while (step < maxSteps) {
      step++;
      vx += ax * dt;
      vy += ay * dt;
      x += vx * dt;
      y += vy * dt;

      if (step % 3 === 0) {
        points.push({ x: +x.toFixed(1), y: +y.toFixed(1) });
      }

      if (x < -80 || x > WORLD_WIDTH + 80 || y > WORLD_HEIGHT + 40) {
        hitType = 'out';
        break;
      }

      if (y >= WATER_LEVEL && (x < 0 || x > WORLD_WIDTH || getTerrainY(match.terrain, x) >= WATER_LEVEL)) {
        hitType = 'water';
        y = WATER_LEVEL;
        break;
      }

      if (x >= 0 && x <= WORLD_WIDTH) {
        let hitPlayer = null;
        for (const p of match.players) {
          if (!p.alive) continue;
          if (p.id === shooter.id && step < ignoreSelfSteps) continue;
          if (match.aiCoopTeam && shooter.isAi && p.isAi && p.id !== shooter.id) continue;
          const cx = p.x;
          const cy = p.y - 13;
          const dx = x - cx;
          const dy = y - cy;
          if (dx * dx + dy * dy <= TANK_HIT_RADIUS * TANK_HIT_RADIUS) {
            hitPlayer = p;
            break;
          }
        }
        if (hitPlayer) {
          hitType = 'tank';
          hitTankId = hitPlayer.id;
          break;
        }

        if (match.isPractice && match.practiceTargets) {
          let hitTgt = null;
          for (const tgt of match.practiceTargets) {
            const dx = x - tgt.x;
            const dy = y - tgt.y;
            if (dx * dx + dy * dy <= tgt.radius * tgt.radius) {
              hitTgt = tgt;
              break;
            }
          }
          if (hitTgt) {
            hitType = 'practice_target';
            hitTargetId = hitTgt.id;
            break;
          }
        }

        const groundY = getTerrainY(match.terrain, x);
        if (y >= groundY) {
          y = groundY;
          hitType = y >= WATER_LEVEL ? 'water' : 'terrain';
          break;
        }
      }
    }

    const lastPt = points[points.length - 1];
    if (!lastPt || lastPt.x !== +x.toFixed(1) || lastPt.y !== +y.toFixed(1)) {
      points.push({ x: +x.toFixed(1), y: +y.toFixed(1) });
    }

    return {
      points,
      hitX: +x.toFixed(1),
      hitY: +y.toFixed(1),
      hitType,
      hitTankId,
      hitTargetId,
      initVx: startVx,
      initVy: startVy
    };
  }

  // Simulate a single projectile flight using parabolic equation + wind acceleration
  // x(t) = x0 + vx0 * t + 0.5 * ax * t^2
  // y(t) = y0 + vy0 * t + 0.5 * g * t^2
  function traceProjectile(match, shooter, angleDeg, powerVal, windVal) {
    const muzzle = getMuzzlePosition(shooter, match.terrain, angleDeg);
    const speed = clamp(powerVal, 8, 100) * POWER_VELOCITY_SCALE;
    const rad = (angleDeg * Math.PI) / 180;
    const vx = Math.cos(rad) * shooter.facing * speed;
    const vy = -Math.sin(rad) * speed;
    return traceProjectileFromPosition(match, shooter, muzzle.x, muzzle.y, vx, vy, windVal, 22);
  }

  // Advance turn to next alive player & check victory condition
  function advanceTurnAndCheckWinner(match) {
    const alivePlayers = match.players.filter((p) => p.alive);

    if (match.isPractice) {
      if (alivePlayers.length === 0) {
        match.status = 'finished';
        match.winnerId = null;
        return;
      }
    } else if (match.aiCoopTeam) {
      // 1 vs N Chapter Mode: Human wins only when ALL AIs are defeated;
      // AI team wins immediately if the human player is eliminated!
      const aliveHumans = alivePlayers.filter((p) => !p.isAi);
      const aliveAis = alivePlayers.filter((p) => p.isAi);
      if (aliveHumans.length === 0 && aliveAis.length === 0) {
        match.status = 'finished';
        match.winnerId = null;
        return;
      }
      if (aliveHumans.length === 0) {
        match.status = 'finished';
        match.winnerId = aliveAis[0].id;
        return;
      }
      if (aliveAis.length === 0) {
        match.status = 'finished';
        match.winnerId = aliveHumans[0].id;
        return;
      }
    } else if (alivePlayers.length <= 1) {
      match.status = 'finished';
      match.winnerId = alivePlayers.length === 1 ? alivePlayers[0].id : null;
      return;
    }

    const prevIdx = match.turnIndex;
    const total = match.players.length;
    let nextIdx = match.turnIndex;
    for (let i = 1; i <= total; i++) {
      const cand = (match.turnIndex + i) % total;
      if (match.players[cand].alive) {
        nextIdx = cand;
        break;
      }
    }

    match.turnIndex = nextIdx;
    match.turnNumber += 1;

    // Refill active player's movement fuel for their new turn
    const nextPlayer = match.players[nextIdx];
    if (nextPlayer) {
      nextPlayer.fuel = nextPlayer.maxFuel;
    }

    // Update wind only after all participating alive tanks complete 3 turns (3 full rounds)
    let windChanged = false;
    if (nextIdx <= prevIdx) {
      match.roundNumber = (match.roundNumber || 1) + 1;
      const curLeft =
        typeof match.windRoundsLeft === 'number' ? match.windRoundsLeft : WIND_CHANGE_ROUNDS;
      match.windRoundsLeft = curLeft - 1;
      if (match.windRoundsLeft <= 0) {
        const rngVal = stepMatchRng(match);
        const localRng = mulberry32(Math.floor(rngVal * 2147483640) + match.turnNumber * 31);
        match.wind = nextWind(localRng, match.wind);
        match.windRoundsLeft = WIND_CHANGE_ROUNDS;
        windChanged = true;
      }
    }
    match.windChanged = windChanged;
  }

  function applyProjectileImpact(
    match,
    shooter,
    tankSpec,
    weapon,
    weaponId,
    trace,
    dmgScale,
    craterScale,
    craters,
    allDamageEvents,
    practiceHits
  ) {
    const projDamages = [];
    let effectiveCraterR = 0;

    if (weaponId === 'teleport') {
      if (
        (trace.hitType === 'terrain' || trace.hitType === 'tank') &&
        trace.hitX >= 45 &&
        trace.hitX <= WORLD_WIDTH - 45 &&
        trace.hitY < WATER_LEVEL - 4
      ) {
        shooter.x = clamp(trace.hitX, 45, WORLD_WIDTH - 45);
        shooter.y = getTerrainY(match.terrain, shooter.x);
      }
    } else if (trace.hitType === 'practice_target' && match.isPractice) {
      const idx = match.practiceTargets.findIndex((t) => t.id === trace.hitTargetId);
      if (idx !== -1) {
        const oldTgt = match.practiceTargets[idx];
        const ptsGain = Math.max(20, Math.round(100 * dmgScale));
        match.practiceScore += ptsGain;
        practiceHits.push({ x: oldTgt.x, y: oldTgt.y, points: ptsGain });
        const rVal = stepMatchRng(match);
        const subRng = mulberry32(Math.floor(rVal * 2147483640) + idx * 97);
        match.practiceTargets[idx] = spawnPracticeTarget(match.terrain, subRng, oldTgt.slotIdx);
      }
    } else if (trace.hitType === 'terrain' || trace.hitType === 'tank') {
      effectiveCraterR = Math.max(10, Math.round(weapon.craterRadius * tankSpec.craterMult * craterScale));
      const splashR = Math.max(24, Math.round(weapon.splashRadius * (dmgScale < 1 ? 0.78 : 1.0)));
      const aiDmgMult = shooter.isAi && shooter.aiDmgScale ? shooter.aiDmgScale : 1.0;
      const maxDmg = weapon.baseDamage * tankSpec.dmgMult * aiDmgMult * dmgScale;
      const minSplashDmg = dmgScale < 1 ? 1 : 4;

      for (const target of match.players) {
        if (!target.alive) continue;
        // In Chapter 1:2 / 1:3 AI Co-op mode, AI teammates do not deal friendly-fire damage to each other
        if (match.aiCoopTeam && shooter.isAi && target.isAi && target.id !== shooter.id) {
          continue;
        }
        const cx = target.x;
        const cy = target.y - 13;
        const dist = Math.hypot(trace.hitX - cx, trace.hitY - cy);
        const effectiveDist = Math.max(0, dist - TANK_HIT_RADIUS * 0.65);

        if (effectiveDist <= splashR) {
          const falloff = 1 - (effectiveDist / splashR) * 0.78;
          const dmg = Math.max(minSplashDmg, Math.round(maxDmg * falloff));
          target.hp = Math.max(0, target.hp - dmg);

          if (target.id !== shooter.id) {
            shooter.damageDealt += dmg;
          }
          const killed = target.hp <= 0;
          if (killed) {
            eliminatePlayer(match, target);
            if (target.id !== shooter.id) {
              shooter.kills += 1;
            }
          }
          const ev = {
            playerId: target.id,
            damage: dmg,
            killed,
            x: target.x,
            y: target.y - 24
          };
          projDamages.push(ev);
          allDamageEvents.push(ev);
        }
      }

      if (effectiveCraterR > 0) {
        carveCrater(match.terrain, trace.hitX, trace.hitY, effectiveCraterR);
        craters.push({ x: trace.hitX, y: trace.hitY, r: effectiveCraterR });
        const sinkEvents = settleTanks(match, shooter);
        for (const sk of sinkEvents) {
          const sinkDmg = {
            playerId: sk.playerId,
            damage: 999,
            killed: true,
            sank: true,
            x: sk.x,
            y: sk.y
          };
          projDamages.push(sinkDmg);
          allDamageEvents.push(sinkDmg);
        }
      }
    }

    return {
      projDamages,
      craterRadius: effectiveCraterR
    };
  }

  // Execute active player's turn action (fire weapon or use heal)
  function executeTurnAction(match, action) {
    if (!match || match.status !== 'playing') return null;
    const shooter = match.players[match.turnIndex];
    if (!shooter || !shooter.alive) return null;

    // Save pre-turn snapshot so mid-air 5-way scatter ("산개") can deterministically branch from the exact flight point
    if (!action._isScatterReplay) {
      match.lastPreTurnState = {
        terrain: new Float32Array(match.terrain),
        players: JSON.parse(JSON.stringify(match.players)),
        wind: match.wind,
        windRoundsLeft: match.windRoundsLeft,
        windChanged: match.windChanged,
        roundNumber: match.roundNumber,
        turnIndex: match.turnIndex,
        turnNumber: match.turnNumber,
        deathCounter: match.deathCounter,
        rngState: match.rngState,
        status: match.status,
        winnerId: match.winnerId,
        practiceScore: match.practiceScore,
        practiceTargets: JSON.parse(JSON.stringify(match.practiceTargets || [])),
        lastAction: {
          facing: action.facing,
          angle: action.angle,
          power: action.power,
          weapon: action.weapon
        }
      };
    }

    const tankSpec = TANK_TYPES[shooter.tankType] || TANK_TYPES.cannon;

    // Sync final position/facing/angle/power from action if valid
    if (action.facing === 1 || action.facing === -1) {
      shooter.facing = action.facing;
    }
    if (typeof action.angle === 'number' && !Number.isNaN(action.angle)) {
      shooter.angle = clamp(Math.round(action.angle), tankSpec.minAngle, tankSpec.maxAngle);
    }
    if (typeof action.power === 'number' && !Number.isNaN(action.power)) {
      shooter.power = clamp(Math.round(action.power * 10) / 10, 10, 100);
    }

    let weaponId = action.weapon || shooter.selectedWeapon || 'normal';
    if (!WEAPONS[weaponId]) weaponId = 'normal';
    if (weaponId !== 'normal' && (!shooter.ammo || shooter.ammo[weaponId] <= 0)) {
      weaponId = 'normal';
    }
    const weapon = WEAPONS[weaponId];

    // Consume limited ammo
    if (weaponId !== 'normal') {
      shooter.ammo[weaponId] = Math.max(0, shooter.ammo[weaponId] - 1);
      if (shooter.ammo[weaponId] <= 0) {
        shooter.selectedWeapon = 'normal';
      }
    }

    // Case 1: Heal Kit
    if (weaponId === 'heal') {
      const beforeHp = shooter.hp;
      shooter.hp = Math.min(shooter.maxHp, shooter.hp + weapon.healAmount);
      const healed = shooter.hp - beforeHp;
      advanceTurnAndCheckWinner(match);

      return {
        kind: 'heal',
        shooterId: shooter.id,
        weaponId: 'heal',
        healed,
        aiNote: action.aiNote || null,
        projectiles: [],
        craters: [],
        damages: [],
        practiceHits: [],
        wind: match.wind,
        windRoundsLeft: match.windRoundsLeft,
        windChanged: Boolean(match.windChanged),
        roundNumber: match.roundNumber,
        turnIndex: match.turnIndex,
        turnNumber: match.turnNumber,
        status: match.status,
        winnerId: match.winnerId,
        playersSnapshot: serializePlayers(match.players),
        practiceScore: match.practiceScore,
        practiceTargets: match.practiceTargets
      };
    }

    // Case 2: Projectile weapon (normal, double, power, teleport)
    shooter.lastPower = shooter.power;
    const projectiles = [];
    const craters = [];
    const allDamageEvents = [];
    const practiceHits = [];

    const canScatterWeapon =
      weaponId === 'normal' || weaponId === 'double' || weaponId === 'power';
    const hasScatterUses =
      typeof shooter.scatterUsesLeft !== 'number' || shooter.scatterUsesLeft > 0;
    const scatterSpec =
      canScatterWeapon && hasScatterUses && action.scatterSpec ? action.scatterSpec : null;

    if (scatterSpec) {
      const curLeft =
        typeof shooter.scatterUsesLeft === 'number' ? shooter.scatterUsesLeft : MAX_SCATTER_USES;
      shooter.scatterUsesLeft = Math.max(0, curLeft - 1);
    }

    const shotCount = weapon.shots || 1;
    for (let s = 0; s < shotCount; s++) {
      let shotAngle = shooter.angle;
      let shotPower = shooter.power;
      if (shotCount === 2) {
        // Tight Fortress double-shot grouping so accurate aim lands both shells
        shotAngle = clamp(shooter.angle + (s === 0 ? 0.18 : -0.18), 3, 88);
        shotPower = clamp(shooter.power + (s === 0 ? -0.25 : 0.25), 8, 100);
      }

      const trace = traceProjectile(match, shooter, shotAngle, shotPower, match.wind);

      // Check if user triggered mid-air 5-way scatter ("산개") on this projectile!
      if (scatterSpec && Number(scatterSpec.shotIndex || 0) === s && trace.points.length >= 3) {
        const splitIdx = clamp(
          Math.floor(Number(scatterSpec.splitStepIndex) || 1),
          1,
          trace.points.length - 2
        );
        const prePoints = trace.points.slice(0, splitIdx + 1);
        const splitPt = trace.points[splitIdx];
        const splitX = splitPt.x;
        const splitY = splitPt.y;

        // Elapsed time t = splitIdx * 3 * (1 / 120) = splitIdx * 0.025s
        const elapsedT = splitIdx * 0.025;
        const ax = match.wind * WIND_ACCEL_SCALE;
        const ay = GRAVITY;
        const vxCur = (trace.initVx || 0) + ax * elapsedT;
        const vyCur = (trace.initVy || 0) + ay * elapsedT;

        // Each of the 5 sub-shells deals 20% (1/5) of the weapon's destructive power!
        // For double-shot scattered on shot 0, total double-shot damage is 2 * weapon.baseDamage, so 20% of total = 0.4 * single rocket baseDamage.
        const perSubDmgScale = weaponId === 'double' && s === 0 ? 0.4 : 0.2;
        const perSubCraterScale = 0.46;

        const subProjectiles = [];
        for (let m = 0; m < 5; m++) {
          const offsetIdx = m - 2; // -2, -1, 0, +1, +2
          const subVx = vxCur * 0.34 + offsetIdx * 68;
          const subVy = Math.max(90, vyCur * 0.35 + 135) + Math.abs(offsetIdx) * 18;
          const subTrace = traceProjectileFromPosition(
            match,
            shooter,
            splitX,
            splitY,
            subVx,
            subVy,
            match.wind,
            0
          );
          const imp = applyProjectileImpact(
            match,
            shooter,
            tankSpec,
            weapon,
            weaponId,
            subTrace,
            perSubDmgScale,
            perSubCraterScale,
            craters,
            allDamageEvents,
            practiceHits
          );
          subProjectiles.push({
            subIndex: m,
            offsetIdx,
            points: subTrace.points,
            hitX: subTrace.hitX,
            hitY: subTrace.hitY,
            hitType: subTrace.hitType,
            craterRadius: imp.craterRadius,
            damages: imp.projDamages
          });
        }

        projectiles.push({
          isScattered: true,
          splitStepIndex: splitIdx,
          splitX,
          splitY,
          points: prePoints,
          hitX: splitX,
          hitY: splitY,
          hitType: 'scatter_split',
          craterRadius: 0,
          damages: [],
          subProjectiles
        });

        // If double-shot was scattered into 5 sub-shells on the 1st rocket (carrying 5 x 20% = 100% of double-shot damage), stop here
        if (weaponId === 'double' && s === 0) {
          break;
        }
        continue;
      }

      const imp = applyProjectileImpact(
        match,
        shooter,
        tankSpec,
        weapon,
        weaponId,
        trace,
        1.0,
        1.0,
        craters,
        allDamageEvents,
        practiceHits
      );

      projectiles.push({
        points: trace.points,
        hitX: trace.hitX,
        hitY: trace.hitY,
        hitType: trace.hitType,
        craterRadius: imp.craterRadius,
        damages: imp.projDamages
      });
    }

    // Record feedback into AI memory if shooter is AI
    if (shooter.isAi && action.aiTargetId && projectiles.length > 0) {
      updateAiZeroingMemory(match, shooter, action.aiTargetId, projectiles[0]);
    }

    advanceTurnAndCheckWinner(match);

    return {
      kind: 'shot',
      isScattered: Boolean(scatterSpec),
      scatterShotIndex: scatterSpec ? Number(scatterSpec.shotIndex || 0) : null,
      scatterStepIndex: scatterSpec ? Number(scatterSpec.splitStepIndex || 1) : null,
      shooterId: shooter.id,
      weaponId,
      facing: shooter.facing,
      angle: shooter.angle,
      power: shooter.power,
      aiNote: action.aiNote || null,
      projectiles,
      craters,
      damages: allDamageEvents,
      practiceHits,
      wind: match.wind,
      windRoundsLeft: match.windRoundsLeft,
      windChanged: Boolean(match.windChanged),
      roundNumber: match.roundNumber,
      turnIndex: match.turnIndex,
      turnNumber: match.turnNumber,
      status: match.status,
      winnerId: match.winnerId,
      playersSnapshot: serializePlayers(match.players),
      practiceScore: match.practiceScore,
      practiceTargets: match.practiceTargets
    };
  }

  // Re-evaluate the just-fired turn action with mid-air 5-way scatter ("산개") at splitStepIndex
  function executeScatterOnLastTurn(match, splitStepIndex, shotIndex = 0) {
    if (!match || !match.lastPreTurnState) return null;
    const snap = match.lastPreTurnState;
    const wId = snap.lastAction && snap.lastAction.weapon;
    if (wId !== 'normal' && wId !== 'double' && wId !== 'power') return null;
    const snapShooter = snap.players && snap.players[snap.turnIndex];
    if (
      snapShooter &&
      typeof snapShooter.scatterUsesLeft === 'number' &&
      snapShooter.scatterUsesLeft <= 0
    ) {
      return null;
    }

    match.terrain = new Float32Array(snap.terrain);
    match.players = JSON.parse(JSON.stringify(snap.players));
    match.wind = snap.wind;
    match.windRoundsLeft = snap.windRoundsLeft;
    match.windChanged = snap.windChanged;
    match.roundNumber = snap.roundNumber;
    match.turnIndex = snap.turnIndex;
    match.turnNumber = snap.turnNumber;
    match.deathCounter = snap.deathCounter;
    match.rngState = snap.rngState;
    match.status = snap.status;
    match.winnerId = snap.winnerId;
    match.practiceScore = snap.practiceScore;
    match.practiceTargets = JSON.parse(JSON.stringify(snap.practiceTargets || []));

    return executeTurnAction(match, {
      ...snap.lastAction,
      _isScatterReplay: true,
      scatterSpec: {
        splitStepIndex: Math.max(1, Math.floor(Number(splitStepIndex) || 1)),
        shotIndex: Math.max(0, Math.floor(Number(shotIndex) || 0))
      }
    });
  }

  // ==========================================
  // AI Zeroing-In (영점 조절) + 1~30 Level Difficulty Scaling
  // 1. Calculates horizontal/vertical distance to target
  // 2. Starts with level-scaled angle/power error on initial shot
  // 3. Uses shot impact feedback to progressively shrink error and lock onto target
  // ==========================================
  function solveBallisticPower(match, shooter, target, angleDeg, includeWind) {
    const windToUse =
      typeof includeWind === 'number'
        ? match.wind * includeWind
        : includeWind
        ? match.wind
        : 0;
    const muzzle = getMuzzlePosition(shooter, match.terrain, angleDeg);
    const dxGoal = Math.abs(target.x - muzzle.x);

    let bestPower = 55;
    let bestErr = Infinity;

    // Coarse scan across power 12..100
    for (let p = 12; p <= 100; p += 4) {
      const sim = quickSimulateLanding(muzzle, shooter.facing, angleDeg, p, windToUse, match.terrain, target);
      const err = Math.hypot(sim.x - target.x, (sim.y - target.y) * 0.45) + (sim.blockedEarly ? 380 : 0);
      if (err < bestErr) {
        bestErr = err;
        bestPower = p;
      }
    }

    // Fine scan around bestPower (0.2 precision for long-range craters)
    const fineStart = Math.max(10, bestPower - 4);
    const fineEnd = Math.min(100, bestPower + 4);
    for (let p = fineStart; p <= fineEnd; p += 0.2) {
      const sim = quickSimulateLanding(muzzle, shooter.facing, angleDeg, p, windToUse, match.terrain, target);
      const err = Math.hypot(sim.x - target.x, (sim.y - target.y) * 0.45) + (sim.blockedEarly ? 380 : 0);
      if (err < bestErr) {
        bestErr = err;
        bestPower = p;
      }
    }

    return { power: bestPower, err: bestErr };
  }

  function quickSimulateLanding(muzzle, facing, angleDeg, powerVal, windVal, terrain, target) {
    const speed = powerVal * POWER_VELOCITY_SCALE;
    const rad = (angleDeg * Math.PI) / 180;
    let vx = Math.cos(rad) * facing * speed;
    let vy = -Math.sin(rad) * speed;
    const ax = windVal * WIND_ACCEL_SCALE;
    const ay = GRAVITY;
    let x = muzzle.x;
    let y = muzzle.y;
    const dt = 1 / 120;
    const totalDx = Math.abs(target.x - muzzle.x);

    for (let step = 0; step < 1300; step++) {
      vx += ax * dt;
      vy += ay * dt;
      x += vx * dt;
      y += vy * dt;

      if (x < 0 || x > WORLD_WIDTH || y > WORLD_HEIGHT) break;
      const dxTarget = x - target.x;
      const dyTarget = y - (target.y - 12);
      if (dxTarget * dxTarget + dyTarget * dyTarget <= TANK_HIT_RADIUS * TANK_HIT_RADIUS) {
        return { x, y, blockedEarly: false };
      }
      const gy = getTerrainY(terrain, x);
      if (y >= gy) {
        const traveled = Math.abs(x - muzzle.x);
        const blockedEarly = totalDx > 160 && traveled < totalDx * 0.68;
        return { x, y: gy, blockedEarly };
      }
    }
    return { x, y, blockedEarly: false };
  }

  function computeAiTurn(match, aiIdx) {
    const ai = match.players[aiIdx];
    if (!ai || !ai.alive) return null;
    const tankSpec = TANK_TYPES[ai.tankType] || TANK_TYPES.cannon;
    const aiSpec = getAiLevelSpec(match.aiLevel || ai.aiLevel || 1);

    const rSeed = stepMatchRng(match);
    const rng = mulberry32(Math.floor(rSeed * 2147483640) + match.turnNumber * 131 + aiIdx * 17);

    // 1. Emergency Repair if low HP (scaled by AI level; Lv.15+ heals proactively)
    const healHpThreshold = aiSpec.isElite ? Math.round(ai.maxHp * 0.48) : 42;
    if (ai.hp <= healHpThreshold && ai.ammo.heal > 0 && aiSpec.healChance > 0 && rng() < aiSpec.healChance) {
      return {
        moves: [],
        facing: ai.facing,
        angle: ai.angle,
        power: ai.power,
        weapon: 'heal',
        aiNote: `🔧 [Lv.${aiSpec.level} ${aiSpec.tierName}] 긴급 수리 키트 사용!`
      };
    }

    // 2. Select target:
    // In 1:2 (Chapter 2) & 1:3 (Chapter 3) AI Co-op mode, ALL AIs exclusively attack the human player!
    let enemies = match.players.filter((p) => p.alive && p.id !== ai.id);
    if (match.aiCoopTeam) {
      const humanEnemies = enemies.filter((p) => !p.isAi);
      if (humanEnemies.length > 0) enemies = humanEnemies;
    }
    if (enemies.length === 0) return null;

    let target = enemies[0];
    let bestScore = -Infinity;
    for (const e of enemies) {
      const dist = Math.abs(e.x - ai.x);
      const mem = ai.aiMemory[e.id];
      const lockBonus = mem ? mem.shots * (150 + aiSpec.level * 5) : 0;
      const humanBonus = !e.isAi ? aiSpec.humanTargetBonus : 0;
      const lowHpBonus = (130 - e.hp) * (1.2 + aiSpec.level * 0.06);
      const score = -dist * 0.45 + lockBonus + humanBonus + lowHpBonus + rng() * 90;
      if (score > bestScore) {
        bestScore = score;
        target = e;
      }
    }

    // 3. Optional tactical movement (avoid cliff edge, escape deep craters, or reposition)
    const moves = [];
    const moveProb = aiSpec.isElite ? 0.52 + (aiSpec.level - 15) * 0.015 : 0.25 + (aiSpec.level / MAX_AI_LEVEL) * 0.25;
    if (ai.fuel >= 25 && (ai.y > WATER_LEVEL - 48 || rng() < moveProb)) {
      const wantDir =
        ai.x < 140 ? 1 : ai.x > WORLD_WIDTH - 140 ? -1 : target.x > ai.x ? 1 : -1;
      const moveDir = rng() < 0.72 ? wantDir : -wantDir;
      const moveSteps = (aiSpec.isElite ? 4 : 3) + Math.floor(rng() * (aiSpec.isElite ? 8 : 6));
      for (let m = 0; m < moveSteps; m++) {
        if (moveTank(match, aiIdx, moveDir, 4.5)) {
          moves.push({ x: +ai.x.toFixed(1), y: +ai.y.toFixed(1), facing: ai.facing, fuel: ai.fuel });
        } else {
          break;
        }
      }
    }

    ai.facing = target.x >= ai.x ? 1 : -1;

    // 4. Inspect memory & check if target moved significantly since last shot
    if (!ai.aiMemory[target.id]) {
      ai.aiMemory[target.id] = {
        shots: 0,
        lastTargetX: target.x,
        preferredAngle: 44 + Math.round(rng() * 18),
        blockedCount: 0,
        lastRangeErr: 0
      };
    }
    const mem = ai.aiMemory[target.id];
    const targetMovedDist = Math.abs(target.x - mem.lastTargetX);
    if (targetMovedDist > 65 && mem.shots > 0) {
      // High-level AI (Lv.15+) retains target lock much better when user relocates
      const degrade = aiSpec.level >= 24 ? 0 : aiSpec.isElite ? 1 : targetMovedDist > 140 ? 2 : 1;
      mem.shots = Math.max(1, mem.shots - degrade);
    }

    // Helper: find best unobstructed angle & power using ballistic terrain solver
    const findOptimalBallisticAngle = (preferAngle) => {
      const candidates = aiSpec.isElite
        ? [preferAngle, 44, 50, 56, 62, 68, 74, 80, 38]
        : [preferAngle, 48, 56, 64, 72, 78, 40];
      let bestAng = preferAngle;
      let bestCand = solveBallisticPower(match, ai, target, preferAngle, aiSpec.windFactor);
      let bestComposite = Infinity;
      for (const ca of candidates) {
        if (ca < tankSpec.minAngle || ca > tankSpec.maxAngle) continue;
        const cand = solveBallisticPower(match, ai, target, ca, aiSpec.windFactor);
        const checkLow = quickSimulateLanding(
          getMuzzlePosition(ai, match.terrain, ca),
          ai.facing,
          ca,
          Math.max(10, cand.power - 1.0),
          match.wind * aiSpec.windFactor,
          match.terrain,
          target
        );
        const ridgePenalty = Math.abs(checkLow.x - target.x) > 105 ? 75 : 0;
        const composite = cand.err + ridgePenalty;
        if (composite < bestComposite) {
          bestComposite = composite;
          bestCand = cand;
          bestAng = ca;
        }
      }
      return { bestAng, bestCand };
    };

    // 5. Determine optimal feasible angle
    const dx = Math.abs(target.x - ai.x);
    let baseAngle = dx > 1650 ? 45 : mem.preferredAngle;
    baseAngle = clamp(baseAngle, tankSpec.minAngle + 5, Math.min(68, tankSpec.maxAngle - 4));

    // 6. Compute baseline power & apply Level 1~30 Zeroing-In error scaling (Major spike at Lv.15+!)
    const shots = mem.shots;
    let chosenAngle;
    let chosenPower;
    let aiStageNote;

    if (shots === 0) {
      let roughPower;
      if (aiSpec.isElite) {
        // Elite & Supreme AI (Lv.15~30) computes full terrain + wind ballistic solution even on Shot 1!
        const opt = findOptimalBallisticAngle(baseAngle);
        const angleNoise = (rng() * 2 - 1) * aiSpec.initAngleScatter;
        chosenAngle = clamp(Math.round(opt.bestAng + angleNoise), tankSpec.minAngle, tankSpec.maxAngle);
        const solvedInit = solveBallisticPower(match, ai, target, chosenAngle, aiSpec.windFactor);
        roughPower = solvedInit.power;
      } else {
        // Lv.1~14 uses simpler parabolic estimate with wider scatter
        const angleNoise = (rng() * 2 - 1) * aiSpec.initAngleScatter;
        chosenAngle = clamp(Math.round(baseAngle + angleNoise), 32, 64);
        const dy = ai.y - target.y;
        const rad = (chosenAngle * Math.PI) / 180;
        const sin2 = Math.max(0.35, Math.sin(2 * rad));
        const effectiveRange = Math.max(120, dx + dy * 0.85);
        const v0 = Math.sqrt((effectiveRange * GRAVITY) / sin2);
        roughPower = v0 / POWER_VELOCITY_SCALE;
      }

      const randSign = rng() < 0.5 ? -1 : 1;
      const scatterSpan = Math.max(0.2, aiSpec.initPowerScatterMax - aiSpec.initPowerScatterMin);
      const powerNoise = randSign * (aiSpec.initPowerScatterMin + rng() * scatterSpan);

      chosenPower = clamp(Math.round((roughPower + powerNoise) * 10) / 10, 12, 100);
      aiStageNote =
        aiSpec.isElite
          ? `📡 [Lv.${aiSpec.level} ${aiSpec.tierName}] 정밀 레이더 초탄 조준 (${Math.round(dx)}m)`
          : `📡 [Lv.${aiSpec.level} ${aiSpec.tierName}] 거리 ${Math.round(dx)}m 초기 탐색 사격`;
    } else {
      const opt = findOptimalBallisticAngle(baseAngle);
      const bestAng = opt.bestAng;

      // Level-scaled error decay with each consecutive shot
      const decay = Math.pow(aiSpec.zeroingDecayBase, shots);
      const maxAngErr = Math.max(aiSpec.level >= 27 ? 0 : aiSpec.isElite ? 0.35 : 0.9, aiSpec.baseZeroAngErr * decay);
      const maxPowErr = Math.max(aiSpec.minPowerNoiseFloor, aiSpec.baseZeroPowErr * decay);

      const angErr = (rng() * 2 - 1) * maxAngErr;
      chosenAngle = clamp(Math.round(bestAng + angErr), tankSpec.minAngle, tankSpec.maxAngle);

      const exactForChosen = solveBallisticPower(match, ai, target, chosenAngle, aiSpec.windFactor);
      const powErr = (rng() * 2 - 1) * maxPowErr;
      chosenPower = clamp(Math.round((exactForChosen.power + powErr) * 10) / 10, 12, 100);

      if (shots === 1) {
        aiStageNote = `🎯 [Lv.${aiSpec.level} ${aiSpec.tierName}] 탄착 오차 분석 → 1차 영점 보정`;
      } else if (shots === 2) {
        aiStageNote = `🎯 [Lv.${aiSpec.level} ${aiSpec.tierName}] 정밀 영점 수렴 중`;
      } else {
        aiStageNote = `🔥 [Lv.${aiSpec.level} ${aiSpec.tierName}] 영점 고정 완료! 정밀 포격`;
      }
    }

    // Choose special weapon based on AI level and zeroing confidence
    let weapon = 'normal';
    const canUseSpecial =
      aiSpec.specialWeaponChance > 0 &&
      (shots >= 2 || (aiSpec.isElite && shots >= 1) || (aiSpec.level >= 28 && shots >= 0));
    if (canUseSpecial) {
      if (ai.ammo.power > 0 && rng() < aiSpec.specialWeaponChance) {
        weapon = 'power';
      } else if (ai.ammo.double > 0 && rng() < aiSpec.specialWeaponChance * 1.1) {
        weapon = 'double';
      }
    }

    // AI can also tactically use mid-air 5-way scatter ("산개") up to 5 times per match!
    let aiScatterStepIndex = null;
    const aiScatterLeft =
      typeof ai.scatterUsesLeft === 'number' ? ai.scatterUsesLeft : MAX_SCATTER_USES;
    const scatterProb = typeof aiSpec.scatterChance === 'number' ? aiSpec.scatterChance : 0.36;
    if (
      aiScatterLeft > 0 &&
      (weapon === 'normal' || weapon === 'double' || weapon === 'power') &&
      rng() < scatterProb
    ) {
      const previewTrace = traceProjectile(match, ai, chosenAngle, chosenPower, match.wind);
      if (previewTrace && previewTrace.points && previewTrace.points.length >= 10) {
        // Pick the mid-air point where the shell is descending or passing over the target region
        const goalX = target.x - ai.facing * 42;
        let bestStep = -1;
        let bestDist = Infinity;
        const minStep = Math.max(3, Math.floor(previewTrace.points.length * 0.35));
        const maxStep = Math.max(minStep, previewTrace.points.length - 3);
        for (let k = minStep; k <= maxStep; k++) {
          const pt = previewTrace.points[k];
          if (pt.y > target.y - 28) continue; // must still be airborne above target
          const d = Math.abs(pt.x - goalX);
          if (d < bestDist) {
            bestDist = d;
            bestStep = k;
          }
        }
        if (bestStep >= 3 && bestDist <= 180) {
          aiScatterStepIndex = bestStep;
          aiStageNote += ` · 💥산개(${aiScatterLeft}/5)`;
        }
      }
    }

    return {
      moves,
      facing: ai.facing,
      angle: chosenAngle,
      power: chosenPower,
      weapon,
      aiTargetId: target.id,
      aiScatterStepIndex,
      aiNote: aiStageNote
    };
  }

  function updateAiZeroingMemory(match, ai, targetId, firstProj) {
    const target = match.players.find((p) => p.id === targetId);
    if (!target || !firstProj) return;
    if (!ai.aiMemory[targetId]) {
      ai.aiMemory[targetId] = {
        shots: 0,
        lastTargetX: target.x,
        preferredAngle: ai.angle,
        blockedCount: 0,
        lastRangeErr: 0
      };
    }
    const mem = ai.aiMemory[targetId];
    mem.shots += 1;
    mem.lastTargetX = target.x;

    const intendedDist = Math.abs(target.x - ai.x);
    const actualDist = Math.abs(firstProj.hitX - ai.x);
    if (intendedDist > 180 && actualDist < intendedDist * 0.62 && firstProj.hitY < Math.min(ai.y, target.y) - 20) {
      // Hit an intermediate mountain peak
      mem.blockedCount = Math.min(3, (mem.blockedCount || 0) + 1);
    } else {
      mem.blockedCount = 0;
      mem.preferredAngle = ai.angle;
    }
    mem.lastRangeErr = actualDist - intendedDist;
  }

  function serializePlayers(players) {
    return players.map((p) => ({
      id: p.id,
      slot: p.slot,
      nickname: p.nickname,
      isAi: p.isAi,
      aiLevel: p.aiLevel || 0,
      aiDmgScale: p.aiDmgScale || 1,
      tankType: p.tankType,
      color: p.color,
      colorDark: p.colorDark,
      colorLight: p.colorLight,
      badge: p.badge,
      x: +p.x.toFixed(1),
      y: +p.y.toFixed(1),
      facing: p.facing,
      angle: p.angle,
      power: p.power,
      lastPower: p.lastPower,
      hp: p.hp,
      maxHp: p.maxHp,
      fuel: +p.fuel.toFixed(1),
      maxFuel: p.maxFuel,
      alive: p.alive,
      selectedWeapon: p.selectedWeapon,
      ammo: { ...p.ammo },
      scatterUsesLeft:
        typeof p.scatterUsesLeft === 'number' ? p.scatterUsesLeft : MAX_SCATTER_USES,
      damageDealt: p.damageDealt,
      kills: p.kills,
      deathOrder: p.deathOrder
    }));
  }

  function exportMatchState(match) {
    return {
      seed: match.seed,
      mapType: match.mapType,
      spawnDistanceTier: match.spawnDistanceTier || 'far',
      aiLevel: match.aiLevel || 1,
      aiCoopTeam: Boolean(match.aiCoopTeam),
      chapter: match.chapter || 1,
      terrain: Array.from(match.terrain, (v) => Math.round(v * 10) / 10),
      wind: match.wind,
      windRoundsLeft:
        typeof match.windRoundsLeft === 'number' ? match.windRoundsLeft : WIND_CHANGE_ROUNDS,
      windChanged: Boolean(match.windChanged),
      roundNumber: match.roundNumber || 1,
      turnIndex: match.turnIndex,
      turnNumber: match.turnNumber,
      isPractice: match.isPractice,
      practiceScore: match.practiceScore,
      practiceTargets: match.practiceTargets,
      status: match.status,
      winnerId: match.winnerId,
      players: serializePlayers(match.players)
    };
  }

  return {
    WORLD_WIDTH,
    WORLD_HEIGHT,
    WATER_LEVEL,
    GRAVITY,
    WIND_ACCEL_SCALE,
    POWER_VELOCITY_SCALE,
    MAX_WIND,
    TANK_HIT_RADIUS,
    BARREL_LENGTH,
    TURN_FUEL_DEFAULT,
    MAX_AI_LEVEL,
    WIND_CHANGE_ROUNDS,
    MAX_SCATTER_USES,
    PLAYER_PALETTE,
    TANK_TYPES,
    WEAPONS,
    MAP_THEMES,
    MAP_TYPE_LIST,
    getAiLevelSpec,
    mulberry32,
    clamp,
    generateTerrain,
    getTerrainY,
    getTerrainSlopeAngle,
    getMuzzlePosition,
    createMatch,
    moveTank,
    carveCrater,
    settleTanks,
    traceProjectile,
    traceProjectileFromPosition,
    advanceTurnAndCheckWinner,
    executeTurnAction,
    executeScatterOnLastTurn,
    computeAiTurn,
    serializePlayers,
    exportMatchState
  };
});
