import type { XZ } from '../../../../core/data.ts';
import type { Edge } from '../../graph.ts';
import { CURB_H, CURB_W, RAIL_H, ROAD_Y, hwAt, isShared, sideW, type Corner, type Street } from '../../layout.ts';
import type { Model } from '../../model.ts';
import { openCorner, seen } from '../../realism/curbs-plan.ts';
import { Grid, Line, clamp, inRing, lerp, smooth } from '../../util.ts';
import { edgeSeed } from '../../place-seed.ts';
import { FLUSH, GAUGE, PANEL, TOP } from './dims.ts';
import { HAND, knownGuard, knownTags, type Guard } from './facts.ts';

export type Grade = 'main' | 'branch' | 'siding' | 'dead';
const RANK: Record<Grade, number> = { main: 0, branch: 1, siding: 2, dead: 3 };
const LIFT: Record<Grade, number> = { main: 0, branch: -0.015, siding: -0.01, dead: -0.05 };

export interface Look {
  grade: Grade;
  welded: boolean;
  signalled: boolean;
  concrete: boolean;
  operator: string;
  mph: number;
}

export interface At { x: number; z: number; rx: number; rz: number; y: number;   dip: number }
export const mkAt = (): At => ({ x: 0, y: 0, z: 0, rx: 1, rz: 0, dip: 0 });

export type Link = { t: Track; end: 0 | 1 };
export type EndKind = 'join' | 'branch' | 'edge' | 'stop' | 'hidden';

export interface Span {
  s0: number; s1: number;
  kind: 'road' | 'walk';
  roads: { st: Street; s: number; x: number; z: number }[];
  guard: Guard;
  skew: number;
}

export interface Turnout {
  x: number; z: number;
  host: Course;
  branch: Course;
  side: number;
  frog: number;
  clear: number;
  clearB: number;
  blade: number;
  sep: Float32Array; onB: Float32Array;
  powered: boolean;
  heads?: [number, number];
}
export interface Course { t: Track; s: number; dir: 1 | -1 }

export interface Diamond { x: number; z: number; a: Track; sa: number; b: Track; sb: number; reach: number }

const STEP = 2;
const FALL = 16;

export class Track {
  i: number; st: Street; e: Edge; id: string; name: string; tags: Record<string, string>;
  look: Look; line: Line; len: number; seed: number; bridge: boolean;
  ends: [EndKind, EndKind] = ['stop', 'stop'];
  next: [Link | null, Link | null] = [null, null];
  turn: [Turnout | null, Turnout | null] = [null, null];
  laps: { t: Turnout; s0: number; s1: number; host: boolean }[] = [];
  spans: Span[] = [];
  beyond: { s0: number; s1: number }[] = [];
  diamonds: { d: Diamond; s: number; low: boolean }[] = [];
  grain = 0;
  chain = -1; off = 0; sense: 1 | -1 = 1;
  flow: [XZ, XZ];
  wide = false;
  bare = false;
  shaped = false;
  carried?: { s0: number; s1: number; wide: number }[];
  lift = 0;
  n = 0; ds = 1; base = new Float32Array(0);
  room = new Float32Array(0);
  under = new Uint8Array(0);
  constructor(i: number, st: Street) {
    const e = (this.e = st.e);
    this.i = i; this.st = st; this.id = e.road.id; this.name = e.road.name ?? '';
    this.tags = { ...knownTags(this.id, e.road.name), ...e.tags };
    this.look = lookOf(this.tags, this.name);
    this.line = e.line; this.len = e.line.len; this.seed = edgeSeed(e) & 0xffff;
    this.bridge = e.bridge && !!st.prof;
    const a = e.line.at(0), b = e.line.at(e.line.len);
    this.flow = [[a[2], a[3]], [b[2], b[3]]];
  }
  get rank() { return RANK[this.look.grade]; }
  mile(s: number) { return this.off + this.sense * s; }

  at(s: number, o: At = mkAt()): At {
    const L = this.line, k = L.seg(s), a = L.p[k], b = L.p[k + 1], l = L.s[k + 1] - L.s[k] || 1e-9;
    const dx = (b[0] - a[0]) / l, dz = (b[1] - a[1]) / l, u = clamp(s - L.s[k], 0, l);
    o.x = a[0] + dx * u; o.z = a[1] + dz * u;
    let fx = dx, fz = dz;
    const w = Math.min(4, this.len / 2), da = s, db = this.len - s;
    if (this.line.p.length > 2 || da < w || db < w) {
      const r = Math.min(1.5, w);
      if (u < r && k > 0) { const c = L.p[k - 1], m = L.s[k] - L.s[k - 1] || 1, f = 0.5 * (1 - u / r); fx = lerp(dx, (a[0] - c[0]) / m, f); fz = lerp(dz, (a[1] - c[1]) / m, f); }
      else if (l - u < r && k < L.p.length - 2) { const c = L.p[k + 2], m = L.s[k + 2] - L.s[k + 1] || 1, f = 0.5 * (1 - (l - u) / r); fx = lerp(dx, (c[0] - b[0]) / m, f); fz = lerp(dz, (c[1] - b[1]) / m, f); }
      const [end, d] = da < db ? [0, da] : [1, db];
      if (d < w && this.ends[end] === 'join') { const f = 1 - d / w; fx = lerp(fx, this.flow[end][0], f); fz = lerp(fz, this.flow[end][1], f); }
      const m = Math.hypot(fx, fz) || 1; fx /= m; fz /= m;
    }
    o.rx = -fz; o.rz = fx;
    const q = clamp(s / this.ds, 0, this.n - 1.001), j = Math.floor(q);
    o.y = lerp(this.base[j], this.base[j + 1], q - j);
    o.dip = this.dip(s);
    return o;
  }
  y(s: number) { const q = clamp(s / this.ds, 0, this.n - 1.001), j = Math.floor(q); return lerp(this.base[j], this.base[j + 1], q - j); }
  pt(s: number, off = 0): XZ { const a = this.at(s, tmp); return [a.x + a.rx * off, a.z + a.rz * off]; }

