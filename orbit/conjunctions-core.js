function hermite(p0, v0, p1, v1, h, u, out) {
  const s = u / h;
  const s2 = s * s;
  const s3 = s2 * s;
  const h00 = 2 * s3 - 3 * s2 + 1;
  const h10 = (s3 - 2 * s2 + s) * h;
  const h01 = -2 * s3 + 3 * s2;
  const h11 = (s3 - s2) * h;
  out[0] = h00 * p0[0] + h10 * v0[0] + h01 * p1[0] + h11 * v1[0];
  out[1] = h00 * p0[1] + h10 * v0[1] + h01 * p1[1] + h11 * v1[1];
  out[2] = h00 * p0[2] + h10 * v0[2] + h01 * p1[2] + h11 * v1[2];
}

function slice(buf, i, offset) {
  const b = i * 6 + offset;
  return [buf[b], buf[b + 1], buf[b + 2]];
}

function refineInterval(prev, next, i, j, h) {
  const a0 = slice(prev, i, 0);
  const av0 = slice(prev, i, 3);
  const a1 = slice(next, i, 0);
  const av1 = slice(next, i, 3);
  const b0 = slice(prev, j, 0);
  const bv0 = slice(prev, j, 3);
  const b1 = slice(next, j, 0);
  const bv1 = slice(next, j, 3);
  const pa = [0, 0, 0];
  const pb = [0, 0, 0];

  const dist = u => {
    hermite(a0, av0, a1, av1, h, u, pa);
    hermite(b0, bv0, b1, bv1, h, u, pb);
    return Math.hypot(pb[0] - pa[0], pb[1] - pa[1], pb[2] - pa[2]);
  };

  let bestU = 0;
  let bestD = Infinity;
  for (let u = 0; u <= h; u += 1) {
    const d = dist(u);
    if (d < bestD) {
      bestD = d;
      bestU = u;
    }
  }

  let lo = Math.max(0, bestU - 1);
  let hi = Math.min(h, bestU + 1);
  for (let it = 0; it < 40; it++) {
    const m1 = lo + (hi - lo) / 3;
    const m2 = hi - (hi - lo) / 3;
    if (dist(m1) < dist(m2)) hi = m2;
    else lo = m1;
  }

  const u = (lo + hi) / 2;
  return { u, d: dist(u) };
}

function refineExact(stateOne, i, j, tcaMs) {
  const dist = ms => {
    const a = stateOne(i, ms);
    const b = stateOne(j, ms);
    if (!a || !b) return Infinity;
    return Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  };

  let lo = tcaMs - 4000;
  let hi = tcaMs + 4000;
  for (let it = 0; it < 30; it++) {
    const m1 = lo + (hi - lo) / 3;
    const m2 = hi - (hi - lo) / 3;
    if (dist(m1) < dist(m2)) hi = m2;
    else lo = m1;
  }

  const ms = (lo + hi) / 2;
  const a = stateOne(i, ms);
  const b = stateOne(j, ms);
  if (!a || !b) return null;
  return {
    tcaMs: ms,
    missKm: Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]),
    relKms: Math.hypot(b[3] - a[3], b[4] - a[4], b[5] - a[5])
  };
}

