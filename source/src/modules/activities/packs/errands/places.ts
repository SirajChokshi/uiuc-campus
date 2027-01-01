import type { Road, XZ } from '../../../../core/data.ts';
import { yawForward } from '../../../../core/geo.ts';
import { dist, Path, RoadGraph } from '../../graph.ts';
import { NO_LECTURE } from '../../landmarks.ts';
import { kit, type Activity } from '../../plan.ts';
import { isClassroom, namesOf, rngFrom, type Site, type Sites } from '../../sites.ts';
import { shuffle } from './rules.ts';

export const toPath = (pts: XZ[], width = 3) => new Path(pts.map((at) => ({ at, width })));
export const ahead = (p: XZ, yaw: number, d: number): XZ => { const [x, z] = yawForward(yaw); return [p[0] + x * d, p[1] + z * d]; };
export const footway = (r: Road) => (r.kind === 'footway' || r.kind === 'path' || r.kind === 'cycleway') && !r.tunnel && !r.bridge && r.tags?.indoor !== 'yes' && !/crossing|access_aisle|traffic_island/.test(r.tags?.footway ?? '');
export function paving(sites: Sites, p: XZ, r = 25): XZ | undefined {
  for (const h of sites.geo.roadsNear(p[0], p[1], r, footway)) { const q: XZ = [h.x, h.z]; if (!sites.blocked(q, 0.8) && !sites.onRoadway(q)) return q; }
  return undefined;
}
const CAMPUS = /^(academic|university|college|library|dorm|office)/;
const DULL = /annex|connector|pavilion|food service|services?\b|survey|radiation|nuclear|newman|#|\d$/i;

export class Ground {
  sites: Sites;
  big: boolean;
  private taken: XZ[];
  constructor(sites: Sites, big: boolean, existing: readonly Activity[]) {
    this.sites = sites; this.big = big;
    this.taken = existing.filter((a) => !a.themed && a.kind !== 'intro').map((a) => a.at);
  }

  m(d: number) { return this.big ? d : d * 0.6; }

  find(...names: RegExp[]): Site | undefined {
    for (const re of names) {
      const l = this.sites.landmarks.find((q) => re.test(q.name));
      if (l) return l;
      const b = this.sites.buildings.find((q) => namesOf(q).some((n) => re.test(n)));
      const s = b && this.sites.building(b);
      if (s) return s;
    }
    return undefined;
  }

  fallback(i: number): Site {
    const l = kit.nearest(this.sites.landmarks, this.sites.spawn);
    return l[i % Math.max(1, l.length)] ?? { id: `errand-spot-${i}`, name: 'campus', at: this.sites.spawn, center: this.sites.spawn, size: 5 };
  }

  roomy(p: XZ, r: number) {
    const s = this.sites, yard = [0, 1, 2, 3, 4, 5, 6, 7].map((i) => ahead(p, (i * Math.PI) / 4, r));
    let ok = 0;
    for (const q of yard) if (!s.blocked(q, 1) && !s.onRoadway(q) && s.clearLine(p, q) && !s.fenced(p, q)) ok++;
    return ok;
  }

  base(p: XZ, r = 5): XZ {
    const s = this.sites;
    let best: XZ | undefined, top = -Infinity;
    const tried = new Set<string>();
    for (let d = 6; d <= 90; d += 8) {
      for (let i = 0; i < 16; i++) {
        const raw = ahead(p, i * (Math.PI / 8) + d, d), way = paving(s, raw, 12), q = way ?? raw, key = q.map(Math.round).join();
        if (tried.has(key)) continue;
        tried.add(key);
        if (s.blocked(q, 1.5) || s.onRoadway(q) || s.inVista(q) || this.taken.some((t) => dist(t, q) < 30)) continue;
        const pre = (way ? 8 : 0) - dist(p, q) / 10;
        if (pre + 16 <= top) continue;
        const room = this.roomy(q, r), score = pre + room * 2 - (s.shops.some((o) => dist(o.at, q) < 10) ? 6 : 0);
        if (score > top) { top = score; best = q; }
      }
      if (best && top > 21) break;
    }
    const at = best ?? s.open(p);
    this.taken.push(at);
    return at;
  }

