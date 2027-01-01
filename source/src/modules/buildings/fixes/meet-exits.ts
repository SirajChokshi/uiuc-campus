
import type { AssetEntry } from '../../../core/assets.ts';
import type { Entrance, XZ } from '../../../core/data.ts';
import { yawForward } from '../../../core/geo.ts';
import { hardGrounds, quadsOutline } from '../../../core/hard-ground.ts';
import type { City, Door, Model, Run, Wall } from '../model.ts';
import { owned } from '../sites/_owned.ts';

export const NEAR = 0.4, MOST = 3;
const DEEP = 2.5;
const LEFT = 0.3;
const FIXED = /^(garage|porch|portico|store)$/;

interface Way { at: XZ; yaw: number; y: number; from?: XZ; width: number }
const ways = new WeakMap<City, Map<string, Way[]>>();

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Obj) : {});
const list = (v: unknown): Obj[] => (Array.isArray(v) ? v.map(obj) : []);
const fin = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const pts = (v: unknown, n: number): v is number[] => Array.isArray(v) && v.length === n && v.every(fin);
const spot = (v: unknown): v is number[] => pts(v, 2) || pts(v, 3);
const gap = (a: XZ, b: XZ) => Math.hypot(a[0] - b[0], a[1] - b[1]);

export function noteExits(city: City, entries: Iterable<AssetEntry>) {
  const all = new Map<string, Way[]>(), given = [...entries], modelled = new Set<unknown>();
  for (const e of given) if (e?.category === 'heroes') {
    const h = obj(e.extra?.hero);
    for (const id of [...(Array.isArray(h.buildings) ? h.buildings : []), obj(h.inset).building]) modelled.add(id);
  }
  for (const e of given) {
    const s = e?.category === 'interiors' ? obj(e.extra?.interior) : {};
    const o = s.origin, id = typeof s.buildingId === 'string' ? s.buildingId : '';
    if (!id || !pts(o, 3) || s.doors === 'inner' || !city.models.has(id) || modelled.has(id)) continue;
    const sh = obj(s.portal).shift;
    if (pts(sh, 3) && Math.hypot(sh[0], sh[1], sh[2]) > 0.5) continue;
    const W = (p: number[]): XZ => [o[0] + p[0], o[2] + p[p.length - 1]];
    const levels = new Map(list(s.levels).map((l) => [l.level, fin(l.y) ? l.y : 0]));
    for (const x of list(s.exits)) {
      if (!spot(x.at)) continue;
      const p = obj(x.portal), at = W(x.at), inside = obj(x.inside).at;
      const mid: XZ = pts(p.at, 3) && gap([p.at[0], p.at[2]], at) <= 3 ? [p.at[0], p.at[2]] : at;
      let yaw = fin(p.yaw) ? p.yaw : fin(x.yaw) ? x.yaw : NaN;
      if (!fin(yaw) && spot(inside)) { const q = W(inside); if (gap(q, at) > 0.1) yaw = Math.atan2(q[0] - at[0], q[1] - at[1]); }
      if (!fin(yaw)) continue;
      const y = x.at.length === 3 ? x.at[1] : fin(x.y) ? x.y : levels.get(x.level ?? 0) ?? 0, top = o[1] + (fin(s.lift) ? s.lift : 0) + y;
      if (top < city.groundY(mid[0], mid[1]) - 1) continue;
      const host = typeof x.buildingId === 'string' && city.models.has(x.buildingId) ? x.buildingId : id;
      const way: Way = { at: mid, yaw, y: top, width: fin(x.width) ? x.width : 1.6, ...(spot(x.replaces) && { from: W(x.replaces) }) };
      const l = all.get(host);
      if (l) l.push(way); else all.set(host, [way]);
    }
  }
  ways.set(city, all);
}

const along = (w: Wall, [x, z]: XZ) => (x - w.e.a[0]) * w.e.tx + (z - w.e.a[1]) * w.e.tz;
const out = (w: Wall, [x, z]: XZ) => (x - w.e.a[0]) * w.e.nx + (z - w.e.a[1]) * w.e.nz;

