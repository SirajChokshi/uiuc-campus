import type { XZ } from '../../../../core/data.ts';
import { Frame } from '../../infra/bridges/geo.ts';
import type { Bank, Run, Station } from '../../infra/earthworks/bank.ts';
import { ballast, panel, wallOf } from '../../infra/earthworks/hard.ts';
import { CREST, Plant, SCRUB, plant } from '../../infra/earthworks/shared.ts';
import { Face, blank, scratch } from '../../infra/earthworks/slope.ts';
import type { Kit, V } from '../../infra/kit.ts';
import type { InfraPlan } from '../../infra/plan.ts';
import type { Sink } from '../../infra/types.ts';
import { clamp, dist, hash2, lerp, rng } from '../../util.ts';
import { baysOf, cornered, joinsOf, layPaving, pavingAt, planJoins, taperAt, type Cross, type Taper } from './seams-bridges.ts';
import { behind } from './swept-fill.ts';

const CONC = 0xdcd6ca, CAP = 0xece8e0, JOINT = 0x8a8478;
const P3 = (q: Station, o: number, y: number): V => [q.x + q.nx * o, y, q.z + q.nz * o];
const quad = (k: Kit, a: V, b: V, c: V, d: V, n: V) => k.faceTo(a, b, c, d, n[0], n[1], n[2]);

export function joinWorks(p: InfraPlan, B: Bank) {
  layPaving(B);
  planJoins(B, wallOf);
  for (const k of [0, 1]) {
    const w = B.walls[k], r = B.runs[k ? B.runs.length - 1 : 0];
    if (!w?.wing || !cornered(w) || r.hold !== 'wall' || r.plain) continue;
    const W = w.wing, f = Frame.between(W.a, W.b), n = dist(W.a, W.b);
    W.top1 = W.top0;
    const [x, z] = f.xz(n / 2, -W.face * 0.2), y0 = Math.min(W.g0, W.g1) - 0.5;
    p.box(x, y0, z, 0.4, W.top0 - y0, n, Math.atan2(f.ax, f.az), 'bridge');
    p.structure([f.xz(0, -W.face * 0.55), f.xz(n + 0.1, -W.face * 0.55), f.xz(n + 0.1, W.face * 0.1), f.xz(0, W.face * 0.1)], -Infinity, W.top0 + 0.05);
  }
  for (const j of joinsOf(B)) {
    if (j.kind === 'cross') {
      const q = B.sect(j.s, blank()), [x, , z] = P3(q, j.head, 0);
      p.add(x, z, (o) => drawCross(o, B, j));
      p.mesh(x, z, () => crossBody(B, j), true);
      continue;
    }
    if (j.kind !== 'wall') continue;
    const q = B.sect(j.s + (j.dir * j.len) / 2, blank()), [x, , z] = P3(q, j.head, 0);
    p.add(x, z, (o) => drawTaper(o, B, j));
    p.mesh(x, z, () => taperBody(B, j), true);
    const inner: XZ[] = [], outer: XZ[] = [];
    for (const { q, T } of sections(B, j, 4)) { inner.push([q.x + q.nx * 1.5, q.z + q.nz * 1.5]); outer.push([q.x + q.nx * (T.base + 0.3), q.z + q.nz * (T.base + 0.3)]); }
    p.clearGround([[...inner, ...outer.reverse()]]);
  }
  for (const r of B.runs) {
    if (r.hold !== 'slab' || r.plain) continue;
    const [x, z] = B.st.e.line.pt((B.S[r.i0].s + B.S[r.i1].s) / 2, B.d * 3);
    p.mesh(x, z, () => pavingBody(B, r), true);
  }
}

function sections(B: Bank, j: Taper, n: number) {
  return Array.from({ length: n + 1 }, (_, i) => { const t = i / n, q = B.sect(j.s + j.dir * j.len * t, blank()); return { q, t, T: taperAt(B, j, q, t) }; });
}

function strip(B: Bank, rows: V[][]) {
  const pos: number[] = [], idx: number[] = [], m = rows[0].length;
  rows.forEach((row, i) => {
    for (const v of row) pos.push(v[0], v[1], v[2]);
    if (i) for (let c = 0; c < m - 1; c++) { const a = (i - 1) * m + c, b = a + m; if (B.d > 0) idx.push(a, a + 1, b, b, a + 1, b + 1); else idx.push(a, b, a + 1, b, b + 1, a + 1); }
  });
  return { pos, idx };
}