  get dips() { return this.spans.length > 0 || this.beyond.length > 0; }
  dipD(s: number) {
    let d = Infinity;
    for (const p of this.spans) { const v = Math.max(p.s0 - s, s - p.s1, 0); if (v < d) d = v; if (p.s0 > s + FALL) break; }
    for (const p of this.beyond) d = Math.min(d, Math.max(p.s0 - s, s - p.s1, 0));
    return d;
  }
  dip(s: number) {
    if (!this.dips) return 0;
    let d = this.dipD(s);
    for (let i = 1; i < this.spans.length && d > 0; i++) {
      const gap = this.spans[i].s0 - this.spans[i - 1].s1;
      if (s > this.spans[i - 1].s1 && s < this.spans[i].s0) d *= smooth(4, 20, gap);
    }
    return (TOP + this.lift - FLUSH) * (1 - smooth(0, FALL, d));
  }
  span(s: number, pad = 0) { for (const p of this.spans) { if (s > p.s0 - pad && s < p.s1 + pad) return p; if (p.s0 > s + pad) break; } return undefined; }
}
const tmp = mkAt();

const mphOf = (v: string | undefined) => { const n = parseFloat(v ?? ''); return Number.isFinite(n) ? (/mph/.test(v!) ? n : n / 1.609) : 0; };

export function lookOf(t: Record<string, string>, name: string): Look {
  const rw = t.railway ?? '', use = t.usage ?? '', svc = t.service ?? '', mph = mphOf(t.maxspeed);
  let grade: Grade;
  if (/disused|abandoned|razed/.test(rw) || t.disused === 'yes' || t.abandoned === 'yes') grade = 'dead';
  else if (svc && svc !== 'crossover') grade = 'siding';
  else if (use === 'industrial' || use === 'military') grade = 'siding';
  else if (use === 'branch' || (!use && /branch|short ?line/i.test(name))) grade = 'branch';
  else if (!use && /\b(spur|siding|yard|lead)\b/i.test(name)) grade = 'siding';
  else if (!use && mph && mph < 35) grade = 'branch';
  else grade = 'main';
  const rail = t['railway:rail'] ?? t['railway:track_ref'] ?? '';
  const tie = t['railway:tie'] ?? t['railway:sleeper'] ?? t['railway:sleepers'] ?? t.sleepers ?? '';
  return {
    grade, mph, operator: t.operator ?? '',
    welded: rail ? /contin|welded|cwr/i.test(rail) || (!/joint/i.test(rail) && grade === 'main') : grade === 'main',
    signalled: t['railway:ctc'] ? t['railway:ctc'] === 'yes' : grade === 'main',
    concrete: tie ? /concrete/i.test(tie) : false,
  };
}

const cur: { t: Track; s: number; dir: number } = { t: null!, s: 0, dir: 1 };
export function walk(c: Course, d: number) {
  let t = c.t, dir: number = c.dir, s = c.s + d * dir;
  for (let i = 0; i < 12 && (s < 0 || s > t.len); i++) {
    const k = s < 0 ? 0 : 1, n = t.next[k];
    if (!n) { s = clamp(s, 0, t.len); break; }
    const over = s < 0 ? -s : s - t.len, away = k ? dir : -dir;
    const fwd = n.end === 0 ? 1 : -1;
    s = n.end === 0 ? over : n.t.len - over; t = n.t; dir = fwd * (away > 0 ? 1 : -1);
  }
  cur.t = t; cur.s = s; cur.dir = dir;
  return cur;
}
export function along(c: Course, d: number, o: At = mkAt()): At {
  const w = walk(c, d);
  w.t.at(w.s, o);
  if (w.dir < 0) { o.rx = -o.rx; o.rz = -o.rz; }
  return o;
}

export class Net {
  M: Model;
  tracks: Track[] = [];
  turnouts: Turnout[] = [];
  diamonds: Diamond[] = [];
  chains: { links: { t: Track; dir: number }[]; len: number }[] = [];
  private byEdge = new Map<Edge, Track>();
  private idx = new Grid<{ t: Track; k: number }>(16);

  surveyed = false;

  private open: boolean;
  constructor(M: Model, open = false, owned?: { deck: Set<Street>; fill: Set<Street> }) {
    this.M = M; this.open = open;
    for (const st of M.L.streets) if (st.e.cls === 'rail' && !st.e.hidden && st.e.line.len > 0.5) {
      const t = new Track(this.tracks.length, st);
      t.wide = t.bridge && !!owned?.deck.has(st); t.shaped = !!owned?.fill.has(st);
      this.tracks.push(t); this.byEdge.set(st.e, t);
    }
    if (!this.tracks.length) return;
    this.surveyed = this.tracks.some((t) => t.id.startsWith('osm:'));
    for (const t of this.tracks) this.round(t);
    const found = this.connect();
    this.infer();
    for (const t of this.tracks) t.lift = LIFT[t.look.grade];
    for (const t of this.tracks) this.crossings(t);
    for (const t of this.tracks) this.carry(t);
    this.findDiamonds();
    for (const t of this.tracks) t.beyond = [];
    for (const t of this.tracks) this.carry(t);
    for (const t of this.tracks) this.level(t);
    if (open) for (const t of this.tracks) {
      if (!t.st.prof || t.bridge || t.shaped || [0, 1].some((k) => t.next[k]?.t.bridge)) continue;
      let high = 0;
      for (let s = 0; s <= t.e.line.len; s += 8) for (const u of [-2, 2]) { const [x, z] = t.e.line.pt(s, u); high = Math.max(high, M.L.deck(t.st, s) - M.t.at(x, z)); }
      t.bare = high < 0.5;
    }
    for (const f of found) this.turnout(f);
    if (open) this.openCurbs();
    for (const t of this.tracks) this.settle(t);
    this.index();
    for (const t of this.tracks) this.neighbours(t);
    for (const d of this.diamonds) this.levelDiamond(d);
  }

  near(x: number, z: number, r: number, skip?: Track) {
    const best = new Map<Track, [Track, number, number, number]>();
    for (const { t, k } of this.idx.near(x, z, r)) {
      if (t === skip) continue;
      const h = t.line.probe(k, x, z);
      if (h.d <= r && h.d < (best.get(t)?.[2] ?? Infinity)) best.set(t, [t, h.s, h.d, h.off]);
    }
    return [...best.values()].sort((a, b) => a[2] - b[2]);
  }
  private index() {
    for (const t of this.tracks) { const p = t.line.p; for (let k = 0; k < p.length - 1; k++) this.idx.add({ t, k }, p[k][0], p[k][1], p[k + 1][0], p[k + 1][1]); }
  }

