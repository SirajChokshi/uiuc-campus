
import type { XZ } from '../../../core/data.ts';
import { cutOf, hangs } from '../climb/sidegrade-fit.ts';
import { GUARDED, type Rim, type Tread, type Well } from '../climb/sidegrade-well.ts';
import { inward, itemRect, stairRect, type Item, type Stair } from '../furnish.ts';
import { arrival } from '../gen/stairs.ts';
import { clamp, inPoly, inRect, inset, overlaps, rArea, rCenter, rectOf, type Rect } from '../geom.ts';
import { isVehicle } from '../indoor-cars.ts';
import type { Cut, Door, Exit, Plan, PRoom } from '../plan.ts';

const DX = [1, 0, -1, 0], DZ = [0, 1, 0, -1];
const RISER = 0.19, TREAD = 0.28, HEADROOM = 1.95;
const LEAN = 0.08;
const FIXED = /pillar|column|pool|stage|altar|organ|escalator|reception|machine/;
const fixed = (it: Item) => FIXED.test(`${it.kind} ${it.src ?? ''}`) || (/fountain/.test(`${it.kind} ${it.src ?? ''}`) && it.w * it.d > 2);
const SHUT = new Set(['reserved', 'stairs', 'elevator', 'pool', 'garage', 'stage']);

const lo = (r: Rect, ax: number) => (ax ? r.z0 : r.x0), hi = (r: Rect, ax: number) => (ax ? r.z1 : r.x1);
const mk = (ax: number, a0: number, a1: number, c0: number, c1: number): Rect => {
  const [p, q] = a0 < a1 ? [a0, a1] : [a1, a0];
  return ax ? { x0: c0, x1: c1, z0: p, z1: q } : { x0: p, x1: q, z0: c0, z1: c1 };
};
const sgn = (d: number) => (d < 2 ? 1 : -1);
const front = (r: Rect, d: number) => (d < 2 ? hi(r, d & 1) : lo(r, d & 1));
const pt = (ax: number, a: number, c: number): XZ => (ax ? [c, a] : [a, c]);
const vec = (d: number): XZ => [DX[d], DZ[d]];
const around = (p: XZ, m: number): Rect => ({ x0: p[0] - m, z0: p[1] - m, x1: p[0] + m, z1: p[1] + m });
export const dirOf = (n: XZ) => (Math.abs(n[1]) <= LEAN ? (n[0] > 0 ? 0 : 2) : Math.abs(n[0]) <= LEAN ? (n[1] > 0 ? 1 : 3) : -1);
const onWall = (it: Item) => it.y > 0.5 && Math.min(it.w, it.d) < 0.25;

export interface Around { stairs?: Stair[]; avoid?: XZ[]; others?: readonly Well[]; joins?: (legs: Rect[], top: XZ) => boolean;   land?: number }
interface Leg { r: Rect; d: number; n: number }
interface Cand { legs: Leg[]; top: XZ; cost: number; run: number }

class Ground {
  plan: Plan; exit: Exit; d: number; high: number; up: boolean; wide: number;
  rooms: PRoom[];
  land: number;
  open: Door[] = [];
  keep: Rect[] = [];
  solid: Rect[] = [];
  things: Rect[] = [];
  beside: Rect[] = [];

