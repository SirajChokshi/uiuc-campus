import type { V3 } from '../../../core/physics.ts';
import { FALL, timeToLand } from '../jumpb/arc.ts';
import type { Traversal } from '../moves/parkour.ts';

const DEEP = 0.8;
const LET_GO = 0.72;
const MOST_SINK = 4;

interface Faller {
  feet: V3; vel: V3;
  floorAt(x: number, top: number, z: number, depth: number): { y: number; ny: number } | null;
  free(x: number, y: number, z: number): boolean;
  place(x: number, y: number, z: number): void;
  jump(speed: number): void;
}
type Path = (m: Traversal, k: number, out: V3) => V3;
interface Release { k: number; sink: number; pace: number }

const plans = new WeakMap<Traversal, Release | null>();

function plan(b: Faller, m: Traversal, along: Path): Release | null {
  if (m.kind !== 'vault' || m.from.y - m.to.y < DEEP) return null;
  const g = b.floorAt(m.from.x, m.from.y + 0.1, m.from.z, 3), base = g ? g.y : m.from.y;
  if (base - m.to.y < DEEP) return null;
  const level = { ...m, to: { ...m.to, y: base } };
  const p: V3 = { x: 0, y: 0, z: 0 }, q: V3 = { x: 0, y: 0, z: 0 };
  for (let k = LET_GO; k <= 1.001; k += 0.04) {
    along(level, k, p);
    if (!b.free(p.x, p.y, p.z)) continue;
    const gap = p.y - m.to.y, under = b.floorAt(p.x, p.y + 0.1, p.z, gap + 1);
    if (!under || Math.abs(under.y - m.to.y) > 0.4 || under.ny < 0.7) continue;
    along(level, k - 1 / 60 / m.duration, q);
    const sink = Math.min(MOST_SINK, Math.max(1.5, (q.y - p.y) * 60));
    const d = (p.x - m.from.x) * m.dx + (p.z - m.from.z) * m.dz, left = timeToLand(-sink, gap, FALL, FALL);
    m.to = level.to;
    return { k: Math.min(1, k), sink, pace: Math.max((m.length - d) / left, 2.4 + (m.exit - 2.4) * 0.6) };
  }
  return null;
}

export function shapeDrop(b: Faller, m: Traversal, along: Path) { plans.set(m, plan(b, m, along)); }

export function dropOff(b: Faller, m: Traversal, k: number, along: Path) {
  const r = plans.get(m);
  if (!r || k < r.k) return false;
  const p = along(m, r.k, { x: 0, y: 0, z: 0 });
  b.place(p.x, p.y, p.z);
  b.vel.x = m.dx * r.pace; b.vel.z = m.dz * r.pace;
  b.jump(-r.sink);
  return true;
}
