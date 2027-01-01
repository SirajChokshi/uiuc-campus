import type { Business } from '../../../core/data.ts';
import type { Controls } from '../controls.ts';
import type { Detail } from '../style.ts';

const INDOORS = /^(interior|basement|upper_floor|kiosk)$/;

export function unlisted(b: Business, d: Detail, c: Controls, o: { level: number; surveyed: boolean; landmark: boolean }) {
  if (c.form || c.mount || c.deferred || c.y !== undefined || c.patio || d.wrap) return false;
  if ((Array.isArray(d.extraSigns) && d.extraSigns.length) || (Array.isArray(d.sides) && d.sides.length)) return false;
  if (!o.surveyed && o.landmark) return true;
  const kind = String(d.kind ?? '');
  if (INDOORS.test(kind) || o.level > 0 || d.type === 'directory') return true;
  return !o.surveyed && !kind && b.category === 'campus_dining';
}
