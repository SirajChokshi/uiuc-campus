import type { SignQuad } from '../build-props.ts';

export interface Carrier {
  x: number; z: number;
  p: {
    radius: number;
    lods: readonly { meshes: readonly unknown[]; far?: readonly unknown[] }[];
    stream?: { steps: readonly { made?: unknown }[] };
  };
}

const STEP = 2;

export function carried(o: Carrier, x: number, z: number) {
  const p = o.p, dx = o.x - x, dz = o.z - z;
  if (dx * dx + dz * dz > p.radius * p.radius) return false;
  return p.stream ? p.stream.steps.some((s) => !!s.made) : p.lods.some((b) => b.meshes.length > 0 || !!b.far?.length);
}

export class LabelHosts {
  private of = new WeakMap<SignQuad, Carrier>();
  private near = new Map<Carrier, boolean>();
  private stale = false;
  private last = { x: 1e9, z: 1e9 };

  tie(q: SignQuad, o: Carrier) { this.of.set(q, o); return q; }
  touch() { this.stale = true; }

  begin(x: number, z: number) { this.near.clear(); this.stale = false; this.last = { x, z }; }

  shows(q: SignQuad) {
    const o = this.of.get(q);
    if (!o) return true;
    let on = this.near.get(o);
    if (on === undefined) this.near.set(o, (on = carried(o, this.last.x, this.last.z)));
    return on;
  }

  changed(x: number, z: number) {
    if (!this.near.size || (!this.stale && Math.hypot(x - this.last.x, z - this.last.z) < STEP)) return false;
    this.stale = false; this.last = { x, z };
    for (const [o, was] of this.near) if (carried(o, x, z) !== was) return true;
    return false;
  }
}
