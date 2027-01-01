import type { XZ } from '../../../../core/data.ts';
import { metric } from '../../controls/units.ts';
import { dist } from '../../graph.ts';
import { street } from '../../play-popin/pursuit/foot/grounds.ts';
import { passes, toPath, type Course, type Goal, type Net } from '../../play-popin/pursuit/foot/route.ts';

export const leadOpen = (sc: { spec: { index: number; count: number } }) => (sc as { leadOpen?: boolean }).leadOpen ?? sc.spec.index < sc.spec.count - 1;

export const leftToRun = (m: number) => (metric() ? `${Math.max(0, Math.round(m))} m left` : `${Math.max(0, Math.round((m * 3.28084) / 10) * 10)} ft left`);

export function join(c: Course, from: XZ, open: (a: XZ, b: XZ) => boolean): Course | null {
  const on = c.path.project(from, 0, 40);
  let k = Math.min(on.s + 6, c.path.length / 2);
  if (dist(from, c.path.points[0].at) >= 8) {
    if (on.d > 25 || c.path.length - k < 60) return null;
    const tries = [k, k + 6, k + 12].filter((s) => s < c.path.length / 2);
    const hit = tries.find((s) => open(from, c.path.sample(s).at));
    if (hit === undefined) return null;
    k = hit;
  }
  const pts: XZ[] = [from, c.path.sample(k).at];
  c.path.points.forEach((q, i) => { if (c.path.s[i] > k + 0.5) pts.push(q.at); });
  return { path: toPath(pts), goal: c.goal };
}

const bare = (n: string) => n.toLowerCase().replace(/^the /, '');

export function awayFrom(origin: string | undefined, streetAt: (p: XZ) => string | null | undefined) {
  const same = (name: string) => !!origin && bare(name).includes(bare(origin));
  return {
    out: !!origin,
    goal: (g: Goal | null) => (g && same(g.name) ? null : g),
    course: (c: Course | null) => {
      if (!c || !same(c.goal.name)) return c;
      const s = streetAt(c.goal.at);
      return { path: c.path, goal: { at: c.goal.at, name: s && !same(street(s)) ? street(s) : 'the next block' } };
    },
  };
}

export function sameGoal(net: Net, from: XZ, chaser: XZ, goal: Goal, len: number): Course | null {
  const t = net.tree(from, chaser, Math.max(len, dist(from, goal.at)) * 1.5);
  const near: [number, number][] = [];
  for (let i = 0; i < net.nodes.length; i++) {
    if (t.C[i] === Infinity || t.L[i] < Math.min(len, 60)) continue;
    const d = dist(net.nodes[i].at, goal.at);
    if (d < 45) near.push([d, i]);
  }
  near.sort((a, b) => a[0] - b[0]);
  for (const [, i] of near.slice(0, 4)) {
    const path = toPath(t.pts(i));
    if (path.length >= 40 && !passes(path, from, chaser)) return { path, goal: { name: goal.name, at: path.sample(path.length).at } };
  }
  return null;
}
