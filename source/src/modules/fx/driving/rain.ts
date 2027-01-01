import { C } from '../effects.ts';
import type { Surface } from '../ground.ts';
import { HIT, MODE, TILE } from '../pool.ts';
import type { Fx } from '../system.ts';

export const SOAK = 0, PAVED = 1, POOL = 2;
export type Strike = typeof SOAK | typeof PAVED | typeof POOL;
export const strikeOn = (s: Surface): Strike => (s.kind === 'hard' ? PAVED : s.kind === 'water' ? POOL : SOAK);

export const RIPPLE = 0.14;

const CELL = 0.25, SPAN = 128, MASK = SPAN - 1;

export class Rainfall {
  private s: Fx;
  private keys = new Float64Array(SPAN * SPAN).fill(NaN);
  private kinds = new Uint8Array(SPAN * SPAN);
  private age = 0;

  constructor(s: Fx) { this.s = s; }

  private at(x: number, z: number): number {
    const i = Math.floor(x / CELL), j = Math.floor(z / CELL), o = (i & MASK) * SPAN + (j & MASK), key = i * 100003 + j;
    if (this.keys[o] !== key) {
      const mx = (i + 0.5) * CELL, mz = (j + 0.5) * CELL;
      this.keys[o] = key;
      this.kinds[o] = this.s.ctx.geo.buildingAt(mx, mz) ? SOAK : strikeOn(this.s.surface(mx, mz));
    }
    return this.kinds[o];
  }

  update(dt: number) {
    const s = this.s, fx = s.fx;
    if ((this.age += dt) > 6) { this.age = 0; this.keys.fill(NaN); }
    const e = s.ctx.camera.matrixWorld.elements, fl = Math.hypot(e[8], e[10]) || 1, fxw = -e[8] / fl, fzw = -e[10] / fl;
    const n = fx.n(1300 * s.rain * fx.density * fx.load * dt);
    const glow = 0.05 + 0.22 * (1 - s.dark);
    for (let i = 0; i < n; i++) {
      const d = 1.5 + fx.rand() ** 1.1 * 13, side = fx.sym(0.8) * d + fx.sym(1);
      const x = s.cam.x + fxw * d - fzw * side, z = s.cam.z + fzw * d + fxw * side;
      const kind = this.at(x, z);
      if (kind === SOAK) continue;
      const g = s.ground(x, z);
      if (Math.abs(g - s.cam.y) > 25 || s.ctx.services?.env?.sheltered?.(x, g, z)) continue;
      fx.spawned.splash++;
      const y = g + 0.03, fade = 1 - (d / 16) ** 2;
      if (kind === POOL) {
        if (d < 11) fx.ring(x, y, z, fx.r(0.09, RIPPLE), fx.r(0.4, 0.6), 0.35 * fade, glow * 0.5);
        continue;
      }
      const w = Math.min(0.11, fx.r(0.045, 0.075) * (1 + d * 0.04));
      const q = fx.s.reset().at(x, y + 0.01, z).color(0.75, 0.8, 0.85, 0.8 * fade).size(w * 0.7, w * 1.3);
      q.mode = MODE.upright; q.tile = TILE.wisp; q.stretch = 0.8; q.life = fx.r(0.1, 0.18); q.glow = glow; q.fadeIn = 0.1; q.fadeOut = 0.3; q.sheen = 1;
      fx.soft.spawn(q);
      if (d < 7) {
        const o = fx.s.reset().at(x, y + 0.02, z).color(C.water[0], C.water[1], C.water[2], 0.45).size(0.01);
        o.vel(fx.sym(0.6), fx.r(0.7, 1.3), fx.sym(0.6));
        o.mode = MODE.streak; o.tile = TILE.drop; o.stretch = 0.015; o.gravity = 9.8; o.life = 0.3; o.floor = y; o.hit = HIT.die; o.fadeIn = 0; o.glow = glow;
        fx.soft.spawn(o);
      }
    }
  }
}
