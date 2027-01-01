import type { Road, XZ } from '../../../../../core/data.ts';
import { dist, Path } from '../../../graph.ts';
import type { Sites } from '../../../sites.ts';
import { groundAt, groundsNear, nameFor, type Ground } from './grounds.ts';

export type Rng = () => number;
export interface Goal { name: string; at: XZ }
export interface Course { path: Path; goal: Goal }

export const unit = (a: XZ, b: XZ): XZ => { const d = dist(a, b); return d > 1e-6 ? [(b[0] - a[0]) / d, (b[1] - a[1]) / d] : [0, -1]; };
export const ahead = (p: XZ, d: XZ, k: number): XZ => [p[0] + d[0] * k, p[1] + d[1] * k];
export const dot = (a: XZ, b: XZ) => a[0] * b[0] + a[1] * b[1];
export function toPath(pts: readonly XZ[]): Path {
  const out: XZ[] = [];
  for (const p of pts) if (!out.length || dist(out[out.length - 1], p) > 0.2) out.push([p[0], p[1]]);
  if (out.length === 1) out.push([out[0][0] + 0.3, out[0][1]]);
  return new Path(out.map((at) => ({ at, width: 2.5 })));
}
export function slice(p: Path, a: number, b: number): XZ[] {
  const out: XZ[] = [p.sample(a).at];
  for (let i = 0; i < p.points.length; i++) if (p.s[i] > a + 0.3 && p.s[i] < b - 0.3) out.push(p.points[i].at);
  out.push(p.sample(b).at);
  return out;
}

const isFoot = (r: Road) => r.kind === 'footway' || r.kind === 'path' || r.kind === 'cycleway';

function weigh(r: Road): number {
  const t = r.tags ?? {};
  if (!r.points || r.points.length < 2 || r.tunnel || r.bridge || (r.layer ?? 0) !== 0) return 0;
  if (t.tunnel || t.covered === 'yes' || t.indoor === 'yes' || t.foot === 'no' || t.foot === 'private' || /^(no|private)$/.test(t.access ?? '')) return 0;
  if (isFoot(r)) return t.footway === 'crossing' || t.footway === 'traffic_island' ? 1.5 : t.footway === 'access_aisle' ? 3 : (r.width || 2) < 1.5 ? 1.3 : 1;
  if (r.kind === 'residential') return 3.2;
  if (r.kind === 'service') return t.service === 'driveway' || t.service === 'drive-through' ? 0 : 3;
  if (r.kind === 'tertiary' || r.kind === 'secondary') return 3.4;
  return 0;
}

interface Edge { to: number; len: number; w: number; road?: Road }
interface Node { at: XZ; edges: Edge[] }

export class Net {
  nodes: Node[] = [];
  readonly sites: Sites; readonly grounds: Ground[];
  private feet = 0;

  constructor(sites: Sites, c: XZ, r = 240) {
    this.sites = sites; this.grounds = groundsNear(sites, c, r);
    const ids = new Map<string, number>();
    const node = (p: XZ, id?: string) => {
      const key = `${Math.round(p[0] * 2)},${Math.round(p[1] * 2)}`;
      let i = (id ? ids.get(id) : undefined) ?? ids.get(key);
      if (i !== undefined && dist(this.nodes[i].at, p) > 3) i = ids.get(key);
      if (i === undefined) i = this.nodes.push({ at: p, edges: [] }) - 1;
      ids.set(key, i); if (id) ids.set(id, i);
      return i;
    };
    const loose: number[] = [];
    for (const { road } of sites.geo.roadsNear(c[0], c[1], r, (q) => weigh(q) > 0)) {
      const w = weigh(road), pts = road.points, car = !isFoot(road);
      let prev = -1;
      for (let i = 0; i < pts.length - 1; i++) {
        const a = pts[i], b = pts[i + 1], len = dist(a, b);
        if (len < 0.05) continue;
        const n = Math.max(1, Math.ceil(len / 12));
        let from = prev >= 0 ? prev : node(a, i === 0 ? road.from : undefined);
        if (i === 0 && !road.from) loose.push(from);
        for (let k = 1; k <= n; k++) {
          const q: XZ = k === n ? b : [a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n];
          const to = node(q, k === n && i === pts.length - 2 ? road.to : undefined);
          if (to !== from && dist(q, c) < r + 15 && !this.walled(this.nodes[from].at, q)) {
            const l = dist(this.nodes[from].at, this.nodes[to].at), e = car ? road : undefined;
            this.nodes[from].edges.push({ to, len: l, w, road: e });
            this.nodes[to].edges.push({ to: from, len: l, w, road: e });
            if (!car) this.feet += l;
          }
          from = to;
        }
        prev = from;
        if (i === pts.length - 2 && !road.to) loose.push(from);
      }
    }
    for (const i of loose.slice(0, 200)) {
      const p = this.nodes[i].at;
      let best = -1, bd = 7;
      this.nodes.forEach((q, j) => { const d = dist(q.at, p); if (j !== i && d < bd && q.edges.length && !this.nodes[i].edges.some((e) => e.to === j)) { bd = d; best = j; } });
      if (best >= 0) { this.nodes[i].edges.push({ to: best, len: bd, w: 2 }); this.nodes[best].edges.push({ to: i, len: bd, w: 2 }); }
    }
  }
  get sparse() { return this.feet < 600; }

