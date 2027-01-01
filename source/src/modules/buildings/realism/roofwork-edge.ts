import { shingleCap } from './fvl/scan-tile/lines.ts';
import { storeOf } from '../../world/storefronts/fuel-store.ts';
import { rimEnds } from '../fixes/skillion.ts';
import { gablesOf } from '../gable.ts';
import { rakeJoints } from '../lead-facades/eave-fit.ts';
import { midGutter, keptRuns, lessGiven } from '../fixes/shared-walls.ts';
import { at, isBrick, isStone, mixc, shade, type MeshBuf, type P3, type Surf } from '../mesh.ts';
import { inMass, type Detail, type Mass, type Wall } from '../model.ts';
import { edgesOf, offsetRing, type Edge, type Ring } from '../poly.ts';
import type { RoofPlan } from '../roof.ts';
import { splashTilt, spoutFoot } from '../fixes/fv3-downspouts.ts';
import { trimCleared, trimLeft } from './mf-craft-trimband.ts';
import { FIN, S, UP, DOWN, add3, channel, hash, mix3, poly, tube } from './roofwork-kit.ts';
import { Clutter, isGrand, isHome, lum, type Site } from './roofwork-site.ts';
import { carriesBalustrade } from '../lead-facades/eave-balustrade.ts';
import { survey, yOn, type Slope } from './roofwork-slope.ts';
import * as truth from './fvl/true-rooftop/drain.ts';

const dn = (p: P3, k: number): P3 => [p[0], p[1] - k, p[2]];
const key = (p: P3) => `${Math.round(p[0] * 20)},${Math.round(p[2] * 20)}`;

export const trimOf = (t: Surf): Surf => (t.s === S.wood && lum(t.c) > 0.6 ? { c: t.c, s: S.plain } : t);

const gutterPaint = (s: Site) => truth.gutterOf(s, guessedPaint(s));
function guessedPaint(s: Site): { c: number; fin: number; surf: number } {
  const st = s.d.style, v = s.model.seed % 7;
  if (isGrand(st.arch)) return v % 2 ? { c: 0x6f9a8a, fin: FIN.enamel, surf: S.plain } : { c: 0x5b4636, fin: FIN.enamel, surf: S.plain };
  if (v === 0 && !st.trimGiven && lum(st.trim.c) > 0.6) return { c: 0x4a3c32, fin: FIN.enamel, surf: S.plain };
  return { c: shade(st.trim.c, 0.97), fin: FIN.enamel, surf: S.plain };
}

interface Run { a: P3; b: P3; n: [number, number]; over: number; j0?: Run; j1?: Run }

const TUCK = -0.02;
const KSTYLE: [number, number][] = [[TUCK, -0.14], [0.09, -0.14], [0.105, -0.1], [0.14, -0.05], [0.145, -0.015], [0.125, -0.01]];
const QUICK: [number, number][] = [[TUCK, -0.14], [0.1, -0.14], [0.145, -0.03], [0.13, -0.012]];
const HALF: [number, number][] = [[TUCK, -0.02], [0.02, -0.1], [0.06, -0.15], [0.11, -0.165], [0.16, -0.14], [0.2, -0.08], [0.205, -0.02], [0.185, -0.02]];

function extrude(m: MeshBuf, a: P3, b: P3, n: [number, number], prof: [number, number][], e0: [number, number], e1: [number, number], scale = 1, tone?: (i: number) => number) {
  const P = (p: P3, e: [number, number], k: [number, number]): P3 => [p[0] + e[0] * k[0] * scale, p[1] + k[1] * scale, p[2] + e[1] * k[0] * scale];
  for (let i = 0; i < prof.length - 1; i++) {
    const u = prof[i], v = prof[i + 1], dout = v[0] - u[0], dup = v[1] - u[1];
    poly(m, [P(a, e0, u), P(b, e1, u), P(b, e1, v), P(a, e0, v)], [n[0] * dup, -dout, n[1] * dup], tone?.(i));
  }
}

function gutter(m: MeshBuf, r: Run, prof: [number, number][], k: number, paint: { c: number; fin: number; surf: number }) {
  const end = (j?: Run): [number, number] => {
    if (!j) return r.n;
    const t = 1 / Math.max(0.5, 1 + r.n[0] * j.n[0] + r.n[1] * j.n[1]);
    return [(r.n[0] + j.n[0]) * t, (r.n[1] + j.n[1]) * t];
  };
  const e0 = end(r.j0), e1 = end(r.j1), lip = prof[prof.length - 1];
  m.paint({ c: paint.c, s: paint.surf }, paint.fin);
  extrude(m, r.a, r.b, r.n, prof, e0, e1, k, (i) => 0.82 + (0.2 * i) / prof.length);
  const P = (p: P3, e: [number, number], o: number, y: number): P3 => [p[0] + e[0] * o * k, p[1] + y * k, p[2] + e[1] * o * k];
  for (const [o, s] of [[r.j0, -1], [r.j1, 1]] as [Run | undefined, number][]) if (!o) {
    const p = s < 0 ? r.a : r.b, outline: [number, number][] = [[0.001, prof[0][1] > -0.1 ? prof[0][1] : -0.02], ...prof];
    poly(m, outline.map(([u, v]) => P(p, r.n, u, v)), [(r.b[0] - r.a[0]) * s, 0, (r.b[2] - r.a[2]) * s], 0.95);
  }
  poly(m, [P(r.a, e0, lip[0], lip[1]), P(r.b, e1, lip[0], lip[1]), P(r.b, e1, lip[0] * 0.85, -0.09), P(r.a, e0, lip[0] * 0.85, -0.09)], [-r.n[0], 0.3, -r.n[1]], 0.62);
  m.paint({ c: 0x3f3830, s: S.plain }, FIN.hollow);
  poly(m, [P(r.a, e0, TUCK, -0.09), P(r.b, e1, TUCK, -0.09), P(r.b, e1, lip[0] * 0.85, -0.09), P(r.a, e0, lip[0] * 0.85, -0.09)], UP, 1.4);
}

