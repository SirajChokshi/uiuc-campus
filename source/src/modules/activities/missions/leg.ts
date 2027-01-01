import type { XZ } from '../../../core/data.ts';
import { dist, Path, type RoadGraph } from '../graph.ts';
import { kit, type Step } from '../plan.ts';
import type { Site, Sites } from '../sites.ts';

export interface Leg {
  car: boolean;
  course: Path;
  name?: string;
  gates: Step[];
  onRoad: boolean;
  par: number;
}

const { yawTo, bendAt, trim } = kit;

function near(g: RoadGraph, comp: number, [x, z]: XZ, r: number) {
  let best: number | undefined, d = r;
  for (let i = 0; i < g.nodes.length; i++) {
    const q = g.nodes[i], dx = Math.abs(q.at[0] - x), dz = Math.abs(q.at[1] - z);
    if (dx >= d || dz >= d || q.comp !== comp || !q.edges.length) continue;
    const e = Math.hypot(dx, dz);
    if (e < d) { d = e; best = i; }
  }
  return best;
}

function bends(c: Path) {
  let t = 0;
  for (let s = 12; s < c.length - 12; s += 12) t += bendAt(c, s, 12);
  return t / (c.length / 100);
}

const pierces = (sites: Sites, c: Path) => c.points.some((p, i) => i > 0 && (!sites.clearLine(c.points[i - 1].at, p.at) || !!sites.solidAt(...p.at)));

function smooth(c: Path): Path {
  const pts = [c.points[0]];
  for (let i = 1; i < c.points.length - 1; i++) if (dist(c.points[i].at, pts[pts.length - 1].at) > 6 && c.length - c.s[i] > 6) pts.push(c.points[i]);
  pts.push(c.points[c.points.length - 1]);
  return new Path(pts);
}

export function legGates(c: Path, car: boolean, name?: string): Step[] {
  const L = c.length, gap = car ? 150 : 95, n = Math.max(3, Math.min(5, Math.round(L / gap)));
  const settle = (s: number, w: number) => {
    let best = s, low = Infinity;
    for (let o = -w; o <= w; o += w / 4) { const k = bendAt(c, s + o, w) + Math.abs(o) * 0.004; if (k < low) { low = k; best = s + o; } }
    return best;
  };
  return Array.from({ length: n }, (_, i): Step => {
    const finish = i === n - 1, s = finish ? L : settle((L * (i + 1)) / n, gap * 0.2), q = c.sample(s);
    const width = car ? Math.min(16, Math.max(8, q.width + 1)) : Math.min(7, Math.max(5, q.width + 2.5));
    return { type: 'gate', at: q.at, s, finish, yaw: yawTo(c.sample(s - 6).at, c.sample(s + 6).at), width, radius: car ? Math.max(10, width / 2 + 4) : 7,
      text: finish ? `Cross the finish line${name ? ` at ${name}` : ''}` : car ? 'Drive through the gates' : 'Ride through the gates (hold Shift to speed up)', progress: `${i}/${n}` };
  });
}

function find(sites: Sites, from: XZ, home: XZ | undefined, car: boolean): { c: Path; site?: Site } | undefined {
  const g = sites.graph(car ? 'legal' : 'bike');
  if (g.empty) return undefined;
  const comp = g.nodes[g.nearest(from)].comp, want = car ? 650 : 400, lo = car ? 380 : 260, hi = car ? 950 : 560;
  const start = near(g, comp, from, car ? 220 : 90);
  if (start === undefined) return undefined;
  const out = g.tree(start, hi, undefined, car ? 120 : 50), o = g.nodes[start].at;
  const famed = sites.landmarks.filter((l) => l.known), sights = (famed.length >= 5 ? famed : sites.landmarks).slice(0, 40);
  const places = [...sights, ...sites.buildingsAround(from, 100, hi * 0.8, /dorm|academic|university|library|stadium|arena|cultur/, 30)];
  let best: { c: Path; site?: Site } | undefined, low = Infinity;
  places.forEach((site, i) => {
    if (dist(site.at, from) > hi) return;
    const n = near(g, comp, site.at, car ? 160 : 90), len = n === undefined ? 0 : out.len.get(n) ?? 0;
    if (n === undefined || len < lo) return;
    const c = smooth(g.toPath(out.pathTo(n)));
    if (c.length < lo * 0.95 || kit.cutBacktracks(c) !== c) return;
    const end = c.sample(c.length).at, direct = dist(o, end) / c.length;
    if (direct < 0.5) return;
    let score = (Math.abs(c.length - want) / want) * 3 + bends(c) * 1.6 + (out.cost.get(n)! / len - 1) * 1.2 - direct * 0.8;
    if (i < sights.length) score -= 1.6 - i / 40;
    if (home) score += Math.min(1.5, Math.max(0, dist(end, home) - 150) / 300);
    if (score < low && (car || !pierces(sites, c))) { low = score; best = { c, site }; }
  });
  if (best) return best;
  const c = g.course(o, 3, want / 2.5, () => 0.3), cut = c && kit.cutBacktracks(smooth(c));
  return cut && cut.length > 150 && (car || !pierces(sites, cut)) ? { c: trim(cut, 0, Math.min(cut.length, want * 1.2)) } : undefined;
}

export function planLeg(sites: Sites, from: XZ, home?: XZ): Leg | undefined {
  for (const car of [false, true]) {
    const f = find(sites, from, home, car);
    if (!f) continue;
    const course = car && f.c.length > 200 ? trim(f.c, 15, f.c.length - 12) : f.c, end = course.sample(course.length).at;
    const around = [...sites.landmarks.slice(0, 60), ...(f.site ? [f.site] : [])].filter((l) => dist(l.at, end) < (car ? 200 : 110));
    const name = kit.nearest(around, end)[0]?.name ?? sites.streetAt(end);
    const pace = kit.paceProfile(course, car ? 14 : 10, 6);
    let road = 0;
    for (let i = 1; i < 10; i++) if (sites.onRoadway(course.sample((course.length * i) / 10).at)) road++;
    return { car, course, name, onRoad: road >= 5, gates: legGates(course, car, name), par: Math.ceil((pace.reduce((t, v) => t + 5 / v, 0) + 5) / 5) * 5 };
  }
  return undefined;
}
