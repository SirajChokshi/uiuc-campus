
import type { Building, XZ } from '../../core/data.ts';
import { CLIMB, GOING, KEPT_TAG, RISE_TAG, RISER, evidenceOf, type Evidence } from './grading.ts';
import { other, outDir, type Edge, type GNode } from './graph.ts';
import type { Street } from './layout.ts';
import type { Model } from './model.ts';
import { hugGround, partBank } from './seams-open-stairs.ts';
import type { Terrain } from './terrain.ts';
import { Grid, bbox, clamp, dist, inPoly, lerp, segDist } from './util.ts';

export interface Run { from: number; n: number; going: number; rise: number; y: number }
export const runEnd = (r: Run) => r.from + (r.n - 1) * r.going;
export const runTop = (r: Run) => r.y + r.n * r.rise;
export interface Flight {
  runs: Run[];
  up: 1 | -1;
  len: number; rise: number; rail: boolean;
  lo: number; hi: number;
  path: [number, number][];
}

export interface Built {
  st: Street; t: Terrain;
  s0: number; s1: number;
  bank: [Float32Array, Float32Array];
  flight: Flight;
}
export const hasBank = (b: Built, side: number, s?: number) => (s === undefined ? b.bank[side > 0 ? 1 : 0][0] > 0 : bankAt(b, s, side) > 0.05);

export function bankAt(b: Built, s: number, side: number) {
  const a = b.bank[side > 0 ? 1 : 0], n = a.length - 1, f = clamp((s - b.s0) / (b.s1 - b.s0), 0, 1) * n, i = Math.min(n - 1, Math.floor(f));
  return lerp(a[i], a[i + 1], f - i);
}
export const levelAt = (b: Built, s: number) => climbAt(b.flight, b.flight.up > 0 ? s - b.s0 : b.s1 - s);

export function climbAt(f: Flight, u: number) {
  const P = f.path;
  if (u <= P[0][0]) return P[0][1];
  for (let i = 1; i < P.length; i++) if (u <= P[i][0]) return lerp(P[i - 1][1], P[i][1], (u - P[i - 1][0]) / Math.max(1e-6, P[i][0] - P[i - 1][0]));
  return P[P.length - 1][1];
}

interface Cand { st: Street; ev: Evidence; a: number; b: number; lo: number; f0: number; f1: number }

export class Terraces {
  private lanes = new Map<Street, Built>();
  readonly built: Built[] = [];
  private cells = new Grid<Built>(16);

  constructor(M: Model) {
    const L = M.L, flights = L.streets.filter((st) => st.e.kind === 'steps' && !st.e.hidden && !st.prof);
    if (!flights.length) return;
    plan(M, flights, this.built);
    for (const b of this.built) {
      this.lanes.set(b.st, b);
      const e = b.st.e;
      this.cells.addB(b, bbox(e.line.slice(b.s0, b.s1)), e.hw + 4);
      const N = Math.max(3, Math.ceil(e.line.len / 0.2) + 1), prof = new Float32Array(N);
      for (let i = 0; i < N; i++) {
        const s = (e.line.len * i) / (N - 1);
        prof[i] = s < b.s0 || s > b.s1 ? M.t.at(...e.line.pt(s)) : levelAt(b, s);
      }
      b.st.prof = prof;
      b.st.terraced = true;
    }
    if (this.built.length) for (const it of M.F.items) {
      if (!this.cells.at(it.x, it.z).length) continue;
      const g = M.t.at(it.x, it.z);
      if (this.lift(it.x, it.z, g)) it.y += this.y - g;
    }
  }

  y = 0; hit: Built | undefined; banked = false;
  lift(x: number, z: number, g: number) {
    const l = this.cells.at(x, z);
    if (!l.length) return false;
    this.y = -Infinity; this.hit = undefined;
    for (let i = 0; i < l.length; i++) {
      const b = l[i], e = b.st.e, p = e.line.probeAll(x, z, probe);
      if (p.d > e.hw + 4 || p.s < b.s0 - 1e-6 || p.s > b.s1 + 1e-6) continue;
      if (Math.abs(Math.abs(p.off) - p.d) > 0.02 && (p.s <= 0 || p.s >= e.line.len)) continue;
      let y = levelAt(b, p.s), banked = false;
      if (p.d > e.hw) {
        const w = bankAt(b, p.s, p.off);
        if (w <= 0.05 || p.d > e.hw + w) continue;
        y = lerp(y, g, (p.d - e.hw) / w); banked = true;
      }
      if (!this.hit || (this.banked === banked ? y > this.y : !banked)) { this.y = y; this.hit = b; this.banked = banked; }
    }
    return !!this.hit;
  }
  on(st: Street) { return this.lanes.get(st); }
  drop(b: Built) {
    const k = this.built.indexOf(b);
    if (k < 0) return;
    this.built.splice(k, 1); this.lanes.delete(b.st);
    for (const [key, l] of this.cells.cells) if (l.includes(b)) this.cells.cells.set(key, l.filter((q) => q !== b));
    b.st.prof = undefined;
  }
  free(st: Street, s0: number, s1: number): [number, number][] {
    const b = this.lanes.get(st);
    if (!b || b.s1 <= s0 || b.s0 >= s1) return [[s0, s1]];
    const out: [number, number][] = [];
    if (b.s0 - s0 > 0.1) out.push([s0, b.s0]);
    if (s1 - b.s1 > 0.1) out.push([b.s1, s1]);
    return out;
  }
}
const probe = { s: 0, d: 0, off: 0 };

