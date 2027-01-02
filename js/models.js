'use strict';

/* ============================================================================
   4. 3D AIRCRAFT & COCKPIT BUILDERS (16 HISTORICAL WWII SILHOUETTES & LIVERIES)
   ============================================================================ */
const _airSkinCache = {};
const _insigniaMatCache = {};
const _tacticalCodeCache = {};
const _emblemMatCache = {};
const _noseNameMatCache = {};
const _sharkmouthMatCache = {};
const _checkerMatCache = {};
let _finFlashMatCache = null;
let _sentaiTailMatCache = null;
let _propBlurMatCache = null;
let _spinnerSpiralMatCache = null;
let _sootStreakMatCache = null;

// Curated historical markings catalog (strictly non-political WWII motifs & Air Attack tribute badges)
const NOSE_ART_IDS = [
  'none', 'sharkmouth', 'checkered_bw', 'checkered_ry',
  'yellow_theater', 'reich_band', 'raf_fin_flash', 'pacific_stripes'
];
const EMBLEM_IDS = [
  'none', 'ace_spades', 'green_heart', 'red_heart', 'flying_mouse',
  'black_cat', 'shamrock', 'red_devil', 'hornet', 'eagle_crest',
  'checkered_shield', 'lightning_bolt', 'winged_star', 'soviet_guards', 'sentai_stripes',
  'aa_tomatoes', 'aa_cobras', 'aa_mustangs', 'aa_agony'
];
const VICTORY_MARK_IDS = ['auto', 'none'];
const OPERATION_PRESET_IDS = [
  'custom', 'bob_1940', 'eastern_1943', 'dday_1944',
  'reich_1945', 'pacific_1943', 'air_attack'
];
const MARKINGS_STORAGE_KEY = 'dogfight44_markings_v1';
// Alternate finishes reuse the standard skin's panel lines and rivets.
const LIVERIES = {
  desert: { base: '#c19c60', pattern: '#805f40', belly: 0x86a9bf },
  trop: { base: '#c99f65', pattern: '#a77c49', belly: 0x99baca },
  winter: { base: '#e8e9df', pattern: '#cad0cd', belly: 0xb5c6cf },
  night: { base: '#252830', pattern: '#171a21', belly: 0x191b21 },
  day: { base: '#68737a', pattern: '#3f5239', belly: 0x9aa9b2 },
  olive: { base: '#4e593e', belly: 0x898e91 },
  metal: { base: '#c2cbd4', belly: 0xc2cbd4 },
  blue: { base: '#506b82', belly: 0xe4e5df },
  ameiro: { base: '#bdbba2', belly: 0xbdbba2 },
  green: { base: '#42523a', pattern: '#615441', belly: 0xaabdc6 },

  // Named schemes: IDs travel in the existing optional paint field. Only local
  // definitions (never packet contents) control texture generation.
  gothaV3: { type: 'ho229', base: '#c69a66', pattern: '#626b4f', belly: 0xb48c62, ink: '#35382e' },
  wald: { type: 'ho229', base: '#52643c', pattern: '#514337', belly: 0xb5c4c6, style: 'splinter', ink: '#d3d4c2' },
  museum: { type: 'ho229', base: '#81939e', pattern: '#566b77', belly: 0x9ca6a8, ink: '#434b50' },
  jv44: { type: 'fw190d9', base: '#584e3e', pattern: '#435a38', belly: 0xcb2424, style: 'splinter',
    wing: 'jv44', code: '1', ink: '#d52622' },
  green9: { type: 'ta152', base: '#534536', pattern: '#48633e', belly: 0xaab8bc, style: 'splinter',
    bands: ['#f5bf21', '#ce2924'], code: '9', ink: '#29964a' },
  jg300: { type: 'fw190', base: '#83888a', pattern: '#495453', belly: 0xb5c6cf, style: 'splinter',
    bands: ['#396398', '#fafafa', '#396398'], code: '6', ink: '#ffffff' },
  white3: { type: 'me262', base: '#71844e', pattern: '#514d38', belly: 0xb4c4ca, style: 'splinter',
    code: '3', ink: '#ffffff' },
  redArrow: { type: 'he162', base: '#566742', pattern: '#524839', belly: 0xb1c3ce, style: 'splinter',
    nose: '#d62524', code: '1', ink: '#ffffff' },
  blueNose: { type: 'p51', base: '#c2cbd4', metal: true, belly: 0xc2cbd4, nose: '#1349ab', spinner: '#1349ab' },
  redTails: { type: 'p51', base: '#c2cbd4', metal: true, belly: 0xc2cbd4, fin: '#c91e24', spinner: '#c91e24' },
  checker78: { type: 'p47', base: '#c2cbd4', metal: true, belly: 0xc2cbd4, nose: '#17181a' },
  apache: { type: 'a36', base: '#50563e', belly: 0x929595, wing: 'yellow' },
  bunker: { type: 'corsair', base: '#193453', belly: 0x193453, fin: 'arrow', code: '157' },
  essex: { type: 'hellcat', base: '#172e4a', belly: 0x172e4a, fin: 'hourglass' },
  overlord: { type: 'spitfire', base: '#68737a', pattern: '#3f5239', belly: 0x9aa9b2, stripes: true },
  intruder87: { type: 'hurricane', base: '#737d83', pattern: '#3d503c', belly: 0x16171b, code: 'LK·A', spinner: '#b82824' },
  recognition: { type: 'typhoon', base: '#707b80', pattern: '#394d36', belly: 0xaebabb, wing: 'recognition' },
  white: { type: 'meteor', base: '#f5f4ed', belly: 0xf5f4ed, code: 'YQ·Q', ink: '#44484b' },
  leopard: { type: 'ki61', base: '#c6cdd0', pattern: '#3c5435', belly: 0xbec5c8, style: 'spots',
    fin: '#bb2125', bands: ['#fff', '#174785', '#fff'], code: '295' },
  yokosuka: { type: 'zero', base: '#203c2e', belly: 0xbfc4b6, spinner: 'tip' },
  normandie: { type: 'yak3', base: '#758591', pattern: '#404b55', belly: 0x9fbccc, spinner: 'tricolour', code: '6' },
  white27: { type: 'la7', base: '#808990', pattern: '#525c65', belly: 0x9cb8c9, nose: '#cc2722', code: '27', ink: '#fff' },
  moscow: { type: 'mig3', base: '#e8e8d9', pattern: '#657057', belly: 0xa7c7d7, style: 'wash' }
};

function aircraftLiveries(id) {
  return [...standardLiveries(id), ...historicalLiveries(id)];
}

// Restrict dated scenarios to documented matches. A missing match means
// standard paint, not a generic alternative from the player's hangar.
const OPERATION_LIVERIES = {
  bob_1940: [],
  eastern_1943: [],
  dday_1944: ['overlord', 'checker78', 'blueNose'],
  reich_1945: ['green9', 'jg300', 'jv44', 'white3', 'redArrow', 'blueNose', 'redTails', 'checker78', 'white'],
  pacific_1943: [],
  air_attack: [] // Keep the tribute squadron artwork.
};

function historicalLiveries(id, preset = 'custom') {
  const allowed = preset === 'custom' ? Object.keys(LIVERIES) : OPERATION_LIVERIES[preset] || [];
  return allowed.filter(key => LIVERIES[key].type === id);
}

function standardLiveries(id) {
  if (id === 'ho229') return ['standard', 'night'];
  switch (getAircraftNation(id)) {
    case 'raf':
      if (['spitfire', 'hurricane', 'beaufighter'].includes(id)) return ['standard', 'desert', 'night'];
      if (id === 'meteor') return ['standard'];
      return id === 'mosquito' ? ['standard', 'day', 'night'] : ['standard', 'day'];
    case 'usaaf':
      if (['corsair', 'hellcat'].includes(id)) return ['standard', 'blue'];
      return ['standard', ['p51', 'p38'].includes(id) ? 'olive' : 'metal'];
    case 'jp': return id === 'zero' ? ['standard', 'ameiro'] : ['standard', 'metal'];
    case 'vvs': return ['standard', 'winter', 'green'];
    default:
      if (['bf109', 'fw190', 'hs129'].includes(id)) return ['standard', 'trop', 'winter'];
      return ['standard', 'winter'];
  }
}
const OPERATION_PRESET_STORAGE_KEY = 'dogfight44_op_preset_v1';

function sanitizeTacticalCode(raw) {
  if (typeof raw !== 'string') return '';
  return raw.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 3);
}

