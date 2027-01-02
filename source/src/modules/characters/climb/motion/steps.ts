import { WeightedDrive, WeightedFacing } from './drive.ts';
import { clamp, damp, ease, mix } from '../../motionfx/pose.ts';

const DT = 1 / 60, N = 96, STEPS = 3, NA = 6, NL = 3, NC = NA * NL;

export class Steps {
  private drive = new WeightedDrive(); private facing = new WeightedFacing(); private v = { x: 0, z: 0 };
  private px = new Float32Array(N); private pz = new Float32Array(N); private pf = new Float32Array(N);
  private pc = new Float32Array(N); private ps = new Float32Array(N);
  low = 0.06;
  readonly x = new Float32Array(STEPS); readonly z = new Float32Array(STEPS);
  along = 0;
  cadence = 1; private goal = 1; private since = 1;
  private cx = new Float64Array(STEPS * NC); private cz = new Float64Array(STEPS * NC);
  private dp = new Float64Array(STEPS * NC); private from = new Int8Array(STEPS * NC);
  private pick = new Int8Array(STEPS);
  supX = 0; supZ = 0;

  reset() { this.cadence = this.goal = 1; this.along = 0; this.since = 1; }
  relax(dt: number) { this.goal = 1; this.cadence += (1 - this.cadence) * damp(5, dt); this.along -= this.along * damp(8, dt); }

  roll(x: number, z: number, vx: number, vz: number, facing: number, face: number, turn: number, want: number, rate: number) {
    const D = this.drive, F = this.facing, v = this.v, aim = face + turn, wx = -Math.sin(aim), wz = -Math.cos(aim);
    D.foresee(); F.vel = 0; v.x = vx; v.z = vz;
    let yaw = facing, done = 0;
    const whole = Math.abs(turn), dir = Math.sign(turn) || 1;
    for (let i = 0; i < N; i++) {
      const f = face + dir * done;
      this.px[i] = x; this.pz[i] = z; this.pf[i] = f; this.pc[i] = Math.cos(f); this.ps[i] = Math.sin(f);
      const was = Math.hypot(v.x, v.z);
      D.step(v, wx, wz, want, yaw, false, DT);
      x += v.x * DT; z += v.z * DT;
      if (D.aim !== null) yaw = F.step(yaw, D.bend(yaw, D.aim), D.style, was, DT, D.rate);
      done = Math.min(whole, done + rate * DT * mix(0.5, 1, ease(0, 0.6, whole - done)));
    }
  }

  private at(t: number) { return clamp(Math.round(t / DT), 0, N - 1); }
  right(t: number, x: number, z: number, S: number) {
    const i = this.at(t);
    return ((x - this.px[i]) * this.pc[i] - (z - this.pz[i]) * this.ps[i]) / S;
  }

  drift(t: number, S: number, out: { x: number; z: number }) {
    const i = this.at(t), dx = (this.px[i] - this.px[0]) / S, dz = (this.pz[i] - this.pz[0]) / S;
    out.x = dx * this.pc[0] - dz * this.ps[0]; out.z = dx * this.ps[0] + dz * this.pc[0];
    return out;
  }

  private solve(s: number, t: number, gap: number, ahead: number, hold: number, ox: number, oz: number, S: number) {
    const low = this.low;
    for (let n = 0; n < STEPS; n++) {
      const side = (s + n) % 2 ? 1 : -1, t0 = t + n * gap, i = this.at(t0), c0 = this.pc[i], s0 = this.ps[i];
      const im = this.at(t0 + hold * 0.35), il = this.at(t0 + hold * 0.6);
      for (let c = 0; c < NC; c++) {
        const across = side * (low + (c % NA) * 0.025), dl = (Math.floor(c / NA) - 1) * 0.08;
        const lx = across * S, lz = (-ahead + dl) * S, k = n * NC + c;
        const x = this.px[i] + lx * c0 + lz * s0, z = this.pz[i] + lz * c0 - lx * s0;
        this.cx[k] = x; this.cz[k] = z;
        const mid = ((x - this.px[im]) * this.pc[im] - (z - this.pz[im]) * this.ps[im]) / S * side;
        const late = ((x - this.px[il]) * this.pc[il] - (z - this.pz[il]) * this.ps[il]) / S * side;
        const bx = this.px[im] + this.supX, bz = this.pz[im] + this.supZ;
        const sup = Math.hypot(x - bx, z - bz) / S;
        const own = Math.max(0, low + 0.02 - mid) * 12 + Math.max(0, low - late) * 6 + Math.max(0, mid - low - 0.06) * 10 + Math.abs(across * side - low - 0.03) * 3 + Math.abs(dl) * 1.5 + Math.max(0, sup - 0.2) * 1.5;
        if (!n) {
          const clear = (across - this.right(t0, ox, oz, S)) * side;
          this.dp[k] = own + Math.max(0, 0.1 - clear) * 6 + Math.max(0, clear - 0.3) * 4;
          continue;
        }
        let bc = Infinity, bj = 0;
        for (let j = 0; j < NC; j++) {
          const p = (n - 1) * NC + j;
          if (this.dp[p] >= bc) continue;
          const prev = ((this.cx[p] - this.px[i]) * c0 - (this.cz[p] - this.pz[i]) * s0) / S;
          const clear = (across - prev) * side, v = this.dp[p] + Math.max(0, 0.1 - clear) * 6 + Math.max(0, clear - 0.3) * 4;
          if (v < bc) { bc = v; bj = j; }
        }
        this.dp[k] = bc + own; this.from[k] = bj;
      }
    }
    let bc = Infinity, bj = 0;
    for (let c = 0; c < NC; c++) if (this.dp[(STEPS - 1) * NC + c] < bc) { bc = this.dp[(STEPS - 1) * NC + c]; bj = c; }
    for (let n = STEPS - 1; n >= 0; n--) { this.pick[n] = bj; this.x[n] = this.cx[n * NC + bj]; this.z[n] = this.cz[n * NC + bj]; bj = this.from[n * NC + bj]; }
    return bc;
  }

  plan(s: number, t: number, gap: number, ahead: number, hold: number, ox: number, oz: number, S: number) {
    const side = s ? 1 : -1;
    this.solve(s, t, gap, ahead, hold, ox, oz, S);
    const c = this.pick[0];
    this.along = (Math.floor(c / NA) - 1) * 0.08;
    return side * (this.low + (c % NA) * 0.025);
  }

  wait(s: number, t: number, per: number, ahead: number, hold: number, ox: number, oz: number, S: number) {
    let best = Infinity, pick = 0;
    for (let i = 0; i < 4; i++) {
      const w = i * 0.06, cost = this.solve(s, t + w * per, per * 0.5, ahead, hold, ox, oz, S) + w * 2;
      if (cost < best) { best = cost; pick = w; }
    }
    return pick;
  }

  rhythm(s: number, t: number, gap: number, ahead: number, hold: number, ox: number, oz: number, S: number, k: number, dt: number) {
    this.since += dt;
    if (this.since >= 0.05) {
      this.since = 0;
      let best = Infinity, bc = 1;
      for (let i = 0; i < 3; i++) {
        const c = 1 + i * 0.12, cost = this.solve(s, t / c, gap / c, ahead, hold / c, ox, oz, S) + (c - 1) * 1.5 + Math.abs(c - this.goal) * 0.5;
        if (cost < best) { best = cost; bc = c; }
      }
      this.goal = mix(1, bc, k);
    }
    this.cadence += (this.goal - this.cadence) * damp(8, dt);
  }
}
