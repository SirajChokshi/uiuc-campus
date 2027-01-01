import * as THREE from 'three/webgpu';
import type { AssetEntry } from '../../../core/assets.ts';
import { STALLED, waitAfter } from '../../../core/recovery.ts';
import type { Model, Piece } from '../authored.ts';
import { kitLevel } from '../kit/assemble.ts';
import { kitCost, type KitCost } from '../kit/format.ts';
import { Foresight, type Held, type Stock } from '../popin/foresight.ts';
import type { Drawable, Member, Roster } from '../roster.ts';
import { thinFor } from '../thinner.ts';
import { MIDDLE, type Budget } from './budget.ts';
import { thrift } from './thrift.ts';

export const triangles = (list: { geometry: THREE.BufferGeometry }[]) => list.reduce((s, p) => s + (p.geometry.index?.count ?? p.geometry.attributes.position.count) / 3, 0);

const UNDRAWN = 30;

class Residency {
  readonly seen = new Map<string, Held>();
  private R: Roster; readonly max: number;
  ahead: Foresight | null = null;
  constructor(R: Roster, max: number) { this.R = R; this.max = max; }

  get(m: Model, level: number, now: number): Piece[] | 'loading' | null {
    const key = `${m.id}:${level}`;
    let s = this.seen.get(key);
    if (!s) {
      if (this.seen.size >= this.max) {
        const [first, old] = this.seen.entries().next().value!;
        if (now - old.at < 4) return null;
        this.drop(this.ahead?.victim(now) ?? first);
      }
      s = { m, level, at: now, loading: false };
      if (!m.lods.has(level)) this.load(key, s, now);
    } else if (s.retry !== undefined && now >= s.retry) {
      s.retry = undefined;
      if (!m.lods.has(level)) this.load(key, s, now);
    }
    this.clock = now;
    this.seen.delete(key); this.seen.set(key, s); s.at = now; s.left = false;
    return m.lods.get(level) ?? (s.loading && now - (s.from ?? now) < STALLED ? 'loading' : null);
  }
  private load(key: string, s: Held, now: number) {
    s.loading = true; s.from = now;
    const t0 = performance.now();
    const done = (p: Piece[] | null) => {
      s.loading = false;
      if (!p) { s.fails = (s.fails ?? 0) + 1; s.retry = this.clock + waitAfter(s.fails); return; }
      s.fails = 0;
      this.ahead?.took((performance.now() - t0) / 1000);
      if (this.seen.get(key) !== s) this.evict(s.m, s.level);
    };
    void s.m.load(s.level).then(done, (err) => { console.warn(`characters: cannot load ${s.m.id}`, err); done(null); });
  }
  clock = 0;
  private arrived = new WeakMap<object, number>();
  sweep(now: number) {
    const images = this.R.wardrobe?.images;
    if (!images) return;
    for (const [k, s] of this.seen) {
      if (s.loading || s.m.role === 'player') continue;
      let from = this.arrived.get(s);
      if (from === undefined) this.arrived.set(s, (from = now));
      if (now - Math.max(s.at, from) < UNDRAWN) continue;
      const p = s.m.lods.get(s.level);
      if (p && images.undrawn(p)) { this.seen.delete(k); this.evict(s.m, s.level); }
    }
  }
  held(m: Model, level: number, now: number) { const p = this.seen.has(`${m.id}:${level}`) ? this.get(m, level, now) : null; return p === 'loading' ? null : p; }
  drop(key: string) { const s = this.seen.get(key); if (s) { this.seen.delete(key); this.evict(s.m, s.level); } }
  private evict(m: Model, level: number) {
    const p = m.lods.get(level);
    if (!p || level === m.far || m.role === 'player') return;
    this.R.singleModel(m, level, p); this.R.unload(m, level);
  }
  leave() { for (const s of this.seen.values()) s.left = true; }
  dropLeft(worn: (m: Model, level: number) => boolean) {
    for (const [k, s] of this.seen) {
      if (!s.left || s.m.role === 'player') continue;
      s.left = false;
      if (worn(s.m, s.level)) continue;
      this.seen.delete(k); this.evict(s.m, s.level);
    }
  }
}

export interface Choice { step: number; level: number; pieces: Piece[] }
const LOWER = 0.75;

export const LEAP = 150, FAST = 80;
export const GRACE = 5;

