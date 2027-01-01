import { endOf, joinAt, pavingAt, pavingY } from '../../terrainfix/rail/seams-bridges.ts';
import { unshear } from '../../terrainfix/rail/swept-fill.ts';
import { clamp, hash2, lerp, rng } from '../../util.ts';
import { iBeam, type Kit, type V } from '../kit.ts';
import type { Sink } from '../types.ts';
import { hold, mouth, soft, type Bank, type Run, type Station } from './bank.ts';
import { CREST, Plant, SCRUB, plant } from './shared.ts';
import { Face, blank, scratch } from './slope.ts';

const CONC = 0xdcd6ca, CAP = 0xece8e0;
type Q4 = [V, V, V, V];

export function panel(k: Kit, a: V, b: V, c: V, d: V, n: V, tint: number, lo: number, hi: number, u0 = 0) {
  const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = d[0] - a[0], vy = d[1] - a[1], vz = d[2] - a[2];
  let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
  const l = Math.hypot(nx, ny, nz);
  if (l < 1e-8) return;
  const flip = nx * n[0] + ny * n[1] + nz * n[2] < 0, sg = (flip ? -1 : 1) / l;
  nx *= sg; ny *= sg; nz *= sg;
  const w = Math.hypot(ux, uy, uz), h = Math.hypot(vx, vy, vz), v0 = Math.abs(ny) < 0.7 ? a[1] : a[0] * 0.7 + a[2] * 0.7;
  k.shade(tint, lo); const i = k.v(a[0], a[1], a[2], nx, ny, nz, u0, v0); k.v(b[0], b[1], b[2], nx, ny, nz, u0 + w, v0);
  k.shade(tint, hi); k.v(c[0], c[1], c[2], nx, ny, nz, u0 + w, v0 + h); k.v(d[0], d[1], d[2], nx, ny, nz, u0, v0 + h);
  if (flip) k.idx.push(i, i + 2, i + 1, i, i + 3, i + 2); else k.idx.push(i, i + 1, i + 2, i, i + 2, i + 3);
}
const quad = (k: Kit, [a, b, c, d]: Q4, n: V) => k.faceTo(a, b, c, d, n[0], n[1], n[2]);
const P3 = (q: Station, o: number, y: number): V => [q.x + q.nx * o, y, q.z + q.nz * o];
const out = (q: Station, s = 1): V => [q.nx * s, 0, q.nz * s];
const along = (q: Station, d: number): V => [q.nz * d, 0, -q.nx * d];

export function wallAt(q: Station, least = CREST + 0.3) {
  const h = Math.max(0.3, q.top - q.gy), bat = Math.min(0.25, h * 0.06);
  const base = Math.max(least + 0.15, q.foot + Math.min(0.25, h * 0.06) * hold(q.off)), head = Math.max(least, base - bat);
  return { base, head, top: q.top + 0.22 };
}

export const wallOf = (B: Bank, q: Station) => wallAt(q, B.bed.laid ? Math.min(2.75, B.bed.toe + 0.05) : undefined);
export const fillBehind = (B: Bank, q: Station) => q.top - (B.bed.laid ? 0.08 : 0.06);

export function ballast(k: Kit, B: Bank, f = 1) {
  k.paint('ballast', 0xffffff, 0.9, 0);
  if (B.bed.laid) { const [r, g, b] = B.bed.tint; k.c = [r * 128 * f, g * 128 * f, b * 128 * f]; }
}

