import type { Interior, XZ } from '../../../core/data.ts';
import type { Ctx } from '../../../core/types.ts';
import type { FloorLeg } from '../../indoorlife/api.ts';
import type { Built } from '../indoor/hero.ts';
import { exitLevel, goalsFor } from '../indoor/goals.ts';
import { estateSource, usableEstate } from '../indoor/home.ts';
import { gridOver, isPoly, type FloorPlan, type Grid, type Indoor, type PlanWay } from '../indoor/plan.ts';
import { collision, num, obj, str } from '../indoor/solid.ts';
import type { Geometry } from '../indoor/trace.ts';
import type { Spot } from '../places.ts';
import { cumulative, dist, projectOnPath } from '../util.ts';

const SLICE = 1;
const CELL = 0.15, MAX_CELLS = 160000;
const BODY = 0.22, SPILL = 0.3;

function advance(job: Generator<void, unknown>) {
  const stop = performance.now() + SLICE;
  do if (job.next().done) return true; while (performance.now() < stop);
  return false;
}

function* grow(m: Uint8Array, w: number, h: number, n: number) {
  const t = new Uint8Array(m.length);
  for (let j = 0; j < h; j++) {
    let last = -1e9;
    for (let i = 0; i < w; i++) { if (m[j * w + i]) last = i; if (i - last <= n) t[j * w + i] = 1; }
    last = 1e9;
    for (let i = w - 1; i >= 0; i--) { if (m[j * w + i]) last = i; if (last - i <= n) t[j * w + i] = 1; }
    if (j % 64 === 63) yield;
  }
  const down = new Int32Array(w).fill(-1e9), up = new Int32Array(w).fill(1e9);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { if (t[j * w + i]) down[i] = j; m[j * w + i] = j - down[i] <= n ? 1 : 0; }
  yield;
  for (let j = h - 1; j >= 0; j--) for (let i = 0; i < w; i++) { if (t[j * w + i]) up[i] = j; if (up[i] - j <= n) m[j * w + i] = 1; }
}

export function* pave(p: FloorPlan, G: Geometry, yaw: number): Generator<void, void> {
  if (!p.rooms.length) return;
  const g = gridOver([...p.rooms.flatMap((r) => r.poly[0]), ...p.ways.map((w) => w.land)], yaw, 1, CELL, MAX_CELLS);
  const { w, h, cell, free } = g, N = w * h;
  for (const r of p.rooms) { g.fill(r.poly, (k) => { free[k] = 1; }); yield; }
  yield* grow(free, w, h, Math.round(SPILL / cell));
  yield;
  let n = 0;
  for (const b of G.boxes) {
    if (b.y + b.h / 2 < p.y + 0.35 || b.y - b.h / 2 > p.y + 1.6) continue;
    const u = g.u(b.x, b.z), v = g.v(b.x, b.z), a = b.yaw - g.yaw, c = Math.cos(a), s = Math.sin(a), hw = b.w / 2, hd = b.d / 2;
    const eu = Math.abs(c) * hw + Math.abs(s) * hd + BODY, ev = Math.abs(s) * hw + Math.abs(c) * hd + BODY;
    const i0 = Math.max(0, Math.floor((u - eu) / cell)), i1 = Math.min(w - 1, Math.floor((u + eu) / cell));
    const j0 = Math.max(0, Math.floor((v - ev) / cell)), j1 = Math.min(h - 1, Math.floor((v + ev) / cell));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const k = j * w + i;
      if (!free[k]) continue;
      const du = (i + 0.5) * cell - u, dv = (j + 0.5) * cell - v;
      const x = Math.max(0, Math.abs(du * c - dv * s) - hw), z = Math.max(0, Math.abs(du * s + dv * c) - hd);
      if (x * x + z * z < BODY * BODY) free[k] = 0;
    }
    if (++n % 40 === 0) yield;
  }
  for (const f of p.flights) g.fill(f.poly, (k) => { free[k] = 0; });
  yield;


  const kept = new Uint8Array(N), todo = new Int32Array(N);
  let top = 0, seen = 0, id = 0;
  const visit = (k: number) => { if (free[k] && !kept[k]) { kept[k] = id; todo[top++] = k; } };
  for (const way of p.ways) {
    const s = g.nearest(way.land[0], way.land[1], 1.5);
    if (s < 0 || kept[s] || id === 255) continue;
    id++; visit(s);
    while (top) {
      const k = todo[--top], i = k % w;
      if (i > 0) visit(k - 1);
      if (i < w - 1) visit(k + 1);
      if (k >= w) visit(k - w);
      if (k + w < N) visit(k + w);
      if (++seen % 8000 === 0) yield;
    }
  }
  if (id) { g.free = kept; p.grid = g; }
}

