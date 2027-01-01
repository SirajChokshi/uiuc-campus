const F = 24;
const X = 0, Y = 1, Z = 2, VX = 3, VY = 4, VZ = 5, AGE = 6, LIFE = 7, SIZE = 8, SEED = 9, HEAT = 10, LIFT = 11, DRAG = 12, CX = 13, CZ = 14, SWIRL = 15,
  FLOOR = 16, CEIL = 17, R = 18, G = 19, B = 20, OWNER = 21, WX = 22, WZ = 23;

export function emberColor(t: number, out: Float32Array, o: number) {
  if (t > 0.6) { const k = (t - 0.6) / 0.4; out[o] = 1; out[o + 1] = 0.32 + 0.25 * k; out[o + 2] = 0.04 + 0.1 * k; }
  else if (t > 0.3) { const k = (t - 0.3) / 0.3; out[o] = 1; out[o + 1] = 0.12 + 0.2 * k; out[o + 2] = 0.01 + 0.03 * k; }
  else { const k = t / 0.3; out[o] = 0.55 + 0.45 * k; out[o + 1] = 0.03 + 0.09 * k; out[o + 2] = 0.005 + 0.01 * k; }
}

export class EmberPool {
  readonly max: number;
  readonly d: Float32Array;
  n = 0;
  private next = 0;
  private at = 0;

  constructor(max: number) { this.max = max; this.d = new Float32Array(max * F); }

  add(x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number, size: number, seed: number, owner: number) {
    let i = this.n;
    if (i < this.max) this.n++;
    else { i = this.next = (this.next + 1) % this.max; }
    const d = this.d, o = (this.at = i * F);
    d[o + X] = d[o + CX] = x; d[o + Y] = y; d[o + Z] = d[o + CZ] = z;
    d[o + VX] = vx; d[o + VY] = vy; d[o + VZ] = vz;
    d[o + AGE] = 0; d[o + LIFE] = life; d[o + SIZE] = size; d[o + SEED] = seed; d[o + HEAT] = 1;
    d[o + LIFT] = 1; d[o + DRAG] = 1.5; d[o + SWIRL] = 0; d[o + FLOOR] = -1e4; d[o + CEIL] = 1e4;
    d[o + R] = d[o + G] = d[o + B] = -1; d[o + OWNER] = owner; d[o + WX] = d[o + WZ] = 0;
    return this;
  }
  air(lift: number, drag: number, swirl: number, cx: number, cz: number, heat: number) {
    const d = this.d, o = this.at;
    d[o + LIFT] = lift; d[o + DRAG] = drag; d[o + SWIRL] = swirl; d[o + CX] = cx; d[o + CZ] = cz; d[o + HEAT] = heat;
    return this;
  }
  bounds(floor: number, ceil: number, wx: number, wz: number) {
    const d = this.d, o = this.at;
    d[o + FLOOR] = floor; d[o + CEIL] = ceil; d[o + WX] = wx; d[o + WZ] = wz;
    return this;
  }
  age(t: number) {
    const d = this.d, o = this.at, s = d[o + LIFE] * t;
    d[o + AGE] = s; d[o + X] += d[o + VX] * s * 0.6; d[o + Y] += d[o + VY] * s * 0.8; d[o + Z] += d[o + VZ] * s * 0.6;
    return this;
  }
  tint(r: number, g: number, b: number) { const d = this.d, o = this.at; d[o + R] = r; d[o + G] = g; d[o + B] = b; return this; }

  sweep(live: (owner: number) => boolean) {
    for (let i = 0; i < this.n;) {
      const o = i * F, id = this.d[o + OWNER];
      if (!id || live(id)) { i++; continue; }
      this.n--;
      if (i < this.n) this.d.copyWithin(o, this.n * F, (this.n + 1) * F);
    }
  }

  count(owner: number) {
    let n = 0;
    for (let i = 0; i < this.n; i++) if (this.d[i * F + OWNER] === owner) n++;
    return n;
  }

  holds(owner: number) {
    for (let i = 0; i < this.n; i++) if (this.d[i * F + OWNER] === owner) return true;
    return false;
  }

