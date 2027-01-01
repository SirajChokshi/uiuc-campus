import type { V3 } from '../../../core/physics.ts';
import type { Clear } from '../camrig/boom.ts';
import { clamp, lerp, ramp } from '../camrig/math.ts';

export const STEEPEST = 0.48;
export const TURN = 0.4;
const ASIDE = 0.62, ABOVE = 0.36;

export const pressed = (depth: number) => 1 - ramp(0.25, 0.8, depth);

const ENOUGH = 0.16;

export class CloseView {
  s = 0; u = 0; b = 0;
  on = false;
  private d: V3 = { x: 0, y: 0, z: 0 };
  private p: V3 = { x: 0, y: 0, z: 0 };

  private fits(root: V3, yaw: number, s: number, u: number, b: number, seek: Clear) {
    const sn = Math.sin(yaw), c = Math.cos(yaw), x = c * s + sn * b, z = c * b - sn * s, l = Math.hypot(x, u, z), d = this.d, p = this.p;
    d.x = x / l; d.y = u / l; d.z = z / l;
    p.x = root.x + x; p.y = root.y + u; p.z = root.z + z;
    return seek(root, d, l) >= l * 0.995;
  }

  private depth(root: V3, yaw: number, s: number, u: number, deep: number, seek: Clear) {
    if (!this.fits(root, yaw, s, u, 0, seek)) return -1;
    const d = this.d; d.x = Math.sin(yaw); d.y = 0; d.z = Math.cos(yaw);
    const b = Math.max(0, seek(this.p, d, deep) - 0.01);
    return b > 0.02 && !this.fits(root, yaw, s, u, b, seek) ? -1 : b;
  }

  spread(root: V3, yaw: number, s: number, u: number, b: number, bs: number, bb: number, deep: number, seek: Clear, now = 0) {
    const k = pressed(b - bb);
    this.on = false;
    if (k <= 0) return false;
    const first = Math.sign(s) || Math.sign(now) || 1, wide = (s - bs) * first >= 0.4;
    if (!wide && k < 0.5) return false;
    const w = wide ? k : 1, up = lerp(u, Math.min(u, ABOVE), w);
    let best = -Infinity;
    for (let n = 0; n < 4; n++) {
      const hand = n < 2 ? first : -first, near = n & 1;
      if (n >= 2 && k < 0.5) break;
      const to = bs + hand * lerp(wide ? (s - bs) * hand : ASIDE, ASIDE - near * 0.1, w), high = up + near * 0.04 * w;
      const back = this.depth(root, yaw, to, high, deep, seek);
      if (back < 0 || back < b - (wide ? 0.04 : 0.2)) continue;
      if ((n >= 2 || !wide) && !this.fits(root, yaw, to + hand * 0.2, high, back, seek)) continue;
      const depth = back - bb;
      if (n === 0 && depth >= ENOUGH && now * hand > -0.2) { this.s = to; this.u = high; this.b = back; return (this.on = true); }
      const worth = Math.min(depth, ENOUGH + 0.1) * 10 - near * 0.3 - (n >= 2 ? 0.5 : 0) + (now * hand > 0.2 ? 0.8 : 0);
      if (worth > best) { best = worth; this.s = to; this.u = high; this.b = back; }
    }
    if (best === -Infinity) return false;
    const lift = 0.08 * (1 - ramp(0.04, 0.14, this.b - bb));
    if (lift > 0.005 && this.fits(root, yaw, this.s, this.u + lift, this.b, seek)) this.u += lift;
    return (this.on = true);
  }
}

export function turnFor(lean: number, a: number, up: number, f: number, most: number, half: number, aspect: number) {
  const k = pressed(f);
  if (k <= 0 || Math.abs(a) < 0.2) return lean;
  const side = Math.abs(a), drop = up - 0.12, c = Math.cos(STEEPEST * 0.85), sn = Math.sin(STEEPEST * 0.85);
  const e = 0.7 * half * aspect, p = side - e * f * c, q = f + e * side * c;
  const need = Math.acos(clamp((e * drop * sn) / Math.hypot(p, q), -1, 1)) - Math.atan2(q, p);
  const usual = Math.abs(lean);
  if (need <= usual) return lean;
  return Math.sign(a) * lerp(usual, Math.min(need, Math.max(most, TURN)), k);
}

export function tiltFor(want: number, a: number, up: number, f: number, half: number, pitch: number) {
  const look = clamp((pitch - 0.13) * 0.5, -0.2, 0.3), more = Math.max(0, look);
  const at = (y: number, k: number) => Math.atan2(up - y, f) - Math.atan(k * half);
  const beside = ramp(0.25, 0.5, Math.abs(a));
  const calm = lerp(want, Math.min(want, at(-0.32, 0.86) + look), beside * pressed(f));
  const most = Math.max(STEEPEST + more, Math.min(at(0.12, 0.6), lerp(0.85, 0.52 + more, beside)));
  return Math.max(pitch, Math.min(calm, most));
}
