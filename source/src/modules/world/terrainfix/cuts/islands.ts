
import type { Bounds, XZ } from '../../../../core/data.ts';
import { cellOf, cellY, inCell, overlap, ringX, without, type Cell } from '../../cuts/shape.ts';
import { area, bbox } from '../../util.ts';

const MOST = 4;
const STEP = 0.004;

interface Scrap { ring: XZ[]; b: Bounds; size: number; cell: Cell }

export function islands(cells: Cell[]): Cell[] {
  if (cells.length < 2) return [];
  const B = { minX: Infinity, minZ: Infinity, maxX: -Infinity, maxZ: -Infinity };
  for (const { b } of cells) { B.minX = Math.min(B.minX, b.minX - 1); B.minZ = Math.min(B.minZ, b.minZ - 1); B.maxX = Math.max(B.maxX, b.maxX + 1); B.maxZ = Math.max(B.maxZ, b.maxZ + 1); }
  const scraps: Scrap[] = without(cells, [[B.minX, B.minZ], [B.maxX, B.minZ], [B.maxX, B.maxZ], [B.minX, B.maxZ]]).map((p) => {
    const ring = ringX(p as XZ[]);
    return { ring, b: bbox(ring), size: area(ring), cell: cellOf(ring, 0) };
  });
  const root = scraps.map((_, i) => i), find = (i: number): number => (root[i] === i ? i : (root[i] = find(root[i])));
  scraps.forEach(({ ring }, i) => ring.forEach((a, k) => {
    const b = ring[(k + 1) % ring.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (l < 1e-6) return;
    const ox = ((b[1] - a[1]) / l) * STEP, oz = (-(b[0] - a[0]) / l) * STEP;
    for (const t of [0.5, 0.1, 0.9]) {
      const x = a[0] + (b[0] - a[0]) * t + ox, z = a[1] + (b[1] - a[1]) * t + oz;
      for (let j = 0; j < scraps.length; j++) if (j !== i && inCell(scraps[j].cell, x, z, 0)) root[find(j)] = find(i);
    }
  }));
  const groups = new Map<number, Scrap[]>();
  scraps.forEach((s, i) => { const r = find(i), g = groups.get(r); if (g) g.push(s); else groups.set(r, [s]); });
  const out: Cell[] = [];
  for (const g of groups.values()) {
    if (g.reduce((n, s) => n + s.size, 0) > MOST) continue;
    if (g.some(({ b }) => b.minX < B.minX + 0.5 || b.minZ < B.minZ + 0.5 || b.maxX > B.maxX - 0.5 || b.maxZ > B.maxZ - 0.5)) continue;
    for (const s of g) {
      const [x, z] = s.ring[0], by = cells.find((c) => overlap(c.b, s.b, 0.05));
      const cx = s.ring.reduce((n, p) => n + p[0], 0) / s.ring.length, cz = s.ring.reduce((n, p) => n + p[1], 0) / s.ring.length;
      const ring = s.ring.map(([px, pz]): XZ => { const d = Math.hypot(px - cx, pz - cz) || 1; return [px + ((px - cx) / d) * 0.01, pz + ((pz - cz) / d) * 0.01]; });
      out.push(cellOf(ring, by ? cellY(by, x, z) : 0));
    }
  }
  return out;
}