  private walled(a: XZ, b: XZ) {
    const n = Math.max(1, Math.ceil(dist(a, b) / 3));
    for (let i = 0; i <= n; i++) {
      const q: XZ = [a[0] + ((b[0] - a[0]) * i) / n, a[1] + ((b[1] - a[1]) * i) / n];
      if (this.sites.blocked(q)) return true;
    }
    return this.sites.fenced(a, b);
  }
  open(a: XZ, b: XZ) {
    const n = Math.max(1, Math.ceil(dist(a, b) / 2));
    for (let i = 1; i <= n; i++) if (this.sites.blocked([a[0] + ((b[0] - a[0]) * i) / n, a[1] + ((b[1] - a[1]) * i) / n], 0.6)) return false;
    return !this.sites.fenced(a, b);
  }

  tree(from: XZ, chaser: XZ, limit: number, used?: Path) {
    const N = this.nodes.length, C = new Float64Array(N).fill(Infinity), L = new Float64Array(N), P = new Int32Array(N).fill(-1);
    const heap: [number, number][] = [];
    const push = (c: number, i: number) => { let k = heap.push([c, i]) - 1; while (k > 0) { const p = (k - 1) >> 1; if (heap[p][0] <= c) break; heap[k] = heap[p]; k = p; } heap[k] = [c, i]; };
    const pop = () => {
      const top = heap[0], e = heap.pop()!;
      if (heap.length) { let k = 0; for (;;) { let c = k * 2 + 1; if (c >= heap.length) break; if (c + 1 < heap.length && heap[c + 1][0] < heap[c][0]) c++; if (heap[c][0] >= e[0]) break; heap[k] = heap[c]; k = c; } heap[k] = e; }
      return top;
    };
    const gap0 = dist(from, chaser);
    const near: [number, number][] = [];
    for (let i = 0; i < N; i++) if (this.nodes[i].edges.length) { const d = dist(this.nodes[i].at, from); if (d < 45) near.push([d, i]); }
    near.sort((a, b) => a[0] - b[0]);
    let seeds = 0;
    const back = unit(from, chaser);
    let onward = 0;
    for (const [d, i] of near.slice(0, 120)) {
      const q = this.nodes[i].at, fwd = gap0 < 40 && dot(unit(from, q), back) < -0.2;
      const usual = seeds < 10 && !(seeds >= 3 && d > near[0][0] + 14);
      if (!usual && !(fwd && onward < 4)) { if (onward >= 4 || gap0 >= 40) break; continue; }
      if (!this.open(from, q)) continue;
      if (fwd) onward++;
      seeds++;
      const toward = Math.max(0, gap0 - dist(q, chaser));
      C[i] = d * 2 + toward * 6; L[i] = d; push(C[i], i);
    }
    while (heap.length) {
      const [c, i] = pop();
      if (c > C[i]) continue;
      for (const e of this.nodes[i].edges) {
        const l = L[i] + e.len;
        if (l > limit) continue;
        const q = this.nodes[e.to].at, g = dist(q, chaser);
        let w = e.w;
        if (g < 22 && l < 60) w += (22 - g) * 0.8;
        if (l < 50 && g < gap0) w += 4;
        if (used && l > 10 && used.project(q).d < 5) w += 2;
        const nc = c + e.len * w;
        if (nc >= C[e.to]) continue;
        C[e.to] = nc; L[e.to] = l; P[e.to] = i; push(nc, e.to);
      }
    }
    const pts = (n: number): XZ[] => {
      const ids = [n];
      while (P[ids[ids.length - 1]] >= 0) ids.push(P[ids[ids.length - 1]]);
      ids.reverse();
      return this.straighten(this.kerbside(from, ids));
    };
    return { C, L, pts };
  }

