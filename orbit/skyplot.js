const EAST_LEFT = true;
const PAD = 26;
const COLORS = {
  grid: '#243049',
  text: '#8a96ad',
  visible: '#9be564',
  hidden: '#8a96ad',
  now: '#5fd1ff',
  sun: '#ffd36b',
  mark: '#dfe6f3'
};

export function skyToXY(azimuthDeg, elevationDeg, cx, cy, radius, eastLeft = EAST_LEFT) {
  const r = (radius * (90 - elevationDeg)) / 90;
  const a = (azimuthDeg * Math.PI) / 180;
  const sign = eastLeft ? -1 : 1;
  return { x: cx + sign * r * Math.sin(a), y: cy - r * Math.cos(a) };
}

function dot(ctx, p, radius, fill, stroke) {
  ctx.beginPath();
  ctx.arc(p.x, p.y, radius, 0, Math.PI * 2);
  ctx.fillStyle = fill;
  ctx.fill();
  if (stroke) {
    ctx.lineWidth = 2;
    ctx.strokeStyle = stroke;
    ctx.stroke();
  }
}

function endLabel(ctx, p, cx, cy, text, size) {
  let dx = p.x - cx;
  let dy = p.y - cy;
  const len = Math.hypot(dx, dy) || 1;
  dx /= len;
  dy /= len;
  const x = Math.min(size - 16, Math.max(16, p.x + dx * 15));
  const y = Math.min(size - 6, Math.max(10, p.y + dy * 13));
  ctx.fillStyle = COLORS.mark;
  ctx.font = '11px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, x, y);
}

export function drawSkyPlot(canvas, { samples, sun, nowMs, startMs, endMs, formatTime }) {
  const dpr = globalThis.devicePixelRatio || 1;
  const size = canvas.clientWidth || Math.round(canvas.width / dpr) || 288;
  const pixels = Math.round(size * dpr);
  if (canvas.width !== pixels || canvas.height !== pixels) {
    canvas.width = pixels;
    canvas.height = pixels;
  }

  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, size, size);

  const cx = size / 2;
  const cy = size / 2;
  const radius = size / 2 - PAD;

  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(5, 7, 13, 0.6)';
  ctx.fill();

  ctx.lineWidth = 1;
  ctx.strokeStyle = COLORS.grid;
  for (const el of [0, 30, 60]) {
    ctx.beginPath();
    ctx.arc(cx, cy, (radius * (90 - el)) / 90, 0, Math.PI * 2);
    ctx.stroke();
  }
  for (const az of [0, 90]) {
    const a = skyToXY(az, 0, cx, cy, radius);
    const b = skyToXY(az + 180, 0, cx, cy, radius);
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
  }

  ctx.fillStyle = COLORS.text;
  ctx.font = '12px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (const [label, az] of [['N', 0], ['E', 90], ['S', 180], ['W', 270]]) {
    const p = skyToXY(az, 0, cx, cy, radius + 13);
    ctx.fillText(label, p.x, p.y);
  }
  ctx.font = '10px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('30°', cx + 3, cy - (radius * 60) / 90 + 9);
  ctx.fillText('60°', cx + 3, cy - (radius * 30) / 90 + 9);

  if (sun && sun.elevation > 0) {
    const p = skyToXY(sun.azimuth, sun.elevation, cx, cy, radius);
    dot(ctx, p, 5, COLORS.sun);
    ctx.fillStyle = COLORS.sun;
    ctx.font = '10px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('Sun', p.x + 8, p.y);
  }

  if (!samples.length) return;

  const pts = samples.map(s => skyToXY(s.azimuth, s.elevation, cx, cy, radius));

  ctx.lineCap = 'round';
  ctx.lineWidth = 3;
  for (let i = 1; i < pts.length; i++) {
    ctx.strokeStyle = samples[i].visible ? COLORS.visible : COLORS.hidden;
    ctx.beginPath();
    ctx.moveTo(pts[i - 1].x, pts[i - 1].y);
    ctx.lineTo(pts[i].x, pts[i].y);
    ctx.stroke();
  }

  if (pts.length > 2) {
    const i = Math.floor(pts.length / 2);
    const dx = pts[i + 1].x - pts[i - 1].x;
    const dy = pts[i + 1].y - pts[i - 1].y;
    const len = Math.hypot(dx, dy) || 1;
    const ux = dx / len;
    const uy = dy / len;
    const tip = { x: pts[i].x + ux * 6, y: pts[i].y + uy * 6 };
    ctx.beginPath();
    ctx.moveTo(tip.x, tip.y);
    ctx.lineTo(pts[i].x - ux * 4 - uy * 5, pts[i].y - uy * 4 + ux * 5);
    ctx.lineTo(pts[i].x - ux * 4 + uy * 5, pts[i].y - uy * 4 - ux * 5);
    ctx.closePath();
    ctx.fillStyle = COLORS.mark;
    ctx.fill();
  }

  const first = pts[0];
  const last = pts[pts.length - 1];
  dot(ctx, first, 3.5, COLORS.mark);
  dot(ctx, last, 3.5, COLORS.mark);
  endLabel(ctx, first, cx, cy, formatTime(samples[0].ms), size);
  endLabel(ctx, last, cx, cy, formatTime(samples[samples.length - 1].ms), size);

  if (nowMs >= startMs && nowMs <= endMs) {
    let i = 0;
    while (i < samples.length - 2 && samples[i + 1].ms <= nowMs) i++;
    const span = samples[i + 1].ms - samples[i].ms || 1;
    const f = Math.min(1, Math.max(0, (nowMs - samples[i].ms) / span));
    const p = {
      x: pts[i].x + (pts[i + 1].x - pts[i].x) * f,
      y: pts[i].y + (pts[i + 1].y - pts[i].y) * f
    };
    dot(ctx, p, 5.5, COLORS.now, '#ffffff');
  }
}
