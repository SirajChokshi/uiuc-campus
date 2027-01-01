import type { PlumeFade } from './popin/plume.ts';

export const TILE = { puff: 0, glow: 4, streak: 5, flame: 6, drop: 8, ring: 9, crown: 10, flash: 11, wisp: 12, splash: 14, spray: 15 } as const;
export const MODE = { billboard: 0, streak: 1, flat: 2, upright: 3, sheet: 4 } as const;
export const HIT = { none: 0, slide: 1, bounce: 2, die: 3, settle: 4 } as const;
export const CHIP = { chunk: 0, shard: 1, leaf: 2, paper: 3, panel: 4 } as const;

export class Spawn {
  x = 0; y = 0; z = 0;
  vx = 0; vy = 0; vz = 0;
  life = 1;
  delay = 0;
  size0 = 1; size1 = 1;
  r = 1; g = 1; b = 1; a = 1;
  r1 = 1; g1 = 1; b1 = 1;
  gravity = 0;
  drag = 0;
  wind = 0;
  flutter = 0;
  floor = -1e4;
  hit: number = HIT.none;
  bounce = 0.3;
  rot = 0; spin = 0;
  tile = 0;
  mode: number = MODE.billboard;
  glow = 0;
  stretch = 0.04;
  fadeIn = 0.1;
  fadeOut = 0.4;
  erode = 0;
  rest = 0;
  sheen = 0;
  swirl = 0;

  reset() {
    this.vx = this.vy = this.vz = 0;
    this.life = 1; this.delay = 0; this.size0 = this.size1 = 1;
    this.r = this.g = this.b = this.a = 1; this.r1 = this.g1 = this.b1 = 1;
    this.gravity = this.drag = this.wind = this.flutter = 0;
    this.floor = -1e4; this.hit = HIT.none; this.bounce = 0.3;
    this.rot = this.spin = 0; this.tile = 0; this.mode = MODE.billboard;
    this.glow = 0; this.stretch = 0.04; this.fadeIn = 0.1; this.fadeOut = 0.4; this.erode = 0; this.rest = 0; this.sheen = 0; this.swirl = 0;
    return this;
  }
  at(x: number, y: number, z: number) { this.x = x; this.y = y; this.z = z; return this; }
  vel(x: number, y: number, z: number) { this.vx = x; this.vy = y; this.vz = z; return this; }
  color(r: number, g: number, b: number, a = 1) { this.r = r; this.g = g; this.b = b; this.a = a; return this; }
  to(r: number, g: number, b: number) { this.r1 = r; this.g1 = g; this.b1 = b; return this; }
  size(a: number, b = a) { this.size0 = a; this.size1 = b; return this; }
}

const F = [
  'x', 'y', 'z', 'vx', 'vy', 'vz', 'age', 'life', 'size0', 'size1', 'r', 'g', 'b', 'a', 'r1', 'g1', 'b1',
  'gravity', 'drag', 'wind', 'flutter', 'floor', 'hit', 'bounce', 'rot', 'spin', 'tile', 'mode', 'glow', 'stretch',
  'fadeIn', 'fadeOut', 'erode', 'rest', 'seed', 'sheen', 'swirl',
] as const;
type Field = (typeof F)[number];

export interface Wind { x: number; z: number }

export const STRIDE = 20;

export class Pool {
  readonly cap: number;
  count = 0;
  readonly out: Float32Array;
  drawn = 0;
  plumes: PlumeFade | null = null;
  private f: Record<Field, Float32Array>;
  private cols: Float32Array[];
  private order: Uint32Array;
  private keys: Uint16Array;
  private buckets = new Uint32Array(1025);
  private next = 0;
  private seed = 0;
  private clock = 0;

  constructor(cap: number) {
    this.cap = cap;
    this.out = new Float32Array(cap * STRIDE);
    this.f = {} as Record<Field, Float32Array>;
    this.cols = F.map((k) => (this.f[k] = new Float32Array(cap)));
    this.order = new Uint32Array(cap);
    this.keys = new Uint16Array(cap);
  }

  get fill() { return this.count / this.cap; }
  clear() { this.count = this.drawn = 0; }

