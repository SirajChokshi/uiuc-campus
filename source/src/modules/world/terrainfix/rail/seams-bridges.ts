
import { banked, plane, soft, type Bank, type Hold, type Run, type Station } from '../../infra/earthworks/bank.ts';
import type { Abut } from '../../infra/earthworks/meet.ts';
import { CREST, REACH } from '../../infra/earthworks/shared.ts';
import { clamp, lerp, smooth } from '../../util.ts';

const UNDER = 0.3, TUCK = 0.3;
const MEET = 4;
const LEAST = 0.5;

export interface Taper {
  kind: 'wall';
  s: number; dir: number; len: number;
  head: number; base: number; over: number;
  tip: number;
  run: Run;
}
export interface Meet { kind: 'slab'; s: number; dir: number; len: number; run: Run; slab: Run }
export interface Cross { kind: 'cross'; s: number; dir: number; len: number; head: number; foot: number; run: Run }
export type Join = Taper | Meet | Cross;

const BAY = 3;
const FLAT = [0, 0.4, 0.85, 1];
interface Paving { us: number[]; s0: number; w: number; edges: number[][] }

const joins = new WeakMap<Bank, Join[]>(), paving = new WeakMap<Run, Paving>();

export const joinsOf = (B: Bank): Join[] => joins.get(B) ?? NONE;
const NONE: Join[] = [];

const rise = (q: Station) => q.top - q.gy;
const ground = (B: Bank, q: Station, o: number) => B.M.t.at(q.x + q.nx * o, q.z + q.nz * o);

export const cornered = (w: Abut | undefined) => !!w && w.winged && !w.sweep && w.o0 > CREST && w.o1 - w.o0 < 2.5;

const NARROW = 0.6;

export function carryWalls(S: Station[], want: Hold[]) {
  const sheer = (q: Station) => q.join === 0 && rise(q) > 0.3 && (q.toe - CREST < NARROW || rise(q) > 1.5 * (q.toe - CREST));
  for (let i = 1; i < S.length; i++) if (want[i - 1] === 'wall' && soft(want[i]) && sheer(S[i])) want[i] = 'wall';
  for (let i = S.length - 2; i >= 0; i--) if (want[i + 1] === 'wall' && soft(want[i]) && sheer(S[i])) want[i] = 'wall';
}

const headOf = (B: Bank) => (B.bed.laid ? B.bed.toe - 0.4 : CREST + 0.15);
const crownOf = (B: Bank, q: Station) => (B.bed.laid ? q.top - 0.2 : q.top + 0.03);

function squareStubs(B: Bank) {
  const S = B.S;
  for (const k of [0, 1]) {
    const w = B.walls[k], r = B.runs[k ? B.runs.length - 1 : 0], next = B.runs[k ? B.runs.length - 2 : 1];
    if (!w || w.winged || !next || r.hold !== 'wall' || r.plain || next.plain || !soft(next.hold) || S[r.i1].s - S[r.i0].s > 6) continue;
    const root = S[k ? r.i1 : r.i0].foot;
    for (let i = r.i0; i <= r.i1; i++) if (S[i].foot > root) { S[i].foot = root; S[i].gy = ground(B, S[i], root); }
  }
}

export function layPaving(B: Bank) {
  const S = B.S, L = B.M.L;
  for (const r of B.runs) {
    if (r.hold !== 'slab' || r.plain) continue;
    const k = r.i0 === 0 && B.walls[0]?.winged ? 0 : r.i1 === S.length - 1 && B.walls[1]?.winged ? 1 : -1;
    const idx: number[] = [];
    for (let i = r.i0; i <= r.i1; i++) idx.push(i);
    if (k === 1) idx.reverse();
    const s0 = S[idx[0]].s, total = Math.abs(S[idx[idx.length - 1]].s - s0), d = (i: number) => Math.abs(S[i].s - s0);
    const own = idx.map((i) => { const q = S[i], drop = q.top - q.low; return CREST + Math.max(0.05, q.toe - CREST) * clamp((drop - 0.3) / Math.max(drop, 0.35), 0.3, 1); });
    const even = idx.map((i, n) => {
      let sum = 0, w = 0;
      idx.forEach((j, m) => { const f = Math.max(0, 1 - Math.abs(d(i) - d(j)) / 7); sum += own[m] * f; w += f; });
      return clamp(sum / w, own[n] - 0.6, own[n] + 0.6);
    });
    const w = k < 0 ? undefined : B.walls[k as 0 | 1], held = w ? Math.max(w.o0 + 0.8, w.o1 + 0.5) : 0;
    const span = Math.min(total, clamp(REACH + 3 * Math.abs(held - even[0]), REACH, 18));
    const laid = idx.map((i, n) => (w ? lerp(even[n], held, 1 - smooth(0, span, d(i))) : even[n]));
    idx.forEach((i, n) => {
      const q = S[i], o = laid[n] + 0.3;
      if (laid[n] > q.foot + 0.05 && d(i) > 0.5 && L.onRoad(q.x + q.nx * o, q.z + q.nz * o, 0.2)) return;
      q.foot = laid[n]; q.gy = ground(B, q, q.foot);
    });
    const q = S[idx[0]], a = headOf(B), run = Math.max(0.3, q.foot - a);
    let u = 0.4, v = 0.85;
    if (w && q.join < 0.3) {
      u = clamp((w.o0 + Math.min(1.2, Math.max(0.1, w.o1 - w.o0) * 0.25) - a) / run, 0.15, 0.6);
      v = clamp((w.o1 - a) / run, u + 0.2, 0.95);
    }
    const s1 = S[r.i0].s, n = Math.max(1, Math.round(total / BAY)), e = {} as Station;
    const edges = Array.from({ length: n + 1 }, (_, i) => profile(B, B.sect(s1 + (total * i) / n, e), u, v));
    paving.set(r, { us: [0, u, v, 1], s0: s1, w: total / n, edges });
  }
}