function sanitizeAircraftName(raw) {
  if (typeof raw !== 'string') return '';
  return raw
    .replace(/[^\p{L}\p{N} .'\-!]/gu, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 14);
}

function normalizeAircraftMarkings(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const noseArt = NOSE_ART_IDS.includes(src.noseArt) ? src.noseArt : 'none';
  const emblem = EMBLEM_IDS.includes(src.emblem) ? src.emblem : 'none';
  // Old paint schemes used fixed ace counts. Migrate the style, never the number.
  const kills = ['auto', 'ace5', 'ace10', 'ace20'].includes(src.kills) ? 'auto' : 'none';
  const code = sanitizeTacticalCode(src.code);
  const name = sanitizeAircraftName(src.name);
  const m = { noseArt, emblem, kills, code, name };
  if (typeof src.liveryId === 'string' && Object.hasOwn(LIVERIES, src.liveryId)) m.liveryId = src.liveryId;
  return m;
}

function isDefaultMarkings(m) {
  return !m || (m.noseArt === 'none' && m.emblem === 'none' && m.kills === 'none' && !m.code && !m.name && !m.liveryId);
}

function markingsKey(m) {
  const n = normalizeAircraftMarkings(m);
  return `${n.noseArt}|${n.emblem}|${n.kills}|${n.code}|${n.name}|${n.liveryId || ''}`;
}

function serializeAircraftMarkings(raw) {
  const m = normalizeAircraftMarkings(raw);
  if (isDefaultMarkings(m)) return null;
  const out = [m.noseArt, m.emblem, m.kills, m.code];
  if (m.name || m.liveryId) out.push(m.name);
  if (m.liveryId) out.push(m.liveryId);
  return out;
}

function parseAircraftMarkings(pkt) {
  if (Array.isArray(pkt)) {
    return normalizeAircraftMarkings({
      noseArt: pkt[0],
      emblem: pkt[1],
      kills: pkt[2],
      code: pkt[3],
      name: pkt[4],
      liveryId: pkt[5]
    });
  }
  if (pkt && typeof pkt === 'object') return normalizeAircraftMarkings(pkt);
  return normalizeAircraftMarkings(null);
}

function loadAircraftMarkings(specId, pub = '') {
  try {
    const raw = localStorage.getItem(pub ? `${MARKINGS_STORAGE_KEY}:${pub}` : MARKINGS_STORAGE_KEY);
    const map = raw ? JSON.parse(raw) : null;
    if (map && typeof map === 'object' && Object.hasOwn(map, specId)) {
      return normalizeAircraftMarkings(map[specId]);
    }
  } catch (_) {}
  // Keep the prototype's muted finish unless the player chooses custom artwork.
  const initial = specId === 'ho229' ? normalizeAircraftMarkings({}) : randomNationalMarkings(specId, Math.random, true);
  initial.kills = 'auto';
  return saveAircraftMarkings(specId, initial, pub);
}

function saveAircraftMarkings(specId, markings, pub = '') {
  const clean = normalizeAircraftMarkings(markings);
  try {
    const key = pub ? `${MARKINGS_STORAGE_KEY}:${pub}` : MARKINGS_STORAGE_KEY;
    const raw = localStorage.getItem(key);
    const map = raw ? JSON.parse(raw) : {};
    const store = map && typeof map === 'object' ? map : {};
    store[specId] = clean;
    localStorage.setItem(key, JSON.stringify(store));
  } catch (_) {}
  return clean;
}

const NATIONAL_AI_MARKING_POOLS = {
  raf: {
    noseArt: ['none', 'raf_fin_flash', 'raf_fin_flash', 'sharkmouth', 'yellow_theater'],
    emblems: ['none', 'shamrock', 'black_cat', 'red_devil', 'eagle_crest', 'hornet', 'checkered_shield', 'aa_tomatoes'],
    codes: ['A7', 'B4', 'C2', 'D9', 'E3', 'F8', 'G5', 'H1', 'K6', 'M3', 'Q9', 'R4', 'T2', 'V8'],
    names: ['Betsy', 'Tally-Ho', 'Blighty', 'Duchess', 'Lucky', 'Valkyrie', 'Ginger', 'Spitfire'],
    nameChance: 0.35
  },
  usaaf: {
    noseArt: ['none', 'sharkmouth', 'checkered_bw', 'checkered_ry', 'pacific_stripes', 'yellow_theater'],
    emblems: ['none', 'winged_star', 'red_heart', 'ace_spades', 'hornet', 'red_devil', 'lightning_bolt', 'checkered_shield', 'aa_mustangs', 'aa_cobras'],
    codes: ['07', '14', '23', '38', '44', '51', '64', '77', '88', '92', 'A4', 'B9'],
    names: ['Old Crow', 'Belle', 'Lola', 'Sweet Pea', 'Dixie', 'Rebel', 'Ace High', 'Daisy', 'Blondie'],
    nameChance: 0.55
  },
  lw: {
    noseArt: ['none', 'yellow_theater', 'reich_band', 'sharkmouth', 'checkered_bw'],
    emblems: ['none', 'green_heart', 'ace_spades', 'flying_mouse', 'eagle_crest', 'lightning_bolt', 'checkered_shield', 'red_devil', 'aa_agony'],
    codes: ['1', '2', '3', '4', '5', '7', '8', '9', '11', '12', '13', '14', '17', '21'],
    names: ['Karo As', 'Bubi', 'Falke', 'Lilli', 'Hexe', 'Greif', 'Teufel', 'Erika'],
    nameChance: 0.30
  },
  vvs: {
    noseArt: ['none', 'none', 'pacific_stripes', 'yellow_theater'],
    emblems: ['none', 'soviet_guards', 'soviet_guards', 'lightning_bolt', 'eagle_crest', 'red_heart', 'aa_tomatoes'],
    codes: ['01', '05', '09', '12', '14', '21', '27', '34', '45', '50', '72', '81'],
    names: ['Sokol', 'Burya', 'Grom', 'Zvezda', 'Orel', 'Iskra'],
    nameChance: 0.25
  },
  jp: {
    noseArt: ['none', 'pacific_stripes', 'pacific_stripes', 'yellow_theater'],
    emblems: ['none', 'sentai_stripes', 'sentai_stripes', 'lightning_bolt', 'eagle_crest', 'hornet'],
    codes: ['102', '105', '112', '118', '21', '34', '44', '51', '61', '73', '84'],
    names: ['Hayabusa', 'Raiden', 'Tora', 'Kaze', 'Sakura', 'Arashi'],
    nameChance: 0.20
  }
};

const OPERATION_PRESETS = {
  bob_1940: {
    raf:   { noseArt: 'raf_fin_flash', emblem: 'shamrock', kills: 'ace5', code: 'R4', name: 'Tally-Ho' },
    lw:    { noseArt: 'yellow_theater', emblem: 'flying_mouse', kills: 'ace10', code: '4', name: 'Karo As' },
    usaaf: { noseArt: 'raf_fin_flash', emblem: 'eagle_crest', kills: 'ace5', code: 'A7', name: 'Eagle' },
    vvs:   { noseArt: 'yellow_theater', emblem: 'eagle_crest', kills: 'ace5', code: '05', name: 'Sokol' },
    jp:    { noseArt: 'pacific_stripes', emblem: 'sentai_stripes', kills: 'ace5', code: '21', name: 'Kaze' }
  },
  eastern_1943: {
    vvs:   { noseArt: 'pacific_stripes', emblem: 'soviet_guards', kills: 'ace5', code: '14', name: 'Sokol' },
    lw:    { noseArt: 'yellow_theater', emblem: 'green_heart', kills: 'ace10', code: '13', name: 'Bubi' },
    raf:   { noseArt: 'yellow_theater', emblem: 'black_cat', kills: 'ace5', code: 'K6', name: 'Lucky' },
    usaaf: { noseArt: 'yellow_theater', emblem: 'red_heart', kills: 'ace5', code: '23', name: 'Lola' },
    jp:    { noseArt: 'yellow_theater', emblem: 'eagle_crest', kills: 'ace5', code: '44', name: 'Tora' }
  },
  dday_1944: {
    usaaf: { noseArt: 'checkered_bw', emblem: 'winged_star', kills: 'ace5', code: '44', name: 'Old Crow' },
    raf:   { noseArt: 'raf_fin_flash', emblem: 'black_cat', kills: 'ace5', code: 'A7', name: 'Blighty' },
    lw:    { noseArt: 'reich_band', emblem: 'ace_spades', kills: 'ace10', code: '9', name: 'Falke' },
    vvs:   { noseArt: 'pacific_stripes', emblem: 'soviet_guards', kills: 'ace5', code: '27', name: 'Grom' },
    jp:    { noseArt: 'pacific_stripes', emblem: 'sentai_stripes', kills: 'ace5', code: '34', name: 'Raiden' }
  },
  reich_1945: {
    lw:    { noseArt: 'reich_band', emblem: 'ace_spades', kills: 'ace20', code: '1', name: 'Hexe' },
    usaaf: { noseArt: 'checkered_ry', emblem: 'red_heart', kills: 'ace10', code: '51', name: 'Belle' },
    raf:   { noseArt: 'raf_fin_flash', emblem: 'hornet', kills: 'ace5', code: 'M3', name: 'Valkyrie' },
    vvs:   { noseArt: 'pacific_stripes', emblem: 'soviet_guards', kills: 'ace10', code: '09', name: 'Orel' },
    jp:    { noseArt: 'pacific_stripes', emblem: 'hornet', kills: 'ace10', code: '84', name: 'Arashi' }
  },
  pacific_1943: {
    usaaf: { noseArt: 'sharkmouth', emblem: 'red_devil', kills: 'ace5', code: '23', name: 'Lola' },
    jp:    { noseArt: 'pacific_stripes', emblem: 'sentai_stripes', kills: 'ace10', code: '102', name: 'Hayabusa' },
    raf:   { noseArt: 'sharkmouth', emblem: 'hornet', kills: 'ace5', code: 'G5', name: 'Ginger' },
    lw:    { noseArt: 'sharkmouth', emblem: 'eagle_crest', kills: 'ace5', code: '7', name: 'Greif' },
    vvs:   { noseArt: 'pacific_stripes', emblem: 'lightning_bolt', kills: 'ace5', code: '12', name: 'Burya' }
  },
  air_attack: {
    raf:   { noseArt: 'sharkmouth', emblem: 'aa_tomatoes', kills: 'auto', code: '44', name: 'Tomatoes' },
    usaaf: { noseArt: 'checkered_ry', emblem: 'aa_mustangs', kills: 'auto', code: '44', name: 'Mustangs' },
    lw:    { noseArt: 'checkered_bw', emblem: 'aa_agony', kills: 'auto', code: '44', name: 'Agony' },
    vvs:   { noseArt: 'sharkmouth', emblem: 'aa_cobras', kills: 'auto', code: '44', name: 'Cobras' },
    jp:    { noseArt: 'pacific_stripes', emblem: 'aa_cobras', kills: 'auto', code: '44', name: 'Cobras' }
  }
};

// One allocator per battle. No AI preference is saved or read from a pilot's book.
function createBattleMarkings(mode, preset, player, rng = Math.random) {
  const groups = new Map();
  return spec => {
    let group = groups.get(spec.id);
    if (!group) {
      // The Horten finishes are interpretations, not operational unit liveries.
      const options = spec.flyingWing ? [] : historicalLiveries(spec.id, preset);
      group = { options, used: new Set(), codes: new Set() };
      if (player?.spec.id === spec.id) {
        const m = player.markings;
        if (mode === 'ffa' && options.includes(m?.liveryId)) group.used.add(m.liveryId);
        const code = m?.code || LIVERIES[m?.liveryId]?.code || TACTICAL_CODES[spec.id]?.text;
        if (code) group.codes.add(code);
      }
      groups.set(spec.id, group);
    }

    const wingman = mode === 'team' && !!group.paint;
    if (!wingman) {
      let candidates = group.options;
      if (mode === 'ffa') {
        if (group.used.size === candidates.length) group.used.clear();
        candidates = candidates.filter(key => !group.used.has(key));
      }
      // Opposite halves of the same roll keep the 60% marginal chance
      // for each FFA pilot while favouring different finishes in a pair.
      let roll = 1;
      if (candidates.length && mode === 'ffa') {
        roll = group.nextRoll ?? rng();
        group.nextRoll = group.nextRoll === undefined ? (roll + 0.5) % 1 : undefined;
      } else if (candidates.length) roll = rng();
      const selected = roll < 0.6
        ? candidates[Math.floor(rng() * candidates.length)] : null;
      if (selected) {
        group.used.add(selected);
        // The unit scheme already supplies its identifying artwork.
        group.paint = normalizeAircraftMarkings({ liveryId: selected, code: LIVERIES[selected].code, kills: 'auto' });
      } else if (spec.flyingWing) {
        group.paint = normalizeAircraftMarkings({ kills: 'auto' });
      } else {
        group.paint = randomNationalMarkings(spec, rng, false, preset);
      }
    }

    const result = { ...group.paint };
    if (wingman) result.name = '';
    const pool = NATIONAL_AI_MARKING_POOLS[getAircraftNation(spec.id)].codes;
    if (!result.code || group.codes.has(result.code)) {
      const available = pool.filter(code => !group.codes.has(code));
      if (available.length) result.code = available[Math.floor(rng() * available.length)];
      else {
        let n = 1;
        while (group.codes.has(String(n))) n++;
        result.code = String(n);
      }
    }
    group.codes.add(result.code);
    return result;
  };
}

function loadOperationPreset(pub = '') {
  try {
    const val = localStorage.getItem(pub ? `${OPERATION_PRESET_STORAGE_KEY}:${pub}` : OPERATION_PRESET_STORAGE_KEY);
    return OPERATION_PRESET_IDS.includes(val) ? val : 'custom';
  } catch (_) {
    return 'custom';
  }
}

function saveOperationPreset(presetId, pub = '') {
  const clean = OPERATION_PRESET_IDS.includes(presetId) ? presetId : 'custom';
  const key = pub ? `${OPERATION_PRESET_STORAGE_KEY}:${pub}` : OPERATION_PRESET_STORAGE_KEY;
  try { localStorage.setItem(key, clean); } catch (_) {}
  return clean;
}

function getOperationPresetMarkings(presetId, specOrId) {
  const op = OPERATION_PRESETS[presetId];
  if (!op) return null;
  const specId = typeof specOrId === 'string' ? specOrId : (specOrId?.id || 'spitfire');
  const nation = getAircraftNation(specId);
  return normalizeAircraftMarkings(op[nation] || op.raf);
}

function randomNationalMarkings(specOrId, rng = Math.random, ensureVisual = false, presetId = 'custom') {
  const specId = typeof specOrId === 'string' ? specOrId : (specOrId?.id || 'spitfire');
  const nation = getAircraftNation(specId);
  const pool = NATIONAL_AI_MARKING_POOLS[nation] || NATIONAL_AI_MARKING_POOLS.raf;
  const pick = (arr) => arr[Math.floor(rng() * arr.length) % arr.length];
  const opBase = OPERATION_PRESETS[presetId]?.[nation] || null;
  let noseArt = opBase ? (rng() < 0.78 ? opBase.noseArt : pick(pool.noseArt)) : pick(pool.noseArt);
  let emblem = opBase ? (rng() < 0.65 ? opBase.emblem : pick(pool.emblems)) : pick(pool.emblems);
  if (ensureVisual && noseArt === 'none' && emblem === 'none') {
    const visibleEmblems = pool.emblems.filter(e => e !== 'none');
    emblem = pick(visibleEmblems);
  }
  const kills = pick(['none', 'auto']);
  const code = rng() < 0.75 ? pick(pool.codes) : '';
  const name = rng() < pool.nameChance ? pick(pool.names) : '';
  return normalizeAircraftMarkings({ noseArt, emblem, kills, code, name });
}

function getAircraftNation(specId) {
  if (specId === 'beaufighter' || specId === 'meteor') return 'raf';
  if (specId === 'a36' || specId === 'hellcat' || specId === 'p39') return 'usaaf';
  if (specId === 'il2' || specId === 'mig3') return 'vvs';
  if (specId === 'ki51' || specId === 'ki45') return 'jp';
  if (['spitfire', 'hurricane', 'tempest', 'typhoon', 'mosquito'].includes(specId)) return 'raf';
  if (specId === 'p51' || specId === 'p47' || specId === 'corsair' || specId === 'p38') return 'usaaf';
  if (['yak3', 'la5fn', 'la7', 'yak9t', 'yak9u'].includes(specId)) return 'vvs';
  if (['zero', 'ki84', 'ki61', 'n1k1', 'ki44'].includes(specId)) return 'jp';
  return 'lw';
}

// Per-aircraft historical WWII camouflage & bare-metal skin generator (cached per spec)
// One texture per half-wing. Seams and access panels follow the sweep,
// including across the moving surfaces. No external images or random state.
function paintHortenSkin(ctx, id, rand) {
  if (id === 'gothaV3') {
    for (let x = 0; x < 256; x += 32) {
      ctx.fillStyle = x % 64 ? '#b88451' : '#cda373';
      ctx.fillRect(x, 0, 32, 256);
      for (let i = 0; i < 145; i++) {
        ctx.fillStyle = rand() < 0.5 ? '#5d351622' : '#fff1be35';
        ctx.fillRect(x + rand() * 32, rand() * 256, 0.25 + rand() * 0.7, 5 + rand() * 65);
      }
    }
    ctx.fillStyle = LIVERIES.gothaV3.pattern;
    ctx.fillRect(0, 0, 57, 256);
    ctx.fillRect(61, 0, 3, 256);
  } else if (id === 'museum') {
    for (let i = 0; i < 2400; i++) {
      ctx.fillStyle = rand() < 0.6 ? '#394c5622' : '#d8d1b32b';
      ctx.fillRect(rand() * 256, rand() * 256, 1 + rand() * 6, 0.5 + rand() * 2);
    }
    for (const x of [57, 128, 192]) {
      for (let i = 0; i < 60; i++) {
        ctx.fillStyle = rand() < 0.5 ? '#636947' : '#be9d72';
        ctx.fillRect(x + rand() * 3, rand() * 256, rand() * 2, rand() * 4);
      }
    }
  }
  // Wing root service covers, fasteners and leading-edge seam.
  ctx.strokeStyle = '#090f14a0';
  ctx.lineWidth = 0.9;
  for (const x of [66, 94, 122]) {
    const y = 44 + x * 0.61;
    ctx.strokeRect(x, y, 15, 20);
    ctx.fillStyle = '#dadad180';
    for (const dx of [2, 12]) for (const dy of [2, 17]) ctx.fillRect(x + dx, y + dy, 1, 1);
  }
  ctx.beginPath();
  ctx.moveTo(0, 16); ctx.lineTo(64, 62); ctx.lineTo(256, 232); ctx.stroke();
}

function getAircraftSkinTexture(spec) {
  const key = spec.liveryId ? `${spec.id}:${spec.liveryId}` : spec.id;
  if (_airSkinCache[key]) return _airSkinCache[key];
  const c = document.createElement('canvas');
  c.width = 256; c.height = 256;
  const ctx = c.getContext('2d');

  let seed = 73;
  for (let i = 0; i < spec.id.length; i++) seed = (seed * 37 + spec.id.charCodeAt(i)) % 99991;
  const rand = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };

  const id = spec.id;
  const paint = LIVERIES[spec.liveryId];
  const isBareMetal = hasMetalFinish(spec);

  if (spec.flyingWing && !paint) {
    ctx.fillStyle = '#' + spec.color.toString(16);
    ctx.fillRect(0, 0, 256, 256);
  } else if (spec.flyingWing && spec.liveryId === 'night') {
    ctx.fillStyle = '#1c2026';
    ctx.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 180; i++) {
      const x = rand() * 256, y = rand() * 256;
      ctx.fillStyle = '#4c535d80';
      for (let j = 0; j < 3; j++) {
        ctx.beginPath();
        ctx.ellipse(x + rand() * 9, y + rand() * 8, 3 + rand() * 5, 2 + rand() * 3, 0.65, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  } else if (isBareMetal) {
    // Natural bare-metal aluminum with distinct riveted sheet panels
    ctx.fillStyle = '#c2cbd4';
    ctx.fillRect(0, 0, 256, 256);
    for (let py = 0; py < 256; py += 32) {
      for (let px = 0; px < 256; px += 64) {
        const v = Math.round(182 + (rand() - 0.5) * 34);
        ctx.fillStyle = `rgb(${v},${v + 5},${v + 12})`;
        ctx.fillRect(px, py, 64, 32);
      }
    }
  } else if (paint) {
    ctx.fillStyle = paint.base;
    ctx.fillRect(0, 0, 256, 256);
    if (paint.style === 'splinter') {
      for (let i = 0; i < 3; i++) {
        const x = i * 98 - 30;
        paintPolygon(ctx, paint.pattern, [[x, 0], [x + 62, 0], [x + 29, 100],
          [x + 96, 188], [x + 50, 256], [x - 8, 256], [x + 23, 177], [x - 25, 115]]);
      }
    } else if (paint.style === 'spots') {
      ctx.fillStyle = paint.pattern;
      for (let i = 0; i < 145; i++) {
        const x = rand() * 256, y = rand() * 256;
        for (let k = 0; k < 4; k++) {
          ctx.beginPath();
          ctx.ellipse(x + rand() * 10, y + rand() * 8, 4 + rand() * 6, 3 + rand() * 4, rand() * 3, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    } else if (paint.style === 'wash') {
      ctx.fillStyle = paint.pattern;
      ctx.fillRect(0, 0, 256, 256);
      ctx.fillStyle = paint.base;
      for (let i = 0; i < 800; i++) {
        ctx.globalAlpha = 0.18 + rand() * 0.58;
        const x = rand() * 320 - 50, y = rand() * 300 - 32;
        ctx.fillRect(x, y, 35 + rand() * 48, 3 + rand() * 13);
      }
      ctx.globalAlpha = 1;
    } else if (paint.pattern) {
      ctx.fillStyle = paint.pattern;
      for (let i = 0; i < 6; i++) {
        ctx.beginPath();
        ctx.ellipse(32 + i % 3 * 94, 57 + Math.floor(i / 3) * 124, 65, 38, rand(), 0, Math.PI * 2);
        ctx.fill();
      }
    }
  } else if (id === 'spitfire' || spec.invasionStripes || id === 'beaufighter' || id === 'meteor') {
    // RAF Day Fighter Scheme: Ocean Grey + organic Dark Green disruptive waves
    ctx.fillStyle = '#68737a';
    ctx.fillRect(0, 0, 256, 256);
    ctx.fillStyle = '#3f5239';
    for (let i = 0; i < 6; i++) {
      ctx.beginPath();
      ctx.ellipse(30 + (i % 3) * 95, 40 + Math.floor(i / 3) * 125, 68, 42, 0.35 + (i % 2) * 0.4, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (id === 'hurricane') {
    // RAF Temperate Land Scheme (Battle of Britain): Dark Earth brown + Dark Green
    ctx.fillStyle = '#73593d';
    ctx.fillRect(0, 0, 256, 256);
    ctx.fillStyle = '#3d4f34';
    for (let i = 0; i < 6; i++) {
      ctx.beginPath();
      ctx.ellipse(25 + (i % 3) * 96, 48 + Math.floor(i / 3) * 124, 72, 44, -0.3 + (i % 2) * 0.5, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (id === 'corsair' || id === 'hellcat') {
    // US Navy Glossy Sea Blue with subtle salt-weathered panel highlights
    ctx.fillStyle = '#1d3254';
    ctx.fillRect(0, 0, 256, 256);
    for (let py = 0; py < 256; py += 32) {
      for (let px = 0; px < 256; px += 64) {
        const d = Math.round((rand() - 0.5) * 14);
        ctx.fillStyle = `rgb(${29 + d},${50 + d},${84 + d})`;
        ctx.fillRect(px, py, 64, 32);
      }
    }
  } else if (id === 'p47' || id === 'a36' || id === 'il2' || id === 'p39') {
    // USAAF Olive Drab with weathered olive tonal panels
    ctx.fillStyle = '#4e593e';
    ctx.fillRect(0, 0, 256, 256);
    for (let py = 0; py < 256; py += 32) {
      for (let px = 0; px < 256; px += 64) {
        const d = Math.round((rand() - 0.5) * 18);
        ctx.fillStyle = `rgb(${78 + d},${89 + d},${62 + d})`;
        ctx.fillRect(px, py, 64, 32);
      }
    }
  } else if (getAircraftNation(id) === 'vvs') {
    // VVS Air Superiority Two-Tone Blue-Grey (AMT-11 / AMT-12)
    ctx.fillStyle = id === 'yak3' ? '#6d7e8a' : '#737f86';
    ctx.fillRect(0, 0, 256, 256);
    ctx.fillStyle = id === 'yak3' ? '#434c54' : '#4a555c';
    ctx.beginPath();
    ctx.moveTo(0, 20); ctx.lineTo(140, 0); ctx.lineTo(256, 95); ctx.lineTo(115, 145); ctx.closePath(); ctx.fill();
    ctx.beginPath();
    ctx.moveTo(0, 165); ctx.lineTo(160, 130); ctx.lineTo(256, 225); ctx.lineTo(95, 256); ctx.closePath(); ctx.fill();
  } else if (id === 'bf109' || id === 'fw190' || id === 'me410' || id === 'hs129') {
    // Luftwaffe RLM 74/75/76 Angular Splinter + Mottling Spots!
    ctx.fillStyle = '#737c82'; // RLM 75 Grey-Violet
    ctx.fillRect(0, 0, 256, 256);
    // Angular splinter polygons (RLM 74 Dark Grey-Green)
    ctx.fillStyle = '#48544e';
    ctx.beginPath();
    ctx.moveTo(0, 0); ctx.lineTo(135, 0); ctx.lineTo(90, 118); ctx.lineTo(0, 92); ctx.closePath(); ctx.fill();
    ctx.beginPath();
    ctx.moveTo(150, 90); ctx.lineTo(256, 55); ctx.lineTo(256, 195); ctx.lineTo(125, 185); ctx.closePath(); ctx.fill();
    ctx.beginPath();
    ctx.moveTo(0, 180); ctx.lineTo(110, 195); ctx.lineTo(80, 256); ctx.lineTo(0, 256); ctx.closePath(); ctx.fill();
    // Classic Luftwaffe fuselage mottling blotches
    for (let i = 0; i < 24; i++) {
      ctx.fillStyle = i % 2 === 0 ? 'rgba(62,74,66,0.45)' : 'rgba(138,162,176,0.38)';
      ctx.beginPath();
      ctx.arc(rand() * 256, rand() * 256, 6 + rand() * 12, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (id === 'ta152' || id === 'fw190d9' || id === 'me262' || id === 'he162') {
    // Late-war Luftwaffe RLM 81/82/83 Green & Brown-Violet Mottled Camo
    const lateWar = id === 'ta152' || id === 'fw190d9';
    ctx.fillStyle = lateWar ? '#584e3e' : '#576b49';
    ctx.fillRect(0, 0, 256, 256);
    ctx.fillStyle = lateWar ? '#435a38' : '#3a4a35';
    ctx.beginPath();
    ctx.moveTo(0, 10); ctx.lineTo(150, 0); ctx.lineTo(110, 128); ctx.lineTo(0, 105); ctx.closePath(); ctx.fill();
    ctx.beginPath();
    ctx.moveTo(130, 120); ctx.lineTo(256, 85); ctx.lineTo(256, 225); ctx.lineTo(105, 210); ctx.closePath(); ctx.fill();
    for (let i = 0; i < 26; i++) {
      ctx.fillStyle = i % 2 === 0 ? 'rgba(54,68,46,0.48)' : 'rgba(142,166,178,0.34)';
      ctx.beginPath();
      ctx.arc(rand() * 256, rand() * 256, 5 + rand() * 11, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (id === 'zero' || id === 'n1k1') {
    // IJN Deep Dark Green (Mitsubishi Green) with subtle worn metal edge streaks
    ctx.fillStyle = '#29402e';
    ctx.fillRect(0, 0, 256, 256);
    for (let py = 0; py < 256; py += 32) {
      for (let px = 0; px < 256; px += 64) {
        const d = Math.round((rand() - 0.5) * 14);
        ctx.fillStyle = `rgb(${41 + d},${64 + d},${46 + d})`;
        ctx.fillRect(px, py, 64, 32);
      }
    }
  } else {
    // Ki-84 IJA Olive-Brown / Army Green with subtle paint chipping
    ctx.fillStyle = '#4e5237';
    ctx.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 12; i++) {
      ctx.fillStyle = i % 2 === 0 ? 'rgba(60,64,42,0.5)' : 'rgba(96,94,64,0.38)';
      ctx.beginPath();
      ctx.ellipse(rand() * 256, rand() * 256, 30 + rand() * 38, 18 + rand() * 24, rand() * Math.PI, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  if (spec.flyingWing) paintHortenSkin(ctx, spec.liveryId, rand);
  // Crisp riveted panel lines
  ctx.strokeStyle = isBareMetal ? 'rgba(35,44,54,0.32)' : 'rgba(16,20,18,0.28)';
  ctx.lineWidth = 1.2;
  for (let y = 32; y < 256; y += 32) {
    ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(256, y); ctx.stroke();
  }
  for (let x = 64; x < 256; x += 64) {
    ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, 256); ctx.stroke();
  }

  // Fine rivet rows + subtle specular edge
  ctx.fillStyle = isBareMetal ? 'rgba(255,255,255,0.28)' : 'rgba(255,255,255,0.10)';
  for (let y = 32; y < 256; y += 32) {
    for (let x = 6; x < 256; x += 12) ctx.fillRect(x, y + 2, 1.5, 1.5);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  if (!spec.flyingWing) tex.repeat.set(2, 2);
  tex.colorSpace = THREE.SRGBColorSpace;
  _airSkinCache[key] = tex;
  return tex;
}

function getInsigniaMaterial(nation) {
  if (_insigniaMatCache[nation]) return _insigniaMatCache[nation];
  const c = document.createElement('canvas');
  c.width = 128; c.height = 128;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, 128, 128);

  if (nation === 'raf') {
    const rings = [
      { r: 58, col: '#e8c431' },
      { r: 50, col: '#1b3563' },
      { r: 30, col: '#f2f4f5' },
      { r: 20, col: '#b82824' }
    ];
    for (const rg of rings) {
      ctx.fillStyle = rg.col;
      ctx.beginPath(); ctx.arc(64, 64, rg.r, 0, Math.PI * 2); ctx.fill();
    }
  } else if (nation === 'usaaf' || nation === 'usaafMed') {
    if (nation === 'usaafMed') {
      ctx.fillStyle = '#f4c025';
      ctx.beginPath(); ctx.arc(64, 64, 41, 0, Math.PI * 2); ctx.fill();
    } else {
      ctx.fillStyle = '#182b52';
      ctx.fillRect(6, 44, 116, 40);
      ctx.fillStyle = '#f2f4f7';
      ctx.fillRect(10, 50, 108, 28);
    }
    ctx.fillStyle = '#182b52';
    ctx.beginPath(); ctx.arc(64, 64, 34, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#f4f6f8';
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const a = -Math.PI / 2 + (i * Math.PI) / 5;
      const rad = i % 2 === 0 ? 30 : 12;
      const x = 64 + Math.cos(a) * rad;
      const y = 64 + Math.sin(a) * rad;
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.closePath(); ctx.fill();
  } else if (nation === 'vvs') {
    const drawStar = (rad, col) => {
      ctx.fillStyle = col;
      ctx.beginPath();
      for (let i = 0; i < 10; i++) {
        const a = -Math.PI / 2 + (i * Math.PI) / 5;
        const r2 = i % 2 === 0 ? rad : rad * 0.4;
        const x = 64 + Math.cos(a) * r2;
        const y = 64 + Math.sin(a) * r2;
        if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.closePath(); ctx.fill();
    };
    drawStar(56, '#c82020');
    drawStar(50, '#f4f4f4');
    drawStar(43, '#cc2222');
  } else if (nation === 'jp') {
    ctx.fillStyle = '#f2f2ee';
    ctx.beginPath(); ctx.arc(64, 64, 52, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#bc1820';
    ctx.beginPath(); ctx.arc(64, 64, 46, 0, Math.PI * 2); ctx.fill();
  } else {
    ctx.fillStyle = '#f2f3f5';
    ctx.fillRect(42, 10, 44, 108);
    ctx.fillRect(10, 42, 108, 44);
    ctx.fillStyle = '#181b1e';
    ctx.fillRect(50, 18, 28, 92);
    ctx.fillRect(18, 50, 92, 28);
    ctx.clearRect(42, 10, 44, 8);
    ctx.clearRect(42, 110, 44, 8);
    ctx.clearRect(10, 42, 8, 44);
    ctx.clearRect(110, 42, 8, 44);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.MeshBasicMaterial({
    map: tex,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2
  });
  _insigniaMatCache[nation] = mat;
  return mat;
}

function getPropBlurMaterial() {
  if (_propBlurMatCache) return _propBlurMatCache;
  const c = document.createElement('canvas');
  c.width = 128; c.height = 128;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, 128, 128);

  const grad = ctx.createRadialGradient(64, 64, 8, 64, 64, 62);
  grad.addColorStop(0.0, 'rgba(20,22,24,0.34)');
  grad.addColorStop(0.55, 'rgba(28,30,34,0.18)');
  grad.addColorStop(0.86, 'rgba(28,30,34,0.14)');
  grad.addColorStop(0.92, 'rgba(242,206,56,0.46)');
  grad.addColorStop(1.0, 'rgba(242,206,56,0.0)');
  ctx.fillStyle = grad;
  ctx.beginPath(); ctx.arc(64, 64, 62, 0, Math.PI * 2); ctx.fill();

  ctx.fillStyle = 'rgba(18,20,22,0.16)';
  for (let i = 0; i < 3; i++) {
    const a = (i * Math.PI * 2) / 3;
    ctx.beginPath();
    ctx.moveTo(64, 64);
    ctx.arc(64, 64, 58, a, a + 0.42);
    ctx.closePath();
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  _propBlurMatCache = new THREE.MeshBasicMaterial({
    map: tex,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide
  });
  return _propBlurMatCache;
}

function getSpinnerSpiralMaterial() {
  if (_spinnerSpiralMatCache) return _spinnerSpiralMatCache;
  const c = document.createElement('canvas');
  c.width = 128; c.height = 128;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#15181c';
  ctx.fillRect(0, 0, 128, 128);
  // Crisp white Luftwaffe spinner spiral bands wrapped around cone UVs
  ctx.strokeStyle = '#f4f6f8';
  ctx.lineWidth = 14;
  ctx.beginPath();
  ctx.moveTo(-20, 128); ctx.lineTo(148, 0);
  ctx.moveTo(-20, 0); ctx.lineTo(54, -40);
  ctx.moveTo(74, 150); ctx.lineTo(148, 100);
  ctx.stroke();
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  _spinnerSpiralMatCache = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.32, metalness: 0.35 });
  return _spinnerSpiralMatCache;
}

function getSootStreakMaterial() {
  if (_sootStreakMatCache) return _sootStreakMatCache;
  const c = document.createElement('canvas');
  c.width = 128; c.height = 32;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, 128, 32);
  const grad = ctx.createLinearGradient(0, 16, 128, 16);
  grad.addColorStop(0.0, 'rgba(20,16,14,0.62)');
  grad.addColorStop(0.35, 'rgba(32,26,22,0.34)');
  grad.addColorStop(1.0, 'rgba(32,26,22,0.0)');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.ellipse(58, 16, 58, 11, 0, 0, Math.PI * 2);
  ctx.fill();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  _sootStreakMatCache = new THREE.MeshBasicMaterial({
    map: tex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3
  });
  return _sootStreakMatCache;
}

const TACTICAL_CODES = {
  spitfire:  { text: 'QV·K', fill: '#cfdcca', stroke: '#222' },
  hurricane: { text: 'VY·R', fill: '#cfdcca', stroke: '#222' },
  tempest:   { text: 'JF·E', fill: '#cfdcca', stroke: '#222' },
  typhoon:   { text: 'MR·K', fill: '#cfdcca', stroke: '#222' },
  mosquito:  { text: 'EG·T', fill: '#cfdcca', stroke: '#222' },
  beaufighter: { text: 'PL·J', fill: '#cfdcca', stroke: '#222' },
  a36:       { text: '23', fill: '#ffe99c', stroke: '#202818' },
  il2:       { text: '12', fill: '#f4f6f8', stroke: '#80251a' },
  hs129:     { text: 'F7', fill: '#ffcb48', stroke: '#242827' },
  ki51:      { text: '51', fill: '#f4f4ee', stroke: '#202818' },
  p51:       { text: '42',   fill: '#c82820', stroke: '#111' },
  p47:       { text: 'LM·S', fill: '#f2f4f6', stroke: '#1a1a1a' },
  corsair:   { text: '86',   fill: '#f4f6f8', stroke: '#122036' },
  yak3:      { text: '14',   fill: '#f4f6f8', stroke: '#b82020' },
  yak9t:     { text: '37',   fill: '#f4f6f8', stroke: '#b82020' },
  yak9u:     { text: '09',   fill: '#f4f6f8', stroke: '#244884' },
  ki61:      { text: '61',   fill: '#f4f4ee', stroke: '#812419' },
  ki44:      { text: '44',   fill: '#ffcb48', stroke: '#1c1e16' },
  n1k1:      { text: '21',   fill: '#f4f4ee', stroke: '#1c1e16' },
  la7:       { text: '27',   fill: '#f4f6f8', stroke: '#b82020' },
  la5fn:     { text: '05',   fill: '#f4f6f8', stroke: '#303b46' },
  bf109:     { text: '4',    fill: '#f2d036', stroke: '#141618' },
  fw190:     { text: '13',   fill: '#181a1c', stroke: '#f2f4f6' },
  fw190d9:   { text: '1',    fill: '#181a1c', stroke: '#f2f4f6' },
  ta152:     { text: '9',    fill: '#3c8e42', stroke: '#f2f4f6' },
  me262:     { text: '3',    fill: '#f2f4f6', stroke: '#181a1c' },
  ho229:     { text: 'V3',   fill: '#82888c', stroke: '#34383d' },
  he162:     { text: '1',    fill: '#f2f4f6', stroke: '#c82620' },
  me410:     { text: '2U',   fill: '#181a1c', stroke: '#f2f4f6' },
  zero:      { text: 'AI-102', fill: '#f4f4ee', stroke: '#1a2018' },
  ki84:      { text: '34',   fill: '#f4f4ee', stroke: '#1c1e16' },
  p38:       { text: '47',   fill: '#1d4f9c', stroke: '#f4f6f8' },
  meteor:    { text: 'YQ·E', fill: '#cfdcca', stroke: '#222' },
  hellcat:   { text: '19',   fill: '#f4f6f8', stroke: '#122036' },
  p39:       { text: '54',   fill: '#ffe99c', stroke: '#202818' },
  mig3:      { text: '02',   fill: '#f4f6f8', stroke: '#b82020' },
  ki45:      { text: '45',   fill: '#f4f4ee', stroke: '#1c1e16' }
};

function getTacticalCodeMaterial(specId, customCode = '', scheme = null) {
  const code = sanitizeTacticalCode(customCode) || scheme?.code;
  const cacheKey = (code ? `${specId}:${code}` : specId) + (scheme?.ink || '');
  if (_tacticalCodeCache[cacheKey]) return _tacticalCodeCache[cacheKey];
  const cfg = TACTICAL_CODES[specId] || { text: '01', fill: '#eee', stroke: '#111' };
  const text = code || cfg.text;
  const nation = getAircraftNation(specId);
  const c = document.createElement('canvas');
  c.width = 128; c.height = 64;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, 128, 64);
  const fontFamily = (nation === 'lw' || nation === 'vvs') ? 'Impact, "Arial Black", sans-serif'
    : (nation === 'raf' ? '"Trebuchet MS", sans-serif' : 'monospace');
  const fontSize = text.length >= 4 ? 30 : (text.length === 3 ? 38 : 44);
  ctx.font = `bold ${fontSize}px ${fontFamily}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineWidth = 5;
  ctx.lineJoin = 'round';
  ctx.strokeStyle = scheme?.ink === '#44484b' ? '#eee' : scheme?.ink ? '#17191b' : cfg.stroke;
  ctx.strokeText(text, 64, 34);
  ctx.fillStyle = scheme?.ink || cfg.fill;
  ctx.fillText(text, 64, 34);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.MeshBasicMaterial({
    map: tex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3
  });
  _tacticalCodeCache[cacheKey] = mat;
  return mat;
}

function sampleFuseRadius(pts, z) {
  if (!pts || !pts.length) return 0.55;
  if (z <= pts[0].y) return pts[0].x;
  if (z >= pts[pts.length - 1].y) return pts[pts.length - 1].x;
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i], b = pts[i + 1];
    if (z >= a.y && z <= b.y) {
      const t = b.y === a.y ? 0 : (z - a.y) / (b.y - a.y);
      return a.x + (b.x - a.x) * t;
    }
  }
  return pts[pts.length - 1].x;
}

function getSharkmouthMaterial(side) {
  const key = side < 0 ? 'L' : 'R';
  if (_sharkmouthMatCache[key]) return _sharkmouthMatCache[key];
  const c = document.createElement('canvas');
  c.width = 256; c.height = 128;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, 256, 128);
  // Draw facing +X (nose forward on starboard side); mirror for port side.
  if (side < 0) {
    ctx.translate(256, 0);
    ctx.scale(-1, 1);
  }
  // Fierce shark eye above mouth
  ctx.fillStyle = '#f4f6f8';
  ctx.strokeStyle = '#141618';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.ellipse(174, 28, 22, 13, -0.18, 0, Math.PI * 2);
  ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#15181c';
  ctx.beginPath();
  ctx.arc(182, 28, 7, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(185, 25, 2.5, 0, Math.PI * 2);
  ctx.fill();

  // Snarling crimson maw
  ctx.fillStyle = '#b91e1a';
  ctx.strokeStyle = '#141618';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(24, 72);
  ctx.quadraticCurveTo(130, 42, 240, 56);
  ctx.quadraticCurveTo(222, 108, 122, 112);
  ctx.quadraticCurveTo(56, 108, 24, 72);
  ctx.closePath();
  ctx.fill(); ctx.stroke();

  // Sharp white upper and lower fangs
  ctx.fillStyle = '#f6f7f2';
  ctx.strokeStyle = '#1a1c1e';
  ctx.lineWidth = 2.5;
  const upperX = [56, 84, 114, 144, 174, 204];
  for (let i = 0; i < upperX.length; i++) {
    const x = upperX[i];
    const topY = 58 - Math.sin((i + 1) / 7 * Math.PI) * 9;
    ctx.beginPath();
    ctx.moveTo(x - 11, topY);
    ctx.lineTo(x + 11, topY - 1);
    ctx.lineTo(x + 2, topY + 25);
    ctx.closePath();
    ctx.fill(); ctx.stroke();
  }
  const lowerX = [70, 98, 128, 158, 188];
  for (let i = 0; i < lowerX.length; i++) {
    const x = lowerX[i];
    const botY = 104 + Math.sin((i + 1) / 6 * Math.PI) * 4;
    ctx.beginPath();
    ctx.moveTo(x - 10, botY);
    ctx.lineTo(x + 10, botY);
    ctx.lineTo(x + 1, botY - 22);
    ctx.closePath();
    ctx.fill(); ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.MeshBasicMaterial({
    map: tex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4
  });
  _sharkmouthMatCache[key] = mat;
  return mat;
}

function getCheckeredBandMaterial(variant) {
  if (_checkerMatCache[variant]) return _checkerMatCache[variant];
  const c = document.createElement('canvas');
  c.width = 256; c.height = 64;
  const ctx = c.getContext('2d');
  const colA = variant === 'checkered_ry' ? '#c82620' : '#181b20';
  const colB = variant === 'checkered_ry' ? '#f2cc34' : '#f2f4f6';
  const cols = 16, rows = 4;
  const cw = c.width / cols, ch = c.height / rows;
  for (let r = 0; r < rows; r++) {
    for (let col = 0; col < cols; col++) {
      ctx.fillStyle = (r + col) % 2 === 0 ? colA : colB;
      ctx.fillRect(col * cw, r * ch, cw, ch);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.MeshStandardMaterial({
    map: tex, roughness: 0.45, metalness: 0.16, side: THREE.DoubleSide,
    polygonOffset: true, polygonOffsetFactor: -2
  });
  _checkerMatCache[variant] = mat;
  return mat;
}

function getFinFlashMaterial() {
  if (_finFlashMatCache) return _finFlashMatCache;
  const c = document.createElement('canvas');
  c.width = 96; c.height = 128;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#b82824'; ctx.fillRect(0, 0, 32, 128);
  ctx.fillStyle = '#f2f4f5'; ctx.fillRect(32, 0, 32, 128);
  ctx.fillStyle = '#1b3563'; ctx.fillRect(64, 0, 32, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  _finFlashMatCache = new THREE.MeshBasicMaterial({
    map: tex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4
  });
  return _finFlashMatCache;
}

function getSentaiTailMaterial() {
  if (_sentaiTailMatCache) return _sentaiTailMatCache;
  const c = document.createElement('canvas');
  c.width = 128; c.height = 128;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, 128, 128);
  // Classic Japanese Sentai stylized lightning/arrow tail stripe
  ctx.strokeStyle = '#181a18';
  ctx.lineWidth = 4;
  ctx.fillStyle = '#f4f4ee';
  ctx.beginPath();
  ctx.moveTo(14, 24); ctx.lineTo(114, 40); ctx.lineTo(76, 62);
  ctx.lineTo(116, 74); ctx.lineTo(16, 104); ctx.lineTo(52, 68);
  ctx.closePath();
  ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#c42420';
  ctx.beginPath();
  ctx.moveTo(26, 32); ctx.lineTo(96, 44); ctx.lineTo(64, 62);
  ctx.lineTo(98, 73); ctx.lineTo(28, 94); ctx.lineTo(54, 68);
  ctx.closePath();
  ctx.fill();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  _sentaiTailMatCache = new THREE.MeshBasicMaterial({
    map: tex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4
  });
  return _sentaiTailMatCache;
}

function getSquadronEmblemMaterial(emblemId) {
  if (!emblemId || emblemId === 'none' || !EMBLEM_IDS.includes(emblemId)) return null;
  if (_emblemMatCache[emblemId]) return _emblemMatCache[emblemId];
  const c = document.createElement('canvas');
  c.width = 128; c.height = 128;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, 128, 128);

  const drawShield = (fill, border = '#16191c') => {
    ctx.beginPath();
    ctx.moveTo(22, 16);
    ctx.lineTo(106, 16);
    ctx.lineTo(106, 66);
    ctx.quadraticCurveTo(106, 104, 64, 118);
    ctx.quadraticCurveTo(22, 104, 22, 66);
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.lineWidth = 6;
    ctx.strokeStyle = border;
    ctx.stroke();
  };

  if (emblemId === 'ace_spades') {
    drawShield('#f4f5f0', '#181b1e');
    ctx.fillStyle = '#15181c';
    ctx.beginPath();
    ctx.moveTo(64, 30);
    ctx.bezierCurveTo(92, 54, 96, 80, 74, 84);
    ctx.quadraticCurveTo(68, 84, 66, 78);
    ctx.lineTo(74, 98);
    ctx.lineTo(54, 98);
    ctx.lineTo(62, 78);
    ctx.quadraticCurveTo(60, 84, 54, 84);
    ctx.bezierCurveTo(32, 80, 36, 54, 64, 30);
    ctx.closePath();
    ctx.fill();
  } else if (emblemId === 'green_heart') {
    drawShield('#f2f3ee', '#1d3420');
    ctx.fillStyle = '#2d823b';
    ctx.strokeStyle = '#143318';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(64, 98);
    ctx.bezierCurveTo(26, 74, 26, 38, 48, 36);
    ctx.bezierCurveTo(58, 35, 64, 44, 64, 50);
    ctx.bezierCurveTo(64, 44, 70, 35, 80, 36);
    ctx.bezierCurveTo(102, 38, 102, 74, 64, 98);
    ctx.closePath();
    ctx.fill(); ctx.stroke();
  } else if (emblemId === 'red_heart') {
    // Classic winged red sweetheart nose-art emblem
    ctx.fillStyle = '#f5d448';
    ctx.strokeStyle = '#1b1d20';
    ctx.lineWidth = 4;
    for (const s of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(64 + s * 18, 56);
      ctx.lineTo(64 + s * 56, 36);
      ctx.lineTo(64 + s * 48, 54);
      ctx.lineTo(64 + s * 52, 66);
      ctx.lineTo(64 + s * 36, 74);
      ctx.lineTo(64 + s * 18, 74);
      ctx.closePath();
      ctx.fill(); ctx.stroke();
    }
    ctx.fillStyle = '#d42228';
    ctx.strokeStyle = '#fff3d6';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(64, 102);
    ctx.bezierCurveTo(26, 76, 26, 38, 48, 36);
    ctx.bezierCurveTo(58, 35, 64, 45, 64, 51);
    ctx.bezierCurveTo(64, 45, 70, 35, 80, 36);
    ctx.bezierCurveTo(102, 38, 102, 76, 64, 102);
    ctx.closePath();
    ctx.fill(); ctx.stroke();
  } else if (emblemId === 'flying_mouse') {
    // Classic WWII cartoon aviator mouse mascot (inspired by vintage fighter squadron art)
    ctx.fillStyle = '#f4ebd0';
    ctx.strokeStyle = '#1a1c20';
    ctx.lineWidth = 5;
    ctx.beginPath(); ctx.arc(64, 64, 50, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    // Big round ears
    ctx.fillStyle = '#22252a';
    ctx.beginPath(); ctx.arc(36, 36, 18, 0, Math.PI * 2); ctx.arc(92, 36, 18, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#e89aa4';
    ctx.beginPath(); ctx.arc(36, 36, 10, 0, Math.PI * 2); ctx.arc(92, 36, 10, 0, Math.PI * 2); ctx.fill();
    // Head + leather aviator helmet
    ctx.fillStyle = '#2b2f36';
    ctx.beginPath(); ctx.arc(64, 66, 28, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#6b4226';
    ctx.beginPath(); ctx.arc(64, 58, 28, Math.PI, Math.PI * 2); ctx.fill();
    // Face muzzle
    ctx.fillStyle = '#f6d8b8';
    ctx.beginPath(); ctx.ellipse(64, 74, 21, 16, 0, 0, Math.PI * 2); ctx.fill();
    // Aviator goggles on forehead
    ctx.fillStyle = '#7ec8e8';
    ctx.strokeStyle = '#d8a632';
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.ellipse(52, 52, 10, 7, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.ellipse(76, 52, 10, 7, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    // Nose & cheeky grin
    ctx.fillStyle = '#181a1c';
    ctx.beginPath(); ctx.ellipse(64, 70, 6, 4.5, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#181a1c';
    ctx.lineWidth = 2.8;
    ctx.beginPath(); ctx.arc(64, 74, 11, 0.2, Math.PI - 0.2); ctx.stroke();
    // Flowing red aviator scarf
    ctx.fillStyle = '#cf2420';
    ctx.beginPath();
    ctx.moveTo(42, 88); ctx.quadraticCurveTo(64, 98, 88, 88);
    ctx.lineTo(106, 98); ctx.lineTo(94, 108); ctx.lineTo(74, 98); ctx.lineTo(44, 96);
    ctx.closePath(); ctx.fill();
  } else if (emblemId === 'black_cat') {
    // Classic WWII Lucky Black Cat squadron patch
    ctx.fillStyle = '#f0c438';
    ctx.strokeStyle = '#16181c';
    ctx.lineWidth = 5;
    ctx.beginPath(); ctx.arc(64, 64, 50, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#14171c';
    // Arched cat silhouette
    ctx.beginPath();
    ctx.ellipse(64, 74, 24, 18, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath(); ctx.arc(64, 48, 17, 0, Math.PI * 2); ctx.fill();
    // Pointed ears
    ctx.beginPath();
    ctx.moveTo(49, 42); ctx.lineTo(44, 24); ctx.lineTo(58, 34);
    ctx.moveTo(79, 42); ctx.lineTo(84, 24); ctx.lineTo(70, 34);
    ctx.fill();
    // Curled tail
    ctx.strokeStyle = '#14171c';
    ctx.lineWidth = 7;
    ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(84, 76); ctx.quadraticCurveTo(104, 64, 96, 44); ctx.stroke();
    // Bright green eyes
    ctx.fillStyle = '#6ef05a';
    ctx.beginPath();
    ctx.ellipse(57, 47, 4.5, 3.2, 0.2, 0, Math.PI * 2);
    ctx.ellipse(71, 47, 4.5, 3.2, -0.2, 0, Math.PI * 2);
    ctx.fill();
  } else if (emblemId === 'shamrock') {
    // Classic 4-leaf lucky clover shield
    drawShield('#f4f4ee', '#1b4a26');
    ctx.fillStyle = '#2d8e42';
    ctx.strokeStyle = '#16421f';
    ctx.lineWidth = 3;
    const leaves = [[50, 48], [78, 48], [50, 74], [78, 74]];
    for (const [lx, ly] of leaves) {
      ctx.beginPath(); ctx.arc(lx, ly, 16, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    }
    ctx.strokeStyle = '#1e6e2e';
    ctx.lineWidth = 6;
    ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(64, 70); ctx.quadraticCurveTo(64, 92, 54, 102); ctx.stroke();
  } else if (emblemId === 'red_devil') {
    // Classic WWII Flying Red Devil squadron mascot
    drawShield('#1b1e24', '#f2cf46');
    ctx.fillStyle = '#d42420';
    ctx.strokeStyle = '#141416';
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(64, 62, 24, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    // Horns
    ctx.beginPath();
    ctx.moveTo(46, 48); ctx.quadraticCurveTo(34, 28, 52, 34); ctx.lineTo(54, 44); ctx.closePath();
    ctx.moveTo(82, 48); ctx.quadraticCurveTo(94, 28, 76, 34); ctx.lineTo(74, 44); ctx.closePath();
    ctx.fill(); ctx.stroke();
    // Fierce yellow eyes & grin
    ctx.fillStyle = '#f8d43c';
    ctx.beginPath();
    ctx.moveTo(49, 54); ctx.lineTo(60, 60); ctx.lineTo(52, 63); ctx.closePath();
    ctx.moveTo(79, 54); ctx.lineTo(68, 60); ctx.lineTo(76, 63); ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#f4f4ee';
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(64, 68, 12, 0.25, Math.PI - 0.25); ctx.stroke();
    // Golden trident tip below
    ctx.strokeStyle = '#f2cf46';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(64, 86); ctx.lineTo(64, 106);
    ctx.moveTo(52, 92); ctx.lineTo(76, 92);
    ctx.stroke();
  } else if (emblemId === 'hornet') {
    // Classic WWII Attacking Hornet / Wasp squadron mascot
    ctx.fillStyle = '#182438';
    ctx.strokeStyle = '#f4ce38';
    ctx.lineWidth = 5;
    ctx.beginPath(); ctx.arc(64, 64, 50, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    // Translucent wings
    ctx.fillStyle = 'rgba(230,242,255,0.78)';
    ctx.beginPath(); ctx.ellipse(48, 44, 22, 10, -0.55, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(76, 42, 20, 9, 0.45, 0, Math.PI * 2); ctx.fill();
    // Striped yellow/black body
    ctx.fillStyle = '#f5cc2c';
    ctx.strokeStyle = '#141618';
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.ellipse(64, 68, 28, 15, -0.25, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#141618';
    ctx.fillRect(50, 56, 7, 26);
    ctx.fillRect(64, 53, 7, 28);
    ctx.fillRect(78, 52, 6, 24);
    // Stinger
    ctx.beginPath(); ctx.moveTo(36, 76); ctx.lineTo(22, 84); ctx.lineTo(40, 82); ctx.closePath(); ctx.fill();
  } else if (emblemId === 'eagle_crest') {
    // Classic Diving Eagle crest
    drawShield('#1a2b44', '#e8c43a');
    ctx.fillStyle = '#f2f3ee';
    ctx.strokeStyle = '#14181e';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(64, 30);
    ctx.lineTo(74, 48); ctx.lineTo(100, 38); ctx.lineTo(86, 66);
    ctx.lineTo(96, 84); ctx.lineTo(64, 74); ctx.lineTo(32, 84);
    ctx.lineTo(42, 66); ctx.lineTo(28, 38); ctx.lineTo(54, 48);
    ctx.closePath();
    ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#f2c430';
    ctx.beginPath(); ctx.moveTo(64, 84); ctx.lineTo(56, 98); ctx.lineTo(64, 94); ctx.lineTo(72, 98); ctx.closePath(); ctx.fill();
  } else if (emblemId === 'checkered_shield') {
    // Classic Black & White Checkered Squadron Shield
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(22, 16);
    ctx.lineTo(106, 16);
    ctx.lineTo(106, 66);
    ctx.quadraticCurveTo(106, 104, 64, 118);
    ctx.quadraticCurveTo(22, 104, 22, 66);
    ctx.closePath();
    ctx.clip();
    const sq = 21;
    for (let r = 0; r < 6; r++) {
      for (let col = 0; col < 5; col++) {
        ctx.fillStyle = (r + col) % 2 === 0 ? '#181b20' : '#f4f5f2';
        ctx.fillRect(16 + col * sq, 14 + r * sq, sq, sq);
      }
    }
    ctx.restore();
    ctx.beginPath();
    ctx.moveTo(22, 16);
    ctx.lineTo(106, 16);
    ctx.lineTo(106, 66);
    ctx.quadraticCurveTo(106, 104, 64, 118);
    ctx.quadraticCurveTo(22, 104, 22, 66);
    ctx.closePath();
    ctx.lineWidth = 6;
    ctx.strokeStyle = '#d82820';
    ctx.stroke();
  } else if (emblemId === 'lightning_bolt') {
    drawShield('#1b2a44', '#f2cf46');
    ctx.fillStyle = '#f7d442';
    ctx.strokeStyle = '#14181e';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(74, 24); ctx.lineTo(42, 68); ctx.lineTo(62, 68);
    ctx.lineTo(48, 106); ctx.lineTo(88, 56); ctx.lineTo(66, 56);
    ctx.closePath();
    ctx.fill(); ctx.stroke();
  } else if (emblemId === 'winged_star') {
    // Classic golden wings flanking a bold white/blue star
    ctx.fillStyle = '#efc646';
    ctx.strokeStyle = '#1c2432';
    ctx.lineWidth = 4;
    for (const s of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(64 + s * 16, 62);
      ctx.lineTo(64 + s * 56, 36);
      ctx.lineTo(64 + s * 50, 56);
      ctx.lineTo(64 + s * 54, 64);
      ctx.lineTo(64 + s * 42, 74);
      ctx.lineTo(64 + s * 16, 76);
      ctx.closePath();
      ctx.fill(); ctx.stroke();
    }
    ctx.fillStyle = '#1b3868';
    ctx.beginPath(); ctx.arc(64, 64, 26, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#f4f6f8';
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const a = -Math.PI / 2 + i * Math.PI / 5;
      const r = i % 2 === 0 ? 21 : 9;
      const x = 64 + Math.cos(a) * r, y = 64 + Math.sin(a) * r;
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.closePath(); ctx.fill();
  } else if (emblemId === 'soviet_guards') {
    // Classic Soviet Guards Badge: gold laurel wreath, red banner & gold-rimmed red star
    ctx.fillStyle = '#f2f3f0';
    ctx.strokeStyle = '#d9a92a';
    ctx.lineWidth = 8;
    ctx.beginPath(); ctx.ellipse(64, 66, 42, 48, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#c82020';
    ctx.beginPath();
    ctx.moveTo(28, 34); ctx.lineTo(100, 26); ctx.lineTo(94, 52); ctx.lineTo(30, 56);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#d02222';
    ctx.strokeStyle = '#efc438';
    ctx.lineWidth = 3;
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const a = -Math.PI / 2 + i * Math.PI / 5;
      const r = i % 2 === 0 ? 28 : 12;
      const x = 64 + Math.cos(a) * r, y = 74 + Math.sin(a) * r;
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.closePath(); ctx.fill(); ctx.stroke();
  } else if (emblemId === 'sentai_stripes') {
    // Stylized Japanese Sentai round crest with red/white lightning chevron
    ctx.fillStyle = '#f4f4ee';
    ctx.strokeStyle = '#bc1820';
    ctx.lineWidth = 6;
    ctx.beginPath(); ctx.arc(64, 64, 48, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#bc1820';
    ctx.beginPath();
    ctx.moveTo(24, 52); ctx.lineTo(64, 28); ctx.lineTo(104, 52);
    ctx.lineTo(104, 70); ctx.lineTo(64, 48); ctx.lineTo(24, 70);
    ctx.closePath(); ctx.fill();
    ctx.beginPath();
    ctx.moveTo(30, 80); ctx.lineTo(64, 60); ctx.lineTo(98, 80);
    ctx.lineTo(98, 94); ctx.lineTo(64, 76); ctx.lineTo(30, 94);
    ctx.closePath(); ctx.fill();
  } else if (emblemId === 'aa_tomatoes') {
    // Air Attack Tribute: Bloody Tomatoes
    ctx.fillStyle = '#181c1a';
    ctx.strokeStyle = '#f2ce34';
    ctx.lineWidth = 5;
    ctx.beginPath(); ctx.arc(64, 64, 50, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#d62820';
    ctx.beginPath(); ctx.ellipse(64, 70, 32, 27, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ff6b57';
    ctx.beginPath(); ctx.ellipse(52, 60, 8, 5, -0.4, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#3b9a40';
    ctx.beginPath();
    ctx.moveTo(64, 44); ctx.lineTo(50, 36); ctx.lineTo(58, 48);
    ctx.lineTo(44, 48); ctx.lineTo(64, 52); ctx.lineTo(84, 48);
    ctx.lineTo(70, 48); ctx.lineTo(78, 36);
    ctx.closePath(); ctx.fill();
    // Crosshair accent
    ctx.strokeStyle = 'rgba(248,248,242,0.85)';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(64, 24); ctx.lineTo(64, 36);
    ctx.moveTo(64, 96); ctx.lineTo(64, 108);
    ctx.moveTo(22, 68); ctx.lineTo(34, 68);
    ctx.moveTo(94, 68); ctx.lineTo(106, 68);
    ctx.stroke();
  } else if (emblemId === 'aa_cobras') {
    // Air Attack Tribute: Flying Cobras
    drawShield('#182a20', '#e8c43a');
    ctx.fillStyle = '#36a856';
    ctx.strokeStyle = '#0e1812';
    ctx.lineWidth = 3;
    // Hooded cobra silhouette
    ctx.beginPath();
    ctx.moveTo(64, 26);
    ctx.quadraticCurveTo(94, 34, 90, 62);
    ctx.quadraticCurveTo(82, 74, 72, 76);
    ctx.quadraticCurveTo(78, 92, 64, 104);
    ctx.quadraticCurveTo(50, 92, 56, 76);
    ctx.quadraticCurveTo(46, 74, 38, 62);
    ctx.quadraticCurveTo(34, 34, 64, 26);
    ctx.closePath();
    ctx.fill(); ctx.stroke();
    // Yellow hood stripes & fierce eyes
    ctx.fillStyle = '#f5d442';
    ctx.fillRect(56, 54, 16, 6);
    ctx.fillRect(58, 66, 12, 5);
    ctx.fillStyle = '#d92820';
    ctx.beginPath(); ctx.arc(56, 40, 4, 0, Math.PI * 2); ctx.arc(72, 40, 4, 0, Math.PI * 2); ctx.fill();
  } else if (emblemId === 'aa_mustangs') {
    // Air Attack Tribute: Flying Mustangs
    drawShield('#1a325c', '#f2cf46');
    ctx.fillStyle = '#f4f6f8';
    ctx.strokeStyle = '#14181e';
    ctx.lineWidth = 3;
    // Stylized galloping mustang head/neck crest
    ctx.beginPath();
    ctx.moveTo(42, 96);
    ctx.lineTo(44, 56);
    ctx.lineTo(36, 48);
    ctx.lineTo(54, 30);
    ctx.lineTo(62, 24);
    ctx.lineTo(66, 34);
    ctx.lineTo(90, 46);
    ctx.lineTo(86, 58);
    ctx.lineTo(70, 56);
    ctx.lineTo(76, 96);
    ctx.closePath();
    ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#f2cf46';
    ctx.fillRect(36, 94, 56, 8);
  } else if (emblemId === 'aa_agony') {
    // Air Attack Tribute: Infernal Agony (flame-ringed phoenix crest)
    ctx.fillStyle = '#1b1416';
    ctx.strokeStyle = '#e85a1c';
    ctx.lineWidth = 6;
    ctx.beginPath(); ctx.arc(64, 64, 50, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    // Stylized flame wings
    ctx.fillStyle = '#e8441c';
    ctx.beginPath();
    ctx.moveTo(64, 22);
    ctx.lineTo(74, 46); ctx.lineTo(100, 34); ctx.lineTo(86, 64);
    ctx.lineTo(98, 86); ctx.lineTo(72, 82); ctx.lineTo(64, 106);
    ctx.lineTo(56, 82); ctx.lineTo(30, 86); ctx.lineTo(42, 64);
    ctx.lineTo(28, 34); ctx.lineTo(54, 46);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#f8c834';
    ctx.beginPath();
    ctx.moveTo(64, 36);
    ctx.lineTo(72, 58); ctx.lineTo(86, 54); ctx.lineTo(74, 72);
    ctx.lineTo(64, 92); ctx.lineTo(54, 72); ctx.lineTo(42, 54);
    ctx.lineTo(56, 58);
    ctx.closePath(); ctx.fill();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.MeshBasicMaterial({
    map: tex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4
  });
  _emblemMatCache[emblemId] = mat;
  return mat;
}

function getNoseNameMaterial(rawName, nation) {
  const name = sanitizeAircraftName(rawName);
  if (!name) return null;
  const key = `${nation}:${name}`;
  if (_noseNameMatCache[key]) return _noseNameMatCache[key];
  const c = document.createElement('canvas');
  c.width = 256; c.height = 64;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, 256, 64);

  const fontSize = name.length > 10 ? 24 : (name.length > 7 ? 29 : 34);
  ctx.font = `italic bold ${fontSize}px Georgia, "Times New Roman", serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';

  // Retro nose-art swoosh underline
  const tw = Math.min(224, Math.max(70, ctx.measureText(name).width + 16));
  const accent = (nation === 'lw' || nation === 'usaaf') ? '#f2cc42' : (nation === 'vvs' ? '#e83428' : '#f4e6b8');
  ctx.strokeStyle = '#14161a';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(128 - tw * 0.48, 50);
  ctx.quadraticCurveTo(128, 43, 128 + tw * 0.48, 48);
  ctx.stroke();
  ctx.strokeStyle = accent;
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(128 - tw * 0.48, 50);
  ctx.quadraticCurveTo(128, 43, 128 + tw * 0.48, 48);
  ctx.stroke();

  // Hand-painted nose-art lettering with crisp dark outline
  ctx.lineWidth = 5;
  ctx.strokeStyle = '#14161a';
  ctx.strokeText(name, 128, 28, 236);
  ctx.fillStyle = '#fff3cf';
  ctx.fillText(name, 128, 28, 236);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.MeshBasicMaterial({
    map: tex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4
  });
  _noseNameMatCache[key] = mat;
  return mat;
}

function romanVictories(count) {
  if (!Number.isSafeInteger(count) || count <= 0) return '';
  // A bar over the leading numerals multiplies their value by 1,000.
  if (count >= 4000) {
    return romanVictories(Math.floor(count / 1000)).replace(/[IVXLCDM]/g, '$&\u0305') +
      romanVictories(count % 1000);
  }
  let text = '';
  for (const [value, numeral] of [[1000,'M'], [900,'CM'], [500,'D'], [400,'CD'],
    [100,'C'], [90,'XC'], [50,'L'], [40,'XL'], [10,'X'], [9,'IX'], [5,'V'], [4,'IV'], [1,'I']]) {
    while (count >= value) {
      text += numeral;
      count -= value;
    }
  }
  return text;
}

function getVictoryMarksMaterial(count, counter) {
  if (counter.count === count) return counter.material;
  const text = romanVictories(count);
  if (!text) return null;
  // Both sides share one texture. Keep even long numerals inside the same decal.
  if (!counter.material) {
    const canvas = document.createElement('canvas');
    canvas.width = 384; canvas.height = 80;
    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    counter.material = new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false,
      polygonOffset: true, polygonOffsetFactor: -4 });
  }
  const map = counter.material.map;
  const ctx = map.image.getContext('2d');
  ctx.clearRect(0, 0, 384, 80);
  ctx.font = count >= 4000 ? 'bold 58px serif' : 'bold 74px serif';
  ctx.textAlign = 'center';
  ctx.lineJoin = 'round';
  ctx.lineWidth = 6;
  ctx.strokeStyle = '#171a19';
  ctx.fillStyle = '#fff2cd';
  ctx.strokeText(text, 192, 65, 364);
  ctx.fillText(text, 192, 65, 364);
  map.needsUpdate = true;
  counter.count = count;
  return counter.material;
}

// Build visible recessed 9-cylinder radial engine star (+ Fw 190 cooling fan blades)
function buildRadialEngineFace(radius, isFw190, darkMat) {
  const g = new THREE.Group();
  const backing = new THREE.Mesh(new THREE.CircleGeometry(radius, 14), darkMat);
  backing.rotation.y = Math.PI;
  backing.position.z = 0.08;
  g.add(backing);

  const metalMat = new THREE.MeshStandardMaterial({ color: 0x565e66, roughness: 0.45, metalness: 0.72 });
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.30, radius * 0.32, 0.20, 10), metalMat);
  hub.rotation.x = Math.PI / 2;
  g.add(hub);

  const cylCount = isFw190 ? 12 : 9;
  const cylGeo = isFw190
    ? new THREE.BoxGeometry(radius * 0.16, radius * 0.82, 0.05)
    : new THREE.CylinderGeometry(radius * 0.13, radius * 0.15, radius * 0.82, 6);
  for (let i = 0; i < cylCount; i++) {
    const a = (i / cylCount) * Math.PI * 2;
    const cyl = new THREE.Mesh(cylGeo, isFw190 ? darkMat : metalMat);
    cyl.position.set(Math.cos(a) * radius * 0.48, Math.sin(a) * radius * 0.48, 0.02);
    cyl.rotation.z = a - Math.PI / 2;
    if (isFw190) cyl.rotation.y = 0.35;
    g.add(cyl);
  }
  return g;
}

function taperWingGeo(geo, spanLimit = 0) {
  const pos = geo.attributes.position;
  let maxAbsX = spanLimit;
  if (maxAbsX <= 0) {
    for (let i = 0; i < pos.count; i++) {
      const ax = Math.abs(pos.getX(i));
      if (ax > maxAbsX) maxAbsX = ax;
    }
  }
  if (maxAbsX > 0.5) {
    for (let i = 0; i < pos.count; i++) {
      const t = Math.min(1, Math.abs(pos.getX(i)) / maxAbsX);
      pos.setY(i, pos.getY(i) * (1 - 0.55 * t));
    }
    pos.needsUpdate = true;
    geo.computeVertexNormals();
  }
}

function createExtrudedWingMesh(shape, thickness, topMat, bottomMat, spanLimit = 0) {
  if (!bottomMat || bottomMat === topMat) {
    const geo = new THREE.ExtrudeGeometry(shape, {
      depth: thickness * 0.68,
      bevelEnabled: true,
      bevelThickness: thickness * 0.16,
      bevelSize: 0.04,
      bevelSegments: 2
    });
    geo.translate(0, 0, -thickness * 0.34);
    geo.rotateX(-Math.PI / 2);
    taperWingGeo(geo, spanLimit);
    return new THREE.Mesh(geo, topMat);
  }
  // True WWII two-tone wing: camouflaged upper skin + lighter underside skin
  const grp = new THREE.Group();
  const topGeo = new THREE.ExtrudeGeometry(shape, {
    depth: thickness * 0.36,
    bevelEnabled: true,
    bevelThickness: thickness * 0.16,
    bevelSize: 0.036,
    bevelSegments: 2
  });
  topGeo.rotateX(-Math.PI / 2);
  topGeo.translate(0, 0.004, 0);
  taperWingGeo(topGeo, spanLimit);
  grp.add(new THREE.Mesh(topGeo, topMat));

  const botGeo = new THREE.ExtrudeGeometry(shape, {
    depth: thickness * 0.34,
    bevelEnabled: true,
    bevelThickness: thickness * 0.14,
    bevelSize: 0.034,
    bevelSegments: 2
  });
  botGeo.rotateX(-Math.PI / 2);
  botGeo.translate(0, -thickness * 0.34, 0);
  taperWingGeo(botGeo, spanLimit);
  grp.add(new THREE.Mesh(botGeo, bottomMat));
  return grp;
}

function createRadiatorScoop(width, height, length, mat, darkMat = null, dorsal = false) {
  const grp = new THREE.Group();
  const dir = dorsal ? 1 : -1;
  const hl = length * 0.5;
  const sh = new THREE.Shape();
  // +X in shape becomes -Z (forward) after rotateY(Math.PI / 2)
  sh.moveTo(hl, 0);
  sh.lineTo(hl - length * 0.06, dir * height * 0.94);
  sh.quadraticCurveTo(hl * 0.15, dir * height * 1.02, -hl * 0.32, dir * height * 0.86);
  sh.quadraticCurveTo(-hl * 0.78, dir * height * 0.52, -hl, dir * height * 0.10);
  sh.lineTo(-hl, 0);
  sh.closePath();

  const coreW = width * 0.72;
  const bevT = width * 0.14;
  const bevS = Math.min(width, height) * 0.14;
  const geo = new THREE.ExtrudeGeometry(sh, {
    depth: coreW,
    bevelEnabled: true,
    bevelThickness: bevT,
    bevelSize: bevS,
    bevelSegments: 3
  });
  geo.translate(0, 0, -coreW * 0.5);
  geo.rotateY(Math.PI / 2);
  grp.add(new THREE.Mesh(geo, mat));

  if (darkMat) {
    const mouth = new THREE.Mesh(new THREE.CircleGeometry(1, 12), darkMat);
    mouth.rotation.y = Math.PI;
    mouth.scale.set(width * 0.34, height * 0.32, 1);
    mouth.position.set(0, dir * height * 0.48, -hl - bevS * 0.72);
    grp.add(mouth);
  }
  return grp;
}

function createVerticalFinMesh(height, rootChord, tipChord, sweep, mat) {
  const sh = new THREE.Shape();
  sh.moveTo(0, 0);
  sh.lineTo(rootChord, 0);
  sh.lineTo(rootChord * 0.96, height * 0.86);
  sh.quadraticCurveTo(rootChord * 0.84, height, sweep + tipChord * 0.35, height);
  sh.quadraticCurveTo(sweep, height * 0.94, 0, 0);
  const geo = new THREE.ExtrudeGeometry(sh, {
    depth: 0.10,
    bevelEnabled: true,
    bevelThickness: 0.025,
    bevelSize: 0.025,
    bevelSegments: 2
  });
  geo.translate(0, 0, -0.05);
  geo.rotateY(-Math.PI / 2);
  return new THREE.Mesh(geo, mat);
}

function createVerticalFinAssembly(height, rootChord, tipChord, sweep, mat) {
  const group = new THREE.Group();
  const hingeX = rootChord * 0.58;
  const gap = 0.014;

  // Fixed forward vertical stabilizer
  const finSh = new THREE.Shape();
  finSh.moveTo(0, 0);
  finSh.lineTo(hingeX - gap, 0);
  finSh.lineTo(hingeX - gap, height * 0.985);
  finSh.lineTo(sweep + tipChord * 0.35, height);
  finSh.quadraticCurveTo(sweep, height * 0.94, 0, 0);
  const finGeo = new THREE.ExtrudeGeometry(finSh, {
    depth: 0.10,
    bevelEnabled: true,
    bevelThickness: 0.024,
    bevelSize: 0.022,
    bevelSegments: 2
  });
  finGeo.translate(0, 0, -0.05);
  finGeo.rotateY(-Math.PI / 2);
  const stabilizer = new THREE.Mesh(finGeo, mat);
  group.add(stabilizer);

  // Hinged rudder pivoted at Z = hingeX (rotates around Y)
  const rudder = new THREE.Group();
  rudder.position.set(0, 0, hingeX);
  const rudChord = rootChord - hingeX;
  const rudTopX = rootChord * 0.96 - hingeX;
  const rudSh = new THREE.Shape();
  rudSh.moveTo(gap, 0.02);
  rudSh.lineTo(rudChord, 0.02);
  rudSh.lineTo(rudTopX, height * 0.86);
  rudSh.quadraticCurveTo(rootChord * 0.84 - hingeX, height, gap, height * 0.98);
  rudSh.closePath();
  const rudGeo = new THREE.ExtrudeGeometry(rudSh, {
    depth: 0.088,
    bevelEnabled: true,
    bevelThickness: 0.020,
    bevelSize: 0.018,
    bevelSegments: 2
  });
  rudGeo.translate(0, 0, -0.044);
  rudGeo.rotateY(-Math.PI / 2);
  rudder.add(new THREE.Mesh(rudGeo, mat));
  group.add(rudder);

  return { group, rudder, stabilizer, finSh, height, hinge: hingeX - gap };
}

function addFinMarkings(fin, markings, twin) {
  const flash = markings.noseArt === 'raf_fin_flash';
  const sentai = !twin && markings.emblem === 'sentai_stripes';
  if (!flash && !sentai) return;
  const { stabilizer, finSh, height, hinge } = fin;
  stabilizer.geometry.computeBoundingBox();
  const face = stabilizer.geometry.boundingBox.max.x;
  const outline = finSh.getPoints();
  function decal(name, material, top, aspect) {
    // The swept leading edge is narrowest at the upper corners of the decal.
    const y = top * height;
    const i = outline.findIndex((p, i) => i && p.y <= y && outline[i - 1].y > y);
    const a = outline[i - 1], b = outline[i];
    const leading = a.x + (b.x - a.x) * (y - a.y) / (b.y - a.y);
    const w = Math.min(hinge - leading - 0.06, height * 0.36 * aspect);
    for (const side of [-1, 1]) {
      const geo = new THREE.PlaneGeometry(w, w / aspect);
      // The red stripe faces forward on both sides.
      if (side > 0) {
        const uv = geo.attributes.uv;
        for (let j = 0; j < uv.count; j++) uv.setX(j, 1 - uv.getX(j));
      }
      const mark = new THREE.Mesh(geo, material);
      mark.name = name;
      mark.rotation.y = side * Math.PI / 2;
      mark.position.set(side * (face + 0.001), y - w / aspect / 2, hinge - 0.03 - w / 2);
      stabilizer.add(mark);
    }
  }
  if (flash) decal('raf_fin_flash', getFinFlashMaterial(), sentai ? 0.79 : 0.68, 0.75);
  if (sentai) decal('sentai_stripes', getSentaiTailMaterial(), flash ? 0.40 : 0.68, 1);
}

// Wing outlines run root -> tip -> root. Sample exactly as ExtrudeGeometry
// does, so the moving edge follows even the Spitfire's curved planform.
function trailingEdgeAt(points, s, x) {
  for (let i = points.length - 1; i > 0; i--) {
    const a = points[i], b = points[i - 1];
    if (s * a.x <= x && x < s * b.x) {
      return a.clone().lerp(b, (s * x - a.x) / (b.x - a.x));
    }
  }
  throw new RangeError(`Control surface outside wing at ${x}`);
}

function mountWingSurface(parent, s, inner, outer, mesh, y) {
  const mount = new THREE.Group();
  mount.position.set(inner.x, y, -inner.y);
  mount.rotation.y = Math.atan2(s * (outer.y - inner.y), Math.abs(outer.x - inner.x));

  // Keep the mesh in wing coordinates at rest; rotate only about the hinge.
  const pivot = new THREE.Group();
  mesh.rotation.y = -mount.rotation.y;
  mesh.position.set(-inner.x, 0, inner.y).applyQuaternion(mesh.quaternion);
  pivot.add(mesh);
  mount.add(pivot);
  parent.add(mount);
  return pivot;
}

function createWingWithAileron(shape, s, x0, x1, thickness, top, bottom, controls) {
  const points = shape.getPoints();
  const inner = trailingEdgeAt(points, s, x0);
  const outer = trailingEdgeAt(points, s, x1);
  const h0 = inner.clone(), h1 = outer.clone();
  h0.y += 0.32;
  h1.y += 0.24;
  // Leave room for the bevels on both edges of the cut.
  const gap = 0.09;
  const cut0 = trailingEdgeAt(points, s, x0 - gap);
  const cut1 = trailingEdgeAt(points, s, x1 + gap);
  const tip = points.findIndex(p => s * p.x > x1 + gap);
  const before = points.filter((p, i) => i <= tip || s * p.x > x1 + gap);
  const after = points.filter((p, i) => i > tip && s * p.x < x0 - gap);
  const edge = points.filter((p, i) => i > tip && s * p.x > x0 && s * p.x < x1);
  const fixed = new THREE.Shape([...before, cut1,
    new THREE.Vector2(cut1.x, h1.y + gap), new THREE.Vector2(cut0.x, h0.y + gap),
    cut0, ...after]);
  const moving = new THREE.Shape([h0, h1, outer, ...edge, inner]);
  const span = Math.max(...points.map(p => s * p.x));
  const wing = createExtrudedWingMesh(fixed, thickness, top, bottom, span);
  wing.fixedOutline = fixed.getPoints();
  wing.skinSpan = span;
  const mesh = createExtrudedWingMesh(moving, thickness, top, bottom, span);
  const pivot = mountWingSurface(wing, s, h0, h1, mesh, 0);
  controls.ailerons.push({ pivot, side: s });
  return wing;
}

function addWingInsignia(wing, x, sweep, material) {
  // Find the chord of the fixed skin, excluding the moving aileron.
  const points = wing.fixedOutline;
  const edges = [];
  let low = Infinity, high = -Infinity;
  for (let i = 0; i < points.length; i++) {
    const a = points[i], b = points[(i + 1) % points.length];
    if (a.equals(b)) continue;
    edges.push([a, b]);
    if ((a.x > x) === (b.x > x)) continue;
    const y = a.y + (x - a.x) * (b.y - a.y) / (b.x - a.x);
    low = Math.min(low, y);
    high = Math.max(high, y);
  }
  const center = new THREE.Vector2(x, (low + high) / 2);
  // Fit a circle, not an ellipse, even near a swept edge or hinge corner.
  let radius = 0.74;
  for (const [a, b] of edges) {
    const ab = b.clone().sub(a);
    const t = THREE.MathUtils.clamp(center.clone().sub(a).dot(ab) / ab.lengthSq(), 0, 1);
    radius = Math.min(radius, center.distanceTo(ab.multiplyScalar(t).add(a)) - 0.025);
  }
  for (const side of [1, -1]) {
    // Both skins start at x=0 and taper linearly in wing-local coordinates.
    const skin = wing.isMesh ? wing : wing.children[side > 0 ? 0 : 1];
    skin.geometry.computeBoundingBox();
    const box = skin.geometry.boundingBox;
    const rootY = side > 0 ? box.max.y : box.min.y;
    const geo = new THREE.PlaneGeometry(2 * radius, 2 * radius);
    geo.rotateZ(-side * sweep);
    geo.rotateX(-side * Math.PI / 2);
    geo.translate(x, 0, -center.y);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const taper = 1 - 0.55 * Math.abs(pos.getX(i)) / wing.skinSpan;
      pos.setY(i, rootY * taper + side * 0.003);
    }
    const mark = new THREE.Mesh(geo, material);
    mark.name = side > 0 ? 'wing-insignia-top' : 'wing-insignia-bottom';
    wing.add(mark);
  }
}

// Spanwise airfoil sections blend the Jumo housings into the wing. Each
// station gives x, leading edge, trailing edge and section thickness.
function hortenShoulder(side, top, underside) {
  const sections = [
    [.42, -3.11, .65, .82], [.81, -2.86, .64, .89], [1.19, -2.83, .55, .96],
    [1.56, -2.76, .68, .76], [1.86, -2.55, .91, .61], [2.26, -2.23, 1.06, .43],
    [2.75, -1.84, 1.18, .32], [3.36, -1.37, 1.34, .22]
  ];
  const fairing = new THREE.Group();
  for (const face of [1, -1]) {
    const vertices = [], uv = [], indices = [];
    sections.forEach(([x, front, back, depth], j) => {
      for (let i = 0; i <= 16; i++) {
        const t = i / 16, z = front + (back - front) * t;
        const crown = Math.sqrt(t) * (1 - t) * 2.6;
        vertices.push(side * x, -0.06 + x * 0.02 + depth * crown * (face > 0 ? 0.65 : -0.35), z);
        uv.push(x / 8.4, 0.5 - z / 7.6);
        if (j && i) {
          const k = j * 17 + i;
          indices.push(k - 18, k - 17, k, k - 18, k, k - 1);
        }
      }
    });
    if (face !== side) indices.reverse();
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    fairing.add(new THREE.Mesh(geo, face > 0 ? top : underside));
  }
  return fairing;
}

function fitHortenWing(wing, shape, side, span, thickness, top, bottom, controls) {
  // Split drag rudders open above and below the outer trailing edge.
  const outline = shape.getPoints();
  const inner = trailingEdgeAt(outline, side, span * 0.9);
  const outer = trailingEdgeAt(outline, side, span * 0.98);
  const h0 = inner.clone(), h1 = outer.clone();
  h0.y += 0.36;
  h1.y += 0.31;
  const plate = new THREE.Shape([h0, h1, outer, inner]);
  const brake = { side };
  for (const face of [1, -1]) {
    const geo = new THREE.ExtrudeGeometry(plate, { depth: 0.018, bevelEnabled: false });
    geo.rotateX(-Math.PI / 2);
    const mesh = new THREE.Mesh(geo, face > 0 ? top : bottom);
    const y = face * thickness * 0.27 - 0.009;
    brake[face > 0 ? 'upper' : 'lower'] = mountWingSurface(wing, side, h0, h1, mesh, y);
  }
  controls.dragRudders.push(brake);

  // Extruded surfaces retain wing-space coordinates even on their hinges.
  wing.traverse(part => {
    if (!part.isMesh || part.material !== top) return;
    const { position, uv } = part.geometry.attributes;
    for (let i = 0; i < uv.count; i++) {
      uv.setXY(i, Math.abs(position.getX(i)) / span, 0.5 - position.getZ(i) / 7.6);
    }
  });
}

function createSplitFlap(wing, shape, s, x0, x1, thickness, mat) {
  const points = shape.getPoints();
  const inner = trailingEdgeAt(points, s, x0);
  const outer = trailingEdgeAt(points, s, x1);
  const h0 = inner.clone(), h1 = outer.clone();
  h0.y += 0.34;
  h1.y += 0.30;
  const flap = new THREE.Shape([h0, h1, outer, inner]);
  const geo = new THREE.ExtrudeGeometry(flap, { depth: 0.028, bevelEnabled: false });
  geo.rotateX(-Math.PI / 2);
  const mesh = new THREE.Mesh(geo, mat);
  return mountWingSurface(wing, s, h0, h1, mesh, -thickness * 0.48);
}

function buildPropellerAssembly(radius, bladeCount, darkMat, yellowTipMat) {
  const grp = new THREE.Group();
  const bladeLen = radius * 0.95;
  for (let b = 0; b < bladeCount; b++) {
    const holder = new THREE.Group();
    holder.rotation.z = (b * Math.PI * 2) / bladeCount;
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.15, bladeLen, 0.035), darkMat);
    blade.position.y = bladeLen * 0.52;
    blade.rotation.y = 0.24;
    holder.add(blade);
    const tip = new THREE.Mesh(new THREE.BoxGeometry(0.145, 0.17, 0.038), yellowTipMat);
    tip.position.y = bladeLen * 0.94;
    tip.rotation.y = 0.24;
    holder.add(tip);
    grp.add(holder);
  }
  const blurMat = getPropBlurMaterial().clone();
  const blurDisc = new THREE.Mesh(new THREE.CircleGeometry(radius, 20), blurMat);
  blurDisc.userData.baseOpacity = blurMat.opacity;
  grp.userData.blurDisc = blurDisc;
  grp.add(blurDisc);
  return grp;
}

// Paint five bands in local metres so the stripes wrap both sides of the
// tapered wings and fuselage without overlay meshes or extra draw calls.
function invasionPaint(base, axis, start, width) {
  const paint = base.clone();
  paint.customProgramCacheKey = () => `invasion-${axis}-${start}-${width}`;
  paint.onBeforeCompile = shader => {
    const varying = 'varying float vBand;\n';
    const distance = axis === 'wing' ? 'abs(position.x)' : 'position.z';
    shader.vertexShader = varying + shader.vertexShader.replace('#include <begin_vertex>',
      `#include <begin_vertex>
       vBand = (${distance} - ${start.toFixed(3)}) / ${width.toFixed(3)};`);
    shader.fragmentShader = varying + shader.fragmentShader.replace('#include <map_fragment>',
      `#include <map_fragment>
       if (vBand >= 0.0 && vBand < 5.0)
         diffuseColor.rgb = vec3(mod(floor(vBand), 2.0) < 1.0 ? 0.86 : 0.014);`);
  };
  return paint;
}

// Me 410: longitudinal sections through the sloping windscreen and the
// two crew stations of the exterior model.
let hornisseFrameGeometry, hornisseGlassGeometry;
// The narrow windscreen rises ahead of the pilot and continues into an
// opaque, tapered dorsal fairing, rather than a symmetric bubble.
function hortenCanopy(parent, sill, metal, glass, skin) {
  const sections = [
    // longitudinal station, half-width, lower edge, crown relative to sill
    [-3.34, .04, -.31, -.26], [-3.05, .29, -.23, .02],
    [-2.64, .37, -.14, .26], [-2.23, .415, -.07, .42],
    [-1.72, .435, -.04, .51], [-1.25, .42, -.02, .49],
    [-.94, .39, -.015, .42], [-.36, .34, -.07, .28],
    [.22, .23, -.15, .06], [.87, .04, -.32, -.25]
  ];
  const ribs = sections.map(([z, w, base, top]) => Array.from({ length: 17 }, (_, i) => {
    const a = i * Math.PI / 16;
    return new THREE.Vector3(-w * Math.cos(a), sill + base + (top - base) * Math.sin(a), z);
  }));
  for (const [first, last, material] of [[0, 6, glass], [6, 9, skin]]) {
    const geo = new THREE.BufferGeometry().setFromPoints(ribs.slice(first, last + 1).flat());
    const indices = [], uv = [];
    for (let j = 0; j <= last - first; j++) for (let i = 0; i <= 16; i++) {
      uv.push(i / 16, j / (last - first));
      if (j === last - first || i === 16) continue;
      const k = j * 17 + i;
      indices.push(k, k + 17, k + 1, k + 1, k + 17, k + 18);
    }
    geo.setIndex(indices);
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.computeVertexNormals();
    parent.add(new THREE.Mesh(geo, material));
  }
  const rail = (points, r) => parent.add(new THREE.Mesh(
    new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), 24, r, 6), metal));
  for (const j of [2, 3, 6]) rail(ribs[j], j === 3 ? .019 : .013);
  for (const i of [0, 16]) rail(ribs.slice(0, 7).map(row => row[i]), .022);
}

function hornisseCanopy(parent, metal, glass) {
  if (!hornisseFrameGeometry) buildHornisseGeometry();
  if (glass) {
    const glazing = glass.clone();
    glazing.color.setHex(0x69848b);
    glazing.opacity = .42;
    glazing.side = THREE.DoubleSide;
    parent.add(new THREE.Mesh(hornisseGlassGeometry, glazing));
  }
  const bars = new THREE.Mesh(hornisseFrameGeometry, metal);
  bars.name = 'Me410-Kanzel';
  parent.add(bars);
  return bars;
}

function buildHornisseGeometry() {
  const sections = [
    // z, half width, sill, crown
    [-3.48, .30, .32, .51], [-3.04, .48, .42, .88],
    [-2.26, .59, .54, 1.41], [-1.76, .61, .57, 1.49],
    [-1.13, .62, .60, 1.48], [-.40, .62, .63, 1.41],
    [.22, .58, .65, 1.27], [.95, .48, .59, .84]
  ];
  const ribs = sections.map(([z,w,b,h]) => Array.from({length: 13}, (_,i) => {
    const a = i * Math.PI / 12;
    return new THREE.Vector3(-w * Math.cos(a), b + (h-b) * Math.sin(a), z);
  }));
  {
    const panes = new THREE.BufferGeometry().setFromPoints(ribs.flat());
    const indices = [];
    for (let j=1; j<ribs.length; j++) for (let i=0; i<12; i++) {
      const k = (j-1)*13+i;
      indices.push(k,k+1,k+13,k+1,k+14,k+13);
    }
    panes.setIndex(indices);
    panes.computeVertexNormals();
    hornisseGlassGeometry = panes;
  }
  const vertices = [], faces = [];
  function rail(points, radius) {
    const path = new THREE.CatmullRomCurve3(points);
    const tube = new THREE.TubeGeometry(path, points.length*2, radius, 6);
    const base = vertices.length/3;
    vertices.push(...tube.attributes.position.array);
    for (const i of tube.index.array) faces.push(base+i);
    return path;
  }
  for (const i of [0,2,4,5,6,7]) rail(ribs[i], i === 2 ? .024 : .019);
  for (const i of [0,12]) rail(ribs.map(row => row[i]), .016);
  for (const s of [-1,1]) {
    const i = s < 0 ? 4 : 8;
    const spine = rail([ribs[0][i], ribs[1][i+s], ...ribs.slice(2).map(row => row[i])], .016);
    // Rounded inset quarter lights on either side of the windscreen.
    rail([ribs[1][s < 0 ? 0 : 12], new THREE.Vector3(s*.54,.56,-2.62),
      new THREE.Vector3(s*.53,.81,-2.46), new THREE.Vector3(s*.46,1.01,-2.42),
      spine.getPoint(1.7/7)], .014);
  }
  const frame = new THREE.BufferGeometry();
  frame.setAttribute('position', new THREE.Float32BufferAttribute(vertices,3));
  frame.setIndex(faces);
  frame.computeVertexNormals();
  hornisseFrameGeometry = frame;
}

// Shared, deterministic torn aluminium and soot decals. Only allocate on damage.
const wingScarMaterials = [];
function wingScarMaterial(stage) {
  if (wingScarMaterials[stage]) return wingScarMaterials[stage];
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  const holes = [[34, 41, 5], [74, 72, 7], [140, 50, 6], [195, 86, 8],
    [170, 45, 19], [92, 83, 15], [55, 60, 30], [132, 70, 38], [208, 54, 27]];
  for (const [x, y, r] of holes.slice(0, [0, 4, 6, 9][stage])) {
    const soot = ctx.createRadialGradient(x, y, 0, x, y, r * 2.4);
    soot.addColorStop(0, '#130e09');
    soot.addColorStop(1, 'rgba(20,12,8,0)');
    ctx.fillStyle = soot;
    ctx.fillRect(0, 0, 256, 128);
    ctx.beginPath();
    for (let i = 0; i < 16; i++) {
      const a = i * Math.PI / 8, d = r * (1 + 0.3 * Math.sin(i * 5 + x));
      ctx.lineTo(x + d * Math.cos(a), y + d * Math.sin(a));
    }
    ctx.closePath();
    ctx.strokeStyle = '#b4aa97';
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.fillStyle = '#100f0d';
    ctx.fill();
  }
  return wingScarMaterials[stage] = new THREE.MeshBasicMaterial({
    map: new THREE.CanvasTexture(canvas), transparent: true, depthWrite: false
  });
}

function getAircraftGunOffsets(s, isCannon) {
  const stations = isCannon ? s.cannonOffsets : s.mgOffsets;
  return stations || (isCannon
    ? (s.id === 'bf109' || s.id === 'yak3' || s.id === 'p38' ? [0]
      : (s.id === 'me262' ? [-0.36, -0.14, 0.14, 0.36]
      : (s.id === 'la7' ? [-0.28, 0, 0.28]
      : (s.id === 'me410' || s.id === 'he162' ? [-0.28, 0.28]
      : (s.id === 'ta152' ? [-1.3, 0, 1.3]
      : (s.id === 'fw190' || s.id === 'hurricane' ? [-1.5, -2.8, 1.5, 2.8]
      : [-1.8, 1.8]))))))
    : (s.id === 'p47' ? [-3.4, -2.5, 2.5, 3.4]
      : (s.id === 'p51' || s.id === 'corsair' ? [-3.0, -2.2, 2.2, 3.0]
      : (s.id === 'spitfire' ? [-3.1, -2.1, 2.1, 3.1]
      : (s.id === 'p38' ? [-0.36, -0.14, 0.14, 0.36]
      : (s.id === 'bf109' || s.id === 'fw190' || s.id === 'yak3' || s.id === 'zero' || s.id === 'ki84' || s.id === 'me410' ? [-0.35, 0.35]
      : [-2.6, 2.6]))))));
}

// Shared by the hangar and all jets. Only the materials vary per engine.
let jetExhaustAssets;
function getJetExhaustAssets() {
  if (jetExhaustAssets) return jetExhaustAssets;
  const disc = document.createElement('canvas');
  disc.width = disc.height = 64;
  const ctx = disc.getContext('2d');
  const glow = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  glow.addColorStop(0, '#552414');
  glow.addColorStop(0.52, '#fff0bd');
  glow.addColorStop(0.78, '#cf6332');
  glow.addColorStop(1, '#211818');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, 64, 64);
  const nozzleMap = new THREE.CanvasTexture(disc);
  nozzleMap.colorSpace = THREE.SRGBColorSpace;

  const strip = document.createElement('canvas');
  strip.width = 4;
  strip.height = 64;
  const paint = strip.getContext('2d');
  const fade = paint.createLinearGradient(0, 64, 0, 0);
  fade.addColorStop(0, 'rgba(255,255,255,1)');
  fade.addColorStop(0.4, 'rgba(255,255,255,0.44)');
  fade.addColorStop(1, 'rgba(255,255,255,0)');
  paint.fillStyle = fade;
  paint.fillRect(0, 0, 4, 64);
  // UV v=0 at the nozzle, v=1 aft. No cap at the transparent end.
  const plume = new THREE.CylinderGeometry(0.09, 1, 1, 16, 1, true);
  plume.translate(0, 0.5, 0);
  plume.rotateX(Math.PI / 2);
  jetExhaustAssets = {
    disc: new THREE.CircleGeometry(1, 24), nozzleMap,
    plume, fadeMap: new THREE.CanvasTexture(strip)
  };
  return jetExhaustAssets;
}

function createJetExhaust(pod, outlet, key) {
  const assets = getJetExhaustAssets();
  const nozzle = new THREE.Mesh(assets.disc, new THREE.MeshBasicMaterial({ map: assets.nozzleMap }));
  nozzle.position.z = outlet.y - 0.012;
  nozzle.scale.setScalar(outlet.x);
  pod.add(nozzle);
  const layer = color => {
    const mesh = new THREE.Mesh(assets.plume, new THREE.MeshBasicMaterial({
      color, map: assets.fadeMap, transparent: true, depthWrite: false,
      blending: THREE.AdditiveBlending
    }));
    mesh.position.z = outlet.y;
    pod.add(mesh);
    return mesh;
  };
  const jet = { key, nozzle, core: layer(0xffcb70), outer: layer(0xff7722), phase: pod.id };
  updateJetExhaust(jet, 0, 1, 0);
  return jet;
}

function updateJetExhaust(jet, throttle, health, dt) {
  const { nozzle, core, outer } = jet;
  if (health <= 0) {
    nozzle.material.color.setHex(0x161616);
    core.visible = outer.visible = false;
    return;
  }
  // effThrottle already includes spool-up and WEP. Keep the exhaust short:
  // these turbojets have no afterburner, even at emergency power.
  const power = Math.max(0, throttle) * health;
  const heat = Math.min(1, power / 1.25);
  nozzle.material.color.setRGB(0.12 + 0.88 * heat, 0.008 + 0.36 * heat * heat, 0.003 + 0.06 * heat);
  const strength = THREE.MathUtils.smoothstep(power, 0.08, 1.3);
  core.visible = outer.visible = strength > 0;
  if (!core.visible) return;
  jet.phase += dt;
  const flicker = 1 + 0.045 * Math.sin(jet.phase * 71) + 0.025 * Math.sin(jet.phase * 113);
  const length = (0.12 + 0.83 * strength * strength) * flicker;
  const radius = nozzle.scale.x * (0.48 + 0.46 * strength);
  core.scale.set(radius * 0.62, radius * 0.62, length * 0.65);
  outer.scale.set(radius, radius, length);
  core.material.opacity = 0.57 * strength * flicker;
  outer.material.opacity = 0.34 * strength * flicker;
}

function paintPolygon(ctx, colour, points) {
  ctx.fillStyle = colour;
  ctx.beginPath();
  for (const [x, y] of points) ctx.lineTo(x, y);
  ctx.closePath();
  ctx.fill();
}

// Bake the unit markings once, not once per plane or animation frame.
// The cache is shared with the base skins and protected by disposeAircraftModel.
function paintedPart(spec, part, material, draw) {
  const key = `${spec.id}:${spec.liveryId}:${part}`;
  if (!_airSkinCache[key]) {
    const canvas = document.createElement('canvas');
    canvas.width = part === 'body' ? 512 : 128;
    canvas.height = part === 'body' ? 256 : 128;
    const ctx = canvas.getContext('2d');
    draw(ctx, canvas.width, canvas.height);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    _airSkinCache[key] = tex;
  }
  const result = material.clone();
  result.map = _airSkinCache[key];
  result.color.setHex(0xffffff);
  return result;
}

function paintFuselage(spec, geo, body, nose, tail) {
  const p = LIVERIES[spec.liveryId];
  // Lathe UVs use section indices, not metres. Unroll nose to tail, with
  // the seam underneath and the two sides at 1/4 and 3/4 of the canvas.
  const { position, uv } = geo.attributes;
  for (let i = 0; i < uv.count; i++) {
    uv.setXY(i, (position.getZ(i) - nose) / (tail - nose), uv.getX(i));
  }
  return paintedPart(spec, 'body', body, (ctx, w, h) => {
    ctx.drawImage(body.map.image, 0, 0, w, h);
    if (!p.metal) {
      ctx.fillStyle = '#' + p.belly.toString(16).padStart(6, '0');
      ctx.fillRect(0, 0, w, 44);
      ctx.fillRect(0, h - 44, w, 44);
      if (spec.liveryId === 'jv44') {
        ctx.fillStyle = '#fff';
        for (let x = 16; x < w; x += 32) {
          ctx.fillRect(x, 0, 6, 44);
          ctx.fillRect(x, h - 44, 6, 44);
        }
      }
    }
    if (p.style === 'splinter') {
      ctx.fillStyle = p.type === 'me262' ? '#a9bdcb66' : '#373a323b';
      for (let i = 0; i < 180; i++) {
        ctx.beginPath();
        ctx.ellipse((i * 73) % w, (i % 2 ? 48 : 181) + (i * 13) % 29, 4 + i % 8, 3 + i % 5, i, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    if (p.bands) {
      const width = p.type === 'ki61' ? 9 : Math.round(w * (p.type === 'ta152' ? 0.45 : 0.3) / (tail - nose));
      p.bands.forEach((colour, i) => {
        ctx.fillStyle = colour;
        ctx.fillRect(Math.round(w * 0.81) + (i - p.bands.length / 2) * width, 0, width + 1, h);
      });
    }
    if (p.stripes) {
      for (let i = 0; i < 5; i++) {
        ctx.fillStyle = i % 2 ? '#17191b' : '#efefeb';
        ctx.fillRect(342 + i * 23, 0, 23, h);
      }
    }
    if (spec.liveryId === 'blueNose') {
      paintPolygon(ctx, p.nose, [[0, 0], [60, 0], [85, 65], [148, 106], [148, 150], [85, 191], [60, 256], [0, 256]]);
    } else if (spec.liveryId === 'redTails') {
      ctx.fillStyle = p.fin;
      ctx.fillRect(423, 0, 89, h);
    } else if (spec.liveryId === 'checker78') {
      ctx.save();
      ctx.translate(64, 0);
      ctx.rotate(Math.PI / 2);
      ctx.drawImage(getCheckeredBandMaterial('checkered_bw').map.image, 0, 0);
      ctx.restore();
    }
    for (const y of [64, 192]) {
      if (spec.liveryId === 'redArrow') {
        paintPolygon(ctx, p.nose, [[15, y], [72, y - 11], [58, y - 3], [154, y - 3],
          [154, y + 3], [58, y + 3], [72, y + 11]]);
      } else if (spec.liveryId === 'white27') {
        for (const [colour, length] of [['#fff', 135], [p.nose, 123]]) {
          paintPolygon(ctx, colour, [[0, y - 30], [length, y], [0, y + 30]]);
        }
      } else if (spec.liveryId === 'normandie') {
        paintPolygon(ctx, '#fff', [[127, y], [254, y - 10], [236, y], [426, y - 2],
          [214, y + 10], [230, y + 1]]);
      }
    }
  });
}

function paintFin(spec, fin, height, body) {
  const p = LIVERIES[spec.liveryId];
  const mat = paintedPart(spec, 'fin', body, ctx => {
    ctx.fillStyle = p.base;
    ctx.fillRect(0, 0, 128, 128);
    if (p.fin === 'hourglass') {
      paintPolygon(ctx, '#fff', [[32, 19], [108, 19], [70, 58], [108, 98], [32, 98], [70, 58]]);
    } else {
      paintPolygon(ctx, '#fff', [[68, 12], [108, 56], [81, 56], [81, 106], [55, 106], [55, 56], [28, 56]]);
    }
  });
  fin.group.traverse(obj => {
    if (!obj.isMesh) return;
    const { position, uv } = obj.geometry.attributes;
    const offset = obj.parent === fin.rudder ? fin.rudder.position.z : 0;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, (position.getZ(i) + offset) / 1.38, position.getY(i) / height);
    obj.material = mat;
  });
}

// The fixed panels, ailerons and split flaps retain their original wing
// coordinates, so the bands stay aligned even when those surfaces move.
function paintWingBands(spec, half, span, top, bottom, tail = false) {
  const recognition = LIVERIES[spec.liveryId].wing === 'recognition';
  const jv44 = spec.liveryId === 'jv44';
  const materials = new Map();
  half.traverse(obj => {
    if (!obj.isMesh || (obj.material !== top && obj.material !== bottom)) return;
    const upper = obj.material === top;
    if (upper && (recognition || jv44)) return;
    if (!materials.has(obj.material)) {
      const mat = paintedPart(spec, tail ? 'tailBottom' : upper ? 'top' : 'bottom', obj.material, ctx => {
        ctx.fillStyle = '#' + spec.belly.toString(16).padStart(6, '0');
        ctx.fillRect(0, 0, 128, 128);
        if (upper) ctx.drawImage(top.map.image, 0, 0, 128, 128);
        if (jv44) {
          ctx.fillStyle = '#fff';
          const pitch = 128 * 0.6 / span;
          for (let x = pitch / 2; x < 128; x += pitch) ctx.fillRect(x, 0, pitch / 5, 128);
        } else if (recognition) {
          // Four 12-inch black bars with 24-inch white intervals, not D-Day stripes.
          const unit = 128 * 0.3048 / span;
          ctx.fillStyle = '#eee';
          ctx.fillRect(24, 0, 10 * unit, 128);
          ctx.fillStyle = '#191b1d';
          for (let i = 0; i < 4; i++) ctx.fillRect(24 + i * unit * 3, 0, unit, 128);
        } else {
          ctx.fillStyle = '#f4c025';
          ctx.fillRect(51, 0, 10, 128);
        }
      });
      materials.set(obj.material, mat);
    }
    const { position, uv } = obj.geometry.attributes;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, Math.abs(position.getX(i)) / span, 0.5 - position.getZ(i) / 3);
    obj.material = materials.get(obj.material);
  });
}

function hasMetalFinish(spec) {
  return spec.liveryId ? spec.liveryId === 'metal' || !!LIVERIES[spec.liveryId]?.metal : ['p51', 'p38'].includes(spec.id);
}

function buildAircraftMesh(spec, rawMarkings = null) {
  const markings = normalizeAircraftMarkings(rawMarkings);
  const { liveryId } = markings;
  if (liveryId && aircraftLiveries(spec.id).includes(liveryId)) {
    spec = { ...spec, liveryId, belly: LIVERIES[liveryId].belly, invasionStripes: !!LIVERIES[liveryId].stripes };
  }
  const paint = LIVERIES[spec.liveryId];
  const scheme = paint?.type ? paint : null;
  const root = new THREE.Group();
  const wingSides = { wingL: new THREE.Group(), wingR: new THREE.Group() };
  const sideWing = x => x < 0 ? wingSides.wingL : wingSides.wingR;
  const controlSurfaces = { ailerons: [], elevators: [], rudders: [], flaps: [] };
  const flyingWing = spec.flyingWing;
  if (flyingWing) controlSurfaces.dragRudders = [];
  const id = spec.id;
  const nation = getAircraftNation(id);
  const yak = id === 'yak3' || id === 'yak9t' || id === 'yak9u';
  const lavochkin = id === 'la7' || id === 'la5fn';
  const japanese = getAircraftNation(id) === 'jp';
  const sabre = id === 'tempest' || id === 'typhoon';
  const mosquito = id === 'mosquito';
  const isBareMetal = hasMetalFinish(spec);
  const isGlossyNavy = id === 'corsair' && !spec.liveryId;
  const skinTex = getAircraftSkinTexture(spec);

  const bodyMat = new THREE.MeshStandardMaterial({
    map: skinTex,
    roughness: flyingWing ? 0.92 : isBareMetal ? 0.30 : (isGlossyNavy ? 0.28 : 0.62),
    metalness: isBareMetal ? 0.68 : (isGlossyNavy ? 0.25 : 0.14)
  });
  const bellyMat = new THREE.MeshStandardMaterial({ color: spec.belly, roughness: 0.65, metalness: isBareMetal ? 0.5 : 0.14 });
  const accentMat = new THREE.MeshStandardMaterial({ color: spec.accent, roughness: 0.44, metalness: 0.22 });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x1e2226, roughness: 0.52, metalness: 0.45 });
  const blackGlossMat = new THREE.MeshStandardMaterial({ color: 0x161a20, roughness: 0.28, metalness: 0.48 });
  const exhaustMat = new THREE.MeshStandardMaterial({ color: 0x3b2c23, roughness: 0.82, metalness: 0.48 });
  const yellowMat = new THREE.MeshStandardMaterial({ color: 0xf2ce34, roughness: 0.45, metalness: 0.15 });
  const redMat = new THREE.MeshStandardMaterial({ color: 0xc82620, roughness: 0.42, metalness: 0.20 });
  const unitTail = scheme?.fin?.startsWith('#') ? new THREE.MeshStandardMaterial({ color: scheme.fin }) : null;
  const tailPaint = unitTail || (id === 'p51' && !scheme ? redMat : null);
  const whiteMat = new THREE.MeshStandardMaterial({ color: 0xf0f2f4, roughness: 0.55, metalness: 0.10 });
  const skyBandMat = new THREE.MeshStandardMaterial({ color: 0xb6cab0, roughness: 0.62, metalness: 0.10 });
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0x8cc8ec,
    roughness: 0.12,
    metalness: 0.35,
    transparent: true,
    opacity: 0.52
  });
  let insigniaMat = getInsigniaMaterial(spec.liveryId === 'apache' ? 'usaafMed' : nation);
  if (flyingWing) {
    insigniaMat = insigniaMat.clone();
    insigniaMat.color.setHex(spec.accent);
  }

  // -------------------------------------------------------------------------
  // 1. AIRCRAFT-SPECIFIC SCULPTED FUSELAGE (LatheGeometry along -Z .. +Z)
  // -------------------------------------------------------------------------
  let fusePts;
  let fuseScaleX = 0.90, fuseScaleY = 1.08;
  let noseZ = -3.75;
  let tailZ = 5.35;

  if (spec.groundAttack && (spec.twinEngine || id === 'il2')) {
    const beau = id === 'beaufighter';
    tailZ = beau ? 7.7 : id === 'il2' ? 6.4 : 5.3;
    noseZ = beau ? -4.7 : id === 'il2' ? -4.45 : -4.15;
    fusePts = [
      new THREE.Vector2(id === 'il2' ? 0.39 : 0.18, noseZ), new THREE.Vector2(0.62, noseZ + 0.7),
      new THREE.Vector2(0.78, -1.65), new THREE.Vector2(0.71, 0.7),
      new THREE.Vector2(0.48, tailZ * 0.62), new THREE.Vector2(0.15, tailZ)
    ];
    fuseScaleX = beau ? 1.08 : id === 'il2' ? 0.94 : 0.69;
  } else if (mosquito) {
    fusePts = [
      new THREE.Vector2(0.13, -5.05), new THREE.Vector2(0.51, -4.25),
      new THREE.Vector2(0.75, -2.35), new THREE.Vector2(0.82, -0.75),
      new THREE.Vector2(0.74, 1.25), new THREE.Vector2(0.53, 3.65),
      new THREE.Vector2(0.30, 5.85), new THREE.Vector2(0.14, 7.30)
    ];
    fuseScaleX = 0.98; fuseScaleY = 1.08; tailZ = 7.30;
  } else if (sabre) {
    noseZ = id === 'tempest' ? -4.25 : -3.95;
    tailZ = id === 'tempest' ? 5.60 : 5.05;
    fusePts = [
      new THREE.Vector2(0.42, noseZ), new THREE.Vector2(0.68, noseZ + 0.60),
      new THREE.Vector2(0.77, -1.60), new THREE.Vector2(0.75, 0.40),
      new THREE.Vector2(0.56, 2.10), new THREE.Vector2(0.32, tailZ - 1.45),
      new THREE.Vector2(0.15, tailZ)
    ];
    fuseScaleX = id === 'tempest' ? 0.87 : 0.96;
  } else if (id === 'p38') {
    fusePts = [
      new THREE.Vector2(0.04, -4.25), new THREE.Vector2(0.28, -3.70),
      new THREE.Vector2(0.54, -2.55), new THREE.Vector2(0.68, -1.10),
      new THREE.Vector2(0.70,  0.15), new THREE.Vector2(0.54,  1.20),
      new THREE.Vector2(0.22,  2.05), new THREE.Vector2(0.04,  2.35)
    ];
    fuseScaleX = 0.94; fuseScaleY = 1.04;
  } else if (id === 'me410' || id === 'ki45') {
    // Blunt, smoothly rounded Hornisse / Toryu twin-engine nose
    fusePts = [
      new THREE.Vector2(0.04, -4.18), new THREE.Vector2(0.24, -4.10),
      new THREE.Vector2(0.40, -3.72), new THREE.Vector2(0.56, -2.85),
      new THREE.Vector2(0.74, -1.20), new THREE.Vector2(0.75,  0.90),
      new THREE.Vector2(0.54,  2.95), new THREE.Vector2(0.32,  4.80),
      new THREE.Vector2(0.15,  6.15)
    ];
    fuseScaleX = id === 'ki45' ? 0.78 : 0.88; fuseScaleY = 1.08; tailZ = 6.15;
  } else if (id === 'meteor') {
    // Sleek Gloster Meteor F.Mk.III tubular twin-jet fuselage
    fusePts = [
      new THREE.Vector2(0.01, -4.40), new THREE.Vector2(0.36, -3.95), new THREE.Vector2(0.62, -2.75),
      new THREE.Vector2(0.70, -0.80), new THREE.Vector2(0.66,  1.30), new THREE.Vector2(0.46,  3.50),
      new THREE.Vector2(0.26,  5.05), new THREE.Vector2(0.14,  5.85)
    ];
    fuseScaleX = 0.94; fuseScaleY = 0.98; noseZ = -4.40; tailZ = 5.85;
  } else if (id === 'hellcat') {
    // Stout Grumman F6F-5 Hellcat radial carrier fighter fuselage
    fusePts = [
      new THREE.Vector2(0.01, -3.55), new THREE.Vector2(0.84, -3.35), new THREE.Vector2(0.92, -2.35),
      new THREE.Vector2(0.92, -0.50), new THREE.Vector2(0.80,  1.20), new THREE.Vector2(0.54,  3.00),
      new THREE.Vector2(0.32,  4.35), new THREE.Vector2(0.16,  5.25)
    ];
    fuseScaleX = 0.94; fuseScaleY = 1.14; noseZ = -3.55; tailZ = 5.25;
  } else if (id === 'mig3') {
    // Iconic MiG-3 ultra-long high-altitude inline nose & aft-set cockpit
    fusePts = [
      new THREE.Vector2(0.01, -4.35), new THREE.Vector2(0.34, -3.95), new THREE.Vector2(0.58, -2.70),
      new THREE.Vector2(0.72, -0.85), new THREE.Vector2(0.68,  1.05), new THREE.Vector2(0.46,  2.95),
      new THREE.Vector2(0.28,  4.35), new THREE.Vector2(0.14,  5.20)
    ];
    fuseScaleX = 0.84; fuseScaleY = 1.06; noseZ = -4.35; tailZ = 5.20;
  } else if (id === 'p39') {
    // Sleek pointed P-39Q Airacobra fuselage with mid-engine layout
    fusePts = [
      new THREE.Vector2(0.01, -3.95), new THREE.Vector2(0.30, -3.55), new THREE.Vector2(0.58, -2.35),
      new THREE.Vector2(0.72, -0.55), new THREE.Vector2(0.68,  1.20), new THREE.Vector2(0.46,  3.00),
      new THREE.Vector2(0.26,  4.35), new THREE.Vector2(0.14,  5.15)
    ];
    fuseScaleX = 0.86; fuseScaleY = 1.08; noseZ = -3.95; tailZ = 5.15;
  } else if (id === 'he162') {
    fusePts = [
      new THREE.Vector2(0.05, -3.95), new THREE.Vector2(0.34, -3.35),
      new THREE.Vector2(0.58, -2.05), new THREE.Vector2(0.60, -0.35),
      new THREE.Vector2(0.50,  1.45), new THREE.Vector2(0.32,  3.15),
      new THREE.Vector2(0.15,  4.65)
    ];
    fuseScaleX = 0.92; fuseScaleY = 1.02; tailZ = 4.65;
  } else if (flyingWing) {
    // Broad, shallow centre section blending into the swept leading edges.
    noseZ = -3.75; tailZ = 3.48;
    fuseScaleX = 1.44; fuseScaleY = 0.76;
    fusePts = [[0.02, noseZ], [0.24, -3.69], [0.41, -3.49], [0.49, -3.24],
      [0.66, -2.86], [0.83, -2.3], [0.93, -1.6], [0.94, -1.18],
      [0.88, -0.53], [0.72, 0.03], [0.53, 0.61], [0.31, 1.52],
      [0.17, 2.45], [0.01, tailZ]]
      .map(([r, z]) => new THREE.Vector2(r, z));
  } else if (id === 'me262') {
    // Iconic shark-like triangular/sleek jet fuselage
    fusePts = [
      new THREE.Vector2(0.05, -4.60), new THREE.Vector2(0.30, -3.95),
      new THREE.Vector2(0.64, -2.55), new THREE.Vector2(0.78, -0.75),
      new THREE.Vector2(0.72,  1.10), new THREE.Vector2(0.48,  3.00),
      new THREE.Vector2(0.28,  4.60), new THREE.Vector2(0.15,  5.70)
    ];
    fuseScaleX = 0.96; fuseScaleY = 1.02; tailZ = 5.70;
  } else if (id === 'p47') {
    // Massive, deep-bellied "Jug" Thunderbolt fuselage!
    fusePts = [
      new THREE.Vector2(0.56, -3.85), new THREE.Vector2(0.96, -3.65),
      new THREE.Vector2(1.06, -2.05), new THREE.Vector2(1.02, -0.35),
      new THREE.Vector2(0.84,  1.35), new THREE.Vector2(0.54,  3.15),
      new THREE.Vector2(0.32,  4.65), new THREE.Vector2(0.18,  5.50)
    ];
    fuseScaleX = 0.90; fuseScaleY = 1.24; noseZ = -3.85; tailZ = 5.50;
  } else if (id === 'corsair' || id === 'hellcat') {
    // Very long radial nose + cockpit set FAR aft!
    fusePts = [
      new THREE.Vector2(0.50, -4.45), new THREE.Vector2(0.84, -4.25),
      new THREE.Vector2(0.86, -2.20), new THREE.Vector2(0.82,  0.10),
      new THREE.Vector2(0.70,  1.80), new THREE.Vector2(0.46,  3.40),
      new THREE.Vector2(0.26,  4.75), new THREE.Vector2(0.15,  5.45)
    ];
    fuseScaleX = 0.94; fuseScaleY = 1.06; noseZ = -4.45; tailZ = 5.45;
  } else if (id === 'fw190') {
    // Compact, muscular radial nose with tight cowling
    fusePts = [
      new THREE.Vector2(0.48, -3.55), new THREE.Vector2(0.82, -3.35),
      new THREE.Vector2(0.84, -1.75), new THREE.Vector2(0.76, -0.15),
      new THREE.Vector2(0.58,  1.50), new THREE.Vector2(0.38,  3.20),
      new THREE.Vector2(0.22,  4.50), new THREE.Vector2(0.14,  5.15)
    ];
    fuseScaleX = 0.92; fuseScaleY = 1.06; noseZ = -3.55; tailZ = 5.15;
  } else if (id === 'zero') {
    // Graceful, slim long-tailed radial fighter
    fusePts = [
      new THREE.Vector2(0.44, -3.65), new THREE.Vector2(0.74, -3.45),
      new THREE.Vector2(0.76, -2.05), new THREE.Vector2(0.68, -0.25),
      new THREE.Vector2(0.54,  1.40), new THREE.Vector2(0.36,  3.15),
      new THREE.Vector2(0.20,  4.65), new THREE.Vector2(0.12,  5.30)
    ];
    fuseScaleX = 0.92; fuseScaleY = 1.04; noseZ = -3.65; tailZ = 5.30;
  } else if (lavochkin || id === 'ki84' || id === 'ki44' || id === 'n1k1' || id === 'ki51') {
    // Compact, punchy late-war radial brawler
    const rN = id === 'ki44' ? 0.84 : id === 'n1k1' ? 0.86 : id === 'la5fn' ? 0.82 : id === 'ki84' ? 0.80 : 0.76;
    fusePts = [
      new THREE.Vector2(0.46, -3.65), new THREE.Vector2(rN, -3.45),
      new THREE.Vector2(rN + 0.04, -1.95), new THREE.Vector2(0.74, -0.20),
      new THREE.Vector2(0.58,  1.50), new THREE.Vector2(0.38,  3.25),
      new THREE.Vector2(0.22,  4.55), new THREE.Vector2(0.14,  5.20)
    ];
    fuseScaleX = 0.92; fuseScaleY = 1.08; noseZ = -3.65; tailZ = 5.20;
  } else if (id === 'ta152') {
    // Dramatically elongated high-altitude nose & long tail!
    fusePts = [
      new THREE.Vector2(0.48, -4.65), new THREE.Vector2(0.68, -4.25),
      new THREE.Vector2(0.74, -2.10), new THREE.Vector2(0.72,  0.10),
      new THREE.Vector2(0.54,  2.10), new THREE.Vector2(0.34,  4.25),
      new THREE.Vector2(0.16,  6.15)
    ];
    fuseScaleX = 0.86; fuseScaleY = 1.06; noseZ = -4.65; tailZ = 6.15;
  } else if (id === 'fw190d9') {
    // Jumo 213 A cowling and the D series' rear fuselage extension.
    fusePts = [
      new THREE.Vector2(0.64, -4.18), new THREE.Vector2(0.70, -4.06),
      new THREE.Vector2(0.72, -3.50), new THREE.Vector2(0.77, -1.75),
      new THREE.Vector2(0.76, -0.15), new THREE.Vector2(0.58, 1.50),
      new THREE.Vector2(0.38, 3.20), new THREE.Vector2(0.37, 3.70),
      new THREE.Vector2(0.22, 5.00), new THREE.Vector2(0.14, 5.65)
    ];
    fuseScaleX = 0.92; fuseScaleY = 1.06; noseZ = -4.18; tailZ = 5.65;
  } else if (id === 'bf109') {
    // Very narrow, slab-sided slender Messerschmitt fuselage
    fusePts = [
      new THREE.Vector2(0.34, -3.85), new THREE.Vector2(0.54, -2.80),
      new THREE.Vector2(0.66, -1.10), new THREE.Vector2(0.64,  0.60),
      new THREE.Vector2(0.48,  2.10), new THREE.Vector2(0.30,  3.80),
      new THREE.Vector2(0.15,  5.25)
    ];
    fuseScaleX = 0.78; fuseScaleY = 1.12; noseZ = -3.85; tailZ = 5.25;
  } else if (id === 'hurricane') {
    // Thick, deep-chested Hurricane fuselage
    fusePts = [
      new THREE.Vector2(0.40, -3.70), new THREE.Vector2(0.64, -2.65),
      new THREE.Vector2(0.80, -0.95), new THREE.Vector2(0.78,  0.75),
      new THREE.Vector2(0.60,  2.25), new THREE.Vector2(0.38,  3.85),
      new THREE.Vector2(0.18,  5.25)
    ];
    fuseScaleX = 0.90; fuseScaleY = 1.18; noseZ = -3.70; tailZ = 5.25;
  } else if (yak) {
    // Ultra-compact, featherweight Soviet inline fighter
    fusePts = [
      new THREE.Vector2(0.34, -3.45), new THREE.Vector2(0.54, -2.45),
      new THREE.Vector2(0.66, -0.85), new THREE.Vector2(0.64,  0.65),
      new THREE.Vector2(0.48,  2.00), new THREE.Vector2(0.30,  3.50),
      new THREE.Vector2(0.15,  4.85)
    ];
    fuseScaleX = 0.86; fuseScaleY = 1.06; noseZ = -3.45; tailZ = 4.85;
  } else {
    // Spitfire Mk.IX & P-51D Mustang: sleek pointed high-speed inline noses
    fusePts = [
      new THREE.Vector2(0.35, -3.95), new THREE.Vector2(0.56, -2.85),
      new THREE.Vector2(0.72, -1.10), new THREE.Vector2(0.72,  0.60),
      new THREE.Vector2(0.54,  2.15), new THREE.Vector2(0.34,  3.85),
      new THREE.Vector2(0.16,  5.40)
    ];
    fuseScaleX = 0.86; fuseScaleY = 1.10; noseZ = -3.95; tailZ = 5.40;
  }

  const fuseGeo = new THREE.LatheGeometry(fusePts, flyingWing ? 32 : 14);
  fuseGeo.rotateX(Math.PI / 2);
  const fuselage = new THREE.Mesh(fuseGeo, scheme
    ? paintFuselage(spec, fuseGeo, bodyMat, fusePts[0].y, fusePts[fusePts.length - 1].y)
    : spec.invasionStripes
    ? invasionPaint(bodyMat, 'body', 2.55, mosquito ? 0.54 : 0.36) : bodyMat);
  fuselage.scale.set(fuseScaleX, fuseScaleY, 1.0);
  root.add(fuselage);

  // Classic Razorback Spine (Hurricane prominent humpback, Yak-3/Bf109/Zero sleek dorsal spine)
  if (id === 'hurricane' || yak || id === 'bf109' || id === 'zero' || id === 'ki61') {
    const spineLen = id === 'hurricane' ? 3.25 : 2.65;
    const spine = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.36, spineLen, 8), bodyMat);
    spine.rotation.x = Math.PI / 2 + (id === 'hurricane' ? 0.15 : 0.13);
    spine.position.set(0, id === 'hurricane' ? 0.54 : 0.44, id === 'hurricane' ? 2.05 : 1.85);
    root.add(spine);
  }

  // Light belly underside fairing following the exact fuselage contour
  if (!scheme && id !== 'p38' && id !== 'corsair' && !spec.invasionStripes) {
    const bellyArc = id === 'me262' ? Math.PI * 0.84 : Math.PI * 0.68;
    const bellyGeo = new THREE.LatheGeometry(fusePts, 10, -bellyArc * 0.5, bellyArc);
    bellyGeo.rotateX(Math.PI / 2);
    const bellyShell = new THREE.Mesh(bellyGeo, bellyMat);
    bellyShell.scale.set(fuseScaleX * 1.025, fuseScaleY * 1.02, 1.0);
    root.add(bellyShell);
  }
  if (sabre) {
    // Deep chin radiator with a recessed dark intake and central splitter.
    const size = id === 'typhoon' ? 0.68 : 0.59;
    const duct = new THREE.Mesh(new THREE.CylinderGeometry(size * 0.85, size, 1.8, 16), bellyMat);
    duct.rotation.x = Math.PI / 2;
    duct.position.set(0, -0.65, noseZ + 1.22);
    const opening = new THREE.Mesh(new THREE.CircleGeometry(size * 0.88, 16), darkMat);
    opening.rotation.y = Math.PI;
    opening.position.set(0, -0.65, noseZ + 0.31);
    const divider = new THREE.Mesh(new THREE.BoxGeometry(0.065, size * 1.72, 0.08), bellyMat);
    divider.position.copy(opening.position);
    root.add(duct, opening, divider);
  } else if (id === 'il2') {
    const intake = createRadiatorScoop(0.46, 0.24, 1.65, bodyMat, darkMat, true);
    intake.position.set(0, 0.66, -2.90);
    const armor = createRadiatorScoop(0.98, 0.34, 2.85, darkMat, null, false);
    armor.position.set(0, -0.46, -1.25);
    root.add(intake, armor);
  } else if (id === 'p51' || id === 'a36') {
    // Iconic deep P-51D ventral radiator scoop!
    const rad = createRadiatorScoop(0.68, 0.56, 2.45, bellyMat, darkMat, false);
    rad.position.set(0, -0.56, 0.55);
    root.add(rad);
    // Matte dark anti-glare top strip ahead of cockpit
    const glare = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.12, 2.15), darkMat);
    glare.position.set(0, 0.72, -1.95);
    glare.rotation.x = 0.09;
    root.add(glare);
  } else if (id === 'hurricane' || yak || id === 'la7' || id === 'ki61' || id === 'mig3') {
    const rad = createRadiatorScoop(0.56, 0.36, 1.45, bellyMat, darkMat, false);
    rad.position.set(0, -0.58, id === 'la7' ? -1.45 : (id === 'mig3' ? 0.55 : 0.35));
    root.add(rad);
  } else if (id === 'p39') {
    // Iconic P-39Q dorsal carburetor air intake behind the cockpit
    const scoop = createRadiatorScoop(0.34, 0.22, 1.05, bodyMat, darkMat, true);
    scoop.position.set(0, 0.68, 0.95);
    root.add(scoop);
  } else if (id === 'bf109') {
    // Iconic Bf 109 port-side supercharger intake scoop, chin oil cooler & twin MG-131 "Beulen" cowling bulges!
    const scoop = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.16, 0.95, 8), bodyMat);
    scoop.rotation.x = Math.PI / 2;
    scoop.position.set(-0.56, 0.12, -2.05);
    root.add(scoop);
    const chin = createRadiatorScoop(0.40, 0.26, 0.98, yellowMat, darkMat, false);
    chin.position.set(0, -0.46, -2.75);
    root.add(chin);
    for (const s of [-1, 1]) {
      const beule = new THREE.Mesh(new THREE.SphereGeometry(0.24, 10, 8), bodyMat);
      beule.scale.set(0.75, 0.72, 2.35);
      beule.position.set(s * 0.30, 0.52, -1.15);
      root.add(beule);
    }
  } else if (id === 'spitfire') {
    // Spitfire twin underwing radiators
    for (const s of [-1, 1]) {
      const ur = createRadiatorScoop(0.52, 0.24, 1.15, bellyMat, darkMat, false);
      ur.position.set(s * 1.45, -0.38, 0.15);
      sideWing(s).add(ur);
    }
  }

  // Distinct Cowling Rings / Engine Faces / Exhaust Stubs
  if (id === 'zero') {
    // Iconic gloss black Zero cowling!
    const cowl = new THREE.Mesh(new THREE.CylinderGeometry(0.68, 0.76, 1.15, 14), blackGlossMat);
    cowl.rotation.x = Math.PI / 2;
    cowl.scale.set(fuseScaleX * 1.02, fuseScaleY * 1.02, 1);
    cowl.position.set(0, 0, -3.05);
    root.add(cowl);
  } else if (id === 'la5fn') {
    // Dorsal intake and chin oil cooler, with dark forward-facing openings.
    for (const [y, width, height, dorsal] of [[0.78, 0.32, 0.20, true], [-0.73, 0.54, 0.30, false]]) {
      const housing = createRadiatorScoop(width, height, 1.45, dorsal ? bodyMat : bellyMat, darkMat, dorsal);
      housing.position.set(0, y, -2.72);
      root.add(housing);
    }
    for (const x of spec.cannonOffsets) {
      const port = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.065, 0.54, 8), darkMat);
      port.rotation.x = Math.PI / 2;
      port.position.set(x, 0.78, -3.32);
      root.add(port);
    }
  } else if (id === 'la7') {
    // Iconic Soviet bright red radial cowling front!
    const cowl = new THREE.Mesh(new THREE.CylinderGeometry(0.68, 0.78, 0.85, 14), redMat);
    cowl.rotation.x = Math.PI / 2;
    cowl.scale.set(fuseScaleX * 1.02, fuseScaleY * 1.02, 1);
    cowl.position.set(0, 0, -3.15);
    root.add(cowl);
  } else if (id === 'p47' && !scheme) {
    // USAAF red & white nose ring on the Jug
    const rRing = new THREE.Mesh(new THREE.CylinderGeometry(0.86, 0.96, 0.62, 14), redMat);
    rRing.rotation.x = Math.PI / 2;
    rRing.scale.set(fuseScaleX * 1.02, fuseScaleY * 1.02, 1);
    rRing.position.set(0, 0, -3.45);
    root.add(rRing);
    const wRing = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 1.01, 0.34, 14), whiteMat);
    wRing.rotation.x = Math.PI / 2;
    wRing.scale.set(fuseScaleX * 1.02, fuseScaleY * 1.02, 1);
    wRing.position.set(0, 0, -2.96);
    root.add(wRing);
  } else if (id === 'p51' && !scheme) {
    // Iconic "Red Tails" P-51D bright red nose cone!
    const rNose = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.56, 1.05, 14), redMat);
    rNose.rotation.x = Math.PI / 2;
    rNose.scale.set(fuseScaleX * 1.03, fuseScaleY * 1.03, 1);
    rNose.position.set(0, 0, -3.38);
    root.add(rNose);
  } else if (id === 'fw190') {
    // Yellow lower cowling panel on Fw 190
    const yChin = new THREE.Mesh(
      new THREE.CylinderGeometry(0.76, 0.84, 1.15, 12, 1, false, Math.PI * 0.62, Math.PI * 0.76),
      yellowMat
    );
    yChin.rotation.x = Math.PI / 2;
    yChin.scale.set(fuseScaleX * 1.03, fuseScaleY * 1.03, 1);
    yChin.position.set(0, -0.02, -2.85);
    root.add(yChin);
  } else if (id === 'fw190d9') {
    const radiator = new THREE.Mesh(new THREE.RingGeometry(0.27, 0.64, 32), darkMat);
    radiator.rotation.y = Math.PI;
    radiator.scale.set(fuseScaleX, fuseScaleY, 1);
    radiator.position.z = noseZ - 0.01;
    root.add(radiator);
    const lip = new THREE.Mesh(new THREE.TorusGeometry(0.64, 0.035, 6, 32), bodyMat);
    lip.scale.copy(radiator.scale);
    lip.position.z = noseZ;
    root.add(lip);
  } else if (id === 'he162') {
    // Classic JG 1 bright red Salamander nose tip!
    const rTip = new THREE.Mesh(new THREE.ConeGeometry(0.35, 0.78, 12), redMat);
    rTip.rotation.x = -Math.PI / 2;
    rTip.position.set(0, 0, -3.65);
    root.add(rTip);
  }

  const sootMat = getSootStreakMaterial();
  if (spec.radial && !spec.jet && !spec.twinEngine) {
    // Visible 9-cylinder radial engine bank (+ Fw 190 cooling fan blades!)
    const radFace = buildRadialEngineFace(id === 'p47' ? 0.78 : 0.66, id === 'fw190', darkMat);
    radFace.position.set(0, 0, noseZ - 0.02);
    root.add(radFace);
    // Subtle exhaust soot behind radial cowling flaps
    for (const s of [-1, 1]) {
      const soot = new THREE.Mesh(new THREE.PlaneGeometry(1.85, 0.36), sootMat);
      soot.rotation.y = s * Math.PI / 2;
      soot.position.set(s * (fuseScaleX * 0.80), -0.18, -1.25);
      root.add(soot);
    }
  } else if (!spec.jet && !spec.twinEngine) {
    for (const s of [-1, 1]) {
      const exBar = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.10, 1.45), exhaustMat);
      exBar.position.set(s * (fuseScaleX * 0.66), 0.06, -2.25);
      root.add(exBar);
      const soot = new THREE.Mesh(new THREE.PlaneGeometry(2.1, 0.34), sootMat);
      soot.rotation.y = s * Math.PI / 2;
      soot.position.set(s * (fuseScaleX * 0.71), 0.04, -0.85);
      root.add(soot);
    }
  }

  // -------------------------------------------------------------------------
  // 2. PROPELLER(S) / TWIN ENGINE NACELLES / JET PODS
  // -------------------------------------------------------------------------
  const propGroup = new THREE.Group();
  const jetPlumes = [];
  const propBlades = (sabre || id === 'spitfire' || id === 'p51' || id === 'p47' || id === 'ki84' || id === 'n1k1') ? 4 : 3;

  if (spec.twinEngine) {
    const twinProps = [];
    for (const s of [-1, 1]) {
      const nx = s * 2.55;
      const nacPts = spec.twinBoom
        ? [
            new THREE.Vector2(0.36, -3.25), new THREE.Vector2(0.58, -2.35),
            new THREE.Vector2(0.60, -0.35), new THREE.Vector2(0.46,  1.25),
            new THREE.Vector2(0.38,  2.85), new THREE.Vector2(0.28,  4.50),
            new THREE.Vector2(0.18,  5.70)
          ]
        : [
            new THREE.Vector2(0.40, -3.25), new THREE.Vector2(0.60, -2.30),
            new THREE.Vector2(0.58, -0.45), new THREE.Vector2(0.42,  0.90),
            new THREE.Vector2(0.14,  1.65)
          ];
      const nacGeo = new THREE.LatheGeometry(nacPts, 12);
      nacGeo.rotateX(Math.PI / 2);
      const nac = new THREE.Mesh(nacGeo, bodyMat);
      nac.scale.set(0.92, 1.08, mosquito ? 1.18 : 1.0);
      nac.position.set(nx, -0.26, 0);
      sideWing(s).add(nac);
      if (spec.radial) {
        const radius = id === 'beaufighter' ? 0.79 : 0.63;
        const cowl = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, 1.46, 16, 1, true), bodyMat);
        cowl.rotation.x = Math.PI / 2;
        cowl.position.set(nx, -0.26, -2.53);
        const face = buildRadialEngineFace(radius, false, darkMat);
        face.position.set(nx, -0.26, -3.27);
        sideWing(s).add(cowl, face);
      }

      // P-38 chin intercooler scoops under each engine nacelle!
      if (spec.twinBoom) {
        const chinScoop = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.34, 1.15), bodyMat);
        chinScoop.position.set(nx, -0.82, -2.15);
        sideWing(s).add(chinScoop);
        const turbo = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.24, 0.95), darkMat);
        turbo.position.set(nx, 0.28, 1.65);
        sideWing(s).add(turbo);
        const vFin = createVerticalFinAssembly(1.90, 1.40, 0.72, 0.35, bodyMat);
        addFinMarkings(vFin, markings, true);
        vFin.group.position.set(nx, -0.15, 4.55);
        sideWing(s).add(vFin.group);
        controlSurfaces.rudders.push(vFin.rudder);
        const vLow = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.68, 0.98), bodyMat);
        vLow.position.set(nx, -0.46, 5.15);
        sideWing(s).add(vLow);
      }

      if (mosquito) {
        const radiator = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.25, 0.45), darkMat);
        radiator.position.set(s * 1.42, -0.24, -1.53);
        sideWing(s).add(radiator);
      }
      const spinMat = id === 'p38' ? accentMat : (id === 'me410' ? getSpinnerSpiralMaterial() : accentMat);
      const pGrp = buildPropellerAssembly(1.38, 3, darkMat, yellowMat);
      pGrp.position.set(nx, -0.26, mosquito ? -3.91 : -3.32);
      const spinner = new THREE.Mesh(new THREE.ConeGeometry(0.38, 0.95, 14), spinMat);
      spinner.rotation.x = -Math.PI / 2;
      spinner.position.set(0, 0, -0.40);
      pGrp.add(spinner);
      sideWing(s).add(pGrp);
      twinProps.push(pGrp);
    }
    propGroup.userData.twinProps = twinProps;
    propGroup.userData.blurDiscs = twinProps.map(p => p.userData.blurDisc).filter(Boolean);
    root.add(propGroup);
  } else if (!spec.jet) {
    let spinMat = (id === 'p51' || yak || lavochkin) ? redMat
                  : (sabre || id === 'spitfire' || id === 'hurricane') ? skyBandMat
                  : (japanese || id === 'corsair') ? darkMat
                  : (id === 'bf109' || id === 'fw190' || id === 'fw190d9' || id === 'ta152') ? getSpinnerSpiralMaterial()
                  : accentMat;
    if (scheme?.spinner) {
      if (scheme.spinner.startsWith('#')) spinMat = new THREE.MeshStandardMaterial({ color: scheme.spinner });
      else spinMat = paintedPart(spec, 'spinner', spinMat, ctx => {
        const colours = scheme.spinner === 'tip' ? ['#efbf26', '#403832', '#403832'] : ['#164992', '#fff', '#ce2328'];
        colours.forEach((colour, i) => {
          ctx.fillStyle = colour;
          ctx.fillRect(0, i * 43, 128, 43);
        });
      });
    }
    const propBuilt = buildPropellerAssembly(id === 'corsair' || id === 'p47' ? 1.56 : 1.42, propBlades, darkMat, yellowMat);
    propGroup.position.set(0, 0, noseZ - 0.10);
    // Attach spinner inside propGroup so Luftwaffe spiral visibly spins in flight!
    const spinner = new THREE.Mesh(new THREE.ConeGeometry(spec.radial ? 0.36 : 0.42, 0.98, 14), spinMat);
    spinner.rotation.x = -Math.PI / 2;
    spinner.position.set(0, 0, -0.38);
    propGroup.add(spinner);
    propGroup.add(propBuilt);
    propGroup.userData.blurDiscs = propBuilt.userData.blurDisc ? [propBuilt.userData.blurDisc] : [];
    root.add(propGroup);
  } else if (spec.dorsalJet) {
    // He 162 iconic dorsal BMW 003 jet engine pod!
    const podPts = [
      new THREE.Vector2(0.38, -1.05), new THREE.Vector2(0.50, -0.35),
      new THREE.Vector2(0.48,  1.35), new THREE.Vector2(0.34,  2.75)
    ];
    const podGeo = new THREE.LatheGeometry(podPts, 12);
    podGeo.rotateX(Math.PI / 2);
    const pod = new THREE.Mesh(podGeo, bodyMat);
    pod.position.set(0, 1.06, 0.25);
    root.add(pod);
    const intake = new THREE.Mesh(new THREE.CircleGeometry(0.36, 12), darkMat);
    intake.rotation.y = Math.PI;
    intake.position.set(0, 1.06, -0.81);
    root.add(intake);
    jetPlumes.push(createJetExhaust(pod, podPts[podPts.length - 1], 'engine'));
  } else {
    // Twin jet nacelles: Me 262 underslung Jumo 004 vs Gloster Meteor mid-wing Derwent pods
    const isMeteor = id === 'meteor';
    const jPts = flyingWing
      ? [[0.29, -2.94], [0.34, -3.18], [0.365, -3.2], [0.40, -3.16],
          [0.475, -2.8], [0.505, -2.25], [0.51, -1.35], [0.46, -0.56],
          [0.36, 0.29], [0.29, spec.jetOutletZ + 0.05]].map(([r, z]) => new THREE.Vector2(r, z))
      : isMeteor
      ? [
          new THREE.Vector2(0.42, -2.25), new THREE.Vector2(0.56, -1.35),
          new THREE.Vector2(0.54,  0.65), new THREE.Vector2(0.36,  2.15)
        ]
      : [
          new THREE.Vector2(0.38, -2.55), new THREE.Vector2(0.52, -1.65),
          new THREE.Vector2(0.50,  0.40), new THREE.Vector2(0.34,  1.85)
        ];
    const jGeo = new THREE.LatheGeometry(jPts, flyingWing ? 24 : 12);
    jGeo.rotateX(Math.PI / 2);
    if (flyingWing) {
      // Project the same planform paint across the intake and shoulder.
      const { position, uv } = jGeo.attributes;
      for (let i = 0; i < uv.count; i++) {
        uv.setXY(i, (spec.jetSpacing + position.getX(i)) / (spec.wingSpan / 2),
          0.5 - (position.getZ(i) - 0.05) / 7.6);
      }
    }
    const nacX = spec.jetSpacing ?? (isMeteor ? 2.15 : 2.30);
    const nacY = flyingWing ? spec.jetHeight : isMeteor ? -0.34 : -0.74;
    const inZ = jPts[0].y - 0.06;
    const alloy = flyingWing && new THREE.MeshStandardMaterial({
      color: spec.liveryId === 'gothaV3' ? 0x9ca3a0 : 0x737676, roughness: 0.48, metalness: 0.42
    });
    for (const s of [-1, 1]) {
      const nac = new THREE.Mesh(jGeo, flyingWing && spec.liveryId === 'gothaV3' ? alloy : bodyMat);
      if (flyingWing) nac.scale.x = s;
      nac.position.set(s * nacX, nacY, -0.05);
      sideWing(s).add(nac);
      const intake = new THREE.Mesh(new THREE.CircleGeometry(isMeteor ? 0.40 : 0.36, flyingWing ? 24 : 12), darkMat);
      intake.rotation.y = Math.PI;
      intake.position.set(s * nacX, nacY, inZ);
      sideWing(s).add(intake);
      if (flyingWing) {
        sideWing(s).add(hortenShoulder(s, bodyMat, bellyMat));
        const rim = new THREE.Mesh(new THREE.TorusGeometry(0.355, 0.022, 6, 24), alloy);
        rim.position.z = -3.2;
        const starter = new THREE.Mesh(new THREE.ConeGeometry(0.13, 0.43, 20), alloy);
        starter.rotation.x = -Math.PI / 2;
        starter.position.z = -3.14;
        nac.add(rim, starter);
        // The exhaust terminates on top of the wing, ahead of the trailing
        // edge. A heat-resistant metal strip continues aft under each jet.
        const shield = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 1.24), alloy);
        shield.rotation.x = -Math.PI / 2;
        shield.position.set(s * nacX, 0.14, 1.08);
        sideWing(s).add(shield);
        const outlet = new THREE.Mesh(new THREE.TorusGeometry(0.29, 0.022, 6, 24), alloy);
        outlet.position.z = spec.jetOutletZ + 0.05;
        nac.add(outlet);
      }
      jetPlumes.push(createJetExhaust(nac, jPts[jPts.length - 1], s < 0 ? 'engineL' : 'engineR'));
    }
  }

  // -------------------------------------------------------------------------
  // 3. HISTORICAL PLANFORM WINGS (Spitfire Ellipse, Corsair Gull, Me 262 Swept, etc.)
  // -------------------------------------------------------------------------
  const wingSpan = spec.wingSpan ?? (id === 'p38' ? 15.8
                 : id === 'me410' ? 15.6
                 : id === 'ta152' ? 14.6
                 : id === 'me262' ? 12.6
                 : id === 'p47' ? 12.4
                 : id === 'corsair' ? 12.2
                 : id === 'hurricane' ? 12.0
                 : id === 'spitfire' ? 11.6
                 : id === 'p51' ? 11.4
                 : id === 'zero' ? 11.2
                 : id === 'ki84' ? 11.2
                 : id === 'fw190' ? 10.6
                 : id === 'bf109' ? 10.0
                 : id === 'la7' ? 9.8
                 : id === 'yak3' ? 9.4
                 : 8.2); // he162
  const halfSpan = wingSpan * 0.5;
  const wings = new THREE.Group();
  wings.add(wingSides.wingL, wingSides.wingR);
  const wingY = flyingWing ? -0.06 : spec.dorsalJet ? 0.34 : id === 'n1k1' ? 0 : -0.34;
  const wingZ = flyingWing ? 0 : id === 'corsair' ? -0.75 : -0.45;
  const dihedral = spec.dorsalJet || flyingWing ? 0.02 : (id === 'bf109' || id === 'spitfire' ? 0.095 : 0.065);
  const innerWingY = id === 'corsair' ? wingY + 0.14 : wingY;
  const innerAngle = id === 'corsair' ? -0.30 : dihedral;

  const wingBottomMat = (isBareMetal || isGlossyNavy) ? bodyMat : bellyMat;
  const wingPaint = mat => spec.invasionStripes
    ? invasionPaint(mat, 'wing', mosquito ? 3.2 : 1.48, mosquito ? 0.5 : 0.42) : mat;
  const mainTop = wingPaint(bodyMat), mainBottom = wingPaint(wingBottomMat);
  for (const s of [-1, 1]) {
    const panel = sideWing(s);
    if (id === 'corsair') {
      // Unmistakable F4U-1D Inverted Gull Wing!
      const innerLen = 2.25;
      const outerLen = halfSpan - innerLen;
      const anhedral = -innerAngle; // steep -17 deg downward inner wing
      const outerDih = 0.22; // crisp +12.5 deg upward outer wing

      const inSh = new THREE.Shape();
      inSh.moveTo(0, 1.15);
      inSh.lineTo(s * innerLen, 1.05);
      inSh.lineTo(s * innerLen, -1.00);
      inSh.lineTo(0, -1.12);
      inSh.closePath();
      const inWing = createExtrudedWingMesh(inSh, 0.18, bodyMat, wingBottomMat);
      inWing.position.set(0, innerWingY, wingZ);
      inWing.rotation.z = -s * anhedral;
      panel.add(inWing);

      const outSh = new THREE.Shape();
      outSh.moveTo(0, 1.05);
      outSh.lineTo(s * (outerLen - 0.35), 0.58);
      outSh.quadraticCurveTo(s * outerLen, 0.48, s * outerLen, 0.02);
      outSh.quadraticCurveTo(s * outerLen, -0.48, s * (outerLen - 0.35), -0.52);
      outSh.lineTo(0, -1.00);
      outSh.closePath();
      const outWing = createWingWithAileron(outSh, s, outerLen * 0.28, outerLen * 0.84,
        0.15, bodyMat, wingBottomMat, controlSurfaces);
      outWing.position.set(s * innerLen * Math.cos(anhedral), innerWingY - innerLen * Math.sin(anhedral), wingZ);
      outWing.rotation.z = s * outerDih;
      panel.add(outWing);
      panel.skin = outWing;
      panel.scarCenter = [s * outerLen * 0.39, 0, 0.135];

      controlSurfaces.flaps.push(
        createSplitFlap(inWing, inSh, s, 0.78, innerLen - 0.12, 0.18, wingBottomMat)
      );
    } else {
      const sh = new THREE.Shape();
      if (flyingWing) {
        sh.moveTo(0, 3.47);
        // Recess the skin behind the inlet lips. The continuous leading
        // edge sweeps into rounded tips; the rear edge curves into a keel.
        sh.lineTo(s * 0.73, 2.86);
        sh.lineTo(s * 1.52, 2.82);
        sh.lineTo(s * 7.81, -2.02);
        sh.bezierCurveTo(s * 8.19, -2.32, s * halfSpan, -2.88, s * halfSpan, -3.58);
        sh.quadraticCurveTo(s * halfSpan, -3.74, s * 8.2, -3.68);
        sh.lineTo(s * 4.12, -1.98);
        sh.bezierCurveTo(s * 2.36, -1.26, s * 1.22, -1.46, 0, -3.48);
        sh.closePath();
      } else if (id === 'spitfire') {
        // Broad, unmistakable Spitfire Elliptical Wing!
        sh.moveTo(0, 1.24);
        sh.quadraticCurveTo(s * halfSpan * 0.56, 1.14, s * halfSpan, 0.12);
        sh.quadraticCurveTo(s * halfSpan * 0.99, -0.52, s * halfSpan * 0.62, -0.96);
        sh.quadraticCurveTo(s * halfSpan * 0.28, -1.28, 0, -1.22);
        sh.closePath();
      } else if (id === 'me262') {
        // Sharply swept 18.5-deg Me 262 jet wing
        sh.moveTo(0, 1.20);
        sh.lineTo(s * halfSpan, -0.68);
        sh.lineTo(s * halfSpan, -1.58);
        sh.lineTo(0, -1.04);
        sh.closePath();
      } else if (id === 'bf109' || id === 'fw190' || id === 'fw190d9' || id === 'p51' || id === 'a36') {
        // Crisp straight-tapered square-tipped wing (Bf 109 / Fw 190 / P-51 laminar)
        const rL = id === 'p51' ? 1.12 : 1.04;
        const rT = id === 'p51' ? -1.08 : -0.96;
        const tL = id === 'bf109' ? 0.44 : 0.50;
        const tT = id === 'bf109' ? -0.46 : -0.48;
        sh.moveTo(0, rL);
        sh.lineTo(s * halfSpan, tL);
        sh.lineTo(s * halfSpan, tT);
        sh.lineTo(0, rT);
        sh.closePath();
      } else if (id === 'ta152') {
        // Ultra-long, narrow high-aspect-ratio Ta 152 H-1 wings!
        sh.moveTo(0, 1.02);
        sh.lineTo(s * halfSpan, 0.34);
        sh.lineTo(s * halfSpan, -0.36);
        sh.lineTo(0, -0.96);
        sh.closePath();
      } else if (id === 'p47' || id === 'tempest') {
        // Broad semi-elliptical Thunderbolt wings
        sh.moveTo(0, 1.28);
        sh.lineTo(s * (halfSpan - 0.75), 0.78);
        sh.quadraticCurveTo(s * halfSpan, 0.55, s * halfSpan, 0.0);
        sh.quadraticCurveTo(s * halfSpan, -0.55, s * (halfSpan - 0.75), -0.68);
        sh.lineTo(0, -1.20);
        sh.closePath();
      } else {
        // Tapered WWII wing with rounded tips (Hurricane, Zero, Ki-84, Yak-3, La-7, He 162, P-38, Me 410)
        const broad = id === 'hurricane' || id === 'typhoon' || id === 'il2' || spec.twinEngine;
        const rL = broad ? 1.28 : 1.08;
        const rT = broad ? -1.20 : -1.02;
        const tL = id === 'he162' ? 0.46 : 0.56;
        const tT = id === 'he162' ? -0.48 : -0.52;
        sh.moveTo(0, rL);
        sh.lineTo(s * (halfSpan - 0.45), tL);
        sh.quadraticCurveTo(s * halfSpan, tL * 0.80, s * halfSpan, (tL + tT) * 0.5);
        sh.quadraticCurveTo(s * halfSpan, tT * 0.80, s * (halfSpan - 0.45), tT);
        sh.lineTo(0, rT);
        sh.closePath();
      }
      const thickness = flyingWing ? 0.32 : id === 'typhoon' ? 0.19 : id === 'hurricane' ? 0.18 : 0.15;
      const twinPod = spec.twinEngine || id === 'me262' || id === 'meteor';
      const half = createWingWithAileron(sh, s, halfSpan * (twinPod ? 0.54 : 0.50),
        halfSpan * 0.88, thickness, mainTop, mainBottom, controlSurfaces);
      half.position.set(0, wingY, wingZ);
      half.rotation.z = s * dihedral;
      panel.add(half);
      panel.skin = half;
      panel.scarCenter = [s * halfSpan * 0.43, flyingWing ? 0.35 : id === 'me262' ? 0.49 : 0, thickness * 0.42 + 0.012];

      // Split flaps move below the intact upper skin.
      const f0 = flyingWing ? 2.12 : twinPod ? 0.88 : 0.82;
      const f1 = twinPod ? Math.min(1.92, halfSpan * 0.42) : halfSpan * 0.46;
      if (f1 > f0 + 0.35) {
        controlSurfaces.flaps.push(
          createSplitFlap(half, sh, s, f0, f1, thickness, mainBottom)
        );
      }
      if (flyingWing) fitHortenWing(half, sh, s, halfSpan, thickness, mainTop, mainBottom, controlSurfaces);
      if (scheme?.wing) paintWingBands(spec, half, halfSpan, mainTop, mainBottom);

      // Iconic He 162 downward-drooped wingtips!
      if (id === 'he162') {
        const droop = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.12, 0.88), bodyMat);
        droop.position.set(s * (halfSpan + 0.12), wingY - 0.16, wingZ);
        droop.rotation.z = -s * 0.72;
        panel.add(droop);
      }
    }

    // Streamlined wing-root fairing fillet blending wing into fuselage
    if (!spec.dorsalJet) {
      const fillet = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.34, 2.25, 8), bodyMat);
      fillet.rotation.x = Math.PI / 2;
      fillet.scale.set(1.25, 0.65, 1.0);
      fillet.position.set(s * (fuseScaleX * 0.72), wingY + 0.10, wingZ + 0.25);
      panel.add(fillet);
    }

    // Yellow IFF wing leading-edge strips (painted flush along the exact wing leading edge)
    if ((id === 'spitfire' || id === 'hurricane' || japanese) && panel.skin) {
      const stripSh = new THREE.Shape();
      const bandW = 0.15;
      const tStart = 0.30, tEnd = 0.78;
      if (id === 'spitfire') {
        const p0x = 0, p0y = 1.24;
        const p1x = s * halfSpan * 0.56, p1y = 1.14;
        const p2x = s * halfSpan, p2y = 0.12;
        const bz = (t) => {
          const u = 1 - t;
          return [
            u * u * p0x + 2 * u * t * p1x + t * t * p2x,
            u * u * p0y + 2 * u * t * p1y + t * t * p2y
          ];
        };
        const segs = 8;
        const pts = [];
        for (let i = 0; i <= segs; i++) pts.push(bz(tStart + (tEnd - tStart) * (i / segs)));
        stripSh.moveTo(pts[0][0], pts[0][1] + 0.035);
        for (let i = 1; i <= segs; i++) stripSh.lineTo(pts[i][0], pts[i][1] + 0.035);
        for (let i = segs; i >= 0; i--) stripSh.lineTo(pts[i][0], pts[i][1] - bandW);
        stripSh.closePath();
      } else {
        const rL = id === 'hurricane' ? 1.28 : 1.08;
        const tL = 0.56;
        const spanEnd = halfSpan - 0.45;
        const x0 = s * halfSpan * tStart;
        const x1 = s * Math.min(spanEnd, halfSpan * tEnd);
        const yAt = (ax) => rL + (tL - rL) * (ax / spanEnd);
        const y0 = yAt(Math.abs(x0));
        const y1 = yAt(Math.abs(x1));
        stripSh.moveTo(x0, y0 + 0.035);
        stripSh.lineTo(x1, y1 + 0.035);
        stripSh.lineTo(x1, y1 - bandW);
        stripSh.lineTo(x0, y0 - bandW);
        stripSh.closePath();
      }
      const wingTh = id === 'hurricane' ? 0.18 : 0.15;
      const stripTh = wingTh * 1.06;
      const stripGeo = new THREE.ExtrudeGeometry(stripSh, { depth: stripTh, bevelEnabled: false });
      stripGeo.translate(0, 0, -stripTh * 0.5);
      stripGeo.rotateX(-Math.PI / 2);
      stripGeo.translate(0, wingTh * 0.02, 0);
      taperWingGeo(stripGeo, halfSpan);
      panel.skin.add(new THREE.Mesh(stripGeo, yellowMat));
    }

    // National insignia on upper AND lower wing surfaces!
    const wingThick = id === 'typhoon' ? 0.19 : id === 'hurricane' ? 0.18 : 0.15;
    const markX = s * halfSpan * (flyingWing ? 0.73 : spec.invasionStripes ? 0.74 : 0.64) - panel.skin.position.x;
    addWingInsignia(panel.skin, markX, id === 'me262' ? s * 0.26 : 0, insigniaMat);

    // Subtle gun-port muzzle blast stain on upper wing for wing-armed fighters
    if (!spec.twinEngine && !spec.jet && !yak && !lavochkin && id !== 'bf109') {
      const gunX = spec.cannonMuzzle ? Math.abs(spec.cannonOffsets[0]) : 2.15;
      const sootTaper = 1 - 0.55 * Math.min(1, gunX / halfSpan);
      const gunSoot = new THREE.Mesh(new THREE.PlaneGeometry(0.95, 0.26), sootMat);
      gunSoot.rotation.x = -Math.PI / 2;
      gunSoot.rotation.z = Math.PI / 2;
      gunSoot.position.set(s * gunX, wingY + wingThick * 0.54 * sootTaper + 0.014 + gunX * Math.sin(dihedral), wingZ - 0.35);
      panel.add(gunSoot);
    }
  }
  root.add(wings);

  // Visible protruding gun barrels
  if (spec.groundAttack) {
    for (const x of spec.cannonOffsets || []) {
      const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 1.15, 8), darkMat);
      barrel.rotation.x = Math.PI / 2;
      if (spec.twinEngine) barrel.position.set(x, -0.36, noseZ + 0.52);
      else barrel.position.set(x, wingY + Math.abs(x) * dihedral, wingZ - 1.35);
      (spec.twinEngine ? root : sideWing(x)).add(barrel);
    }
    if (id === 'beaufighter') {
      const blister = new THREE.Mesh(new THREE.SphereGeometry(0.44, 12, 8), glassMat);
      blister.position.set(0, 0.65, 1.6);
      const observer = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 8), darkMat);
      observer.position.set(0, 0.81, 1.6);
      root.add(blister, observer);
    }
  } else if (mosquito) {
    for (const [offsets, y, z] of [[spec.mgOffsets, 0.08, -4.83], [spec.cannonOffsets, -0.38, -4.06]]) {
      for (const x of offsets) {
        const gun = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.045, 0.82, 8), darkMat);
        gun.rotation.x = Math.PI / 2;
        gun.position.set(x, y, z);
        root.add(gun);
      }
    }
  } else if (id === 'hurricane' || id === 'n1k1' || id === 'typhoon') {
    // 4× prominent 20mm Hispano wing cannons!
    for (const gx of [-2.85, -2.15, 2.15, 2.85]) {
      const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.05, 1.25, 6), darkMat);
      barrel.rotation.x = Math.PI / 2;
      barrel.position.set(gx, wingY + 0.10, wingZ - 1.35);
      sideWing(gx).add(barrel);
    }
  } else if (id === 'spitfire' || id === 'fw190' || japanese) {
    for (const s of [-1, 1]) {
      const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.045, 1.10, 6), darkMat);
      barrel.rotation.x = Math.PI / 2;
      barrel.position.set(s * 2.15, wingY + 0.09, wingZ - 1.25);
      sideWing(s).add(barrel);
    }
  } else if (id === 'me410') {
    // Ventral under-nose gun pack (Waffenbehälter) + 2× MG 151/20 & 2× long-barrel MK 103
    const tray = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.24, 1.85), bellyMat);
    tray.position.set(0, -0.44, -2.75);
    root.add(tray);
    for (const gx of [-0.20, 0.20]) {
      const mg151 = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.034, 0.55, 6), darkMat);
      mg151.rotation.x = Math.PI / 2;
      mg151.position.set(gx, -0.04, -4.12);
      root.add(mg151);
    }
    for (const gx of [-0.15, 0.15]) {
      const mk103 = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.044, 1.15, 6), darkMat);
      mk103.rotation.x = Math.PI / 2;
      mk103.position.set(gx, -0.42, -4.15);
      root.add(mk103);
    }
  } else if (id === 'p38' || id === 'me262') {
    for (const gx of [-0.15, 0.15]) {
      const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.042, 0.90, 6), darkMat);
      barrel.rotation.x = Math.PI / 2;
      barrel.position.set(gx, -0.05, -4.45);
      root.add(barrel);
    }
  }

  // -------------------------------------------------------------------------
  // 4. AIRCRAFT-SPECIFIC TAILPLANE & VERTICAL FIN(S)
  // -------------------------------------------------------------------------
  if (id === 'p38') {
    const hStab = new THREE.Mesh(new THREE.BoxGeometry(5.18, 0.12, 0.58), bodyMat);
    hStab.position.set(0, 0.18, 4.95);
    root.add(hStab);
    const elevPivot = new THREE.Group();
    elevPivot.position.set(0, 0.18, 5.26);
    const elevMesh = new THREE.Mesh(new THREE.BoxGeometry(4.94, 0.095, 0.42), bodyMat);
    elevMesh.position.set(0, 0, 0.22);
    elevPivot.add(elevMesh);
    root.add(elevPivot);
    controlSurfaces.elevators.push(elevPivot);
  } else if (!flyingWing) {
    const hHalf = spec.twinEngine ? 2.30 : (id === 'ta152' ? 2.05 : 1.78);
    const tPosZ = tailZ - 0.55;
    const hTopMat = tailPaint || bodyMat;
    const hBotMat = tailPaint || wingBottomMat;
    for (const s of [-1, 1]) {
      const hSh = new THREE.Shape();
      hSh.moveTo(0, 0.56);
      hSh.lineTo(s * (hHalf - 0.25), 0.22);
      hSh.quadraticCurveTo(s * hHalf, 0.15, s * hHalf, -0.04);
      hSh.lineTo(s * (hHalf - 0.06), -0.06);
      hSh.lineTo(0, -0.06);
      hSh.closePath();
      const hMesh = createExtrudedWingMesh(hSh, 0.10, hTopMat, hBotMat);
      hMesh.position.set(0, id === 'meteor' ? 1.06 : (id === 'me262' ? 0.34 : 0.16), tPosZ + 0.30);
      if (id === 'he162') hMesh.rotation.z = s * 0.26;

      // Hinged elevator along trailing edge of horizontal stabilizer
      const elevPivot = new THREE.Group();
      elevPivot.position.set(0, 0, 0.08);
      const eSh = new THREE.Shape();
      eSh.moveTo(s * 0.16, -0.015);
      eSh.lineTo(s * (hHalf - 0.06), -0.015);
      eSh.quadraticCurveTo(s * hHalf, -0.03, s * hHalf, -0.10);
      eSh.quadraticCurveTo(s * hHalf, -0.28, s * (hHalf - 0.25), -0.30);
      eSh.lineTo(s * 0.16, -0.42);
      eSh.closePath();
      elevPivot.add(createExtrudedWingMesh(eSh, 0.085, hTopMat, hBotMat));
      hMesh.add(elevPivot);
      if (scheme?.wing === 'jv44') paintWingBands(spec, hMesh, hHalf, hTopMat, hBotMat, true);
      controlSurfaces.elevators.push(elevPivot);
      root.add(hMesh);
    }

    let finTopY = 1.76;
    if (id === 'he162') {
      // He 162 twin canted endplate tail fins!
      for (const s of [-1, 1]) {
        const fin = createVerticalFinAssembly(1.18, 0.88, 0.45, 0.26, bodyMat);
        addFinMarkings(fin, markings, true);
        fin.group.position.set(s * 1.68, 0.30, tPosZ - 0.05);
        root.add(fin.group);
        controlSurfaces.rudders.push(fin.rudder);
      }
    } else {
      const finH = (mosquito || id === 'ta152' || id === 'me410' || id === 'ki45' || id === 'p47' || id === 'me262' || id === 'meteor') ? 2.18
                 : (id === 'hurricane' || id === 'ki84') ? 1.88
                 : 1.66;
      finTopY = 0.10 + finH * 0.92;
      const finMat = tailPaint ? tailPaint
                   : id === 'bf109' ? yellowMat
                   : id === 'ki84' ? redMat
                   : bodyMat;
      const vFin = createVerticalFinAssembly(finH, 1.38, 0.64, 0.45, finMat);
      if (scheme?.fin && !unitTail) paintFin(spec, vFin, finH, bodyMat);
      addFinMarkings(vFin, markings, false);
      vFin.group.position.set(0, 0.10, tPosZ - 0.32);
      root.add(vFin.group);
      controlSurfaces.rudders.push(vFin.rudder);

      // Sleek dorsal fin fillet strake ahead of vertical stabilizer (P-51D, P-47D, Spitfire, Bf 109, Fw 190, Ta 152, Me 410)
      if (id === 'p51' || id === 'p47' || id === 'spitfire' || id === 'bf109' || id === 'fw190' || id === 'fw190d9' || id === 'ta152' || id === 'me410') {
        const dFin = createVerticalFinMesh(0.46, 1.15, 0.15, 0.95, finMat);
        dFin.position.set(0, 0.16, tPosZ - 1.35);
        root.add(dFin);
      }
    }

    // Taut steel radio antenna wire from dorsal mast to vertical tail fin tip
    if (!spec.dorsalJet) {
      const mastZ = id === 'corsair' ? 2.15 : 1.75;
      const wireStart = new THREE.Vector3(0, 1.32, mastZ);
      const wireEnd = new THREE.Vector3(0, finTopY, tPosZ + 0.18);
      const wireLen = wireStart.distanceTo(wireEnd);
      const wire = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.009, wireLen, 4), darkMat);
      wire.position.copy(wireStart).add(wireEnd).multiplyScalar(0.5);
      wire.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), wireEnd.clone().sub(wireStart).normalize());
      root.add(wire);
    }

  }

  // -------------------------------------------------------------------------
  // 5. HISTORICALLY AUTHENTIC FUSELAGE INSIGNIA, TACTICAL CODES & BANDS
  // -------------------------------------------------------------------------
  const codeMat = getTacticalCodeMaterial(id, markings.code, scheme);
  if (flyingWing) {
    const code = new THREE.Mesh(new THREE.PlaneGeometry(1.05, 0.52), codeMat);
    code.rotation.x = -Math.PI / 2;
    code.rotation.z = Math.PI;
    code.position.set(3.38, 0.16, -0.32);
    sideWing(1).add(code);
  } else if (id !== 'p38') {
    for (const s of [-1, 1]) {
      const fMark = new THREE.Mesh(new THREE.PlaneGeometry(0.92, 0.92), insigniaMat);
      fMark.rotation.y = s * Math.PI / 2;
      fMark.position.set(s * (fuseScaleX * 0.60), 0.06, 2.15);
      root.add(fMark);

      // Historical squadron / tactical code ahead of or aft of insignia
      const codePlane = new THREE.Mesh(new THREE.PlaneGeometry(1.05, 0.52), codeMat);
      codePlane.rotation.y = s * Math.PI / 2;
      codePlane.position.set(s * (fuseScaleX * 0.68), 0.08, 1.05);
      root.add(codePlane);
    }
  } else {
    for (const s of [-1, 1]) {
      const codePlane = new THREE.Mesh(new THREE.PlaneGeometry(0.90, 0.45), codeMat);
      codePlane.rotation.y = s * Math.PI / 2;
      codePlane.position.set(s * 0.72, 0.02, -1.65);
      root.add(codePlane);
    }
  }

  if (!scheme && (id === 'spitfire' || id === 'hurricane')) {
    // Classic RAF Sky Type S rear fuselage band!
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.41, 0.35, 0.62, 12), skyBandMat);
    band.rotation.x = Math.PI / 2;
    band.scale.set(fuseScaleX * 1.03, fuseScaleY * 1.03, 1);
    band.position.set(0, 0.02, 3.45);
    root.add(band);
  } else if (!scheme && id === 'p47') {
    // Authentic D-Day black & white invasion stripes on the Thunderbolt!
    for (let s = 0; s < 3; s++) {
      const rStripe = 0.60 - s * 0.04;
      const band = new THREE.Mesh(
        new THREE.CylinderGeometry(rStripe, rStripe - 0.03, 0.30, 12),
        s % 2 === 0 ? whiteMat : darkMat
      );
      band.rotation.x = Math.PI / 2;
      band.scale.set(fuseScaleX * 1.03, fuseScaleY * 1.03, 1);
      band.position.set(0, 0.0, 2.75 + s * 0.32);
      root.add(band);
    }
  } else if (!scheme && (id === 'fw190' || id === 'ta152')) {
    // Authentic Luftwaffe Reichsverteidigung (Defense of the Reich) rear tail bands!
    const rB = id === 'ta152' ? 0.42 : 0.40;
    const zB = id === 'ta152' ? 3.85 : 3.25;
    const b1 = new THREE.Mesh(new THREE.CylinderGeometry(rB, rB - 0.02, 0.34, 12), redMat);
    b1.rotation.x = Math.PI / 2; b1.scale.set(fuseScaleX * 1.03, fuseScaleY * 1.03, 1);
    b1.position.set(0, 0.02, zB); root.add(b1);
    const b2 = new THREE.Mesh(new THREE.CylinderGeometry(rB - 0.02, rB - 0.05, 0.32, 12), id === 'ta152' ? yellowMat : whiteMat);
    b2.rotation.x = Math.PI / 2; b2.scale.set(fuseScaleX * 1.03, fuseScaleY * 1.03, 1);
    b2.position.set(0, 0.02, zB + 0.34); root.add(b2);
  } else if (!scheme && id === 'la7') {
    // Soviet white fuselage tail band
    const wBand = new THREE.Mesh(new THREE.CylinderGeometry(0.41, 0.36, 0.45, 12), whiteMat);
    wBand.rotation.x = Math.PI / 2; wBand.scale.set(fuseScaleX * 1.03, fuseScaleY * 1.03, 1);
    wBand.position.set(0, 0.02, 3.25); root.add(wBand);
  } else if (id === 'p38') {
    // Blue/white squadron nose tip on P-38L
    const bBand = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.38, 0.65, 12), accentMat);
    bBand.rotation.x = Math.PI / 2; bBand.position.set(0, 0, -3.55); root.add(bBand);
  }

  // Dorsal radio antenna mast
  if (!spec.dorsalJet && !flyingWing) {
    const mast = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.78, 0.09), darkMat);
    mast.position.set(0, 0.96, id === 'p38' ? 1.45 : (id === 'corsair' ? 2.15 : 1.75));
    mast.rotation.x = -0.18;
    root.add(mast);
  }

  // -------------------------------------------------------------------------
  // 6. AIRCRAFT-SPECIFIC CANOPY (Bubble vs Framed Greenhouse) + PILOT
  // -------------------------------------------------------------------------
  const canopy = new THREE.Group();
  const isMe410 = (id === 'me410');
  const tandem = id === 'il2' || id === 'ki51' || id === 'ki45';
  const isGreenhouse = (spec.groundAttack || mosquito || id === 'me410' || id === 'ki45' || id === 'zero' || id === 'hurricane' || id === 'bf109' || id === 'ki61');
  const canopyZ = mosquito ? -1.84 : sabre ? 0.58 : isMe410 ? -1.19
                : id === 'beaufighter' ? -2.5 : id === 'hs129' ? -2.2 : id === 'ki45' ? -0.35 : tandem ? 0.55
                : id === 'yak9t' ? 0.55
                : id === 'corsair' ? 0.95  // Corsair cockpit sits way aft!
                : id === 'mig3' ? 0.85     // MiG-3 cockpit sits far aft behind long AM-35A nose!
                : id === 'meteor' ? -0.75
                : flyingWing ? -1.84
                : id === 'p39' ? -0.35
                : id === 'p38' ? -0.55
                : id === 'he162' ? -1.45   // He 162 cockpit sits far forward ahead of dorsal jet!
                : id === 'fw190' || id === 'fw190d9' || id === 'ta152' ? 0.55
                : 0.15;
  const canopyLen = tandem ? 1.45 : (id === 'zero' ? 1.25 : 1.02);
  const canopyW = mosquito ? 0.65 : spec.twinEngine ? 0.48 : (id === 'bf109' ? 0.36 : 0.44);
  const canopyH = id === 'p47' || id === 'p51' ? 0.52 : 0.44;
  const sillY = isMe410 || id === 'p47' ? 0.88 : (spec.groundAttack || id === 'hurricane' || mosquito || sabre ? 0.72 : 0.58);
  // Use the pilot's station, not the midpoint of the Me 410's two-seat greenhouse.
  const eyeZ = flyingWing ? canopyZ + 0.29 : canopyZ - (isMe410 ? 0.45 : 0.02);
  const radius = sampleFuseRadius(fusePts, eyeZ);
  // Keep the sight line above the cowling, even on the deep P-47 and Hellcat.
  // Raise the exterior pilot and glazing with the seat rather than looking through the roof.
  let noseTop = radius * fuseScaleY;
  for (const point of fusePts) {
    if (point.y < eyeZ) noseTop = Math.max(noseTop, point.x * fuseScaleY);
  }
  const eyeY = Math.max(sillY + 0.32, noseTop + 0.10);
  const canopyY = eyeY - 0.32;
  // The tub flares from the glazing toward the wider fuselage at the sill.
  // The Ho 229's broad centre section includes both engine fairings. The
  // pilot sits in a much narrower tubular cradle between the intakes.
  const halfWidth = flyingWing ? 0.46 : THREE.MathUtils.lerp(canopyW, radius * fuseScaleX, 0.4);
  const cockpitFit = { eyeY, eyeZ, halfWidth };

  if (flyingWing) hortenCanopy(canopy, canopyY, darkMat, glassMat, bodyMat);
  else if (isMe410) hornisseCanopy(canopy, darkMat, glassMat);
  else {
    const glassDome = new THREE.Mesh(
      new THREE.SphereGeometry(1, isGreenhouse ? 10 : 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.54),
      glassMat
    );
    glassDome.scale.set(canopyW, canopyH, canopyLen);
    glassDome.position.set(0, canopyY, canopyZ);
    canopy.add(glassDome);

    const sill = new THREE.Mesh(new THREE.TorusGeometry(1, 0.05, 6, 16), darkMat);
    sill.rotation.x = Math.PI / 2;
    sill.scale.set(canopyW * 1.02, canopyLen * 0.96, 1.0);
    sill.position.set(0, canopyY + 0.02, canopyZ);
    canopy.add(sill);

    const hoopZs = isGreenhouse ? [-0.45, -0.05, 0.38] : [-0.36, 0.16];
    for (const hz of hoopZs) {
      const hoop = new THREE.Mesh(new THREE.TorusGeometry(canopyW * 0.96, 0.028, 6, 12, Math.PI), darkMat);
      hoop.position.set(0, canopyY + 0.01, canopyZ + hz);
      canopy.add(hoop);
    }
  }

  // Pilot silhouette & armored headrest
  const pilotHead = new THREE.Mesh(new THREE.SphereGeometry(0.17, 10, 8), darkMat);
  pilotHead.position.set(0, eyeY - 0.06, eyeZ);
  canopy.add(pilotHead);
  const pilotBody = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.28, 0.24), darkMat);
  pilotBody.position.set(0, canopyY + 0.06, eyeZ);
  canopy.add(pilotBody);
  const headrest = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.34, 0.09), darkMat);
  headrest.position.set(0, canopyY + 0.20, flyingWing ? eyeZ + 0.23 : canopyZ + (isMe410 ? -0.18 : 0.24));
  canopy.add(headrest);

  // Rear gunner silhouette in Me 410 greenhouse canopy!
  if (isMe410 || tandem) {
    const gunnerHead = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 8), darkMat);
    gunnerHead.position.set(0, canopyY + 0.22, canopyZ + 0.55);
    canopy.add(gunnerHead);
  }

  if (mosquito) {
    pilotHead.position.x = pilotBody.position.x = headrest.position.x = -0.22;
    const navigator = pilotHead.clone();
    navigator.position.set(0.22, canopyY + 0.21, canopyZ + 0.23);
    canopy.add(navigator);
  }
  root.add(canopy);

  // Mounts point along local +Z, opposite the pilot's guns.
  const rearMounts = (spec.rearGun?.mounts || []).map(([x, y, z]) => {
    const pivot = new THREE.Group();
    pivot.position.set(x, y, z);
    const housing = new THREE.Mesh(new THREE.SphereGeometry(x ? 0.25 : 0.11, 10, 8), x ? bodyMat : darkMat);
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.033, 0.053, 1.12, 8), darkMat);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.z = 0.56;
    pivot.add(housing, barrel);
    root.add(pivot);
    return pivot;
  });

  // -------------------------------------------------------------------------
  // 7. RETRACTABLE 3D LANDING GEAR (G)
  // -------------------------------------------------------------------------
  const gearGroup = new THREE.Group();
  const isTricycle = (flyingWing || id === 'p38' || id === 'me262' || id === 'he162' || id === 'meteor' || id === 'p39');
  const strutMat = new THREE.MeshStandardMaterial({ color: 0x8e969e, roughness: 0.4, metalness: 0.72 });
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x181a1c, roughness: 0.9, metalness: 0.08 });
  const fuselageMount = id === 'he162';
  const mainX = fuselageMount ? 0.34 : spec.twinEngine ? 2.45 : 1.75;
  const mainZ = isTricycle ? 0.35 : -1.05;
  // Embed the pivot in the local wing section, not at a universal height.
  // The He 162 mounts below its high wing, on the sides of the belly.
  const hingeY = fuselageMount ? -0.30 : spec.twinEngine ? -0.35
    : innerWingY + mainX * Math.tan(innerAngle);
  const mainDepth = 1.85, mainRadius = 0.42;
  const splay = fuselageMount ? Math.atan2(0.78, hingeY + mainDepth) : 0;
  const axleDistance = (hingeY + mainDepth) / Math.cos(splay);
  const legs = [];
  for (const s of [-1, 1]) {
    const leg = sideWing(s).leg = new THREE.Group();
    leg.position.set(s * mainX, hingeY, mainZ);
    leg.userData.side = s;
    leg.userData.fuselageMount = fuselageMount;
    leg.userData.splay = s * splay;
    leg.rotation.z = leg.userData.splay;
    gearGroup.add(leg);
    legs.push(leg);
    const strut = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.055, axleDistance + 0.06, 8), strutMat);
    strut.position.y = -axleDistance / 2;
    leg.add(strut);
    const doorLength = axleDistance - 0.35;
    const door = new THREE.Mesh(new THREE.BoxGeometry(0.08, doorLength, 0.45), bellyMat);
    door.position.set(s * 0.09, -doorLength / 2, 0);
    leg.add(door);
    const tire = new THREE.Mesh(new THREE.CylinderGeometry(mainRadius, mainRadius, 0.22, 24), tireMat);
    tire.rotation.z = Math.PI / 2 - leg.userData.splay;
    tire.position.set(-s * 0.10 * Math.cos(splay), -axleDistance + 0.10 * Math.sin(splay), 0);
    leg.add(tire);
  }
  let noseLeg = null, restPitch = 0;
  if (isTricycle) {
    const noseRadius = flyingWing ? 0.50 : 0.32;
    const noseDepth = mainDepth + mainRadius - noseRadius;
    noseLeg = new THREE.Group();
    noseLeg.position.set(0, -0.35, -2.85);
    gearGroup.add(noseLeg);
    const length = noseDepth + noseLeg.position.y;
    const strutLength = flyingWing ? length - 0.55 : length;
    const noseStrut = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.048, strutLength, 8), strutMat);
    noseStrut.position.y = -strutLength / 2;
    noseLeg.add(noseStrut);
    if (flyingWing) {
      const fork = new THREE.Mesh(new THREE.BoxGeometry(0.40, 0.09, 0.11), strutMat);
      fork.position.y = -strutLength;
      noseLeg.add(fork);
      for (const side of [-1, 1]) {
        const arm = new THREE.Mesh(new THREE.BoxGeometry(0.065, 0.59, 0.1), strutMat);
        arm.position.set(side * 0.18, -length + 0.275, 0);
        noseLeg.add(arm);
      }
      const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.235, 0.235, 0.33, 20), strutMat);
      hub.rotation.z = Math.PI / 2;
      hub.position.y = -length;
      noseLeg.add(hub);
    }
    const noseTire = new THREE.Mesh(new THREE.CylinderGeometry(noseRadius, noseRadius,
      flyingWing ? 0.28 : 0.18, flyingWing ? 28 : 12), tireMat);
    noseTire.rotation.z = Math.PI / 2;
    noseTire.position.y = -length;
    noseLeg.add(noseTire);
  } else {
    const tailDepth = 0.65, tailRadius = 0.16;
    const tailLeg = new THREE.Group();
    tailLeg.position.z = tailZ - 0.35;
    gearGroup.add(tailLeg);
    const strut = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.035, tailDepth, 8), strutMat);
    strut.position.y = -tailDepth / 2;
    const wheel = new THREE.Mesh(new THREE.CylinderGeometry(tailRadius, tailRadius, 0.08, 16), tireMat);
    wheel.rotation.z = Math.PI / 2;
    wheel.position.y = -tailDepth;
    tailLeg.add(strut, wheel);
    gearGroup.userData.tailLeg = tailLeg;
    // At rest the two axle heights above the runway differ by their radii.
    const dz = tailLeg.position.z - mainZ, dy = mainDepth - tailDepth;
    restPitch = Math.atan2(dy, dz) + Math.asin((mainRadius - tailRadius) / Math.hypot(dy, dz));
  }
  gearGroup.userData.restPitch = restPitch;
  gearGroup.userData.rideHeight = pitch =>
    mainDepth * Math.cos(pitch) + mainZ * Math.sin(pitch) + mainRadius;
  gearGroup.userData.legs = legs;
  gearGroup.userData.noseLeg = noseLeg;
  gearGroup.visible = !!spec.fixedGear;
  root.add(gearGroup);

  const gunMuzzles = [];
  const addForwardMuzzles = (offsets, isCannon) => {
    for (const x of offsets) {
      let y, z;
      const muzzle = isCannon ? spec.cannonMuzzle : spec.mgMuzzle;
      if (muzzle) {
        ({ y, z } = muzzle);
        const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.72, 8), darkMat);
        barrel.rotation.x = Math.PI / 2;
        barrel.position.set(x, y, z + 0.36);
        (isCannon ? sideWing(x) : root).add(barrel);
      } else if (Math.abs(x) < 0.85) {
        if (mosquito) {
          y = isCannon ? -0.38 : 0.08;
          z = isCannon ? -4.52 : -5.28;
        } else if (id === 'me410') {
          y = isCannon ? -0.42 : -0.04;
          z = isCannon ? -4.76 : -4.44;
        } else if (id === 'p38' || id === 'me262') {
          y = -0.05;
          z = -4.94;
        } else if (spec.groundAttack && spec.twinEngine) {
          y = -0.36;
          z = noseZ - 0.08;
        } else if (x === 0) {
          y = 0.0;
          z = noseZ - 0.56;
        } else {
          y = isCannon ? -0.10 : 0.34;
          z = noseZ + 0.08;
        }
      } else {
        const wingLift = id === 'corsair' ? 0.06 : Math.abs(x) * Math.sin(dihedral);
        y = wingY + wingLift + 0.06;
        z = wingZ - (isCannon ? 1.92 : 1.15);
      }
      gunMuzzles.push({ x, y, z, isCannon, isRear: false });
    }
  };
  if (spec.mgAmmo > 0) addForwardMuzzles(getAircraftGunOffsets(spec, false), false);
  if (spec.cannonAmmo > 0) addForwardMuzzles(getAircraftGunOffsets(spec, true), true);
  for (const [rx, ry, rz] of (spec.rearGun?.mounts || [])) {
    gunMuzzles.push({ x: rx, y: ry + 0.12, z: rz + 1.15, isCannon: false, isRear: true });
  }

  // -------------------------------------------------------------------------
  // 8. CUSTOM HISTORICAL MARKINGS: NOSE ART, EMBLEMS, THEATER BANDS & KILLS
  // -------------------------------------------------------------------------
  const actualNoseZ = fusePts[0].y;
  const actualTailZ = fusePts[fusePts.length - 1].y;
  const addFuseBand = (zStart, zEnd, mat, radiusBoost = 1.032) => {
    const rFwd = Math.max(0.12, sampleFuseRadius(fusePts, zStart));
    const rAft = Math.max(0.12, sampleFuseRadius(fusePts, zEnd));
    const len = Math.abs(zEnd - zStart);
    if (len < 0.05) return;
    const band = new THREE.Mesh(
      new THREE.CylinderGeometry(rAft, rFwd, len, 16, 1, true),
      mat
    );
    band.rotation.x = Math.PI / 2;
    band.scale.set(fuseScaleX * radiusBoost, fuseScaleY * radiusBoost, 1);
    band.position.set(0, 0.01, (zStart + zEnd) * 0.5);
    root.add(band);
  };

  if (markings.noseArt === 'sharkmouth') {
    const sharkZ = actualNoseZ + (id === 'p38' ? 1.15 : 1.08);
    const rMid = sampleFuseRadius(fusePts, sharkZ) * fuseScaleX;
    const dr = (sampleFuseRadius(fusePts, sharkZ + 0.45) - sampleFuseRadius(fusePts, sharkZ - 0.45)) * fuseScaleX;
    const slope = Math.atan2(dr, 0.90);
    for (const s of [-1, 1]) {
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1.42, 0.64), getSharkmouthMaterial(s));
      mesh.rotation.y = s * (Math.PI / 2 + slope);
      mesh.position.set(s * (rMid + 0.035), -0.06, sharkZ);
      root.add(mesh);
    }
  } else if (markings.noseArt === 'checkered_bw' || markings.noseArt === 'checkered_ry') {
    const checkMat = getCheckeredBandMaterial(markings.noseArt);
    addFuseBand(actualNoseZ + 0.28, actualNoseZ + 1.12, checkMat, 1.036);
  } else if (markings.noseArt === 'yellow_theater') {
    addFuseBand(actualNoseZ + 0.24, actualNoseZ + 1.08, yellowMat, 1.034);
    if (id !== 'p38') addFuseBand(actualTailZ - 2.05, actualTailZ - 1.48, yellowMat, 1.036);
  } else if (markings.noseArt === 'reich_band') {
    if (id !== 'p38') {
      addFuseBand(actualTailZ - 2.22, actualTailZ - 1.88, redMat, 1.038);
      addFuseBand(actualTailZ - 1.88, actualTailZ - 1.54, whiteMat, 1.038);
      addFuseBand(actualTailZ - 1.54, actualTailZ - 1.24, redMat, 1.038);
    } else {
      addFuseBand(actualNoseZ + 0.35, actualNoseZ + 0.85, redMat, 1.038);
      addFuseBand(actualNoseZ + 0.85, actualNoseZ + 1.20, whiteMat, 1.038);
    }
  } else if (markings.noseArt === 'pacific_stripes') {
    addFuseBand(actualNoseZ + 0.32, actualNoseZ + 0.64, whiteMat, 1.035);
    if (id !== 'p38') {
      addFuseBand(actualTailZ - 2.35, actualTailZ - 2.02, whiteMat, 1.038);
      addFuseBand(actualTailZ - 1.80, actualTailZ - 1.48, whiteMat, 1.038);
    }
  }

  if (markings.emblem !== 'none') {
    const embMat = getSquadronEmblemMaterial(markings.emblem);
    if (embMat) {
      const embZ = id === 'p38'
        ? -2.25
        : Math.max(actualNoseZ + 1.45, Math.min(canopyZ - 1.15, -1.55));
      const embR = sampleFuseRadius(fusePts, embZ) * fuseScaleX;
      const dr = (sampleFuseRadius(fusePts, embZ + 0.35) - sampleFuseRadius(fusePts, embZ - 0.35)) * fuseScaleX;
      const slope = Math.atan2(dr, 0.70);
      for (const s of [-1, 1]) {
        const embMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.66, 0.66), embMat);
        embMesh.rotation.y = s * (Math.PI / 2 + slope);
        embMesh.position.set(s * (embR + 0.032), 0.08, embZ);
        root.add(embMesh);
      }
    }
  }

  if (markings.name) {
    const nameMat = getNoseNameMaterial(markings.name, nation);
    if (nameMat) {
      const nameZ = id === 'p38'
        ? -1.25
        : Math.max(actualNoseZ + 1.55, Math.min(canopyZ - 0.65, -0.95));
      const nameR = sampleFuseRadius(fusePts, nameZ) * fuseScaleX;
      const dr = (sampleFuseRadius(fusePts, nameZ + 0.45) - sampleFuseRadius(fusePts, nameZ - 0.45)) * fuseScaleX;
      const slope = Math.atan2(dr, 0.90);
      const nameY = markings.emblem !== 'none' ? -0.22 : 0.02;
      for (const s of [-1, 1]) {
        const nameMesh = new THREE.Mesh(new THREE.PlaneGeometry(1.18, 0.30), nameMat);
        nameMesh.rotation.y = s * (Math.PI / 2 + slope);
        nameMesh.position.set(s * (nameR + 0.036), nameY, nameZ);
        root.add(nameMesh);
      }
    }
  }

  const victoryMeshes = [];
  const victoryCounter = {};
  if (markings.kills === 'auto') {
    // Keep longer numerals clear of the He 162 wing and N1K1 side fittings.
    const vZ = flyingWing ? -2.13 : id === 'he162' ? canopyZ - 0.64 : id === 'n1k1' ? 0.55 : Math.min(0, canopyZ - 0.12);
    const vY = flyingWing ? 0.53 : Math.min(canopyY - 0.23, 0.45, sampleFuseRadius(fusePts, vZ) * fuseScaleY * 0.55);
    // Follow the elliptical fuselage instead of floating at its widest radius.
    const surface = (y, z) => {
      // The Horten carries its tally on the outer face of each jet intake.
      if (flyingWing) return spec.jetSpacing + Math.sqrt(0.52 ** 2 - (y - spec.jetHeight) ** 2);
      const r = sampleFuseRadius(fusePts, z);
      return fuseScaleX * Math.sqrt(Math.max(0, r * r - (y / fuseScaleY) ** 2)) + 0.025;
    };
    const vR = surface(vY, vZ);
    for (const s of [-1, 1]) {
      const geo = new THREE.PlaneGeometry(1.12, 0.235, 12, 4);
      const pos = geo.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        pos.setZ(i, surface(vY + pos.getY(i), vZ - s * pos.getX(i)) - vR);
      }
      const vMesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }));
      vMesh.name = s > 0 ? 'victory-right' : 'victory-left';
      vMesh.renderOrder = 2;
      vMesh.rotation.y = s * Math.PI / 2;
      vMesh.position.set(s * vR, vY, vZ);
      vMesh.visible = false;
      root.add(vMesh);
      victoryMeshes.push(vMesh);
    }
  }
  const setVictoryCount = (liveKills) => {
    if (!victoryMeshes.length) return;
    const vMat = getVictoryMarksMaterial(liveKills, victoryCounter);
    for (const m of victoryMeshes) {
      if (vMat) {
        m.material = vMat;
        m.visible = true;
      } else {
        m.visible = false;
      }
    }
  };
  return { root, propGroup, jetPlumes, wings, wingSides, canopy, cockpitFit, gearGroup, controlSurfaces, halfSpan, wingY, wingZ, rearMounts, gunMuzzles, setVictoryCount };
}

