import { lookAnglesAt } from './propagate.js';

const STEP_MS = 30000;

function elevationAt(satrec, observer, ms) {
  const look = lookAnglesAt(satrec, observer, new Date(ms));
  return look ? look.elevation : -90;
}

function refineCrossing(satrec, observer, belowMs, aboveMs) {
  let below = belowMs;
  let above = aboveMs;
  for (let i = 0; i < 6; i++) {
    const mid = (below + above) / 2;
    if (elevationAt(satrec, observer, mid) > 0) above = mid;
    else below = mid;
  }
  return above;
}

function refinePeak(satrec, observer, centerMs) {
  let best = { ms: centerMs, el: -90 };
  for (let ms = centerMs - STEP_MS; ms <= centerMs + STEP_MS; ms += 1000) {
    const el = elevationAt(satrec, observer, ms);
    if (el > best.el) best = { ms, el };
  }
  return best;
}

function azimuthAt(satrec, observer, ms) {
  return lookAnglesAt(satrec, observer, new Date(ms))?.azimuth ?? 0;
}

function finish(satrec, observer, current, endMs) {
  const peak = refinePeak(satrec, observer, current.peakMs);
  return {
    start: current.startMs,
    end: endMs,
    peakTime: peak.ms,
    peakElevation: peak.el,
    startAzimuth: azimuthAt(satrec, observer, current.startMs),
    endAzimuth: azimuthAt(satrec, observer, endMs),
    inProgress: Boolean(current.inProgress)
  };
}

export function findPasses(satrec, observer, { startDate = new Date(), hours = 24, minPeakDeg = 10 } = {}) {
  const startMs = startDate.getTime();
  const endMs = startMs + hours * 3600000;
  const passes = [];

  let prevMs = startMs;
  let prevEl = elevationAt(satrec, observer, startMs);
  let current = prevEl > 0
    ? { startMs, peakEl: prevEl, peakMs: startMs, inProgress: true }
    : null;

  for (let t = startMs + STEP_MS; t <= endMs; t += STEP_MS) {
    const el = elevationAt(satrec, observer, t);

    if (el > 0 && prevEl <= 0) {
      current = { startMs: refineCrossing(satrec, observer, prevMs, t), peakEl: el, peakMs: t };
    }

    if (current && el > current.peakEl) {
      current.peakEl = el;
      current.peakMs = t;
    }

    if (el <= 0 && prevEl > 0 && current) {
      const pass = finish(satrec, observer, current, refineCrossing(satrec, observer, t, prevMs));
      if (pass.peakElevation >= minPeakDeg) passes.push(pass);
      current = null;
    }

    prevMs = t;
    prevEl = el;
  }

  return passes;
}
