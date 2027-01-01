import type { Provenance } from '../../core/data.ts';
import type { HomeStyle } from './api.ts';

export type Surface = 'plank' | 'carpet' | 'tile' | 'vinyl';
export type WallKind = 'paint' | 'block' | 'brick';

export interface Palette {
  wall: string; accent: string; floor: string; trim: string; ceiling: string;
  wood: string; wood2: string; fabric: string; fabric2: string; bedding: string; bedding2: string;
  metal: string; cabinet: string; counter: string; lamp: string; curtain: string; rug: string[];
}

export type Face = 'n' | 's' | 'e' | 'w';
export const FACE_YAW: Record<Face, number> = { n: 0, w: Math.PI / 2, s: Math.PI, e: -Math.PI / 2 };
export const FACE_DIR: Record<Face, [number, number]> = { n: [0, -1], s: [0, 1], e: [1, 0], w: [-1, 0] };

export type Act = 'sleep' | 'wardrobe' | 'fridge' | 'cook' | 'coffee' | 'desk' | 'tv' | 'music' | 'travel' | 'door' | 'sit' | 'shower' | 'lights' | 'workout' | 'plant' | 'knock';

export interface Item {
  kind: string;
  x: number; z: number;
  face: Face;
  w: number; d: number; h: number;
  y?: number;
  act?: Act;
  use?: [number, number];
  solid?: boolean;
  v?: number;
  model?: string;
}

export interface Zone { x0: number; z0: number; x1: number; z1: number; floor: Surface; name: string; light?: number }
export interface Wall { x0: number; z0: number; x1: number; z1: number; gaps?: [number, number][]; h?: number }
export interface Win { side: Face; at: number; w: number; sill: number; top: number; kind: 'sash' | 'wide' | 'slider' }

export interface Plan {
  style: HomeStyle;
  w: number; d: number; h: number;
  pal: Palette;
  wall: WallKind;
  accent: Face[];
  accentKind: WallKind;
  zones: Zone[];
  walls: Wall[];
  wins: Win[];
  door: number;
  spawn: [number, number];
  items: Item[];
}

export interface Profile {
  style: HomeStyle;
  tagline: string;
  color: string;
  sizes: [number, number][];
  provenance: Provenance;
  snacks: { name: string; heal: number; stamina?: number; line: string }[];
  meal: string;
  music: string[];
  build(w: number, d: number, pal?: Partial<Palette>): Plan;
}

export class Placer {
  items: Item[] = [];
  readonly W: number; readonly D: number;
  constructor(W: number, D: number) { this.W = W; this.D = D; }
  put(kind: string, x: number, z: number, face: Face, w: number, d: number, h: number, o: Partial<Item> = {}) {
    const it: Item = { kind, x, z, face, w, d, h, ...o };
    this.items.push(it);
    return it;
  }
  on(side: Face, at: number, kind: string, w: number, d: number, h: number, o: Partial<Item> & { line?: number; off?: number } = {}) {
    const { line, off = 0.02, ...rest } = o;
    const k = off + d / 2;
    switch (side) {
      case 'n': return this.put(kind, at, (line ?? 0) + k, 's', w, d, h, rest);
      case 's': return this.put(kind, at, (line ?? this.D) - k, 'n', w, d, h, rest);
      case 'w': return this.put(kind, (line ?? 0) + k, at, 'e', w, d, h, rest);
      case 'e': return this.put(kind, (line ?? this.W) - k, at, 'w', w, d, h, rest);
    }
  }
}

export function rectOf(it: Item) {
  const swap = it.face === 'e' || it.face === 'w', hw = (swap ? it.d : it.w) / 2, hd = (swap ? it.w : it.d) / 2;
  return { x0: it.x - hw, x1: it.x + hw, z0: it.z - hd, z1: it.z + hd };
}

export const WALL_T = 0.12;

