
import type { Bounds, XZ } from '../../../core/data.ts';
import type { Zone } from '../areas.ts';
import type { Model } from '../model.ts';
import { surf } from '../surfaces.ts';
import { Grid, PolyIndex, area, cellKey, bbox, clamp, dist, inRing, lerp, segDist, smooth } from '../util.ts';
import { Cutters, Shape, crosses, hits, isXZ, ringOf, signed, triangles } from './water-channel-geom.ts';
import type { Channel, ChannelKind, Edge } from './water-channel-api.ts';
import { Works } from './water-channel-works.ts';
import { CHANNELS } from './water-channels/index.ts';
import type { Body, Seg, Waters } from './water-site.ts';

const KINDS: ChannelKind[] = ['creek', 'canal', 'pond', 'pool'];
const EDGES: Record<Edge, { keep: number; run: number; slow: number; hard: number }> = {
  natural: { keep: 0, run: 0, slow: 0.4, hard: 0 },
  mown: { keep: 0, run: -0.7, slow: 0.45, hard: 0 },
  stone: { keep: 0.6, run: 1.2, slow: 0.6, hard: 1 },
  sheet: { keep: 0.85, run: 0.6, slow: 0.7, hard: 1 },
  concrete: { keep: 0.85, run: 0.6, slow: 0.7, hard: 1 },
};
const SPEED: Record<ChannelKind, number> = { creek: 0.3, canal: 0.2, pond: 0, pool: 0 };
export const MAX_SPEED = 1.5, MAX_DEPTH = 3;
export const CALM = 0.3;
const BLEND = 4;
const FAR = 16;

const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const opt = (v: unknown, lo: number, hi = Infinity) => v === undefined || (num(v) && v >= lo && v <= hi);
const line = (l: unknown): l is XZ[] => Array.isArray(l) && l.length >= 2 && l.every(isXZ);
const list = (l: unknown) => l === undefined || Array.isArray(l);

export function invalid(c: Channel): string | null {
  if (!c || typeof c !== 'object') return 'not an object';
  if (typeof c.id !== 'string' || !c.id) return 'missing id';
  if (c.mode !== undefined && c.mode !== 'water') {
    if (c.mode !== 'clear' && c.mode !== 'bare') return `unknown mode ${c.mode}`;
    const r = ringOf(c.replaces);
    if (!r) return `${c.mode} needs a valid replaces`;
    return crosses([r]) ? 'replaces crosses itself' : null;
  }
  if (!Array.isArray(c.outline) || !c.outline.length) return 'missing outline';
  const rings = c.outline.map(ringOf);
  if (rings.some((r) => !r)) return 'malformed outline ring';
  const poly = rings as XZ[][];
  if (crosses(poly)) return 'outline crosses itself';
  for (let i = 1; i < poly.length; i++) if (!poly[i].every(([x, z]) => inRing(poly[0], x, z))) return `island ${i} lies outside the outline`;
  if (c.replaces !== undefined) {
    const r = ringOf(c.replaces);
    if (!r) return 'malformed replaces';
    if (crosses([r])) return 'replaces crosses itself';
  }
  if (c.kind !== undefined && !KINDS.includes(c.kind)) return `unknown kind ${c.kind}`;
  if (c.edge !== undefined && !Object.hasOwn(EDGES, c.edge)) return `unknown edge ${c.edge}`;
  if (!opt(c.extend, 0, 5)) return 'extend out of range';
  if (!Array.isArray(c.course) || c.course.length < 2) return 'course needs two stations';
  for (const [i, s] of c.course.entries()) {
    if (!s || !isXZ(s.at) || !num(s.level)) return `station ${i} malformed`;
    if (!opt(s.depth, 0) || !opt(s.speed, 0) || !opt(s.rough, 0, 1)) return `station ${i} out of range`;
    if (i && dist(s.at, c.course[i - 1].at) < 0.05) return `station ${i} repeats the one before`;
    if (i > 1) {
      const a = c.course[i - 2].at, b = c.course[i - 1].at, l0 = dist(a, b), l1 = dist(b, s.at);
      if (((b[0] - a[0]) * (s.at[0] - b[0]) + (b[1] - a[1]) * (s.at[1] - b[1])) / (l0 * l1) < -0.7) return `course folds back at station ${i - 1}`;
    }
  }
  if (!list(c.edges) || !list(c.steps) || !list(c.rocks) || !list(c.covers)) return 'malformed list';
  for (const e of c.edges ?? []) if (!e || !line(e.line) || !Object.hasOwn(EDGES, e.edge)) return 'malformed edges entry';
  for (const s of c.steps ?? []) if (!s || !line(s.line) || !['weir', 'step', 'riffle'].includes(s.kind) || !num(s.drop) || s.drop < 0 || !opt(s.run, 0)) return 'malformed step';
  for (const r of c.rocks ?? []) if (!r || !isXZ(r.at) || !num(r.r) || r.r <= 0 || !num(r.top)) return 'malformed rock';
  for (const k of c.covers ?? []) if (!k || !ringOf(k.outline) || !num(k.under) || !num(k.top) || k.top < k.under) return 'malformed cover';
  const want = Math.abs(area(poly[0])) - poly.slice(1).reduce((s, r) => s + Math.abs(area(r)), 0);
  const got = triangles(poly).reduce((s, t) => s + signed(t), 0);
  if (Math.abs(got - want) > Math.max(0.05, want * 0.01)) return 'outline cannot be filled';
  return null;
}

