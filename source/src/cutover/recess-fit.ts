

import type { RAPIER } from '../core/physics.ts';
import type { Any } from './api.ts';

export interface Held {
  cells: { i: number; layer: number; cell: Any }[];
  bases: number[][];
  live(i: number): boolean;
  pieces(i: number): { ni: number; f: Float32Array; u: Uint32Array; offI: Uint8Array }[];
}
export interface Physics {
  R: { ColliderDesc: Any };
  world: { forEachCollider(f: (c: RAPIER.Collider) => void): void };
  tagOf(c: RAPIER.Collider): { kind: string; id?: string } | undefined;
  addStatic(d: Any, tag: { kind: string; id?: string }): RAPIER.Collider;
  remove(c: RAPIER.Collider): void;
}

export const FIXED = new Set(['dumpster', 'grease', 'pallets', 'condenser', 'newsbox', 'transformer', 'cabinet']);
const TREES = new Set(['near', 'mid', 'far', 'impostor']);
const WHOLE = ['near', 'far', 'impostor'];
const FAR = 60, NEAR = 24;
const SHIFT = 2.5, STILL = 0.08;
const SAME = 0.3;
const CARRY = 30;
const URN = { r: 0.42, h: 0.7, up: 0.28 };
const BUCKET = 128;

interface Spot { x: number; y: number; z: number; yaw: number; kind: string; model: string }
interface Shape { off: [number, number]; half: [number, number, number]; groups: number }
interface Cell { i: number; x: number; z: number; h: number; what: 'tree' | 'urn' | 'clutter'; tier: string; n: number }

const key = (i: number, j: number) => (i + 4096) * 8192 + (j + 4096);
const gap = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);

export function pair<A extends { x: number; z: number }, B extends { x: number; z: number }>(a: A[], b: B[], most: number, alike: (p: A, q: B) => boolean = () => true) {
  const grid = new Map<number, B[]>();
  for (const q of b) { const k = key(Math.floor(q.x / most), Math.floor(q.z / most)), l = grid.get(k); if (l) l.push(q); else grid.set(k, [q]); }
  const all: [number, A, B][] = [];
  for (const p of a) {
    const i = Math.floor(p.x / most), j = Math.floor(p.z / most);
    for (let u = -1; u <= 1; u++) for (let v = -1; v <= 1; v++) for (const q of grid.get(key(i + u, j + v)) ?? []) {
      const d = gap(p, q);
      if (d <= most && alike(p, q)) all.push([d, p, q]);
    }
  }
  all.sort((m, n) => m[0] - n[0]);
  const got = new Map<A, B>(), used = new Set<B>();
  for (const [, p, q] of all) if (!got.has(p) && !used.has(q)) { got.set(p, q); used.add(q); }
  return { got, used };
}

export class Fitter {
  readonly stats = { trees: 0, urnsAdded: 0, urnsDropped: 0, clutterMoved: 0, clutterDropped: 0, passes: 0, ms: 0, total: 0, off: [] as string[] };
  private P: Held;
  private ph: Physics;
  private kinds = new Map<number, string>();
  private cells = new Map<number, Cell[]>();
  private has = { tree: false, urn: false, clutter: false };
  private seen = new Map<number, Spot[]>();
  private done = new WeakSet<RAPIER.Collider>();
  private mine = new Map<string, RAPIER.Collider>();
  private carried = new Map<string, { to: Spot; shape: Shape }>();
  private gone = new Set<string>();
  private held = new WeakSet<RAPIER.Collider>();
  private tiers = new Set<string>();
  private added = new Set<string>();
  private taken = new Set<string>();
  private shapes = new Map<string, Shape>();
  private names = new Map<number, string>();
  private free: (x: number, y: number, z: number) => boolean;

