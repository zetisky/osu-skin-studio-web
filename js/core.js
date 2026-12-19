// Core domain model: 24 slots, competitive hideables, border config,
// osu!lazer MainHUDComponents.json math, and skin.ini parser/patcher.

export const APP_NAME = 'osu! Skin Studio Web';
export const IMG_EXT = new Set(['.png', '.jpg', '.jpeg']);
export const SND_EXT = new Set(['.wav', '.mp3', '.ogg']);
export const DEFAULT_COMBOS = [
  [255, 192, 0],
  [0, 202, 0],
  [18, 124, 255],
  [242, 24, 57],
];

export const SLOTS = [
  { key: 'hitcircle', label: 'Hit Circle', kind: 'image', group: 'Hit Objects', pattern: /^hitcircle(-\d+)?$/, preview: 'hitcircle', primary: 'hitcircle' },
  { key: 'hitcircleoverlay', label: 'Hit Circle Overlay', kind: 'image', group: 'Hit Objects', pattern: /^hitcircleoverlay(-\d+)?$/, preview: 'hitcircleoverlay', primary: 'hitcircleoverlay' },
  { key: 'approachcircle', label: 'Approach Circle', kind: 'image', group: 'Hit Objects', pattern: /^approachcircle$/, preview: 'approachcircle', primary: 'approachcircle' },
  { key: 'followpoint', label: 'Follow Points', kind: 'image', group: 'Hit Objects', pattern: /^followpoint(-\d+)?$/, preview: 'followpoint-0', primary: null },
  { key: 'spinner', label: 'Spinner', kind: 'image', group: 'Hit Objects', pattern: /^spinner-.+$/, preview: 'spinner-circle', primary: null },
  { key: 'cursor', label: 'Cursor', kind: 'image', group: 'Cursor', pattern: /^cursor(middle)?$/, preview: 'cursor', primary: 'cursor' },
  { key: 'cursortrail', label: 'Cursor Trail', kind: 'image', group: 'Cursor', pattern: /^cursortrail$/, preview: 'cursortrail', primary: 'cursortrail' },
  { key: 'sliderb', label: 'Slider Ball', kind: 'image', group: 'Sliders', pattern: /^sliderb(\d+|-nd|-spec)?$/, preview: 'sliderb0', primary: 'sliderb0' },
  { key: 'sliderfollow', label: 'Slider Follow Circle', kind: 'image', group: 'Sliders', pattern: /^sliderfollowcircle(-\d+)?$/, preview: 'sliderfollowcircle', primary: 'sliderfollowcircle' },
  { key: 'slidertick', label: 'Slider Ticks', kind: 'image', group: 'Sliders', pattern: /^(sliderscorepoint|sliderpoint(10|30))$/, preview: 'sliderscorepoint', primary: null },
  { key: 'reversearrow', label: 'Slider Reverse Arrow', kind: 'image', group: 'Sliders', pattern: /^reversearrow$/, preview: 'reversearrow', primary: 'reversearrow' },
  { key: 'results', label: 'Results Screen', kind: 'image', group: 'Screens', pattern: /^ranking-.+$/, preview: 'ranking-panel', primary: null },
  { key: 'hitsounds', label: 'Hitsounds', kind: 'sound', group: 'Sounds', pattern: /^(normal|soft|drum)-(hitnormal|hitwhistle|hitfinish|hitclap|slidertick|sliderslide|sliderwhistle)\d*$/, preview: 'normal-hitnormal', primary: null },
  { key: 'nightcore', label: 'Nightcore Sounds', kind: 'sound', group: 'Sounds', pattern: /^nightcore-.+$/, preview: 'nightcore-kick', primary: null },
  { key: 'spinnersounds', label: 'Spinner Sounds', kind: 'sound', group: 'Sounds', pattern: /^spinner(spin|bonus)$/, preview: 'spinnerspin', primary: null },
  { key: 'combobreak', label: 'Combo Break', kind: 'sound', group: 'Sounds', pattern: /^combobreak$/, preview: 'combobreak', primary: 'combobreak' },
  { key: 'applause', label: 'Applause', kind: 'sound', group: 'Sounds', pattern: /^applause$/, preview: 'applause', primary: 'applause' },
  { key: 'welcome', label: 'Welcome', kind: 'sound', group: 'Sounds', pattern: /^welcome$/, preview: 'welcome', primary: 'welcome' },
  { key: 'fail', label: 'Fail', kind: 'sound', group: 'Sounds', pattern: /^failsound$/, preview: 'failsound', primary: 'failsound' },
  { key: 'pauseretry', label: 'Pause Retry Click', kind: 'sound', group: 'Sounds', pattern: /^pause-retry-click$/, preview: 'pause-retry-click', primary: 'pause-retry-click' },
  { key: 'hitnumbers', label: 'Hit Circle Numbers', kind: 'image', group: 'HUD', pattern: /^default-\d$/, preview: 'default-1', primary: null },
  { key: 'scorenumbers', label: 'Score & Combo Numbers', kind: 'image', group: 'HUD', pattern: /^score-(\d|comma|dot|percent|x)$/, preview: 'score-1', primary: null },
  { key: 'combonumbers', label: 'Combo Numbers (separado)', kind: 'image', group: 'HUD', pattern: /^combo-(\d|x)$/, preview: 'combo-1', primary: null },
  { key: 'hitresults', label: 'Hit Results (300/100/50/miss)', kind: 'image', group: 'HUD', pattern: /^hit(0|50|100|300)(k|g)?(-\d+)?$/, preview: 'hit300', primary: null },
  { key: 'healthbar', label: 'Health Bar', kind: 'image', group: 'HUD', pattern: /^scorebar-(bg|colour(-\d+)?|marker|ki|kidanger|kidanger2)$/, preview: 'scorebar-bg', primary: null },
];