export interface Along { s: number; level: number; depth: number; speed: number; rough: number; dx: number; dz: number }

export class Course {
  p: XZ[]; t: XZ[]; d: XZ[]; s: number[]; len: number;
  v: { level: number; depth: number; speed: number; rough: number }[];
  private grid = new Grid<number>(16);

  constructor(c: Channel, kind: ChannelKind, pad: number) {
    const p = (this.p = c.course.map((q) => [q.at[0], q.at[1]] as XZ)), n = p.length;
    this.s = [0]; this.d = [];
    for (let i = 0; i < n - 1; i++) {
      const l = dist(p[i], p[i + 1]);
      this.d.push([(p[i + 1][0] - p[i][0]) / l, (p[i + 1][1] - p[i][1]) / l]);
      this.s.push(this.s[i] + l);
      this.grid.addB(i, bbox([p[i], p[i + 1]]), pad);
    }
    this.len = this.s[n - 1];
    this.t = p.map((_, i) => {
      const a = this.d[Math.max(0, i - 1)], b = this.d[Math.min(n - 2, i)], x = a[0] + b[0], z = a[1] + b[1], l = Math.hypot(x, z);
      return [x / l, z / l] as XZ;
    });
    const fall = (i: number) => (i < 0 || i >= n - 1 ? null : Math.max(0, (c.course[i].level - c.course[i + 1].level) / (this.s[i + 1] - this.s[i])));
    this.v = c.course.map((q, i) => {
      const a = fall(i - 1), b = fall(i), slope = Math.min(0.05, ((a ?? b!) + (b ?? a!)) / 2);
      const depth = clamp(q.depth ?? 0.5, 0.05, MAX_DEPTH);
      const speed = Math.min(MAX_SPEED, q.speed ?? SPEED[kind] * (1 + slope * 60));
      const fr = speed / Math.sqrt(9.81 * depth);
      const rough = q.rough ?? (speed > 0 ? clamp(CALM + (fr - 0.14) * 1.4, 0.1, 1) : CALM);
      return { level: q.level, depth, speed, rough };
    });
  }