  constructor(layers: Any[], P: Held, ph: Physics, models: Map<string, string>, free: (x: number, y: number, z: number) => boolean = () => true) {
    this.P = P; this.ph = ph; this.free = free;
    const what = new Map<number, 'tree' | 'furn'>();
    layers.forEach((L, li) => {
      const base = P.bases[li]?.[1] ?? 0, trees = !!L.trees || /trees/.test(L.name ?? ''), furn = /furn/.test(L.name ?? '');
      if (!trees && !furn) return;
      what.set(li, trees ? 'tree' : 'furn');
      (L.models ?? []).forEach((m: Any, i: number) => {
        const n: string = m?.name ?? '';
        if (trees) { if (n === 'urn') { this.kinds.set(base + i, 'urn'); this.has.urn = true; } else if (!/:cast$/.test(n)) this.kinds.set(base + i, 'tree'); }
        else { const k = models.get(n); if (k) { this.kinds.set(base + i, k); this.names.set(base + i, n); this.has.clutter = true; } }
      });
    });
    for (const { i, layer, cell } of P.cells) {
      const w = what.get(layer);
      if (!w || !(cell.insts > 0)) continue;
      const kind = w === 'furn' ? (cell.tier === 'close' ? 'clutter' : null) : TREES.has(cell.tier) ? 'tree' : cell.tier === 'plants-all' ? 'urn' : null;
      if (!kind || (kind !== 'tree' && !this.has[kind])) continue;
      if (kind === 'tree') { this.has.tree = true; this.tiers.add(cell.tier); }
      const c: Cell = { i, x: cell.x, z: cell.cz ?? cell.z, h: (cell.size ?? 128) / 2, what: kind, tier: cell.tier, n: cell.insts };
      for (let u = Math.floor((c.x - c.h) / BUCKET); u <= Math.floor((c.x + c.h - 0.01) / BUCKET); u++) for (let v = Math.floor((c.z - c.h) / BUCKET); v <= Math.floor((c.z + c.h - 0.01) / BUCKET); v++) {
        const k = key(u, v), l = this.cells.get(k);
        if (l) l.push(c); else this.cells.set(k, [c]);
      }
    }
  }

  private around(x: number, z: number, r: number, what: Cell['what']) {
    const out = new Set<Cell>();
    for (let u = Math.floor((x - r) / BUCKET); u <= Math.floor((x + r) / BUCKET); u++) for (let v = Math.floor((z - r) / BUCKET); v <= Math.floor((z + r) / BUCKET); v++)
      for (const c of this.cells.get(key(u, v)) ?? []) if (c.what === what && Math.abs(c.x - x) < c.h + r && Math.abs(c.z - z) < c.h + r) out.add(c);
    return [...out];
  }

  private read(c: Cell): Spot[] | null {
    if (!this.P.live(c.i)) return null;
    let l = this.seen.get(c.i);
    if (l) return l;
    const parts = this.P.pieces(c.i);
    if (parts.reduce((n, p) => n + p.ni, 0) < c.n) return null;
    l = [];
    for (const p of parts) {
      const f = new Float32Array(p.u.buffer, p.u.byteOffset, p.u.length);
      for (let k = 0; k < p.ni; k++) {
        const t = k * 16, kind = this.kinds.get(p.u[t + 12]);
        if (!kind || (c.what !== 'clutter' && kind !== c.what) || (c.what === 'clutter' && f[t + 14] > 0)) continue;
        l.push({ x: f[t + 3], y: f[t + 7], z: f[t + 11], yaw: Math.atan2(f[t + 2], f[t + 10]), kind, model: this.names.get(p.u[t + 12]) ?? '' });
      }
    }
    this.seen.set(c.i, l);
    return l;
  }

  private drawn(x: number, z: number, r: number, what: Cell['what']) {
    const spots: Spot[] = [], late: Cell[] = [], once = new Set<number>();
    const over = (c: Cell, px: number, pz: number, m: number) => Math.abs(c.x - px) <= c.h + m && Math.abs(c.z - pz) <= c.h + m;
    for (const c of this.around(x, z, r + 1, what)) {
      const l = this.read(c);
      if (!l) { late.push(c); continue; }
      for (const s of l) {
        if (Math.abs(s.x - x) > r || Math.abs(s.z - z) > r) continue;
        if (what === 'tree') {
          const k = key(Math.round(s.x * 5) & 4095, Math.round(s.z * 5) & 4095);
          if (once.has(k)) continue;
          once.add(k);
        }
        spots.push(s);
      }
    }
    const known = (px: number, pz: number, m = 0) => {
      if (!late.some((c) => over(c, px, pz, m))) return true;
      return what === 'tree' && WHOLE.some((t) => this.tiers.has(t) && !late.some((c) => c.tier === t && over(c, px, pz, m)));
    };
    return { spots, known };
  }

