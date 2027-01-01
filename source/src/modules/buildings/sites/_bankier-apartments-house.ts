import { B, L, R, T, hash } from '../realism/mf-parts-core.ts';
import { shade, type MassSite, type P3, type Surf, type Wall } from './_api.ts';
import { WHITE, Pen, sf } from './_bankier-apartments-pen.ts';
import { SHINGLE, cap, normalOf, shingles } from './_bankier-apartments-roof.ts';

export type Bay = [number, number, number, number, number];
const even = (at: number[]): Bay[] => at.flatMap((m): Bay[] => [[m, 0.9, 1.1, 2.7, 1], [m, 0.9, 4.6, 6.1, 1]]);
export const WEST_DORMER = 4.5, WEST_HALF = 1.6;
export const WALL_DORMERS: Record<string, number> = { W: WEST_DORMER, E: 5.2 };
export const BAYS: Record<string, Bay[]> = {
  N: even([2.6, 5.2, 7.8]),
  E: [...even([2.0, 8.2]), [5.2, 0.9, 1.1, 2.7, 1], [4.45, 0.85, 5.9, 7.4, 1], [5.95, 0.85, 5.9, 7.4, 1]],
  W: [[2.0, 1.6, 1.1, 2.7, 2], [WEST_DORMER, 1.6, 1.1, 2.7, 2], [1.8, 0.85, 4.7, 6.2, 1], [WEST_DORMER - 0.75, 0.75, 6.5, 7.5, 1], [WEST_DORMER + 0.75, 0.85, 5.7, 7.4, 1]],
};
const LAP = 0xe4e0d6, LAP_STEP = 0.12;
export const LAP_OUT = 0.01;
export interface Back { s0: number; s1: number; y0: number; y1: number; n: number }
export interface Dormer { wall: Wall; c: number; half: number; o: number; foot: number; head: number; pitch: number; front: boolean }

function strip(g: Pen, at: number[], y: number, f: number, step: number, col: (s: number, v: number) => number) {
  g.use(sf(LAP));
  const i0 = g.m.nv;
  for (const s of at) {
    const c = col(s, y + step / 2);
    g.m.col = c; g.v(s, y, f, 0, 0.15, 0.99, 1);
    g.m.col = shade(c, 0.92); g.v(s, y + step, f, 0, 0.15, 0.99, 0.86);
  }
  for (let i = 0; i < at.length - 1; i++) { const a = i0 + i * 2; g.m.q(a, a + 2, a + 3, a + 1); }
}
const board = (g: Pen, s0: number, s1: number, y: number, o: number, tone: number, step: number) => { const c = shade(LAP, tone); strip(g, [s0, s1], y, o + LAP_OUT, step, () => c); };

