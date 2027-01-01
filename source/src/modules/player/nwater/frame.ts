import { clamp, Spring } from '../camrig/math.ts';

interface Wader {   readonly sink: number }
interface Framing { dist: number; pivot: number; tilt: number }

const waders = new WeakMap<object, Wader>();
export const followWader = (ctx: object, w: Wader) => { waders.set(ctx, w); };

const SHARE = 0.6, LOWEST = 0.7, FULL = 1.3;

export class SwimFrame {
  private ctx: object | null;
  private down = new Spring();
  constructor(ctx: object | null = null) { this.ctx = ctx; }

  apply(f: Framing, dt: number, snap: boolean, off: boolean) {
    const sink = off || !this.ctx ? 0 : clamp(waders.get(this.ctx)?.sink ?? 0, 0, FULL);
    if (!sink && this.down.x < 1e-3) { if (this.down.x) this.down.set(0); return; }
    const d = snap ? this.down.set(sink) : this.down.to(sink, 0.5, dt), k = d / FULL;
    f.pivot = Math.max(Math.min(f.pivot, LOWEST), f.pivot - d * SHARE);
    f.tilt += 0.06 * k;
    f.dist += 0.3 * k;
  }
}