function taperBody(B: Bank, j: Taper) {
  const list = sections(B, j, Math.max(2, Math.ceil(j.len / 1.5)));
  if (j.dir < 0) list.reverse();
  const F = new Face(B), E = F.edge(j.run), P = scratch();
  return strip(B, list.map(({ q, T }) => {
    const top = Math.max(T.top, T.y), on = (u: number) => { F.on(q, u, E, P); return P3(q, P.o, P.y); };
    return [P3(q, CREST - 0.4, q.top - 0.08), on(0.33), on(0.66), P3(q, T.end, T.y), P3(q, T.end, top), P3(q, T.head + 0.05, top), P3(q, T.base + 0.05, Math.min(T.g, T.y) - 0.5)];
  }));
}

function drawTaper(o: Sink, B: Bank, j: Taper) {
  const k = o.big, far = o.lod > 0 || o.quality === 'low', list = sections(B, j, far ? 2 : Math.max(3, Math.ceil(j.len / 1.2)));
  const tone = 0.86 + hash2(Math.round(j.s), B.key, 1) * 0.16, wear = 0.6, cap = 0.2;
  const prof = far ? [[-0.36, -cap], [0.06, -cap], [0.06, 0], [-0.36, 0], [-0.36, -cap - 0.25]] : [[-0.3, -cap], [0.06, -cap], [0.08, -cap + 0.02], [0.08, -0.03], [0.05, 0], [-0.35, 0], [-0.38, -0.03], [-0.38, -cap - 0.25]];
  type Sec = (typeof list)[number];
  const cop = ({ q, T }: Sec, e: number, y: number) => P3(q, T.head + e, T.top + y);
  const rows = ({ T }: Sec) => { const t = T.top - (far ? 0 : cap), h = Math.max(0.05, t - T.g); return [T.g - 0.5, T.g + Math.min(0.7, h * 0.4), Math.max(T.g + h * 0.4, t - Math.min(0.35, h * 0.3)), Math.max(t, T.g - 0.4)]; };
  const face = ({ q, T }: Sec, y: number) => P3(q, lerp(T.base, T.head, clamp((y - T.g) / Math.max(0.3, T.top - T.g), 0, 1)), y);
  const sh = [0.62, tone * 0.95, tone * 1.02, tone * 0.7];
  for (let i = 0; i + 1 < list.length; i++) {
    const A = list[i], C = list[i + 1], n = [A.q.nx, 0, A.q.nz], ra = rows(A), rc = rows(C);
    k.paint('concrete', CONC, 1, wear);
    if (far) panel(k, face(A, ra[0]), face(C, rc[0]), face(C, rc[3]), face(A, ra[3]), n, CONC, 0.6 * tone, tone, A.q.s);
    else for (let b = 0; b < 3; b++) panel(k, face(A, ra[b]), face(C, rc[b]), face(C, rc[b + 1]), face(A, ra[b + 1]), n, CONC, sh[b], sh[b + 1], A.q.s);
    k.paint('concrete', CAP, 1.05, wear * 0.6);
    for (let b = 0; b < prof.length - 1; b++) {
      const [e0, y0] = prof[b], [e1, y1] = prof[b + 1], nx = y1 - y0, ny = -(e1 - e0);
      k.shade(CAP, b === 0 ? 0.5 : ny > 0.02 && nx === 0 ? 1.12 : 1.0);
      quad(k, cop(A, e0, y0), cop(C, e0, y0), cop(C, e1, y1), cop(A, e1, y1), [A.q.nx * nx, ny, A.q.nz * nx]);
    }
  }
}