const plain = (st: Street) => { st.e.kind = 'footway'; };

function plan(M: Model, flights: Street[], out: Built[]) {
  const L = M.L, t = M.t;
  const gy = (e: Edge, s: number) => { const p = e.line.at(s); return t.at(p[0], p[1]); };

  const near = new Grid<true>(32);
  for (const st of flights) near.addB(true, bbox(st.e.line.p), 16);
  const close = (x: number, z: number) => near.at(x, z).length > 0;
  const walls = new Grid<Building>(24), rails = new Grid<[XZ, XZ]>(12);
  for (const b of M.input.buildings) {
    const r = b.polygon?.[0];
    if (!r || r.length < 3 || /canopy|roof|carport/.test(b.kind)) continue;
    const q = bbox(r);
    if (near.box(q.minX, q.minZ, q.maxX, q.maxZ).length) walls.addB(b, q);
  }
  for (const b of M.F.barriers) for (let i = 1; i < b.pts.length; i++) {
    const a = b.pts[i - 1], c = b.pts[i];
    if (close(a[0], a[1]) || close(c[0], c[1])) rails.add([a, c], a[0], a[1], c[0], c[1]);
  }
  const inside = (x: number, z: number) => walls.at(x, z).some((b) => inPoly(b.polygon, x, z));
  const fenced = (x: number, z: number, r: number) => rails.some(x, z, r, ([a, c]) => segDist(x, z, a, c) < r);
  const marks = M.input.buildings.filter((b) => b.landmark && b.polygon?.[0]?.length >= 3).map((b) => bbox(b.polygon[0]));
  const modelled = (x: number, z: number) => marks.some((b) => x > b.minX - 6 && x < b.maxX + 6 && z > b.minZ - 6 && z < b.maxZ + 6)
    || !!M.input.sites?.some((q) => !q.gone && q.at && q.r > 4 && Math.hypot(q.at[0] - x, q.at[1] - z) < q.r);

  const lawn = (e: Edge, x: number, z: number) => {
    const q = L.zones.at(x, z);
    if (q && (q.s.key !== 'grass' || q.water || (q.a.kind !== 'grass' && q.a.kind !== 'park'))) return false;
    if (inside(x, z) || L.onRoad(x, z, 0.5) || L.band(x, z) || M.fronts.lift(x, z) >= 0 || fenced(x, z, 0.4)) return false;
    for (const c of L.cover.at(x, z)) {
      const o = c.st.e;
      if (o !== e && o.line.probe(c.k, x, z, probe).d < o.hw + 0.2) return false;
    }
    return true;
  };
  const sides = (b: Built) => {
    const e = b.st.e, [w0, w1] = b.bank, N = w0.length, step = (b.s1 - b.s0) / (N - 1);
    const end = (n: GNode) => (n.edges.length > 1 ? Math.max(...n.edges.filter((o) => o !== e).map((o) => o.hw), 0) + 0.6 : 0);
    const ca = end(e.a), cb = end(e.b);
    for (const [d, w] of [[-1, w0], [1, w1]] as const) {
      let shut = false;
      const hs = new Float32Array(N);
      for (let i = 0; i < N; i++) {
        const s = lerp(b.s0, b.s1, i / (N - 1)), h = (hs[i] = Math.max(0, levelAt(b, s) - t.at(...e.line.pt(s, d * e.hw))));
        const want = clamp(h * 2.4, 0.7, 3);
        const at = ca + cb < e.line.len ? clamp(s, ca, e.line.len - cb) : e.line.len / 2;
        let room = 0;
        for (let o = 0.5; o <= want + 0.4; o += 0.4) { if (!lawn(e, ...e.line.pt(at, d * (e.hw + Math.min(o, want))))) break; room = Math.min(o, want); }
        w[i] = room >= Math.max(0.6, h * 1.4) ? room : 0;
        if (h >= 0.08 && !w[i]) shut = true;
      }
      if (shut) { if (!partBank(w, hs, step)) w.fill(0); continue; }
      for (let i = 0; i < N; i++) w[i] = Math.max(w[i], 0.6);
      for (let i = 1; i < N; i++) w[i] = Math.min(w[i], w[i - 1] + step * 0.8);
      for (let i = N - 2; i >= 0; i--) w[i] = Math.min(w[i], w[i + 1] + step * 0.8);
    }
  };

  for (const st of flights) {
    const e = st.e, len = e.line.len, mid = e.line.pt(len / 2);
    let span: [number, number] | undefined;
    for (const v of st.vis ?? []) if (!span || v[1] - v[0] > span[1] - span[0]) span = v;
    const ev = evidence(e, gy(e, len) - gy(e, 0));
    if (!ev.dir || !span || span[1] - span[0] < 0.9 || e.tags[KEPT_TAG] || modelled(...mid) || modelled(e.a.x, e.a.z) || modelled(e.b.x, e.b.z)
      || e.tags.covered || e.tags.tunnel || e.layer < 0 || e.bridge || inside(...mid)
      || L.zones.at(...mid)?.patch
      || L.under(e).some((c) => c.s > span![0] + 0.5 && c.s < span![1] - 0.5) || !upland(t, e, ev.dir, inside)) { plain(st); continue; }
    const [a, b] = span, up = ev.dir > 0;
    const pad = (n: GNode, open: boolean) => {
      if (!open) return 0.3;
      const [dx, dz] = outDir(e, n, 2); let r = 0;
      for (const o of n.edges) {
        if (o === e || o.hidden) continue;
        const [ox, oz] = outDir(o, n, 2);
        if (dx * ox + dz * oz > -0.8) r = Math.max(r, Math.min(o.hw, 2) + 0.15);
      }
      return Math.min(r, (b - a) * 0.3);
    };
    const pa = pad(e.a, a < 0.01), pb = pad(e.b, b > len - 0.01), S = (u: number) => (up ? a + u : b - u);
    const c: Cand = { st, ev, a, b, f0: up ? pa : pb, f1: up ? pb : pa, lo: gy(e, S(0)) };
    const f = flightOf(c, gy(e, S(b - a)), (u, o) => { const p = e.line.pt(S(u), o); return t.at(p[0], p[1]); });
    if (!f) { plain(st); continue; }
    const N = Math.max(2, Math.ceil(f.len) + 1), B: Built = { st, t, s0: a, s1: b, bank: [new Float32Array(N), new Float32Array(N)], flight: f };
    sides(B);
    out.push(B);
  }
}

