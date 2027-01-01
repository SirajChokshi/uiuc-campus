

const PACE = 0.8, TURN = 2.5;
const LINGER = 0.25, FADE = 0.4;

export class Gait {
  readonly out = new Float32Array(16);
  private x = 0; private y = 0; private z = 0; private yaw = 0; private t = -1;
  private level = 0; private hold = 0;

  follow(x: number, y: number, z: number, yaw: number, t: number): number {
    const dt = t - this.t;
    if (this.t >= 0 && dt === 0) return this.level;
    const d = Math.hypot(x - this.x, y - this.y, z - this.z);
    if (this.t < 0 || !(dt > 0) || dt > 0.5 || d > 4) { this.level = this.hold = 0; }
    else {
      const turn = Math.abs(Math.atan2(Math.sin(yaw - this.yaw), Math.cos(yaw - this.yaw)));
      const want = Math.min(1, Math.max(0, (Math.max(d / dt / PACE, turn / dt / TURN) - 0.2) / 0.8));
      if (want >= this.level && want > 0) { this.level = want; this.hold = LINGER; }
      else if (want > 0.5) this.hold = LINGER;
      else if (this.hold > 0) this.hold -= dt;
      else this.level = Math.max(want, this.level - dt / FADE);
    }
    this.x = x; this.y = y; this.z = z; this.yaw = yaw; this.t = t;
    return this.level;
  }

  place(U: Float32Array, at: number, view: ArrayLike<number>, level: number): Float32Array {
    const o = this.out;
    for (let r = 0; r < 3; r++) {
      const a = U[at + r * 4], b = U[at + r * 4 + 1], c = U[at + r * 4 + 2], w = U[at + r * 4 + 3];
      const i = a * view[0] + b * view[4] + c * view[8], j = a * view[1] + b * view[5] + c * view[9], k = a * view[2] + b * view[6] + c * view[10];
      o[r * 4] = i; o[r * 4 + 1] = j; o[r * 4 + 2] = k;
      o[r * 4 + 3] = w - (i * view[12] + j * view[13] + k * view[14]);
    }
    for (let i = 0; i < 3; i++) o[12 + i] = U[at + 12 + i] + 0.02;
    o[15] = level;
    return o;
  }
}
