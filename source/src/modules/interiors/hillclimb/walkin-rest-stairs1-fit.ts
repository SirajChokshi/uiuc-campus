
import type { XZ } from '../../../core/data.ts';
import { yawForward } from '../../../core/geo.ts';
import { RISER, TREAD, cutOf, siteOf, wellFrom, type WellLeg } from '../climb/sidegrade-fit.ts';
import { GUARDED, type Well } from '../climb/sidegrade-well.ts';
import { inward, stairRect, type Stair } from '../furnish.ts';
import { edgeDist, inRect, inset, overlaps, rectOf, type Rect } from '../geom.ts';
import type { Exit, Plan } from '../plan.ts';

export const HEADROOM = 1.95, LINTEL = 0.06;
const sgn = (d: number) => (d < 2 ? 1 : -1);
const mk = (ax: number, a0: number, a1: number, c0: number, c1: number): Rect => {
  const p = Math.min(a0, a1), q = Math.max(a0, a1);
  return ax ? { x0: c0, x1: c1, z0: p, z1: q } : { x0: p, x1: q, z0: c0, z1: c1 };
};
const pt = (ax: number, a: number, c: number): XZ => (ax ? [c, a] : [a, c]);

export interface Ask { plan: Plan; exit: Exit; drop: number; width: number; stairs: Stair[]; others: readonly Well[] }

function joins(plan: Plan, legs: Rect[], top: XZ) {
  const g = plan.grid, cells: number[] = [];
  for (const l of legs) { const r = inset(l, -0.3); g.forRect(r, (k) => { if (!plan.block[k] && inRect(r, g.cx(k), g.cz(k))) cells.push(k); }); }
  for (const k of cells) plan.block[k] = 1;
  try {
    const start = plan.nearest(top[0], top[1], 1.2, (k) => plan.free(k) && !!plan.reach[k]);
    if (start < 0) return false;
    const all = plan.flood([start, ...plan.starts().filter((k) => plan.free(k))]);
    const before = new Int32Array(plan.rooms.length), after = new Int32Array(plan.rooms.length);
    for (let k = 0; k < g.n; k++) if (plan.reach[k] && !plan.block[k]) { before[plan.cellRoom[k]]++; if (all[k]) after[plan.cellRoom[k]]++; }
    for (let i = 0; i < before.length; i++) if (after[i] < before[i] * 0.8) return false;
    return plan.links.every((l) => { const k = plan.nearest(l.spot[0], l.spot[1], 1, (q) => !!plan.reach[q]); return k < 0 || !!all[k]; });
  } finally { for (const k of cells) plan.block[k] = 0; }
}

export function fitSteps(a: Ask): Well | null {
  return (Math.abs(a.drop) <= GUARDED ? search(a, true) : null) ?? search(a, false);
}