function crossOf(B: Bank, j: Cross, n: number) {
  const q = B.sect(j.s, blank()), F = new Face(B), E = F.edge(j.run), P = scratch();
  const bx = -q.nz * B.d * j.dir, bz = q.nx * B.d * j.dir, from = j.head - 0.3, to = j.foot + 0.2;
  const at = (o: number, y: number, back: number): V => [q.x + q.nx * o + bx * back, y, q.z + q.nz * o + bz * back];
  const cols = Array.from({ length: n + 1 }, (_, i) => {
    const o = lerp(from, to, i / n), [x, , z] = at(o, 0, 0), g = B.M.t.at(x, z);
    F.on(q, clamp((o - CREST) / (j.foot - CREST), 0, 1), E, P);
    return { o, g, top: Math.max(g, P.y) + 0.25 };
  });
  return { q, cols, at, n: [bx, 0, bz] as V };
}
const THICK = 0.4;

function crossBody(B: Bank, j: Cross) {
  const { cols, at } = crossOf(B, j, 4);
  return strip(B, cols.map((c) => [at(c.o, c.g - 0.5, -0.1), at(c.o, c.top, -0.1), at(c.o, c.top, THICK), at(c.o, c.g - 0.5, THICK)]));
}

function drawCross(o: Sink, B: Bank, j: Cross) {
  const k = o.big, far = o.lod > 0 || o.quality === 'low', { q, cols, at, n } = crossOf(B, j, far ? 2 : 6), back = [-n[0], 0, -n[2]];
  const lip = far ? 0 : 0.06, cap = 0.2;
  for (let i = 0; i + 1 < cols.length; i++) {
    const A = cols[i], C = cols[i + 1];
    k.paint('concrete', CONC, 1, 0.6);
    panel(k, at(A.o, A.g - 0.5, THICK), at(C.o, C.g - 0.5, THICK), at(C.o, C.top - cap, THICK), at(A.o, A.top - cap, THICK), n, CONC, 0.6, 0.95, A.o);
    panel(k, at(A.o, A.g - 0.5, -0.1), at(C.o, C.g - 0.5, -0.1), at(C.o, C.top - cap, -0.1), at(A.o, A.top - cap, -0.1), back, CONC, 0.6, 0.85, A.o);
    k.paint('concrete', CAP, 1.05, 0.35);
    const f = THICK + lip, b = -0.1 - lip;
    quad(k, at(A.o, A.top, b), at(C.o, C.top, b), at(C.o, C.top, f), at(A.o, A.top, f), [0, 1, 0]);
    k.shade(CAP, 1);
    quad(k, at(A.o, A.top - cap, f), at(C.o, C.top - cap, f), at(C.o, C.top, f), at(A.o, A.top, f), n);
    quad(k, at(A.o, A.top - cap, b), at(C.o, C.top - cap, b), at(C.o, C.top, b), at(A.o, A.top, b), back);
  }
  const E = cols[cols.length - 1];
  k.paint('concrete', CONC, 0.9, 0.6);
  quad(k, at(E.o, E.g - 0.5, -0.1 - lip), at(E.o, E.g - 0.5, THICK + lip), at(E.o, E.top, THICK + lip), at(E.o, E.top, -0.1 - lip), [q.nx, 0, q.nz]);
}

function rowsOf(B: Bank, r: Run) {
  const A = B.sect((B.S[r.i0].s + B.S[r.i1].s) / 2, blank()), len = Math.hypot(A.foot - CREST, A.top - A.gy), F = baysOf(r).us, us = [0];
  for (let k = 0; k < 3; k++) {
    const n = clamp(Math.round((len * (F[k + 1] - F[k])) / 2.6), 1, 4);
    for (let i = 1; i <= n; i++) us.push(lerp(F[k], F[k + 1], i / n));
  }
  return { us, len };
}
const at = (B: Bank, r: Run, q: Station, u: number, e = 0): V => { const [o, y] = pavingAt(B, q, u, r); return behind(B, q, o, y + e); };

function pavingBody(B: Bank, r: Run) {
  const { a, n, w, us } = baysOf(r), q = blank();
  return strip(B, Array.from({ length: n + 1 }, (_, i) => {
    B.sect(a + i * w, q);
    const f = at(B, r, q, 1);
    return [P3(q, CREST - 0.4, q.top - 0.08), at(B, r, q, 0), at(B, r, q, us[1]), at(B, r, q, us[2]), f, [f[0] + q.nx * 0.2, f[1] - 0.4, f[2] + q.nz * 0.2]];
  }));
}

