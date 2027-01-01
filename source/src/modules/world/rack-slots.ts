import type { AssetEntry } from '../../core/assets.ts';
import type { Inst } from './bake.ts';
import { colliderOf } from './build-props.ts';
import type { Solid } from './library.ts';
import type { Model } from './model.ts';
import { marksOf, type Mark } from './models.ts';
import type { Item } from './props.ts';
import { isShare, isWave } from './traits.ts';
import { clamp } from './util.ts';

const BIKE_W = 0.32, BIKE_L = 0.9;
export interface Rect { u0: number; u1: number; v0: number; v1: number }
export interface Piece { core: Rect; all: Rect }
export interface Rack { it: Item; pieces: Piece[]; painted: boolean }

type Slot = { u: number; v: number; yaw: number };
type Copy = Inst & { p: { anchors: Map<string, number[]>; yaws: Map<string, number> } };

const SLOT = /^anchor_bike(_|$)/;
const isRack = (it: Item) => it.kind === 'bike_rack' || it.kind === 'bike_shelter';
const rect = (u: number, v: number, w: number, d: number): Rect => ({ u0: u - w / 2, u1: u + w / 2, v0: v - d / 2, v1: v + d / 2 });
export const union = (a: Rect, b: Rect): Rect => ({ u0: Math.min(a.u0, b.u0), u1: Math.max(a.u1, b.u1), v0: Math.min(a.v0, b.v0), v1: Math.max(a.v1, b.v1) });
function bikeRect(q: Slot): Rect {
  const c = Math.abs(Math.cos(q.yaw)), s = Math.abs(Math.sin(q.yaw));
  return rect(q.u, q.v, 2 * (c * BIKE_W + s * BIKE_L), 2 * (c * BIKE_L + s * BIKE_W));
}

function guessed(r: Rect): Slot[] {
  const w = r.u1 - r.u0, d = r.v1 - r.v0, u = (r.u0 + r.u1) / 2, v = (r.v0 + r.v1) / 2;
  if (Math.max(w, d) < 1.1) {
    const along = w >= d;
    return [-1, 1].map((k) => (along ? { u, v: v + k * 0.22, yaw: (k * Math.PI) / 2 } : { u: u + k * 0.22, v, yaw: k > 0 ? 0 : Math.PI }));
  }
  const along = w >= d, len = along ? w : d, n = clamp(Math.round(len / 0.9), 1, 24), out: Slot[] = [];
  for (let i = 0; i < n; i++) {
    const t = ((i + 0.5) / n - 0.5) * len, flip = i % 2 ? Math.PI : 0;
    out.push(along ? { u: u + t, v, yaw: flip } : { u, v: v + t, yaw: Math.PI / 2 + flip });
  }
  return out;
}

function plainSlots(it: Item, civic: boolean): { core: Rect; slots: Slot[]; painted: boolean } {
  const n = it.size ?? 4, t = it.src?.tags;
  if (isShare(it.src)) return { core: rect(0, 0, 3.5, 2.1), painted: true, slots: [-1.25, -0.62, 0, 0.62, 1.25].map((u) => ({ u, v: -0.1, yaw: Math.PI })) };
  const core = rect(0, 0, n * 0.9, 0.7), type = t?.bicycle_parking ?? '';
  const hoop = !isWave(t) && !(civic && /grill|rack|grid/.test(type));
  return { core, painted: false, slots: Array.from({ length: n }, (_, i) => ({ u: (i - (n - 1) / 2) * 0.9 + (hoop ? (i % 2 ? -0.2 : 0.2) : 0), v: 0, yaw: i % 2 ? Math.PI : 0 })) };
}

function solidRect(list: readonly Solid[]): Rect | undefined {
  let r: Rect | undefined;
  for (const q of list) {
    if (q.y - q.h / 2 >= 1.8) continue;
    const o = q.round ? rect(q.x, q.z, q.w * 2, q.w * 2) : rect(q.x, q.z, q.w, q.d);
    r = r ? union(r, o) : o;
  }
  return r;
}

function authored(e: AssetEntry, p: Copy['p'] | undefined, core: Rect): Slot[] {
  const listed = [...marksOf(e)].filter(([n]) => SLOT.test(n));
  const marks: Mark[] = listed.length ? listed.map(([, m]) => m)
    : [...(p?.anchors ?? [])].filter(([n]) => SLOT.test(n)).map(([n, a]) => ({ at: [a[0], a[1], a[2]], yaw: p!.yaws.get(n) || undefined }));
  const mu = (core.u0 + core.u1) / 2, mv = (core.v0 + core.v1) / 2, long = core.u1 - core.u0 >= core.v1 - core.v0;
  return marks.filter((m) => m.at[1] < 0.6).map(({ at: [u, , v], yaw }) => {
    if (yaw !== undefined) return { u, v, yaw };
    const du = u - mu, dv = v - mv;
    if (Math.abs(dv) > (core.v1 - core.v0) / 2 - 0.05 && long) return { u, v, yaw: dv > 0 ? 0 : Math.PI };
    if (Math.abs(du) > (core.u1 - core.u0) / 2 - 0.05 && !long) return { u, v, yaw: du > 0 ? Math.PI / 2 : -Math.PI / 2 };
    return { u, v, yaw: Math.max(core.u1 - core.u0, core.v1 - core.v0) < 1.1 ? (long ? Math.PI / 2 : 0) : long ? 0 : Math.PI / 2 };
  });
}