export const SLOT_BY_KEY = Object.fromEntries(SLOTS.map((s) => [s.key, s]));
export const SLOT_GROUPS = ['Hit Objects', 'Cursor', 'Sliders', 'Screens', 'Sounds', 'HUD'];
export const SOUND_KEYS = SLOTS.filter((s) => s.kind === 'sound').map((s) => s.key);
export const CURSOR_KEYS = ['cursor', 'cursortrail'];

export function baseNameOf(filename) {
  const slash = Math.max(filename.lastIndexOf('/'), filename.lastIndexOf('\\'));
  return slash >= 0 ? filename.slice(slash + 1) : filename;
}

export function splitStemExt(filename) {
  const base = baseNameOf(filename).toLowerCase();
  const dot = base.lastIndexOf('.');
  if (dot < 0) return { stem: base, ext: '' };
  return { stem: base.slice(0, dot), ext: base.slice(dot) };
}

export function isHdName(filename) {
  const { stem } = splitStemExt(filename);
  return stem.endsWith('@2x');
}

export function slotFor(filename) {
  if (filename.includes('/')) return null; // ignore nested subfolders for top-level slot matching
  const { stem, ext } = splitStemExt(filename);
  let kind = null;
  let cleanStem = stem;
  if (IMG_EXT.has(ext)) {
    kind = 'image';
    if (stem.endsWith('@2x')) cleanStem = stem.slice(0, -3);
  } else if (SND_EXT.has(ext)) {
    kind = 'sound';
  } else {
    return null;
  }
  for (const s of SLOTS) {
    if (s.kind === kind && s.pattern.test(cleanStem)) return s;
  }
  return null;
}

export function groupFileMap(filesMap) {
  const groups = new Map();
  for (const [key, blob] of filesMap.entries()) {
    const s = slotFor(key);
    if (!s) continue;
    if (!groups.has(s.key)) groups.set(s.key, new Map());
    groups.get(s.key).set(key, blob);
  }
  return groups;
}

export function pickPreviewFile(slotKey, filesMap) {
  const slot = SLOT_BY_KEY[slotKey];
  if (!slot || !filesMap || filesMap.size === 0) return null;
  const cands = [];
  for (const [name, blob] of filesMap.entries()) {
    const { stem } = splitStemExt(name);
    const hd = stem.endsWith('@2x');
    const base = hd ? stem.slice(0, -3) : stem;
    let rank = 2;
    if (base === slot.preview) rank = 0;
    else if (base.startsWith(slot.preview)) rank = 1;
    cands.push({ name, blob, rank, hd });
  }
  cands.sort((a, b) => (a.rank - b.rank) || ((b.hd ? 1 : 0) - (a.hd ? 1 : 0)) || a.name.localeCompare(b.name));
  return cands[0] || null;
}

