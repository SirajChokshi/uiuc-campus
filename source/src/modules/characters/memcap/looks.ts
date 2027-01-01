
import type * as THREE from 'three/webgpu';
import type { Budget, Bytes, Pool, Tier } from '../../../core/memcap/index.ts';
import { Meter } from '../../vehicles/memcap/measure.ts';
import type { Model, Piece } from '../authored.ts';
import { kitLevel } from '../kit/assemble.ts';
import type { Foresight, Stock } from '../popin/foresight.ts';

const MAPS = ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'emissiveMap'] as const;

type Served = Exclude<Tier, 'far'>;
export const REST: Record<Served, number> = { spare: 20, idle: 15 };
const CLEAR: Record<Served, number> = { spare: 2.5, idle: 1.75 };
const ANON = 0.6;
const EVERY = 0.5;
const SLICE = 3;

export interface Around {
  each(f: (m: Model, d: number, own: boolean, anon?: boolean) => void): void;
  shows(m: Model, level: number): boolean;
}

export class LooksCap {
  readonly stats = { dropped: 0 };
  private cap: Budget; private stock: Stock & { ahead: Foresight | null }; private A: Around;
  private clock: () => number; private reach: number; private meter: Meter;
  private near = new Map<Model, number>(); private own = new Set<Model>();
  private sum: Bytes = { cpu: 0, gpu: 0 }; private counted = -Infinity;

  constructor(cap: Budget, stock: Stock & { ahead: Foresight | null }, clock: () => number, reach: number, A: Around, renderer: unknown) {
    this.cap = cap; this.stock = stock; this.clock = clock; this.reach = reach; this.A = A; this.meter = new Meter(renderer);
  }

  join() {
    return this.cap.hold({ name: 'characters.looks', tiers: ['spare', 'idle'], held: () => this.count(), evict: (t, w, p) => this.evict(t, w, p) });
  }

  private size(p: Piece[]): Bytes {
    const M = this.meter.begin(), kit = kitLevel(p);
    for (const { geometry, material, mask } of kit?.all ?? p) {
      M.geo(geometry, false);
      for (const k of MAPS) M.tex(material[k] as THREE.Texture | null);
      M.tex(mask);
    }
    M.tex(kit?.mask);
    return M.take();
  }

  private each(f: (key: string, m: Model, level: number, p: Piece[], at: number) => void) {
    for (const [k, h] of this.stock.seen) {
      const p = h.loading ? undefined : h.m.lods.get(h.level);
      if (p && h.level !== h.m.far && h.m.role !== 'player') f(k, h.m, h.level, p, h.at);
    }
  }

  private count() {
    const now = this.clock();
    if (now - this.counted < EVERY && now >= this.counted) return this.sum;
    this.counted = now; this.sum.cpu = this.sum.gpu = 0;
    this.each((_, __, ___, p) => { const b = this.size(p); this.sum.cpu += b.cpu; this.sum.gpu += b.gpu; });
    return this.sum;
  }

  private evict(tier: Tier, want: number, pool: Pool) {
    if (tier === 'far') return 0;
    const now = this.clock(), offers: { k: string; at: number; bytes: number }[] = [], F = this.stock.ahead;
    this.near.clear(); this.own.clear();
    this.A.each((m, d, own, anon) => {
      if (own) this.own.add(m);
      if (anon) d /= ANON;
      if (!(this.near.get(m)! <= d)) this.near.set(m, d);
    });
    this.each((k, m, l, p, at) => {
      if (now - at < REST[tier] || this.own.has(m) || F?.expects(k, now)) return;
      if ((this.near.get(m) ?? Infinity) < this.reach * CLEAR[tier] || this.A.shows(m, l)) return;
      offers.push({ k, at, bytes: this.size(p)[pool] });
    });
    offers.sort((a, b) => a.at - b.at);
    const t0 = performance.now();
    let got = 0;
    for (const o of offers) {
      if (got >= want || (got > 0 && performance.now() - t0 > SLICE)) break;
      if (o.bytes <= 0) continue;
      this.stock.drop(o.k); this.stats.dropped++; got += o.bytes;
    }
    if (got) this.counted = -Infinity;
    return got;
  }
}