  private round(t: Track) {
    const p = t.e.line.p;
    if (p.length < 3) return;
    const out: XZ[] = [p[0]];
    for (let i = 1; i < p.length - 1; i++) {
      const a = p[i - 1], b = p[i], c = p[i + 1], la = Math.hypot(b[0] - a[0], b[1] - a[1]), lc = Math.hypot(c[0] - b[0], c[1] - b[1]);
      const ux = (b[0] - a[0]) / la, uz = (b[1] - a[1]) / la, vx = (c[0] - b[0]) / lc, vz = (c[1] - b[1]) / lc;
      const ang = Math.acos(clamp(ux * vx + uz * vz, -1, 1));
      if (ang < 0.004 || ang > 1.2) { out.push(b); continue; }
      const r = Math.min(la * 0.45, lc * 0.45, 0.5 / Math.max(Math.sin(ang / 2) / 2, 1e-3), 40);
      const n = clamp(Math.ceil(ang / 0.012), 2, 12), A = [b[0] - ux * r, b[1] - uz * r], C = [b[0] + vx * r, b[1] + vz * r];
      for (let k = 0; k <= n; k++) { const f = k / n, w0 = (1 - f) ** 2, w1 = 2 * f * (1 - f), w2 = f * f; out.push([A[0] * w0 + b[0] * w1 + C[0] * w2, A[1] * w0 + b[1] * w1 + C[1] * w2]); }
    }
    out.push(p[p.length - 1]);
    this.setLine(t, out);
  }
  private setLine(t: Track, p: XZ[]) { t.line = new Line(p); t.len = t.line.len; }
  private sOf(t: Track, s: number) { return (s * t.len) / t.e.line.len; }

  private connect() {
    const found: { x: number; z: number; host: Course; branch: Link }[] = [];
    const arms = (n: Edge['a']) => n.edges.filter((e) => this.byEdge.has(e)).map((e): Link => ({ t: this.byEdge.get(e)!, end: e.a === n ? 0 : 1 }));
    const out = (l: Link): XZ => { const d = Math.min(12, l.t.len), p = l.t.line.pt(l.end ? l.t.len - d : d), q = l.t.line.pt(l.end ? l.t.len : 0), m = Math.hypot(p[0] - q[0], p[1] - q[1]); return [(p[0] - q[0]) / m, (p[1] - q[1]) / m]; };
    const dot = (a: XZ, b: XZ) => a[0] * b[0] + a[1] * b[1];
    const join = (a: Link, b: Link) => {
      a.t.next[a.end] = b; b.t.next[b.end] = a; a.t.ends[a.end] = b.t.ends[b.end] = 'join';
      const da = out({ ...a }), db = out(b), m = Math.hypot(db[0] - da[0], db[1] - da[1]) || 1, f: XZ = [(db[0] - da[0]) / m, (db[1] - da[1]) / m];
      a.t.flow[a.end] = a.end ? f : [-f[0], -f[1]];
      b.t.flow[b.end] = b.end ? [-f[0], -f[1]] : f;
    };
    const course = (l: Link): Course => ({ t: l.t, s: l.end ? l.t.len : 0, dir: l.end ? -1 : 1 });
    const seen = new Set<Edge['a']>(), b = this.M.input.bounds;
    for (const t of this.tracks) for (const n of [t.e.a, t.e.b]) {
      if (seen.has(n)) continue;
      seen.add(n);
      const A = arms(n);
      if (A.length === 2) {
        if (A[0].t !== A[1].t && dot(out(A[0]), out(A[1])) < -0.3) join(A[0], A[1]);
      } else if (A.length >= 3) {
        let best: [Link, Link] | null = null, sc = Infinity;
        for (let i = 0; i < A.length; i++) for (let j = i + 1; j < A.length; j++) {
          const d = dot(out(A[i]), out(A[j]));
          if (d > -0.7) continue;
          const v = d + (A[i].t.rank + A[j].t.rank) * 0.2;
          if (v < sc) { sc = v; best = [A[i], A[j]]; }
        }
        if (best) {
          join(best[0], best[1]);
          for (const l of A) {
            if (best.includes(l)) continue;
            const h = dot(out(l), out(best[0])) > 0 ? best[0] : best[1];
            if (dot(out(l), out(h)) < 0.7) continue;
            l.t.ends[l.end] = 'branch';
            found.push({ x: n.x, z: n.z, host: course(h), branch: l });
          }
        }
      } else {
        const l = A[0];
        if (n.edges.some((e) => e.hidden)) { l.t.ends[l.end] = 'hidden'; continue; }
        if (Math.min(n.x - b.minX, b.maxX - n.x, n.z - b.minZ, b.maxZ - n.z) < 25) { l.t.ends[l.end] = 'edge'; continue; }
        const h = this.M.g.near(n.x, n.z, 1.2, (e) => e !== l.t.e && this.byEdge.has(e)).find((q) => q.s > 2 && q.s < q.e.line.len - 2);
        if (h) {
          const d = dot(out(l), [h.dx, h.dz]);
          if (Math.abs(d) > 0.7) {
            const host = this.byEdge.get(h.e)!;
            l.t.ends[l.end] = 'branch';
            found.push({ x: h.x, z: h.z, host: { t: host, s: host.line.project(h.x, h.z)[0], dir: d > 0 ? 1 : -1 }, branch: l });
          }
        }
      }
    }
    return found;
  }

