import { buildRecords, eciAtMs } from './propagate.js';
import { screen } from './conjunctions-core.js';

const MAX_EPOCH_AGE_MS = 14 * 86400000;

self.onmessage = ({ data }) => {
  try {
    const { sats, startMs, hours, thresholdKm, minRelKms } = data;
    const records = buildRecords(sats).filter(r => {
      const age = startMs - new Date(r.epoch + 'Z').getTime();
      return Number.isFinite(age) && age < MAX_EPOCH_AGE_MS;
    });
    const count = records.length;

    const stateAll = (ms, out) => {
      for (let i = 0; i < count; i++) {
        const pv = eciAtMs(records[i].satrec, ms);
        const b = i * 6;
        if (!pv) {
          out.fill(NaN, b, b + 6);
          continue;
        }
        out[b] = pv.position.x;
        out[b + 1] = pv.position.y;
        out[b + 2] = pv.position.z;
        out[b + 3] = pv.velocity.x;
        out[b + 4] = pv.velocity.y;
        out[b + 5] = pv.velocity.z;
      }
    };

    const stateOne = (i, ms) => {
      const pv = eciAtMs(records[i].satrec, ms);
      if (!pv) return null;
      return [pv.position.x, pv.position.y, pv.position.z, pv.velocity.x, pv.velocity.y, pv.velocity.z];
    };

    const events = screen({
      count,
      stateAll,
      stateOne,
      startMs,
      hours,
      thresholdKm,
      minRelKms,
      onProgress: fraction => self.postMessage({ type: 'progress', fraction })
    });

    self.postMessage({
      type: 'done',
      screened: count,
      skipped: sats.length - count,
      events: events.map(e => ({
        idA: records[e.i].id,
        idB: records[e.j].id,
        nameA: records[e.i].name,
        nameB: records[e.j].name,
        tcaMs: e.tcaMs,
        missKm: e.missKm,
        relKms: e.relKms
      }))
    });
  } catch (err) {
    self.postMessage({ type: 'error', message: err.message });
  }
};
