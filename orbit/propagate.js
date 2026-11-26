import * as satellite from 'https://cdn.jsdelivr.net/npm/satellite.js@6.0.0/dist/satellite.es.js';

export function buildRecords(sats) {
  return sats.map(sat => ({
    name: sat.OBJECT_NAME,
    id: sat.NORAD_CAT_ID,
    epoch: sat.EPOCH,
    satrec: satellite.json2satrec(sat)
  }));
}

export function positionAt(satrec, date = new Date()) {
  const pv = satellite.propagate(satrec, date);
  if (!pv.position || !pv.velocity) return null;

  const geo = satellite.eciToGeodetic(pv.position, satellite.gstime(date));
  const v = pv.velocity;

  return {
    lat: satellite.degreesLat(geo.latitude),
    lon: satellite.degreesLong(geo.longitude),
    altKm: geo.height,
    speedKms: Math.hypot(v.x, v.y, v.z),
    eci: pv.position
  };
}

export function gmstAt(date = new Date()) {
  return satellite.gstime(date);
}

export function lookAnglesAt(satrec, observer, date = new Date()) {
  const pv = satellite.propagate(satrec, date);
  if (!pv.position) return null;

  const ecf = satellite.eciToEcf(pv.position, satellite.gstime(date));
  const look = satellite.ecfToLookAngles(
    {
      latitude: satellite.degreesToRadians(observer.lat),
      longitude: satellite.degreesToRadians(observer.lon),
      height: (observer.heightM || 0) / 1000
    },
    ecf
  );

  return {
    azimuth: (look.azimuth * 180) / Math.PI,
    elevation: (look.elevation * 180) / Math.PI,
    rangeKm: look.rangeSat
  };
}
