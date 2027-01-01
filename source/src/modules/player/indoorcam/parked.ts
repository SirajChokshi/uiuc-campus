
import type { RAPIER } from '../../../core/physics.ts';

interface Standing { parked?: boolean; colliders?: readonly RAPIER.Collider[] }
interface Owner { heroes?: { values(): Iterable<Standing> } }

export class Parked {
  private handles = new Set<number>();
  moved = 0;
  private sum = 0;

  get any() { return this.handles.size > 0; }
  has(c: RAPIER.Collider) { return this.handles.has(c.handle); }

  update(owner: unknown) {
    const heroes = (owner as Owner | null | undefined)?.heroes;
    if (!heroes || typeof heroes.values !== 'function') { this.forget(); return; }
    this.handles.clear();
    let sum = 0;
    for (const h of heroes.values()) {
      if (!h.parked || !h.colliders) continue;
      for (const c of h.colliders) { this.handles.add(c.handle); sum += c.handle; }
    }
    if (sum !== this.sum) { this.sum = sum; this.moved++; }
  }

  forget() {
    if (this.handles.size) this.moved++;
    this.handles.clear(); this.sum = 0;
  }
}