  private infer() {
    const tagged = (t: Track) => !!(t.tags.usage || t.tags.service || t.tags.railway === 'disused' || t.name);
    for (const t0 of this.tracks) {
      if (t0.chain >= 0) continue;
      let t = t0, k: 0 | 1 = 0;
      const guard = new Set([t]);
      while (t.next[k] && !guard.has(t.next[k]!.t)) { const n: Link = t.next[k]!; t = n.t; k = n.end ? 0 : 1; guard.add(t); }
      const c = { links: [] as { t: Track; dir: number }[], len: 0 }, ci = this.chains.length, first = t.ends[k];
      let dir = k === 0 ? 1 : -1, last: EndKind = 'stop';
      for (let q: Track | null = t; q && q.chain < 0;) {
        q.chain = ci; q.grain = t.seed; q.sense = dir as 1 | -1; q.off = dir > 0 ? c.len : c.len + q.len;
        c.links.push({ t: q, dir }); c.len += q.len;
        last = q.ends[dir > 0 ? 1 : 0];
        const n: Link | null = q.next[dir > 0 ? 1 : 0];
        q = n?.t ?? null; if (n) dir = n.end === 0 ? 1 : -1;
      }
      this.chains.push(c);
      const stub = (first === 'branch' && last === 'stop') || (last === 'branch' && first === 'stop') || ((first === 'stop' && last === 'stop') && c.len < 600) || (first === 'branch' && last === 'branch' && c.len < 1500);
      if (stub) for (const { t: q } of c.links) if (!tagged(q)) q.look = lookOf({ ...q.tags, service: 'siding' }, q.name);
      const known = c.links.find((l) => tagged(l.t))?.t;
      if (known) for (const { t: q } of c.links) if (!tagged(q)) { q.tags = { ...known.tags, ...q.tags }; q.look = { ...known.look }; q.name ||= known.name; }
      const op = c.links.find((l) => l.t.look.operator)?.t.look.operator;
      if (op) for (const { t: q } of c.links) q.look.operator ||= op;
    }
  }

  private crossings(t: Track) {
    if (t.bridge) return;
    const { L, t: ter } = this.M, e = t.e, raw: { s0: number; s1: number; kind: Span['kind']; skew: number; roads: Span['roads'] }[] = [];
    const skewOf = (o: Edge, x: number, z: number, s: number) => {
      const [, , dx, dz] = o.line.at(o.line.project(x, z)[0]), a = t.line.at(s), c = a[2] * dx + a[3] * dz, r = -a[3] * dx + a[2] * dz;
      return Math.abs(r) < 0.4 ? 0 : clamp(c / r, -1.6, 1.6);
    };
    const hits: ReturnType<typeof L.under> = [];
    for (const c of L.under(e)) if (!hits.some((h) => Math.abs(h.s - c.s) < 0.5 && h.e.cls === c.e.cls)) hits.push(c);
    const vis = t.st.vis ?? [[0, e.line.len] as [number, number]];
    const gaps: [number, number][] = [];
    let at = 0;
    for (const [a, b] of vis) { if (a - at > 0.3) gaps.push([at, a]); at = b; }
    if (e.line.len - at > 0.3) gaps.push([at, e.line.len]);
    const paved = ([a, b]: [number, number]) => {
      const band = (s: number) => { const [x, z] = e.line.pt(s), q = s > 0 && s < e.line.len ? L.band(x, z) : null; return !!q && raised(q.st); };
      let lo = a, hi = b;
      while (lo > a - 8 && (band(lo - 0.3) || band(lo - 0.8))) lo -= 0.3;
      while (hi < b + 8 && (band(hi + 0.3) || band(hi + 0.8))) hi += 0.3;
      const roads = hits.filter((c) => c.e.cls === 'drive' && c.s > a - 1 && c.s < b + 1).map((c) => ({ st: L.streets[c.e.i], s: this.sOf(t, c.s), x: c.x, z: c.z }));
      const r = roads[0];
      if (!r) {
        const n = a <= 0.3 ? t.next[0] : b >= e.line.len - 0.3 ? t.next[1] : null;
        if (n && L.under(n.t.e).some((c) => c.e.cls === 'drive' && (n.end ? n.t.e.line.len - c.s : c.s) < 30)) raw.push({ s0: this.sOf(t, lo), s1: this.sOf(t, hi), kind: 'road', roads: [], skew: 0 });
        return;
      }
      if (roads.every((q) => { const e = q.st.e, [, , dx, dz] = e.line.at(e.line.project(q.x, q.z)[0]), f = t.line.at(q.s); return Math.abs(dx * f[3] - dz * f[2]) < 0.25 || (e.tags.access === 'no' && e.rank <= 1); })) return;
      raw.push({ s0: this.sOf(t, lo), s1: this.sOf(t, hi), kind: 'road', roads, skew: r ? skewOf(r.st.e, r.x, r.z, r.s) : 0 });
    };
    gaps.forEach(paved);
    for (const c of hits) {
      if (c.e.cls !== 'walk' || c.e.layer < 0 || c.e.bridge) continue;
      const o = L.streets[c.e.i];
      if (L.deck(t.st, c.s) - (o.prof ? L.deck(o, c.e.line.project(c.x, c.z)[0]) : ter.at(c.x, c.z)) > 1) continue;
      if (!o.prof && !o.vis?.some(([m, n]) => { const q = c.e.line.project(c.x, c.z)[0]; return q > m - 1 && q < n + 1; })) continue;
      const s = this.sOf(t, c.s), sk = skewOf(c.e, c.x, c.z, s), h = Math.max(0.9, c.e.hw) * Math.sqrt(1 + sk * sk);
      raw.push({ s0: s - h, s1: s + h, kind: 'walk', roads: [], skew: sk });
    }
    for (const q of L.railX) if (q.st === t.st && !raw.some((r) => r.kind === 'road' && Math.abs(this.sOf(t, q.s) - (r.s0 + r.s1) / 2) < (r.s1 - r.s0) / 2 + 3) && !t.st.prof) {
      const s = this.sOf(t, q.s); raw.push({ s0: s - q.road.e.hw, s1: s + q.road.e.hw, kind: 'road', roads: [{ st: q.road, s, x: q.x, z: q.z }], skew: skewOf(q.road.e, q.x, q.z, s) });
    }
    for (const r of raw) this.fit(t, r);
    raw.sort((a, b) => a.s0 - b.s0);
    const merged: typeof raw = [];
    for (const r of raw) {
      const m = merged[merged.length - 1];
      if (m && r.s0 - m.s1 < (r.kind === 'road' && m.kind === 'road' ? 7 : 1.4)) {
        if (r.kind === 'road' && m.kind === 'walk') m.skew = r.skew;
        m.s1 = Math.max(m.s1, r.s1); m.roads.push(...r.roads); if (r.kind === 'road') m.kind = 'road';
      } else merged.push(r);
    }
    for (const r of merged) {
      const major = r.roads.some((q) => !q.st.minor && q.st.e.rank >= 3), big = r.roads.some((q) => q.st.e.rank >= 4);
      let guard: Guard | undefined;
      for (const q of r.roads) guard ??= this.guardAt(q.x, q.z);
      guard ??= t.look.grade === 'dead' || t.look.grade === 'siding' || !major ? { lights: false, gate: false, bell: false } : { lights: true, bell: true, gate: t.look.grade === 'main' || (big && t.look.mph >= 25) };
      t.spans.push({ ...r, s0: Math.max(0, r.s0), s1: Math.min(t.len, r.s1), guard, roads: r.roads });
    }
  }
  private carry(t: Track) {
    for (const k of [0, 1] as const) {
      let n = t.next[k], d = 0;
      for (let i = 0; n && d < FALL + 7 && i < 6; i++) {
        const q = n.t, away = (s: number) => d + (n!.end ? q.len - s : s), here = (v: number) => (k ? t.len + v : -v);
        for (const p of q.spans) {
          const a = Math.min(away(p.s0), away(p.s1)), b = Math.max(away(p.s0), away(p.s1));
          if (a > FALL + 7) continue;
          const own = t.spans[k ? t.spans.length - 1 : 0], gap = own ? (k ? t.len - own.s1 : own.s0) : Infinity;
          if (own && gap + a < 7 && (own.kind === p.kind || gap + a < 1.6)) { if (k) own.s1 = t.len; else own.s0 = 0; }
          t.beyond.push({ s0: Math.min(here(a), here(b)), s1: Math.max(here(a), here(b)) });
        }
        d += q.len; n = q.next[n.end ? 0 : 1];
      }
    }
  }

