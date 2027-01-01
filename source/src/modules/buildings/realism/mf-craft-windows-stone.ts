
import { SURF, type Surf } from '../mesh.ts';
import { B, L, R, T, inset } from './facades-mesh.ts';
import { claim, paint, rowFor, tone, type P2 } from './mf-craft-windows-core.ts';
import { outside, pane, prepare, type Host, type Job, type WindowOpts } from './mf-craft-windows-job.ts';
import { headOf } from './mf-craft-windows-tracery.ts';
import type { KitWall, Rect } from './mf-site-kit.ts';

export type Heads = 'tudor' | 'pointed' | 'arch' | 'square';

export interface StoneOpts {
  heads?: Heads;
  transoms?: number[];
  hood?: boolean;
}

const RISE: Record<Heads, number> = { tudor: 0.45, pointed: 0.75, arch: 0.5, square: 0 };

export function mullioned(j: Job) {
  const { P, r, o, g } = j, q = P.tier, kind = o.heads ?? 'tudor', stone = j.stone ?? paint(0xcfc6b0, SURF.dressed);
  const W = r.s1 - r.s0, H = r.y1 - r.y0;
  const shares = Array.isArray(o.lights) ? o.lights.map((l) => (typeof l === 'number' ? l : l.share ?? 1)) : new Array<number>(Math.max(1, Math.round(o.lights ?? o.count ?? Math.max(1, W / 0.65)))).fill(1);
  const n = shares.length, sum = shares.reduce((a, b) => a + b, 0);
  const mw = Math.min(o.mullion ?? 0.14, (W / n) * 0.3), bev = Math.min(0.05, mw * 0.36);
  const step = j.flat || j.refit ? 0 : Math.min(o.casing === 0 ? 0.02 : 0.07, W * 0.06, H * 0.06), face = j.flat ? j.f : -Math.min(0.1, j.depth * 0.38);
  const A = r.s0 + step, C = r.s1 - step, top = r.y1 - step;
  const xs = [A];
  for (const s of shares) xs.push(xs[xs.length - 1] + ((C - A) * s) / sum);
  const cuts = (o.transoms ?? (typeof o.transom === 'number' ? [H - o.transom] : [])).map((t) => r.y0 + t).filter((y) => y > r.y0 + 0.3 && y < top - 0.3).sort((a, b) => a - b);
  const ys = [r.y0, ...cuts, top], th = mw / 2;
  const riseOf = (w: number, h: number) => Math.min(o.rise ?? w * RISE[kind], h * 0.4);
  const blind = !!o.blind;

  if (j.flat) {
    if (blind) { if (q) P.use(tone(stone, 0.8)).front(r.s0, r.s1, r.y0, r.y1, g); }
    else {
      const row = rowFor(j.host.k.kit, { ...j.glass, frame: stone.c, w: W, h: H, depth: Math.min(0.3, j.depth), bits: 0, cols: n, rows: ys.length - 1, frameW: mw / 0.72, trim: stone.c });
      if (row.id) P.glaze(row, r, stone, j.cell, j.storey).front(r.s0, r.s1, r.y0, r.y1, g);
      else P.use(paint(0x2a3236, SURF.glass)).front(r.s0, r.s1, r.y0, r.y1, g);
    }
    if (q && kind !== 'square') {
      P.use(stone);
      for (let i = 0; i < n; i++) for (let k = ys.length - 2; k + 1 < ys.length; k++) {
        const a = xs[i], c = xs[i + 1], y = ys[k + 1], h = riseOf(c - a, y - ys[k]), m = (a + c) / 2;
        P.poly([[a, y - h], [m, y], [a, y]], g + 0.01); P.poly([[c, y - h], [c, y], [m, y]], g + 0.01);
      }
    }
    dress(j, stone);
    return;
  }

  P.use(j.reveal);
  if (step) P.ring(r.s0, r.s1, r.y0, r.y1, 0, step, face, true, 1, 0.85, L | R | T, 0.8, 0, step);
  P.ring(r.s0, r.s1, r.y0, r.y1, 0, 0, g, true, 0.95, 0.7, B);
  if (blind) P.use(tone(stone, 0.78)).front(r.s0, r.s1, r.y0, r.y1, g, 0.75, 0.55);
  else if (!o.grid) pane(j, r);

  const seg = q === 3 ? (n * (ys.length - 1) > 4 ? 8 : 10) : 4;
  for (let i = 0; i < n; i++) for (let k = 0; k + 1 < ys.length; k++) {
    const a0 = xs[i] + (i ? mw / 2 - bev : 0), c0 = xs[i + 1] - (i < n - 1 ? mw / 2 - bev : 0);
    const lo = ys[k] + (k ? th : 0), hi = ys[k + 1] - (k < ys.length - 2 ? th : 0);
    const a = a0 + bev, c = c0 - bev, apex = hi - bev - (kind === 'square' ? 0 : 0.03), w = c - a;
    const rise = riseOf(w, apex - lo);
    if (!blind && o.grid) pane(j, { s0: a, s1: c, y0: lo, y1: apex }, o.grid, false);
    P.use(stone);
    if (kind === 'square') { P.ring(a0, c0, lo, hi, face, bev, g, true, 0.95, 0.55, L | R | T, 0.85, 0); continue; }
    const { spring, pts } = headOf(kind, { s0: a, s1: c, y0: lo, y1: apex }, rise, seg);
    const inner: P2[] = [[c, lo], ...pts, [a, lo]];
    const outer = inset(inner, -bev, false).map(([x, y]): P2 => [Math.max(a0, Math.min(c0, x)), Math.min(hi, y)]);
    outer[1] = [c0, spring]; outer[outer.length - 2] = [a0, spring];
    const mid = (inner.length - 1) / 2;
    outer[mid] = [(a + c) / 2, Math.min(hi, apex + bev)];
    P.loop(outer, face, inner, g, true, 0.97, 0.55, false);
    const right = outer.slice(1, mid + 1), left = outer.slice(mid, -1);
    const R0: P2 = [c0, hi], L0: P2 = [a0, hi];
    if (q === 3 && rise > 0.1 && w > 0.3 && k === ys.length - 2) {
      sunk(j, R0, right, face); sunk(j, L0, left, face);
    } else { P.poly([R0, ...right], face, 0.97); P.poly([L0, ...left], face, 0.97); }
    if (o.grid && !blind) {
      P.use(j.bars).front(a, c, spring - 0.012, spring + 0.012, g + 0.008, j.ao);
    }
  }
  P.use(stone);
  for (let i = 1; i < n; i++) P.front(xs[i] - mw / 2 + bev, xs[i] + mw / 2 - bev, r.y0, top, face, 0.97);
  for (const y of cuts) {
    P.front(A, C, y - th, y + th, face + 0.003, 0.97);
    P.quad([A, y + th, face, C, y + th, face, C, y + th + 0.04, g, A, y + th + 0.04, g], 0, 1, 0.2, 1, 0.7);
  }
  dress(j, stone);
}

