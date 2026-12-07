// ==========================================
// TANK CLASH (탱크 클래시) - 30-Stage Military Rank Insignia Renderer (ranks.js)
// Same iconic insignia shape for stages 1~30 across Chapters 1, 2, 3,
// with progressively richer chapter palettes, rims, glows, and aura effects!
// ==========================================

(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.TankRanks = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const MAX_STAGE = 30;
  const MAX_CHAPTER = 3;

  // 30 Military Ranks (Lv.1 Private -> Lv.30 Supreme Marshal)
  const RANKS = [
    { lv: 1,  ko: '이병',       en: 'Private',        es: 'Soldado',        group: 'enlisted' },
    { lv: 2,  ko: '일병',       en: 'Pvt 1st Cl',     es: 'Soldado 1ª',     group: 'enlisted' },
    { lv: 3,  ko: '상병',       en: 'Corporal',       es: 'Cabo',           group: 'enlisted' },
    { lv: 4,  ko: '병장',       en: 'Sergeant',       es: 'Cabo 1º',        group: 'enlisted' },
    { lv: 5,  ko: '하사',       en: 'Staff Sgt',      es: 'Sargento',       group: 'nco' },
    { lv: 6,  ko: '중사',       en: 'Sgt 1st Cl',     es: 'Sargento 1º',    group: 'nco' },
    { lv: 7,  ko: '상사',       en: 'Master Sgt',     es: 'Brigada',        group: 'nco' },
    { lv: 8,  ko: '원사',       en: 'Sgt Major',      es: 'Subteniente',    group: 'nco' },
    { lv: 9,  ko: '준위',       en: 'Warrant Off',    es: 'Suboficial',     group: 'nco' },
    { lv: 10, ko: '소위',       en: '2nd Lt',         es: 'Alférez',        group: 'company' },
    { lv: 11, ko: '중위',       en: '1st Lt',         es: 'Teniente',       group: 'company' },
    { lv: 12, ko: '대위',       en: 'Captain',        es: 'Capitán',        group: 'company' },
    { lv: 13, ko: '선임대위',   en: 'Sr Captain',     es: 'Capitán Sr',     group: 'company' },
    { lv: 14, ko: '특무대위',   en: 'Elite Capt',     es: 'Capitán Élite',  group: 'company' },
    { lv: 15, ko: '소령',       en: 'Major',          es: 'Comandante',     group: 'field' },
    { lv: 16, ko: '중령',       en: 'Lt Colonel',     es: 'Tte Coronel',    group: 'field' },
    { lv: 17, ko: '대령',       en: 'Colonel',        es: 'Coronel',        group: 'field' },
    { lv: 18, ko: '선임대령',   en: 'Sr Colonel',     es: 'Coronel Sr',     group: 'field' },
    { lv: 19, ko: '여단장',     en: 'Brigadier',      es: 'Brigadier',      group: 'field' },
    { lv: 20, ko: '준장',       en: 'Brig Gen',       es: 'Gral Brigada',   group: 'general' },
    { lv: 21, ko: '소장',       en: 'Maj Gen',        es: 'Gral División',  group: 'general' },
    { lv: 22, ko: '중장',       en: 'Lt General',     es: 'Tte General',    group: 'general' },
    { lv: 23, ko: '대장',       en: 'General',        es: 'General',        group: 'general' },
    { lv: 24, ko: '상급대장',   en: 'Sr General',     es: 'General Sr',     group: 'general' },
    { lv: 25, ko: '군단사령관', en: 'Corps Cmdr',     es: 'Cmdt Cuerpo',    group: 'command' },
    { lv: 26, ko: '야전사령관', en: 'Field Cmdr',     es: 'Cmdt Campo',     group: 'command' },
    { lv: 27, ko: '총사령관',   en: 'High Cmdr',      es: 'Alto Cmdt',      group: 'command' },
    { lv: 28, ko: '연합사령관', en: 'Allied Cmdr',    es: 'Cmdt Aliado',    group: 'command' },
    { lv: 29, ko: '전설사령관', en: 'Legend Cmdr',    es: 'Cmdt Leyenda',   group: 'command' },
    { lv: 30, ko: '원수',       en: 'Supreme Marshal',es: 'Mariscal',       group: 'marshal' }
  ];

  function clamp(v, min, max) {
    return Math.max(min, Math.min(max, v));
  }

  function getRankInfo(rawStage) {
    const lv = clamp(Math.round(Number(rawStage) || 1), 1, MAX_STAGE);
    return RANKS[lv - 1] || RANKS[0];
  }

  function getRankTitle(rawStage, lang) {
    const info = getRankInfo(rawStage);
    const l = lang === 'ko' || lang === 'es' ? lang : 'en';
    return info[l] || info.en;
  }

  // Color palette varies dramatically by Chapter (1: Tactical Steel/Gold, 2: Neon Emerald/Sapphire, 3: Mythic Royal Gold/Crimson/Prism)
  // while gradually gaining prestige sheen from stage 1 to 30.
  function getChapterPalette(chapter, stage) {
    const ch = clamp(Math.round(Number(chapter) || 1), 1, MAX_CHAPTER);
    const lv = clamp(Math.round(Number(stage) || 1), 1, MAX_STAGE);

    if (ch === 3) {
      // Chapter 3: Mythic Imperial Gold + Crimson + Prism Aura
      return {
        bgTop: '#3b0764',
        bgMid: '#7f1d1d',
        bgBot: '#1c1917',
        rim1: '#fef08a',
        rim2: '#f97316',
        rim3: '#ec4899',
        metal1: '#fffbeb',
        metal2: '#fde047',
        metal3: '#ea580c',
        accent: '#f43f5e',
        accentGlow: '#fde047',
        gem: '#38bdf8',
        stroke: '#450a0a',
        sparkles: true,
        rings: 2
      };
    }

    if (ch === 2) {
      // Chapter 2: Cyber Sapphire + Emerald Neon + Platinum
      return {
        bgTop: '#064e3b',
        bgMid: '#0c4a6e',
        bgBot: '#0f172a',
        rim1: '#6ee7b7',
        rim2: '#38bdf8',
        rim3: '#818cf8',
        metal1: '#ecfeff',
        metal2: '#5eead4',
        metal3: '#0284c7',
        accent: '#34d399',
        accentGlow: '#67e8f9',
        gem: '#fde047',
        stroke: '#082f49',
        sparkles: lv >= 10,
        rings: 1
      };
    }

    // Chapter 1: Tactical Military Progression (Bronze -> Silver -> Gold -> Imperial Gold)
    if (lv >= 25) {
      return {
        bgTop: '#1e1b4b',
        bgMid: '#312e81',
        bgBot: '#0f172a',
        rim1: '#fde68a',
        rim2: '#f59e0b',
        rim3: '#b45309',
        metal1: '#fef9c3',
        metal2: '#fbbf24',
        metal3: '#b45309',
        accent: '#38bdf8',
        accentGlow: '#fde047',
        gem: '#f43f5e',
        stroke: '#1e1b4b',
        sparkles: lv >= 28,
        rings: 1
      };
    }
    if (lv >= 15) {
      return {
        bgTop: '#172554',
        bgMid: '#1e3a8a',
        bgBot: '#0f172a',
        rim1: '#fcd34d',
        rim2: '#d97706',
        rim3: '#92400e',
        metal1: '#fef3c7',
        metal2: '#f59e0b',
        metal3: '#b45309',
        accent: '#60a5fa',
        accentGlow: '#fbbf24',
        gem: '#38bdf8',
        stroke: '#0f172a',
        sparkles: false,
        rings: 0
      };
    }
    if (lv >= 5) {
      return {
        bgTop: '#1e293b',
        bgMid: '#334155',
        bgBot: '#0f172a',
        rim1: '#e2e8f0',
        rim2: '#94a3b8',
        rim3: '#64748b',
        metal1: '#f8fafc',
        metal2: '#cbd5e1',
        metal3: '#64748b',
        accent: '#38bdf8',
        accentGlow: '#bae6fd',
        gem: '#38bdf8',
        stroke: '#0f172a',
        sparkles: false,
        rings: 0
      };
    }
    // Lv.1~4 Enlisted Tactical Olive/Bronze Steel
    return {
      bgTop: '#1f2937',
      bgMid: '#27362b',
      bgBot: '#0f172a',
      rim1: '#cbd5e1',
      rim2: '#94a3b8',
      rim3: '#475569',
      metal1: '#fef3c7',
      metal2: '#d6a85c',
      metal3: '#8c6239',
      accent: '#94a3b8',
      accentGlow: '#fde68a',
      gem: '#60a5fa',
      stroke: '#0f172a',
      sparkles: false,
      rings: 0
    };
  }

  function starPoints(cx, cy, outerR, innerR, pts = 5) {
    const out = [];
    for (let i = 0; i < pts * 2; i++) {
      const r = i % 2 === 0 ? outerR : innerR;
      const a = -Math.PI / 2 + (i * Math.PI) / pts;
      out.push(`${(cx + Math.cos(a) * r).toFixed(1)},${(cy + Math.sin(a) * r).toFixed(1)}`);
    }
    return out.join(' ');
  }

  function renderChevron(y, w, h, strokeColor, fillUrl) {
    const xL = 32 - w;
    const xR = 32 + w;
    return `<path d="M${xL} ${y + h} L32 ${y} L${xR} ${y + h} L${xR} ${y + h + 4.4} L32 ${y + 4.4} L${xL} ${y + h + 4.4} Z" fill="${fillUrl}" stroke="${strokeColor}" stroke-width="1.2" stroke-linejoin="round"/>`;
  }

  function renderRocker(y, w, strokeColor, fillUrl) {
    const xL = 32 - w;
    const xR = 32 + w;
    return `<path d="M${xL} ${y} Q32 ${y + 6.5} ${xR} ${y} L${xR - 1} ${y + 3.4} Q32 ${y + 9.5} ${xL + 1} ${y + 3.4} Z" fill="${fillUrl}" stroke="${strokeColor}" stroke-width="1.1" stroke-linejoin="round"/>`;
  }

  function renderDiamond(cx, cy, rx, ry, strokeColor, fillUrl) {
    return `<polygon points="${cx},${cy - ry} ${cx + rx},${cy} ${cx},${cy + ry} ${cx - rx},${cy}" fill="${fillUrl}" stroke="${strokeColor}" stroke-width="1.2" stroke-linejoin="round"/>`;
  }

  function renderStarburst(cx, cy, r, strokeColor, fillUrl) {
    return `<polygon points="${starPoints(cx, cy, r, r * 0.44, 8)}" fill="${fillUrl}" stroke="${strokeColor}" stroke-width="1.1" stroke-linejoin="round"/>`;
  }

  function renderGeneralStar(cx, cy, r, strokeColor, fillUrl) {
    return `<polygon points="${starPoints(cx, cy, r, r * 0.43, 5)}" fill="${fillUrl}" stroke="${strokeColor}" stroke-width="1.15" stroke-linejoin="round"/>`;
  }

  function renderWings(y, spread, strokeColor, fillUrl) {
    return `
      <path d="M${32 - 6} ${y} Q${32 - spread * 0.55} ${y - 9} ${32 - spread} ${y - 6} Q${32 - spread * 0.85} ${y} ${32 - spread * 0.65} ${y + 2} Q${32 - spread * 0.78} ${y + 6} ${32 - spread * 0.45} ${y + 7} Q${32 - 10} ${y + 7} ${32 - 6} ${y + 4} Z" fill="${fillUrl}" stroke="${strokeColor}" stroke-width="1.1"/>
      <path d="M${32 + 6} ${y} Q${32 + spread * 0.55} ${y - 9} ${32 + spread} ${y - 6} Q${32 + spread * 0.85} ${y} ${32 + spread * 0.65} ${y + 2} Q${32 + spread * 0.78} ${y + 6} ${32 + spread * 0.45} ${y + 7} Q${32 + 10} ${y + 7} ${32 + 6} ${y + 4} Z" fill="${fillUrl}" stroke="${strokeColor}" stroke-width="1.1"/>
    `;
  }

  function renderLaurelWreath(strokeColor, fillUrl, cy = 35, rx = 18) {
    return `
      <path d="M${32 - rx} ${cy - 8} C${32 - rx - 3} ${cy + 4} ${32 - rx + 5} ${cy + 15} 30 ${cy + 17}" fill="none" stroke="${fillUrl}" stroke-width="2.6" stroke-linecap="round"/>
      <path d="M${32 + rx} ${cy - 8} C${32 + rx + 3} ${cy + 4} ${32 + rx - 5} ${cy + 15} 34 ${cy + 17}" fill="none" stroke="${fillUrl}" stroke-width="2.6" stroke-linecap="round"/>
      <circle cx="${32 - rx}" cy="${cy - 4}" r="2.2" fill="${fillUrl}" stroke="${strokeColor}" stroke-width="0.7"/>
      <circle cx="${32 - rx + 1}" cy="${cy + 3}" r="2.2" fill="${fillUrl}" stroke="${strokeColor}" stroke-width="0.7"/>
      <circle cx="${32 - rx + 5}" cy="${cy + 10}" r="2.2" fill="${fillUrl}" stroke="${strokeColor}" stroke-width="0.7"/>
      <circle cx="${32 + rx}" cy="${cy - 4}" r="2.2" fill="${fillUrl}" stroke="${strokeColor}" stroke-width="0.7"/>
      <circle cx="${32 + rx - 1}" cy="${cy + 3}" r="2.2" fill="${fillUrl}" stroke="${strokeColor}" stroke-width="0.7"/>
      <circle cx="${32 + rx - 5}" cy="${cy + 10}" r="2.2" fill="${fillUrl}" stroke="${strokeColor}" stroke-width="0.7"/>
    `;
  }

  function renderCrown(cy, strokeColor, fillUrl, gemColor) {
    return `
      <path d="M21 ${cy + 6} L19 ${cy - 3} L26 ${cy + 1} L32 ${cy - 6} L38 ${cy + 1} L45 ${cy - 3} L43 ${cy + 6} Z" fill="${fillUrl}" stroke="${strokeColor}" stroke-width="1.2" stroke-linejoin="round"/>
      <circle cx="32" cy="${cy + 1.5}" r="2.1" fill="${gemColor}"/>
    `;
  }

  function renderCrossedCannons(cy, strokeColor, accentColor) {
    return `
      <g opacity="0.9">
        <line x1="17" y1="${cy + 9}" x2="47" y2="${cy - 9}" stroke="${strokeColor}" stroke-width="5" stroke-linecap="round"/>
        <line x1="17" y1="${cy + 9}" x2="47" y2="${cy - 9}" stroke="${accentColor}" stroke-width="2.6" stroke-linecap="round"/>
        <line x1="47" y1="${cy + 9}" x2="17" y2="${cy - 9}" stroke="${strokeColor}" stroke-width="5" stroke-linecap="round"/>
        <line x1="47" y1="${cy + 9}" x2="17" y2="${cy - 9}" stroke="${accentColor}" stroke-width="2.6" stroke-linecap="round"/>
      </g>
    `;
  }

  let svgUidCounter = 0;

  // Build crisp 64x64 inline SVG for (chapter 1..3, stage 1..30)
  function renderRankBadgeSvg(chapter, stage) {
    const ch = clamp(Math.round(Number(chapter) || 1), 1, MAX_CHAPTER);
    const lv = clamp(Math.round(Number(stage) || 1), 1, MAX_STAGE);
    const pal = getChapterPalette(ch, lv);
    const uid = `rk${ch}_${lv}_${++svgUidCounter}`;

    const metalUrl = `url(#${uid}_m)`;
    const rimUrl = `url(#${uid}_r)`;
    const bgUrl = `url(#${uid}_bg)`;
    const st = pal.stroke;

    // 1. Base Shield / Crest shape grows more ornate by stage tier (same silhouette across chapters!)
    let shieldPath;
    if (lv >= 25) {
      // Grand Imperial Crest Shield
      shieldPath = 'M32 4 L55 12 L58 31 C58 46 46 56 32 61 C18 56 6 46 6 31 L9 12 Z';
    } else if (lv >= 15) {
      // Elite Winged Heater Shield
      shieldPath = 'M32 6 L53 14 L53 33 C53 46 43 55 32 59 C21 55 11 46 11 33 L11 14 Z';
    } else if (lv >= 5) {
      // Classic Military Shield
      shieldPath = 'M32 7 L51 14 L51 34 C51 45 42 54 32 58 C22 54 13 45 13 34 L13 14 Z';
    } else {
      // Clean Enlisted Patch Shield (Lv.1~4)
      shieldPath = 'M14 11 H50 V35 C50 46 42 54 32 58 C22 54 14 46 14 35 Z';
    }

    // 2. Stage-specific insignia elements (IDENTICAL shapes across Ch.1, Ch.2, Ch.3!)
    let insignia = '';

    if (lv === 1) {
      // 이병 (Private): Single classic military bar + subtle chevron tip
      insignia = `
        <rect x="19" y="29.5" width="26" height="6.2" rx="2.4" fill="${metalUrl}" stroke="${st}" stroke-width="1.3"/>
      `;
    } else if (lv === 2) {
      // 일병: Two bars
      insignia = `
        <rect x="19" y="24.5" width="26" height="5.5" rx="2.2" fill="${metalUrl}" stroke="${st}" stroke-width="1.25"/>
        <rect x="19" y="33.5" width="26" height="5.5" rx="2.2" fill="${metalUrl}" stroke="${st}" stroke-width="1.25"/>
      `;
    } else if (lv === 3) {
      // 상병: Three bars
      insignia = `
        <rect x="19" y="20.5" width="26" height="5.0" rx="2" fill="${metalUrl}" stroke="${st}" stroke-width="1.2"/>
        <rect x="19" y="28.5" width="26" height="5.0" rx="2" fill="${metalUrl}" stroke="${st}" stroke-width="1.2"/>
        <rect x="19" y="36.5" width="26" height="5.0" rx="2" fill="${metalUrl}" stroke="${st}" stroke-width="1.2"/>
      `;
    } else if (lv === 4) {
      // 병장: Four bars with top chevron cap
      insignia = `
        <rect x="19" y="17.5" width="26" height="4.5" rx="1.8" fill="${metalUrl}" stroke="${st}" stroke-width="1.15"/>
        <rect x="19" y="24.3" width="26" height="4.5" rx="1.8" fill="${metalUrl}" stroke="${st}" stroke-width="1.15"/>
        <rect x="19" y="31.1" width="26" height="4.5" rx="1.8" fill="${metalUrl}" stroke="${st}" stroke-width="1.15"/>
        <rect x="19" y="37.9" width="26" height="4.5" rx="1.8" fill="${metalUrl}" stroke="${st}" stroke-width="1.15"/>
      `;
    } else if (lv === 5) {
      // 하사: 2 Chevrons + 1 Rocker
      insignia =
        renderChevron(17, 13, 8, st, metalUrl) +
        renderChevron(24, 13, 8, st, metalUrl) +
        renderRocker(38, 13, st, metalUrl);
    } else if (lv === 6) {
      // 중사: 3 Chevrons + 1 Rocker
      insignia =
        renderChevron(14, 13.5, 7.5, st, metalUrl) +
        renderChevron(20.5, 13.5, 7.5, st, metalUrl) +
        renderChevron(27, 13.5, 7.5, st, metalUrl) +
        renderRocker(40, 13, st, metalUrl);
    } else if (lv === 7) {
      // 상사: 3 Chevrons + 2 Rockers + Star
      insignia =
        renderChevron(13, 13.5, 7, st, metalUrl) +
        renderChevron(19, 13.5, 7, st, metalUrl) +
        renderChevron(25, 13.5, 7, st, metalUrl) +
        renderGeneralStar(32, 35.5, 4.6, st, metalUrl) +
        renderRocker(40.5, 13, st, metalUrl) +
        renderRocker(45.5, 11.5, st, metalUrl);
    } else if (lv === 8) {
      // 원사: 3 Chevrons + Winged Star + 2 Rockers
      insignia =
        renderWings(34, 17, st, pal.accent) +
        renderChevron(12, 13.5, 6.8, st, metalUrl) +
        renderChevron(18, 13.5, 6.8, st, metalUrl) +
        renderChevron(24, 13.5, 6.8, st, metalUrl) +
        renderGeneralStar(32, 35, 5.4, st, metalUrl) +
        renderRocker(42, 13, st, metalUrl);
    } else if (lv === 9) {
      // 준위: Winged Diamond Shield Crest
      insignia =
        renderWings(30, 18, st, metalUrl) +
        renderDiamond(32, 31, 8, 12, st, metalUrl) +
        `<circle cx="32" cy="31" r="3" fill="${pal.gem}" stroke="${st}" stroke-width="0.9"/>`;
    } else if (lv === 10) {
      // 소위: 1 Faceted Diamond
      insignia =
        renderDiamond(32, 32, 9.5, 13.5, st, metalUrl) +
        renderDiamond(32, 32, 4.2, 6.5, st, pal.accent);
    } else if (lv === 11) {
      // 중위: 2 Faceted Diamonds
      insignia =
        renderDiamond(23.5, 32, 7.2, 11, st, metalUrl) +
        renderDiamond(40.5, 32, 7.2, 11, st, metalUrl);
    } else if (lv === 12) {
      // 대위: 3 Faceted Diamonds in Triangle
      insignia =
        renderDiamond(32, 22, 6.5, 9.2, st, metalUrl) +
        renderDiamond(22.5, 38, 6.5, 9.2, st, metalUrl) +
        renderDiamond(41.5, 38, 6.5, 9.2, st, metalUrl);
    } else if (lv === 13) {
      // 선임대위: Crossed Cannons + 3 Diamonds
      insignia =
        renderCrossedCannons(33, st, pal.accent) +
        renderDiamond(32, 21, 6, 8.2, st, metalUrl) +
        renderDiamond(22, 39, 6, 8.2, st, metalUrl) +
        renderDiamond(42, 39, 6, 8.2, st, metalUrl);
    } else if (lv === 14) {
      // 특무대위: Wings + Twin Diamonds + Top Star
      insignia =
        renderWings(32, 19, st, pal.accent) +
        renderDiamond(24, 34, 6.5, 9.5, st, metalUrl) +
        renderDiamond(40, 34, 6.5, 9.5, st, metalUrl) +
        renderGeneralStar(32, 19, 5.2, st, metalUrl);
    } else if (lv === 15) {
      // 소령 (Major — AI Major Power Spike Milestone!): Radiant Starburst + Laurel
      insignia =
        renderLaurelWreath(st, metalUrl, 34, 16) +
        renderStarburst(32, 31, 11.5, st, metalUrl) +
        `<circle cx="32" cy="31" r="3.6" fill="${pal.gem}" stroke="${st}" stroke-width="1"/>`;
    } else if (lv === 16) {
      // 중령: 2 Radiant Starbursts + Laurel
      insignia =
        renderLaurelWreath(st, metalUrl, 35, 17) +
        renderStarburst(23.5, 31, 8.2, st, metalUrl) +
        renderStarburst(40.5, 31, 8.2, st, metalUrl);
    } else if (lv === 17) {
      // 대령: 3 Radiant Starbursts + Laurel
      insignia =
        renderLaurelWreath(st, metalUrl, 36, 17.5) +
        renderStarburst(32, 22, 7.6, st, metalUrl) +
        renderStarburst(22.5, 36, 7.4, st, metalUrl) +
        renderStarburst(41.5, 36, 7.4, st, metalUrl);
    } else if (lv === 18) {
      // 선임대령: Crossed Cannons + 3 Starbursts + Laurel
      insignia =
        renderCrossedCannons(33, st, pal.accent) +
        renderLaurelWreath(st, metalUrl, 36, 17.5) +
        renderStarburst(32, 21, 7.6, st, metalUrl) +
        renderStarburst(22.5, 36, 7.2, st, metalUrl) +
        renderStarburst(41.5, 36, 7.2, st, metalUrl);
    } else if (lv === 19) {
      // 여단장: Winged Starburst + Gem Core + Laurel
      insignia =
        renderWings(28, 21, st, metalUrl) +
        renderLaurelWreath(st, metalUrl, 37, 17) +
        renderStarburst(32, 30, 10.5, st, metalUrl) +
        `<circle cx="32" cy="30" r="3.8" fill="${pal.gem}" stroke="${st}" stroke-width="1"/>`;
    } else if (lv === 20) {
      // 준장: 1 General Star + Laurel Wreath
      insignia =
        renderLaurelWreath(st, metalUrl, 35, 17) +
        renderGeneralStar(32, 30, 12.2, st, metalUrl) +
        `<circle cx="32" cy="30" r="3.2" fill="${pal.gem}"/>`;
    } else if (lv === 21) {
      // 소장: 2 General Stars + Laurel Wreath
      insignia =
        renderLaurelWreath(st, metalUrl, 35, 17.5) +
        renderGeneralStar(23.5, 30, 8.8, st, metalUrl) +
        renderGeneralStar(40.5, 30, 8.8, st, metalUrl);
    } else if (lv === 22) {
      // 중장: 3 General Stars + Wings + Laurel
      insignia =
        renderWings(26, 20, st, pal.accent) +
        renderLaurelWreath(st, metalUrl, 36, 17.5) +
        renderGeneralStar(32, 22, 8.0, st, metalUrl) +
        renderGeneralStar(22, 36, 7.6, st, metalUrl) +
        renderGeneralStar(42, 36, 7.6, st, metalUrl);
    } else if (lv === 23) {
      // 대장: 4 General Stars + Laurel
      insignia =
        renderLaurelWreath(st, metalUrl, 36, 18) +
        renderGeneralStar(23, 22, 7.2, st, metalUrl) +
        renderGeneralStar(41, 22, 7.2, st, metalUrl) +
        renderGeneralStar(23, 37, 7.2, st, metalUrl) +
        renderGeneralStar(41, 37, 7.2, st, metalUrl);
    } else if (lv === 24) {
      // 상급대장: Crossed Cannons + 4 Stars + Crown Top
      insignia =
        renderCrossedCannons(34, st, pal.accent) +
        renderCrown(15, st, metalUrl, pal.gem) +
        renderGeneralStar(22, 28, 6.6, st, metalUrl) +
        renderGeneralStar(42, 28, 6.6, st, metalUrl) +
        renderGeneralStar(24, 42, 6.6, st, metalUrl) +
        renderGeneralStar(40, 42, 6.6, st, metalUrl);
    } else if (lv === 25) {
      // 군단사령관: 5-Star Arc + Twin Wings + Laurel
      insignia =
        renderWings(27, 22, st, pal.accent) +
        renderLaurelWreath(st, metalUrl, 37, 18.5) +
        renderGeneralStar(32, 21, 7.2, st, metalUrl) +
        renderGeneralStar(21, 29, 6.0, st, metalUrl) +
        renderGeneralStar(43, 29, 6.0, st, metalUrl) +
        renderGeneralStar(24, 41, 6.0, st, metalUrl) +
        renderGeneralStar(40, 41, 6.0, st, metalUrl);
    } else if (lv === 26) {
      // 야전사령관: Crown + Twin Wings + Central Mega Star + 4 Satellites
      insignia =
        renderWings(32, 23, st, metalUrl) +
        renderCrown(15, st, metalUrl, pal.gem) +
        renderGeneralStar(32, 33, 9.5, st, metalUrl) +
        renderGeneralStar(20, 44, 5.2, st, metalUrl) +
        renderGeneralStar(44, 44, 5.2, st, metalUrl) +
        `<circle cx="32" cy="33" r="3" fill="${pal.gem}"/>`;
    } else if (lv === 27) {
      // 총사령관: Sunburst Halo + Crown + Crossed Cannons + 5 Stars
      insignia =
        renderStarburst(32, 33, 18, st, pal.accent) +
        renderCrossedCannons(34, st, metalUrl) +
        renderCrown(14.5, st, metalUrl, pal.gem) +
        renderGeneralStar(32, 33, 9.5, st, metalUrl) +
        `<circle cx="32" cy="33" r="3.4" fill="${pal.gem}"/>`;
    } else if (lv === 28) {
      // 연합사령관: Double Wings + Crown + Starburst + 3 Stars
      insignia =
        renderWings(29, 24, st, metalUrl) +
        renderLaurelWreath(st, metalUrl, 37, 19) +
        renderCrown(14, st, metalUrl, pal.gem) +
        renderStarburst(32, 33, 11.5, st, metalUrl) +
        renderGeneralStar(21, 44, 5.5, st, metalUrl) +
        renderGeneralStar(43, 44, 5.5, st, metalUrl) +
        `<circle cx="32" cy="33" r="3.8" fill="${pal.gem}"/>`;
    } else if (lv === 29) {
      // 전설사령관: Phoenix Wings + Imperial Crown + Crossed Cannons + 5-Star Halo
      insignia =
        renderCrossedCannons(35, st, pal.accent) +
        renderWings(27, 25, st, metalUrl) +
        renderLaurelWreath(st, metalUrl, 38, 19.5) +
        renderCrown(13.5, st, metalUrl, pal.gem) +
        renderStarburst(32, 33, 12.2, st, metalUrl) +
        renderGeneralStar(32, 33, 7.4, st, pal.gem);
    } else {
      // Lv.30 원수 (SUPREME MARSHAL): The Ultimate Imperial 5-Star Crowned Eagle-Wing Crest!
      insignia = `
        <polygon points="${starPoints(32, 33, 23, 15, 12)}" fill="${pal.accentGlow}" opacity="0.28"/>
        ${renderCrossedCannons(36, st, pal.accent)}
        ${renderWings(28, 26, st, metalUrl)}
        ${renderLaurelWreath(st, metalUrl, 39, 20)}
        ${renderCrown(13, st, metalUrl, pal.gem)}
        ${renderGeneralStar(32, 31, 9.8, st, metalUrl)}
        ${renderGeneralStar(19, 36, 5.4, st, metalUrl)}
        ${renderGeneralStar(45, 36, 5.4, st, metalUrl)}
        ${renderGeneralStar(24, 47, 5.6, st, metalUrl)}
        ${renderGeneralStar(40, 47, 5.6, st, metalUrl)}
        <circle cx="32" cy="31" r="3.6" fill="${pal.gem}" stroke="${st}" stroke-width="0.9"/>
      `;
    }

    // Chapter Aura Rings & Sparkles overlay
    let chapterFx = '';
    if (pal.rings >= 1) {
      chapterFx += `<circle cx="32" cy="32" r="29.5" fill="none" stroke="${rimUrl}" stroke-width="1.3" stroke-dasharray="4 3" opacity="0.72"/>`;
    }
    if (pal.rings >= 2) {
      chapterFx += `<circle cx="32" cy="32" r="26.5" fill="none" stroke="${pal.accentGlow}" stroke-width="1.1" opacity="0.55"/>`;
    }
    if (pal.sparkles) {
      chapterFx += `
        <g fill="${pal.accentGlow}">
          <polygon points="${starPoints(11, 12, 4.2, 1.3, 4)}" opacity="0.95"/>
          <polygon points="${starPoints(53, 14, 3.6, 1.1, 4)}" opacity="0.9"/>
          <polygon points="${starPoints(52, 50, 3.4, 1.0, 4)}" opacity="0.85"/>
          <polygon points="${starPoints(12, 50, 3.0, 0.9, 4)}" opacity="0.85"/>
        </g>
      `;
    }

    return `
      <svg viewBox="0 0 64 64" width="100%" height="100%" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
        <defs>
          <linearGradient id="${uid}_bg" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="${pal.bgTop}"/>
            <stop offset="55%" stop-color="${pal.bgMid}"/>
            <stop offset="100%" stop-color="${pal.bgBot}"/>
          </linearGradient>
          <linearGradient id="${uid}_r" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stop-color="${pal.rim1}"/>
            <stop offset="50%" stop-color="${pal.rim2}"/>
            <stop offset="100%" stop-color="${pal.rim3}"/>
          </linearGradient>
          <linearGradient id="${uid}_m" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="${pal.metal1}"/>
            <stop offset="52%" stop-color="${pal.metal2}"/>
            <stop offset="100%" stop-color="${pal.metal3}"/>
          </linearGradient>
        </defs>
        ${chapterFx}
        <path d="${shieldPath}" fill="${bgUrl}" stroke="${rimUrl}" stroke-width="2.6" stroke-linejoin="round"/>
        <path d="${shieldPath}" fill="none" stroke="rgba(255,255,255,0.28)" stroke-width="1" transform="translate(32,32) scale(0.91) translate(-32,-32)"/>
        ${insignia}
      </svg>
    `.trim();
  }

  return {
    MAX_STAGE,
    MAX_CHAPTER,
    RANKS,
    getRankInfo,
    getRankTitle,
    getChapterPalette,
    renderRankBadgeSvg
  };
});
