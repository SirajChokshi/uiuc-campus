import { LINES, barsW } from '../realism/mf-craft-windows-core.ts';
import * as Signs from '../realism/mf-craft-signs.ts';
import { SURF, pt2, type Door, type Edge, type MassSite, type Surf } from './_api.ts';
import { cartouche, lionConsole, lionKey, rinceau, roundel, scrollField } from './_materials-science-engineering-bu-carving.ts';
import { BRASS, BRICK, FINISH, IRON, LIME, NO, OPAL, WALNUT, WHITE, Pen, paint, type Q2 } from './_materials-science-engineering-bu-kit.ts';

const SCROLL = paint(0x45484b, SURF.metal);
const SLATEGREY = paint(0x4a4e50), GILT = paint(0xc9b48a);
const BRONZE = paint(0x5a4a36, SURF.metal);

function stickers(P: Pen, s: number, y: number, o: number, hand: number) {
  const disc = (x: number, v: number, r: number, z: number, c: number, a0 = 0, a1 = Math.PI * 2) => {
    const n = a1 - a0 > 6 ? 10 : 5;
    P.on(paint(c)).flat(Array.from({ length: n + (a1 - a0 > 6 ? 0 : 1) }, (_, i): Q2 => { const t = a0 + ((a1 - a0) * i) / n; return [x + Math.cos(t) * r, v + Math.sin(t) * r]; }), z);
  };
  P.on(paint(0x2c3f78)).front(s - 0.08, s + 0.08, y - 0.09, y + 0.09, o);
  disc(s, y + 0.01, 0.06, o + 0.003, 0xd8b23a);
  disc(s, y + 0.01, 0.06, o + 0.006, 0x4f8a4a, Math.PI, Math.PI * 2);
  if (hand > 0) return;
  P.on(paint(0xd6d6d0)).front(s - 0.08, s + 0.08, y - 0.27, y - 0.11, o);
  disc(s, y - 0.19, 0.055, o + 0.003, 0x2c3f78);
  P.on(paint(0xd6d6d0)).front(s - 0.03, s + 0.03, y - 0.2, y - 0.18, o + 0.006);
  P.on(paint(0x7c2a2c)).front(s - 0.09, s + 0.09, y - 0.41, y - 0.29, o);
  for (const v of [-0.34, -0.37]) P.on(paint(0xcfc6c0)).front(s - 0.06, s + 0.06, y + v, y + v + 0.012, o + 0.003);
}

function leaf(P: Pen, s0: number, s1: number, y: number, h: number, o: number, wood: Surf, kick: Surf | null, hand: number, st = 0.13, sheet = false) {
  const lo = y + (kick ? 0.46 : 0.36), hi = y + h - (kick ? 0.1 : 0.13);
  P.on(wood);
  if (!P.near) { P.front(s0, s1, y, y + h, o); P.glass(s0 + st, s1 - st, lo, hi, o + 0.02, wood.c); return; }
  if (!sheet) P.glass(s0 + st, s1 - st, lo, hi, o + 0.01, wood.c);
  const d = o + (kick ? 0.04 : 0.06);
  if (kick) {
    P.on(wood, 1, FINISH.stain);
    P.grain(s0, s0 + st, y, y + h, d, 1, true); P.grain(s1 - st, s1, y, y + h, d, 1, true);
    P.grain(s0 + st, s1 - st, hi, y + h, d); P.grain(s0 + st, s1 - st, y, lo, d);
    P.on(wood, 0.8);
    P.cheek(s0 + st, lo, hi, o, d, 1); P.cheek(s1 - st, lo, hi, o, d, -1);
    P.lid(s0 + st, s1 - st, lo, o, d, 1); P.lid(s0 + st, s1 - st, hi, o, d, -1);
    if (hand > 0) P.on(IRON).front(s1 - 0.006, s1 + 0.006, y, y + h, d + 0.004);
  } else {
    P.box(s0, s0 + st, y, y + h, d, NO.top | NO.bottom, o); P.box(s1 - st, s1, y, y + h, d, NO.top | NO.bottom, o);
    P.box(s0 + st, s1 - st, hi, y + h, d, NO.left | NO.right | NO.top, o);
    P.box(s0 + st, s1 - st, y, lo, d, NO.left | NO.right | NO.bottom, o);
  }
  if (P.fine) {
    const keep = P.o0; P.o0 = keep + o + 0.01;
    const t = kick ? 0.018 : 0.025;
    P.on(wood, 1.12).sweep([[s0 + st + t, lo + t], [s0 + st + t, hi - t], [s1 - st - t, hi - t], [s1 - st - t, lo + t], [s0 + st + t, lo + t]], [[0, 0], [t * 0.5, 0.018], [t * 1.1, 0.022]], false, true);
    P.o0 = keep;
  }
  if (kick) {
    const a = s0 + 0.025, b = s1 - 0.025, k0 = y + 0.03, k1 = lo - 0.06, z = d + 0.006;
    P.on(kick);
    if (P.fine) {
      const F = P.F, B = P.base, i0 = P.m.nv, wear = hand > 0 ? [0.72, 0.85, 1.12, 1.0] : [1.0, 1.12, 0.85, 0.72];
      for (let i = 0; i < 4; i++) {
        const x = a + ((b - a) * i) / 3;
        F.v(x, k0 + B, z, 0, 0, 1, wear[i] * 0.72); F.v(x, (k0 + k1) / 2 + B, z, 0, 0, 1, wear[i]); F.v(x, k1 + B, z, 0, 0, 1, wear[i] * 0.9);
      }
      for (let i = 0; i < 3; i++) for (let j = 0; j < 2; j++) { const q = i0 + i * 3 + j; P.m.q(q, q + 3, q + 4, q + 1); }
    } else P.front(a, b, k0, k1, z, 0.75, 1);
  } else if (P.fine) P.on(wood, 0.9).front(s0 + st, s1 - st, y + 0.1, lo - 0.08, d + 0.005);
  const x = hand > 0 ? s1 - st / 2 : s0 + st / 2, hw = Math.min(0.04, st / 2 - 0.012);
  if (kick && P.fine) stickers(P, hand > 0 ? s1 - st - 0.2 : s0 + st + 0.2, y + 1.45, o + 0.016, hand);
  P.on(kick ? BRASS : IRON, kick ? 0.8 : 1).front(x - hw, x + hw, y + 0.88, y + 1.36, d + 0.008, 0.85, 1.1);
  if (!P.fine) return;
  P.on(kick ? BRASS : paint(0x8a8c8e, SURF.metal), kick ? 1.15 : 1).box(x - 0.012, x + 0.012, y + 0.96, y + 1.28, d + 0.055, 0, d + 0.008);
}