function search({ plan, exit, drop, width, stairs, others }: Ask, strict: boolean): Well | null {
  const cut = cutOf(exit), S = siteOf(plan, exit, drop, [], [], [], width);
  if (!cut || !S) return null;
  const door = exit.door, R = S.room, h = Math.abs(drop), guard = h > GUARDED;
  const head = drop < 0 ? Math.min(cut.y1 - drop, R.h - LINTEL, Math.max(R.h - 0.44, h + 2.05)) : cut.y1 - drop;
  if (drop < 0 && head + drop < HEADROOM - 1e-3) return null;
  const d = S.d, ax = d & 1, cx = 1 - ax, at = door.at[ax], mid = door.at[cx], s = sgn(d);
  const less = ax ? 2 : 3, more = ax ? 0 : 1;

  const keep: Rect[] = stairs.map((q) => stairRect(q, 0.1));
  for (const q of stairs) if (strict) keep.push({ x0: q.at[0] - 0.35, z0: q.at[1] - 0.35, x1: q.at[0] + 0.35, z1: q.at[1] + 0.35 });
  for (const l of plan.links) if (!stairs.some((q) => q.link.room === l.room)) keep.push({ x0: l.at[0] - 0.8, z0: l.at[1] - 0.8, x1: l.at[0] + 0.8, z1: l.at[1] + 0.8 });
  for (const q of plan.doors) {
    if (q === door || (q.a !== R.i && q.b !== R.i) || Math.hypot(q.at[0] - door.at[0], q.at[1] - door.at[1]) > 12) continue;
    const n = inward(q, R.i), facing = Math.abs(n[0] * door.n[0] + n[1] * door.n[1]) > 0.7;
    if (!guard && !facing && !strict) continue;
    const half = q.w / 2, deep = (q.gap || 0) + (q.kind === 'open' ? 0.1 : guard ? 0.5 : 0.2);
    keep.push(rectOf([[q.at[0] - n[1] * half, q.at[1] + n[0] * half], [q.at[0] + n[1] * half + n[0] * deep, q.at[1] - n[0] * half + n[1] * deep]]));
  }
  for (const w of others) for (const l of w.legs) keep.push(inset(l, -0.3));
  const holds = (r: Rect) => S.holds(r) && !keep.some((k) => overlaps(k, inset(r, 0.02)));
  const beyond = (e: number, end: number, c: number, k: number, legs: Rect[]) => {
    const p = pt(e & 1, end + sgn(e) * k, c), i = plan.roomAt(p[0], p[1]);
    if (i < 0 || legs.some((l) => inRect(l, p[0], p[1])) || stairs.some((q) => inRect(stairRect(q), p[0], p[1]))) return false;
    if (i === R.i) return true;
    return plan.doors.some((q) => q !== door && (q.a === R.i || q.b === R.i) && Math.hypot(q.at[0] - p[0], q.at[1] - p[1]) < q.w / 2 + k);
  };

  const wide = Math.max(width, 0.9);
  const a0 = Math.min(at + s * 0.1, at + s * 0.35), a1 = Math.max(at + s * 0.1, at + s * 0.35);
  const L = S.run(less, mid, a0, a1, 4), Rt = S.run(more, mid, a0, a1, 4);
  if (L + Rt < wide - 0.08) return null;
  const half = Math.max(wide / 2 + 0.1, Math.min(door.w / 2 + 0.1, wide / 2 + 0.4));
  let c0 = mid - Math.min(half, L), c1 = mid + Math.min(half, Rt);
  if (c1 - c0 < wide) { c0 = Math.max(mid - L, c1 - wide); c1 = Math.min(mid + Rt, c0 + wide); }
  const fill = (p0: number, p1: number, most: number): [number, number] => [p0 - (mid - L) < most ? mid - L : p0, mid + Rt - p1 < most ? mid + Rt : p1];

  const easy = Math.max(1, Math.ceil(h / 0.175 - 1e-6)), least = Math.max(1, Math.ceil(h / RISER - 1e-6));
  const grades: [number, number][] = [[easy, 0.3], [least, TREAD]];
  const done = (legs: WellLeg[], top: XZ, run: number) => {
    const solid = legs.map((l) => l.r);
    if (guard && !joins(plan, solid, top)) return null;
    return wellFrom(plan, exit, drop, legs, top, run, head);
  };

  for (const [n, run] of grades) for (const land of strict ? [0.9, 0.7, 0.5] : [0.9, 0.7, 0.5, 0.35]) for (const [p0, p1] of [fill(c0, c1, 1.0), [c0, c1] as [number, number]]) {
    const len = (n - 1) * run, end = at + s * (land + len), m = Math.min(Math.max(mid, p0 + 0.4), p1 - 0.4);
    const whole = mk(ax, at, end, p0, p1);
    if (!holds(whole) || !beyond(d, end, m, guard ? 0.9 : 0.6, [whole])) continue;
    const w = done([{ r: mk(ax, at, at + s * land, p0, p1), d, n: 0 }, { r: mk(ax, at + s * land, end, p0, p1), d, n }], pt(ax, end + s * 0.6, m), run);
    if (w) return w;
  }

  for (const [n, run] of grades) {
    const len = (n - 1) * run, lane = Math.max(wide, 1.1);
    const [p0, p1] = fill(c0, c1, 1.2);
    const wall = S.run(d, at, p0, p1, 6);
    for (const deep of [...new Set([Math.min(wall, 3), 2, 1.6, Math.max(1.2, lane)])]) {
      if (deep < Math.max(1.0, Math.min(lane, 1.2)) - 1e-6 || deep > wall + 1e-6) continue;
      const pad = mk(ax, at, at + s * deep, p0, p1);
      if (!holds(pad)) continue;
      for (const e of [less, more]) {
        const f = e === less ? p0 : p1, t = sgn(e), span = Math.min(deep, Math.max(lane, deep < 2.6 ? deep : 1.8));
        const q1 = at + s * deep, q0 = q1 - s * span, end = f + t * len, m = (q0 + q1) / 2;
        const flight = mk(cx, f, end, q0, q1);
        if ((len && !holds(flight)) || !beyond(e, end, m, 0.6, [pad]) || !S.inside(...pt(cx, f + t * 0.1, m))) continue;
        const w = done([{ r: pad, d, n: 0 }, { r: flight, d: e, n }], pt(cx, end + t * 0.6, m), run);
        if (w) return w;
      }
    }
  }
  return null;
}

export function trimFlight(plan: Plan, q: Stair, back: number, slim: number) {
  const R = plan.rooms[q.link.room];
  if (!R || q.back || q.half) return;
  const [fx, fz] = yawForward(q.yaw), was = stairRect(q, 0.25);
  const side = edgeDist(R.poly, q.o[0] - fz * q.w / 2, q.o[1] + fx * q.w / 2) < edgeDist(R.poly, q.o[0] + fz * q.w / 2, q.o[1] - fx * q.w / 2) ? 1 : -1;
  const mx = fx * back - fz * side * slim / 2, mz = fz * back + fx * side * slim / 2;
  q.o = [q.o[0] + mx, q.o[1] + mz]; q.at = [q.at[0] + mx, q.at[1] + mz];
  q.run -= back; q.w -= slim; q.rise = Math.min(q.rise, q.run * 0.95);
  const now = stairRect(q, 0.25), g = plan.grid;
  g.forRect(was, (k) => {
    if (plan.cellRoom[k] !== R.i || plan.block[k] !== 1 || inRect(now, g.cx(k), g.cz(k)) || edgeDist(R.poly, g.cx(k), g.cz(k)) < 0.3) return;
    plan.block[k] = 0;
  });
  const all = plan.flood(plan.starts());
  for (let k = 0; k < all.length; k++) if (plan.reach[k] && plan.free(k)) all[k] = 1;
  plan.reach = all;
  for (const l of plan.links) if (l.room === R.i) { const k = plan.nearest(q.at[0], q.at[1], 2, (c) => plan.cellRoom[c] === R.i && !!plan.reach[c]); if (k >= 0) l.spot = plan.pt(k); }
}
