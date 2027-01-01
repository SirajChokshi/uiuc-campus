import type { XZ } from '../../../core/data.ts';
import type { Objective } from '../api.ts';
import { dist, type Path } from '../graph.ts';
import { stretch } from '../missions/course.ts';

interface Run { guide?: Path; drove?: boolean }
interface Kept { way: Path; at: XZ; rest: XZ[] }

const LAST = 30;
const ASTRAY = 20;

const kept = new WeakMap<Run, Kept>();

export function shareWalk(r: Run, o: Objective, p: XZ, free: boolean) {
  const to = o.target;
  if (!free || !to || o.path || r.drove) { kept.delete(r); return; }
  let k = kept.get(r);
  const way = r.guide ?? (k && dist(p, to) < LAST ? k.way : undefined);
  if (!way || dist(way.points[way.points.length - 1].at, to) > 6) { kept.delete(r); return; }
  if (k?.way === way && dist(k.at, p) < 0.25) { o.walk = k.rest; return; }
  const on = way.project(p);
  if (on.d > ASTRAY) { kept.delete(r); return; }
  kept.set(r, (k = { way, at: [p[0], p[1]], rest: stretch(way, on.s, way.length) }));
  o.walk = k.rest;
}
