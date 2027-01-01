import { clamp } from '../geom.ts';
import { atop, deskSet, part, tableSet, type Fit, type Set } from './tpl-academic-fit.ts';
import { blankest, brightest, carrel, decor, field, groupSet, lengthwise, line, pairSet, sofaSet } from './tpl-academic-groups.ts';

export type Use = 'carrels' | 'hightop' | 'games';

const USES: [RegExp, Use][] = [
  [/carrel/, 'carrels'],
  [/high.?top/, 'hightop'],
  [/game lounge/, 'games'],
];
export const useOf = (t: string): Use | undefined => USES.find(([re]) => re.test(t))?.[1];

const count = (a: Fit, per: number, lo: number, hi: number) => clamp(Math.round((a.area / per) * a.share), lo, hi);
const want = (a: Fit, per: number) => Math.min(a.r.src.capacity || Math.round(a.r.area / per), Math.floor(a.r.area / 3));
const pics = (a: Fit, n = 1) => decor(a, a.panels.length ? 0 : n, 1);

function backToBack(a: Fit, n: number): Set {
  const d = a.m('carrel'), c = a.m('chair'), s: Set = [];
  for (let i = 0; i < n; i++) { const x = (i - (n - 1) / 2) * (d.w + 0.02); s.push(...deskSet(d, c, null, x, d.d / 2, 0), ...deskSet(d, c, null, x, -d.d / 2, 2)); }
  return s;
}

function carrels(a: Fit) {
  lengthwise(a);
  const n = Math.min(40, want(a, 4));
  if (Math.min(a.W, a.D) > 6) field(a, () => backToBack(a, 2), { most: Math.ceil(n / 8), gap: 1.2, edge: 2.2 });
  line(a, carrel(a), Math.max(2, n - a.seats), brightest(a), { gap: 0.03, under: true });
  line(a, a.m('books'), count(a, 15, 1, 6), blankest(a));
  pics(a);
}

function hightop(a: Fit) {
  lengthwise(a);
  const t = a.m('hightable'), c = a.m('highstool');
  const set = (i: number): Set => [...tableSet(t, c, { per: 1 }), ...atop(a.m(i % 2 ? 'takeaway' : 'textbook'), t)];
  const n = Math.ceil(Math.min(40, want(a, 4)) / 2);
  field(a, set, { most: n, gap: 1.1, edge: 0.9, tight: 0.4 });
  if (a.seats < n) a.fillIn(set, n, 0.8);
  if (a.seats < n) line(a, [...tableSet(t, c, { per: 1, one: true }), ...atop(a.m('textbook'), t)], n, brightest(a), { gap: 0.8, under: true });
  pics(a, 2);
}

function games(a: Fit) {
  lengthwise(a);
  const t = a.m('round');
  a.wall(sofaSet(a), blankest(a), 0.5, { under: true, gap: 0.5 });
  a.hang(a.m('tvwall'), blankest(a), 0.5);
  field(a, (i) => (i % 2 ? groupSet(a, i) : [...tableSet(t, a.m('chair'), { per: 1, ends: true }), ...atop(a.m('games'), t)]), { most: count(a, 18, 2, 8), gap: 1.2, edge: 1.2 });
  a.wall(pairSet(a), brightest(a), 0.5, { under: true, gap: 0.5 });
  line(a, a.m('books'), count(a, 25, 2, 5), blankest(a));
  pics(a, 2);
}

export const LAYS: Record<Use, (a: Fit) => void> = { carrels, hightop, games };