export function eaves(s: Site, R: RoofPlan, lite: boolean) {
  const { m, d, q } = s, st = d.style, grand = isGrand(st.arch), exposed = st.feat.has('brackets') && (st.arch === 'house' || !st.cornice);
  const trim: Surf = trimOf(st.trim);
  const ends = new Map<string, number>();
  for (const { q: Q } of R.eaves) for (const p of [Q[2], Q[3]]) ends.set(key(p), (ends.get(key(p)) ?? 0) + 1);
  const drip = mixc(st.roof.c, 0x6b6660, 0.45);
  const runs: Run[] = [];

  const mono = R.shape === 'skillion', bare = mono ? rimEnds(R.eaves) : undefined;
  const joint = rakeJoints(m, R, trim);
  for (const { q: Q, rake, inner } of R.eaves) {
    const [A, B, C, D] = Q;
    if (inner) { m.paint(trim, FIN.enamel); poly(m, Q.map((p) => dn(p, 0.2)), DOWN, 0.75); continue; }
    let lx = C[0] - D[0], lz = C[2] - D[2];
    const L = Math.hypot(lx, lz);
    if (L < 0.02) continue;
    lx /= L; lz /= L;
    let n: [number, number] = [-lz, lx];
    const ox = (C[0] + D[0] - A[0] - B[0]) / 2, oz = (C[2] + D[2] - A[2] - B[2]) / 2;
    if (ox * n[0] + oz * n[1] < 0) n = [-n[0], -n[1]];
    const over = Math.abs(ox * n[0] + oz * n[1]), out: P3 = [n[0], 0, n[1]];
    const tilt = Math.abs(C[1] - D[1]), drains = mono && !rake && tilt < Math.max(0.03, L * 0.08), level = drains || (!rake && tilt < 0.03);
    const boxed = level && !exposed && st.cornice <= 0 && A[1] - D[1] < 0.75;
    const under = (p: P3) => dn(p, 0.2);
    const inA = boxed ? ([A[0], D[1] - 0.2, A[2]] as P3) : under(A), inB = boxed ? ([B[0], C[1] - 0.2, B[2]] as P3) : under(B);
    m.paint({ c: drip, s: S.plain }, FIN.enamel);
    if (!lite) extrude(m, D, C, n, [[0.018, -0.045], [0.012, 0.0], [-0.02, 0.002]], n, n);
    m.paint(trim, FIN.enamel);
    poly(m, [under(D), under(C), C, D], out, [0.96, 0.96, 0.9, 0.9]);
    poly(m, [inA, inB, under(C), under(D)], DOWN, [0.62, 0.62, 0.86, 0.86]);
    if (!lite && !level) {
      poly(m, [add3(under(D), [0, 0.03, 0]), add3(under(C), [0, 0.03, 0]), add3(add3(C, out, 0.015), [0, -0.08, 0]), add3(add3(D, out, 0.015), [0, -0.08, 0])], out, 1.03);
      if (over > 0.25) poly(m, [dn(A, 0.42), dn(B, 0.42), under(B), under(A)].map((p) => add3(p, out, 0.035)), out, 0.85);
    }
    if (boxed && !lite && A[1] - D[1] > 0.02 && isHome(st.arch)) poly(m, [dn(inA, 0.14), dn(inB, 0.14), inB, inA].map((p) => add3(p, out, 0.03)), out, [0.9, 0.9, 0.75, 0.75]);
    for (const [I, O, U, sg] of [[A, D, inA, -1], [B, C, inB, 1]] as [P3, P3, P3, number][]) if (bare ? bare(I, O, sg < 0 ? B : A) : ends.get(key(O)) === 1) {
      m.paint(trim, FIN.enamel);
      poly(m, [U, under(O), O, I], [lx * sg, 0, lz * sg], 0.95);
    } else if (boxed && !bare) joint(I, O, U, [lx * sg, 0, lz * sg]);
    if (level && L > 0.4 && over > (isHome(st.arch) ? 0.03 : 0.1)) { const drop = (p: P3) => dn(add3(p, out, 0.012), 0.05); runs.push({ a: drop(D), b: drop(C), n, over: over + 0.012 }); }
  }

  if (!R.eaves.length && R.faces.length && R.shape !== 'flat' && R.shape !== 'dome' && R.variant !== 'conical' && R.variant !== 'sawtooth' && !st.feat.has('crenellation') && !(st.feat.has('balustrade') && carriesBalustrade(d))) bareEdges(s, R, runs);
  if (R.shape === 'gabled' && R.eaves.length && !R.eaves.some((e) => e.rake) && R.variant) bareEdges(s, R, runs, true);

  if (st.arch === 'greenhouse' || st.arch === 'canopy' || q.y1 - q.y0 > 32 || (lite && st.arch === 'shed')) return;
  const paint = gutterPaint(s), prof = grand ? HALF : lite ? QUICK : KSTYLE, k = isHome(st.arch) ? 1.15 : 1.25;
  const starts = new Map(runs.map((r) => [key(r.a), r]));
  for (const r of runs) { const o = starts.get(key(r.b)); if (o && o !== r && Math.abs(o.a[1] - r.b[1]) < 0.05) { r.j1 = o; o.j0 = r; } }
  for (const r of runs) gutter(m, r, prof, k, paint);
  const D = truth.drainOf(s), pipe = truth.pipeOf(s, paint);
  const had = st.arch !== 'shed' || q.area > 25 ? downspouts(s, mono ? runs.filter((r) => r.over < 1.5) : runs, pipe, k, prof === HALF) : [];
  if (D?.sides && !lite) truth.addPipes(s, D, [...had, ...(hung.get(s) ?? [])], pipe, { find: () => finder(s), leader: (e, t, y, out, f, p, head) => leader(s, e, t, y, out, f.foot, f.off, f.grounded, p, 1.3, false, head) });
}
const hung = new WeakMap<Site, Edge[]>();

