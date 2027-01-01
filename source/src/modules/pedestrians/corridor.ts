import type { WalkNet, WEdge } from './network.ts';
import type { Obstacles } from './obstacles.ts';
import { clamp, type Sample } from './util.ts';

export interface Corridor {
  last: number; lo: Float32Array; hi: Float32Array; min: Float32Array; max: Float32Array;
  from: number; to: number;
  shut?: boolean;
  spine?: Float32Array;
  closed?: boolean;
  barred?: 'a' | 'b';
  cutOff?: boolean;
  approach?: boolean;
  curbside?: boolean;
  solid?: boolean;
}
export interface Band { lo: number; hi: number; min: number; max: number }

export interface Surround { net: WalkNet; obs: Obstacles; surfaceAt?: (x: number, z: number) => string }

const PAVED = /sidewalk|concrete|paver|brick|paving/;
const SOFT = /grass|dirt|gravel|sand|ground|mulch/;
const SPACING = 1.5, STEP = 0.25, REACH = 3.2;
const q: Sample = { x: 0, z: 0, dx: 0, dz: 0 }, got = [0, 0];

const gx = (o: number) => q.x - q.dz * o, gz = (o: number) => q.z + q.dx * o;

function solid(w: Surround, e: WEdge, o: number, from: number) {
  const x = gx(o), z = gz(o);
  return w.obs.hits(x, z, 0.38) || w.obs.inWater(x, z) || (!!e.passage && !!w.obs.buildingAt(x, z)) || w.obs.crossesWall(gx(from), gz(from), x, z) || (e.kind !== 'crossing' && Math.abs(o) > e.hw * 0.5 && !!w.net.roadAt(x, z, 0.4));
}

function footing(w: Surround, from: number) {
  const clear = (o: number) => !w.obs.hits(gx(o), gz(o), 0.36) && !w.obs.buildingAt(gx(o), gz(o)) && !w.obs.inWater(gx(o), gz(o));
  if (clear(from)) return from;
  for (let d = STEP; d <= 2.5; d += STEP) { if (clear(from + d)) return from + d; if (clear(from - d)) return from - d; }
  return NaN;
}

