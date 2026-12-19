// Realistic osu! gameplay preview engine inspired by osucad.com & skins.osuck.net.
// Includes authentic 512x384 playfield projection, CS/AR formulas, offscreen shaded sliders,
// constant-velocity arc-length slider ball, animated follow points, spinner, HD/HR/DT mods,
// Auto & playable (Mouse + Z/X) modes, live key overlay, hit error bar, and full osu! HUD.

import { fieldsFromIni, DEFAULT_COMBOS } from './core.js';
import { tintMultiply } from './imaging.js';
import { renderBorderCanvas } from './border.js';

const OSU_W = 512;
const OSU_H = 384;
export const DEMO_DURATION_MS = 12000;

function loadImageBlob(blob) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = (err) => {
      URL.revokeObjectURL(url);
      reject(err);
    };
    img.src = url;
  });
}

export class SpriteCache {
  constructor() {
    this.sdMap = new Map(); // stem -> { img, scale: 1 }
    this.hdMap = new Map(); // stem -> { img, scale: 2 }
    this.resolutionMode = 'hd'; // 'hd' (@2x) | 'sd' (1x)
    this.tintedCache = new Map();
    this.version = 0;
  }

  setResolutionMode(mode) {
    const next = mode === 'sd' ? 'sd' : 'hd';
    if (this.resolutionMode === next) return;
    this.resolutionMode = next;
    this.tintedCache.clear();
  }

  getResolutionStats() {
    const stems = new Set([...this.sdMap.keys(), ...this.hdMap.keys()]);
    let usingHd = 0;
    let usingSd = 0;
    let fallbackCount = 0;
    for (const stem of stems) {
      const hasHd = this.hdMap.has(stem);
      const hasSd = this.sdMap.has(stem);
      if (this.resolutionMode === 'hd') {
        if (hasHd) usingHd++;
        else {
          usingSd++;
          fallbackCount++;
        }
      } else {
        if (hasSd) usingSd++;
        else {
          usingHd++;
          fallbackCount++;
        }
      }
    }
    return {
      mode: this.resolutionMode,
      hdTotal: this.hdMap.size,
      sdTotal: this.sdMap.size,
      usingHd,
      usingSd,
      fallbackCount,
    };
  }

  async loadFromFiles(filesMap) {
    this.version++;
    const myVer = this.version;
    const nextSd = new Map();
    const nextHd = new Map();

    const want = /^(hitcircle|hitcircleoverlay|approachcircle|cursor|cursortrail|cursormiddle|sliderb\d*|sliderb-nd|sliderb-spec|sliderfollowcircle(-\d+)?|reversearrow|sliderscorepoint|sliderendcircle(overlay)?|followpoint(-\d+)?|default-\d|score-(\d|comma|dot|percent|x)|combo-(\d|x)|hit(0|50|100|300)(k|g)?(-\d+)?|scorebar-(bg|colour(-\d+)?|marker|ki|kidanger|kidanger2)|spinner-(background|circle|approachcircle|top|bottom|middle|middle2|glow|metre|clear|spin|rpm|osu)|lighting|inputoverlay-(background|key)|star2)$/;
    const tasks = [];

    for (const [rawName, blob] of filesMap.entries()) {
      if (rawName.includes('/')) continue;
      if (!/\.(png|jpe?g)$/i.test(rawName)) continue;
      const name = rawName.toLowerCase();
      const base = name.replace(/\.(png|jpe?g)$/i, '');
      const isHd = base.endsWith('@2x');
      const stem = isHd ? base.slice(0, -3) : base;
      if (!want.test(stem)) continue;

      tasks.push(
        loadImageBlob(blob)
          .then((img) => {
            if (isHd) nextHd.set(stem, { img, scale: 2 });
            else nextSd.set(stem, { img, scale: 1 });
          })
          .catch(() => {})
      );
    }
    await Promise.all(tasks);

    if (myVer === this.version) {
      this.sdMap = nextSd;
      this.hdMap = nextHd;
      this.tintedCache.clear();
    }
  }

  get(stem) {
    const s = String(stem).toLowerCase();
    if (this.resolutionMode === 'hd') {
      return this.hdMap.get(s) || this.sdMap.get(s) || null;
    }
    return this.sdMap.get(s) || this.hdMap.get(s) || null;
  }

  _allStems() {
    return new Set([...this.sdMap.keys(), ...this.hdMap.keys()]);
  }

  getFrames(prefix) {
    const p = String(prefix).toLowerCase();
    const re = new RegExp(`^${p}-(\\d+)$`);
    const indexed = [];
    for (const stem of this._allStems()) {
      const m = re.exec(stem);
      if (m) indexed.push([Number(m[1]), stem]);
    }
    if (indexed.length) {
      indexed.sort((a, b) => a[0] - b[0]);
      return indexed.map((x) => this.get(x[1])).filter(Boolean);
    }
    const single = this.get(p);
    return single ? [single] : [];
  }

  getTinted(stem, rgb) {
    const sp = this.get(stem);
    if (!sp) return null;
    const key = `${this.resolutionMode}|${stem}|${rgb[0]},${rgb[1]},${rgb[2]}`;
    if (this.tintedCache.has(key)) return this.tintedCache.get(key);
    const canvas = tintMultiply(sp.img, rgb);
    const entry = { img: canvas, scale: sp.scale };
    this.tintedCache.set(key, entry);
    return entry;
  }

  getTintedFrames(prefix, rgb) {
    const p = String(prefix).toLowerCase();
    const re = new RegExp(`^${p}-(\\d+)$`);
    const indexed = [];
    for (const stem of this._allStems()) {
      const m = re.exec(stem);
      if (m) indexed.push([Number(m[1]), stem]);
    }
    if (indexed.length) {
      indexed.sort((a, b) => a[0] - b[0]);
      return indexed.map((x) => this.getTinted(x[1], rgb)).filter(Boolean);
    }
    const single = this.getTinted(p, rgb);
    return single ? [single] : [];
  }
}

function drawCentered(ctx, sp, x, y, drawScale = 1, alpha = 1, angle = 0) {
  if (!sp || !sp.img) return;
  const img = sp.img;
  const natW = img.naturalWidth || img.width;
  const natH = img.naturalHeight || img.height;
  if (!natW || !natH) return;
  const w = (natW / sp.scale) * drawScale;
  const h = (natH / sp.scale) * drawScale;
  ctx.save();
  ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
  ctx.translate(x, y);
  if (angle) ctx.rotate(angle);
  ctx.drawImage(img, -w / 2, -h / 2, w, h);
  ctx.restore();
}

export function drawDigitString(ctx, cache, prefix, str, overlap, x, y, scale = 1, align = 'left', alpha = 1, vAlign = 'middle') {
  const nameMap = {
    ',': 'comma',
    '.': 'dot',
    '%': 'percent',
    x: 'x',
  };
  const glyphs = [];
  let totalW = 0;
  for (let i = 0; i < str.length; i++) {
    const ch = str[i];
    const suffix = nameMap[ch] || ch;
    let sp = cache.get(`${prefix}-${suffix}`);
    if (!sp && prefix !== 'score') sp = cache.get(`score-${suffix}`);
    if (!sp) continue;
    const w = ((sp.img.naturalWidth || sp.img.width) / sp.scale) * scale;
    const h = ((sp.img.naturalHeight || sp.img.height) / sp.scale) * scale;
    glyphs.push({ sp, w, h });
    totalW += w;
  }
  const ov = Number(overlap || 0) * scale;
  totalW -= Math.max(0, glyphs.length - 1) * ov;
  if (!glyphs.length) return;

  let curX = x;
  if (align === 'center') curX = x - totalW / 2;
  else if (align === 'right') curX = x - totalW;

  ctx.save();
  ctx.globalAlpha *= Math.max(0, Math.min(1, alpha));
  for (const g of glyphs) {
    const gy = vAlign === 'top' ? y : y - g.h / 2;
    ctx.drawImage(g.sp.img, curX, gy, g.w, g.h);
    curX += g.w - ov;
  }
  ctx.restore();
}

export function renderHitCircleInspector(canvas, cache, iniFields, opts = {}) {
  const ctx = canvas.getContext('2d');
  const w = canvas.width;
  const h = canvas.height;
  ctx.clearRect(0, 0, w, h);

  const bg = ctx.createRadialGradient(w / 2, h / 2, 10, w / 2, h / 2, w * 0.7);
  bg.addColorStop(0, '#1e2033');
  bg.addColorStop(1, '#0e101c');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  const combos = iniFields.combos && iniFields.combos.length ? iniFields.combos : DEFAULT_COMBOS;
  const comboIdx = (opts.comboIdx ?? 0) % combos.length;
  const rgb = combos[comboIdx];
  const numberText = String(opts.numberText ?? (comboIdx + 1));
  const approachFactor = Number(opts.approachScale ?? 1.45);
  const scale = Number(opts.scale ?? 1.0);

  const cx = w / 2;
  const cy = h / 2;

  const hc = cache.getTinted('hitcircle', rgb);
  const hco = cache.get('hitcircleoverlay');
  const ac = cache.getTinted('approachcircle', rgb);

  if (hc) {
    drawCentered(ctx, hc, cx, cy, scale);
  } else {
    ctx.beginPath();
    ctx.arc(cx, cy, 52 * scale, 0, Math.PI * 2);
    ctx.fillStyle = `rgb(${rgb[0]},${rgb[1]},${rgb[2]})`;
    ctx.fill();
  }

  const drawNum = () => {
    drawDigitString(
      ctx,
      cache,
      iniFields.hitCirclePrefix || 'default',
      numberText,
      iniFields.hitCircleOverlap || 0,
      cx,
      cy,
      scale * 0.92,
      'center'
    );
  };

  if (iniFields.hitCircleOverlayAboveNumber) {
    drawNum();
    drawCentered(ctx, hco, cx, cy, scale);
  } else {
    drawCentered(ctx, hco, cx, cy, scale);
    drawNum();
  }

  if (ac && approachFactor > 0.95) {
    drawCentered(ctx, ac, cx, cy, scale * approachFactor, 0.9);
  }
}

