
import type { Bounds, Building, Entrance, Polygon, Road, XZ } from '../../core/data.ts';
import { boundsOf, inPolygon, yawForward, type Geo } from '../../core/geo.ts';
import { GROUP, groups, type Physics, type RAPIER } from '../../core/physics.ts';
import type { Ctx } from '../../core/types.ts';
import { dist, Path } from './graph.ts';
import type { Sites } from './sites.ts';

const ROOM = 0.5, TIGHT = 0.38, CELL = 0.4;
const LOW = 0.5, HIGH = 1.4, CLIMB = 0.45;
const LOADED = 110;
const SPAN = 300, REACH = 7, BUDGET = 4500;
export const GUIDE_SPAN = 90;
export const FRAME_MS = 1.25;
const SLACK = 1.2;
const MASK = groups(GROUP.all, GROUP.static | GROUP.prop), FLOOR = groups(GROUP.all, GROUP.ground | GROUP.static), FLAGS = 4 | 8;
const FLAT = { x: 0, y: 0, z: 0, w: 1 };

const valid = (p?: Polygon) => (p?.[0]?.length ?? 0) >= 3;
const gapTo = (x: number, z: number, ax: number, az: number, bx: number, bz: number) => {
  const dx = bx - ax, dz = bz - az, l = dx * dx + dz * dz;
  const t = l ? Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / l)) : 0;
  return Math.hypot(x - ax - dx * t, z - az - dz * t);
};
const crosses = (a: XZ, b: XZ, cx: number, cz: number, dx: number, dz: number) => {
  const side = (px: number, pz: number, qx: number, qz: number, rx: number, rz: number) => (qx - px) * (rz - pz) - (qz - pz) * (rx - px);
  return side(a[0], a[1], b[0], b[1], cx, cz) * side(a[0], a[1], b[0], b[1], dx, dz) < 0 && side(cx, cz, dx, dz, a[0], a[1]) * side(cx, cz, dx, dz, b[0], b[1]) < 0;
};
const lerp = (a: XZ, b: XZ, t: number): XZ => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
const asPath = (pts: XZ[]) => new Path(pts.map((at) => ({ at, width: 2 })));
const ownPath = (pts: XZ[]) => asPath((lengthOf(pts) < 0.05 ? [pts[0], [pts[0][0] + 0.1, pts[0][1]]] as XZ[] : pts).map((q): XZ => [q[0], q[1]]));
const lengthOf = (pts: XZ[]) => { let l = 0; for (let i = 1; i < pts.length; i++) l += dist(pts[i - 1], pts[i]); return l; };
type Steps<T> = Generator<void, T, void>;
const drain = <T>(g: Steps<T>): T => { for (;;) { const r = g.next(); if (r.done) return r.value; } };

const isPassage = (r: Road) => (r.tags?.tunnel === 'building_passage' || r.tags?.covered === 'yes') && !r.bridge && r.tags.indoor !== 'yes' && !(Number(r.layer ?? 0) > 0) && r.points?.length > 1;
const isFixed = (r: Road) => !!r.bridge || !!r.tunnel || (r.layer ?? 0) !== 0;
const isStair = (r: Road) => r.kind === 'steps';

interface Lot { box: Bounds; masses: { poly: Polygon; box: Bounds }[]; walls: number[]; ways: { p: XZ[]; w: number }[]; stoops: Stoop[]; guess: boolean }
interface Stoop { x: number; z: number; fx: number; fz: number; half: number; deep: number }
const inBox = (b: Bounds, x: number, z: number, m = 0) => x >= b.minX - m && x <= b.maxX + m && z >= b.minZ - m && z <= b.maxZ + m;

function stoopOf(e: Entrance): [number, number] | null {
  const t = e.treatment ?? '', w = Math.min(8, Math.max(0.9, e.width || 1.4)) / 2;
  if (e.door === 'overhead' || /garage|loading/.test(e.kind ?? '')) return null;
  const run = Math.min(16, Math.max(0, e.steps ?? (/^(porch|portico)$/.test(t) ? 3 : t === 'stoop' ? 2 : 0))) * 0.32;
  if (t === 'porch') return [Math.max(3, w + 1.2), 2.4];
  if (t === 'portico') return [Math.max(2.5, w + 1.5), 2.4 + run];
  if (t === 'vestibule') return [w + 0.4, 1.4 + run];
  return run > 0.5 ? [w + 0.4, 1 + run] : null;
}
const inStoop = (s: Stoop, x: number, z: number, m: number) => {
  const f = (x - s.x) * s.fx + (z - s.z) * s.fz;
  return f > -0.5 && f < s.deep + m && Math.abs((z - s.z) * s.fx - (x - s.x) * s.fz) < s.half + m;
};

export class Footpaths {
  private sites: Sites;
  private geo: Geo;
  private world: Worldly;
  private ph?: Physics;
  private lots = new Map<Building, Lot | null>();
  private shapes = new Map<number, RAPIER.Shape>();
  private ray?: RAPIER.Ray;
  private o = { x: 0, y: 0, z: 0 };
  private v = { x: 0, y: 0, z: 0 };
  private recent: { a: XZ; b: XZ; key: number; pts: XZ[]; at: number }[] = [];
  private jobs: Job[] = [];
  private until = Infinity;
  private frame = NaN;
  private spent = 0;
  private excused = 0;
  readonly cost = { last: 0, most: 0, total: 0, routes: 0 };

