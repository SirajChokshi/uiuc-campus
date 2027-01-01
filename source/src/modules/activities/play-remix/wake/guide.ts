import type { XZ } from '../../../../core/data.ts';
import type { Path } from '../../graph.ts';
import type { Turn } from '../../packs/story/rules.ts';

export function cornerBefore(turns: readonly Turn[], me: number, from: number) {
  return from - me > 60 && turns.some((t) => t.s > me - 8 && t.s < from - 25 && Math.abs(t.angle) > 0.6);
}

export function forkArrows(road: Path, from: number, way: Path, side: number, lanes = false): [string, string] {
  const rel: [string, string] = side > 0 ? ['←', '→'] : ['→', '←'];
  if (lanes) return rel;
  const a = road.sample(Math.max(0, from - 12)), w = way.sample(Math.min(25, way.length / 2)), m = road.sample(from + 25);
  const of = (q: { dx: number; dz: number }) => { const b = Math.atan2(a.dz * q.dx - a.dx * q.dz, a.dx * q.dx + a.dz * q.dz); return Math.abs(b) < 0.5 ? 'Ahead:' : b > 0 ? '←' : '→'; };
  const s = of(w), o = of(m);
  return s === o ? rel : [s, o];
}

function agrees(route: (a: XZ, b: XZ) => Path, way: Path, here: XZ, along: number, s: number) {
  const r = route(here, way.sample(s).at);
  if (r.length > (s - along) * 1.3 + 40) return false;
  for (let k = 20; k < r.length - 10; k += 20) if (way.project(r.sample(k).at).d > 30) return false;
  return true;
}

export function guideOn(route: (a: XZ, b: XZ) => Path, way: Path, here: XZ, along: number, end = way.length): number {
  if (end - along < 90 || agrees(route, way, here, along, end)) return end;
  let best = Math.min(end, along + 80);
  for (const k of [160, 240, 340]) {
    const s = along + k;
    if (s > end - 60 || !agrees(route, way, here, along, s)) break;
    best = s;
  }
  return best;
}

export const boxes = (n: number) => `${n} box${n === 1 ? '' : 'es'}`;
