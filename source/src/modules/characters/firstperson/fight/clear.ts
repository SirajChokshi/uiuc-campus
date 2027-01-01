import { clamp, ramp } from '../gait/kit.ts';

interface V3 { x: number; y: number; z: number }
const v3 = (): V3 => ({ x: 0, y: 0, z: 0 });

const ROOM = 0.3;

export class Theirs {
  on = false;
  hands: [V3, V3] = [v3(), v3()];
  chest = v3();
  dx = 0; dy = 0;

  find(x: number, y: number, z: number) {
    this.dx = this.dy = 0;
    if (!this.on) return;
    const u = x / z, v = y / z;
    for (let i = 0; i < 2; i++) {
      const h = this.hands[i];
      if (h.z < 0.2) continue;
      const close = ramp(1.05, 0.7, h.z);
      if (close <= 0) continue;
      const hu = h.x / h.z, hv = h.y / h.z;
      const out = h.x > this.chest.x ? 1 : -1, t = clamp((hv - v) / 0.3, -0.2, 1);
      const ou = u - (hu + out * 0.08 * t), ov = v - (hv - 0.3 * t), d = Math.hypot(ou, ov);
      if (d >= ROOM) continue;
      const k = (ROOM - d) * close;
      this.dy -= k * 0.8;
      this.dx += clamp(ou / 0.1, -1, 1) * k * 0.5;
    }
    this.dx = clamp(this.dx, -0.1, 0.1); this.dy = Math.max(this.dy, -0.18);
  }
}
