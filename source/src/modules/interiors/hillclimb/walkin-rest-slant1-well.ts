
import type { XZ } from '../../../core/data.ts';
import { cutOf, hangs } from '../climb/sidegrade-fit.ts';
import { GUARDED, type Rim, type Tread, type Well } from '../climb/sidegrade-well.ts';
import { inward, itemRect, stairRect, type Item, type Stair } from '../furnish.ts';
import { clamp, inPoly, inRect, inset, overlaps, rCenter, rectOf, type Rect } from '../geom.ts';
import { isVehicle } from '../indoor-cars.ts';
import type { Exit, Plan, PRoom } from '../plan.ts';

export const RISER = 0.19, TREAD = 0.28;
const DX = [1, 0, -1, 0], DZ = [0, 1, 0, -1];
const vec = (d: number): XZ => [DX[d], DZ[d]];
const sgn = (d: number) => (d < 2 ? 1 : -1);
const FIXED = /pillar|column|stage|reception|escalator/;
const STRIP = 0.2, TUCK = 0.06;

export const axisOf = (n: XZ) => (Math.abs(n[0]) > Math.abs(n[1]) ? (n[0] > 0 ? 0 : 2) : n[1] > 0 ? 1 : 3);
const pt = (d: number, a: number, c: number): XZ => (d & 1 ? [c, a] : [a, c]);
const rect = (d: number, a0: number, a1: number, c0: number, c1: number): Rect => rectOf([pt(d, a0, c0), pt(d, a1, c1)]);
const lo = (r: Rect, ax: number) => (ax ? r.z0 : r.x0), hi = (r: Rect, ax: number) => (ax ? r.z1 : r.x1);
const front = (r: Rect, d: number) => (d < 2 ? hi(r, d & 1) : lo(r, d & 1));

export interface Ask {
  drop: number;
  width: number;
  stairs?: Stair[];
  others?: readonly Well[];
  avoid?: XZ[];
  turn?: boolean;
  shift?: number;
  most?: number;
}

interface Cand { pad: Rect; flight: Rect; go: number; n: number; tread: number; top: XZ; cost: number; fill: Rect[]; back: number }

