import type { Kit } from '../kit.ts';

export function tint(k: Kit, r: number, g: number, b: number) {
  k.c = [Math.min(255, Math.max(0, r * 128)), Math.min(255, Math.max(0, g * 128)), Math.min(255, Math.max(0, b * 128))];
}

export function quad(k: Kit, a: number, b: number, c: number, d: number) {
  const p = k.pos, n = k.nor;
  const ux = p[c * 3] - p[a * 3], uy = p[c * 3 + 1] - p[a * 3 + 1], uz = p[c * 3 + 2] - p[a * 3 + 2];
  const vx = p[d * 3] - p[b * 3], vy = p[d * 3 + 1] - p[b * 3 + 1], vz = p[d * 3 + 2] - p[b * 3 + 2];
  const s = (uy * vz - uz * vy) * n[a * 3] + (uz * vx - ux * vz) * n[a * 3 + 1] + (ux * vy - uy * vx) * n[a * 3 + 2];
  if (s >= 0) k.idx.push(a, b, c, a, c, d); else k.idx.push(a, c, b, a, d, c);
}

export function tri(k: Kit, a: number, b: number, c: number) {
  const p = k.pos, n = k.nor;
  const ux = p[b * 3] - p[a * 3], uy = p[b * 3 + 1] - p[a * 3 + 1], uz = p[b * 3 + 2] - p[a * 3 + 2];
  const vx = p[c * 3] - p[a * 3], vy = p[c * 3 + 1] - p[a * 3 + 1], vz = p[c * 3 + 2] - p[a * 3 + 2];
  const s = (uy * vz - uz * vy) * n[a * 3] + (uz * vx - ux * vz) * n[a * 3 + 1] + (ux * vy - uy * vx) * n[a * 3 + 2];
  if (s >= 0) k.idx.push(a, b, c); else k.idx.push(a, c, b);
}

export class Frame {
  x = 0; y = 0; z = 0; rx = 1; rz = 0; rise = 0; bank = 0;
  set(x: number, y: number, z: number, rx: number, rz: number, rise = 0, bank = 0) { this.x = x; this.y = y; this.z = z; this.rx = rx; this.rz = rz; this.rise = rise; this.bank = bank; return this; }
  X(u: number, w: number) { return this.x + this.rx * u + this.rz * w; }
  Z(u: number, w: number) { return this.z + this.rz * u - this.rx * w; }
  Y(u: number, h: number, w: number) { return this.y + h + this.rise * w + this.bank * u; }
  p(u: number, h: number, w: number) { return [this.X(u, w), this.Y(u, h, w), this.Z(u, w)]; }
  axes() {
    const l = Math.hypot(1, this.rise), m = Math.hypot(1, this.bank), X = [this.rx / m, this.bank / m, this.rz / m], F = [this.rz / l, this.rise / l, -this.rx / l];
    return [X, [X[1] * F[2] - X[2] * F[1], X[2] * F[0] - X[0] * F[2], X[0] * F[1] - X[1] * F[0]], F];
  }

  slab(k: Kit, u0: number, u1: number, w0: number, w1: number, h0: number, h1: number, inset = 0, lo = 0.55, uo = 0, vo = 0, ends = true) {
    const c = k.c, V = (u: number, h: number, w: number, nx: number, ny: number, nz: number, a: number, b: number, s = 1) => {
      k.c = s === 1 ? c : [c[0] * s, c[1] * s, c[2] * s];
      return k.v(this.X(u, w), this.Y(u, h, w), this.Z(u, w), nx, ny, nz, a + uo, b + vo);
    };
    const a0 = u0 + inset, a1 = u1 - inset, b0 = w0 + inset, b1 = w1 - inset, fx = this.rz, fz = -this.rx, up = inset > 0 ? 0.5 : 0, fl = inset > 0 ? 0.866 : 1;
    quad(k, V(a0, h1, b0, 0, 1, 0, a0, b0), V(a1, h1, b0, 0, 1, 0, a1, b0), V(a1, h1, b1, 0, 1, 0, a1, b1), V(a0, h1, b1, 0, 1, 0, a0, b1));
    for (const g of [-1, 1]) {
      const w = g < 0 ? w0 : w1, t = g < 0 ? b0 : b1, nx = fx * g * fl, nz = fz * g * fl;
      quad(k, V(u0, h0, w, nx, up, nz, u0, t + g * (h1 - h0), lo), V(u1, h0, w, nx, up, nz, u1, t + g * (h1 - h0), lo), V(a1, h1, t, nx, up, nz, a1, t, 0.9), V(a0, h1, t, nx, up, nz, a0, t, 0.9));
      if (!ends) continue;
      const u = g < 0 ? u0 : u1, e = g < 0 ? a0 : a1, mx = this.rx * g * fl, mz = this.rz * g * fl;
      quad(k, V(u, h0, w0, mx, up, mz, w0, h0, lo), V(u, h0, w1, mx, up, mz, w1, h0, lo), V(e, h1, b1, mx, up, mz, b1, h1, 0.85), V(e, h1, b0, mx, up, mz, b0, h1, 0.85));
    }
    k.c = c;
  }
  box(k: Kit, u: number, h: number, w: number, hu: number, hh: number, hw: number, r = 0, bottom = true) {
    const [X, Y, F] = this.axes();
    k.block(this.p(u, h, w), X, Y, [-F[0], -F[1], -F[2]], hu, hh, hw, r, bottom);
  }
}

export function foul(u: number, oil: number, soot = 1): [number, number, number] {
  const a = Math.abs(u), ease = (p: number, q: number, v: number) => { const t = Math.min(1, Math.max(0, (v - p) / (q - p))); return t * t * (3 - 2 * t); };
  const o = 1 - Math.min(oil, 1.2) * 0.5 * (1 - ease(0.1, 0.5, a)), near = (1 - ease(0.12, 0.5, Math.abs(a - 0.755))) * soot, d = o * (1 - 0.45 * near);
  return [d * (1 + near * 0.08), d * (1 - near * 0.05), d * (1 - near * 0.16)];
}
