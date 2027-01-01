import type { InteriorRoom } from '../api.ts';
import { clamp } from '../geom.ts';

export interface Program { beds: number; baths: number;   shared: boolean;   told: boolean }

export const ONE_BED = 50;
export const STUDIO = 16;

const NUM: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6 };
const N = '(one|two|three|four|five|six|[1-6])';
const num = (s: string) => NUM[s] ?? Number(s);
const BED = new RegExp(`\\b${N}[- ]?(?:(?:single|double|private)[- ])?(?:bed(?:room)?s?|br|bd|bdr)\\b`, 'g');
const BATH = new RegExp(`\\b${N}(?:\\.\\d)?[- ]?(?:full[- ])?(?:bath(?:room)?s?|ba)\\b`, 'g');
const PAIR = /\b([1-6]) ?x ?([1-4](?:\.5)?)(?![\d.'])/g;
const RANGE = new RegExp(`\\b${N}-? ?(?:-|–|to|or|and|/) ?${N}[- ]?(?:bed|br|bd|bath)`);
const VAGUE = /studio[^.;)]*?\b(?:to|or|and|through)\b[^;]*?bed|\bmostly\b|\brang|\bmix(?:ed|ture)? of\b|\bor\b[^;,]*\bbed|\bfrom\b[^;]*\bto\b/;

export function told(text: string | undefined): { beds?: number; baths?: number } {
  const t = (text ?? '').toLowerCase().replace(/\([^)]*\)/g, (m) => (/bed|bath/.test(m) ? m : ' '));
  if (!t || RANGE.test(t) || VAGUE.test(t)) return {};
  const beds = new Set<number>(), baths = new Set<number>();
  for (const m of t.matchAll(BED)) beds.add(num(m[1]));
  for (const m of t.matchAll(BATH)) baths.add(num(m[1]));
  for (const m of t.matchAll(PAIR)) { beds.add(num(m[1])); baths.add(Math.floor(Number(m[2]))); }
  if (beds.size > 1) return {};
  if (!beds.size && /\bstudio|efficiency/.test(t)) beds.add(0);
  return { beds: [...beds][0], baths: baths.size === 1 ? [...baths][0] : beds.size && /(?:each|every) bedroom|bedroom[^;]*private bath|private baths/.test(t) ? [...beds][0] : undefined };
}

const byArea = (a: number) => (a < 76 ? 1 : a < 106 ? 2 : a < 136 ? 3 : a < 200 ? 4 : 5);

export function programOf(r: Pick<InteriorRoom, 'name' | 'use' | 'capacity' | 'furnishings'>, area: number, usable = area, least = ONE_BED): Program {
  const text = `${r.name ?? ''} ${r.use ?? ''}`.toLowerCase();
  const a = told(r.name), b = told(r.use);
  const shared = /\bdouble (?:suite|bedroom)|shared (?:double )?bedroom/.test(text);
  if (area < least) return { beds: 0, baths: area >= STUDIO ? 1 : 0, shared, told: false };
  let beds = a.beds ?? b.beds, baths = a.baths ?? b.baths;
  const cap = Number(r.capacity);
  if (beds === undefined && Number.isInteger(cap) && cap >= 1 && cap <= 6 && !VAGUE.test(text) && !RANGE.test(text)) beds = shared ? Math.ceil(cap / 2) : cap;
  if (beds && /bi-?level|two-?(?:level|stor(?:e?y))|(?:lower|upper|entry)[- ](?:level|floor)/.test(text)) { beds = Math.ceil(beds / 2); if (baths) baths = Math.ceil(baths / 2); }
  const most = clamp(Math.floor((usable - 14) / 12), 1, 6);
  const n = clamp(beds ?? byArea(usable), 1, beds ? most : Math.min(most, 5));
  const w = baths ?? (n >= 4 ? 2 : n === 3 ? 2 : 1);
  return { beds: n, baths: clamp(w, 1, Math.min(n, n >= 4 ? 3 : 2)), shared, told: beds !== undefined };
}