  private within(k: number, x: number, z: number): number | null {
    const A = this.p[k], B = this.p[k + 1], ta = this.t[k], tb = this.t[k + 1];
    const qx = x - A[0], qz = z - A[1], c0 = qx * ta[0] + qz * ta[1], e = (x - B[0]) * tb[0] + (z - B[1]) * tb[1];
    if (c0 < 0) return k === 0 ? 0 : null;
    if (e > 0) return k === this.d.length - 1 ? 1 : null;
    const Dx = B[0] - A[0], Dz = B[1] - A[1], Ex = tb[0] - ta[0], Ez = tb[1] - ta[1];
    const c1 = qx * Ex + qz * Ez - (Dx * ta[0] + Dz * ta[1]), c2 = -(Dx * Ex + Dz * Ez);
    if (Math.abs(c2) < 1e-9) return clamp(-c0 / c1, 0, 1);
    const disc = Math.sqrt(Math.max(0, c1 * c1 - 4 * c2 * c0));
    const u = (2 * c0) / (-c1 + (c1 < 0 ? disc : -disc));
    return clamp(Number.isFinite(u) ? u : c0 / (c0 - e), 0, 1);
  }

  bands(x: number, z: number) {
    const near = this.grid.at(x, z);
    return near.length ? near : this.d.map((_, i) => i);
  }

  at(x: number, z: number, o: Along = { s: 0, level: 0, depth: 0, speed: 0, rough: 0, dx: 1, dz: 0 }): Along {
    let k = 0, best = Infinity;
    for (const i of this.bands(x, z)) { const d = segDist(x, z, this.p[i], this.p[i + 1]); if (d < best) { best = d; k = i; } }
    let u = this.within(k, x, z);
    for (let j = 1; u === null && j <= 3; j++) for (const i of [k - j, k + j]) {
      if (u !== null || i < 0 || i >= this.d.length) continue;
      u = this.within(i, x, z);
      if (u !== null) k = i;
    }
    if (u === null) {
      const A = this.p[k], ta = this.t[k];
      u = (x - A[0]) * ta[0] + (z - A[1]) * ta[1] < 0 ? 0 : 1;
    }
    const a = this.v[k], b = this.v[k + 1], ta = this.t[k], tb = this.t[k + 1];
    o.s = lerp(this.s[k], this.s[k + 1], u);
    o.level = lerp(a.level, b.level, u); o.depth = lerp(a.depth, b.depth, u); o.speed = lerp(a.speed, b.speed, u); o.rough = lerp(a.rough, b.rough, u);
    const dx = lerp(ta[0], tb[0], u), dz = lerp(ta[1], tb[1], u), l = Math.hypot(dx, dz) || 1;
    o.dx = dx / l; o.dz = dz / l;
    return o;
  }
}

export interface Shore {
  ax: number; az: number; bx: number; bz: number; dx: number; dz: number; nx: number; nz: number; len: number;
  edge: Edge;
  m0: XZ; m1: XZ;
  join?: Body;
  seam?: Sample;
}
export interface Sample { depth: number; fx: number; fz: number; hard: number; rough: number; foam: number }

const isHard = (e: string) => (e === 'natural' || e === 'mown' ? 0 : 1);

export class Reach {
  c: Channel; kind: ChannelKind; edge: Edge; extend: number;
  shape: Shape; gone: Shape; course: Course; body!: Body;
  width: number;
  works?: Works;
  shores: Shore[] = [];
  private shore = new Grid<Shore>(8);
  private joins = new Grid<Shore>(8);
  private cells = new Map<number, { near: Shore[]; joins: Shore[] }>();
  private o: Along = { s: 0, level: 0, depth: 0, speed: 0, rough: 0, dx: 1, dz: 0 };

