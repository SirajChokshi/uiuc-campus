import { clamp } from '../geom.ts';
import { Floor, Group, one, type Bit, type Dir, type Ground, type Host } from './trades-floor.ts';

const STEEL = 0x34363a, WOOD = 0x8a5a36;

function run(b: Bit, n: number, cap?: Bit, v = 0) {
  const g = new Group(), len = n * b.w + (cap ? cap.w + 0.15 : 0);
  for (let i = 0; i < n; i++) g.add(b, -len / 2 + (i + 0.5) * b.w, 0, 0, { t: v + i });
  if (cap) g.add(cap, len / 2 - cap.w / 2, 0, 0, { t: v + 1 });
  return g;
}

export function stockLiquor(a: Host, ground: Ground, grocer: boolean, feature: () => void) {
  const F = new Floor(a, ground, STEEL, 'liquor'), { W, D, area } = F, [far, close] = F.sides();
  F.owns('counter reception serving_counter wall_shelf gondola display_table display_case cooler shelf clothes_rack plant wine_rack keg bottle_shelf cooler_wall news_rack');
  const shelf = F.w('shelving'), cooler = F.w('beerwall'), short = F.w('beerwall', { w: 1.6 });
  const cases = F.w('cases'), tower = F.w('cases', { w: 1.8, h: 1.9, d: 0.68 });
  const roomy = Math.min(W, D) >= 6;
  F.blinds = 'side';

  if (!a.annex) {
    const own = F.own('counter'), make = (w: number) => own ?? F.w('till', { c: WOOD, w }), deep = D >= W * 0.8;
    const c = F.counter(make, { sides: deep || !roomy ? [close, far, 0] : [0, far, close], at: deep ? 0.75 : 0.25, w: area > 150 ? 3.2 : 2.2, gap: roomy ? 1.4 : 1 });
    if (c) F.behind(c, F.w('cabinet'), 2);
    feature();
  }

  const sides: Dir[] = ([far, 0, close] as Dir[]).map((s) => ({ s, k: F.spare(cooler, s) })).sort((p, q) => q.k - p.k).map((p) => p.s);
  const most = clamp(Math.round(area / 28), 2, 7);
  let cold = 0;
  for (const s of sides) if (cold < most && (!cold || cold < 3)) cold += F.line(s, () => cooler, most - cold, { gap: 0.01 });
  if (!cold) cold = F.ring(() => short, 2, 0.05, sides);

  F.ring((i) => (i % 4 === 3 ? tower : shelf), Math.min(24, Math.ceil((W + 2 * D) / 2.6)), 0.05);

  const bay = F.w('aisle', { w: 2, h: 1.75, d: 0.9 }), pantry = grocer ? F.m('gondola') : null;
  const runs = [0, 1].map((v) => [...(Math.max(W, D) > 13 ? [run(bay, 3, cases, v)] : []), run(bay, roomy && area > 130 ? 3 : 2, undefined, v + 2), run(bay, 2, undefined, v), run(bay, 1, undefined, v + 1), one(cases, v + 1)]);
  const food = pantry ? [...(pantry.w < 2.6 ? [run(pantry, 2)] : []), one(pantry), one(cases)] : null;
  const n = F.rows((i) => (food && i % 3 === 2 ? food : runs[i % 2]), { aisle: 1.3, rim: 0.8, max: 30, back: 0.2, front: a.annex ? 0.4 : clamp(D * 0.12, 0.8, 2.4) });
  if (!n && area > 12) F.anywhere(one(area > 40 ? bay : cases), 1, [W / 2, D / 2], 0.8);
  if (!a.annex) {
    for (let i = 0; area > 130 && i < clamp(Math.round(area / 100), 1, 3); i++) if (!F.near(one(cases, i), W * (0.5 + (i - 1) * 0.22), D - 2.2, 0, 1.6, 1.1, 1)) break;
    F.guests(clamp(Math.round(area / 70), 1, 4));
  }
  F.done();
}
