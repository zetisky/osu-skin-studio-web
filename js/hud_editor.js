// Interactive osu!lazer HUD Layout Editor (MainHUDComponents.json).
// Drag widgets on a scaled 1366x768 stage, adjust Anchor/Origin/Scale/Position,
// add or remove components, and preview/copy the live JSON.

import {
  STAGE,
  HUD_TYPES,
  shortType,
  anchorFracs,
  makeAnchor,
  newComponent,
  typeSuffix,
  defaultHudLayout,
  compSize,
  compBox,
  setAnchorKeep,
  setOriginKeep,
} from './core.js';
import { drawDigitString } from './preview.js';

export class HudLayoutEditor {
  constructor(canvas, cache, onChange) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.cache = cache;
    this.onChange = onChange;
    this.layout = defaultHudLayout();
    this.selected = null; // { section, index }
    this.dragging = null; // { section, index, startX, startY, origPosX, origPosY, scale }
    this.stageRect = { ox: 0, oy: 0, k: 1 };
    this.snapEnabled = true;
    this.snapThreshold = 12;
    this.activeGuides = { x: null, y: null };
    this._bindEvents();
  }

  setSnapEnabled(enabled) {
    this.snapEnabled = Boolean(enabled);
    if (!this.snapEnabled) {
      this.activeGuides = { x: null, y: null };
      this.render();
    }
  }

  _compMetrics(comp) {
    const st = shortType(comp);
    const base = HUD_TYPES[st]?.size || [120, 48];
    const size = compSize(comp, base);
    const [left, top, w, h] = compBox(comp, size);
    const [fx, fy] = anchorFracs(comp.Anchor);
    const [ox, oy] = anchorFracs(comp.Origin);
    return { size, left, top, w, h, fx, fy, ox, oy };
  }

  _setBoxLeftTop(comp, targetLeft, targetTop) {
    const { w, h, fx, fy, ox, oy } = this._compMetrics(comp);
    comp.Position.x = Math.round((targetLeft + ox * w - fx * STAGE[0]) * 10) / 10;
    comp.Position.y = Math.round((targetTop + oy * h - fy * STAGE[1]) * 10) / 10;
  }

  setLayout(layout) {
    this.layout = layout && layout.DrawableInfo ? JSON.parse(JSON.stringify(layout)) : defaultHudLayout();
    if (!this.layout.DrawableInfo.global) this.layout.DrawableInfo.global = [];
    if (!this.layout.DrawableInfo.osu) this.layout.DrawableInfo.osu = [];
    if (this.selected && !this._getComp(this.selected)) {
      this.selected = null;
    }
    this.render();
  }

  getLayout() {
    return this.layout;
  }

  _getComp(ref) {
    if (!ref) return null;
    const arr = this.layout.DrawableInfo?.[ref.section];
    return arr && arr[ref.index] ? arr[ref.index] : null;
  }

  _allItems() {
    const out = [];
    for (const section of ['global', 'osu']) {
      const arr = this.layout.DrawableInfo?.[section] || [];
      arr.forEach((comp, index) => out.push({ section, index, comp }));
    }
    return out;
  }

  _computeStageRect() {
    const pad = 14;
    const cw = this.canvas.width;
    const ch = this.canvas.height;
    const k = Math.min((cw - pad * 2) / STAGE[0], (ch - pad * 2) / STAGE[1]);
    const w = STAGE[0] * k;
    const h = STAGE[1] * k;
    this.stageRect = { ox: (cw - w) / 2, oy: (ch - h) / 2, k };
    return this.stageRect;
  }

  _clientToStage(e) {
    const r = this.canvas.getBoundingClientRect();
    const cx = ((e.clientX - r.left) / r.width) * this.canvas.width;
    const cy = ((e.clientY - r.top) / r.height) * this.canvas.height;
    const { ox, oy, k } = this._computeStageRect();
    return [(cx - ox) / k, (cy - oy) / k];
  }

  _hitTest(sx, sy) {
    const items = this._allItems();
    for (let i = items.length - 1; i >= 0; i--) {
      const it = items[i];
      const st = shortType(it.comp);
      const base = HUD_TYPES[st]?.size || [120, 48];
      const size = compSize(it.comp, base);
      const [left, top, w, h] = compBox(it.comp, size);
      if (sx >= left && sx <= left + w && sy >= top && sy <= top + h) {
        return it;
      }
    }
    return null;
  }

  _bindEvents() {
    this.canvas.addEventListener('pointerdown', (e) => {
      if (typeof this.canvas.focus === 'function') {
        this.canvas.focus({ preventScroll: true });
      }
      const [sx, sy] = this._clientToStage(e);
      const hit = this._hitTest(sx, sy);
      if (hit) {
        this.selected = { section: hit.section, index: hit.index };
        this.dragging = {
          section: hit.section,
          index: hit.index,
          startX: sx,
          startY: sy,
          origX: Number(hit.comp.Position.x || 0),
          origY: Number(hit.comp.Position.y || 0),
        };
        this.canvas.setPointerCapture(e.pointerId);
      } else {
        this.selected = null;
      }
      this.activeGuides = { x: null, y: null };
      this.render();
      if (this.onChange) this.onChange(this.layout, this.selected, 'select');
    });

    this.canvas.addEventListener('pointermove', (e) => {
      if (!this.dragging) return;
      const [sx, sy] = this._clientToStage(e);
      const comp = this._getComp(this.dragging);
      if (!comp) return;
      comp.Position.x = Math.round((this.dragging.origX + (sx - this.dragging.startX)) * 10) / 10;
      comp.Position.y = Math.round((this.dragging.origY + (sy - this.dragging.startY)) * 10) / 10;

      if (this.snapEnabled && !e.altKey) {
        const { left: rawLeft, top: rawTop, w, h } = this._compMetrics(comp);
        const pfH = STAGE[1] * 0.8;
        const pfW = pfH * (4 / 3);
        const pfLeft = (STAGE[0] - pfW) / 2;
        const pfRight = STAGE[0] - pfLeft;
        const pfTop = (STAGE[1] - pfH) / 2;
        const pfBottom = STAGE[1] - pfTop;

        const primaryX = [0, STAGE[0] / 2, STAGE[0]];
        const primaryY = [0, STAGE[1] / 2, STAGE[1]];
        const secondaryX = [pfLeft, pfRight];
        const secondaryY = [pfTop, pfBottom];

        for (const it of this._allItems()) {
          if (it.section === this.dragging.section && it.index === this.dragging.index) continue;
          const m = this._compMetrics(it.comp);
          secondaryX.push(m.left, m.left + m.w / 2, m.left + m.w);
          secondaryY.push(m.top, m.top + m.h / 2, m.top + m.h);
        }

        const findBestSnap = (sources, primaryTargets, secondaryTargets) => {
          for (const targets of [primaryTargets, secondaryTargets]) {
            let bestDelta = 0;
            let bestDist = this.snapThreshold;
            let guide = null;
            for (const src of sources) {
              for (const tgt of targets) {
                const dist = Math.abs(tgt - src);
                if (dist < bestDist) {
                  bestDist = dist;
                  bestDelta = tgt - src;
                  guide = tgt;
                }
              }
            }
            if (guide !== null) return { delta: bestDelta, guide };
          }
          return { delta: 0, guide: null };
        };

        const resX = findBestSnap([rawLeft, rawLeft + w / 2, rawLeft + w], primaryX, secondaryX);
        const resY = findBestSnap([rawTop, rawTop + h / 2, rawTop + h], primaryY, secondaryY);

        if (resX.guide !== null || resY.guide !== null) {
          this._setBoxLeftTop(comp, rawLeft + resX.delta, rawTop + resY.delta);
        }
        this.activeGuides = { x: resX.guide, y: resY.guide };
      } else {
        this.activeGuides = { x: null, y: null };
      }

      this.render();
      if (this.onChange) this.onChange(this.layout, this.selected, 'move');
    });

    const endDrag = () => {
      if (this.dragging) {
        this.dragging = null;
        this.activeGuides = { x: null, y: null };
        this.render();
        if (this.onChange) this.onChange(this.layout, this.selected, 'commit');
      }
    };
    this.canvas.addEventListener('pointerup', endDrag);
    this.canvas.addEventListener('pointercancel', endDrag);
  }

  addComponent(short) {
    const meta = HUD_TYPES[short];
    if (!meta) return;
    const comp = newComponent(short, typeSuffix(this.layout));
    if (!comp) return;
    this.layout.DrawableInfo[meta.section].push(comp);
    this.selected = {
      section: meta.section,
      index: this.layout.DrawableInfo[meta.section].length - 1,
    };
    this.render();
    if (this.onChange) this.onChange(this.layout, this.selected, 'commit');
  }

  deleteSelected() {
    if (!this.selected) return;
    const arr = this.layout.DrawableInfo?.[this.selected.section];
    if (!arr) return;
    arr.splice(this.selected.index, 1);
    this.selected = null;
    this.render();
    if (this.onChange) this.onChange(this.layout, null, 'commit');
  }

  resetDefault() {
    this.layout = defaultHudLayout(typeSuffix(this.layout));
    this.selected = null;
    this.render();
    if (this.onChange) this.onChange(this.layout, null, 'commit');
  }

  updateSelectedAnchor(fx, fy) {
    const comp = this._getComp(this.selected);
    if (!comp) return;
    const st = shortType(comp);
    const size = compSize(comp, HUD_TYPES[st]?.size || [120, 48]);
    setAnchorKeep(comp, makeAnchor(fx, fy), size);
    this.render();
    if (this.onChange) this.onChange(this.layout, this.selected, 'commit');
  }

  updateSelectedOrigin(fx, fy) {
    const comp = this._getComp(this.selected);
    if (!comp) return;
    const st = shortType(comp);
    const size = compSize(comp, HUD_TYPES[st]?.size || [120, 48]);
    setOriginKeep(comp, makeAnchor(fx, fy), size);
    this.render();
    if (this.onChange) this.onChange(this.layout, this.selected, 'commit');
  }

  updateSelectedProps({ x, y, scale }) {
    const comp = this._getComp(this.selected);
    if (!comp) return;
    if (x !== undefined && !Number.isNaN(Number(x))) comp.Position.x = Number(x);
    if (y !== undefined && !Number.isNaN(Number(y))) comp.Position.y = Number(y);
    if (scale !== undefined && !Number.isNaN(Number(scale))) {
      const s = Math.max(0.2, Math.min(3, Number(scale)));
      comp.Scale = { x: s, y: s };
    }
    this.render();
    if (this.onChange) this.onChange(this.layout, this.selected, 'commit');
  }

  alignSelected(mode) {
    const comp = this._getComp(this.selected);
    if (!comp) return;
    const { left, top, w, h } = this._compMetrics(comp);
    let nextLeft = left;
    let nextTop = top;
    if (mode === 'left') nextLeft = 0;
    else if (mode === 'centerH') nextLeft = (STAGE[0] - w) / 2;
    else if (mode === 'right') nextLeft = STAGE[0] - w;
    else if (mode === 'top') nextTop = 0;
    else if (mode === 'centerV') nextTop = (STAGE[1] - h) / 2;
    else if (mode === 'bottom') nextTop = STAGE[1] - h;
    else if (mode === 'center') {
      nextLeft = (STAGE[0] - w) / 2;
      nextTop = (STAGE[1] - h) / 2;
    }
    this._setBoxLeftTop(comp, nextLeft, nextTop);
    this.render();
    if (this.onChange) this.onChange(this.layout, this.selected, 'commit');
  }

  snapSelectedToGrid(gx, gy) {
    const comp = this._getComp(this.selected);
    if (!comp) return;
    const { w, h } = this._compMetrics(comp);
    const targetLeft = gx * (STAGE[0] - w);
    const targetTop = gy * (STAGE[1] - h);
    this._setBoxLeftTop(comp, targetLeft, targetTop);
    this.render();
    if (this.onChange) this.onChange(this.layout, this.selected, 'commit');
  }

  nudgeSelected(dx, dy) {
    const comp = this._getComp(this.selected);
    if (!comp) return;
    comp.Position.x = Math.round((Number(comp.Position.x || 0) + dx) * 10) / 10;
    comp.Position.y = Math.round((Number(comp.Position.y || 0) + dy) * 10) / 10;
    this.render();
    if (this.onChange) this.onChange(this.layout, this.selected, 'commit');
  }

  clearSelection() {
    this.selected = null;
    this.activeGuides = { x: null, y: null };
    this.render();
    if (this.onChange) this.onChange(this.layout, null, 'select');
  }

  render() {
    const ctx = this.ctx;
    const cw = this.canvas.width;
    const ch = this.canvas.height;
    ctx.clearRect(0, 0, cw, ch);

    const { ox, oy, k } = this._computeStageRect();
    const sw = STAGE[0] * k;
    const sh = STAGE[1] * k;

    // Stage background
    ctx.fillStyle = '#0c0e19';
    ctx.fillRect(ox, oy, sw, sh);

    // Subtle 4:3 osu! playfield guide in center
    const pfH = sh * 0.8;
    const pfW = pfH * (4 / 3);
    ctx.strokeStyle = 'rgba(255,255,255,0.08)';
    ctx.lineWidth = 1;
    ctx.strokeRect(ox + (sw - pfW) / 2, oy + (sh - pfH) / 2, pfW, pfH);

    // Center crosshairs
    ctx.setLineDash([4, 6]);
    ctx.strokeStyle = 'rgba(255,255,255,0.05)';
    ctx.beginPath();
    ctx.moveTo(ox + sw / 2, oy);
    ctx.lineTo(ox + sw / 2, oy + sh);
    ctx.moveTo(ox, oy + sh / 2);
    ctx.lineTo(ox + sw, oy + sh / 2);
    ctx.stroke();
    ctx.setLineDash([]);

    // Draw components
    for (const it of this._allItems()) {
      const st = shortType(it.comp);
      const meta = HUD_TYPES[st] || { label: st, size: [120, 48] };
      const size = compSize(it.comp, meta.size);
      const [left, top, w, h] = compBox(it.comp, size);
      const x = ox + left * k;
      const y = oy + top * k;
      const rw = w * k;
      const rh = h * k;
      const isSel =
        this.selected && this.selected.section === it.section && this.selected.index === it.index;

      // Component fill
      ctx.fillStyle = isSel ? 'rgba(255,102,170,0.16)' : 'rgba(255,255,255,0.05)';
      ctx.fillRect(x, y, rw, rh);

      // Draw representative mockup using loaded skin sprites
      ctx.save();
      ctx.beginPath();
      ctx.rect(x, y, rw, rh);
      ctx.clip();
      if (st === 'LegacyScoreCounter') {
        drawDigitString(ctx, this.cache, 'score', '01234567', 2, x + rw - 4, y + rh / 2, Math.max(0.25, rh / 56), 'right');
      } else if (st === 'LegacyAccuracyCounter') {
        drawDigitString(ctx, this.cache, 'score', '98.42%', 2, x + rw - 4, y + rh / 2, Math.max(0.22, rh / 52), 'right');
      } else if (st === 'LegacyDefaultComboCounter') {
        drawDigitString(ctx, this.cache, 'score', '428x', 2, x + 4, y + rh / 2, Math.max(0.28, rh / 54), 'left');
      } else if (st === 'LegacyHealthDisplay') {
        const bgSp = this.cache.get('scorebar-bg');
        const fillSp = this.cache.get('scorebar-colour');
        if (bgSp) ctx.drawImage(bgSp.img, x, y, rw, rh);
        if (fillSp) ctx.drawImage(fillSp.img, x + 3, y + rh * 0.2, rw * 0.72, rh * 0.45);
      } else if (st === 'LegacyBarHitErrorMeter') {
        ctx.fillStyle = 'rgba(255, 200, 70, 0.55)';
        ctx.fillRect(x, y + rh * 0.35, rw, rh * 0.3);
        ctx.fillStyle = 'rgba(110, 220, 120, 0.7)';
        ctx.fillRect(x + rw * 0.2, y + rh * 0.35, rw * 0.6, rh * 0.3);
        ctx.fillStyle = 'rgba(90, 210, 255, 0.9)';
        ctx.fillRect(x + rw * 0.4, y + rh * 0.35, rw * 0.2, rh * 0.3);
        ctx.fillStyle = '#fff';
        ctx.fillRect(x + rw / 2 - 1, y + 1, 2, rh - 2);
      } else {
        ctx.fillStyle = 'rgba(255,255,255,0.78)';
        ctx.font = '600 10px "Segoe UI", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(meta.label, x + rw / 2, y + rh / 2, Math.max(16, rw - 8));
      }
      ctx.restore();

      // Border
      ctx.strokeStyle = isSel ? '#ff66aa' : 'rgba(255,255,255,0.28)';
      ctx.lineWidth = isSel ? 2 : 1;
      ctx.strokeRect(x, y, rw, rh);

      // Anchor dot when selected
      if (isSel) {
        const [fx, fy] = anchorFracs(it.comp.Anchor);
        const ax = ox + fx * STAGE[0] * k;
        const ay = oy + fy * STAGE[1] * k;
        ctx.strokeStyle = 'rgba(255,102,170,0.65)';
        ctx.lineWidth = 1;
        ctx.setLineDash([3, 3]);
        ctx.beginPath();
        ctx.moveTo(ax, ay);
        ctx.lineTo(x + rw / 2, y + rh / 2);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = '#ff66aa';
        ctx.beginPath();
        ctx.arc(ax, ay, 4.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Magnetic snap guide lines
    if (this.activeGuides.x !== null || this.activeGuides.y !== null) {
      ctx.save();
      ctx.strokeStyle = '#60d6ff';
      ctx.lineWidth = 1.25;
      ctx.setLineDash([4, 4]);
      if (this.activeGuides.x !== null) {
        const gx = ox + this.activeGuides.x * k;
        ctx.beginPath();
        ctx.moveTo(gx, oy);
        ctx.lineTo(gx, oy + sh);
        ctx.stroke();
      }
      if (this.activeGuides.y !== null) {
        const gy = oy + this.activeGuides.y * k;
        ctx.beginPath();
        ctx.moveTo(ox, gy);
        ctx.lineTo(ox + sw, gy);
        ctx.stroke();
      }
      ctx.setLineDash([]);
      if (this.activeGuides.x !== null && this.activeGuides.y !== null) {
        const ix = ox + this.activeGuides.x * k;
        const iy = oy + this.activeGuides.y * k;
        ctx.strokeStyle = 'rgba(96,214,255,0.45)';
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.arc(ix, iy, 5, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = '#60d6ff';
        ctx.beginPath();
        ctx.arc(ix, iy, 2.5, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // Stage outer border
    ctx.strokeStyle = 'rgba(255,255,255,0.2)';
    ctx.lineWidth = 1;
    ctx.strokeRect(ox, oy, sw, sh);
  }
}
