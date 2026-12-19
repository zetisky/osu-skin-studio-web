// Image recoloring and resizing engine ported from osu-Skin-Studio's imaging.py.
// Supports 5 blend modes (including detail-preserving luminance-stretch tint)
// and 7 gradient patterns (solid, linear, reflected, radial, conical, bands, rings).

export const MODE_LABELS = [
  ['tint', 'Tint — preserva brilho e detalhes (recomendado)'],
  ['overlay', 'Sobreposição sólida — cor chapada'],
  ['multiply', 'Multiply (escurece)'],
  ['screen', 'Screen (clareia)'],
  ['softlight', 'Soft light (tint suave)'],
];

export const PATTERN_LABELS = [
  ['solid', 'Cor sólida'],
  ['linear', 'Gradiente linear'],
  ['reflected', 'Gradiente refletido'],
  ['radial', 'Gradiente radial'],
  ['conical', 'Cônico / sweep'],
  ['bands', 'Faixas rígidas'],
  ['rings', 'Anéis rígidos'],
];

function rgbStr([r, g, b]) {
  return `rgb(${Math.round(r)}, ${Math.round(g)}, ${Math.round(b)})`;
}

export function computeStops(spec) {
  const cols = (spec.colors && spec.colors.length ? spec.colors : [[255, 102, 170]]).slice(0, 5);
  const n = cols.length;
  const rawWeights = Array.isArray(spec.weights) ? spec.weights : [];
  const ws = [];
  for (let i = 0; i < n; i++) {
    ws.push(Math.max(0.01, Number(rawWeights[i] ?? 1)));
  }
  const total = ws.reduce((a, b) => a + b, 0);
  const hard = spec.pattern === 'bands' || spec.pattern === 'rings';
  let st = [];
  let cum = 0;
  for (let i = 0; i < n; i++) {
    const a = cum / total;
    const b = (cum + ws[i]) / total;
    cum += ws[i];
    if (hard) {
      st.push([a > 0 ? a + 1e-4 : 0, cols[i]]);
      st.push([b < 1 ? b - 1e-4 : 1, cols[i]]);
    } else {
      st.push([(a + b) / 2, cols[i]]);
    }
  }
  if (!hard) {
    st = [[0, cols[0]], ...st, [1, cols[n - 1]]];
  }
  if (spec.pattern === 'reflected') {
    const firstHalf = st.map(([p, c]) => [p / 2, c]);
    const secondHalf = [...st].reverse().map(([p, c]) => [1 - p / 2, c]);
    st = [...firstHalf, ...secondHalf];
  }
  return st;
}

export function makeGradientFill(ctx, spec, w, h) {
  const cols = (spec.colors && spec.colors.length ? spec.colors : [[255, 102, 170]]);
  if (spec.pattern === 'solid' || cols.length === 1) {
    return rgbStr(cols[0]);
  }
  const cx = w / 2;
  const cy = h / 2;
  const pat = spec.pattern;
  const stops = computeStops(spec);
  let grad;

  if (pat === 'linear' || pat === 'reflected' || pat === 'bands') {
    const rad = ((Number(spec.angle) || 0) * Math.PI) / 180;
    const dx = Math.cos(rad);
    const dy = Math.sin(rad);
    const half = (Math.abs(w * dx) + Math.abs(h * dy)) / 2 || 1;
    grad = ctx.createLinearGradient(cx - dx * half, cy - dy * half, cx + dx * half, cy + dy * half);
  } else if (pat === 'radial' || pat === 'rings') {
    grad = ctx.createRadialGradient(cx, cy, 0, cx, cy, Math.max(w, h) / 2 || 1);
  } else {
    const rad = ((Number(spec.angle) || 0) * Math.PI) / 180;
    if (typeof ctx.createConicGradient === 'function') {
      grad = ctx.createConicGradient(rad, cx, cy);
    } else {
      grad = ctx.createLinearGradient(0, 0, w, h);
    }
  }

  for (const [pos, c] of stops) {
    grad.addColorStop(Math.max(0, Math.min(1, pos)), rgbStr(c));
  }
  return grad;
}

function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  return c;
}

/**
 * Colors the image with the chosen color/gradient while keeping light/dark detail.
 * Uses 2%–98% luminance histogram stretch + alpha-cubed glow protection.
 */