  constructor(c: Channel) {
    this.c = c; this.kind = c.kind ?? 'creek'; this.edge = c.edge ?? 'natural'; this.extend = c.extend ?? 0.3;
    const poly = c.outline.map((r) => ringOf(r)!);
    this.shape = new Shape(poly);
    this.gone = c.replaces ? new Shape([ringOf(c.replaces)!]) : new Shape([poly[0]]);
    let per = 0, size = 0;
    poly.forEach((r, i) => { size += (i ? -1 : 1) * Math.abs(area(r)); r.forEach((a, j) => (per += dist(a, r[(j + 1) % r.length]))); });
    this.width = (2 * size) / Math.max(per, 1);
    const b = this.shape.b;
    let pad = 0;
    for (const [x, z] of poly[0]) { let d = Infinity; for (let i = 1; i < c.course.length; i++) d = Math.min(d, segDist(x, z, c.course[i - 1].at, c.course[i].at)); pad = Math.max(pad, d); }
    this.course = new Course(c, this.kind, Math.min(pad + 8, Math.hypot(b.maxX - b.minX, b.maxZ - b.minZ)));
    const v = this.course.v, mean = (f: (q: (typeof v)[0]) => number) => v.reduce((s, q) => s + f(q), 0) / v.length;
    const z: Zone = { a: { id: `channel:${c.id}`, kind: 'water', polygon: poly, tags: { water: this.kind } }, poly, b, size, s: surf('dirt', 'water'), pri: 7, lift: 0, water: true, level: v[0].level, hard: false, sport: '' };
    z.index = new PolyIndex(poly, b.minZ, b.maxZ);
    const p = this.course.p, fx = p[p.length - 1][0] - p[0][0], fz = p[p.length - 1][1] - p[0][1], fl = Math.hypot(fx, fz);
    const speed = mean((q) => q.speed), moving = v.some((q) => q.speed > 0);
    this.body = {
      i: 0, z, kind: this.kind, edge: this.edge, width: this.width, terraces: false, hidden: false, jets: [],
      depth: Math.max(...v.map((q) => q.depth)), shelf: 8, speed,
      flow: moving ? (fl > 1e-3 ? [fx / fl, fz / fl] : this.course.d[0]) : null, channel: this,
    };
    if (c.steps?.length || c.rocks?.length) this.works = new Works(c, this.course);
  }

  level(x: number, z: number) { const o = this.course.at(x, z, this.o); return this.works ? o.level + this.works.lift(o.s, x, z) : o.level; }

  private edgeAt(x: number, z: number, dx: number, dz: number): Edge {
    let best = 1.5, e = this.edge;
    for (const q of this.c.edges ?? []) for (let i = 1; i < q.line.length; i++) {
      const a = q.line[i - 1], b = q.line[i], d = segDist(x, z, a, b), l = dist(a, b);
      if (d >= best || l < 1e-6) continue;
      if (Math.abs(((b[0] - a[0]) * dx + (b[1] - a[1]) * dz) / l) < 0.5) continue;
      best = d; e = q.edge;
    }
    return e;
  }

  trace(other: (x: number, z: number, inside: boolean) => Body | undefined) {
    this.shape.poly.forEach((r, ri) => {
      const sg = (area(r) > 0 ? 1 : -1) * (ri ? -1 : 1), N = r.length;
      const nrm = (q: number): XZ => { const a = r[(q + N) % N], c = r[(q + 1 + N) % N], l = dist(a, c); return [(-(c[1] - a[1]) / l) * sg, ((c[0] - a[0]) / l) * sg]; };
      for (let q = 0; q < N; q++) {
        const a = r[q], c = r[(q + 1) % N], l = dist(a, c), [nx, nz] = nrm(q), dx = (c[0] - a[0]) / l, dz = (c[1] - a[1]) / l;
        const miter = (o: XZ): XZ => { let mx = nx + o[0], mz = nz + o[1]; const ml = Math.hypot(mx, mz) || 1; mx /= ml; mz /= ml; const k = Math.min(2, 1 / Math.max(0.2, mx * nx + mz * nz)); return [-mx * k, -mz * k]; };
        const out: XZ = [-nx, -nz], n = Math.max(1, Math.ceil(l / 0.5));
        const who = (t: number) => { const x = a[0] + dx * t, z = a[1] + dz * t; return other(x - nx * 0.3, z - nz * 0.3, false) ?? other(x + nx * 0.1, z + nz * 0.1, true); };
        const runs: [number, number, Body | undefined][] = [];
        let t0 = 0, cur = who((0.5 * l) / n), prev = (0.5 * l) / n;
        for (let k = 1; k < n; k++) {
          const t = ((k + 0.5) * l) / n, w = who(t);
          if (w !== cur) {
            let lo = prev, hi = t;
            for (let i = 0; i < 8; i++) { const m = (lo + hi) / 2; if (who(m) === cur) lo = m; else hi = m; }
            runs.push([t0, (lo + hi) / 2, cur]); t0 = (lo + hi) / 2; cur = w;
          }
          prev = t;
        }
        runs.push([t0, l, cur]);
        for (const [u0, u1, join] of runs) {
          const m = Math.max(1, Math.ceil((u1 - u0) / 2));
          for (let k = 0; k < m; k++) {
            const s0 = lerp(u0, u1, k / m), s1 = lerp(u0, u1, (k + 1) / m);
            if (s1 - s0 < 1e-3) continue;
            const ax = a[0] + dx * s0, az = a[1] + dz * s0, bx = a[0] + dx * s1, bz = a[1] + dz * s1;
            const sh: Shore = { ax, az, bx, bz, dx, dz, nx, nz, len: s1 - s0, edge: this.edgeAt((ax + bx) / 2, (az + bz) / 2, dx, dz), m0: s0 === 0 ? miter(nrm(q - 1)) : out, m1: s1 === l ? miter(nrm(q + 1)) : out, join };
            this.shores.push(sh);
            (join ? this.joins : this.shore).add(sh, Math.min(ax, bx), Math.min(az, bz), Math.max(ax, bx), Math.max(az, bz));
          }
        }
      }
    });
  }