class Ground {
  plan: Plan; room: PRoom; exit: Exit; d: number; q: Ask;
  keep: Rect[] = []; soft: { r: Rect; cost: number }[] = [];
  constructor(plan: Plan, exit: Exit, q: Ask) {
    this.plan = plan; this.exit = exit; this.q = q; this.room = plan.rooms[exit.door.a]; this.d = axisOf(exit.door.n);
    const R = this.room, high = Math.abs(q.drop), low = high <= GUARDED;
    for (const o of plan.doors) {
      if (o === exit.door || (o.a !== R.i && o.b !== R.i)) continue;
      const n = inward(o, R.i), h = o.w / 2 + 0.1, deep = (o.gap || 0) + (low ? 0.3 : 0.9);
      this.keep.push(rectOf([[o.at[0] - n[1] * h, o.at[1] + n[0] * h], [o.at[0] + n[1] * h + n[0] * deep, o.at[1] - n[0] * h + n[1] * deep]]));
    }
    for (const s of q.stairs ?? []) this.keep.push(stairRect(s, 0.3));
    for (const w of q.others ?? []) { for (const l of w.legs) this.keep.push(inset(l, low ? -0.2 : -0.8)); this.keep.push(around(w.top, 0.5)); }
    if (!low) for (const p of q.avoid ?? []) this.keep.push(around(p, 0.4));
    for (const it of plan.items) {
      if (it.room !== R.i || hangs(it) || Math.hypot(it.x - exit.door.at[0], it.z - exit.door.at[1]) > 12) continue;
      if (it.y > 0.5 && Math.min(it.w, it.d) < 0.25) continue;
      const r = itemRect(it), a = it.w * it.d;
      if (isVehicle(it) || FIXED.test(`${it.kind} ${it.src ?? ''}`)) this.keep.push(inset(r, -0.1));
      else if (it.solid) this.soft.push({ r, cost: 0.5 + a });
    }
  }
  inside(p: XZ) { return inRect(this.room.box, p[0], p[1]) && inPoly(this.room.poly, p[0], p[1]); }
  holds(r: Rect) {
    const q = inset(r, 0.03);
    if (this.keep.some((k) => overlaps(k, q))) return false;
    const nx = Math.max(1, Math.ceil((q.x1 - q.x0) / 0.4)), nz = Math.max(1, Math.ceil((q.z1 - q.z0) / 0.4));
    for (let i = 0; i <= nx; i++) for (let j = 0; j <= nz; j++) if (!this.inside([q.x0 + ((q.x1 - q.x0) * i) / nx, q.z0 + ((q.z1 - q.z0) * j) / nz])) return false;
    return true;
  }
  clutter(r: Rect) { let c = 0; for (const s of this.soft) if (overlaps(s.r, r)) c += s.cost; return c; }
  run(d: number, a: number, c: number, max: number) {
    const s = sgn(d);
    if (!this.inside(pt(d, a + s * 0.01, c))) return 0;
    let t = 0;
    while (t < max && this.inside(pt(d, a + s * (t + 0.1), c))) t += 0.1;
    if (t >= max) return max;
    let u = t + 0.1;
    for (let i = 0; i < 8; i++) { const m = (t + u) / 2; if (this.inside(pt(d, a + s * m, c))) t = m; else u = m; }
    return t;
  }
  wall(c: number) {
    const { at, n } = this.exit.door, ax = this.d & 1;
    return at[ax] - (n[1 - ax] * (c - at[1 - ax])) / n[ax];
  }
}
const around = (p: XZ, m: number): Rect => ({ x0: p[0] - m, z0: p[1] - m, x1: p[0] + m, z1: p[1] + m });

export const risersFor = (h: number, most = 0.18) => Math.max(1, Math.ceil(Math.abs(h) / most - 1e-6));

