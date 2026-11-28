import { lookAnglesFromEci } from './propagate.js';

const AU_KM = 149597870.7;
const EARTH_RADIUS_KM = 6378.137;
const DEG = Math.PI / 180;

export function sunEci(ms) {
  const n = ms / 86400000 + 2440587.5 - 2451545.0;
  const meanLon = 280.460 + 0.9856474 * n;
  const anomaly = (357.528 + 0.9856003 * n) * DEG;
  const lambda = (meanLon + 1.915 * Math.sin(anomaly) + 0.020 * Math.sin(2 * anomaly)) * DEG;
  const obliquity = (23.439 - 0.0000004 * n) * DEG;
  const r = (1.00014 - 0.01671 * Math.cos(anomaly) - 0.00014 * Math.cos(2 * anomaly)) * AU_KM;

  return {
    x: r * Math.cos(lambda),
    y: r * Math.cos(obliquity) * Math.sin(lambda),
    z: r * Math.sin(obliquity) * Math.sin(lambda)
  };
}

export function sunLookAt(observer, ms) {
  const look = lookAnglesFromEci(observer, sunEci(ms), new Date(ms));
  return { azimuth: look.azimuth, elevation: look.elevation };
}

export function sunElevationAt(observer, ms) {
  return sunLookAt(observer, ms).elevation;
}

export function isSunlit(position, ms) {
  const sun = sunEci(ms);
  const dist = Math.hypot(sun.x, sun.y, sun.z);
  const ux = sun.x / dist;
  const uy = sun.y / dist;
  const uz = sun.z / dist;

  const along = position.x * ux + position.y * uy + position.z * uz;
  if (along >= 0) return true;

  const px = position.x - along * ux;
  const py = position.y - along * uy;
  const pz = position.z - along * uz;
  return Math.hypot(px, py, pz) > EARTH_RADIUS_KM;
}