  meet(W: Waters, shoreDist: (x: number, z: number) => number) {
    for (const s of this.shores) {
      if (!s.join) continue;
      const x = (s.ax + s.bx) / 2, z = (s.az + s.bz) / 2, d = shoreDist(x, z), o = s.join;
      if (o.channel) {
        const A = this.raw(x, z, d), B = o.channel.raw(x, z, d);
        s.seam = { depth: (A.depth + B.depth) / 2, fx: (A.fx + B.fx) / 2, fz: (A.fz + B.fz) / 2, hard: (A.hard + B.hard) / 2, rough: (A.rough + B.rough) / 2, foam: (A.foam + B.foam) / 2 };
      } else {
        const sp = o.flow ? o.speed * (0.45 + 0.55 * clamp(d / Math.max(1, o.width * 0.35), 0, 1)) : 0;
        s.seam = { depth: W.depth(o, d, x, z), fx: (o.flow?.[0] ?? 0) * sp, fz: (o.flow?.[1] ?? 0) * sp, hard: isHard(o.edge), rough: CALM, foam: 0 };
      }
    }
  }

  shoresNear(x: number, z: number, r: number) { return this.shore.near(x, z, r); }
  private cell(x: number, z: number) {
    const i = Math.floor(x / 4), j = Math.floor(z / 4), key = cellKey(i, j);
    let c = this.cells.get(key);
    if (!c) {
      const cx = i * 4 + 2, cz = j * 4 + 2, pick = (g: Grid<Shore>, r: number) => g.near(cx, cz, r + 3).filter((s) => gap(s, cx, cz) < r + 2.9);
      let near = pick(this.shore, 10);
      if (!near.length) near = pick(this.shore, FAR);
      else {
        const R = this.body.flow ? clamp(this.width, 4, 10) : 0, gs = near.map((s) => gap(s, cx, cz)), g0 = Math.min(...gs);
        near = near.filter((_, k) => gs[k] < Math.max(R + 2.9, g0 + 2.5 + 5.7));
      }
      this.cells.set(key, (c = { near, joins: pick(this.joins, BLEND) }));
    }
    return c;
  }
  away(x: number, z: number) {
    let d = FAR;
    for (const s of this.cell(x, z).near) d = Math.min(d, gap(s, x, z));
    return d;
  }