export function exitsFor(city: City, m: Model, ents: readonly Entrance[]): Map<Entrance, Way> | undefined {
  const mine = ways.get(city)?.get(m.id);
  if (!mine || m.b.landmark || m.terraces?.length || owned(m.id) || m.b.provenance?.status === 'fixture') return undefined;
  const pairs: { e: Entrance; w: Way; c: number }[] = [];
  const shops = m.shops.filter((t) => Array.isArray(t.at) && !Math.round(Number(t.level) || 0));
  const shop = (e: Entrance) => e.kind === 'storefront' || shops.some((t) => (!!e.name && e.name === t.name) || gap(t.at, e.at) < Math.max(4, (t.frontageWidth ?? 8) / 2 + 1));
  for (const w of mine) for (const e of ents) {
    if (shop(e)) continue;
    if (w.from) { if (gap(w.from, e.at) <= 2.2) pairs.push({ e, w, c: -10 }); continue; }
    const [fx, fz] = yawForward(w.yaw), [ex, ez] = yawForward(e.yaw), dx = e.at[0] - w.at[0], dz = e.at[1] - w.at[1];
    const a = dx * fx + dz * fz, s = Math.abs(dz * fx - dx * fz);
    if (fx * ex + fz * ez < 0.7 || a < -1.5 || a > 4 || s > MOST || Math.abs(w.y - city.groundY(e.at[0], e.at[1])) > 3) continue;
    pairs.push({ e, w, c: s + Math.abs(a) * 0.5 });
  }
  const got = new Map<Entrance, Way>(), used = new Set<Way>();
  for (const { e, w } of pairs.sort((p, q) => p.c - q.c)) if (!got.has(e) && !used.has(w)) { got.set(e, w); used.add(w); }
  return got.size ? got : undefined;
}

export const widthFor = (way: Way | undefined, dw: number) => (way && way.width > dw + 0.5 && way.width <= 3.2 ? way.width : dw);

export function meetExit(way: Way | undefined, w: Wall, r: Run, s: number, dw: number, half: number, kind: string, others: readonly Door[], ents: readonly Entrance[], src: Entrance): number {
  if (!way || w.arc || FIXED.test(kind) || w.fit?.portals.length) return s;
  const [fx, fz] = yawForward(way.yaw);
  if (fx * w.e.nx + fz * w.e.nz < 0.9 || Math.abs(out(w, way.at)) > DEEP) return s;
  const t = along(w, way.at), off = Math.abs(t - s);
  if (off <= NEAR || off > MOST) return s;
  if (Math.min(dw, way.width) / 2 + Math.max(dw, way.width) / 2 - 1 >= off) return s;
  const to = Math.min(r.s1 - half, Math.max(r.s0 + half, t));
  if (Math.abs(to - t) > LEFT) return s;
  if (w.taken.some(([a, b]) => to > a - dw / 2 - 0.5 && to < b + dw / 2 + 0.5)) return s;
  if (others.some((o) => o.wall === w && Math.abs(o.s - to) < (o.w + dw) / 2 + 0.4)) return s;
  if (ents.some((e) => e !== src && !others.some((o) => o.src === e) && Math.abs(out(w, e.at)) < 2 && Math.abs(along(w, e.at) - to) < dw + 0.4)) return s;
  return to;
}

const APPROACH = 3, BESIDE = 0.4;
const cleared = new Set<string>();

export function clearApproach(id: string, w: Wall, s: number, dw: number) {
  const e = w.e, P = (t: number, o: number): XZ => [e.a[0] + e.tx * t + e.nx * o, e.a[1] + e.tz * t + e.nz * o];
  const [x, z] = P(s, 0), key = `${id}:${x.toFixed(1)},${z.toFixed(1)}`, h = dw / 2 + BESIDE;
  if (cleared.has(key)) return;
  cleared.add(key);
  hardGrounds.add(quadsOutline([...P(s - h, 0), ...P(s + h, 0), ...P(s + h, APPROACH), ...P(s - h, APPROACH)]));
}
