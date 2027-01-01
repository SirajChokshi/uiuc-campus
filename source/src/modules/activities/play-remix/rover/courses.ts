import type { Road, XZ } from '../../../../core/data.ts';
import { dist, RoadGraph, type Path } from '../../graph.ts';
import { SOLEMN, UNSUITABLE } from '../../landmarks.ts';
import { ahead, Circuit, toPath, unstub, type Ground } from '../../packs/errands/places.ts';
import { kit } from '../../plan.ts';
import type { Site } from '../../sites.ts';

export interface Course {
  id: string;
  name: string;
  path: Path;
  sight: { name: string; s: number } | null;
}

const DULL = /annex|connector|pavilion|food service|services?\b|survey|radiation|nuclear|newman|church|chapel|#|\d$|parking|garage/i;
const fine = (n: string) => !!n && n.length < 44 && !DULL.test(n) && !UNSUITABLE.test(n) && !SOLEMN.test(n);
const SHORT: [RegExp, string][] = [[/Bardeen/, 'Bardeen Quad'], [/^Grainger/, 'Grainger Library'], [/Siebel/, 'the Siebel Center'], [/Materials Science/, 'the Materials Science Building'], [/Campus Instructional/, 'the Campus Instructional Facility'], [/Digital Computer/, 'the Digital Computer Lab'], [/^Transportation Building/, 'the Transportation Building']];
export const shortName = (n: string) => SHORT.find(([re]) => re.test(n))?.[1] ?? n;
const slug = (n: string) => n.toLowerCase().replace(/^the /, '').replace(/[^a-z]+/g, '-').replace(/^-|-$/g, '').split('-')[0];

function weigh(r: Road) {
  if (r.tunnel || r.bridge || r.tags?.indoor === 'yes' || /private|^no$/.test(r.tags?.access ?? '')) return 0;
  const w = r.tags?.footway;
  if (w === 'access_aisle' || !/^(footway|path|cycleway)$/.test(r.kind)) return 0;
  return w === 'crossing' ? 6 : w === 'sidewalk' ? 1.8 : r.width >= 2.5 ? 1 : 1.6;
}

export function overlap(a: Path, b: Path) {
  let same = 0, n = 0;
  for (let s = 0; s < a.length; s += 10, n++) if (b.project(a.sample(s).at).d < 8) same++;
  return same / Math.max(1, n);
}

function roadShare(g: Ground, p: Path) {
  let road = 0, n = 0;
  for (let s = 0; s < p.length; s += 12, n++) if (g.sites.onRoadway(p.sample(s).at)) road++;
  return road / Math.max(1, n);
}

function places(g: Ground, p: XZ, r: number): Site[] {
  const seen = new Set<string>(), out: Site[] = [];
  const marks = g.sites.landmarks.filter((l) => dist(l.at, p) < r).sort((a, b) => Number(!!b.known) - Number(!!a.known));
  for (const s of [...marks, ...g.halls(p, 0, r, 20)]) {
    const k = shortName(s.name);
    if (!fine(s.name) || seen.has(k)) continue;
    seen.add(k); out.push(s);
  }
  return out;
}

function sightOn(path: Path, list: Site[], not = ''): Course['sight'] {
  let best: Course['sight'] = null, low = 45;
  for (const s of list) {
    const name = shortName(s.name);
    if (name === not) continue;
    const q = path.project(s.at);
    if (q.s < 40 || q.s > path.length - 30) continue;
    if (q.d < low) { low = q.d; best = { name, s: q.s }; }
  }
  return best;
}

const cache = new WeakMap<Path, Course[]>();