  private fit(t: Track, r: { s0: number; s1: number; kind: Span['kind']; skew: number; roads: Span['roads'] }) {
    const slant = Math.abs(r.skew), reach = 1 + Math.min(3, slant * 1.5), a = Math.max(0, r.s0 - reach), b = Math.min(t.len, r.s1 + reach), step = 0.25, road = r.kind === 'road';
    const mid = (r.s0 + r.s1) / 2, starts = r.roads.length ? r.roads.map((q) => q.s) : r.s0 <= 0.01 ? [0.1, mid] : r.s1 >= t.len - 0.01 ? [t.len - 0.1, mid] : [mid];
    const ends = (u: number) => {
      const q = (s: number) => paving(this.M, ...t.line.pt(s, u));
      const on = (s: number) => { const v = q(s); return !!v && v.e.cls === (road ? 'drive' : 'walk'); };
      let lo = Infinity, hi = -Infinity;
      for (const c0 of starts) {
        const c = [0, 0.5, -0.5, 1, -1].map((o) => c0 + o).find((s) => s >= 0 && s <= t.len && on(s));
        if (c === undefined) continue;
        const walkOut = (d: number, end: number) => { let last = c; for (let s = c; (end - s) * d >= 0 && (s - last) * d < (road ? 3 : 0.8); s += d * step) if (on(s)) last = s; return last; };
        lo = Math.min(lo, walkOut(-1, a)); hi = Math.max(hi, walkOut(1, b));
      }
      if (lo > hi) return null;
      const edge = (s: number, d: number) => {
        let x = s, y = s + d * step;
        for (let i = 0; i < 4; i++) { const m = (x + y) / 2; if (on(m)) x = m; else y = m; }
        if (!road) return y;
        let curb = 0;
        for (const o of [0.1, 0.3, 0.55]) { const c = this.M.L.band(...t.line.pt(y + d * o, u)); if (c && (curb = sideW(c.st.side[0]) || sideW(c.st.side[1]))) break; }
        const most = Math.min(4.5, curb * Math.min(2, Math.hypot(1, slant)) + 0.25);
        for (let k = 0; curb && k < most && (q(y + d * 0.1) === 0 || q(y + d * 0.35) === 0); k += 0.1) y += d * 0.1;
        return y;
      };
      return [lo - a < step ? lo : edge(lo, -1), b - hi < step ? hi : edge(hi, 1)];
    };
    const c = ends(0), l = ends(-GAUGE), h = ends(GAUGE), ref = c ?? l ?? h;
    if (!ref) return;
    const give = GAUGE * slant + 0.4, all = [c, l, h].filter((e): e is number[] => !!e);
    const e0 = Math.min(...all.map((e) => Math.max(e[0], ref[0] - give))), e1 = Math.max(...all.map((e) => Math.min(e[1], ref[1] + give)));
    const pad = road ? 0.1 : 0.05;
    r.s0 = e0 <= 0.3 && t.next[0] ? 0 : Math.max(0, e0 - pad);
    r.s1 = e1 >= t.len - 0.3 && t.next[1] ? t.len : Math.min(t.len, e1 + pad);
  }

