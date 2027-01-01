import type { FurnitureItem } from '../../../interiors/api.ts';
import type { Lamp, P2, Space } from '../interior/bake.ts';

export interface Glow { x0: number; x1: number; z0: number; z1: number; y: number; col: number;   down?: boolean; top?: number;   round?: boolean }

type Arr = ArrayLike<number>;
const GAP = 0.7, LONG = 3.2;

export function findGlows(P: Arr, C: Arr | undefined, I: Arr | null | undefined): Glow[] {
  const out: Glow[] = [];
  const tris = I ? Math.floor(I.length / 3) : Math.floor(P.length / 9);
  let g: Glow | null = null, last = -1;
  const area: number[] = [];
  for (let t = 0; t < tris; t++) {
    const a = I ? I[t * 3] : t * 3, b = I ? I[t * 3 + 1] : t * 3 + 1, c = I ? I[t * 3 + 2] : t * 3 + 2;
    const A = a * 3, B = b * 3, D = c * 3;
    const x0 = Math.min(P[A], P[B], P[D]), x1 = Math.max(P[A], P[B], P[D]);
    const y0 = Math.min(P[A + 1], P[B + 1], P[D + 1]), y1 = Math.max(P[A + 1], P[B + 1], P[D + 1]);
    const z0 = Math.min(P[A + 2], P[B + 2], P[D + 2]), z1 = Math.max(P[A + 2], P[B + 2], P[D + 2]);
    const ux = P[B] - P[A], uy = P[B + 1] - P[A + 1], uz = P[B + 2] - P[A + 2], vx = P[D] - P[A], vy = P[D + 1] - P[A + 1], vz = P[D + 2] - P[A + 2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, size = Math.hypot(nx, ny, nz);
    const joined = !!g && Math.min(a, b, c) <= last;
    if (!g || (!joined && (x0 > g.x1 + GAP || x1 < g.x0 - GAP || z0 > g.z1 + GAP || z1 < g.z0 - GAP || y0 > g.top! + 1.2 || y1 < g.y - 1.2))) {
      out.push((g = { x0, x1, z0, z1, y: y0, top: y1, col: C ? C[A + 2] / Math.max(C[A], 1e-3) : 0.8, down: false }));
      area.push(0, 0);
    } else {
      if (x0 < g.x0) g.x0 = x0; if (x1 > g.x1) g.x1 = x1;
      if (z0 < g.z0) g.z0 = z0; if (z1 > g.z1) g.z1 = z1;
      if (y0 < g.y) g.y = y0; if (y1 > g.top!) g.top = y1;
    }
    area[area.length - 2] += size;
    if (ny < -0.9 * size) area[area.length - 1] += size;
    last = Math.max(a, b, c);
  }
  const cut: Glow[] = [];
  out.forEach((f, i) => {
    f.down = area[i * 2 + 1] > 0.3 * area[i * 2];
    if (!f.down && f.top! - f.y > 0.08 && area[i * 2 + 1] < 0.15 * area[i * 2]) f.round = true;
  });
  for (const f of out) {
    const w = f.x1 - f.x0, d = f.z1 - f.z0, len = Math.max(w, d);
    if (len <= LONG || Math.min(w, d) > 1) { cut.push(f); continue; }
    const n = Math.min(40, Math.ceil(len / 2.6)), s = len / n;
    for (let i = 0; i < n; i++) cut.push(w > d ? { ...f, x0: f.x0 + i * s, x1: f.x0 + (i + 1) * s } : { ...f, z0: f.z0 + i * s, z1: f.z0 + (i + 1) * s });
  }
  return cut;
}

export const pendant = (g: Glow) => !!g.down && g.y >= 2.15 && Math.min(g.x1 - g.x0, g.z1 - g.z0) >= 0.3 && (g.top ?? g.y) - g.y < 0.5;

export function slight(g: Glow) {
  const hw = (g.x1 - g.x0) / 2, hd = (g.z1 - g.z0) / 2;
  if (Math.max(hw, hd) >= 0.08) return false;
  return !(g.down && Math.min(hw, hd) >= 0.07 && (g.top ?? g.y) - g.y < 0.02);
}

const MODELS = new Set(['ceiling_light', 'pendant_light', 'pendant']);

export function modelLamps(items: FurnitureItem[] | undefined, S: Space, room: number, drawn: Lamp[], toLocal: (p: P2) => P2, angle: number): Lamp[] {
  const out: Lamp[] = [];
  if (!Array.isArray(items) || S.neutral || S.skylit) return out;
  for (const it of items) {
    if (!it || !MODELS.has(it.kind) || !Array.isArray(it.at) || !Number.isFinite(it.at[0] + it.at[1])) continue;
    const [x, z] = toLocal(it.at);
    if (drawn.some((f) => Math.abs(f.x - x) < f.hw + GAP && Math.abs(f.z - z) < f.hd + GAP)) continue;
    const [w, h, d] = [0, 1, 2].map((i) => { const v = it.size?.[i]; return typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : i === 1 ? (it.kind === 'ceiling_light' ? 0.15 : 0.7) : 0.4; });
    const a = (Number.isFinite(it.yaw) ? it.yaw! : 0) - angle, c = Math.abs(Math.cos(a)), s = Math.abs(Math.sin(a));
    out.push({ x, z, y: Math.max(Math.min(1.8, S.h), S.h - h), hw: Math.max(0.12, (c * w + s * d) / 2), hd: Math.max(0.12, (s * w + c * d) / 2), room });
  }
  return out;
}
