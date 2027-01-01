import type { Corridor } from '../corridor.ts';
import type { WEdge, WNode } from '../network.ts';
import type { Block, Obstacles } from '../obstacles.ts';
import { cellKey, clamp, dist, type Sample } from '../util.ts';
import type { Lanes } from './lanes.ts';
import { sweep, toSeg, touches } from './sweep.ts';

const BODY = 0.3, PASS = 0.27, COL = 0.25, ROW = 0.6;

class Patch {
  private cells = new Map<number, Block[]>();
  readonly any: boolean;
  private obs: Obstacles;
  private mapped: boolean;

  constructor(obs: Obstacles, e: WEdge, reach: number, mapped: boolean) {
    this.obs = obs; this.mapped = mapped;
    const set = new Set<Block>(), seen = new Set<Block[]>(), q: Sample = { x: 0, z: 0, dx: 0, dz: 0 }, n = Math.max(1, Math.ceil(e.len / 4));
    const take = (c: Block[] | undefined) => {
      if (!c || seen.has(c)) return;
      seen.add(c);
      for (const b of c) if (mapped || !b.mapped) set.add(b);
    };
    for (let i = 0; i <= n; i++) {
      e.line.sample((e.len * i) / n, q);
      for (let u = Math.floor((q.x - reach) / 8); u <= Math.floor((q.x + reach) / 8); u++)
        for (let v = Math.floor((q.z - reach) / 8); v <= Math.floor((q.z + reach) / 8); v++) { take(obs.fixedAt(u * 8 + 4, v * 8 + 4)); take(obs.liveAt(u * 8 + 4, v * 8 + 4)); }
    }
    this.any = set.size > 0;
    if (!set.size) return;
    const [x0, z0, x1, z1] = e.line.box();
    for (const b of set) {
      const m = b.r + 1;
      const i0 = Math.max(x0 - reach, Math.min(b.ax, b.bx) - m), i1 = Math.min(x1 + reach, Math.max(b.ax, b.bx) + m);
      const j0 = Math.max(z0 - reach, Math.min(b.az, b.bz) - m), j1 = Math.min(z1 + reach, Math.max(b.az, b.bz) + m);
      if (i0 > i1 || j0 > j1) continue;
      for (let i = Math.floor(i0 / 2); i <= Math.floor(i1 / 2); i++)
        for (let j = Math.floor(j0 / 2); j <= Math.floor(j1 / 2); j++) {
          if (toSeg(i * 2 + 1, j * 2 + 1, b.ax, b.az, b.bx, b.bz) > (m + 1.42) ** 2) continue;
          const k = cellKey(i, j), c = this.cells.get(k);
          if (c) c.push(b); else this.cells.set(k, [b]);
        }
    }
  }
  hit(x: number, z: number, r: number) {
    const c = this.cells.get(cellKey(Math.floor(x / 2), Math.floor(z / 2)));
    if (c) for (let i = 0; i < c.length; i++) { const b = c[i], m = r + b.r; if (toSeg(x, z, b.ax, b.az, b.bx, b.bz) < m * m) return true; }
    return false;
  }
  meets(ax: number, az: number, bx: number, bz: number, r: number) {
    const n = Math.max(1, Math.ceil(dist(bx - ax, bz - az) / 0.8));
    let last: Block[] | undefined;
    for (let i = 0; i <= n; i++) {
      const c = this.cells.get(cellKey(Math.floor((ax + ((bx - ax) * i) / n) / 2), Math.floor((az + ((bz - az) * i) / n) / 2)));
      if (!c || c === last) continue;
      last = c;
      for (let k = 0; k < c.length; k++) if (touches(c[k], ax, az, bx, bz, r)) return true;
    }
    return false;
  }
  open(x: number, z: number, r: number) { return !this.hit(x, z, r) && (!this.mapped || (!this.obs.buildingAt(x, z) && !this.obs.inWater(x, z))); }
}

const q: Sample = { x: 0, z: 0, dx: 0, dz: 0 };
const X = (o: number) => q.x - q.dz * o, Z = (o: number) => q.z + q.dx * o;

export const linked = (obs: Obstacles, ax: number, az: number, bx: number, bz: number, r = 0.15) => dist(bx - ax, bz - az) < 0.05 || !sweep(obs, ax, az, bx, bz, r);