function candidates(G: Ground): Cand[] {
  const { q, d } = G, door = G.exit.door, ax = d & 1, s = sgn(d), h = Math.abs(q.drop), out: Cand[] = [];
  const mid = door.at[1 - ax], slant = Math.abs(door.n[1 - ax]) / Math.abs(door.n[ax]);
  const least = Math.min(q.width, door.w * Math.abs(door.n[ax]));
  const less = ax ? 2 : 3, more = ax ? 0 : 1, opening = door.w * Math.abs(door.n[ax]);
  const grades = [{ rise: 0.175, tread: 0.3, land: h > 1 ? 1.2 : 0.8, cost: 0 }, { rise: RISER, tread: TREAD, land: 0.6, cost: 1.5 }, { rise: RISER, tread: TREAD, land: 0.45, cost: 3 }];
  for (const g of grades) {
    const n = risersFor(h, g.rise), len = (n - 1) * g.tread, land = g.land;
    for (const extra of [0.2, 0.05]) for (const shift of q.shift !== undefined ? [q.shift] : [0, 0.3, -0.3, 0.6, -0.6]) {
      const w = Math.max(least + extra, 1.0, extra > 0.1 && !shift ? Math.min(opening, least + 0.6) : 0), c = mid + shift;
      let c0 = c - w / 2, c1 = c + w / 2;
      const probe = G.wall(c) + s * (0.3 + slant * w);
      const L = G.run(less, c, probe, w), R = G.run(more, c, probe, w);
      if (L < 0.05 || R < 0.05) continue;
      if (L < w / 2) { c0 = c - L; c1 = c0 + w; } else if (R < w / 2) { c1 = c + R; c0 = c1 - w; }
      if (c1 - c > R + 1e-6 || c - c0 > L + 1e-6) continue;
      const most = q.most ?? (h > GUARDED ? 1.1 : 0.4);
      const L2 = G.run(less, c0 + 0.05, probe, most + 0.15) - 0.05, R2 = G.run(more, c1 - 0.05, probe, most + 0.15) - 0.05;
      const spans: [number, number][] = [[c0, c1]];
      const wl = L2 > 0.02 && L2 < most, wr = R2 > 0.02 && R2 < most;
      if (wl || wr) spans.unshift([wl ? c0 - L2 : c0, wr ? c1 + R2 : c1]);
      for (const [p0, p1] of spans) {
        const w0 = G.wall(p0), w1 = G.wall(p1), back = s > 0 ? Math.max(w0, w1) : Math.min(w0, w1);
        const fill: Rect[] = [];
        if (Math.abs(w0 - w1) > 0.02) {
          const k = Math.ceil((p1 - p0) / clamp(0.08 / slant, 0.12, STRIP));
          for (let i = 0; i < k; i++) {
            const a = p0 + ((p1 - p0) * i) / k, b = p0 + ((p1 - p0) * (i + 1)) / k;
            const far = s > 0 ? Math.min(G.wall(a), G.wall(b)) : Math.max(G.wall(a), G.wall(b));
            fill.push(rect(d, far - s * TUCK, back, a, b));
          }
        }
        const tries = q.turn === false ? [d] : [d, (d + 1) & 3, (d + 3) & 3];
        for (const go of tries) {
          const straight = go === d;
          if (!straight && n < 2) continue;
          const deep = straight ? land : Math.max(land, least + 0.1, 1.2);
          const end = back + s * deep, pad = rect(d, back, end, p0, p1);
          if (!G.holds(pad)) continue;
          if (mid < p0 + 0.2 || mid > p1 - 0.2) continue;
          const f0 = front(pad, go), gs = sgn(go), gax = go & 1;
          const e0 = lo(pad, 1 - gax), e1 = hi(pad, 1 - gax);
          const flight = rect(go, f0, f0 + gs * len, e0, e1);
          if (len > 0 && !G.holds(flight)) continue;
          const m = (e0 + e1) / 2, tip = f0 + gs * len;
          const beyond = rect(go, tip, tip + gs * 0.7, m - 0.35, m + 0.35);
          if (!G.holds(beyond)) continue;
          const top = pt(go, tip + gs * 0.6, m);
          const bare = Math.max(0, p0 - (mid - opening / 2)) + Math.max(0, mid + opening / 2 - p1);
          const cost = g.cost + bare * 3 + (straight ? 0 : 4) + Math.abs(shift) * 2 + (extra < 0.1 ? 0.5 : 0) + G.clutter(pad) + G.clutter(flight) + G.clutter(beyond) * 0.5 + (p1 - p0 - w) * (q.most ? -1 : 0.2);
          out.push({ pad, flight, go, n, tread: g.tread, top, cost, fill, back });
        }
      }
    }
  }
  return out.sort((a, b) => a.cost - b.cost);
}

export function joined(plan: Plan, legs: Rect[], top: XZ, others: readonly Well[] = []) {
  const g = plan.grid, was = plan.block.slice();
  for (let k = 0; k < g.n; k++) if (plan.block[k] === 2) plan.block[k] = 0;
  const before = plan.flood(plan.starts());
  const shut = (r: Rect) => { const q = inset(r, -0.3); g.forRect(q, (k) => { if (inRect(q, g.cx(k), g.cz(k))) plan.block[k] = 1; }); };
  for (const w of others) if (Math.abs(w.drop) > GUARDED) w.legs.forEach(shut);
  const mid = plan.flood([...plan.starts(), ...others.map((w) => plan.nearest(w.top[0], w.top[1], 1.2, (k) => plan.free(k)))].filter((k) => k >= 0));
  legs.forEach(shut);
  const start = plan.nearest(top[0], top[1], 1.0, (k) => plan.free(k));
  let ok = start >= 0;
  if (ok) {
    const mine = plan.flood([start]), had = new Int32Array(plan.rooms.length), got = new Int32Array(plan.rooms.length);
    let lost = 0, n = 0;
    for (let k = 0; k < g.n; k++) {
      if (mine[k]) n++;
      if (!mid[k] || !before[k] || plan.block[k]) continue;
      had[plan.cellRoom[k]]++;
      if (mine[k]) got[plan.cellRoom[k]]++; else lost++;
    }
    const cell = g.cell * g.cell;
    ok = n * cell > 3 && lost * cell < 8;
    for (let i = 0; ok && i < had.length; i++) if (had[i] * cell > 1 && got[i] < had[i] * 0.6) ok = false;
  }
  plan.block.set(was);
  return ok;
}

