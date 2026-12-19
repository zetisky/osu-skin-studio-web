// Procedural starter skin generator (100% local, zero external assets).
// Produces crisp PNG sprites and clean synthesized WAV hitsounds so the studio
// works immediately on first load.

import { defaultSkinIni } from './core.js';

function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

function canvasToBlob(canvas) {
  return new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
}

function drawHitCircle(scale) {
  const s = 128 * scale;
  const c = makeCanvas(s, s);
  const ctx = c.getContext('2d');
  const cx = s / 2;
  const cy = s / 2;
  const r = 56 * scale;

  const grad = ctx.createRadialGradient(cx, cy - r * 0.25, r * 0.08, cx, cy, r);
  grad.addColorStop(0, '#ffffff');
  grad.addColorStop(0.55, '#dcdcdc');
  grad.addColorStop(1, '#989898');

  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fillStyle = grad;
  ctx.fill();

  return c;
}

function drawHitCircleOverlay(scale) {
  const s = 128 * scale;
  const c = makeCanvas(s, s);
  const ctx = c.getContext('2d');
  const cx = s / 2;
  const cy = s / 2;

  ctx.beginPath();
  ctx.arc(cx, cy, 55.5 * scale, 0, Math.PI * 2);
  ctx.lineWidth = 6 * scale;
  ctx.strokeStyle = 'rgba(255,255,255,0.96)';
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(cx, cy, 59 * scale, 0, Math.PI * 2);
  ctx.lineWidth = 2 * scale;
  ctx.strokeStyle = 'rgba(0,0,0,0.45)';
  ctx.stroke();

  return c;
}

function drawApproachCircle(scale) {
  const s = 128 * scale;
  const c = makeCanvas(s, s);
  const ctx = c.getContext('2d');
  const cx = s / 2;
  const cy = s / 2;

  ctx.beginPath();
  ctx.arc(cx, cy, 57 * scale, 0, Math.PI * 2);
  ctx.lineWidth = 4.5 * scale;
  ctx.strokeStyle = '#ffffff';
  ctx.stroke();
  return c;
}