// Final teardown only, never on a kill or respawn that reuses the same model.
function disposeAircraftModel(root) {
  // Aircraft's removed handler reattaches detached wings and landing gear.
  root.removeFromParent();

  // The hangar and live planes may still use the same cached assets. Cloned
  // materials (e.g. propeller blur) also share the original material's map.
  const shared = new Set([
    hornisseFrameGeometry, hornisseGlassGeometry, ...Object.values(jetExhaustAssets || {}),
    ...Object.values(_airSkinCache), ...wingScarMaterials,
    _finFlashMatCache, _sentaiTailMatCache, _propBlurMatCache,
    _spinnerSpiralMatCache, _sootStreakMatCache
  ]);
  for (const cache of [_insigniaMatCache, _tacticalCodeCache, _emblemMatCache,
    _noseNameMatCache, _sharkmouthMatCache, _checkerMatCache]) {
    for (const mat of Object.values(cache)) shared.add(mat);
  }
  for (const asset of shared) if (asset?.map?.isTexture) shared.add(asset.map);

  const owned = new Set();
  root.traverse(obj => {
    if (obj.geometry) owned.add(obj.geometry);
    if (!obj.material) return;
    for (const mat of Array.isArray(obj.material) ? obj.material : [obj.material]) {
      owned.add(mat);
      if (mat.map) owned.add(mat.map);
    }
  });
  for (const asset of owned) if (!shared.has(asset)) asset.dispose();
}

