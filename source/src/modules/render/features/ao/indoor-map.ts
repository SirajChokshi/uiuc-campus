import type { FloorSurvey, SurveyItem } from '../../../interiors/api.ts';

export const SIDE = 512;
export const WALL = 2.5, TOP = 5, ROOM = 25;

export interface IndoorMap {
  data: Uint8Array;
  ox: number; oz: number; c: number; s: number; cell: number;
  w: number; h: number;
}

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const byte = (v: number) => Math.round(clamp01(v) * 255);

export function furnishes(it: SurveyItem): boolean {
  const [w, h, d] = it.size;
  if (it.y > 1.2 || h < 0.15 || Math.min(w, d) < 0.18) return false;
  return it.solid || it.seat || h >= 0.3;
}

export function layMap(survey: FloorSurvey, heights: number[], fallback: number, data: Uint8Array = new Uint8Array(SIDE * SIDE * 4)): IndoorMap {
  const G = survey.grid, c = Math.cos(G.yaw), s = Math.sin(G.yaw), [ox, oz] = G.origin;
  const cell = Math.max(G.cell, 0.25, (Math.max(G.w, G.h) * G.cell) / SIDE);
  const w = Math.min(SIDE, Math.ceil((G.w * G.cell) / cell)), h = Math.min(SIDE, Math.ceil((G.h * G.cell) / cell));
  const n = w * h, local = (x: number, z: number): [number, number] => [(x - ox) * c - (z - oz) * s, (x - ox) * s + (z - oz) * c];
  const each = (x0: number, z0: number, x1: number, z1: number, f: (k: number, x: number, z: number) => void) => {
    const i0 = Math.max(0, Math.floor(x0 / cell)), i1 = Math.min(w - 1, Math.floor(x1 / cell));
    const j0 = Math.max(0, Math.floor(z0 / cell)), j1 = Math.min(h - 1, Math.floor(z1 / cell));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) f(j * w + i, (i + 0.5) * cell, (j + 0.5) * cell);
  };
  const src = (i: number, j: number) => Math.min(G.h - 1, Math.floor(((j + 0.5) * cell) / G.cell)) * G.w + Math.min(G.w - 1, Math.floor(((i + 0.5) * cell) / G.cell));

  const wall = new Float32Array(n).fill(WALL);
  const lines = survey.walls?.();
  if (lines?.length) {
    for (const [A, B] of lines) {
      const [ax, az] = local(A[0], A[1]), [bx, bz] = local(B[0], B[1]), m = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / (cell * 0.5)));
      for (let t = 0; t <= m; t++) {
        const i = Math.floor((ax + ((bx - ax) * t) / m) / cell), j = Math.floor((az + ((bz - az) * t) / m) / cell);
        if (i >= 0 && j >= 0 && i < w && j < h) wall[j * w + i] = 0;
      }
    }
  } else for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const q = src(i, j); if (G.room[q] < 0 || G.block[q] === 1) wall[j * w + i] = 0; }
  const dg = cell * Math.SQRT2;
  for (const dir of [1, -1]) for (let q = 0; q < n; q++) {
    const k = dir > 0 ? q : n - 1 - q, i = k % w, back = k - dir * w, left = (dir > 0 ? i > 0 : i < w - 1), right = (dir > 0 ? i < w - 1 : i > 0);
    let d = wall[k];
    if (d === 0) continue;
    if (left && wall[k - dir] + cell < d) d = wall[k - dir] + cell;
    if (back >= 0 && back < n) {
      if (wall[back] + cell < d) d = wall[back] + cell;
      if (left && wall[back - dir] + dg < d) d = wall[back - dir] + dg;
      if (right && wall[back + dir] + dg < d) d = wall[back + dir] + dg;
    }
    wall[k] = d;
  }

  const held = new Float32Array(n), top = new Float32Array(n);
  const stand = (X: number, Z: number, yaw: number, hw: number, hd: number, high: number) => {
    const [cx, cz] = local(X, Z), a = yaw - G.yaw, ca = Math.cos(a), sa = Math.sin(a);
    const soft = Math.max(0.55, cell * 1.5), E = soft + cell * 0.5;
    const ex = Math.abs(ca) * hw + Math.abs(sa) * hd + E, ez = Math.abs(sa) * hw + Math.abs(ca) * hd + E;
    each(cx - ex, cz - ez, cx + ex, cz + ez, (k, x, z) => {
      const dx = x - cx, dz = z - cz;
      const lx = Math.max(Math.abs(dx * ca - dz * sa) - hw, 0), lz = Math.max(Math.abs(dx * sa + dz * ca) - hd, 0);
      const v = clamp01(1 - (Math.sqrt(lx * lx + lz * lz) - cell * 0.5) / soft);
      if (v <= 0) return;
      if (v > held[k]) held[k] = v;
      if (high > top[k]) top[k] = high;
    });
  };
  for (const it of survey.items()) {
    if (!furnishes(it)) continue;
    const [iw, ih, id] = it.size;
    if (it.parts) {
      const ca = Math.cos(it.yaw), sa = Math.sin(it.yaw);
      for (const [px, pz, pw, ph, pd] of it.parts) stand(it.at[0] + px * ca + pz * sa, it.at[1] - px * sa + pz * ca, it.yaw, pw / 2, pd / 2, it.y + ph);
    } else stand(it.at[0], it.at[1], it.yaw, iw / 2, id / 2, it.y + ih);
  }
  for (const p of survey.people) stand(p.at[0], p.at[1], 0, 0.2, 0.2, 1.8);

  data.fill(0);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const k = j * w + i, o = (j * SIDE + i) * 4, r = G.room[src(i, j)];
    data[o] = byte(wall[k] / WALL); data[o + 1] = byte(held[k]); data[o + 2] = byte(top[k] / TOP);
    data[o + 3] = byte(((r >= 0 && heights[r]) || fallback) / ROOM);
  }
  return { data, ox, oz, c, s, cell, w, h };
}
