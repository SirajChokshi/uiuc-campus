
import type { XZ } from '../../../../core/data.ts';
import { yawFromDir } from '../../../../core/geo.ts';
import type { WallFace, WallUse } from '../../../buildings/api.ts';

export const SHORT = 1.5;
const FAR = 10;
const CROWDS = 2.5;
const BEHIND = 2;

const low = (u: WallUse, y: number, h: number) => u.kind === 'window' && u.y1 > y + 0.12 && u.y0 < y + Math.max(h, 1.6) + 0.2;
const clearance = (kind: string) => (kind === 'dumpster' ? 0.8 : kind === 'grease' ? 0.5 : 0.25);

export function clearOfGlass(f: WallFace, s: number, half: number, y: number, h: number, kind: string) {
  if (kind !== 'dumpster' && kind !== 'grease') return !f.use.some((u) => u.kind === 'window' && u.s1 > s - half - 0.1 && u.s0 < s + half + 0.1 && u.y1 > y + 0.12 && u.y0 < y + h);
  const m = clearance(kind);
  for (const u of f.use) if (u.s1 > s - half - m && u.s0 < s + half + m && low(u, y, h)) return false;
  return true;
}

export function clearBefore(f: WallFace, x: number, z: number, half: number, y: number, h: number, kind: string) {
  const dx = x - f.at[0], dz = z - f.at[1], o = dx * f.normal[0] + dz * f.normal[1];
  return o < 0 || o > CROWDS + 0.8 || clearOfGlass(f, dx * f.dir[0] + dz * f.dir[1], half, y, h, kind);
}

export const glassBetween = (f: WallFace, a: number, b: number, y: number) => f.use.some((u) => u.s1 > a && u.s0 < b && low(u, y, 1.6));

export function trimFromGlass(f: WallFace, s0: number, s1: number, g0: number, g1: number, y: number): [number, number] {
  for (const u of f.use) {
    if (!low(u, y, 1.6)) continue;
    if (u.s1 <= g0) s0 = Math.min(g0, Math.max(s0, u.s1 + 0.3));
    else if (u.s0 >= g1) s1 = Math.max(g1, Math.min(s1, u.s0 - 0.3));
  }
  return [s0, s1];
}

export function blankStretches(f: WallFace, from: number, to: number, half: number, y: number, h: number, kind: string): number[] {
  const m = clearance(kind), taken: [number, number][] = [];
  for (const u of f.use) {
    if (low(u, y, h)) taken.push([u.s0 - m, u.s1 + m]);
    else if (u.kind === 'door' || u.kind === 'bay') taken.push([u.s0 - 1.7, u.s1 + 1.7]);
  }
  taken.sort((a, b) => a[0] - b[0]);
  const free: [number, number][] = [];
  let at = from + 0.45;
  for (const [a, b] of [...taken, [to, to]]) {
    const end = Math.min(a, to - 0.45);
    if (end - at > 2 * half + 0.02) free.push([at, end]);
    at = Math.max(at, b);
  }
  return free.sort((p, q) => q[1] - q[0] - (p[1] - p[0])).slice(0, 4).map(([a, b]) => (a + b) / 2);
}

const along = (f: WallFace, s: number, o: number): XZ => [f.at[0] + f.dir[0] * s + f.normal[0] * o, f.at[1] + f.dir[1] * s + f.normal[1] * o];

export interface Edge { at: XZ; dir: XZ; normal: XZ; yaw: number; s: number }

export function edgeAhead(f: WallFace, s: number, d: number, heel: number, reach: (f: WallFace, s: number, from: number, most: number) => number): Edge | null {
  const from = BEHIND + d, r = reach(f, s, from, FAR - from);
  if (r < 0) return null;
  const a = reach(f, s - 1.5, from - 1, FAR), b = reach(f, s + 1.5, from - 1, FAR);
  if (a < 0 || b < 0 || Math.abs(a - b) > 2) return null;
  const k = (b - a) / 3, l = Math.hypot(1, k);
  const dir: XZ = [(f.dir[0] + f.normal[0] * k) / l, (f.dir[1] + f.normal[1] * k) / l];
  const normal: XZ = [(f.normal[0] - f.dir[0] * k) / l, (f.normal[1] - f.dir[1] * k) / l];
  const [x, z] = along(f, s, from + r), back = d + heel;
  return { at: [x - normal[0] * back - dir[0] * s, z - normal[1] * back - dir[1] * s], dir, normal, yaw: yawFromDir(normal[0], normal[1]), s };
}

export function bayStations(f: WallFace, from: number, to: number, half: number, y: number, start: number): number[] {
  const room = to - from, n = Math.min(7, Math.ceil(room / 2) + 1);
  const all = Array.from({ length: n }, (_, i) => from + ((start + i * 0.618034) % 1) * room);
  const open = (s: number) => (clearOfGlass(f, s, half, y, 1.6, 'dumpster') ? 0 : 1);
  return all.sort((a, b) => open(a) - open(b)).slice(0, 5);
}