function ironwork(P: Pen, s0: number, s1: number, y: number, head: number, top: number, o: number, under = o, posts: number[] = []) {
  const spare = posts.length > 0;
  const bh = Math.min(0.4, (top - head) * 0.45), bar = head + bh, mid = (s0 + s1) / 2, q = bh / 0.4;
  P.on(IRON).front(s0, s1, y, head, under - 0.01);
  P.front(s0, s1, head, top, o - 0.01);
  const g0 = s0 + 0.1, gw = s1 - s0 - 0.2;
  if (P.fine) P.glass(g0, g0 + gw, bar + 0.04, top - 0.1, o + 0.005, IRON.c, 1, 1);
  else {
    const parts = Math.ceil(gw / 1.6), pw = gw / parts, cols = Math.round(pw / 0.11);
    for (let i = 0; i < parts; i++) P.glass(g0 + i * pw, g0 + (i + 1) * pw, bar + 0.04, top - 0.1, o + 0.005, 0x303234, cols, 1, 0.9, 0, [LINES, barsW(0.035, cols, 1)]);
  }
  if (P.far) return;
  P.on(IRON).box(s0, s1, head, bar, o + 0.07, NO.left | NO.right, o);
  if (!P.near) return;
  P.box(s0, s0 + 0.08, y, head, under + 0.08, NO.top | NO.bottom, under); P.box(s1 - 0.08, s1, y, head, under + 0.08, NO.top | NO.bottom, under);
  P.box(s0, s0 + 0.1, bar, top, o + 0.08, NO.top | NO.bottom, o); P.box(s1 - 0.1, s1, bar, top, o + 0.08, NO.top | NO.bottom, o);
  P.box(s0 + 0.1, s1 - 0.1, top - 0.1, top, o + 0.08, NO.left | NO.right | NO.top, o);
  if (P.fine) {
    const n = Math.round(gw / 0.075);
    for (let i = 1; i < n; i++) { const x = g0 + (gw * i) / n; P.cord([[x, bar], [x, top - 0.1]], 0.022, 0.01, o + 0.04); }
    for (const v of [bar + 0.09, top - 0.21]) P.box(s0 + 0.1, s1 - 0.1, v, v + 0.022, o + 0.07, NO.left | NO.right, o + 0.04);
    for (const [x, d] of [[s0 + 0.1, 1], [s1 - 0.1, -1]]) for (const [v, e] of [[bar, 1], [top - 0.1, -1]]) {
      P.cord([[x + d * 0.1, v], [x + d * 0.1, v + e * 0.1], [x, v + e * 0.1]], 0.02, 0.01, o + 0.045);
      P.cord([[x + d * 0.05, v], [x + d * 0.1, v + e * 0.05], [x + d * 0.05, v + e * 0.1], [x, v + e * 0.05], [x + d * 0.05, v]], 0.018, 0.01, o + 0.045);
    }
  }
  const c = head + bh / 2, keep = P.o0;
  P.o0 = keep + o + 0.07;
  P.on(SCROLL);
  P.box(s0 + 0.02, s1 - 0.02, head + 0.02, head + 0.06, 0.025); P.box(s0 + 0.02, s1 - 0.02, bar - 0.06, bar - 0.02, 0.025);
  for (const x of posts) P.box(x - 0.05, x + 0.05, head, bar, 0.03);
  const edges = [s0 + 0.05, ...posts.flatMap((x) => [x - 0.06, x + 0.06]), s1 - 0.05], h = bh / 2 - (spare ? 0.075 : 0.07);
  for (let i = 0; i < edges.length; i += 2) {
    const a = edges[i], b = edges[i + 1];
    if (a < mid && b > mid) { scrollField(P, a, mid - 0.2 * q, c, h, -1, spare); scrollField(P, mid + 0.2 * q, b, c, h, 1, spare); }
    else scrollField(P, a, b, c, h, a < mid ? -1 : 1, spare);
  }
  cartouche(P, mid, c, bar, q);
  P.o0 = keep;
}