export function dormer(k: MassSite, D: Dormer, lap: Surf) {
  const g = new Pen(k, D.wall.e), { c, half, o, foot, head, pitch } = D;
  const s0 = c - half, s1 = c + half, ov = D.front ? 0.45 : 0.5, rise = D.front ? 1.4 : 1.7, th = 0.13, top = head + th;
  const roofAt = (y: number) => o - (y - foot) / pitch, back = (y: number) => roofAt(y) - 0.3;
  const ww = 0.66, wa = c - ww, wb = c + ww, w1 = head - 0.14, w0 = w1 - 0.56, gl = o - 0.09;
  g.use(lap);
  if (!D.front) g.front(s0, s1, foot - 0.05, head, o, 1, 0.8);
  else if (k.lod > 1) g.front(s0, s1, foot - 0.3, head, o);
  else {
    g.front(s0, wa, foot - 0.3, head, o, 1, 0.7); g.front(wb, s1, foot - 0.3, head, o, 1, 0.7);
    g.front(wa, wb, foot - 0.3, w0, o); g.front(wa, wb, w1, head, o, 0.75, 0.65);
    g.glass(wa, wb, w0, w1, gl, 0xece9e0);
    g.use(WHITE).ring(wa, wb, w0, w1, o, 0, gl, true, 0.9, 0.6);
    g.use(lap);
  }
  for (const [s, sg] of [[s0, -1], [s1, 1]] as const) g.face([[s, foot - 0.3, o], [s, head, o], [s, head, back(head)]], [sg, 0, 0], 0.85);
  const a = s0 - ov, b = s1 + ov, f = o + ov, r = f - (D.front ? 1.35 : 1.8), end = back(top + rise), low = back(top);
  const W = (p: P3[]) => p.map(([s, y, z]) => g.world(s, y, z));
  const pa: P3 = [c, top + rise, r], qa: P3 = [c, top + rise, end];
  const slopes = [W([[a, top, f], [b, top, f], pa]), W([[a, top, low], [a, top, f], pa, qa]), W([[b, top, f], [b, top, low], qa, pa])];
  const front = shade(SHINGLE.c, 1.08), flank = shade(SHINGLE.c, 0.86);
  slopes.forEach((p, i) => {
    const tone = i ? flank : front;
    if (g.hi && (D.front || g.close)) shingles(g.m, p, g.close && D.front && !i ? 1.2 : 0, tone, 0.22); else g.m.paint({ c: tone, s: SHINGLE.s }).faceTo(p, 0, 1, 0);
  });
  if (g.hi && (D.front || g.close)) {
    const [F, Lw, Rw] = slopes, nf = normalOf(F), nl = normalOf(Lw), nr = normalOf(Rw);
    cap(g.m, F[0], F[2], F[1], F[1], nf, 0.13, front, 1.18); cap(g.m, F[1], F[2], F[0], F[0], nf, 0.13, front, 1.18);
    cap(g.m, Lw[1], Lw[2], Lw[0], Lw[3], nl, 0.13, flank, 1.18); cap(g.m, Lw[2], Lw[3], Lw[1], Lw[0], nl, 0.12, flank, 1.15);
    cap(g.m, Rw[0], Rw[3], Rw[1], Rw[2], nr, 0.13, flank, 1.18); cap(g.m, Rw[3], Rw[2], Rw[0], Rw[1], nr, 0.12, flank, 1.15);
  }
  if (g.close && D.front) {
    for (let y = foot - 0.1, j = 0; y < head - 0.05; y += 0.14, j++) {
      const tone = 0.97 + 0.05 * hash(j, c), cut = y + 0.14 > w0 && y < w1;
      if (cut) { board(g, s0, wa, y, o, tone, 0.14); board(g, wb, s1, y, o, tone, 0.14); } else board(g, s0, s1, y, o, tone, 0.14);
      g.use(sf(LAP), tone);
      for (const [s, sg] of [[s0, -1], [s1, 1]] as const) {
        const x = s + sg * LAP_OUT, y1 = y + 0.14;
        g.skin([[x, y, o, sg, 0, 0, 1], [x, y, back(y), sg, 0, 0, 1], [x, y1, back(y1), sg, 0, 0, 0.8], [x, y1, o, sg, 0, 0, 0.8]], [sg, 0, 0], 0.85);
      }
    }
  }
  if (k.lod > 1) return;
  g.use(WHITE);
  g.tone(a, b, head, top + 0.01, f, 0.86, 0.95);
  g.side(a, head, top + 0.01, low, f, -1, 0.85); g.side(b, head, top + 0.01, low, f, 1, 0.85);
  const S = (s: number, z: number, t: number) => [s, head, z, 0, -0.94, 0.34, t];
  g.skin([S(a, f, 0.95), S(b, f, 0.95), S(s1, o, 0.78), S(s0, o, 0.78)], [0, -1, 0], 0.9);
  g.skin([S(a, f, 0.95), S(s0, o, 0.78), S(s0, low, 0.78), S(a, low, 0.95)], [0, -1, 0], 0.9);
  g.skin([S(b, f, 0.95), S(s1, o, 0.78), S(s1, low, 0.78), S(b, low, 0.95)], [0, -1, 0], 0.9);
  const u0 = c - 0.4, u1 = c + 0.4, v0 = w0 - 0.36, v1 = w0 - 0.05, uf = o + 0.26;
  if (D.front) {
    g.use(sf(0xd2cfc6)).block(u0, u1, v0, v1, o, uf, 0);
    g.use(sf(0x55565a));
    g.front(u0 + 0.06, c - 0.06, v0 + 0.07, v1 - 0.07, uf + 0.01); g.front(c + 0.06, u1 - 0.06, v0 + 0.07, v1 - 0.07, uf + 0.01);
  }
  if (!g.hi) return;
  g.use(WHITE);
  if (!D.front) {
    for (const [s, sg] of [[s0, -1], [s1, 1]] as const) g.block(sg < 0 ? s - 0.03 : s - 0.1, sg < 0 ? s + 0.1 : s + 0.03, foot - 0.6, head, o - 0.1, o + 0.03, 0, 1, L | R);
    return;
  }
  for (const [s, sg] of [[s0, -1], [s1, 1]] as const) {
    const x0 = sg < 0 ? s - 0.035 : s - 0.1, x1 = x0 + 0.135;
    g.block(x0, x1, foot - 0.1, head, o - 0.1, o + 0.035, 0, 1, L | R);
    g.side(s + sg * 0.03, head - 0.14, head, back(head - 0.14), o - 0.1, sg, 0.7, 0.8);
  }
  g.tone(s0 + 0.1, s1 - 0.1, head - 0.08, head, o + 0.03, 0.9, 0.8, 0.8);
  g.sash(wa - 0.09, wb + 0.09, w0, w1 + 0.08, 0.09, o + 0.04, o + 0.04, 1, L | R | T);
  g.mould(wa - 0.12, wb + 0.12, [[o, w0 - 0.07, -0.3, 0.85], [o + 0.07, w0 - 0.05, 0, 0.95], [o + 0.07, w0, 0.3, 1], [gl, w0 + 0.01, 0.6, 1]]);
  g.sash(wa, c + 0.025, w0, w1, 0.05, gl + 0.06, gl + 0.03, 0.85);
  g.sash(c - 0.025, wb, w0, w1, 0.05, gl + 0.03, gl, 0.8);
  g.use(sf(0x6b6a68));
  for (const [s, sg] of [[s0, -1], [s1, 1]] as const) {
    const x = s + sg * 0.022, y0 = foot - 0.05, y1 = head - 0.2;
    g.quad([x, y0, roofAt(y0), x, y1, roofAt(y1), x, y1 + 0.1, roofAt(y1), x, y0 + 0.1, roofAt(y0)], sg, 0, 0, 0.8);
  }
  if (!g.close) return;
  g.use(sf(0xa8a69f));
  for (let i = 0; i < 3; i++) for (const [x0, x1] of [[u0 + 0.06, c - 0.06], [c + 0.06, u1 - 0.06]]) g.front(x0, x1, v0 + 0.1 + i * 0.055, v0 + 0.125 + i * 0.055, uf + 0.02);
}