  constructor(sites: Sites, world: Worldly = {}) {
    this.sites = sites; this.geo = sites.geo; this.world = world;
    this.ph = world.physics?.world && world.physics.R ? world.physics : undefined;
  }

  private lot(b: Building): Lot | null {
    let l = this.lots.get(b);
    if (l === undefined) { if (this.lots.size > 600) this.lots.clear(); this.lots.set(b, (l = this.makeLot(b))); }
    return l;
  }
  private makeLot(b: Building): Lot | null {
    if (!valid(b.polygon) || /canopy|^roof$|carport|shelter|gazebo|skybridge|underground/i.test(b.kind ?? '') || (b as { underground?: unknown }).underground) return null;
    const box = boundsOf(b.polygon[0]);
    const parts = (b.parts ?? []).filter((p) => valid(p?.polygon) && p.height > Math.max(0, p.minHeight || 0) + 0.3);
    let polys: Polygon[] = [b.polygon];
    if (parts.length) {
      const low = parts.filter((p) => String(p.kind ?? '').toLowerCase() !== 'porch');
      let all = 0, cov = 0;
      const boxes = parts.map((p) => boundsOf(p.polygon[0]));
      for (let i = 0; i < 10; i++) for (let j = 0; j < 10; j++) {
        const x = box.minX + ((i + 0.5) / 10) * (box.maxX - box.minX), z = box.minZ + ((j + 0.5) / 10) * (box.maxZ - box.minZ);
        if (!inPolygon(b.polygon, x, z)) continue;
        all++;
        if (parts.some((p, k) => inBox(boxes[k], x, z) && inPolygon(p.polygon, x, z))) cov++;
      }
      polys = low.filter((p) => (p.minHeight || 0) < 2.2).map((p) => p.polygon);
      if (cov / (all || 1) < 0.5 || !low.length) polys.push(b.polygon);
    }
    const walls: number[] = [];
    for (const p of polys) for (const r of p) for (let i = 0; i < r.length; i++) { const a = r[i], c = r[(i + 1) % r.length]; walls.push(a[0], a[1], c[0], c[1]); }
    const ways = this.geo.roadsNear((box.minX + box.maxX) / 2, (box.minZ + box.maxZ) / 2, Math.hypot(box.maxX - box.minX, box.maxZ - box.minZ) / 2 + 2, isPassage)
      .map(({ road }) => ({ p: road.points, w: Math.min(7, Math.max(1.4, (road.width || 2) / 2 + 0.6)) }));
    const guess = !!b.openings?.length || !!this.world.authored?.has(b.id);
    const stoops: Stoop[] = [];
    if (!guess) for (const e of b.entrances ?? []) {
      const size = e?.at && Number.isFinite(e.yaw) ? stoopOf(e) : null;
      if (!size) continue;
      const [fx, fz] = yawForward(e.yaw);
      stoops.push({ x: e.at[0], z: e.at[1], fx, fz, half: size[0], deep: size[1] });
    }
    return { box, masses: polys.map((poly) => ({ poly, box: boundsOf(poly[0]) })), walls, ways, stoops, guess };
  }
  private around(a: XZ, b: XZ, m: number) {
    const out: Lot[] = [];
    const x0 = Math.min(a[0], b[0]) - m, x1 = Math.max(a[0], b[0]) + m, z0 = Math.min(a[1], b[1]) - m, z1 = Math.max(a[1], b[1]) + m;
    for (const q of this.geo.buildingsNear((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, dist(a, b) / 2 + m)) {
      const l = this.lot(q);
      if (l && l.box.minX < x1 && l.box.maxX > x0 && l.box.minZ < z1 && l.box.maxZ > z0) out.push(l);
    }
    return out;
  }
  *learn(a: XZ, b: XZ, m: number): Steps<Lot[]> {
    for (const q of this.geo.buildingsNear((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, dist(a, b) / 2 + m)) {
      if (this.lots.has(q)) continue;
      this.lot(q);
      if (this.due()) yield;
    }
    return this.around(a, b, m);
  }
  private shape(r: number) {
    let s = this.shapes.get(r);
    if (!s) this.shapes.set(r, (s = new this.ph!.R.Cylinder((HIGH - LOW) / 2, r)));
    return s;
  }
  ground(x: number, z: number, near?: number) {
    const y = this.world.groundY?.(x, z, near) ?? NaN;
    return Number.isFinite(y) ? y : this.geo.height(x, z);
  }
  touches(x: number, z: number, y: number, r: number) {
    const o = this.o; o.x = x; o.y = y + (LOW + HIGH) / 2; o.z = z;
    return !!this.ph!.world.intersectionWithShape(o, FLAT, this.shape(r), FLAGS, MASK);
  }
  sweep(a: XZ, b: XZ, y0: number, y1: number, r: number) {
    const d = dist(a, b), l = Math.hypot(d, y1 - y0), o = this.o, v = this.v;
    o.x = a[0]; o.y = y0 + (LOW + HIGH) / 2; o.z = a[1];
    v.x = (b[0] - a[0]) / l; v.y = (y1 - y0) / l; v.z = (b[1] - a[1]) / l;
    const hit = this.ph!.world.castShape(o, FLAT, v, this.shape(r), 0, l, true, FLAGS, MASK);
    return hit ? (hit.time_of_impact * d) / l : Infinity;
  }
  floor(x: number, z: number, y: number) {
    const g = this.ground(x, z, y);
    const ray = (this.ray ??= new this.ph!.R.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: -1, z: 0 }));
    ray.origin.x = x; ray.origin.y = y + CLIMB + 0.05; ray.origin.z = z;
    const hit = this.ph!.world.castRay(ray, 1.6, true, FLAGS, FLOOR);
    if (!hit) return g;
    const f = ray.origin.y - hit.timeOfImpact;
    return hit.timeOfImpact > 0 ? f : g;
  }
  get live() { return !!this.ph; }
  get here(): [number, number, number] | undefined { return this.world.here?.(); }
  private get now() { return this.world.time?.() ?? 0; }
  private get ms() { return this.world.clock?.() ?? performance.now(); }
  due() { return this.until !== Infinity && this.ms >= this.until; }
  private recall(a: XZ, b: XZ, key: number) {
    const now = this.now, hit = this.recent.find((q) => q.key === key && dist(q.a, a) < 0.75 && dist(q.b, b) < 0.75 && now - q.at < 20);
    return hit && ([a, ...hit.pts.slice(1, -1), b] as XZ[]);
  }
  private keep(a: XZ, b: XZ, key: number, pts: XZ[]) {
    this.recent = [{ a: [a[0], a[1]] as XZ, b: [b[0], b[1]] as XZ, key, pts, at: this.now }, ...this.recent.slice(0, 5)];
    return pts;
  }
  route(a: XZ, b: XZ, direct: number, span = SPAN): XZ[] {
    const d = dist(a, b), key = direct * 1e4 + span;
    if (d < 0.5) return [a, b];
    return this.recall(a, b, key) ?? this.keep(a, b, key, drain(this.plan(a, b, d, direct, span, {})));
  }

