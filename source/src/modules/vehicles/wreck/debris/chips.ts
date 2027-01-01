import { Matrix4, Quaternion, Vector3, Euler } from 'three';
import { INSTANCE, type Batch } from '../../batch.ts';
import { faceN, M, MeshBuilder, type P3 } from '../../mesh.ts';
import type { Part } from '../../model.ts';
import type { Car } from '../../vehicle.ts';

const X = 0, Y = 1, Z = 2, VX = 3, VY = 4, VZ = 5, YAW = 6, TILT = 7, SPIN = 8, FLIP = 9, FLOOR = 10, AGE = 11, LIFE = 12, LEN = 13, WID = 14, R = 15, G = 16, B = 17, STILL = 18, LIFT = 19, N = 20;

export function chipParts(): Part[] {
  const b = new MeshBuilder(), ring: P3[] = [[0.5, 0, 0.05], [0.18, 0.05, 0.3], [-0.3, 0.02, 0.26], [-0.5, 0.06, -0.05], [-0.12, 0.01, -0.22], [0.25, 0.04, -0.28]];
  const top: P3 = [0.05, 0.1, 0], low: P3 = [0.05, 0.02, 0];
  const tri = (a: P3, c: P3, d: P3, up: number, m = M.paint) => {
    let n = faceN(a, c, d, d);
    if (n[1] * up < 0) { [c, d] = [d, c]; n = [-n[0], -n[1], -n[2]]; }
    const i = b.vert(...a, ...n, m); b.vert(...c, ...n, m); b.vert(...d, ...n, m); b.tri(i, i + 1, i + 2);
  };
  for (let i = 0; i < ring.length; i++) { const a = ring[i], c = ring[(i + 1) % ring.length]; tri(top, a, c, 1); tri(low, a, c, -1, M.black); }
  return [{ geo: b.build(), skin: null }];
}

const m4 = new Matrix4(), q = new Quaternion(), e = new Euler(0, 0, 0, 'YXZ'), p = new Vector3(), s = new Vector3(), D = new Float32Array(INSTANCE);
D[5] = 2; D[15] = 1;

export class Chips {
  readonly cap: number;
  count = 0;
  private f: Float32Array;
  private owner: (object | null)[];
  private seed = 7;
  life = 40;
  terrain: ((x: number, z: number, y: number) => number) | null = null;

  constructor(cap: number) { this.cap = cap; this.f = new Float32Array(cap * N); this.owner = new Array(cap).fill(null); }

  rnd() { this.seed = (this.seed * 16807) % 2147483647; return this.seed / 2147483647; }
  private sym(k: number) { return (this.rnd() * 2 - 1) * k; }

  add(owner: object, x: number, y: number, z: number, vx: number, vy: number, vz: number, floor: number, size: number, r: number, g: number, b: number) {
    let i = this.count;
    if (i >= this.cap) {
      i = 0;
      for (let k = 1; k < this.cap; k++) if (this.f[k * N + AGE] > this.f[i * N + AGE]) i = k;
    } else this.count++;
    const f = this.f, o = i * N;
    f[o + X] = x; f[o + Y] = Math.max(y, floor + 0.05); f[o + Z] = z; f[o + VX] = vx; f[o + VY] = vy; f[o + VZ] = vz;
    f[o + YAW] = this.rnd() * 6.283; f[o + TILT] = this.sym(1.5); f[o + SPIN] = this.sym(14); f[o + FLIP] = this.sym(18);
    f[o + FLOOR] = floor; f[o + AGE] = 0; f[o + LIFE] = this.life * (0.75 + this.rnd() * 0.5);
    f[o + LEN] = size; f[o + WID] = size * (0.6 + this.rnd() * 1.1);
    f[o + R] = r; f[o + G] = g; f[o + B] = b; f[o + STILL] = 0;
    const t = this.terrain?.(x, z, floor) ?? NaN;
    f[o + LIFT] = Math.abs(floor - t) < 0.5 ? Math.max(0, floor - t) : NaN;
    this.owner[i] = owner;
  }

  private remove(i: number) {
    const last = --this.count;
    if (i !== last) { this.f.copyWithin(i * N, last * N, last * N + N); this.owner[i] = this.owner[last]; }
    this.owner[last] = null;
  }
  clear(owner: object) { for (let i = this.count - 1; i >= 0; i--) if (this.owner[i] === owner) this.remove(i); }

  where(i: number) { const o = i * N, f = this.f; return { x: f[o], y: f[o + 1], z: f[o + 2], still: !!f[o + STILL], r: f[o + R], g: f[o + G], b: f[o + B] }; }