function sunk(j: Job, K: P2, arc: P2[], face: number) {
  const { P } = j, S = j.stone ?? paint(0xcfc6b0, SURF.dressed);
  const m = arc[arc.length >> 1], dx = m[0] - K[0], dy = m[1] - K[1];
  const reach = (Math.abs(dx) + Math.abs(dy)) * 0.82, e = Math.min(0.025, reach * 0.15);
  const sx = Math.sign(dx), sy = Math.sign(dy);
  let tri: P2[] = [[K[0] + sx * e, K[1] + sy * e], [K[0] + sx * (reach - e), K[1] + sy * e], [K[0] + sx * e, K[1] + sy * (reach - e)]];
  const area = (tri[1][0] - tri[0][0]) * (tri[2][1] - tri[0][1]) - (tri[2][0] - tri[0][0]) * (tri[1][1] - tri[0][1]);
  if (area < 0) tri = tri.reverse();
  const cx = (tri[0][0] + tri[1][0] + tri[2][0]) / 3, cy = (tri[0][1] + tri[1][1] + tri[2][1]) / 3;
  const core = tri.map(([x, y]): P2 => [cx + (x - cx) * 0.6, cy + (y - cy) * 0.6]);
  const len = reach - 2 * e, at = (u: number, v: number): P2 => [K[0] + sx * (e + u), K[1] + sy * (e + v)];
  const side = (p: P2): P2 => {
    const u = Math.max(0, Math.abs(p[0] - K[0]) - e), v = Math.max(0, Math.abs(p[1] - K[1]) - e), t = u / (u + v || 1);
    return at(len * t, len * (1 - t));
  };
  const tri3 = (p: P2, q: P2, t: P2) => P.poly([p, q, t], face, 0.97);
  for (let i = 0; i + 1 < arc.length; i++) { const p = arc[i], q = arc[i + 1]; tri3(p, q, side(q)); tri3(p, side(q), side(p)); }
  for (const list of [arc, [...arc].reverse()]) {
    const p = list[0], along = Math.abs(p[0] - K[0]) > Math.abs(p[1] - K[1]), end = along ? at(len, 0) : at(0, len);
    tri3(K, end, at(0, 0)); tri3(K, along ? [p[0], K[1]] : [K[0], p[1]], end); tri3(along ? [p[0], K[1]] : [K[0], p[1]], p, end);
    for (let i = 0; i + 1 < list.length; i++) {
      const q = list[i], over = along ? Math.abs(q[0] - K[0]) - e > len : Math.abs(q[1] - K[1]) - e > len;
      if (!over) break;
      tri3(q, list[i + 1], end);
    }
  }
  const d = face - 0.022;
  P.loop(tri, face, core, d, true, 0.9, 0.7, true, false);
  P.use(tone(S, 0.9)).poly(core, d, 0.7);
  P.use(S);
}