function upland(t: Terrain, e: Edge, dir: number, inside: (x: number, z: number) => boolean) {
  const L = e.line, a: XZ = L.pt(dir > 0 ? 0 : L.len), b: XZ = L.pt(dir > 0 ? L.len : 0);
  const l = dist(a, b) || 1, dx = (b[0] - a[0]) / l, dz = (b[1] - a[1]) / l, T = ([x, z]: XZ) => t.at(x, z);
  const at = (o: XZ, d: number, w = 0): XZ => [o[0] + dx * d - dz * w, o[1] + dz * d + dx * w];
  const reach = (o: XZ, d: number) => {
    const k = Math.sign(d);
    let r = k;
    while (Math.abs(r) < Math.abs(d) && !inside(...at(o, r + k))) r += k;
    return r;
  };
  const level = (o: XZ, d: number) => { const r = reach(o, d); return (T(at(o, r, -3)) + T(at(o, r)) + T(at(o, r, 3))) / 3; };
  const hi = T(b), drop = Math.max(0.12, (hi - T(a)) * 0.25);
  const above = Math.min(level(b, 5), level(b, 10)), below = Math.max(level(a, -4), level(a, -8));
  if (above - below < CLIMB || Math.min(T(at(b, reach(b, 5))), T(at(b, reach(b, 10)))) < hi - drop) return false;
  const head = dir > 0 ? e.b : e.a, ways = head.edges.filter((o) => o !== e && !o.hidden && o.cls === 'walk');
  return !ways.length || ways.some((o) => {
    let cur = o, n = head, left = 8;
    while (cur.line.len < left) {
      left -= cur.line.len; n = other(cur, n);
      const next = n.edges.filter((q) => q !== cur && !q.hidden && q.cls === 'walk');
      if (next.length !== 1) return t.at(n.x, n.z) >= hi - drop;
      cur = next[0];
    }
    return T(cur.line.pt(cur.a === n ? left : cur.line.len - left)) >= hi - drop;
  });
}