export class Close {
  private B: Budget; private res: Residency;
  private used: number[]; private cost = new Map<Model, number[]>();
  private find: (id: string) => AssetEntry | undefined;
  private now = 0;
  constructor(R: Roster, B: Budget, find: (id: string) => AssetEntry | undefined) { this.B = B; this.find = find; this.used = B.close.map(() => 0); this.res = new Residency(R, B.resident); }
  foresee() { return (this.res.ahead ??= new Foresight(this.res, this.B, (m, tris) => this.levelFor(m, tris))); }
  get clock() { return this.now; }
  get stock(): Stock & { ahead: Foresight | null } { return this.res; }
  private promoted = 0;
  private swept = 0;
  begin(dt: number) {
    this.now += dt; this.res.clock = this.now; this.used.fill(0); this.promoted = 0; this.spent = this.drawn = 0;
    if (this.now - this.swept >= 1) { this.swept = this.now; this.res.sweep(this.now); }
  }

  private spent = 0; private drawn = 0;
  private costOf = new WeakMap<Piece[], number>();
  private weight(p: Piece[]) { let n = this.costOf.get(p); if (n === undefined) this.costOf.set(p, (n = kitLevel(p)?.cost?.triangles ?? triangles(p))); return n; }
  private draws(p: Piece[]) { return kitLevel(p)?.cost?.draws ?? p.length; }
  private afford(step: number, p: Piece[], held: boolean) {
    const t = thrift();
    if (!t) return true;
    const n = this.weight(p), k = held ? 1.1 : 1, most = !step && this.B.close.length > 1 ? t.tris * t.finest : t.tris;
    return this.spent + n <= most * k && this.drawn + this.draws(p) <= t.draws * k;
  }
  private pay(p: Piece[]) { if (thrift()) { this.spent += this.weight(p); this.drawn += this.draws(p); } }

  private sizes(m: Model) {
    let c = this.cost.get(m);
    if (!c) {
      const e = this.find(m.id);
      c = m.levels.map((l, i) => {
        const p = m.lods.get(l), kit: KitCost | null | undefined = m.kit ? m.kit.cost.find((q) => q.level === l) : kitCost(e, l);
        return kit?.triangles ?? e?.lods?.find((q) => q.level === l)?.triangles ?? (p ? triangles(p) : i === 0 ? 20000 : 8000);
      });
      this.cost.set(m, c);
    }
    return c;
  }
  levelFor(m: Model, tris: number) {
    const c = this.sizes(m), from = tris <= MIDDLE && m.levels[1] < m.far ? 1 : 0;
    const i = m.levels.findIndex((l, k) => k >= from && l < m.far && c[k] <= tris);
    return i < 0 ? -1 : m.levels[i];
  }

  take(m: Model, d: number, was = -1, anon = false): Choice | null {
    if (anon && (this.promoted >= this.B.promote || d > (this.B.close.at(-1)?.[0] ?? 0) * 0.6 * (was >= 0 ? 1.15 : 1))) return null;
    const steps = this.B.close;
    for (let i = 0; i < steps.length; i++) {
      const [range, cap, tris] = steps[i];
      let step = i;
      if (d > range * (was >= 0 && (was <= i || (was === i + 1 && i === steps.length - 1 && m.spare !== undefined)) ? 1.15 : 1) || this.used[i] >= cap) continue;
      let level = this.levelFor(m, tris);
      if (level < 0) return null;
      if (!anon && m.spare !== undefined && level < m.spare && m.spare < m.far && i > 0 && i === steps.length - 1 && d > range * LOWER * (was === i + 1 ? 0.9 : 1)) { step = i + 1; level = m.spare; }
      const t = thrift();
      if (t && (this.drawn >= t.draws || this.spent + this.sizes(m)[m.levels.indexOf(level)] > t.tris * (!i && steps.length > 1 ? t.finest : 1) * (was >= 0 ? 1.1 : 1))) continue;
      const pieces = this.res.get(m, level, this.now);
      if (!pieces || (pieces !== 'loading' && !this.afford(i, pieces, was >= 0))) continue;
      this.used[i]++; if (anon) this.promoted++;
      if (pieces !== 'loading') { this.pay(pieces); return { step, level, pieces }; }
      for (const l of m.spare === undefined ? m.levels : [...m.levels, m.spare].sort((a, b) => a - b)) {
        const have = l > level && l < m.far && m.lods.has(l) ? this.res.get(m, l, this.now) : null;
        if (have && have !== 'loading') { this.pay(have); return { step: i, level: l, pieces: have }; }
      }
      const up = step > i ? this.levelFor(m, tris) : -1, kept = up >= 0 ? this.res.held(m, up, this.now) : null;
      if (kept) { this.pay(kept); return { step: i, level: up, pieces: kept }; }
      for (let k = was >= 0 ? (step > i ? m.levels.filter((l) => l < level).length : m.levels.indexOf(level)) - 1 : -1; k >= 0; k--) {
        const have = this.res.held(m, m.levels[k], this.now);
        if (have) { this.pay(have); return { step: i, level: m.levels[k], pieces: have }; }
      }
      return null;
    }
    return null;
  }
  keep(m: Model, d: number, step: number): Choice | null {
    const low = m.spare !== undefined && step === this.B.close.length && step > 1, i = low ? step - 1 : step, s = this.B.close[i];
    if (!s || d > s[0] * 2.5 || this.used[i] >= s[1] + 2) return null;
    const level = low ? m.spare! : this.levelFor(m, s[2]);
    if (level < 0) return null;
    const pieces = this.res.get(m, level, this.now);
    if (pieces && pieces !== 'loading') { this.used[i]++; this.pay(pieces); return { step, level, pieces }; }
    for (const l of [...m.levels.filter((l) => l > level), ...m.levels.filter((l) => l < level).reverse()]) {
      const have = l < m.far && m.lods.has(l) ? this.res.get(m, l, this.now) : null;
      if (have && have !== 'loading') { this.used[i]++; this.pay(have); return { step: i, level: l, pieces: have }; }
    }
    return null;
  }

