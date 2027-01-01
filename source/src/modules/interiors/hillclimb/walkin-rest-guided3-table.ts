import type { Choice } from './walkin-rest.ts';

export interface Needs {
  seat?(c: Choice): number | undefined;
  slide?: boolean;
  lift?: boolean;
  rehome?: boolean;
}

export function between(ys: number[], lo: number, hi: number, was: number) {
  const off = (y: number) => ys.reduce((s, t) => s + (Math.abs(y - t) > 0.09 ? 10 + Math.abs(y - t) : Math.abs(y - t) * 0.1), 0) + Math.abs(y - was) * 0.01;
  let best = was, low = off(was);
  const tryAt = (y: number) => { if (y < lo - 1e-6 || y > hi + 1e-6) return; const c = off(y); if (c < low - 1e-6) { low = c; best = y; } };
  for (const a of ys) for (const b of ys) for (const y of [a, (a + b) / 2, a + 0.08, a - 0.08]) tryAt(y);
  tryAt(hi);
  return best;
}
const settle = (c: Choice) => between(c.doors.map((d) => d.y), c.lo, c.hi, c.want);
const up = (c: Choice) => (c.lead.y - c.hi > 0.1 && c.lead.y - c.hi < 0.16 ? c.lead.y - 0.07 : undefined);
const rebuilt = (lead: number, y: number) => (c: Choice) => (c.lead.drawn && Math.abs(c.lead.y - lead) < 0.15 ? y : undefined);

export const BUILDINGS: Record<string, Needs> = {
  'osm:way/259492707': {},
  'osm:way/559791920': { lift: true },
  'osm:way/138048568': {},
  'osm:relation/8128904': { rehome: true },
  'osm:way/406509778': {},
  'osm:way/513188280': { seat: settle },
  'osm:way/245375029': {},
  'osm:way/175628230': { seat: rebuilt(3.59, 3.9) },
  'osm:way/137475332': { seat: (c) => between(c.doors.map((d) => d.y), c.lo, c.want, c.want) },
  'osm:way/138183450': { slide: true },
  'osm:way/142439014': {},
  'osm:way/899305028': {},
  'osm:way/236353762': {},
  'osm:way/1498328146': { seat: settle },
  'osm:way/151319701': { seat: up },
  'osm:way/126439768': { seat: settle },
  'osm:way/286198549': { seat: (c) => between([...c.doors.map((d) => d.y), c.lead.y - 0.141], c.lo, c.hi, c.want) },
};
