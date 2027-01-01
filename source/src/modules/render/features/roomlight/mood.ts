import type { RGB } from '../../atmosphere.ts';
import { balanced } from '../interior/colour.ts';

const TEACHING = new Set(['academic', 'lab', 'school', 'hospital', 'office', 'studio', 'library', 'museum', 'civic']);

export function teaches(building: string | undefined, kind: string, recorded: string | undefined, light?: string) {
  return light !== 'dim' && kind === 'theater' && (recorded === 'auditorium' || recorded === 'stage') && TEACHING.has(building ?? '');
}
export const LECTURE_HALL: [number, number, number] = [0, 1.05, 0];

export function pooling(kind: string, warm: number) {
  if (kind === 'corridor') return 1;
  if (/^(stairs|elevator|mechanical|storage|lab|restroom|kitchen_pro)$/.test(kind)) return 0.8;
  if (/^(classroom|computer_lab|open_office|lecture|gym|fitness|clinic)$/.test(kind)) return 0.75;
  return warm >= 0.55 ? 1.25 : 1;
}

const mix = (a: number, b: number, t: number) => a + (b - a) * t;

export function fixtures(day: number): [RGB, RGB] {
  return [balanced(4400, 4700, 0.4), balanced(3200, mix(5000, 4600, day), mix(0.42, 0.36, day))];
}

export function leans(fill: number) {
  const t = Math.min(1, Math.max(0, (fill - LEANS[0]) / (LEANS[1] - LEANS[0])));
  return t * t * (3 - 2 * t);
}
export const LEANS: [number, number] = [0.12, 0.34];

export const DUSK = 0.45, NEAR = 0.8;
export const HOLD = -0.45;

export const MOOD = -1.2;

export function moody(level: number) {
  const t = Math.min(1, Math.max(0, (0.9 - level) / 0.2));
  return t > 0 ? MOOD * t * t * (3 - 2 * t) : 0;
}

export const MOOD_FIXED = -0.35;

export function beyondFixed(want: number, level: number) {
  return Math.min(0, Math.min(want, (moody(level) / MOOD) * MOOD_FIXED)) || 0;
}

export function beyond(want: number, level: number, given?: { readonly bias: number; readonly adapt: number } | null) {
  const had = given && Number.isFinite(given.bias) && Number.isFinite(given.adapt) ? Math.min(0, given.bias) : 0;
  return Math.min(0, Math.min(want, moody(level)) - had) || 0;
}
