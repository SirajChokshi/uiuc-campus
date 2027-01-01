import { heldIn, roomsIn } from '../../core/intrusion.ts';
import type { Physics, RAPIER } from '../../core/physics.ts';
import { Yielding, reaches, vacancyOf, type Free } from '../../core/vacancy.ts';
import type { Inst } from './bake.ts';
import type { Barrier, Item } from './props.ts';

const WIDEST = 8;
const EDGE = 0.3;
const REACH = 20;
const STAYS = new Set<string>(['manhole', 'utility_pole']);

export type Owner = Item | Barrier;
export type Size = number | readonly number[];
const extent = (s: Size) => (typeof s === 'number' ? s : Math.max(...s));
type Copy = Inst & { away?: boolean };
type Stretch = { a: readonly number[]; b: readonly number[] };

export class Gone {
  items = new Set<string>();
  fences = new Map<string, Stretch[]>();
  clear() { this.items.clear(); this.fences.clear(); }
  stretch(F: Barrier, v: Free, x: number, y: number, z: number) {
    let l = this.fences.get(F.id);
    if (!l) {
      l = [];
      for (let k = 1; k < F.pts.length; k++) if (beside(v, F.pts[k - 1], F.pts[k]) && mostlyIn(v, F.pts[k - 1], F.pts[k], y, Math.max(1, F.h))) l.push({ a: F.pts[k - 1], b: F.pts[k] });
      this.fences.set(F.id, l);
    }
    return l.some((q) => along(q, x, z));
  }
}

const gapTo = ({ a, b }: Stretch, x: number, z: number) => {
  const dx = b[0] - a[0], dz = b[1] - a[1], L = dx * dx + dz * dz || 1, t = ((x - a[0]) * dx + (z - a[1]) * dz) / L;
  return t < 0 || t > 1 ? Infinity : Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t);
};
const along = (q: Stretch, x: number, z: number) => gapTo(q, x, z) < 0.5;
const beside = ({ box: q }: Free, a: readonly number[], b: readonly number[]) => Math.max(a[0], b[0]) >= q[0] && Math.min(a[0], b[0]) <= q[3] && Math.max(a[1], b[1]) >= q[2] && Math.min(a[1], b[1]) <= q[5];
function mostlyIn(v: Free, a: readonly number[], b: readonly number[], y: number, h: number) {
  const n = Math.min(40, Math.max(2, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.5)));
  let k = 0;
  const pad = roomsIn(v) && !heldIn(v) ? 0 : 1;
  for (let i = 0; i < n; i++) { const t = (i + 0.5) / n; if (reaches(v, a[0] + (b[0] - a[0]) * t, y - pad, a[1] + (b[1] - a[1]) * t, h + 2 * pad)) k++; }
  return k * 2 >= n && (1 - k / n) * Math.hypot(b[0] - a[0], b[1] - a[1]) <= REACH / 4;
}

export function propOut(v: Free, it: Item, size: Size) {
  const [w, up, d] = typeof size === 'number' ? [size, size, size] : size, most = Math.max(w, up, d);
  if (STAYS.has(it.kind)) return false;
  if (!it.fixed) return most <= WIDEST && reaches(v, it.x, it.y, it.z, Math.max(1, most));
  const R = roomsIn(v);
  if (R) {
    const H = heldIn(v);
    if (H && propOut(H, it, size)) return true;
    return most <= 4 && Math.min(w, d) >= 0.5 && R.deep(it.x, it.y, it.z, Math.max(1, up), 0.75);
  }
  const q = v.at(it.x, it.y, it.z, Math.max(1, up), EDGE);
  if (!q?.open) return false;
  const b = q.box;
  return up <= Math.max(WIDEST, b[4] - b[1]) && Math.max(w, d) <= Math.max(WIDEST, Math.hypot(b[3] - b[0], b[5] - b[2]) + 1);
}