  private openCurbs() {
    const L = this.M.L, half = PANEL + 0.35;
    const runs = (along: Line, line: Line, a: number, b: number, off: (s: number) => number, w: number) => {
      const out: [number, number][] = [];
      let from = NaN;
      for (let s = a; s <= b + 0.2; s += 0.2) {
        const q = Math.min(s, b), o = off(q), d = Math.sign(o) || 1;
        const inside = s <= b + 0.01 && [0, w].some((k) => {
          const [x, z] = line.pt(q, o + d * k), h = along.probeAll(x, z, pass);
          const extra = w > 1 ? half + 0.3 : half;
          return h.d < extra;
        });
        if (inside && isNaN(from)) from = Math.max(a, q - 0.1);
        if (!inside && !isNaN(from)) { out.push([from, q]); from = NaN; }
      }
      if (!isNaN(from)) out.push([from, b]);
      return out;
    };
    for (const t of this.tracks) for (const sp of t.spans) {
      const [x0, z0] = t.line.pt((sp.s0 + sp.s1) / 2), k = t.e.line.len / t.len;
      if (t.st.prof && L.deck(t.st, ((sp.s0 + sp.s1) / 2) * k) - this.M.t.at(x0, z0) < 0.5) {
        const pad = 2 + 2 * Math.abs(sp.skew);
        (t.st.level ??= []).push([Math.max(0, sp.s0 * k - pad), Math.min(t.e.line.len, sp.s1 * k + pad)]);
      }
      const mid = (sp.s0 + sp.s1) / 2, [x, z] = t.line.pt(mid), R = (sp.s1 - sp.s0) / 2 + 4, along = new Line(t.line.slice(Math.max(0, sp.s0 - 2), Math.min(t.len, sp.s1 + 2)));
      for (const h of this.M.g.near(x, z, R + 14, (e) => e.cls === 'drive' && !e.hidden)) {
        const st = L.streets[h.e.i];
        if (!st || st.prof) continue;
        const a = Math.max(st.end[0].trim, h.s - R - h.e.hw - 6), b = Math.min(h.e.line.len - st.end[1].trim, h.s + R + h.e.hw + 6);
        if (b - a < 0.3) continue;
        for (const side of [0, 1]) {
          const sd = st.side[side], d = side ? 1 : -1;
          if (!sd.curb) continue;
          for (const [s0, s1] of runs(along, h.e.line, a, b, (s) => d * hwAt(st, s), sideW(sd))) {
            if (s1 - s0 > 30 || (st.shared && isShared(st, (s0 + s1) / 2, side))) continue;
            st.cuts.push({ s0, s1, side, depth: 1, gap: true });
          }
        }
      }
      const corners = new Set<Corner>();
      for (const j of L.jGrid.near(x, z, R)) if (j.y === undefined) for (const c of j.corners) if (c.sa.curb || c.sb.curb) corners.add(c);
      for (const c of corners) {
        if (along.project(...c.line.pt(c.line.len / 2))[1] > c.line.len / 2 + 8) continue;
        for (const [s0, s1] of runs(along, c.line, 0, c.line.len, () => -1e-6, Math.max(CURB_W, sideW(c.sa), sideW(c.sb)))) openCorner(L, c, s0, s1);
      }
    }
  }
  private guards?: { at: XZ; g: Guard }[];
  private guardAt(x: number, z: number) {
    this.guards ??= this.M.input.props.filter((p) => p?.at && (p.kind === 'level_crossing' || p.tags?.railway === 'level_crossing') && (p.tags?.['crossing:light'] || p.tags?.['crossing:barrier'])).map((p) => {
      const t = p.tags!, gate = !!t['crossing:barrier'] && t['crossing:barrier'] !== 'no', lights = gate || t['crossing:light'] === 'yes';
      return { at: p.at, g: { lights, gate, bell: t['crossing:bell'] ? t['crossing:bell'] === 'yes' : lights } };
    });
    return this.guards.find((q) => Math.hypot(q.at[0] - x, q.at[1] - z) < 4)?.g ?? (this.surveyed ? knownGuard(x, z) : undefined);
  }

  private findDiamonds() {
    for (const a of this.tracks) for (const c of this.M.L.under(a.e)) {
      const b = this.byEdge.get(c.e);
      if (!b || b.i <= a.i || a.bridge !== b.bridge) continue;
      const sb = b.e.line.project(c.x, c.z)[0], u = a.e.line.at(c.s), v = b.e.line.at(sb), sin = Math.abs(u[2] * v[3] - u[3] * v[2]);
      if (sin < 0.25 || Math.abs(this.M.L.deck(a.st, c.s) - this.M.L.deck(b.st, sb)) > 1) continue;
      if (this.diamonds.some((d) => Math.hypot(d.x - c.x, d.z - c.z) < 3)) continue;
      const [hi, lo] = a.rank <= b.rank ? [a, b] : [b, a];
      const d: Diamond = { x: c.x, z: c.z, a: hi, b: lo, sa: hi.line.project(c.x, c.z)[0], sb: lo.line.project(c.x, c.z)[0], reach: 1.5 / sin + (1.3 * Math.sqrt(1 - sin * sin)) / sin };
      this.diamonds.push(d);
      hi.diamonds.push({ d, s: d.sa, low: false }); lo.diamonds.push({ d, s: d.sb, low: true });
    }
  }

