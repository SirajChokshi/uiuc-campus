
import type { XZ } from '../../../core/data.ts';
import { cutOf, hangs, RISER, TREAD } from '../climb/sidegrade-fit.ts';
import { GUARDED, type Rim, type Tread, type Well } from '../climb/sidegrade-well.ts';
import { itemRect, stairRect, type Item, type Stair } from '../furnish.ts';
import { clamp, inRect, inset, overlaps, rArea, rCenter, rectOf, segDist, type Rect } from '../geom.ts';
import { isVehicle } from '../indoor-cars.ts';
import type { Cut, Exit, Plan, Wall } from '../plan.ts';

const DX = [1, 0, -1, 0], DZ = [0, 1, 0, -1];
const vec = (d: number): XZ => [DX[d], DZ[d]];
const sgn = (d: number) => (d < 2 ? 1 : -1);
const lo = (r: Rect, ax: number) => (ax ? r.z0 : r.x0), hi = (r: Rect, ax: number) => (ax ? r.z1 : r.x1);
const mk = (ax: number, a0: number, a1: number, c0: number, c1: number): Rect => {
  const [p, q] = a0 < a1 ? [a0, a1] : [a1, a0], [m, n] = c0 < c1 ? [c0, c1] : [c1, c0];
  return ax ? { x0: m, x1: n, z0: p, z1: q } : { x0: p, x1: q, z0: c0, z1: c1 };
};
const pt = (ax: number, a: number, c: number): XZ => (ax ? [c, a] : [a, c]);
const front = (r: Rect, d: number) => (d < 2 ? hi(r, d & 1) : lo(r, d & 1));
const beyond = (r: Rect, d: number, from: number, to: number, c0 = lo(r, 1 - (d & 1)), c1 = hi(r, 1 - (d & 1))) => mk(d & 1, front(r, d) + sgn(d) * from, front(r, d) + sgn(d) * to, c0, c1);
const length = (r: Rect, d: number) => hi(r, d & 1) - lo(r, d & 1);
const touch = (a: Rect, b: Rect, pad = 0) => overlaps(a, inset(b, -pad));

const FIXED = /pillar|column|pool|ice_surface|dasher|track_surface|stage|court|bleacher|altar|organ|escalator|fountain/;
const UNFIT = new Set(['reserved', 'stairs', 'elevator', 'pool', 'stage', 'restroom', 'bathroom']);
const AROUND = 12;
const SLACK = 0.06;

const axisOf = (n: XZ) => (Math.abs(n[0]) >= Math.abs(n[1]) ? (n[0] > 0 ? 0 : 2) : n[1] > 0 ? 1 : 3);

interface Leg { r: Rect; d: number; n: number }
interface Seg { a: XZ; b: XZ; w: Wall; box: Rect }
interface Cand { legs: Leg[]; top: XZ; cost: number; run: number }

export interface Around { stairs?: Stair[]; avoid?: XZ[]; others?: readonly Well[];   used?: ReadonlySet<Exit> }

function crosses(a: XZ, b: XZ, r: Rect) {
  let t0 = 0, t1 = 1;
  for (let ax = 0; ax < 2; ax++) {
    const d = b[ax] - a[ax], p = lo(r, ax) - a[ax], q = hi(r, ax) - a[ax];
    if (Math.abs(d) < 1e-9) { if (p > 0 || q < 0) return false; continue; }
    const u = Math.min(p / d, q / d), v = Math.max(p / d, q / d);
    t0 = Math.max(t0, u); t1 = Math.min(t1, v);
    if (t0 > t1) return false;
  }
  return true;
}

class Space {
  plan: Plan; exit: Exit; d: number; high: number;
  rooms = new Set<number>();
  segs: Seg[] = [];
  keep: Rect[] = [];
  soft: Rect[] = [];
  things: { r: Rect; cost: number }[] = [];
  others: Rect[] = [];
  slanted: boolean;

