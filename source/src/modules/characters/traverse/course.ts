import type { Clip } from '../anims.ts';

export interface Touch { arm: boolean; side: number; from: number; to: number }
export interface Obstacle {
  over: boolean;
  height: number; near: number; depth: number;
  scale: number;
  ahead: number[];
  touches: Touch[];
}
export interface Course {
  enter?: number;
  rise: number[];
  obstacle: Obstacle;
}
export interface Recorded extends Clip { course: Course; exit?: number }

const num = (x: unknown) => (typeof x === 'number' && Number.isFinite(x) ? x : undefined);
const side = (x: unknown) => (typeof x === 'string' ? (/^l/i.test(x) ? 0 : /^r/i.test(x) ? 1 : undefined) : undefined);
const row = (x: unknown, n: number): x is number[] => Array.isArray(x) && x.length >= n && x.slice(0, n).every((y) => num(y) !== undefined);
const share = (x: number) => Math.min(1, Math.max(0, x));

export function readCourse(m: Readonly<Record<string, unknown>>, dur: number, k: number): Course | undefined {
  const body = m.body_path;
  if (!(dur > 0) || !Array.isArray(body) || body.length < 2 || !body.every((p) => row(p, 3))) return undefined;
  const o = readObstacle(m.obstacle, m.contacts, dur, k);
  if (!o) return undefined;
  const enter = num(m.phase_in);
  return { ...(enter !== undefined ? { enter: share(enter) } : {}), rise: body.map((p) => p[1] * k), obstacle: { ...o, ahead: body.map((p) => -p[2] * k) } };
}

function readObstacle(o: unknown, list: unknown, dur: number, k: number): Omit<Obstacle, 'ahead'> | undefined {
  if (!o || typeof o !== 'object' || !Array.isArray(list) || !(k > 0)) return undefined;
  const O = o as Record<string, unknown>, h = num(O.height), near = num(O.near), deep = num(O.depth);
  if (!(h! > 0) || !(near! >= 0) || (O.kind !== 'vault' && O.kind !== 'mantle')) return undefined;
  const over = O.kind === 'vault';
  if (over && !(deep! > 0)) return undefined;
  const touches: Touch[] = [];
  for (const t of list as (Record<string, unknown> | null)[]) {
    if (!t || (t.on !== 'top' && t.on !== 'end') || (t.part !== 'hand' && t.part !== 'foot') || !row(t.t, 2)) continue;
    const s = side(t.side), from = share(t.t[0] / dur), to = share(t.t[1] / dur);
    if (s !== undefined && to > from && (t.part === 'foot' || t.on === 'top')) touches.push({ arm: t.part === 'hand', side: s, from, to });
  }
  return { over, height: h! * k, near: near! * k, depth: over ? deep! * k : 0, scale: k, touches };
}

export function recorded(c: Clip, m: Readonly<Record<string, unknown>>, k: number): Recorded | null {
  const course = readCourse(m, c.dur, k), out = num(m.phase_out);
  return course ? { name: c.name, dur: c.dur, loop: false, frames: Math.round(Math.min(48, Math.max(8, c.dur * 30))), pose: c.pose, course, ...(out !== undefined ? { exit: share(out) } : {}) } : null;
}