  step(dt: number, cars: readonly Car[], seen: (x: number, y: number, z: number, r: number) => boolean) {
    const f = this.f;
    dt = Math.min(dt, 0.05);
    for (let c = 0; c < cars.length && this.count; c++) {
      const v = cars[c], sp = v.speed;
      if ((sp < 1.5 && sp > -1.5) || v.spec.two) continue;
      const cx = v.position.x, cz = v.position.z, hl = v.spec.l / 2, hw = v.spec.w / 2, fx = -Math.sin(v.yaw), fz = -Math.cos(v.yaw), way = sp < 0 ? -1 : 1;
      for (let o = 0, end = this.count * N; o < end; o += N) {
        const dx = f[o] - cx, dz = f[o + 2] - cz;
        if (dx > hl || dx < -hl || dz > hl || dz < -hl || f[o + AGE] < 1 || Math.abs(f[o + FLOOR] - v.position.y) > 1) continue;
        const along = dx * fx + dz * fz, across = dz * fx - dx * fz;
        if (Math.abs(along) > hl || Math.abs(across) > hw || along * way < 0) continue;
        const go = f[o + VX] * fx * way + f[o + VZ] * fz * way;
        if (go > Math.abs(sp) * 0.3) continue;
        const k = Math.min(12, Math.abs(sp)) * (0.35 + this.rnd() * 0.5), side = (across < 0 ? -1 : 1) * k * 0.5;
        f[o + VX] = fx * way * k - fz * side; f[o + VZ] = fz * way * k + fx * side; f[o + VY] = 0.4 + this.rnd() * k * 0.25;
        f[o + SPIN] = this.sym(12); f[o + FLIP] = this.sym(10); f[o + STILL] = 0;
      }
    }
    for (let i = this.count - 1; i >= 0; i--) {
      const o = i * N, age = (f[o + AGE] += dt);
      if (age > f[o + LIFE] && (age > f[o + LIFE] + 25 || !seen(f[o], f[o + 1], f[o + 2], 0.3))) { this.remove(i); continue; }
      if (f[o + STILL]) continue;
      f[o + VY] -= 9.8 * dt;
      f[o] += f[o + VX] * dt; f[o + 1] += f[o + VY] * dt; f[o + 2] += f[o + VZ] * dt;
      f[o + YAW] += f[o + SPIN] * dt;
      if (f[o + VY] < 0 && f[o + 1] < f[o + FLOOR] + 0.25 && f[o + LIFT] === f[o + LIFT]) {
        const t = this.terrain!(f[o], f[o + 2], f[o + FLOOR]) + f[o + LIFT];
        if (Math.abs(t - f[o + FLOOR]) < 0.6) f[o + FLOOR] = t;
      }
      const rest = f[o + FLOOR] + 0.02;
      if (f[o + 1] > rest) { f[o + TILT] += f[o + FLIP] * dt; continue; }
      f[o + 1] = rest;
      if (f[o + VY] < -1.5) { f[o + VY] *= -0.3; f[o + VX] *= 0.6; f[o + VZ] *= 0.6; f[o + FLIP] *= 0.5; f[o + SPIN] *= 0.7; continue; }
      f[o + VY] = 0;
      const v = Math.hypot(f[o + VX], f[o + VZ]), k = v > 0 ? Math.max(0, v - 7 * dt) / v : 0;
      f[o + VX] *= k; f[o + VZ] *= k; f[o + SPIN] *= k;
      const flat = Math.round(f[o + TILT] / 6.2832) * 6.2832;
      f[o + TILT] += (flat - f[o + TILT]) * Math.min(1, 14 * dt);
      if (v < 0.05) { f[o + TILT] = flat; f[o + STILL] = 1; }
    }
  }

  draw(batch: Batch, seen: (x: number, y: number, z: number, r: number) => boolean) {
    const f = this.f;
    for (let o = 0, end = this.count * N; o < end; o += N) {
      if (!seen(f[o], f[o + 1], f[o + 2], 0.2)) continue;
      const k = Math.min(1, (f[o + LIFE] + 25 - f[o + AGE]) / 2);
      D[0] = f[o + R]; D[1] = f[o + G]; D[2] = f[o + B];
      q.setFromEuler(e.set(f[o + TILT], f[o + YAW], 0));
      batch.add(m4.compose(p.set(f[o], f[o + 1], f[o + 2]), q, s.set(f[o + LEN] * k, f[o + LEN] * k * 1.6, f[o + WID] * k)), D);
    }
  }

  warm(batch: Batch, at: Vector3) { batch.add(m4.makeScale(0, 0, 0).setPosition(at), D); }
}