  private level(t: Track) {
    const { L, t: ter } = this.M, n = (t.n = Math.max(2, Math.ceil(t.len / STEP) + 1)), ds = (t.ds = t.len / (n - 1));
    const raw = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const s = i * ds, [x, z, dx, dz] = t.line.at(s);
      if (t.bridge) { raw[i] = L.deck(t.st, s); continue; }
      const g = ter.at(x, z), hi = Math.max(g, ter.at(x - dz * 1.2, z + dx * 1.2), ter.at(x + dz * 1.2, z - dx * 1.2));
      raw[i] = Math.max(t.st.prof ? L.deck(t.st, s) : g, Math.min(hi, g + 0.3));
      if (t.st.prof && L.deck(t.st, s) - g > 0.4) raw[i] = L.deck(t.st, s);
    }
    t.base = raw.slice();
    if (t.bridge) return;
    if (n >= 5) for (let pass = 0; pass < 2; pass++) {
      const src = t.base.slice();
      for (let i = 1; i < n - 1; i++) {
        const w = Math.min(6, i, n - 1 - i);
        let sum = 0;
        for (let k = -w; k <= w; k++) sum += src[i + k];
        t.base[i] = clamp(sum / (2 * w + 1), raw[i] - 0.04, raw[i] + RAIL_H);
      }
    }
    const want = new Float32Array(n).fill(NaN), pull = new Float32Array(n);
    for (const sp of t.spans) {
      const i0 = Math.max(0, Math.floor(sp.s0 / ds)), i1 = Math.min(n - 1, Math.ceil(sp.s1 / ds)), w = Math.ceil(FALL / ds), need: number[] = [];
      for (let i = i0; i <= i1; i++) {
        const [x, z, dx, dz] = t.line.at(clamp(i * ds, sp.s0, sp.s1));
        let y = ter.at(x, z);
        for (const u of [-GAUGE, 0, GAUGE]) y = Math.max(y, ter.at(x - dz * u, z + dx * u) + (u ? -0.02 : 0) + rise(this.M, x - dz * u, z + dx * u));
        need.push(y);
      }
      for (let i = Math.max(0, i0 - w); i <= Math.min(n - 1, i1 + w); i++) {
        const j = clamp(i, i0, i1), k = 1 - smooth(0, w, Math.abs(i - j));
        if (k > pull[i]) { pull[i] = k; want[i] = need[j - i0]; }
      }
    }
    for (let i = 0; i < n; i++) if (pull[i] > 0) t.base[i] = lerp(t.base[i], want[i], pull[i]);
  }
  private settle(t: Track) {
    for (const k of [0, 1] as const) {
      const n = t.next[k];
      if (!n || t.bridge) continue;
      const mine = t.base[k ? t.n - 1 : 0], theirs = n.t.base[n.end ? n.t.n - 1 : 0];
      if (Math.abs(mine - theirs) < 1e-3) continue;
      const to = n.t.bridge ? theirs : (mine + theirs) / 2;
      (this.pins ??= new Map()).set(t, [...(this.pins.get(t) ?? []), [k, to - mine]]);
    }
    if (t.i === this.tracks.length - 1 && this.pins) for (const [q, list] of this.pins) for (const [k, d] of list) {
      const w = Math.min(q.n - 1, 20);
      for (let i = 0; i < w; i++) q.base[k ? q.n - 1 - i : i] += d * (1 - smooth(0, w, i));
    }
  }
  private pins?: Map<Track, [number, number][]>;

  private turnout(f: { x: number; z: number; host: Course; branch: Link }) {
    const B = f.branch.t, flip = f.branch.end === 1;
    if (B.len < 14 || reachOf(f.host) < 14) { B.ends[f.branch.end] = 'stop'; return; }
    const H = f.host, a = mkAt();
    const mapped = (d: number) => B.line.pt(flip ? B.len - d : d);
    const lim = Math.min(B.len * (B.ends[flip ? 0 : 1] === 'branch' ? 0.48 : 0.9), 110, reachOf(H));
    const offAt = (d: number) => {
      along(H, d, a);
      let q = d, p = mapped(q);
      for (let i = 0; i < 3; i++) { q = clamp(q - ((p[0] - a.x) * a.rz - (p[1] - a.z) * a.rx), 0, B.len); p = mapped(q); }
      return { o: (p[0] - a.x) * a.rx + (p[1] - a.z) * a.rz, q };
    };
    const probe = [lim, lim * 0.7, lim * 0.4, Math.min(lim, 20)].map((d) => offAt(d).o);
    const side = Math.sign(probe.find((o) => Math.abs(o) > 0.3) ?? 0);
    if (!side) { B.ends[f.branch.end] = 'stop'; return; }
    const grade = H.t.look.grade;
    let Ld = lim;
    const most = grade === 'main' ? 70 : 50;
    for (let d = 24; d < lim; d += 2) if (side * offAt(d).o > 1.9 && d >= Math.min(most * 0.6, lim)) { Ld = Math.min(lim, d + 14, most + 10); break; }
    Ld = Math.min(Ld, lim);
    const end = offAt(Ld), pre = offAt(Math.max(0, Ld - 6)), oE = Math.max(end.o * side, 0.2), slope = clamp(((end.o - pre.o) * side) / 6, 0, 0.3);
    const lead = (d: number) => { const u = d / Ld, m = slope * Ld; return Math.max(0, oE * (3 * u * u - 2 * u ** 3) + m * (u ** 3 - u * u)); };
    const real = (d: number) => { const o = lead(d) * side; return d > Ld * 0.7 ? lerp(o, offAt(d).o, smooth(Ld * 0.7, Ld, d)) : o; };
    const pts: XZ[] = [];
    const N = Math.ceil(Ld / 1.5);
    for (let i = 0; i <= N; i++) { const d = (Ld * i) / N, o = i === 0 ? 0 : real(d); along(H, d, a); pts.push([a.x + a.rx * o, a.z + a.rz * o]); }
    const rest = flip ? B.line.p.filter((_, i) => B.len - B.line.s[i] > end.q + 0.5).reverse() : B.line.p.filter((_, i) => B.line.s[i] > end.q + 0.5);
    let all = [...pts, ...rest];
    if (all.length === pts.length) all.push(mapped(B.len));
    const old = B.len;
    if (flip) all = all.reverse();
    this.setLine(B, all);
    const k = B.len / old;
    for (const sp of B.spans) { sp.s0 *= k; sp.s1 = Math.min(B.len, sp.s1 * k); sp.roads.forEach((r) => (r.s *= k)); this.fit(B, sp); }
    for (const d of B.diamonds) d.s = B.line.project(d.d.x, d.d.z)[0];
    const C = this.chains[B.chain];
    if (C.links.length === 1) { B.off = B.sense > 0 ? 0 : B.len; C.len = B.len; }
    this.level(B);

    const C0: Course = { t: B, s: flip ? B.len : 0, dir: flip ? -1 : 1 };
    const reach = Math.floor(Math.min(120, reachOf(C0), reachOf(H)));
    const sep = new Float32Array(reach + 1), onB = new Float32Array(reach + 1), b = mkAt();
    let frog = 0, clear = 0;
    for (let d = 0; d <= reach; d++) {
      along(H, d, a);
      let q = d ? onB[d - 1] + 1 : 0;
      for (let i = 0; i < 4; i++) { along(C0, q, b); q = Math.max(0, q - ((b.x - a.x) * a.rz - (b.z - a.z) * a.rx)); }
      along(C0, q, b);
      sep[d] = Math.max(0, side * ((b.x - a.x) * a.rx + (b.z - a.z) * a.rz)); onB[d] = q;
      if (!frog && d && sep[d] >= 2 * GAUGE) frog = d - 1 + (2 * GAUGE - sep[d - 1]) / Math.max(1e-4, sep[d] - sep[d - 1]);
      if (!clear && sep[d] >= 2.75) clear = d;
    }
    if (!frog) frog = reach;
    if (!clear) clear = reach;
    const T: Turnout = { x: pts[0][0], z: pts[0][1], host: H, branch: C0, side, frog, clear, clearB: onB[clear], blade: clamp(frog * 0.3, 3.5, 9), sep, onB, powered: H.t.look.signalled && !(this.surveyed && HAND.some(([x, z]) => Math.hypot(x - f.x, z - f.z) < 15)) };
    B.turn[f.branch.end] = T;
    B.laps.push({ t: T, s0: flip ? B.len - T.clearB : 0, s1: flip ? B.len : T.clearB, host: false });
    for (let d = 0; d < clear - 0.01;) {
      const w = walk(H, d + 0.005), t = w.t, left = w.dir > 0 ? t.len - w.s : w.s, run = Math.min(left + 0.005, clear - d);
      const p = walk(H, d).s, q = clamp(p + w.dir * run, 0, t.len);
      t.laps.push({ t: T, s0: Math.min(p, q), s1: Math.max(p, q), host: true });
      d += Math.max(run, 0.01);
    }
    const fade = T.clearB + 30;
    for (let i = 0; i < B.n; i++) {
      const q = flip ? B.len - i * B.ds : i * B.ds;
      if (q > fade) continue;
      let d = 0; while (d < reach && onB[d] < q) d++;
      along(H, q > onB[reach] ? reach + q - onB[reach] : d, a);
      B.base[i] = lerp(a.y + cur.t.lift - B.lift, B.base[i], smooth(T.clearB, fade, q));
    }
    this.turnouts.push(T);
  }

  private levelDiamond(d: Diamond) {
    const y = Math.max(d.a.y(d.sa) + d.a.lift, d.b.y(d.sb) + d.b.lift);
    for (const [t, s] of [[d.a, d.sa], [d.b, d.sb]] as const) {
      if (t.bridge) continue;
      const dy = y - t.lift - t.y(s);
      for (let i = 0; i < t.n; i++) t.base[i] += dy * (1 - smooth(d.reach, d.reach + 30, Math.abs(i * t.ds - s)));
    }
  }

  private neighbours(t: Track) {
    const a = mkAt(), p = t.line.p;
    let any = false;
    for (let k = 0; k < p.length - 1 && !any; k++) {
      const x0 = Math.min(p[k][0], p[k + 1][0]) - 9, x1 = Math.max(p[k][0], p[k + 1][0]) + 9, z0 = Math.min(p[k][1], p[k + 1][1]) - 9, z1 = Math.max(p[k][1], p[k + 1][1]) + 9;
      any = this.idx.box(x0, z0, x1, z1).some((q) => q.t !== t && q.t.chain !== t.chain);
    }
    if (!any) return;
    t.room = new Float32Array(t.n * 2); t.under = new Uint8Array(t.n * 2);
    for (let i = 0; i < t.n; i++) {
      t.at(i * t.ds, a);
      for (const [o, s, d] of this.near(a.x, a.z, 8.5, t)) {
        if (o.chain === t.chain || (o.bridge !== t.bridge && !t.laps.length)) continue;
        const [x, z, dx, dz] = o.line.at(s);
        if (Math.abs(dx * a.rz - dz * a.rx) < 0.8 || Math.abs(o.y(s) - a.y) > 1.5) continue;
        const before = (s <= 0.01 || s >= o.len - 0.01) && Math.abs((x - a.x) * a.rz - (z - a.z) * a.rx) > 0.5;
        if (before && (o.ends[s <= 0.01 ? 0 : 1] !== 'join' || Math.abs((x - a.x) * a.rz - (z - a.z) * a.rx) > 2.5)) continue;
        let lat = (x - a.x) * a.rx + (z - a.z) * a.rz;
        if (Math.abs(lat) < 1) for (const T of [...t.turn, ...o.turn]) if (T && ((T.branch.t === t && T.host.t.chain === o.chain) || (T.branch.t === o && T.host.t.chain === t.chain))) {
          lat = Math.max(0.01, Math.abs(lat)) * (T.branch.t === t ? -T.side * T.branch.dir : T.side * T.host.dir * T.host.t.sense * t.sense);
        }
        const j = i * 2 + (lat > 0 ? 1 : 0);
        if (t.room[j] && t.room[j] < d) continue;
        const lap = t.laps.find((l) => !l.host && (l.t.host.t === o || l.t.host.t.chain === o.chain));
        t.room[j] = Math.max(0.01, Math.abs(lat));
        t.under[j] = lap ? 1 : o.laps.some((l) => !l.host && l.t.host.t.chain === t.chain) ? 0 : o.rank < t.rank || (o.rank === t.rank && o.chain < t.chain) ? 1 : 0;
      }
    }
  }
}

