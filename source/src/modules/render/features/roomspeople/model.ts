import type { RoomLight } from '../../api.ts';
import { HOME } from './home.ts';

export const DIR = 3, SKY = 5, RISE = 6, TINT = 7, SIZE = 10;
export const newProbe = () => new Float32Array(SIZE);

export const LOOK = {
  reach: 1.2,
  slope: 3, slopeGain: 2.5,
  lead: 0.8,
  ease: 0.15,

  gain: 0.95,
  follow: 0.8, followMost: 1,
  usual: 0.28, seat: 0.8,
  seatDown: 0.3, seatUp: 0.85,
  liftUntil: 0.9,
  tintKey: 0.55, tintFill: 1,
  tintMost: 0.5,
  least: 0.075, knee: 1.1,
  settle: 1.2,

  shapeLow: 0.45, shapeHigh: 0.85,
  up: 0.45, down: 0.45,
  legs: 0.8,
  rim: 0.7,
  pooled: 0.15,
  even: 1.2, evenMix: 0.4,
  evenDark: 1.6,
  evenContrast: 1.0, evenRise: 0.5,
  turn: 0.6,
  wrap: 0.015,
  high: 0.7, low: 0.3,
};

export const lum = (a: ArrayLike<number>, o = 0) => a[o] * 0.2126 + a[o + 1] * 0.7152 + a[o + 2] * 0.0722;
const cell = new Float32Array(11), sum = new Float32Array(11);
const total = (a: Float32Array) => lum(a, 0) + lum(a, 3) + lum(a, 6);

const cellAt = (l: RoomLight, x: number, z: number) => {
  const G = l.grid, i = Math.floor((x - G.x0) / G.cell), j = Math.floor((z - G.z0) / G.cell);
  return i < 0 || j < 0 || i >= G.nx || j >= G.nz ? -1 : j * G.nx + i;
};

function rise(l: RoomLight, space: number, x: number, z: number, dx: number, dz: number, here: number) {
  let a = here, b = here, span = 0;
  const n = 4;
  for (const s of [1, -1]) {
    let best = -1, far = 0;
    for (let t = 1; t <= n; t++) {
      const d = (t / n) * LOOK.slope, k = cellAt(l, x + dx * d * s, z + dz * d * s);
      if (k < 0 || l.space(k) !== space) break;
      best = k; far = d;
    }
    if (best < 0) continue;
    l.read(best, cell);
    if (s > 0) a = total(cell); else b = total(cell);
    span += far;
  }
  return span > 1 ? (a - b) / Math.max(here, 0.02) / span : 0;
}