export function drawPaving(o: Sink, B: Bank, r: Run, sA: number, sB: number) {
  const k = o.big, f = o.flat, { a: r0, n: nP, w: W, us: breaks } = baysOf(r), { us, len } = rowsOf(B, r), nR = us.length - 1;
  const L = blank(), R = blank(), Q = blank(), plain = o.lod > 0 || o.quality === 'low';
  const mix = (p: V, q: V, t: number): V => [lerp(p[0], q[0], t), lerp(p[1], q[1], t), lerp(p[2], q[2], t)];
  for (let p = 0; p < nP; p++) {
    const a = r0 + p * W, b = a + W;
    if ((a + b) / 2 < sA || (a + b) / 2 >= sB) continue;
    B.sect(a, L); B.sect(b, R);
    const n = [L.nx, 1, L.nz];
    if (plain) {
      f.paint('concrete', CONC, 1, 0.6);
      for (let i = 0; i < 3; i++) panel(f, at(B, r, L, breaks[i + 1]), at(B, r, R, breaks[i + 1]), at(B, r, R, breaks[i]), at(B, r, L, breaks[i]), n, CONC, lerp(0.95, 0.75, breaks[i + 1]), lerp(0.95, 0.75, breaks[i]), a);
    } else {
      const l = us.map((u) => at(B, r, L, u)), c = us.map((u) => at(B, r, R, u)), gt = 0.015 / W, rnd = rng(p * 17 + B.key);
      for (let j = 0; j < nR; j++) {
        const on = (t: number, v: number) => mix(mix(l[j], c[j], t), mix(l[j + 1], c[j + 1], t), v);
        const h = hash2(p * 13 + j, B.key, 4), t = (0.9 + h * 0.1) * (1 - 0.15 * (j / nR)), col = h > 0.7 ? 0xd6d0c0 : CONC;
        const v1 = j < nR - 1 ? 1 - Math.min(0.2, 0.03 / Math.max(0.1, (us[j + 1] - us[j]) * len)) : 1;
        f.paint('concrete', JOINT, 0.6, 1);
        for (const s of [0, 1 - gt]) quad(f, on(s, 1), on(s + gt, 1), on(s + gt, 0), on(s, 0), n);
        if (v1 < 1) quad(f, on(gt, 1), on(1 - gt, 1), on(1 - gt, v1), on(gt, v1), n);
        f.paint('concrete', col, 1, 0.4 + 0.3 * (j / nR) + 0.15 * h);
        panel(f, on(gt, v1), on(1 - gt, v1), on(1 - gt, 0), on(gt, 0), n, col, t * 0.95, t, a);
        for (let i = 0; i < 0.5 + j; i++) {
          const v = rnd(), seam = rnd() < 0.5, s = seam ? rnd() : 1, u = seam ? 1 : rnd();
          if (v < 0.55) continue;
          B.sect(a + W * s, Q);
          const g = seam && j === nR - 1 ? P3(Q, Q.foot + 0.3, Q.gy) : on(s, u);
          plant(o.own(SCRUB), g[0], Math.max(g[1], B.M.t.at(g[0], g[2])) - 0.04, g[2], v < 0.6 ? Plant.Dry : Plant.Grass, v * 30, 0.2 + v * 0.3, 1.3, 1, Q.nx * 0.2, Q.nz * 0.2);
        }
      }
    }
    k.paint('concrete', CAP, 0.95, 0.6);
    k.strut(at(B, r, L, 0, -0.08), at(B, r, R, 0, -0.08), 0.35, 0.28, 0.02);
    k.strut(at(B, r, L, 1, -0.22), at(B, r, R, 1, -0.22), 0.4, 0.55, 0.02);
    ballast(k, B);
    quad(k, P3(L, CREST - 0.4, L.top - 0.08), P3(R, CREST - 0.4, R.top - 0.08), at(B, r, R, 0), at(B, r, L, 0), [0, 1, 0]);
    for (const [on, E] of [[p === 0, L], [p === nP - 1, R]] as const) if (on) {
      k.paint('concrete', CONC, 1, 0.7);
      for (let i = 0; i < 3; i++) k.strut(at(B, r, E, breaks[i], -0.26), at(B, r, E, breaks[i + 1], -0.26), 0.25, 0.6);
    }
  }
}
