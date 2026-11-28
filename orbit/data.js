const BASE = 'https://celestrak.org/NORAD/elements/gp.php';
const TTL_MS = 2 * 60 * 60 * 1000;
const DB_NAME = 'orbit';
const STORE = 'celestrak';
const FETCH_TIMEOUT_MS = 60000;

function openDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function readCache(key) {
  try {
    const db = await openDb();
    const found = await new Promise((resolve, reject) => {
      const req = db.transaction(STORE).objectStore(STORE).get(key);
      req.onsuccess = () => resolve(req.result ?? null);
      req.onerror = () => reject(req.error);
    });
    if (found) return found;
  } catch {}

  try {
    return JSON.parse(localStorage.getItem(key));
  } catch {
    return null;
  }
}

async function writeCache(key, value) {
  try {
    const db = await openDb();
    await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, 'readwrite');
      tx.objectStore(STORE).put(value, key);
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error);
    });
  } catch {}
}

export async function loadSatellites(group = 'stations') {
  const key = `celestrak:${group}`;
  const cached = await readCache(key);
  if (cached && Date.now() - cached.time < TTL_MS) return cached.sats;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);

  try {
    const res = await fetch(`${BASE}?GROUP=${encodeURIComponent(group)}&FORMAT=json`, {
      signal: controller.signal
    });
    if (!res.ok) throw new Error(`CelesTrak responded ${res.status}`);
    const sats = await res.json();
    await writeCache(key, { time: Date.now(), sats });
    return sats;
  } catch (err) {
    if (cached) return cached.sats;
    throw err.name === 'AbortError' ? new Error('CelesTrak timed out') : err;
  } finally {
    clearTimeout(timer);
  }
}

export function epochAgeHours(sat) {
  return (Date.now() - new Date(sat.EPOCH + 'Z')) / 3.6e6;
}
