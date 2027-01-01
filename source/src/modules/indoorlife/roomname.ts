import type { InteriorRoom } from '../interiors/api.ts';
import { owns } from './anchors.ts';

const NO = String.raw`[a-z]{0,2}\d{1,5}[a-z]{0,2}`, NOS = String.raw`${NO}(?:\s*[-–/,&]\s*${NO})*`;
const BEFORE = new RegExp(String.raw`^(?:(?:rooms?|rm\.?|suite|ste\.?)\s*|#)?${NOS}(?:\s*[:.\-–—|,]\s*|\s+)(?=\S)`, 'i');
const AFTER = new RegExp(String.raw`(?:\s*[([]\s*(?:(?:rooms?|rm\.?)\s*)?${NOS}\s*[)\]]|[,\s]+(?:[-–—]\s*)?(?:rooms?|rm\.?)\s+${NO}|[,\s]+(?:[-–—:]\s*)?[a-z]{0,2}\d{3,5}[a-z]{0,2})$`, 'i');
const key = (s = '') => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]/g, '');

export function unnumbered(name = '') {
  const n = name.trim();
  return (BEFORE.test(n) ? n.replace(BEFORE, '') : n.replace(AFTER, '')).trim() || n;
}

export function holds(r: InteriorRoom, id: string, name: string) {
  const o = owns(r, id, name);
  if (r.tenant) return o < 3 && key(r.tenant) && (key(r.tenant) === key(id) || key(r.tenant) === key(name)) ? 3 : o;
  if (o >= 2 || !r.name) return o;
  const bare = unnumbered(r.name);
  return bare !== r.name.trim() && key(bare) === key(name) ? 2 : o;
}