  constructor(plan: Plan, exit: Exit, drop: number, width: number, o: Around) {
    this.plan = plan; this.exit = exit; this.d = dirOf(exit.door.n);
    this.high = Math.abs(drop); this.up = drop < 0;
    this.wide = Math.min(width, exit.door.w) - 0.05;
    const R = plan.rooms[exit.door.a], at = exit.door.at, low = this.high <= GUARDED;
    const near = (p: XZ, m = 14) => Math.abs(p[0] - at[0]) < m && Math.abs(p[1] - at[1]) < m;
    this.rooms = [R]; this.land = o.land ?? 9;
    if (low) for (const q of R.doors) {
      if (q.kind !== 'open' || q.b < 0 || q.gap > 0.05 || q.w < this.wide + 0.2) continue;
      const t = plan.rooms[q.a === R.i ? q.b : q.a];
      if (!t || SHUT.has(t.kind) || t.src.home || t.faces) continue;
      this.open.push(q);
      if (!this.rooms.includes(t)) this.rooms.push(t);
    }
    const mine = (i: number) => this.rooms.some((r) => r.i === i);
    for (const q of plan.rooms) if (!mine(q.i) && q.area < R.area && overlaps(q.box, R.box) && inPoly(R.poly, ...rCenter(q.inner))) this.keep.push(q.box);
    for (const q of plan.doors) {
      if (q === exit.door || this.open.includes(q) || !near(q.at) || !(mine(q.a) || mine(q.b))) continue;
      const n = inward(q, mine(q.a) ? q.a : q.b), facing = Math.abs(n[0] * exit.door.n[0] + n[1] * exit.door.n[1]) > 0.7;
      if (low && !facing) continue;
      const half = q.w / 2 + (low ? 0 : 0.1), deep = (q.gap || 0) + (low ? 0.2 : q.kind === 'open' ? 0.3 : 0.6);
      this.keep.push(rectOf([[q.at[0] - n[1] * half, q.at[1] + n[0] * half], [q.at[0] + n[1] * half + n[0] * deep, q.at[1] - n[0] * half + n[1] * deep]]));
    }
    if (low) for (const q of R.doors) {
      if (q === exit.door || this.open.includes(q) || !near(q.at)) continue;
      const n = inward(q, R.i), half = q.w / 2;
      if (Math.abs(n[0] * exit.door.n[0] + n[1] * exit.door.n[1]) <= 0.7) this.beside.push(rectOf([[q.at[0] - n[1] * half, q.at[1] + n[0] * half], [q.at[0] + n[1] * half + n[0] * 0.3, q.at[1] - n[0] * half + n[1] * 0.3]]));
    }
    const stairs = o.stairs ?? [], spot = (p: XZ, m: number) => { if (near(p)) this.keep.push(around(p, m)); };
    for (const s of stairs) { this.keep.push(stairRect(s, 0.05)); this.solid.push(stairRect(s)); if (!low) spot(s.at, 0.4); }
    for (const l of plan.links) {
      if (low) { if (!stairs.some((s) => s.link.room === l.room) && l.kind !== 'stairs') spot(l.at, 0.6); continue; }
      spot(l.spot, 0.4); spot(arrival(plan, l).at, 0.4);
      if (!stairs.some((s) => s.link.room === l.room)) spot(l.at, 0.6);
    }
    if (!low) for (const p of o.avoid ?? []) spot(p, 0.4);
    for (const w of o.others ?? []) { for (const l of w.legs) this.keep.push(inset(l, low ? -0.2 : -0.6)); if (!low) spot(w.top, 0.4); }
    if (this.up && !low) for (const w of R.walls) for (const c of w.cuts) {
      if (c.kind !== 'window' || c.y0 > this.high + 0.05) continue;
      const sg = w.left === R.i ? 1 : -1, P = (t: number, k: number): XZ => [w.a[0] + w.dx * t - w.dz * sg * k, w.a[1] + w.dz * t + w.dx * sg * k];
      if (near(P(c.t0, 0))) this.keep.push(rectOf([P(c.t0 + 0.05, 0), P(c.t1 - 0.05, 0.3)]));
    }
    for (const it of plan.items) {
      if (!near([it.x, it.z]) || hangs(it) || onWall(it)) continue;
      const r = itemRect(it);
      if (isVehicle(it) || fixed(it) || it.w * it.d > 9) { if (mine(it.room) || this.inside(it.x, it.z)) { this.keep.push(inset(r, -0.1)); this.solid.push(r); } }
      else if (it.solid) this.things.push(r);
    }
  }

  inside(x: number, z: number) {
    for (const r of this.rooms) if (inRect(r.box, x, z) && inPoly(r.poly, x, z)) return true;
    return false;
  }
  passes(a: XZ, b: XZ) {
    if (this.rooms.length < 2) return true;
    const i = this.plan.roomAt(a[0], a[1]), j = this.plan.roomAt(b[0], b[1]);
    if (i === j) return true;
    return this.open.some((q) => {
      if (!((q.a === i && q.b === j) || (q.a === j && q.b === i))) return false;
      const s = (p: XZ) => -(p[0] - q.at[0]) * q.n[1] + (p[1] - q.at[1]) * q.n[0];
      return Math.abs(s(a)) <= q.w / 2 + 0.01 && Math.abs(s(b)) <= q.w / 2 + 0.01;
    });
  }
  run(d: number, at: number, c0: number, c1: number, max = 8, clear = true) {
    const ax = d & 1, s = sgn(d), m = Math.max(2, Math.ceil((c1 - c0) / 0.4)), cs = Array.from({ length: m + 1 }, (_, i) => c0 + 0.04 + ((c1 - c0 - 0.08) * i) / m);
    const ok = (t: number, was: number) => cs.every((c) => { const p = pt(ax, at + s * t, c); return this.inside(p[0], p[1]) && this.passes(pt(ax, at + s * was, c), p); });
    let t = 0.05;
    if (!ok(t, t)) return 0;
    while (t < max) {
      const u = Math.min(max, t + 0.2);
      if (ok(u, t)) { t = u; continue; }
      let v = u;
      for (let i = 0; i < 6; i++) { const w = (t + v) / 2; if (ok(w, t)) t = w; else v = w; }
      break;
    }
    if (clear) for (const r of this.keep) {
      if (hi(r, 1 - ax) < c0 + 0.02 || lo(r, 1 - ax) > c1 - 0.02) continue;
      const t0 = ((s > 0 ? lo(r, ax) : hi(r, ax)) - at) * s, t1 = ((s > 0 ? hi(r, ax) : lo(r, ax)) - at) * s;
      if (t1 > 0.02) t = Math.min(t, Math.max(0, t0));
    }
    return t;
  }
  clutter(r: Rect) { let c = 0; for (const t of this.things) if (overlaps(t, r)) c += 1; for (const t of this.beside) if (overlaps(t, r)) c += 8; return c; }
}

