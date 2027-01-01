
import type { XZ } from '../../../../core/data.ts';
import type { Walkways } from '../../api.ts';
import type { Model } from '../../model.ts';
import type { Item } from '../../props.ts';
import type { PadSite } from '../../rack-pads.ts';
import type { Rack } from '../../rack-slots.ts';
import { CHUNK, Grid, cellKey, segDist, segX } from '../../util.ts';
import { racksFor, type RackFit } from './refit.ts';
import { FRAME, boxOf, joinRows, rowsBeside, shapeOf, type Place, type Rect } from './rows.ts';

interface Pose { x: number; z: number; yaw: number }
interface Held { it: Item; rows: Rect[]; fit?: RackFit; found: (number[] | undefined)[] }
interface Registry { baked: Map<string, RackFit>; held: Map<string, Held>; find?: (h: Held, moped: boolean) => number[] }
type Measured = Walkways & { racks?: Registry };

const SOFT = /grass|mulch|dirt|soil|mud|lawn/;
const registry = (w: Walkways | undefined) => (w as Measured | undefined)?.racks;
const at = (f: Pose, u: number, v: number): XZ => { const c = Math.cos(f.yaw), s = Math.sin(f.yaw); return [f.x + u * c + v * s, f.z - u * s + v * c]; };

function placesOf(w: Walkways | undefined, st: Pose & { id: string }, moped: boolean): number[] | undefined {
  const R = registry(w), h = R?.held.get(st.id);
  if (!R || !h) return undefined;
  if (h.fit) return moped ? h.fit[5] ?? [] : h.fit[4];
  return (h.found[+moped] ??= R.find!(h, moped));
}

export function besideRack(w: Walkways | undefined, st: Pose & { id: string }, n: number, moped: boolean, ok: (p: Pose) => boolean): Pose[] | undefined {
  const l = placesOf(w, st, moped);
  if (!l) return undefined;
  const out: Pose[] = [];
  for (let i = 0; i + 2 < l.length && out.length < n; i += 3) {
    const [x, z] = at(st, l[i], l[i + 1]), p = { x, z, yaw: st.yaw + l[i + 2] };
    if (ok(p)) out.push(p);
  }
  return out;
}

function gap(x: number, z: number, fx: number, fz: number, hw: number, hl: number, px: number, pz: number) {
  const dx = px - x, dz = pz - z;
  return Math.hypot(Math.max(0, Math.abs(dx * fx + dz * fz) - hl), Math.max(0, Math.abs(dz * fx - dx * fz) - hw));
}