  private x = NaN; private z = NaN; private followed = 0; private since = -1;
  follow(x: number, z: number, worn: (m: Model, level: number) => boolean) {
    const dt = this.now - this.followed; this.followed = this.now;
    if (Math.hypot(x - this.x, z - this.z) > LEAP + FAST * dt) { this.res.leave(); this.since = 0; }
    else if (this.since >= 0 && (this.since += dt) >= GRACE) { this.since = -1; this.res.dropLeft(worn); }
    this.x = x; this.z = z;
  }
}

export class Standins {
  private free = new Map<string, THREE.Group[]>(); private busy: THREE.Group[] = [];
  private R: Roster; private parent: THREE.Object3D;
  constructor(R: Roster, parent: THREE.Object3D) { this.R = R; this.parent = parent; }
  begin() {
    for (const g of this.busy) { g.visible = false; this.free.get(g.name)!.push(g); }
    this.busy.length = 0;
  }
  show(m: Member, c: Choice, x: number, y: number, z: number, yaw: number, d = 0) {
    const kit = kitLevel(c.pieces);
    if (kit) {
      const list = this.R.wornModel(m, c.level, c.pieces), g = this.place(`${m.model!.id}:${c.level}:${list.length}`, list, m, x, y, z, yaw);
      list.forEach((q, i) => { const o = g.children[i] as THREE.Mesh; o.geometry = q.geometry; o.material = q.material; });
      g.userData.thin = false;
      thinFor(g, c.level >= 0 ? d : 0);
    } else thinFor(this.place(`${m.model!.id}:${c.level}`, this.R.singleModel(m.model!, c.level, c.pieces), m, x, y, z, yaw), c.level >= 0 ? d : 0);
    const h = m.anim.held ? this.R.held(m, false) : null;
    if (h) this.place(h.key, h.list, m, x, y, z, yaw);
  }
  private place(key: string, list: Drawable[], m: Member, x: number, y: number, z: number, yaw: number) {
    let pool = this.free.get(key);
    if (!pool) this.free.set(key, (pool = []));
    let g = pool.pop();
    if (g && (g.children[0] as THREE.Mesh).material !== list[0].material) { g.removeFromParent(); g = undefined; }
    if (!g) {
      g = new THREE.Group(); g.name = key;
      for (const d of list) { const mesh = new THREE.Mesh(d.geometry, d.material); mesh.receiveShadow = true; g.add(mesh); }
      this.parent.add(g);
    }
    for (const o of g.children) o.userData.slot = m.slot;
    g.position.set(x, y, z); g.rotation.y = yaw; g.visible = true; g.updateMatrixWorld(true);
    this.busy.push(g);
    return g;
  }
  dispose() { for (const g of [...this.busy, ...[...this.free.values()].flat()]) g.removeFromParent(); this.free.clear(); this.busy = []; }
}