export function wall(o: Sink, B: Bank, r: Run, sA: number, sB: number) {
  const k = o.big, total = B.S[r.i1].s - B.S[r.i0].s, r0 = B.S[r.i0].s;
  const nP = Math.max(1, Math.round(total / 6.1)), W = total / nP, ribbed = (B.key % 4) !== 3;
  const A = blank(), C = blank();
  const tapers = (s: number) => joinAt(B, undefined, s)?.[0].kind === 'wall', flushA = tapers(r0), flushB = tapers(r0 + total);
  for (let p = 0; p < nP; p++) {
    const a = r0 + p * W, b = a + W;
    if ((a + b) / 2 < sA || (a + b) / 2 >= sB) continue;
    B.sect(a, A); B.sect(b, C);
    const wa = wallOf(B, A), wc = wallOf(B, C), n = out(A), h = Math.max(wa.top - A.gy, wc.top - C.gy);
    const tone = 0.86 + hash2(p, B.key, 1) * 0.16, wear = 0.45 + hash2(p, B.key, 2) * 0.4, dir = along(A, B.d);
    const face = (q: Station, w: typeof wa, y: number, e = 0) => P3(q, lerp(w.base, w.head, clamp((y - q.gy) / Math.max(0.3, w.top - q.gy), 0, 1)) + e, y);
    const cap = 0.2, topA = wa.top - cap, topC = wc.top - cap;
    k.paint('concrete', CONC, 1, wear);
    if (o.lod > 0 || o.quality === 'low') {
      panel(k, face(A, wa, A.gy - 0.5), face(C, wc, C.gy - 0.5), face(C, wc, wc.top), face(A, wa, wa.top), n, CONC, 0.6 * tone, tone, a);
    } else {
      const rows = (q: Station, t: number) => [q.gy - 0.5, q.gy + Math.min(0.7, (t - q.gy) * 0.4), t - Math.min(0.35, (t - q.gy) * 0.3), t];
      const ra = rows(A, topA), rc = rows(C, topC), sh = [0.62, tone * 0.95, tone * 1.02, tone * 0.7];
      const g = 0.03, L = Math.hypot(C.x - A.x, C.z - A.z) || W;
      const ins = (v: V, w: V): V => [lerp(v[0], w[0], g / L), lerp(v[1], w[1], g / L), lerp(v[2], w[2], g / L)];
      const openA = flushA && p === 0, openC = flushB && p === nP - 1;
      const insA = (v: V, w: V) => (openA ? v : ins(v, w)), insC = (v: V, w: V) => (openC ? v : ins(v, w));
      for (let j = 0; j < 3; j++) {
        k.paint('concrete', CONC, 1, wear);
        const a0 = face(A, wa, ra[j]), c0 = face(C, wc, rc[j]), a1 = face(A, wa, ra[j + 1]), c1 = face(C, wc, rc[j + 1]);
        panel(k, insA(a0, c0), insC(c0, a0), insC(c1, a1), insA(a1, c1), n, CONC, sh[j], sh[j + 1], a);
        if (openC) continue;
        k.paint('concrete', 0x8a867e, 0.45, 0);
        const j0 = face(C, wc, rc[j], -0.04), j1 = face(C, wc, rc[j + 1], -0.04), ext = (v: V): V => [v[0] + dir[0] * g, v[1], v[2] + dir[2] * g];
        quad(k, [ins(c0, a0), ins(c1, a1), [c1[0] - n[0] * 0.04, c1[1], c1[2] - n[2] * 0.04], [c0[0] - n[0] * 0.04, c0[1], c0[2] - n[2] * 0.04]], dir);
        const back = (v: V): V => [v[0] - dir[0] * g, v[1], v[2] - dir[2] * g];
        quad(k, [back(j0), ext(j0), ext(j1), back(j1)], n);
        quad(k, [ext(j0), ext(face(C, wc, rc[j])), ext(face(C, wc, rc[j + 1])), ext(j1)], [-dir[0], 0, -dir[2]]);
      }
    }
    const cop = (q: Station, w: typeof wa, e: number, y: number) => P3(q, w.head + e, w.top + y);
    const prof = o.lod ? [[-0.36, -cap], [0.06, -cap], [0.06, 0], [-0.36, 0]] : [[-0.3, -cap], [0.06, -cap], [0.08, -cap + 0.02], [0.08, -0.03], [0.05, 0], [-0.35, 0], [-0.38, -0.03], [-0.38, -cap - 0.25]];
    k.paint('concrete', CAP, 1.05, wear * 0.6);
    for (let j = 0; j < prof.length - 1; j++) {
      const [e0, y0] = prof[j], [e1, y1] = prof[j + 1], nx = y1 - y0, ny = -(e1 - e0);
      k.shade(CAP, j === 0 ? 0.5 : ny > 0.02 && nx === 0 ? 1.12 : 1.0);
      quad(k, [cop(A, wa, e0, y0), cop(C, wc, e0, y0), cop(C, wc, e1, y1), cop(A, wa, e1, y1)], [A.nx * nx, ny, A.nz * nx]);
    }
    ballast(k, B);
    quad(k, [P3(A, CREST - 0.4, fillBehind(B, A) + 0.02), P3(C, CREST - 0.4, fillBehind(B, C) + 0.02), P3(C, wc.head - 0.3, fillBehind(B, C)), P3(A, wa.head - 0.3, fillBehind(B, A))], [0, 1, 0]);

    if (ribbed && p > 0 && p % 2 === 0 && h > 1.6) buttress(k, A, B.d, wa, Math.min(0.5, 0.28 + h * 0.08, Math.max(0.3, A.room)), tone, wear, o.lod > 0);
    if (o.lod === 0 && h > 0.9) {
      const M = B.sect((a + b) / 2, blank()), f = o.near ? o.fine(M.x, M.z) : null;
      for (const t of [0.25, 0.7]) {
        if (hash2(p, B.key, t * 10) < 0.2) continue;
        const Q = B.sect(a + W * t, blank()), w = wallOf(B, Q), y = Q.gy + 0.6 + hash2(p, 1, B.key) * 0.2, c = face(Q, w, y), sd = along(Q, B.d);
        if (w.top - y < 0.6) continue;
        const at = (u: number, v: number, e = 0.012): V => { const z = face(Q, w, y + v, e); return [z[0] + sd[0] * u, z[1], z[2] + sd[2] * u]; };
        k.paint('matte', 0x0c0b0a, 1, 0);
        ring(k, c, sd, [0, 1, 0], n, 0.055, f ? 8 : 4, 0.02);
        if (f) {
          f.paint('rust', 0xffffff, 0.9, 0.6);
          const p0 = at(0, 0, -0.02), p1 = at(0, -0.008, 0.07);
          f.tube(p0, p1, 0.068, 10);
          ring(f, p1, sd, [0, 1, 0], n, 0.068, 10, 0, 0.05);
        }
      }
    }
    if (o.lod === 0 && o.quality !== 'low' && A.room >= 1 && C.room >= 1) {
      const R = rng(p * 31 + B.key), Q = blank();
      for (let i = 0; i < W * 1.3; i++) {
        const t = R(), v = R(), off = 0.15 + R() * 0.6; B.sect(a + W * t, Q);
        if (v > 0.5) continue;
        const c = P3(Q, wallOf(B, Q).base + off, 0), near = t < 0.08 || t > 0.92;
        plant(o.own(SCRUB), c[0], B.M.t.at(c[0], c[2]) - 0.05, c[2], v < 0.15 ? Plant.Dry : v < 0.25 ? Plant.Forb : Plant.Grass, v * 20, (near ? 0.5 : 0.3) + v, 1.3, 1);
      }
    }
    for (const [on, Q, w, sg] of [[p === 0, A, wa, -1], [p === nP - 1, C, wc, 1]] as const) {
      if (!on || (sg < 0 ? flushA : flushB)) continue;
      const e = [dir[0] * sg, 0, dir[2] * sg], lo = Q.gy - 0.6;
      k.paint('concrete', CONC, 1, 0.6);
      const back = Math.min(CREST - 0.3, w.head - 0.38);
      panel(k, P3(Q, back, lo), P3(Q, w.base, lo), P3(Q, w.base, Q.top - 0.04), P3(Q, back, Q.top - 0.04), e, CONC, 0.6, 0.9);
      panel(k, P3(Q, w.head - 0.36, Q.top - 0.05), P3(Q, w.base, Q.top - 0.05), P3(Q, w.head + 0.06, w.top - 0.01), P3(Q, w.head - 0.36, w.top - 0.01), e, CONC, 0.9, 0.95);
    }
  }
}