function evidence(e: Edge, ground: number): Evidence {
  const ev = evidenceOf(e.tags, e.line.len, ground);
  if (!e.parts || e.parts.length < 2 || e.parts[0].road.tags?.[RISE_TAG] === undefined) return ev;
  const rise = e.parts.reduce((s, p) => s + (Number(p.road.tags?.[RISE_TAG] ?? 0) || 0) * (p.rev ? -1 : 1), 0);
  const count = e.parts.reduce((s, p) => s + (Number(p.road.tags?.step_count ?? 0) || 0), 0);
  return evidenceOf({ ...e.tags, ...(count ? { step_count: String(count) } : {}) }, e.line.len, ground, false, rise);
}

function flightOf(c: Cand, hi: number, ground: (u: number, o: number) => number): Flight | null {
  const len = c.b - c.a, rise = hi - c.lo, hw = c.st.e.hw;
  if (rise < CLIMB) return null;
  const u0 = Math.min(Math.max(c.f0, 0.15), len * 0.3), u1 = len - Math.min(Math.max(c.f1, 0.1), len * 0.3), room = u1 - u0;
  const fits = (n: number) => (n - 1) * 0.28 <= room;
  let n = c.ev.count && Math.abs(rise / c.ev.count - RISER) < 0.035 ? c.ev.count : Math.round(rise / RISER);
  n = Math.max(2, n);
  while (n > 2 && !fits(n) && rise / (n - 1) < 0.2) n--;
  let groups = 1;
  if (n > 12) groups = Math.ceil(n / 12);
  if (n >= 4 && room > n * GOING * 2 + 3) {
    const fall = Math.max(0, ground(len, 0) - c.lo) / len;
    groups = clamp(Math.max(Math.round(n / 4), Math.ceil((fall * room) / 0.45)), 2, Math.max(2, Math.floor(n / 4)));
  }
  const LAND = groups > 4 ? 0.9 : 1.2;
  while (groups > 1 && (n - groups) * 0.3 + (groups - 1) * LAND > room) groups--;
  const each = Array.from({ length: groups }, (_, i) => Math.floor(n / groups) + (i < n % groups ? 1 : 0));
  const treads = each.reduce((s, m) => s + m - 1, 0);
  const going = clamp((room - (groups - 1) * LAND) / treads, 0.24, groups > 1 ? GOING : 0.42);
  const slack = Math.max(0, room - treads * going - (groups - 1) * LAND), r = rise / n;
  const under = (u: number) => Math.max(ground(u, -hw), ground(u, 0), ground(u, hw));
  const clear = (y: number) => { for (let u = 0; u < len; u += 0.1) if (under(u) > y + 0.005) return u; return len; };
  let runs: Run[] = [];
  let y = c.lo, least = u0, done = 0;
  each.forEach((m, i) => {
    const span = (m - 1) * going, after = (treads - done - (m - 1)) * going + (groups - 1 - i) * LAND;
    const want = groups === 1 ? u0 + slack * 0.45 : u0 + slack * ((i + 0.4) / groups) + i * LAND + done * going;
    const limit = Math.min(clear(y + (i ? 0.02 : 0.06)), clear(y + r * m) - span, u1 - after - span);
    let dry = Infinity;
    for (let k = 0; k < m - 1; k++) dry = Math.min(dry, clear(y + r * (k + 1) + 0.1) - (k + 1) * going);
    least = Math.max(i ? runEnd(runs[i - 1]) + 0.9 : 0.1, Math.min(least, dry));
    const from = Math.max(least, Math.min(want, limit));
    runs.push({ from, n: m, going, rise: r, y });
    y += m * r; done += m - 1; least = from + span + LAND;
  });
  const rail = c.ev.rail ?? Math.max(...each) >= 4;
  runs = hugGround(runs, n, r, c.lo, len, u0, u1, under, (u) => Math.min(ground(u, -hw), ground(u, hw)), rail);
  const path: [number, number][] = [[0, c.lo]];
  for (const q of runs) {
    const lead = Math.max(q.going / 2, 0.2);
    path.push([Math.max(path[path.length - 1][0], q.from - lead), q.y], [Math.min(len, runEnd(q) + lead), runTop(q)]);
  }
  path.push([len, hi]);
  return { runs, up: c.ev.dir > 0 ? 1 : -1, len, rise, lo: c.lo, hi, path, rail };
}