  constructor(plan: Plan, exit: Exit, drop: number, o: Around) {
    this.plan = plan; this.exit = exit; this.d = axisOf(exit.door.n); this.high = Math.abs(drop);
    this.slanted = Math.max(Math.abs(exit.door.n[0]), Math.abs(exit.door.n[1])) < 0.999;
    const [ox, oz] = exit.door.at, near = (p: XZ, m = AROUND) => Math.abs(p[0] - ox) < m && Math.abs(p[1] - oz) < m;
    const area: Rect = { x0: ox - AROUND, z0: oz - AROUND, x1: ox + AROUND, z1: oz + AROUND };
    this.rooms.add(exit.door.a);
    for (let grew = true; grew;) {
      grew = false;
      for (const q of plan.doors) {
        if (q.kind !== 'open' || q.b < 0 || q.gap > 0.05 || !near(q.at, AROUND + q.w / 2)) continue;
        const to = this.rooms.has(q.a) ? q.b : this.rooms.has(q.b) ? q.a : -1, r = plan.rooms[to];
        if (!r || this.rooms.has(to) || UNFIT.has(r.kind) || r.faces || !r.reached) continue;
        this.rooms.add(to); grew = true;
      }
    }
    for (const w of plan.walls) {
      if (!overlaps(inset(rectOf([w.a, w.b]), -0.1), area)) continue;
      const at = (t: number): XZ => [w.a[0] + w.dx * t, w.a[1] + w.dz * t];
      const whole = (w.left < 0) !== (w.right < 0) || !(this.rooms.has(w.left) && this.rooms.has(w.right));
      for (const [t0, t1] of whole ? [[0, w.len]] : plan.solids(w)) { const a = at(t0), b = at(t1); this.segs.push({ a, b, w, box: inset(rectOf([a, b]), -0.01) }); }
    }
    const guarded = this.high > GUARDED;
    const around = (p: XZ, m: number, into = this.keep) => { if (near(p)) into.push({ x0: p[0] - m, z0: p[1] - m, x1: p[0] + m, z1: p[1] + m }); };
    for (const q of plan.doors) {
      if (q === exit.door || !near(q.at)) continue;
      const room = this.rooms.has(q.a) ? q.a : this.rooms.has(q.b) ? q.b : -1;
      if (room < 0 || (q.kind === 'open' && this.rooms.has(q.a) && this.rooms.has(q.b))) continue;
      if (q.kind === 'exit' && o.used && !o.used.has(plan.exits.find((e) => e.door === q)!)) continue;
      const n: XZ = q.a === room ? q.n : [-q.n[0], -q.n[1]], half = q.w / 2, deep = (q.gap || 0) + (guarded ? 0.7 : 0.3);
      (guarded ? this.keep : this.soft).push(rectOf([[q.at[0] - n[1] * half, q.at[1] + n[0] * half], [q.at[0] + n[1] * half + n[0] * deep, q.at[1] - n[0] * half + n[1] * deep]]));
    }
    const stairs = o.stairs ?? [];
    for (const s of stairs) { this.keep.push(stairRect(s, 0.2)); around(s.at, 0.5, guarded ? this.keep : this.soft); }
    for (const l of plan.links) { around(l.spot, 0.5, guarded ? this.keep : this.soft); if (!stairs.some((s) => s.link.room === l.room)) around(l.at, 0.8); }
    for (const p of o.avoid ?? []) around(p, 0.4, guarded ? this.keep : this.soft);
    for (const w of o.others ?? []) { this.others.push(...w.legs); around(w.top, 0.5); }
    for (const it of plan.items) {
      if (!near([it.x, it.z], AROUND + 4) || hangs(it) || (it.y > 0.5 && Math.min(it.w, it.d) < 0.25)) continue;
      const r = itemRect(it), a = it.w * it.d;
      if (FIXED.test(`${it.kind} ${it.src ?? ''}`) || (a > 9 && !isVehicle(it) && it.solid)) { this.keep.push(inset(r, -0.1)); continue; }
      this.things.push({ r, cost: it.h < 0.05 ? 0 : it.solid ? 0.5 + a * 0.6 : 0.1 });
    }
  }

  behind(x: number, z: number) { const d = this.exit.door; return (x - d.at[0]) * d.n[0] + (z - d.at[1]) * d.n[1] < 0.02; }
  inside(x: number, z: number) { return this.rooms.has(this.plan.roomAt(x, z)); }