export function pickPreviewAudio(slotKey, filesMap) {
  if (!filesMap || filesMap.size === 0) return null;
  if (slotKey === 'hitsounds') {
    for (const sample of ['normal', 'soft', 'drum']) {
      for (const [name, blob] of filesMap.entries()) {
        const { stem } = splitStemExt(name);
        if (stem === `${sample}-hitnormal`) return { name, blob };
      }
    }
  }
  return pickPreviewFile(slotKey, filesMap);
}

// --------------------------------------------------------------------------
// Competitive helpers
// --------------------------------------------------------------------------
export const HIDEABLE = [
  {
    key: 'sliderend',
    label: 'Círculos no final do slider',
    desc: 'Esconde sliderendcircle.png e sliderendcircleoverlay.png para uma leitura mais limpa.',
    files: ['sliderendcircle.png', 'sliderendcircleoverlay.png'],
    defaultOn: true,
  },
  {
    key: 'cursorparticles',
    label: 'Partículas do cursor (estrelas)',
    desc: 'Remove as estrelas que caem do cursor em pausas e kiai (star2.png).',
    files: ['star2.png'],
    defaultOn: true,
  },
  {
    key: 'hitparticles',
    label: 'Partículas de acerto',
    desc: 'Oculta particle50/100/300 que explodem ao acertar notas.',
    files: ['particle50.png', 'particle100.png', 'particle300.png'],
    defaultOn: false,
  },
  {
    key: 'hitlighting',
    label: 'Brilho de acerto (hit lighting)',
    desc: 'Oculta o brilho atrás dos hit circles (lighting.png).',
    files: ['lighting.png'],
    defaultOn: false,
  },
  {
    key: 'comboburst',
    label: 'Combo bursts',
    desc: 'Oculta imagens laterais de combo burst (comboburst.png).',
    files: ['comboburst.png'],
    defaultOn: false,
  },
  {
    key: 'cursorsmoke',
    label: 'Fumaça do cursor (smoke)',
    desc: 'Oculta cursor-smoke.png desenhado ao segurar a tecla de smoke.',
    files: ['cursor-smoke.png'],
    defaultOn: false,
  },
  {
    key: 'healthfill',
    label: 'Preenchimento da barra de vida',
    desc: 'Oculta o preenchimento e estados piscantes da barra de vida.',
    files: ['scorebar-colour.png', 'scorebar-colour-0.png', 'scorebar-ki.png', 'scorebar-kidanger.png', 'scorebar-kidanger2.png'],
    defaultOn: false,
  },
  {
    key: 'countdown',
    label: 'Gráficos de contagem regressiva',
    desc: 'Oculta 3-2-1 / ready / go no início da música.',
    files: ['count1.png', 'count2.png', 'count3.png', 'ready.png', 'go.png'],
    defaultOn: false,
  },
];

export const HIDE_FILES = Object.fromEntries(HIDEABLE.map((h) => [h.key, h.files]));
export const DEFAULT_HIDDEN = new Set(HIDEABLE.filter((h) => h.defaultOn).map((h) => h.key));

// Valid 1x1 transparent PNG bytes
const TRANSPARENT_PNG_BYTES = new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
  0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
  0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01,
  0x08, 0x06, 0x00, 0x00, 0x00, 0x1f, 0x15, 0xc4, 0x89,
  0x00, 0x00, 0x00, 0x0d, 0x49, 0x44, 0x41, 0x54,
  0x78, 0x9c, 0x63, 0x00, 0x01, 0x00, 0x00, 0x05,
  0x00, 0x01, 0x0d, 0x0a, 0x2d, 0xb4,
  0x00, 0x00, 0x00, 0x00, 0x49, 0x45, 0x4e, 0x44,
  0xae, 0x42, 0x60, 0x82,
]);

export function transparentPngBlob() {
  return new Blob([TRANSPARENT_PNG_BYTES], { type: 'image/png' });
}

export function defaultBorder() {
  return {
    enabled: false,
    w: 1366,
    h: 786,
    x: 218,
    y: 34,
    rw: 930,
    rh: 727,
    style: 'full',
    thickness: 2,
    color: [64, 64, 72],
    opacity: 1.0,
    corner: 60,
    outside: 'solid',
    outside_color: [0, 0, 0],
    outside_opacity: 0.2,
    stripe: 10,
  };
}

