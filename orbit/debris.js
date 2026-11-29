import { loadSatellites } from './data.js';

export const DEBRIS_EVENTS = [
  { id: 'debris-fy1c', label: 'Fengyun-1C', groups: ['1999-025', 'fengyun-1c-debris'] },
  { id: 'debris-cosmos2251', label: 'Cosmos 2251', groups: ['cosmos-2251-debris'] },
  { id: 'debris-iridium33', label: 'Iridium 33', groups: ['iridium-33-debris'] },
  { id: 'debris-cosmos1408', label: 'Cosmos 1408', groups: ['cosmos-1408-debris'] }
];

async function loadEvent(event) {
  let lastError = new Error('no objects returned');

  for (const group of event.groups) {
    try {
      const sats = await loadSatellites(group);
      if (Array.isArray(sats) && sats.length) {
        return sats.map(sat => ({ ...sat, DEBRIS_EVENT: event.id }));
      }
      lastError = new Error('no objects returned');
    } catch (err) {
      lastError = err;
    }
  }

  throw lastError;
}

export async function loadDebris(onProgress) {
  const sats = [];
  const loaded = [];
  const failed = [];

  for (const [i, event] of DEBRIS_EVENTS.entries()) {
    try {
      const eventSats = await loadEvent(event);
      sats.push(...eventSats);
      loaded.push({ id: event.id, label: event.label, count: eventSats.length });
    } catch (err) {
      failed.push({ id: event.id, label: event.label, message: err.message });
    }
    if (onProgress) onProgress(i + 1, DEBRIS_EVENTS.length);
  }

  return { sats, loaded, failed };
}