  private slice<T>(g: Steps<T>): IteratorResult<void, T> {
    const now = this.now;
    if (now !== this.frame) { this.frame = now; this.spent = 0; this.cost.last = 0; }
    const t0 = this.ms, share = FRAME_MS - this.spent;
    if (share <= 0) return { done: false, value: undefined };
    this.until = t0 + share; this.excused = 0;
    try { return g.next(); } finally {
      this.until = Infinity;
      const used = Math.max(0, this.ms - t0 - this.excused);
      this.spent += used; this.cost.last = this.spent; this.cost.total += used; this.cost.most = Math.max(this.cost.most, this.spent);
    }
  }
  work() {
    while (this.jobs.length) {
      const j = this.jobs[0];
      let r: IteratorResult<void, XZ[]>;
      try { r = this.slice(j.steps); } catch (e) { console.warn('[activities] footpath', e); r = { done: true, value: this.plain(j.a, j.b, dist(j.a, j.b), j.direct, j.ask) }; }
      if (!r.done) return;
      this.jobs.shift();
      const pts = this.keep(j.a, j.b, j.key, r.value);
      for (const f of j.then) f(pts);
    }
  }
  get busy() { return this.jobs.length > 0; }
  later(a: XZ, b: XZ, direct: number, span: number, then: (pts: XZ[]) => void, ask: Ask = {}): () => void {
    const d = dist(a, b), key = direct * 1e4 + span;
    if (d < 0.5) { then([a, b]); return () => {}; }
    const hit = this.recall(a, b, key);
    if (hit) { then(hit); return () => {}; }
    let job = this.jobs.find((q) => q.key === key && dist(q.a, a) < 0.75 && dist(q.b, b) < 0.75);
    if (!job) {
      a = [a[0], a[1]]; b = [b[0], b[1]];
      this.cost.routes++;
      const steps = this.plan(a, b, d, direct, span, ask);
      let r: IteratorResult<void, XZ[]> = { done: false, value: undefined };
      try { r = this.slice(steps); } catch (e) { console.warn('[activities] footpath', e); r = { done: true, value: this.plain(a, b, d, direct, ask) }; }
      if (r.done) { then(this.keep(a, b, key, r.value)); return () => {}; }
      this.jobs.push((job = { a, b, key, direct, steps, then: [], ask }));
    }
    Object.assign(ask, job.ask);
    const j = job, f = (pts: XZ[]) => then([a, ...pts.slice(1, -1), b]);
    j.then.push(f);
    return () => { j.then = j.then.filter((q) => q !== f); if (!j.then.length) this.jobs = this.jobs.filter((q) => q !== j); };
  }

  path(a: XZ, b: XZ, direct: number, span = SPAN): Path {
    const ask: Ask = {}, t0 = this.now;
    let out: Path | undefined;
    const gone = () => (this.now - t0) * FASTEST;
    const settle = (next: XZ[] | null) => { if (next) redraw(out!, next); const f = settled.get(out!); settled.delete(out!); f?.(); };
    this.later(a, b, direct, span, (pts) => {
      if (!out) { out = ownPath(pts); return; }
      const next = splice(out, pts, gone());
      if (next) { settle(next); return; }
      const k = gone() + 0.6 * FASTEST, old = out;
      if (k > old.length - 5) { settle(null); return; }
      const from = old.sample(k).at;
      this.later(from, b, direct, Math.max(20, span - k), (rest) => settle(gone() <= k ? [...head(old, k), ...rest.slice(1)] : null));
    }, ask);
    if (!out) settled.set((out = ownPath(this.plain(a, b, dist(a, b), direct, ask))), () => {});
    return out;
  }