  open(r: Rect, landing = false) {
    const q = inset(r, 0.03), wall = landing && this.slanted ? this.exit.door.wall : null;
    for (const s of this.segs) if (s.w !== wall && overlaps(s.box, q) && crosses(s.a, s.b, q)) return false;
    const nx = Math.max(1, Math.ceil((q.x1 - q.x0) / 0.5)), nz = Math.max(1, Math.ceil((q.z1 - q.z0) / 0.5));
    for (let i = 0; i <= nx; i++) for (let j = 0; j <= nz; j++) {
      const x = q.x0 + ((q.x1 - q.x0) * i) / nx, z = q.z0 + ((q.z1 - q.z0) * j) / nz;
      if (wall && this.behind(x, z)) continue;
      if (!this.inside(x, z)) return false;
    }
    return true;
  }
  holds(r: Rect, landing = false) {
    const q = inset(r, 0.02);
    return !this.keep.some((k) => overlaps(k, q)) && !this.others.some((k) => touch(k, q, this.high > GUARDED ? 0.6 : 0.2)) && this.open(r, landing);
  }
  clutter(r: Rect) {
    let c = 0;
    for (const t of this.things) if (touch(t.r, r, 0.2)) c += t.cost;
    for (const k of this.soft) if (overlaps(k, r)) c += 1.5;
    return c;
  }
  reach(d: number, at: number, c0: number, c1: number, most: number, free = false) {
    const ok = (t: number) => { const r = mk(d & 1, at, at + sgn(d) * t, c0, c1); return free ? this.holds(r) : this.open(r); };
    if (!ok(0.1)) return 0;
    let a = 0.1, b = most;
    if (ok(b)) a = b;
    else for (let i = 0; i < 9; i++) { const m = (a + b) / 2; if (ok(m)) a = m; else b = m; }
    const end = at + sgn(d) * a, ax = d & 1;
    for (const s of this.segs) if (Math.abs(s.a[ax] - s.b[ax]) < 0.01 && Math.abs(s.a[ax] - end) < 0.06 && Math.min(s.a[1 - ax], s.b[1 - ax]) < c1 && Math.max(s.a[1 - ax], s.b[1 - ax]) > c0) return Math.max(0, (s.a[ax] - at) * sgn(d));
    return a;
  }
  walled(x: number, z: number) {
    if (!this.inside(x, z)) return true;
    return this.segs.some((s) => inRect(s.box, x, z, 0.2) && segDist(x, z, s.a, s.b).d < 0.12);
  }
}

function joins(plan: Plan, legs: Rect[], top: XZ, o: Around, exit: Exit) {
  const g = plan.grid, cells: number[] = [];
  for (const l of [...(o.others ?? []).filter((w) => Math.abs(w.drop) > GUARDED).flatMap((w) => w.legs), ...legs]) {
    const r = inset(l, -0.25);
    g.forRect(r, (k) => { if (inRect(r, g.cx(k), g.cz(k))) cells.push(k); });
  }
  const was = cells.map((k) => plan.block[k]);
  for (const k of cells) plan.block[k] = 1;
  try {
    const start = plan.nearest(top[0], top[1], 1.0, (k) => plan.free(k) && !!plan.reach[k]);
    if (start < 0) return false;
    const mine = plan.flood([start]), cell = g.cell * g.cell;
    const rest = plan.starts().filter((k) => plan.free(k));
    const before = new Int32Array(plan.rooms.length), after = new Int32Array(plan.rooms.length);
    let lost = 0, got = 0;
    const all = rest.some((k) => mine[k]) ? mine : plan.flood([...rest, start]);
    for (let k = 0; k < g.n; k++) {
      if (!plan.reach[k] || plan.block[k]) continue;
      before[plan.cellRoom[k]]++;
      if (all[k]) after[plan.cellRoom[k]]++; else lost++;
      if (mine[k]) got++;
    }
    if (got * cell < 6 || lost * cell > 8) return false;
    for (let i = 0; i < before.length; i++) if (before[i] && after[i] < before[i] * 0.7) return false;
    const held = (p: XZ) => { const k = plan.nearest(p[0], p[1], 1.2, (q) => !!plan.reach[q]); return k < 0 || !!all[k]; };
    if (!plan.links.every((l) => held(l.spot))) return false;
    for (const e of plan.exits) {
      if (e === exit || (o.used && !o.used.has(e)) || o.others?.some((w) => w.exit === e)) continue;
      if (!held([e.door.at[0] + e.door.n[0] * 0.8, e.door.at[1] + e.door.n[1] * 0.8])) return false;
    }
    return true;
  } finally { for (let i = cells.length - 1; i >= 0; i--) plan.block[cells[i]] = was[i]; }
}