function profile(B: Bank, q: Station, u: number, v: number) {
  const a = headOf(B), b = Math.max(a + 0.3, q.foot), y0 = crownOf(B, q), y1 = q.gy + 0.06;
  const out = [0, u, v, 1].flatMap((t) => [lerp(a, b, t), lerp(y0, y1, t)]);
  if (q.off >= REACH || q.join >= 0.3) return out;
  const f = 1 - smooth(REACH - 2, REACH, q.off);
  out[1] = lerp(y0, Math.max(q.gy - 0.2, banked(B, q, a, y0, y1)), f);
  for (const i of [2, 4]) out[i + 1] = lerp(out[i + 1], Math.max(out[i + 1], Math.min(out[i - 1], banked(B, q, out[i], out[i + 1], y1))), f);
  return out;
}

const pavingOf = (B: Bank, q: Station) => { const i = B.cellAt(q.s); return paving.get(B.run(i)) ?? (i > 0 ? paving.get(B.run(i - 1)) : undefined); };
export const baysOf = (r: Run) => { const P = paving.get(r)!; return { a: P.s0, n: P.edges.length - 1, w: P.w, us: P.us }; };

function profileAt(B: Bank, q: Station, r?: Run) {
  const P = (r && paving.get(r)) ?? pavingOf(B, q);
  if (!P) return { us: FLAT, v: profile(B, q, FLAT[1], FLAT[2]) };
  const x = clamp((q.s - P.s0) / P.w, 0, P.edges.length - 1), i = Math.min(P.edges.length - 2, Math.floor(x)), t = x - i;
  return { us: P.us, v: P.edges[i].map((v, k) => lerp(v, P.edges[i + 1][k], t)) };
}

export function pavingAt(B: Bank, q: Station, u: number, r?: Run): [number, number] {
  const { us, v } = profileAt(B, q, r), k = u <= us[1] ? 0 : u <= us[2] ? 1 : 2, i = k * 2, t = (u - us[k]) / (us[k + 1] - us[k]);
  return [lerp(v[i], v[i + 2], t), lerp(v[i + 1], v[i + 3], t)];
}

export function pavingY(B: Bank, q: Station, o: number, r?: Run) {
  const { v } = profileAt(B, q, r);
  if (o <= v[0]) return lerp(q.top - 0.06, v[1], clamp((o - CREST) / Math.max(0.05, v[0] - CREST), 0, 1));
  const i = o <= v[2] ? 0 : o <= v[4] ? 2 : 4;
  return lerp(v[i + 1], v[i + 3], clamp((o - v[i]) / (v[i + 2] - v[i]), 0, 1));
}

export function planJoins(B: Bank, wallOf: (B: Bank, q: Station) => { base: number; head: number; top: number }) {
  const S = B.S, out: Join[] = [], q = {} as Station;
  squareStubs(B);
  const hard = (r?: Run) => !!r && !r.plain && !soft(r.hold);
  B.runs.forEach((r, i) => {
    if (r.plain || !soft(r.hold)) return;
    const a = S[r.i0].s, b = S[r.i1].s, both = hard(B.runs[i - 1]) && hard(B.runs[i + 1]);
    for (const dir of [1, -1]) {
      const o = B.runs[i - dir];
      if (!hard(o)) continue;
      const s = dir > 0 ? a : b;
      let room = both ? (b - a) / 2 - 0.5 : b - a - 0.5;
      for (const c of B.culverts) { const d = (S[c].s - s) * dir; if (d > 0) room = Math.min(room, d - 7); }
      if (B.walls[dir > 0 ? 1 : 0]) room = Math.min(room, (dir > 0 ? B.s1 - s : s - B.s0) - REACH * 0.6);
      for (let d = 0; d <= Math.min(room, 10); d += 1) if (B.sect(s + d * dir, q).join > 0) { room = d - 1; break; }
      B.sect(s, q);
      if (o.hold === 'slab') {
        const len = Math.min(MEET, room);
        if (len >= 1) out.push({ kind: 'slab', s, dir, len, run: r, slab: o });
        continue;
      }
      const h = rise(q), w = wallOf(B, q), len = Math.min(room, clamp(1.8 * h, 4, 9)), tip = B.sect(s + dir * len, {} as Station).foot;
      if (h < LEAST || len < 1.5 || tip - CREST < NARROW) continue;
      const T: Taper = { kind: 'wall', s, dir, len, head: w.head, base: w.base, over: w.top - q.top, tip, run: r };
      if (spill(B, T) < 0.6) { out.push(T); continue; }
      const near = S.filter((c) => (c.s - s) * dir > -1e-6 && (c.s - s) * dir < len);
      out.push({ kind: 'cross', s, dir, len, head: w.head, foot: Math.max(tip, ...near.map((c) => c.foot)), run: r });
    }
  });
  if (out.length) joins.set(B, out);
}

