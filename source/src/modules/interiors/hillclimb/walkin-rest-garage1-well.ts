
import type { XZ } from '../../../core/data.ts';
import { cutOf, fitWell, hangs, siteOf, wellFrom, type WellLeg } from '../climb/sidegrade-fit.ts';
import { GUARDED, type Well } from '../climb/sidegrade-well.ts';
import { itemRect, stairRect, type Item, type Stair } from '../furnish.ts';
import { inRect, inset, overlaps, rCenter, rectOf, type Rect } from '../geom.ts';
import { isVehicle } from '../indoor-cars.ts';
import type { Exit, Plan } from '../plan.ts';

const FIXED = /pillar|column|ramp|stair|escalator/;
const NEVER = new Set(['reserved', 'stairs', 'elevator', 'pool', 'stage']);
const HEADROOM = 1.95;

function joiner(plan: Plan, others: readonly Well[], used: readonly Exit[], self: Exit) {
  const g = plan.grid;
  const cellsOf = (legs: readonly Rect[]) => {
    const out: number[] = [];
    for (const l of legs) { const r = inset(l, -0.3); g.forRect(r, (k) => { if (inRect(r, g.cx(k), g.cz(k))) out.push(k); }); }
    return out;
  };
  const taken = others.filter((w) => Math.abs(w.drop) > GUARDED).flatMap((w) => cellsOf(w.legs));
  const open = (p: XZ) => plan.nearest(p[0], p[1], 1.2, (k) => plan.free(k) && !!plan.reach[k]);
  return (legs: Rect[], top: XZ) => {
    const cells = [...taken, ...cellsOf(legs)], was = cells.map((k) => plan.block[k]);
    for (const k of cells) plan.block[k] = 1;
    try {
      const start = open(top);
      if (start < 0) return false;
      const mine = plan.flood([start]);
      const rest = plan.starts().filter((k) => plan.free(k));
      const all = plan.flood([...rest, start, ...others.map((w) => open(w.top)).filter((k) => k >= 0)]);
      const had = new Int32Array(plan.rooms.length), now = new Int32Array(plan.rooms.length);
      let lost = 0, got = 0;
      for (let k = 0; k < g.n; k++) {
        if (!plan.reach[k] || plan.block[k]) continue;
        had[plan.cellRoom[k]]++;
        if (all[k]) now[plan.cellRoom[k]]++; else lost++;
        if (mine[k]) got++;
      }
      const a = g.cell * g.cell;
      if (lost * a > 12 || got * a < 4) return false;
      for (let i = 0; i < had.length; i++) if (had[i] && now[i] < had[i] * 0.8) return false;
      const held = (p: XZ) => { const k = plan.nearest(p[0], p[1], 1.0, (q) => !!plan.reach[q]); return k < 0 || !!all[k] || !plan.free(k); };
      if (!plan.links.every((l) => held(l.spot))) return false;
      for (const e of used) {
        if (e === self || others.some((w) => w.exit === e)) continue;
        if (!held([e.door.at[0] + e.door.n[0] * 1.0, e.door.at[1] + e.door.n[1] * 1.0])) return false;
      }
      return true;
    } finally { for (let i = cells.length - 1; i >= 0; i--) plan.block[cells[i]] = was[i]; }
  };
}

const yields = (it: Item) => !hangs(it) && (isVehicle(it) || (it.w * it.d > 9 && !FIXED.test(`${it.kind} ${it.src ?? ''}`) && (!it.solid || it.h < 0.3)));

function frameOf(exit: Exit) {
  const [ax, az] = exit.door.at, [nx, nz] = exit.door.n;
  const P = (r: number, o: number): XZ => [ax + nx * r - nz * o, az + nz * r + nx * o];
  return {
    P, box: (r0: number, r1: number, o0: number, o1: number) => rectOf([P(r0, o0), P(r1, o1)]),
    r: (p: XZ) => (p[0] - ax) * nx + (p[1] - az) * nz, o: (p: XZ) => -(p[0] - ax) * nz + (p[1] - az) * nx,
  };
}