const raised = (st: Street) => !!st.prof || !!st.side.some((q) => q.walk || q.verge);
const pass = { s: 0, d: 0, off: 0 };

export function rise(M: Model, x: number, z: number) {
  const q = paving(M, x, z), g = M.t.at(x, z), L = M.L;
  if (q === 0) {
    const b = L.band(x, z)!;
    return b.st.prof ? L.deck(b.st, b.s) - g + CURB_H : 0;
  }
  if (q?.prof) return Math.max(0, L.deck(q, q.e.line.project(x, z)[0]) - g);
  return 0;
}

export function paving(M: Model, x: number, z: number): Street | 0 | undefined {
  const L = M.L, g = M.t.at(x, z);
  for (const j of L.jGrid.at(x, z)) if ((j.y === undefined || j.y - g < 0.8) && inRing(j.ring, x, z)) return j.arms[0].st;
  let walk: Street | undefined;
  for (const c of L.cover.at(x, z)) {
    const st = c.st, e = st.e;
    if (e.cls === 'rail' || e.hidden) continue;
    const h = e.line.probe(c.k, x, z, hit);
    if (st.prof && L.deck(st, h.s) - g > 0.8) continue;
    if (e.cls === 'drive') { if (h.d < hwAt(st, h.s) && h.s >= st.end[0].trim - 0.01 && h.s <= e.line.len - st.end[1].trim + 0.01) return st; }
    else if (h.d <= e.hw && (seen(st, h.s) || st.vis?.some(([a, b]) => h.s > a - 1 && h.s < b + 1))) walk ??= st;
  }
  if (L.band(x, z)) return 0;
  return walk;
}
const hit = { s: 0, d: 0, off: 0 };

export function reachOf(c: Course, cap = 400) {
  let t = c.t, dir: number = c.dir, d = dir > 0 ? t.len - c.s : c.s;
  while (d < cap) { const n = t.next[dir > 0 ? 1 : 0]; if (!n) return d; t = n.t; dir = n.end ? -1 : 1; d += t.len; }
  return d;
}