export function tintDetail(srcCanvas, spec) {
  const w = srcCanvas.width;
  const h = srcCanvas.height;
  const out = makeCanvas(w, h);
  const ctx = out.getContext('2d');
  ctx.drawImage(srcCanvas, 0, 0);
  const imgData = ctx.getImageData(0, 0, w, h);
  const px = imgData.data;

  const layCanvas = makeCanvas(w, h);
  const lctx = layCanvas.getContext('2d');
  lctx.fillStyle = makeGradientFill(lctx, spec, w, h);
  lctx.fillRect(0, 0, w, h);
  const lay = lctx.getImageData(0, 0, w, h).data;

  const n = w * h;
  const lums = new Int16Array(n);
  lums.fill(-1);
  const hist = new Uint32Array(256);
  let total = 0;

  for (let i = 0; i < n; i++) {
    const o = i * 4;
    const a = px[o + 3];
    if (a >= 24) {
      const L = (px[o] * 54 + px[o + 1] * 183 + px[o + 2] * 19) >> 8;
      lums[i] = L;
      const weight = (a * a) >> 8;
      hist[L] += weight;
      total += weight;
    }
  }

  let lo = 0;
  let hi = 255;
  if (total > 0) {
    let acc = 0;
    for (let L = 0; L < 256; L++) {
      acc += hist[L];
      if (acc >= total * 0.02) {
        lo = L;
        break;
      }
    }
    acc = 0;
    for (let L = 255; L >= 0; L--) {
      acc += hist[L];
      if (acc >= total * 0.02) {
        hi = L;
        break;
      }
    }
  }

  const span = hi - lo;
  const d = Math.max(0, Math.min(1, Number(spec.detail ?? 1)));
  const st = Math.max(0, Math.min(1, Number(spec.strength ?? 1)));

  for (let i = 0; i < n; i++) {
    const o = i * 4;
    const a = px[o + 3];
    if (a === 0) continue;
    const L = lums[i];
    let g = 1.0;
    if (L >= 0) {
      const ls = span < 10 ? 1.0 : Math.min(1, Math.max(0, (L - lo) / span));
      const af = a / 255;
      g = 1.0 + d * af * af * af * (0.25 + 0.75 * Math.pow(ls, 1.8) - 1.0);
    }
    const r = px[o];
    const gr = px[o + 1];
    const b = px[o + 2];
    px[o] = Math.min(255, Math.max(0, Math.round(r + (lay[o] * g - r) * st)));
    px[o + 1] = Math.min(255, Math.max(0, Math.round(gr + (lay[o + 1] * g - gr) * st)));
    px[o + 2] = Math.min(255, Math.max(0, Math.round(b + (lay[o + 2] * g - b) * st)));
  }

  ctx.putImageData(imgData, 0, 0);
  return out;
}

export function scaleCanvas(srcCanvas, factor) {
  const f = Number(factor ?? 1);
  if (Math.abs(f - 1) < 0.005) return srcCanvas;
  const nw = Math.max(1, Math.round(srcCanvas.width * f));
  const nh = Math.max(1, Math.round(srcCanvas.height * f));
  const out = makeCanvas(nw, nh);
  const ctx = out.getContext('2d');
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(srcCanvas, 0, 0, nw, nh);
  return out;
}

export function recolorCanvas(srcCanvas, spec) {
  if (spec.mode === 'tint') {
    return tintDetail(srcCanvas, spec);
  }
  const w = srcCanvas.width;
  const h = srcCanvas.height;
  const out = makeCanvas(w, h);
  const ctx = out.getContext('2d');
  ctx.drawImage(srcCanvas, 0, 0);

  const fill = makeGradientFill(ctx, spec, w, h);
  const strength = Math.max(0, Math.min(1, Number(spec.strength ?? 1)));

  if (spec.mode === 'overlay') {
    ctx.save();
    ctx.globalCompositeOperation = 'source-atop';
    ctx.globalAlpha = strength;
    ctx.fillStyle = fill;
    ctx.fillRect(0, 0, w, h);
    ctx.restore();
    return out;
  }

  const layer = makeCanvas(w, h);
  const lctx = layer.getContext('2d');
  lctx.fillStyle = makeGradientFill(lctx, spec, w, h);
  lctx.fillRect(0, 0, w, h);
  lctx.globalCompositeOperation = 'destination-in';
  lctx.drawImage(srcCanvas, 0, 0);

  const blendMap = {
    multiply: 'multiply',
    screen: 'screen',
    softlight: 'soft-light',
  };
  ctx.save();
  ctx.globalCompositeOperation = blendMap[spec.mode] || 'multiply';
  ctx.globalAlpha = strength;
  ctx.drawImage(layer, 0, 0);
  ctx.restore();
  return out;
}

export function tintMultiply(img, rgb) {
  const w = img.naturalWidth || img.width;
  const h = img.naturalHeight || img.height;
  if (!w || !h) return makeCanvas(1, 1);
  const out = makeCanvas(w, h);
  const ctx = out.getContext('2d');
  ctx.drawImage(img, 0, 0);
  ctx.globalCompositeOperation = 'multiply';
  ctx.fillStyle = rgbStr(rgb);
  ctx.fillRect(0, 0, w, h);
  ctx.globalCompositeOperation = 'destination-in';
  ctx.drawImage(img, 0, 0);
  return out;
}

export async function blobToCanvas(blob) {
  const url = URL.createObjectURL(blob);
  try {
    const img = await new Promise((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = reject;
      el.src = url;
    });
    const c = makeCanvas(img.naturalWidth || img.width, img.naturalHeight || img.height);
    c.getContext('2d').drawImage(img, 0, 0);
    return c;
  } finally {
    URL.revokeObjectURL(url);
  }
}

function canvasToPngBlob(canvas) {
  return new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
}

export async function recolorBlobMap(filesMap, spec, { recolor = true, scale = 1.0 } = {}) {
  const out = new Map();
  for (const [name, blob] of filesMap.entries()) {
    if (!name.toLowerCase().endsWith('.png')) {
      out.set(name, blob);
      continue;
    }
    try {
      let c = await blobToCanvas(blob);
      if (recolor) c = recolorCanvas(c, spec);
      c = scaleCanvas(c, scale);
      out.set(name, await canvasToPngBlob(c));
    } catch {
      out.set(name, blob);
    }
  }
  return out;
}