  trail(at: () => XZ, b: XZ, direct: number, span = SPAN): XZ[] {
    const p = this.path(at(), b, direct, span), list = p.points.slice(1).map((q) => q.at);
    if (settled.has(p)) settled.set(p, () => {
      const end = p.points[p.points.length - 1].at, k = list.findIndex((q) => dist(q, end) < 0.01);
      if (k < 0) return;
      const s = p.project(at()).s;
      list.splice(0, k + 1, ...p.points.filter((_, i) => i > 0 && (p.s[i] > s + 0.2 || i === p.points.length - 1)).map((q) => q.at));
    });
    return list;
  }

  guide(r: Guided, p: XZ, goal: XZ, old?: Path) {
    const was = guides.get(r);
    if (was) {
      if (dist(was.goal, goal) < 3 && dist(was.from, p) < 12 && r.drove === false) { r.guide = was.shown; r.guideAt = this.now + 0.25; return; }
      was.off();
      guides.delete(r);
    }
    const same = old && r.drove === false && dist(old.points[old.points.length - 1].at, goal) < 3 ? old : undefined;
    r.drove = false;
    if (dist(p, goal) >= 200 && this.sites.graph('walk').empty) { r.guide = undefined; return; }
    const on = same?.project(p), seen = same ? checked.get(same) ?? 0 : 0, stays = !!on && on.d < 3;
    if (stays && (seen >= same!.length || on!.s < seen - 25)) { r.guide = same; return; }
    const ask = { from: [p[0], p[1]] as XZ, goal: [goal[0], goal[1]] as XZ, shown: same, off: () => {} };
    r.guide = same;
    r.guideAt = this.now + 0.25;
    let ready = false;
    const k = stays ? Math.max(0, on!.s - 1) : 0;
    const done = (pts: XZ[]) => {
      ready = true;
      guides.delete(r);
      if (r.guideAt === 0 || r.drove) return;
      r.guide = ownPath(stays ? [...head(same!, k), ...pts.slice(1)] : pts);
      checked.set(r.guide, k + GUIDE_SPAN);
      r.guideAt = this.now + 1.5;
    };
    ask.off = stays ? this.later(same!.sample(k).at, goal, 0, GUIDE_SPAN, done, { line: [same!.sample(k).at, ...same!.points.filter((_, i) => same!.s[i] > k + 0.3).map((q) => q.at)] })
      : this.later(p, goal, 200, GUIDE_SPAN, done);
    if (!ready) guides.set(r, ask);
  }

  private open(a: XZ, b: XZ, d: number, direct: number, ask: Ask) {
    return (ask.open ??= d < direct && this.sites.clearLine(a, b) && !this.sites.fenced(a, b));
  }
  private line(a: XZ, b: XZ, ask: Ask) {
    if (ask.line) return ask.line;
    const t0 = this.ms;
    let r: XZ[] = [];
    try { r = this.world.route?.(a, b) ?? []; } catch { r = []; }
    if (r.length < 2) r = this.sites.graph('walk').route(a, b)?.points.map((q) => q.at) ?? [];
    const way = this.sites.past(r.length > 1 ? join(a, r, b) : [a, b]);
    const used = this.ms - t0;
    if (this.until !== Infinity) { this.until += used; this.excused += used; }
    return (ask.line = way);
  }
  private plain(a: XZ, b: XZ, d: number, direct: number, ask: Ask): XZ[] { return this.open(a, b, d, direct, ask) ? [a, b] : this.line(a, b, ask); }

  private *plan(a: XZ, b: XZ, d: number, direct: number, span: number, ask: Ask): Steps<XZ[]> {
    let short: Fix | null = null;
    const left = { cells: BUDGET };
    if (this.open(a, b, d, direct, ask)) {
      short = yield* new Survey(this, a, b, true, left).mend([a, b], d);
      if (!short.left && (short.pts.length === 2 || short.length < d * 1.25 + 6)) return short.pts;
      if (short.left) short = null;
    }
    const line = this.line(a, b, ask);
    if (this.until !== Infinity && this.ms >= this.until) yield;
    const fix = yield* new Survey(this, a, b, false, left).mend(line, span);
    return this.sites.past(short && (fix.left || short.length <= fix.length) ? short.pts : fix.pts);
  }
  fenced(a: XZ, b: XZ) { return this.sites.fenced(a, b); }
  fencedNear(p: XZ, r: number) { return this.sites.fenceNear(p, r) < r; }
  along(p: XZ, dx: number, dz: number): 'fixed' | 'stairs' | '' {
    for (const [kind, is] of [['fixed', isFixed], ['stairs', isStair]] as const) {
      const h = this.geo.nearestRoad(p[0], p[1], 10, is);
      if (h && h.dist < (h.road.width || 2) / 2 + (kind === 'fixed' ? 3 : 0.5) && Math.abs(h.dx * dx + h.dz * dz) > 0.7) return kind;
    }
    return '';
  }
}

export interface Worldly {
  physics?: Physics;
  groundY?(x: number, z: number, near?: number): number;
  route?(a: XZ, b: XZ): XZ[];
  authored?: ReadonlySet<string>;
  time?(): number;
  here?(): [number, number, number];
  clock?(): number;
}

interface Ask { open?: boolean; line?: XZ[] }
interface Guided { guide?: Path; guideAt: number; drove?: boolean }
const guides = new WeakMap<Guided, { from: XZ; goal: XZ; shown?: Path; off: () => void }>();
const checked = new WeakMap<Path, number>();
interface Job { a: XZ; b: XZ; key: number; direct: number; steps: Steps<XZ[]>; then: ((pts: XZ[]) => void)[]; ask: Ask }
const FASTEST = 9;

