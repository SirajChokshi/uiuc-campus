import { Sphere, type Frustum } from 'three/webgpu';
import type { FireBatch } from '../batch.ts';
import type { FireWorld, LiveFire, LivePatch } from '../layer.ts';
import { Bodies, BodyState, PATCHES, partOf, staysLow } from './body.ts';
import { BROAD, BROAD_ROLL, JET, LICK, ROLL, SHEET, WALL, WICK, WICKS } from './material.ts';
import type { FlamePool } from './pool.ts';

const TAU = Math.PI * 2;
const clamp01 = (v: number) => (v > 0 ? (v < 1 ? v : 1) : 0);
const smooth = (a: number, b: number, v: number) => { const t = clamp01((v - a) / (b - a)); return t * t * (3 - 2 * t); };
const fract = (v: number) => v - Math.floor(v);
const hash = (v: number) => fract(Math.sin(v * 127.1 + 311.7) * 43758.5453);
const fin = (v: number, d = 0) => (Number.isFinite(v) ? v : d);

export class FlameState {
  id = 0;
  phase = 0; flow = 0;
  lx = 0; ly = 0; lz = 0;
  show = 0;
  bed = 0;
  detail = 1;
  seen = 0;
  spawned = 0;
  fresh = true;
  body = new BodyState();
}

export function leanOf(f: LiveFire, w: FireWorld, out: { x: number; y: number; z: number }) {
  const l = f.spec.lean;
  const wx = w.wind.x * 0.2 + (l ? l.x * 0.4 : 0), wz = w.wind.z * 0.2 + (l ? l.z * 0.4 : 0), wn = Math.hypot(wx, wz);
  const wk = wn > 1e-4 ? (0.6 * Math.tanh(wn / 0.6)) / wn : 1;
  let x = wx * wk - f.vx * 0.2, z = wz * wk - f.vz * 0.2;
  const n = Math.hypot(x, z);
  out.y = Math.max(-0.4, Math.min(0.4, fin(-f.vy * 0.08)));
  if (!Number.isFinite(n)) { out.x = out.z = 0; return out; }
  if (n > 1e-4) { const k = (2.2 * Math.tanh(n / 2.2)) / n; x *= k; z *= k; }
  out.x = x; out.z = z;
  return out;
}

const areaCount = (p: LivePatch) => Math.max(2, Math.min(5, Math.round(1 + Math.sqrt(p.width * p.length) * 2)));
const seamCount = (p: LivePatch) => Math.max(2, Math.min(5, Math.round(Math.max(p.width, p.length) / 0.4) + 1));
const openingCount = (p: LivePatch) => Math.max(2, Math.min(5, Math.round(p.width * 1.8) + 1));
const broadCount = (p: LivePatch) => Math.max(1, Math.min(2, Math.round(p.width * 0.9)));
const TONGUE = 4;
export const TONGUES_COST = TONGUE * 6;
export const LONG_COST = TONGUE;
const HEAVY_MOST = 70;

export function costOf(p: LivePatch) {
  switch (p.shape) {
    case 'area': return areaCount(p) + 2;
    case 'seam': return seamCount(p) * 1.3 + 1;
    case 'opening': return openingCount(p) * 1.4 + 1;
    case 'jet': return 6;
    case 'point': return 2;
    default: { const never: never = p.shape; throw new Error(`unknown patch ${never}`); }
  }
}

export class Layout {
  private pool: FlamePool;
  private f!: LiveFire;
  private s!: FlameState;
  private t = 0;
  private fade = 1;
  private cx = 0; private cy = 0; private cz = 0;
  private trail = 0;
  private noise = 1;
  private tongues = 2;
  private scale = 1;
  private temp = 1;
  private tear = 1;
  private limit = 0;
  private share = 1;
  private bodies = new Bodies();
  private patch = 0;
  private join = 0;
  private roof = 1e5;
  private jx = 0; private jy = 0; private jz = 0;
  private tx = 0; private ty = 0; private tz = 0;

  view: Frustum | null = null;
  private ball = new Sphere();
  private ex = 0; private ey = 0; private ez = 0;

  constructor(pool: FlamePool) { this.pool = pool; }

  private facing(p: LivePatch) {
    if (p.shape !== 'opening' || !(this.bodies.heavy || this.bodies.car)) return 1;
    const dx = this.ex - p.x, dy = this.ey - p.y, dz = this.ez - p.z, l = Math.hypot(dx, dy, dz) || 1;
    if (this.bodies.car && partOf(p) === 'window') return smooth(-0.25, -0.05, (dx * p.ox + dz * p.oz) / (Math.hypot(dx, dz) || 1));
    return smooth(-0.6, -0.3, (dx * p.ox + dz * p.oz) / l + Math.max(0, dy / l) * 0.5);
  }

  private hidden(p: LivePatch) {
    if (!this.view) return false;
    this.ball.center.set(p.x, p.y + 1, p.z);
    this.ball.radius = Math.max(p.width, p.length) + p.height + 2;
    return !this.view.intersectsSphere(this.ball);
  }