  private raw(x: number, z: number, d: number): Sample {
    const o = this.course.at(x, z, this.o), depth = o.depth, speed = o.speed, rough = o.rough, cx = o.dx, cz = o.dz;
    const R = speed > 0 ? clamp(this.width, 4, 10) : 0;
    const near = this.cell(x, z).near, G = gaps;
    if (G.length < near.length) G.length = near.length;
    let own = Infinity;
    for (let i = 0; i < near.length; i++) { G[i] = gap(near[i], x, z); if (G[i] < own) own = G[i]; }
    const soft = clamp(Math.min(1.2 + 2.2 * depth, this.width * 0.45), 0.6, 6);
    let w = 0, f = 0, slow = 0, hard = 0, bx = 0, bz = 0;
    for (let i = 0; i < near.length; i++) {
      const s = near[i], g = G[i], E = EDGES[s.edge];
      if (g < own + 2.5) {
        const e = 1 - (g - own) / 2.5, k = e * e * e * s.len, L = E.run > 0 ? E.run : E.run < 0 ? soft * -E.run : soft, t = 1 - Math.min(Math.max(d, 0) / L, 1);
        w += k; f += k * (E.keep + (1 - E.keep) * (1 - t * t)); slow += k * E.slow; hard += k * E.hard;
      }
      if (speed > 0 && g < R) {
        const al = s.dx * cx + s.dz * cz;
        if (Math.abs(al) > 0.5) { const q = (1 - g / R) ** 2 * s.len * Math.sign(al); bx += s.dx * q; bz += s.dz * q; }
      }
    }
    if (w > 0) { f /= w; slow /= w; hard /= w; } else { const E = EDGES[this.edge]; f = 1; slow = E.slow; hard = E.hard; }
    let fx = 0, fz = 0;
    if (speed > 0) {
      const pull = R * 0.6, ux = cx * pull + bx, uz = cz * pull + bz, l = Math.hypot(ux, uz) || 1;
      const sp = speed * lerp(slow, 1, smooth(0, Math.max(1, this.width * 0.35), d));
      fx = (ux / l) * sp; fz = (uz / l) * sp;
    }
    const out = { depth: depth * f, fx, fz, hard, rough, foam: 0 };
    this.works?.stir(out, x, z, d);
    return out;
  }

  private last: Sample | null = null; private lx = NaN; private lz = NaN; private ld = NaN;
  sample(x: number, z: number, d = this.away(x, z)): Sample {
    if (this.last && x === this.lx && z === this.lz && d === this.ld) return this.last;
    this.lx = x; this.lz = z; this.ld = d;
    return (this.last = this.blend(x, z, d));
  }
  private blend(x: number, z: number, d: number): Sample {
    const s = this.raw(x, z, d);
    let w = 0, g0 = BLEND, depth = 0, fx = 0, fz = 0, hard = 0, rough = 0, foam = 0;
    for (const j of this.cell(x, z).joins) {
      if (!j.seam) continue;
      const g = gap(j, x, z);
      if (g >= BLEND) continue;
      const k = (1 - g / BLEND) ** 4 + 1e-9, m = j.seam;
      g0 = Math.min(g0, g); w += k; depth += m.depth * k; fx += m.fx * k; fz += m.fz * k; hard += m.hard * k; rough += m.rough * k; foam += m.foam * k;
    }
    if (!w) return s;
    const t = 1 - smooth(0, BLEND, g0);
    s.depth = lerp(s.depth, depth / w, t); s.fx = lerp(s.fx, fx / w, t); s.fz = lerp(s.fz, fz / w, t); s.hard = lerp(s.hard, hard / w, t); s.rough = lerp(s.rough, rough / w, t); s.foam = lerp(s.foam, foam / w, t);
    return s;
  }
}

const gaps: number[] = [];
export function gap(s: { ax: number; az: number; bx: number; bz: number }, x: number, z: number) {
  const ex = s.bx - s.ax, ez = s.bz - s.az, t = clamp(((x - s.ax) * ex + (z - s.az) * ez) / (ex * ex + ez * ez || 1), 0, 1);
  return Math.hypot(x - s.ax - ex * t, z - s.az - ez * t);
}