const risers = (h: number, most = RISER) => Math.max(1, Math.ceil(h / most - 1e-6));

function candidates(G: Ground): Cand[] {
  const door = G.exit.door, d = G.d, ax = d & 1, cx = 1 - ax, s = sgn(d), mid = door.at[cx], out: Cand[] = [];
  const less = ax ? 2 : 3, more = ax ? 0 : 1, low = G.high <= GUARDED;
  const lean = (Math.abs(door.n[cx]) / Math.abs(door.n[ax])) * (door.w / 2), at = door.at[ax] - s * lean, skew = 2 * lean;
  const n = risers(G.high), run = TREAD, len = (n - 1) * run;
  const probe = at + s * (skew + 0.15), L = G.run(less, mid, Math.min(probe, probe + s * 0.3), Math.max(probe, probe + s * 0.3), 4, false), R = G.run(more, mid, Math.min(probe, probe + s * 0.3), Math.max(probe, probe + s * 0.3), 4, false);
  const half = Math.max(door.w / 2 + 0.05, 0.5);
  let c0 = mid - Math.min(half, L), c1 = mid + Math.min(half, R);
  if (c1 - c0 < G.wide) { c0 = mid - Math.min(L, G.wide); c1 = Math.min(mid + R, c0 + G.wide + 0.02); }
  if (c1 - c0 < G.wide - 0.01) return out;
  const fill = (p0: number, p1: number, from: number, to: number, most: number): [number, number] => {
    const a = Math.min(from, to) + 0.05, b = Math.max(from, to) - 0.05;
    const l = G.run(less, p0, a, b, most + 0.1, false), r = G.run(more, p1, a, b, most + 0.1, false);
    return [l < most && G.run(less, p0, a, b, most + 0.1) >= l - 0.02 ? p0 - l : p0, r < most && G.run(more, p1, a, b, most + 0.1) >= r - 0.02 ? p1 + r : p1];
  };
  const start = at + s * skew;
  for (const land of n === 1 ? [0.6, 0.45, 0.3] : [1.2, 0.9, 0.6, 0.45, 0.3]) {
    if (land > G.land) continue;
    const end = start + s * (land + len), [w0, w1] = fill(c0, c1, start, end, low ? 0.5 : 0.9);
    const slim = Math.min(c1 - c0, Math.max(G.wide + 0.05, 1.0));
    const spans: [number, number, number][] = [[w0, w1, 0], [c0, c1, 0.1]];
    if (c1 - c0 > slim + 0.1) spans.push([c0, c0 + slim, 1.5], [c1 - slim, c1, 1.5]);
    for (const [p0, p1, extra] of spans) {
      if (Math.min(mid - p0, p1 - mid) < 0.35 || G.run(d, start, p0, p1, land + len + 0.1) < land + len - 1e-6) continue;
      const m = clamp(mid, p0 + 0.4, Math.max(p0 + 0.4, p1 - 0.4)), top = pt(ax, end + s * 0.6, m);
      if (G.run(d, end, m - 0.35, m + 0.35, 0.8, false) < 0.7 && G.plan.roomAt(...top) < 0) continue;
      const stop = mk(ax, end, at + s * Math.max(skew + land + len + 0.7, 1.5), m - 0.3, m + 0.3);
      if (G.solid.some((k) => overlaps(k, stop))) continue;
      const pad = mk(ax, at, start + s * land, p0, p1), fl = mk(ax, start + s * land, end, p0, p1);
      out.push({ legs: [{ r: pad, d, n: 0 }, { r: fl, d, n }], top, run, cost: extra + (1.2 - land) * 2 + G.clutter(fl) * 0.3 + G.clutter(pad) * 0.3 });
      break;
    }
  }
  if (out.length) return out;
  const wall = G.run(d, start, c0, c1, 6, false), room = G.run(d, start, c0, c1, 6);
  const lane = Math.max(G.wide + 0.05, 1.0);
  for (const deep of new Set([Math.min(room, wall), Math.min(room, 2.4), 1.8, 1.5, Math.max(1.2, lane)])) {
    if (deep < 1.05 || deep > room + 1e-6) continue;
    const end = start + s * deep, [w0, w1] = fill(c0, c1, start, end, 1.0);
    for (const [p0, p1] of [[w0, w1], [c0, c1]]) {
      if (G.run(d, start, p0, p1, deep + 0.05) < deep - 1e-6) continue;
      const pad = mk(ax, at, end, p0, p1);
      for (const e of [less, more]) {
        const f = front(pad, e), wide = Math.min(deep, Math.max(lane, deep < 2.6 ? deep : 1.6));
        if (wide < lane - 0.01) continue;
        const q0 = end - s * wide, a0 = Math.min(q0, end), a1 = Math.max(q0, end);
        const go = G.run(e, f, a0, a1, 8);
        for (const gap of [0, 0.5, 1, 1.5, 2, 3]) {
          if (go < gap + len - 1e-6) continue;
          const b = f + sgn(e) * gap, z = b + sgn(e) * len, m = (a0 + a1) / 2;
          if (G.run(e, z, m - 0.35, m + 0.35, 0.9, false) < 0.8) continue;
          const legs: Leg[] = [{ r: pad, d, n: 0 }];
          if (gap) legs.push({ r: mk(e & 1, f, b, a0, a1), d: e, n: 0 });
          const fl = mk(e & 1, b, z, a0, a1);
          legs.push({ r: fl, d: e, n });
          out.push({ legs, top: pt(e & 1, z + sgn(e) * 0.7, m), run, cost: 5 + gap + Math.abs(deep - 1.6) + G.clutter(fl) * 0.3 });
          break;
        }
      }
      break;
    }
  }
  return out;
}

