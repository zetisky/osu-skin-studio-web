// Playfield border overlay generator ported from osu-Skin-Studio's border.py.
// Exports scorebar-bg.png with solid/striped outside shading and full/corner borders.

function rgbaStr(rgb, a) {
  const [r, g, b] = rgb || [255, 255, 255];
  return `rgba(${Math.round(r)}, ${Math.round(g)}, ${Math.round(b)}, ${Math.max(0, Math.min(1, a))})`;
}

export function renderBorderCanvas(cfg) {
  const W = Math.max(64, Math.round(Number(cfg.w) || 1366));
  const H = Math.max(64, Math.round(Number(cfg.h) || 786));
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');

  const x = Number(cfg.x) || 0;
  const y = Number(cfg.y) || 0;
  const rw = Number(cfg.rw) || 930;
  const rh = Number(cfg.rh) || 727;

  const mode = cfg.outside || 'none';
  if (mode !== 'none') {
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, W, H);
    ctx.rect(x, y, rw, rh);
    ctx.clip('evenodd');

    const oc = rgbaStr(cfg.outside_color || [0, 0, 0], Number(cfg.outside_opacity ?? 0.2));
    if (mode === 'solid') {
      ctx.fillStyle = oc;
      ctx.fillRect(0, 0, W, H);
    } else {
      const step = Math.max(4, Math.round(Number(cfg.stripe) || 10));
      ctx.strokeStyle = oc;
      ctx.lineWidth = Math.max(1, step / 4);
      ctx.beginPath();
      for (let i = -H; i < W; i += step) {
        ctx.moveTo(i, 0);
        ctx.lineTo(i + H, H);
      }
      ctx.stroke();
    }
    ctx.restore();
  }

  const t = Math.max(0, Number(cfg.thickness) || 0);
  const style = cfg.style || 'full';
  if (style !== 'none' && t > 0) {
    ctx.fillStyle = rgbaStr(cfg.color || [64, 64, 72], Number(cfg.opacity ?? 1));
    let parts;
    if (style === 'corners') {
      const L = Number(cfg.corner) || 60;
      parts = [
        [x - t, y - t, L + t, t],
        [x - t, y - t, t, L + t],
        [x + rw - L, y - t, L + t, t],
        [x + rw, y - t, t, L + t],
        [x - t, y + rh, L + t, t],
        [x - t, y + rh - L, t, L + t],
        [x + rw - L, y + rh, L + t, t],
        [x + rw, y + rh - L, t, L + t],
      ];
    } else {
      parts = [
        [x - t, y - t, rw + 2 * t, t],
        [x - t, y + rh, rw + 2 * t, t],
        [x - t, y, t, rh],
        [x + rw, y, t, rh],
      ];
    }
    for (const [rx, ry, rwidth, rheight] of parts) {
      ctx.fillRect(rx, ry, rwidth, rheight);
    }
  }

  return canvas;
}

export function paintBorderPreview(canvas, cfg) {
  const ctx = canvas.getContext('2d');
  const cw = canvas.width;
  const ch = canvas.height;
  ctx.clearRect(0, 0, cw, ch);

  const W = Math.max(64, Number(cfg.w) || 1366);
  const H = Math.max(64, Number(cfg.h) || 786);
  const pad = 12;
  const scale = Math.min((cw - pad * 2) / W, (ch - pad * 2) / H);
  const dw = W * scale;
  const dh = H * scale;
  const ox = (cw - dw) / 2;
  const oy = (ch - dh) / 2;

  // Background mock gameplay canvas
  ctx.fillStyle = '#0e101c';
  ctx.fillRect(ox, oy, dw, dh);

  // Subtle grid inside stage
  ctx.strokeStyle = 'rgba(255,255,255,0.04)';
  ctx.lineWidth = 1;
  const gridStep = 40;
  for (let gx = ox; gx <= ox + dw; gx += gridStep) {
    ctx.beginPath();
    ctx.moveTo(gx, oy);
    ctx.lineTo(gx, oy + dh);
    ctx.stroke();
  }
  for (let gy = oy; gy <= oy + dh; gy += gridStep) {
    ctx.beginPath();
    ctx.moveTo(ox, gy);
    ctx.lineTo(ox + dw, gy);
    ctx.stroke();
  }

  // Mock hitcircles inside the playfield area
  const pfx = ox + (Number(cfg.x) || 218) * scale;
  const pfy = oy + (Number(cfg.y) || 34) * scale;
  const pfw = (Number(cfg.rw) || 930) * scale;
  const pfh = (Number(cfg.rh) || 727) * scale;

  ctx.save();
  ctx.globalAlpha = 0.25;
  ctx.fillStyle = '#ff66aa';
  ctx.beginPath();
  ctx.arc(pfx + pfw * 0.35, pfy + pfh * 0.42, 22, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#60d6ff';
  ctx.beginPath();
  ctx.arc(pfx + pfw * 0.65, pfy + pfh * 0.58, 22, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Render border overlay on top
  const overlay = renderBorderCanvas(cfg);
  ctx.drawImage(overlay, ox, oy, dw, dh);

  ctx.strokeStyle = 'rgba(255,255,255,0.18)';
  ctx.lineWidth = 1;
  ctx.strokeRect(ox, oy, dw, dh);
}

export async function renderBorderPngBlob(cfg) {
  const canvas = renderBorderCanvas(cfg);
  return new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
}