  spawn(s: Spawn) {
    if (!(s.life > 0) || !Number.isFinite(s.x + s.y + s.z + s.vx + s.vy + s.vz)) return;
    let i = this.count;
    if (i < this.cap) this.count++;
    else i = this.next = (this.next + 1) % this.cap;
    const f = this.f;
    f.x[i] = s.x; f.y[i] = s.y; f.z[i] = s.z; f.vx[i] = s.vx; f.vy[i] = s.vy; f.vz[i] = s.vz;
    f.age[i] = -s.delay; f.life[i] = s.life; f.size0[i] = s.size0; f.size1[i] = s.size1;
    f.r[i] = s.r; f.g[i] = s.g; f.b[i] = s.b; f.a[i] = s.a; f.r1[i] = s.r1; f.g1[i] = s.g1; f.b1[i] = s.b1;
    f.gravity[i] = s.gravity; f.drag[i] = s.drag; f.wind[i] = s.wind; f.flutter[i] = s.flutter;
    f.floor[i] = s.floor; f.hit[i] = s.hit; f.bounce[i] = s.bounce; f.rot[i] = s.rot; f.spin[i] = s.spin;
    f.tile[i] = s.tile; f.mode[i] = s.mode; f.glow[i] = s.glow; f.stretch[i] = s.stretch;
    f.fadeIn[i] = s.fadeIn; f.fadeOut[i] = s.fadeOut; f.erode[i] = s.erode; f.rest[i] = s.rest; f.sheen[i] = s.sheen; f.swirl[i] = s.swirl;
    f.seed[i] = (this.seed = (this.seed + 0.6180339887) % 1);
  }

  private kill(i: number) {
    const last = --this.count;
    if (i !== last) for (const c of this.cols) c[i] = c[last];
  }

  step(dt: number, wind: Wind) {
    const { x, y, z, vx, vy, vz, age, life, gravity, drag, wind: w, flutter, floor, hit, bounce, rot, spin, rest, seed, swirl } = this.f;
    const clock = (this.clock = (this.clock + dt) % 6283.185);
    for (let i = 0; i < this.count; i++) {
      const t = (age[i] += dt);
      if (t >= life[i]) { this.kill(i--); continue; }
      if (t < 0 || hit[i] === 5) continue;
      const k = Math.exp(-drag[i] * dt), wx = wind.x * w[i], wz = wind.z * w[i];
      vx[i] = wx + (vx[i] - wx) * k;
      vz[i] = wz + (vz[i] - wz) * k;
      vy[i] = (vy[i] - gravity[i] * dt) * k;
      let fx = 0, fy = 0, fz = 0;
      const sw = swirl[i];
      if (sw > 0) {
        const m = sw * (t < 1 ? t : 1), X = x[i] * 0.6, Y = y[i] * 0.8, Z = z[i] * 0.6;
        fx = Math.sin(Z + Y + clock * 0.5) * m; fz = Math.sin(X + Y - clock * 0.4) * m; fy = Math.sin(X * 1.3 + Z * 1.1 + clock * 0.6) * m * 0.4;
      }
      if (flutter[i] > 0) {
        const p = seed[i] * 40, q = t * (2.2 + seed[i] * 2.5) + p;
        fx += Math.sin(q) * flutter[i]; fz += Math.cos(q * 0.77 + p) * flutter[i];
      }
      x[i] += (vx[i] + fx) * dt; y[i] += (vy[i] + fy) * dt; z[i] += (vz[i] + fz) * dt;
      rot[i] += spin[i] * dt;
      if (y[i] < floor[i]) {
        switch (hit[i]) {
          case HIT.slide: y[i] = floor[i]; if (vy[i] < 0) vy[i] = 0; break;
          case HIT.die: this.kill(i--); break;
          case HIT.settle: y[i] = floor[i]; this.settle(i); break;
          case HIT.bounce:
            y[i] = floor[i];
            vy[i] = -vy[i] * bounce[i]; vx[i] *= 0.6; vz[i] *= 0.6; spin[i] *= 0.5;
            if (vy[i] < 0.6 && rest[i] > 0) this.settle(i);
            break;
        }
      }
    }
  }

  private settle(i: number) {
    const { age, life, rest, hit, fadeOut } = this.f;
    hit[i] = 5; this.f.glow[i] = 0;
    const left = rest[i] || 1;
    age[i] = 0; life[i] = left; fadeOut[i] = 0.7;
  }

