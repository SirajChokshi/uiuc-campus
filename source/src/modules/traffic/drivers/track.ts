import { BIKE, type Edge, type Lane, type Move, type Turn } from '../graph.ts';
import { bezier, clamp, Path, sample, smoothLine, turnAngle, type Sample } from '../path.ts';
import { lanesOf, type Nav, type Way } from './nav.ts';

const A = sample(), B = sample();

export const ROAD = 0, JOIN = 1, OPEN = 2;

export interface Span { leg: number; s0: number; s1: number; c0: number; c1: number; k: number; turn: Turn | null;
  lane?: Lane; link?: Lane;
}

export interface Proj { s: number; lat: number; dist: number }

export class Track {
  n: number;
  step: number;
  len: number;
  x: Float64Array; z: Float64Array;
  dx: Float32Array; dz: Float32Array;
  lo: Float32Array; hi: Float32Array;
  home: Float32Array;
  curv: Float32Array;
  kind: Uint8Array;
  opposed: Float32Array | null = null;
  spans: Span[] = [];
  way: Way | null = null;
  limit: Float32Array;

  constructor(raw: Raw) {
    const p = new Path(raw.pts.length >= 4 ? raw.pts : [0, 0, 0, -1]);
    this.len = p.len;
    this.n = Math.max(2, Math.ceil(p.len / 2) + 1);
    const n = this.n;
    this.step = p.len / (n - 1);
    const f64 = () => new Float64Array(n), f32 = () => new Float32Array(n);
    this.x = f64(); this.z = f64(); this.dx = f32(); this.dz = f32(); this.lo = f32(); this.hi = f32(); this.home = f32(); this.curv = f32(); this.limit = f32();
    this.kind = new Uint8Array(n);
    let j = 0;
    const rc = raw.cum;
    for (let i = 0; i < n; i++) {
      const s = i * this.step;
      p.at(s, A);
      this.x[i] = A.x; this.z[i] = A.z;
      const t = (s / p.len) * rc[rc.length - 1];
      while (j < rc.length - 2 && rc[j + 1] < t) j++;
      const k = Math.min(rc.length - 1, j + 1), u = clamp((t - rc[j]) / (rc[k] - rc[j] || 1), 0, 1);
      this.lo[i] = raw.lo[j] + (raw.lo[k] - raw.lo[j]) * u;
      this.hi[i] = raw.hi[j] + (raw.hi[k] - raw.hi[j]) * u;
      this.kind[i] = raw.kind[u < 0.5 ? j : k];
      this.limit[i] = raw.limit[u < 0.5 ? j : k];
    }
    for (const sp of raw.spans) this.spans.push({ ...sp, s0: sp.s0 * (p.len / (rc[rc.length - 1] || 1)), s1: sp.s1 * (p.len / (rc[rc.length - 1] || 1)) });
    for (let it = 0; it < 2; it++) {
      let px = this.x[0], pz = this.z[0];
      for (let i = 1; i < n - 1; i++) {
        const nx = (px + 2 * this.x[i] + this.x[i + 1]) / 4, nz = (pz + 2 * this.z[i] + this.z[i + 1]) / 4;
        px = this.x[i]; pz = this.z[i]; this.x[i] = nx; this.z[i] = nz;
      }
    }
    this.shape();
  }