export function gather(l: RoomLight, x: number, z: number, out: Float32Array, quick = false): boolean {
  const G = l.grid, c = Math.cos(l.yaw), s = Math.sin(l.yaw), ox = x - l.origin[0], oz = z - l.origin[2];
  const px = ox * c - oz * s, pz = ox * s + oz * c, R = Math.max(LOOK.reach, G.cell * 1.3);
  const i0 = Math.max(0, Math.floor((px - R - G.x0) / G.cell)), i1 = Math.min(G.nx - 1, Math.floor((px + R - G.x0) / G.cell));
  const j0 = Math.max(0, Math.floor((pz - R - G.z0) / G.cell)), j1 = Math.min(G.nz - 1, Math.floor((pz + R - G.z0) / G.cell));
  let seed = cellAt(l, px, pz);
  if (seed < 0 || l.space(seed) < 0) {
    seed = -1;
    let best = Infinity;
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const k = j * G.nx + i, d = Math.hypot(G.x0 + (i + 0.5) * G.cell - px, G.z0 + (j + 0.5) * G.cell - pz);
      if (d < best && l.space(k) >= 0) { best = d; seed = k; }
    }
    if (seed < 0) return false;
  }
  const space = l.space(seed), sx = G.x0 + ((seed % G.nx) + 0.5) * G.cell, sz = G.z0 + (Math.floor(seed / G.nx) + 0.5) * G.cell;
  const stride = Math.max(1, Math.round((quick ? 0.8 : 0.4) / G.cell));
  sum.fill(0);
  let w = 0;
  for (let j = j0; j <= j1; j += stride) for (let i = i0; i <= i1; i += stride) {
    const k = j * G.nx + i;
    if (l.space(k) !== space) continue;
    const d = Math.hypot(G.x0 + (i + 0.5) * G.cell - px, G.z0 + (j + 0.5) * G.cell - pz);
    if (d > R) continue;
    const q = (1 - d / R) ** 2 + 0.02;
    l.read(k, cell);
    for (let n = 0; n < 11; n++) sum[n] += cell[n] * q;
    w += q;
  }
  if (w <= 0) { l.read(seed, cell); sum.set(cell); w = 1; }
  for (let n = 0; n < 11; n++) sum[n] /= w;
  const all = total(sum), share = all > 1e-6 ? lum(sum, 0) / all : 0;

  let fx = 0, fz = 0, fw = 0;
  const hy = l.floorY - l.origin[1] + 1.3;
  for (const f of l.fixtures) {
    const dx = f.x - px, dz = f.z - pz;
    if (dx > 10 || dx < -10 || dz > 10 || dz < -10) continue;
    const dy = f.y - hy, d2 = dx * dx + dz * dz + dy * dy;
    if (d2 > 100) continue;
    const on = f.power * f.lit();
    if (on <= 0) continue;
    const flat = Math.hypot(dx, dz) || 1, back = Math.min(0.6, flat) / flat, k = cellAt(l, f.x - dx * back, f.z - dz * back);
    if (k < 0 || l.space(k) !== space) continue;
    const e = (on / (d2 + 2)) ** 2 * Math.min(1, flat / 1.5);
    fx += (dx / flat) * e; fz += (dz / flat) * e; fw += e;
  }
  if (l.home) {
    leadIn(l, space, px, pz, sx, sz, hy, share, all, out);
    const dx = out[DIR], dz = out[DIR + 1];
    out[DIR] = dx * c + dz * s; out[DIR + 1] = -dx * s + dz * c;
    out[SKY] = share;
    for (let i = 0; i < 3; i++) out[i] = Math.max(0, sum[i] + sum[3 + i] + sum[6 + i]);
    return true;
  }
  let gx = rise(l, space, sx, sz, 1, 0, all) * LOOK.slopeGain, gz = rise(l, space, sx, sz, 0, 1, all) * LOOK.slopeGain;
  if (fw > 0) {
    const fl = Math.hypot(fx, fz) || 1, k = Math.min(1, (fl / fw) * 2.5) / fl;
    gx = gx * 0.4 + fx * k; gz = gz * 0.4 + fz * k;
  }
  const gl = Math.hypot(gx, gz);
  if (gl > 1) { gx /= gl; gz /= gl; }
  const wl = Math.hypot(sum[9], sum[10]), wk = wl > 1e-3 ? Math.min(1, wl * 2) / wl : 0;
  const lead = Math.min(1, share * LOOK.lead) * Math.min(1, wl * 2.5);
  let dx = sum[9] * wk * lead + gx * (1 - lead), dz = sum[10] * wk * lead + gz * (1 - lead);
  const len = Math.hypot(dx, dz);
  if (len > 1e-3) { const k = Math.min(1, len * 1.6) / len; dx *= k; dz *= k; }
  out[DIR] = dx * c + dz * s; out[DIR + 1] = -dx * s + dz * c;
  out[SKY] = share;
  for (let i = 0; i < 3; i++) out[i] = Math.max(0, sum[i] + sum[3 + i] + sum[6 + i]);
  return true;
}

const src = new Float32Array(3);
const smooth = (a: number, b: number, v: number) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };

function leadIn(l: RoomLight, space: number, px: number, pz: number, sx: number, sz: number, hy: number, share: number, all: number, out: Float32Array) {
  let fx = 0, fz = 0, fy = 0, fw = 0;
  for (const f of l.fixtures) {
    const dx = f.x - px, dz = f.z - pz;
    if (dx > 8 || dx < -8 || dz > 8 || dz < -8) continue;
    const on = f.power * f.lit();
    if (on <= 0) continue;
    const flat = Math.hypot(dx, dz) || 1e-3, back = Math.min(0.6, flat) / flat, k = cellAt(l, f.x - dx * back, f.z - dz * back);
    if (k < 0 || l.space(k) !== space) continue;
    const dy = f.y - hy;
    const side = 1 + (HOME.ceiling - 1) * smooth(0.4, 0.8, dy);
    const e = ((Math.sqrt(on) * side) / (flat * flat + dy * dy + 3)) ** HOME.pick * smooth(0.3, 1.5, flat);
    fx += (dx / flat) * e; fz += (dz / flat) * e; fy += (dy / Math.max(flat, 0.5)) * e; fw += e;
  }
  let gx = 0, gz = 0, gy = 0.6;
  if (fw > 0) {
    const fl = Math.hypot(fx, fz) || 1, k = Math.min(1, (fl / fw) * 3) / fl;
    gx = fx * k; gz = fz * k; gy = Math.min(HOME.riseMost, Math.max(HOME.riseLeast, fy / fw));
  } else {
    gx = rise(l, space, sx, sz, 1, 0, all) * LOOK.slopeGain * 1.6; gz = rise(l, space, sx, sz, 0, 1, all) * LOOK.slopeGain * 1.6;
    const gl = Math.hypot(gx, gz);
    if (gl > 1) { gx /= gl; gz /= gl; }
  }
  const wl = Math.hypot(sum[9], sum[10]), wk = wl > 1e-3 ? Math.min(1, wl * 4) / wl : 0;
  const lead = smooth(HOME.dayFrom, HOME.dayTo, share) * smooth(0.02, 0.15, wl);
  out[DIR] = sum[9] * wk * lead + gx * (1 - lead); out[DIR + 1] = sum[10] * wk * lead + gz * (1 - lead);
  out[RISE] = HOME.rise * lead + gy * (1 - lead);
  for (let i = 0; i < 3; i++) src[i] = sum[i] * lead + sum[3 + i] * (1 - lead);
  const sl = lum(src);
  for (let i = 0; i < 3; i++) {
    const own = (sum[i] + sum[3 + i] + sum[6 + i]) / Math.max(all, 1e-4);
    const d = sl > 1e-4 ? (src[i] / sl - own) * HOME.split : 0;
    out[TINT + i] = 1 + Math.max(-HOME.splitMost, Math.min(HOME.splitMost, d));
  }
}