function bareEdges(s: Site, R: RoofPlan, runs: Run[], rakesOnly = false) {
  const { m, d } = s, st = d.style;
  if (!rakesOnly) for (const w of d.walls) {
    const e = w.e;
    if (w.arc || e.len < 1) continue;
    for (const r of w.runs) {
      if (r.hide > R.eave - 0.3) continue;
      for (const [a, b] of open(r.s0, r.s1, w)) {
        if (b - a < 1) continue;
        const H = (t: number) => { const p = at(e, t, 0, -0.3); return R.heightAt(p[0], p[2]); };
        const mid = H((a + b) / 2), far = (() => { const p = at(e, (a + b) / 2, 0, -1.3); return R.heightAt(p[0], p[2]); })();
        if (R.walls.some((g) => g.e.nx * e.nx + g.e.nz * e.nz > 0.95 && Math.abs((g.e.a[0] - e.a[0]) * e.nx + (g.e.a[1] - e.a[1]) * e.nz) < 0.4 && g.pts.some((p) => { const t = (p[0] - e.a[0]) * e.tx + (p[2] - e.a[1]) * e.tz; return t > a + 0.3 && t < b - 0.3 && p[1] > R.eave + 0.3; }))) continue;
        if (far - mid < 0.1 || mid - (far - mid) * 0.3 > R.eave + 0.3) continue;
        const n: [number, number] = [e.nx, e.nz];
        if (st.cornice > 0) continue;
        const A = at(e, a, R.eave, 0), B = at(e, b, R.eave, 0);
        m.paint(trimOf(st.trim), FIN.enamel);
        extrude(m, A, B, n, [[0, -0.2], [0.06, -0.2], [0.06, 0.005], [0, 0.005]], n, n, 1, (i) => [0.7, 0.97, 1][i]);
        if (isHome(st.arch) || st.arch === 'utility') runs.push({ a: at(e, a, R.eave - 0.01, 0.06), b: at(e, b, R.eave - 0.01, 0.06), n, over: 0.06 });
      }
    }
  }
  if (st.cornice > 0 || !(isHome(st.arch) || st.arch === 'utility')) return;
  m.paint(trimOf(st.trim), FIN.enamel);
  for (const g of gablesOf(R)) {
    const e = g.e, n: [number, number] = [e.nx, e.nz];
    for (const k of g.segs) {
      if (k.s1 - k.s0 < 0.3) continue;
      const p = at(e, (k.s0 + k.s1) / 2, 0, 0.3);
      if (buried(s, p[0], p[2], (k.y0 + k.y1) / 2 - 0.2)) continue;
      extrude(m, at(e, k.s0, k.y0), at(e, k.s1, k.y1), n, [[0, -0.2], [0.08, -0.2], [0.08, 0.02], [-0.05, 0.03]], n, n, 1, (i) => [0.65, 0.97, 1][i]);
    }
  }
}

function buried(s: Site, x: number, z: number, y: number) {
  return s.model.masses.some((o, i) => o !== s.q && inMass(o, x, z) && o.y0 < y && Math.max(o.y1, s.model.detail![i].roof.heightAt(x, z)) > y);
}

function open(a: number, b: number, w: Wall): [number, number][] {
  const cut = w.fit ? [...w.fit.crests.map((g) => [g.s0, g.s1]), ...w.fit.crossings, ...w.fit.dormers.filter((g) => g.kind === 'wall').map((g) => [g.s0, g.s1])] : [];
  if (!cut.length) return [[a, b]];
  const out: [number, number][] = [];
  let t = a;
  for (const [p, q] of cut.sort((x, y) => x[0] - y[0])) { if (p > t) out.push([t, Math.min(p, b)]); t = Math.max(t, q); }
  if (b > t) out.push([t, b]);
  return out.filter(([p, q]) => q > p);
}

const wallUnder = (s: Site, x: number, z: number, n: [number, number]) => {
  let best: { w: Wall; t: number; off: number } | undefined;
  for (const w of s.d.walls) {
    const e = w.e;
    if (e.nx * n[0] + e.nz * n[1] < 0.97) continue;
    const dx = x - e.a[0], dz = z - e.a[1], t = dx * e.tx + dz * e.tz, off = dx * e.nx + dz * e.nz;
    if (t < -0.2 || t > e.len + 0.2 || off < -0.1 || off > 4.5) continue;
    if (!best || Math.abs(off) < Math.abs(best.off)) best = { w, t, off };
  }
  return best;
};

function finder(s: Site) {
  const { q, model } = s;
  const f = s.m, near = Clutter.under(f, s.i0, s.i1, q.y1 - 0.2);
  const glass = new Map<object, { s0: number; s1: number }[]>();
  return (w: Wall, t: number, top: number) => {
    const e = w.e, r = w.runs.find((r) => t > r.s0 + 0.12 && t < r.s1 - 0.12);
    if (!r || w.arc || w.taken.length || midGutter(e, t)) return undefined;
    const g = spoutFoot(q, e, r, t), grounded = q.grounded && r.hide === -Infinity && r.clear > 1;
    let foot = g;
    if (!grounded) {
      const p = at(e, t, 0, 0.4);
      foot = -Infinity;
      model.masses.forEach((o, i) => { if (o !== q && inMass(o, p[0], p[2]) && o.y0 < top) foot = Math.max(foot, model.detail![i].roof.heightAt(p[0], p[2])); });
      if (foot < q.y0 - 1 || foot === -Infinity) return undefined;
      if (r.hide > q.y0 && !r.own) return undefined;
    }
    if (top - foot < 1.6) return undefined;
    let gl = glass.get(r);
    if (!gl) glass.set(r, (gl = s.glazing(w, r)));
    if (gl.some((o) => t > o.s0 - 0.15 && t < o.s1 + 0.15)) return undefined;
    for (const o of s.doors) if (o.wall === w && Math.abs(o.s - t) < Math.max(o.span, o.w) / 2 + 0.5) return undefined;
    for (const k of model.columns ?? []) if (k.wall === w && k.at.some((c) => Math.abs(c - t) < k.r + 0.4)) return undefined;
    const F = w.fit;
    if (F) {
      const hit = (l: { s0: number; s1: number }[]) => l.some((o) => t > o.s0 - 0.2 && t < o.s1 + 0.2);
      if (hit(F.panels.filter((p) => Math.abs(p.depth) > 0.02 || p.win || p.glass !== undefined)) || hit(F.balconies) || hit(F.shades) || hit(F.bows) || hit(F.portals) || hit(F.dormers.filter((o) => o.inset < 1)) || hit(F.crests) || hit(F.cuts.filter((c) => !c.coat))) return undefined;
    }
    const band = Math.max(w.style.plinthH > 0.15 ? 0.07 : 0, ...(F?.bands.map((b) => b.depth) ?? []), w.style.bands || w.style.ground ? 0.12 : 0);
    if (band > 0.3) return undefined;
    if (near.blocks(e, t - 0.12, t + 0.12, foot + 0.35, top - 0.9, band + 0.1, 0.9)) return undefined;
    return { foot, grounded, off: Math.max(0.02, Math.min(band, 0.2)) };
  };
}