  fire(f: LiveFire, s: FlameState, w: FireWorld, limit: number, dt: number) {
    this.f = f; this.s = s; this.t = w.time; this.fade = s.show; this.limit = limit;
    this.ex = w.cam.x; this.ey = w.cam.y; this.ez = w.cam.z;
    const p0 = f.patches[0];
    this.cx = p0 ? p0.x : f.x; this.cy = p0 ? p0.y : f.y; this.cz = p0 ? p0.z : f.z;
    this.trail = Math.min(1, Math.hypot(f.vx, f.vy, f.vz) / 8);
    this.scale = 0.85 / Math.min(1.8, Math.max(0.6, Math.sqrt(f.radius)));
    this.temp = 0.65 + f.look.temp * 0.45 - f.douse * 0.1 + f.surge * 0.05;
    this.tear = 1 + f.douse * 0.5 + Math.min(0.4, Math.hypot(s.lx, s.lz) * 0.3);
    const before = this.pool.count, B = this.bodies;
    let want = 0, left = 0, tongues = 0;
    for (const p of f.patches) if (p.heat > 0.005 && p.height > 0.005 && p.caught > 0) { want += costOf(p); left++; }
    B.find(f, s.body, s.phase, dt);
    if (B.heavy) { this.scale = 0.35; limit = Math.min(limit, before + HEAVY_MOST); this.limit = limit; }
    for (let t = 0; t < B.count; t++) if (B.heat[t] > 0.01) tongues++;
    this.join = 0;
    this.roof = 1e5;
    this.noise = this.scale;
    const each = Math.max(1, Math.min(TONGUE, Math.floor((limit - before - left) / Math.max(1, tongues * 2))));
    for (let t = 0; t < B.count && this.pool.count + each + left <= limit; t++) if (B.heat[t] > 0.01) this.tongue(t, each);
    this.share = Math.min(1, Math.max(0.15, (limit - this.pool.count) / Math.max(1, want * s.detail)));
    const J = s.body.join;
    for (let i = 0; i < f.patches.length; i++) {
      const p = f.patches[i];
      if (p.heat <= 0.005 || p.height <= 0.005 || p.caught <= 0) continue;
      this.patch = i;
      this.roof = 1e5;
      const seen = this.facing(p);
      if (seen < 0.02 || this.hidden(p)) { left--; continue; }
      this.fade = s.show * seen;
      if (partOf(p) === 'cabin') {
        this.roof = p.y + 0.3;
        for (let j = 0; j < f.patches.length; j++) if (partOf(f.patches[j]) === 'window' && f.patches[j].shape === 'opening') this.roof = Math.max(this.roof, f.patches[j].y + f.patches[j].length * 0.3);
      }
      this.join = i < PATCHES && this.roof > 1e4 && !(B.heavy && staysLow(p)) ? J[i * 4 + 3] * (1 - f.douse * 0.7) : 0;
      if (this.join > 0) {
        this.jx = p.x + B.rx * J[i * 4] + B.bx * J[i * 4 + 2];
        this.jy = p.y + J[i * 4 + 1];
        this.jz = p.z + B.rz * J[i * 4] + B.bz * J[i * 4 + 2];
      }
      this.noise = this.scale + (Math.max(this.scale, 0.6 / Math.max(0.2, p.height)) - this.scale) * (1 - this.join);
      left--;
      this.limit = Math.min(limit, Math.max(this.pool.count + 1, Math.min(limit - left, this.pool.count + Math.ceil(costOf(p) * this.share * s.detail) + 1)));
      switch (p.shape) {
        case 'area': this.area(p); break;
        case 'seam': this.seam(p); break;
        case 'opening': this.opening(p); break;
        case 'jet': this.jet(p); break;
        case 'point': this.point(p); break;
        default: { const never: never = p.shape; throw new Error(`unknown patch ${never}`); }
      }
    }
    this.fade = s.show;
    const made = this.pool.count - before;
    if (made > s.spawned) w.stats.spawnedFire += made - s.spawned;
    s.spawned = made;
  }

  private get room() { return this.limit - this.pool.count; }

  private kept(i: number, n: number) { return smooth(i, i + 1, this.s.detail * this.share * n + 1); }

  private keptInRow(i: number, n: number) { return this.kept(Math.floor(fract(i * 0.618034) * n), n); }

  private sputter(k: number) {
    const d = this.f.douse;
    if (d <= 0.01) return 1;
    const t = this.t, a = Math.sin(t * (9 + k * 7) + k * 40) * 0.5 + Math.sin(t * (17 + k * 5) + k * 90) * 0.3 + Math.sin(t * 3.7 + k * 20) * 0.4;
    return 1 - d * 0.85 * smooth(-0.5, 0.6, a * 0.5 + Math.sin(k * 60) * 0.8);
  }

  private gust(k: number, p: LivePatch) {
    const a = Math.sin(this.s.phase * TAU * 1.3 + k * 30) * 0.6 + Math.sin(this.s.phase * TAU * 2.1 + k * 70) * 0.4;
    return 1 + a * (0.12 + 0.25 * (1 - clamp01(p.heat * 1.5)));
  }

  private heightOf(p: LivePatch) {
    const f = this.f;
    return p.height * 1.1 * (1 - f.douse * 0.45) * (1 + (f.flicker - 1) * 0.3);
  }