export function roomAt(e: WEdge, s: number, out = { x: 0, z: 0 }) {
  const c = e.corridor!, f = clamp(s / (e.len || 1), 0, 1) * c.last, i = Math.min(c.last - 1, Math.floor(f)), t = f - i;
  e.line.sample(s, q);
  const mid = (k: number) => (c.spine ? c.spine[k] : clamp(e.shift ?? 0, c.min[k], c.max[k])), o = mid(i) + (mid(i + 1) - mid(i)) * t;
  out.x = X(o); out.z = Z(o);
  return out;
}

export function plain(e: WEdge, c: Corridor, obs: Obstacles, lanes: Lanes) {
  if (e.deck || c.shut || e.len < 0.3) return true;
  if (e.through || e.clipped) return false;
  const [x0, z0, x1, z1] = e.line.box();
  return (e.kind === 'crossing' || !lanes.near(x0 - 5, z0 - 5, x1 + 5, z1 + 5)) && !cluttered(e, obs);
}

export type Mending = Generator<void, Corridor>;

export function* mend(e: WEdge, c: Corridor, obs: Obstacles, lanes: Lanes, shift: number, built: boolean): Mending {
  if (e.deck || c.shut || e.len < 0.3) return c;
  const crossing = e.kind === 'crossing', mapped = !e.through;
  if (!mapped && !built) return c;
  if (!mapped) c.solid = true;
  const [x0, z0, x1, z1] = e.line.box();
  const wet = !crossing && lanes.near(x0 - 5, z0 - 5, x1 + 5, z1 + 5);
  if (wet) c.curbside = true;
  if (!wet && !e.clipped && mapped && !cluttered(e, obs)) return c;
  const i0 = Math.round((c.from / e.len) * c.last), i1 = Math.round((c.to / e.len) * c.last);
  if (i1 <= i0) return c;

  const P = new Patch(obs, e, 7, mapped);
  yield;
  const rampA = wet && toCrossing(e, e.a) ? ramp(e, lanes, true) : 0, rampB = wet && toCrossing(e, e.b) ? ramp(e, lanes, false) : 0;
  const keep = (test: (x: number, z: number) => boolean): Test => !wet ? null : !rampA && !rampB ? test : (x, z) => {
    if (!test(x, z)) return false;
    const s = e.line.project(x, z);
    if (s < rampA || s > e.len - rampB) { c.approach = true; return false; }
    return true;
  };
  const road = keep((x, z) => lanes.by(x, z)), inside = keep((x, z) => lanes.on(x, z));
  if (!e.clipped && (yield* trim(e, c, P, i0, i1, shift, road))) return c;
  yield;
  const reach = crossing ? 2.5 : !mapped ? 2 : 5;
  const r = (yield* thread(e, c, P, i0, i1, shift, road, reach, BODY)) ?? (yield* thread(e, c, P, i0, i1, shift, inside, reach, 0.25));
  if (r) return r;
  const deadA = e.a.edges.length === 1, deadB = e.b.edges.length === 1;
  if (deadA !== deadB && !crossing && mapped) {
    yield;
    const cut = yield* thread(e, c, P, i0, i1, shift, inside, 3, BODY, { at: 0, fwd: deadB });
    if (cut) return cut;
  }
  if (!deadA && !deadB && !crossing && mapped && e.len >= 20) {
    for (const fwd of [true, false]) {
      yield;
      const cut = yield* thread(e, c, P, i0, i1, shift, inside, 4, 0.28, { at: 0, fwd, keep: e.len * 0.7 });
      if (cut) { cut.barred = fwd ? 'b' : 'a'; return cut; }
    }
  }
  c.closed = true;
  return c;
}

function cluttered(e: WEdge, obs: Obstacles) {
  const n = Math.max(1, Math.ceil(e.len / 6));
  for (let i = 0; i <= n; i++) {
    e.line.sample((e.len * i) / n, q);
    if (obs.busy(q.x, q.z) || obs.busy(X(4), Z(4)) || obs.busy(X(-4), Z(-4))) return true;
  }
  return false;
}

type Test = ((x: number, z: number) => boolean) | null;
const at = (e: WEdge, c: Corridor, i: number) => e.line.sample((e.len * i) / c.last, q);

