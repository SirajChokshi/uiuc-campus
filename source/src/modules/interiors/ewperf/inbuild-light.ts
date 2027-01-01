import { clamp } from '../geom.ts';
import type { Fixture, Glazing, LitRoom, Occluder } from '../lightmap.ts';
import { reaches, type Cells } from './inbuild-cells.ts';

export function poolFixtures(C: Cells, rooms: LitRoom[], fixtures: Fixture[], pool: Float32Array) {
  const { room, xs, zs, w } = C;
  for (const f of fixtures) {
    const R = clamp(Math.max(f.step * 1.7, Math.min(rooms[f.room].h, 10) * 0.8), 4, 20), inv = 1 / (R * R), fx = f.x, fz = f.z, r = f.room;
    if (!C.clip(fx - R, fz - R, fx + R, fz + R, r)) continue;
    for (let j = C.j0; j <= C.j1; j++) {
      const dz = zs[j] - fz, dz2 = dz * dz;
      for (let i = C.i0, k = j * w + i; i <= C.i1; i++, k++) {
        if (room[k] !== r) continue;
        const dx = xs[i] - fx, q = 1 - (dx * dx + dz2) * inv;
        if (q > 0) pool[k] += q * q;
      }
    }
  }
}

export function poolWindows(C: Cells, windows: Glazing[], sky: Float32Array) {
  const { room, xs, zs, w } = C;
  for (const wn of windows) {
    const far = clamp(wn.h * 2.4, 5, 14), E = far + 1 + wn.w / 2, s = 0.22 * Math.min(1.5, wn.w / 1.8);
    const ax = wn.at[0], az = wn.at[1], nx = wn.n[0], nz = wn.n[1], half = wn.w / 2, r = wn.a, out = far * 1.0001;
    if (r < 0 || !C.clip(ax - E, az - E, ax + E, az + E, r)) continue;
    for (let j = C.j0; j <= C.j1; j++) {
      const dz = zs[j] - az;
      for (let i = C.i0, k = j * w + i; i <= C.i1; i++, k++) {
        if (room[k] !== r) continue;
        const dx = xs[i] - ax, fw = dx * nx + dz * nz;
        if (fw > out || fw < -out) continue;
        const sd = Math.max(0, Math.abs(dx * nz - dz * nx) - half) * 1.5;
        if (sd > out) continue;
        const q = Math.max(0, 1 - Math.sqrt(fw * fw + sd * sd) / far);
        sky[k] += s * q * q;
      }
    }
  }
}

export function spreadEdge(room: Int32Array, edge: Int32Array, w: number) {
  const n = room.length;
  for (let k = 0; k < n; k++) if (room[k] >= 0) edge[k] = k;
  const was = new Int32Array(n);
  for (let pass = 0; pass < 3; pass++) {
    was.set(edge);
    for (let k = w + 1; k < n - w - 1; k++) if (was[k] < 0) {
      let m = was[k - 1];
      if (was[k + 1] > m) m = was[k + 1];
      if (was[k - w] > m) m = was[k - w];
      if (was[k + w] > m) m = was[k + w];
      edge[k] = m;
    }
  }
}

export function wallDistance(room: Int32Array, w: number, c: number, max: number) {
  const n = room.length, d = new Float32Array(n), dg = c * Math.SQRT2, hc = c / 2, hg = dg / 2;
  for (let k = 0; k < n; k++) d[k] = room[k] < 0 ? 0 : max;
  for (const sg of [1, -1]) {
    const a = sg, b = sg * w, e = sg * (w + 1), f = sg * (w - 1);
    for (let k = sg > 0 ? w + 1 : n - w - 2; sg > 0 ? k < n - w - 1 : k > w; k += sg) {
      const r = room[k];
      if (r < 0) continue;
      let v = d[k], t = room[k - a] === r ? d[k - a] + c : hc;
      if (t < v) v = Math.fround(t);
      t = room[k - b] === r ? d[k - b] + c : hc;
      if (t < v) v = Math.fround(t);
      t = room[k - e] === r ? d[k - e] + dg : hg;
      if (t < v) v = Math.fround(t);
      t = room[k - f] === r ? d[k - f] + dg : hg;
      if (t < v) v = Math.fround(t);
      d[k] = v;
    }
  }
  return d;
}

