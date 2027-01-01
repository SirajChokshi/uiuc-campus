import type { KitWall, P3, SiteKit, Surf } from '../realism/mf-site-kit.ts';
import * as P from '../realism/mf-parts.ts';
import * as CW from '../realism/mf-craft-windows.ts';
import { tablet } from '../realism/mf-craft-ornament.ts';
import { ALL, B, L, R, T, levelOf } from '../realism/mf-parts-core.ts';
import { SURF, mixc, shade, type MeshBuf } from './_api.ts';

export interface Opening { s0: number; s1: number; y0: number; y1: number; n: number; d: number }

export const CORNICE = 8.9;
const MID = 6.95;
export const OVER = { over: true, solid: false };


const STONE: Surf = { s: SURF.concrete, c: 0xd8d1c8 };
const GRAIN = 4;
const GRIME = 0x6a635c;
const MORTAR: Surf = { s: SURF.plain, c: 0xa8a299 };
const FRAME: Surf = { s: SURF.plain, c: 0x2a2c30 };
const RAIL: Surf = { s: SURF.plain, c: 0x6a6e74 };
const SPANDREL: Surf = { s: SURF.glass, c: 0x1c2026 };
const IRON: Surf = { s: SURF.metal, c: 0x2a2b2e };

function noise(x: number, y: number) {
  const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v);
  const lo = P.hash(i, j) + (P.hash(i + 1, j) - P.hash(i, j)) * a, hi = P.hash(i, j + 1) + (P.hash(i + 1, j + 1) - P.hash(i, j + 1)) * a;
  return lo + (hi - lo) * b;
}

const tone = (seed: number, dirt = 0) => mixc(shade(STONE.c, 0.975 + P.hash(seed, 7.7) * 0.025), GRIME, dirt);

const soil = (s: number, y: number) => noise(s * 1.7, y * 2.3);

function sheet(g: P.Brush, nu: number, nv: number, n: P3, at: (u: number, v: number) => P3, col: (u: number, v: number, s: number, y: number) => number, ao: (v: number) => number = () => 1) {
  const m = g.m, i0 = m.nv;
  m.surf = STONE.s;
  if (nu === 1 && nv === 1) {
    const a = at(0, 0), b = at(1, 0), c = at(1, 1), d = at(0, 1);
    m.col = col(0.5, 0.5, (a[0] + c[0]) / 2, (a[1] + c[1]) / 2);
    g.quad([a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2], d[0], d[1], d[2]], n[0], n[1], n[2], ao(0), ao(1));
    return;
  }
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
    const u = i / nu, v = j / nv, [s, y, o] = at(u, v);
    m.col = col(u, v, s, y);
    g.v(s, y, o, n[0], n[1], n[2], ao(v));
  }
  const a = at(0, 0), b = at(1, 0), c = at(0, 1);
  const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
  const flip = (uy * vz - uz * vy) * n[0] + (uz * vx - ux * vz) * n[1] + (ux * vy - uy * vx) * n[2] < 0;
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
    const p = i0 + j * (nu + 1) + i, q = p + nu + 1;
    if (flip) m.q(p, q, q + 1, p + 1); else m.q(p, p + 1, q + 1, q);
  }
}

function block(g: P.Brush, seed: number, s0: number, s1: number, y0: number, y1: number, o0: number, o1: number, sides = ALL, under = 0) {
  const bev = g.close ? 0.005 : 0, c = tone(seed);
  g.use(STONE).m.col = c;
  if (!g.hi) { g.front(s0, s1, y0, y1, o1); return; }
  g.ring(s0, s1, y0, y1, o1 - bev, 0, o0, false, 0.95, 0.75, sides, 0.8);
  if (bev) g.ring(s0, s1, y0, y1, o1 - bev, bev, o1, false, 1, 1, sides, 0.85);
  const A = s0 + (sides & L ? bev : 0), C = s1 - (sides & R ? bev : 0), lo = y0 + (sides & B ? bev : 0), hi = y1 - (sides & T ? bev : 0);
  const nv = under && g.close ? 4 : 1;
  sheet(g, 1, nv, [0, 0, 1], (u, v) => [A + (C - A) * u, hi - (hi - lo) * (1 - v) ** 2, o1], (_, v) => (nv > 1 && v === 1 ? tone(seed, under) : c));
}

