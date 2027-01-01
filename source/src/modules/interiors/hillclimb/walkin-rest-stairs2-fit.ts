
import type { XZ } from '../../../core/data.ts';
import { cutOf, hangs, RISER, siteOf, TREAD, wellFrom, type WellLeg } from '../climb/sidegrade-fit.ts';
import { GUARDED, type Well } from '../climb/sidegrade-well.ts';
import { inward, itemRect, stairRect, type Stair } from '../furnish.ts';
import { clamp, inPoly, inRect, inset, overlaps, rCenter, rd, rectOf, rw, type Rect } from '../geom.ts';
import { isCirculation } from '../kinds.ts';
import type { Exit, Plan } from '../plan.ts';

export const HEADROOM = 1.95;
const SLACK = 0.04;
const EPS = 0.02;
const FIXED = /pillar|column|pool|ice_surface|dasher|track_surface|stage|court|bleacher|altar|organ|escalator|fountain|reception/;

const lo = (r: Rect, ax: number) => (ax ? r.z0 : r.x0), hi = (r: Rect, ax: number) => (ax ? r.z1 : r.x1);
const mk = (ax: number, a0: number, a1: number, c0: number, c1: number): Rect => {
  const p = Math.min(a0, a1), q = Math.max(a0, a1);
  return ax ? { x0: c0, x1: c1, z0: p, z1: q } : { x0: p, x1: q, z0: c0, z1: c1 };
};
const sgn = (d: number) => (d < 2 ? 1 : -1);
const front = (r: Rect, d: number) => (d < 2 ? hi(r, d & 1) : lo(r, d & 1));
const beyond = (r: Rect, d: number, len: number, c0 = lo(r, 1 - (d & 1)), c1 = hi(r, 1 - (d & 1))) => mk(d & 1, front(r, d), front(r, d) + sgn(d) * len, c0, c1);
const pt = (ax: number, a: number, c: number): XZ => (ax ? [c, a] : [a, c]);
const risers = (h: number, most: number) => Math.max(1, Math.ceil(h / most - 1e-6));

export interface Around {
  stairs: Stair[];
  others: readonly Well[];
  avoid: XZ[];
  joins(legs: Rect[], top: XZ): boolean;
}

export function headOf(cutTop: number, ceil: number, drop: number) {
  return drop < 0 ? Math.min(cutTop - drop, ceil - 0.06, Math.max(ceil - 0.44, 2.05 - drop)) : cutTop - drop;
}