  shape() {
    const n = this.n;
    for (let i = 0; i < n; i++) {
      const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1), dx = this.x[b] - this.x[a], dz = this.z[b] - this.z[a], d = Math.hypot(dx, dz);
      if (d > 1e-6) { this.dx[i] = dx / d; this.dz[i] = dz / d; } else { this.dx[i] = i ? this.dx[i - 1] : 0; this.dz[i] = i ? this.dz[i - 1] : -1; }
    }
    const w = Math.max(2, Math.round(5 / this.step));
    for (let i = 0; i < n; i++) {
      const a = Math.max(0, i - w), b = Math.min(n - 1, i + w);
      this.curv[i] = turnAngle(this.dx[a], this.dz[a], this.dx[b], this.dz[b]) / Math.max(4, (b - a) * this.step);
    }
    const g = this.step * 0.35;
    for (let i = 1; i < n; i++) { this.lo[i] = Math.min(Math.max(this.lo[i], this.lo[i - 1] - g), this.hi[i]); this.hi[i] = Math.max(Math.min(this.hi[i], this.hi[i - 1] + g), this.lo[i]); }
  }

  idx(s: number) { return clamp(Math.round(s / this.step), 0, this.n - 1); }

  at(s: number, o: Sample, lat = 0): Sample {
    const f = clamp(s / this.step, 0, this.n - 1), i = Math.min(this.n - 2, Math.floor(f)), u = f - i, over = s - f * this.step;
    let dx = this.dx[i] + (this.dx[i + 1] - this.dx[i]) * u, dz = this.dz[i] + (this.dz[i + 1] - this.dz[i]) * u;
    const d = Math.hypot(dx, dz) || 1;
    dx /= d; dz /= d;
    o.dx = dx; o.dz = dz;
    o.x = this.x[i] + (this.x[i + 1] - this.x[i]) * u + dx * over - dz * lat;
    o.z = this.z[i] + (this.z[i + 1] - this.z[i]) * u + dz * over + dx * lat;
    return o;
  }

  project(x: number, z: number, a = 0, b = this.len, o: Proj = { s: 0, lat: 0, dist: 0 }): Proj {
    const i0 = clamp(Math.floor(a / this.step), 0, this.n - 2), i1 = clamp(Math.ceil(b / this.step), i0 + 1, this.n - 1);
    let best = Infinity, bs = 0, bl = 0;
    for (let i = i0; i < i1; i++) {
      const ax = this.x[i], az = this.z[i], sx = this.x[i + 1] - ax, sz = this.z[i + 1] - az, l2 = sx * sx + sz * sz || 1e-9;
      const rx = x - ax, rz = z - az, raw = (rx * sx + rz * sz) / l2, t = raw < 0 ? 0 : raw > 1 ? 1 : raw;
      const ex = rx - sx * t, ez = rz - sz * t, d = ex * ex + ez * ez;
      if (d < best) {
        best = d;
        const l = Math.sqrt(l2), tt = (i === 0 && raw < 0) || (i === this.n - 2 && raw > 1) ? raw : t;
        bs = (i + tt) * this.step;
        bl = (-rx * sz + rz * sx) / l;
      }
    }
    o.s = bs; o.lat = bl; o.dist = Math.sqrt(best);
    return o;
  }

  spanAt(s: number): Span | null {
    let out: Span | null = null;
    for (const sp of this.spans) { if (sp.s0 > s && out) break; out = sp; if (sp.s1 >= s) break; }
    return out;
  }
  legS(sp: Span, s: number) { return sp.c0 + ((sp.c1 - sp.c0) * clamp((s - sp.s0) / (sp.s1 - sp.s0 || 1), 0, 1)); }
  trackS(sp: Span, c: number) { return sp.s0 + ((sp.s1 - sp.s0) * clamp((c - sp.c0) / (sp.c1 - sp.c0 || 1), 0, 1)); }

  racingLine(weight = 1) {
    const n = this.n, h = this.home;
    for (let i = 0; i < n; i++) h[i] = clamp((this.lo[i] + this.hi[i]) * 0.25, this.lo[i], this.hi[i]) * weight;
    for (const [w, its] of [[12, 6], [7, 8], [4, 6], [2, 4]] as const) {
      for (let it = 0; it < its; it++) for (let q = 1; q < n - 1; q++) {
        const i = it & 1 ? n - 1 - q : q, a = Math.max(0, i - w), b = Math.min(n - 1, i + w), u = (i - a) / (b - a);
        const pax = this.x[a] - this.dz[a] * h[a], paz = this.z[a] + this.dx[a] * h[a];
        const pbx = this.x[b] - this.dz[b] * h[b], pbz = this.z[b] + this.dx[b] * h[b];
        const mx = pax + (pbx - pax) * u - this.x[i], mz = paz + (pbz - paz) * u - this.z[i];
        const want = clamp((-mx * this.dz[i] + mz * this.dx[i]) * weight, this.lo[i], this.hi[i]);
        h[i] += (want - h[i]) * 0.6;
      }
    }
    const w = 4, c = new Float32Array(n);
    const X = (i: number) => this.x[i] - this.dz[i] * h[i], Z = (i: number) => this.z[i] + this.dx[i] * h[i];
    for (let i = w; i < n - w; i++) {
      const ax = X(i) - X(i - w), az = Z(i) - Z(i - w), bx = X(i + w) - X(i), bz = Z(i + w) - Z(i);
      const la = Math.hypot(ax, az) || 1, lb = Math.hypot(bx, bz) || 1;
      c[i] = turnAngle(ax / la, az / la, bx / lb, bz / lb) / Math.max(4, (la + lb) / 2);
    }
    for (let i = w; i < n - w; i++) if (Math.abs(c[i]) < Math.abs(this.curv[i])) this.curv[i] = (c[i] + this.curv[i]) / 2;
  }
}