function candidates(S: Space, n: number, run: number, wide: number, want: number, turn: boolean): Cand[] {
  const door = S.exit.door, d = S.d, ax = d & 1, cx = 1 - ax, at = door.at[ax], mid = door.at[cx], s = sgn(d);
  const less = ax ? 2 : 3, more = ax ? 0 : 1, len = Math.max(0, n - 1) * run, guarded = S.high > GUARDED;
  const skew = S.slanted ? (Math.abs(door.n[cx]) / Math.abs(door.n[ax])) * (want / 2 + 0.1) : 0;
  const out: Cand[] = [];
  const U = (u: number) => at + s * u;

  const head = (last: Leg, need: number): XZ | null => {
    const e = last.d, c0 = lo(last.r, 1 - (e & 1)), c1 = hi(last.r, 1 - (e & 1)), m = (c0 + c1) / 2, f = front(last.r, e);
    const strip = beyond(last.r, e, 0, need, m - 0.35, m + 0.35), mouth = beyond(last.r, e, -0.1, need, c0 + 0.15, c1 - 0.15);
    if (S.others.some((o) => touch(o, strip, 0.2)) || S.segs.some((q) => overlaps(q.box, mouth) && crosses(q.a, q.b, mouth))) return null;
    if (!S.open(strip)) {
      const p = pt(e & 1, f + sgn(e) * need, m);
      if (S.plan.roomAt(p[0], p[1]) < 0) return null;
      if (S.plan.nearest(p[0], p[1], 0.6) < 0) return null;
    }
    return pt(e & 1, f + sgn(e) * 0.6, m);
  };
  const add = (legs: Leg[], cost: number, need: number) => {
    const last = legs[legs.length - 1], top = head(last, need);
    if (!top) return;
    for (const l of legs) cost += rArea(l.r) * 0.2 + S.clutter(l.r);
    out.push({ legs, top, cost, run });
  };
  const widen = (u0: number, u1: number, c0: number, c1: number, most: number): [number, number] => {
    if (S.slanted) return [c0, c1];
    const a = Math.min(U(u0), U(u1)), b = Math.max(U(u0), U(u1));
    const L = S.reach(less, c0, a, b, most + 0.1), R = S.reach(more, c1, a, b, most + 0.1);
    return [L < most && S.reach(less, c0, a, b, most + 0.1, true) >= L - 0.03 ? c0 - L : c0, R < most && S.reach(more, c1, a, b, most + 0.1, true) >= R - 0.03 ? c1 + R : c1];
  };

  const widths = [...new Set([want + 0.2, want, wide].map((w) => +w.toFixed(3)))];
  const spans: [number, number, number][] = [];
  for (const w of widths) for (const off of [0, 0.15, -0.15, 0.3, -0.3, 0.5, -0.5]) {
    if (Math.abs(off) > w / 2 - 0.4) continue;
    spans.push([mid + off - w / 2, mid + off + w / 2, Math.abs(off) * 3 + (want + 0.2 - w) * 2]);
  }
  const back = S.slanted ? -skew - 0.1 : 0;

  const lands = S.high >= 1 ? [1.2, 0.9, 0.6] : [0.8, 0.6, 0.45, 1.2];
  if (!turn) lands.forEach((land, i) => {
    for (const [c0, c1, c] of spans) {
      const deep = land + skew;
      if (!S.holds(mk(ax, U(back), U(deep), c0, c1), true) || (len && !S.holds(mk(ax, U(deep), U(deep + len), c0, c1)))) continue;
      const [w0, w1] = widen(0.05, deep + len, c0, c1, guarded ? 0.9 : 0.5);
      for (const [p0, p1, k] of w0 !== c0 || w1 !== c1 ? [[w0, w1, 0], [c0, c1, 1.5]] : [[c0, c1, 0]]) {
        const pad = mk(ax, U(back), U(deep), p0, p1);
        add([{ r: pad, d, n: 0 }, { r: beyond(pad, d, 0, len), d, n }], c + k + i * 0.4, guarded ? 1.0 : 0.8);
      }
      if (!c) break;
    }
  });
  if (!turn) return out;

  const half = Math.max(0.6, Math.min(want, door.w) / 2);
  const probe = S.slanted ? skew + 0.1 : 0.1;
  const L = S.reach(less, mid, Math.min(U(probe), U(probe + 0.5)), Math.max(U(probe), U(probe + 0.5)), half + 1);
  const R = S.reach(more, mid, Math.min(U(probe), U(probe + 0.5)), Math.max(U(probe), U(probe + 0.5)), half + 1);
  const c0 = mid - Math.min(half, L < half + 0.9 ? L : half), c1 = mid + Math.min(half, R < half + 0.9 ? R : half);
  if (c1 - c0 < 0.8) return out;
  const room = S.reach(d, U(probe), c0, c1, 7, true) + probe;
  const lanes = [...new Set([Math.max(want, 1.2), want, wide].map((w) => +w.toFixed(3)))];
  for (const w of lanes) {
    const depths = new Set<number>([room, ...[Math.max(w, 1.2) + skew, Math.max(w, 1.5) + skew].filter((t) => !guarded || room - t > 1.0 || t > room - 0.05)]);
    for (let t = Math.max(w, 1.1) + skew + 0.4; t < room; t += 0.4) if (room - t > 1.0 || !guarded) depths.add(t);
    for (const deep of depths) {
      if (deep > room + 1e-6 || deep < Math.max(w, 1.0) + skew - 1e-6 || deep > 7) continue;
      const pad = mk(ax, U(back), U(deep), c0, c1);
      if (!S.holds(pad, true)) continue;
      for (const e of [less, more]) {
        const fills = deep - skew - w < 1.0 && !S.slanted;
        for (const [u0, k] of fills ? [[0, 0], [deep - w, guarded ? 3 : 1]] : [[deep - w, 0]]) {
          const flight: Leg = { r: beyond(pad, e, 0, len, U(u0), U(deep)), d: e, n };
          if (len && !S.holds(flight.r)) continue;
          add([{ r: pad, d, n: 0 }, flight], 3 + k + (deep - w) * 0.8 + (want - Math.min(want, w)) * 3 + (deep < 1.05 ? 2 : 0), guarded ? 0.9 : 0.7);
        }
      }
    }
  }
  return out;
}

