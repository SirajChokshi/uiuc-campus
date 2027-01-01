import type { Interaction } from '../../../core/interactions.ts';
import type { HeroSpec } from '../hero-spec.ts';
import type { Plan } from '../plan.ts';
import { keptAsIs } from './tall-rooms.ts';
import { laidOn, standOf, wellFor } from './walkstair-plan.ts';
import { beyond, isWalking, walkOf } from './walkstair-spec.ts';

export function stairOut(p: Plan, y: number, hosts: readonly { spec: HeroSpec; broken?: boolean }[], prompts: { near(x: number, z: number, r: number): Iterable<Interaction> }) {
  const parts = new Map<number, Uint8Array>();
  const stairs = laidOn(p).flatMap((l) => {
    const h = hosts.find((q) => !q.broken && !keptAsIs(q.spec) && q.spec.id === l.w.hero), k = h?.spec.hops.find((q) => walkOf(q) && wellFor(p.floor, q) === l.w);
    if (!k) return [];
    const [x, z] = beyond(l, l.w.landing / 2), c = p.nearest(x, z, 1, (q) => p.free(q) && !!p.reach[q]);
    return c < 0 ? [] : [{ k, c, stand: standOf(l.w) }];
  });
  return (at: { x: number; z: number }) => {
    if (!stairs.length) return false;
    const [x, z] = p.frame.toLocal(at.x, at.z), c = p.nearest(x, z, 2, (q) => p.free(q) && !!p.reach[q]);
    if (c < 0) return false;
    return stairs.some((s) => {
      let part = parts.get(s.c);
      if (!part) parts.set(s.c, (part = p.flood([s.c])));
      if (!part[c]) return false;
      if (isWalking(s.k)) return true;
      for (const q of prompts.near(s.stand[0], s.stand[1], 0.2)) {
        const a = q.at;
        if (a && typeof a !== 'function' && Math.abs(a.y - y) < 1 && Math.hypot(a.x - s.stand[0], a.z - s.stand[1]) < 0.1 && (!q.enabled || q.enabled())) return true;
      }
      return false;
    });
  };
}
