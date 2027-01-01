import type { XZ } from '../../../core/data.ts';
import { RAPIER } from '../../../core/physics.ts';
import type { Plan } from '../plan.ts';

const GUARD = [0.5, 0.65, 0.8, 0.95], PIECE = 1, STEP = 0.25;
export const SEAM = 0.5;

interface Piece { a: XZ; b: XZ; out: XZ; y: number; on: boolean; set(on: boolean): void }
const pieces = new WeakMap<Plan, Piece[]>(), seen = new WeakMap<Plan, string>();

export const resetGuards = (p: Plan) => { pieces.set(p, []); seen.delete(p); };

export function addGuard(p: Plan, y: number, a: XZ, b: XZ, out: XZ, build: (a: XZ, b: XZ) => () => void) {
  let list = pieces.get(p);
  if (!list) pieces.set(p, (list = []));
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.ceil(len / PIECE));
  const at = (k: number): XZ => [a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n];
  const o = p.frame.toWorld(0, 0), e = p.frame.toWorld(...out), way: XZ = [e[0] - o[0], e[1] - o[1]];
  for (let k = 0; k < n; k++) {
    const u = at(k), v = at(k + 1);
    let off: (() => void) | null = build(u, v);
    const q: Piece = { a: p.frame.toWorld(...u), b: p.frame.toWorld(...v), out: way, y, on: true, set(on) {
      if (on === q.on) return;
      q.on = on;
      if (on) off = build(u, v);
      else { off?.(); off = null; }
    } };
    list.push(q);
  }
}

function closes(cols: readonly RAPIER.Collider[], x: number, y: number, z: number, out: XZ) {
  const hits = GUARD.filter((h) => {
    const ray = new RAPIER.Ray({ x: x - out[0] * 0.3, y: y + h, z: z - out[1] * 0.3 }, { x: out[0], y: 0, z: out[1] });
    return cols.some((c) => { const d = c.castRay(ray, 0.3 + SEAM, true); return d >= 0; });
  });
  return hits.length >= 2;
}

export function followGuards(p: Plan, cols: readonly RAPIER.Collider[]): boolean {
  const list = pieces.get(p);
  if (!list?.length) return false;
  const live = cols.filter((c) => c.isValid?.() === true && c.isEnabled()), key = live.map((c) => c.handle).join();
  if (seen.get(p) === key) return false;
  seen.set(p, key);
  let moved = false;
  for (const q of list) {
    const len = Math.hypot(q.b[0] - q.a[0], q.b[1] - q.a[1]), n = Math.max(1, Math.ceil(len / STEP));
    let shut = live.length > 0;
    for (let k = 0; k <= n && shut; k++) {
      const t = 0.05 + (0.9 * k) / n;
      shut = closes(live, q.a[0] + (q.b[0] - q.a[0]) * t, q.y, q.a[1] + (q.b[1] - q.a[1]) * t, q.out);
    }
    if (q.on === shut) { q.set(!shut); moved = true; }
  }
  return moved;
}

export const guardsOn = (p: Plan) => (pieces.get(p) ?? []).map(({ a, b, out, on }) => ({ a, b, out, on }));
