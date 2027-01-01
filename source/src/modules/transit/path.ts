import type { Bounds, Road, XZ } from '../../core/data.ts';
import { isDrivable, type Geo, type RoadHit } from '../../core/geo.ts';
import type { Centerline } from './snap.ts';
import { passesNear } from './drive-net/passes.ts';
import { bends, segOf, unfold } from './drive-net/quick.ts';

export const BUS_HALF_WIDTH = 1.3;
const SAMPLE = 3;
const LAT_ACCEL = 2.0;
export const ACCEL = 1.3;
export const DECEL = 1.8;

export interface Pose { x: number; z: number; dx: number; dz: number }
export const pose = (): Pose => ({ x: 0, z: 0, dx: 0, dz: -1 });

export interface Junction { s: number; node: string; road: Road;   back: number; kind?: 'signal' | 'stop' }

export class Line {
  xs: Float64Array;
  zs: Float64Array;
  ss: Float64Array;
  length: number;

  constructor(pts: XZ[]) {
    const n = pts.length, xs = (this.xs = new Float64Array(n)), zs = (this.zs = new Float64Array(n)), ss = (this.ss = new Float64Array(n));
    let px = 0, pz = 0, s = 0;
    for (let i = 0; i < n; i++) {
      const p = pts[i], x = p[0], z = p[1];
      xs[i] = x; zs[i] = z;
      if (i) ss[i] = s = s + Math.hypot(x - px, z - pz);
      px = x; pz = z;
    }
    this.length = s;
  }

  seg(s: number) { return segOf(this.ss, s); }

  at(s: number, out: Pose): Pose {
    const i = this.seg(s), len = this.ss[i + 1] - this.ss[i] || 1e-6;
    out.dx = (this.xs[i + 1] - this.xs[i]) / len; out.dz = (this.zs[i + 1] - this.zs[i]) / len;
    const t = s - this.ss[i];
    out.x = this.xs[i] + out.dx * t; out.z = this.zs[i] + out.dz * t;
    return out;
  }

  passes(x: number, z: number, slack = 25): { s: number; d: number; side: number }[] {
    return passesNear(this, x, z, slack);
  }
}

export const dist = (a: XZ, b: XZ) => Math.hypot(a[0] - b[0], a[1] - b[1]);

export function clean(pts: XZ[] | undefined): XZ[] {
  const out: XZ[] = [];
  for (const p of pts ?? []) {
    if (!p || !Number.isFinite(p[0]) || !Number.isFinite(p[1])) continue;
    if (!out.length || dist(out[out.length - 1], p) > 0.5) out.push([p[0], p[1]]);
  }
  for (let i = 1; i < out.length - 1; i++) {
    const a = out[i - 1], b = out[i], c = out[i + 1], la = dist(a, b), lc = dist(b, c);
    if (Math.min(la, lc) < 25 && ((b[0] - a[0]) * (c[0] - b[0]) + (b[1] - a[1]) * (c[1] - b[1])) / (la * lc) < -0.95) {
      out.splice(i, dist(a, c) <= 0.5 ? 2 : 1);
      i = Math.max(0, i - 2);
    }
  }
  return out;
}

export const inside = (b: Bounds, x: number, z: number, m = 0) => x >= b.minX + m && x <= b.maxX - m && z >= b.minZ + m && z <= b.maxZ - m;

