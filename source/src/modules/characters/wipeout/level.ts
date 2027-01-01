import type { RagdollStart } from './api.ts';
import { ANKLE, HEAD, KNEE, SHIN, THIGH, type Doll } from './doll.ts';

export class Level {
  private o: NonNullable<RagdollStart['level']>;
  constructor(o: NonNullable<RagdollStart['level']>) { this.o = o; }

  step(d: Doll, t: number, down: number, dt: number) {
    const { dx, dz, tilt, over, twist = 0 } = this.o, X = d.x;
    const hx = (X[0] + X[3]) / 2, hy = (X[1] + X[4]) / 2, hz = (X[2] + X[5]) / 2;
    const ux = X[HEAD * 3] - hx, uy = X[HEAD * 3 + 1] - hy, uz = X[HEAD * 3 + 2] - hz, l = Math.hypot(ux, uy, uz) || 1;
    const ax = dz, az = -dx, now = Math.atan2(ux * dx + uz * dz, uy), w = d.spin[0] * ax + d.spin[2] * az;
    if (down < 0) {
      const rate = Math.max(-5, Math.min(7, (tilt - now) / Math.max(0.15, over - t)));
      const side = (uz * dx - ux * dz) / l;
      d.roll(ax * rate - dx * side * 4, twist, az * rate - dz * side * 4, 18);
      return;
    }
    d.roll(0, 0, 0, 0);
    if (down > 0.6) return;
    if (now > 1.45 && w > 0) { const cut = -w * Math.min(1, dt * 25); d.twist(ax * cut, 0, az * cut); }
    const vx = d.vel[0], vy = d.vel[1], vz = d.vel[2];
    let moved = false;
    for (let i = 0; i < 2; i++) for (const [p, s] of [[KNEE + i, THIGH + i], [ANKLE + i, SHIN + i]]) {
      const up = X[p * 3 + 1] - hy;
      if (up < 0.15) continue;
      d.kick(s, -dx * 10 * dt, -Math.min(40, 60 * up) * dt, -dz * 10 * dt);
      moved = true;
    }
    if (moved) d.balance(vx, vy, vz);
  }
}