function ring(k: Kit, c: V, X: V, Y: V, n: V, r: number, seg: number, e: number, inner = 0) {
  const at = (i: number, rr: number): V => { const a = (i / seg) * Math.PI * 2, u = Math.cos(a) * rr, v = Math.sin(a) * rr; return [0, 1, 2].map((j) => c[j] + X[j] * u + Y[j] * v + n[j] * e); };
  for (let i = 0; i < seg; i++) {
    if (inner) quad(k, [at(i, inner), at(i + 1, inner), at(i + 1, r), at(i, r)], n);
    else k.tri([c[0] + n[0] * e, c[1] + n[1] * e, c[2] + n[2] * e], at(i, r), at(i + 1, r), n);
  }
}

function buttress(k: Kit, q: Station, d: number, w: ReturnType<typeof wallAt>, deep: number, tone: number, wear: number, far: boolean) {
  const sd = along(q, d), n = out(q), top = w.top - 0.45, lo = q.gy - 0.5, hb = 0.32, ht = 0.24;
  const at = (u: number, o: number, y: number): V => { const v = P3(q, o, y); return [v[0] + sd[0] * u, y, v[2] + sd[2] * u]; };
  const b0 = w.base + deep, b1 = w.head + 0.1, mid = top - deep;
  k.paint('concrete', CONC, 1, wear);
  const c = far ? 0 : 0.05;
  panel(k, at(-hb + c, b0, lo), at(hb - c, b0, lo), at(ht - c, b1, mid), at(-ht + c, b1, mid), n, CONC, 0.5, tone * 1.02);
  panel(k, at(-ht + c, b1, mid), at(ht - c, b1, mid), at(ht, w.head - 0.05, top), at(-ht, w.head - 0.05, top), [n[0], 1, n[2]], CONC, tone * 1.05, tone * 0.95);
  for (const s of [-1, 1]) {
    const sv = [sd[0] * s, 0, sd[2] * s];
    if (c) panel(k, at(s * (hb - c), b0, lo), at(s * hb, b0 - c, lo), at(s * ht, b1 - c, mid), at(s * (ht - c), b1, mid), [sv[0] + n[0], 0, sv[2] + n[2]], CONC, 0.5, tone);
    panel(k, at(s * hb, b0 - c, lo), at(s * hb, w.head - 0.1, lo), at(s * ht, w.head - 0.05, top), at(s * ht, b1 - c, mid), sv, CONC, 0.45, tone * 0.9);
  }
}

