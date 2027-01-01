import { dist } from '../nav.ts';

export const LAST = 3, REACH = 7;
export const LEFT = 0.7;

interface Holder { state: string; position: { x: number; z: number } }
interface Wear { worn: number }

export class Held<C extends Holder> {
  by: C | null = null;
  private t = 0;

  reset() { this.by = null; this.t = 0; }

  take(G: Wear, by: C | null | undefined, t = 0) {
    if (!by || G.worn < 1) return;
    this.by = by; this.t = t;
  }

  update(dt: number, G: Wear, x: number, z: number, there: (c: C) => boolean) {
    const c = this.by;
    if (!c) return;
    this.t += dt;
    G.worn = 1;
    if (this.t > LAST || c.state !== 'chase' || !there(c) || dist(c.position.x, c.position.z, x, z) > REACH) { G.worn = LEFT; this.reset(); }
  }
}