function spill(B: Bank, j: Taper) {
  const q = {} as Station;
  let most = 0;
  for (let t = 0; t < 1; t += 0.1) {
    B.sect(j.s + j.dir * j.len * t, q);
    const o = taperAt(B, j, q, t).base + 0.1;
    most = Math.max(most, plane(q.top, q.toe, q.low, o) - ground(B, q, o));
  }
  return most;
}

export function joinAt(B: Bank, r: Run | undefined, s: number): [Join, number] | undefined {
  const list = joins.get(B);
  if (!list) return undefined;
  for (const j of list) {
    const d = (s - j.s) * j.dir;
    if (d >= -1e-6 && d < j.len && (!r || j.run === r)) return [j, Math.max(0, d) / j.len];
  }
  return undefined;
}

export const joined = (B: Bank, a: number, b: number) => joinsOf(B).some((j) => Math.min(j.s, j.s + j.dir * j.len) < b && Math.max(j.s, j.s + j.dir * j.len) > a);

export function taperAt(B: Bank, j: Taper, q: Station, t: number) {
  const full = q.top + j.over - UNDER, root = j.head - TUCK;
  const end = lerp(lerp(root, j.tip, t), q.foot, smooth(0.8, 1, t)), g = ground(B, q, end);
  const y = lerp(full, g, t), head = end + lerp(TUCK, 0.15, t);
  return { end, y, g, head, base: head + (j.base - j.head) * (1 - t), top: y + lerp(UNDER, -0.3, smooth(0.6, 1, t)) };
}

const crossEnd = (j: Cross, end: number, t: number) => Math.max(end, lerp(j.foot, end, smooth(0.5, 1, t)));

export function endOf(B: Bank, r: Run, q: Station, end: number) {
  const J = joinAt(B, r, q.s);
  if (!J) return end;
  const [j, t] = J;
  if (j.kind === 'cross') return crossEnd(j, end, t);
  return j.kind === 'wall' ? taperAt(B, j, q, t).end : lerp(pavingAt(B, q, 1, j.slab)[0], end, smooth(0, 1, t));
}

export function bend(B: Bank, r: Run | undefined, q: Station, u: number, end: number, P: { o: number; y: number; g: number; soil: number; agg: number; cover: number; settle: number }) {
  const J = joinAt(B, r, q.s);
  if (!J) return;
  const [j, t] = J;
  if (j.kind === 'cross') {
    const e = crossEnd(j, end, t), f = smooth(0.3, 1, t);
    P.o = lerp(CREST, e, u); P.g = ground(B, q, P.o);
    const held = lerp(q.top - 0.06, ground(B, q, e), clamp((P.o - j.head + TUCK) / Math.max(0.5, e - j.head + TUCK), 0, 1));
    P.y = Math.max(P.g, lerp(held, P.y, f));
  } else if (j.kind === 'wall') {
    const T = taperAt(B, j, q, t), f = smooth(0.5, 1, t), full = q.top + j.over - UNDER;
    P.o = lerp(CREST, T.end, u); P.g = ground(B, q, P.o);
    const held = lerp(full, T.y, u);
    P.y = Math.max(P.g, u >= 1 ? T.y : lerp(held, Math.max(P.y, P.g), f));
    P.agg = Math.max(P.agg, 1.2 * (1 - smooth(0.05, 0.35, t)));
    P.cover = lerp(1, P.cover, f); P.settle *= f;
  } else {
    const f = smooth(0, 1, t), b = pavingAt(B, q, 1, j.slab)[0];
    P.o = lerp(CREST, lerp(b, end, f), u); P.g = ground(B, q, P.o);
    P.y = Math.max(P.g, lerp(u >= 1 ? P.g : pavingY(B, q, P.o, j.slab) - 0.04, P.y, f));
  }
}

export function joinStops(B: Bank, a: number, b: number, far: boolean) {
  const out: number[] = [];
  for (const j of joinsOf(B)) {
    const n = far ? 2 : Math.max(3, Math.ceil(j.len / 1.2));
    for (let i = 1; i <= n; i++) { const s = j.s + (j.dir * j.len * i) / n; if (s > a + 0.3 && s < b - 0.3) out.push(s); }
  }
  return out;
}

export function crowds(B: Bank, r: Run | undefined, s: number, u: number) {
  const J = joinAt(B, r, s);
  return J?.[0].kind === 'wall' && (J[1] < 0.3 || u > 0.8);
}
