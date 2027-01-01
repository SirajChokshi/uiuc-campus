import type { V3 } from '../../../../core/physics.ts';
import type { FireBurst } from '../api.ts';
import { FUELS } from '../fuels.ts';
import type { FireWorld } from '../layer.ts';
import { BALL } from './material.ts';
import type { FlamePool } from './pool.ts';

const clamp01 = (v: number) => (v > 0 ? (v < 1 ? v : 1) : 0);
const fin = (v: number, d = 0) => (Number.isFinite(v) ? v : d);

class Ball {
  on = false;
  x = 0; y = 0; z = 0; vx = 0; vy = 0; vz = 0;
  dx = 0; dy = 0; dz = 0;
  r = 1; age = 0; life = 1; floor = 0; seed = 0;
  temp = 1; soot = 1; blue = 0; n = 10; thick = 1;
  tr = 1; tg = 1; tb = 1; ta = 0;
}

export class Bursts {
  readonly balls: Ball[];
  private next = 0;
  constructor(max = 10) { this.balls = Array.from({ length: max }, () => new Ball()); }

  add(at: V3, o: FireBurst, w: FireWorld) {
    if (Math.hypot(at.x - w.cam.x, at.y - w.cam.y, at.z - w.cam.z) > w.range) return;
    let b = this.balls[this.next];
    for (let i = 0; i < this.balls.length; i++) {
      const c = this.balls[(this.next + i) % this.balls.length];
      if (!c.on) { b = c; break; }
      if (c.age / c.life > b.age / b.life) b = c;
    }
    this.next = (this.balls.indexOf(b) + 1) % this.balls.length;
    const look = FUELS[o.fuel ?? 'fuel'] ?? FUELS.fuel;
    b.on = true; b.age = 0;
    b.x = at.x; b.y = at.y; b.z = at.z;
    const engine = o.fuel === 'vehicle' || o.fuel === 'battery';
    b.r = Math.min(12, Math.max(0.1, fin(o.radius ?? 1, 1))) * (engine ? 0.45 : 1);
    b.life = (0.75 + 0.35 * Math.sqrt(b.r)) * (engine ? 0.7 : 1);
    b.vx = fin(o.velocity?.x ?? 0); b.vy = fin(o.velocity?.y ?? 0); b.vz = fin(o.velocity?.z ?? 0);
    const dx = fin(o.dir?.x ?? 0), dy = fin(o.dir?.y ?? 0), dz = fin(o.dir?.z ?? 0), l = Math.hypot(dx, dy, dz) || 1;
    b.dx = dx / l; b.dy = dy / l; b.dz = dz / l;
    b.floor = fin(o.floor ?? w.floorAt(at.x, at.y, at.z), at.y - b.r);
    b.seed = w.rand();
    b.temp = 0.6 + look.temp * 0.5; b.soot = clamp01(look.soot * (o.smoke ?? 1)); b.blue = engine ? 0 : look.blue;
    const many = Math.min(2, Math.max(0.2, fin(o.density ?? 1, 1)));
    b.n = Math.max(3, Math.round((5 + Math.min(5, b.r * 3) * Math.min(1.3, w.density)) * many));
    b.thick = Math.min(1, 0.5 + 0.5 * many);
    b.tr = o.tint ? o.tint[0] : 1; b.tg = o.tint ? o.tint[1] : 1; b.tb = o.tint ? o.tint[2] : 1; b.ta = o.tint ? 1 : 0;
    w.stats.spawnedFire += b.n + 1;
  }

  step(dt: number, pool: FlamePool, w: FireWorld) {
    for (const b of this.balls) {
      if (!b.on) continue;
      b.age += dt;
      const t = b.age / b.life;
      if (t >= 1) { b.on = false; continue; }
      const drag = Math.exp(-dt * 2);
      b.x += (b.vx + w.wind.x * 0.5) * dt; b.y += b.vy * dt; b.z += (b.vz + w.wind.z * 0.5) * dt;
      b.vx *= drag; b.vy *= drag; b.vz *= drag;
      const grow = 1 - Math.exp(-t * 7), lift = b.r * (0.3 * t + 0.9 * t * t), fade = clamp01(t * 14) * (1 - clamp01((t - 0.55) / 0.45)) * b.thick;
      const cx = b.x + b.dx * b.r * grow * 0.6, cy = b.y + b.dy * b.r * grow * 0.6 + lift, cz = b.z + b.dz * b.r * grow * 0.6;
      const heat = b.temp * (1.15 - 0.6 * t);
      this.put(pool, b, cx, cy, cz, b.r * (0.9 + 0.9 * grow), heat * 1.05, fade, b.seed, t, 0.2);
      for (let i = 0; i < b.n; i++) {
        const a = (i / b.n) * Math.PI * 2 + b.seed * 6, roll = (i * 2.4 + b.seed * 5) + t * 3.2;
        const k = ((i * 0.618 + b.seed) % 1), ring = b.r * (0.45 + 0.25 * Math.sin(roll)) * (0.3 + 0.7 * grow);
        const x = cx + Math.cos(a) * ring, z = cz + Math.sin(a) * ring, y = Math.max(b.floor + b.r * 0.25, cy + Math.cos(roll) * b.r * 0.4 * grow + (k - 0.5) * b.r * 0.3);
        const own = clamp01(1 - (t - k * 0.15) * 0.4);
        this.put(pool, b, x, y, z, b.r * (0.5 + 0.6 * grow) * (0.8 + 0.4 * k), heat * (0.8 + 0.2 * k) * (0.85 + 0.15 * own), fade * 0.9, k, t, roll * 0.5);
      }
    }
  }

  private put(pool: FlamePool, b: Ball, x: number, y: number, z: number, size: number, heat: number, alpha: number, seed: number, t: number, roll: number) {
    const o = pool.next();
    if (o < 0) return;
    const d = pool.data;
    d[o] = x; d[o + 1] = y; d[o + 2] = z; d[o + 3] = size;
    d[o + 4] = 0; d[o + 5] = size; d[o + 6] = 0; d[o + 7] = BALL;
    d[o + 8] = 0; d[o + 9] = 0; d[o + 10] = 0; d[o + 11] = seed;
    d[o + 12] = heat; d[o + 13] = alpha; d[o + 14] = t * 0.8 + seed; d[o + 15] = roll;
    d[o + 16] = seed * 3; d[o + 17] = seed * 5; d[o + 18] = 0.9 / Math.max(0.2, size); d[o + 19] = 0.5;
    d[o + 20] = b.tr; d[o + 21] = b.tg; d[o + 22] = b.tb; d[o + 23] = b.ta;
    d[o + 24] = b.blue; d[o + 25] = b.soot * clamp01(0.3 + t); d[o + 26] = Math.min(1, size * 0.25); d[o + 27] = 0.05 + t * t * 0.6;
    d[o + 28] = size; d[o + 29] = b.floor; d[o + 30] = 0; d[o + 31] = roll;
  }

  clear() { for (const b of this.balls) b.on = false; }
}
