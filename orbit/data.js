const BASE = 'https://celestrak.org/NORAD/elements/gp.php';
const TTL_MS = 2 * 60 * 60 * 1000;

function readCache(key) {
  try {
    return JSON.parse(localStorage.getItem(key));
  } catch {
    return null;
  }
}

export async function loadSatellites(group = 'stations') {
  const key = `celestrak:${group}`;
  const cached = readCache(key);
  if (cached && Date.now() - cached.time < TTL_MS) return cached.sats;

  try {
    const res = await fetch(`${BASE}?GROUP=${encodeURIComponent(group)}&FORMAT=json`);
    if (!res.ok) throw new Error(`CelesTrak responded ${res.status}`);
    const sats = await res.json();

    try {
      localStorage.setItem(key, JSON.stringify({ time: Date.now(), sats }));
    } catch {}

    return sats;
  } catch (err) {
    if (cached) return cached.sats;
    throw err;
  }
}

export function epochAgeHours(sat) {
  return (Date.now() - new Date(sat.EPOCH + 'Z')) / 3.6e6;
}