function rimsOf(S: Space, treads: Tread[], last: Leg): Rim[] {
  const out: Rim[] = [], door = S.exit.door, dax = S.d & 1, head = front(last.r, last.d);
  treads.forEach((t, of) => {
    for (let s = 0; s < 4; s++) {
      const ax = s & 1, cx = 1 - ax, at = front(t.r, s);
      let open: [number, number][] = [[lo(t.r, cx), hi(t.r, cx)]];
      for (const o of treads) {
        if (o === t || Math.abs(front(o.r, (s + 2) & 3) - at) > 1e-4) continue;
        const a = lo(o.r, cx), b = hi(o.r, cx);
        open = open.flatMap(([p, q]): [number, number][] => (b <= p || a >= q ? [[p, q]] : ([[p, Math.min(q, a)], [Math.max(p, b), q]] as [number, number][]).filter(([m, n]) => n - m > 1e-3)));
      }
      const isHead = s === last.d && Math.abs(at - head) < 1e-4 && of === treads.length - 1;
      for (const [p, q] of open) {
        let p0 = p, q0 = q;
        if (isHead && last.n === 1) { p0 = Math.max(p, lo(last.r, cx)); q0 = Math.min(q, hi(last.r, cx)); }
        const cuts = [p, q];
        if (isHead) for (const c of [p0, q0]) if (c > p + 0.01 && c < q - 0.01) cuts.push(c);
        const isDoor = !S.slanted && s === ((S.d + 2) & 3) && Math.abs(at - door.at[dax]) < 0.01;
        if (isDoor) for (const c of [door.at[cx] - door.w / 2, door.at[cx] + door.w / 2]) if (c > p + 0.01 && c < q - 0.01) cuts.push(c);
        else for (let c = p + 0.25; c < q - 0.1; c += 0.25) cuts.push(c);
        cuts.sort((m, n) => m - n);
        let prev: Rim | null = null;
        for (let i = 0; i + 1 < cuts.length; i++) {
          if (cuts[i + 1] - cuts[i] < 1e-3) continue;
          const m = (cuts[i] + cuts[i + 1]) / 2, P = (c: number, o = 0) => pt(ax, at + sgn(s) * o, c);
          const hd = isHead && m > p0 && m < q0, dr = isDoor && Math.abs(m - door.at[cx]) < door.w / 2;
          const [x, z] = P(m, 0.1), walled = !hd && (isDoor || S.walled(x, z) || (S.slanted && S.behind(x, z)));
          if (prev && prev.walled === walled && prev.head === hd && prev.door === dr) { prev.b = P(cuts[i + 1]); continue; }
          out.push((prev = { a: P(cuts[i]), b: P(cuts[i + 1]), out: vec(s), y: t.y, of, walled, head: hd, door: dr }));
        }
      }
    }
  });
  return out;
}