// --------------------------------------------------------------------------
// osu!lazer HUD Layout (MainHUDComponents.json)
// --------------------------------------------------------------------------
export const STAGE = [1366.0, 768.0];
export const TYPE_SUFFIX = ', osu.Game, Version=2026.1204.0.0, Culture=neutral, PublicKeyToken=null';

export const HUD_TYPES = {
  LegacyScoreCounter: { label: 'Score counter', section: 'global', anchor: 33, origin: 33, pos: [0, 0], scale: 0.96, size: [260, 46] },
  LegacyAccuracyCounter: { label: 'Accuracy counter', section: 'global', anchor: 33, origin: 33, pos: [0, 33.6], scale: 0.576, size: [190, 46] },
  LegacySongProgress: { label: 'Song progress (legacy)', section: 'global', anchor: 33, origin: 34, pos: [-117.6, 48.9], scale: 1.0, size: [90, 28] },
  LegacyHealthDisplay: { label: 'Health bar', section: 'global', anchor: 9, origin: 9, pos: [0, 0], scale: 1.0, size: [330, 40] },
  ArgonSongProgress: { label: 'Song progress (bar)', section: 'global', anchor: 9, origin: 9, pos: [0, 0], scale: 0.5, size: [1366, 60] },
  LegacyPerformancePointsCounter: { label: 'PP counter', section: 'global', anchor: 9, origin: 9, pos: [19, 21], scale: 0.96, size: [140, 40] },
  FlowKeyCounterDisplay: { label: 'Key counter (flow)', section: 'global', anchor: 36, origin: 36, pos: [0, -34], scale: 0.6, size: [120, 200] },
  LegacyDefaultComboCounter: { label: 'Combo counter', section: 'osu', anchor: 12, origin: 12, pos: [0, 0], scale: 1.28, size: [170, 60] },
  LegacyKeyCounterDisplay: { label: 'Key counter (legacy)', section: 'osu', anchor: 34, origin: 33, pos: [0, -64], scale: 1.0, size: [96, 90] },
  SpectatorList: { label: 'Spectator list', section: 'osu', anchor: 12, origin: 12, pos: [10, -95], scale: 1.0, size: [75, 100] },
  DrawableGameplayLeaderboard: { label: 'Leaderboard', section: 'osu', anchor: 12, origin: 12, pos: [10, -280], scale: 1.0, size: [277, 300] },
  LegacyBarHitErrorMeter: { label: 'Hit error bar', section: 'osu', anchor: 20, origin: 20, pos: [0, 0], scale: 1.0, size: [250, 19.2] },
};

export const HUD_FULL = {
  LegacyScoreCounter: 'osu.Game.Skinning.LegacyScoreCounter',
  LegacyAccuracyCounter: 'osu.Game.Skinning.LegacyAccuracyCounter',
  LegacySongProgress: 'osu.Game.Skinning.LegacySongProgress',
  LegacyHealthDisplay: 'osu.Game.Skinning.LegacyHealthDisplay',
  ArgonSongProgress: 'osu.Game.Screens.Play.HUD.ArgonSongProgress',
  LegacyPerformancePointsCounter: 'osu.Game.Skinning.LegacyPerformancePointsCounter',
  FlowKeyCounterDisplay: 'osu.Game.Screens.Play.HUD.FlowKeyCounterDisplay',
  LegacyDefaultComboCounter: 'osu.Game.Skinning.LegacyDefaultComboCounter',
  LegacyKeyCounterDisplay: 'osu.Game.Skinning.LegacyKeyCounterDisplay',
  SpectatorList: 'osu.Game.Screens.Play.HUD.SpectatorList',
  DrawableGameplayLeaderboard: 'osu.Game.Screens.Play.HUD.DrawableGameplayLeaderboard',
  LegacyBarHitErrorMeter: 'osu.Game.Screens.Play.HUD.HitErrorMeters.LegacyBarHitErrorMeter',
};

export const DEFAULT_HUD = [
  'LegacyScoreCounter',
  'LegacyAccuracyCounter',
  'LegacyHealthDisplay',
  'LegacyDefaultComboCounter',
  'LegacyKeyCounterDisplay',
  'LegacyBarHitErrorMeter',
];