export function wallRects(p: Plan) {
  const out: { x0: number; z0: number; x1: number; z1: number; h: number; y0: number }[] = [];
  for (const w of p.walls) {
    const horiz = Math.abs(w.z1 - w.z0) < 1e-6, a = horiz ? Math.min(w.x0, w.x1) : Math.min(w.z0, w.z1), b = horiz ? Math.max(w.x0, w.x1) : Math.max(w.z0, w.z1);
    const seg = (s: number, e: number, y0: number, h: number) => {
      if (e - s < 0.01 || h <= y0) return;
      const t = WALL_T / 2;
      out.push(horiz ? { x0: s, x1: e, z0: w.z0 - t, z1: w.z0 + t, h, y0 } : { x0: w.x0 - t, x1: w.x0 + t, z0: s, z1: e, h, y0 });
    };
    const h = w.h ?? p.h;
    let cur = a;
    for (const [g0, g1] of [...(w.gaps ?? [])].sort((m, n) => m[0] - n[0])) { seg(cur, g0, 0, h); seg(g0, g1, 2.1, h); cur = g1; }
    seg(cur, b, 0, h);
  }
  return out;
}

export const isSolid = (it: Item) => it.solid ?? ((it.y ?? 0) < 1 && it.h > 0.3);

export function obstacles(p: Plan) {
  return [...wallRects(p).filter((r) => r.y0 < 1), ...p.items.filter(isSolid).map((it) => ({ ...rectOf(it), h: Math.max(it.h, 0.6) }))];
}

export function usePoint(it: Item): [number, number] {
  if (it.use) return it.use;
  const [dx, dz] = FACE_DIR[it.face], k = it.d / 2 + 0.45;
  return [it.x + dx * k, it.z + dz * k];
}

export interface Nav {
  cell: number; nx: number; nz: number;
  free: Uint8Array;
  seen: Uint8Array;
  ok: boolean;
  reach(x: number, z: number): boolean;
  nearest(x: number, z: number): [number, number, number];
  at(k: number): [number, number];
}

export function floodNav(nx: number, nz: number, cell: number, free: Uint8Array, start: [number, number]): Nav {
  const seen = new Uint8Array(nx * nz);
  const idx = (x: number, z: number) => Math.min(nz - 1, Math.max(0, Math.floor(z / cell))) * nx + Math.min(nx - 1, Math.max(0, Math.floor(x / cell)));
  const s0 = idx(...start), q = free[s0] ? [s0] : [];
  if (q.length) seen[s0] = 1;
  while (q.length) {
    const k = q.pop()!, i = k % nx;
    for (const n of [i > 0 ? k - 1 : -1, i < nx - 1 ? k + 1 : -1, k - nx, k + nx]) if (n >= 0 && n < seen.length && free[n] && !seen[n]) { seen[n] = 1; q.push(n); }
  }
  const at = (k: number): [number, number] => [((k % nx) + 0.5) * cell, (Math.floor(k / nx) + 0.5) * cell];
  return {
    cell, nx, nz, free, seen, ok: !!seen[s0], at,
    reach: (x, z) => x >= 0 && z >= 0 && x < nx * cell && z < nz * cell && !!seen[idx(x, z)],
    nearest(x, z) {
      let best = -1, bd = Infinity;
      for (let k = 0; k < seen.length; k++) if (seen[k]) {
        const dx = ((k % nx) + 0.5) * cell - x, dz = (Math.floor(k / nx) + 0.5) * cell - z, d = dx * dx + dz * dz;
        if (d < bd) { bd = d; best = k; }
      }
      return best < 0 ? [start[0], start[1], Infinity] : [...at(best), Math.sqrt(bd)];
    },
  };
}

export function walkable(p: Plan, r = 0.32, cell = 0.1): Nav {
  const nx = Math.ceil(p.w / cell), nz = Math.ceil(p.d / cell), free = new Uint8Array(nx * nz), obs = obstacles(p);
  for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
    const x = (i + 0.5) * cell, z = (j + 0.5) * cell;
    if (x < r || z < r || x > p.w - r || z > p.d - r) continue;
    free[j * nx + i] = obs.some((o) => Math.hypot(Math.max(o.x0 - x, 0, x - o.x1), Math.max(o.z0 - z, 0, z - o.z1)) < r) ? 0 : 1;
  }
  return floodNav(nx, nz, cell, free, p.spawn);
}
