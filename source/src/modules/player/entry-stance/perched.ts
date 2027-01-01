import type { V3 } from '../../../core/physics.ts';

export const RISE = 1.2;
export const PATIENCE = 6;
const NEAR = 4;
const SETTLE = 0.8;
const AGAIN = 4;

export const outOfReach = (me: V3, p: V3) => Math.abs(me.y - p.y) > RISE;

export class Perched {
  private t = 0;
  private waited = 0;
  private next = SETTLE;

  over(me: V3, p: V3, d: number, led: boolean, dt: number) {
    if (!outOfReach(me, p)) { this.t = this.waited = 0; this.next = SETTLE; return false; }
    this.t += dt;
    if (d < NEAR && !led) this.waited += dt;
    return this.waited > PATIENCE;
  }
  seeks() {
    if (this.t < this.next) return false;
    this.next = this.t + AGAIN;
    return true;
  }
}

export const STRETCH = 1.5;
const MOST = 2.5;
const SLACK = 0.15;
const STRIDE = 0.4, STEP = 0.5;
const KEEP = 0.3;

interface Floor { floorAt?(x: number, top: number, z: number, depth: number): { y: number } | null }
interface Seen { left: number; gap: number }

export class Levels {
  private y = NaN;
  private x = 0; private z = 0;
  private dt = 0;
  private seen = new WeakMap<object, Seen>();

  stand(me: V3, grounded: boolean, dt: number) {
    this.dt = dt;
    if (!grounded && Math.abs(me.y - this.y) < 3) return;
    this.x = me.x; this.y = me.y; this.z = me.z;
  }

  near(G: Floor, who: object, p: V3, d: number, held: boolean) {
    const rise = Math.abs(p.y - this.y), most = STRETCH + (held ? SLACK : 0);
    if (rise <= most) return true;
    if (rise > MOST || !G.floorAt) return false;
    let s = this.seen.get(who);
    if (!s) this.seen.set(who, (s = { left: 0, gap: rise }));
    if ((s.left -= this.dt) <= 0) { s.left = KEEP; s.gap = this.gap(G, p, d); }
    return s.gap <= most;
  }

  private gap(G: Floor, p: V3, d: number) {
    const n = Math.ceil(d / STRIDE);
    let y = p.y;
    for (let i = 1; i < n; i++) {
      const t = i / n, f = G.floorAt!(p.x + (this.x - p.x) * t, y + STEP, p.z + (this.z - p.z) * t, STEP * 2);
      if (!f) break;
      y = f.y;
      if (Math.abs(y - this.y) <= STRETCH) break;
    }
    return Math.abs(y - this.y);
  }
}