function downspouts(s: Site, runs: Run[], paint: { c: number; fin: number; surf: number }, k: number, round: boolean) {
  const len = (r: Run) => Math.hypot(r.b[0] - r.a[0], r.b[2] - r.a[2]);
  const fr = s.model.front ?? [0, 0], home = isHome(s.d.style.arch);
  const D = truth.drainOf(s);
  const rank = (r: Run) => len(r) * (1 - 0.5 * Math.max(0, r.n[0] * fr[0] + r.n[1] * fr[1])) + (D && truth.piped(D, { nx: r.n[0], nz: r.n[1] }) ? 1000 : 0);
  const ranked = [...runs].sort((a, b) => rank(b) - rank(a)), long = ranked.filter((r) => len(r) > 2.5);
  const on: Edge[] = [];
  if (!(home ? runs : long).length) return on;
  const find = finder(s), placed: P3[] = [], cap = s.q.area > 600 ? 12 : 6;
  const hang = (list: Run[], reach: number, least: number) => {
    for (const r of list) {
      const L = len(r);
      if (placed.length >= cap) break;
      const mid = mix3(r.a, r.b, 0.5), hit = wallUnder(s, mid[0], mid[2], r.n);
      if (!hit || (least < 1 && hit.off > Math.max(1.2, r.over + 0.3))) continue;
      const { w } = hit, e = w.e;
      const T = (p: P3) => (p[0] - e.a[0]) * e.tx + (p[2] - e.a[1]) * e.tz;
      const pad = least < 1 ? 0.12 : 0.2, t0 = Math.max(0.15, Math.min(T(r.a), T(r.b)) + pad), t1 = Math.min(e.len - 0.15, Math.max(T(r.a), T(r.b)) - pad);
      if (t1 - t0 < least) continue;
      const want = Math.max(1, Math.min(3, Math.ceil(L / 16))), out = hit.off + 0.07 * k, y = r.a[1] - 0.13 * k;
      const tries = want === 1 ? (hash(r.a[0], r.a[2]) < 0.5 ? [[t0, 1], [t1, -1]] : [[t1, -1], [t0, 1]]) : [[t0, 1], [t1, -1], ...Array.from({ length: want - 2 > 0 ? want - 2 : 0 }, (_, i) => [t0 + ((t1 - t0) * (i + 1)) / (want - 1), 1])];
      let made = 0;
      for (const [from, dir] of tries) {
        if (made >= want) break;
        for (let j = 0; j * 0.15 < reach; j++) {
          const t = from + dir * j * 0.15;
          if (t < t0 || t > t1) break;
          const p = at(e, t, y, 0);
          if (placed.some((o) => Math.hypot(o[0] - p[0], o[2] - p[2]) < 5)) break;
          const c = find(w, t, y);
          if (!c) continue;
          leader(s, e, t, y, out, c.foot, c.off, c.grounded, paint, k, round);
          placed.push(p); on.push(e); made++;
          break;
        }
      }
    }
  };
  hang(long, 1.8, 1.5);
  if (home && !placed.length) hang(ranked, Infinity, 0.2);
  return on;
}

function leader(s: Site, e: Edge, t: number, y: number, out: number, foot: number, off: number, splash: boolean, paint: { c: number; fin: number; surf: number }, k: number, round: boolean, head = false) {
  const m = s.m, hw = 0.045 * k, hd = 0.035 * k, wallO = off + hd + 0.01, side: P3 = [-e.tx, 0, -e.tz];
  const drop = Math.max(0, out - wallO);
  const path: P3[] = [at(e, t, y + 0.02, out)];
  if (drop > 0.04) path.push(at(e, t, y - 0.1, out), at(e, t, y - 0.1 - drop * 0.9, wallO));
  const low = path[path.length - 1][1];
  if (low < foot + 0.8) return;
  path.push(at(e, t, foot + 0.4, wallO));
  if (splash) path.push(at(e, t, foot + 0.14, wallO + 0.32)); else path.push(at(e, t, foot, wallO));
  m.paint({ c: paint.c, s: paint.surf }, paint.fin);
  if (head) {
    m.ebox(e, t - 0.2, t + 0.2, y - 0.05, y + 0.28, 0, 0.3, 0);
    m.paint({ c: shade(paint.c, 0.9), s: paint.surf }, paint.fin).ebox(e, t - 0.23, t + 0.23, y + 0.28, y + 0.33, 0, 0.33, 0);
    m.paint({ c: paint.c, s: paint.surf }, paint.fin);
  }
  if (!head && truth.drainOf(s)?.head && low > foot + 1.5) truth.head(s, e, t, low - 0.05, wallO, paint);
  if (round) tube(m, path, 0.05 * k, 8); else channel(m, path, side, hw, hd, false);
  if (splash) {
    m.paint({ c: 0x8e8a82, s: S.concrete });
    const tilt = splashTilt(s.q, e, t, wallO + 0.1);
    poly(m, [at(e, t - 0.15, foot + 0.04 - tilt / 2, wallO + 0.1), at(e, t + 0.15, foot + 0.04 - tilt / 2, wallO + 0.1), at(e, t + 0.15, foot + 0.02 + tilt / 2, wallO + 0.7), at(e, t - 0.15, foot + 0.02 + tilt / 2, wallO + 0.7)], UP);
  }
  const c = at(e, t, (low + foot) / 2, wallO);
  s.log?.feet?.push([c[0], foot, c[2]]);
  s.log?.later.push({ x: c[0], y: c[1], z: c[2], r: (low - foot) / 2, draw: (b) => {
    b.paint({ c: shade(paint.c, 0.85), s: paint.surf }, paint.fin);
    for (let v = foot + 0.9; v < low - 0.2; v += 2.2) b.ebox(e, t - hw - 0.03 * (round ? 1.6 : 0.4), t + hw + 0.03 * (round ? 1.6 : 0.4), v, v + 0.04, 0, wallO + hd + (round ? 0.04 : 0.012), 0);
  } });
}