  private add(x: number, y: number, z: number, ax: number, ay: number, az: number, bx: number, by: number, bz: number, width: number, kind: number,
    temp: number, alpha: number, seed: number, taper: number, tear: number, flow: number, thick: number) {
    if (this.room <= 0 || alpha < 0.01 || width < 0.003) return;
    const f = this.f, d = this.pool.data;
    const top = Math.min(f.ceiling, this.roof) - y;
    if (ay + by > top) {
      const k = Math.max(0.05, top) / Math.max(0.05, ay + by);
      ay *= k; by *= k;
      if (this.roof > 1e4) width *= 1 + (1 - Math.min(1, k)) * 0.6;
    }
    if (!Number.isFinite(x + y + z + ax + ay + az + bx + by + bz + width + alpha)) return;
    const o = this.pool.next();
    if (o < 0) return;
    d[o] = x + ax * 0.5; d[o + 1] = y + ay * 0.5; d[o + 2] = z + az * 0.5; d[o + 3] = width;
    d[o + 4] = ax; d[o + 5] = ay; d[o + 6] = az; d[o + 7] = f.fuel === 'candle' && kind !== WICK ? WICKS : this.bodies.heavy && kind === SHEET ? BROAD : this.bodies.heavy && kind === ROLL ? BROAD_ROLL : kind;
    d[o + 8] = bx; d[o + 9] = by; d[o + 10] = bz; d[o + 11] = seed;
    d[o + 12] = temp; d[o + 13] = Math.min(1, alpha * this.fade); d[o + 14] = this.s.flow * flow + seed * 0.1; d[o + 15] = this.s.phase * TAU + seed * 3;
    d[o + 16] = ((x - this.cx) * 0.8 + (z - this.cz) * 0.6) * this.noise + f.seed;
    d[o + 17] = ((z - this.cz) * 0.5 - (x - this.cx) * 0.3 + (y - this.cy) * 0.65) * this.noise + f.seed * 2;
    d[o + 18] = this.noise; d[o + 19] = taper;
    const tint = f.tint;
    d[o + 20] = tint ? tint[0] : 1; d[o + 21] = tint ? tint[1] : 1; d[o + 22] = tint ? tint[2] : 1; d[o + 23] = tint ? 1 : 0;
    d[o + 24] = f.fuel === 'vehicle' ? 0 : f.look.blue; d[o + 25] = clamp01(f.soot * f.smoke * 1.1); d[o + 26] = Math.min(0.6, Math.max(0.01, width * 0.3)); d[o + 27] = tear;
    d[o + 28] = thick; d[o + 29] = f.floor; d[o + 30] = clamp01(f.clear); d[o + 31] = this.tongues;
  }

  private aim(p: LivePatch, x: number, z: number) {
    const B = this.bodies, i = this.patch, own = B.of[i];
    if (own < 0) { this.tx = this.jx; this.ty = this.jy; this.tz = this.jz; return; }
    const t = B.near(i, x, z);
    const k = Math.hypot(p.x - x, p.z - z) > 0.05 ? 1 : 0;
    this.tx = this.jx + (B.x[t] - B.x[own]) * k; this.tz = this.jz + (B.z[t] - B.z[own]) * k;
    this.ty = this.jy + (B.y[t] + B.h[t] - B.y[own] - B.h[own]) * k;
  }

  private rise(x: number, y: number, z: number, h: number, width: number, ix: number, iz: number, temp: number, alpha: number, seed: number, taper: number, tear: number, thick: number, flow = 1, reach = 0) {
    if (reach > 0 && this.join > 0.01) {
      this.aim(this.f.patches[this.patch], x, z);
      const dx = this.tx - x, dz = this.tz - z, d = Math.hypot(dx, dz), own = this.f.patches[this.patch];
      const most = partOf(own) === 'window' ? (0.5 + 1.2 * own.caught) * (this.f.spec.height ?? 1) : partOf(own) === 'pool' ? 1.3 : 1e3;
      const tall = Math.min(Math.max(0.1, this.ty - y), most) * reach * 1.1;
      h += (tall - h) * this.join;
      const lean = Math.min(this.bodies.wall || this.bodies.car ? 0.25 : 0.65, (h * (this.bodies.car ? 0.25 : 0.5)) / Math.max(0.01, d));
      ix += (dx * lean - ix) * this.join; iz += (dz * lean - iz) * this.join;
    }
    const s = this.s, l = Math.hypot(s.lx, s.lz), up = h / Math.sqrt(1 + l * l * 0.5), k = up * (1 + this.trail * 0.5);
    this.add(x, y, z, s.lx * k * 0.5 + ix * 0.3, up * (1 + s.ly), s.lz * k * 0.5 + iz * 0.3, s.lx * k * 0.6 + ix * 0.7, 0, s.lz * k * 0.6 + iz * 0.7, width, this.bodies.wall ? WALL : SHEET,
      temp, alpha, seed, taper, tear, flow * (1 + this.trail * 0.5), thick);
  }

  private tongue(t: number, n: number) {
    const B = this.bodies, s = this.s, f = this.f, seed = B.seed[t], w = B.wide[t], alpha = clamp01(B.heat[t] * 3);
    const x = B.x[t], y = B.y[t], z = B.z[t], h = B.h[t] * 1.2 * this.sputter(seed), ix = B.ix[t], iz = B.iz[t];
    const v1 = hash(seed * 71), v2 = hash(seed * 37), v3 = hash(seed * 13);
    this.tongues = 1 + v1 * 1.4;
    this.rise(x, y, z, h, w * 1.2, ix, iz, this.temp, alpha, seed, 0.8 + 0.15 * v2, this.tear, w * 0.6, 0.9 + 0.2 * v3);
    if (n < 2) return;
    this.tongues = 1.6 + v2;
    this.rise(x, y, z, h * (0.6 + 0.15 * v3), w * 1.45, ix * 0.5, iz * 0.5, this.temp, alpha, fract(seed + 0.3), 0.55, this.tear * 0.9, w * 0.7);
    if (n < 3) return;
    this.tongues = 1.4;
    this.rise(x, y, z, h * 0.65, w * (B.heavy ? 1.15 : 0.95), ix * 0.5, iz * 0.5, this.temp * 1.55, alpha, fract(seed + 0.6), 0.85 + 0.15 * v1, this.tear * 0.8, w * 0.5);
    const shed = B.lead[t] && !B.car && !B.heavy ? 1 : this.trail;
    if (n < 4) return;
    if (shed < 0.05) {
      const a = seed * TAU, apart = w * (B.car ? 0.15 : 0.3), ox = Math.cos(a) * apart, oz = Math.sin(a) * apart;
      this.tongues = 1 + v3 * 1.5;
      this.rise(x + ox, y, z + oz, h * (0.7 + 0.25 * v2), w * (0.75 + 0.25 * v3), ix * 0.7 - ox * (0.1 + 0.4 * v1), iz * 0.7 - oz * (0.1 + 0.4 * v1), this.temp * 0.95, alpha, fract(seed + 0.8), 0.85 + 0.15 * v3, this.tear, w * 0.5, 1.1);
      return;
    }
    const l = Math.hypot(s.lx, s.lz), up = 1 / Math.sqrt(1 + l * l * 0.6);
    const c = s.phase * 1.5 + seed * 3, turn = Math.floor(c), k = c - turn, back = this.behind(k, 1.5);
    const q = hash(turn * 3.1 + seed * 50), r = 0.6 + 0.3 * k, len = h * (0.4 - 0.12 * k) * (1 + this.trail * 0.6);
    this.add(x + ix * r + s.lx * h * r * 0.9 - f.vx * back, y + h * r * up - f.vy * back, z + iz * r + s.lz * h * r * 0.9 - f.vz * back,
      s.lx * len * 0.8 + ix * 0.2, len * up, s.lz * len * 0.8 + iz * 0.2, (q - 0.5) * len * 0.4, 0, (0.5 - q) * len * 0.3, w * (0.6 - 0.2 * k), LICK,
      this.temp * (0.85 - 0.3 * k), Math.sin(k * Math.PI) * alpha * shed * (1 - f.douse * 0.7), q, 0.6, 1, 1.3, w * 0.4);
  }

