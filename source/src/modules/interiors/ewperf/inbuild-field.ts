import { clamp } from '../geom.ts';
import type { Fixture, Glazing, Occluder } from '../lightmap.ts';
import type { Glow, Opening } from '../v2/light-field.ts';
import { reaches, type Cells } from './inbuild-cells.ts';

export function poolUnder(C: Cells, f: Fixture, hang: number, R: number, pool: Float32Array, dir: Float32Array) {
  const { room, xs, zs, w } = C, inv = 1 / (R * R), fx = f.x, fz = f.z, r = f.room;
  if (!C.clip(fx - R, fz - R, fx + R, fz + R, r)) return;
  for (let j = C.j0; j <= C.j1; j++) {
    const dz = zs[j] - fz;
    for (let i = C.i0, k = j * w + i; i <= C.i1; i++, k++) {
      if (room[k] !== r) continue;
      const dx = xs[i] - fx, d2 = dx * dx + dz * dz;
      if (d2 * inv >= 1) continue;
      const q = hang / (hang + d2), e = q * q * (1 - d2 * inv), l = (0.6 * e) / Math.sqrt(d2 + hang);
      pool[k] += e; dir[k * 2] += (fx - xs[i]) * l; dir[k * 2 + 1] += (fz - zs[j]) * l;
    }
  }
}

export function glowAround(C: Cells, g: Glow, R: number, glow: Float32Array) {
  const { room, xs, zs, w } = C, gain = 0.4 * (g.k ?? 1);
  if (!C.clip(g.x - R, g.z - R, g.x + R, g.z + R, g.room)) return;
  for (let j = C.j0; j <= C.j1; j++) for (let i = C.i0, k = j * w + i; i <= C.i1; i++, k++) {
    if (room[k] !== g.room) continue;
    const q = Math.max(0, 1 - Math.hypot(xs[i] - g.x, zs[j] - g.z) / R);
    glow[k] = Math.max(glow[k], gain * q * q * (3 - 2 * q));
  }
}

function sees(C: Cells, r: number, ax: number, az: number, bx: number, bz: number) {
  const dx = bx - ax, dz = bz - az, steps = Math.min(8, Math.floor(Math.sqrt(dx * dx + dz * dz) / 1.5));
  for (let s = 1; s < steps; s++) {
    const i = Math.floor((ax + (dx * s) / steps - C.x0) / C.cell), j = Math.floor((az + (dz * s) / steps - C.z0) / C.cell);
    if (i < 0 || j < 0 || i >= C.w || j >= C.h || C.room[j * C.w + i] !== r) return false;
  }
  return true;
}

export function windowLight(C: Cells, wn: Glazing, span: number, far: number, s: number, sight: boolean, sky: Float32Array, skyDir: Float32Array) {
  const { room, xs, zs, w } = C, E = far + wn.w / 2, ax = wn.at[0], az = wn.at[1], nx = wn.n[0], nz = wn.n[1], r = wn.a;
  const fx = ax + nx * 0.6, fz = az + nz * 0.6, half = wn.w / 2, lim = wn.w * 0.3;
  if (!C.clip(ax - E, az - E, ax + E, az + E, r)) return;
  for (let j = C.j0; j <= C.j1; j++) {
    const z = zs[j], dz = z - az;
    for (let i = C.i0, k = j * w + i; i <= C.i1; i++, k++) {
      if (room[k] !== r) continue;
      const x = xs[i], dx = x - ax, fw = dx * nx + dz * nz;
      if (fw < -0.5) continue;
      const d = Math.max(0.2, fw), across = dx * nz - dz * nx, o = Math.max(0, Math.abs(across) - half), dist = Math.sqrt(d * d + 2.5 * o * o), u = dist / far, fade = 1 - u * u;
      if (fade <= 0 || (sight && dist > 2 && !sees(C, r, x, z, fx, fz))) continue;
      const e = s * fade * Math.exp(-dist / span) * (0.5 + 0.5 * (d / (d + o)));
      sky[k] += e;
      const t = clamp(across, -lim, lim), lx = -(dx - nz * t), lz = -(dz + nx * t), l = Math.sqrt(lx * lx + lz * lz) || 1;
      skyDir[k * 2] += (e * lx) / l; skyDir[k * 2 + 1] += (e * lz) / l;
    }
  }
}