  private straighten(pts: XZ[]): XZ[] {
    if (pts.length < 3) return pts;
    const out: XZ[] = [pts[0]];
    let i = 0;
    while (i < pts.length - 1) {
      let j = i + 1;
      for (let k = i + 2; k < pts.length && dist(pts[i], pts[k]) < 45; k++) {
        const a = pts[i], b = pts[k], l = dist(a, b) || 1;
        let ok = true;
        for (let m = i + 1; m < k && ok; m++) ok = Math.abs((b[0] - a[0]) * (pts[m][1] - a[1]) - (b[1] - a[1]) * (pts[m][0] - a[0])) / l < 3.5;
        if (!ok) break;
        if (this.open(a, b)) j = k;
      }
      out.push(pts[j]); i = j;
    }
    return out;
  }

  private kerbside(from: XZ, ids: number[]): XZ[] {
    const out: XZ[] = [from];
    let side = 0;
    ids.forEach((id, k) => {
      const n = this.nodes[id], next = ids[k + 1] ?? ids[k - 1];
      const e = next === undefined ? undefined : n.edges.find((q) => q.to === next);
      let p = n.at;
      if (e?.road) {
        const d = k < ids.length - 1 ? unit(n.at, this.nodes[next].at) : unit(this.nodes[next].at, n.at), r: XZ = [-d[1], d[0]];
        const ref = out[out.length - 1];
        if (!side) side = (ref[0] - p[0]) * r[0] + (ref[1] - p[1]) * r[1] >= 0 ? 1 : -1;
        const off = (e.road.width || 8) / 2 + 1.8, a = ahead(p, r, side * off), b = ahead(p, r, -side * off);
        if (!this.sites.blocked(a, 0.6) && this.open(ref, a)) p = a;
        else if (!this.sites.blocked(b, 0.6) && this.open(ref, b)) { p = b; side = -side; }
      } else side = 0;
      if (dist(out[out.length - 1], p) > 0.5) out.push(p);
    });
    return untangle(out);
  }
}

export function untangle(pts: XZ[]): XZ[] {
  const out: XZ[] = [];
  for (const p of pts) {
    while (out.length >= 2 && dot(unit(out[out.length - 2], out[out.length - 1]), unit(out[out.length - 1], p)) < -0.4) out.pop();
    out.push(p);
  }
  return out;
}

export interface PlanOpts { len: number; chaser: XZ; rng: Rng; toward?: Goal | null;   dir?: XZ; used?: Path;   home?: XZ; leash?: number }

export function plan(net: Net, from: XZ, o: PlanOpts): Course | null {
  const { len, chaser, rng } = o, sites = net.sites, home = o.home ?? from, leash = o.leash ?? len;
  const t = net.tree(from, chaser, len * 1.35, o.used);
  const away = o.dir ?? unit(chaser, from), gap0 = dist(from, chaser);
  const cands: { i: number; s: number }[] = [];
  let far = 0;
  for (let i = 0; i < net.nodes.length; i++) if (t.C[i] < Infinity) far = Math.max(far, t.L[i]);
  const least = Math.min(len * 0.7, far * 0.8);
  for (let i = 0; i < net.nodes.length; i++) {
    const l = t.L[i], c = t.C[i];
    if (c === Infinity || l < least || l < 12) continue;
    const q = net.nodes[i].at, d = dist(from, q), bend = d / l;
    if (bend < 0.4) continue;
    const g = groundAt(net.grounds, q);
    let s = -Math.abs(l - len) / len * 2.5 - (c / l - 1) * 0.9;
    s += dot(unit(from, q), away) * (o.dir ? 1.4 : 0.7) + Math.min(1, (dist(q, chaser) - gap0) / l) * 1.2;
    s -= Math.abs(bend - 0.78) * 2;
    s += (g?.pull ?? 0) - Math.max(0, dist(q, home) - leash) / 10;
    if (o.toward) { const d0 = dist(from, o.toward.at); s += Math.max(-1, (d0 - dist(q, o.toward.at)) / Math.max(60, Math.min(d0, len))) * 1.6; }
    cands.push({ i, s: s + rng() * 0.5 });
  }
  cands.sort((a, b) => b.s - a.s);
  let best: { path: Path; s: number } | null = null;
  const tried: XZ[] = [];
  for (const c of cands) {
    if (tried.length >= 12) break;
    const q = net.nodes[c.i].at;
    if (tried.some((p) => dist(p, q) < 20)) continue;
    tried.push(q);
    let path = toPath(t.pts(c.i));
    if (path.length > len * 1.15) path = toPath(slice(path, 0, len));
    if (path.length < 12) continue;
    let s = c.s, green = 0, road = 0, n = 0;
    if (passes(path, from, chaser)) s -= 8;
    for (let m = 6; m < path.length; m += 12, n++) {
      const p = path.sample(m).at;
      if (m < 50 && dist(p, chaser) < Math.min(gap0, 12)) s -= 3;
      green += groundAt(net.grounds, p)?.pull ?? 0;
      if (sites.onRoadway(p)) road++;
    }
    s += (green / Math.max(1, n)) * 0.8 - (road / Math.max(1, n)) * (net.sparse ? 0.5 : 1.5);
    if (!best || s > best.s) best = { path, s };
  }
  let path = best?.path ?? across(net, from, away, len);
  if (!path) return null;
  if (best && !o.used) path = withBend(net, path, from, o) ?? path;
  const end = path.sample(path.length).at;
  const name = o.toward && dist(end, o.toward.at) < 90 ? o.toward.name : nameFor(sites, end, net.grounds);
  return { path, goal: { name, at: end } };
}