export function* walk(g: Grid, from: XZ, to: XZ): Generator<void, XZ[]> {
  const a = g.nearest(from[0], from[1], 5), b = g.nearest(to[0], to[1], 6);
  if (a < 0 || b < 0 || g.free[a] !== g.free[b]) return [];
  const { w, h, free } = g, N = w * h;
  const cost = new Float32Array(N).fill(Infinity), prev = new Int32Array(N).fill(-1), done = new Uint8Array(N);
  const bi = b % w, bj = (b - bi) / w;
  const K: number[] = [a], F: number[] = [0];
  const push = (k: number, f: number) => {
    let i = K.length;
    K.push(k); F.push(f);
    while (i > 0) { const q = (i - 1) >> 1; if (F[q] <= f) break; K[i] = K[q]; F[i] = F[q]; i = q; }
    K[i] = k; F[i] = f;
  };
  const pop = () => {
    const top = K[0], k = K.pop()!, f = F.pop()!, n = K.length;
    if (n) {
      let i = 0;
      for (;;) {
        let c = 2 * i + 1;
        if (c >= n) break;
        if (c + 1 < n && F[c + 1] < F[c]) c++;
        if (F[c] >= f) break;
        K[i] = K[c]; F[i] = F[c]; i = c;
      }
      K[i] = k; F[i] = f;
    }
    return top;
  };
  cost[a] = 0;
  let seen = 0;
  while (K.length) {
    const k = pop();
    if (k === b) break;
    if (done[k]) continue;
    done[k] = 1;
    if (++seen % 1500 === 0) yield;
    const i = k % w, j = (k - i) / w;
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
      if (!di && !dj) continue;
      const x = i + di, y = j + dj;
      if (x < 0 || y < 0 || x >= w || y >= h) continue;
      const m = y * w + x;
      if (!free[m] || done[m] || (di && dj && (!free[j * w + x] || !free[y * w + i]))) continue;
      const tight = !free[m - 1] || !free[m + 1] || !free[m - w] || !free[m + w];
      const c = cost[k] + (di && dj ? 1.414 : 1) + (tight ? 2 : 0);
      if (c < cost[m]) {
        cost[m] = c; prev[m] = k;
        const ex = Math.abs(x - bi), ey = Math.abs(y - bj);
        push(m, c + (Math.max(ex, ey) + 0.414 * Math.min(ex, ey)) * 1.1);
      }
    }
  }
  if (a !== b && prev[b] < 0) return [];
  const cells: number[] = [];
  for (let k = b; k >= 0; k = prev[k]) cells.push(k);
  cells.reverse();
  const out: XZ[] = [g.center(a)], end = cells.length - 1;
  for (let i = 0; i < end;) {
    let j = i + 1, step = 2;
    while (j < end && g.clear(cells[i], cells[Math.min(end, i + step)])) { j = Math.min(end, i + step); step *= 2; }
    let hi = Math.min(end, i + step);
    while (hi - j > 1) { const mid = (j + hi) >> 1; if (g.clear(cells[i], cells[mid])) j = mid; else hi = mid; }
    out.push(g.center(cells[j]));
    i = j;
  }
  return out.length > 1 ? out : [from, out[0]];
}

interface Held { plan: FloorPlan; to: XZ; level: number | null; way?: PlanWay; up: boolean; at: XZ; from: XZ; path: XZ[]; cum: number[]; t: number; job: Generator<void, XZ[]> | null }
interface House { L: Interior; B: Built; yaw: number; G?: Geometry; plans: Map<number, { p: FloorPlan; job: Generator<void, void> | null }> }

export class HomeLegs {
  private ctx: Ctx;
  private marks: () => readonly Spot[];
  private read: (id: string) => Geometry;
  private house?: House;
  private other?: Interior;
  private held = new Map<string, Held>();

  constructor(ctx: Ctx, marks: () => readonly Spot[] = () => [], read: (id: string) => Geometry = (id) => collision(ctx.physics, (t) => t.kind === 'home' && t.id === id)) {
    this.ctx = ctx; this.marks = marks; this.read = read;
  }

  private find(): House | undefined {
    const I = this.ctx.services.interiors, st = I?.inside, L = st?.interior;
    if (!st || !L || I.floor?.survey || I.floor?.rooms?.length) return undefined;
    if (this.house?.L === L) return this.house;
    if (this.other === L) return undefined;
    const e = (this.ctx.assets?.find?.('homes') ?? []).find((q) => {
      if (!usableEstate(q.extra)) return false;
      const x = obj(q.extra), id = str(x.buildingId);
      return id ? id === st.building.id : str(x.interiorId) === L.id;
    });
    if (!e) { this.other = L; return undefined; }

    const B = estateSource({ meta: { ...obj(e.extra), windows: [] }, layout: L, geometry: () => ({ v: [], i: [], boxes: [] }), spots: () => [], atHome: true, name: String });
    this.held.clear();
    return (this.house = { L, B, yaw: num(obj(obj(e.extra).placement).yaw, 0), plans: new Map() });
  }