export function corner(C: Cells, r: number, bx: number, bz: number, R: number, turn: number, out: Float32Array, sky: Float32Array) {
  const { room, xs, zs, w, cell } = C, depth = 0.12 * Math.min(1, turn);
  if (!C.clip(bx - R, bz - R, bx + R, bz + R, r)) return;
  for (let j = C.j0; j <= C.j1; j++) {
    const dz = zs[j] - bz;
    for (let i = C.i0, k = j * w + i; i <= C.i1; i++, k++) {
      if (room[k] !== r) continue;
      const dx = xs[i] - bx, q = 1 - Math.min(1, Math.max(0, Math.sqrt(dx * dx + dz * dz) - cell) / R), s = 1 - depth * q * q;
      out[k] *= s; sky[k] *= s;
    }
  }
}

export function throughDoor(C: Cells, d: Opening, reach: number, ra: number, rb: number, la: number, lb: number, lo: number, base: number, amt: number, gate: Uint8Array, out: Float32Array, sky: Float32Array) {
  const { room, xs, zs, w, cell } = C, E = reach + d.w / 2, ax = d.at[0], az = d.at[1], nx = d.n[0], nz = d.n[1];
  const near = Math.max(0.7, cell * 2) + d.gap, narrow = d.w / 2 - cell * 0.5, half = d.w / 2;
  if (!C.clip(ax - E, az - E, ax + E, az + E)) return;
  for (let j = C.j0; j <= C.j1; j++) {
    const dz = zs[j] - az;
    for (let i = C.i0, k = j * w + i; i <= C.i1; i++, k++) {
      const dx = xs[i] - ax, fw = Math.abs(dx * nx + dz * nz), side = Math.abs(dx * nz - dz * nx), r = room[k];
      if (fw < near && side < narrow) gate[k] = 1;
      if (r !== ra && r !== rb) continue;
      const o = Math.max(0, side - half), q = Math.max(0, 1 - Math.sqrt(fw * fw + 2.5 * o * o) / reach);
      if (q <= 0) continue;
      out[k] += ((r === ra ? lb : la) - out[k]) * 0.45 * q * q;
      if (r === lo && amt > 0.03) sky[k] = Math.max(sky[k], base + amt * q * q);
    }
  }
}

export function spanOf(C: Cells, on: (r: number) => boolean) {
  let i0 = C.w, j0 = C.h, i1 = -1, j1 = -1;
  for (let b = 0; b < C.box.length; b += 4) {
    if (C.box[b + 2] < 0 || !on(b / 4)) continue;
    i0 = Math.min(i0, C.box[b]); j0 = Math.min(j0, C.box[b + 1]); i1 = Math.max(i1, C.box[b + 2]); j1 = Math.max(j1, C.box[b + 3]);
  }
  return [i0, j0, i1, j1];
}

export function soften(C: Cells, A: Float32Array, range: number[], passes = 1, only?: Uint8Array) {
  const { room, w, h } = C, n = w * h;
  if (range[2] < range[0] || range[3] < range[1]) return;
  const grow = passes > 1 ? passes : 0, i0 = Math.max(0, range[0] - grow), i1 = Math.min(w - 1, range[2] + grow);
  const c = Math.max(1, range[1] - grow), e = Math.min(h - 2, range[3] + grow), off = (c - 1) * w, t = A.slice(off, (e + 2) * w);
  for (let p = 0; p < passes; p++) {
    if (p) t.set(A.subarray(off, off + t.length));
    for (let j = c; j <= e; j++) for (let i = i0, k = j * w + i0; i <= i1; i++, k++) {
      const r = room[k];
      if (r < 0 || (only && !only[r]) || k < w + 1 || k >= n - w - 1) continue;
      const m = k - off, v = t[m];
      const l = room[k - 1] === r ? t[m - 1] : v, q = room[k + 1] === r ? t[m + 1] : v, u = room[k - w] === r ? t[m - w] : v, d = room[k + w] === r ? t[m + w] : v;
      if (v === l && v === q && v === u && v === d) continue;
      A[k] = (v * 2 + l + q + u + d) / 6;
    }
  }
}