function finder(M: Model, w: Walkways, R: Registry, site: PadSite) {
  const fences = new Grid<[XZ, XZ]>(16);
  for (const b of M.F.barriers) if (!b.off) for (let i = 1; i < b.pts.length; i++) fences.add([b.pts[i - 1], b.pts[i]], b.pts[i - 1][0], b.pts[i - 1][1], b.pts[i][0], b.pts[i][1]);
  const inRack = (o: Held, x: number, z: number, m: number) => {
    const c = Math.cos(o.it.yaw), s = Math.sin(o.it.yaw), dx = x - o.it.x, dz = z - o.it.z, u = dx * c - dz * s, v = dx * s + dz * c;
    return o.rows.some((r) => u > r.u0 - m && u < r.u1 + m && v > r.v0 - m && v < r.v1 + m);
  };
  return ({ it, rows }: Held, moped: boolean) => {
    const { hw, hl } = moped ? FRAME.moped : FRAME.bike, y0 = M.ground(it.x, it.z, -1e9).y;
    const reach = 6 + Math.max(...rows.map((r) => Math.max(Math.abs(r.u0), Math.abs(r.u1), Math.abs(r.v0), Math.abs(r.v1))));
    const things: Item[] = [], others: Held[] = [], posts: { x: number; z: number }[] = [];
    for (let i = Math.floor((it.x - reach - 10) / CHUNK); i <= Math.floor((it.x + reach + 10) / CHUNK); i++) for (let j = Math.floor((it.z - reach - 10) / CHUNK); j <= Math.floor((it.z + reach + 10) / CHUNK); j++) {
      const k = cellKey(i, j);
      for (const o of M.F.byChunk.get(k) ?? []) {
        if (o === it || o.off || o.kind === 'manhole' || Math.abs(o.x - it.x) > reach + 15 || Math.abs(o.z - it.z) > reach + 15) continue;
        const h = R.held.get(o.id);
        if (h) others.push(h); else if (Math.hypot(o.x - it.x, o.z - it.z) < reach) things.push(o);
      }
      for (const o of [...(M.F.poleByChunk.get(k) ?? []), ...(M.F.pedByChunk.get(k) ?? [])]) if (Math.hypot(o.x - it.x, o.z - it.z) < reach) posts.push(o);
    }
    const trees = site.trees?.(it.x, it.z, reach) ?? [], lines = fences.near(it.x, it.z, reach);
    const segs = M.g.segs.near(it.x, it.z, reach + 10).filter((q) => !q.e.bridge && !q.e.hidden);
    const blocked = (x: number, z: number, fx: number, fz: number, a: number, b: number) => {
      const d = (px: number, pz: number) => gap(x, z, fx, fz, a, b, px, pz);
      if (things.some((o) => d(o.x, o.z) < (/lamp|sign|pole|meter|bollard|hydrant/.test(o.kind) ? 0.4 : 1.2)) || posts.some((o) => d(o.x, o.z) < 0.5)) return true;
      if (trees.some((t) => d(t.x, t.z) < (t.trunk ?? 0.3) + 0.2)) return true;
      for (const t of [-1, -0.5, 0, 0.5, 1]) {
        const px = x + fx * b * t, pz = z + fz * b * t;
        if (M.F.inBuilding(px, pz, a) || lines.some(([p, q]) => segDist(px, pz, p, q) < a + 0.2) || others.some((o) => inRack(o, px, pz, a + 0.1))) return true;
      }
      return false;
    };
    const got = rowsBeside(rows, moped, moped ? 3 : 5, (p: Place) => {
      const [x, z] = at(it, p.u, p.v), yaw = it.yaw + p.turn, fx = -Math.sin(yaw), fz = -Math.cos(yaw);
      if (w.blocks(x, z, fx, fz, 0.92, 0.32) || M.L.onRoad(x, z, 1) || M.L.inLane(x, z, 1) || blocked(x, z, fx, fz, hw, hl)) return -1;
      if (lines.some(([p, q]) => !!segX([it.x, it.z], [x, z], p, q))) return -1;
      const g = M.ground(x, z, -1e9), key = g.key, zn = M.zones.at(x, z);
      if (Math.abs(g.y - y0) > 0.6 || /water|sand/.test(key) || (zn && /^(pitch|track|construction|parking)$/.test(zn.a.kind)) || M.cuts?.clears(x, z, 1)) return -1;
      if (g.st && g.st.e.cls !== 'walk' && !M.L.band(x, z)) return -1;
      let cost = SOFT.test(key) ? 1 : 0;
      let edge = 0;
      for (const q of segs) {
        const e = q.e, h = e.line.probe(q.k, x, z);
        if (h.d > e.hw + 7) continue;
        const [hx, hz] = e.line.pt(h.s), d = gap(x, z, fx, fz, hw, hl, hx, hz);
        if (e.cls !== 'walk' || e.kind === 'steps') { if (d < e.hw + (e.cls === 'rail' ? 6 : 0.4)) return -1; }
        else if (e.kind === 'cycleway' || e.tags.footway === 'crossing') { if (d < e.hw + 0.1) return -1; }
        else if (d < Math.max(0.6, e.hw - 0.9)) return -1;
        else if (d < e.hw + 0.1) edge = 1;
      }
      cost += edge;
      return blocked(x + fx * 2.2, z + fz * 2.2, fx, fz, hw, hl) ? cost + 2 : cost;
    });
    return got.flatMap((p) => [p.u, p.v, p.turn]);
  };
}

export function paveBeside(M: Model, w: Walkways | undefined, racks: readonly Rack[], site: PadSite): PadSite {
  const list = racksFor.get(M), row = site.row;
  if (!w || !list || !row) return site;
  const R: Registry = ((w as Measured).racks = { baked: new Map(list.map((r) => [r[0], r])), held: new Map() });
  R.find = finder(M, w, R, site);
  for (const r of racks) {
    const it = r.it;
    if (r.painted || it.kind !== 'bike_rack' || !r.pieces.length || site.gone?.has(it)) continue;
    const f = R.baked.get(it.id), rows = joinRows(r.pieces);
    const same = f && Math.abs(f[1] - it.x) < 0.05 && Math.abs(f[2] - it.z) < 0.05 && Math.abs(f[3] - shapeOf(it.yaw, rows)) <= 1;
    R.held.set(it.id, { it, rows, fit: same ? f : undefined, found: [] });
  }
  for (const r of racks) {
    if (!R.held.has(r.it.id)) continue;
    const { n, moped } = row(r.it);
    if (!n) continue;
    const l = placesOf(w, r.it, moped)!, { hw, hl } = moped ? FRAME.moped : FRAME.bike;
    for (let i = 0; i + 2 < l.length && i < n * 3; i += 3) {
      const box = boxOf({ u: l[i], v: l[i + 1], turn: l[i + 2] }, hw, hl);
      r.pieces.push({ core: box, all: box });
    }
  }
  return { ...site, row: (it) => (R.held.has(it.id) ? { n: 0, moped: false } : row(it)) };
}