  step(dt: number, time: number, wx: number, wz: number) {
    const d = this.d;
    for (let i = 0; i < this.n;) {
      const o = i * F;
      if ((d[o + AGE] += dt) >= d[o + LIFE]) {
        this.n--;
        if (i < this.n) d.copyWithin(o, this.n * F, (this.n + 1) * F);
        continue;
      }
      const t = d[o + AGE] / d[o + LIFE], s = d[o + SEED] * 40, x = d[o + X], y = d[o + Y], z = d[o + Z];
      const hot = (1 - t) * (1 - t), drag = d[o + DRAG], k = (drag * dt) / (1 + drag * dt * 0.5);
      const ex = x - d[o + CX], ez = z - d[o + CZ], el = Math.sqrt(ex * ex + ez * ez + 0.04), sw = (d[o + SWIRL] * (1 - t)) / el;
      const ax = wx + d[o + WX] - ez * sw + Math.sin(y * 1.7 + time * 2.3 + s) * 1.5 + Math.sin(time * 7.1 + s * 1.7) * 1.1;
      const az = wz + d[o + WZ] + ex * sw + Math.cos(y * 1.9 - time * 2.1 + s * 1.3) * 1.5 + Math.cos(time * 6.3 + s) * 1.1;
      const ay = d[o + LIFT] * (0.6 + hot * 0.5) + Math.sin(x * 2.3 + time * 5.3 + s * 2) * 0.7 - 1.2 * t;
      d[o + VX] += (ax - d[o + VX]) * k;
      d[o + VY] += (ay - d[o + VY]) * k - (drag < 0.5 ? 8 * dt : drag < 1 ? 3 * dt : 0);
      d[o + VZ] += (az - d[o + VZ]) * k;
      d[o + X] = x + d[o + VX] * dt; d[o + Y] = y + d[o + VY] * dt; d[o + Z] = z + d[o + VZ] * dt;
      d[o + CX] += (wx + d[o + WX]) * dt * 0.6; d[o + CZ] += (wz + d[o + WZ]) * dt * 0.6;
      if (d[o + Y] < d[o + FLOOR]) {
        d[o + Y] = d[o + FLOOR];
        d[o + VY] = Math.abs(d[o + VY]) * 0.3;
        d[o + VX] *= 0.6; d[o + VZ] *= 0.6;
        d[o + AGE] += dt * 2;
      } else if (d[o + Y] > d[o + CEIL]) {
        d[o + Y] = d[o + CEIL];
        d[o + VY] = -Math.abs(d[o + VY]) * 0.2;
        d[o + LIFT] = 0;
      }
      i++;
    }
  }

  write(i: number, out: Float32Array, o: number, time: number, gain: number) {
    const d = this.d, e = i * F, t = Math.min(1, d[e + AGE] / d[e + LIFE]), s = d[e + SEED];
    const temp = d[e + HEAT] * Math.pow(1 - t, 1.1), twinkle = 0.7 + 0.3 * Math.sin(time * 19 + s * 90) * Math.sin(time * 7 + s * 30);
    const fade = Math.min(1, d[e + AGE] * 15) * Math.min(1, (1 - t) * 4);
    out[o] = d[e + X]; out[o + 1] = d[e + Y]; out[o + 2] = d[e + Z]; out[o + 3] = d[e + SIZE] * (1 - 0.3 * t);
    out[o + 4] = d[e + VX]; out[o + 5] = d[e + VY]; out[o + 6] = d[e + VZ]; out[o + 7] = Math.min(0.025 + s * 0.015, 0.3 / (Math.sqrt(d[e + VX] ** 2 + d[e + VY] ** 2 + d[e + VZ] ** 2) + 0.1));
    if (d[e + R] < 0) emberColor(temp, out, o + 8);
    else { out[o + 8] = d[e + R]; out[o + 9] = d[e + G]; out[o + 10] = d[e + B]; }
    out[o + 11] = gain * fade * twinkle * (0.8 + 4 * temp * temp);
    out[o + 12] = 0; out[o + 13] = s; out[o + 14] = temp; out[o + 15] = 0;
  }

  x(i: number) { return this.d[i * F + X]; }
  y(i: number) { return this.d[i * F + Y]; }
  z(i: number) { return this.d[i * F + Z]; }
  clear() { this.n = this.next = 0; }
}