function drawCursor(scale) {
  const s = 64 * scale;
  const c = makeCanvas(s, s);
  const ctx = c.getContext('2d');
  const cx = s / 2;
  const cy = s / 2;

  // Soft outer glow
  const glow = ctx.createRadialGradient(cx, cy, 2 * scale, cx, cy, 26 * scale);
  glow.addColorStop(0, 'rgba(255, 102, 170, 0.95)');
  glow.addColorStop(0.45, 'rgba(255, 102, 170, 0.45)');
  glow.addColorStop(1, 'rgba(255, 102, 170, 0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(cx, cy, 26 * scale, 0, Math.PI * 2);
  ctx.fill();

  // Crisp ring
  ctx.beginPath();
  ctx.arc(cx, cy, 15 * scale, 0, Math.PI * 2);
  ctx.lineWidth = 3.2 * scale;
  ctx.strokeStyle = '#ffffff';
  ctx.stroke();

  // Center dot
  ctx.beginPath();
  ctx.arc(cx, cy, 5 * scale, 0, Math.PI * 2);
  ctx.fillStyle = '#ff66aa';
  ctx.fill();

  return c;
}

function drawCursorTrail() {
  const s = 48;
  const c = makeCanvas(s, s);
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(s / 2, s / 2, 1, s / 2, s / 2, s / 2);
  g.addColorStop(0, 'rgba(255, 128, 191, 0.95)');
  g.addColorStop(0.45, 'rgba(255, 102, 170, 0.4)');
  g.addColorStop(1, 'rgba(255, 102, 170, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, s, s);
  return c;
}

function drawSliderBall() {
  const s = 128;
  const c = makeCanvas(s, s);
  const ctx = c.getContext('2d');
  const cx = s / 2;
  const cy = s / 2;

  ctx.beginPath();
  ctx.arc(cx, cy, 52, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255,255,255,0.12)';
  ctx.fill();

  ctx.beginPath();
  ctx.arc(cx, cy, 48, 0, Math.PI * 2);
  ctx.lineWidth = 6;
  ctx.strokeStyle = '#ffffff';
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(cx, cy, 10, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255,255,255,0.9)';
  ctx.fill();
  return c;
}

function drawSliderFollowCircle() {
  const s = 256;
  const c = makeCanvas(s, s);
  const ctx = c.getContext('2d');
  const cx = s / 2;
  const cy = s / 2;

  ctx.beginPath();
  ctx.arc(cx, cy, 114, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255,255,255,0.06)';
  ctx.fill();
  ctx.lineWidth = 6;
  ctx.strokeStyle = 'rgba(255,255,255,0.88)';
  ctx.stroke();
  return c;
}

function drawReverseArrow() {
  const s = 128;
  const c = makeCanvas(s, s);
  const ctx = c.getContext('2d');
  ctx.translate(s / 2, s / 2);
  ctx.fillStyle = '#ffffff';
  ctx.strokeStyle = 'rgba(0,0,0,0.45)';
  ctx.lineWidth = 5;
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(28, 0);
  ctx.lineTo(-10, -24);
  ctx.lineTo(-2, 0);
  ctx.lineTo(-10, 24);
  ctx.closePath();
  ctx.stroke();
  ctx.fill();
  return c;
}

function drawSliderTick() {
  const s = 32;
  const c = makeCanvas(s, s);
  const ctx = c.getContext('2d');
  ctx.beginPath();
  ctx.arc(16, 16, 8, 0, Math.PI * 2);
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = 'rgba(0,0,0,0.35)';
  ctx.stroke();
  return c;
}

function drawFollowPoint() {
  const c = makeCanvas(40, 12);
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(20, 6, 1, 20, 6, 18);
  g.addColorStop(0, 'rgba(255,255,255,0.9)');
  g.addColorStop(0.5, 'rgba(255,255,255,0.35)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 40, 12);
  return c;
}

function drawDigit(text, px, w, h, stroke = 4) {
  const c = makeCanvas(w, h);
  const ctx = c.getContext('2d');
  ctx.font = `800 ${px}px "Segoe UI", system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  ctx.lineWidth = stroke;
  ctx.strokeStyle = 'rgba(0,0,0,0.65)';
  ctx.strokeText(text, w / 2, h / 2 + 2);
  ctx.fillStyle = '#ffffff';
  ctx.fillText(text, w / 2, h / 2 + 2);
  return c;
}

function drawHitResult(label, color, w = 160, h = 110) {
  const c = makeCanvas(w, h);
  const ctx = c.getContext('2d');
  ctx.font = '900 58px "Segoe UI", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.shadowColor = color;
  ctx.shadowBlur = 18;
  ctx.fillStyle = color;
  ctx.fillText(label, w / 2, h / 2);
  ctx.shadowBlur = 0;
  ctx.lineWidth = 3;
  ctx.strokeStyle = 'rgba(255,255,255,0.8)';
  ctx.strokeText(label, w / 2, h / 2);
  return c;
}

function drawScorebarBg() {
  const c = makeCanvas(683, 88);
  const ctx = c.getContext('2d');
  ctx.fillStyle = 'rgba(12, 14, 24, 0.72)';
  ctx.beginPath();
  ctx.roundRect(6, 12, 650, 26, 13);
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.25)';
  ctx.stroke();
  return c;
}

function drawScorebarColour() {
  const c = makeCanvas(640, 22);
  const ctx = c.getContext('2d');
  const g = ctx.createLinearGradient(0, 0, 640, 0);
  g.addColorStop(0, '#ff66aa');
  g.addColorStop(0.55, '#9d7aff');
  g.addColorStop(1, '#58d8ff');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.roundRect(0, 2, 640, 18, 9);
  ctx.fill();
  return c;
}

function drawSpinnerCircle() {
  const s = 320;
  const c = makeCanvas(s, s);
  const ctx = c.getContext('2d');
  ctx.translate(s / 2, s / 2);
  ctx.strokeStyle = 'rgba(255,255,255,0.85)';
  ctx.lineWidth = 10;
  ctx.beginPath();
  ctx.arc(0, 0, 130, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(255,102,170,0.8)';
  ctx.lineWidth = 6;
  ctx.setLineDash([28, 18]);
  ctx.beginPath();
  ctx.arc(0, 0, 102, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);

  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(0, 0, 14, 0, Math.PI * 2);
  ctx.fill();
  return c;
}

function drawSpinnerApproachCircle() {
  const s = 384;
  const c = makeCanvas(s, s);
  const ctx = c.getContext('2d');
  ctx.translate(s / 2, s / 2);
  ctx.strokeStyle = 'rgba(110, 224, 255, 0.92)';
  ctx.lineWidth = 6;
  ctx.shadowColor = '#60d6ff';
  ctx.shadowBlur = 12;
  ctx.beginPath();
  ctx.arc(0, 0, 178, 0, Math.PI * 2);
  ctx.stroke();
  return c;
}

function drawSpinnerMetre() {
  const c = makeCanvas(40, 320);
  const ctx = c.getContext('2d');
  const g = ctx.createLinearGradient(0, 320, 0, 0);
  g.addColorStop(0, '#ff66aa');
  g.addColorStop(0.55, '#9d7aff');
  g.addColorStop(1, '#60e6ff');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.roundRect(6, 4, 28, 312, 10);
  ctx.fill();
  return c;
}

function drawSpinnerBanner(text, color, glow, w = 320, h = 86, px = 50) {
  const c = makeCanvas(w, h);
  const ctx = c.getContext('2d');
  ctx.font = `900 ${px}px "Segoe UI", system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  ctx.shadowColor = glow;
  ctx.shadowBlur = 18;
  ctx.fillStyle = color;
  ctx.fillText(text, w / 2, h / 2);
  ctx.shadowBlur = 0;
  ctx.lineWidth = 3.5;
  ctx.strokeStyle = 'rgba(255,255,255,0.9)';
  ctx.strokeText(text, w / 2, h / 2);
  return c;
}

function drawSpinnerRpm() {
  // Matches official osu! LegacySpinner proportions (282x56 at 768p: Anchor TopCentre, Origin TopLeft, Pos (-87, 445))
  const c = makeCanvas(282, 56);
  const ctx = c.getContext('2d');
  ctx.fillStyle = 'rgba(10, 12, 24, 0.78)';
  ctx.beginPath();
  ctx.roundRect(2, 2, 278, 52, 14);
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = 'rgba(255, 102, 170, 0.65)';
  ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,0.86)';
  ctx.font = '800 22px "Segoe UI", system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText('RPM', 22, 28);
  return c;
}

function drawRankingPanel() {
  const c = makeCanvas(400, 260);
  const ctx = c.getContext('2d');
  const g = ctx.createLinearGradient(0, 0, 400, 260);
  g.addColorStop(0, 'rgba(24, 26, 44, 0.92)');
  g.addColorStop(1, 'rgba(14, 16, 28, 0.96)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.roundRect(8, 8, 384, 244, 18);
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = 'rgba(255,102,170,0.55)';
  ctx.stroke();

  ctx.fillStyle = '#ff66aa';
  ctx.font = '800 22px "Segoe UI", system-ui, sans-serif';
  ctx.fillText('RESULTS', 28, 46);
  ctx.fillStyle = 'rgba(255,255,255,0.18)';
  for (let i = 0; i < 4; i++) {
    ctx.beginPath();
    ctx.roundRect(28, 72 + i * 38, 220, 24, 6);
    ctx.fill();
  }
  ctx.fillStyle = '#ffd166';
  ctx.font = '900 92px "Segoe UI", system-ui, sans-serif';
  ctx.fillText('S', 298, 160);
  return c;
}

// ---- Minimal PCM WAV Synthesizer ----
function encodeWav(samples, sampleRate = 44100) {
  const numSamples = samples.length;
  const buf = new ArrayBuffer(44 + numSamples * 2);
  const view = new DataView(buf);
  const writeStr = (off, str) => {
    for (let i = 0; i < str.length; i++) view.setUint8(off + i, str.charCodeAt(i));
  };
  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + numSamples * 2, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, numSamples * 2, true);

  for (let i = 0; i < numSamples; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(44 + i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }
  return new Blob([buf], { type: 'audio/wav' });
}

function synthHitNormal() {
  const sr = 44100;
  const len = Math.floor(sr * 0.14);
  const data = new Float32Array(len);
  for (let i = 0; i < len; i++) {
    const t = i / sr;
    const freq = 220 * Math.exp(-t * 28) + 82;
    const click = (Math.random() * 2 - 1) * Math.exp(-t * 180) * 0.45;
    const body = Math.sin(2 * Math.PI * freq * t) * Math.exp(-t * 36) * 0.7;
    data[i] = (click + body) * Math.min(1, i / 40);
  }
  return encodeWav(data, sr);
}

function synthHitClap() {
  const sr = 44100;
  const len = Math.floor(sr * 0.16);
  const data = new Float32Array(len);
  for (let i = 0; i < len; i++) {
    const t = i / sr;
    const env =
      Math.exp(-t * 50) * 0.65 +
      (t > 0.012 ? Math.exp(-(t - 0.012) * 38) * 0.45 : 0);
    data[i] = (Math.random() * 2 - 1) * env * 0.55;
  }
  return encodeWav(data, sr);
}

function synthComboBreak() {
  const sr = 44100;
  const len = Math.floor(sr * 0.38);
  const data = new Float32Array(len);
  for (let i = 0; i < len; i++) {
    const t = i / sr;
    const freq = 190 - 110 * (t / 0.38);
    const wave = Math.sin(2 * Math.PI * freq * t) + 0.35 * Math.sin(2 * Math.PI * freq * 1.48 * t);
    data[i] = wave * Math.exp(-t * 6.5) * 0.45;
  }
  return encodeWav(data, sr);
}

function synthApplause() {
  const sr = 44100;
  const len = Math.floor(sr * 1.1);
  const data = new Float32Array(len);
  const notes = [523.25, 659.25, 783.99, 1046.5];
  for (let i = 0; i < len; i++) {
    const t = i / sr;
    let sum = 0;
    for (let n = 0; n < notes.length; n++) {
      const start = n * 0.09;
      if (t >= start) {
        const dt = t - start;
        sum += Math.sin(2 * Math.PI * notes[n] * dt) * Math.exp(-dt * 4.2) * 0.24;
      }
    }
    data[i] = sum;
  }
  return encodeWav(data, sr);
}

export async function createStarterSkin() {
  const files = new Map();

  const imgTasks = [
    ['hitcircle.png', drawHitCircle(1)],
    ['hitcircle@2x.png', drawHitCircle(2)],
    ['hitcircleoverlay.png', drawHitCircleOverlay(1)],
    ['hitcircleoverlay@2x.png', drawHitCircleOverlay(2)],
    ['approachcircle.png', drawApproachCircle(1)],
    ['approachcircle@2x.png', drawApproachCircle(2)],
    ['cursor.png', drawCursor(1)],
    ['cursor@2x.png', drawCursor(2)],
    ['cursortrail.png', drawCursorTrail()],
    ['sliderb0.png', drawSliderBall()],
    ['sliderfollowcircle.png', drawSliderFollowCircle()],
    ['reversearrow.png', drawReverseArrow()],
    ['sliderscorepoint.png', drawSliderTick()],
    ['followpoint-0.png', drawFollowPoint()],
    ['hit300.png', drawHitResult('300', '#67dcff')],
    ['hit300k.png', drawHitResult('300', '#70f3ff', 176, 110)],
    ['hit300g.png', drawHitResult('300', '#ffe07a', 176, 110)],
    ['hit100.png', drawHitResult('100', '#70ff9a')],
    ['hit100k.png', drawHitResult('100', '#96ffc0', 176, 110)],
    ['hit50.png', drawHitResult('50', '#ffd166')],
    ['hit0.png', drawHitResult('×', '#ff5b77', 120, 110)],
    ['scorebar-bg.png', drawScorebarBg()],
    ['scorebar-colour.png', drawScorebarColour()],
    ['spinner-circle.png', drawSpinnerCircle()],
    ['spinner-approachcircle.png', drawSpinnerApproachCircle()],
    ['spinner-metre.png', drawSpinnerMetre()],
    ['spinner-clear.png', drawSpinnerBanner('CLEAR!', '#67f0ff', '#38d9e8', 320, 86, 52)],
    ['spinner-spin.png', drawSpinnerBanner('SPIN!', '#ff80bf', '#ff4d9a', 260, 76, 48)],
    ['spinner-rpm.png', drawSpinnerRpm()],
    ['ranking-panel.png', drawRankingPanel()],
  ];

  for (let d = 0; d <= 9; d++) {
    imgTasks.push([`default-${d}.png`, drawDigit(String(d), 46, 46, 60, 5)]);
    imgTasks.push([`score-${d}.png`, drawDigit(String(d), 38, 36, 48, 4)]);
  }
  imgTasks.push(['score-comma.png', drawDigit(',', 34, 18, 48, 3)]);
  imgTasks.push(['score-dot.png', drawDigit('.', 34, 18, 48, 3)]);
  imgTasks.push(['score-percent.png', drawDigit('%', 30, 34, 48, 3)]);
  imgTasks.push(['score-x.png', drawDigit('x', 32, 26, 48, 3)]);

  for (const [name, canvas] of imgTasks) {
    files.set(name, await canvasToBlob(canvas));
  }

  files.set('normal-hitnormal.wav', synthHitNormal());
  files.set('normal-hitclap.wav', synthHitClap());
  files.set('combobreak.wav', synthComboBreak());
  files.set('applause.wav', synthApplause());

  const skinIni = defaultSkinIni('Neon Studio Starter', 'osu! Skin Studio Web');
  files.set('skin.ini', new Blob([skinIni], { type: 'text/plain' }));

  return {
    name: 'Neon Studio Starter',
    skinIni,
    files,
  };
}