function course(g: P.Brush, seed: number, s0: number, s1: number, prof: [number, number][], len: number, dirt: number, even = 0) {
  const y0 = prof[0][1], y1 = prof[prof.length - 1][1], count = Math.max(1, Math.round((s1 - s0) / len));
  const nu = g.close ? count * 2 : 1;
  for (let i = 0; i + 1 < prof.length; i++) {
    const [a, ya] = prof[i], [b, yb] = prof[i + 1], l = Math.hypot(b - a, yb - ya), ny = (a - b) / l, no = (yb - ya) / l;
    const ledge = ny > 0.5, face = no > 0.6 && yb - ya > 0.08, up = (ya - y0) / (y1 - y0);
    const ao = ny < -0.3 ? 0.78 : 1;
    const col = (_: number, v: number, s: number, y: number) => {
      const k = ledge ? 1.8 : face ? (v ? 0.5 + 0.7 * up : 0.15) : 0.3 + 0.5 * up;
      return tone(seed, Math.min(0.5, even * (0.4 + up) + dirt * k * (0.5 + soil(s, ledge ? y : y1))));
    };
    sheet(g, ledge || face ? nu : 1, face && g.close ? 2 : 1, [0, ny, no], (u, v) => {
      const t = v === 0.5 ? 0.6 : v;
      return [s0 + (s1 - s0) * u, ya + (yb - ya) * t, a + (b - a) * t];
    }, (u, v, s, y) => col(u, v === 0.5 ? 0.3 : v, s, y), (v) => ao * ((v ? b : a) <= 0.005 ? 0.72 : 1));
  }
  g.use(STONE).m.col = tone(seed, even + dirt * 0.4);
  for (const [s, d] of [[s0, -1], [s1, 1]]) g.face(prof.map(([o, y]): P3 => [s, y, o]), [d, 0, 0], 0.9);
  if (g.close) {
    g.use(MORTAR).m.col = mixc(MORTAR.c, GRIME, even + dirt * 0.3);
    for (let i = 1; i < count; i++) {
      const s = s0 + ((s1 - s0) * i) / count;
      for (let j = 0; j + 1 < prof.length; j++) {
        const [a, ya] = prof[j], [b, yb] = prof[j + 1], l = Math.hypot(b - a, yb - ya), ny = (a - b) / l, no = (yb - ya) / l, e = 0.003;
        if (no < 0.6 || l < 0.04) continue;
        g.quad([s - 0.003, ya + ny * e, a + no * e, s + 0.003, ya + ny * e, a + no * e, s + 0.003, yb + ny * e, b + no * e, s - 0.003, yb + ny * e, b + no * e], 0, ny, no, 1);
      }
    }
  }
}

function wedge(g: P.Brush, seed: number, a0: number, b0: number, a1: number, b1: number, y0: number, y1: number, o: number) {
  const pts: P.P2[] = [[a0, y0], [b0, y0], [b1, y1], [a1, y1]], c = tone(seed);
  g.use(STONE).m.col = c;
  if (!g.hi) { g.poly(pts, o); return; }
  g.loop(pts, o, pts, 0, false, 0.95, 0.72, true, false);
  sheet(g, g.close ? 2 : 1, g.close ? 2 : 1, [0, 0, 1], (u, v) => {
    const t = v === 0.5 ? 0.65 : v, a = a0 + (a1 - a0) * t, b = b0 + (b1 - b0) * t;
    return [a + (b - a) * u, y0 + (y1 - y0) * t, o];
  }, (_, v, s, y) => (v === 1 ? tone(seed, 0.04 + 0.1 * soil(s, y)) : c));
}

