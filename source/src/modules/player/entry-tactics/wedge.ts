import type { Field } from '../fray/api.ts';
import { wrap } from '../melee/rules.ts';
import { inView } from './inview.ts';

const TAU = Math.PI * 2;

export class Wedge {
  at = 0;
  on = false;
  half: number;
  eyes = false;
  private usual: number;
  private seen = 0; private turn = 0;

  constructor(half = 0.95) { this.half = this.usual = half; }

  look(F: Field, dt: number) {
    const V = inView(F);
    this.eyes = !!V;
    if (V) { this.on = true; this.turn = 0; this.at = wrap(V.front); this.half = Math.PI - V.arc; return; }
    this.half = this.usual;
    const eye = F.ctx.camera?.position, me = F.player.position;
    const dx = eye ? eye.x - me.x : 0, dz = eye ? eye.z - me.z : 0, d = Math.hypot(dx, dz);
    if (!eye || d < 1 || d > 14 || F.player.cameraShotActive) { this.on = false; this.turn = 0; return; }
    const now = Math.atan2(dx, dz);
    if (this.on && dt > 0) this.turn += (Math.max(-3, Math.min(3, wrap(now - this.seen) / dt)) - this.turn) * Math.min(1, dt * 5);
    this.seen = now; this.on = true;
    this.at = wrap(now + Math.max(-0.4, Math.min(0.4, this.turn * 0.4)));
  }

  into(a: number) { return this.on ? Math.max(0, this.half - Math.abs(wrap(a - this.at))) : 0; }

  cost(a: number) { const i = this.into(a); return i > 0 ? (this.eyes ? 1 + Math.min(i, 1.5) * 4 : 1.5 + i * 6) : 0; }

  out(a: number, from = a) {
    if (!this.into(a)) return a;
    const off = wrap(a - this.at), side = Math.abs(off) > 0.3 ? off : wrap(from - this.at);
    return wrap(this.at + (side < 0 ? -this.half : this.half));
  }

  crosses(a: number, da: number) {
    if (!this.on || this.eyes || this.into(a)) return false;
    const to = wrap(this.at - a);
    return to * da > 0 && Math.abs(to) < Math.abs(da);
  }

  way(a: number, b: number, extra = 2.5) {
    const da = wrap(b - a);
    if (!this.crosses(a, da)) return da;
    const other = da - Math.sign(da) * TAU;
    return Math.abs(other) - Math.abs(da) < extra ? other : da;
  }
}