function byHand(plan: Plan, exit: Exit, drop: number, width: number, stairs: Stair[], others: readonly Well[], joins: (l: Rect[], t: XZ) => boolean, span?: [number, number], least = 0): Well | string {
  const door = exit.door, S = siteOf(plan, exit, drop, stairs, [], others, width);
  if (!S) return 'slanted wall';
  const h = Math.abs(drop), ceil = plan.rooms[door.a].h;
  if (drop < 0 && ceil - 0.06 - h < HEADROOM) return 'no headroom';
  const hard = [...plan.items.filter((it) => it.solid && FIXED.test(`${it.kind} ${it.src ?? ''}`)).map((it) => inset(itemRect(it), -0.1)), ...stairs.map((q) => stairRect(q, 0.2))];
  const { P, box } = frameOf(exit);
  const inside = (r: number, o: number) => S.inside(...P(r, o));
  const reach = (s: number, from = 0) => { let o = from; while (Math.abs(o - from) < 3 && inside(0.3, o + s * 0.05)) o += s * 0.05; return o; };
  const half = Math.max(door.w / 2 + 0.1, 0.55), [w0, w1] = span ?? [-half, half];
  const o0 = Math.max(w0, reach(-1)), o1 = Math.min(w1, reach(1));
  if (o1 - o0 < (span ? w1 - w0 - 0.4 : Math.min(width, door.w) - 0.08)) return 'no room as wide as the doorway';
  const n = Math.max(1, Math.ceil(h / 0.18 - 1e-6)), tread = 0.3, run = (n - 1) * tread, mid = (o0 + o1) / 2;
  const whole = (r: Rect) => [[r.x0 + 0.03, r.z0 + 0.03], [r.x1 - 0.03, r.z0 + 0.03], [r.x0 + 0.03, r.z1 - 0.03], [r.x1 - 0.03, r.z1 - 0.03], rCenter(r)].every(([x, z]) => S.inside(x, z));
  let why = 'no room inside';
  for (const land of least ? [least + 0.4, least] : [1.2, 0.8, 0.5]) {
    const all = box(0, land + run, o0, o1), top = P(land + run + 0.6, mid);
    if (!whole(all) || !inside(land + run + 0.5, mid)) continue;
    if (hard.some((r) => overlaps(r, all)) || others.some((w) => w.legs.some((l) => overlaps(inset(l, -0.2), all)))) continue;
    const legs: WellLeg[] = [{ r: box(0, land, o0, o1), d: S.d, n: 0 }, { r: box(land, land + run, o0, o1), d: S.d, n }];
    if (h > GUARDED && !joins([all], top)) { why = 'would cut a room off'; continue; }
    return wellFrom(plan, exit, drop, legs, top, tread) ?? why;
  }
  return why;
}

export function twins(a: Exit, da: number, b: Exit, db: number) {
  if (a === b || a.door.a !== b.door.a || Math.abs(da - db) > 0.05 || a.door.n[0] * b.door.n[0] + a.door.n[1] * b.door.n[1] < 0.999) return false;
  const F = frameOf(a);
  return Math.abs(F.r(b.door.at)) < 0.05 && Math.abs(F.o(b.door.at)) < (a.door.w + b.door.w) / 2 + 1.0;
}

export function sharedWell(plan: Plan, a: Exit, b: Exit, drop: number, stairs: Stair[], others: readonly Well[], used: readonly Exit[]): [Well, Well] | null {
  const r = plan.rooms[a.door.a];
  if (!r?.reached || NEVER.has(r.kind) || !cutOf(a) || !cutOf(b)) return null;
  const F = frameOf(a), ob = F.o(b.door.at), cut = ob / 2;
  const lo = Math.min(-a.door.w / 2, ob - b.door.w / 2) - 0.1, hi = Math.max(a.door.w / 2, ob + b.door.w / 2) + 0.1;
  const w = byHand(plan, a, drop, hi - lo, stairs, others, joiner(plan, others, used.filter((e) => e !== b), a), [lo, hi]);
  if (typeof w === 'string') return null;
  const S = siteOf(plan, a, drop)!, pad = w.treads[0].r;
  const land = Math.max(F.r([pad.x0, pad.z0]), F.r([pad.x1, pad.z1]));
  const c0 = Math.min(F.o([pad.x0, pad.z0]), F.o([pad.x1, pad.z1])), c1 = Math.max(F.o([pad.x0, pad.z0]), F.o([pad.x1, pad.z1]));
  const part = (e: Exit, p: number, q: number) => {
    const top = F.P(w.run + 0.6, (p + q) / 2);
    const k = wellFrom(plan, e, drop, [{ r: F.box(0, land, p, q), d: S.d, n: 0 }, { r: F.box(land, w.run, p, q), d: S.d, n: w.n }], top, w.tread, w.head);
    if (!k) return null;
    k.rims = k.rims.filter((m) => Math.abs(F.o(m.a) - cut) > 1e-3 || Math.abs(F.o(m.b) - cut) > 1e-3);
    k.width = c1 - c0;
    return k;
  };
  const A = ob > 0 ? part(a, c0, cut) : part(a, cut, c1), B = ob > 0 ? part(b, cut, c1) : part(b, c0, cut);
  return A && B ? [A, B] : null;
}

export function fitGarageWell(plan: Plan, exit: Exit, drop: number, width: number, stairs: Stair[], avoid: XZ[], others: readonly Well[], used: readonly Exit[], behind = 0): Well | string {
  const r = plan.rooms[exit.door.a];
  if (!r || !r.reached) return 'room not reached';
  if (NEVER.has(r.kind) || r.src.home) return `room is ${r.kind}`;
  const joins = joiner(plan, others, used, exit);
  if (behind > 0.6) { const w = byHand(plan, exit, drop, width, stairs, others, joins, undefined, behind + 0.6); if (typeof w !== 'string') return w; }
  const first = fitWell(plan, exit, drop, stairs, avoid, others, joins, width);
  if (typeof first !== 'string' || first === 'slanted wall' || first === 'no headroom' || first === 'not on an outer wall') return first;
  const items = plan.items, [x, z] = exit.door.at;
  const close = (it: Item) => Math.hypot(it.x - x, it.z - z) < 8 + Math.max(it.w, it.d) / 2;
  try {
    plan.items = items.filter((it) => !(yields(it) && close(it)));
    if (plan.items.length < items.length) {
      const again = fitWell(plan, exit, drop, stairs, avoid, others, joins, width);
      if (typeof again !== 'string') return again;
    }
    const w = byHand(plan, exit, drop, width, stairs, others, joins);
    return typeof w === 'string' ? first : w;
  } finally { plan.items = items; }
}
