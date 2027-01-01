import type { Leaf } from '../indoorcam/leaves.ts';

interface Opening { at?: unknown; y?: unknown; yaw?: unknown; width?: unknown; height?: unknown; patio?: unknown; open?: unknown; kind?: unknown; portal?: Opening }

const num = (v: unknown, or: number) => (typeof v === 'number' && Number.isFinite(v) ? v : or);
const point = (v: unknown, n: number) => (Array.isArray(v) && v.length >= n && v.slice(0, n).every((q) => typeof q === 'number' && Number.isFinite(q)) ? (v as number[]) : null);

export function openings(entrances: unknown, floor: number): Leaf[] {
  if (!Array.isArray(entrances)) return [];
  const out: Leaf[] = [];
  for (const e of entrances as (Opening | null)[]) {
    if (!e) continue;
    const p = e.portal && typeof e.portal === 'object' ? e.portal : {};
    if (e.patio !== true && e.open !== true && p.kind !== 'sliding') continue;
    const q = point(p.at, 3), at = point(e.at, 2);
    if (!q && !at) continue;
    const x = q ? q[0] : at![0], z = q ? q[2] : at![1], y = q ? q[1] : num(e.y, floor);
    const yaw = num(p.yaw, num(e.yaw, NaN));
    if (Number.isNaN(yaw)) continue;
    const half = Math.min(4, Math.max(0.8, num(p.width, num(e.width, 2)))) / 2, high = Math.max(2.1, num(p.height, num(e.height, 2.1)));
    const sx = Math.cos(yaw) * half, sz = -Math.sin(yaw) * half;
    out.push({ ax: x - sx, az: z - sz, bx: x + sx, bz: z + sz, lo: y, hi: y + high, on: false, gate: true });
  }
  return out;
}