function rimsOf(G: Ground, treads: Tread[], last: Leg, back: number): Rim[] {
  const out: Rim[] = [], door = G.exit.door, cx = 1 - (G.d & 1), head = front(last.r, last.d);
  treads.forEach((t, of) => {
    for (let s = 0; s < 4; s++) {
      const ax = s & 1, c = 1 - ax, at = front(t.r, s);
      let open: [number, number][] = [[lo(t.r, c), hi(t.r, c)]];
      for (const o of treads) {
        if (o === t || Math.abs(front(o.r, (s + 2) & 3) - at) > 1e-4) continue;
        const a = lo(o.r, c), b = hi(o.r, c);
        open = open.flatMap(([p, q]) => (b <= p || a >= q ? [[p, q]] : [[p, Math.min(q, a)], [Math.max(p, b), q]].filter(([m, n]) => n - m > 1e-3)) as [number, number][]);
      }
      for (const [p, q] of open) {
        const isDoor = s === ((G.d + 2) & 3) && Math.abs(at - back) < 0.01, cuts = [p, q];
        if (isDoor) for (const k of [door.at[cx] - door.w / 2, door.at[cx] + door.w / 2]) if (k > p + 0.01 && k < q - 0.01) cuts.push(k);
        cuts.sort((m, n) => m - n);
        const walled = (m: number) => { const a = pt(ax, at - sgn(s) * 0.05, m), b = pt(ax, at + sgn(s) * 0.1, m); return !G.inside(b[0], b[1]) || (G.inside(a[0], a[1]) && !G.passes(a, b)); };
        for (let i = 0; i + 1 < cuts.length; i++) {
          const u = cuts[i], v = cuts[i + 1], k = Math.max(1, Math.ceil((v - u) / 0.25)), w = (v - u) / k;
          let from = u, was = walled(u + w / 2);
          const emit = (to: number) => {
            const [a, b] = s === 0 || s === 3 ? [pt(ax, at, from), pt(ax, at, to)] : [pt(ax, at, to), pt(ax, at, from)];
            const isD = isDoor && Math.abs((from + to) / 2 - door.at[cx]) < door.w / 2;
            out.push({ a, b, out: vec(s), y: t.y, of, walled: was || isDoor, head: s === last.d && Math.abs(at - head) < 1e-4, door: isD });
          };
          for (let j = 1; j < k; j++) { const now = walled(u + (j + 0.5) * w); if (now !== was) { emit(u + j * w); from = u + j * w; was = now; } }
          emit(v);
        }
      }
    }
  });
  return out;
}