export function shortType(comp) {
  const full = String(comp?.Type || '').split(',')[0];
  const idx = full.lastIndexOf('.');
  return idx >= 0 ? full.slice(idx + 1) : full;
}

export function anchorFracs(a) {
  const v = Number(a) || 0;
  const fx = (v & 8) ? 0.0 : ((v & 16) ? 0.5 : ((v & 32) ? 1.0 : 0.0));
  const fy = (v & 1) ? 0.0 : ((v & 2) ? 0.5 : ((v & 4) ? 1.0 : 0.0));
  return [fx, fy];
}

export function makeAnchor(fx, fy) {
  const xMap = { 0: 8, 0.5: 16, 1: 32 };
  const yMap = { 0: 1, 0.5: 2, 1: 4 };
  return (xMap[fx] ?? 8) + (yMap[fy] ?? 1);
}

export function typeSuffix(layout) {
  const info = layout?.DrawableInfo || {};
  for (const comps of Object.values(info)) {
    if (!Array.isArray(comps)) continue;
    for (const c of comps) {
      const t = String(c?.Type || '');
      const idx = t.indexOf(',');
      if (idx >= 0) return t.slice(idx);
    }
  }
  return TYPE_SUFFIX;
}

export function newComponent(short, suffix = TYPE_SUFFIX) {
  const meta = HUD_TYPES[short];
  if (!meta) return null;
  return {
    Type: HUD_FULL[short] + suffix,
    Position: { x: Number(meta.pos[0]), y: Number(meta.pos[1]) },
    Rotation: 0.0,
    Scale: { x: meta.scale, y: meta.scale },
    Width: null,
    Height: null,
    Anchor: meta.anchor,
    Origin: meta.origin,
    UsesFixedAnchor: true,
    Settings: {},
    Children: [],
  };
}

export function defaultHudLayout(suffix = TYPE_SUFFIX) {
  const info = { global: [], osu: [] };
  for (const short of DEFAULT_HUD) {
    const meta = HUD_TYPES[short];
    const comp = newComponent(short, suffix);
    if (meta && comp) info[meta.section].push(comp);
  }
  return { Version: 1, DrawableInfo: info };
}

export function compSize(comp, base) {
  let w = base[0];
  let h = base[1];
  if (comp.Width != null) {
    const v = Number(comp.Width);
    if (!Number.isNaN(v)) w = v <= 1.0 ? v * STAGE[0] : v;
  }
  if (comp.Height != null) {
    const v = Number(comp.Height);
    if (!Number.isNaN(v)) h = v <= 1.0 ? v * STAGE[1] : v;
  }
  return [w, h];
}

export function compBox(comp, size) {
  const sx = Number(comp.Scale?.x ?? 1);
  const sy = Number(comp.Scale?.y ?? 1);
  const w = size[0] * sx;
  const h = size[1] * sy;
  const [fx, fy] = anchorFracs(comp.Anchor);
  const [ox, oy] = anchorFracs(comp.Origin);
  const ax = fx * STAGE[0] + Number(comp.Position?.x ?? 0);
  const ay = fy * STAGE[1] + Number(comp.Position?.y ?? 0);
  return [ax - ox * w, ay - oy * h, w, h];
}

export function setAnchorKeep(comp, newAnchor, size) {
  const [left, top, w, h] = compBox(comp, size);
  const [ox, oy] = anchorFracs(comp.Origin);
  const [fx, fy] = anchorFracs(newAnchor);
  comp.Anchor = newAnchor;
  comp.Position.x = Math.round((left + ox * w - fx * STAGE[0]) * 100) / 100;
  comp.Position.y = Math.round((top + oy * h - fy * STAGE[1]) * 100) / 100;
}

export function setOriginKeep(comp, newOrigin, size) {
  const [left, top, w, h] = compBox(comp, size);
  const [fx, fy] = anchorFracs(comp.Anchor);
  const [ox, oy] = anchorFracs(newOrigin);
  comp.Origin = newOrigin;
  comp.Position.x = Math.round((left + ox * w - fx * STAGE[0]) * 100) / 100;
  comp.Position.y = Math.round((top + oy * h - fy * STAGE[1]) * 100) / 100;
}