export function plainWall(o: Sink, B: Bank, r: Run) {
  const k = o.big, A = B.S[r.i0], C = B.S[r.i1];
  k.paint('concrete', CONC, 1, 0.6);
  panel(k, P3(A, A.toe, A.low - 0.3), P3(C, C.toe, C.low - 0.3), P3(C, CREST, C.top + 0.02), P3(A, CREST, A.top + 0.02), [A.nx, 0.3, A.nz], CONC, 0.6, 0.9, A.s);
  k.paint('ballast', 0xffffff, 0.9, 0);
  quad(k, [P3(A, CREST - 0.4, A.top - 0.04), P3(C, CREST - 0.4, C.top - 0.04), P3(C, CREST, C.top + 0.02), P3(A, CREST, A.top + 0.02)], [0, 1, 0]);
}

export function endCap(o: Sink, l: Bank, r: Bank, k: 0 | 1) {
  const e = l.st.e, s = k ? l.s1 : l.s0, [, , dx, dz] = e.line.at(s), sg = k ? 1 : -1, n = [dx * sg, 0, dz * sg];
  const A = l.S[k ? l.S.length - 1 : 0], C = r.S[k ? r.S.length - 1 : 0], m = o.big;
  if (Math.max(A.top - A.gy, C.top - C.gy) < 0.1) return;
  if (l.walls[k] || r.walls[k]) {
    for (const B of [l, r]) closeBehind(o, B, k, n);
    return;
  }
  const pin = (v: V): V => [v[0] - n[0] * 0.06, v[1], v[2] - n[2] * 0.06];
  const lo = (v: V): V => pin([v[0], Math.min(v[1], m.t.at(v[0], v[2])) - 0.5, v[2]]);
  m.paint('concrete', CONC, 1, 0.6);
  const a = P3(A, CREST, A.top + 0.02), c = P3(C, CREST, C.top + 0.02);
  panel(m, lo(a), lo(c), pin(c), pin(a), n, CONC, 0.55, 0.9);
  for (const [B, Q, top] of [[l, A, a], [r, C, c]] as const) {
    const run = B.runs[k ? B.runs.length - 1 : 0];
    if (soft(run.hold) && !l.abuts[k] && !run.plain) m.paint('turf', 0xffffff, 0.85, 0); else m.paint('concrete', CONC, 0.8, 0.6);
    if (run.hold === 'wall' && !run.plain) { const w = wallOf(B, Q), t = P3(Q, w.head, w.top - 0.05), f = P3(Q, w.base, Q.gy); quad(m, [lo(top), lo(f), pin(t), pin([top[0], w.top - 0.05, top[2]])], n); continue; }
    const f = run.plain || Q.join === 0 ? P3(Q, run.plain ? Q.toe : Q.foot, run.plain ? Q.low : Q.gy) : P3(Q, Q.mid, Q.saddle);
    if (Q.join > 0 && !run.plain) { quad(m, [lo(top), lo(f), pin(f), pin(top)], n); continue; }
    m.tri(lo(top), lo(f), pin(top), n);
  }
}

