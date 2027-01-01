import type { XZ } from '../../core/data.ts';
import type { Ctx } from '../../core/types.ts';
import type {} from '../nature/api.ts';
import type { GroundPatch } from './api.ts';
import type { Model } from './model.ts';
import { PAD_LINK, PAD_LOW, PAD_PLAIN, cornersOf, isSoft, layPads } from './pad-ground.ts';
import { union, type Rack, type RackSlots, type Rect } from './rack-slots.ts';
import type { Item } from './props.ts';
import { paveBeside } from './terrainfix/cuts/beside.ts';
import { itemKey } from './place-seed.ts';
import { capacityOf, isShare } from './traits.ts';
import { Grid, clamp, segX } from './util.ts';

const MARGIN = 0.6;
const REACH = 25;
const FILL = 2.5;
const LINK = 1.6;
const STEP = 0.5;

export interface PadSite {
    gone?: ReadonlySet<object>;
  trees?: (x: number, z: number, r: number) => readonly Trunk[];
    row?: (it: Item) => { n: number; moped: boolean };
}
interface Trunk { x: number; z: number; trunk?: number }
interface Frame { x: number; z: number; yaw: number; c: number; s: number }
interface Slab extends Frame { core: Rect; all: Rect }

const frame = (x: number, z: number, yaw: number): Frame => ({ x, z, yaw, c: Math.cos(yaw), s: Math.sin(yaw) });
const W = (f: Frame, u: number, v: number): XZ => [f.x + u * f.c + v * f.s, f.z - u * f.s + v * f.c];
const L = (f: Frame, p: XZ): XZ => { const dx = p[0] - f.x, dz = p[1] - f.z; return [dx * f.c - dz * f.s, dx * f.s + dz * f.c]; };
const grow = (r: Rect, m: number): Rect => ({ u0: r.u0 - m, u1: r.u1 + m, v0: r.v0 - m, v1: r.v1 + m });
const meet = (a: Rect, b: Rect, gap = 0) => a.u0 < b.u1 + gap && b.u0 < a.u1 + gap && a.v0 < b.v1 + gap && b.v0 < a.v1 + gap;
const areaOf = (r: Rect) => (r.u1 - r.u0) * (r.v1 - r.v0);
const middle = (f: Frame, r: Rect) => W(f, (r.u0 + r.u1) / 2, (r.v0 + r.v1) / 2);
const radius = (r: Rect) => Math.hypot(r.u1 - r.u0, r.v1 - r.v0) / 2;
function moved(r: Rect, from: Frame, to: Frame): Rect {
  const o = { u0: Infinity, u1: -Infinity, v0: Infinity, v1: -Infinity };
  for (const u of [r.u0, r.u1]) for (const v of [r.v0, r.v1]) {
    const [a, b] = L(to, W(from, u, v));
    o.u0 = Math.min(o.u0, a); o.u1 = Math.max(o.u1, a); o.v0 = Math.min(o.v0, b); o.v1 = Math.max(o.v1, b);
  }
  return o;
}

const SIDES = [{ du: 0, dv: -1, edge: 'v0' }, { du: 0, dv: 1, edge: 'v1' }, { du: -1, dv: 0, edge: 'u0' }, { du: 1, dv: 0, edge: 'u1' }] as const;
type Side = (typeof SIDES)[number];
const span = (r: Rect, k: Side): [number, number] => (k.dv ? [r.u0, r.u1] : [r.v0, r.v1]);
const beyond = (f: Frame, r: Rect, k: Side, t: number, d: number) => (k.dv ? W(f, t, r[k.edge] + k.dv * d) : W(f, r[k.edge] + k.du * d, t));
const extended = (r: Rect, k: Side, d: number): Rect => ({ ...r, [k.edge]: r[k.edge] + (k.du || k.dv) * d });
function strip(r: Rect, k: Side, t0: number, t1: number, d0: number, d1: number): Rect {
  const a = r[k.edge] + (k.du || k.dv) * d0, b = r[k.edge] + (k.du || k.dv) * d1, lo = Math.min(a, b), hi = Math.max(a, b);
  return k.dv ? { u0: t0, u1: t1, v0: lo, v1: hi } : { u0: lo, u1: hi, v0: t0, v1: t1 };
}
const stations = (a: number, b: number, most = 5) => { const n = clamp(Math.ceil((b - a) / 1.2), 2, most); return Array.from({ length: n }, (_, i) => a + ((b - a) * (i + 0.5)) / n); };
const byTrunk = (x: number, z: number, trunks: readonly Trunk[], m: number) => {
  for (let i = 0; i < trunks.length; i++) { const t = trunks[i]; if (Math.hypot(t.x - x, t.z - z) < (t.trunk ?? 0.3) + m) return true; }
  return false;
};

