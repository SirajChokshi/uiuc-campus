
import type { Physics, RAPIER, Tag } from '../../../core/physics.ts';

interface Solid { desc: RAPIER.ColliderDesc; tag: Tag; group?: number; now: RAPIER.Collider | null }
interface Effect { start: () => () => void; end: (() => void) | null }

let loose: Effect[] | null = null;

export function whileStanding(start: () => () => void): () => void {
  if (!loose) return start();
  const e: Effect = { start, end: start() };
  loose.push(e);
  return () => { e.end?.(); e.end = null; e.start = () => () => {}; };
}

export const expectEffects = (on: boolean) => { loose = on ? [] : null; };

export class Ledger {
  readonly solids = new Map<RAPIER.Collider, Solid>();
  readonly add: Physics['addStatic'];
  readonly remove: Physics['remove'];

  constructor(world: Physics) {
    this.add = world.addStatic.bind(world); this.remove = world.remove.bind(world);
    world.addStatic = (desc, tag, group) => {
      const c = this.add(desc, tag, group);
      if (tag?.kind.startsWith('interior') && tag.id === undefined) this.solids.set(c, { desc, tag, group, now: c });
      return c;
    };
    world.remove = (c) => {
      const s = this.solids.get(c);
      if (!s) { this.remove(c); return; }
      this.solids.delete(c);
      if (s.now) this.remove(s.now);
    };
  }
}

export class Footprint {
  private L: Ledger;
  private solids: Solid[] = [];
  private effects: Effect[] = [];
  private up = true;

  constructor(L: Ledger) { this.L = L; }

  get size() { return this.solids.length; }

  gather(ref: unknown) {
    for (const s of this.L.solids.values()) if (s.now && s.tag.ref === ref) this.solids.push(s);
    for (const e of loose ?? []) if (e.end) this.effects.push(e);
    loose = null;
  }

  lift() {
    if (!this.up) return;
    this.up = false;
    for (const s of this.solids) if (s.now) { this.L.remove(s.now); s.now = null; }
    for (const e of this.effects) { e.end?.(); e.end = null; }
  }

  stand() {
    if (this.up) return;
    this.up = true;
    for (const s of this.solids) s.now = this.L.add(s.desc, s.tag, s.group);
    for (const e of this.effects) e.end = e.start();
  }
}