export class Raw {
  pts: number[] = []; cum: number[] = []; lo: number[] = []; hi: number[] = []; kind: number[] = []; limit: number[] = [];
  spans: Span[] = [];
  get len() { return this.cum.length ? this.cum[this.cum.length - 1] : 0; }
  push(x: number, z: number, lo: number, hi: number, kind: number, limit = 15) {
    const m = this.pts.length;
    let c = 0;
    if (m) { const d = Math.hypot(x - this.pts[m - 2], z - this.pts[m - 1]); if (d < 0.4) return; c = this.len + d; }
    this.pts.push(x, z); this.cum.push(c);
    this.lo.push(Math.min(0, lo)); this.hi.push(Math.max(0, hi)); this.kind.push(kind); this.limit.push(limit);
  }
  course(line: number[], room: number, limit: number) {
    const p = new Path(smoothLine(line, 8)), k = Math.max(1, Math.ceil(p.len / 4));
    for (let i = 0; i <= k; i++) { p.at((p.len * i) / k, A); this.push(A.x, A.z, -room, room, ROAD, limit); }
  }
  open(line: number[], room = 2.5, limit = 12) {
    const p = new Path(line), k = Math.max(1, Math.ceil(p.len / 4));
    for (let i = 0; i <= k; i++) { p.at((p.len * i) / k, A); this.push(A.x, A.z, -room, room, OPEN, limit); }
  }
}

export interface Style {
  cls: number;
  hw: number;
  wide: boolean;
  racing?: number;
  prefer?: (leg: number) => Lane | undefined;
}

function room(e: Edge, lat: number, st: Style): [number, number] {
  const half = e.width / 2 - st.hw - 0.15;
  if (st.cls === BIKE) return st.wide ? [-half - lat, half - lat] : [-1.6, Math.min(0.8, half - lat)];
  const L = e.lanes;
  const outerR = Math.min(half, L[L.length - 1].lat + e.laneW / 2 - st.hw + 0.3);
  let outerL: number;
  if (st.wide && e.rev?.lanes.length) outerL = -Math.min(half, e.rev.lanes[e.rev.lanes.length - 1].lat + e.rev.laneW / 2 - st.hw + 0.3);
  else outerL = Math.max(-half, L[0].lat - e.laneW / 2 + st.hw - 0.3);
  const slack = st.wide ? 0.5 : 0;
  return [outerL - lat - slack, outerR - lat + slack];
}

const offsets = new WeakMap<Lane, number>();
const laneStart = (l: Lane) => {
  let c = offsets.get(l);
  if (c === undefined) { l.path.at(0, B); offsets.set(l, (c = l.edge.center.project(B.x, B.z).s)); }
  return c;
};