export function measure(e: WEdge, w: Surround, shift = 0): Corridor {
  const last = Math.max(1, Math.ceil(e.len / SPACING)), n = last + 1, f = () => new Float32Array(n);
  const c: Corridor = { last, lo: f(), hi: f(), min: f(), max: f(), from: 0, to: e.len };
  const fixed = e.through || !!e.deck;
  const spread = e.kind === 'path' || e.kind === 'sidewalk' || e.kind === 'cycle' || e.kind === 'link';
  const at = w.surfaceAt;
  if (!e.paved && at && spread && !fixed && e.len >= 3 && e.kind !== 'link') {
    const ext = (sign: number) => {
      const v = [0.2, 0.5, 0.8].map((t) => {
        e.line.sample(e.len * t, q);
        let o = 0;
        while (o < 2.8 && PAVED.test(at(gx(shift + sign * (o + 0.5)), gz(shift + sign * (o + 0.5))))) o += 0.25;
        return Math.max(e.hw, o);
      }).sort((a, b) => a - b);
      return v[1];
    };
    e.paved = [ext(-1), ext(1)];
  }
  const p0 = e.paved?.[0] ?? e.hw, p1 = e.paved?.[1] ?? e.hw;
  const spill = fixed ? 0 : spread ? 1.2 : e.kind === 'crossing' ? 0.8 : 0;
  const comfort = spread ? clamp(1.1 - (p0 + p1) / 2, 0, 0.4) : e.kind === 'crossing' ? 0.3 : 0;
  let row = 0;
  const walkable = (o: number) => {
    const k = Math.round((o - shift) / STEP) + 32, rows = (e.verge ??= []);
    const exact = k >= 0 && k < 64 && Math.abs((o - shift) / STEP + 32 - k) < 1e-6;
    const seen = exact ? (rows[row] ??= new Uint8Array(64)) : null;
    if (seen?.[k]) return seen[k] === 1;
    const s = at!(gx(o), gz(o)), ok = SOFT.test(s) || PAVED.test(s);
    if (seen) seen[k] = ok ? 1 : 2;
    return ok;
  };
  const side = (sign: number, mid: number, pave: number) => {
    let o = mid, lane = mid;
    const laneEnd = shift + sign * pave, far = laneEnd + sign * spill;
    for (let k = STEP; k <= REACH; k += STEP) {
      const t = mid + sign * k, beyond = (t - laneEnd) * sign;
      if ((t - far) * sign > 0 || solid(w, e, t, o)) break;
      if (beyond > 0.01 && at && spread && !walkable(t)) break;
      o = t;
      if (beyond <= comfort + 0.01) lane = t;
    }
    got[0] = lane; got[1] = o;
  };
  let prev = shift, gap = 0, px = 0, pz = 0, joined = false;
  const gapAt: boolean[] = [];
  for (let i = 0; i < n; i++) {
    if (fixed) { c.lo[i] = -e.hw; c.hi[i] = e.hw; c.min[i] = -e.hw - (e.deck ? 0 : 0.2); c.max[i] = e.hw + (e.deck ? 0 : 0.2); continue; }
    e.line.sample((e.len * i) / last, q);
    let mid = footing(w, prev);
    if (prev !== shift && footing(w, shift) === shift && w.obs.clearLine(gx(prev), gz(prev), gx(shift), gz(shift), 0.3) && (!joined || w.obs.clearLine(px, pz, gx(shift), gz(shift), 0.3))) mid = shift;
    const x = gx(mid), z = gz(mid);
    if (Number.isNaN(mid) || (joined && w.obs.crossesWall(px, pz, x, z))) {
      gapAt[i] = true; gap++; joined = false;
      c.lo[i] = c.hi[i] = c.min[i] = c.max[i] = NaN; continue;
    }
    prev = mid; px = x; pz = z; joined = true;
    row = i;
    side(-1, mid, p0); c.lo[i] = got[0]; c.min[i] = got[1];
    side(1, mid, p1); c.hi[i] = got[0]; c.max[i] = got[1];
  }
  if (!gap) { taper(c); return c; }
  let i0 = 0, i1 = last;
  while (i0 < last && gapAt[i0]) i0++;
  while (i1 > i0 && gapAt[i1]) i1--;
  for (let i = i0; i < last; i++) if (gapAt[i] && gapAt[i + 1]) {
    if (e.a.edges.length === 1 && e.b.edges.length > 1) { i0 = i; while (i0 < i1 && gapAt[i0]) i0++; }
    else if (e.b.edges.length === 1 && e.a.edges.length > 1) { i1 = i - 1; break; }
  }
  if (gapAt[i0] || (i0 > 2 && e.a.edges.length > 1) || (i1 < last - 2 && e.b.edges.length > 1)) e.clipped = true;
  else {
    if (i0 > 0 && e.a.edges.length === 1) c.from = (e.len * i0) / last;
    if (i1 < last && e.b.edges.length === 1) c.to = (e.len * i1) / last;
    if (c.from > c.to - 1 && (c.from > 0 || c.to < e.len)) { c.from = c.to = (c.from + c.to) / 2; c.shut = true; }
  }
  for (let i = 0; i < n; i++) if (gapAt[i]) {
    const inside = i > i0 && i < i1;
    if (inside && (gapAt[i - 1] || gapAt[i + 1])) e.clipped = true;
    const j = i < i0 ? i0 : i > i1 ? i1 : Math.max(0, i - 1);
    for (const a of [c.lo, c.hi, c.min, c.max]) a[i] = Number.isNaN(a[j]) ? shift : a[j];
  }
  taper(c);
  return c;
}

function taper(c: Corridor) {
  const ease = (i: number, k: number) => {
    const mn = Math.max(c.min[i], c.min[k] - 0.7), mx = Math.min(c.max[i], c.max[k] + 0.7);
    if (mn > mx) return;
    c.min[i] = mn; c.max[i] = mx;
    c.lo[i] = clamp(c.lo[i], mn, mx); c.hi[i] = clamp(c.hi[i], mn, mx);
  };
  for (let i = 1; i <= c.last; i++) ease(i, i - 1);
  for (let i = c.last - 1; i >= 0; i--) ease(i, i + 1);
}

export function bandAt(e: WEdge, s: number, dir: number, o: Band): Band {
  const c = e.corridor!;
  if (dir < 0) s = e.len - s;
  const f = clamp(s / (e.len || 1), 0, 1) * c.last, i = Math.min(c.last - 1, Math.floor(f)), j = i + 1;
  let lo = Math.max(c.lo[i], c.lo[j]), hi = Math.min(c.hi[i], c.hi[j]), min = Math.max(c.min[i], c.min[j]), max = Math.min(c.max[i], c.max[j]);
  if (min > max - 0.2) {
    const ahead = dir > 0 ? j : i, behind = dir > 0 ? i : j, t = dir > 0 ? f - i : j - f;
    const k = t < 0.5 && c.max[behind] - c.min[behind] < c.max[ahead] - c.min[ahead] ? behind : ahead;
    lo = c.lo[k]; hi = c.hi[k]; min = c.min[k]; max = c.max[k];
  }
  if (lo > hi) lo = hi = clamp((lo + hi) / 2, min, max);
  if (dir > 0) { o.lo = lo; o.hi = hi; o.min = min; o.max = max; } else { o.lo = -hi; o.hi = -lo; o.min = -max; o.max = -min; }
  return o;
}