  private area(p: LivePatch) {
    const f = this.f, s = this.s, W = p.width, L = p.length, H = this.heightOf(p), seed = p.seed;
    const size = Math.sqrt(W * L), n = this.roof < 1e4 ? 2 : this.bodies.heavy && partOf(p) === 'roof' ? 3 : areaCount(p);
    const cell = Math.max(0.12, Math.sqrt((W * L) / n));
    const width = Math.max(0.25, Math.min(cell * 2.2, Math.max(W, L) * (this.bodies.car ? 0.7 : 1.1), H * 1.1 + 0.2)) / Math.sqrt(0.4 + 0.6 * this.share);
    this.tongues = Math.max(1.3, Math.min(2.5, width * 1.8));
    const reach = Math.sqrt(clamp01(p.caught)) * (0.7 + 0.3 * clamp01(p.heat * 1.5));
    const a0 = seed * TAU, ox = Math.cos(a0) * 0.2, oz = Math.sin(a0) * 0.2;
    const lean = p.spec.out ? 1 : 0, sink = this.bodies.heavy && partOf(p) === 'roof' ? 0.1 : 0;
    this.rise(p.x, p.y - sink, p.z, H * 0.6 * reach * this.sputter(seed), Math.min(size * 1.05, width * 1.3) * reach, 0, 0, this.temp * 1.5, 0.95 * reach, seed, 0.6, this.tear * 0.8, width * 0.6, 1.1, 0.5 * reach * this.sputter(seed));
    for (let i = 0; i < n; i++) {
      const r = Math.sqrt((i + 0.5) / n), a = a0 + i * 2.39996, k = hash(seed * 91 + i * 7.3);
      const u = Math.cos(a) * r, v = Math.sin(a) * r;
      const lit = smooth(0, 0.3, 0.35 + reach * 1.2 - Math.hypot(u - ox, v - oz));
      const keep = this.kept(i, n);
      if (lit * keep < 0.01) continue;
      const inset = this.bodies.car ? 0.22 : 0.38, x0 = u * W * inset, z0 = v * L * inset;
      const x = p.x + p.rx * x0 + p.bx * z0, y = p.y + p.ry * x0 + p.by * z0 - sink, z = p.z + p.rz * x0 + p.bz * z0;
      const puff = 1 + 0.1 * Math.sin(s.phase * TAU + k * 3 - r * 1.5);
      const live = lit * puff * this.sputter(k) * this.gust(k, p);
      const h = H * (1.1 - 0.4 * r * r) * (0.65 + 0.6 * k) * live;
      const core = 1 - r;
      const ix = (p.x - x) * 0.2 + (lean ? p.ox * h * 0.5 : 0), iz = (p.z - z) * 0.2 + (lean ? p.oz * h * 0.5 : 0);
      const mx = Math.max(-0.6, Math.min(0.6, ix)), mz = Math.max(-0.6, Math.min(0.6, iz));
      this.tongues = 1.2 + fract(k * 7) * 1.5;
      this.rise(x, y, z, h, width * (0.7 + 0.3 * lit) * (0.75 + 0.45 * fract(k * 3)), mx, mz, this.temp * (0.85 + 0.3 * core), lit * keep, k, 0.65 + 0.25 * fract(k * 5), this.tear, width * 0.6, 1, (0.55 + 0.25 * k) * live);
    }
    this.licks(p, 1 + Math.round(this.trail), H, width, reach, f.surge);
  }

  private behind(t: number, rate: number) { return (t * t * 0.7) / Math.max(0.5, this.f.puff * rate); }

  private licks(p: LivePatch, n: number, H: number, width: number, reach: number, surge: number) {
    const s = this.s, l = Math.hypot(s.lx, s.lz), up = 1 / Math.sqrt(1 + l * l * 0.6);
    for (let i = 0; i < n; i++) {
      const keep = this.kept(i, n) * Math.max(this.trail, 1 - this.join) * (this.roof > 1e4 && !this.bodies.heavy && (!this.bodies.car || this.trail > 0.05) ? 1 : 0);
      if (keep < 0.01) continue;
      const c = s.phase * 1.5 + i / n + p.seed * 3, turn = Math.floor(c), t = c - turn, back = this.behind(t, 1.5);
      const k = hash(turn * 3.1 + i * 11.7 + p.seed * 50), k2 = hash(turn * 5.3 + i * 3.7 + p.seed * 20);
      const a = k * TAU, r = k2 * 0.3 * reach, x0 = Math.cos(a) * r * p.width, z0 = Math.sin(a) * r * p.length;
      const h = H * (0.55 + 0.35 * t + surge * 0.2), len = H * 0.45 * (1 - t * 0.3) * (1 + this.trail * 0.6);
      const x = p.x + p.rx * x0 + p.bx * z0 + s.lx * h * 0.9 - this.f.vx * back, y = p.y + p.ry * x0 + p.by * z0 + h * up - this.f.vy * back, z = p.z + p.rz * x0 + p.bz * z0 + s.lz * h * 0.9 - this.f.vz * back;
      const alpha = Math.sin(t * Math.PI) * 0.85 * reach * keep * (1 - this.f.douse * 0.7);
      this.add(x, y, z, s.lx * len * 0.8, len * up, s.lz * len * 0.8, (k - 0.5) * len * 0.5, 0, (k2 - 0.5) * len * 0.5, width * (0.6 - 0.2 * t), LICK,
        this.temp * (0.95 - 0.35 * t), alpha, k, 0.6, 1, 1.3, width * 0.5);
    }
  }