export function clip(pts: XZ[], b: Bounds, stops: XZ[]): XZ[] {
  if (pts.every((p) => inside(b, p[0], p[1]))) return pts;
  const runs: XZ[][] = [];
  let cur: XZ[] | null = null;
  for (let i = 0; i < pts.length - 1; i++) {
    const [ax, az] = pts[i], dx = pts[i + 1][0] - ax, dz = pts[i + 1][1] - az;
    let t0 = 0, t1 = 1;
    for (const [p, q] of [[-dx, ax - b.minX], [dx, b.maxX - ax], [-dz, az - b.minZ], [dz, b.maxZ - az]]) {
      if (p === 0) { if (q < 0) t1 = -1; }
      else if (p < 0) t0 = Math.max(t0, q / p);
      else t1 = Math.min(t1, q / p);
    }
    if (t0 >= t1) { cur = null; continue; }
    if (!cur || t0 > 0) runs.push((cur = [[ax + dx * t0, az + dz * t0]]));
    cur.push([ax + dx * t1, az + dz * t1]);
    if (t1 < 1) cur = null;
  }
  let best: XZ[] = [], score = -1;
  for (const r of runs.map(clean)) {
    if (r.length < 2) continue;
    const l = new Line(r), n = stops.filter((s) => (l.passes(s[0], s[1])[0]?.d ?? Infinity) < 60).length + l.length * 1e-6;
    if (n > score) { score = n; best = r; }
  }
  return best;
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

export function laneOffset(r: Road, dir = 1): number {
  const width = r.width > 1 ? Math.min(r.width, 40) : 8, half = width / 2;
  const total = Math.max(1, Math.round(Number(r.lanes) || Number(r.tags?.lanes) || 2));
  const room = r.oneway ? width : half, fit = (k: number) => clamp(Math.round(k), 1, Math.max(1, Math.min(5, Math.floor((room + 0.4) / 2.6))));
  const shared = Math.max(0, Number(r.tags?.['lanes:both_ways']) || 0), even = Math.max(1, Math.floor((total - shared) / 2));
  const per = (k: string) => fit(Number(r.tags?.[k]) > 0 ? Number(r.tags![k]) : even);
  const fwd = r.oneway ? fit(total) : per('lanes:forward'), back = per('lanes:backward');
  const n = r.oneway || dir > 0 ? fwd : back, m = r.oneway ? fwd : Math.max(fwd, back);
  const middle = shared > 0 && !r.oneway && room >= (m + 0.5) * 2.6 - 0.2 ? 0.5 : 0;
  const lw = Math.max(2.6, Math.min(clamp((room - (r.bikeLane ? 1.5 : 0)) / (m + middle), 2.7, 3.5), room / (m + middle) + 0.3));
  return r.oneway ? ((n - 1) / 2) * lw : Math.max(0.6, Math.min((n - 0.5 + middle) * lw, half - 1.0));
}

export function curbParking(r: Road, dir = 1): boolean {
  const t = r.tags ?? {}, side = dir > 0 ? 'right' : 'left';
  if (!/^(residential|tertiary|secondary|primary)$/.test(r.kind) || r.bridge || r.tunnel || r.layer || t.junction || /dirt|gravel|unpaved|grass/.test(r.surface ?? '')) return false;
  const v = t[`parking:${side}`] ?? t['parking:both'] ?? t[`parking:lane:${side}`] ?? t['parking:lane:both'];
  if (v === undefined ? r.kind === 'primary' || (!r.oneway && r.lanes % 2 !== 0) || r.bikeLane || /lane|track/.test(`${t.cycleway ?? ''}${t['cycleway:both'] ?? ''}${t['cycleway:right'] ?? ''}${t['cycleway:left'] ?? ''}`) : /^(no|separate|fire_lane)|diagonal|perpendicular/.test(v)) return false;
  const lane = laneOffset(r, dir), edge = lane + (r.bikeLane && (!r.oneway || dir > 0) ? Math.min(2.8, r.width / 2 - 0.6 - lane + 0.55) : v === undefined ? 1.5 : 1.25);
  return r.width / 2 - 0.12 - (v === undefined ? 1.9 : 1.82) >= edge;
}

export const busOnly = (r: Road) => r.kind === 'busway' || /yes|designated/.test(r.tags?.bus ?? r.tags?.psv ?? '');
const hiddenRoad = (r: Road) => {
  const t = r.tags, tunnel = !!r.tunnel || (t?.tunnel !== undefined && t.tunnel !== 'no');
  return (tunnel && t?.tunnel !== 'building_passage' && t?.covered !== 'yes') || t?.indoor === 'yes' || t?.location === 'underground';
};
export const busRoad = (r: Road) => isDrivable(r) && !hiddenRoad(r) && (r.kind !== 'service' || r.tags?.access !== 'no' || busOnly(r));

interface Match { x: number; z: number; off: number; hit?: RoadHit; dir: number }

export class RoadMatcher {
  private cache = new Map<string, Match>();
  private geo: Geo;
  private paved?: (x: number, z: number) => boolean;
  constructor(geo: Geo, paved?: (x: number, z: number) => boolean) { this.geo = geo; this.paved = paved; }
  road(x: number, z: number) { return this.paved ? this.paved(x, z) : this.margin(x, z) > -0.3; }
  private ends = new Map<number, { x: number; z: number; hits: RoadHit[] }>();
  near(x: number, z: number) {
    const k = x * 8192 + z, had = this.ends.get(k);
    if (had && had.x === x && had.z === z) return had.hits;
    const hits = this.geo.roadsNear(x, z, 4, isDrivable);
    this.ends.set(k, { x, z, hits });
    return hits;
  }
  margin(x: number, z: number) {
    let m = -9;
    for (const h of this.geo.roadsNear(x, z, 14, isDrivable)) m = Math.max(m, h.road.width / 2 - h.dist);
    return m;
  }
  along(x: number, z: number, road: Road) { return this.geo.nearestRoad(x, z, road.width + 6, (r) => r === road); }
  match(x: number, z: number, dx: number, dz: number): Match {
    const key = `${Math.round(x)},${Math.round(z)},${Math.round(Math.atan2(dz, dx) * 8)}`;
    let m = this.cache.get(key);
    if (m) return m;
    let best: RoadHit | undefined, score = Infinity;
    for (const h of this.geo.roadsNear(x, z, 14, busRoad)) {
      const dot = h.dx * dx + h.dz * dz;
      if (Math.abs(dot) < 0.8) continue;
      const sc = h.dist + (h.road.oneway && dot < 0 ? 8 : 0) + (h.road.kind === 'service' ? 3 : 0) + (1 - Math.abs(dot)) * 20;
      if (sc < score) { score = sc; best = h; }
    }
    const dir = best && best.dx * dx + best.dz * dz < 0 ? -1 : 1;
    m = best ? { x: best.x, z: best.z, off: laneOffset(best.road, dir), hit: best, dir } : { x, z, off: 0, dir: 1 };
    this.cache.set(key, m);
    return m;
  }
}

export class Path extends Line {
  vmax: Float32Array;
  junctions: Junction[];
  loop: boolean;
  decks: [number, number][] = [];
  spans: { s: number; road: Road | null; dir: number }[] = [];

  under(s: number) {
    s = this.wrap(s);
    let lo = 0, hi = this.spans.length - 1;
    while (lo < hi) { const m = (lo + hi + 1) >> 1; if (this.spans[m].s <= s) lo = m; else hi = m - 1; }
    const sp = this.spans[lo];
    return sp?.road ? { road: sp.road, dir: sp.dir } : null;
  }

  onDeck(s: number) { s = this.wrap(s); return this.decks.some(([a, b]) => s >= a && s <= b); }

  constructor(pts: XZ[], vmax: number[], junctions: Junction[], loop: boolean) {
    super(pts);
    this.vmax = Float32Array.from(vmax);
    this.junctions = junctions;
    this.loop = loop;
  }

  wrap(s: number) { return this.loop ? ((s % this.length) + this.length) % this.length : s; }

  override at(s: number, out: Pose) { return super.at(this.wrap(s), out); }

  limit(s: number) {
    s = this.wrap(s);
    const i = this.seg(s), f = clamp((s - this.ss[i]) / (this.ss[i + 1] - this.ss[i] || 1), 0, 1);
    return this.vmax[i] + (this.vmax[i + 1] - this.vmax[i]) * f;
  }

  glide(s: number, out: Pose): Pose {
    s = this.wrap(s);
    const n = this.xs.length - 1;
    let i = this.seg(s), f = (s - this.ss[i]) / (this.ss[i + 1] - this.ss[i] || 1);
    if (!this.loop && (f < 0 || f > 1 || (i === 0 && f < 0.5) || (i === n - 1 && f > 0.5))) return super.at(s, out);
    if (f > 0.5) { i++; f -= 1; }
    const k = this.loop ? i % n : i, a = k > 0 ? k - 1 : n - 1, b = k + 1, u = f + 0.5;
    const wa = 0.5 * (1 - u) * (1 - u), wc = 0.5 * u * u, wb = 1 - wa - wc;
    out.x = wa * this.xs[a] + wb * this.xs[k] + wc * this.xs[b];
    out.z = wa * this.zs[a] + wb * this.zs[k] + wc * this.zs[b];
    const dx = (1 - u) * (this.xs[k] - this.xs[a]) + u * (this.xs[b] - this.xs[k]), dz = (1 - u) * (this.zs[k] - this.zs[a]) + u * (this.zs[b] - this.zs[k]), l = Math.hypot(dx, dz);
    if (l < 1e-6) return super.at(s, out);
    out.dx = dx / l; out.dz = dz / l;
    return out;
  }

  turn(s0: number, s1: number) {
    const a = this.glide(s0, tmpA), b = this.glide(s1, tmpB);
    return Math.atan2(a.dx * b.dz - a.dz * b.dx, a.dx * b.dx + a.dz * b.dz);
  }

  body(s: number, half: number, out: Pose, fl = 0, rl = 0, rear = half): Pose {
    const f = this.glide(s + half, tmpA), r = this.glide(s - rear, tmpB);
    f.x -= f.dz * fl; f.z += f.dx * fl; r.x -= r.dz * rl; r.z += r.dx * rl;
    const dx = f.x - r.x, dz = f.z - r.z, l = Math.hypot(dx, dz);
    if (l < 0.5) return this.at(s, out);
    const m = rear / (half + rear);
    out.x = r.x + dx * m; out.z = r.z + dz * m; out.dx = dx / l; out.dz = dz / l;
    return out;
  }
}
const tmpA = pose(), tmpB = pose();

const speedOn = (r: Road) => Math.min(Math.max((r.speedLimit || 11) * 0.95, 6), 15);

export function buildPath(shape: XZ[], roads: RoadMatcher, loop: boolean, fitted?: Centerline | null): Path {
  const src = fitted?.line ?? new Line(shape), n = Math.max(2, Math.ceil(src.length / SAMPLE)), step = src.length / n, p = pose();
  const sx: number[] = [], sz: number[] = [], shift: number[] = [], lim: number[] = [], ms: Match[] = [], tx: number[] = [], tz: number[] = [];
  const decks: [number, number][] = [];
  let span = 0;
  for (let i = 0; i <= n; i++) {
    const at = Math.min(i * step, src.length - 1e-3);
    src.at(at, p);
    sx.push(p.x); sz.push(p.z); tx.push(p.dx); tz.push(p.dz);
    if (fitted) {
      while (span < fitted.spans.length - 1 && fitted.spans[span + 1].s <= at) span++;
      const { road, dir } = fitted.spans[span];
      shift.push(!road ? NaN : road.oneway && dir < 0 ? Math.max(0, (road.width || 7) / 2 - BUS_HALF_WIDTH - 0.3) : laneOffset(road, dir));
      lim.push(road ? speedOn(road) : 8);
      continue;
    }
    const m = roads.match(p.x, p.z, p.dx, p.dz);
    const ok = !!m.hit && Math.abs((m.x - p.x) * p.dx + (m.z - p.z) * p.dz) < 1.5;
    ms.push(ok ? m : { x: p.x, z: p.z, off: 0, dir: 1 });
    shift.push(ok ? (m.x - p.x) * -p.dz + (m.z - p.z) * p.dx + m.off : NaN);
    lim.push(ok ? speedOn(m.hit!.road) : 10);
    if (ok && m.hit!.road.bridge) decks.push([i / n, (i + 1) / n]);
  }
  for (let i = 0; i <= n; i++) {
    if (!Number.isNaN(shift[i])) continue;
    let j = i; while (j <= n && Number.isNaN(shift[j])) j++;
    const a = i > 0 ? shift[i - 1] : shift[j], b = j <= n ? shift[j] : a;
    const near = a !== undefined && !Number.isNaN(a);
    for (let k = i; k < j; k++) {
      if (!near) { shift[k] = 0; continue; }
      const v = a + ((b - a) * (k - i + 1)) / (j - i + 1);
      shift[k] = j - i <= 16 ? v : v * Math.max(0, 1 - Math.min(i > 0 ? k - i + 1 : 99, j <= n ? j - k : 99) / 8);
    }
    i = j;
  }
  const idx = (i: number) => (loop ? ((i % n) + n) % n : Math.min(Math.max(i, 0), n));
  const smooth = (v: number[], r: number) => v.map((_, i) => { let t = 0; for (let k = -r; k <= r; k++) t += v[idx(i + k)]; return t / (2 * r + 1); });
  const so = smooth(smooth(shift, 3), 3);

  const kept = mitre(sx, sz, tx, tz, so);
  if (loop) kept[kept.length - 1] = kept[0];
  const even = new Line(unfold(kept)), N0 = Math.max(2, Math.round(even.length / 2.5)), st = even.length / N0;
  let xs: number[] = [], zs: number[] = [];
  for (let i = 0; i <= N0; i++) { even.at(Math.min(i * st, even.length), p); xs.push(p.x); zs.push(p.z); }
  const ix = (i: number) => (loop ? ((i % N0) + N0) % N0 : Math.min(Math.max(i, 0), N0));
  const first = loop ? 0 : 1;
  [xs, zs] = roundCorners(xs, zs, N0, st, loop, fitted ? roads : null);
  let ax = Float64Array.from(xs), az = Float64Array.from(zs), bx = ax.slice(), bz = az.slice();
  for (let pass = 0; pass < 4; pass++) {
    for (let i = first; i < N0; i++) {
      const a = ix(i - 1), b = ix(i + 1);
      bx[i] = (ax[a] + 2 * ax[i] + ax[b]) / 4; bz[i] = (az[a] + 2 * az[i] + az[b]) / 4;
    }
    if (loop) { bx[N0] = bx[0]; bz[N0] = bz[0]; }
    [ax, bx] = [bx, ax]; [az, bz] = [bz, az];
  }
  const fin = new Line(Array.from(ax, (x, i): XZ => [x, az[i]])), N1 = Math.max(2, Math.round(fin.length / 2.5));
  const pts: XZ[] = [];
  for (let i = 0; i <= N1; i++) { fin.at(Math.min((i / N1) * fin.length, fin.length), p); pts.push([p.x, p.z]); }
  const keep = pts.map((_, i) => Math.round((i / N1) * n));
  const line = new Line(pts), N = pts.length, gap = line.length / N1;
  const v = keep.map((i) => lim[i]);
  const dirAt = (i: number) => { const j = loop ? ((i % (N - 1)) + N - 1) % (N - 1) : Math.min(Math.max(i, 0), N - 2); return Math.atan2(pts[j + 1][1] - pts[j][1], pts[j + 1][0] - pts[j][0]); };
  const curve = v.map((_, i) => {
    let turn = dirAt(i + 2) - dirAt(i - 3);
    turn = Math.abs(Math.atan2(Math.sin(turn), Math.cos(turn)));
    return turn > 0.06 ? Math.max(3, Math.sqrt((LAT_ACCEL * 5 * gap) / turn)) : 99;
  });
  for (let i = 0; i < N; i++) for (let k = -3; k <= 1; k++) v[i] = Math.min(v[i], curve[loop ? (((i + k) % N1) + N1) % N1 : clamp(i + k, 0, N1)]);
  for (let pass = 0; pass < (loop ? 2 : 1); pass++) {
    if (loop) v[N - 1] = Math.min(v[N - 1], v[0]);
    for (let i = N - 2; i >= 0; i--) v[i] = Math.min(v[i], Math.sqrt(v[i + 1] ** 2 + 2 * (DECEL * 0.85) * (line.ss[i + 1] - line.ss[i])));
    for (let i = 1; i < N; i++) v[i] = Math.min(v[i], Math.sqrt(v[i - 1] ** 2 + 2 * ACCEL * (line.ss[i] - line.ss[i - 1])));
    if (loop) v[0] = Math.min(v[0], v[N - 1]);
  }

  const locateOn = (est: number, x: number, z: number) => {
    let best = Infinity, out = est;
    const i0 = Math.max(0, line.seg(est - 60)), i1 = Math.min(N - 2, line.seg(est + 60));
    for (let i = i0; i <= i1; i++) {
      const l = line.ss[i + 1] - line.ss[i] || 1e-6, dx = (line.xs[i + 1] - line.xs[i]) / l, dz = (line.zs[i + 1] - line.zs[i]) / l;
      const t = clamp((x - line.xs[i]) * dx + (z - line.zs[i]) * dz, 0, l), d = Math.hypot(x - line.xs[i] - dx * t, z - line.zs[i] - dz * t);
      if (d < best) { best = d; out = line.ss[i] + t; }
    }
    return out;
  };
  const junctions: Junction[] = [], k = line.length / src.length;
  const addJunction = (est: number, node: string, road: Road, nx: number, nz: number, dx: number, dz: number) => {
    let cross = 0, arms = 0;
    for (const h of roads.near(nx, nz)) { arms++; if (Math.abs(h.dx * dx + h.dz * dz) < 0.8) cross = Math.max(cross, h.road.width / 2); }
    if (arms < 3 && !cross) return;
    junctions.push({ s: locateOn(est, nx, nz), node, road, back: Math.min(16, (cross || 5) + 3.5) });
  };
  if (fitted) {
    for (const j of fitted.nodes) addJunction(j.s * k, j.node, j.road, j.x, j.z, j.dx, j.dz);
    fitted.spans.forEach((sp, i) => { if (sp.road?.bridge) decks.push([sp.s / src.length, (fitted.spans[i + 1]?.s ?? src.length) / src.length]); });
  } else {
    for (let i = 1; i <= n; i++) {
      const a = ms[i - 1], b = ms[i];
      if (!a.hit || !b.hit || a.hit.road === b.hit.road) continue;
      const r = a.hit.road, node = a.dir > 0 ? r.to : r.from;
      if (!node) continue;
      const [nx, nz] = a.dir > 0 ? r.points[r.points.length - 1] : r.points[0];
      addJunction((i / n) * line.length, node, r, nx, nz, a.hit.dx, a.hit.dz);
    }
  }
  junctions.sort((a, b) => a.s - b.s);
  const path = new Path(pts, v, junctions, loop);
  if (fitted) path.spans = fitted.spans.map((sp) => ({ ...sp, s: sp.s * k }));
  path.decks = decks.map(([a, b]) => [a * line.length - 15, b * line.length + 15]);
  return path;
}

function mitre(sx: number[], sz: number[], tx: number[], tz: number[], off: number[]): XZ[] {
  const n = sx.length - 1, P = (i: number): XZ => [sx[i] - tz[i] * off[i], sz[i] + tx[i] * off[i]];
  const out: XZ[] = [P(0)];
  for (let i = 1; i < n; i++) {
    const q = P(i), turn = tx[i - 1] * tz[i] - tz[i - 1] * tx[i], dot = tx[i - 1] * tx[i] + tz[i - 1] * tz[i];
    if (turn > 0.35 && dot > -0.6 && out.length > 1) {
      const j = Math.min(n - 1, i + 1), r = P(j), o = out[out.length - 1];
      const ux = tx[i - 1], uz = tz[i - 1], vx = tx[j], vz = tz[j], den = ux * vz - uz * vx;
      const t = ((r[0] - o[0]) * vz - (r[1] - o[1]) * vx) / den;
      const m: XZ = [o[0] + ux * t, o[1] + uz * t];
      if (den > 0.3 && t > -25 && t < 25) {
        while (out.length > 1 && (out[out.length - 1][0] - m[0]) * ux + (out[out.length - 1][1] - m[1]) * uz > -0.5) out.pop();
        out.push(m);
        while (i < n - 1) { const w = P(i + 1); if ((w[0] - m[0]) * vx + (w[1] - m[1]) * vz > 0.5) break; i++; }
        continue;
      }
    }
    const l = out[out.length - 1];
    if ((q[0] - l[0]) * tx[i] + (q[1] - l[1]) * tz[i] > 0.8) out.push(q);
  }
  const e = P(n);
  if (out.length > 1 && dist(out[out.length - 1], e) < 1) out.pop();
  out.push(e);
  return out;
}

function roundCorners(xs: number[], zs: number[], n: number, st: number, loop: boolean, roads: RoadMatcher | null): [number[], number[]] {
  const ix = (i: number) => (loop ? ((i % n) + n) % n : clamp(i, 0, n));
  const head = (i: number, j: number) => Math.atan2(zs[ix(j)] - zs[ix(i)], xs[ix(j)] - xs[ix(i)]);
  const diff = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
  const bend = bends(xs, zs, n, loop, 0.5);
  const corners: number[] = [];
  for (let i = loop ? 0 : 3; i < (loop ? n : n - 2); i++) {
    const b = Math.abs(bend[i]);
    if (b < 0.5) continue;
    let peak = true;
    for (let k = 1; k <= 4; k++) if (Math.abs(bend[ix(i - k)]) >= b || Math.abs(bend[ix(i + k)]) > b) { peak = false; break; }
    if (peak) corners.push(i);
  }
  const ox = xs.slice(), oz = zs.slice();
  corners.forEach((c, ci) => {
    const prev = ci > 0 ? corners[ci - 1] : loop ? corners[corners.length - 1] - n : -1e3, next = ci < corners.length - 1 ? corners[ci + 1] : loop ? corners[0] + n : 1e9;
    let room = Math.floor(Math.min(c - prev, next - c) / 2);
    if (!loop) room = Math.min(room, c - 1, n - c - 1);
    room = Math.min(room, Math.round(18 / st));
    if (room < 2) return;
    const make = (w: number, swing: number) => {
      const a = ix(c - w), b = ix(c + w), ha = head(c - w - 2, c - w), hb = head(c + w, c + w + 2);
      const ang = diff(hb - ha), L = w * st;
      if (Math.abs(ang) < 0.3) return null;
      const ux = Math.cos(ha), uz = Math.sin(ha), vx = Math.cos(hb), vz = Math.sin(hb);
      const den = ux * vz - uz * vx;
      let ta = L, tb = L;
      if (Math.abs(ang) < 2.5 && Math.abs(den) > 0.2) {
        const t = ((xs[b] - xs[a]) * vz - (zs[b] - zs[a]) * vx) / den, u = ((xs[a] - xs[b]) * uz - (zs[a] - zs[b]) * ux) / den;
        if (t < L * 0.3 || u < L * 0.3 || t > L * 2.2 || u > L * 2.2) return null;
        ta = t; tb = u;
      }
      const f = clamp(((4 / 3) * Math.tan(Math.abs(ang) / 4)) / Math.tan(Math.abs(ang) / 2) * 1.1 + swing * 0.04, 0.3, 0.9);
      const p1x = xs[a] + ux * ta * f + uz * swing, p1z = zs[a] + uz * ta * f - ux * swing, p2x = xs[b] - vx * tb * f + vz * swing, p2z = zs[b] - vz * tb * f - vx * swing;
      const out: number[] = [];
      for (let k = 1; k < 2 * w; k++) {
        const t = k / (2 * w), s = 1 - t, A = s * s * s, B = 3 * s * s * t, C = 3 * s * t * t, D = t * t * t;
        out.push(A * xs[a] + B * p1x + C * p2x + D * xs[b], A * zs[a] + B * p1z + C * p2z + D * zs[b]);
      }
      const missed = (cap: number) => {
        const X = (k: number) => (k > -w && k < w ? out[2 * (k + w - 1)] : xs[ix(c + k)]), Z = (k: number) => (k > -w && k < w ? out[2 * (k + w - 1) + 1] : zs[ix(c + k)]);
        let m = 0;
        const sg = ang > 0 ? 1.1 : -1.1;
        for (let k = -w; k <= w && m <= cap; k++) {
          const ax = X(k - 2), az = Z(k - 2), bx = X(k + 2), bz = Z(k + 2), l = Math.hypot(bx - ax, bz - az) || 1;
          const mx = (X(k) + ax + bx) / 3, mz = (Z(k) + az + bz) / 3;
          if (!roads!.road(mx - ((bz - az) / l) * sg, mz + ((bx - ax) / l) * sg)) m++;
        }
        return m;
      };
      return { out, missed };
    };
    let best: number[] | null = null, bw = 0, top = Infinity;
    const right = bend[c] > 0, widest = Math.min(room, Math.round((right ? 15 : 17) / st));
    search: for (let w = widest; w >= 2; w--) {
      for (const sw of roads && right ? [0, 2, 4, 6] : [0]) {
        if (sw > w * 1.4) break;
        const r = make(w, sw);
        if (!r) break;
        if (!roads) { best = r.out; bw = w; break search; }
        const m = r.missed(w > 3 ? 0 : top);
        if (!m) { best = r.out; bw = w; break search; }
        if (m < top) { top = m; best = r.out; bw = w; }
      }
    }
    if (best) for (let k = 1; k < 2 * bw; k++) { const i = ix(c - bw + k); ox[i] = best[2 * k - 2]; oz[i] = best[2 * k - 1]; }
  });
  if (loop) { ox[n] = ox[0]; oz[n] = oz[0]; }
  return [ox, oz];
}

export function alignStops(line: Line, stops: XZ[]): { s: number; d: number }[] {
  type E = { cost: number; s: number; d: number; prev: number };
  const layers: E[][] = [];
  stops.forEach((q, i) => {
    const cands = line.passes(q[0], q[1]).map((c) => ({ s: c.s, d: c.d, c: c.d + (c.side < -2 ? 8 : 0) }));
    if (!cands.length) cands.push({ s: i ? layers[i - 1][0].s : 0, d: 1e4, c: 1e4 });
    if (!i) { layers.push(cands.map((c) => ({ cost: c.c, s: c.s, d: c.d, prev: -1 }))); return; }
    const prev = layers[i - 1], straight = dist(stops[i - 1], q), cur: E[] = [];
    for (const c of cands) {
      let best: E | null = null;
      prev.forEach((e, j) => {
        const gap = c.s - e.s;
        if (gap < -15) return;
        const cost = e.cost + c.c + 0.05 * Math.max(0, gap - 1.5 * straight - 100);
        if (!best || cost < best.cost) best = { cost, s: Math.max(c.s, e.s), d: c.d, prev: j };
      });
      if (best) cur.push(best);
    }
    if (!cur.length) { const j = cheapest(prev); cur.push({ cost: prev[j].cost + 1000, s: prev[j].s, d: 1e4, prev: j }); }
    layers.push(cur);
  });
  const out: { s: number; d: number }[] = [];
  if (!layers.length) return out;
  for (let i = layers.length - 1, j = cheapest(layers[i]); i >= 0; i--) { const e = layers[i][j]; out.unshift({ s: e.s, d: e.d }); j = e.prev; }
  return out;
}
const cheapest = (l: { cost: number }[]) => l.reduce((b, e, i) => (e.cost < l[b].cost ? i : b), 0);
