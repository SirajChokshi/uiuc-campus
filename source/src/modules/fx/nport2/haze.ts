import type { Crash } from '../driving/crash.ts';
import { METAL, ramp, type Matter } from '../driving/model.ts';
import type { RGB } from '../effects.ts';
import type { Fx } from '../system.ts';

const FROM = 14.3, FULL = 27;
const GRIME: RGB = [0.42, 0.4, 0.38];

export function metalHaze(s: Fx, m: Matter, { v, other, at, sev, ox, oz, vx, vz, ovx = 0, ovz = 0, surf, floor }: Crash, half: number, k: number): boolean {
  if (m !== METAL) return false;
  const { fx } = s;
  const closing = Math.hypot(vx - ovx, vz - ovz) || 1.5 + sev * 24;
  const cx = (vx + ovx) * (other ? 0.3 : 0), cz = (vz + ovz) * (other ? 0.3 : 0);
  const y = Math.min(Math.max(at.y, floor + 0.4), floor + Math.min(0.8, v.size.y * 0.5));

  const loose = (surf?.dust ?? 0) * (surf?.kind === 'snow' ? 1 : 1 - ramp(0.1, 0.5, s.wet));
  if (surf && loose > 0.05 && closing > 7 && !s.claimed('dust', at)) {
    const hard = ramp(7, FULL, closing);
    for (const f of [1, -1]) fx.emit('dust', { x: at.x - oz * f * half, y: floor + 0.3, z: at.z + ox * f * half },
      { count: fx.n((2 + hard * 5) * k * loose), dir: { x: -oz * f, y: 0.3, z: ox * f }, scale: 0.6 + hard * 0.5, rgb: surf.color, alpha: 0.75, velocity: { x: cx, y: 0, z: cz }, floor });
  }
  if (closing < FROM || s.claimed('dust', at) || s.claimed('smoke', at)) return true;
  const hard = ramp(FROM, FULL, closing), n = Math.max(2, fx.n((4 + hard * 6) * k));
  fx.spawned.dust += n;
  for (let i = 0; i < n; i++) {
    const f = i % 2 ? 1 : -1, off = half * fx.r(0.3, 1.05), sp = fx.r(0.8, 2.2) * (0.7 + hard * 0.6), keep = fx.r(0.7, 1.3);
    const q = fx.puff(at.x - oz * f * off - ox * 0.1, y + fx.sym(0.15), at.z + ox * f * off - oz * 0.1, floor + 0.25, GRIME, 0.22 + hard * 0.14);
    q.vel(-oz * f * sp + cx * keep + fx.sym(0.4), fx.r(0, 0.5), ox * f * sp + cz * keep + fx.sym(0.4));
    q.size(fx.r(0.3, 0.45), fx.r(1, 1.5) * (0.8 + hard * 0.4));
    q.life = fx.r(0.5, 0.8) + hard * 0.15; q.drag = 3; q.gravity = 0.2; q.wind = 0.3; q.fadeIn = 0.08; q.fadeOut = 0.25;
    fx.loosen(q, 0.5);
  }
  return true;
}