const settled = new WeakMap<Path, () => void>();
const head = (p: Path, k: number): XZ[] => [...p.points.filter((_, i) => p.s[i] < k - 0.05).map((q) => q.at), p.sample(k).at];

function redraw(p: Path, pts: XZ[]) {
  const n = ownPath(pts), m = p as { points: Path['points']; s: number[]; length: number };
  m.points = n.points; m.s = n.s; m.length = n.length;
}

function splice(old: Path, pts: XZ[], gone: number): XZ[] | null {
  if (gone >= old.length - 1) return null;
  const N = asPath(pts), here = old.sample(gone).at, on = N.project(here, Math.max(0, gone - 10), gone + 15);
  if (on.d > 1.5) return null;
  const out = head(old, gone);
  for (let i = 0; i < N.points.length; i++) if (N.s[i] > on.s + 0.5 || i === N.points.length - 1) out.push(N.points[i].at);
  return out;
}

function join(a: XZ, line: XZ[], b: XZ): XZ[] {
  const pts = line.filter((p, i) => !i || dist(p, line[i - 1]) > 0.05);
  if (pts.length < 2) return [a, b];
  const P = asPath(pts), look = Math.min(P.length / 2, 40);
  const s0 = dist(a, pts[0]) > 0.5 ? P.project(a, 0, look).s : 0, s1 = dist(b, pts[pts.length - 1]) > 0.5 ? P.project(b, P.length - look, P.length).s : P.length;
  const mid = [s0 > 0 ? P.sample(s0).at : pts[0], ...pts.filter((_, i) => P.s[i] > s0 && P.s[i] < s1), s1 < P.length ? P.sample(s1).at : pts[pts.length - 1]];
  const out: XZ[] = [a];
  for (const p of mid) if (dist(p, out[out.length - 1]) > 0.3) out.push(p);
  if (dist(b, out[out.length - 1]) <= 0.3 && out.length > 1) out.pop();
  out.push(b);
  return out;
}

function tidy(pts: XZ[]) {
  const out: XZ[] = [pts[0]];
  for (let i = 1; i < pts.length - 1; i++) {
    const p = out[out.length - 1], q = pts[i], n = pts[i + 1];
    if (gapTo(q[0], q[1], p[0], p[1], n[0], n[1]) > 0.03 && dist(p, q) > 0.15) out.push(q);
  }
  out.push(pts[pts.length - 1]);
  return out;
}

interface Fix { pts: XZ[]; length: number;   left: number }

class Survey {
  private F: Footpaths;
  private a: XZ; private b: XZ;
  private across: boolean;
  private eye: [number, number, number];
  private budget: { cells: number };
  private through = new Map<Stoop, boolean>();

  constructor(F: Footpaths, a: XZ, b: XZ, across: boolean, budget = { cells: BUDGET }) {
    this.budget = budget; this.F = F; this.a = a; this.b = b; this.across = across;
    this.eye = F.here ?? [a[0], F.live ? F.ground(a[0], a[1]) : 0, a[1]];
  }
  private loaded(x: number, z: number) { return this.F.live && Math.hypot(x - this.eye[0], z - this.eye[2]) < LOADED; }
  private startFloor(p: XZ) {
    const F = this.F;
    if (!this.loaded(p[0], p[1])) return 0;
    const g = F.ground(p[0], p[1]);
    return F.floor(p[0], p[1], Math.hypot(p[0] - this.eye[0], p[1] - this.eye[2]) < 25 ? Math.max(this.eye[1], F.ground(p[0], p[1], this.eye[1])) : g);
  }
  private passing(l: Lot, x: number, z: number) {
    for (const w of l.ways) for (let i = 1; i < w.p.length; i++) if (gapTo(x, z, w.p[i - 1][0], w.p[i - 1][1], w.p[i][0], w.p[i][1]) < w.w) return true;
    return false;
  }
  private counts(l: Lot) { return !l.guess || this.across; }
  private inside(lots: Lot[], x: number, z: number) {
    for (const l of lots) {
      if (!inBox(l.box, x, z)) continue;
      for (const m of l.masses) if (inBox(m.box, x, z) && inPolygon(m.poly, x, z) && !this.passing(l, x, z) && this.counts(l)) return true;
    }
    return false;
  }
  private walled(lots: Lot[], x: number, z: number, r: number) {
    if (this.inside(lots, x, z)) return true;
    for (const l of lots) {
      if (!inBox(l.box, x, z, 10)) continue;
      if (inBox(l.box, x, z, r) && this.counts(l)) {
        const W = l.walls;
        for (let i = 0; i < W.length; i += 4) if (gapTo(x, z, W[i], W[i + 1], W[i + 2], W[i + 3]) < r && !this.passing(l, x, z)) return true;
      }
      for (const s of l.stoops) if (inStoop(s, x, z, Math.min(r, 0.3)) && !this.loaded(x, z) && !this.entering(s)) return true;
    }
    return false;
  }
  private entering(s: Stoop) {
    let e = this.through.get(s);
    if (e === undefined) this.through.set(s, (e = inStoop(s, this.a[0], this.a[1], 1.5) || inStoop(s, this.b[0], this.b[1], 1.5)));
    return e;
  }
  private blocked(lots: Lot[], x: number, z: number, y: number, r: number) { return this.walled(lots, x, z, r) || (this.loaded(x, z) && this.F.touches(x, z, y, r)); }
  private slack(x: number, z: number, r: number) { return Math.min(r, 0.2 + 0.5 * Math.min(Math.hypot(x - this.a[0], z - this.a[1]), Math.hypot(x - this.b[0], z - this.b[1]))); }