function* trim(e: WEdge, c: Corridor, P: Patch, i0: number, i1: number, shift: number, road: Test): Generator<void, boolean> {
  const mid = new Float32Array(c.last + 1);
  for (let i = i0; i <= i1; i++) {
    if (road && (i & 15) === 15) yield;
    at(e, c, i);
    let m = clamp(shift, c.min[i], c.max[i]);
    if (road && road(X(m), Z(m))) {
      const o = c.min[i] <= m && !road(X(c.min[i]), Z(c.min[i])) ? c.min[i] : !road(X(c.max[i]), Z(c.max[i])) ? c.max[i] : NaN;
      if (Number.isNaN(o)) return false;
      const dir = Math.sign(o - m);
      while ((o - m) * dir > 0 && road(X(m), Z(m))) m += dir * COL;
      m = clamp(m, c.min[i], c.max[i]);
    }
    if (road) {
      let lo = m, hi = m;
      while (lo > c.min[i] && !road(X(lo - COL), Z(lo - COL))) lo -= COL;
      while (hi < c.max[i] && !road(X(hi + COL), Z(hi + COL))) hi += COL;
      bound(c, i, Math.max(lo, c.min[i]), Math.min(hi, c.max[i]));
    }
    mid[i] = m;
  }
  if (!P.any) { if (road) ease(c, mid, i0, i1); return true; }
  for (let i = i0; i < i1; i++) {
    if ((i & 15) === 15) yield;
    at(e, c, i);
    const ax = q.x, az = q.z, adx = -q.dz, adz = q.dx;
    at(e, c, i + 1);
    const bx = q.x, bz = q.z, bdx = -q.dz, bdz = q.dx;
    const meets = (u: number, v: number, r: number) => P.meets(ax + adx * u, az + adz * u, bx + bdx * v, bz + bdz * v, r);
    if (meets(mid[i], mid[i + 1], PASS - 0.07)) return false;
    let lo = Math.max(c.min[i], c.min[i + 1]), hi = Math.min(c.max[i], c.max[i + 1]);
    if (lo > hi) return false;
    const m = clamp((mid[i] + mid[i + 1]) / 2, lo, hi);
    if (meets(m, m, PASS - 0.07)) return false;
    const edge = (end: number) => {
      if (Math.abs(end - m) < 0.05 || !meets(end, end, PASS)) return end;
      const sg = Math.sign(end - m);
      let o = m;
      while ((end - o) * sg > 0.05 && !meets(o + sg * COL, o + sg * COL, PASS)) o += sg * COL;
      return sg > 0 ? Math.min(o, end) : Math.max(o, end);
    };
    const l2 = edge(lo), h2 = edge(hi);
    if (l2 !== lo || h2 !== hi) for (const k of [i, i + 1]) { bound(c, k, l2 !== lo ? Math.max(c.min[k], l2) : c.min[k], h2 !== hi ? Math.min(c.max[k], h2) : c.max[k]); mid[k] = clamp(mid[k], c.min[k], c.max[k]); }
  }
  ease(c, mid, i0, i1);
  return true;
}

function bound(c: Corridor, i: number, lo: number, hi: number) {
  if (lo > hi) lo = hi = (lo + hi) / 2;
  c.min[i] = lo; c.max[i] = hi;
  c.lo[i] = clamp(c.lo[i], lo, hi); c.hi[i] = clamp(c.hi[i], lo, hi);
}

function ease(c: Corridor, mid: Float32Array, i0: number, i1: number, k = 0.6) {
  const f = (i: number, j: number) => bound(c, i, Math.min(mid[i], Math.max(c.min[i], c.min[j] - k)), Math.max(mid[i], Math.min(c.max[i], c.max[j] + k)));
  for (let i = i0 + 1; i <= i1; i++) f(i, i - 1);
  for (let i = i1 - 1; i >= i0; i--) f(i, i + 1);
}