/* Hangar Gunfire Visuals (muzzle flashes + tracers for both gallery cards and 3D viewer) */
const _hangarFireAssets = {};
function makeMuzzleFlashTexture() {
  const size = 128;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d');
  const cx = size / 2, cy = size / 2;

  // Soft radial glow
  const grad = ctx.createRadialGradient(cx, cy, 2, cx, cy, cx);
  grad.addColorStop(0.0, 'rgba(255,255,240,1.0)');
  grad.addColorStop(0.22, 'rgba(255,220,130,0.9)');
  grad.addColorStop(0.55, 'rgba(255,140,40,0.35)');
  grad.addColorStop(1.0, 'rgba(255,90,10,0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  // Crisp irregular star spikes
  ctx.save();
  ctx.translate(cx, cy);
  const spikes = 6;
  for (let i = 0; i < spikes; i++) {
    ctx.rotate((Math.PI * 2) / spikes);
    const len = (i % 2 === 0 ? 0.48 : 0.36) * size;
    const sg = ctx.createLinearGradient(0, 0, len, 0);
    sg.addColorStop(0.0, 'rgba(255,252,225,0.95)');
    sg.addColorStop(0.45, 'rgba(255,190,75,0.55)');
    sg.addColorStop(1.0, 'rgba(255,110,20,0.0)');
    ctx.fillStyle = sg;
    ctx.beginPath();
    ctx.moveTo(0, -4.5);
    ctx.lineTo(len, 0);
    ctx.lineTo(0, 4.5);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();

  const tex = new THREE.CanvasTexture(c);
  tex.needsUpdate = true;
  return tex;
}

function getHangarFireAssets() {
  if (_hangarFireAssets.ready) return _hangarFireAssets;
  const flashTex = makeMuzzleFlashTexture();
  const flashConeGeo = new THREE.ConeGeometry(0.18, 1.25, 6, 1, true);
  flashConeGeo.rotateX(-Math.PI / 2);
  flashConeGeo.translate(0, 0, -0.58);
  const flashStarGeo = new THREE.PlaneGeometry(1.15, 1.15);
  const flashCoreGeo = new THREE.SphereGeometry(0.13, 6, 6);
  const tracerCoreMG = new THREE.BoxGeometry(0.036, 0.036, 2.1);
  const tracerGlowMG = new THREE.BoxGeometry(0.11, 0.11, 2.9);
  const tracerCoreCn = new THREE.BoxGeometry(0.062, 0.062, 2.7);
  const tracerGlowCn = new THREE.BoxGeometry(0.18, 0.18, 3.6);

  const flashCoreMat = new THREE.MeshBasicMaterial({
    color: 0xfffce6, transparent: true, opacity: 0.95,
    blending: THREE.AdditiveBlending, depthWrite: false
  });
  const flashStarMGMat = new THREE.MeshBasicMaterial({
    map: flashTex, color: 0xffd27a, transparent: true, opacity: 0.92,
    blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide
  });
  const flashStarCnMat = new THREE.MeshBasicMaterial({
    map: flashTex, color: 0xff8c42, transparent: true, opacity: 0.96,
    blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide
  });
  const flashOuterMat = new THREE.MeshBasicMaterial({
    color: 0xffa634, transparent: true, opacity: 0.45,
    blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide
  });
  const flashCannonMat = new THREE.MeshBasicMaterial({
    color: 0xff5a1f, transparent: true, opacity: 0.55,
    blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide
  });
  const tracerCoreMat = new THREE.MeshBasicMaterial({
    color: 0xfff8dc, transparent: true, opacity: 0.95,
    blending: THREE.AdditiveBlending, depthWrite: false
  });
  const tracerGlowMats = {
    allied_mg:     new THREE.MeshBasicMaterial({ color: 0xff8c28, transparent: true, opacity: 0.72, blending: THREE.AdditiveBlending, depthWrite: false }),
    axis_mg:       new THREE.MeshBasicMaterial({ color: 0xd8ff58, transparent: true, opacity: 0.72, blending: THREE.AdditiveBlending, depthWrite: false }),
    allied_cannon: new THREE.MeshBasicMaterial({ color: 0xff4a18, transparent: true, opacity: 0.84, blending: THREE.AdditiveBlending, depthWrite: false }),
    axis_cannon:   new THREE.MeshBasicMaterial({ color: 0xff2e14, transparent: true, opacity: 0.84, blending: THREE.AdditiveBlending, depthWrite: false })
  };

  Object.assign(_hangarFireAssets, {
    ready: true,
    flashConeGeo, flashStarGeo, flashCoreGeo,
    tracerCoreMG, tracerGlowMG, tracerCoreCn, tracerGlowCn,
    flashCoreMat, flashStarMGMat, flashStarCnMat, flashOuterMat, flashCannonMat,
    tracerCoreMat, tracerGlowMats
  });
  return _hangarFireAssets;
}

function createHangarGunfireEffect(spec, gunMuzzles, opts = {}) {
  const animated = !!opts.animated;
  const assets = getHangarFireAssets();
  const group = new THREE.Group();
  const sidePrefix = spec.side === 'allied' ? 'allied_' : 'axis_';

  const makeFlashMesh = (isCannon, isRear) => {
    const f = new THREE.Group();
    const outerMat = isCannon ? assets.flashCannonMat : assets.flashOuterMat;
    const starMat = isCannon ? assets.flashStarCnMat : assets.flashStarMGMat;
    const cone = new THREE.Mesh(assets.flashConeGeo, outerMat);
    const starA = new THREE.Mesh(assets.flashStarGeo, starMat);
    const starB = new THREE.Mesh(assets.flashStarGeo, starMat);
    starB.rotation.y = Math.PI / 2;
    const starC = new THREE.Mesh(assets.flashStarGeo, starMat);
    starC.rotation.x = Math.PI / 2;
    const core = new THREE.Mesh(assets.flashCoreGeo, assets.flashCoreMat);
    f.add(cone, starA, starB, starC, core);
    if (isRear) f.rotation.set(0.16, Math.PI, 0);
    const baseScale = isCannon ? 0.96 : (isRear ? 0.58 : 0.68);
    f.scale.setScalar(baseScale);
    f.userData.baseScale = baseScale;
    return f;
  };

  const makeTracerMesh = (isCannon) => {
    const t = new THREE.Group();
    const key = sidePrefix + (isCannon ? 'cannon' : 'mg');
    const core = new THREE.Mesh(isCannon ? assets.tracerCoreCn : assets.tracerCoreMG, assets.tracerCoreMat);
    const glow = new THREE.Mesh(isCannon ? assets.tracerGlowCn : assets.tracerGlowMG, assets.tracerGlowMats[key]);
    t.add(core, glow);
    return t;
  };

  if (!animated) {
    // Crisp static firing snapshot for hangar gallery cards
    gunMuzzles.forEach((m, idx) => {
      const flash = makeFlashMesh(m.isCannon, m.isRear);
      flash.position.set(m.x, m.y, m.z);
      flash.rotation.z = (idx * 0.73) % Math.PI;
      flash.scale.multiplyScalar(0.95);
      group.add(flash);

      const tracer = makeTracerMesh(m.isCannon);
      const dirZ = m.isRear ? 1 : -1;
      const stagger = 2.0 + ((idx * 1.15) % 2.1);
      const scaleZ = m.isRear ? 0.65 : (m.isCannon ? 0.92 : 0.78);
      tracer.scale.set(1, 1, scaleZ);
      tracer.position.set(
        m.x * (m.isRear ? 1 : 0.96),
        m.y + (m.isRear ? stagger * 0.16 : 0),
        m.z + dirZ * stagger
      );
      if (m.isRear) tracer.rotation.x = -0.16;
      group.add(tracer);
    });
    return { group };
  }

  // Live animated gunfire rig for the 3D Hangar Viewer
  const flashes = [];
  const stationState = gunMuzzles.map((m, idx) => {
    const flash = makeFlashMesh(m.isCannon, m.isRear);
    flash.position.set(m.x, m.y, m.z);
    flash.visible = false;
    group.add(flash);
    flashes.push(flash);
    const baseRate = m.isRear ? 0.13 : (m.isCannon ? Math.max(0.11, Math.min(0.24, spec.cannonRate || 0.15)) : Math.max(0.065, Math.min(0.12, spec.mgRate || 0.08)));
    return {
      m,
      flash,
      rate: baseRate,
      cd: (idx * 0.023) % baseRate,
      flashTimer: 0
    };
  });

  const muzzleLight = new THREE.PointLight(0xffb454, 0, 14);
  muzzleLight.position.set(0, 0.2, -4.4);
  group.add(muzzleLight);

  const activeTracers = [];
  const tracerPool = { mg: [], cannon: [] };
  const conv = spec.convergence || 360;

  const acquireTracer = (isCannon) => {
    const pool = isCannon ? tracerPool.cannon : tracerPool.mg;
    let mesh = pool.pop();
    if (!mesh) {
      mesh = makeTracerMesh(isCannon);
      group.add(mesh);
    }
    mesh.visible = true;
    return mesh;
  };

  const releaseTracer = (entry) => {
    entry.mesh.visible = false;
    (entry.isCannon ? tracerPool.cannon : tracerPool.mg).push(entry.mesh);
  };

  const spawnRound = (st, preAdvance = 0) => {
    const { m, flash } = st;
    flash.visible = true;
    flash.rotation.z = Math.random() * Math.PI * 2;
    const s = flash.userData.baseScale * (0.85 + Math.random() * 0.35);
    flash.scale.set(s, s, s * (0.85 + Math.random() * 0.35));
    st.flashTimer = m.isCannon ? 0.068 : 0.052;

    const mesh = acquireTracer(m.isCannon);
    const speed = m.isRear ? 46 : (m.isCannon ? 56 : 64);
    const dirZ = m.isRear ? 1 : -1;
    const vx = m.isRear ? (Math.random() - 0.5) * 1.4 : (-m.x / conv) * speed * 2.2 + (Math.random() - 0.5) * 0.9;
    const vy = m.isRear ? 7.5 + (Math.random() - 0.5) * 1.0 : (Math.random() - 0.5) * 0.7;
    const vz = dirZ * speed;
    const maxLife = m.isRear ? 0.32 : 0.42;

    const startDist = 1.4 + preAdvance * speed;
    const x = m.x + vx * preAdvance;
    const y = m.y + vy * preAdvance;
    const z = m.z + dirZ * startDist;
    mesh.position.set(x, y, z);
    mesh.lookAt(x + vx, y + vy, z + vz);

    activeTracers.push({ mesh, isCannon: m.isCannon, vx, vy, vz, life: maxLife - preAdvance });
  };

  let burstClock = 0;

  const clearAll = () => {
    for (const st of stationState) {
      st.flash.visible = false;
      st.flashTimer = 0;
    }
    while (activeTracers.length) releaseTracer(activeTracers.pop());
    muzzleLight.intensity = 0;
  };

  const seedInitialBurst = () => {
    clearAll();
    burstClock = 0;
    stationState.forEach((st, idx) => {
      st.cd = (idx * 0.021) % st.rate;
      spawnRound(st, 0.04 + (idx % 3) * 0.065);
    });
    muzzleLight.intensity = 1.4;
  };

  const update = (dt, firing) => {
    if (!firing) {
      if (activeTracers.length || muzzleLight.intensity > 0) clearAll();
      return;
    }

    burstClock = (burstClock + dt) % 2.15;
    const inBurst = burstClock < 1.6;
    let litCount = 0;

    for (const st of stationState) {
      if (st.flashTimer > 0) {
        st.flashTimer -= dt;
        if (st.flashTimer <= 0) {
          st.flash.visible = false;
        } else {
          litCount++;
        }
      }
      if (inBurst) {
        st.cd -= dt;
        if (st.cd <= 0) {
          st.cd += st.rate * (0.88 + Math.random() * 0.24);
          spawnRound(st, 0);
          litCount++;
        }
      }
    }

    muzzleLight.intensity = litCount > 0 ? Math.min(2.2, 0.75 + litCount * 0.25) : 0;

    for (let i = activeTracers.length - 1; i >= 0; i--) {
      const tr = activeTracers[i];
      tr.life -= dt;
      if (tr.life <= 0) {
        releaseTracer(tr);
        activeTracers.splice(i, 1);
      } else {
        tr.mesh.position.x += tr.vx * dt;
        tr.mesh.position.y += tr.vy * dt;
        tr.mesh.position.z += tr.vz * dt;
      }
    }
  };

  return { group, update, seedInitialBurst, clearAll };
}

/* Offscreen 3D Hangar Thumbnails (cached once per aircraft, zero external assets) */
const _planeThumbCache = {};
let _thumbsGenerated = false;

function hortenHangarView() {
  return new THREE.Vector3(0.22, 0.94, -1).normalize();
}

function generateAircraftThumbnails() {
  if (_thumbsGenerated || typeof AIRCRAFT_SPECS === 'undefined') return _planeThumbCache;
  _thumbsGenerated = true;
  try {
    const thumbW = 560, thumbH = 256;
    const tRenderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true });
    tRenderer.setPixelRatio(1);
    tRenderer.setSize(thumbW, thumbH, false);
    tRenderer.setClearColor(0x000000, 0);

    const tScene = new THREE.Scene();
    tScene.add(new THREE.HemisphereLight(0xdceeff, 0x364034, 1.2));
    const keyLight = new THREE.DirectionalLight(0xfff5dc, 1.65);
    keyLight.position.set(14, 18, -14);
    tScene.add(keyLight);
    const rimLight = new THREE.DirectionalLight(0x88b6ff, 0.6);
    rimLight.position.set(-14, 8, 12);
    tScene.add(rimLight);

    const tCam = new THREE.PerspectiveCamera(32, thumbW / thumbH, 0.5, 120);
    // Lower heroic 3/4 view showing both wing planform and fuselage profile clearly
    const viewDir = new THREE.Vector3(0.88, 0.38, -0.78).normalize();
    const box = new THREE.Box3();
    const sphere = new THREE.Sphere();

    for (const id of Object.keys(AIRCRAFT_SPECS)) {
      const spec = AIRCRAFT_SPECS[id];
      const built = buildAircraftMesh(spec);
      tScene.add(built.root);
      box.setFromObject(built.root);
      box.getBoundingSphere(sphere);

      const fireFx = createHangarGunfireEffect(spec, built.gunMuzzles, { animated: false });
      tScene.add(fireFx.group);

      const dist = Math.max(9.0, sphere.radius * 2.05);
      tCam.position.copy(sphere.center).addScaledVector(spec.flyingWing ? hortenHangarView() : viewDir, dist);
      tCam.lookAt(sphere.center);
      tRenderer.render(tScene, tCam);
      _planeThumbCache[id] = tRenderer.domElement.toDataURL('image/png');
      tScene.remove(fireFx.group);
      disposeAircraftModel(built.root);
    }

    tRenderer.dispose();
    if (typeof tRenderer.forceContextLoss === 'function') tRenderer.forceContextLoss();
  } catch (_) {}
  return _planeThumbCache;
}

