import type { Object3D } from 'three/webgpu';
import type { V3 } from '../../../../core/physics.ts';
import type { Fire, FireService } from '../api.ts';
import { otherFire } from './light.ts';

interface Kit {
  mesh: Object3D;
  begin(): void;
  puff(x: number, y: number, z: number, size: number, spin: number, r: number, g: number, b: number, a: number): void;
  flush(): void;
  dispose(): void;
}
interface Hob { fire: Fire | null; from: V3[]; top: number; y: number; peak: number; puffs: V3[]; a: number }

const hobs = new WeakMap<Kit, Hob>(), live = new Set<Hob>();
let shared: FireService | null = null;

const patchAt = (p: V3, o: V3) => ({ at: { x: p.x - o.x, y: p.y - o.y, z: p.z - o.z }, width: 0.05, length: 0.05, shape: 'point' as const, height: 0.5 });

export function hobSteam(fire: FireService, from: readonly V3[], rise: number, owner?: object) {
  let x = 0, y = 0, z = 0;
  for (const p of from) { x += p.x / from.length; y += p.y / from.length; z += p.z / from.length; }
  return otherFire(fire, 'steam', { x, y, z }, undefined, {
    owner, lease: 0.3, patches: from.map((p) => patchAt(p, { x, y, z })),
    steam: 0.2, floor: y - 0.12, ceiling: y + Math.max(0.4, rise),
  });
}

export function watchSteam(kit: Kit) {
  const begin = kit.begin, puff = kit.puff, flush = kit.flush, dispose = kit.dispose;
  kit.begin = function () {
    begin.call(this);
    if (this.mesh.name !== 'home-steam' || !shared) return;
    let h = hobs.get(this);
    if (!h) hobs.set(this, (h = { fire: null, from: [], top: -Infinity, y: 0, peak: 0, puffs: [], a: 0 }));
    h.puffs.length = 0; h.a = 0;
  };
  kit.puff = function (x, y, z, size, spin, r, g, b, a) {
    const h = hobs.get(this);
    if (!h) { puff.call(this, x, y, z, size, spin, r, g, b, a); return; }
    h.puffs.push({ x, y, z });
    h.a = Math.max(h.a, a);
    h.top = Math.max(h.top, y);
  };
  kit.flush = function () {
    flush.call(this);
    const h = hobs.get(this);
    if (!h || !shared || !h.puffs.length) return;
    const low = h.puffs.reduce((m, p) => Math.min(m, p.y), Infinity), was = h.from.length;
    if (!h.fire?.burning) { h.from = []; h.y = low; }
    h.y = Math.min(h.y, low);
    for (const p of h.puffs) if (h.from.length < 3 && p.y < h.y + 0.1 && !h.from.some((q) => Math.hypot(q.x - p.x, q.z - p.z) < 0.12)) h.from.push({ x: p.x, y: h.y - 0.04, z: p.z });
    if (!h.fire?.burning) { h.fire = hobSteam(shared, h.from, 0.6, h); live.add(h); }
    else if (h.from.length > was) {
      const o = h.fire.spec.pose;
      if (typeof o !== 'function') h.fire.reshape(h.from.map((p) => patchAt(p, o)));
    }
    h.peak = Math.max(h.peak, h.a);
    h.fire.steam = 0.4 * (h.peak > 0 ? h.a / h.peak : 0);
    h.fire.spec.ceiling = Math.max(h.y + 0.6, h.top + 0.1);
    h.fire.keep();
  };
  kit.dispose = function () {
    const h = hobs.get(this);
    if (h) { h.fire?.stop(); live.delete(h); hobs.delete(this); }
    dispose.call(this);
  };
}

export function stepSteam(fire: FireService) {
  shared = fire;
  for (const h of live) if (!h.fire?.burning) live.delete(h);
}
export function clearSteam() { for (const h of live) h.fire = null; live.clear(); }
