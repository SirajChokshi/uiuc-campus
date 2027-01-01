
import type * as THREE from 'three/webgpu';
import { keepPlain } from '../../../core/slim/geometry.ts';
import type { Model } from '../model.ts';
import type { Owned, Slice } from '../scene.ts';
import { hasDecks, type SpillTable } from './night-spill.ts';

export const SPILL_REACH = 120;
const EVERY = 15;

interface Spot { m: Model; s: Slice; g: THREE.BufferGeometry }

export class NearSpill {
  private table: SpillTable;
  private waiting = new Set<Spot>();
  private work?: { spot: Spot; steps: Generator<void>; lo: number; hi: number };
  private wait = 0;
  constructor(table: SpillTable) { this.table = table; }

  offer(g: THREE.BufferGeometry, list: Owned, model: (id: string) => Model | undefined) {
    let mine: Spot[] | undefined;
    for (const [id, s] of list) {
      const m = model(id);
      if (!m || !hasDecks(m) || s.end <= s.start) continue;
      const spot = { m, s, g };
      (mine ??= []).push(spot); this.waiting.add(spot);
    }
    if (!mine) return;
    const held = mine;
    this.wait = 0;
    g.addEventListener('dispose', () => { for (const spot of held) { this.waiting.delete(spot); if (this.work?.spot === spot) this.work = undefined; } });
  }

  update(x: number, z: number, night: number, ms: number) {
    if (night <= 0.02 || (!this.work && !this.waiting.size)) return;
    const all = ms === Infinity;
    if (!all && !this.work && this.wait-- > 0) return;
    const t = performance.now();
    do {
      if (!this.work) {
        const spot = this.nearest(x, z);
        if (!spot) { this.wait = EVERY; return; }
        this.waiting.delete(spot);
        this.work = this.start(spot);
      }
      const w = this.work;
      let over = true;
      try { over = !!w.steps.next().done; } catch (err) { console.warn(`buildings: balcony light of ${w.spot.m.id} failed`, err); }
      if (!over) continue;
      this.work = undefined;
      if (w.hi > w.lo) {
        const b = (w.spot.g.attributes.position as THREE.InterleavedBufferAttribute).data;
        b.addUpdateRange(w.lo * 10, (w.hi - w.lo) * 10); b.needsUpdate = true;
      }
    } while (all || performance.now() - t < ms);
  }

  private nearest(x: number, z: number) {
    let best: Spot | undefined, d = SPILL_REACH;
    for (const spot of this.waiting) {
      if (spot.s.saved) continue;
      const b = spot.m.box, dx = Math.max(b.minX - x, 0, x - b.maxX), dz = Math.max(b.minZ - z, 0, z - b.maxZ), r = Math.hypot(dx, dz);
      if (r < d) { d = r; best = spot; }
    }
    return best;
  }

  private start(spot: Spot) {
    const { s, g } = spot, f = keepPlain((g.attributes.position as THREE.InterleavedBufferAttribute).data) as Float32Array;
    const idx = Uint32Array.from((s.attr.array as Uint32Array).subarray(s.start, s.end));
    const w = { spot, lo: Infinity, hi: 0, steps: this.table.fit({ f, c: g.attributes.aTint.array as Uint8Array, idx, from: 0, to: idx.length,
      tagged: (a, b) => { if (a < w.lo) w.lo = a; if (b > w.hi) w.hi = b; } }) };
    return w;
  }
}