function getAircraftThumbnail(id) {
  if (!_thumbsGenerated) generateAircraftThumbnails();
  return _planeThumbCache[id] || '';
}

/* Detailed Nation- & Aircraft-Specific 3D Cockpit attached to Player Aircraft */
const COCKPIT_PALETTES = {
  raf: {
    interior: 0x627a5e, frame: 0x2c382c, dash: 0x161a18, pad: 0x3b2a1e,
    panelBg: '#465843', dialText: '#eef2e4', needle: '#ffd45a', reticle: '#ffaa28',
    labels: { ias: 'IAS', alt: 'ALT', vsi: 'CLIMB', hdg: 'HDG', rpm: 'RPM', g: 'G-LOAD', temp: 'TEMP' },
    bezels: null, hasMirror: 'oval', stickType: 'spade', frameStyle: 'rafArch', reticleStyle: 'mk2'
  },
  usaaf: {
    interior: 0x526b46, frame: 0x263024, dash: 0x151916, pad: 0x2d241c,
    panelBg: '#171c19', dialText: '#d4f6e4', needle: '#6cf0b8', reticle: '#ffc43d',
    labels: { ias: 'IAS', alt: 'ALT', vsi: 'VSI', hdg: 'HDG', rpm: 'RPM', g: 'G-LOAD', temp: 'OIL °C' },
    bezels: null, hasMirror: 'rect', stickType: 'usa', frameStyle: 'bubble', reticleStyle: 'k14'
  },
  lw: {
    interior: 0x32383e, frame: 0x1f2429, dash: 0x16191d, pad: 0x28221e,
    panelBg: '#1c2126', dialText: '#f0ead8', needle: '#ffcf54', reticle: '#ff9624',
    labels: { ias: 'KM/H', alt: 'HÖHE', vsi: 'STEIG', hdg: 'KURS', rpm: 'U/MIN', g: 'G-LAST', temp: 'TEMP' },
    bezels: { ias: '#3e84c8', alt: '#dce2e8', vsi: '#708090', hdg: '#8894a0', rpm: '#d43c32', g: '#b88a32', temp: '#e6c430' },
    hasMirror: false, stickType: 'kg13', frameStyle: 'lwArmored', reticleStyle: 'revi', fuelTube: true
  },
  lwJet: {
    interior: 0x2c333a, frame: 0x1d2228, dash: 0x13171c, pad: 0x24201c,
    panelBg: '#151b22', dialText: '#d4f4ff', needle: '#66e4ff', reticle: '#ff8e20',
    labels: { ias: 'KM/H', alt: 'HÖHE', vsi: 'STEIG', hdg: 'KURS', rpm: 'TURB', g: 'G-LAST', temp: 'EGT °C' },
    bezels: { ias: '#3e84c8', alt: '#dce2e8', vsi: '#5496a8', hdg: '#66a6c8', rpm: '#e05832', g: '#c49638', temp: '#e8a828' },
    hasMirror: false, stickType: 'kg13', frameStyle: 'jetSleek', reticleStyle: 'revi', fuelTube: false
  },
  vvs: {
    interior: 0x5d7d92, frame: 0x30424e, dash: 0x1a2026, pad: 0x35261e,
    panelBg: '#394f5e', dialText: '#f4f8fc', needle: '#f6f8fa', reticle: '#c8f042',
    labels: { ias: 'IAS', alt: 'ALT', vsi: 'VSI', hdg: 'HDG', rpm: 'RPM', g: 'G-LOAD', temp: 'TEMP' },
    bezels: { ias: '#cfd8e0', alt: '#cfd8e0', vsi: '#cfd8e0', hdg: '#cfd8e0', rpm: '#d43a32', g: '#d43a32', temp: '#e0a830' },
    hasMirror: false, stickType: 'vvs', frameStyle: 'vvs3Pane', reticleStyle: 'pbp1'
  },
  jp: {
    interior: 0x455c3c, frame: 0x243020, dash: 0x161c15, pad: 0x2f251b,
    panelBg: '#232f21', dialText: '#f5e8c2', needle: '#f2c852', reticle: '#ffa02a',
    labels: { ias: 'IAS', alt: 'ALT', vsi: 'VSI', hdg: 'HDG', rpm: 'RPM', g: 'G-LOAD', temp: 'TEMP' },
    bezels: { ias: '#b89a4a', alt: '#b89a4a', vsi: '#b89a4a', hdg: '#b89a4a', rpm: '#c4583a', g: '#b89a4a', temp: '#d4a638' },
    hasMirror: false, stickType: 'jp', frameStyle: 'jpGreenhouse', reticleStyle: 'type98'
  }
};

