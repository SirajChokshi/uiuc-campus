
import { tintBytes, type MeshData } from '../../mesh.ts';
import type { Terrain } from '../../terrain.ts';
import { cellKey } from '../../util.ts';
import { Kit } from '../kit.ts';
import type { InfraPlan } from '../plan.ts';
import type { Part } from '../types.ts';
import { isCemetery, plotsOf } from './plots.ts';
import { FORMS, stamp, type Stance } from './stones.ts';

export const CELL = 32;
const SURFACE = 'cemetery_stone';
export interface Cell { x: number; y: number; z: number; list: Stance[] }

export const graves = new WeakMap<InfraPlan, { by: Map<string, Stance[]>; cells: Cell[] }>();

const heightOf = (s: Stance) => FORMS[s.form].h * s.sh;

export function cellMesh(t: Terrain, list: Stance[], far: boolean): { data: MeshData; cast: [number, number] } | null {
  const k = new Kit(t), stone = k.paint(SURFACE).layer;
  const rank = (s: Stance) => (FORMS[s.form].tall ? 0 : heightOf(s) < 0.5 ? 2 : 1), cast: [number, number] = [0, 0];
  for (let r = 0; r < (far ? 2 : 3); r++) {
    for (const s of list) if (rank(s) === r) stamp(k, s, stone, tintBytes, far);
    if (r < 2) cast[r] = k.idx.length;
  }
  const data = k.data();
  return data && { data, cast };
}

function solid(all: Stance[]) {
  const pos: number[] = [], idx: number[] = [];
  for (const s of all) {
    const F = FORMS[s.form], h = heightOf(s);
    if (h < 0.4) continue;
    const c = Math.cos(s.yaw), n = Math.sin(s.yaw), grow = s.form === 'cross' ? 1 : F.tall ? 1.3 : 1;
    const w = (F.w * grow * s.sw) / 2, d = Math.max(0.1, (F.d * grow * s.sd) / 2), i0 = pos.length / 3;
    for (const y of [s.y - 0.3, s.y + h]) for (const [a, b] of [[-w, -d], [w, -d], [w, d], [-w, d]]) pos.push(s.x + a * c + b * n, y, s.z - a * n + b * c);
    for (let i = 0; i < 4; i++) { const a = i0 + i, b = i0 + ((i + 1) % 4); idx.push(a, a + 4, b + 4, a, b + 4, b); }
    idx.push(i0 + 4, i0 + 6, i0 + 5, i0 + 4, i0 + 7, i0 + 6);
  }
  return { pos, idx };
}

export const part: Part = {
  name: 'cemetery',
  layers: [{ id: SURFACE, scans: ['mat_floor_terrazzo'], key: 'concrete', tile: 1.8, recolor: 0xe0e0e0, contrast: 0.9, rough: 0.66, vary: 0.6, loose: true, age: 'grime', bump: 0.4 }],
  plan(p) {
    const M = p.M, by = new Map<string, Stance[]>(), cells = new Map<number, Cell>(), chunks = new Set<number>();
    for (const z of M.zones.list) {
      if (!isCemetery(z) || z.size < 100) continue;
      const others = p.bodies.filter((b) => b.type !== 'mesh' && b.x > z.b.minX && b.x < z.b.maxX && b.z > z.b.minZ && b.z < z.b.maxZ);
      const list = plotsOf(M, z, (x, y) => p.claimed(x, y) || others.some((b) => Math.abs(b.x - x) < 2 && Math.abs(b.z - y) < 2));
      by.set(z.a.id, list);
      for (const s of list) {
        const i = Math.floor(s.x / CELL), j = Math.floor(s.z / CELL), key = cellKey(i, j);
        let c = cells.get(key);
        if (!c) cells.set(key, (c = { x: (i + 0.5) * CELL, y: s.y, z: (j + 0.5) * CELL, list: [] }));
        c.list.push(s);
      }
    }
    graves.set(p, { by, cells: [...cells.values()] });
    for (const c of cells.values()) {
      p.mesh(c.x, c.z, () => solid(c.list));
      const key = p.key(c.x, c.z);
      if (!chunks.has(key)) { chunks.add(key); p.add(c.x, c.z, () => {}); }
    }
  },
};