const byEdge = (trunks: readonly Trunk[], s: Slab, k: Side) => { if (!trunks.length) return false; const [a, b] = span(s.all, k), [x, z] = beyond(s, s.all, k, (a + b) / 2, -0.5); return byTrunk(x, z, trunks, Math.hypot((b - a) / 2, 1.5)); };

const SOFT = 0, WALK = 1, DRIVE = 2, ROAD = 3, SHUT = 4;

class Planner {
  private M: Model; private site: PadSite;
  private fences = new Grid<[XZ, XZ]>(16);
  private index = new Grid<Slab>(32);
  list: number[] = [];

  constructor(M: Model, site: PadSite) {
    this.M = M; this.site = site;
    for (const b of M.F.barriers) if (!b.off) for (let i = 1; i < b.pts.length; i++) this.fences.add([b.pts[i - 1], b.pts[i]], b.pts[i - 1][0], b.pts[i - 1][1], b.pts[i][0], b.pts[i][1]);
  }

  private cover([x, z]: XZ) {
    const M = this.M;
    if (M.F.inBuilding(x, z)) return SHUT;
    const g = M.ground(x, z, -1e9), st = g.st, key = g.key;
    if (st) {
      if (st.e.cls === 'rail') return SHUT;
      if (isSoft(key)) return st.e.cls === 'walk' ? SOFT : SHUT;
      if (st.e.cls === 'walk' || M.L.band(x, z) || M.kerbs?.pad(x, z)) return WALK;
      return st.minor || st.inLot ? DRIVE : ROAD;
    }
    if (!isSoft(key)) return key === 'water' || key === 'sand' ? SHUT : WALK;
    const zn = M.zones.at(x, z);
    return zn && /^(pitch|track|construction)$/.test(zn.a.kind) ? SHUT : SOFT;
  }
  private fenced(a: XZ, b: XZ) { return this.fences.box(a[0], a[1], b[0], b[1]).some(([p, q]) => !!segX(a, b, p, q)); }
  private trunks(s: Slab, more: number) { const [x, z] = middle(s, s.all); return this.site.trees?.(x, z, radius(s.all) + more) ?? []; }

  plan(racks: readonly Rack[]) {
    const slabs: Slab[] = [];
    for (const r of racks) {
      if (r.it.off || r.it.fixed || this.site.gone?.has(r.it)) continue;
      for (const s of this.under(r)) if (this.needed(s)) slabs.push(this.merge(s, slabs));
    }
    for (const s of slabs) this.trim(s);
    for (const s of slabs) { const [x, z] = middle(s, s.all), R = radius(s.all); this.index.add(s, x - R, z - R, x + R, z + R); }
    for (const s of slabs) this.join(s);
    for (const s of slabs) this.lay(s, s.all);
    return Float64Array.from(this.list);
  }

  private lay(s: Slab, r: Rect, link = false) {
    const [x, z] = middle(s, r), hu = (r.u1 - r.u0) / 2, hv = (r.v1 - r.v0) / 2;
    const under = !link && [...cornersOf({ ...s, x, z, hu, hv }), W(s, r.u0, (r.v0 + r.v1) / 2), W(s, r.u1, (r.v0 + r.v1) / 2), W(s, (r.u0 + r.u1) / 2, r.v0), W(s, (r.u0 + r.u1) / 2, r.v1)]
      .some(([a, b]) => (this.M.zones.at(a, b)?.pri ?? 0) >= 6);
    this.list.push(x, z, s.yaw, hu, hv, link ? PAD_LINK : under ? PAD_LOW : PAD_PLAIN);
  }