function shape(G: Ground, cut: Cut, c: Cand, drop: number, head: number): Well {
  const n = c.legs.reduce((s, l) => s + l.n, 0), by = drop / n, treads: Tread[] = [], path: XZ[] = [];
  let k = 0, width = Infinity;
  for (const l of c.legs) {
    const ax = l.d & 1, back = front(l.r, (l.d + 2) & 3), len = hi(l.r, ax) - lo(l.r, ax), c0 = lo(l.r, 1 - ax), c1 = hi(l.r, 1 - ax);
    if (!l.n) treads.push({ r: l.r, y: -drop + k * by, up: vec(l.d), flat: true });
    else {
      const step = len / Math.max(1, l.n - 1);
      width = Math.min(width, c1 - c0);
      for (let i = 0; i < l.n - 1; i++) treads.push({ r: mk(ax, back + sgn(l.d) * i * step, back + sgn(l.d) * (i + 1) * step, c0, c1), y: -drop + ++k * by, up: vec(l.d), flat: false });
      k++;
    }
    path.push(rCenter(l.r));
  }
  path.push(c.top);
  const legs = c.legs.map((l) => l.r).filter((r) => rArea(r) > 1e-6), pad = legs[0], d = G.d, ax = d & 1, door = G.exit.door;
  const deep = hi(pad, ax) - lo(pad, ax), go = c.legs[1].d, lane = rCenter(c.legs[1].r), back = front(pad, (d + 2) & 3);
  const lands = deep >= 1.15;
  const stand: XZ = lands ? pt(ax, go === d ? back + sgn(d) * clamp(deep - 0.55, 0.75, 2.2) : lane[ax], go === d ? clamp(door.at[1 - ax], lo(pad, 1 - ax) + 0.45, Math.max(lo(pad, 1 - ax) + 0.45, hi(pad, 1 - ax) - 0.45)) : door.at[1 - ax]) : [c.top[0], c.top[1]];
  if (lands) path[0] = stand;
  const last = c.legs[c.legs.length - 1], run = c.legs.length === 2 && go === d ? Math.abs(front(last.r, d) - door.at[ax]) : 0;
  return { exit: G.exit, cut, room: door.a, drop, rise: Math.abs(by), n, tread: c.run, width, head, run, lands, treads, legs, rims: rimsOf(G, treads, last, back), box: rectOf(legs.flatMap((r): XZ[] => [[r.x0, r.z0], [r.x1, r.z1]])), stand, face: vec(go), top: c.top, path };
}

export function fitTight(plan: Plan, exit: Exit, drop: number, width: number, o: Around = {}): Well | null {
  const cut = cutOf(exit), r = plan.rooms[exit.door.a];
  if (!cut || !r || dirOf(exit.door.n) < 0 || Math.abs(drop) > 1.6) return null;
  const h = Math.abs(drop), head = drop < 0 ? Math.min(cut.y1 - drop, r.h - 0.06, Math.max(r.h - 0.44, h + 2.05)) : cut.y1 - drop;
  if (drop < 0 && head + drop < HEADROOM) return null;
  const G = new Ground(plan, exit, drop, width, o);
  for (const c of candidates(G).sort((a, b) => a.cost - b.cost).slice(0, 6)) {
    if (h > GUARDED && o.joins && !o.joins(c.legs.map((l) => l.r), c.top)) continue;
    return shape(G, cut, c, drop, head);
  }
  return null;
}

export function clearAcross(plan: Plan, w: Well) {
  const gone = new Set(plan.items.filter((it) => it.room !== w.room && !hangs(it) && !onWall(it) && w.legs.some((l) => overlaps(inset(l, -0.15), itemRect(it)))));
  if (!gone.size) return;
  plan.items = plan.items.filter((it) => !gone.has(it));
  const freed = [...gone].filter((it) => it.solid).map((it) => inset(itemRect(it), -0.3 - plan.grid.cell));
  for (const r of freed) plan.grid.forRect(r, (k) => { if (plan.block[k] === 2) plan.block[k] = 0; });
  for (const it of plan.items) if (it.solid && freed.some((r) => overlaps(r, inset(itemRect(it), -0.3)))) plan.grid.forRect(inset(itemRect(it), -0.3), (k) => { if (!plan.block[k] && plan.cellRoom[k] >= 0 && !plan.lanes.has(k)) plan.block[k] = 2; });
  const now = plan.flood(plan.starts());
  for (let k = 0; k < now.length; k++) if (plan.reach[k] && plan.free(k)) now[k] = 1;
  plan.reach = now;
}