  private seam(p: LivePatch) {
    const s = this.s, along = p.width >= p.length, L = along ? p.width : p.length, W = along ? p.length : p.width;
    const ax = along ? p.rx : p.bx, ay = along ? p.ry : p.by, az = along ? p.rz : p.bz;
    const sx = along ? p.bx : p.rx, sz = along ? p.bz : p.rz;
    const n = seamCount(p), H = this.heightOf(p), low = 1 - smooth(0.15, 0.7, p.heat);
    const reach = Math.sqrt(clamp01(p.caught)) * (1 - 0.35 * low), from = (p.seed - 0.5) * 0.4;
    const width = Math.max(W * 2, (L / n) * 2.4, 0.25) / Math.sqrt(0.5 + 0.5 * this.share), out = p.spec.out ? 1 : 0;
    this.tongues = 1.5 + Math.min(1.5, width);
    for (let i = 0; i < n; i++) {
      const k = hash(p.seed * 77 + i * 5.1), k2 = hash(p.seed * 13 + i * 8.3), u = (i + 0.5) / n - 0.5;
      const cluster = smooth(-0.5, 0.5, Math.sin(u * 11 + p.seed * 20 + s.phase * 0.4) + 0.4 * Math.sin(u * 23 + p.seed * 9));
      const lit = smooth(0, 0.25, 0.2 + reach * 1.6 - Math.abs(u - from) * 1.8) * (1 - low * 0.75 * (1 - cluster)) * this.keptInRow(i, n);
      if (lit < 0.01) continue;
      const x = p.x + ax * u * L, y = p.y + ay * u * L, z = p.z + az * u * L;
      const live = lit * this.sputter(k) * this.gust(k, p), h = (this.bodies.heavy ? Math.min(H, 0.7) : H) * (0.6 + 0.6 * k) * live;
      const push = out ? h * (this.bodies.car ? 0.1 : 0.35) : 0, side = (k2 - 0.5) * h * (this.bodies.car ? 0.25 : 0.6);
      const ix = p.ox * push + sx * side, iz = p.oz * push + sz * side;
      this.rise(x, y, z, h, width * (0.8 + 0.3 * k2), ix, iz, this.temp * (0.85 + 0.15 * k), smooth(0, 0.4, lit), k, 0.9, this.tear * (1.1 + 0.2 * low), width * 0.7, 1.2, (this.bodies.heavy ? 0 : 0.45 + 0.25 * k) * live);
      if (i === 1) this.rise(x, y, z, h * 0.5, width * 0.9, ix * 0.5, iz * 0.5, this.temp * 1.25, 0.9 * lit, fract(k + 0.4), 0.5, this.tear, width * 0.6, 1.3, 0.3 * live);
    }
    this.licks(p, 1, H, width, reach, this.f.surge);
  }

