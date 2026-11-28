import { lookAnglesAt, eciAtMs } from './propagate.js';
import { sunElevationAt, isSunlit } from './sun.js';

const STEP_MS = 30000;
const VISIBILITY_STEP_MS = 10000;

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

function visibilityWindow(satrec, observer, startMs, endMs, darkSunDeg, minElDeg) {
  let first = null;
  let last = null;
  let peakElevation = -90;

  for (let ms = startMs; ms <= endMs; ms += VISIBILITY_STEP_MS) {
    const look = lookAnglesAt(satrec, observer, new Date(ms));
    if (!look || look.elevation < minElDeg) continue;
    if (sunElevationAt(observer, ms) > darkSunDeg) continue;

    const pv = eciAtMs(satrec, ms);
    if (!pv || !isSunlit(pv.position, ms)) continue;

    if (first === null) first = ms;
    last = ms;
    peakElevation = Math.max(peakElevation, look.elevation);
  }

  return first === null ? null : { start: first, end: last, peakElevation };
}

function finish(satrec, observer, current, endMs, { darkSunDeg, visibleMinElDeg }) {
  const peak = refinePeak(satrec, observer, current.peakMs);
  const visible = visibilityWindow(satrec, observer, current.startMs, endMs, darkSunDeg, visibleMinElDeg);
  const sunElevation = sunElevationAt(observer, peak.ms);

  return {
    start: current.startMs,
    end: endMs,
    peakTime: peak.ms,
    peakElevation: peak.el,
    startAzimuth: azimuthAt(satrec, observer, current.startMs),
    endAzimuth: azimuthAt(satrec, observer, endMs),
    inProgress: Boolean(current.inProgress),
    visible,
    sunElevation,
    reason: visible ? null : sunElevation > darkSunDeg ? 'daylight' : 'shadow'
  };
}

export function passTrack(
  satrec,
  observer,
  pass,
  { stepMs = 10000, darkSunDeg = -6, visibleMinElDeg = 10 } = {}
) {
  const times = [];
  for (let ms = pass.start; ms < pass.end; ms += stepMs) times.push(ms);
  times.push(pass.end);

  const samples = [];
  for (const ms of times) {
    const look = lookAnglesAt(satrec, observer, new Date(ms));
    if (!look) continue;

    const pv = eciAtMs(satrec, ms);
    const dark = sunElevationAt(observer, ms) <= darkSunDeg;
    const lit = Boolean(pv) && isSunlit(pv.position, ms);
    const elevation = Math.max(0, look.elevation);

    samples.push({
      ms,
      azimuth: look.azimuth,
      elevation,
      dark,
      lit,
      visible: dark && lit && elevation >= visibleMinElDeg
    });
  }
  return samples;
}

export function findPasses(
  satrec,
  observer,
  { startDate = new Date(), hours = 24, minPeakDeg = 10, visibleMinElDeg = 10, darkSunDeg = -6 } = {}
) {
  const startMs = startDate.getTime();
  const endMs = startMs + hours * 3600000;
  const passes = [];
  const vis = { darkSunDeg, visibleMinElDeg };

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
      const pass = finish(satrec, observer, current, refineCrossing(satrec, observer, t, prevMs), vis);
      if (pass.peakElevation >= minPeakDeg) passes.push(pass);
      current = null;
    }

    prevMs = t;
    prevEl = el;
  }

  return passes;
}
