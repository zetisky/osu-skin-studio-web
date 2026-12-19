// Hit circle / score / combo number generator from system or custom .ttf/.otf/.woff2 fonts.
// Generates crisp normal + @2x PNG sprites with shared digit widths so numbers never jitter.

export const NUMBER_CHARS = {
  hitnumbers: Array.from({ length: 10 }, (_, d) => [String(d), `default-${d}`]),
  scorenumbers: [
    ...Array.from({ length: 10 }, (_, d) => [String(d), `score-${d}`]),
    [',', 'score-comma'],
    ['.', 'score-dot'],
    ['%', 'score-percent'],
    ['x', 'score-x'],
  ],
  combonumbers: [
    ...Array.from({ length: 10 }, (_, d) => [String(d), `combo-${d}`]),
    ['x', 'combo-x'],
  ],
};

export const BUILTIN_FONTS = [
  'Segoe UI',
  'Arial',
  'Verdana',
  'Trebuchet MS',
  'Tahoma',
  'Georgia',
  'Impact',
  'Consolas',
  'Courier New',
  'Calibri',
  'Century Gothic',
  'Franklin Gothic Medium',
];

const loadedCustomFonts = new Set();

export async function loadCustomFont(file) {
  const baseName = file.name.replace(/\.(ttf|otf|woff2|woff)$/i, '').replace(/["']/g, '').trim() || 'CustomFont';
  const ab = await file.arrayBuffer();
  const face = new FontFace(baseName, ab);
  const loaded = await face.load();
  document.fonts.add(loaded);
  loadedCustomFonts.add(baseName);
  return baseName;
}

export function getAvailableFonts() {
  return [...loadedCustomFonts, ...BUILTIN_FONTS];
}

function rgbStr([r, g, b]) {
  return `rgb(${Math.round(r)}, ${Math.round(g)}, ${Math.round(b)})`;
}

export function renderNumberSet(kind, style, scale = 1.0) {
  const chars = NUMBER_CHARS[kind] || NUMBER_CHARS.hitnumbers;
  const px = Math.max(8, Math.round((style.px || 56) * scale));
  const weight = style.bold ? '800' : '400';
  const slant = style.italic ? 'italic ' : '';
  const family = `"${String(style.family || 'Segoe UI').replace(/"/g, '')}", sans-serif`;
  const font = `${slant}${weight} ${px}px ${family}`;

  const outlineW = Math.max(0, Number(style.outlineW || 0)) * scale;
  const glowBlur = style.shadow ? Math.max(4, Number(style.shadowBlur || 10)) * scale : 0;
  const pad = Math.ceil(outlineW + glowBlur * 0.75) + 4;

  const measure = document.createElement('canvas').getContext('2d');
  measure.font = font;

  let maxDigitW = 0;
  let ascent = px * 0.8;
  let descent = px * 0.22;
  const widths = new Map();

  for (const [ch, stem] of chars) {
    const m = measure.measureText(ch);
    const w = Math.max(
      m.width,
      (m.actualBoundingBoxLeft || 0) + (m.actualBoundingBoxRight || 0)
    );
    widths.set(stem, w);
    if (ch >= '0' && ch <= '9') {
      if (w > maxDigitW) maxDigitW = w;
    }
    if (m.actualBoundingBoxAscent) ascent = Math.max(ascent, m.actualBoundingBoxAscent);
    if (m.actualBoundingBoxDescent) descent = Math.max(descent, m.actualBoundingBoxDescent);
  }

  const height = Math.ceil(ascent + descent) + pad * 2;
  const baselineY = pad + ascent;
  const out = new Map();

  for (const [ch, stem] of chars) {
    const isDigit = ch >= '0' && ch <= '9';
    const w = isDigit ? maxDigitW : Math.max(px * 0.25, widths.get(stem) || px * 0.3);
    const cw = Math.max(1, Math.ceil(w) + pad * 2);

    const canvas = document.createElement('canvas');
    canvas.width = cw;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    ctx.font = font;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';

    const cx = cw / 2;

    if (style.shadow) {
      ctx.shadowColor = rgbStr(style.shadowColor || [0, 0, 0]);
      ctx.shadowBlur = glowBlur;
      ctx.shadowOffsetX = 0;
      ctx.shadowOffsetY = Math.round(scale * 2);
    }

    if (outlineW > 0) {
      ctx.lineWidth = outlineW * 2;
      ctx.strokeStyle = rgbStr(style.outline || [0, 0, 0]);
      ctx.strokeText(ch, cx, baselineY);
    }

    if (style.useGradient && style.fill2) {
      const grad = ctx.createLinearGradient(0, baselineY - ascent, 0, baselineY + descent);
      grad.addColorStop(0, rgbStr(style.fill || [255, 255, 255]));
      grad.addColorStop(1, rgbStr(style.fill2));
      ctx.fillStyle = grad;
    } else {
      ctx.fillStyle = rgbStr(style.fill || [255, 255, 255]);
    }
    ctx.fillText(ch, cx, baselineY);

    out.set(stem, canvas);
  }

  return out;
}

export function renderNumberPreviewCanvas(kind, style, targetCanvas) {
  const sampleText =
    kind === 'hitnumbers'
      ? ['default-1', 'default-2', 'default-3', 'default-4', 'default-5', 'default-6', 'default-7', 'default-8', 'default-9', 'default-0']
      : kind === 'scorenumbers'
      ? ['score-9', 'score-8', 'score-7', 'score-comma', 'score-6', 'score-5', 'score-4', 'score-dot', 'score-3', 'score-2', 'score-percent', 'score-x']
      : ['combo-1', 'combo-2', 'combo-3', 'combo-4', 'combo-x'];

  const set = renderNumberSet(kind, style, 1.0);
  const gap = Math.max(0, 8 - Number(style.overlap || 0));
  const ctx = targetCanvas.getContext('2d');
  ctx.clearRect(0, 0, targetCanvas.width, targetCanvas.height);

  let totalW = 0;
  let maxH = 0;
  const imgs = [];
  for (const stem of sampleText) {
    const c = set.get(stem);
    if (!c) continue;
    imgs.push(c);
    totalW += c.width;
    if (c.height > maxH) maxH = c.height;
  }
  totalW += Math.max(0, imgs.length - 1) * gap;
  if (!imgs.length) return;

  const fitScale = Math.min(1, (targetCanvas.width - 28) / totalW, (targetCanvas.height - 20) / maxH);
  const drawW = totalW * fitScale;
  const drawH = maxH * fitScale;
  let x = (targetCanvas.width - drawW) / 2;
  const y = (targetCanvas.height - drawH) / 2;

  for (const c of imgs) {
    ctx.drawImage(c, x, y, c.width * fitScale, c.height * fitScale);
    x += (c.width + gap) * fitScale;
  }
}

export async function generateNumberFiles(kind, style) {
  const out = new Map();
  for (const [scale, suffix] of [[1.0, ''], [2.0, '@2x']]) {
    const set = renderNumberSet(kind, style, scale);
    for (const [stem, canvas] of set.entries()) {
      const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
      out.set(`${stem}${suffix}.png`, blob);
    }
  }
  return out;
}