  private roll(p: LivePatch, edge: number, lip: number, inward: number) {
    const s = this.s, W = p.width, L = p.length, H = this.heightOf(p), reach = clamp01(p.caught), f = this.f;
    const heavy = this.bodies.heavy, cabin = this.bodies.car && partOf(p) === 'window', n = heavy ? broadCount(p) : cabin ? 2 : openingCount(p);
    const rooted = heavy && ((p.spec as { above?: number }).above ?? 0) > 0, pane = rooted && partOf(p) === 'window';
    const width = (pane ? Math.max(1.1, Math.min(1.5, (W / n) * 1.3)) : heavy ? Math.max(1.5, Math.min(2.2, (W / n) * (partOf(p) === 'window' ? 2.2 : 1.8))) : cabin ? Math.max(0.7, W * 1.1) : Math.max(0.35, Math.min(0.8, (W / n) * 1.7))) / Math.sqrt(0.5 + 0.5 * this.share);
    const flat = Math.hypot(p.ox, p.oz) || 1, ox = p.ox / flat, oz = p.oz / flat, rx = -oz, rz = ox;
    const push = (rooted ? (pane ? Math.min(0.4, 0.25 + L * 0.15) : Math.min(0.25, 0.15 + L * 0.1)) : heavy ? Math.min(0.6, 0.35 + L * 0.3) * (partOf(p) === 'window' ? 1 : 0.8) : Math.min(0.25, 0.12 + L * 0.2) * (this.bodies.car && partOf(p) === 'grille' ? 0.3 : 1)) * (0.7 + 0.3 * p.heat) * (1 - this.trail * 0.5);
    const part = partOf(p), low = part === 'arch' || (part === 'rear' && !!(p.spec as { side?: number }).side && p.y - f.floor < 0.8);
    const y0 = p.y + L * (rooted ? -0.3 : heavy ? 0.05 : -0.1), climb0 = edge - y0;
    if (pane) this.inside(p, rx, rz, ox, oz, reach);
    if (heavy && staysLow(p) && part !== 'pool') {
      this.tongues = 1.5;
      for (let i = 0; i < n; i++) {
        const k = hash(p.seed * 53 + i * 9.1), u = (i + 0.5) / n - 0.5, h = (0.5 + 0.4 * k) * reach * this.sputter(k) * this.gust(k, p);
        this.add(p.x + rx * u * W * 0.6, p.y, p.z + rz * u * W * 0.6, ox * 0.4, h * 0.5, oz * 0.4, -ox * 0.2, h * 0.5, -oz * 0.2, width * 0.7, SHEET,
          this.temp, reach * this.keptInRow(i, n), k, 0.8, this.tear, 1, width * 0.3);
      }
      return;
    }
    for (let i = 0; i < n; i++) {
      const k = hash(p.seed * 53 + i * 9.1), u = (i + 0.5 + (k - 0.5) * (heavy ? 0.7 : 0.4)) / n - 0.5, spread = heavy ? 0.45 : cabin ? 0.3 : 0.75, lift = heavy ? fract(k * 5 + p.seed) * L * 0.2 : 0, y = y0 + lift, climb = climb0 - lift;
      const back = pane ? (p.spec as { back?: number }).back ?? 0 : 0;
      const lit = smooth(0, 0.3, 0.3 + reach * 1.3 - Math.abs(u) * 2) * this.keptInRow(i, n) * smooth(0.05, heavy ? 0.3 : 0.5, reach);
      if (lit < 0.01) continue;
      const live = lit * (1 + 0.1 * Math.sin(s.phase * TAU + k * 2)) * this.sputter(k) * this.gust(k, p);
      const x = p.x + rx * u * W * spread, z = p.z + rz * u * W * spread;
      const over = lip + 0.15 + (inward - lip) * (pane ? 0.6 : heavy ? 0.3 : 0.1);
      let h = climb + Math.min(rooted ? 2.8 : heavy ? 1.6 : 1.2, Math.max(rooted ? 1.6 : cabin || heavy ? 0.8 : 0.4, H * (rooted ? 1.3 : 0.6))) * (0.7 + 0.5 * k) * live;
      let dx = -ox * over, dz = -oz * over;
      if (this.join > 0.01) {
        this.aim(p, x, z);
        const tall = (this.ty - y) * (0.5 + 0.25 * k) * live * (low ? 0.8 : 1);
        h += (Math.max(climb + (cabin || heavy ? 0.8 : 0.45) * live * reach, cabin ? Math.min(tall, climb + 1.2 * live * reach) : heavy ? Math.min(tall + 0.5, climb + ((rooted ? 1.7 : 0.6) + 1.2 * k) * live * reach) : tall) - h) * this.join;
        const far = cabin ? 0.05 : rooted ? 0.5 : 0.3, along = Math.max(-far, Math.min(far, ((this.tx - x) * rx + (this.tz - z) * rz) * 0.4));
        const inn = Math.max(lip + 0.15 + (heavy ? 0.4 : 0), Math.min(inward * (heavy ? 1 : 0.6), -((this.tx - x) * ox + (this.tz - z) * oz) * 0.8));
        dx += (rx * along - ox * inn - dx) * this.join; dz += (rz * along - oz * inn - dz) * this.join;
      }
      const l = Math.hypot(s.lx, s.lz), up = h / Math.sqrt(1 + l * l * 0.5), ey = Math.max(up, climb + (cabin ? 0.6 * reach + 0.2 : 0.3));
      const drift = (ey - climb) * (1 + this.trail * 0.5) * (cabin ? 0.2 + this.trail * 0.8 : heavy ? 0.6 + this.trail * 0.4 : 1);
      const keep = Math.min(1, ((ey - climb) * (heavy ? 0.6 : cabin ? 0.25 : 0.45)) / Math.max(0.01, Math.hypot(dx, dz)));
      const d = back ? (rx * this.bodies.bx + rz * this.bodies.bz) * back * 0.5 : 0;
      const ex = dx * keep + s.lx * drift + rx * d, ez = dz * keep + s.lz * drift + rz * d;
      const out = push * (0.85 + 0.3 * k) * (0.5 + 0.5 * reach), curl = Math.sin(s.phase * TAU * 1.5 + k * 9) * 0.06;
      this.tongues = (climb + 0.05) / ey;
      this.add(x, y, z, ex, ey, ez, ox * out + rx * curl, 0, oz * out + rz * curl, width * (heavy ? 0.85 + 0.25 * fract(k * 7) : 0.85 + 0.3 * k) * (0.5 + 0.5 * reach), ROLL,
        this.temp * (1.05 - Math.abs(u) * 0.2), lit, k, heavy ? 0.7 : 1, this.tear, 1, width * 0.5);
      if (i === 0) {
        const short = climb + (ey - climb) * 0.6;
        this.tongues = (climb + 0.05) / short;
        this.add(x, y, z, ex * 0.5, short, ez * 0.5, ox * out * 1.1, 0, oz * out * 1.1, width * (heavy ? 1 : 0.75), ROLL,
          this.temp * 1.35, lit, fract(k + 0.3), 0.9, this.tear * 0.8, 1.1, width * 0.4);
      }
    }
    if (this.trail < 0.05 || heavy) return;
    const c = s.phase * 1.5 + p.seed, turn = Math.floor(c), t = c - turn, k = hash(turn * 2.3 + p.seed * 30), back = this.behind(t, 1.5);
    const u = (k - 0.5) * 0.6, h = Math.min(1, Math.max(0.5, H * 0.6)) * (0.7 + 0.3 * t), len = h * 0.5 * (1 + this.trail * 0.6);
    this.add(p.x + rx * u * W - ox * inward * 0.5 + s.lx * h - f.vx * back, edge + h - f.vy * back, p.z + rz * u * W - oz * inward * 0.5 + s.lz * h - f.vz * back, s.lx * len, len, s.lz * len, 0, 0, 0, width * 0.6, LICK,
      this.temp * (0.85 - 0.3 * t), Math.sin(t * Math.PI) * 0.85 * reach * this.trail * (1 - f.douse * 0.7), k, 0.6, 1, 1.3, width * 0.4);
  }