  private shape(c: RAPIER.Collider, x: number, z: number): Shape {
    const h = c.halfExtents()!, r = c.rotation(), was = 2 * Math.atan2(r.y, r.w), p = c.translation();
    const co = Math.cos(was), si = Math.sin(was), dx = p.x - x, dz = p.z - z;
    return { off: [dx * co - dz * si, dx * si + dz * co], half: [h.x, h.y, h.z], groups: c.collisionGroups() };
  }

  private stand(id: string, s: Spot, { off: [lx, lz], half: [hx, hy, hz], groups }: Shape) {
    const co = Math.cos(s.yaw), si = Math.sin(s.yaw);
    const d = this.ph.R.ColliderDesc.cuboid(hx, hy, hz).setTranslation(s.x + lx * co + lz * si, s.y + hy - 0.3, s.z - lx * si + lz * co).setRotation({ x: 0, y: Math.sin(s.yaw / 2), z: 0, w: Math.cos(s.yaw / 2) });
    const c = this.ph.addStatic(d, { kind: s.kind, id: `streetlife:${Math.round(s.x * 10)},${Math.round(s.z * 10)}` });
    c.setCollisionGroups(groups);
    this.mine.set(id, c);
  }

  fit(x: number, z: number): boolean {
    const t0 = performance.now(), ph = this.ph;
    const trees: { c: RAPIER.Collider; x: number; y: number; z: number }[] = [], urns: typeof trees = [], others: typeof trees = [];
    const clutter: { c: RAPIER.Collider; x: number; y: number; z: number; kind: string }[] = [];
    const own = new Set(this.mine.values());
    ph.world.forEachCollider((c) => {
      const tag = ph.tagOf(c);
      if (!tag || !(tag.kind === 'tree' || tag.kind === 'urn' || FIXED.has(tag.kind)) || own.has(c)) return;
      const p = c.translation();
      if (Math.abs(p.x - x) > FAR + SHIFT || Math.abs(p.z - z) > FAR + SHIFT) return;
      const e = { c, x: p.x, y: p.y, z: p.z };
      if (tag.kind === 'tree') { if (tag.id) trees.push(e); }
      else if (tag.kind === 'urn') urns.push(e);
      else if (tag.id?.startsWith('streetlife:')) {
        if (!FIXED.has(tag.kind)) return;
        const [a, b] = tag.id.slice(11).split(',');
        clutter.push({ c, x: +a / 10, y: p.y, z: +b / 10, kind: tag.kind });
      } else if (tag.kind === 'dumpster') others.push(e);
    });
    let changed = false;
    const off = (c: RAPIER.Collider) => {
      if (!c.isEnabled()) return;
      c.setEnabled(false); this.held.add(c); changed = true;
      const p = c.translation(), name = ph.tagOf(c)?.id ?? `${ph.tagOf(c)?.kind}@${p.x.toFixed(1)},${p.z.toFixed(1)}`;
      if (this.stats.off.length < 200 && !this.stats.off.includes(name)) this.stats.off.push(name);
    };
    const back = (c: RAPIER.Collider) => { if (!this.held.delete(c)) return false; c.setEnabled(true); changed = true; return true; };
    const drop = (c: RAPIER.Collider) => { this.done.add(c); off(c); };
    const move = (c: RAPIER.Collider, to: { x: number; y: number; z: number }) => { c.setTranslation(to); changed = true; };

    if (this.has.tree && trees.some((t) => !this.done.has(t.c))) {
      const D = this.drawn(x, z, FAR + 2 * SHIFT, 'tree');
      const { got } = pair(trees, D.spots, SHIFT);
      for (const [t, s] of got) {
        if (this.done.has(t.c) || Math.abs(t.x - x) > FAR || Math.abs(t.z - z) > FAR) continue;
        const still = gap(t, s) < STILL;
        if (!still && !D.known(t.x, t.z, 2 * SHIFT)) continue;
        this.done.add(t.c);
        if (still) continue;
        move(t.c, { x: s.x, y: t.y, z: s.z });
        this.stats.trees++;
      }
    }

    if (this.has.urn) {
      const D = this.drawn(x, z, FAR + 2 * SHIFT, 'urn'), { got, used } = pair(urns, D.spots, SAME);
      for (const u of urns) {
        if (Math.abs(u.x - x) > FAR || Math.abs(u.z - z) > FAR) continue;
        if (got.has(u)) { if (back(u.c)) { this.done.delete(u.c); this.stats.urnsDropped--; } }
        else if (this.done.has(u.c)) off(u.c);
        else if (D.known(u.x, u.z, SAME)) { drop(u.c); this.stats.urnsDropped++; }
      }
      for (const s of D.spots) {
        const k = `${s.x},${s.z}`;
        if (used.has(s) || this.mine.has(k) || Math.abs(s.x - x) > FAR || Math.abs(s.z - z) > FAR) continue;
        this.mine.set(k, ph.addStatic(ph.R.ColliderDesc.cylinder(URN.h, URN.r).setTranslation(s.x, s.y + URN.up, s.z), { kind: 'urn' }));
        if (!this.added.has(k)) { this.added.add(k); this.stats.urnsAdded++; }
        changed = true;
      }
    }

    for (const q of clutter) {
      const id = ph.tagOf(q.c)!.id!, was = this.carried.get(id);
      if (was) drop(q.c);
      else if (this.gone.has(id)) off(q.c);
      if (was && !this.mine.has(id)) { this.stand(id, was.to, was.shape); changed = true; }
    }
    const inside = (q: { x: number; z: number }) => Math.abs(q.x - x) < NEAR && Math.abs(q.z - z) < NEAR;
    if (this.has.clutter && clutter.some((q) => !this.done.has(q.c) && inside(q))) {
      const D = this.drawn(x, z, NEAR + CARRY + 1, 'clutter'), same = (a: { kind: string }, b: { kind: string }) => a.kind === b.kind;
      const { got, used } = pair(clutter, D.spots, SAME, same);
      for (const [q, s] of got) {
        const id = ph.tagOf(q.c)!.id!;
        if (this.gone.delete(id)) { this.stats.clutterDropped--; back(q.c); }
        if (!this.shapes.has(s.model)) this.shapes.set(s.model, this.shape(q.c, s.x, s.z));
      }
      const lost = clutter.filter((q) => !got.has(q) && !this.done.has(q.c) && inside(q) && D.known(q.x, q.z, 1));
      const spare = D.spots.filter((s) => !used.has(s) && !this.taken.has(`${s.x},${s.z}`) && !others.some((o) => gap(o, s) < 1.5));
      if (lost.length && lost.length <= Math.max(4, got.size / 2)) {
        const moved = pair(lost, spare, CARRY, same);
        for (const q of lost) {
          const s = moved.got.get(q), c = q.c, id = ph.tagOf(c)!.id!;
          if (!s) { off(c); if (!this.gone.has(id)) { this.gone.add(id); this.stats.clutterDropped++; } continue; }
          if (this.gone.delete(id)) this.stats.clutterDropped--;
          drop(c);
          const shape = this.shapes.get(s.model) ?? this.shape(q.c, q.x, q.z);
          this.carried.set(id, { to: s, shape }); this.taken.add(`${s.x},${s.z}`);
          this.stand(id, s, shape);
          this.stats.clutterMoved++;
        }
      }
    }

    for (const [k, c] of this.mine) {
      const p = c.translation();
      if (Math.abs(p.x - x) > FAR + 120 || Math.abs(p.z - z) > FAR + 120) { ph.remove(c); this.mine.delete(k); continue; }
      const on = this.free(p.x, p.y, p.z);
      if (c.isEnabled() !== on) { c.setEnabled(on); changed = true; }
    }
    const ms = performance.now() - t0;
    this.stats.passes++; this.stats.total += ms; this.stats.ms = Math.max(this.stats.ms, ms);
    return changed;
  }
}