  private under(r: Rack) {
    const it = r.it, M = this.M, f = frame(it.x, it.z, it.yaw), out: Slab[] = [];
    const g = M.ground(it.x, it.z, -1e9);
    if (Math.abs(it.y - g.y) > 1) return out;
    for (const p of r.pieces) {
      let s: Slab = { ...f, core: p.core, all: grow(p.all, MARGIN) };
      for (let i = 0; i < out.length; i++) if (meet(out[i].all, s.all, 0.4)) { s = { ...s, core: union(s.core, out[i].core), all: union(s.all, out[i].all) }; out.splice(i, 1); i = -1; }
      out.push(s);
    }
    const row = out.length && !r.painted && it.kind === 'bike_rack' ? this.site.row?.(it) : undefined;
    if (row?.n) {
      const cap = capacityOf(it.src?.tags), bank = cap > 40, gap = row.moped ? 1.15 : 0.85;
      const cols = Math.max(row.n, Math.min(9, Math.floor((2 * (bank ? 6 : Math.max(clamp(Math.round((cap || 10) / 2), 1, 10) * 0.495, 1.2))) / gap) + 1));
      const us = Array.from({ length: row.n }, (_, k) => (Math.floor(cols / 2) + (k % 2 ? (k + 1) / 2 : -k / 2) - (cols - 1) / 2) * gap);
      const s = out.find((q) => q.core.u0 <= 0.5 && q.core.u1 >= -0.5 && q.core.v0 <= 0.5 && q.core.v1 >= -0.5) ?? out[0], trunks = this.trunks(s, 6);
      for (const v of bank ? [-1.4] : [1.4, -1.4]) {
        const free = us.filter((u) => [v - 0.8, v, v + 0.8].every((w) => { const q = W(f, u, w); return this.cover(q) <= WALK && !byTrunk(q[0], q[1], trunks, 0.4); }) && !this.fenced(W(f, u, 0), W(f, u, v + Math.sign(v))));
        if (free.length * 2 < us.length) continue;
        const u0 = Math.min(...us) - 0.4, u1 = Math.max(...us) + 0.4;
        s.all = union(s.all, { u0, u1, v0: Math.min(0, v - 1.1), v1: Math.max(0, v + 1.1) });
        break;
      }
    }
    return out;
  }

