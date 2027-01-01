import type { Trip } from '../sim.ts';

const LIGHT = 10, SIGN = 4;

export function dueIn(tr: Trip, i: number, eta: number) {
  const p = tr.pattern, path = p.path;
  let d = p.calls[i].s - tr.s;
  if (path.loop && d < -1) d += path.length;
  d = Math.max(0, d);
  let wait = 0;
  for (const j of path.junctions) {
    let ahead = j.s - j.back - 6 - tr.s;
    if (path.loop && ahead < -3) ahead += path.length;
    if (ahead < -3 || ahead > d - 12) continue;
    wait += j.kind === 'stop' ? SIGN : LIGHT;
  }
  return Math.max(1.6 * Math.sqrt(d), 1.1 * eta + 3 * Math.min(1, d / 20)) + wait;
}