// --------------------------------------------------------------------------
// Geometry & Timing Formulas (matching osu! standard)
// --------------------------------------------------------------------------
function calcCircleRadius(cs) {
  return 54.4 - 4.48 * cs;
}

function calcPreempt(ar) {
  if (ar < 5) return 1200 + (600 * (5 - ar)) / 5;
  if (ar > 5) return 1200 - (750 * (ar - 5)) / 5;
  return 1200;
}

function calcFadeIn(ar) {
  if (ar < 5) return 800 + (400 * (5 - ar)) / 5;
  if (ar > 5) return 800 - (500 * (ar - 5)) / 5;
  return 800;
}

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

function smoothstep(t) {
  const c = clamp(t, 0, 1);
  return c * c * (3 - 2 * c);
}

function cubicBez(pts, t) {
  const [p0, p1, p2, p3] = pts;
  const u = 1 - t;
  return [
    u * u * u * p0[0] + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t * t * t * p3[0],
    u * u * u * p0[1] + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t * t * t * p3[1],
  ];
}

function samplePath(controlPts, steps = 96) {
  const pts = [];
  const cum = [0];
  if (controlPts.length === 2) {
    const [a, b] = controlPts;
    for (let i = 0; i <= 24; i++) {
      const f = i / 24;
      const p = [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f];
      pts.push(p);
      if (i > 0) {
        const dx = p[0] - pts[i - 1][0];
        const dy = p[1] - pts[i - 1][1];
        cum.push(cum[i - 1] + Math.hypot(dx, dy));
      }
    }
  } else {
    for (let i = 0; i <= steps; i++) {
      const p = cubicBez(controlPts, i / steps);
      pts.push(p);
      if (i > 0) {
        const dx = p[0] - pts[i - 1][0];
        const dy = p[1] - pts[i - 1][1];
        cum.push(cum[i - 1] + Math.hypot(dx, dy));
      }
    }
  }
  const totalLen = cum[cum.length - 1] || 1;
  return { pts, cum, totalLen };
}

function pointAtFraction(sampled, frac) {
  const f = clamp(frac, 0, 1);
  const target = f * sampled.totalLen;
  const { pts, cum } = sampled;
  let lo = 0;
  let hi = cum.length - 1;
  while (lo + 1 < hi) {
    const mid = (lo + hi) >> 1;
    if (cum[mid] < target) lo = mid;
    else hi = mid;
  }
  const segLen = cum[hi] - cum[lo] || 1;
  const u = (target - cum[lo]) / segLen;
  const x = pts[lo][0] + (pts[hi][0] - pts[lo][0]) * u;
  const y = pts[lo][1] + (pts[hi][1] - pts[lo][1]) * u;
  const ang = Math.atan2(pts[hi][1] - pts[lo][1], pts[hi][0] - pts[lo][0]);
  return { x, y, ang };
}

function buildDemoBeatmap() {
  const raw = [
    // Combo 1: 4 jump circles (600..1950ms)
    { type: 'circle', time: 600, x: 110, y: 260, combo: 0, num: 1 },
    { type: 'circle', time: 1050, x: 210, y: 108, combo: 0, num: 2 },
    { type: 'circle', time: 1500, x: 355, y: 272, combo: 0, num: 3 },
    { type: 'circle', time: 1950, x: 422, y: 118, combo: 0, num: 4 },

    // Combo 2: Curved reverse Bezier slider + circle (2550..4650ms)
    {
      type: 'slider',
      time: 2550,
      controlPts: [[390, 268], [270, 72], [145, 315], [105, 138]],
      repeats: 2,
      spanDuration: 820,
      ticksPerSpan: 2,
      combo: 1,
      num: 1,
    },
    { type: 'circle', time: 4650, x: 256, y: 200, combo: 1, num: 2 },

    // Combo 3: 5-note curved stream showing ALL hit judgments (300 / 100 / 50 / miss / 300k) + fast kickslider
    { type: 'circle', time: 5050, x: 132, y: 244, combo: 2, num: 1, demoJudge: '300', demoOffset: 4 },
    { type: 'circle', time: 5210, x: 180, y: 206, combo: 2, num: 2, demoJudge: '100', demoOffset: 68 },
    { type: 'circle', time: 5370, x: 232, y: 184, combo: 2, num: 3, demoJudge: '50', demoOffset: -118 },
    { type: 'circle', time: 5530, x: 286, y: 200, combo: 2, num: 4, demoJudge: 'miss', demoOffset: 190 },
    { type: 'circle', time: 5690, x: 334, y: 238, combo: 2, num: 5, demoJudge: '300k', demoOffset: -12 },
    {
      type: 'slider',
      time: 6000,
      controlPts: [[372, 152], [256, 92]],
      repeats: 1,
      spanDuration: 420,
      ticksPerSpan: 1,
      combo: 2,
      num: 6,
    },

    // Combo 4: Wide cross-screen jumps + curved slider (7300..9350ms)
    { type: 'circle', time: 7300, x: 104, y: 106, combo: 3, num: 1 },
    { type: 'circle', time: 7660, x: 408, y: 282, combo: 3, num: 2 },
    { type: 'circle', time: 8020, x: 122, y: 290, combo: 3, num: 3 },
    { type: 'circle', time: 8380, x: 396, y: 102, combo: 3, num: 4 },
    {
      type: 'slider',
      time: 8730,
      controlPts: [[278, 128], [190, 210], [325, 220], [256, 305]],
      repeats: 1,
      spanDuration: 620,
      ticksPerSpan: 1,
      combo: 3,
      num: 5,
    },

    // Combo 5: Spinner (9800..11400ms)
    { type: 'spinner', time: 9800, endTime: 11400, x: 256, y: 192, combo: 0, num: 1 },
  ];

  // Precompute sampled paths, end times, end positions, ticks, and hit sequence
  return raw.map((o, idx) => {
    const obj = { ...o, id: idx };
    if (obj.type === 'circle') {
      obj.endTime = obj.time;
      obj.endX = obj.x;
      obj.endY = obj.y;
    } else if (obj.type === 'slider') {
      obj.sampled = samplePath(obj.controlPts);
      obj.x = obj.controlPts[0][0];
      obj.y = obj.controlPts[0][1];
      const totalDur = obj.spanDuration * obj.repeats;
      obj.endTime = obj.time + totalDur;
      const endFrac = obj.repeats % 2 === 1 ? 1 : 0;
      const endPt = pointAtFraction(obj.sampled, endFrac);
      obj.endX = endPt.x;
      obj.endY = endPt.y;
      obj.ticks = [];
      for (let r = 0; r < obj.repeats; r++) {
        for (let k = 1; k <= obj.ticksPerSpan; k++) {
          const fracInSpan = k / (obj.ticksPerSpan + 1);
          const pathFrac = r % 2 === 0 ? fracInSpan : 1 - fracInSpan;
          const pt = pointAtFraction(obj.sampled, pathFrac);
          obj.ticks.push({
            time: obj.time + r * obj.spanDuration + fracInSpan * obj.spanDuration,
            x: pt.x,
            y: pt.y,
            span: r,
          });
        }
      }
    } else {
      obj.endX = 256;
      obj.endY = 192;
    }
    return obj;
  });
}

const DEMO_MAP = buildDemoBeatmap();

// --------------------------------------------------------------------------
// GameplayScenePreview — Realistic Widescreen osu! Renderer
// --------------------------------------------------------------------------
export class GameplayScenePreview {
  constructor(canvas, cache, audioPlayer, { isMini = false, onTimeUpdate = null } = {}) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.cache = cache;
    this.audio = audioPlayer;
    this.isMini = Boolean(isMini);
    this.onTimeUpdate = onTimeUpdate;

    this.iniFields = fieldsFromIni('');
    this.borderCfg = null;
    this.borderCanvas = null;
    this.hiddenSet = new Set();
    this.hitSounds = { normal: null, clap: null, tick: null };

    this.options = {
      cs: 4.0,
      ar: 9.0,
      dim: 0.8,
      showHud: true,
      mode: 'auto', // 'auto' | 'play'
      autoSounds: false,
      mods: { hd: false, hr: false, dt: false },
      bgImage: null,
    };

    this.playing = true;
    this.timeMs = 2650; // start directly on an iconic moment showing jumps + slider
    this.lastTs = 0;
    this.rafId = null;

    // Trail & effects
    this.trail = []; // [{ x, y, t }]
    this.lastTrailPos = null;
    this.clickPulse = 0;
    this.activeKeys = { k1: 0, k2: 0, m1: 0, m2: 0 };
    this.keyCounts = { k1: 0, k2: 0, m1: 0, m2: 0 };
    this.lastAutoObjIdx = -1;
    this.lastAutoTickKey = '';
    this.altKeyToggle = false;
    this.comboPop = 0;
    this.lastCombo = 0;