function dress(j: Job, stone: Surf) {
  const { P, r, o } = j, q = P.tier;
  if (j.refit || !q) return;
  const cw = o.casing ?? 0.14, a = r.s0 - cw, b = r.s1 + cw, y = r.y1 + cw;
  P.use(stone);
  if (cw > 0) {
    if (q === 1) P.ring(r.s0, r.s1, r.y0, r.y1, 0.02, -cw, 0.02, false, 1, 1, L | R | T, 1, 0);
    else P.frameOn([[r.s0, r.y0], [r.s0, r.y1], [r.s1, r.y1], [r.s1, r.y0]], q === 3 ? [[0, 0], [cw * 0.3, 0.03], [cw * 0.5, 0.03], [cw * 0.6, 0.055], [cw, 0.055], [cw, 0]] : [[0, 0], [cw * 0.4, 0.05], [cw, 0.05], [cw, 0]]);
  }
  if (o.hood) {
    const t = 0.1, drop = 0.35;
    if (q === 1) P.front(a - t, b + t, y, y + t, 0.04);
    else P.frameOn([[a, y - drop], [a, y], [b, y], [b, y - drop]], q === 3 ? [[0, 0], [0, 0.1], [0.05, 0.12], [t, 0]] : [[0, 0], [0.03, 0.11], [t, 0]]);
  }
  outside({ ...j, o: { ...o, casing: 0, splay: cw, sill: o.sill ?? 'stone' }, stone });
}

export function mullionWindow(h: KitWall | Host, at: Rect & { o?: number }, o: WindowOpts = {}): boolean {
  return prepare(h, at, { heads: 'tudor', stone: true, depth: 0.28, ...o }, (j) => { const from = j.P.m.ni; mullioned(j); claim(j.P.m, from); });
}