function mould(m: MeshBuf, ring: Ring, prof: [number, number, number?][], use: (i: number) => [number, number][]) {
  const rings = prof.map(([o]) => (o ? offsetRing(ring, o) : ring)), es = edgesOf(ring), n = ring.length;
  const L = (R: Ring, i: number, t: number, y: number): P3 => { const a = R[i], b = R[(i + 1) % n]; return [a[0] + (b[0] - a[0]) * t, y, a[1] + (b[1] - a[1]) * t]; };
  for (let i = 0; i < n; i++) {
    const e = es[i];
    for (const [t0, t1] of use(i)) for (let k = 0; k < prof.length - 1; k++) {
      const [o0, y0, g0 = 1] = prof[k], [o1, y1, g1 = 1] = prof[k + 1];
      if (o0 === o1 && y0 === y1) continue;
      const dout = o1 - o0, dup = y1 - y0;
      poly(m, [L(rings[k], i, t0, y0), L(rings[k], i, t1, y0), L(rings[k + 1], i, t1, y1), L(rings[k + 1], i, t0, y1)], [e.nx * dup, -dout, e.nz * dup], [g0, g0, g1, g1]);
    }
  }
}

type Edgework = Pick<Site, 'm' | 'model' | 'q' | 'd'>;

function copingOf(s: Edgework) {
  const st = s.d.style, masonry = isBrick(st.wall.s) || isStone(st.wall.s) || st.wall.s === S.dressed || st.wall.s === S.concrete;
  const base = st.arch === 'parking' || st.trimGiven ? st.trim.c : mixc(st.trim.c, 0x777777, 0.4);
  const stone = st.arch === 'parking' || st.cornice > 0 || isGrand(st.arch) || (masonry && st.arch !== 'tower' && st.arch !== 'modern' && s.model.seed % 3 === 0);
  if (stone) return { surf: { c: st.arch === 'parking' || st.trimGiven ? st.trim.c : mixc(st.trim.c, 0x8a8a8a, 0.5), s: st.arch === 'parking' ? S.concrete : S.dressed } as Surf, fin: 0, stone };
  return { surf: { c: base, s: S.plain } as Surf, fin: FIN.enamel as number, stone };
}