export class Channels {
  list: Reach[] = [];
  cut = new Cutters();
  private bare = new Cutters();
  areas: { shape: Shape; clear: boolean }[] = [];
  private cleared = new Grid<Shape>(32);
  private grow(u: Bounds) { this.b = { minX: Math.min(this.b.minX, u.minX), minZ: Math.min(this.b.minZ, u.minZ), maxX: Math.max(this.b.maxX, u.maxX), maxZ: Math.max(this.b.maxZ, u.maxZ) }; }
  private grid = new Grid<Reach>(32);
  b: Bounds = { minX: Infinity, minZ: Infinity, maxX: -Infinity, maxZ: -Infinity };

  constructor(src: readonly Channel[]) {
    const ids = new Set<string>();
    for (const c of src) {
      let why: string | null;
      try {
        why = invalid(c) ?? (ids.has(c.id) ? 'duplicate id' : null);
        if (!why && (c.mode === 'clear' || c.mode === 'bare')) {
          const shape = new Shape([ringOf(c.replaces)!]), clear = c.mode === 'clear';
          ids.add(c.id); this.areas.push({ shape, clear }); this.grow(shape.b);
          if (clear) { this.cut.add(shape.poly); this.cleared.addB(shape, shape.b); } else this.bare.add(shape.poly);
        } else if (!why) {
          const r = new Reach(c);
          ids.add(c.id); this.list.push(r);
          const a = r.shape.b, g = r.gone.b, u = { minX: Math.min(a.minX, g.minX), minZ: Math.min(a.minZ, g.minZ), maxX: Math.max(a.maxX, g.maxX), maxZ: Math.max(a.maxZ, g.maxZ) };
          this.grid.addB(r, u, 6);
          this.grow(u);
          this.cut.add([r.shape.poly[0]]);
          if (c.replaces) this.cut.add(r.gone.poly);
        }
      } catch (e) { why = String(e); }
      if (why) console.warn(`[water] channel ${c?.id ?? '?'} ignored: ${why}`);
    }
  }

  gone(x: number, z: number) { for (const s of this.cleared.at(x, z)) if (s.has(x, z)) return true; for (const r of this.grid.at(x, z)) if (r.gone.has(x, z) || (r.c.replaces && inRing(r.shape.poly[0], x, z))) return true; return false; }
  at(x: number, z: number) { for (const r of this.grid.at(x, z)) if (r.shape.has(x, z)) return r; return undefined; }
  banked(ax: number, az: number, bx: number, bz: number): [number, number][] {
    const left = this.cut.clear(ax, az, bx, bz);
    if (!this.bare.list.length) return left;
    return left.flatMap(([t0, t1]) => this.bare.clear(lerp(ax, bx, t0), lerp(az, bz, t0), lerp(ax, bx, t1), lerp(az, bz, t1)).map(([u, v]): [number, number] => [u ? lerp(t0, t1, u) : t0, v < 1 ? lerp(t0, t1, v) : t1]));
  }
  near(b: Bounds, pad = 0) { return hits(this.b, b, pad) && (this.within(b, pad).length > 0 || this.areas.some((a) => a.clear && hits(a.shape.b, b, pad))); }
  within(b: Bounds, pad = 0) { return hits(this.b, b, pad) ? this.list.filter((r) => hits(r.shape.b, b, pad) || hits(r.gone.b, b, pad)) : []; }

  dropBlocks(a: number[], stride: number) {
    let n = 0;
    for (let o = 0; o < a.length; o += stride) if (!this.gone(a[o], a[o + 2]) && !this.areas.some((q) => q.shape.has(a[o], a[o + 2]))) { for (let k = 0; k < stride; k++) a[n + k] = a[o + k]; n += stride; }
    a.length = n;
  }