export function surfaceOf(B: Bank, F: Face, s: number, off: number, g: number) {
  if (off > CREST && (s = unshear(B, s, off)) < 0) return g;
  const q = B.sect(s, Q), r = B.run(B.cellAt(s));
  if (off <= CREST) return Math.max(g, q.top - 0.06);
  switch (r.hold) {
    case 'wall': {
      if (r.plain) return Math.max(g, lerp(q.top, q.low, clamp((off - CREST) / Math.max(0.1, q.toe - CREST), 0, 1)));
      const w = wallOf(B, q), y = fillBehind(B, q);
      return off < w.head + 0.1 || off < B.bed.toe + 0.3 ? y : off < w.base ? Math.max(g, y - (off - w.head) * 20) : g;
    }
    case 'slab': {
      return off > pavingAt(B, q, 1, r)[0] ? g : Math.max(g, pavingY(B, q, off, r));
    }
    case 'grass': case 'riprap': {
      if (r.plain) { q.free = 0; q.foot = q.toe; q.join = 0; }
      const end = endOf(B, r, q, lerp(q.foot, q.mid, q.join));
      if (off >= end) return q.join > 0.5 ? Math.max(g, F.on(q, 1, F.edge(r), PT).y) : g;
      const y = F.on(q, (off - CREST) / Math.max(0.02, end - CREST), F.edge(r), PT).y;
      return r.plain ? Math.max(g, y) : Math.max(y, g + 0.015);
    }
    default: { const never: never = r.hold; throw never; }
  }
}
const Q = blank(), PT = scratch();

function closeBehind(o: Sink, B: Bank, k: 0 | 1, n: V) {
  const W = B.walls[k], q = B.S[k ? B.S.length - 1 : 0], run = B.runs[k ? B.runs.length - 1 : 0], m = o.big;
  if (W?.sweep) return;
  if (!W || (run.hold === 'wall' && !run.plain)) return;
  const F = new Face(B), end = q.join > 0.3 ? q.mid : q.foot, from = Math.max(CREST, W.o0 - 0.1);
  if (end <= from + 0.05) return;
  const steps = Math.max(2, Math.ceil((end - from) / 1)), back = clamp(W.back(from + 0.5) - 0.2, 0.1, 0.4);
  const at = (i: number): [V, V] => {
    const off = lerp(from, end, i / steps), p = P3(q, off, 0), g = m.t.at(p[0], p[2]);
    let y = surfaceOf(B, F, q.s, Math.min(off, end - 0.01), g);
    if (W.winged && off < W.o1) y = Math.min(y, W.top(off) - 0.1);
    const x = p[0] - n[0] * back, z = p[2] - n[2] * back;
    return [[x, g - 0.5, z], [x, i === steps && q.join <= 0.3 ? g : y, z]];
  };
  const c = W.concrete;
  m.paint(c.id, c.tint, c.k, 0.6);
  for (let i = 0; i < steps; i++) { const [a, d] = at(i), [b, e] = at(i + 1); panel(m, a, b, e, d, n, c.tint, 0.6 * c.k, 0.9 * c.k, i); }
}

export function headAt(B: Bank, i: number) {
  const q = B.S[i], m = mouth(q.top - q.gy, q.foot - CREST);
  return { q, ...m, o: q.foot - m.back };
}