function pickLane(nav: Nav, w: Way, k: number, st: Style, from: Lane | null, x: number, z: number, move: Move | undefined): Lane {
  const e = nav.legs[w.legs[k]].e, ls = lanesOf(e, st.cls);
  if (ls.length === 1) return ls[0];
  let pick: Lane;
  if (from && move && !from.isBike) pick = nav.g.link(from, move).dst!;
  else pick = ls.reduce((a, b) => (b.path.project(x, z).dist < a.path.project(x, z).dist ? b : a));
  const wanted = st.prefer?.(w.legs[k]);
  if (wanted && wanted.edge === e) {
    const hop = wanted.index - pick.index;
    pick = !from ? pick : Math.abs(hop) <= 1 && (wanted.len > 25 || hop === 0) ? wanted : Math.abs(hop) > 1 && pick.len > 40 ? ls[pick.index + Math.sign(hop)] ?? pick : pick;
  }
  let run = ls[0].len;
  for (let q = k; q < w.legs.length - 1 && run < 120; q++) {
    const cur = nav.legs[w.legs[q]], nx = w.legs[q + 1], m = cur.e.moves.find((mv) => mv.to.id === nx);
    if (!m) break;
    if (m.turn !== 'straight' || cur.e.lanes.some((l) => l.turns)) {
      const map = (l: Lane) => cur.e.lanes[clamp(l.index + (cur.e.lanes.length - ls.length) * (m.turn === 'right' ? 1 : 0), 0, cur.e.lanes.length - 1)];
      if (st.cls !== BIKE && cur.e.lanes.length && !nav.g.link(map(pick), m).legal) {
        const ok = ls.filter((l) => nav.g.link(map(l), m).legal);
        if (ok.length) pick = ok.reduce((a, b) => (Math.abs(b.index - pick.index) < Math.abs(a.index - pick.index) ? b : a));
      }
      if (m.turn !== 'straight') break;
    }
    run += nav.legs[nx].len;
  }
  return pick;
}

