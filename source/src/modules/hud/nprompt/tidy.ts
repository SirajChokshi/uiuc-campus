import type { XZ } from '../../../core/data.ts';
import type { Spot } from '../places.ts';
import { dist, isJunkName, plainName } from '../util.ts';

const CODES: Record<string, string> = { FSI: 'Fire Service Institute', FARH: 'Florida Avenue Residence Halls', Beef: 'Beef Farm', Agronomy: 'Agronomy Farm' };
const SPELLED: [RegExp, string][] = [[/\bMat\./g, 'Materials'], [/^Filler /, '']];
const GROUNDS = /^(USDA|FARH|Beef|Agronomy|Forest Sciences|Water Survey)$|(Farm|Dairy|Field|Round Barns|Laboratory|Lab|Survey)$/;

export const unlisted = (n: string) => isJunkName(n) || /\bProp$|\bMOAB\b|\bTrailer( - \w+)?$|^(scoreboard|filler)$|^\d+(-[A-Z])?$/i.test(n.trim());

export function tidyName(raw: string) {
  let n = plainName(raw.trim());
  const said = /^.*#\d+\s*\(([A-Za-z][^)]+)\)$/.exec(n);
  if (said) return said[1];
  n = n.replace(/\s*\((?:[A-Z]\d{1,2}|PSSB)\)$/, '');
  for (const [re, w] of SPELLED) n = n.replace(re, w);
  const parts = n.split(/\s+-\s+/);
  if (parts.length < 2) return n;
  const [a, b] = parts, say = (w: string) => (Object.hasOwn(CODES, w) ? CODES[w] : w);
  if (Object.hasOwn(CODES, a) || (GROUNDS.test(a) && !GROUNDS.test(b))) return `${say(a)} ${b}`;
  const at = parts.slice(1).find((w) => GROUNDS.test(w));
  if (at) { const last = `${at.split(' ').pop()} `; return `${say(at)} ${a.startsWith(last) ? a.slice(last.length) : a}`; }
  return /^\d/.test(a) ? `${b}, ${a.split(',')[0]}` : [a.replace(/\s+#\d+$/, ''), ...parts.slice(1)].join(', ');
}

function series(n: string) {
  const m = /^(.{6,}?)\s+(?:[A-Z]\s+)?#\d+[A-Z]?$/.exec(n) ?? /^(.*\b(?:Storage|Warehouse)(?: Building)?)\s+[A-Z]$/.exec(n);
  return m ? m[1] : '';
}

const own = (s: Spot) => /^[bpa]:/.test(s.id) && !s.interior && !s.lot && (s.id[0] !== 'b' || !!s.building?.name);

interface Hit { s: Spot; v: number }

export function tidyHits(hits: Hit[], from: XZ, byAddress: (s: Spot) => boolean) {
  const out: Hit[] = [], groups = new Map<string, { i: number; s: Spot; name: string; n: number }>();
  const count = new Map<string, number>();
  for (const { s } of hits) if (own(s) && s.id[0] === 'b') { const k = series(tidyName(s.name)); if (k) count.set(k, (count.get(k) ?? 0) + 1); }
  for (const hit of hits) {
    const { s } = hit;
    if (!own(s)) { out.push(hit); continue; }
    if (unlisted(s.name)) continue;
    let name = tidyName(s.name), reach = 0;
    if (!byAddress(s)) {
      const k = s.id[0] === 'b' ? series(name) : '';
      if (plainName(s.name) !== s.name) reach = 1500;
      else if (k && count.get(k)! > 1 && !/fire station/i.test(k)) { name = k; reach = 800; }
      else if (s.area?.kind === 'water') reach = Infinity;
    }
    if (reach) {
      const g = groups.get(name);
      if (g && dist(g.s.at, s.at) < reach) {
        g.n++;
        if (dist(s.at, from) < dist(g.s.at, from)) g.s = s;
        continue;
      }
      if (!g) groups.set(name, { i: out.length, s, name, n: 1 });
    }
    if (s.id[0] === 'b' && !/fire station/i.test(name)) name = series(name) || name;
    out.push(name === s.name ? hit : { s: { ...s, name }, v: hit.v });
  }
  for (const g of groups.values()) {
    if (g.n < 2) continue;
    out[g.i] = { s: { ...g.s, name: g.name, detail: g.s.detail.split(' · ')[0] }, v: out[g.i].v };
  }
  hits.length = 0;
  for (const h of out) hits.push(h);
}