  *first(a: XZ, b: XZ, head: boolean, tail: boolean, r = ROOM): Steps<number> {
    const d = dist(a, b);
    if (d < 0.05) return 0;
    const s0 = head ? SLACK : 0, s1 = tail ? d - SLACK : d;
    if (s1 <= s0) return 0;
    const lots = yield* this.F.learn(a, b, 8);
    let best = Infinity;
    for (const l of lots) {
      if (this.F.due()) yield;
      const W = l.walls;
      for (let i = 0; i < W.length; i += 4) {
        const ax = W[i], az = W[i + 1], bx = W[i + 2], bz = W[i + 3];
        if (Math.max(ax, bx) < Math.min(a[0], b[0]) - r || Math.min(ax, bx) > Math.max(a[0], b[0]) + r || Math.max(az, bz) < Math.min(a[1], b[1]) - r || Math.min(az, bz) > Math.max(a[1], b[1]) + r) continue;
        if (Math.min(gapTo(ax, az, a[0], a[1], b[0], b[1]), gapTo(bx, bz, a[0], a[1], b[0], b[1]), gapTo(a[0], a[1], ax, az, bx, bz), gapTo(b[0], b[1], ax, az, bx, bz)) >= r && !crosses(a, b, ax, az, bx, bz)) continue;
        const ux = (b[0] - a[0]) / d, uz = (b[1] - a[1]) / d, t0 = (ax - a[0]) * ux + (az - a[1]) * uz, t1 = (bx - a[0]) * ux + (bz - a[1]) * uz;
        for (let s = Math.max(s0, Math.min(t0, t1) - r); s <= Math.min(s1, best, Math.max(t0, t1) + r); s += 0.25) {
          const x = a[0] + ux * s, z = a[1] + uz * s;
          if (gapTo(x, z, ax, az, bx, bz) < Math.min(r, this.slack(x, z, r)) && !this.passing(l, x, z) && this.counts(l)) { best = s; break; }
        }
      }
      for (const st of l.stoops) {
        if (this.loaded(st.x, st.z) || gapTo(st.x, st.z, a[0], a[1], b[0], b[1]) > st.deep + st.half || this.entering(st)) continue;
        for (let s = s0; s <= Math.min(s1, best); s += 0.4) { const [x, z] = lerp(a, b, s / d); if (inStoop(st, x, z, 0.2)) { best = s; break; } }
      }
    }
    const mid = lerp(a, b, (s0 + Math.min(s1, s0 + 4)) / 2 / d);
    if (lots.length && this.inside(lots, mid[0], mid[1])) best = Math.min(best, s0);
    if (this.F.live) {
      const from = lerp(a, b, s0 / d);
      let y = this.startFloor(from);
      for (let s = s0; s < Math.min(s1, best); s += 6) {
        const e = Math.min(s1, best, s + 6), p = lerp(a, b, s / d), q = lerp(a, b, e / d);
        if (e - s < 0.05) break;
        if (this.F.due()) yield;
        if (!this.loaded(p[0], p[1])) { y = this.startFloor(q); continue; }
        const g0 = this.F.ground(p[0], p[1], y), g1 = this.F.ground(q[0], q[1], y), y1 = g1 + (y - g0);
        const hit = this.F.sweep(p, q, y, y1, r);
        if (hit === Infinity) { y = y1; continue; }
        let miss = -1, k = s + Math.max(0, hit - 0.3), last: XZ = lerp(a, b, k / d);
        y = this.F.floor(last[0], last[1], y + ((y1 - y) * (k - s)) / (e - s));
        for (; k <= e + 0.19; k += 0.2) {
          if (this.F.due()) yield;
          const c = lerp(a, b, Math.min(k, e) / d);
          y = this.F.floor(c[0], c[1], y);
          if (this.F.touches(c[0], c[1], y, r)) { miss = Math.min(k, e); break; }
        }
        if (miss >= 0) { best = miss; break; }
      }
    }
    return best === Infinity ? 0 : Math.max(best, 1e-3);
  }