function beds(P: Pen, s0: number, s1: number, y0: number, y1: number, o: number, step = 0.6) {
  if (!P.fine) return;
  P.on(LIME, 0.72);
  const n = Math.max(1, Math.round((y1 - y0) / step));
  for (let i = 1; i < n; i++) { const y = y0 + ((y1 - y0) * i) / n; P.front(s0, s1, y - 0.006, y + 0.006, o + 0.004); }
}

function lantern(P: Pen, s: number, y: number, d: number) {
  if (P.far) return;
  const o = d + 0.25;
  if (!P.near) { P.on(OPAL).front(s - 0.16, s + 0.16, y, y + 0.46, o + 0.1); return; }
  if (!P.fine) {
    P.lathe(s, o, [[0.02, y - 0.68], [0.12, y + 0.04]], IRON, 5);
    P.lathe(s, o, [[0.1, y + 0.03], [0.19, y + 0.24], [0.07, y + 0.48]], OPAL, 6);
    P.lathe(s, o, [[0.08, y + 0.47], [0.005, y + 0.66]], IRON, 5);
    P.on(IRON).lid(s - 0.04, s + 0.04, y - 0.2, d, o, -1);
    return;
  }
  const keep = P.o0; P.o0 = keep + d;
  P.on(IRON).dome(s, y - 0.2, 0.13, 0.13, 0.07, 0, 10, 2);
  P.o0 = keep;
  P.beam([s, y - 0.2, d], [s, y - 0.16, o], 0.06, IRON);
  P.lathe(s, o, [[0.005, y - 0.7], [0.035, y - 0.62], [0.04, y - 0.32], [0.07, y - 0.14], [0.12, y - 0.02], [0.13, y + 0.03], [0.09, y + 0.04]], IRON, 8);
  P.lathe(s, o, [[0.1, y + 0.03], [0.16, y + 0.11], [0.18, y + 0.24], [0.155, y + 0.37], [0.09, y + 0.46], [0.055, y + 0.48]], OPAL, 10);
  P.lathe(s, o, [[0.075, y + 0.47], [0.075, y + 0.51], [0.03, y + 0.54], [0.02, y + 0.62], [0.003, y + 0.67]], IRON, 6);
}

export const FRONT_HALF = 4.15, FRONT_PITCH = 2.45;
export const FRONT_LEAVES = { width: 1.52, height: 2.3, jamb: 0.08, out: 0.1, offsets: [-FRONT_PITCH, 0, FRONT_PITCH], color: WALNUT.c };
export const SIDE_LEAVES = { width: 1.76, height: 2.3, out: 0.06, color: WHITE.c };