  len(a: XZ, b: XZ, rough = false, known?: number) {
    const d = dist(a, b);
    if (d < 220 && this.sites.clearLine(a, b) && !this.sites.fenced(a, b)) return d * 1.1;
    const w = known === undefined ? kit.along(this.sites, 'walk', a, b, rough) : Number.isFinite(known) ? known : d * 1.6;
    return Math.min(Math.max(d * 1.15, w), d * 1.7 + 60);
  }

  halls(p: XZ, min: number, max: number, limit = 16): Site[] {
    const s = this.sites;
    const fair = s.buildingsAround(p, min, max, CAMPUS, limit, (b) => isClassroom(b) || ((b.kind === 'library' || b.kind === 'dorm') && !!b.name && !DULL.test(b.name)));
    return fair.length >= 6 ? fair : [...fair, ...s.buildingsAround(p, min, max, CAMPUS, limit, (b) => !!b.name && !DULL.test(b.name) && !(this.big && NO_LECTURE.test(b.name))).filter((o) => !fair.some((f) => f.id === o.id))];
  }

  ring(from: XZ, n: number, min: number, max: number, gap: number, rng: () => number, rough: boolean): Site[] {
    const s = this.sites, far = rough ? () => Infinity : s.graph('walk').reachFrom(from, max * 3);
    const walk = (q: XZ) => (rough || !Number.isFinite(far(q)) ? dist(from, q) * 1.3 : far(q));
    const reach = (o: Site) => rough || walk(o.at) < dist(from, o.at) * 2 + 100;
    const pickFrom = (pool: Site[], out: Site[], g: number) => {
      const rest = shuffle(pool, rng);
      while (out.length < n) {
        const free = rest.filter((o) => !out.includes(o) && out.every((q) => dist(q.at, o.at) > g));
        if (!free.length) break;
        const cost = (o: Site) => walk(o.at) + (out.length ? 0.6 * Math.min(...out.map((q) => dist(q.at, o.at))) : 0);
        out.push(free.slice(0, 3).sort((a, b) => cost(a) - cost(b))[0]);
      }
      return out;
    };
    const out = pickFrom(this.halls(from, min, max, 18).filter(reach), [], gap);
    for (const k of [1.4, 2.5]) {
      if (out.length >= n) break;
      pickFrom(s.buildingsAround(from, min * 0.6, max * k, /./, 16).filter(reach), out, gap * 0.7);
      if (out.length < n) pickFrom([...s.landmarks, ...s.shops.slice(0, 40).map((q) => s.shopSite(q))].filter((o) => dist(o.at, from) > min * 0.5 && dist(o.at, from) < max * k && reach(o)), out, gap * 0.7);
    }
    return out;
  }

  sight(p: XZ, min: number, max: number, rng: () => number, rough: boolean, avoid: XZ[] = []): Site | null {
    const s = this.sites, reach = s.graph('walk').reachFrom(p, max * 4);
    for (const k of [1, 1.6, 3]) {
      const ok = (o: Site) => { const d = dist(o.at, p); return d > min / k && d < max * k && avoid.every((a) => dist(a, o.at) > 50) && (rough || reach(o.at) < d * 1.8 + 60); };
      const famed = s.landmarks.filter((o) => o.known || !this.big).filter(ok);
      const pool = famed.length ? famed : s.landmarks.filter(ok);
      if (pool.length) return pool[Math.floor(rng() * pool.length)];
      const halls = this.halls(p, min / k, max * k, 10).filter(ok);
      if (halls.length && k === 1) return halls[Math.floor(rng() * halls.length)];
    }
    return s.destination(p, min, max, /./, rng, avoid);
  }

  lawn(p: XZ, min: number, max: number, rng: () => number): XZ | null {
    let best: XZ | null = null, top = -Infinity;
    const turn = rng() * 6.28;
    for (const f of [0.2, 0.5, 0.8, 0]) {
      for (let i = 0; i < 20; i++) {
        const q = ahead(p, turn + (i / 20) * Math.PI * 2, min + (max - min) * f);
        if (this.sites.blocked(q, 4) || this.sites.onRoadway(q)) continue;
        const room = this.roomy(q, 11), score = room * 3 - (this.len(p, q, true) - dist(p, q)) / 15;
        if (room >= 6 && score > top) { top = score; best = q; }
      }
      if (top >= 21) break;
    }
    return best;
  }