  private inside(p: LivePatch, rx: number, rz: number, ox: number, oz: number, reach: number) {
    const s = this.s, W = p.width, L = p.length, y = p.y - L * 0.42;
    this.tongues = 1.8;
    for (let i = 0; i < 2; i++) {
      const k = hash(p.seed * 29 + i * 5.3), u = (i - 0.5) * 0.4 * W, h = L * (0.7 + 0.15 * k) * (0.6 + 0.4 * reach) * this.sputter(k);
      this.add(p.x + rx * u + ox * 0.04, y, p.z + rz * u + oz * 0.04, rx * (k - 0.5) * 0.1, h, rz * (k - 0.5) * 0.1, 0, 0, 0, W * 0.7, SHEET,
        this.temp * 1.15, 0.9 * reach * this.keptInRow(i, 2), k, 0.7, this.tear, 1.1, 0.1);
      this.tongues = 1.5 + Math.sin(s.phase + k) * 0.1;
    }
  }

  private opening(p: LivePatch) {
    const B = this.bodies, i = this.patch;
    if (i < PATCHES && B.edge[i] > -1e4) { this.roll(p, B.edge[i], B.lip[i], B.inward[i]); return; }
    const s = this.s, W = p.width, L = p.length, H = this.heightOf(p), reach = clamp01(p.caught);
    const n = openingCount(p), width = Math.max(0.4, (W / n) * 2.4, H * 0.3) / Math.sqrt(0.5 + 0.5 * this.share);
    const flat = Math.hypot(p.ox, p.oz) || 1, ox = p.ox / flat, oz = p.oz / flat, rx = -oz, rz = ox;
    const roll = Math.min(0.8, 0.3 + L * 0.4) * (0.6 + 0.4 * p.heat) * (1 - this.trail * 0.5);
    const into = Math.min(0, s.lx * ox + s.lz * oz), lx = s.lx - ox * into, lz = s.lz - oz * into;
    for (let i = 0; i < n; i++) {
      const k = hash(p.seed * 53 + i * 9.1), k2 = hash(p.seed * 17 + i * 5.3), u = (i + 0.5 + (k2 - 0.5) * 0.5) / n - 0.5;
      const lit = smooth(0, 0.3, 0.2 + reach * 1.3 - Math.abs(u) * 2) * this.keptInRow(i, n);
      if (lit < 0.01) continue;
      const puff = 1 + 0.12 * Math.sin(s.phase * TAU + k * 6);
      const x = p.x + rx * u * W * 0.9, y = p.y + L * (k2 * 0.3 - 0.25), z = p.z + rz * u * W * 0.9;
      const live = lit * puff * this.sputter(k) * this.gust(k, p) / (1 + this.trail * 0.6), push = roll * (0.7 + 0.6 * k2) * puff;
      let h = (H + L * 0.6) * (0.6 + 0.5 * k) * live, side = (k2 - 0.5) * 0.4;
      if (this.join > 0.01) {
        this.aim(p, x, z);
        h += ((this.ty - y) * (0.5 + 0.4 * k) * live - h) * this.join;
        side += Math.max(-0.4, Math.min(0.4, ((this.tx - x) * rx + (this.tz - z) * rz) * 0.3)) * this.join;
      }
      this.tongues = 1.3 + k2 * 1.2;
      this.add(x, y, z, ox * push * 1.8 + lx * h * 0.3, h * 0.6, oz * push * 1.8 + lz * h * 0.3, lx * h * (0.6 + this.trail * 0.3) - ox * push * 1.2 + rx * side, h * 0.4, lz * h * (0.6 + this.trail * 0.3) - oz * push * 1.2 + rz * side, width * (0.8 + 0.4 * k2), WALL,
        this.temp * (1 - Math.abs(u) * 0.2), 0.95 * lit, k, 0.8, this.tear, 1, width * 0.6);
      if (i % 2 === 0) {
        this.add(x, y - L * 0.15, z, ox * push * 1.5, L * 0.5, oz * push * 1.5, -ox * push * 0.6, L * 0.6, -oz * push * 0.6, width * 0.9, WALL,
          this.temp * 1.25, 0.9 * lit, fract(k + 0.3), 0.5, this.tear * 0.8, 1.1, width * 0.5);
      }
    }
    const m = 1, f = this.f;
    for (let i = 0; i < m; i++) {
      const c = s.phase * 2 + i / m + p.seed, turn = Math.floor(c), t = c - turn, k = hash(turn * 2.3 + i * 8 + p.seed * 30), back = this.behind(t, 2);
      const u = (k - 0.5) * 0.6, h = ((H + L * 0.6) * (0.7 + 0.5 * t)) / (1 + this.trail * 0.6), len = H * 0.35 * (1 + this.trail * 0.6);
      this.add(p.x + rx * u * W + ox * roll + lx * h * 0.8 - f.vx * back, p.y + h - f.vy * back, p.z + rz * u * W + oz * roll + lz * h * 0.8 - f.vz * back, lx * len * 0.8, len, lz * len * 0.8, 0, 0, 0, width * 0.8, LICK,
        this.temp * (0.9 - 0.3 * t), Math.sin(t * Math.PI) * 0.8 * reach * this.kept(i, m) * Math.max(this.trail, 1 - this.join) * (1 - this.f.douse * 0.7), k, 0.6, 1, 1.3, width * 0.5);
    }
  }