  private needed(s: Slab) {
    const r = s.all, here = this.cover(middle(s, s.core));
    if (here === SOFT) return true;
    if (here > DRIVE) return false;
    const nu = clamp(Math.ceil((r.u1 - r.u0) / 1.2), 3, 20), nv = clamp(Math.ceil((r.v1 - r.v0) / 1.2), 3, 6);
    let n = 0;
    for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++)
      if (this.cover(W(s, r.u0 + ((r.u1 - r.u0) * (i + 0.5)) / nu, r.v0 + ((r.v1 - r.v0) * (j + 0.5)) / nv)) === SOFT && ++n > (nu * nv) / 8) return true;
    return false;
  }

  private loose = new Grid<Slab>(32);
  private merge(s: Slab, slabs: Slab[]) {
    const [x, z] = middle(s, s.all);
    for (const o of this.loose.near(x, z, 20)) {
      if (Math.abs(Math.sin(2 * (o.yaw - s.yaw))) > 0.1) continue;
      const a = o.all, b = moved(s.all, s, o), both = union(a, b);
      if (!meet(a, b, 1.2) || areaOf(both) > 1.25 * (areaOf(a) + areaOf(b)) || this.fenced(middle(o, a), [x, z])) continue;
      s = { ...frame(o.x, o.z, o.yaw), core: union(o.core, moved(s.core, s, o)), all: both };
      slabs.splice(slabs.indexOf(o), 1);
      o.all = { u0: 0, u1: 0, v0: 0, v1: 0 }; o.x = 1e9;
    }
    this.loose.add(s, x, z);
    return s;
  }

  private trim(s: Slab) {
    const trunks = this.trunks(s, 1);
    for (const k of SIDES) {
      const room = Math.abs(s.all[k.edge] - s.core[k.edge]), [a, b] = span(s.all, k), ts = stations(a, b, 8);
      let keep = room;
      if (!byEdge(trunks, s, k) && ts.every((t) => this.cover(beyond(s, s.all, k, t, 0)) === SOFT && !this.fenced(beyond(s, s.all, k, t, -room), beyond(s, s.all, k, t, 0)))) continue;
      for (let e = 0.2; ; e = Math.min(e + 0.3, room)) {
        let walk = 0, stop = false;
        for (const t of ts) {
          const q = beyond(s, s.all, k, t, e - room), c = this.cover(q);
          if (c >= ROAD || (c === DRIVE && e > 0.2) || byTrunk(q[0], q[1], trunks, 0.3) || (e > 0.2 && this.fenced(beyond(s, s.all, k, t, e - 0.3 - room), q))) { stop = true; break; }
          if (c === WALK) walk++;
        }
        if (stop) { keep = Math.min(room, Math.max(0.15, e - 0.3)); break; }
        if (walk === ts.length) { keep = Math.min(room, e + 0.3); break; }
        if (e >= room) break;
      }
      if (keep < room) s.all = extended(s.all, k, keep - room);
    }
  }

  private joined(s: Slab) {
    const r = grow(s.all, -0.15);
    let n = 0;
    for (const k of SIDES) {
      const [a, b] = span(r, k);
      for (const t of [a, ...stations(a, b, 10), b]) if (this.cover(beyond(s, r, k, t, 0.3)) === WALK && ++n >= 2) return true;
    }
    return false;
  }

  private reach(s: Slab, p: XZ, dx: number, dz: number, most: number, trunks: readonly Trunk[], drives: boolean, tie = false) {
    const y0 = this.M.t.at(p[0], p[1]);
    let last = p;
    for (let d = STEP / 2; d <= most; d += STEP) {
      const q: XZ = [p[0] + dx * d, p[1] + dz * d], c = this.cover(q);
      if (c >= ROAD || c === DRIVE && !drives || Math.abs(this.M.t.at(q[0], q[1]) - y0) > 0.4 + d * 0.2 || byTrunk(q[0], q[1], trunks, 0.6) || this.fenced(last, q)) return Infinity;
      if (c !== SOFT || (tie && this.onOther(s, q))) return d;
      last = q;
    }
    return Infinity;
  }
  private onOther(s: Slab, q: XZ) {
    for (const o of this.index.at(q[0], q[1])) if (o !== s && this.tied.has(o)) { const [u, v] = L(o, q); if (u > o.all.u0 && u < o.all.u1 && v > o.all.v0 && v < o.all.v1) return true; }
    return false;
  }
  private tied = new Set<Slab>();

  private join(s: Slab) {
    const [cx, cz] = middle(s, s.all);
    if (this.joined(s)) { this.tied.add(s); return; }
    if (this.index.near(cx, cz, radius(s.all)).some((o) => this.tied.has(o) && meet(s.all, moved(o.all, o, s)))) { this.tied.add(s); return; }
    const trunks = this.trunks(s, REACH);
    let pick = null as { k: Side; t: number; d: number; cost: number } | null;
    const long = Math.max(s.all.u1 - s.all.u0, s.all.v1 - s.all.v0);
    for (const drives of [false, true]) {
      const limit = drives ? 10 : REACH;
      for (const k of SIDES) {
        const [a, b] = span(s.all, k), h = Math.min(LINK, b - a) / 2, [dx, dz] = W(frame(0, 0, s.yaw), k.du, k.dv);
        const extra = long - (b - a) > 1 ? 0.8 : 0;
        for (const t of b - a > 2 * LINK ? [(a + b) / 2, a + h + 0.3, b - h - 0.3, (3 * a + b) / 4, (a + 3 * b) / 4] : [(a + b) / 2]) {
          const d = this.reach(s, beyond(s, s.all, k, t, 0), dx, dz, Math.min(limit, (pick?.cost ?? 99) - extra), trunks, drives, true);
          if (d + extra < (pick?.cost ?? Infinity)) pick = { k, t, d, cost: d + extra };
        }
      }
      if (!drives && (!pick || pick.d > FILL)) {
        const way = this.askew(s, trunks, pick ? pick.d - 1.5 : REACH);
        if (way) { this.lay(way, way.all, true); this.tied.add(s); return; }
      }
      if (pick) break;
    }
    if (!pick) return;
    this.tied.add(s);
    const { k, t, d } = pick, [a, b] = span(s.all, k), [dx, dz] = W(frame(0, 0, s.yaw), k.du, k.dv), drives = d <= 10;
    const far = (t0: number, t1: number, slack: number) => {
      let m = d;
      for (const e of [t0 + 0.05, t1 - 0.05]) { const q = this.reach(s, beyond(s, s.all, k, e, 0), dx, dz, d + slack, trunks, drives, true); if (q === Infinity) return Infinity; m = Math.max(m, q); }
      return m + 0.3;
    };
    const whole = d <= FILL ? far(a, b, 2.5) : Infinity;
    if (whole < Infinity) { s.all = extended(s.all, k, whole); return; }
    const h = Math.min(LINK, b - a) / 2, m = clamp(t, a + h, b - h), end = far(m - h, m + h, 2);
    this.lay(s, strip(s.all, k, m - h, m + h, -0.3, end < Infinity ? end : d + 0.5), true);
  }

  private askew(s: Slab, trunks: readonly Trunk[], most: number): Slab | undefined {
    const [cx, cz] = middle(s, s.all), M = this.M;
    let best: Slab | undefined;
    for (const h of M.g.near(cx, cz, most + radius(s.all), (e) => e.cls === 'walk' && !e.hidden && !e.bridge && e.kind !== 'steps').slice(0, 4)) {
      const [u, v] = L(s, [h.x, h.z]), i = Math.min(LINK / 2, (s.all.u1 - s.all.u0) / 2, (s.all.v1 - s.all.v0) / 2);
      const from = W(s, clamp(u, s.all.u0 + i, s.all.u1 - i), clamp(v, s.all.v0 + i, s.all.v1 - i)), len = Math.hypot(h.x - from[0], h.z - from[1]);
      if (len < 1) continue;
      const dx = (h.x - from[0]) / len, dz = (h.z - from[1]) / len, d = this.reach(s, from, dx, dz, most + i, trunks, false);
      if (d === Infinity) continue;
      most = d - i;
      const r = { u0: -i, u1: i, v0: 0, v1: d + 0.8 };
      best = { ...frame(from[0], from[1], Math.atan2(dx, dz)), core: r, all: r };
    }
    return best;
  }
}

