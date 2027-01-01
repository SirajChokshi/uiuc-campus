import type { Lane } from '../graph.ts';
import { bezier, clamp, Path, sample, turnAngle, type Sample } from '../path.ts';
import type { Agent } from '../sim.ts';

export interface Corner { t1: number; t2: number; pre: number; post: number }

export interface Rounding { link: Lane; on: Lane; at: number; pre: number; span: number; arc: Path }

const P = sample(), Q = sample();
const TIGHT = 3, ROOMY = 5, REACH = 10;
const CORNER_SPEED = 4.5;

function legs(a: Sample, b: Sample): [number, number] {
  const den = a.dx * b.dz - a.dz * b.dx, rx = b.x - a.x, rz = b.z - a.z;
  return [(rx * b.dz - rz * b.dx) / den, (a.dx * rz - a.dz * rx) / den];
}

const known = new WeakMap<Lane, Corner | null>();

export function cornerOf(k: Lane): Corner | null {
  const m = k.move;
  if (!m || k.isBike || (m.turn !== 'left' && m.turn !== 'right')) return null;
  let c = known.get(k);
  if (c === undefined) known.set(k, (c = measure(k)));
  return c;
}

function measure(k: Lane): Corner | null {
  k.src!.path.at(k.src!.len, P); k.dst!.path.at(0, Q);
  const ang = Math.abs(turnAngle(P.dx, P.dz, Q.dx, Q.dz));
  if (ang < 0.7 || ang > 2.4) return null;
  const [t1, t2] = legs(P, Q), least = Math.min(t1, t2);
  if (least >= TIGHT || least < -8) return null;
  return { t1, t2, pre: clamp(ROOMY - t1, 0, REACH), post: clamp(ROOMY - t2, 0, REACH) };
}

function arc(a: Sample, b: Sample, t1: number, t2: number) {
  const r = Math.max(ROOMY, Math.min(t1, t2)), i = Math.max(0, t1 - r), o = Math.max(0, t2 - r);
  const c = bezier({ x: a.x + a.dx * i, z: a.z + a.dz * i, dx: a.dx, dz: a.dz }, { x: b.x - b.dx * o, z: b.z - b.dz * o, dx: b.dx, dz: b.dz });
  return new Path([a.x, a.z, ...c.pts, b.x, b.z]);
}

const bends = (l: Lane) => !!l.move && l.move.turn !== 'straight';
type Ahead = (a: Agent, d: number, out: Sample) => Sample;

export function round(a: Agent, wb: number, ahead: Ahead) {
  const r = a.rounding;
  if (r) {
    const u = a.s - r.at;
    const kept = r.on === a.lane && (u >= 0 || a.plan.includes(r.link));
    if (kept && u < r.span - r.pre + wb + 0.5) return;
    a.rounding = null;
    if (!kept && r.on === a.lane && u > -r.pre) {
      r.arc.at(((u + r.pre) / r.span) * r.arc.len, P); ahead(a, 0, Q);
      a.ox += P.x - Q.x; a.oz += P.z - Q.z;
    }
  }
  let d = a.lane.len - a.s;
  for (let k = 0; k < a.plan.length && d < REACH + 8; d += a.plan[k++].len) {
    const link = a.plan[k];
    if (!bends(link)) continue;
    const c = cornerOf(link);
    if (!c || (link.group && !a.held.includes(link))) return;
    const pre = Math.min(c.pre, Math.max(0, d - wb));
    let on = 0;
    for (let i = k + 1; i < a.plan.length && on < REACH && !bends(a.plan[i]); i++) on += a.plan[i].len;
    const post = Math.min(on, REACH, c.post + (c.pre - pre) * 0.5);
    if (pre + post < 1) return;
    ahead(a, d - pre, P); ahead(a, d + link.len + post, Q);
    const [t1, t2] = legs(P, Q);
    if (Math.min(t1, t2) < 1.5 || Math.abs(turnAngle(P.dx, P.dz, Q.dx, Q.dz)) > 2.5) return;
    a.rounding = { link, on: a.lane, at: a.s + d, pre, span: pre + link.len + post, arc: arc(P, Q, t1, t2) };
    return;
  }
}

export function carry(a: Agent, was: Lane) {
  const r = a.rounding;
  if (r && r.on === was) { r.on = a.lane; r.at -= was.len; } else a.rounding = null;
}

export function along(a: Agent, d: number, out: Sample, ahead: Ahead) {
  const r = a.rounding;
  if (r && r.on === a.lane) {
    const u = a.s + d - r.at + r.pre;
    if (u > 0 && u < r.span) return r.arc.at((u / r.span) * r.arc.len, out);
  }
  return ahead(a, d, out);
}

export function cornerSpeed(k: Lane, d: number, pace: number, limit: (d: number, v: number) => void) {
  const c = cornerOf(k);
  if (c) limit(d - c.pre, CORNER_SPEED * pace);
}