export function parapet(s: Edgework & Pick<Site, 'log'>, ri: number, lite: boolean, far = false) {
  const { m, d, q } = s, st = d.style, ring = q.poly[ri], y = q.y1, top = y + st.parapet, W = 0.3;
  const ws = d.walls.filter((w) => w.ring === ri), cap = copingOf(s), deck = st.deck;
  const shop = st.arch === 'storefront' && !st.feat.has('cornice');
  const spans = (i: number, outer: boolean): [number, number][] => {
    const w = ws[i];
    if (!w) return [[0, 1]];
    if (outer && (d.roof.slab || (st.cornice > 0 && (shop ? ri === 0 && (w.front || w.runs.some((r) => r.street) || w.taken.length > 0) : w.style.cornice > 0)))) return [];
    const hidden = keptRuns(w).filter((r) => r.hide > top - 0.35).reduce((t, r) => t + r.s1 - r.s0, 0);
    if (outer && hidden > w.e.len * 0.5) return [];
    const cr = w.fit?.crests ?? [];
    if (!cr.length) return trimLeft(w, lessGiven(w, [[0, 1]]));
    return trimLeft(w, lessGiven(w, open(0, w.e.len, { ...w, fit: { ...w.fit!, crossings: [], dormers: [] } }).map(([a, b]) => [a / w.e.len, b / w.e.len])));
  };
  const all = () => [[0, 1] as [number, number]];
  const wrapped = !isGrand(st.arch) && st.arch !== 'parking' && !(cap.stone && st.parapet > 1);
  const h = cap.stone ? 0.16 : Math.min(0.2, st.parapet * 0.5), under = top - 0.13;

  const flash = st.arch === 'parking' ? 0 : wrapped ? under - y : Math.min(0.4, under - y);
  const band = (y0: number, k0: number, y1: number, k1: number, o0: number, o1 = o0) => {
    mould(m, ring, [[o1, y1, k1], [o0, y0, k0]], all);
  };
  if (far) {
    const lined = flash > 0.05 && flash > (under - y) / 2;
    if (lined) m.paint({ c: shade(deck.c, 0.92), s: deck.s }, FIN.deck); else m.paint({ c: shade(st.wall.c, 0.8), s: st.wall.s });
    band(y, lined ? 0.85 : 0.8, top, 1, -W);
    m.paint(cap.surf, cap.fin);
    mould(m, ring, [[0.06, top + 0.03], [-W, top]], (i) => spans(i, false));
    mould(m, ring, [[0.06, top - h], [0.06, top + 0.03]], (i) => spans(i, true));
    return;
  }
  if (flash > 0.05) {
    m.paint({ c: shade(deck.c, 0.92), s: deck.s }, FIN.deck);
    band(y, 0.62, y + 0.12, 0.85, -W - 0.12, -W);
    band(y + 0.12, 0.85, y + Math.max(0.13, flash), 1, -W);
    if (under - y > flash + 0.01) { m.paint({ c: shade(st.wall.c, 0.8), s: st.wall.s }); band(y + flash, 1, under, 0.9, -W); }
  } else { m.paint({ c: shade(st.wall.c, 0.8), s: st.wall.s }); band(y, 0.7, under, 1, -W); }

  m.paint(cap.surf, cap.fin);
  const O = 0.06, I = -W - 0.05;
  const crest = top + 0.03, back = cap.stone ? top + 0.01 : top - 0.01;
  mould(m, ring, cap.stone
    ? [[O, top], [O * 0.4, crest], [-W / 2, crest + 0.02], [I, back], [I, under], [-W, under, 0.7]]
    : [[O, top], [O - 0.02, crest], [I + 0.015, back], [I, back - 0.015], [I, under], [-W, under, 0.7]], (i) => spans(i, false));
  if (ws.some((w) => w.fit?.crests.length)) { m.paint({ c: mixc(st.trim.c, 0x8a8a8a, 0.5), s: S.concrete }); mould(m, ring, [[0, top], [-W, top]], all); m.paint({ c: shade(st.wall.c, 0.8), s: st.wall.s }); band(under, 1, top, 1, -W); }
  if (ws.some((w) => trimCleared(w).length)) {
    const cleared = (i: number) => trimCleared(ws[i]);
    m.paint({ c: st.wall.c, s: st.wall.s });
    mould(m, ring, [[0, top], [-W, top]], cleared);
    mould(m, ring, [[-W, top, 0.9], [-W, under, 1]], cleared);
  }
  m.paint(cap.surf, cap.fin);
  mould(m, ring, cap.stone
    ? [[0, top - h, 0.6], [O, top - h, 0.7], [O, top - h + 0.003, 0.92], [O, top]]
    : lite ? [[0, top - h, 0.6], [O, top - h], [O, top]]
      : [[0, top - h, 0.6], [O - 0.015, top - h, 0.65], [O + 0.012, top - h - 0.02, 0.8], [O + 0.012, top - h - 0.005, 1.05], [O, top - h + 0.02, 0.95], [O, top]], (i) => spans(i, true));

  if (s.log && ri === 0) {
    const es = edgesOf(ring);
    es.forEach((e, i) => {
      for (const [t0, t1] of spans(i, false)) {
        const L = (t1 - t0) * e.len, pitch = cap.stone ? 1.5 : 3, n = Math.floor(L / pitch);
        if (n < 1) continue;
        const outer = spans(i, true).length > 0, g = t0 * e.len;
        for (let k0 = 0; k0 < n; k0 += 8) {
          const c = at(e, g + ((k0 + 4) * L) / (n + 1), top);
          s.log!.later.push({ x: c[0], y: c[1], z: c[2], r: 12, draw: (b) => {
            b.paint(cap.stone ? { c: shade(cap.surf.c, 0.55), s: S.plain } : { c: shade(cap.surf.c, 1.04), s: S.plain }, cap.stone ? 0 : FIN.enamel);
            for (let k = k0 + 1; k <= Math.min(n, k0 + 8); k++) {
              const t = g + (k * L) / (n + 1), w = cap.stone ? 0.01 : 0.075, lift = 0.008;
              const P0 = at(e, t - w, crest + lift, O * 0.5), P1 = at(e, t + w, crest + lift, O * 0.5);
              if (cap.stone) {
                poly(b, [P0, P1, at(e, t + w, crest + 0.028, -W / 2), at(e, t - w, crest + 0.028, -W / 2)], UP);
                poly(b, [at(e, t - w, crest + 0.028, -W / 2), at(e, t + w, crest + 0.028, -W / 2), at(e, t + w, back + lift, I), at(e, t - w, back + lift, I)], UP);
              } else {
                poly(b, [at(e, t - w, crest + lift, O - 0.01), at(e, t + w, crest + lift, O - 0.01), at(e, t + w, back + 0.012, I), at(e, t - w, back + 0.012, I)], UP);
              }
              if (outer) b.wall(e, t - w, t + w, top - h + 0.02, crest - 0.02, 0, 0, O + lift);
            }
          } });
        }
      }
    });
  }
  if (ri === 0 && !lite) scuppers(s as Site, ws, cap.surf.c);
}

function scuppers(s: Site, ws: Wall[], c: number) {
  const { q, d } = s, st = d.style;
  if (storeOf(s.model.b)) return;
  if (!q.grounded || q.y1 - q.y0 > 14 || q.area < 80 || !['storefront', 'strip', 'utility', 'apartment', 'midcentury', 'house'].includes(st.arch) || st.parapet < 0.4) return;
  const back = ws.filter((w) => !w.front && !w.taken.length && !w.arc && w.e.len > 5 && !w.runs.some((r) => r.street || r.hide > q.y0));
  if (!back.length) return;
  const find = finder(s), paint = truth.pipeOf(s, { c: mixc(c, st.wall.c, 0.3), fin: FIN.enamel as number, surf: S.plain as number });
  let made = 0;
  for (const w of back.sort((a, b) => b.e.len - a.e.len)) for (const f of w.e.len > 18 ? [0.25, 0.75] : [0.5]) {
    if (made >= 3) return;
    for (let j = 0; j < 20; j++) {
      const t = w.e.len * f + (j & 1 ? 1 : -1) * Math.ceil(j / 2) * 0.25, c2 = find(w, t, q.y1 - 0.3);
      if (!c2) continue;
      leader(s, w.e, t, q.y1 - 0.3, 0.15, c2.foot, c2.off, c2.grounded, paint, 1.3, false, true);
      hung.set(s, [...(hung.get(s) ?? []), w.e]);
      s.m.paint({ c: 0x252525, s: 0 }, FIN.hollow).wall(w.e, t - 0.14, t + 0.14, q.y1 + 0.03, q.y1 + 0.17, 0, 0, 0.012);
      made++; break;
    }
  }
}

