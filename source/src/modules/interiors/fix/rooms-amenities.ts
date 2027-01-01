

import type { XZ } from '../../../core/data.ts';
import type { InteriorRoom } from '../api.ts';
import { Floor, one, type Dir, type Host } from '../gen/trades-floor.ts';
import { clamp } from '../geom.ts';
import { isCirculation, normKind, type Kind } from '../kinds.ts';
import type { Space } from '../looks/spec.ts';

type Moved = InteriorRoom & {   converted?: boolean };
interface Cand { r: InteriorRoom; kind: Kind; area: number }

const HOMES = new Set<Kind>(['apartment', 'dorm', 'bedroom', 'living', 'kitchen', 'dining_room', 'bathroom', 'hall', 'reserved']);
const AMENITIES = new Set<Kind>(['fitness', 'lounge', 'meeting', 'library', 'game_room', 'computer_lab', 'open_office', 'office', 'mailroom', 'laundry', 'theater', 'studio', 'music', 'ballroom', 'dining', 'cafe']);

export function seatAmenity<C extends Cand>(q: C | undefined, s: Space, to: { raw: string; kind: Kind }, here: C[], want: number, host: string | undefined, cost: (c: C) => number): C | undefined {
  if (!q || !HOMES.has(q.kind) || HOMES.has(to.kind) || s.tenant || s.kinds?.some((k) => HOMES.has(normKind(k, host)))) return q;
  const best = (ok: (c: C) => boolean) => here.filter((c) => !c.r.space && !c.r.unit && !c.r.tenant && ok(c)).sort((a, b) => cost(a) - cost(b))[0];
  const own = best((c) => c.kind === to.kind || (isCirculation(c.kind) && isCirculation(to.kind)));
  if (own) return own;
  if (!AMENITIES.has(to.kind) || q.area > want * 4 || q.area < want / 4 || q.r.unit || Array.isArray(q.r.furniture)) return undefined;
  const r: Moved = q.r;
  r.converted = true;
  r.kind = to.raw; q.kind = to.kind;
  r.name = s.name;
  for (const k of ['use', 'number', 'furnishings', 'furnishingSet', 'finish', 'floorMaterial', 'wallMaterial', 'wallColor', 'ceilingMaterial', 'capacity', 'verified'] as const) delete r[k];
  if (s.seats) r.capacity = s.seats;
  return q;
}

export function furnishAmenity(a: Host, ways: () => XZ[]): boolean {
  const r = a.room.src as Moved, s = r.space;
  if (!r.converted || !s || a.room.kind !== 'lounge' || a.local.length) return false;
  const F = new Floor(a, { ways: ways() }, 0x8a6a4a), { W, D, area } = F, [far, close] = F.sides();
  const count = (k: string) => (s.furniture ?? []).reduce((n, p) => n + (p.kind === k ? p.count ?? 1 : 0), 0);
  const has = (f: string) => !!s.features?.some((g) => g.feature === f);
  const sofa = F.m('sofa'), low = F.m('coffee_table'), arm = F.m('armchair'), rug = F.m('rug');
  const back = low.d / 2 + 0.4 + sofa.d / 2, side = low.w / 2 + 0.4 + arm.d / 2;
  const pair = one(low).add(rug, 0, 0, 0, { opt: true }).add(sofa, 0, -back, 0).add(sofa, 0, back, 2);
  const snug = one(low).add(rug, 0, 0, 0, { opt: true }).add(sofa, 0, -back, 0).add(arm, side, 0, 3, { opt: true }).add(arm, -side, 0, 1, { opt: true });
  const t = F.m('cafe_table'), c = F.m('chair'), o = t.d / 2 + 0.25, x = t.w / 2 + 0.25;
  const table = one(t).add(c, 0, o, 2).add(c, 0, -o, 0).add(c, x, 0, 3).add(c, -x, 0, 1);

  if (!a.annex) {
    const hearth = has('fireplace') ? F.lean(F.m('fireplace'), [0, far, close], 0.5, { use: 0.8 }) : null;
    if (hearth) F.hang('wall_tv', 1, [hearth.f]); else F.lean(F.m('tv'), [0, far, close], 0.5, { use: 0.8 });
    if (has('counter') || count('stool')) {
      const bar = F.m('kitchen_counter'), p = F.lean(bar, [far, close, 0], 0.5, { use: 1.2 });
      if (p) {
        const st = F.m('stool'), n = clamp(Math.floor(bar.w / 0.7), 1, 5);
        for (let i = 0; i < n; i++) { const [u, v] = F.off(p, bar.d / 2 + 0.35, ((i + 0.5) / n - 0.5) * bar.w); F.put({ b: st, u, v, f: ((p.f + 2) % 4) as Dir }); }
      }
    }
    if (has('bookcases')) F.lean(F.m('bookshelf'), [hearth?.f ?? 0, close, far], 0.2);
  }
  const groups = clamp(Math.round(count('sofa') / 2) || 1, 1, 4), tables = clamp(count('cafe_table') || (area > 60 ? 1 : 0), 0, 4);
  let n = 0;
  const long = W > D, aim = (k: number): XZ => (long ? [W * k, D / 2] : [W / 2, D * k]);
  for (let i = 0; i < groups; i++) if (F.anywhere(count('sofa') >= 2 || !count('sofa') ? pair : snug, 0, aim(0.3 + i * 0.3), 0.8) || F.anywhere(snug, 0, aim(0.3 + i * 0.3), 0.7)) n++;
  if (!n && !a.annex) return false;
  for (let i = 0; i < tables; i++) F.anywhere(table, 0, aim(0.8 - i * 0.2), 0.8);
  if (area > 70) F.anywhere(snug, 0, aim(0.55), 0.9);
  F.lean(F.m('lamp'), [close, far, 0], 0.1, { use: 0.3 });
  F.lean(F.m('plant'), [2, close, far], 0.1, { use: 0.3 });
  F.hang('art', 2, [close, far, 0]);
  if (!a.annex) F.guests(1);
  F.owns('sofa coffee_table rug stool cafe_table chair armchair lamp art table');
  F.done();
  return true;
}