export function foot(C: Cells, o: Occluder, ri: number, c: number, sn: number, ex: number, ez: number, s: Float32Array, tall: Float32Array, crowd: Float32Array) {
  const { room, xs, zs, w, cell } = C, hx = o.w / 2, hz = o.d / 2, ox = o.x, oz = o.z;
  const core = Math.min(0.6, o.depth * 1.2), reach = Math.max(0.22 + Math.min(o.h, 2) * 0.08, cell * 0.7);
  const edge = cell * 0.3, high = Math.min(2.6, o.h) * (o.depth < 0.3 ? 0.5 : 1), crowds = o.w * o.d < 40, lift = Math.log(core), inside = 1 - core;
  if (!C.clip(ox - (ex + reach * 3), oz - (ez + reach * 3), ox + (ex + reach * 3), oz + (ez + reach * 3), ri)) return false;
  for (let j = C.j0; j <= C.j1; j++) {
    const dz = zs[j] - oz;
    for (let i = C.i0, k = j * w + i; i <= C.i1; i++, k++) {
      if (room[k] !== ri) continue;
      const dx = xs[i] - ox;
      let lx = Math.abs(dx * c - dz * sn) - hx, lz = Math.abs(dx * sn + dz * c) - hz;
      if (lx < 0) lx = 0;
      if (lz < 0) lz = 0;
      if (lx < edge && lz < edge) { tall[k] = Math.max(tall[k], high); if (crowds) crowd[k] = 1; }
      const now = s[k], d2 = lx * lx + lz * lz;
      if (!reaches(now, d2, lift, reach)) continue;
      const v = d2 === 0 ? inside : 1 - core * Math.exp(-Math.sqrt(d2) / reach);
      if (v < now) s[k] = v;
    }
  }
  return true;
}

export function cast(C: Cells, o: Occluder, ri: number, c: number, sn: number, ex: number, ez: number, tx: number, tz: number, len: number, s: Float32Array) {
  const { room, xs, zs, w } = C, hx = o.w / 2, hz = o.d / 2, ox = o.x, oz = o.z;
  const l2 = tx * tx + tz * tz, pen = 0.15 + Math.min(len, 1.5) * 0.25, deep = o.depth * 0.7, lift = Math.log(deep);
  if (l2 < 0.01) return;
  const cx = ox + tx / 2, cz = oz + tz / 2, rx = ex + Math.abs(tx) / 2 + pen * 2, rz = ez + Math.abs(tz) / 2 + pen * 2;
  if (!C.clip(cx - rx, cz - rz, cx + rx, cz + rz, ri)) return;
  for (let j = C.j0; j <= C.j1; j++) {
    const pz = zs[j] - oz;
    for (let i = C.i0, k = j * w + i; i <= C.i1; i++, k++) {
      if (room[k] !== ri) continue;
      const px = xs[i] - ox, t = clamp((px * tx + pz * tz) / l2, 0, 1), dx = px - tx * t, dz = pz - tz * t;
      let lx = Math.abs(dx * c - dz * sn) - hx * (1 - 0.3 * t), lz = Math.abs(dx * sn + dz * c) - hz * (1 - 0.3 * t);
      if (lx < 0) lx = 0;
      if (lz < 0) lz = 0;
      const now = s[k], d2 = lx * lx + lz * lz, scale = pen * (0.5 + t);
      if (!reaches(now, d2, lift, scale)) continue;
      const v = 1 - deep * (1 - 0.6 * t) * Math.exp(-Math.sqrt(d2) / scale);
      if (v < now) s[k] = v;
    }
  }
}