export function paveRacks(M: Model, racks: readonly Rack[], site: PadSite = {}) {
  if (M.input.pads) return [];
  M.input.pads = new Planner(M, site).plan(racks);
  return layPads(M);
}

export function startPads(ctx: Ctx, M: Model, slots: RackSlots, infra?: { took: { hidden: ReadonlySet<object> } }) {
  const S = ctx.services, N = S.nature, out = S.world!.patches as GroundPatch[];
  const was = slots.racks.map((r) => r.it.y);
  const laid = paveRacks(M, slots.racks, paveBeside(M, S.world!.walkways, slots.racks, {
    row: (it) => {
      if (isShare(it.src)) return { n: 0, moped: false };
      const rng = ctx.rng(`rack:${itemKey(it)}`), places = capacityOf(it.src?.tags) || 10, r1 = rng();
      rng();
      const r3 = rng(), n = Math.min(places, Math.floor(Math.min(5, (0.12 * places + 0.35) * (0.2 + 1.6 * r3 * r3)) + r1));
      const moped = n > 0 && ctx.rng(`moped:${itemKey(it)}`)() < 0.2 && ctx.geo.buildingsNear(it.x, it.z, 45).some((b) => b.kind === 'dorm' || b.kind === 'residential');
      return { n: moped ? Math.min(n, 3) : n, moped };
    },
    gone: infra?.took.hidden,
    trees: N && ((x, z, r) => N.treesNear(x, z, r)),
  }));
  slots.racks.forEach(({ it }, i) => { if (it.y !== was[i]) slots.lift(it, it.y - was[i]); });
  for (const q of laid) out.push({ id: q.id, polygon: [cornersOf(q, 0.1)], clear: true, poured: true });
}