function window(w: KitWall, q: Opening) {
  const { s0, s1, y0, y1, n, d } = q, mid = (s0 + s1) / 2, bay = (s1 - s0) / n;
  const j = 0.14, low = 0.46, rail = y0 + low + 0.0925, H = 0.26, seed = s0 * 3.3;
  const near = levelOf(w) === 0, far = w.kit.lod === 2, back = far ? 0.04 : -d + 0.015;
  if (near) {
    CW.window(w, q, {
      mount: 'open', depth: d - 0.02, lights: n, kind: 'fixed', frame: FRAME, frameW: 0.06, mullion: 0.065,
      low: { size: low, fill: 'spandrel', fillSurf: SPANDREL, across: n, bar: 0.065 }, reveal: { s: STONE.s, c: 0xccc5bc },
      sill: false, glass: 0x4a6078, lit: 1, over: true,
    });
  } else w.pane(s0, s1, rail, y1, back, { frame: '#2a2c30', shape: 'punched', over: true });

  P.part(w, [s0 - 0.35, s1 + 0.35, y0 - 0.15, y1 + H + 0.1, -d, 0.15], OVER, (g) => {
    if (g.hi) {
      const f = -d + 0.02 + 0.06 + 0.012;
      g.use(RAIL).run(s0 + 0.06, s1 - 0.06, [[f - 0.05, rail - 0.04], [f, rail - 0.04], [f, rail + 0.03], [f - 0.05, rail + 0.045]], false);
    } else {
      g.use({ s: SURF.plain, c: 0x15171a }).front(s0, s1, y0, rail, back);
      if (far) { g.use(STONE).front(s0 - j, s1 + j, y0 - 0.13, y1 + H, 0.02); return; }
      g.use(FRAME).frame(s0, s1, y0, y1, 0.07, back + 0.05, back, 1, ALL, 0.07, false);
      for (let b = 1; b < n; b++) g.post(s0 + bay * b, 0.07, y0 + 0.07, y1 - 0.07, back + 0.05, back, 1, true);
      g.use(RAIL).front(s0 + 0.07, s1 - 0.07, rail - 0.05, rail + 0.05, back + 0.06);
    }

    const o = 0.05;
    [s0 - j, s1].forEach((a, side) => {
      block(g, seed + side * 11, a, a + j, y0, y1, 0, o, L | R, 0.16);
      if (g.close) {
        g.use(MORTAR);
        for (const t of [0.36, 0.7]) { const y = y0 + (y1 - y0) * (t + side * 0.04); g.front(a + 0.005, a + j - 0.005, y, y + 0.005, o + 0.002, 1); }
      }
    });
    const l = s0 - j, r = s1 + j;
    if (g.hi) course(g, seed + 20, l, r, [[0, y0 - 0.13], [0.065, y0 - 0.13], [0.065, y0 - 0.015], [0.055, y0], [0, y0 + 0.004]], n === 3 ? 1.2 : 1.1, 0.12);
    else g.use(STONE).run(l, r, [[0, y0 - 0.13], [0.065, y0 - 0.13], [0.065, y0], [0, y0]], false);

    const A = l - 0.04, Z = r + 0.04, sp = 0.07, lo = 0.075, pieces = n === 3 ? 2 : 1, gap = 0.002;
    if (!g.hi) wedge(g, seed + 30, A, Z, A - sp, Z + sp, y1, y1 + H, lo);
    else {
      g.use(MORTAR).poly([[A, y1], [Z, y1], [Z + sp, y1 + H], [A - sp, y1 + H]], lo - 0.008);
      for (const side of [0, 1]) for (let i = 0; i < pieces; i++) {
        const X = (t: number, k: number) => (side ? mid + (Z + k - mid) * t : mid - (mid - A + k) * t);
        const t0 = i / pieces, t1 = (i + 1) / pieces, e = i < pieces - 1 ? gap : 0;
        const [p0, p1, q0, q1] = side ? [X(t0, 0), X(t1, 0) - e, X(t0, sp), X(t1, sp) - e] : [X(t1, 0) + e, X(t0, 0), X(t1, sp) + e, X(t0, sp)];
        wedge(g, seed + 30 + side * 5 + i, p0, p1, q0, q1, y1, y1 + H, lo);
      }
    }
    wedge(g, seed + 45, mid - 0.08, mid + 0.08, mid - 0.13, mid + 0.13, y1 - 0.02, y1 + H + 0.05, lo + 0.04);
  });
}