export function gravelStop(s: Edgework, ri: number, far = false) {
  const { m, d, q } = s, st = d.style, ws = d.walls.filter((w) => w.ring === ri), y = q.y1;
  if (st.cornice > 0 || st.trimGiven || d.roof.slab || y - q.y0 < 2) return;
  m.paint({ c: mixc(st.trim.c, 0x6a6a68, 0.5), s: S.plain }, FIN.enamel);
  mould(m, q.poly[ri], far ? [[0.03, y - 0.15], [0.03, y + 0.03]] : [[0, y - 0.14, 0.6], [0.035, y - 0.15, 0.7], [0.035, y - 0.148], [0.03, y + 0.03], [0.01, y + 0.05], [-0.08, y + 0.005]], (i) => (ws[i] && keptRuns(ws[i]).some((r) => r.hide > y - 0.3) ? [] : ws[i] ? trimLeft(ws[i], lessGiven(ws[i], [[0, 1]])) : [[0, 1]]));
}

export function caps(s: Site, R: RoofPlan, lite: boolean) {
  const { m } = s, st = s.d.style, roof = st.roof, kind = roof.s;
  if (kind === S.glass || R.shape === 'dome' || R.shape === 'round') return;
  const { slopes, folds } = survey(R);
  const metal = kind === S.seam || kind === S.copper || kind === S.metal_corrugated || kind === S.metal || kind === S.membrane;
  const barrel = kind === S.tile;
  const vented = kind === S.shingle && isHome(st.arch) && s.model.seed % 3 !== 1;
  const paintCap = () => (metal ? m.paint({ c: shade(roof.c, 1.05), s: S.plain }, FIN.enamel) : kind === S.slate ? m.paint({ c: mixc(roof.c, 0x74787a, 0.4), s: S.plain }, FIN.enamel) : m.paint({ c: capTone(roof.c), s: roof.s }, FIN.courses));
  const hw = metal ? 0.14 : barrel ? 0.13 : kind === S.slate ? 0.08 : 0.17, lift = barrel ? 0.09 : metal ? 0.045 : kind === S.slate ? 0.04 : 0.06;

  const cap = (a: P3, b: P3, sa: Slope, sb: Slope, into: [number, number], vent: boolean) => {
    if (kind === S.shingle) { shingleCap(m, roof, a, b, sa, sb, into, vent, lite); return; }
    const fa = (yOn(sa, a[0], a[2]) - yOn(sa, a[0] + into[0], a[2] + into[1])), fb = (yOn(sb, a[0], a[2]) - yOn(sb, a[0] - into[0], a[2] - into[1]));
    const P = (p: P3, o: number, h: number): P3 => [p[0] + into[0] * o, p[1] + h - Math.max(-1, Math.min(3, o > 0 ? fa * o : -fb * o)), p[2] + into[1] * o];
    const prof: [number, number, number][] = lite ? [[hw, 0.02, 1], [0, lift, 1], [-hw, 0.02, 1]] : barrel ? [[hw, 0.03, 0.8], [hw * 0.7, lift * 0.85, 1], [0, lift * 1.15, 1.05], [-hw * 0.7, lift * 0.85, 1], [-hw, 0.03, 0.8]] : vent ? [[hw, lift, 0.95], [0, lift + 0.015, 1.05], [-hw, lift, 0.95]] : metal || kind === S.slate ? [[hw, 0.025, 0.97], [0, lift, 1], [-hw, 0.025, 0.97]] : [[hw, 0.03, 0.92], [hw * 0.5, lift * 0.8, 1.02], [0, lift + 0.01, 1.08], [-hw * 0.5, lift * 0.8, 1.02], [-hw, 0.03, 0.92]];
    if (vent) {
      m.paint({ c: mixc(roof.c, 0x202020, 0.7), s: 0 }, FIN.enamel);
      for (const g of [1, -1]) poly(m, [P(a, g * hw, -0.02), P(b, g * hw, -0.02), P(b, g * hw, lift + 0.01), P(a, g * hw, lift + 0.01)], [into[0] * g, 0, into[1] * g], 0.8);
    }
    const up = vent ? 0.01 : 0;
    if (!lite && !metal) {
      m.paint({ c: roof.c, s: roof.s }, FIN.courses);
      for (const g of [1, -1]) poly(m, [P(a, g * (hw + 0.1), 0.035), P(b, g * (hw + 0.1), 0.035), P(b, g * hw, 0.035), P(a, g * hw, 0.035)], UP, [1, 1, 0.72, 0.72]);
      paintCap();
      if (!barrel && kind !== S.slate && s.log) {
        const L = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
        for (let t0 = 0; t0 < L; t0 += 6) {
          const t1 = Math.min(L, t0 + 6), c = mix3(a, b, (t0 + t1) / 2 / L);
          s.log.later.push({ x: c[0], y: c[1], z: c[2], r: 3, draw: (k) => {
            k.paint({ c: shade(capTone(roof.c), 0.76), s: roof.s }, FIN.courses);
            for (let t = t0 + 0.15; t < t1 - 0.05; t += 0.3) {
              const p = mix3(a, b, t / L), q = mix3(a, b, (t + 0.025) / L);
              for (let i = 0; i < prof.length - 1; i++) { const u = prof[i], v = prof[i + 1]; poly(k, [P(p, u[0], u[1] + up + 0.006), P(q, u[0], u[1] + up + 0.006), P(q, v[0], v[1] + up + 0.006), P(p, v[0], v[1] + up + 0.006)], UP); }
            }
          } });
        }
      }
    }
    paintCap();
    for (let i = 0; i < prof.length - 1; i++) { const [o0, h0, k0] = prof[i], [o1, h1, k1] = prof[i + 1]; poly(m, [P(a, o0, h0 + up), P(b, o0, h0 + up), P(b, o1, h1 + up), P(a, o1, h1 + up)], UP, [k0, k0, k1, k1]); }
    if (!lite && !vent) for (const g of [1, -1]) poly(m, [P(a, g * hw, -0.02), P(b, g * hw, -0.03), P(b, g * hw, prof[0][1] + up), P(a, g * hw, prof[0][1] + up)], [into[0] * g, 0, into[1] * g], 0.6);
  };

  for (const f of folds) {
    let { a, b } = f;
    const L = Math.hypot(b[0] - a[0], b[2] - a[2]);
    if (L < 0.4) continue;
    const level = Math.abs(a[1] - b[1]) < 0.06;
    if (f.valley) {
      if (lite || level || !(metal || kind === S.slate || barrel)) continue;
      const w = 0.12;
      m.paint({ c: kind === S.slate ? mixc(roof.c, 0x6c8f80, 0.6) : shade(roof.c, 0.82), s: S.plain }, FIN.enamel);
      for (const [sl, g] of [[f.s, 1], [f.o, -1]] as [Slope, number][]) {
        const P = (p: P3, o: number, h: number): P3 => { const x = p[0] + f.into[0] * o * g, z = p[2] + f.into[1] * o * g; return [x, yOn(sl, x, z) + h, z]; };
        poly(m, [P(a, 0, 0.03), P(b, 0, 0.03), P(b, w, 0.022), P(a, w, 0.022)], UP, [0.8, 0.8, 1, 1]);
      }
      continue;
    }
    const ridge = level && f.s.n[0] * f.o.n[0] + f.s.n[2] * f.o.n[2] < 0;
    const reach = (p: P3, from: P3): P3 => {
      if ((p[1] > R.eave + 0.05 || R.flared) && !level) return p;
      const dx = (p[0] - from[0]) / L, dz = (p[2] - from[2]) / L, dy = (p[1] - from[1]) / L;
      const e = R.eaves.find(({ q }) => Math.hypot(q[0][0] - p[0], q[0][2] - p[2]) < 0.08 || Math.hypot(q[1][0] - p[0], q[1][2] - p[2]) < 0.08);
      if (!e) return p;
      const o = Math.hypot(e.q[0][0] - p[0], e.q[0][2] - p[2]) < 0.08 ? e.q[3] : e.q[2], t = (o[0] - p[0]) * dx + (o[2] - p[2]) * dz;
      return t > 0 && t < 6 ? [p[0] + dx * t, p[1] + dy * t, p[2] + dz * t] : p;
    };
    [a, b] = [reach(a, b), reach(b, a)];
    if (ridge && vented && !lite && L > 3) {
      const t = 0.4 / Math.max(L, 1);
      cap(a, mix3(a, b, t), f.s, f.o, f.into, false); cap(mix3(a, b, t), mix3(a, b, 1 - t), f.s, f.o, f.into, true); cap(mix3(a, b, 1 - t), b, f.s, f.o, f.into, false);
      continue;
    }
    cap(a, b, f.s, f.o, f.into, false);
  }
  if (!folds.length && R.shape !== 'mansard') for (const [a, b] of R.ridges) {
    const L = Math.hypot(b[0] - a[0], b[2] - a[2]);
    if (L < 0.4 || Math.abs(a[1] - b[1]) > 0.05) continue;
    const mid = mix3(a, b, 0.5), ix = -(b[2] - a[2]) / L, iz = (b[0] - a[0]) / L;
    const find = (g: number) => slopes.find((q) => Math.abs(yOn(q, mid[0], mid[2]) - mid[1]) < 0.1 && yOn(q, mid[0] + ix * g, mid[2] + iz * g) < mid[1] - 0.05);
    const sa = find(1), sb = find(-1);
    if (sa && sb) cap(a, b, sa, sb, [ix, iz], vented && !lite);
  }
  if (R.flat.length && R.faces.length && R.flatY > R.eave + 0.3 && R.skirt !== 'some') {
    const sl = slopes[0];
    if (!sl) return;
    const k = Math.hypot(sl.n[0], sl.n[2]) / sl.n[1], o = Math.min(0.12, 0.12 / k);
    m.paint({ c: shade(roof.c, 0.95), s: S.plain }, FIN.enamel);
    for (const p of R.flat) mould(m, p[0], [[o, R.flatY - o * k - 0.02, 0.7], [o, R.flatY - o * k + 0.05], [-0.03, R.flatY + 0.07], [-0.25, R.flatY + 0.015, 0.9]], () => [[0, 1]]);
  }
}