  *trim(W: Waters, old: Seg[]): Generator<Seg> {
    for (const s of old) {
      const b = { minX: Math.min(s.ax, s.bx), maxX: Math.max(s.ax, s.bx), minZ: Math.min(s.az, s.bz), maxZ: Math.max(s.az, s.bz) };
      if (!hits(this.b, b, 1)) { yield s; continue; }
      for (const [t0, t1] of this.cut.clear(s.ax, s.az, s.bx, s.bz)) {
        const q = t0 === 0 && t1 === 1 ? s : { ...s, ax: lerp(s.ax, s.bx, t0), az: lerp(s.az, s.bz, t0), bx: lerp(s.ax, s.bx, t1), bz: lerp(s.az, s.bz, t1) };
        if (this.hugs((q.ax + q.bx) / 2, (q.az + q.bz) / 2, q.dx, q.dz)) continue;
        yield q;
      }
    }
    for (const ring of [...this.list.flatMap((r) => (r.c.replaces ? [r.gone.poly[0], r.shape.poly[0]] : [r.shape.poly[0]])), ...this.areas.filter((a) => a.clear).map((a) => a.shape.poly[0])]) {
      const sg = area(ring) > 0 ? 1 : -1;
      for (let i = 0; i < ring.length; i++) {
        const a = ring[i], c = ring[(i + 1) % ring.length], l = dist(a, c), dx = (c[0] - a[0]) / l, dz = (c[1] - a[1]) / l, nx = -dz * sg, nz = dx * sg;
        const n = Math.max(1, Math.ceil(l / 1));
        for (let k = 0; k < n; k++) {
          const mx = lerp(a[0], c[0], (k + 0.5) / n), mz = lerp(a[1], c[1], (k + 0.5) / n), body = W.at(mx - nx * 0.3, mz - nz * 0.3);
          if (!body || body.channel || W.at(mx + nx * 0.3, mz + nz * 0.3)) continue;
          yield { ax: lerp(a[0], c[0], k / n), az: lerp(a[1], c[1], k / n), bx: lerp(a[0], c[0], (k + 1) / n), bz: lerp(a[1], c[1], (k + 1) / n), dx, dz, body };
        }
      }
    }
  }

  hugs(x: number, z: number, dx: number, dz: number) {
    for (const r of this.grid.at(x, z)) for (const s of r.shoresNear(x, z, 1)) if (gap(s, x, z) < Math.max(r.extend, 0.3) + 0.2 && Math.abs(s.dx * dx + s.dz * dz) > 0.8) return true;
    return false;
  }

  link(W: Waters, old: Seg[], add: (s: Seg) => void) {
    for (const r of this.list) r.trace((x, z, inside) => {
      if (inside) { const q = this.at(x, z); return q && q.body.i < r.body.i ? q.body : undefined; }
      const b = W.at(x, z);
      return b === r.body ? undefined : b;
    });
    const segs: Seg[] = [...this.trim(W, old)];
    for (const r of this.list) for (const s of r.shores) if (!s.join) segs.push({ ax: s.ax, az: s.az, bx: s.bx, bz: s.bz, dx: s.dx, dz: s.dz, body: r.body });
    segs.forEach(add);
    const shoreDist = (x: number, z: number) => { let d = FAR; for (const s of W.segsIn(x - FAR, z - FAR, x + FAR, z + FAR)) d = Math.min(d, gap(s, x, z)); return d; };
    for (const r of this.list) r.meet(W, shoreDist);
  }
}

const SHIPPED: readonly Channel[] = Array.isArray(CHANNELS) ? [...CHANNELS] : [];
const given = new WeakMap<Model, readonly Channel[]>();
export const setChannels = (M: Model, l: readonly Channel[]) => { given.set(M, l); };
export const channelsFor = (M: Model) => given.get(M) ?? (SHIPPED.length && M.zones.list.some((z) => z.a.id === 'osm:way/1312530652' && z.b.minZ < -420 && z.b.maxZ > -420) ? SHIPPED : []);
export let channelsLive = false;
export function channelsOf(M: Model): Channels | undefined {
  const l = channelsFor(M);
  if (!l.length) return undefined;
  const c = new Channels(l);
  if (!c.list.length && !c.areas.length) return undefined;
  if (c.list.length) channelsLive = true;
  return c;
}