export function buildTrack(nav: Nav, w: Way, st: Style, from: { x: number; z: number }, lead?: number[] | null, tail?: number[] | null, reach = Infinity): Track {
  const raw = new Raw();
  if (lead && lead.length >= 4) raw.open(lead.length > 8 ? smoothLine(lead, 5) : lead, 1.5, 9);
  const spare: number[] | null = !st.wide && st.cls !== BIKE ? [] : null;
  let prev: Lane | null = null, move: Move | undefined, lastMove: Move | undefined;
  for (let k = 0; k < w.legs.length; k++) {
    const leg = nav.legs[w.legs[k]], e = leg.e, first = k === 0, last = k === w.legs.length - 1;
    const nextHop = last ? undefined : nav.next(leg.i).find((h) => h.leg === w.legs[k + 1]);
    const turn = nextHop?.turn ?? null;
    if (leg.wrong) {
      prev = null;
      const mid = -e.width / 4, back = Math.min(8, leg.len * 0.3);
      const c0 = first ? w.s0 : back, c1 = last ? Math.max(c0 + 1, w.s1) : Math.max(c0 + 0.5, leg.len - back);
      const half = Math.max(0, e.width / 2 - st.hw);
      const off = e.width > 6 ? Math.max(mid * 0.8, -half) : 0;
      join(raw, nav.at(leg.i, c0, sample(), off), e.speed);
      const s0 = raw.len, n = Math.max(1, Math.ceil((c1 - c0) / 5));
      for (let i = 0; i <= n; i++) { nav.at(leg.i, c0 + ((c1 - c0) * i) / n, A, off); raw.push(A.x, A.z, -half - off, half - off, ROAD, e.speed); }
      raw.spans.push({ leg: leg.i, s0, s1: raw.len, c0, c1, k, turn });
    } else {
      const lane = pickLane(nav, w, k, st, prev, from.x, from.z, move);
      const off = laneStart(lane), scale = lane.len / Math.max(0.05, Math.min(e.center.len - off, lane.len));
      const [lo, hi] = room(e, lane.lat, st);
      let a = first ? clamp((w.s0 - off) * scale, 0, lane.len - 0.1) : 0, b = last ? clamp((w.s1 - off) * scale, 0, lane.len) : lane.len;
      a = Math.max(0, a);
      if (last && b < a + 2) { b = Math.min(lane.len, a + 2); }
      move = last ? undefined : e.moves.find((m) => m.to.id === w.legs[k + 1]);
      if (prev && lastMove && raw.pts.length) {
        const link = nav.g.linkTo(prev, lane, lastMove);
        raw.spans[raw.spans.length - 1].link = link;
        const [plo, phi] = room(prev.edge, prev.lat, st), inner = st.wide ? 2.2 : 0.5, lp = link.path, n = Math.max(1, Math.ceil(lp.len / 2.5));
        const through = lastMove.turn === 'straight' || Math.abs(lastMove.angle) < 0.7;
        for (let i = 1; i < n; i++) {
          const u = i / n; lp.at(lp.len * u, A);
          let l = plo + (lo - plo) * u, h = phi + (hi - phi) * u;
          if (!through) { l = Math.max(l, -inner); h = Math.min(h, inner); }
          raw.push(A.x, A.z, Math.max(l, through ? lo - 1 : l), Math.min(h, through ? hi + 1 : h), JOIN, e.speed);
        }
      } else if (raw.pts.length && !first) join(raw, lane.path.at(a, sample()), e.speed);
      if (first && lead) join(raw, lane.path.at(a, sample()), e.speed);
      const s0 = raw.len, line = lane.path.slice(a, b);
      let acc = a;
      for (let i = 0; i < line.length; i += 2) {
        if (i) {
          const d = Math.hypot(line[i] - line[i - 2], line[i + 1] - line[i - 1]), m = Math.ceil(d / 8);
          for (let q = 1; q < m; q++) raw.push(line[i - 2] + ((line[i] - line[i - 2]) * q) / m, line[i - 1] + ((line[i + 1] - line[i - 1]) * q) / m, lo, hi, ROAD, e.speed);
          acc += d;
        }
        raw.push(line[i], line[i + 1], lo, hi, ROAD, e.speed);
      }
      if (raw.len - s0 < 0.1 && last) { lane.path.at(b, A); raw.push(A.x + A.dx, A.z + A.dz, lo, hi, ROAD, e.speed); }
      raw.spans.push({ leg: leg.i, s0, s1: Math.max(raw.len, s0), c0: off + a / scale, c1: off + acc / scale, k, turn, lane });
      if (spare && e.rev?.lanes.length) {
        const o = e.rev.lanes[0], other = -o.lat - lane.lat;
        if (other < -1.8) spare[k] = other;
      }
      prev = lane;
    }
    lastMove = leg.wrong ? undefined : move;
    if (raw.len > reach && !last) { tail = null; break; }
  }
  if (tail && tail.length >= 4) raw.open(tail, 3, 16);
  if (raw.pts.length < 4) {
    const sp = raw.spans[0];
    nav.at(sp.leg, w.s0, A);
    raw.push(A.x, A.z, 0, 0, ROAD); raw.push(A.x + A.dx * 2, A.z + A.dz * 2, 0, 0, ROAD);
  }
  const t = new Track(raw);
  t.way = w;
  if (spare?.length) {
    t.opposed = new Float32Array(t.n);
    for (const sp of t.spans) {
      const o = spare[sp.k];
      if (o === undefined) continue;
      const next = t.spans[sp.k + 1];
      t.opposed.fill(o, t.idx(sp.s0), (next && spare[next.k] !== undefined && sp.turn === 'straight' ? t.idx(next.s0) : t.idx(sp.s1)) + 1);
    }
  }
  if (st.racing) t.racingLine(st.racing);
  return t;
}
function join(raw: Raw, b: Sample, limit: number) {
  const m = raw.pts.length;
  if (m < 4) return;
  const x = raw.pts[m - 2], z = raw.pts[m - 1], d = Math.hypot(b.x - x, b.z - z);
  if (d < 2) return;
  const dx = x - raw.pts[m - 4], dz = z - raw.pts[m - 3], l = Math.hypot(dx, dz) || 1;
  if ((b.x - x) * (dx / l) + (b.z - z) * (dz / l) < 0 && raw.kind[raw.kind.length - 1] === OPEN) return;
  const c = bezier({ x, z, dx: dx / l, dz: dz / l }, b), kind = raw.kind[raw.kind.length - 1] === OPEN ? OPEN : JOIN;
  for (let i = 2; i < c.pts.length - 2; i += 4) raw.push(c.pts[i], c.pts[i + 1], -1.5, 1.5, kind, limit);
}

export function openTrack(line: number[], room = 3, limit = 16, radius = 6): Track {
  const raw = new Raw();
  raw.open(smoothLine(line, radius), room, limit);
  return new Track(raw);
}