export function mainFront(P: Pen, c: number, y: number, crown: number) {
  const L = FRONT_LEAVES.width / 2, hw = L + FRONT_LEAVES.jamb, top = crown - 0.98, head = y + FRONT_LEAVES.height, D = 0.4, H = FRONT_HALF, o = FRONT_LEAVES.out;
  const cs = FRONT_LEAVES.offsets.map((k) => c + k);
  if (P.far) {
    P.on(LIME).front(c - H, c + H, y - 0.3, crown, 0.3);
    for (const x of cs) P.glass(x - hw, x + hw, y, top, 0.4, WALNUT.c, 2, 2);
    return;
  }
  for (const d of [-1, 1]) P.k.castLight(P.p(c + (d * FRONT_PITCH) / 2, y + 2.6, D + 0.9), { color: 0xffd6a0, intensity: 1.4, range: 9 });
  for (const x of cs) {
    ironwork(P, x - hw, x + hw, y, head, top, 0.21, o);
    if (P.near) P.glass(x - hw + 0.1, x + hw - 0.1, y + 0.4, head - 0.05, o + 0.01, WALNUT.c);
    leaf(P, x - L, x, y, head - y, o, WALNUT, BRASS, 1, 0.075, true);
    leaf(P, x, x + L, y, head - y, o, WALNUT, BRASS, -1, 0.075, true);
    if (P.near) P.on(paint(0x8d8a84, SURF.metal)).lid(x - hw, x + hw, y + 0.012, o, D, 1, 0.8, 1);
  }
  const piers: [number, number][] = [[c - H, cs[0] - hw], [cs[0] + hw, c - hw], [c + hw, cs[2] - hw], [cs[2] + hw, c + H]];
  piers.forEach(([a, b], i) => {
    const outer = i === 0 || i === 3, mid = (a + b) / 2;
    P.on(LIME).box(a, b, y - 0.5, top, D, NO.top | NO.bottom);
    P.on(LIME, 0.97).cut(a - (i === 0 ? 0.04 : 0), b + (i === 3 ? 0.04 : 0), y - 0.5, y + 0.7, D + 0.05, NO.bottom, 0);
    beds(P, a, b, y + 0.7, top, D);
    if (!outer) {
      if (P.fine) {
        const keep = P.o0; P.o0 = keep + D;
        P.on(LIME, 1.02).frame(mid - 0.13, mid + 0.13, y + 0.92, top - 0.08, 0.035, 0.02);
        P.o0 = keep;
      }
      lantern(P, mid, y + 2.5, D);
      if (i === 2 && P.near) {
        P.on(BRONZE).box(mid - 0.17, mid + 0.17, y + 1.36, y + 1.5, D + 0.03, 0, D);
        P.on(BRASS, 0.8).front(mid - 0.13, mid + 0.13, y + 1.42, y + 1.44, D + 0.035);
      }
    }
  });
  const A0 = cs[0] - hw, A1 = cs[2] + hw;
  const bed: Q2[] = P.fine ? [[0, 0], [0, 0.02], [0.025, 0.035], [0.04, 0.02], [0.15, 0.02], [0.16, 0.045], [0.18, 0.045], [0.19, 0]] : P.near ? [[0, 0], [0, 0.02], [0.19, 0.02], [0.19, 0]] : [[0, 0.02], [0.19, 0.02]];
  const keep = P.o0; P.o0 = keep + D;
  P.on(LIME, 1.03);
  P.sweep([[A0, y + 0.7], [A0, top], [A1, top], [A1, y + 0.7]], bed);
  for (const x of cs) {
    if (x > cs[0]) { P.on(LIME, 1.03).sweep([[x - hw, y + 0.7], [x - hw, top]], bed); rinceau(P, [x - hw - 0.095, y + 0.72], [x - hw - 0.095, top], 0.1, 0.02); }
    if (x < cs[2]) { P.on(LIME, 1.03).sweep([[x + hw, top], [x + hw, y + 0.7]], bed); rinceau(P, [x + hw + 0.095, y + 0.72], [x + hw + 0.095, top], 0.1, 0.02); }
  }
  rinceau(P, [A0 - 0.095, y + 0.72], [A0 - 0.095, top + 0.03], 0.1, 0.02);
  rinceau(P, [A1 + 0.095, y + 0.72], [A1 + 0.095, top + 0.03], 0.1, 0.02);
  const stops = [A0 - 0.095, cs[0] + hw + 0.095, c - hw - 0.095, c + hw + 0.095, cs[2] - hw - 0.095, A1 + 0.095];
  stops.forEach((x, i) => {
    roundel(P, x, top + 0.095, 0.055, 0.02);
    if (i) rinceau(P, [stops[i - 1] + 0.065, top + 0.095], [x - 0.065, top + 0.095], 0.1, 0.02);
  });
  P.o0 = keep;
  const ent = crown - 0.34;
  P.on(LIME).box(c - H, c + H, top, ent, D, NO.top);
  const sw = A1 - c + 0.1, sy0 = top + 0.25, sy1 = ent - 0.1, lh = Math.min(0.21, sy1 - sy0 - 0.08);
  P.on(SLATEGREY).box(c - sw, c + sw, sy0, sy1, D + 0.015, 0, D);
  Signs.lettering(Signs.frame(P.k, P.e, P.base), 'METALLURGY AND MINING', c, (sy0 + sy1) / 2, {
    face: P.fine ? 'roman' : 'serifBold', h: lh, w: 2 * sw - 1.0, justify: true, style: P.fine ? 'raised' : 'flat',
    color: P.fine ? GILT : paint(0x9c9078), on: SLATEGREY, o: P.o0 + D + 0.015, keep: 0.15,
  });
  if (P.near) for (const dir of [-1, 1]) lionConsole(P, c + dir * (H - 0.34), top - 0.5, ent - 0.06, D);
  P.on(LIME, 1.02).run(c - H - 0.12, c + H + 0.12, [[0, ent - 0.06], [D + 0.06, ent - 0.06], [D + 0.1, ent], [D + 0.2, ent + 0.04], [D + 0.2, crown - 0.08], [D + 0.26, crown - 0.06], [D + 0.26, crown], [0, crown + 0.04]]);
  const v = (ent + 0.04 + crown - 0.08) / 2, n = 7, w = (2 * H) / n;
  for (let i = 0; i < n; i++) {
    const a = c - H + i * w;
    roundel(P, a + 0.12, v, 0.09, D + 0.2);
    rinceau(P, [a + 0.24, v], [a + w, v], 0.17, D + 0.2);
  }
}