// --------------------------------------------------------------------------
// skin.ini helpers
// --------------------------------------------------------------------------
export function defaultSkinIni(name = 'Minha Skin', author = 'Você') {
  return `[General]
Name: ${name}
Author: ${author}
Version: 2.5
AnimationFramerate: 60
AllowSliderBallTint: 0
CursorCentre: 1
CursorExpand: 1
CursorRotate: 0
HitCircleOverlayAboveNumber: 1

[Colours]
Combo1: 255,102,170
Combo2: 96,214,255
Combo3: 162,120,255
Combo4: 255,204,96
SliderBall: 255,255,255
SliderBorder: 230,235,255
SliderTrackOverride: 20,22,34

[Fonts]
HitCirclePrefix: default
HitCircleOverlap: 2
ScorePrefix: score
ScoreOverlap: 2
ComboPrefix: score
ComboOverlap: 2
`;
}

export function parseRgb(str) {
  if (!str) return null;
  const parts = String(str).split(',').map((p) => Number(p.trim()));
  if (parts.length < 3 || parts.slice(0, 3).some((n) => Number.isNaN(n))) return null;
  return parts.slice(0, 3).map((n) => Math.max(0, Math.min(255, Math.round(n))));
}

export function rgbToHex(rgb) {
  const [r, g, b] = rgb || [255, 255, 255];
  const hex = (v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0');
  return `#${hex(r)}${hex(g)}${hex(b)}`;
}

export function hexToRgb(hex) {
  const s = String(hex || '').replace('#', '');
  if (s.length === 3) {
    return [parseInt(s[0] + s[0], 16), parseInt(s[1] + s[1], 16), parseInt(s[2] + s[2], 16)];
  }
  if (s.length !== 6) return [255, 255, 255];
  return [parseInt(s.slice(0, 2), 16), parseInt(s.slice(2, 4), 16), parseInt(s.slice(4, 6), 16)];
}

export function parseIni(text) {
  const data = Object.create(null);
  const blocked = new Set(['__proto__', 'constructor', 'prototype']);
  let sec = null;
  for (const raw of String(text || '').split(/\r?\n/)) {
    // Strip // comments except when preceded by ':' (e.g. http://)
    const line = raw.replace(/(?<!:)\/\/.*$/, '').trim();
    if (!line) continue;
    if (line.startsWith('[') && line.endsWith(']')) {
      const candidate = line.slice(1, -1).trim().toLowerCase();
      if (!candidate || blocked.has(candidate)) {
        sec = null;
        continue;
      }
      sec = candidate;
      if (!data[sec]) data[sec] = Object.create(null);
      continue;
    }
    if (!sec) continue;
    const colon = line.indexOf(':');
    if (colon < 0) continue;
    const k = line.slice(0, colon).trim().toLowerCase();
    if (!k || blocked.has(k)) continue;
    const v = line.slice(colon + 1).trim();
    data[sec][k] = v;
  }
  return data;
}

function toInt(v, fallback = 0) {
  const n = parseInt(String(v ?? '').trim(), 10);
  return Number.isNaN(n) ? fallback : n;
}

export function fieldsFromIni(text) {
  const d = parseIni(text);
  const g = d.general || {};
  const c = d.colours || d.colors || {};
  const f = d.fonts || {};

  const combos = [];
  for (let i = 1; i <= 8; i++) {
    const rgb = parseRgb(c[`combo${i}`]);
    if (rgb) combos.push(rgb);
  }
  if (combos.length === 0) {
    combos.push(...DEFAULT_COMBOS.map((rgb) => [...rgb]));
  }

  return {
    name: g.name || 'Sem nome',
    author: g.author || '',
    version: g.version || '2.5',
    cursorExpand: toInt(g.cursorexpand, 1) !== 0,
    cursorRotate: toInt(g.cursorrotate, 0) !== 0,
    cursorCentre: toInt(g.cursorcentre, 1) !== 0,
    allowSliderBallTint: toInt(g.allowsliderballtint, 0) !== 0,
    hitCircleOverlayAboveNumber: toInt(g.hitcircleoverlayabovenumber, 1) !== 0,
    combos,
    sliderTrackOverride: parseRgb(c.slidertrackoverride) || null,
    sliderBorder: parseRgb(c.sliderborder) || [255, 255, 255],
    sliderBall: parseRgb(c.sliderball) || null,
    hitCirclePrefix: f.hitcircleprefix || 'default',
    hitCircleOverlap: toInt(f.hitcircleoverlap, 0),
    scorePrefix: f.scoreprefix || 'score',
    scoreOverlap: toInt(f.scoreoverlap, 0),
    comboPrefix: f.comboprefix || f.scoreprefix || 'score',
    comboOverlap: toInt(f.combooverlap, toInt(f.scoreoverlap, 0)),
  };
}

function fmtIniVal(v) {
  if (Array.isArray(v)) return `${v[0]},${v[1]},${v[2]}`;
  if (typeof v === 'boolean') return v ? '1' : '0';
  return String(v);
}

function findSectionRange(lines, secName) {
  const target = secName.toLowerCase();
  let start = -1;
  for (let i = 0; i < lines.length; i++) {
    const trimmed = lines[i].trim();
    if (trimmed.startsWith('[') && trimmed.endsWith(']')) {
      const name = trimmed.slice(1, -1).trim().toLowerCase();
      if (start >= 0) return [start, i];
      if (name === target) start = i;
    }
  }
  return start >= 0 ? [start, lines.length] : null;
}

/**
 * Patch specific section/key updates while preserving comments and unrelated sections.
 * updates: { General: { Name: '...', ... }, Colours: { Combo1: [r,g,b] | null } }
 * Passing null removes the key from that section.
 */
export function patchIni(text, updates) {
  let lines = String(text || '').replace(/\r\n/g, '\n').split('\n');
  for (const [sec, kv] of Object.entries(updates)) {
    let range = findSectionRange(lines, sec);
    if (!range) {
      if (lines.length && lines[lines.length - 1].trim() !== '') lines.push('');
      lines.push(`[${sec}]`);
      range = [lines.length - 1, lines.length];
    }
    for (const [key, val] of Object.entries(kv)) {
      const [s, e] = findSectionRange(lines, sec);
      const esc = key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const re = new RegExp(`^\\s*${esc}\\s*:`, 'i');
      let foundIdx = -1;
      for (let i = s + 1; i < e; i++) {
        if (re.test(lines[i])) {
          foundIdx = i;
          break;
        }
      }
      if (val === null || val === undefined) {
        if (foundIdx >= 0) lines.splice(foundIdx, 1);
        continue;
      }
      const lineStr = `${key}: ${fmtIniVal(val)}`;
      if (foundIdx >= 0) {
        lines[foundIdx] = lineStr;
      } else {
        // Insert before trailing blank lines inside this section
        let insertAt = e;
        while (insertAt > s + 1 && lines[insertAt - 1].trim() === '') {
          insertAt--;
        }
        lines.splice(insertAt, 0, lineStr);
      }
    }
  }
  return lines.join('\n').trimEnd() + '\n';
}

export function applyFields(text, fields) {
  const colours = {
    SliderBorder: fields.sliderBorder || [255, 255, 255],
    SliderTrackOverride: fields.sliderTrackOverride || null,
    SliderBall: fields.sliderBall || null,
  };
  for (let i = 1; i <= 8; i++) {
    colours[`Combo${i}`] = fields.combos && fields.combos[i - 1] ? fields.combos[i - 1] : null;
  }
  return patchIni(text, {
    General: {
      Name: fields.name,
      Author: fields.author,
      Version: fields.version || '2.5',
      CursorExpand: fields.cursorExpand,
      CursorRotate: fields.cursorRotate,
      CursorCentre: fields.cursorCentre,
      AllowSliderBallTint: fields.allowSliderBallTint,
      HitCircleOverlayAboveNumber: fields.hitCircleOverlayAboveNumber,
    },
    Colours: colours,
    Fonts: {
      HitCirclePrefix: fields.hitCirclePrefix || 'default',
      HitCircleOverlap: fields.hitCircleOverlap ?? 0,
      ScorePrefix: fields.scorePrefix || 'score',
      ScoreOverlap: fields.scoreOverlap ?? 0,
      ComboPrefix: fields.comboPrefix || 'score',
      ComboOverlap: fields.comboOverlap ?? 0,
    },
  });
}

export function safeFileName(name) {
  return String(name || 'skin').replace(/[<>:"/\\|?*\x00-\x1f]/g, '').trim() || 'skin';
}

export function formatBytes(n) {
  if (!n || n < 0) return '0 B';
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(2)} MB`;
}