export function layFlight(plan: Plan, exit: Exit, drop: number, doorway: number, A: Around): Well | null {
  const cut = cutOf(exit), door = exit.door, room = plan.rooms[door.a];
  if (!cut || !room) return null;
  const h = Math.abs(drop), head = headOf(cut.y1, room.h, drop);
  if (drop < 0 && head + drop < HEADROOM - 1e-6) return null;
  const S = siteOf(plan, exit, drop, [], [], [], doorway);
  if (!S) return null;
  const d = S.d, ax = d & 1, cx = 1 - ax, at = door.at[ax], mid = door.at[cx];
  const less = cx ? 3 : 2, more = cx ? 1 : 0;
  const need = Math.min(doorway, door.w) - SLACK, guard = h > GUARDED;
  const hall = isCirculation(room.kind) || room.kind === 'stairs';

  const keep: Rect[] = [], fronts: Rect[] = [];
  const around = (p: XZ, m: number) => keep.push({ x0: p[0] - m, z0: p[1] - m, x1: p[0] + m, z1: p[1] + m });
  const near = (p: XZ) => Math.abs(p[0] - door.at[0]) < 14 && Math.abs(p[1] - door.at[1]) < 14;
  for (const q of plan.doors) {
    if (q === door || !near(q.at) || (q.a !== room.i && q.b !== room.i)) continue;
    const n = inward(q, room.i), facing = Math.abs(n[0] * door.n[0] + n[1] * door.n[1]) > 0.7;
    const half = q.w / 2 + (q.kind === 'open' ? 0 : 0.05);
    const deep = (q.gap || 0) + (q.kind === 'open' ? (guard ? 0.5 : 0.1) : guard ? (facing ? 0.5 : 0.3) : facing ? 0.3 : 0.25);
    (q.kind === 'open' ? fronts : keep).push(rectOf([[q.at[0] - n[1] * half, q.at[1] + n[0] * half], [q.at[0] + n[1] * half + n[0] * deep, q.at[1] - n[0] * half + n[1] * deep]]));
  }
  for (const s of A.stairs) { keep.push(stairRect(s, 0.15)); if (guard) around(s.at, 0.4); }
  for (const l of plan.links) {
    if (guard) around(l.spot, 0.4);
    if (!A.stairs.some((s) => s.link.room === l.room)) around(l.at, 0.6);
  }
  if (guard) for (const p of A.avoid) around(p, 0.4);
  for (const w of A.others) { for (const l of w.legs) keep.push(inset(l, guard ? -0.8 : -0.2)); around(w.top, 0.4); }
  for (const q of plan.rooms) if (q !== room && q.area < room.area && overlaps(q.box, room.box) && inPoly(room.poly, ...rCenter(q.inner))) keep.push(q.box);
  for (const it of plan.items) {
    if (!near([it.x, it.z]) || hangs(it) || !it.solid) continue;
    if (FIXED.test(`${it.kind} ${it.src ?? ''}`) || it.w * it.d > 9) keep.push(inset(itemRect(it), -0.1));
  }
  S.keep = [...keep, ...fronts];

  const done = (legs: WellLeg[], top: XZ, run: number) => {
    const solid = legs.map((l) => l.r).filter((r) => rw(r) * rd(r) > 1e-6);
    if (guard && !A.joins(solid, top)) return null;
    const w = wellFrom(plan, exit, drop, legs, top, run, head);
    if (!w) return null;
    const last = legs[legs.length - 1];
    if (!Number.isFinite(w.width)) w.width = hi(last.r, 1 - (last.d & 1)) - lo(last.r, 1 - (last.d & 1));
    return w;
  };
  const leaves = (r: Rect, e: number, c: number, k: number) => {
    const f = front(r, e), room1 = S.run(e, f, c - 0.35, c + 0.35, k + 0.1);
    if (room1 >= k) return !A.stairs.some((s) => inRect(stairRect(s), ...pt(e & 1, f + sgn(e) * 0.4, c)));
    const p = pt(e & 1, f + sgn(e) * (room1 + 0.4), c);
    return plan.roomAt(p[0], p[1]) >= 0 && plan.doors.some((q) => q !== door && (q.a === room.i || q.b === room.i) && Math.abs(q.at[e & 1] - (f + sgn(e) * room1)) < 0.4 && Math.abs(q.at[1 - (e & 1)] - c) < q.w / 2);
  };

  const a0 = at + sgn(d) * 0.1, a1 = at + sgn(d) * 0.35;
  const L = S.run(less, mid, Math.min(a0, a1), Math.max(a0, a1), 4), R = S.run(more, mid, Math.min(a0, a1), Math.max(a0, a1), 4);
  const half = Math.max(Math.min(door.w, doorway) / 2 + 0.1, need / 2, 0.55);
  let c0 = mid - Math.min(half, L), c1 = mid + Math.min(half, R);
  if (c1 - c0 < need) { c0 = Math.max(mid - L, c1 - need - 0.05); c1 = Math.min(mid + R, c0 + need + 0.05); }
  if (c1 - c0 < need) return null;

  const grades = [{ rise: 0.175, run: 0.3 }, { rise: RISER, run: TREAD }];
  const straight = (lands: number[]) => {
    for (const g of grades) {
      const n = risers(h, g.rise), run = (n - 1) * g.run;
      for (const land of lands) {
        const len = land + run, b0 = Math.min(at, at + sgn(d) * len), b1 = Math.max(at, at + sgn(d) * len);
        const gl = S.run(less, c0, b0, b1, 2.5), gr = S.run(more, c1, b0, b1, 2.5);
        const most = hall ? 1.6 : guard ? 0.9 : 0.5;
        const w0 = gl < most && S.free(less, c0, b0, b1, most + 0.1) >= gl - EPS ? c0 - gl : c0;
        const w1 = gr < most && S.free(more, c1, b0, b1, most + 0.1) >= gr - EPS ? c1 + gr : c1;
        for (const [p0, p1] of w0 === c0 && w1 === c1 ? [[c0, c1]] : [[w0, w1], [c0, c1]]) {
          if (S.free(d, at, p0, p1, len + 0.1) < len - 1e-6) continue;
          const pad = mk(ax, at, at + sgn(d) * land, p0, p1), fl = beyond(pad, d, run);
          const m = clamp(mid, p0 + 0.4, Math.max(p0 + 0.4, p1 - 0.4));
          if (!leaves(fl, d, m, guard ? 0.6 : 0.45)) continue;
          const w = done([{ r: pad, d, n: 0 }, { r: fl, d, n }], pt(ax, front(fl, d) + sgn(d) * 0.6, m), g.run);
          if (w) return w;
        }
      }
    }
    return null;
  };
  const first = straight(guard ? [1.2, 1.0, 0.8] : [0.9, 0.7, 0.55, 0.4, 0.3]);
  if (first) return first;

  S.keep = keep;
  for (const g of grades) {
    const n = risers(h, g.rise), run = (n - 1) * g.run, lane = Math.max(need + 0.1, 1.2);
    const wall = S.run(d, at, c0, c1, 6);
    const depths = [...new Set([Math.max(1.2, lane), 1.5, 1.8, 2.1, 2.5, wall])].filter((k) => k >= 1.1 && k <= wall + EPS && k <= 6).sort((m, q) => m - q);
    for (const deep of depths) {
      const b0 = Math.min(at, at + sgn(d) * deep), b1 = Math.max(at, at + sgn(d) * deep);
      const gl = S.run(less, c0, b0, b1, 1.5), gr = S.run(more, c1, b0, b1, 1.5);
      for (const e of [less, more]) {
        const back = e === less ? (gr < 0.85 ? c1 + gr : c1) : gl < 0.85 ? c0 - gl : c0;
        const edge = e === less ? c0 : c1;
        for (const out of [0, 0.5, 1, 1.5, 2.5]) {
          const f = edge + sgn(e) * out, p0 = Math.min(back, f), p1 = Math.max(back, f);
          const pad = mk(ax, at, at + sgn(d) * deep, p0, p1);
          if (!S.holds(pad)) break;
          const wide = deep < lane + 0.8 ? deep : lane;
          const q0 = deep < lane + 0.8 ? b0 : d < 2 ? b1 - wide : b0, q1 = q0 + wide;
          if (q1 - q0 < need) continue;
          const fl = beyond(pad, e, run, q0, q1);
          if (run > 0 && !S.holds(fl)) continue;
          const m = (q0 + q1) / 2;
          if (!leaves(fl, e, m, 0.8)) continue;
          const w = done([{ r: pad, d, n: 0 }, { r: fl, d: e, n }], pt(e & 1, front(fl, e) + sgn(e) * 0.7, m), g.run);
          if (w) return w;
        }
      }
    }
  }
  S.keep = [...keep, ...fronts];
  return guard ? straight([0.6, 0.45]) : null;
}