const URN_AT = 4.6, URN_OUT = 0.7;

export function urn(P: Pen, c: number, dir: number, g: number) {
  if (P.far) return;
  const s = c + dir * URN_AT, o = URN_OUT;
  const block = (h: number, y0: number, y1: number, k: number, open = 0, k0 = 1, k1 = 1) => {
    const a = s - h, b = s + h, lo = g + y0, hi = g + y1, n = o - h, f = o + h;
    P.on(LIME, k).front(a, b, lo, hi, f, k0, k1);
    P.cheek(a, lo, hi, n, f, -1, k0, k1); P.cheek(b, lo, hi, n, f, 1, k0, k1);
    P.quad([a, lo, n], [b, lo, n], [b, hi, n], [a, hi, n], 0, 0, -1, k0, k1);
    if (!(open & 2)) P.lid(a, b, hi, n, f, 1, 1, 1);
    if (!(open & 1)) P.lid(a, b, lo, n, f, -1, 0.8, 0.8);
  };
  if (!P.near) { block(0.4, -0.3, 0.83, 0.97, 1); return; }
  block(0.4, -0.3, 0.2, 0.95, 1, 0.8, 1);
  block(0.375, 0.2, 0.64, 1, 3, 0.95, 0.92);
  block(0.4, 0.64, 0.72, 0.96, 2);
  block(0.425, 0.72, 0.83, 1.03);
  block(0.3, 0.83, 0.93, 1, 1);
  if (!P.fine) return;
  const h = 0.375, a = 0.27, y0 = g + 0.27, y1 = g + 0.57;
  for (const [q, d, k] of [[0, 0.005, 0.84], [0.03, 0.01, 1.02]]) {
    P.on(LIME, k).front(s - a + q, s + a - q, y0 + q, y1 - q, o + h + d);
    for (const e of [-1, 1]) P.cheek(s + e * (h + d), y0 + q, y1 - q, o - a + q, o + a - q, e, 1, 1);
  }
}