export function headwall(o: Sink, x: number, y: number, z: number, nx: number, nz: number, R: number, H: number, W: number, wing: number, bore: number, seed: number) {
  const k = o.mid, yaw = Math.atan2(nx, nz), far = o.lod > 0 || o.quality === 'low', r = rng(seed), tint = 0xd8d3c8;
  k.frame(x, y, z, yaw);
  const F = (a: number, b: number, c: number) => k.P(a, b, c);
  const cy = R + 0.05, D = 0.35, hw = W / 2, n = [nx, 0, nz], X = [nz, 0, -nx], body = Math.max(0.8, bore + 0.3);
  k.paint('concrete', tint, 1, 0.7);
  if (far) {
    panel(k, F(-hw, -0.5, 0), F(hw, -0.5, 0), F(hw, H, 0), F(-hw, H, 0), n, tint, 0.6, 0.9);
    quad(k, [F(-hw, H, 0), F(hw, H, 0), F(hw, H, -body), F(-hw, H, -body)], [0, 1, 0]);
    for (const s of [-1, 1]) quad(k, [F(s * hw, -0.5, 0), F(s * hw, -0.5, -body), F(s * hw, H, -body), F(s * hw, H, 0)], [X[0] * s, 0, X[2] * s]);
    k.paint('matte', 0x080808, 1, 0); ring(k, F(0, cy, 0), X, [0, 1, 0], n, R, 8, 0.03);
    k.frame(0, 0, 0, 0); return;
  }
  const seg = 20, C = R + 0.1, rim: [number, number, number, number][] = [];
  const ang = (i: number) => (i / seg) * Math.PI * 2 + Math.PI / seg;
  for (let i = 0; i < seg; i++) {
    const ca = Math.cos(ang(i)), sa = Math.sin(ang(i));
    const t = Math.min(Math.abs(ca) > 1e-6 ? hw / Math.abs(ca) : 1e9, sa > 1e-6 ? (H - cy) / sa : sa < -1e-6 ? (cy + 0.5) / -sa : 1e9);
    rim.push([ca * C, cy + sa * C, ca * t, cy + sa * t]);
  }
  const shade = (v: number) => 0.62 + 0.36 * clamp(v / H, 0, 1) - 0.15 * clamp((v - H + 0.3) / 0.3, 0, 1);
  const f = (u: number[], v: number[], w: number[]) => {
    const i0 = k.n;
    for (const p of [u, v, w]) { const q = F(p[0], p[1], 0); k.shade(tint, shade(p[1])); k.v(q[0], q[1], q[2], nx, 0, nz, p[0] + (seed % 50), p[1]); }
    const cr = (v[0] - u[0]) * (w[1] - u[1]) - (v[1] - u[1]) * (w[0] - u[0]);
    if (cr > 0) k.idx.push(i0, i0 + 1, i0 + 2); else k.idx.push(i0, i0 + 2, i0 + 1);
  };
  for (let i = 0; i < seg; i++) {
    const p = rim[i], q = rim[(i + 1) % seg];
    f([p[0], p[1]], [p[2], p[3]], [q[2], q[3]]); f([p[0], p[1]], [q[2], q[3]], [q[0], q[1]]);
    if (Math.abs(p[2] - q[2]) > 1e-6 && Math.abs(p[3] - q[3]) > 1e-6) f([p[2], p[3]], [p[2] > 0 ? hw : -hw, p[3] > cy ? H : -0.5], [q[2], q[3]]);
  }
  const deep = bore > 0.3, lip = deep ? 0.08 : 0.22, end = deep ? -bore : 0.01, re = deep ? R : R * 0.7;
  const P = (i: number, rr: number, c: number) => F(Math.cos(ang(i)) * rr, cy + Math.sin(ang(i)) * rr, c);
  const rad = (i: number, s = 1) => [X[0] * Math.cos(ang(i)) * s, Math.sin(ang(i)) * s, X[2] * Math.cos(ang(i)) * s];
  const tube = (r0: number, c0: number, l0: number, r1: number, c1: number, l1: number, s: number, col: number) => {
    const i0 = k.n;
    for (let i = 0; i <= seg; i++) for (const [rr, c, l] of [[r0, c0, l0], [r1, c1, l1]]) {
      const q = P(i, rr, c), m = rad(i, s), up = Math.sin(ang(i));
      k.shade(col, l * (s < 0 ? 0.75 - 0.35 * up : 1)); k.v(q[0], q[1], q[2], m[0], m[1], m[2], ang(i) * R + (seed % 50), c);
    }
    for (let i = 0; i < seg; i++) { const a = i0 + i * 2; if ((s > 0) === (c1 > c0)) k.idx.push(a, a + 2, a + 3, a, a + 3, a + 1); else k.idx.push(a, a + 3, a + 2, a, a + 1, a + 3); }
  };
  k.paint('precast', 0xe4e0d8, 1, 0.5);
  tube(C, 0, 0.8, C, lip, 1, 1, 0xe4e0d8);
  k.shade(0xe4e0d8, 1);
  for (let i = 0; i < seg; i++) quad(k, [P(i, R, lip), P(i, C, lip), P(i + 1, C, lip), P(i + 1, R, lip)], n);
  const midc = lerp(lip, end, 0.4), midr = lerp(R, re, 0.4);
  k.paint('precast', 0xd0ccc4, 1, 0.8);
  tube(midr, midc, 0.35, R, lip, 0.8, -1, 0xd0ccc4); tube(re, end, 0.06, midr, midc, 0.35, -1, 0xd0ccc4);
  k.paint('matte', 0x050505, 1, 0);
  for (let i = 0; i < seg; i++) k.tri(F(0, cy, end), P(i, re + 0.01, end), P(i + 1, re + 0.01, end), n);
  if (deep) {
    k.paint('earth', 0xffffff, 0.6, 0);
    const hwS = Math.sqrt(R * R - (R - 0.1) ** 2), sy = cy - R + 0.1;
    panel(k, F(-hwS, sy, -bore), F(hwS, sy, -bore), F(hwS, sy, lip), F(-hwS, sy, lip), [0, 1, 0], 0xffffff, 0.05, 0.7);
  }
  k.paint('concrete', tint, 0.75, 0.7);
  for (const s of [-1, 1]) quad(k, [F(s * hw, -0.5, 0), F(s * hw, -0.5, -body), F(s * hw, H - 0.5, -body), F(s * hw, H - 0.05, 0)], [X[0] * s, 0, X[2] * s]);
  k.paint('earth', 0xffffff, 0.75, 0);
  quad(k, [F(-hw + 0.02, H - 0.1, -D + 0.02), F(hw - 0.02, H - 0.1, -D + 0.02), F(hw - 0.02, H - 0.14, -body), F(-hw + 0.02, H - 0.14, -body)], [0, 1, 0]);
  k.paint('concrete', tint, 0.7, 0.7);
  quad(k, [F(-hw, H - 0.4, -D), F(hw, H - 0.4, -D), F(hw, H, -D), F(-hw, H, -D)], [-nx, 0, -nz]);
  k.paint('concrete', CAP, 0.98, 0.6);
  k.bevel(0, H - 0.02, -D / 2, W + 0.08, 0.14, D + 0.1, 0.025);
  k.paint('concrete', tint, 1, 0.8);
  for (const s of [-1, 1]) {
    if (wing <= 0) break;
    const x0 = s * (hw - 0.12), x1 = s * (hw + wing * 0.5), z0 = -0.05, z1 = wing * 0.85, h1 = 0.25, t = 0.12;
    const l = Math.hypot(x1 - x0, z1 - z0), ox = ((z1 - z0) / l) * t, oz = (-(x1 - x0) / l) * t;
    const V4 = (e: number, far_: boolean, yy: number) => F((far_ ? x1 : x0) + ox * e, yy, (far_ ? z1 : z0) + oz * e);
    const wn = [X[0] * ox + nx * oz, 0, X[2] * ox + nz * oz], dn = [X[0] * (x1 - x0) + nx * (z1 - z0), 0, X[2] * (x1 - x0) + nz * (z1 - z0)];
    for (const e of [-1, 1]) panel(k, V4(e, false, -0.5), V4(e, true, -0.5), V4(e, true, h1), V4(e, false, H - 0.12), wn.map((v) => v * e), tint, 0.55, 0.92);
    panel(k, V4(-1, true, -0.5), V4(1, true, -0.5), V4(1, true, h1), V4(-1, true, h1), dn, tint, 0.55, 0.9);
    k.shade(CAP, 0.98); quad(k, [V4(-1, false, H - 0.12), V4(1, false, H - 0.12), V4(1, true, h1), V4(-1, true, h1)], [0, 1, 0]);
  }
  k.frame(0, 0, 0, 0);
  if (o.near && R > 0.42) {
    const fk = o.fine(x, z).paint('rust', 0xffffff, 0.8, 0.8), cz = deep ? -0.12 : 0.12;
    fk.frame(x, y, z, yaw);
    for (let b = -R + 0.15; b < R - 0.05; b += 0.18) { const hh = Math.sqrt(R * R - b * b) + (deep ? 0.02 : -0.1); fk.rod(b, cy - hh, cz, b, cy + hh, cz, 0.013, 5); }
    fk.rod(-R * 0.95, cy, cz + 0.02, R * 0.95, cy, cz + 0.02, 0.016, 5);
    fk.frame(0, 0, 0, 0);
  }
  if (o.near) for (let i = 0; i < 90; i++) {
    const fwd = 0.1 + Math.pow(r(), 1.2) * (1.3 + R * 1.5), side = (r() - 0.5) * (W * 0.7 + fwd * 0.5), px = x + nx * fwd + nz * side, pz = z + nz * fwd - nx * side, sz = 0.1 + r() * r() * 0.16;
    o.put('earthworks.rock', px, k.t.at(px, pz) - sz * 0.45, pz, r() * 6.28, sz, 0.55 + r() * 0.3);
  }
}