function hortenWindscreen(g, frame, interior) {
  const tube = (points, radius, mat = frame) => {
    const curve = new THREE.CatmullRomCurve3(points.map(p => new THREE.Vector3(...p)));
    g.add(new THREE.Mesh(new THREE.TubeGeometry(curve, points.length * 3, radius, 8), mat));
  };
  // Raked windscreen bow and the triangulated tubes carrying the panel.
  tube([[-0.48, 0.73, -0.65], [-0.39, 1.01, -0.56], [-0.24, 1.18, -0.47],
    [0, 1.24, -0.43], [0.24, 1.18, -0.47], [0.39, 1.01, -0.56], [0.48, 0.73, -0.65]], 0.01);
  for (const s of [-1, 1]) {
    tube([[s * 0.48, 0.73, -0.65], [s * 0.35, 0.77, -0.92], [s * 0.08, 0.8, -1.08]], 0.016);
    tube([[s * 0.48, 0.73, -0.65], [s * 0.48, 0.58, -0.34]], 0.017, interior);
    tube([[s * 0.45, 0.48, -0.79], [s * 0.49, 0.72, -0.43]], 0.014);
    tube([[s * 0.49, 0.73, -0.64], [s * 0.49, 0.72, 0.35]], 0.018);
  }
}

function buildCockpit(spec, { eyeY, eyeZ, halfWidth }) {
  // Interior geometry is authored relative to the original eye point.
  const group = new THREE.Group();
  group.position.set(0, eyeY - 0.96, eyeZ - 0.08);
  const g = new THREE.Group();
  g.scale.x = halfWidth / 0.51;
  group.add(g);
  const id = spec ? spec.id : 'bf109';
  const nation = spec ? getAircraftNation(id) : 'lw';
  const palKey = (nation === 'lw' && spec && spec.jet) ? 'lwJet' : nation;
  const pal = COCKPIT_PALETTES[palKey] || COCKPIT_PALETTES.lw;
  const isTwinThrottle = !!(spec && (spec.twinEngine || spec.flyingWing || id === 'me262' || id === 'meteor'));
  const isP38Yoke = (id === 'p38');
  const horten = !!spec?.flyingWing;

  const interiorMat = new THREE.MeshStandardMaterial({ color: pal.interior, roughness: 0.72, metalness: 0.25 });
  const frameMat = new THREE.MeshStandardMaterial({ color: pal.frame, roughness: 0.60, metalness: 0.45 });
  const dashMat = new THREE.MeshStandardMaterial({ color: pal.dash, roughness: 0.85, metalness: 0.22 });
  const padMat = new THREE.MeshStandardMaterial({ color: pal.pad, roughness: 0.90, metalness: 0.08 });
  const chromeMat = new THREE.MeshStandardMaterial({ color: 0xb8c2cc, roughness: 0.22, metalness: 0.85 });
  const redKnobMat = new THREE.MeshStandardMaterial({ color: 0xcc2820, roughness: 0.4, metalness: 0.25 });
  const yellowKnobMat = new THREE.MeshStandardMaterial({ color: 0xe6c030, roughness: 0.45, metalness: 0.2 });
  if (horten) {
    // Soft interior bounce keeps the tubing readable against a backlit sky.
    for (const mat of [frameMat, interiorMat, dashMat, padMat]) mat.emissive.copy(mat.color).multiplyScalar(0.65);
  }

  // 1. High-resolution 768x384 Instrument Panel (renders cleanly in front of hull arch)
  const dashCanvas = document.createElement('canvas');
  dashCanvas.width = 768; dashCanvas.height = 384;
  const dashCtx = dashCanvas.getContext('2d');
  const dashTex = new THREE.CanvasTexture(dashCanvas);
  dashTex.colorSpace = THREE.SRGBColorSpace;

  const dash = new THREE.Mesh(
    new THREE.PlaneGeometry(horten ? 0.84 : 0.90, horten ? 0.42 : 0.39),
    new THREE.MeshBasicMaterial({ map: dashTex, depthTest: false, depthWrite: false })
  );
  // Scale the instrument face uniformly about its top edge so gauges stay round.
  dash.scale.y = g.scale.x;
  if (horten) dash.position.set(0, 0.634, -0.82);
  else dash.position.set(0, 0.85 - 0.195 * g.scale.x, -0.70);
  dash.rotation.x = horten ? -0.08 : -0.15;
  dash.renderOrder = 10;
  g.add(dash);

  const dashFrameMat = interiorMat.clone();
  dashFrameMat.depthTest = false;
  dashFrameMat.depthWrite = false;
  const dashFrame = new THREE.Mesh(horten ? new THREE.BoxGeometry(0.89, 0.46, 0.10)
    : new THREE.PlaneGeometry(0.97, 0.44), dashFrameMat);
  dashFrame.scale.y = g.scale.x;
  dashFrame.position.set(0, dash.position.y, horten ? -0.875 : -0.71);
  dashFrame.rotation.x = dash.rotation.x;
  dashFrame.renderOrder = 9;
  g.add(dashFrame);

  // 2. Curved Glare Shield (Coaming) + Leather Crash Pad Rim
  const coamingMat = dashMat.clone();
  coamingMat.depthTest = false;
  coamingMat.depthWrite = false;
  const coaming = new THREE.Mesh(new THREE.BoxGeometry(0.98, 0.055, 0.34), coamingMat);
  coaming.position.set(0, 0.855, -0.82);
  if (horten) {
    coaming.scale.set(1, 0.62, 0.82);
    coaming.position.set(0, 0.836, -0.94);
  }
  coaming.renderOrder = 11;
  g.add(coaming);

  const crashPadMat = padMat.clone();
  crashPadMat.depthTest = false;
  crashPadMat.depthWrite = false;
  const crashPad = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.92, 8), crashPadMat);
  crashPad.rotation.z = Math.PI / 2;
  crashPad.position.set(0, 0.865, -0.66);
  if (horten) {
    crashPad.scale.set(0.72, 0.97, 0.72);
    crashPad.position.set(0, 0.84, -0.798);
  }
  crashPad.renderOrder = 12;
  g.add(crashPad);

  // 3. Nation-colored Cockpit Tub Sills & Detailed Left/Right Side Consoles
  for (const s of [-1, 1]) {
    const sill = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.16, 1.45), interiorMat);
    sill.position.set(s * 0.51, 0.65, -0.16);
    g.add(sill);

    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.035, 1.45), frameMat);
    rail.position.set(s * 0.49, 0.74, -0.16);
    g.add(rail);

    const consoleBox = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.14, 0.88), dashMat);
    consoleBox.position.set(s * 0.45, 0.49, -0.22);
    g.add(consoleBox);

    for (let k = 0; k < 5; k++) {
      const sw = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.028, 6), chromeMat);
      sw.position.set(s * 0.42, 0.57, -0.44 + k * 0.11);
      sw.rotation.z = s * 0.25;
      g.add(sw);
    }
  }

  // Right console radio box & emergency pull handle + iconic Luftwaffe yellow fuel sight-glass tube!
  const radioFace = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.04, 0.24), interiorMat);
  radioFace.position.set(0.45, 0.57, -0.02);
  g.add(radioFace);
  const redHandle = new THREE.Mesh(new THREE.SphereGeometry(0.024, 8, 8), redKnobMat);
  redHandle.position.set(0.42, 0.60, -0.34);
  g.add(redHandle);
  if (pal.fuelTube) {
    const fuelLine = new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.013, 0.52, 8), yellowKnobMat);
    fuelLine.rotation.x = Math.PI / 2;
    fuelLine.position.set(0.44, 0.77, -0.38);
    g.add(fuelLine);
  }

  // 4. Animated Throttle Quadrant (Single OR Dual Levers for Twin-Engine / Me 262!)
  const thrBase = new THREE.Mesh(new THREE.BoxGeometry(isTwinThrottle ? 0.09 : 0.06, 0.07, 0.24), frameMat);
  thrBase.position.set(-0.42, 0.58, -0.34);
  g.add(thrBase);
  const throttlePivot = new THREE.Group();
  throttlePivot.position.set(-0.42, 0.58, -0.34);
  const thrOffsets = isTwinThrottle ? [-0.018, 0.018] : [0];
  for (const tx of thrOffsets) {
    const thrArm = new THREE.Mesh(new THREE.BoxGeometry(0.011, 0.15, 0.017), chromeMat);
    thrArm.position.set(tx, 0.075, 0);
    throttlePivot.add(thrArm);
    const thrKnob = new THREE.Mesh(new THREE.CylinderGeometry(0.019, 0.019, isTwinThrottle ? 0.032 : 0.062, 10), dashMat);
    thrKnob.rotation.z = Math.PI / 2;
    thrKnob.position.set(tx + (isTwinThrottle ? 0 : 0.02), 0.15, 0);
    throttlePivot.add(thrKnob);
  }
  g.add(throttlePivot);

  // Animated Combat Flaps Lever
  const flapsPivot = new THREE.Group();
  flapsPivot.position.set(-0.43, 0.58, -0.10);
  const flArm = new THREE.Mesh(new THREE.BoxGeometry(0.010, 0.11, 0.014), chromeMat);
  flArm.position.y = 0.055;
  flapsPivot.add(flArm);
  const flKnob = new THREE.Mesh(new THREE.SphereGeometry(0.020, 8, 8), yellowKnobMat);
  flKnob.position.y = 0.115;
  flapsPivot.add(flKnob);
  g.add(flapsPivot);

  // 5. DISTINCTIVE NATION-SPECIFIC WINDSCREEN & CANOPY ARCHITECTURE
  if (horten) {
    hortenWindscreen(g, frameMat, interiorMat);
    const pedestal = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.25, 0.18), dashFrameMat);
    pedestal.position.set(0, 0.32, -0.84);
    pedestal.renderOrder = 8;
    g.add(pedestal);
  } else if (pal.frameStyle === 'rafArch') {
    // Classic RAF Spitfire / Hurricane curved arch-top armored windscreen!
    const arch = new THREE.Mesh(new THREE.TorusGeometry(0.36, 0.024, 8, 22, Math.PI), frameMat);
    arch.position.set(0, 0.90, -0.66);
    arch.rotation.x = 0.28;
    g.add(arch);
    for (const s of [-1, 1]) {
      const sidePillar = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.54, 0.028), frameMat);
      sidePillar.position.set(s * 0.44, 0.96, -0.44);
      sidePillar.rotation.z = s * 0.16;
      g.add(sidePillar);
    }
  } else if (pal.frameStyle === 'bubble') {
    // Wide, open USAAF / US Navy Bubble-Top (P-51D, P-47D, Corsair, P-38L) — thin recessed bow!
    const bow = new THREE.Mesh(new THREE.TorusGeometry(0.45, 0.018, 8, 24, Math.PI), frameMat);
    bow.position.set(0, 0.84, -0.68);
    bow.rotation.x = 0.34;
    g.add(bow);
  } else if (pal.frameStyle === 'lwArmored') {
    // Heavy angular Luftwaffe armored windscreen (Bf 109 / Fw 190 / Ta 152 / Me 410)
    const strutGeo = new THREE.BoxGeometry(0.048, 0.62, 0.048);
    for (const s of [-1, 1]) {
      const frontStrut = new THREE.Mesh(strutGeo, frameMat);
      frontStrut.position.set(s * 0.27, 0.99, -0.78);
      frontStrut.rotation.z = s * 0.20;
      frontStrut.rotation.x = 0.46;
      g.add(frontStrut);

      const sideStrut = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.58, 0.042), frameMat);
      sideStrut.position.set(s * 0.47, 0.97, -0.44);
      sideStrut.rotation.z = s * 0.14;
      g.add(sideStrut);

      const brace = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.026, 0.44), frameMat);
      brace.position.set(s * 0.37, 1.19, -0.52);
      brace.rotation.y = s * 0.45;
      g.add(brace);
    }
    const browBar = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.052, 0.052), frameMat);
    browBar.position.set(0, 1.21, -0.64);
    g.add(browBar);
  } else if (pal.frameStyle === 'jetSleek') {
    // Sleek low-drag German Jet canopy (Me 262 / He 162)
    for (const s of [-1, 1]) {
      const strut = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.66, 0.032), frameMat);
      strut.position.set(s * 0.25, 0.98, -0.76);
      strut.rotation.z = s * 0.28;
      strut.rotation.x = 0.62;
      g.add(strut);
    }
    const topBar = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.030, 0.036), frameMat);
    topBar.position.set(0, 1.21, -0.58);
    g.add(topBar);
  } else if (pal.frameStyle === 'jpGreenhouse') {
    // Iconic Japanese multi-strut greenhouse canopy (Zero / Ki-84)
    for (const s of [-1, 1]) {
      const frontStrut = new THREE.Mesh(new THREE.BoxGeometry(0.034, 0.60, 0.034), frameMat);
      frontStrut.position.set(s * 0.28, 0.99, -0.77);
      frontStrut.rotation.z = s * 0.22;
      frontStrut.rotation.x = 0.45;
      g.add(frontStrut);

      const midStrut = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.56, 0.028), frameMat);
      midStrut.position.set(s * 0.45, 0.97, -0.46);
      midStrut.rotation.z = s * 0.14;
      g.add(midStrut);
    }
    const topBar1 = new THREE.Mesh(new THREE.BoxGeometry(0.60, 0.034, 0.034), frameMat);
    topBar1.position.set(0, 1.22, -0.63);
    g.add(topBar1);
    const topBar2 = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.026, 0.026), frameMat);
    topBar2.position.set(0, 1.25, -0.44);
    g.add(topBar2);
    // Zero has an unmistakable thin upper-brow cross-strut
    if (id === 'zero') {
      const upperRib = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.018, 0.018), frameMat);
      upperRib.position.set(0, 1.13, -0.69);
      g.add(upperRib);
    }
  } else {
    // VVS 3-pane angled Soviet windscreen (Yak-3 / La-7)
    for (const s of [-1, 1]) {
      const frontStrut = new THREE.Mesh(new THREE.BoxGeometry(0.038, 0.58, 0.038), frameMat);
      frontStrut.position.set(s * 0.23, 0.98, -0.77);
      frontStrut.rotation.z = s * 0.18;
      frontStrut.rotation.x = 0.44;
      g.add(frontStrut);
      const sideStrut = new THREE.Mesh(new THREE.BoxGeometry(0.034, 0.56, 0.034), frameMat);
      sideStrut.position.set(s * 0.46, 0.96, -0.46);
      sideStrut.rotation.z = s * 0.15;
      g.add(sideStrut);
    }
    const topBar = new THREE.Mesh(new THREE.BoxGeometry(0.50, 0.038, 0.038), frameMat);
    topBar.position.set(0, 1.21, -0.64);
    g.add(topBar);
  }

  // Subtle anti-reflective windscreen glass glint
  if (!horten) {
    const windGlass = new THREE.Mesh(
      new THREE.PlaneGeometry(0.54, 0.46),
      new THREE.MeshBasicMaterial({ color: 0x9ad4f5, transparent: true, opacity: 0.04, side: THREE.DoubleSide, depthWrite: false })
    );
    windGlass.position.set(0, 1.01, -0.74);
    windGlass.rotation.x = 0.48;
    g.add(windGlass);
  }

  // Rear-View Mirror (RAF oval vs USAAF rectangular)
  if (pal.hasMirror) {
    const mirrorY = pal.frameStyle === 'rafArch' ? 1.26 : 1.30;
    const mirrorStem = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.05, 6), frameMat);
    mirrorStem.position.set(0, mirrorY - 0.025, -0.62);
    g.add(mirrorStem);
    if (pal.hasMirror === 'oval') {
      const mCase = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.068, 0.026, 14), frameMat);
      mCase.rotation.x = Math.PI / 2;
      mCase.scale.set(1.25, 0.62, 1);
      mCase.position.set(0, mirrorY + 0.01, -0.62);
      g.add(mCase);
    } else {
      const mCase = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.055, 0.030), frameMat);
      mCase.position.set(0, mirrorY + 0.01, -0.62);
      g.add(mCase);
    }
    const mirrorFace = new THREE.Mesh(
      new THREE.PlaneGeometry(0.125, 0.040),
      new THREE.MeshStandardMaterial({ color: 0x8eb8d4, roughness: 0.08, metalness: 0.92 })
    );
    mirrorFace.position.set(0, mirrorY + 0.01, -0.602);
    g.add(mirrorFace);
  }

  // 6. Nation-Specific 3D Reflector Gunsight & Reticle (Revi 16B / Mk.II / K-14 / PBP-1A / Type 98)
  const sightHousing = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.085, 0.14), frameMat);
  sightHousing.position.set(0, 0.835, -0.74);
  group.add(sightHousing);
  const sightLens = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.036, 0.025, 12), chromeMat);
  sightLens.position.set(0, 0.885, -0.74);
  group.add(sightLens);
  const sightPad = new THREE.Mesh(new THREE.BoxGeometry(0.095, 0.045, 0.035), padMat);
  sightPad.position.set(0, 0.84, -0.66);
  group.add(sightPad);
  for (const s of [-1, 1]) {
    const br = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.14, 0.014), frameMat);
    br.position.set(s * 0.088, 0.93, -0.76);
    br.rotation.x = -0.35;
    group.add(br);
  }
  const sightGlass = new THREE.Mesh(
    new THREE.PlaneGeometry(0.175, 0.155),
    new THREE.MeshBasicMaterial({ color: 0x66ccff, transparent: true, opacity: 0.14, side: THREE.DoubleSide })
  );
  sightGlass.position.set(0, 0.94, -0.76);
  sightGlass.rotation.x = -0.35;
  group.add(sightGlass);

  const retCanvas = document.createElement('canvas');
  retCanvas.width = 256; retCanvas.height = 256;
  const rctx = retCanvas.getContext('2d');
  rctx.clearRect(0, 0, 256, 256);
  rctx.strokeStyle = pal.reticle;
  rctx.fillStyle = pal.reticle;

  if (pal.reticleStyle === 'revi') {
    // Luftwaffe Revi 16B: bold T-crossbar + dotted 100-mil deflection ring
    rctx.lineWidth = 3.2;
    rctx.beginPath();
    rctx.moveTo(28, 128); rctx.lineTo(104, 128);
    rctx.moveTo(152, 128); rctx.lineTo(228, 128);
    rctx.moveTo(128, 152); rctx.lineTo(128, 224);
    rctx.stroke();
    rctx.setLineDash([8, 8]);
    rctx.lineWidth = 2.8;
    rctx.beginPath(); rctx.arc(128, 128, 86, 0, Math.PI * 2); rctx.stroke();
    rctx.setLineDash([]);
    rctx.beginPath(); rctx.arc(128, 128, 4.8, 0, Math.PI * 2); rctx.fill();
  } else if (pal.reticleStyle === 'mk2') {
    // RAF Mk.II: crisp outer ring + wingspan range bars
    rctx.lineWidth = 3;
    rctx.beginPath(); rctx.arc(128, 128, 84, 0, Math.PI * 2); rctx.stroke();
    rctx.lineWidth = 2.6;
    rctx.beginPath();
    rctx.moveTo(18, 128); rctx.lineTo(82, 128);
    rctx.moveTo(174, 128); rctx.lineTo(238, 128);
    rctx.moveTo(128, 26); rctx.lineTo(128, 92);
    rctx.moveTo(128, 164); rctx.lineTo(128, 230);
    rctx.stroke();
    rctx.beginPath(); rctx.arc(128, 128, 4.5, 0, Math.PI * 2); rctx.fill();
  } else if (pal.reticleStyle === 'k14') {
    // USAAF K-14 Gyro Sight: 6-diamond gyro pipper ring + clean center dot
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const dx = 128 + Math.cos(a) * 52;
      const dy = 128 + Math.sin(a) * 52;
      rctx.beginPath();
      rctx.moveTo(dx, dy - 7); rctx.lineTo(dx + 6, dy); rctx.lineTo(dx, dy + 7); rctx.lineTo(dx - 6, dy);
      rctx.closePath(); rctx.fill();
    }
    rctx.lineWidth = 2.2;
    rctx.beginPath(); rctx.arc(128, 128, 96, 0, Math.PI * 2); rctx.stroke();
    rctx.beginPath(); rctx.arc(128, 128, 5, 0, Math.PI * 2); rctx.fill();
  } else if (pal.reticleStyle === 'pbp1') {
    // Soviet PBP-1A: lime-gold double ring + clean crosshairs
    rctx.lineWidth = 2.8;
    rctx.beginPath(); rctx.arc(128, 128, 88, 0, Math.PI * 2); rctx.stroke();
    rctx.beginPath(); rctx.arc(128, 128, 40, 0, Math.PI * 2); rctx.stroke();
    rctx.beginPath();
    rctx.moveTo(22, 128); rctx.lineTo(234, 128);
    rctx.moveTo(128, 22); rctx.lineTo(128, 234);
    rctx.stroke();
  } else {
    // Japanese Type 98: fine triple concentric range rings + stadia dots
    rctx.lineWidth = 2.2;
    for (const rr of [34, 66, 98]) {
      rctx.beginPath(); rctx.arc(128, 128, rr, 0, Math.PI * 2); rctx.stroke();
    }
    for (const d of [-82, -50, 50, 82]) {
      rctx.beginPath(); rctx.arc(128 + d, 128, 3.2, 0, Math.PI * 2); rctx.fill();
      rctx.beginPath(); rctx.arc(128, 128 + d, 3.2, 0, Math.PI * 2); rctx.fill();
    }
    rctx.beginPath(); rctx.arc(128, 128, 4.5, 0, Math.PI * 2); rctx.fill();
  }

  const retTex = new THREE.CanvasTexture(retCanvas);
  const reticle = new THREE.Mesh(
    new THREE.PlaneGeometry(0.18, 0.18),
    new THREE.MeshBasicMaterial({ map: retTex, transparent: true, blending: THREE.AdditiveBlending, depthTest: false })
  );
  reticle.position.set(0, 0.96, -0.77);
  reticle.renderOrder = 20;
  group.add(reticle);

  // 7. Control Stick OR P-38L Control Yoke (renders cleanly in front of dash)
  const stickFrameMat = frameMat.clone();
  stickFrameMat.depthTest = false;
  stickFrameMat.depthWrite = false;
  const stickChromeMat = chromeMat.clone();
  stickChromeMat.depthTest = false;
  stickChromeMat.depthWrite = false;
  const stickRedMat = redKnobMat.clone();
  stickRedMat.depthTest = false;
  stickRedMat.depthWrite = false;

  const stickPivot = new THREE.Group();
  stickPivot.position.set(0, 0.28, -0.35);
  if (horten) stickPivot.position.y = 0.21;
  const stickBoot = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.08, 10), crashPadMat);
  stickBoot.position.y = 0.04;
  stickBoot.renderOrder = 13;
  stickPivot.add(stickBoot);
  const stickShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.020, 0.34, 8), stickFrameMat);
  stickShaft.position.y = 0.17;
  stickShaft.renderOrder = 14;
  stickPivot.add(stickShaft);

  if (isP38Yoke) {
    // Iconic P-38L Lightning Twin-Handle Control Yoke!
    const crossbar = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.026, 0.026), coamingMat);
    crossbar.position.y = 0.34;
    crossbar.renderOrder = 15;
    stickPivot.add(crossbar);
    for (const s of [-1, 1]) {
      const horn = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.016, 0.11, 8), coamingMat);
      horn.position.set(s * 0.115, 0.385, 0);
      horn.rotation.z = -s * 0.15;
      horn.renderOrder = 16;
      stickPivot.add(horn);
    }
  } else if (pal.stickType === 'spade') {
    const gripRing = new THREE.Mesh(new THREE.TorusGeometry(0.044, 0.011, 6, 14), coamingMat);
    gripRing.position.y = 0.36;
    gripRing.renderOrder = 15;
    stickPivot.add(gripRing);
    const fireBtn = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.014, 8), stickChromeMat);
    fireBtn.rotation.x = Math.PI / 2;
    fireBtn.position.set(0, 0.40, 0.012);
    fireBtn.renderOrder = 16;
    stickPivot.add(fireBtn);
  } else {
    const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.019, 0.022, 0.10, 8), coamingMat);
    grip.position.y = 0.36;
    grip.rotation.x = 0.18;
    grip.renderOrder = 15;
    stickPivot.add(grip);
    const trig = new THREE.Mesh(new THREE.SphereGeometry(0.011, 6, 6), stickRedMat);
    trig.position.set(0, 0.405, 0.012);
    trig.renderOrder = 16;
    stickPivot.add(trig);
  }
  g.add(stickPivot);

  return { group, eyeY, eyeZ, halfWidth, dashCtx, dashTex, stickPivot, throttlePivot, flapsPivot, nation, pal, palKey };
}

