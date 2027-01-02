import { WeightedDrive, WeightedFacing } from './drive.ts';
import { clamp, damp, ease } from '../../motionfx/pose.ts';

const DT = 1 / 30, N = 30, G = 9.81, H = 0.95;

export class Balance {
  private drive = new WeightedDrive(); private facing = new WeightedFacing(); private v = { x: 0, z: 0 };
  private px = new Float32Array(N + 1); private pz = new Float32Array(N + 1);
  private ax = new Float32Array(N + 1); private az = new Float32Array(N + 1);
  pushX = 0; pushZ = 0;
  leanX = 0; leanZ = 0;
  supX = 0; supZ = 0;
  offX = 0; offZ = 0;
  sink = 0;
  brake = 0;
  momX = 0; momZ = 0; momY = 0;
  legY = 0; rise = 0;
  over = 0;
  private vx = 0; private vz = 0; private spin = 0; private legWas = 0; private hipWas = 0; private overV = 0;

  reset() { this.pushX = this.pushZ = this.leanX = this.leanZ = this.supX = this.supZ = this.offX = this.offZ = this.sink = this.brake = this.momX = this.momZ = this.momY = this.vx = this.vz = this.spin = this.legY = this.rise = this.over = this.overV = this.legWas = this.hipWas = 0; }

  solve(x: number, z: number, vx: number, vz: number, facing: number, aim: number, want: number, entry: number, whirl: number, scale: number, dt: number) {
    const D = this.drive, F = this.facing, v = this.v, wx = -Math.sin(aim), wz = -Math.cos(aim);
    D.foresee(); F.vel = 0; v.x = vx; v.z = vz;
    let yaw = facing, cx = x, cz = z;
    this.px[0] = x; this.pz[0] = z;
    for (let i = 0; i < N; i++) {
      const ox = v.x, oz = v.z, was = Math.hypot(ox, oz);
      D.step(v, wx, wz, want, yaw, false, DT);
      if (i === 0 && D.planting) D.entry = Math.max(D.entry, entry);
      cx += v.x * DT; cz += v.z * DT;
      if (D.aim !== null) yaw = F.step(yaw, D.bend(yaw, D.aim), D.style, was, DT, D.rate);
      this.px[i + 1] = cx; this.pz[i + 1] = cz;
      this.ax[i] = (v.x - ox) / DT; this.az[i] = (v.z - oz) / DT;
    }
    let sx = 0, sz = 0, w = 0;
    for (let i = 0; i < 12; i++) { const k = Math.exp(-i / 5); sx += this.ax[i] * k; sz += this.az[i] * k; w += k; }
    sx /= w; sz /= w;
    const m = damp(16, dt);
    this.pushX += (sx - this.pushX) * m; this.pushZ += (sz - this.pushZ) * m;

    let bk = 0;
    const sp = Math.hypot(vx, vz);
    if (sp > 0.3) for (let i = 0; i < 8; i++) bk = Math.max(bk, -(this.ax[i] * vx + this.az[i] * vz) / sp * ease(0.5, 3, sp));
    this.brake += (bk - this.brake) * damp(bk > this.brake ? 30 : 5, dt);
    const rx = -this.pushX / G * H * scale, rz = -this.pushZ / G * H * scale, r = Math.hypot(rx, rz), most = 0.32;
    const held = r > 1e-5 ? most * Math.tanh(r / most) / r : 0;
    this.supX = rx * held; this.supZ = rz * held;
    const lx = -this.supX / H, lz = -this.supZ / H;
    const n = damp(18, dt), ox = this.leanX, oz = this.leanZ;
    this.leanX += (lx - this.leanX) * n; this.leanZ += (lz - this.leanZ) * n;
    this.offX = -this.supX * 0.2; this.offZ = -this.supZ * 0.2;
    const reach = Math.hypot(this.supX, this.supZ), load = Math.hypot(this.pushX, this.pushZ);
    const sink = 0.9 * (H - Math.sqrt(Math.max(0.1, H * H - reach * reach))) + 0.01 * ease(8, 25, load) + 0.04 * ease(6, 22, this.brake);
    this.sink += (clamp(sink, 0, 0.07) - this.sink) * damp(sink > this.sink ? 24 : 7, dt);

    if (dt > 0) {
      const k = damp(12, dt);
      this.vx += ((this.leanX - ox) / dt - this.vx) * k; this.vz += ((this.leanZ - oz) / dt - this.vz) * k;
      this.spin += (whirl - this.spin) * k;
      this.momX = this.vx; this.momZ = this.vz; this.momY = this.spin;
    }
  }

  feel(split: number, hip: number, carry: number, dt: number, fresh: boolean) {
    if (fresh || dt <= 0) { this.legWas = split; this.hipWas = hip; return; }
    const k = damp(14, dt);
    this.legY += (clamp((split - this.legWas) / dt, -8, 8) - this.legY) * k;
    this.rise += (clamp((hip - this.hipWas) / dt, -2, 2) - this.rise) * k;
    this.legWas = split; this.hipWas = hip;
    const to = clamp(carry * 0.012, -0.04, 0.06);
    const n = Math.min(8, Math.ceil(dt * 120)), h = dt / n;
    for (let i = 0; i < n; i++) { this.overV += ((to - this.over) * 120 - this.overV * 11) * h; this.over += this.overV * h; }
  }

  at(t: number, out: { x: number; z: number }) {
    const i = clamp(Math.round(t / DT), 0, N);
    out.x = this.px[i]; out.z = this.pz[i];
    return out;
  }

  supportAt(t: number, scale: number, out: { x: number; z: number }) {
    const i0 = clamp(Math.round(t / DT), 0, N - 1);
    let sx = 0, sz = 0, c = 0;
    for (let i = i0; i < Math.min(N, i0 + 6); i++) { sx += this.ax[i]; sz += this.az[i]; c++; }
    const rx = -sx / c / G * H * scale, rz = -sz / c / G * H * scale, r = Math.hypot(rx, rz), most = 0.32;
    const held = r > 1e-5 ? most * Math.tanh(r / most) / r : 0;
    out.x = rx * held; out.z = rz * held;
    return out;
  }
}