export function layWell(plan: Plan, exit: Exit, q: Ask): Well | null {
  const cut = cutOf(exit), room = plan.rooms[exit.door.a];
  if (!cut || !room || Math.abs(q.drop) < 0.05) return null;
  const h = Math.abs(q.drop);
  const head = q.drop < 0 ? Math.min(cut.y1 + h, room.h - 0.06, Math.max(room.h - 0.44, h + 2.05)) : cut.y1 - q.drop;
  if (q.drop < 0 && head - h < 1.9) return null;
  const G = new Ground(plan, exit, q);
  let tried = 0;
  for (const c of candidates(G)) {
    const legs = c.n > 1 ? [c.pad, c.flight] : [c.pad];
    if (h > GUARDED) {
      if (tried++ > 24) break;
      if (!joined(plan, legs, c.top, q.others)) continue;
    }
    return shape(G, c, cut, head);
  }
  return null;
}

function shape(G: Ground, c: Cand, cut: NonNullable<ReturnType<typeof cutOf>>, head: number): Well {
  const { drop } = G.q, d = G.d, ax = d & 1, s = sgn(d), by = drop / c.n, door = G.exit.door;
  const treads: Tread[] = [{ r: c.pad, y: -drop, up: vec(d), flat: true }];
  for (const r of c.fill) treads.push({ r, y: -drop, up: vec(d), flat: true });
  const gax = c.go & 1, gs = sgn(c.go), f0 = front(c.pad, c.go), e0 = lo(c.flight, 1 - gax), e1 = hi(c.flight, 1 - gax);
  for (let i = 0; i < c.n - 1; i++) treads.push({ r: rect(c.go, f0 + gs * i * c.tread, f0 + gs * (i + 1) * c.tread, e0, e1), y: -drop + (i + 1) * by, up: vec(c.go), flat: false });
  const tip = f0 + gs * (c.n - 1) * c.tread;
  const rims: Rim[] = [];
  const half = (door.w / 2) * Math.abs(door.n[ax]);
  const back = (d + 2) & 3;
  treads.forEach((t, of) => {
    for (let k = 0; k < 4; k++) {
      const kx = k & 1, cx = 1 - kx, at = front(t.r, k);
      let open: [number, number][] = [[lo(t.r, cx), hi(t.r, cx)]];
      for (const o of treads) {
        if (o === t || Math.abs(front(o.r, (k + 2) & 3) - at) > 1e-4) continue;
        const a = lo(o.r, cx), b = hi(o.r, cx);
        open = open.flatMap(([p, r]): [number, number][] => (b <= p || a >= r ? [[p, r]] : ([[p, Math.min(r, a)], [Math.max(p, b), r]] as [number, number][]).filter(([m, n]) => n - m > 1e-3)));
      }
      for (const [p, r] of open) {
        const isHead = k === c.go && Math.abs(at - tip) < 1e-4 && of === (c.n > 1 ? treads.length - 1 : 0);
        const inFill = of > 0 && of <= c.fill.length;
        const cuts = [p, r];
        if (k === back && !inFill) for (const v of [door.at[1 - ax] - half, door.at[1 - ax] + half]) if (v > p + 0.01 && v < r - 0.01) cuts.push(v);
        if (!inFill && !isHead) { const m = Math.ceil((r - p) / 0.5); for (let i = 1; i < m; i++) cuts.push(p + ((r - p) * i) / m); }
        cuts.sort((m, n) => m - n);
        let last: { rim: Rim } | null = null;
        for (let i = 0; i + 1 < cuts.length; i++) {
          if (cuts[i + 1] - cuts[i] < 1e-3) continue;
          const m = (cuts[i] + cuts[i + 1]) / 2, P = (v: number, o = 0) => pt(k, at + sgn(k) * o, v);
          const [a, b] = k === 0 || k === 3 ? [P(cuts[i]), P(cuts[i + 1])] : [P(cuts[i + 1]), P(cuts[i])];
          const isDoor = k === back && (inFill || !c.fill.length) && Math.abs(m - door.at[1 - ax]) < half;
          const stepped = inFill && kx !== ax && c.fill.some((f) => Math.abs((k < 2 ? lo(f, kx) : hi(f, kx)) - at) < 1e-4);
          const walled = isDoor || (!isHead && (stepped || (inFill && k === back) || !G.inside(P(m, 0.12))));
          const rim: Rim = { a, b, out: vec(k), y: t.y, of, walled, head: isHead, door: isDoor };
          if (last && last.rim.walled === walled && last.rim.door === isDoor) { if (k === 0 || k === 3) last.rim.b = b; else last.rim.a = a; continue; }
          rims.push(rim); last = { rim };
        }
      }
    }
  });
  const legs = [...(c.n > 1 ? [c.pad, c.flight] : [c.pad]), ...c.fill];
  const deep = hi(c.pad, ax) - lo(c.pad, ax), straight = c.go === d;
  const lands = deep >= 1.15 - 1e-6;
  const lane = rCenter(c.pad), pc = clamp(door.at[1 - ax], lo(c.pad, 1 - ax) + 0.45, Math.max(lo(c.pad, 1 - ax) + 0.45, hi(c.pad, 1 - ax) - 0.45));
  const stand = lands ? pt(d, c.back + s * clamp(deep - 0.55, 0.6, 1.6), pc) : c.top;
  const run = straight ? (tip - door.at[ax]) * s * Math.abs(door.n[ax]) : 0;
  return {
    exit: G.exit, cut, room: G.room.i, drop, rise: Math.abs(by), n: c.n, tread: c.tread, width: e1 - e0, head, run, lands, treads, legs, rims,
    box: rectOf(legs.flatMap((r): XZ[] => [[r.x0, r.z0], [r.x1, r.z1]])), stand: [stand[0], stand[1]], face: vec(c.go), top: c.top,
    path: [lands ? stand : lane, ...(c.n > 1 ? [rCenter(c.flight)] : []), c.top],
  };
}

export function clearAround(plan: Plan, rects: Rect[], pad = 0.3): Item[] {
  const gone = plan.items.filter((it) => !hangs(it) && !isVehicle(it) && rects.some((r) => overlaps(inset(r, -pad), itemRect(it))) && (it.solid || it.y < 0.3 || rects.some((r) => inRect(r, it.x, it.z, pad))));
  if (!gone.length) return gone;
  const set = new Set(gone), g = plan.grid;
  plan.items = plan.items.filter((it) => !set.has(it));
  const freed = gone.filter((it) => it.solid).map((it) => inset(itemRect(it), -0.3 - g.cell));
  for (const r of freed) g.forRect(r, (k) => { if (plan.block[k] === 2) plan.block[k] = 0; });
  for (const it of plan.items) if (it.solid && freed.some((r) => overlaps(r, inset(itemRect(it), -0.3)))) g.forRect(inset(itemRect(it), -0.3), (k) => { if (!plan.block[k] && plan.cellRoom[k] >= 0 && !plan.lanes.has(k)) plan.block[k] = 2; });
  const now = plan.flood(plan.starts());
  for (let k = 0; k < now.length; k++) if (plan.reach[k] && plan.free(k)) now[k] = 1;
  plan.reach = now;
  return gone;
}
