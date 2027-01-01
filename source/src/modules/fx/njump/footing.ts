import type { V3 } from '../../../core/physics.ts';
import type { Surface } from '../ground.ts';
import { CHIP, HIT } from '../pool.ts';
import type { Fx } from '../system.ts';

export const dusty = (surf: Surface) => surf.dust >= 0.6;

export function landOn(s: Fx, surf: Surface, at: V3, speed: number) {
  const k = Math.min(1.5, speed / 8), fx = s.fx;
  if (dusty(surf)) s.auto('dust', at, { count: Math.ceil(4 * k), scale: 0.35 * k, rgb: surf.color, alpha: 0.6, floor: at.y });
  if (!surf.bits || speed < 5) return;
  const n = Math.max(2, Math.round((3 + 4 * k) * (0.45 + 0.55 * Math.min(1.2, fx.density)) * fx.load));
  for (let i = 0; i < n; i++) {
    const a = fx.r(0, Math.PI * 2), sp = fx.r(0.6, 1.6) * k;
    const p = fx.chip(at.x + fx.sym(0.2), at.y + 0.06, at.z + fx.sym(0.2), at.y, CHIP.chunk, surf.bits, fx.r(0.025, 0.045));
    p.vel(Math.cos(a) * sp, fx.r(0.8, 1.6), Math.sin(a) * sp);
    p.rest = 0.4; p.life = 1.2; p.hit = HIT.bounce;
    fx.chips.spawn(p);
  }
}