export class Away<O extends Copy> {
  private hid: O[] = [];
  left: ReadonlySet<string> = new Set();
  private hide: (o: O, away: boolean) => void;
  constructor(hide: (o: O, away: boolean) => void = (o, away) => { o.away = away; }) { this.hide = hide; }
  set(v: Free | null, near: (x: number, z: number, r: number) => Iterable<O>, owner: (o: O) => Owner | undefined, size: (o: O) => Size, gone: Gone) {
    let changed = this.hid.length > 0;
    for (const o of this.hid) this.hide(o, false);
    this.hid = []; this.left = v ? gone.items : new Set();
    if (!v) return changed;
    const b = v.bounds, x = (b.minX + b.maxX) / 2, z = (b.minZ + b.maxZ) / 2, R = Math.max(b.maxX - x, b.maxZ - z);
    const take = (o: O) => { if (!o.away) { this.hide(o, true); this.hid.push(o); changed = true; } };
    const byItem = new Map<Item, O[]>();
    for (const o of near(x, z, R + REACH)) {
      const it = owner(o);
      if (!it) continue;
      if ('pts' in it) { if (gone.stretch(it, v, o.x, o.y, o.z)) take(o); continue; }
      const l = byItem.get(it);
      if (l) l.push(o); else byItem.set(it, [o]);
    }
    const rooms = roomsIn(v);
    for (const [it, l] of byItem) if (propOut(v, it, l.map(size).reduce((m, n) => (extent(n) > extent(m) ? n : m))) || (rooms && !it.fixed && l.length > 1 && !STAYS.has(it.kind) && l.some((o) => rooms.holds(o.x, o.y, o.z, 1)))) { l.forEach(take); gone.items.add(it.id); }
    return changed;
  }
}

export function colliderOut(c: RAPIER.Collider, id: string | undefined, gone: Gone) {
  if (!id) return false;
  if (gone.items.has(id)) return true;
  const l = gone.fences.get(id);
  if (!l?.length) return false;
  const p = c.translation();
  return l.some((q) => along(q, p.x, p.z));
}

interface Giver { vacate(v: Free | null, gone: Gone): void }
interface Solids { standing(): Iterable<RAPIER.Collider[]>; made: (list: RAPIER.Collider[]) => void }

export function giveWay(ctx: { physics: Physics }, cols: Solids, givers: (Giver | undefined)[]) {
  const V = vacancyOf(ctx), gone = new Gone();
  const Y = new Yielding((c) => colliderOut(c, ctx.physics.tagOf(c)?.id, gone));
  cols.made = (list) => { if (V.now) Y.take(list); };
  V.watch((v) => {
    Y.give(); gone.clear();
    for (const g of givers) g?.vacate(v, gone);
    if (v) for (const l of cols.standing()) cols.made(l);
  });
}

export class Dimmed<L extends { x: number; y: number; z: number }> {
  private lit = new Map<L, (() => void) | undefined>();
  private free: Free | null = null;
  private light: (l: L) => (() => void) | undefined;
  constructor(light: (l: L) => (() => void) | undefined) { this.light = light; }
  private within(l: L) { return !!this.free?.has(l.x, l.y, l.z); }
  add = (l: L) => { this.lit.set(l, this.within(l) ? undefined : this.light(l)); };
  vacate(v: Free | null) {
    this.free = v;
    for (const [l, off] of this.lit) {
      if (this.within(l)) { off?.(); this.lit.set(l, undefined); } else if (!off) this.lit.set(l, this.light(l));
    }
  }
}

export class Follow<I extends { id: string }> {
  private all = new Set<I>();
  private gone: ReadonlySet<string> = new Set();
  private off: (it: I) => void;
  private on: (it: I) => void;
  constructor(off: (it: I) => void, on: (it: I) => void) { this.off = off; this.on = on; }
  add(it: I) { this.all.add(it); }
  dark(it: I) { return this.gone.has(it.id); }
  vacate(_v: Free | null, gone: Gone) {
    const was = this.gone;
    this.gone = new Set(gone.items);
    for (const it of this.all) {
      const now = this.gone.has(it.id);
      if (now !== was.has(it.id)) (now ? this.off : this.on)(it);
    }
  }
}