export function screen({
  count,
  stateAll,
  stateOne,
  startMs,
  hours = 24,
  stepS = 60,
  thresholdKm = 10,
  minRelKms = 0.1,
  onProgress
}) {
  const half = stepS / 2;
  const cell = 8 * stepS + thresholdKm + 30;
  const linKm = thresholdKm + 0.5 * 0.0178 * half * half + 3;
  const steps = Math.ceil((hours * 3600) / stepS);

  let prev = new Float64Array(count * 6);
  let next = new Float64Array(count * 6);
  stateAll(startMs, prev);

  const mid = new Float64Array(count * 3);
  const midV = new Float64Array(count * 3);
  const valid = new Uint8Array(count);
  const candidates = [];

  for (let k = 0; k < steps; k++) {
    stateAll(startMs + (k + 1) * stepS * 1000, next);

    const buckets = new Map();
    for (let i = 0; i < count; i++) {
      const b = i * 6;
      let ok = true;
      for (let c = 0; c < 6; c++) {
        if (!Number.isFinite(prev[b + c]) || !Number.isFinite(next[b + c])) ok = false;
      }
      valid[i] = ok ? 1 : 0;
      if (!ok) continue;

      for (let c = 0; c < 3; c++) {
        const p0 = prev[b + c];
        const p1 = next[b + c];
        const v0 = prev[b + 3 + c];
        const v1 = next[b + 3 + c];
        mid[i * 3 + c] = 0.5 * (p0 + p1) + 0.125 * stepS * (v0 - v1);
        midV[i * 3 + c] = (1.5 * (p1 - p0)) / stepS - 0.25 * (v0 + v1);
      }

      const cx = Math.floor(mid[i * 3] / cell) + 64;
      const cy = Math.floor(mid[i * 3 + 1] / cell) + 64;
      const cz = Math.floor(mid[i * 3 + 2] / cell) + 64;
      const key = (cx * 256 + cy) * 256 + cz;
      const bucket = buckets.get(key);
      if (bucket) bucket.push(i);
      else buckets.set(key, [i]);
    }

    for (let i = 0; i < count; i++) {
      if (!valid[i]) continue;
      const cx = Math.floor(mid[i * 3] / cell) + 64;
      const cy = Math.floor(mid[i * 3 + 1] / cell) + 64;
      const cz = Math.floor(mid[i * 3 + 2] / cell) + 64;

      for (let dx = -1; dx <= 1; dx++) {
        for (let dy = -1; dy <= 1; dy++) {
          for (let dz = -1; dz <= 1; dz++) {
            const bucket = buckets.get(((cx + dx) * 256 + (cy + dy)) * 256 + (cz + dz));
            if (!bucket) continue;

            for (const j of bucket) {
              if (j <= i) continue;

              const rx = mid[j * 3] - mid[i * 3];
              const ry = mid[j * 3 + 1] - mid[i * 3 + 1];
              const rz = mid[j * 3 + 2] - mid[i * 3 + 2];
              const vx = midV[j * 3] - midV[i * 3];
              const vy = midV[j * 3 + 1] - midV[i * 3 + 1];
              const vz = midV[j * 3 + 2] - midV[i * 3 + 2];

              const vv = vx * vx + vy * vy + vz * vz;
              let tau = vv > 0 ? -(rx * vx + ry * vy + rz * vz) / vv : 0;
              tau = Math.max(-half, Math.min(half, tau));

              const ex = rx + vx * tau;
              const ey = ry + vy * tau;
              const ez = rz + vz * tau;
              if (ex * ex + ey * ey + ez * ez > linKm * linKm) continue;

              const fine = refineInterval(prev, next, i, j, stepS);
              if (fine.d > thresholdKm + 2) continue;

              candidates.push({
                i,
                j,
                tcaMs: startMs + (k * stepS + fine.u) * 1000,
                missKm: fine.d
              });
            }
          }
        }
      }
    }

    const swap = prev;
    prev = next;
    next = swap;

    if (onProgress && k % 20 === 0) onProgress((k + 1) / steps);
  }

  const best = new Map();
  for (const c of candidates) {
    const key = c.i * 1e6 + c.j;
    const list = best.get(key) || [];
    const near = list.find(e => Math.abs(e.tcaMs - c.tcaMs) < stepS * 1500);
    if (!near) list.push(c);
    else if (c.missKm < near.missKm) Object.assign(near, c);
    best.set(key, list);
  }

  const events = [];
  for (const list of best.values()) {
    for (const c of list) {
      const exact = refineExact(stateOne, c.i, c.j, c.tcaMs);
      if (!exact) continue;
      if (exact.missKm > thresholdKm || exact.relKms < minRelKms) continue;
      events.push({ i: c.i, j: c.j, ...exact });
    }
  }

  events.sort((a, b) => a.tcaMs - b.tcaMs);
  if (onProgress) onProgress(1);
  return events;
}
