import type { Any } from './api.ts';



const PACE = 2.6, SLOW = 1.4;
const SOLID = 1 | 2 | 8 | 32;
const SHORT = 0.3, LEAST = 0.6;
const STRIDE = 0.4, CLIMB = 0.4;
const STUCK = 0.6;

interface V3 { x: number; y: number; z: number }
interface Door { at: V3; nx: number; nz: number }
interface Wait { door: Door; old?: unknown }
interface Outside { out: number; side: number; floor: number }
interface Core {
  asked: Wait | null; now: unknown; tail?: unknown; outs: Map<Door, Outside>;
  steer(dt: number): void; learn(d: Door): void; elsewhere?(): boolean;
}
interface Walker {
  position: V3; wishX: number; wishZ: number; wishSpeed: number; swing?: number; jumpBuffer?: number;
  body: { free(x: number, y: number, z: number, mask?: number): boolean; floorAt(x: number, top: number, z: number, depth: number): { y: number } | null; clearLine?(a: V3, b: V3): boolean };
}

interface Walk { of: Wait; to: V3; best: number; stuck: number; t: number; from: [number, number] | null; over: boolean }

const along = (d: Door, x: number, z: number) => (x - d.at.x) * d.nx + (z - d.at.z) * d.nz;

export class Approach {
  readonly stats = { approached: 0, given: 0 };
  private W: Core;
  private P: Walker;
  private walk: Walk | null = null;
  private off = false;

  static of(core: Any, player: Any): Approach | null {
    const ok = core && player?.body && typeof core.steer === 'function' && typeof core.learn === 'function' && core.outs instanceof Map && 'asked' in core &&
      typeof player.wishSpeed === 'number' && typeof player.body.free === 'function' && typeof player.body.floorAt === 'function';
    return ok ? new Approach(core, player) : null;
  }

  private constructor(W: Core, P: Walker) {
    this.W = W; this.P = P;
    const steer = W.steer, self = this;
    W.steer = function (dt: number) {
      const x = P.wishX, z = P.wishZ, v = P.wishSpeed;
      steer.call(this, dt);
      if (self.off || (!W.asked && !self.walk)) return;
      try { self.step(dt, x, z, v); } catch (e) { self.off = true; self.walk = null; console.warn('[instep] walking up to doors is off', e); }
    };
  }

  private step(dt: number, x: number, z: number, v: number) {
    const W = this.W, P = this.P, A = W.asked;
    if (!A?.old || W.now || W.tail) { this.walk = null; return; }
    if (this.walk?.of !== A) this.walk = this.begin(A);
    const w = this.walk;
    if (w.over) return;
    const d = A.door, p = P.position, dx = w.to.x - p.x, dz = w.to.z - p.z, n = Math.hypot(dx, dz);
    if (n < 0.2 || along(d, p.x, p.z) < along(d, w.to.x, w.to.z) - 0.1) { w.over = true; return; }
    w.t += dt;

    if (v > 0) {
      if (w.t < 0.2) w.from ??= [x, z];
      if (-(x * d.nx + z * d.nz) < 0.3) {
        if (!w.from || x * w.from[0] + z * w.from[1] < 0.8) this.give(w);
        else { w.best = Infinity; w.stuck = 0; }
        return;
      }
    } else w.from = null;
    if ((P.swing ?? -1) >= 0 || (P.jumpBuffer ?? 0) > 0) { this.give(w); return; }
    if (n < w.best - 0.05) { w.best = n; w.stuck = 0; } else if ((w.stuck += dt) > STUCK) { this.give(w); return; }
    P.wishX = dx / n; P.wishZ = dz / n; P.wishSpeed = Math.max(Math.min(v, 4.3), Math.max(SLOW, Math.min(PACE, n * 3)));
  }

  private give(w: Walk) { w.over = true; this.stats.given++; }

  private begin(A: Wait): Walk {
    const W = this.W, d = A.door, p = this.P.position;
    const w: Walk = { of: A, to: p, best: Infinity, stuck: 0, t: 0, from: null, over: true };
    if (W.elsewhere?.()) return w;
    W.learn(d);
    const o = W.outs.get(d);
    if (!o) return w;
    const a = o.out + SHORT, to = { x: d.at.x + d.nx * a - d.nz * o.side, y: o.floor, z: d.at.z + d.nz * a + d.nx * o.side };
    if (along(d, p.x, p.z) < a || Math.hypot(to.x - p.x, to.z - p.z) < LEAST || !this.clear(p, to)) return w;
    this.stats.approached++;
    return { ...w, to, over: false };
  }

  private clear(p: V3, to: V3) {
    const B = this.P.body, up = (q: V3, h: number) => ({ x: q.x, y: q.y + h, z: q.z });
    const n = Math.ceil(Math.hypot(to.x - p.x, to.z - p.z) / STRIDE);
    let y = p.y;
    for (let i = 1; i <= n; i++) {
      const x = p.x + ((to.x - p.x) * i) / n, z = p.z + ((to.z - p.z) * i) / n, g = B.floorAt(x, y + CLIMB + 0.1, z, 2 * CLIMB + 0.2);
      if (!g || Math.abs(g.y - y) > CLIMB) return false;
      y = g.y;
    }
    if (Math.abs(y - to.y) > CLIMB || !B.free(to.x, y, to.z, SOLID)) return false;
    to.y = y;
    return (B.clearLine?.(up(p, 0.7), up(to, 0.7)) ?? true) && (B.clearLine?.(up(p, 1.4), up(to, 1.4)) ?? true);
  }
}
