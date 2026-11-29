export const CLASSES = [
  { id: 'leo', label: 'LEO', color: 0xffd36b, size: 2.2 },
  { id: 'starlink', label: 'Starlink', color: 0xff8a4c, size: 2.2 },
  { id: 'meo', label: 'MEO', color: 0x6b8cff, size: 3.4 },
  { id: 'geo', label: 'GEO', color: 0x9be564, size: 3.6 },
  { id: 'heo', label: 'HEO', color: 0xd96bff, size: 3.6 },
  { id: 'other', label: 'Other', color: 0x8a96ad, size: 2.6 },
  { id: 'debris-fy1c', label: 'FY-1C debris', color: 0xff4f8b, size: 2.6 },
  { id: 'debris-cosmos2251', label: 'Cosmos 2251 debris', color: 0x3fd9b5, size: 2.6 },
  { id: 'debris-iridium33', label: 'Iridium 33 debris', color: 0xf5f5f5, size: 2.6 },
  { id: 'debris-cosmos1408', label: 'Cosmos 1408 debris', color: 0xc9863c, size: 2.6 }
];

export function classify({ name = '', meanMotion, eccentricity, group }) {
  if (group) return group;
  if (!Number.isFinite(meanMotion) || !Number.isFinite(eccentricity)) return 'other';
  if (eccentricity > 0.25) return 'heo';
  if (meanMotion >= 0.99 && meanMotion <= 1.01) return 'geo';
  if (meanMotion > 11.25) return name.toUpperCase().startsWith('STARLINK') ? 'starlink' : 'leo';
  if (meanMotion > 1.01) return 'meo';
  return 'other';
}
