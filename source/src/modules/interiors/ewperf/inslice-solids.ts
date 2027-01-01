import { RAPIER, type Physics } from '../../../core/physics.ts';

type Tag = Parameters<Physics['addStatic']>[1];
export type Solids = Pick<Physics, 'addStatic' | 'addTrimesh' | 'remove'>;
interface Held { desc: RAPIER.ColliderDesc; tag: Tag; group?: number; real?: RAPIER.Collider }

export class HeldSolids implements Solids {
  private world: Solids;
  private held = new Set<Held>();
  private on = false;
  private effects = new Set<{ start: () => () => void; end?: () => void }>();

  constructor(world: Solids) { this.world = world; }

  get size() { return this.held.size; }

  addStatic(desc: RAPIER.ColliderDesc, tag?: Tag, group?: number): RAPIER.Collider {
    const h: Held = { desc, tag, group };
    if (this.on) h.real = this.world.addStatic(desc, tag, group);
    this.held.add(h);
    return h as unknown as RAPIER.Collider;
  }
  addTrimesh(vertices: Float32Array, indices: Uint32Array, tag?: Tag, group?: number) { return this.addStatic(RAPIER.ColliderDesc.trimesh(vertices, indices), tag, group); }
  remove(c: RAPIER.Collider) {
    const h = c as unknown as Held;
    if (h.real) this.world.remove(h.real);
    h.real = undefined;
    this.held.delete(h);
  }

  whileOn(start: () => () => void): () => void {
    const e: { start: () => () => void; end?: () => void } = { start };
    if (this.on) e.end = start();
    this.effects.add(e);
    return () => { e.end?.(); e.end = undefined; this.effects.delete(e); };
  }

  disable() {
    if (!this.on) return;
    this.on = false;
    for (const h of this.held) { if (h.real) this.world.remove(h.real); h.real = undefined; }
    for (const e of this.effects) { e.end?.(); e.end = undefined; }
  }

  enable() {
    if (this.on) return;
    this.on = true;
    for (const h of this.held) h.real = this.world.addStatic(h.desc, h.tag, h.group);
    for (const e of this.effects) e.end = e.start();
  }
}