function gooseneck(w: KitWall, s: number) {
  const y = CORNICE - 0.42, D = 1.0, r = 0.2, neck = y + 0.06, lip = neck - 0.22;
  P.part(w, [s - r, s + r, lip, CORNICE, 0, D + r], OVER, (g) => {
    g.use(IRON);
    const n = g.close ? 10 : g.hi ? 6 : 3, path: P3[] = [];
    const bez = (a: number, b: number, c: number, e: number, t: number) => (1 - t) ** 3 * a + 3 * (1 - t) ** 2 * t * b + 3 * (1 - t) * t * t * c + t ** 3 * e;
    for (let i = 0; i <= n; i++) { const t = i / n; path.push([s, bez(y, y - 0.04, y + 0.6, neck, t), bez(0, 0.55, D, D, t)]); }
    const sides = g.close ? 12 : g.hi ? 10 : 6;
    g.tube(path, 0.024, g.close ? 6 : 4, false);
    g.lathe(s, D, g.close ? [[r, lip], [r, lip + 0.02], [r * 0.84, lip + 0.08], [r * 0.66, lip + 0.14], [r * 0.36, neck - 0.02], [r * 0.26, neck + 0.04], [0, neck + 0.04]]
      : g.hi ? [[r, lip], [r * 0.72, lip + 0.12], [r * 0.3, neck + 0.03]] : [[r, lip], [r * 0.3, neck + 0.03]], sides);
    if (g.close) { g.disc(s, y, 0, 0.03, 0.08, 8); g.disc(s, y, 0.03, 0.07, 0.04, 6); }
    else if (g.hi) g.disc(s, y, 0, 0.04, 0.08, 6);
    g.use({ s: SURF.plain, c: 0x8a867e }).lathe(s, D, [[0, lip + 0.06], [r * 0.96, lip + 0.005]], sides);
    g.use({ s: SURF.lamp, c: 0xffe2b8 }).lathe(s, D, g.close ? [[0, lip - 0.01], [r * 0.3, lip + 0.015], [r * 0.32, lip + 0.05]] : [[0, lip - 0.01], [r * 0.35, lip + 0.04]], g.close ? 8 : 5);
  });
}

function hone(m: MeshBuf, from: number) {
  for (let v = from; v < m.nv; v++) if (m.c[v * 4 + 3] === STONE.s) { m.f[v * 10 + 6] *= GRAIN; m.f[v * 10 + 7] *= GRAIN; }
}