  get active() { return !!this.find(); }

  legTo(slot: 'nav' | 'goal', to: XZ): FloorLeg | null {
    const H = this.find(), S = this.ctx.services, st = S.interiors.inside!, P = S.player.position, me: XZ = [P.x, P.z];
    if (!H) return null;
    let f = H.plans.get(st.level);
    if (!f) {
      if (!H.G?.boxes.length) H.G = this.read(st.building.id);
      const p = H.G.boxes.length ? H.B.plan(st.level) : null;
      if (!p) return null;
      H.plans.set(st.level, (f = { p, job: pave(p, H.G, H.yaw) }));
      return { at: to, level: null, path: [], pending: true, reading: true };
    }
    if (f.job) {
      if (!advance(f.job)) return { at: to, level: null, path: [], pending: true, reading: true };
      f.job = null;
    }
    const p = f.p, now = this.ctx.time;
    let h = this.held.get(slot);
    const same = !!h && h.plan === p && dist(h.to, to) < 1;
    if (!same || (!h!.job && now > h!.t && dist(h!.from, me) > 2 && (!h!.path.length || projectOnPath(h!.path, me, h!.cum).off > 2))) {
      const I: Indoor = { kind: 'home', buildingId: st.building.id, title: '', level: st.level, me, storeys: H.B.storeys, sited: true, underground: false, joined: [], ms: 0,
        footprint: isPoly(st.building.polygon) ? st.building.polygon : undefined, plan: (l) => H.plans.get(l)?.p ?? null };
      const g = goalsFor(this.ctx, I, { goal: slot === 'goal' ? to : null, goalColor: '', nav: slot === 'nav' ? to : null, navColor: '', navName: '', live: this.marks().filter((s) => s.home), markers: [] })[0];
      const way = same && h!.level === g.level ? h!.way : wayOn(I, p, g.at, g.level);
      if (g.level !== st.level && !way) return null;
      const at = way ? way.at : g.at;
      const path = same && way === h!.way ? h!.path : [];
      const up = (g.level ?? exitLevel(I) ?? st.level) > st.level;
      h = { plan: p, to: same ? h!.to : to, level: g.level, way, up, at, from: me, path, cum: cumulative(path), t: now + 1.5, job: p.grid ? walk(p.grid, me, way ? way.land : at) : null };
      this.held.set(slot, h);
    }
    h = h!;
    if (h.job) {
      const stop = performance.now() + SLICE;
      do {
        const q = h.job.next();
        if (q.done) { h.path = q.value; h.cum = cumulative(h.path); h.job = null; break; }
      } while (performance.now() < stop);
    }
    const w = h.way;
    return { at: h.at, level: h.level, path: h.path, ...(h.job && { pending: true }),
      ...(w && { way: w.kind === 'exit' ? { kind: 'exit' as const } : { kind: w.kind === 'elevator' ? 'elevator' as const : 'stairs' as const, up: h.up } }) };
  }
}

function wayOn(I: Indoor, p: FloorPlan, to: XZ, level: number | null): PlanWay | undefined {
  if (level === I.level) return undefined;
  const g = p.grid, part = (q: XZ) => (g ? g.free[g.nearest(q[0], q[1], 5)] ?? 0 : 0), mine = part(I.me);
  const best = (ok: (w: PlanWay) => boolean, cost: (w: PlanWay) => number) => {
    let pick: PlanWay | undefined, bc = Infinity;
    for (const w of p.ways) if (ok(w)) { const c = cost(w) + (mine && part(w.land) !== mine ? 10000 : 0); if (c < bc) { bc = c; pick = w; } }
    return pick;
  };
  const out = level === null ? best((w) => w.kind === 'exit', (w) => dist(I.me, w.land) * 1.5 + dist(w.street ?? w.at, to) - (w.main ? 10 : 0)) : undefined;
  if (out) return out;
  const l = level ?? exitLevel(I);
  if (l === undefined || l === I.level) return undefined;
  return best((w) => !!(l > I.level ? w.up : w.down), (w) => dist(I.me, w.land) + dist(w.land, to) * 0.7 - (w.kind === 'elevator' && Math.abs(l - I.level) > 1 && w.to?.includes(l) ? 25 : 0) - (w.to?.includes(l) ? 8 : 0));
}