export function backWindow(g: Pen, B0: Back) {
  const { s0, s1, y0, y1, n } = B0, o = g.hi ? LAP_OUT + 0.008 : 0.04, tall = y1 - y0 > 1.3, mid = (y0 + y1) / 2, step = (s1 - s0) / n;
  g.glass(s0, s1, y0, y1, o, 0xece9e0);
  if (g.k.lod > 1) return;
  g.use(WHITE);
  const cw = 0.09, cd = o + 0.06;
  if (!g.hi) { g.frame(s0 - cw, s1 + cw, y0, y1 + cw, cw, cd, 0, 1, L | R | T, cw, false); return; }
  g.frame(s0 - cw, s1 + cw, y0 - 0.04, y1 + cw, cw, cd, o, 1, L | R | T | B, 0.05);
  g.ring(s0 - cw, s1 + cw, y0 - 0.04, y1 + cw, cd, 0, 0, false, 0.95, 0.8);
  for (let i = 0; i < n; i++) {
    const a = s0 + i * step, c = a + step;
    if (!tall) { g.sash(a, c, y0, y1, 0.05, o + 0.03, o, 0.9); continue; }
    g.sash(a, c, mid - 0.02, y1, 0.05, o + 0.045, o, 0.9);
    g.sash(a, c, y0, mid - 0.02, 0.05, o + 0.025, o, 0.85, L | R | B, 0.065);
  }
}

export function boards(g: Pen, s0: number, s1: number, holes: Back[], y0: number, y1: number) {
  const sorted = [...holes].sort((a, b) => a.s0 - b.s0);
  for (let y = y0, j = 0; y < y1 - 0.04; y += LAP_STEP, j++) {
    const tone = 0.985 + 0.03 * hash(j, s1), step = Math.min(LAP_STEP, y1 - y);
    let s = s0;
    for (const h of sorted) {
      if (h.y0 >= y + step || h.y1 <= y) continue;
      if (h.s0 > s + 0.01) board(g, s, h.s0, y, 0, tone, step);
      s = Math.max(s, h.s1);
    }
    if (s1 > s + 0.01) board(g, s, s1, y, 0, tone, step);
  }
}
export function downspout(g: Pen, s: number) {
  const k = g.k, eave = k.detail.roof.eaves[0].q[2][1] - g.base;
  const out = 0.6, y = eave - 0.2, o = 0.15, [x, , z] = g.world(s, 0, 0.4), foot = k.groundY(x, z) - g.base;
  const paint = sf(0xe5e0d5);
  g.use(paint);
  const path: P3[] = [[s, y + 0.06, out], [s, y - 0.1, out], [s, y - 0.2, out - 0.05], [s, y - 0.55, o + 0.05], [s, y - 0.65, o], [s, foot + 0.4, o], [s, foot + 0.28, o + 0.05], [s, foot + 0.16, o + 0.3]];
  if (!g.hi) { g.bar(path[4], path[5], 0.07); return; }
  g.tube(path, 0.036, 6);
  g.use(paint, 0.85);
  g.cyl(s, out, y - 0.06, y + 0.04, 0.045, 8, 0.05, false);
  for (let v = foot + 1.1; v < y - 0.8; v += 2.4) g.block(s - 0.05, s + 0.05, v, v + 0.035, 0, o + 0.045, 0);
}