export function coursesFor(g: Ground, base: { path: Path; at: XZ }): Course[] {
  const had = cache.get(base.path);
  if (had) return had;
  const home = base.path.points[0].at, list = places(g, home, g.m(220));
  const first = kit.nearest(list, home)[0];
  const name0 = first && dist(first.at, home) < 80 ? shortName(first.name) : 'the quad';
  const out: Course[] = [{ id: 'home', name: name0, path: base.path, sight: sightOn(base.path, list, name0) }];
  const add = (name: string, path: Path, sight?: Course['sight']) => {
    if (out.some((c) => overlap(path, c.path) > 0.55 && overlap(c.path, path) > 0.55)) return false;
    let id = slug(name);
    if (out.some((c) => c.id === id)) id += out.length;
    out.push({ id, name, path, sight: sight ?? sightOn(path, list, name) });
    return true;
  };

  const reach = g.m(260);
  const roads = (g.sites.data.roads ?? []).filter((r) => r.points?.length > 1 && weigh(r) > 0 && r.points.some((q) => Math.abs(q[0] - home[0]) < reach && Math.abs(q[1] - home[1]) < reach));
  const net = new RoadGraph(roads, weigh, false);
  if (!net.empty && dist(net.nodes[net.nearest(home)].at, home) < 30) {
    const start = net.nearest(home), at = (i: number) => net.nodes[i].at, far = g.m(150);
    const tree = net.tree(start, far * 2.2);
    const ids = [...tree.len.keys()];
    const near = (q: XZ, r: number, ok: (i: number) => boolean = () => true) => {
      let best = -1, d = r;
      for (const i of ids) { const e = dist(at(i), q); if (e < d && ok(i)) { d = e; best = i; } }
      return best;
    };
    const loopVia = (goal: number): Path | null => {
      const one = tree.pathTo(goal), G = at(goal), d = dist(home, G), yaw = kit.yawTo(home, G);
      let best: Path | null = null, top = -Infinity;
      for (const [side, w] of [[1, 0.55], [-1, 0.55], [1, 0.9], [-1, 0.9]]) {
        const mid = near(ahead(ahead(home, yaw, d * 0.5), yaw + side * 1.57, d * w), d * 0.5, (i) => !one.includes(i));
        if (mid < 0) continue;
        const used = new Set(one);
        const two = net.tree(goal, far * 2.5, used, 20).pathTo(mid);
        if (two.length < 2) continue;
        for (const i of two) used.add(i);
        used.delete(start);
        const three = net.tree(mid, far * 2.5, used, 20).pathTo(start);
        if (three.length < 2) continue;
        const all = unstub([...one, ...two.slice(1), ...three.slice(1)]);
        if (all.length < 4 || all[0] !== all[all.length - 1]) continue;
        const path = net.toPath(all);
        if (path.length < g.m(200) || path.length > g.m(600)) continue;
        const twice = 1 - new Set(all).size / all.length, road = roadShare(g, path);
        if (twice > 0.25 || road > 0.15) continue;
        const score = -twice * 5 - road * 8 - Math.abs(path.length - g.m(360)) / g.m(360);
        if (score > top) { top = score; best = path; }
      }
      return best;
    };
    const ways: number[] = [];
    const targets = list.filter((s) => { const d = dist(s.at, home); return d > g.m(50) && d < far * 1.2 && shortName(s.name) !== name0; })
      .sort((a, b) => Math.abs(dist(a.at, home) - g.m(115)) - Math.abs(dist(b.at, home) - g.m(115)));
    for (const s of targets) {
      if (out.length >= 4) break;
      const yaw = kit.yawTo(home, s.at);
      if (ways.some((w) => Math.cos(w - yaw) > 0.6)) continue;
      const goal = near(s.at, 45, (i) => (tree.len.get(i) ?? 0) > g.m(60));
      const path = goal >= 0 ? loopVia(goal) : null;
      if (path && add(shortName(s.name), path, { name: shortName(s.name), s: path.project(at(goal)).s })) ways.push(yaw);
    }
    for (let k = 0; k < 8 && out.length < 4; k++) {
      const yaw = (k * Math.PI) / 4 + 0.3;
      if (ways.some((w) => Math.cos(w - yaw) > 0.6)) continue;
      const goal = near(ahead(home, yaw, g.m(100)), g.m(50), (i) => (tree.len.get(i) ?? 0) > g.m(60));
      const path = goal >= 0 ? loopVia(goal) : null;
      if (path && add(sightOn(path, list, name0)?.name ?? 'the back paths', path)) ways.push(yaw);
    }
  }
  if (out.length < 3) {
    const c = new Circuit(base.path), pts = c.path.points.map((q) => q.at);
    const mid: XZ = [pts.reduce((t, q) => t + q[0], 0) / pts.length, pts.reduce((t, q) => t + q[1], 0) / pts.length];
    for (const [k, label] of [[0.65, 'the inner lawn'], [0.45, 'the tight lap'], [1.25, 'the long way round']] as [number, string][]) {
      if (out.length >= 3 || !c.loop) break;
      const line = pts.map((q): XZ => [home[0] + (q[0] - home[0]) * k, home[1] + (q[1] - home[1]) * k]);
      const open = line.every((q, i) => !g.sites.blocked(q, 1.2) && !g.sites.onRoadway(q) && (!i || (g.sites.clearLine(line[i - 1], q) && !g.sites.fenced(line[i - 1], q))));
      if (open && dist(mid, home) > 5) add(label, toPath(line));
    }
  }
  cache.set(base.path, out);
  return out;
}

export class Track {
  c: Circuit;
  dir = 1;
  s: number;
  constructor(path: Path, from: XZ) { this.c = new Circuit(path); this.s = this.c.path.project(from).s; }
  get length() { return this.c.path.length; }
  at(d = 0) {
    const q = this.c.at(this.s + d * this.dir);
    return this.dir > 0 ? q : { at: q.at, dx: -q.dx, dz: -q.dz, width: q.width };
  }
  move(d: number) { this.s += d * this.dir; }
  flip() { this.dir = -this.dir; }
  locate(p: XZ) {
    const q = this.c.path.project(p), L = this.length;
    let d = ((q.s - this.s) * this.dir) % L;
    if (d > L / 2) d -= L; else if (d < -L / 2) d += L;
    return { ahead: d, off: q.d };
  }
  away(p: XZ) {
    const gap = () => Math.min(...[6, 12, 20, 30].map((k) => dist(this.at(k).at, p)));
    const a = gap(); this.flip();
    if (gap() <= a + 1) this.flip();
  }
}

export function ambushOn(t: Track, me: XZ, open: (a: XZ, b: XZ) => boolean, pace = 4.5, run = 6.5): { ahead: number; at: XZ } | null {
  let best: { ahead: number; at: XZ } | null = null, top = -Infinity;
  for (let d = 40; d <= Math.min(140, t.length * 0.6); d += 8) {
    const at = t.at(d).at, mine = dist(me, at);
    if (mine < 12 || mine > 80 || mine > d * 0.8) continue;
    const margin = d / pace - mine / run;
    if (margin < 2) continue;
    const score = -Math.abs(margin - 7) - mine / 40;
    if (score > top && open(me, at)) { top = score; best = { ahead: d, at }; }
  }
  return best;
}

const spots = new WeakMap<Course, number>();
export function ambushable(c: Course, open: (a: XZ, b: XZ) => boolean) {
  let v = spots.get(c);
  if (v === undefined) {
    const t = new Track(c.path, c.path.points[0].at);
    let n = 0, hit = 0;
    for (let s = 0; s < t.length; s += 30, n++) { t.s = s; if (ambushOn(t, t.at(-10).at, open)) hit++; }
    spots.set(c, (v = hit / Math.max(1, n)));
  }
  return v;
}