export function sideDoor(P: Pen, c: number, y: number, hw: number, top: number, depth: number) {
  const head = y + SIDE_LEAVES.height, keep = P.o0, o = SIDE_LEAVES.out;
  P.o0 = keep - depth;
  if (P.far) { P.o0 = keep; P.on(LIME).front(c - hw - 0.35, c + hw + 0.35, y, top + 0.35, 0.1); P.glass(c - hw, c + hw, y, top, 0.2, IRON.c, 3, 2); return; }
  const L = SIDE_LEAVES.width / 2;
  ironwork(P, c - hw, c + hw, y, head, top, o, o, [c - L - 0.04, c + L + 0.04]);
  if (P.near) P.glass(c - hw + 0.03, c + hw - 0.03, y + 0.3, head - 0.03, o + 0.01, IRON.c);
  leaf(P, c - L, c, y, head - y, o, WHITE, null, 1, 0.14, true);
  leaf(P, c, c + L, y, head - y, o, WHITE, null, -1, 0.14, true);
  for (const [a, b] of [[c - hw + 0.08, c - L - 0.08], [c + L + 0.08, c + hw - 0.08]]) {
    if (!P.near) P.glass(a, b, y + 0.45, head - 0.08, o + 0.01, IRON.c);
    P.on(IRON).box(a - 0.08, b + 0.08, y, y + 0.45, o + 0.06, NO.bottom, o);
    P.box(a < c ? b : a - 0.08, a < c ? b + 0.08 : a, y + 0.45, head, o + 0.08, NO.top | NO.bottom, o);
    if (P.near) P.box(a, b, head - 0.08, head, o + 0.06, NO.top | NO.left | NO.right, o);
    if (P.fine) { P.on(SCROLL, 0.8).front(a + 0.06, b - 0.06, y + 0.1, y + 0.36, o + 0.065); }
  }
  P.on(LIME);
  P.cheek(c - hw, y, top, 0, depth, 1, 0.62, 0.9); P.cheek(c + hw, y, top, 0, depth, -1, 0.62, 0.9);
  P.lid(c - hw, c + hw, top, 0, depth, -1, 0.55, 0.75);
  P.lid(c - hw, c + hw, y + 0.005, 0, depth, 1, 0.8, 1);
  P.o0 = keep;
  P.on(LIME);
  const path: Q2[] = [[c - hw, y + 0.75], [c - hw, top], [c + hw, top], [c + hw, y + 0.75]];
  P.sweep(path, P.fine ? [[0, 0], [0, 0.03], [0.04, 0.05], [0.07, 0.05], [0.09, 0.07], [0.25, 0.07], [0.28, 0.12], [0.34, 0.13], [0.38, 0.1], [0.38, 0]] : [[0, 0], [0, 0.07], [0.36, 0.07], [0.38, 0]]);
  for (const dir of [-1, 1]) {
    const a = dir < 0 ? c - hw - 0.42 : c + hw, b = a + 0.42;
    P.on(LIME, 0.97).cut(a, b, y - 0.6, y + 0.78, 0.16, NO.bottom);
    rinceau(P, [c + dir * (hw + 0.17), y + 0.8], [c + dir * (hw + 0.17), top + 0.06], 0.15, 0.07, true);
    rinceau(P, [c + dir * 0.3, top + 0.17], [c + dir * (hw + 0.06), top + 0.17], 0.15, 0.07, true);
    roundel(P, c + dir * (hw + 0.17), top + 0.17, 0.1, 0.07);
  }
  lionKey(P, c, top - 0.12, top + 0.5);
}

export const SERVICE_LEAF = paint(0x8c8478);
export const serviceLeaves = (d: Door, hw: number) => ({ width: 2 * hw - 0.1, height: Math.min(2.3, d.h), leaves: d.w > 1.5 ? 2 : 1, out: 0.04 });

export function serviceDoor(P: Pen, d: Door, hw: number, top: number, fr: Surf = SERVICE_LEAF) {
  const { width, height, leaves: n, out } = serviceLeaves(d, hw), c = d.s, y = d.ground + d.rise - P.base, head = y + height;
  if (P.far) return;
  P.on(fr).front(c - hw, c + hw, y, top, 0.03);
  const w = width / n;
  for (let i = 0; i < n; i++) leaf(P, c - hw + 0.05 + i * w, c - hw + 0.05 + (i + 1) * w, y, head - y, out, fr, null, i ? -1 : 1);
  if (top - head > 0.4) {
    P.glass(c - hw + 0.1, c + hw - 0.1, head + 0.1, top - 0.08, 0.05, fr.c, n);
    if (P.near) { P.on(fr).box(c - hw, c + hw, head, head + 0.1, 0.1, 0, 0.03); P.box(c - hw, c + hw, top - 0.08, top, 0.1, 0, 0.03); P.box(c - hw, c - hw + 0.1, head, top, 0.1, 0, 0.03); P.box(c + hw - 0.1, c + hw, head, top, 0.1, 0, 0.03); }
  }
  if (P.k.close && !P.lod) P.on(IRON).front(c + hw + 0.14, c + hw + 0.24, y + 1.05, y + 1.2, 0.06);
  if (P.near) {
    const v = top + 0.26;
    P.on(paint(0xffd9a0, SURF.lamp)).box(c - 0.085, c + 0.085, v - 0.15, v + 0.15, 0.24, 0, 0.05);
    P.on(IRON).front(c - 0.1, c + 0.1, v + 0.15, v + 0.2, 0.25);
  }
}

export const VESTIBULE = { w: 1.0, h: 2.2, frame: 0.06, depth: 0.12, thick: 0.05, transom: 0.87, inset: 0.1, glass: [0.2, 0.16, 0.8, 0.92] };
export const VEST_HALF = VESTIBULE.w / 2 + VESTIBULE.frame, VEST_TOP = VESTIBULE.h + 2 * VESTIBULE.frame + VESTIBULE.transom;
export const VEST_LEAF = paint(0xc4c6c2);
const VEST_FRAME = paint(0xe6e4dc), VEST_PULL = paint(0xb9b8b4, SURF.metal);