  private jet(p: LivePatch) {
    const s = this.s, H = this.heightOf(p) * 1.5, w0 = Math.max(p.width, p.length, 0.08), reach = clamp01(p.caught);
    const lift = 1 - Math.max(0, p.oy);
    for (let i = 0; i < 3; i++) {
      const k = hash(p.seed * 31 + i * 4.7), side = (i - 1) * w0 * 0.3;
      const len = H * (1 - Math.abs(i - 1) * 0.15) * (1 + 0.08 * Math.sin(s.phase * TAU * 1.5 + i * 2)) * this.sputter(k) * (0.5 + 0.5 * reach);
      const x = p.x + p.rx * side, y = p.y + p.ry * side, z = p.z + p.rz * side;
      this.add(x, y, z, p.ox * len, p.oy * len, p.oz * len, s.lx * len * 0.25 + p.rx * side * 2, len * 0.35 * lift, s.lz * len * 0.25 + p.rz * side * 2,
        Math.max(w0 * 2.5, len * 0.5), JET, this.temp * (i === 1 ? 1.2 : 0.95), 0.85 * reach, k, 0.3, 1, 2, w0 * 2);
    }
    for (let i = 0; i < 2; i++) {
      const c = s.phase * 3 + i / 2 + p.seed, turn = Math.floor(c), t = c - turn, k = hash(turn + i * 6.1 + p.seed * 9), at = H * (0.7 + 0.5 * t), len = H * 0.3, back = this.behind(t, 3);
      this.add(p.x + p.ox * at + s.lx * at * 0.2 - this.f.vx * back, p.y + p.oy * at + at * 0.3 * lift - this.f.vy * back, p.z + p.oz * at + s.lz * at * 0.2 - this.f.vz * back, p.ox * len, p.oy * len + len * 0.3, p.oz * len, 0, len * 0.3, 0,
        Math.max(w0 * 2, len), LICK, this.temp * (1 - 0.3 * t), Math.sin(t * Math.PI) * 0.75 * reach * this.kept(i, 2), k, 0.6, 1, 2, w0);
    }
  }

  private point(p: LivePatch) {
    const s = this.s, H = this.heightOf(p) * this.sputter(p.seed), w0 = Math.max(p.width, p.length, 0.02);
    const calm = this.f.fuel === 'candle', l = Math.hypot(s.lx, s.lz), up = H / Math.sqrt(1 + l * l * 0.6);
    this.tongues = 1.3;
    this.add(p.x, p.y, p.z, s.lx * up * 0.3, up, s.lz * up * 0.3, s.lx * up * 0.4, 0, s.lz * up * 0.4, Math.max(w0 * 1.6, H * 0.5), calm ? WICK : SHEET,
      this.temp * 1.1, 0.95 * clamp01(p.caught * 2), p.seed, 0.8, 0.8, 1.2, w0);
    if (!calm && H > 0.5) this.licks(p, 1, H, Math.max(w0, H * 0.4), clamp01(p.caught), 0);
  }

  bed(f: LiveFire, s: FlameState, b: FireBatch) {
    if (f.look.bed <= 0) return;
    for (const p of f.patches) {
      if (p.shape === 'jet' || p.shape === 'point') continue;
      const part = partOf(p), body = part !== '' && part !== 'pool' && part !== 'spill';
      const lit = body && p.shape === 'opening' && ((p.spec as { above?: number }).above ?? 0) > 0;
      if (body && p.shape === 'opening' && !lit) continue;
      if (body && p.spec.height === 0) continue;
      const glow = Math.max(p.heat, s.bed * p.caught) * f.look.bed * (p.shape === 'opening' ? 0.8 : 1);
      if (glow < 0.01) continue;
      const o = b.next();
      if (o < 0) return;
      const d = b.out, reach = Math.sqrt(clamp01(p.caught));
      let bx = p.bx, by = p.by, bz = p.bz, nx = p.by * p.rz - p.bz * p.ry, ny = p.bz * p.rx - p.bx * p.rz, nz = p.bx * p.ry - p.by * p.rx;
      let w = p.width * 0.85, l = p.length * 0.8;
      let rx = p.rx, ry = p.ry, rz = p.rz;
      if (p.shape === 'opening') {
        const flat = Math.hypot(p.ox, p.oz) || 1;
        bx = 0; by = 1; bz = 0; nx = p.ox; ny = p.oy; nz = p.oz;
        rx = -p.oz / flat; ry = 0; rz = p.ox / flat;
        if (lit) { nx /= flat; ny = 0; nz /= flat; w = p.width * 1.05; l = p.length * 1.05; }
      } else if (p.shape === 'seam') {
        w = p.width >= p.length ? p.width * 0.8 : Math.min(0.12, p.width);
        l = p.length > p.width ? p.length * 0.8 : Math.min(0.12, p.length);
      }
      if (p.shape !== 'opening' && ny < 0) { nx = -nx; ny = -ny; nz = -nz; }
      const lift = body && p.shape === 'area' ? 0.08 : 0.04;
      d[o] = p.x + nx * lift; d[o + 1] = p.y + ny * lift; d[o + 2] = p.z + nz * lift; d[o + 3] = w;
      d[o + 4] = rx; d[o + 5] = ry; d[o + 6] = rz; d[o + 7] = l;
      d[o + 8] = bx; d[o + 9] = by; d[o + 10] = bz; d[o + 11] = p.seed;
      d[o + 12] = (0.6 + 0.4 * clamp01(glow * 1.2)) * (0.9 + 0.1 * f.flicker) * (1 - f.douse * 0.3);
      d[o + 13] = clamp01(glow * 1.6) * s.show; d[o + 14] = fin(s.flow); d[o + 15] = 0.35 + 0.5 * reach;
      const tint = f.tint;
      d[o + 16] = tint ? tint[0] : 1; d[o + 17] = tint ? tint[1] : 1; d[o + 18] = tint ? tint[2] : 1; d[o + 19] = tint ? 1 : 0;
      d[o + 20] = f.fuel === 'vehicle' ? 0 : f.look.blue * 0.5; d[o + 21] = 1.4 / Math.min(2, Math.max(0.7, Math.sqrt(w * l))); d[o + 22] = f.floor; d[o + 23] = 0.7;
    }
  }
}