export function front(k: SiteKit, w: KitWall) {
  const W = w.length, top = w.crown, base = k.raw.model.base;
  const ops = (w.raw.fit?.panels ?? []).filter((p) => p.depth < 0).map((p): Opening => ({ s0: p.s0, s1: p.s1, y0: p.y0 - base, y1: p.y1 - base, n: p.n, d: -p.depth }));
  const first = k.raw.m.nv;
  ops.forEach((q) => window(w, q));
  const head = ops[0]?.y1 ?? 7.8, crest = w.raw.fit?.crests[0], c0 = 0.3, c1 = W - 0.08, y = CORNICE;

  P.part(w, [0, W + 0.1, head - 0.2, top + 0.6, -0.45, 0.4], OVER, (g) => {
    if (g.lod === 2) {
      g.use(STONE).front(c0, c1, y, y + 0.36, 0.03);
      if (crest) {
        const hi = top + crest.rise;
        g.front(0, crest.s0, top - 0.2, top, 0.03); g.front(crest.s1, W, top - 0.2, top, 0.03); g.front(crest.s0, crest.s1, hi - 0.2, hi, 0.03);
      }
      return;
    }
    course(g, 100, c0, c1, g.close
      ? [[0, y], [0.06, y], [0.06, y + 0.06], [0.08, y + 0.08], [0.1, y + 0.13], [0.13, y + 0.18], [0.17, y + 0.22], [0.2, y + 0.24], [0.21, y + 0.36], [0, y + 0.4]]
      : g.hi ? [[0, y], [0.06, y], [0.06, y + 0.06], [0.11, y + 0.15], [0.2, y + 0.24], [0.21, y + 0.36], [0, y + 0.4]]
      : [[0, y], [0.2, y + 0.22], [0.2, y + 0.36], [0, y + 0.4]], 1.25, 0.2, 0.08);
    block(g, 140, c0, c0 + 0.18, y - 0.3, y, 0, 0.1, L | R | B, 0.12);
    block(g, 141, c1 - 0.18, c1, y - 0.3, y, 0, 0.1, L | R | B, 0.12);

    [[W - 0.45, head + 0.02], [1.75, head - 0.05], [0.8, head + 0.3], [1.75, head + 0.62]].forEach(([s, yy], i) => block(g, 150 + i, s - 0.1, s + 0.1, yy, yy + 0.2, 0, 0.03));

    if (crest) {
      const a = crest.s0, b = crest.s1, hi = top + crest.rise;
      const cap = (seed: number, s0: number, s1: number, yy: number) => {
        const lo = yy - 0.2, up = yy + 0.08;
        course(g, seed, s0, s1, g.hi ? [[0, lo], [0.08, lo], [0.08, up - 0.02], [0.06, up], [0, up]] : [[0, lo], [0.08, lo], [0.08, up], [0, up]], 1.3, 0.2);
        g.use(STONE).m.col = tone(seed, 0.3);
        g.quad([s0, up, 0, s1, up, 0, s1, up, -0.4, s0, up, -0.4], 0, 1, 0);
        g.quad([s0, lo, -0.4, s1, lo, -0.4, s1, up, -0.4, s0, up, -0.4], 0, 0, -1);
        for (const [s, d] of [[s0, -1], [s1, 1]]) g.quad([s, lo, 0, s, lo, -0.4, s, up, -0.4, s, up, 0], d, 0, 0);
      };
      cap(200, 0, a - 0.08, top); cap(220, b + 0.08, W + 0.08, top); cap(240, a - 0.08, b + 0.08, hi);
      for (const [s0, s1, sides] of [[a - 0.08, a + 0.14, L], [b - 0.14, b + 0.08, R]]) {
        block(g, 260 + sides, s0, s1, top + 0.08, hi - 0.2, -0.4, 0.08, sides, 0.14);
        g.quad([s0, top + 0.08, -0.4, s1, top + 0.08, -0.4, s1, hi - 0.2, -0.4, s0, hi - 0.2, -0.4], 0, 0, -1);
      }
    }
  });
  if (k.lod === 2) return;
  const carved: Surf = { s: STONE.s, c: tone(160, 0.03) }, field: Surf = { s: STONE.s, c: tone(161, 0.03) };
  tablet(w, MID, 10.07, 2.3, 0.62, { kind: 'panel', surf: carved, field, d: 0.05, over: true });
  for (const s of [MID - 1.48, MID + 1.48]) tablet(w, s, 10.07, 0.38, 0.62, { kind: 'panel', motif: 'shield', surf: carved, field, d: 0.05, over: true });
  hone(k.raw.m, first);

  for (const s of [3.35, MID - 0.85, MID + 0.85, 10.55]) gooseneck(w, s);
  for (const s of [4.7, 9.2]) w.castLight(s, CORNICE - 1.3, 1.6, { color: 0xffd9a8, intensity: 2.2, range: 7 });
}