const rectIn = (turn: number, du: number, dv: number, r: Rect): Rect => {
  const c = Math.cos(turn), s = Math.sin(turn), out = { u0: Infinity, u1: -Infinity, v0: Infinity, v1: -Infinity };
  for (const u of [r.u0, r.u1]) for (const v of [r.v0, r.v1]) {
    const a = du + u * c + v * s, b = dv - u * s + v * c;
    out.u0 = Math.min(out.u0, a); out.u1 = Math.max(out.u1, a); out.v0 = Math.min(out.v0, b); out.v1 = Math.max(out.v1, b);
  }
  return out;
};

export class RackSlots {
  racks: Rack[] = [];
  private copies = new Map<Item, Copy[]>();

  lift(it: Item, by: number) { for (const o of this.copies.get(it) ?? []) o.y += by; }

  collect<P extends Copy['p']>(M: Model, copies: readonly Copy[], models: ReadonlyMap<string, P[]>, get: (id: string) => AssetEntry | undefined, solids: (it: Item) => readonly Solid[] | undefined, shapeOf: (e: AssetEntry, exact: boolean) => Solid[]) {
    const of = new Map<object, AssetEntry>(), drawn = this.copies;
    for (const [id, [p]] of models) { const e = p && get(id); if (e) of.set(p, e); }
    for (const o of copies) {
      const it = o.owner as Item | undefined;
      if (it && isRack(it) && !it.fixed && !it.off && of.has(o.p)) { const l = drawn.get(it); if (l) l.push(o); else drawn.set(it, [o]); }
    }
    const shapes = new Map<AssetEntry, { core: Rect; slots: Slot[]; painted: boolean }>();
    const shape = (e: AssetEntry, p: Copy['p'] | undefined, it: Item) => {
      let q = shapes.get(e);
      if (q) return q;
      const size = e.scale?.size_m ?? [3, 1, 0.7], own = solidRect(shapeOf(e, false)) ?? solidRect(shapeOf(e, true)), whole = rect(0, 0, size[0], size[2]);
      const tagged = it.kind === 'bike_rack' && !!e.tags?.some((t) => t === 'bikeshare' || t === 'bike_share');
      const core = tagged || it.kind === 'bike_shelter' ? (own ? union(own, whole) : whole) : own ?? whole;
      let slots = authored(e, p, core);
      if (!slots.length) slots = guessed(core);
      shapes.set(e, (q = { core, slots, painted: tagged }));
      return q;
    };
    for (const it of M.F.items) {
      if (!isRack(it) || it.fixed || it.off) continue;
      const list = drawn.get(it), c = Math.cos(it.yaw), s = Math.sin(it.yaw);
      const usual = colliderOf(it), fallback = usual && (usual.length === 2 ? rect(0, 0, usual[0] * 2, usual[0] * 2) : rect(0, 0, usual[0], usual[2]));
      if (!list?.length) {
        if (it.kind !== 'bike_rack') continue;
        const q = plainSlots(it, !!M.input.civic);
        this.racks.push({ it, pieces: [{ core: q.core, all: q.slots.reduce((r, k) => union(r, bikeRect(k)), q.core) }], painted: q.painted });
        continue;
      }
      const pieces: Piece[] = [];
      let painted = false;
      for (const o of list) {
        const q = shape(of.get(o.p)!, o.p, it), dx = o.x - it.x, dz = o.z - it.z, du = dx * c - dz * s, dv = dx * s + dz * c;
        const turn = Math.atan2(o.s, o.c) - it.yaw, tc = Math.cos(turn), ts = Math.sin(turn), kx = o.sx, kz = o.sz ?? 1;
        const core = rectIn(turn, du, dv, { u0: q.core.u0 * kx, u1: q.core.u1 * kx, v0: q.core.v0 * kz, v1: q.core.v1 * kz });
        let all = core;
        for (const k of q.slots) {
          const u = k.u * kx, v = k.v * kz;
          all = union(all, bikeRect({ u: du + u * tc + v * ts, v: dv - u * ts + v * tc, yaw: k.yaw + turn }));
        }
        pieces.push({ core, all }); painted ||= q.painted;
      }
      const held = solids(it);
      if (!painted && it.kind === 'bike_rack') {
        const kept = held ? solidRect(held) : fallback;
        if (kept && (!held || list.length === 1)) pieces.push({ core: kept, all: kept });
      }
      this.racks.push({ it, pieces, painted });
    }
    return this;
  }
}