export function passes(path: Path, from: XZ, chaser: XZ) {
  const gap = dist(from, chaser);
  if (gap > 40) return false;
  for (let m = 3; m < Math.min(45, path.length); m += 3) if (dist(path.sample(m).at, chaser) < Math.max(3, Math.min(gap, 14) - 1.5)) return true;
  return false;
}

const hasCut = (net: Net, p: Path) => {
  for (let s = 20; s < Math.min(p.length - 40, 110); s += 10) if (findCut(p, s, p.sample(s - 12).at, 7, 6.5, (a, b) => net.open(a, b))) return true;
  return false;
};

function withBend(net: Net, path: Path, from: XZ, o: PlanOpts): Path | null {
  if (path.length < 90 || hasCut(net, path)) return null;
  const end = path.sample(path.length).at, mid = path.sample(path.length * 0.4).at, d = unit(from, end), r: XZ = [-d[1], d[0]];
  const first = net.tree(from, o.chaser, o.len);
  const flip = o.rng() < 0.5 ? 1 : -1;
  for (const [side, off] of [[flip, 40], [-flip, 40], [flip, 60], [-flip, 60]]) {
    const want = ahead(mid, r, side * off);
    let w = -1, wd = 25;
    for (let i = 0; i < net.nodes.length; i++) {
      if (first.C[i] === Infinity || first.C[i] / first.L[i] > 1.8) continue;
      const e = dist(net.nodes[i].at, want);
      if (e < wd) { wd = e; w = i; }
    }
    if (w < 0) continue;
    const a = toPath(first.pts(w)), corner = a.sample(a.length).at;
    const second = net.tree(corner, a.sample(a.length - 15).at, o.len, a);
    let z = -1, zd = 30;
    for (let i = 0; i < net.nodes.length; i++) {
      if (second.C[i] === Infinity || second.C[i] / (second.L[i] || 1) > 2) continue;
      const e = dist(net.nodes[i].at, end);
      if (e < zd) { zd = e; z = i; }
    }
    if (z < 0) continue;
    let both = toPath(untangle([...a.points.map((q) => q.at), ...second.pts(z).slice(1)]));
    if (both.length > o.len * 1.2) both = toPath(slice(both, 0, o.len * 1.1));
    let road = 0;
    for (let m = 5; m < both.length; m += 10) if (net.sites.onRoadway(both.sample(m).at)) road += 10;
    if (road / both.length > (net.sparse ? 0.6 : 0.3)) continue;
    if (both.length >= o.len * 0.75 && !passes(both, from, o.chaser) && hasCut(net, both)) return both;
  }
  return null;
}

function across(net: Net, from: XZ, dir: XZ, len: number): Path | null {
  let best: XZ | null = null, bd = 15;
  const a0 = Math.atan2(dir[1], dir[0]);
  for (let i = 0; i < 16; i++) {
    const a = a0 + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * (Math.PI / 8), d: XZ = [Math.cos(a), Math.sin(a)];
    let m = 0;
    while (m < len && net.open(ahead(from, d, m), ahead(from, d, m + 4))) m += 4;
    const score = m * (1 - Math.ceil(i / 2) * 0.06);
    if (score > bd) { bd = score; best = ahead(from, d, m); }
  }
  return best && toPath([from, best]);
}

export interface Cut { at: XZ; s: number;   saved: number }

export function findCut(path: Path, s: number, me: XZ, mine: number, theirs: number, open: (a: XZ, b: XZ) => boolean): Cut | null {
  const here = path.sample(s).at, gap = dist(me, here);
  let best: Cut | null = null, top = 0;
  for (let k = 20; k <= 64; k += 4) {
    const q = s + k;
    if (q > path.length - 8) break;
    const at = path.sample(q).at, d = dist(me, at), saved = gap + k - d;
    if (saved < 10 || d > 60 || d < 10) continue;
    const spare = k / theirs - d / mine;
    if (spare < 0.8) continue;
    const score = Math.min(saved, 25) - Math.max(0, spare - 2) * 5 - k * 0.15 + dot(unit(me, here), unit(me, at)) * 8;
    if (best && score <= top) continue;
    if (!open(me, at)) continue;
    best = { at, s: q, saved }; top = score;
  }
  return best;
}