export function vestibuleDoor(P: Pen, c: number, y: number) {
  const { w, h, frame: f, depth, thick, inset, glass: [l, b, r, t] } = VESTIBULE;
  const s0 = c - w / 2, s1 = c + w / 2, a = c - VEST_HALF, z = c + VEST_HALF, top = y + VEST_TOP, o = -inset, face = o + thick / 2, lip = o + depth / 2;
  const g0 = s0 + l * w, g1 = s0 + r * w, lo = y + b * h, hi = y + t * h, t0 = y + h + f, t1 = top - f;
  P.on(BRICK);
  P.cheek(a, y, top, o, 0, 1); P.cheek(z, y, top, o, 0, -1); P.lid(a, z, top, o, 0, -1, 0.7, 0.8);
  P.on(LIME).lid(a, z, y, o, 0, 1);
  P.on(VEST_FRAME);
  if (!P.near) {
    P.front(a, z, y, top, o);
    P.on(VEST_LEAF).front(s0, s1, y, y + h, o + 0.01);
    P.glass(g0, g1, lo, hi, o + 0.02, VEST_LEAF.c); P.glass(s0, s1, t0, t1, o + 0.02, VEST_FRAME.c);
    return;
  }
  P.glass(g0, g1, lo, hi, o, VEST_LEAF.c); P.glass(s0, s1, t0, t1, o, VEST_FRAME.c);
  const bar = (p: number, q: number, v0: number, v1: number, d: number) => P.F.slab(p, q, v0 + P.base, v1 + P.base, d, 0, o);
  bar(a, s0, y, top, lip); bar(s1, z, y, top, lip);
  bar(s0, s1, y + h, t0, lip); bar(s0, s1, t1, top, lip);
  P.on(VEST_LEAF);
  bar(s0, g0, y, y + h, face); bar(g1, s1, y, y + h, face);
  bar(g0, g1, y, lo, face); bar(g0, g1, hi, y + h, face);
  const x = (s0 + g0) / 2;
  P.on(VEST_PULL).box(x - 0.015, x + 0.015, y + 0.9, y + 1.25, face + 0.08, 0, face + 0.05);
  for (const v of [y + 0.94, y + 1.21]) P.box(x - 0.01, x + 0.01, v - 0.01, v + 0.01, face + 0.05, 0, face);
}

export function vestibuleLamp(P: Pen, s: number, y: number) {
  if (!P.near) return;
  P.on(paint(0x5a5048, SURF.metal)).box(s - 0.12, s + 0.12, y - 0.08, y + 0.1, 0.2);
  P.on(paint(0xffd9a0, SURF.lamp)).box(s - 0.09, s + 0.09, y - 0.13, y - 0.08, 0.17, NO.top, 0.03);
}

const CONCRETE = paint(0xa8a49b, SURF.concrete), PICKET = paint(0xc9cbc8);

export interface Approach { e: Edge; c: number; end: number; y: number; run: number; vest: number; front: number }
const HALF = 1.15, DEEP = 2.2, TREAD = 0.34, LANE = 2.4, GUARD = 1.0, PORCH = 1.7;

function pickets(P: Pen, a: number[], b: number[]) {
  const up = (t: number, h: number) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t + h, a[2] + (b[2] - a[2]) * t];
  const len = Math.hypot(b[0] - a[0], b[2] - a[2]), ds = (b[0] - a[0]) / len, dO = (b[2] - a[2]) / len;
  const strip = (t0: number, t1: number, h0: number, h1: number) => {
    const q = [up(t0, h0), up(t1, h0), up(t1, h1), up(t0, h1)];
    P.poly(q, -dO, 0, ds, PICKET); P.poly(q, dO, 0, -ds, PICKET);
  };
  const bays = Math.max(1, Math.round(len / 1.8)), near = P.lod === 0;
  if (near) { P.beam(up(0, GUARD), up(1, GUARD), 0.07, PICKET); P.beam(up(0, 0.1), up(1, 0.1), 0.05, PICKET); }
  else { strip(0, 1, GUARD - 0.08, GUARD + 0.04); strip(0, 1, 0.06, 0.16); }
  for (let i = 0; i <= bays; i++) {
    if (near) P.beam(up(i / bays, 0), up(i / bays, GUARD + 0.05), 0.09, PICKET);
    else strip(Math.max(0, i / bays - 0.06 / len), Math.min(1, i / bays + 0.06 / len), 0, GUARD);
  }
  const pitch = !near ? 0.4 : P.k.close ? 0.14 : 0.24, w = (!near ? 0.1 : P.k.close ? 0.04 : 0.06) / len, n = Math.floor(len / pitch);
  for (let i = 0; i < n; i++) { const t = (i + 0.5) / n; strip(t - w / 2, t + w / 2, 0.1, GUARD); }
}