function shape(S: Space, cut: Cut, c: Cand, drop: number, head: number): Well {
  const n = c.legs.reduce((k, l) => k + l.n, 0), rise = Math.abs(drop) / n, by = drop / n, treads: Tread[] = [], path: XZ[] = [];
  let k = 0, width = Infinity;
  for (const l of c.legs) {
    const len = length(l.r, l.d), back = front(l.r, (l.d + 2) & 3), c0 = lo(l.r, 1 - (l.d & 1)), c1 = hi(l.r, 1 - (l.d & 1));
    if (!l.n) treads.push({ r: l.r, y: -drop + k * by, up: vec(l.d), flat: true });
    else {
      const m = l.n - 1, step = len / Math.max(1, m);
      width = Math.min(width, c1 - c0);
      for (let i = 0; i < m; i++) treads.push({ r: mk(l.d & 1, back + sgn(l.d) * i * step, back + sgn(l.d) * (i + 1) * step, c0, c1), y: -drop + ++k * by, up: vec(l.d), flat: false });
      k++;
    }
    if (rArea(l.r) > 1e-6) path.push(rCenter(l.r));
  }
  const last = c.legs[c.legs.length - 1];
  if (last.n === 1) treads[treads.length - 1].up = vec(last.d);
  path.push(c.top);
  const legs = c.legs.map((l) => l.r).filter((r) => rArea(r) > 1e-6), pad = legs[0], door = S.exit.door, d = S.d, ax = d & 1;
  const go = c.legs[1].d, lane = rCenter(c.legs[1].r), deep = (front(pad, d) - door.at[ax]) * sgn(d);
  const lands = deep >= 1.15 - 1e-6 && !S.slanted;
  const stand: XZ = lands ? pt(ax, door.at[ax] + sgn(d) * (go === d ? clamp(deep - 0.55, 0.75, 2.2) : Math.max(0.6, (lane[ax] - door.at[ax]) * sgn(d))), go === d ? clamp(door.at[1 - ax], lo(pad, 1 - ax) + 0.45, hi(pad, 1 - ax) - 0.45) : door.at[1 - ax]) : [c.top[0], c.top[1]];
  if (lands) path[0] = stand;
  const run = c.legs.length === 2 && go === d && !S.slanted ? deep + length(c.legs[1].r, d) : 0;
  return { exit: S.exit, cut, room: door.a, drop, rise, n, tread: c.run, width, head, run, lands, treads, legs, rims: rimsOf(S, treads, last), box: rectOf(legs.flatMap((r): XZ[] => [[r.x0, r.z0], [r.x1, r.z1]])), stand, face: vec(go), top: c.top, path };
}

export function fitSteps(plan: Plan, exit: Exit, drop: number, doorway: number, o: Around = {}): Well | string {
  const door = exit.door, cut = cutOf(exit), r = plan.rooms[door.a];
  if (!cut) return 'not on an outer wall';
  if (!r?.reached) return 'room not reached';
  const h = Math.abs(drop), head = drop < 0 ? Math.min(cut.y1 - drop, r.h - 0.06, Math.max(r.h - 0.44, h + 2.05)) : cut.y1 - drop;
  if (drop < 0 && head + drop < 1.9) return 'no headroom';
  const S = new Space(plan, exit, drop, o), want = Math.min(doorway, door.w), wide = Math.max(0.8, want - SLACK);
  let why = 'no room inside';
  const count = (most: number) => Math.max(1, Math.ceil(h / most - 1e-6)), easy = h > 0.6 ? [0.18, TREAD] : [0.17, 0.3];
  for (const [most, run] of h > 0.6 && count(easy[0]) === count(RISER) ? [easy] : [easy, [RISER, TREAD]]) {
    const n = count(most);
    for (const turn of [false, true]) {
      const list = candidates(S, n, run, wide, want, turn).sort((a, b) => a.cost - b.cost);
      let tries = 0;
      for (const c of list) {
        if (h <= GUARDED || joins(plan, c.legs.map((l) => l.r), c.top, o, exit)) return shape(S, cut, c, drop, head);
        why = 'would cut a room off';
        if (++tries > 10) break;
      }
    }
  }
  return why;
}

export function adopt(plan: Plan, wells: readonly Well[]) {
  const lent: [Item, number][] = [];
  for (const w of wells) for (const it of plan.items) {
    if (it.room === w.room || hangs(it) || !inRect(w.box, it.x, it.z, 6)) continue;
    const r = itemRect(it);
    if (w.legs.some((l) => touch(l, r, 0.3)) || (it.solid && inRect(r, w.top[0], w.top[1], 0.8))) { lent.push([it, it.room]); it.room = w.room; }
  }
  return () => { for (const [it, room] of lent) it.room = room; };
}