  *mend(line: XZ[], span: number, reach = REACH): Steps<Fix> {
    const P = asPath(line), L = P.length, end = Math.min(L, span), across = this.across;
    const out: XZ[] = [line[0]], at = (m: number) => P.sample(m).at;
    const add = (p: XZ) => { if (dist(out[out.length - 1], p) > 0.05) out.push(p); };
    let done = 0, left = 0, next = 1;
    const keep = (to: number) => { for (; next < line.length && P.s[next] <= to; next++) if (P.s[next] > done) add(line[next]); };
    const place = (m: number) => { if (across) return ''; const q = P.sample(m); return this.F.along(q.at, q.dx, q.dz); };
    for (let i = 1; i < line.length && done < end && P.s[i - 1] < end && this.budget.cells > 0; i++) {
      const from = Math.max(done, P.s[i - 1]), to = Math.min(P.s[i], end);
      if (to - from < 0.05) continue;
      if (this.F.due()) yield;
      const hit = yield* this.first(from > P.s[i - 1] ? at(from) : line[i - 1], to < P.s[i] ? at(to) : line[i], from === 0, to === L);
      if (!hit) continue;
      const s = from + hit, here = at(s), kind = place(Math.min(to, s + 0.5));
      if (kind === 'fixed' || (kind === 'stairs' && !this.loaded(here[0], here[1]))) { keep(to); done = to; continue; }
      const lots = kind === 'stairs' ? [] : yield* this.F.learn(at(Math.max(0, s - 10)), at(Math.min(L, s + 70)), reach + 15);
      const u = Math.max(done, s - 2.5), y0 = this.startFloor(at(Math.max(u, s - 0.5)));
      let y = y0, shut = s, deep = false;
      const live = this.loaded(here[0], here[1]), lift = live ? y0 - this.F.ground(here[0], here[1], y0) : 0;
      for (let m = s, k = 0; m < L && m - shut < 4 && m - s < 60 && !deep; m += 0.5, k++) {
        if (this.F.due()) yield;
        const [x, z] = at(m);
        if (live) y = this.F.ground(x, z, y) + lift;
        if (k && k % 8 === 0 && place(m) === 'fixed') break;
        if (this.blocked(lots, x, z, y, ROOM)) { shut = m; deep = k % 2 === 0 && this.deepIn(lots, x, z, reach * 0.7); }
      }
      const w = Math.min(L, shut + 2.5);
      const e = at(w), stuck = w < L && this.inside(lots, e[0], e[1]);
      const way = deep || stuck ? null : yield* this.around([u, w], P, lots, y0, kind === 'stairs' ? Math.min(reach, 3) : reach);
      keep(u);
      add(at(u));
      done = u;
      if (way) for (let k = 1; k < way.length; k++) add(way[k]);
      else {
        if (!((u === 0 && this.inside(lots, line[0][0], line[0][1])) || (w === L && this.inside(lots, e[0], e[1])))) left++;
        keep(w); add(e);
      }
      done = w;
      while (next < line.length && P.s[next] <= w) next++;
      if (left && across) break;
      i--;
    }
    keep(L);
    if (out.length > 1 && dist(out[out.length - 1], line[line.length - 1]) <= 0.05) out.pop();
    out.push(line[line.length - 1]);
    return { pts: tidy(out), length: lengthOf(out), left };
  }

  private deepIn(lots: Lot[], x: number, z: number, d: number) {
    for (const l of lots) {
      if (!inBox(l.box, x, z) || !this.counts(l) || !l.masses.some((m) => inBox(m.box, x, z) && inPolygon(m.poly, x, z)) || this.passing(l, x, z)) continue;
      for (let i = 0, W = l.walls; i < W.length; i += 4) if (gapTo(x, z, W[i], W[i + 1], W[i + 2], W[i + 3]) < d) return false;
      return true;
    }
    return false;
  }

  private *around([u, w]: [number, number], P: Path, lots: Lot[], y: number, reach: number): Steps<XZ[] | null> {
    const guide: XZ[] = [P.sample(u).at, ...P.points.filter((_, i) => P.s[i] > u + 0.1 && P.s[i] < w - 0.1).map((q) => q.at), P.sample(w).at];
    const bb = boundsOf(guide), mid: XZ = [(bb.minX + bb.maxX) / 2, (bb.minZ + bb.maxZ) / 2], far = Math.hypot(bb.maxX - bb.minX, bb.maxZ - bb.minZ) / 2 + reach + 1;
    const wary = this.F.fencedNear(mid, far) && !guide.some((p, i) => i > 0 && this.F.fenced(guide[i - 1], p));
    const near = lots.filter((l) => l.box.minX < bb.maxX + reach + 10 && l.box.maxX > bb.minX - reach - 10 && l.box.minZ < bb.maxZ + reach + 10 && l.box.maxZ > bb.minZ - reach - 10);
    const cap = Math.min(2200, 700 + (w - u) * 40);
    return (yield* this.search(guide, near, y, ROOM, reach, wary, cap)) ?? (this.budget.cells > 0 ? yield* this.search(guide, near, y, TIGHT, reach, wary, cap * 0.7) : null);
  }