export function approach(k: MassSite, A: Approach) {
  const { e, c, end, y, run, vest, front } = A, P = new Pen(k, e), m = k.m, head = front + PORCH;
  const ground = (s: number, o: number) => { const [x, z] = pt2(e, s, o); return k.groundY(x, z) - P.base; };
  const s0 = c - HALF, s1 = c + HALF, lane = end - LANE, low = y - 2;
  const g = ground(c, DEEP + 1.2), n = Math.max(2, Math.round((y - g) / 0.17)), r = (y - g) / n, foot = DEEP + (n - 1) * TREAD;
  const g2 = Math.min(ground(lane, run), ground(end - 0.2, run)) - 0.02, deck = (o: number) => y + ((g2 - y) * (o - head)) / (run - head);
  const side = (s: number, o0: number, o1: number, h0: number, h1: number, dir: number) => P.poly([[s, low, o0], [s, low, o1], [s, h1, o1], [s, h0, o0]], dir, 0, 0, CONCRETE);
  const slope = (a: number, b: number, o0: number, o1: number, h0: number, h1: number) => P.poly([[a, h0, o0], [b, h0, o0], [b, h1, o1], [a, h1, o1]], 0, 1, 0, CONCRETE);
  const edge = (a: number, b: number, o: number, h: number) => P.poly([[a, low, o], [b, low, o], [b, h, o], [a, h, o]], 0, 0, 1, CONCRETE);
  const i = 0.1, stop = run - 0.6;
  const rails: number[][][] = [
    [[s1 + i, y, DEEP - i], [lane + i, y, DEEP - i]],
    [[lane + i, y, DEEP - i], [lane + i, y, head]],
    [[lane + i, y, head], [lane + i, deck(stop), stop]],
    [[end - 0.25, y, head], [end - 0.25, deck(stop), stop]],
  ];
  slope(s0, vest, 0, DEEP, y, y);
  slope(lane, vest, DEEP, front, y, y);
  slope(lane, end, front, head, y, y);
  slope(lane, end, head, run, y, g2);
  edge(s1, lane, DEEP, y);
  side(lane, DEEP, head, y, y, -1);
  side(lane, head, run, y, g2, -1);
  if (k.col) {
    slope(s0, s1, DEEP, foot + TREAD, y, g);
    side(s0, 0, DEEP, y, y, -1); side(s0, DEEP, foot + TREAD, y, g, -1); side(s1, DEEP, foot + TREAD, y, g, 1);
    for (const [a, b] of rails) m.faceTo([P.p(a[0], a[1], a[2]), P.p(b[0], b[1], b[2]), P.p(b[0], b[1] + GUARD, b[2]), P.p(a[0], a[1] + GUARD, a[2])], 1, 0, 1);
    return;
  }
  side(s0, 0, DEEP, y, y, -1);
  for (let j = 1; j < n; j++) {
    const o = DEEP + (j - 1) * TREAD, h = y - j * r;
    edge(s0, s1, o, h + r);
    slope(s0, s1, o, o + TREAD, h, h);
    side(s0, o, o + TREAD, h, h, -1); side(s1, o, o + TREAD, h, h, 1);
  }
  edge(s0, s1, foot, g + r);
  if (k.lod >= 2) return;
  for (const [a, b] of rails) pickets(P, a, b);
  if (k.lod) return;
  for (const s of [s0 + i, s1 - i]) {
    const hi = [s, y, DEEP - 0.15], lo = [s, g + r, foot - 0.12], H = 0.9;
    P.beam(hi, [s, y + H, hi[2]], 0.05, IRON); P.beam(lo, [s, g + r + H, lo[2]], 0.05, IRON);
    P.beam([s, y + H, hi[2]], [s, g + r + H, lo[2]], 0.05, IRON);
    P.beam([s, y + H, hi[2]], [s, y + H, hi[2] - 0.3], 0.05, IRON);
    P.beam([s, g + r + H, lo[2]], [s, g + r + H, lo[2] + 0.3], 0.05, IRON);
    if (k.close) { P.beam([s, g + r + H, lo[2] + 0.3], [s, g + r + H - 0.3, lo[2] + 0.3], 0.05, IRON); P.beam([s, g + r + H - 0.3, lo[2] + 0.3], [s, g + r + H - 0.3, lo[2]], 0.05, IRON); }
  }
}