  circuit(p: XZ, len: number, seed: string): Path | null {
    const g = this.footways(p, len * 0.6), rng = rngFrom(seed);
    if (g.empty) return null;
    const start = g.nearest(p), home = g.nodes[start].at, R = len / 6.3;
    if (dist(home, p) > 100) return null;
    const out = g.tree(start, len);
    const at = (i: number) => g.nodes[i].at;
    const close = (q: XZ, from: Map<number, number>) => { let best = -1, d = R; for (const i of from.keys()) { const e = dist(at(i), q); if (e < d) { d = e; best = i; } } return best; };
    let best: number[] | null = null, top = -Infinity;
    const turn = rng() * 6.28;
    for (let k = 0; k < 8; k++) {
      const yaw = turn + (k * Math.PI) / 4, mid = ahead(home, yaw, R);
      const a = close(ahead(mid, yaw - 1.9, R), out.len), b = close(ahead(mid, yaw + 1.9, R), out.len);
      if (a < 0 || b < 0 || a === b) continue;
      const one = out.pathTo(a), two = g.tree(a, len, new Set(one), 25).pathTo(b);
      if (two.length < 2) continue;
      const three = g.tree(b, len, new Set([...one, ...two]), 25).pathTo(start);
      if (three.length < 2) continue;
      const ids = unstub([...one, ...two.slice(1), ...three.slice(1)]), path = g.toPath(ids);
      if (path.length < len * 0.5) continue;
      let road = 0, n = 0, area = 0;
      for (let s = 0; s < path.length; s += 12, n++) { const q = path.sample(s).at, o = path.sample(s + 12).at; area += q[0] * o[1] - o[0] * q[1]; if (this.sites.onRoadway(q)) road++; }
      let walled = 0;
      for (let i = 1; i <= 4; i++) if (!this.sites.clearLine(path.sample((path.length * i) / 9).at, path.sample((path.length * (i + 4)) / 9).at)) walled++;
      const round = (4 * Math.PI * Math.abs(area / 2)) / path.length ** 2;
      const score = round * 4 - Math.abs(path.length - len) / len * 2 - (road / n) * 8 - walled * 0.6;
      if (score > top) { top = score; best = ids; }
    }
    if (best) return g.toPath(best);
    const c = g.course(p, 2, len / 2.5, rng);
    return c && c.length > len * 0.5 ? c : null;
  }

  private footways(p: XZ, reach: number) {
    const near = (r: Road) => {
      if (r.tunnel || r.bridge || r.tags?.indoor === 'yes' || /private|^no$/.test(r.tags?.access ?? '')) return 0;
      const w = r.tags?.footway;
      if (w === 'access_aisle') return 0;
      if (r.kind === 'footway' || r.kind === 'path' || r.kind === 'cycleway') return w === 'crossing' ? 6 : w === 'sidewalk' ? 1.8 : r.width >= 2.5 ? 1 : 1.6;
      return 0;
    };
    const local = (this.sites.data.roads ?? []).filter((r) => r.points?.length > 1 && near(r) > 0 && r.points.some((q) => Math.abs(q[0] - p[0]) < reach && Math.abs(q[1] - p[1]) < reach));
    return new RoadGraph(local, near, false);
  }

}

export function unstub(ids: number[]) {
  const out: number[] = [];
  for (const i of ids) { if (out.length > 1 && out[out.length - 2] === i) out.pop(); else out.push(i); }
  return out;
}

export class Circuit {
  path: Path;
  loop: boolean;
  constructor(c: Path) {
    this.loop = dist(c.points[0].at, c.points[c.points.length - 1].at) < 5;
    const pts = c.points.map((q) => q.at);
    if (this.loop) pts[pts.length - 1] = pts[0];
    const raw = toPath(this.loop ? pts : [...pts, ...pts.slice(0, -1).reverse()]);
    const n = Math.max(8, Math.round(raw.length / 2.5));
    let line: XZ[] = Array.from({ length: n }, (_, i) => raw.sample((i / n) * raw.length).at);
    for (let k = 0; k < 2; k++) line = line.map((q, i) => { const a = line[(i + n - 1) % n], b = line[(i + 1) % n]; return [(a[0] + 2 * q[0] + b[0]) / 4, (a[1] + 2 * q[1] + b[1]) / 4] as XZ; });
    this.path = toPath([...line, line[0]]);
  }
  wrap(s: number) { const L = this.path.length; return ((s % L) + L) % L; }
  at(s: number) { return this.path.sample(this.wrap(s)); }
}
