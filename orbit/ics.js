const CRLF = '\r\n';
const COMPASS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
const encoder = new TextEncoder();

const compass = az => COMPASS[Math.round(az / 45) % 8];
const pad = n => String(n).padStart(2, '0');
const minutes = ms => Math.max(1, Math.round(ms / 60000));

function formatUtc(ms) {
  const d = new Date(ms);
  return `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}T${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}${pad(d.getUTCSeconds())}Z`;
}

function escapeText(text) {
  return text
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r?\n/g, '\\n');
}

function fold(line) {
  const parts = [];
  let current = '';
  let bytes = 0;

  for (const ch of line) {
    const size = encoder.encode(ch).length;
    if (bytes + size > 75) {
      parts.push(current);
      current = ' ';
      bytes = 1;
    }
    current += ch;
    bytes += size;
  }

  parts.push(current);
  return parts.join(CRLF);
}

function describe(pass, orbitAgeHours) {
  const lines = [
    `Rises in the ${compass(pass.startAzimuth)}, peaks at ${Math.round(pass.peakElevation)}° about ${minutes(pass.peakTime - pass.start)} min later, sets in the ${compass(pass.endAzimuth)}. The pass lasts ${minutes(pass.end - pass.start)} min.`
  ];

  if (pass.visible) {
    const offset = Math.round((pass.visible.start - pass.start) / 60000);
    const when = offset < 1 ? 'right at rise' : `${offset} min after rise`;
    lines.push(
      `Visible for about ${minutes(pass.visible.end - pass.visible.start + 10000)} min, starting ${when}, up to ${Math.round(pass.visible.peakElevation)}° high.`
    );
  } else {
    lines.push(
      pass.reason === 'daylight'
        ? 'Not visible: the sky is too bright.'
        : 'Not visible: the satellite is in Earth’s shadow.'
    );
  }

  lines.push(
    `Predicted from public orbit data that was ${Math.round(orbitAgeHours)} hours old when this file was made. Passes several days ahead can shift by a minute or more.`
  );
  return lines.join('\n');
}

export function buildIcs({ passes, name, noradId, orbitAgeHours, generatedMs = Date.now(), alarmMinutes = 10 }) {
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Orbit Visualizer//Pass Predictions//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:${escapeText(`${name} passes`)}`
  ];

  for (const pass of passes) {
    const label = pass.visible ? `${name} visible pass` : `${name} pass (not visible)`;
    lines.push(
      'BEGIN:VEVENT',
      `UID:${noradId}-${Math.round(pass.peakTime / 1800000)}@orbit-visualizer`,
      `DTSTAMP:${formatUtc(generatedMs)}`,
      `DTSTART:${formatUtc(pass.start)}`,
      `DTEND:${formatUtc(pass.end)}`,
      `SUMMARY:${escapeText(`${label}, peak ${Math.round(pass.peakElevation)}°`)}`,
      `DESCRIPTION:${escapeText(describe(pass, orbitAgeHours))}`,
      'BEGIN:VALARM',
      `TRIGGER:-PT${alarmMinutes}M`,
      'ACTION:DISPLAY',
      `DESCRIPTION:${escapeText(`${label} starts in ${alarmMinutes} minutes`)}`,
      'END:VALARM',
      'END:VEVENT'
    );
  }

  lines.push('END:VCALENDAR');
  return lines.map(fold).join(CRLF) + CRLF;
}