function* thread(e: WEdge, c: Corridor, P: Patch, i0: number, i1: number, shift: number, road: Test, reach: number, r: number, stop?: { at: number; fwd: boolean; keep?: number }): Generator<void, Corridor | null> {
  const per = Math.max(1, Math.round(e.len / c.last / ROW)), R = c.last * per, N = R + 1, ds = e.len / R, r0 = i0 * per, r1 = i1 * per;
  const half = Math.round(reach / COL), C = half * 2 + 1, off = (j: number) => shift + (j - half) * COL;
  const F = new Float64Array(N * 4), steps = r1 - r0;
  for (let i = 0; i < N; i++) { e.line.sample(i * ds, q); F[i * 4] = q.x; F[i * 4 + 1] = q.z; F[i * 4 + 2] = -q.dz; F[i * 4 + 3] = q.dx; }
  const px = (i: number, o: number) => F[i * 4] + F[i * 4 + 2] * o, pz = (i: number, o: number) => F[i * 4 + 1] + F[i * 4 + 3] * o;
  const state = new Int8Array(N * C);
  const lowB = new Float32Array(N).fill(-reach), highB = new Float32Array(N).fill(reach), L = e.line;
  for (let v = 1; v < L.n - 1; v++) {
    const ux = L.p[v * 2] - L.p[v * 2 - 2], uz = L.p[v * 2 + 1] - L.p[v * 2 - 1], wx = L.p[v * 2 + 2] - L.p[v * 2], wz = L.p[v * 2 + 3] - L.p[v * 2 + 1];
    const turn = Math.atan2(ux * wz - uz * wx, ux * wx + uz * wz);
    if (Math.abs(turn) < 0.5) continue;
    const lean = 0.25 / Math.tan(Math.min(1.3, Math.abs(turn) / 2));
    for (let i = Math.max(0, Math.floor((L.c[v] - 10) / ds)); i <= Math.min(R, Math.ceil((L.c[v] + 10) / ds)); i++) {
      const m = 1 + Math.abs(i * ds - L.c[v]) * lean;
      if (turn > 0) highB[i] = Math.min(highB[i], m); else lowB[i] = Math.max(lowB[i], -m);
    }
  }
  const open = (i: number, j: number) => {
    const k = i * C + j;
    if (!state[k]) { const o = off(j), x = px(i, o), z = pz(i, o); state[k] = o - shift >= lowB[i] && o - shift <= highB[i] && P.open(x, z, r) && !(road && road(x, z)) ? 1 : -1; }
    return state[k] > 0;
  };
  const roomy = new Int8Array(N * C);
  const snug = (i: number, j: number) => {
    const k = i * C + j;
    if (!roomy[k]) { const o = off(j); roomy[k] = P.hit(px(i, o), pz(i, o), r + 0.25) ? 1 : 2; }
    return roomy[k] === 1 ? 0.6 * ds + 0.2 : 0;
  };
  const air = new Int8Array(N * C), spare = r + Math.hypot(ds, 0.5) / 2;
  const free = (i: number, j: number) => {
    if (!P.any) return true;
    const k = i * C + j;
    if (!air[k]) { const o = off(j); air[k] = spare < 0.95 && !P.hit(px(i, o), pz(i, o), spare) ? 1 : 2; }
    return air[k] === 1;
  };
  const cost = new Float32Array(N * C).fill(Infinity), from = new Int16Array(N * C);
  const JUMP = Math.max(1, Math.round((ds * 1.1) / COL));
  const row = (n: number) => (stop && !stop.fwd ? r1 - n : r0 + n);
  const joined = (fwd: boolean) => (fwd ? (i0 === 0 && e.a.edges.length > 1) : (i1 === c.last && e.b.edges.length > 1));
  const lim = (atA: boolean) => (!joined(atA) ? reach : (atA ? e.a : e.b).edges.length === 2 ? Math.min(reach, 4.5) : 2.75);
  const fwd = !stop || stop.fwd, startLim = lim(fwd), endLim = lim(!fwd);
  const f0 = row(0);
  for (let j = 0; j < C; j++) { const d = Math.abs(j - half) * COL; if (d <= startLim && open(f0, j)) cost[j] = d * 6; }
  let last = 0;
  for (let n = 1; n <= steps; n++) {
    if ((n & 3) === 0) yield;
    const i = row(n), h = row(n - 1);
    let any = false;
    for (let j = 0; j < C; j++) {
      const g = cost[(n - 1) * C + j];
      if (g === Infinity) continue;
      const clear = free(h, j) && free(i, j);
      const o = off(j), ax = px(h, o), az = pz(h, o);
      for (let d = -JUMP; d <= JUMP; d++) {
        const k = j + d;
        if (k < 0 || k >= C || !open(i, k)) continue;
        if (n === steps && !stop && Math.abs(k - half) * COL > endLim) continue;
        const g2 = g + Math.abs(k - half) * COL * 0.3 * ds + Math.abs(d) * COL * 1.6 + snug(i, k);
        if (g2 >= cost[n * C + k]) continue;
        const t = off(k);
        if (!(clear && Math.abs(d) <= 2) && P.meets(ax, az, px(i, t), pz(i, t), r * 0.9)) continue;
        cost[n * C + k] = g2; from[n * C + k] = j; any = true;
      }
    }
    if (!any) break;
    last = n;
  }
  if (stop) {
    stop.at = last * ds;
    if (stop.at < (stop.keep ?? 4)) return null;
    if (stop.keep) last = Math.max(1, last - 2);
  }
  else if (last < steps) return null;
  let bj = -1, best = Infinity;
  for (let j = 0; j < C; j++) { const g = cost[last * C + j] + Math.abs(j - half) * COL * 6; if (g < best) { best = g; bj = j; } }
  if (bj < 0) return null;
  const spine = new Float32Array(N);
  for (let n = last, j = bj; n >= 0; n--) { spine[row(n)] = off(j); j = from[n * C + j]; }
  const f = () => new Float32Array(N);
  const ok = (a: number, u: number, b: number, v: number) => {
    for (let i = a + 1; i < b; i++) { const o = u + ((v - u) * (i - a)) / (b - a), x = px(i, o), z = pz(i, o); if (!P.open(x, z, r * 0.95) || (road && road(x, z))) return false; }
    return Math.abs(F[a * 4 + 2] - F[b * 4 + 2]) + Math.abs(F[a * 4 + 3] - F[b * 4 + 3]) < 0.05;
  };
  const out: Corridor = { last: R, lo: f(), hi: f(), min: f(), max: f(), from: c.from, to: c.to, spine, curbside: c.curbside, solid: c.solid, approach: c.approach };
  const lo = fwd ? r0 : row(last), hi = fwd ? row(last) : r1;
  yield;
  yield* straighten(spine, lo, hi, (a, u, b, v) => !P.meets(px(a, u), pz(a, u), px(b, v), pz(b, v), r * 0.9) && ok(a, u, b, v));
  if (stop) { if (fwd) out.to = hi * ds; else out.from = lo * ds; }
  for (let i = 0; i < lo; i++) spine[i] = spine[lo];
  for (let i = hi + 1; i < N; i++) spine[i] = spine[hi];
  const spread = Math.round((e.kind === 'crossing' ? 1.5 : e.through ? 0.6 : 2.5) / COL);
  for (let i = 0; i < N; i++) {
    if ((i & 7) === 7) yield;
    const o = spine[i], k = Math.round(i / per), x = px(i, o), z = pz(i, o);
    const grow = (sg: number) => {
      const limit = sg > 0 ? Math.max(c.max[k], o) : Math.min(c.min[k], o);
      let t = o;
      for (let n = 1; n <= spread; n++) {
        const u = o + sg * n * COL;
        if ((u - limit) * sg > 0.01) break;
        const ux = px(i, u), uz = pz(i, u);
        if (!P.open(ux, uz, 0.38) || (road && road(ux, uz)) || P.meets(x, z, ux, uz, 0.2)) break;
        t = u;
      }
      return t;
    };
    out.min[i] = grow(-1); out.max[i] = grow(1);
    out.lo[i] = clamp(Math.min(c.lo[k], o), out.min[i], out.max[i]); out.hi[i] = clamp(Math.max(c.hi[k], o), out.min[i], out.max[i]);
    if (c.hi[k] < o || c.lo[k] > o) { out.lo[i] = out.min[i]; out.hi[i] = out.max[i]; }
  }
  ease(out, spine, 0, R, ds * 0.5);
  return out;
}