export class Aside {
  private side = 1;
  private by = 0;
  private at = 0;
  turn(k: { x: number; z: number }, vx: number, vz: number, w: number, dt: number, snap: boolean): number {
    const kl = Math.hypot(k.x, k.z), vl = Math.hypot(vx, vz);
    if (kl < 1e-4 || vl < 1e-4) return 1;
    const x = k.x / kl, z = k.z / kl, ux = vx / vl, uz = vz / vl;
    const along = x * ux + z * uz, across = ux * z - uz * x;
    if (Math.abs(across) > (snap ? 0.02 : 0.25)) this.side = across < 0 ? -1 : 1;
    const least = ((along >= 0 ? HOME.front : HOME.back) * Math.PI) / 180;
    const off = Math.atan2(across * this.side, Math.abs(along));
    const goal = off < least ? (least - off) * this.side * (along >= 0 ? 1 : -1) * w : 0;
    this.by = snap ? goal : this.by + (goal - this.by) * (1 - Math.exp(-Math.max(0, dt) / HOME.swing));
    const to = Math.atan2(z, x) + this.by;
    if (snap) this.at = to;
    else {
      const d = Math.atan2(Math.sin(to - this.at), Math.cos(to - this.at)), most = ((HOME.pace * Math.PI) / 180) * Math.max(0, dt);
      this.at += Math.max(-most, Math.min(most, d));
    }
    k.x = Math.cos(this.at); k.z = Math.sin(this.at);
    const seen = (d: number) => {
      let s = 0;
      const a = Math.acos(Math.max(-1, Math.min(1, d)));
      for (let i = -2; i <= 2; i++) s += HOME.shade + HOME.lit * 0.85 * Math.min(1, Math.max(0, (Math.cos(a + i * 0.5) * 0.9 + HOME.wrap) / (HOME.wrap + 1))) ** HOME.sharp;
      return s / 5;
    };
    return (seen(0) / seen(k.x * ux + k.z * uz)) ** (HOME.keep * w);
  }
}

export function follow(now: Float32Array, want: Float32Array, dt: number, snap: boolean) {
  const a = lum(now), b = lum(want);
  const k = snap || Math.max(a, b) > 2.5 * Math.min(a, b) ? 1 : 1 - Math.exp(-Math.max(0, dt) / LOOK.ease);
  const t = k === 1 ? 1 : 1 - Math.exp(-Math.max(0, dt) / LOOK.turn);
  for (let c = 0; c < SIZE; c++) now[c] += (want[c] - now[c]) * (c === DIR || c === DIR + 1 || c >= RISE ? t : k);
}

export const PATCH = 32, PATCH_CELL = 1.25;
export const PATCH_SIZE = PATCH * PATCH_CELL;

export class Patch {
  readonly data = new Float32Array(PATCH * PATCH * 8);
  x0 = 0; z0 = 0;
  private next = new Float32Array(PATCH * PATCH * 8);
  private nx = 0; private nz = 0; private row = PATCH;
  private p = newProbe();
  get busy() { return this.row < PATCH; }
  begin(x: number, z: number) {
    this.nx = Math.round(x / 5) * 5 - PATCH_SIZE / 2; this.nz = Math.round(z / 5) * 5 - PATCH_SIZE / 2;
    this.row = 0;
  }
  strayed(x: number, z: number) { return Math.max(Math.abs(x - this.x0 - PATCH_SIZE / 2), Math.abs(z - this.z0 - PATCH_SIZE / 2)) > 6; }
  work(l: RoomLight, rows: number) {
    const end = Math.min(PATCH, this.row + rows), N = PATCH * PATCH * 4, p = this.p, D = this.next;
    for (; this.row < end; this.row++) for (let i = 0; i < PATCH; i++) {
      const o = (this.row * PATCH + i) * 4, ok = gather(l, this.nx + (i + 0.5) * PATCH_CELL, this.nz + (this.row + 0.5) * PATCH_CELL, p, true);
      for (let c = 0; c < 3; c++) { D[o + c] = ok ? p[c] : 0; D[N + o + c] = ok ? p[3 + c] : 0; }
      D[o + 3] = D[N + o + 3] = ok ? 1 : 0;
    }
    if (this.row < PATCH) return false;
    this.data.set(D); this.x0 = this.nx; this.z0 = this.nz;
    return true;
  }
}

export function shaped(b: { geometry?: { attributes?: Record<string, unknown> }; object?: { geometry?: { attributes?: Record<string, unknown> } }; material: { userData?: { receiver?: unknown } } }): boolean {
  return !!(b.geometry ?? b.object?.geometry)?.attributes?.csA && !!b.material.userData?.receiver;
}