  private *search(guide: XZ[], lots: Lot[], y0: number, r: number, reach: number, wary: boolean, cap: number): Steps<XZ[] | null> {
    const cell = CELL, A = guide[0], B = guide[guide.length - 1], bb = boundsOf(guide);
    const x0 = bb.minX - reach - cell, z0 = bb.minZ - reach - cell;
    const nx = Math.ceil((bb.maxX - x0 + reach) / cell) + 2, nz = Math.ceil((bb.maxZ - z0 + reach) / cell) + 2, N = nx * nz;
    if (N > 60000) return null;
    const X = (c: number) => x0 + (c % nx) * cell, Z = (c: number) => z0 + Math.floor(c / nx) * cell;
    const id = (p: XZ) => Math.round((p[1] - z0) / cell) * nx + Math.round((p[0] - x0) / cell);
    const start = id(A), goal = id(B);
    if (start === goal) return [A, B];
    const live = this.loaded(A[0], A[1]);
    const off = (x: number, z: number) => { let d = Infinity; for (let i = 1; i < guide.length; i++) d = Math.min(d, gapTo(x, z, guide[i - 1][0], guide[i - 1][1], guide[i][0], guide[i][1])); return d; };
    const cost = new Float32Array(N).fill(Infinity), prev = new Int32Array(N), toll = new Float32Array(N), floor = new Float32Array(N), seen = new Uint8Array(N);
    const free = (p: XZ) => (dist(p, this.a) < 0.1 || dist(p, this.b) < 0.1) && this.blocked(lots, p[0], p[1], live ? this.F.floor(p[0], p[1], y0) : 0, r);
    const looseA = free(A) ? (this.inside(lots, A[0], A[1]) ? 4 : SLACK) : 0, looseB = free(B) ? (this.inside(lots, B[0], B[1]) ? 4 : SLACK) : 0;
    const price = (c: number) => {
      if (toll[c]) return toll[c];
      if (c === goal) return (toll[c] = 1);
      const x = X(c), z = Z(c), o = off(x, z);
      if (o > reach) return (toll[c] = -1);
      const loose = Math.hypot(x - A[0], z - A[1]) < looseA || Math.hypot(x - B[0], z - B[1]) < looseB;
      if (!loose && this.blocked(lots, x, z, floor[c], this.slack(x, z, r) === r ? r : TIGHT - 0.08)) return (toll[c] = -1);
      return (toll[c] = 1 + o * 0.25);
    };
    const keys: number[] = [], ids: number[] = [];
    const push = (k: number, c: number) => { let i = keys.push(k) - 1; ids.push(c); while (i > 0) { const p = (i - 1) >> 1; if (keys[p] <= k) break; keys[i] = keys[p]; ids[i] = ids[p]; i = p; } keys[i] = k; ids[i] = c; };
    const pop = () => {
      const top = ids[0], k = keys.pop()!, c = ids.pop()!, n = keys.length;
      if (n) { let i = 0; for (;;) { let j = 2 * i + 1; if (j >= n) break; if (j + 1 < n && keys[j + 1] < keys[j]) j++; if (keys[j] >= k) break; keys[i] = keys[j]; ids[i] = ids[j]; i = j; } keys[i] = k; ids[i] = c; }
      return top;
    };
    const gx = X(goal), gz = Z(goal);
    cost[start] = 0; floor[start] = y0; push(0, start);
    for (let n = 0; keys.length; ) {
      const c = pop();
      if (c === goal) break;
      if (seen[c]) continue;
      seen[c] = 1;
      if (++n > cap || --this.budget.cells < 0) return null;
      if (this.F.due()) yield;
      const i = c % nx, j = (c / nx) | 0;
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
        if ((!di && !dj) || i + di < 0 || j + dj < 0 || i + di >= nx || j + dj >= nz) continue;
        const o = c + dj * nx + di;
        if (seen[o] || toll[o] < 0) continue;
        const step = di && dj ? 1.414 * cell : cell;
        if (cost[c] + step >= cost[o]) continue;
        const x = X(o), z = Z(o);
        if (!toll[o] && live) floor[o] = this.F.floor(x, z, floor[c]);
        const t = price(o);
        if (t < 0) continue;
        const v = cost[c] + step * t;
        if (v >= cost[o] - 1e-4) continue;
        if (wary && this.F.fenced([X(c), Z(c)], [x, z])) continue;
        cost[o] = v; prev[o] = c; push(v + Math.hypot(x - gx, z - gz) * 1.1, o);
      }
    }
    if (cost[goal] === Infinity) return null;
    const chain: number[] = [];
    for (let c = goal; c !== start; c = prev[c]) chain.push(c);
    chain.push(start); chain.reverse();
    const pts = chain.map((c): XZ => [X(c), Z(c)]);
    pts[0] = A; pts[pts.length - 1] = B;
    const F = this.F, shut = (x: number, z: number, f: number) => this.blocked(lots, x, z, f, this.slack(x, z, r) === r ? r : TIGHT - 0.08);
    function* open(i: number, k: number): Steps<boolean> {
      const p = pts[i], q = pts[k], d = dist(p, q), f0 = floor[chain[i]], f1 = floor[chain[k]];
      if (wary && F.fenced(p, q)) return false;
      let f = f0;
      for (let s = 0.25; s < d; s += 0.25) {
        const [x, z] = lerp(p, q, s / d), follow = f0 + ((f1 - f0) * s) / d;
        if (F.due()) yield;
        if (live) f = Math.abs(f1 - f0) > 0.2 ? F.floor(x, z, Math.max(f, follow - 0.3)) : follow;
        if (shut(x, z, f)) return false;
      }
      return true;
    }
    const out: XZ[] = [A];
    for (let i = 0; i < pts.length - 1; ) {
      let j = i + 1;
      for (let k = 2; i + k < pts.length && k <= 48; k += 2) { if (!(yield* open(i, i + k))) break; j = i + k; }
      if (j + 1 < pts.length && (yield* open(i, j + 1))) j++;
      out.push(pts[j]); i = j;
    }
    return out;
  }
}

const made = new WeakMap<Sites, Footpaths>();

export function workFootpaths(sites: Sites) { const f = made.get(sites); if (f?.busy) f.work(); }

export function footpaths(ctx: Ctx, sites: Sites): Footpaths {
  let f = made.get(sites);
  if (!f) {
    const S = ctx.services, W = S.world;
    const authored = new Set<string>();
    for (const l of S.landmarks?.list ?? []) if (l.buildingId) authored.add(l.buildingId);
    made.set(sites, (f = new Footpaths(sites, {
      physics: ctx.physics,
      groundY: W ? (x, z, y) => W.groundY(x, z, y) : undefined,
      route: W ? (a, b) => W.route(a, b, 'walk') : undefined,
      authored,
      time: () => ctx.time,
      here: S.player ? () => { const p = ctx.services.player.position; return [p.x, p.y, p.z]; } : undefined,
    })));
  }
  return f;
}