    // Interactive play state
    this.mouseX = 256;
    this.mouseY = 192;
    this.mouseInside = false;
    this.judgments = new Map(); // objId -> { kind: '300'|'100'|'50'|'miss', time, offsetMs }
    this.hitErrors = []; // [{ offsetMs, time }]
    this.score = 0;
    this.accSum = 0;
    this.accCount = 0;
    this.combo = 0;
    this.hp = 0.85;

    // Offscreen caches
    this.sliderCache = new Map();
    this.defaultBgCanvas = this._buildDefaultBackground();

    this._bindEvents();
  }

  // Backward-compatible property aliases used by sidebar bindings
  get interactive() {
    return this.options.mode === 'play';
  }
  set interactive(val) {
    this.options.mode = val ? 'play' : 'auto';
    if (!val) this.resetPlayState();
  }
  get showHud() {
    return this.options.showHud;
  }
  set showHud(val) {
    this.options.showHud = Boolean(val);
  }

  _buildDefaultBackground() {
    const c = document.createElement('canvas');
    c.width = 640;
    c.height = 360;
    const ctx = c.getContext('2d');
    const g = ctx.createLinearGradient(0, 0, 640, 360);
    g.addColorStop(0, '#1e1b3a');
    g.addColorStop(0.45, '#2b183d');
    g.addColorStop(1, '#12243b');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 640, 360);

    // Soft stylized bokeh & geometric glow reminiscent of osu! beatmap BGs
    const blobs = [
      [140, 110, 150, 'rgba(255, 102, 170, 0.28)'],
      [510, 90, 170, 'rgba(96, 214, 255, 0.24)'],
      [420, 290, 160, 'rgba(170, 115, 255, 0.26)'],
      [180, 290, 130, 'rgba(255, 188, 92, 0.14)'],
    ];
    for (const [bx, by, r, col] of blobs) {
      const rg = ctx.createRadialGradient(bx, by, 10, bx, by, r);
      rg.addColorStop(0, col);
      rg.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = rg;
      ctx.fillRect(0, 0, 640, 360);
    }

    ctx.strokeStyle = 'rgba(255,255,255,0.06)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(320, 180, 128, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(320, 180, 168, 0, Math.PI * 2);
    ctx.stroke();

    return c;
  }

  _getPlayfield() {
    const W = this.canvas.width;
    const H = this.canvas.height;
    const pfH = H * 0.8;
    const pfW = pfH * (4 / 3);
    const ox = (W - pfW) / 2;
    const oy = (H - pfH) / 2 + H * 0.02;
    const scale = pfH / OSU_H;
    return { ox, oy, pfW, pfH, scale };
  }

  _osuToCanvas(oxu, oyu, pf) {
    const y = this.options.mods.hr ? OSU_H - oyu : oyu;
    return [pf.ox + oxu * pf.scale, pf.oy + y * pf.scale];
  }

  _canvasToOsu(cx, cy, pf) {
    const oxu = (cx - pf.ox) / pf.scale;
    const rawY = (cy - pf.oy) / pf.scale;
    const oyu = this.options.mods.hr ? OSU_H - rawY : rawY;
    return [oxu, oyu];
  }

  _bindEvents() {
    this.canvas.addEventListener('pointermove', (e) => {
      const r = this.canvas.getBoundingClientRect();
      const cx = ((e.clientX - r.left) / r.width) * this.canvas.width;
      const cy = ((e.clientY - r.top) / r.height) * this.canvas.height;
      const pf = this._getPlayfield();
      const [oxu, oyu] = this._canvasToOsu(cx, cy, pf);
      this.mouseX = oxu;
      this.mouseY = oyu;
      this.mouseInside = true;
      if (this.options.mode === 'play') {
        this._pushTrailPoint(cx, cy, performance.now());
      }
    });
    this.canvas.addEventListener('pointerleave', () => {
      this.mouseInside = false;
    });
    this.canvas.addEventListener('pointerdown', (e) => {
      const key = e.button === 2 ? 'm2' : 'm1';
      this.handleKeyHit(key);
    });
    this.canvas.addEventListener('contextmenu', (e) => {
      if (this.options.mode === 'play') e.preventDefault();
    });
  }

  _pushTrailPoint(cx, cy, nowMs) {
    if (this.lastTrailPos) {
      const dx = cx - this.lastTrailPos.x;
      const dy = cy - this.lastTrailPos.y;
      const dist = Math.hypot(dx, dy);
      const step = this.isMini ? 4 : 7;
      if (dist > step) {
        const count = Math.min(24, Math.floor(dist / step));
        for (let i = 1; i <= count; i++) {
          const f = i / count;
          this.trail.push({
            x: this.lastTrailPos.x + dx * f,
            y: this.lastTrailPos.y + dy * f,
            t: nowMs,
          });
        }
      } else {
        this.trail.push({ x: cx, y: cy, t: nowMs });
      }
    } else {
      this.trail.push({ x: cx, y: cy, t: nowMs });
    }
    this.lastTrailPos = { x: cx, y: cy };
    if (this.trail.length > 140) {
      this.trail.splice(0, this.trail.length - 140);
    }
  }

  handleKeyHit(keyLabel) {
    if (keyLabel in this.activeKeys) {
      this.activeKeys[keyLabel] = 1.0;
      this.keyCounts[keyLabel]++;
    }
    this.clickPulse = 1.0;

    if (this.options.mode !== 'play') return;

    // Judge closest unjudged hit object within timing window
    const hitWindow = 220;
    const effCs = clamp(this.options.cs * (this.options.mods.hr ? 1.3 : 1), 0, 10);
    const radius = calcCircleRadius(effCs);
    let target = null;
    let bestDelta = Infinity;

    for (const obj of DEMO_MAP) {
      if (obj.type === 'spinner') continue;
      if (this.judgments.has(obj.id)) continue;
      const delta = Math.abs(this.timeMs - obj.time);
      if (delta <= hitWindow && delta < bestDelta) {
        const d = Math.hypot(this.mouseX - obj.x, this.mouseY - obj.y);
        if (d <= radius * 1.35) {
          bestDelta = delta;
          target = obj;
        }
      }
    }

    if (target) {
      const offsetMs = this.timeMs - target.time;
      let kind = '300';
      if (bestDelta > 130) kind = '50';
      else if (bestDelta > 72) kind = '100';
      this._recordJudgment(target, kind, offsetMs);
      this._playSound(target.type === 'slider' ? 'clap' : 'normal');
    } else if (this.hitSounds.normal) {
      this._playSound('normal');
    }
  }

  _recordJudgment(obj, kind, offsetMs = 0) {
    this.judgments.set(obj.id, { kind, time: this.timeMs, offsetMs });
    if (kind === 'miss') {
      this.combo = 0;
      this.hp = Math.max(0.08, this.hp - 0.12);
      this.accCount += 1;
    } else {
      const val = kind === '300' ? 1 : kind === '100' ? 1 / 3 : 1 / 6;
      const pts = kind === '300' ? 300 : kind === '100' ? 100 : 50;
      this.combo++;
      this.comboPop = 1.0;
      this.score += pts * (1 + Math.floor(this.combo * 0.5));
      this.accSum += val;
      this.accCount += 1;
      this.hp = Math.min(1, this.hp + (kind === '300' ? 0.06 : 0.02));
      this.hitErrors.push({ offsetMs, time: this.timeMs });
      if (this.hitErrors.length > 18) this.hitErrors.shift();
    }
  }

  _playSound(kind) {
    if (!this.audio) return;
    const blob = this.hitSounds[kind] || this.hitSounds.normal;
    if (blob) this.audio.playOneShot(blob);
  }

  resetPlayState() {
    this.judgments.clear();
    this.hitErrors = [];
    this.score = 0;
    this.accSum = 0;
    this.accCount = 0;
    this.combo = 0;
    this.hp = 0.85;
    this.lastAutoObjIdx = -1;
    this.lastAutoTickKey = '';
  }

  setState({ iniFields, borderCfg, hiddenSet, hitSounds, hitNormalBlob } = {}) {
    if (iniFields) this.iniFields = iniFields;
    if (borderCfg !== undefined) {
      this.borderCfg = borderCfg;
      this.borderCanvas = borderCfg && borderCfg.enabled ? renderBorderCanvas(borderCfg) : null;
    }
    if (hiddenSet !== undefined) this.hiddenSet = hiddenSet;
    if (hitSounds !== undefined) this.hitSounds = hitSounds;
    else if (hitNormalBlob !== undefined) this.hitSounds.normal = hitNormalBlob;
    this.sliderCache.clear();
  }

  setOptions(partial = {}) {
    if (partial.mods) {
      this.options.mods = { ...this.options.mods, ...partial.mods };
    }
    const { mods, ...rest } = partial;
    Object.assign(this.options, rest);
    if (partial.cs !== undefined || mods?.hr !== undefined) {
      this.sliderCache.clear();
    }
    if (partial.mode !== undefined) {
      this.trail = [];
      this.lastTrailPos = null;
      this.resetPlayState();
    }
  }

  seekMs(ms) {
    this.timeMs = ((Number(ms) || 0) % DEMO_DURATION_MS + DEMO_DURATION_MS) % DEMO_DURATION_MS;
    this.trail = [];
    this.lastTrailPos = null;
    this.lastAutoObjIdx = -1;
    this.lastAutoTickKey = '';
    if (this.options.mode === 'play') {
      this.resetPlayState();
    }
    this.render(performance.now());
  }

  setPlaying(flag) {
    this.playing = Boolean(flag);
  }

  setActive(active) {
    if (active) this.start();
    else this.stop();
  }

  start() {
    if (this.rafId) return;
    this.lastTs = performance.now();
    const loop = (ts) => {
      const dtMs = Math.min(50, Math.max(0, ts - this.lastTs));
      this.lastTs = ts;
      const dtSec = dtMs / 1000;

      if (this.playing) {
        const speed = this.options.mods.dt ? 1.5 : 1.0;
        const prevMs = this.timeMs;
        this.timeMs = (this.timeMs + dtMs * speed) % DEMO_DURATION_MS;
        if (this.timeMs < prevMs) {
          this.trail = [];
          this.lastTrailPos = null;
          this.lastAutoObjIdx = -1;
          this.lastAutoTickKey = '';
          if (this.options.mode === 'play') this.resetPlayState();
        }
        if (this.onTimeUpdate) this.onTimeUpdate(this.timeMs);
      }

      this.clickPulse = Math.max(0, this.clickPulse - dtSec * 6.5);
      this.comboPop = Math.max(0, this.comboPop - dtSec * 5.0);
      for (const k of Object.keys(this.activeKeys)) {
        this.activeKeys[k] = Math.max(0, this.activeKeys[k] - dtSec * 6.0);
      }

      // Auto miss detection in play mode
      if (this.options.mode === 'play' && this.playing) {
        for (const obj of DEMO_MAP) {
          if (obj.type === 'spinner') continue;
          if (!this.judgments.has(obj.id) && this.timeMs > obj.time + 225) {
            this._recordJudgment(obj, 'miss', 225);
          }
        }
      }

      this.render(ts);
      this.rafId = requestAnimationFrame(loop);
    };
    this.rafId = requestAnimationFrame(loop);
  }

  stop() {
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  // ---- Offscreen Shaded Slider Cache (zero seam overlap!) ----
  _getSliderCanvas(obj, effRadiusPx, colorRgb, pf) {
    const borderRgb = this.iniFields.sliderBorder || [255, 255, 255];
    const trackRgb = this.iniFields.sliderTrackOverride || [
      Math.round(colorRgb[0] * 0.25),
      Math.round(colorRgb[1] * 0.25),
      Math.round(colorRgb[2] * 0.25),
    ];
    const key = [
      obj.id,
      effRadiusPx.toFixed(1),
      this.options.mods.hr ? 1 : 0,
      borderRgb.join(','),
      trackRgb.join(','),
      this.canvas.width,
      this.canvas.height,
    ].join('|');

    if (this.sliderCache.has(key)) return this.sliderCache.get(key);

    // Keep cache bounded
    if (this.sliderCache.size > 16) this.sliderCache.clear();

    const c = document.createElement('canvas');
    c.width = this.canvas.width;
    c.height = this.canvas.height;
    const ctx = c.getContext('2d');
    const pts = obj.sampled.pts;

    const trace = () => {
      ctx.beginPath();
      pts.forEach((pt, i) => {
        const [x, y] = this._osuToCanvas(pt[0], pt[1], pf);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
    };

    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    // Outer dark shadow halo
    trace();
    ctx.strokeStyle = 'rgba(0,0,0,0.42)';
    ctx.lineWidth = effRadiusPx * 2.16;
    ctx.stroke();

    // Slider border
    trace();
    ctx.strokeStyle = `rgb(${borderRgb[0]},${borderRgb[1]},${borderRgb[2]})`;
    ctx.lineWidth = effRadiusPx * 1.96;
    ctx.stroke();

    // 4-layer shaded track tube (outer darker -> inner brighter)
    const layers = [
      [1.76, 0.55],
      [1.48, 0.78],
      [1.12, 1.05],
      [0.62, 1.32],
    ];
    for (const [mult, shade] of layers) {
      trace();
      const r = clamp(Math.round(trackRgb[0] * shade), 0, 255);
      const g = clamp(Math.round(trackRgb[1] * shade), 0, 255);
      const b = clamp(Math.round(trackRgb[2] * shade), 0, 255);
      ctx.strokeStyle = `rgb(${r},${g},${b})`;
      ctx.lineWidth = effRadiusPx * mult;
      ctx.stroke();
    }

    this.sliderCache.set(key, c);
    return c;
  }

  _computeAutoCursor(tMs, pf) {
    // Determine active or upcoming object
    let activeSlider = null;
    let activeSpinner = null;
    for (const obj of DEMO_MAP) {
      if (obj.type === 'slider' && tMs >= obj.time && tMs <= obj.endTime) {
        activeSlider = obj;
        break;
      }
      if (obj.type === 'spinner' && tMs >= obj.time && tMs <= obj.endTime) {
        activeSpinner = obj;
        break;
      }
    }

    if (activeSlider) {
      const elapsed = tMs - activeSlider.time;
      const spanIdx = Math.min(activeSlider.repeats - 1, Math.floor(elapsed / activeSlider.spanDuration));
      const localFrac = (elapsed - spanIdx * activeSlider.spanDuration) / activeSlider.spanDuration;
      const pathFrac = spanIdx % 2 === 0 ? localFrac : 1 - localFrac;
      const pt = pointAtFraction(activeSlider.sampled, pathFrac);
      return this._osuToCanvas(pt.x, pt.y, pf);
    }

    if (activeSpinner) {
      const spinAng = ((tMs - activeSpinner.time) / 160) * Math.PI * 2;
      const r = 46;
      return this._osuToCanvas(256 + Math.cos(spinAng) * r, 192 + Math.sin(spinAng) * r, pf);
    }

    // Interpolate smoothly between previous end and next start
    let prev = DEMO_MAP[DEMO_MAP.length - 1];
    let next = DEMO_MAP[0];
    for (let i = 0; i < DEMO_MAP.length; i++) {
      if (DEMO_MAP[i].time > tMs) {
        next = DEMO_MAP[i];
        prev = DEMO_MAP[(i - 1 + DEMO_MAP.length) % DEMO_MAP.length];
        break;
      }
    }
    const prevT = prev.endTime <= tMs ? prev.endTime : prev.endTime - DEMO_DURATION_MS;
    const span = Math.max(1, next.time - prevT);
    const f = smoothstep((tMs - prevT) / span);
    const oxu = prev.endX + (next.x - prev.endX) * f;
    const oyu = prev.endY + (next.y - prev.endY) * f;
    return this._osuToCanvas(oxu, oyu, pf);
  }

  _updateAutoEvents(tMs) {
    if (this.options.mode !== 'auto' || !this.playing) return;
    let curObjIdx = -1;
    for (let i = 0; i < DEMO_MAP.length; i++) {
      const o = DEMO_MAP[i];
      if (tMs >= o.time && tMs - o.time < 90) {
        curObjIdx = i;
        break;
      }
    }
    if (curObjIdx >= 0 && curObjIdx !== this.lastAutoObjIdx) {
      this.lastAutoObjIdx = curObjIdx;
      const obj = DEMO_MAP[curObjIdx];
      if (obj.type !== 'spinner') {
        const k = this.altKeyToggle ? 'k2' : 'k1';
        this.altKeyToggle = !this.altKeyToggle;
        this.activeKeys[k] = 1.0;
        this.keyCounts[k]++;
        this.clickPulse = 1.0;
        if (this.options.autoSounds) {
          if (obj.demoJudge === 'miss' && this.hitSounds.combobreak) {
            this._playSound('combobreak');
          } else {
            this._playSound(obj.type === 'slider' ? 'clap' : 'normal');
          }
        }
      }
    }
    if (this.options.autoSounds) {
      for (const obj of DEMO_MAP) {
        if (obj.type !== 'slider') continue;
        for (const tk of obj.ticks) {
          if (tMs >= tk.time && tMs - tk.time < 45) {
            const key = `${obj.id}:${tk.time}`;
            if (key !== this.lastAutoTickKey) {
              this.lastAutoTickKey = key;
              this._playSound('tick');
            }
          }
        }
      }
    }
  }

  _computeAutoHudStats(tMs) {
    let combo = 0;
    let score = 0;
    let n300 = 0;
    let n100 = 0;
    let n50 = 0;
    let nMiss = 0;
    let hp = 0.72;
    const autoErrors = [];

    for (const obj of DEMO_MAP) {
      if (obj.type === 'spinner') {
        if (tMs >= obj.time) {
          const sp = clamp((tMs - obj.time) / (obj.endTime - obj.time), 0, 1);
          hp = clamp(hp + sp * 0.25, 0.12, 1);
          if (sp >= 0.72) score += 1000 * Math.min(3, Math.floor((sp - 0.65) / 0.1) + 1);
        }
        continue;
      }
      if (tMs >= obj.time) {
        const judge = obj.demoJudge || '300';
        const is300 = judge === '300' || judge === '300k' || judge === '300g';
        const is100 = judge === '100' || judge === '100k';
        if (judge === 'miss') {
          combo = 0;
          nMiss++;
          hp = Math.max(0.18, hp - 0.16);
          autoErrors.push({ offsetMs: obj.demoOffset ?? 190, time: obj.time, isMiss: true });
        } else if (judge === '50') {
          combo++;
          n50++;
          score += 50 * (1 + Math.floor(combo * 0.5));
          hp = Math.min(1, hp + 0.01);
          autoErrors.push({ offsetMs: obj.demoOffset ?? -118, time: obj.time, isMiss: false });
        } else if (is100) {
          combo++;
          n100++;
          score += 100 * (1 + Math.floor(combo * 0.5));
          hp = Math.min(1, hp + 0.03);
          autoErrors.push({ offsetMs: obj.demoOffset ?? 68, time: obj.time, isMiss: false });
        } else if (is300) {
          combo++;
          n300++;
          score += 300 * (1 + Math.floor(combo * 0.5));
          hp = Math.min(1, hp + 0.06);
          if (obj.demoOffset !== undefined) {
            autoErrors.push({ offsetMs: obj.demoOffset, time: obj.time, isMiss: false });
          }
        }
        if (obj.type === 'slider') {
          for (const tk of obj.ticks) {
            if (tMs >= tk.time) {
              combo++;
              score += 100;
              hp = Math.min(1, hp + 0.02);
            }
          }
        }
      }
    }

    const total = n300 + n100 + n50 + nMiss;
    const acc = total > 0 ? ((300 * n300 + 100 * n100 + 50 * n50) / (300 * total)) * 100 : 100.0;

    if (combo !== this.lastCombo) {
      this.lastCombo = combo;
      if (combo > 0) this.comboPop = 1.0;
    }
    return { combo, score, acc, hp, autoErrors };
  }

  _drawHitCircleVisual(ctx, cx, cy, rgb, num, radiusPx, spriteScale, alpha, approachFrac, hideApproach) {
    if (alpha <= 0.01) return;
    const hc = this.cache.getTinted('hitcircle', rgb);
    const hco = this.cache.get('hitcircleoverlay');
    const ac = this.cache.getTinted('approachcircle', rgb);

    if (hc) {
      drawCentered(ctx, hc, cx, cy, spriteScale, alpha);
    } else {
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.beginPath();
      ctx.arc(cx, cy, radiusPx, 0, Math.PI * 2);
      ctx.fillStyle = `rgb(${rgb[0]},${rgb[1]},${rgb[2]})`;
      ctx.fill();
      ctx.restore();
    }

    const drawNum = () =>
      drawDigitString(
        ctx,
        this.cache,
        this.iniFields.hitCirclePrefix || 'default',
        String(num),
        this.iniFields.hitCircleOverlap || 0,
        cx,
        cy,
        spriteScale * 0.9,
        'center',
        alpha
      );

    if (this.iniFields.hitCircleOverlayAboveNumber) {
      drawNum();
      drawCentered(ctx, hco, cx, cy, spriteScale, alpha);
    } else {
      drawCentered(ctx, hco, cx, cy, spriteScale, alpha);
      drawNum();
    }

    if (!hideApproach && ac && approachFrac !== null && approachFrac >= 0 && approachFrac <= 1) {
      const aScale = spriteScale * (1 + (1 - approachFrac) * 2.5);
      drawCentered(ctx, ac, cx, cy, aScale, alpha * 0.9);
    }
  }

  _drawJudgment(ctx, cx, cy, kind, ageMs, scale) {
    if (ageMs < 0 || ageMs > 620) return;
    const lookup = {
      '300': ['hit300'],
      '300k': ['hit300k', 'hit300'],
      '300g': ['hit300g', 'hit300'],
      '100': ['hit100'],
      '100k': ['hit100k', 'hit100'],
      '50': ['hit50'],
      miss: ['hit0'],
    };
    const candidates = lookup[kind] || ['hit300'];
    let frames = [];
    for (const stem of candidates) {
      const fList = this.cache.getFrames(stem);
      if (fList.length) {
        frames = fList;
        break;
      }
    }
    const f = ageMs / 620;
    const alpha = f < 0.68 ? 1 : 1 - (f - 0.68) / 0.32;
    const pop = f < 0.14 ? 0.65 + (f / 0.14) * 0.5 : f < 0.25 ? 1.15 - ((f - 0.14) / 0.11) * 0.15 : 1.0;
    if (frames.length) {
      const sp = frames[Math.floor(Math.min(frames.length - 1, (ageMs / 40) % frames.length))];
      const yOff = kind === 'miss' ? f * 26 : 0;
      const rot = kind === 'miss' ? f * 0.22 : 0;
      drawCentered(ctx, sp, cx, cy + yOff, scale * 0.58 * pop, alpha, rot);
    } else {
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.font = `900 ${Math.round(30 * scale * pop)}px "Segoe UI", sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = kind === 'miss' ? '#ff5b77' : kind === '50' ? '#ffd166' : kind.startsWith('100') ? '#70ff9a' : '#67dcff';
      ctx.fillText(kind === 'miss' ? '×' : kind.replace(/[kg]/, ''), cx, cy + (kind === 'miss' ? f * 26 : 0));
      ctx.restore();
    }
  }

  _drawFollowPoints(ctx, tMs, pf) {
    const fpFrames = this.cache.getFrames('followpoint');
    for (let i = 0; i < DEMO_MAP.length - 1; i++) {
      const a = DEMO_MAP[i];
      const b = DEMO_MAP[i + 1];
      if (a.type === 'spinner' || b.type === 'spinner') continue;
      if (a.combo !== b.combo) continue;
      const [ax, ay] = this._osuToCanvas(a.endX, a.endY, pf);
      const [bx, by] = this._osuToCanvas(b.x, b.y, pf);
      const dist = Math.hypot(bx - ax, by - ay);
      if (dist < 42) continue;
      const ang = Math.atan2(by - ay, bx - ax);
      const step = Math.max(18, 32 * pf.scale);
      const startOff = 36 * pf.scale;
      const endOff = 36 * pf.scale;
      const count = Math.floor((dist - startOff - endOff) / step);
      if (count <= 0) continue;

      for (let j = 0; j < count; j++) {
        const frac = (startOff + j * step) / dist;
        const pointTime = a.endTime + (b.time - a.endTime) * frac;
        const dt = tMs - pointTime;
        if (dt < -600 || dt > 220) continue;
        const alpha = dt < -250 ? clamp((dt + 600) / 350, 0, 1) : dt > 0 ? clamp(1 - dt / 220, 0, 1) : 1;
        const px = ax + (bx - ax) * frac;
        const py = ay + (by - ay) * frac;
        if (fpFrames.length) {
          const frameIdx = Math.floor(Math.max(0, (tMs / 45) % fpFrames.length));
          drawCentered(ctx, fpFrames[frameIdx], px, py, pf.scale * 0.9, alpha * 0.85, ang);
        } else {
          ctx.save();
          ctx.globalAlpha = alpha * 0.55;
          ctx.fillStyle = '#fff';
          ctx.beginPath();
          ctx.arc(px, py, 2.8 * pf.scale, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
      }
    }
  }

  _drawSpinner(ctx, obj, tMs, pf, alpha) {
    const [cx, cy] = this._osuToCanvas(256, 192, pf);
    const prog = clamp((tMs - obj.time) / (obj.endTime - obj.time), 0, 1);
    const fillProg = clamp(prog / 0.72, 0, 1);
    const baseScale = pf.scale * 0.58;
    const W = this.canvas.width;
    const H = this.canvas.height;
    const hudScale = H / 720;

    const spBg = this.cache.get('spinner-background');
    const spGlow = this.cache.get('spinner-glow');
    const spMetre = this.cache.get('spinner-metre');
    const spBottom = this.cache.get('spinner-bottom');
    const spCircle = this.cache.get('spinner-circle');
    const spTop = this.cache.get('spinner-top');
    const spApproach = this.cache.get('spinner-approachcircle');
    const spMid = this.cache.get('spinner-middle');
    const spMid2 = this.cache.get('spinner-middle2');
    const spSpin = this.cache.get('spinner-spin');
    const spClear = this.cache.get('spinner-clear');
    const spRpm = this.cache.get('spinner-rpm');

    const rot = (tMs - obj.time) * (0.012 + prog * 0.012);

    // 1. Background & Glow
    if (spBg) drawCentered(ctx, spBg, cx, cy, baseScale, alpha * 0.65);
    if (spGlow) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      drawCentered(ctx, spGlow, cx, cy, baseScale * 1.18, alpha * (0.25 + fillProg * 0.65));
      ctx.restore();
    } else {
      ctx.save();
      const gr = ctx.createRadialGradient(cx, cy, 12 * pf.scale, cx, cy, 185 * pf.scale);
      gr.addColorStop(0, `rgba(96, 214, 255, ${0.12 + fillProg * 0.25})`);
      gr.addColorStop(0.55, `rgba(255, 102, 170, ${0.06 + fillProg * 0.14})`);
      gr.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.globalAlpha = alpha;
      ctx.fillStyle = gr;
      ctx.beginPath();
      ctx.arc(cx, cy, 185 * pf.scale, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // 2. Spinner Metre (bottom-to-top clipped progress gauge)
    const metreH = Math.min(pf.pfH * 0.72, 270 * pf.scale);
    const metreW = 28 * pf.scale;
    const metreX = Math.max(16 * hudScale, pf.ox + 22 * pf.scale);
    const metreY = cy - metreH / 2;

    if (spMetre) {
      const mNatW = spMetre.img.naturalWidth || spMetre.img.width;
      const mNatH = spMetre.img.naturalHeight || spMetre.img.height;
      const drawH = metreH;
      const drawW = Math.min(pf.pfW * 0.85, (mNatW / mNatH) * drawH);
      const isWide = drawW > drawH * 0.35;
      const mx = isWide ? cx - drawW / 2 : metreX;
      const my = cy - drawH / 2;

      ctx.save();
      ctx.globalAlpha = alpha * 0.2;
      ctx.drawImage(spMetre.img, mx, my, drawW, drawH);
      ctx.restore();

      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.beginPath();
      const fillH = drawH * fillProg;
      ctx.rect(mx, my + drawH - fillH, drawW, fillH);
      ctx.clip();
      ctx.drawImage(spMetre.img, mx, my, drawW, drawH);
      ctx.restore();

      if (!isWide) {
        ctx.save();
        ctx.globalAlpha = alpha * 0.45;
        ctx.strokeStyle = '#fff';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.roundRect(mx + 2, my + 2, drawW - 4, drawH - 4, 8 * pf.scale);
        ctx.stroke();
        ctx.restore();
      }
    } else {
      ctx.save();
      ctx.globalAlpha = alpha * 0.4;
      ctx.fillStyle = 'rgba(0,0,0,0.55)';
      ctx.beginPath();
      ctx.roundRect(metreX, metreY, metreW, metreH, 8 * pf.scale);
      ctx.fill();
      const fh = (metreH - 4) * fillProg;
      const mg = ctx.createLinearGradient(0, metreY + metreH, 0, metreY);
      mg.addColorStop(0, '#ff66aa');
      mg.addColorStop(1, '#60d6ff');
      ctx.globalAlpha = alpha * 0.92;
      ctx.fillStyle = mg;
      ctx.beginPath();
      ctx.roundRect(metreX + 2, metreY + metreH - 2 - fh, metreW - 4, fh, 6 * pf.scale);
      ctx.fill();
      ctx.restore();
    }

    // 3. Rotating wheel layers
    if (spBottom) drawCentered(ctx, spBottom, cx, cy, baseScale * 1.15, alpha);
    if (spCircle) {
      drawCentered(ctx, spCircle, cx, cy, baseScale * 1.15, alpha, rot);
    } else {
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = 'rgba(255,255,255,0.75)';
      ctx.lineWidth = 4 * pf.scale;
      ctx.beginPath();
      ctx.arc(cx, cy, 110 * pf.scale, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
    if (spTop) drawCentered(ctx, spTop, cx, cy, baseScale * 1.15, alpha, -rot * 0.5);

    // 4. Shrinking Approach Circle
    const apScale = Math.max(0.12, 1.35 * (1 - prog));
    if (spApproach) {
      drawCentered(ctx, spApproach, cx, cy, baseScale * apScale, alpha);
    } else {
      ctx.save();
      ctx.globalAlpha = alpha * 0.85;
      ctx.strokeStyle = '#60d6ff';
      ctx.lineWidth = 3 * pf.scale;
      ctx.beginPath();
      ctx.arc(cx, cy, 130 * pf.scale * Math.max(0.12, 1 - prog), 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    if (spMid) drawCentered(ctx, spMid, cx, cy, baseScale, alpha);
    if (spMid2) drawCentered(ctx, spMid2, cx, cy, baseScale, alpha);

    // 5. SPIN! prompt (official LegacySpinner: TopCentre, Centre, Y = 364 in 480p)
    const winScale = H / 480;
    const spriteDrawScale = 0.625 * winScale;
    const spmSlideY = (1 - smoothstep(clamp((tMs - obj.time) / 160, 0, 1))) * 50 * winScale;

    if (prog < 0.3) {
      const spinAlpha = alpha * (prog < 0.06 ? prog / 0.06 : 1 - (prog - 0.06) / 0.24);
      const spinY = 364 * winScale;
      if (spSpin) {
        drawCentered(ctx, spSpin, W / 2, spinY, spriteDrawScale, spinAlpha);
      } else {
        ctx.save();
        ctx.globalAlpha = spinAlpha;
        ctx.font = `900 ${Math.round(32 * pf.scale)}px "Segoe UI", sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = '#ff80bf';
        ctx.fillText('SPIN!', W / 2, spinY);
        ctx.restore();
      }
    }

    // 6. CLEAR! banner (official LegacySpinner: TopCentre, Centre, Y = 144 in 480p)
    if (prog >= 0.72) {
      const cf = clamp((prog - 0.72) / 0.14, 0, 1);
      const bounce = cf < 0.6 ? 0.4 + (cf / 0.6) * 0.76 : 1.16 - ((cf - 0.6) / 0.4) * 0.16;
      const clearY = 144 * winScale;
      if (spClear) {
        drawCentered(ctx, spClear, W / 2, clearY, spriteDrawScale * bounce, alpha);
      } else {
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.font = `900 ${Math.round(36 * pf.scale * bounce)}px "Segoe UI", sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = '#67f0ff';
        ctx.fillText('CLEAR!', W / 2, clearY);
        ctx.restore();
      }
    }

    // 7. Bonus score counter (official LegacySpinner: TopCentre, Centre, Y = 328 in 480p)
    const scorePrefix = this.iniFields.scorePrefix || 'score';
    const scoreOv = this.iniFields.scoreOverlap || 0;
    if (prog >= 0.78) {
      const bIdx = Math.min(3, Math.floor((prog - 0.78) / 0.07) + 1);
      const bLocal = ((prog - 0.78) % 0.07) / 0.07;
      const bPop = bLocal < 0.25 ? 0.8 + (bLocal / 0.25) * 0.35 : 1.15 - ((bLocal - 0.25) / 0.75) * 0.15;
      const bonusStr = String(bIdx * 1000);
      const bonusY = 328 * winScale;
      if (this.cache.get(`${scorePrefix}-0`) || this.cache.get('score-0')) {
        drawDigitString(ctx, this.cache, scorePrefix, bonusStr, scoreOv, W / 2, bonusY, spriteDrawScale * bPop, 'center', alpha);
      } else {
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.font = `800 ${Math.round(24 * pf.scale * bPop)}px "Segoe UI", sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = '#ffd166';
        ctx.shadowColor = '#ffd166';
        ctx.shadowBlur = 10;
        ctx.fillText(`+${bonusStr}`, W / 2, bonusY);
        ctx.restore();
      }
    }

    // 8. RPM counter (exact official LegacySpinner.cs 640x480 window-space coords)
    // spmBackground: Anchor TopCentre, Origin TopLeft, Scale 0.625, Position (-87, 445 + slide)
    // spmCounter:    Anchor TopCentre, Origin TopRight, Scale 0.625 * 0.9, Position (80, 448 + slide)
    const rpmVal = Math.round(280 + Math.sin(prog * Math.PI) * 145 + (prog > 0.7 ? 25 : 0));
    const rpmBgX = W / 2 - 87 * winScale;
    const rpmBgY = 445 * winScale + spmSlideY;
    const rpmNumX = W / 2 + 80 * winScale;
    const rpmNumY = 448 * winScale + spmSlideY;

    if (spRpm) {
      const rNatW = spRpm.img.naturalWidth || spRpm.img.width;
      const rNatH = spRpm.img.naturalHeight || spRpm.img.height;
      const rw = (rNatW / spRpm.scale) * spriteDrawScale;
      const rh = (rNatH / spRpm.scale) * spriteDrawScale;
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.drawImage(spRpm.img, rpmBgX, rpmBgY, rw, rh);
      ctx.restore();
      drawDigitString(
        ctx,
        this.cache,
        scorePrefix,
        String(rpmVal),
        scoreOv,
        rpmNumX,
        rpmNumY,
        spriteDrawScale * 0.9,
        'right',
        alpha,
        'top'
      );
    } else {
      const pillY = 445 * winScale + spmSlideY;
      ctx.save();
      ctx.globalAlpha = alpha * 0.85;
      ctx.fillStyle = 'rgba(10,12,24,0.72)';
      ctx.beginPath();
      ctx.roundRect(W / 2 - 87 * winScale, pillY, 174 * winScale, 32 * winScale, 8 * winScale);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,102,170,0.6)';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.85)';
      ctx.font = `800 ${Math.round(13 * winScale)}px "Segoe UI", sans-serif`;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText('RPM', W / 2 - 76 * winScale, pillY + 16 * winScale);
      ctx.textAlign = 'right';
      ctx.font = `800 ${Math.round(16 * winScale)}px "Segoe UI", sans-serif`;
      ctx.fillText(String(rpmVal), W / 2 + 76 * winScale, pillY + 16 * winScale);
      ctx.restore();
    }
  }

  _drawHud(ctx, W, H, tMs, stats) {
    const hudScale = H / 720;
    const scorePrefix = this.iniFields.scorePrefix || 'score';
    const scoreOv = this.iniFields.scoreOverlap || 0;
    const comboPrefix = this.iniFields.comboPrefix || scorePrefix;
    const comboOv = this.iniFields.comboOverlap || scoreOv;

    // Health bar (top-left)
    const sbBg = this.cache.get('scorebar-bg');
    const sbCol = this.cache.get('scorebar-colour') || this.cache.get('scorebar-colour-0');
    const sbW = 340 * hudScale;
    const sbH = 44 * hudScale;
    if (sbBg) {
      ctx.drawImage(sbBg.img, 8 * hudScale, 6 * hudScale, sbW, sbH);
    } else {
      ctx.fillStyle = 'rgba(15,18,30,0.7)';
      ctx.fillRect(10 * hudScale, 12 * hudScale, 280 * hudScale, 16 * hudScale);
    }
    if (sbCol && !this.hiddenSet.has('healthfill')) {
      const fillW = sbW * 0.92 * clamp(stats.hp, 0.05, 1);
      ctx.save();
      ctx.beginPath();
      ctx.rect(12 * hudScale, 8 * hudScale, fillW, sbH);
      ctx.clip();
      ctx.drawImage(sbCol.img, 12 * hudScale, 12 * hudScale, sbW * 0.92, 13 * hudScale);
      ctx.restore();
    }

    // Score (top-right)
    const scoreStr = String(Math.floor(stats.score)).padStart(8, '0');
    drawDigitString(ctx, this.cache, scorePrefix, scoreStr, scoreOv, W - 16 * hudScale, 28 * hudScale, 0.88 * hudScale, 'right');

    // Accuracy (below score)
    const accStr = `${stats.acc.toFixed(2)}%`;
    drawDigitString(ctx, this.cache, scorePrefix, accStr, scoreOv, W - 16 * hudScale, 62 * hudScale, 0.56 * hudScale, 'right');

    // Song progress pie (left of accuracy, dynamically spaced)
    const pieR = 12 * hudScale;
    const pieX = W - 168 * hudScale;
    const pieY = 62 * hudScale;
    ctx.save();
    ctx.fillStyle = 'rgba(0,0,0,0.45)';
    ctx.beginPath();
    ctx.arc(pieX, pieY, pieR + 2 * hudScale, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.beginPath();
    ctx.moveTo(pieX, pieY);
    ctx.arc(pieX, pieY, pieR, -Math.PI / 2, -Math.PI / 2 + (tMs / DEMO_DURATION_MS) * Math.PI * 2);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    // Combo counter (bottom-left)
    const cPop = 1 + this.comboPop * 0.16;
    drawDigitString(
      ctx,
      this.cache,
      comboPrefix,
      `${stats.combo}x`,
      comboOv,
      18 * hudScale,
      H - 36 * hudScale,
      1.05 * hudScale * cPop,
      'left'
    );

    // Hit Error Bar (bottom-center, hidden during active spinner so spinner-rpm is completely clean)
    const spinnerActive = DEMO_MAP.some(
      (o) => o.type === 'spinner' && tMs >= o.time && tMs <= o.endTime
    );
    if (!this.isMini && !spinnerActive) {
      const barW = 240 * hudScale;
      const barH = 6 * hudScale;
      const bx = (W - barW) / 2;
      const by = H - 24 * hudScale;
      ctx.save();
      ctx.fillStyle = 'rgba(0,0,0,0.45)';
      ctx.fillRect(bx - 4, by - 8 * hudScale, barW + 8, barH + 16 * hudScale);
      ctx.fillStyle = 'rgba(255, 200, 70, 0.75)';
      ctx.fillRect(bx, by, barW, barH);
      ctx.fillStyle = 'rgba(100, 230, 120, 0.85)';
      ctx.fillRect(bx + barW * 0.2, by, barW * 0.6, barH);
      ctx.fillStyle = 'rgba(85, 210, 255, 0.95)';
      ctx.fillRect(bx + barW * 0.4, by, barW * 0.2, barH);
      ctx.fillStyle = '#fff';
      ctx.fillRect(W / 2 - 1.5, by - 6 * hudScale, 3, barH + 12 * hudScale);

      const ticks = this.options.mode === 'play' ? this.hitErrors : (stats.autoErrors || []);
      for (const tk of ticks) {
        const age = this.timeMs - tk.time;
        if (age < 0 || age > 4000) continue;
        const fx = clamp(tk.offsetMs / 200, -1, 1);
        ctx.globalAlpha = clamp(1 - age / 4000, 0, 1);
        ctx.fillStyle = tk.isMiss
          ? '#ff5b77'
          : Math.abs(tk.offsetMs) < 50
          ? '#5ad2ff'
          : Math.abs(tk.offsetMs) < 120
          ? '#6ee678'
          : '#ffd166';
        ctx.fillRect(W / 2 + fx * (barW / 2) - 1, by - 5 * hudScale, tk.isMiss ? 3 : 2, barH + 10 * hudScale);
      }
      ctx.restore();
    }

    // Live Key Overlay (right edge, full preview)
    if (!this.isMini) {
      const keys = [
        ['k1', 'K1'],
        ['k2', 'K2'],
        ['m1', 'M1'],
        ['m2', 'M2'],
      ];
      const box = 38 * hudScale;
      const gap = 6 * hudScale;
      const totalH = keys.length * box + (keys.length - 1) * gap;
      const kx = W - box - 14 * hudScale;
      let ky = (H - totalH) / 2;

      keys.forEach(([k, label]) => {
        const active = this.activeKeys[k] || 0;
        const scale = 1 - active * 0.1;
        ctx.save();
        ctx.translate(kx + box / 2, ky + box / 2);
        ctx.scale(scale, scale);
        ctx.fillStyle = active > 0.1 ? `rgba(255,102,170,${0.25 + active * 0.55})` : 'rgba(10,12,22,0.68)';
        ctx.strokeStyle = active > 0.1 ? '#ff66aa' : 'rgba(255,255,255,0.28)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.roundRect(-box / 2, -box / 2, box, box, 6 * hudScale);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = '#fff';
        ctx.font = `700 ${Math.round(11 * hudScale)}px "Segoe UI", sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        const cnt = this.keyCounts[k];
        ctx.fillText(cnt > 0 ? String(cnt) : label, 0, 0);
        ctx.restore();
        ky += box + gap;
      });
    }
  }

  render(nowMs = performance.now()) {
    const ctx = this.ctx;
    const W = this.canvas.width;
    const H = this.canvas.height;
    ctx.clearRect(0, 0, W, H);

    // 1. Background + Dim
    const bgImg = this.options.bgImage || this.defaultBgCanvas;
    if (bgImg) {
      const bw = bgImg.naturalWidth || bgImg.width;
      const bh = bgImg.naturalHeight || bgImg.height;
      const s = Math.max(W / bw, H / bh);
      const dw = bw * s;
      const dh = bh * s;
      ctx.drawImage(bgImg, (W - dw) / 2, (H - dh) / 2, dw, dh);
    }
    ctx.fillStyle = `rgba(0, 0, 0, ${clamp(this.options.dim, 0, 1)})`;
    ctx.fillRect(0, 0, W, H);

    // 2. Playfield projection & subtle frame
    const pf = this._getPlayfield();
    ctx.strokeStyle = 'rgba(255,255,255,0.06)';
    ctx.lineWidth = 1;
    ctx.strokeRect(pf.ox, pf.oy, pf.pfW, pf.pfH);

    const effCs = clamp(this.options.cs * (this.options.mods.hr ? 1.3 : 1), 0, 10);
    const effAr = clamp(this.options.ar * (this.options.mods.hr ? 1.4 : 1), 0, 10);
    const radiusOsu = calcCircleRadius(effCs);
    const radiusPx = radiusOsu * pf.scale;
    const spriteScale = radiusPx / 56;
    const preempt = calcPreempt(effAr);
    const fadeIn = calcFadeIn(effAr);
    const isHd = this.options.mods.hd;

    const combos = this.iniFields.combos && this.iniFields.combos.length ? this.iniFields.combos : DEFAULT_COMBOS;
    const tMs = this.timeMs;

    // 3. Follow points (drawn behind objects)
    this._drawFollowPoints(ctx, tMs, pf);

    // 4. Reverse chronological object rendering
    for (let i = DEMO_MAP.length - 1; i >= 0; i--) {
      const obj = DEMO_MAP[i];
      const spawnTime = obj.time - preempt;
      if (tMs < spawnTime) continue;

      const fadeOutAfter = obj.endTime + (obj.type === 'spinner' ? 240 : 280);
      if (tMs > fadeOutAfter) continue;

      const rgb = combos[obj.combo % combos.length];
      let alpha = clamp((tMs - spawnTime) / fadeIn, 0, 1);

      if (isHd && obj.type !== 'spinner') {
        const hdStart = spawnTime + preempt * 0.4;
        const hdDur = preempt * 0.3;
        if (tMs >= hdStart) {
          alpha *= clamp(1 - (tMs - hdStart) / hdDur, 0, 1);
        }
      }

      if (obj.type === 'spinner') {
        if (tMs > obj.endTime) alpha *= clamp(1 - (tMs - obj.endTime) / 240, 0, 1);
        this._drawSpinner(ctx, obj, tMs, pf, alpha);
        continue;
      }

      const [cx, cy] = this._osuToCanvas(obj.x, obj.y, pf);
      const judged = this.options.mode === 'play' ? this.judgments.get(obj.id) : null;

      if (obj.type === 'circle') {
        if (tMs < obj.time && !judged) {
          const apFrac = clamp((tMs - spawnTime) / preempt, 0, 1);
          this._drawHitCircleVisual(ctx, cx, cy, rgb, obj.num, radiusPx, spriteScale, alpha, apFrac, isHd && i > 0);
        } else {
          const hitAge = judged ? tMs - judged.time : tMs - obj.time;
          const burst = clamp(hitAge / 240, 0, 1);
          if (burst < 1) {
            const lit = this.cache.get('lighting');
            const judgeKind = judged ? judged.kind : (obj.demoJudge || '300');
            if (lit && !this.hiddenSet.has('hitlighting') && judgeKind !== 'miss') {
              drawCentered(ctx, lit, cx, cy, spriteScale * (1 + burst * 0.25), (1 - burst) * 0.55);
            }
            if (judgeKind !== 'miss') {
              this._drawHitCircleVisual(
                ctx,
                cx,
                cy,
                rgb,
                obj.num,
                radiusPx,
                spriteScale * (1 + burst * 0.4),
                1 - burst,
                null,
                true
              );
            }
          }
          this._drawJudgment(ctx, cx, cy, judged ? judged.kind : (obj.demoJudge || '300'), hitAge, pf.scale);
        }
      } else if (obj.type === 'slider') {
        let bodyAlpha = alpha;
        if (tMs > obj.endTime) {
          bodyAlpha *= clamp(1 - (tMs - obj.endTime) / 240, 0, 1);
        }

        // Draw offscreen-composited shaded slider body with uniform opacity
        const bodyCanvas = this._getSliderCanvas(obj, radiusPx, rgb, pf);
        ctx.save();
        ctx.globalAlpha = 0.78 * bodyAlpha;
        ctx.drawImage(bodyCanvas, 0, 0);
        ctx.restore();

        // Slider ticks
        const tickSp = this.cache.get('sliderscorepoint');
        for (const tk of obj.ticks) {
          if (tMs < tk.time && tMs >= spawnTime) {
            const [tx, ty] = this._osuToCanvas(tk.x, tk.y, pf);
            if (tickSp) {
              drawCentered(ctx, tickSp, tx, ty, spriteScale * 0.85, bodyAlpha);
            } else {
              ctx.save();
              ctx.globalAlpha = bodyAlpha;
              ctx.fillStyle = '#fff';
              ctx.beginPath();
              ctx.arc(tx, ty, 4 * pf.scale, 0, Math.PI * 2);
              ctx.fill();
              ctx.restore();
            }
          }
        }

        // Slider end circle (respects hiddenSet)
        if (!this.hiddenSet.has('sliderend')) {
          const endPt = pointAtFraction(obj.sampled, 1);
          const [ex, ey] = this._osuToCanvas(endPt.x, endPt.y, pf);
          const endC = this.cache.getTinted('sliderendcircle', rgb);
          const endO = this.cache.get('sliderendcircleoverlay');
          if (endC) drawCentered(ctx, endC, ex, ey, spriteScale, bodyAlpha);
          if (endO) drawCentered(ctx, endO, ex, ey, spriteScale, bodyAlpha);
        }

        // Pulsing reverse arrow when repeats > 1
        if (obj.repeats > 1 && tMs < obj.time + obj.spanDuration) {
          const endPt = pointAtFraction(obj.sampled, 1);
          const [ex, ey] = this._osuToCanvas(endPt.x, endPt.y, pf);
          const revAng = this.options.mods.hr ? Math.PI - endPt.ang : endPt.ang + Math.PI;
          const pulse = 1 + Math.sin((tMs / 150) * Math.PI) * 0.1;
          const revSp = this.cache.get('reversearrow');
          if (revSp) {
            drawCentered(ctx, revSp, ex, ey, spriteScale * 0.9 * pulse, bodyAlpha, revAng);
          }
        }

        // Head hitcircle
        if (tMs < obj.time) {
          const apFrac = clamp((tMs - spawnTime) / preempt, 0, 1);
          this._drawHitCircleVisual(ctx, cx, cy, rgb, obj.num, radiusPx, spriteScale, alpha, apFrac, isHd && i > 0);
        } else {
          const headAge = tMs - obj.time;
          if (headAge < 220) {
            const b = headAge / 220;
            this._drawHitCircleVisual(ctx, cx, cy, rgb, obj.num, radiusPx, spriteScale * (1 + b * 0.35), 1 - b, null, true);
          }
          if (tMs <= obj.endTime) {
            const elapsed = tMs - obj.time;
            const spanIdx = Math.min(obj.repeats - 1, Math.floor(elapsed / obj.spanDuration));
            const localFrac = (elapsed - spanIdx * obj.spanDuration) / obj.spanDuration;
            const pathFrac = spanIdx % 2 === 0 ? localFrac : 1 - localFrac;
            const pt = pointAtFraction(obj.sampled, pathFrac);
            const [bx, by] = this._osuToCanvas(pt.x, pt.y, pf);
            const followSp = this.cache.get('sliderfollowcircle');
            if (followSp) drawCentered(ctx, followSp, bx, by, spriteScale * 1.0, 0.92);
            const ballSp = this.iniFields.allowSliderBallTint
              ? this.cache.getTinted('sliderb0', rgb) || this.cache.getTinted('sliderb', rgb)
              : this.cache.get('sliderb0') || this.cache.get('sliderb');
            const ballAng = this.options.mods.hr ? -pt.ang : pt.ang;
            drawCentered(ctx, ballSp, bx, by, spriteScale, 1, ballAng);
          } else {
            const [ex, ey] = this._osuToCanvas(obj.endX, obj.endY, pf);
            this._drawJudgment(ctx, ex, ey, judged ? judged.kind : '300', tMs - obj.endTime, pf.scale);
          }
        }
      }
    }

    // 5. Playfield border overlay
    if (this.borderCanvas) {
      ctx.drawImage(this.borderCanvas, 0, 0, W, H);
    }

    // 6. Auto events & HUD
    this._updateAutoEvents(tMs);
    if (this.options.showHud) {
      const stats =
        this.options.mode === 'play'
          ? {
              combo: this.combo,
              score: this.score,
              acc: this.accCount ? (this.accSum / this.accCount) * 100 : 100,
              hp: this.hp,
            }
          : this._computeAutoHudStats(tMs);
      this._drawHud(ctx, W, H, tMs, stats);
    }

    // 7. Cursor & interpolated trail
    let curX = pf.ox + pf.pfW / 2;
    let curY = pf.oy + pf.pfH / 2;
    if (this.options.mode === 'play' && this.mouseInside) {
      [curX, curY] = this._osuToCanvas(this.mouseX, this.mouseY, pf);
    } else {
      [curX, curY] = this._computeAutoCursor(tMs, pf);
      if (this.playing) this._pushTrailPoint(curX, curY, nowMs);
    }

    const trailLife = 165;
    this.trail = this.trail.filter((pt) => nowMs - pt.t < trailLife);
    const trailSp = this.cache.get('cursortrail');
    if (trailSp && this.trail.length) {
      const tScale = (this.isMini ? 0.55 : 0.92) * (pf.scale / 1.5);
      for (const pt of this.trail) {
        const a = clamp(1 - (nowMs - pt.t) / trailLife, 0, 1);
        drawCentered(ctx, trailSp, pt.x, pt.y, Math.max(0.32, tScale), a * 0.65);
      }
    }

    const curSp = this.cache.get('cursor');
    const curMid = this.cache.get('cursormiddle');
    const expand = this.iniFields.cursorExpand ? 1 + this.clickPulse * 0.28 : 1;
    const angle = this.iniFields.cursorRotate ? (tMs / 1000) * 1.4 : 0;
    const cScale = Math.max(0.45, (this.isMini ? 0.62 : 0.95) * (pf.scale / 1.5));
    if (curSp) {
      drawCentered(ctx, curSp, curX, curY, cScale * expand, 1, angle);
      if (curMid) drawCentered(ctx, curMid, curX, curY, cScale, 1);
    } else {
      ctx.save();
      ctx.strokeStyle = '#ff66aa';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(curX, curY, 10 * expand, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
  }
}

export async function renderSkinCompositeThumbnail(filesMap, skinIniText) {
  const cache = new SpriteCache();
  await cache.loadFromFiles(filesMap);
  const fields = fieldsFromIni(skinIniText || '');
  const combos = fields.combos && fields.combos.length ? fields.combos : DEFAULT_COMBOS;

  const c = document.createElement('canvas');
  c.width = 280;
  c.height = 156;
  const ctx = c.getContext('2d');

  const bg = ctx.createLinearGradient(0, 0, 280, 156);
  bg.addColorStop(0, '#191b2e');
  bg.addColorStop(1, '#0d0f1a');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 280, 156);

  const positions = [
    [82, 82, 0, '1'],
    [146, 66, 1, '2'],
    [208, 86, 2, '3'],
  ];
  for (const [x, y, idx, num] of positions) {
    const rgb = combos[idx % combos.length];
    const hc = cache.getTinted('hitcircle', rgb);
    const hco = cache.get('hitcircleoverlay');
    if (hc) drawCentered(ctx, hc, x, y, 0.62);
    else {
      ctx.beginPath();
      ctx.arc(x, y, 32, 0, Math.PI * 2);
      ctx.fillStyle = `rgb(${rgb[0]},${rgb[1]},${rgb[2]})`;
      ctx.fill();
    }
    drawDigitString(ctx, cache, fields.hitCirclePrefix || 'default', num, fields.hitCircleOverlap || 0, x, y, 0.56, 'center');
    if (hco) drawCentered(ctx, hco, x, y, 0.62);
  }

  const cur = cache.get('cursor');
  if (cur) drawCentered(ctx, cur, 236, 118, 0.62);

  combos.slice(0, 6).forEach((rgb, i) => {
    ctx.beginPath();
    ctx.arc(20 + i * 18, 136, 6, 0, Math.PI * 2);
    ctx.fillStyle = `rgb(${rgb[0]},${rgb[1]},${rgb[2]})`;
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.45)';
    ctx.lineWidth = 1;
    ctx.stroke();
  });

  return c.toDataURL('image/png');
}