function drawAnalogGauge(ctx, cx, cy, r, label, valueText, angleRad, warn, arcs = null, bezelCol = null, dialTextCol = '#f2e8c2', needleCol = '#ffd25a', dialFace = '#0e1215', secondAngle = null) {
  ctx.save();
  // Outer machined bezel ring + 4 corner mounting screws
  ctx.fillStyle = bezelCol || '#2c3238';
  ctx.beginPath(); ctx.arc(cx, cy, r + 5.5, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = bezelCol ? 'rgba(255,255,255,0.35)' : '#525b64';
  ctx.lineWidth = 2;
  ctx.stroke();

  const scOff = r * 0.82;
  ctx.fillStyle = '#5a626a';
  for (const [sx, sy] of [[-scOff, -scOff], [scOff, -scOff], [-scOff, scOff], [scOff, scOff]]) {
    ctx.beginPath(); ctx.arc(cx + sx, cy + sy, 2.5, 0, Math.PI * 2); ctx.fill();
  }

  // Deep instrument dial face
  ctx.fillStyle = dialFace || '#0e1215';
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = warn ? '#ff5544' : (bezelCol || '#707982');
  ctx.lineWidth = 2.8;
  ctx.stroke();

  // Optional color-coded operating arcs (green / yellow / red)
  if (arcs) {
    for (const arc of arcs) {
      ctx.strokeStyle = arc.color;
      ctx.lineWidth = 4.5;
      ctx.beginPath();
      ctx.arc(cx, cy, r - 6, arc.start, arc.end);
      ctx.stroke();
    }
  }

  // Major & minor ticks
  for (let i = 0; i < 24; i++) {
    const major = (i % 2 === 0);
    const a = (i / 24) * Math.PI * 2 - Math.PI / 2;
    ctx.strokeStyle = major ? dialTextCol : 'rgba(140,152,148,0.65)';
    ctx.lineWidth = major ? 2 : 1;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * (r - (major ? 12 : 7)), cy + Math.sin(a) * (r - (major ? 12 : 7)));
    ctx.lineTo(cx + Math.cos(a) * (r - 2), cy + Math.sin(a) * (r - 2));
    ctx.stroke();
  }

  // Labels (aircraft/nation-specific tint)
  ctx.fillStyle = '#9aa8a0';
  ctx.font = 'bold 13px monospace';
  ctx.textAlign = 'center';
  ctx.fillText(label, cx, cy - r * 0.34);

  // Optional secondary needle (right engine on twin-engine aircraft)
  if (secondAngle !== null) {
    ctx.strokeStyle = '#6ce2ff';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(cx - Math.cos(secondAngle) * 8, cy - Math.sin(secondAngle) * 8);
    ctx.lineTo(cx + Math.cos(secondAngle) * (r - 15), cy + Math.sin(secondAngle) * (r - 15));
    ctx.stroke();
  }

  // Primary needle + center cap
  ctx.strokeStyle = warn ? '#ff4433' : needleCol;
  ctx.lineWidth = 3.2;
  ctx.beginPath();
  ctx.moveTo(cx - Math.cos(angleRad) * 10, cy - Math.sin(angleRad) * 10);
  ctx.lineTo(cx + Math.cos(angleRad) * (r - 12), cy + Math.sin(angleRad) * (r - 12));
  ctx.stroke();
  ctx.fillStyle = '#363c42';
  ctx.beginPath(); ctx.arc(cx, cy, 5.5, 0, Math.PI * 2); ctx.fill();
  // Keep the digital window readable even when the needle crosses it.
  ctx.font = 'bold 17px monospace';
  ctx.lineWidth = 5;
  ctx.strokeStyle = '#091116';
  ctx.strokeText(valueText, cx, cy + r * 0.56);
  ctx.fillStyle = warn ? '#ff7766' : dialTextCol;
  ctx.fillText(valueText, cx, cy + r * 0.56);
  ctx.restore();
}