export function shadeUnder(C: Cells, items: Iterable<Occluder>, s: Float32Array) {
  const { xs, zs, w } = C;
  for (const o of items) {
    const soft = clamp(0.2 + o.h * 0.18, Math.min(C.cell, 0.4), 0.7), hx = o.w / 2, hz = o.d / 2, c = Math.cos(o.yaw), sn = Math.sin(o.yaw);
    const E = soft * 3, ex = Math.abs(c) * hx + Math.abs(sn) * hz + E, ez = Math.abs(sn) * hx + Math.abs(c) * hz + E;
    const ox = o.x, oz = o.z, depth = o.depth, scale = soft * 0.6, lift = Math.log(depth), inside = 1 - depth;
    if (!C.clip(ox - ex, oz - ez, ox + ex, oz + ez)) continue;
    for (let j = C.j0; j <= C.j1; j++) {
      const dz = zs[j] - oz;
      for (let i = C.i0, k = j * w + i; i <= C.i1; i++, k++) {
        const dx = xs[i] - ox;
        let lx = Math.abs(dx * c - dz * sn) - hx, lz = Math.abs(dx * sn + dz * c) - hz;
        if (lx < 0) lx = 0;
        if (lz < 0) lz = 0;
        const now = s[k], d2 = lx * lx + lz * lz;
        if (!reaches(now, d2, lift, scale)) continue;
        const v = d2 === 0 ? inside : 1 - depth * Math.exp(-Math.sqrt(d2) / scale);
        if (v < now) s[k] = v;
      }
    }
  }
}

export function settleSky(C: Cells, rooms: LitRoom[], sky: Float32Array) {
  const room = C.room;
  for (let k = 0; k < room.length; k++) {
    const r = room[k];
    if (r < 0) continue;
    const v = sky[k], lit = rooms[r].skylit ? 0.35 : 0;
    sky[k] = (v === 0 ? 0 : 0.45 * (1 - Math.exp(-v / 0.45))) + lit;
  }
}

export function wallShade(room: Int32Array, wall: Float32Array, cell: number) {
  const base = new Float32Array(room.length), bits = new Uint32Array(wall.buffer, wall.byteOffset, wall.length);
  const keys = new Float32Array(256).fill(-1), vals = new Float32Array(256);
  for (let k = 0; k < room.length; k++) {
    if (room[k] < 0) { base[k] = 0.75; continue; }
    const v = wall[k], h = Math.imul(bits[k], 0x9e3779b1) >>> 24;
    if (keys[h] !== v) { keys[h] = v; vals[h] = 1 - 0.25 * Math.exp(-(v - cell / 2) / 0.3); }
    base[k] = vals[h];
  }
  return base;
}

export function paintEven(data: Uint8Array, edge: Int32Array, room: Int32Array, lamp: Float32Array, sky: Float32Array, rooms: LitRoom[], day: number, f: number, tint: number[], skip?: Uint8Array) {
  const N = rooms.length, tone = new Float64Array(N * 3), gain = new Float64Array(N), grey = (0.6 * f) | 0, [s0, s1, s2] = tint;
  for (let i = 0; i < N; i++) {
    const { tone: t, dusk } = rooms[i];
    tone[i * 3] = t[0]; tone[i * 3 + 1] = t[1]; tone[i * 3 + 2] = t[2];
    gain[i] = dusk ? 1 + (dusk - 1) * (1 - day) : 1;
  }
  for (let k = 0, o = 0; k < edge.length; k++, o += 4) {
    const q = edge[k];
    if (q < 0) { data[o] = grey; data[o + 1] = grey; data[o + 2] = grey; continue; }
    const i = room[q];
    if (skip && skip[i]) continue;
    const t = i * 3, sun = sky[q] * day, a = lamp[q] * gain[i];
    const R = ((tone[t] * a + sun * s0) * f + 0.5) | 0, G = ((tone[t + 1] * a + sun * s1) * f + 0.5) | 0, B = ((tone[t + 2] * a + sun * s2) * f + 0.5) | 0;
    data[o] = R > 255 ? 255 : R; data[o + 1] = G > 255 ? 255 : G; data[o + 2] = B > 255 ? 255 : B;
  }
}