const capTone = (c: number) => (lum(c) < 0.25 ? mixc(c, 0x9a968f, 0.12) : shade(c, 0.9));

export function distantEdges(m: MeshBuf, q: Mass, d: Detail, R: RoofPlan) {
  const st = d.style, roof = st.roof;
  if (q.area < 40 || !R.faces.length || R.faces.length > 200 || roof.s === S.glass || R.shape === 'dome' || R.shape === 'round' || R.shape === 'flat') return;
  m.paint(trimOf(st.trim), FIN.enamel);
  for (const { q: [A, B, C, D], inner } of R.eaves) if (!inner) poly(m, [dn(D, 0.2), dn(C, 0.2), C, D], [C[0] + D[0] - A[0] - B[0], 0, C[2] + D[2] - A[2] - B[2]], 0.95);
  const metal = roof.s === S.seam || roof.s === S.copper || roof.s === S.metal_corrugated || roof.s === S.metal || roof.s === S.membrane;
  if (metal) m.paint({ c: shade(roof.c, 1.05), s: S.plain }, FIN.enamel); else if (roof.s === S.slate) m.paint({ c: mixc(roof.c, 0x74787a, 0.4), s: S.plain }, FIN.enamel);
  else m.paint({ c: capTone(roof.c), s: roof.s }, FIN.courses);
  const hw = 0.22;
  for (const f of survey(R).folds) {
    if (f.valley) continue;
    for (const [sl, g] of [[f.s, 1], [f.o, -1]] as [Slope, number][]) {
      const O = (p: P3): P3 => { const x = p[0] + f.into[0] * hw * g, z = p[2] + f.into[1] * hw * g; return [x, Math.max(p[1] - 0.6, yOn(sl, x, z)) + 0.08, z]; };
      poly(m, [O(f.a), O(f.b), dn(f.b, -0.12), dn(f.a, -0.12)], UP, [0.85, 0.85, 1.05, 1.05]);
    }
  }
}