function drawHorizonGauge(ctx, cx, cy, r, plane, bezelCol, needleCol, skyCol = '#2e82c4', groundCol = '#7d5630') {
  ctx.save();
  ctx.fillStyle = bezelCol || '#2c3238';
  ctx.beginPath(); ctx.arc(cx, cy, r + 5, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.clip();
  ctx.translate(cx, cy);
  ctx.rotate(-plane.rollAngle);
  const pitchPx = Math.max(-r * 0.78, Math.min(r * 0.78, plane.pitchAngle * (r * 1.32)));
  ctx.fillStyle = skyCol;
  ctx.fillRect(-r * 1.6, -r * 1.9 + pitchPx, r * 3.2, r * 1.9);
  ctx.fillStyle = groundCol;
  ctx.fillRect(-r * 1.6, pitchPx, r * 3.2, r * 1.9);
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 2.6;
  ctx.beginPath(); ctx.moveTo(-r * 1.1, pitchPx); ctx.lineTo(r * 1.1, pitchPx); ctx.stroke();
  ctx.lineWidth = 1.6;
  ctx.strokeStyle = 'rgba(255,255,255,0.85)';
  for (const dy of [-r * 0.42, -r * 0.21, r * 0.21, r * 0.42]) {
    const wBar = Math.abs(dy) > r * 0.3 ? r * 0.34 : r * 0.21;
    ctx.beginPath(); ctx.moveTo(-wBar, pitchPx + dy); ctx.lineTo(wBar, pitchPx + dy); ctx.stroke();
  }
  ctx.restore();
  ctx.strokeStyle = needleCol;
  ctx.lineWidth = 3.2;
  ctx.beginPath();
  ctx.moveTo(cx - r * 0.45, cy); ctx.lineTo(cx - r * 0.14, cy); ctx.lineTo(cx - r * 0.14, cy + 5);
  ctx.moveTo(cx + r * 0.45, cy); ctx.lineTo(cx + r * 0.14, cy); ctx.lineTo(cx + r * 0.14, cy + 5);
  ctx.stroke();
  ctx.fillStyle = needleCol;
  ctx.beginPath(); ctx.arc(cx, cy, 3.2, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = bezelCol || '#9aa6b2';
  ctx.lineWidth = 3;
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.stroke();
}

function drawWarningLamp(ctx, x, y, label, active, onColor, offColor) {
  ctx.save();
  ctx.fillStyle = '#2b3036';
  ctx.beginPath(); ctx.arc(x, y, 13, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = active ? onColor : offColor;
  ctx.beginPath(); ctx.arc(x, y, 9.5, 0, Math.PI * 2); ctx.fill();
  if (active) {
    ctx.fillStyle = 'rgba(255,255,255,0.45)';
    ctx.beginPath(); ctx.arc(x - 2.5, y - 2.5, 3.2, 0, Math.PI * 2); ctx.fill();
  }
  ctx.strokeStyle = '#7c858e';
  ctx.lineWidth = 1.6;
  ctx.beginPath(); ctx.arc(x, y, 10, 0, Math.PI * 2); ctx.stroke();
  ctx.fillStyle = '#aeb8c0';
  ctx.font = 'bold 10px monospace';
  ctx.textAlign = 'center';
  ctx.fillText(label, x, y + 24);
  ctx.restore();
}

function drawDashCounter(ctx, x, y, w, h, label, valueText, color, activeGlow = false) {
  ctx.save();
  ctx.fillStyle = activeGlow ? '#281d0c' : '#0b1014';
  ctx.fillRect(x, y, w, h);
  ctx.strokeStyle = activeGlow ? '#ffb84d' : '#4a565e';
  ctx.lineWidth = 2;
  ctx.strokeRect(x, y, w, h);
  ctx.fillStyle = '#9aa8a0';
  ctx.font = 'bold 12px monospace';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, x + 10, y + h * 0.5 + 1);
  ctx.fillStyle = color;
  ctx.font = 'bold 18px monospace';
  ctx.textAlign = 'right';
  ctx.fillText(valueText, x + w - 10, y + h * 0.5 + 1);
  ctx.restore();
}

// Per-aircraft 3D dashboard styling & gauge layout (all 30 WWII aircraft)
const DASHBOARD_LAYOUTS = {
  horten: {
    ias: [110, 97, 71], hor: [294, 97, 71], alt: [478, 97, 71], vsi: [658, 97, 67],
    hdg: [110, 278, 63], pwr: [280, 278, 63], temp: [442, 278, 62], g: [592, 278, 56],
    lamps: [704, 224, 273, 322]
  },
  // Classic RAF Blind-Flying 6-Pack (IAS, Horizon, VSI / HDG, ALT, G) + right engine wing
  raf6pack: {
    ias:  [104, 96, 65], hor:  [280, 96, 68], vsi:  [456, 96, 64], alt:  [646, 96, 66],
    hdg:  [104, 286, 56], g:   [256, 286, 55], pwr: [408, 286, 56], temp: [558, 286, 55],
    lamps: [686, 238, 286, 334]
  },
  // Classic Luftwaffe asymmetric cockpit (IAS left, Horizon center-left, ALT center-right, VSI right)
  lwStep: {
    ias:  [106, 96, 66], hor:  [292, 96, 69], alt:  [478, 96, 66], vsi:  [656, 96, 64],
    pwr:  [106, 286, 56], hdg: [256, 286, 56], temp:[408, 286, 56], g:   [558, 286, 55],
    lamps: [686, 238, 286, 334]
  },
  // USAAF / US Navy flight cluster left, engine & G cluster below
  usaRow: {
    ias:  [108, 96, 67], alt:  [292, 96, 67], hor:  [478, 96, 69], vsi:  [658, 96, 64],
    hdg:  [108, 286, 56], pwr: [258, 286, 56], temp:[408, 286, 56], g:   [558, 286, 55],
    lamps: [686, 238, 286, 334]
  },
  // Twin-engine wide layout (prominent dual-needle L·R Power gauge in lower center)
  twinWide: {
    ias:  [104, 96, 66], hor:  [288, 96, 68], alt:  [472, 96, 66], vsi:  [654, 96, 64],
    hdg:  [104, 286, 55], pwr: [272, 286, 60], temp:[436, 286, 55], g:   [578, 286, 53],
    lamps: [692, 238, 286, 334]
  },
  // VVS & Japanese compact centered-horizon arrangement
  vvsJp: {
    vsi:  [104, 96, 64], ias:  [284, 96, 67], hor:  [468, 96, 68], alt:  [652, 96, 66],
    hdg:  [108, 286, 56], g:   [258, 286, 55], pwr: [408, 286, 56], temp: [558, 286, 55],
    lamps: [686, 238, 286, 334]
  }
};

const VVS_LABELS = { ias: 'СКОР', alt: 'ВЫС', vsi: 'ВАР', hdg: 'КУРС', pwr: 'МОЩ', g: 'G', temp: 'Т°C' };
const JP_LABELS  = { ias: 'KT/H', alt: 'ALT', vsi: 'CLB', hdg: 'HDG', pwr: 'PWR', g: 'G', temp: 'CYL°' };

const DASHBOARD_CONFIGS = {
  // RAF
  spitfire:    { plate: 'SPITFIRE Mk.IX',  layout: 'raf6pack', trim: 'rafBox',  panelBg: '#485b44', subBg: '#141816', accent: '#7c9674', dialText: '#f2f4e6', needle: '#ffd45a' },
  hurricane:   { plate: 'HURRICANE IIc',   layout: 'raf6pack', trim: 'wood',    panelBg: '#4f5242', subBg: '#191a16', accent: '#8e8664', dialText: '#f4ecd4', needle: '#f0c258', dialFace: '#141310' },
  tempest:     { plate: 'TEMPEST Mk.V',    layout: 'raf6pack', trim: 'rivets',  panelBg: '#2c3832', subBg: '#111615', accent: '#628a74', dialText: '#dff8ea', needle: '#7ef0b4' },
  typhoon:     { plate: 'TYPHOON Mk.IB',   layout: 'raf6pack', trim: 'armor',   panelBg: '#344038', subBg: '#141917', accent: '#c9a646', dialText: '#eef0dc', needle: '#ffbe48' },
  mosquito:    { plate: 'MOSQUITO FB.VI',  layout: 'twinWide', trim: 'wood',    panelBg: '#3e4d3b', subBg: '#171b16', accent: '#9e845c', dialText: '#f0ecd8', needle: '#ffd264' },
  beaufighter: { plate: 'BEAUFIGHTER X',   layout: 'twinWide', trim: 'armor',   panelBg: '#2e3838', subBg: '#131819', accent: '#68828a', dialText: '#e4eef0', needle: '#f2ba4e' },
  meteor:      { plate: 'METEOR F.MK.III', layout: 'twinWide', trim: 'highAlt', panelBg: '#26342c', subBg: '#111814', accent: '#56d0b8', dialText: '#e2faef', needle: '#72f0d4', pwrLabel: 'TURB' },
  // USAAF / US Navy
  p51:         { plate: 'P-51D MUSTANG',   layout: 'usaRow',   trim: 'hazard',  panelBg: '#171c19', subBg: '#101412', accent: '#d4aa24', dialText: '#d4f6e4', needle: '#6cf0b8' },
  p47:         { plate: 'P-47D JUG',       layout: 'usaRow',   trim: 'armor',   panelBg: '#2b3a28', subBg: '#141814', accent: '#d48a34', dialText: '#eef4dc', needle: '#ffad44', pwrLabel: 'BOOST' },
  corsair:     { plate: 'F4U-1D CORSAIR',  layout: 'usaRow',   trim: 'navy',    panelBg: '#1b2a2e', subBg: '#0f171a', accent: '#5894b2', dialText: '#e2f4ff', needle: '#8ce2ff' },
  hellcat:     { plate: 'F6F-5 HELLCAT',   layout: 'usaRow',   trim: 'navy',    panelBg: '#192634', subBg: '#0e151e', accent: '#64a2cc', dialText: '#e6f4ff', needle: '#92dcff' },
  p39:         { plate: 'P-39Q AIRACOBRA', layout: 'usaRow',   trim: 'hazard',  panelBg: '#262e24', subBg: '#131812', accent: '#e0b83a', dialText: '#eef6e0', needle: '#ffd456' },
  p38:         { plate: 'P-38L LIGHTNING', layout: 'twinWide', trim: 'hazard',  panelBg: '#252e2b', subBg: '#121716', accent: '#9cb0b8', dialText: '#daf8ea', needle: '#72f4bc' },
  a36:         { plate: 'A-36A APACHE',    layout: 'usaRow',   trim: 'hazard',  panelBg: '#363b29', subBg: '#171a13', accent: '#d8b436', dialText: '#f2f0d4', needle: '#ffd452' },
  // Luftwaffe
  bf109:       { plate: 'Bf 109 G-6',      layout: 'lwStep',   trim: 'rivets',  panelBg: '#1f242a', subBg: '#14181d', accent: '#d9c74a', dialText: '#f0ead8', needle: '#ffcf54' },
  fw190:       { plate: 'Fw 190 A-8',      layout: 'lwStep',   trim: 'hood',    panelBg: '#23282e', subBg: '#15191f', accent: '#e0c03e', dialText: '#f2ebd6', needle: '#ffba42' },
  fw190d9:     { plate: 'Fw 190 D-9',      layout: 'lwStep',   trim: 'hood',    panelBg: '#23282e', subBg: '#15191f', accent: '#e0c03e', dialText: '#f2ebd6', needle: '#ffba42' },
  ta152:       { plate: 'Ta 152 H-1',      layout: 'lwStep',   trim: 'highAlt', panelBg: '#1c242b', subBg: '#11171e', accent: '#56b4e6', dialText: '#e2f4ff', needle: '#72d8ff' },
  me262:       { plate: 'Me 262 A-1a',     layout: 'twinWide', trim: 'highAlt', panelBg: '#151c24', subBg: '#0d131a', accent: '#48c8f0', dialText: '#d4f4ff', needle: '#66e4ff', pwrLabel: 'TURB' },
  ho229:       { plate: 'Ho 229 V3',       layout: 'horten', trim: 'horten', panelBg: '#343939', subBg: '#202324', accent: '#c4bfab', dialText: '#f0ecd8', needle: '#ffe9bb', pwrLabel: 'TURB' },
  he162:       { plate: 'He 162 A-2',      layout: 'lwStep',   trim: 'wood',    panelBg: '#2b2824', subBg: '#15181c', accent: '#b89464', dialText: '#dff2ff', needle: '#6ee0ff', pwrLabel: 'TURB' },
  me410:       { plate: 'Me 410 A-1',      layout: 'twinWide', trim: 'rivets',  panelBg: '#22282a', subBg: '#14191c', accent: '#c8b444', dialText: '#efe8d4', needle: '#f5c84e' },
  hs129:       { plate: 'Hs 129 B-2',      layout: 'twinWide', trim: 'armor',   panelBg: '#2a2e30', subBg: '#16191b', accent: '#e0b832', dialText: '#f2e8cc', needle: '#ffaa38' },
  // VVS (UdSSR)
  yak3:        { plate: 'Як-3',            layout: 'vvsJp',    trim: 'rivets',  panelBg: '#3c5464', subBg: '#1b2832', accent: '#c8342c', dialText: '#f4f8fc', needle: '#ffffff', labels: VVS_LABELS },
  yak9t:       { plate: 'Як-9Т · 37мм',    layout: 'vvsJp',    trim: 'armor',   panelBg: '#314454', subBg: '#16212a', accent: '#e03e32', dialText: '#f6f8fc', needle: '#ffdf78', labels: VVS_LABELS },
  yak9u:       { plate: 'Як-9У',           layout: 'vvsJp',    trim: 'highAlt', panelBg: '#466272', subBg: '#1c2b35', accent: '#80d4f0', dialText: '#f2faff', needle: '#a8f0ff', labels: VVS_LABELS },
  la7:         { plate: 'Ла-7',            layout: 'vvsJp',    trim: 'hood',    panelBg: '#414f58', subBg: '#1a2228', accent: '#d64438', dialText: '#f6f4ec', needle: '#ffda68', labels: VVS_LABELS },
  la5fn:       { plate: 'Ла-5ФН',          layout: 'vvsJp',    trim: 'wood',    panelBg: '#464e50', subBg: '#1c2123', accent: '#a88456', dialText: '#f2eee0', needle: '#f6d470', labels: VVS_LABELS },
  il2:         { plate: 'Ил-2 Штурмовик',  layout: 'vvsJp',    trim: 'armor',   panelBg: '#334236', subBg: '#172019', accent: '#c8a846', dialText: '#f0f2e6', needle: '#ffca54', labels: VVS_LABELS },
  mig3:        { plate: 'МиГ-3',           layout: 'vvsJp',    trim: 'highAlt', panelBg: '#344c5e', subBg: '#16222c', accent: '#72c8ee', dialText: '#eef8ff', needle: '#a4e8ff', labels: VVS_LABELS },
  // Japan (IJN / IJA)
  zero:        { plate: 'A6M5 零戦',       layout: 'vvsJp',    trim: 'rivets',  panelBg: '#283825', subBg: '#141c13', accent: '#c89e44', dialText: '#f5e8c2', needle: '#f2c852', labels: JP_LABELS, dialFace: '#121610' },
  ki84:        { plate: 'Ki-84 疾風',      layout: 'vvsJp',    trim: 'hood',    panelBg: '#343323', subBg: '#181811', accent: '#d04a38', dialText: '#f6ebd0', needle: '#ffbe4a', labels: JP_LABELS, dialFace: '#14130f' },
  ki61:        { plate: 'Ki-61 飛燕',      layout: 'lwStep',   trim: 'rivets',  panelBg: '#243028', subBg: '#131915', accent: '#5898c4', dialText: '#eef2dc', needle: '#ffd05c', labels: JP_LABELS },
  n1k1:        { plate: 'N1K1-J 紫電',     layout: 'vvsJp',    trim: 'navy',    panelBg: '#1e3028', subBg: '#101a16', accent: '#48b88a', dialText: '#e6f5ea', needle: '#7ef0b8', labels: JP_LABELS },
  ki44:        { plate: 'Ki-44 鍾馗',      layout: 'vvsJp',    trim: 'highAlt', panelBg: '#2e3324', subBg: '#161912', accent: '#e0a838', dialText: '#f6e8c4', needle: '#ffc848', labels: JP_LABELS },
  ki51:        { plate: 'Ki-51 九九襲',    layout: 'vvsJp',    trim: 'wood',    panelBg: '#3b3626', subBg: '#1a1811', accent: '#b89448', dialText: '#f2e4bc', needle: '#e8b848', labels: JP_LABELS, dialFace: '#16140e' },
  ki45:        { plate: 'Ki-45 屠龍',      layout: 'twinWide', trim: 'rivets',  panelBg: '#2c3426', subBg: '#151912', accent: '#cc9838', dialText: '#f4ebd0', needle: '#ffc84c', labels: JP_LABELS, dialFace: '#141610' }
};

function updateCockpitInstruments(cockpit, plane) {
  const ctx = cockpit.dashCtx;
  const pal = cockpit.pal || COCKPIT_PALETTES.lw;
  const cfg = DASHBOARD_CONFIGS[plane.spec.id] || DASHBOARD_CONFIGS.bf109;
  const lay = DASHBOARD_LAYOUTS[cfg.layout] || DASHBOARD_LAYOUTS.lwStep;
  const lbl = cfg.labels || pal.labels;
  const bz = pal.bezels || {};
  const dialText = cfg.dialText || pal.dialText;
  const needle = cfg.needle || pal.needle;
  const dialFace = cfg.dialFace || '#0e1215';

  // 1. Aircraft-specific backing plate & trim architecture
  ctx.fillStyle = cfg.panelBg || pal.panelBg;
  ctx.fillRect(0, 0, 768, 384);

  if (cfg.trim === 'horten') {
    ctx.fillStyle = cfg.subBg;
    ctx.fillRect(22, 20, 724, 155);
    ctx.fillRect(22, 207, 635, 142);
    ctx.fillRect(671, 201, 67, 150);
    for (const x of [16, 752]) for (const y of [16, 191, 368]) {
      ctx.fillStyle = '#92928c';
      ctx.beginPath(); ctx.arc(x, y, 4, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#333';
      ctx.fillRect(x - 3, y - 1, 6, 2);
    }
  } else if (cfg.trim === 'rafBox') {
    // Classic RAF black "Blind-Flying 6-Pack" raised center sub-panel
    ctx.fillStyle = cfg.subBg;
    ctx.fillRect(22, 16, 524, 352);
    ctx.strokeStyle = cfg.accent;
    ctx.lineWidth = 3;
    ctx.strokeRect(22, 16, 524, 352);
  } else if (cfg.trim === 'hood') {
    // Stepped upper instrument hood (Fw 190 / La-7 / Ki-84)
    ctx.fillStyle = cfg.subBg;
    ctx.fillRect(26, 14, 716, 162);
    ctx.strokeStyle = cfg.accent;
    ctx.lineWidth = 2;
    ctx.strokeRect(26, 14, 716, 162);
  } else if (cfg.trim === 'wood') {
    // Wood/plywood side trim (He 162 / Hurricane / Mosquito / La-5FN / Ki-51)
    ctx.fillStyle = '#4a3622';
    ctx.fillRect(0, 0, 22, 384);
    ctx.fillRect(746, 0, 22, 384);
    ctx.fillStyle = cfg.subBg;
    ctx.fillRect(26, 16, 716, 352);
  } else if (cfg.trim === 'armor') {
    // Heavy bolted armor frame (Il-2 / Hs 129 / P-47 / Typhoon / Beaufighter / Yak-9T)
    ctx.fillStyle = cfg.subBg;
    ctx.fillRect(22, 18, 724, 348);
    ctx.strokeStyle = '#5c666a';
    ctx.lineWidth = 5;
    ctx.strokeRect(14, 12, 740, 360);
    ctx.fillStyle = '#8a9498';
    for (let rx = 26; rx <= 742; rx += 56) {
      ctx.beginPath(); ctx.arc(rx, 14, 2.5, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(rx, 370, 2.5, 0, Math.PI * 2); ctx.fill();
    }
  } else if (cfg.trim === 'hazard') {
    // USAAF yellow/black hazard stripe along lower instrument edge
    ctx.fillStyle = '#d4aa24';
    ctx.fillRect(10, 370, 748, 8);
    ctx.fillStyle = '#141618';
    for (let sx = 10; sx < 758; sx += 28) ctx.fillRect(sx, 370, 14, 8);
  } else if (cfg.trim === 'navy' || cfg.trim === 'highAlt') {
    // Subtle recessed center panel with high-alt / naval accent trim
    ctx.fillStyle = cfg.subBg;
    ctx.fillRect(20, 16, 728, 352);
    ctx.strokeStyle = cfg.accent;
    ctx.lineWidth = 2;
    ctx.strokeRect(20, 16, 728, 352);
  } else {
    // Clean riveted metal surround
    ctx.fillStyle = cfg.subBg;
    ctx.fillRect(20, 16, 728, 352);
  }

  ctx.strokeStyle = 'rgba(255,255,255,0.14)';
  ctx.lineWidth = 2.5;
  ctx.strokeRect(8, 8, 752, 368);

  // Riveted aircraft type nameplate (top-center)
  ctx.save();
  ctx.fillStyle = '#101418';
  ctx.fillRect(300, 3, 168, 17);
  ctx.strokeStyle = cfg.accent || '#7c868e';
  ctx.lineWidth = 1.4;
  ctx.strokeRect(300, 3, 168, 17);
  ctx.fillStyle = cfg.accent || '#d8d4c4';
  ctx.font = 'bold 11px monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(cfg.plate, 384, 12);
  ctx.restore();

  // --- FLIGHT & ENGINE INSTRUMENTS (positioned per aircraft layout) ---
  const kmh = Math.round(plane.speed * 3.6);
  const speedAngle = speed => Math.PI * (-1.25 + 1.5 * Math.min(1, speed / (plane.spec.maxSpeed * 1.26)));
  const stall = speedAngle(plane.stallReference);
  const cruiseEnd = speedAngle(plane.spec.maxSpeed);
  const overspeed = speedAngle(plane.spec.maxSpeed * 1.12);
  drawAnalogGauge(ctx, lay.ias[0], lay.ias[1], lay.ias[2], lbl.ias, kmh + '', speedAngle(plane.speed), plane.stallAmount > 0.4 || plane.speed > plane.spec.maxSpeed * 1.12, [
    { start: speedAngle(0), end: stall, color: '#f28556' },
    { start: stall, end: cruiseEnd, color: '#46786a' },
    { start: Math.max(stall, speedAngle(plane.spec.cornerMin)), end: Math.max(stall, speedAngle(plane.spec.cornerMax)), color: '#83ee93' },
    { start: cruiseEnd, end: overspeed, color: '#ffc758' },
    { start: overspeed, end: Math.PI * 0.25, color: '#ff5544' }
  ], bz.ias, dialText, needle, dialFace);

  const vsi = plane.vel ? plane.vel.y : 0;
  const vsiAng = Math.PI + Math.max(-1, Math.min(1, vsi / 35)) * (Math.PI * 0.72);
  drawAnalogGauge(ctx, lay.vsi[0], lay.vsi[1], lay.vsi[2], lbl.vsi, (vsi >= 0 ? '+' : '') + vsi.toFixed(1), vsiAng, vsi < (plane.gearDown ? -10 : -28), null, bz.vsi, dialText, needle, dialFace);

  const alt = Math.max(0, Math.round(plane.pos.y));
  const altAng = -Math.PI / 2 + ((alt % 1000) / 1000) * Math.PI * 2;
  drawAnalogGauge(ctx, lay.alt[0], lay.alt[1], lay.alt[2], lbl.alt, alt + 'm', altAng, !plane.gearDown && !plane.onGround && alt < 120, null, bz.alt, dialText, needle, dialFace);

  drawHorizonGauge(ctx, lay.hor[0], lay.hor[1], lay.hor[2], plane, bz.alt || cfg.accent, needle);

  // --- MIDDLE STRIP: Mechanical Ammo Counters (MG, Cannon, optional Rear Gunner) ---
  const infAmmo = (typeof inputOpts !== 'undefined' && inputOpts.infiniteAmmo) ||
    (typeof gameMode !== 'undefined' && gameMode === 'practice');
  const hasMG = plane.spec.mgAmmo > 0;
  const hasCn = plane.spec.cannonAmmo > 0;
  const hasRear = !!plane.spec.rearGun && (typeof gameMode === 'undefined' || gameMode !== 'practice');
  const mgTxt = hasMG ? (infAmmo ? '∞' : String(plane.mgAmmo)) : '—';
  const cnTxt = hasCn ? (infAmmo ? '∞' : String(plane.cannonAmmo)) : '—';
  const ammoColor = (cur, max) => !max ? '#6a747c' : infAmmo ? dialText
    : cur <= 0 ? '#ff5544' : cur <= max * 0.2 ? '#ffb84d' : dialText;
  const cnLabel = (typeof currentLang !== 'undefined' && currentLang === 'en') ? 'CANNON' : 'KANONE';
  const rearLabel = (typeof L === 'function' && L().rearLabel) ? L().rearLabel.toUpperCase() : 'REAR';

  const stripY = 176, stripH = 34;
  if (plane.spec.flyingWing) {
    drawDashCounter(ctx, 245, 177, 278, 29, 'MK 108', cnTxt, ammoColor(plane.cannonAmmo, plane.spec.cannonAmmo));
  } else if (hasRear) {
    const rearFire = plane.rearFlash > 0;
    const rearVal = `${rearFire ? (typeof L === 'function' ? L().rearFire : 'FIRE') : 'AUTO'} · ${infAmmo ? '∞' : plane.rearAmmo}`;
    const rearCol = rearFire ? '#ffb84d' : (!plane.rearAmmo && !infAmmo ? '#ff5544' : dialText);
    drawDashCounter(ctx, 36,  stripY, 210, stripH, 'MG',      mgTxt,   ammoColor(plane.mgAmmo, plane.spec.mgAmmo));
    drawDashCounter(ctx, 266, stripY, 210, stripH, cnLabel,   cnTxt,   ammoColor(plane.cannonAmmo, plane.spec.cannonAmmo));
    drawDashCounter(ctx, 496, stripY, 236, stripH, rearLabel, rearVal, rearCol, rearFire);
  } else {
    drawDashCounter(ctx, 96,  stripY, 268, stripH, 'MG',    mgTxt, ammoColor(plane.mgAmmo, plane.spec.mgAmmo));
    drawDashCounter(ctx, 404, stripY, 268, stripH, cnLabel, cnTxt, ammoColor(plane.cannonAmmo, plane.spec.cannonAmmo));
  }

  // --- LOWER ROW: Compass, Power (dual L/R needles on twins!), G-Meter, Temp + Lamps ---
  _fwd.set(0, 0, -1).applyQuaternion(plane.quat);
  const hdgDeg = ((Math.round(Math.atan2(_fwd.x, -_fwd.z) * 180 / Math.PI) % 360) + 360) % 360;
  const hdgAng = -Math.PI / 2 + (hdgDeg * Math.PI) / 180;
  drawAnalogGauge(ctx, lay.hdg[0], lay.hdg[1], lay.hdg[2], lbl.hdg, String(hdgDeg).padStart(3, '0') + '°', hdgAng, false, null, bz.hdg, dialText, needle, dialFace);

  const pwrLabel = cfg.pwrLabel || lbl.pwr || 'PWR';
  if (plane.isTwin) {
    const outL = plane.effThrottle * Math.max(0, plane.parts.engineL) / 100;
    const outR = plane.effThrottle * Math.max(0, plane.parts.engineR) / 100;
    const angL = Math.PI * (-1.25 + 1.5 * outL / plane.spec.wepMult);
    const angR = Math.PI * (-1.25 + 1.5 * outR / plane.spec.wepMult);
    const twinTxt = `${Math.round(outL * 100)}·${Math.round(outR * 100)}`;
    drawAnalogGauge(ctx, lay.pwr[0], lay.pwr[1], lay.pwr[2], pwrLabel + ' L·R', twinTxt, angL,
      !plane.enginePower || plane.parts.engineL <= 0 || plane.parts.engineR <= 0 || plane.wep, [
        { start: Math.PI * (-1.25 + 1.5 / plane.spec.wepMult), end: Math.PI * 0.25, color: 'rgba(240,70,50,0.75)' }
      ], bz.rpm, dialText, needle, dialFace, angR);
  } else {
    const output = plane.effThrottle * plane.enginePower;
    const thrAng = Math.PI * (-1.25 + 1.5 * output / plane.spec.wepMult);
    drawAnalogGauge(ctx, lay.pwr[0], lay.pwr[1], lay.pwr[2], pwrLabel, Math.round(output * 100) + '%', thrAng, !plane.enginePower || plane.wep, [
      { start: Math.PI * (-1.25 + 1.5 / plane.spec.wepMult), end: Math.PI * 0.25, color: 'rgba(240,70,50,0.75)' }
    ], bz.rpm, dialText, needle, dialFace);
  }

  const gAng = -Math.PI / 2 + Math.max(-1, Math.min(1, (plane.gForce - 1) / 7)) * Math.PI * 0.8;
  drawAnalogGauge(ctx, lay.g[0], lay.g[1], lay.g[2], lbl.g, plane.gForce.toFixed(1), gAng, Math.abs(plane.gForce) > Math.min(5.5, plane.wingGLimit), [
    { start: Math.PI * (-0.5 + (plane.wingGLimit - 1) / 7 * 0.8), end: Math.PI * 0.3, color: 'rgba(240,70,50,0.75)' }
  ], bz.g, dialText, needle, dialFace);

  const tAng = -Math.PI * 0.75 + Math.max(0, Math.min(1, (plane.engineTemp - 40) / 85)) * Math.PI * 1.5;
  drawAnalogGauge(ctx, lay.temp[0], lay.temp[1], lay.temp[2], lbl.temp, Math.round(plane.engineTemp) + '°', tAng, plane.engineTemp > 105, [
    { start: Math.PI * 0.42, end: Math.PI * 0.75, color: 'rgba(240,65,45,0.80)' }
  ], bz.temp, dialText, needle, dialFace);

  // Status & Warning Lamp Bank
  const [lx, ly1, ly2, ly3] = lay.lamps;
  drawWarningLamp(ctx, lx, ly1, 'STALL', plane.stallAmount > 0.4, '#ff2e22', '#2e1515');
  drawWarningLamp(ctx, lx, ly2, 'WEP',   !!plane.wep,           '#ffaa22', '#2d2414');
  drawWarningLamp(ctx, lx, ly3, plane.spec.autoCombatFlaps ? 'A-FLP' : 'FLAPS', !!(plane.flaps || plane.combatFlaps), '#38d868', '#152b1c');

  // --- LOWER STATUS STRIP: Runway / Approach Guide (only when on runway or final approach) ---
  if (typeof computeRunwayGuide === 'function' && typeof getTerrainHeight === 'function') {
    const agl = Math.max(0, plane.pos.y - Math.max(0, getTerrainHeight(plane.pos.x, plane.pos.z)) - 2.5);
    const guide = computeRunwayGuide(plane, agl);
    if (guide) {
      ctx.save();
      ctx.fillStyle = 'rgba(7, 13, 18, 0.92)';
      ctx.fillRect(36, 350, 696, 24);
      const gColor = guide.state === 'ok' ? '#87f3ad'
        : guide.state === 'caution' ? '#ffd479'
        : guide.state === 'danger' ? '#ff8878' : '#a0e8ff';
      ctx.strokeStyle = gColor;
      ctx.lineWidth = 1.5;
      ctx.strokeRect(36, 350, 696, 24);
      ctx.fillStyle = gColor;
      ctx.font = 'bold 14px monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(guide.text, 384, 363);
      ctx.restore();
    }
  }

  cockpit.dashTex.needsUpdate = true;
}