  packSoft(cx: number, cy: number, cz: number) {
    const { x, y, z, vx, vy, vz, age, life, size0, size1, r, g, b, a, r1, g1, b1, rot, tile, mode, glow, stretch, fadeIn, fadeOut, erode, rest, floor, seed, sheen } = this.f;
    const { keys, order, buckets, out, plumes } = this;
    plumes?.track();
    buckets.fill(0);
    let n = 0;
    for (let i = 0; i < this.count; i++) {
      if (age[i] < 0) continue;
      const d = Math.hypot(x[i] - cx, y[i] - cy, z[i] - cz);

      const dd = glow[i] > 0 ? Math.max(0, d - 0.8) : d;
      const key = mode[i] === MODE.flat ? 0 : 1023 - Math.min(1022, (Math.sqrt(dd) * 60) | 0);
      keys[i] = key; buckets[key + 1]++; n++;
    }
    for (let k = 0; k < 1024; k++) buckets[k + 1] += buckets[k];
    for (let i = 0; i < this.count; i++) if (age[i] >= 0) order[buckets[keys[i]]++] = i;
    let o = 0;
    for (let j = 0; j < n; j++) {
      const i = order[j], t = age[i] / life[i];
      const keep = plumes && rest[i] < 0 ? plumes.at(x[i], y[i], z[i]) : 1;
      if (keep <= 0) continue;
      const grow = 1 - (1 - t) * (1 - t);
      const size = size0[i] + (size1[i] - size0[i]) * grow;
      const fin = fadeIn[i] > 0 ? Math.min(1, t / fadeIn[i]) : 1;
      const fout = t > fadeOut[i] ? 1 - (t - fadeOut[i]) / (1 - fadeOut[i]) : 1;
      out[o] = x[i]; out[o + 1] = y[i]; out[o + 2] = z[i]; out[o + 3] = size;
      out[o + 4] = r[i] * (1 + (r1[i] - 1) * t); out[o + 5] = g[i] * (1 + (g1[i] - 1) * t); out[o + 6] = b[i] * (1 + (b1[i] - 1) * t);
      out[o + 7] = a[i] * fin * fout * (fout * 0.5 + 0.5) * keep;
      if (mode[i] === MODE.sheet) {
        const l = (size * stretch[i]) / (Math.hypot(vx[i], vy[i], vz[i]) || 1);
        out[o + 8] = vx[i] * l; out[o + 9] = vy[i] * l; out[o + 10] = vz[i] * l;
      } else if (mode[i] === MODE.streak) { out[o + 8] = vx[i] * stretch[i]; out[o + 9] = vy[i] * stretch[i]; out[o + 10] = vz[i] * stretch[i]; }
      else { out[o + 8] = 0; out[o + 9] = mode[i] === MODE.upright ? stretch[i] : 0; out[o + 10] = 0; }
      out[o + 11] = rot[i];
      out[o + 12] = tile[i]; out[o + 13] = mode[i]; out[o + 14] = glow[i]; out[o + 15] = erode[i] * t;
      out[o + 16] = Math.max(floor[i], y[i] - 50); out[o + 17] = seed[i]; out[o + 18] = t; out[o + 19] = sheen[i];
      o += STRIDE;
    }
    return (this.drawn = o / STRIDE);
  }

  packChips() {
    const { x, y, z, age, life, size0, size1, r, g, b, rot, tile, glow, fadeOut, seed, hit, stretch, sheen } = this.f;
    const out = this.out;
    let n = 0;
    for (let i = 0, o = 0; i < this.count; i++) {
      if (age[i] < 0) continue;
      const t = age[i] / life[i];
      const s = t > fadeOut[i] ? Math.max(0, 1 - (t - fadeOut[i]) / (1 - fadeOut[i])) : 1;
      out[o] = x[i]; out[o + 1] = y[i]; out[o + 2] = z[i]; out[o + 3] = size0[i] * s;
      out[o + 4] = r[i]; out[o + 5] = g[i]; out[o + 6] = b[i]; out[o + 7] = glow[i] * (1 - t);
      out[o + 8] = rot[i]; out[o + 9] = seed[i]; out[o + 10] = size1[i]; out[o + 11] = stretch[i];
      out[o + 12] = tile[i]; out[o + 13] = hit[i] === 5 ? 1 : 0; out[o + 14] = sheen[i]; out[o + 15] = 0;
      n++; o += STRIDE;
    }
    return (this.drawn = n);
  }
}