export function guardRail(o: Sink, pts: V[], side: number) {
  if (pts.length < 2) return;
  const k = o.mid, far = o.lod > 0 || o.quality === 'low';
  let len = 0; const cum = [0];
  for (let i = 1; i < pts.length; i++) cum.push((len += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][2] - pts[i - 1][2])));
  if (len < 4) return;
  const at = (s: number) => {
    let i = 0; while (i < pts.length - 2 && cum[i + 1] < s) i++;
    const t = clamp((s - cum[i]) / (cum[i + 1] - cum[i] || 1), 0, 1), a = pts[i], b = pts[i + 1], l = cum[i + 1] - cum[i] || 1;
    return { p: [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)], dx: (b[0] - a[0]) / l, dz: (b[2] - a[2]) / l };
  };
  const drop = Math.min(5, len / 4);
  const beam = (s: number): V => { const { p, dx, dz } = at(s), e = Math.min(s, len - s), f = 1 - clamp(e / drop, 0, 1), off = 0.2 - f * 0.5; return [p[0] - dz * side * off, p[1] + lerp(0.6, 0.1, f * f), p[2] + dx * side * off]; };
  const N = Math.ceil(len / (far ? 8 : 1.905)), path: V[] = [];
  for (let i = 0; i <= N; i++) path.push(beam((len * i) / N));
  k.paint('steel', 0xb4b8b8, 1.1, 0.25);
  if (far) {
    for (let i = 0; i < N; i++) { const a = path[i], b = path[i + 1], q: Q4 = [[a[0], a[1] - 0.16, a[2]], [b[0], b[1] - 0.16, b[2]], [b[0], b[1] + 0.16, b[2]], [a[0], a[1] + 0.16, a[2]]]; const nx = -(b[2] - a[2]), nz = b[0] - a[0]; quad(k, q, [nx, 0, nz]); quad(k, q, [-nx, 0, -nz]); }
    return;
  }
  const wb = [[0, -0.155], [0.07, -0.11], [0.08, -0.06], [0.01, 0], [0.08, 0.06], [0.07, 0.11], [0, 0.155]].map(([u, v]) => [u * -side, v]);
  const outer = side > 0 ? [...wb].reverse() : wb;
  k.sweep(outer, path, { open: true, smooth: false });
  k.shade(0x8a8c8c, 0.8);
  k.sweep([...outer].reverse(), path, { open: true });
  for (let i = 1; i < N; i++) {
    const s = (len * i) / N, { p, dx, dz } = at(s), b = path[i], ox = -dz * side, oz = dx * side;
    if (b[1] - p[1] < 0.4) continue;
    const px = b[0] - ox * 0.2, pz = b[2] - oz * 0.2;
    k.paint('steel', 0x9a9c9a, 0.95, 0.4);
    k.extrude(iBeam(0.1, 0.15), [px, p[1] - 0.2, pz], [px, b[1] + 0.12, pz], { caps: true, up: [ox, 0, oz] });
    k.paint('timber', 0x9a8a78, 0.8, 0.5);
    k.block([b[0] - ox * 0.06, b[1], b[2] - oz * 0.06], [dx, 0, dz], [0, 1, 0], [ox, 0, oz], 0.06, 0.17, 0.075);
    if (o.near) { const f = o.fine(px, pz).paint('steel', 0x777777, 1, 0.6); f.tube([b[0], b[1], b[2]], [b[0] + ox * 0.035, b[1], b[2] + oz * 0.035], 0.022, 6, 0.012); }
  }
}
