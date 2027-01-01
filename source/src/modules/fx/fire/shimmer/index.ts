import type { V3 } from '../../../../core/physics.ts';
import type { FireBurst } from '../api.ts';
import { FireBatch } from '../batch.ts';
import { Sight, clamp, fin, smooth } from '../embers/view.ts';
import { FUELS } from '../fuels.ts';
import type { FireLayer, FireWorld, LiveFire } from '../layer.ts';
import { shimmerMaterial } from './material.ts';

const RANGE = 30, POOL = 4, PUFFS = 2;
const DRAW = 8;

interface Held { id: number; x: number; y: number; z: number; w: number; h: number; k: number; lx: number; lz: number; seed: number; want: number; seen: number }

export function createLayer(w: FireWorld): FireLayer {
  const batch = new FireBatch('shimmer', shimmerMaterial(w), POOL + PUFFS, 4, DRAW, 1, true), sight = new Sight();
  const held: Held[] = Array.from({ length: POOL }, () => ({ id: 0, x: 0, y: 0, z: 0, w: 1, h: 1, k: 0, lx: 0, lz: 0, seed: 0, want: 0, seen: 0 }));
  const puffs = Array.from({ length: PUFFS }, () => ({ x: 0, y: 0, z: 0, r: 1, age: 2, seed: 0 }));
  let frame = 0, puff = 0, layers: readonly FireLayer[] = [];

  const aim = (f: LiveFire, dt: number) => {
    const k = f.look.shimmer * fin(f.spec.shimmer, 1) * Math.sqrt(f.heat) * (1 + f.surge * 0.3) * (1 - smooth(RANGE * 0.5, RANGE, f.dist)) * smooth(0.8, 3, f.dist) * (1 - f.douse * 0.5) * (1 - f.clear * 0.6);
    let h = held.find((s) => s.id === f.id);
    const fresh = !h;
    if (!h) {
      h = held.find((s) => !s.id);
      if (!h) return;
      h.id = f.id; h.k = 0; h.seed = f.seed;
    }
    h.seen = frame;
    h.want = clamp(k, 0, 1.3);
    const top = Math.min(f.ceiling, f.y + Math.min(f.height, 3) * 1.6 + 0.5), low = f.y + Math.min(f.height, 3) * 0.4;
    const height = Math.max(0.1, top - low);
    const e = fresh || f.prewarm ? 1 : 1 - Math.exp(-dt * 4);
    h.x = f.x; h.z = f.z;
    h.y += (low + height * 0.5 - h.y) * e;
    h.w += (clamp(f.radius * 1.5 + 1, 0.5, 8) - h.w) * e; h.h += (height - h.h) * e;
    if (f.prewarm) h.k = h.want;
    h.lx = clamp(w.wind.x * 0.2 + (f.spec.lean?.x ?? 0) * 0.4 - f.vx * 0.1, -0.8, 0.8) * height;
    h.lz = clamp(w.wind.z * 0.2 + (f.spec.lean?.z ?? 0) * 0.4 - f.vz * 0.1, -0.8, 0.8) * height;
  };

  const put = (x: number, y: number, z: number, width: number, height: number, k: number, lx: number, lz: number, seed: number) => {
    if (k < 0.04 || !sight.sees(x, y, z, Math.max(width, height) * 0.75 + Math.hypot(lx, lz))) return;
    const o = batch.next(), b = batch.out;
    if (o < 0) return;
    b[o] = x; b[o + 1] = y; b[o + 2] = z; b[o + 3] = width;
    b[o + 4] = lx; b[o + 5] = 0; b[o + 6] = lz; b[o + 7] = height;
    b[o + 8] = k; b[o + 9] = seed; b[o + 10] = 1.1; b[o + 11] = 0;
  };

  return {
    meshes: [batch.mesh],
    join(all) { layers = all; },
    step(dt, w) {
      frame++;
      if (w.softDepth) for (const f of w.fires) if (f.lod > 0 && f.seen && f.dist < RANGE && f.heat > 0.03 && f.fuel !== 'candle' && f.look.shimmer * fin(f.spec.shimmer, 1) > 0.03) aim(f, dt);
      for (const h of held) {
        if (!h.id) continue;
        const want = h.seen === frame ? h.want : 0;
        h.k += (want - h.k) * (1 - Math.exp(-dt * (want === 0 && !w.fires.some((f) => f.id === h.id) ? 10 : 4)));
        if (want === 0 && h.k < 0.04) h.id = 0;
      }
      for (const p of puffs) p.age += dt;
    },
    sync(w) {
      if (!held.some((h) => h.id) && !puffs.some((p) => p.age < 1.5)) { batch.count = 0; batch.upload(); return; }
      sight.update(w);
      let draw = DRAW;
      for (const l of layers) if (l.meshes) for (const m of l.meshes) if (m !== batch.mesh && m.renderOrder <= draw) draw = m.renderOrder - 1;
      batch.mesh.renderOrder = draw;
      batch.count = 0;
      for (const h of held) if (h.id) put(h.x, h.y, h.z, h.w, h.h, h.k, h.lx, h.lz, h.seed);
      for (const p of puffs) if (p.age < 1.5) put(p.x, p.y + p.age * 1.2, p.z, p.r * 3, p.r * 3.5, Math.sin((p.age / 1.5) * Math.PI), 0, 0, p.seed);
      batch.upload();
    },
    burst(at: V3, o: FireBurst, w) {
      if (!w.softDepth || !(Math.hypot(at.x - w.cam.x, at.y - w.cam.y, at.z - w.cam.z) < RANGE)) return;
      if ((FUELS[o.fuel ?? 'fuel'] ?? FUELS.fuel).shimmer <= 0) return;
      const p = puffs.find((q) => q.age < 1 && Math.hypot(q.x - at.x, q.z - at.z) < q.r) ?? puffs[(puff = (puff + 1) % PUFFS)], r = clamp(fin(o.radius, 1), 0.2, 5);
      p.x = at.x; p.y = at.y + r; p.z = at.z; p.r = r; p.age = 0; p.seed = w.rand();
    },
    clear() {
      for (const h of held) h.id = h.k = 0;
      for (const p of puffs) p.age = 2;
      batch.count = 0;
      batch.upload();
    },
  };
}
export const order = 15;
