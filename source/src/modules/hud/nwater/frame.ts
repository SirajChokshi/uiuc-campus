import type { Bounds, XZ } from '../../../core/data.ts';
import type { PlanWay } from '../indoor/plan.ts';
import { clamp, dist } from '../util.ts';

export interface Area { L: number; R: number; T: number; B: number }
export interface Look { x: number; z: number; k: number }

const READABLE = 3.6;
const CLOSE = 6;

export function closeLook(b: Bounds, me: XZ, A: Area, whole: number): Look | null {
  if (whole >= READABLE || Math.max(b.maxX - b.minX, b.maxZ - b.minZ) <= 110) return null;
  const k = Math.max(whole, Math.min(CLOSE, Math.min(A.R - A.L, A.B - A.T) / 90));
  const along = (v: number, lo: number, hi: number, px: number) => {
    const half = px / k / 2;
    return hi - lo <= half * 2 ? (lo + hi) / 2 : clamp(v, lo + half, hi - half);
  };
  return { x: along(me[0], b.minX, b.maxX, A.R - A.L), z: along(me[1], b.minZ, b.maxZ, A.B - A.T), k };
}

export type Box = [number, number, number, number];

export function controlsOf(stage: HTMLElement, scale: number, compass?: [number, number]): Box[] {
  const out: Box[] = [];
  for (const el of stage.children) {
    if (el.classList.contains('gc-guide')) continue;
    const r = el.getBoundingClientRect();
    if (r.width && r.height) out.push([r.left / scale, r.top / scale, r.right / scale, r.bottom / scale]);
  }
  if (compass) out.push([compass[0] - 18, compass[1] - 18, compass[0] + 18, compass[1] + 18]);
  return out;
}

const under = (b: Box, x: number, y: number, r: number) => x + r > b[0] && x - r < b[2] && y + r > b[1] && y - r < b[3];

export function clearOf(boxes: readonly Box[], x: number, y: number, r: number, A: Area): [number, number] {
  const hit = boxes.find((b) => under(b, x, y, r));
  if (!hit || x < A.L - 40 || x > A.R + 80 || y < -10 || y > A.B + 70) return [x, y];
  const ox = (A.L + A.R) / 2, oy = (A.T + A.B) / 2;
  const tries: [number, number][] = [[hit[0] - r - 1, y], [hit[2] + r + 1, y], [x, hit[1] - r - 1], [x, hit[3] + r + 1]];
  const cost = ([a, b]: [number, number]) => Math.hypot(a - x, b - y) + (a < A.L - 20 || a > A.R + 20 || b < A.T - 20 || b > A.B + 20 ? 400 : 0) + Math.hypot(a - ox, b - oy) * 0.05;
  return tries.filter(([a, b]) => !boxes.some((q) => under(q, a, b, r))).sort((m, n) => cost(m) - cost(n))[0] ?? [x, y];
}

export interface Pointer { w: PlanWay; x: number; y: number; angle: number }

export function edgeExits(ways: readonly PlanWay[], me: XZ, to: (p: XZ) => readonly [number, number], A: Area, skip: (w: PlanWay) => boolean, taken: readonly (readonly [number, number])[] = [], most = 3): Pointer[] {
  const ox = (A.L + A.R) / 2, oy = (A.T + A.B) / 2, hx = (A.R - A.L) / 2 - 16, hy = (A.B - A.T) / 2 - 16;
  const out: Pointer[] = [], used = [...taken];
  if (hx < 40 || hy < 40) return out;
  const cost = (w: PlanWay) => dist(me, w.land) - (w.main ? 40 : 0);
  for (const w of ways.filter((q) => q.kind === 'exit' && !skip(q)).sort((a, b) => cost(a) - cost(b))) {
    if (out.length >= most) break;
    const [x, y] = to(w.at), dx = x - ox, dy = y - oy;
    if (x > A.L - 30 && x < A.R + 60 && y > 0 && y < A.B + 60) continue;
    const s = Math.min(hx / (Math.abs(dx) || 1e-6), hy / (Math.abs(dy) || 1e-6)), X = ox + dx * s, Y = oy + dy * s;
    if (used.some(([a, b]) => Math.hypot(a - X, b - Y) < 110)) continue;
    used.push([X, Y]);
    out.push({ w, x: X, y: Y, angle: Math.atan2(dx, -dy) });
  }
  return out;
}