function* straighten(sp: Float32Array, lo: number, hi: number, clear: (a: number, u: number, b: number, v: number) => boolean): Generator<void> {
  for (let a = lo, k0 = 0; a < hi - 1;) {
    if ((++k0 & 7) === 0) yield;
    let b = a + 1;
    for (let k = a + 2; k <= Math.min(hi, a + 14); k++) { if (!clear(a, sp[a], k, sp[k])) break; b = k; }
    for (let i = a + 1; i < b; i++) sp[i] = sp[a] + ((sp[b] - sp[a]) * (i - a)) / (b - a);
    a = b;
  }
}

function toCrossing(e: WEdge, n: WNode, left = 6): boolean {
  for (const o of n.edges) {
    if (o === e) continue;
    if (o.kind === 'crossing') return true;
    if (o.len < left && toCrossing(o, o.a === n ? o.b : o.a, left - o.len)) return true;
  }
  return false;
}

function ramp(e: WEdge, lanes: Lanes, fromA: boolean) {
  let d = 0, along = 0;
  for (let s = 0; s <= Math.min(10, e.len); s += 0.5) {
    e.line.sample(fromA ? s : e.len - s, q);
    if (lanes.by(q.x, q.z)) {
      d = s + 1;
      if (s >= 2 && lanes.on(q.x, q.z)) { const c = lanes.exit(q.x, q.z); if (c && Math.abs(c.nx * q.dx + c.nz * q.dz) < 0.6) along += 0.5; }
    } else if (s > d + 1) break;
  }
  if (along > 2 || (e.kind === 'link' && d > 5)) return 0;
  return d > 0 ? d + 1 : 0;
}
