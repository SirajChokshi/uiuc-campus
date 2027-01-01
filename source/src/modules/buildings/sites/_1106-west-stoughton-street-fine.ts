import { craftDoor, type DoorOpts } from '../realism/mf-craft-doors.ts';
import { centred, on, place, window as craftWindow, type WindowOpts } from '../realism/mf-craft-windows.ts';
import { part } from '../realism/mf-parts-core.ts';
import type { KitWall, SiteKit } from '../realism/mf-site-kit.ts';
import { SURF, edgeAB, pt2, type Edge, type Model, type P3, type Surf, type Wall } from './_api.ts';
import { ALL, B, L, MAT, OVER, R, T, groundOn, hash, paint, pen, type Brush } from './_1106-west-stoughton-street-kit.ts';

export interface Opening { s0: number; s1: number; y0: number; y1: number; s: number; o: number; tag: string }
const kept = new WeakMap<Wall, Opening[]>();
export const openings = (w: KitWall): Opening[] => kept.get(w.raw) ?? [];

export function glaze(m: Model, w: Wall, s: number, y: number, W: number, H: number, o: WindowOpts, tag = '') {
  const r = centred(s, y, W, H);
  if (o.o) place(m, edgeAB(pt2(w.e, 0, o.o), pt2(w.e, w.e.len, o.o)), r, { ...o, o: 0 });
  else place(m, w, r, o);
  let list = kept.get(w);
  if (!list) kept.set(w, (list = []));
  list.push({ ...r, s, o: o.o ?? 0, tag });
  return r;
}

export function gapEaves(m: Model, mass: number, w: Wall, a: number, b: number) {
  const d = m.detail![mass], e = w.e;
  const along = (p: P3) => (p[0] - e.a[0]) * e.tx + (p[2] - e.a[1]) * e.tz, out = (p: P3) => (p[0] - e.a[0]) * e.nx + (p[2] - e.a[1]) * e.nz;
  const mix = (u: P3, v: P3, t: number): P3 => [u[0] + (v[0] - u[0]) * t, u[1] + (v[1] - u[1]) * t, u[2] + (v[2] - u[2]) * t];
  const eaves = d.roof.eaves.flatMap((v) => {
    const [A, Bq, C, D] = v.q;
    if (v.rake || Math.abs(out(A)) > 0.3 || Math.abs(out(Bq)) > 0.3 || out(C) < 0.05) return [v];
    const s0 = along(A), s1 = along(Bq), o0 = along(D), o1 = along(C);
    if (Math.abs(s1 - s0) < 0.1 || Math.max(s0, s1) <= a || Math.min(s0, s1) >= b) return [v];
    const piece = (p: number | null, q: number | null) => ({ ...v, q: [p === null ? A : mix(A, Bq, (p - s0) / (s1 - s0)), q === null ? Bq : mix(A, Bq, (q - s0) / (s1 - s0)), q === null ? C : mix(D, C, (q - o0) / (o1 - o0)), p === null ? D : mix(D, C, (p - o0) / (o1 - o0))] });
    const [n0, n1] = s1 > s0 ? [a, b] : [b, a], dir = Math.sign(s1 - s0);
    return [...((n0 - s0) * dir > 0.05 ? [piece(null, n0)] : []), ...((s1 - n1) * dir > 0.05 ? [piece(n1, null)] : [])];
  });
  d.roof = { ...d.roof, eaves };
}

export const plane = (w: KitWall, p: [number, number], q: [number, number]): Edge => edgeAB(pt2(w.raw.e, p[0], p[1]), pt2(w.raw.e, q[0], q[1]));
export function penOn(w: KitWall, e: Edge, draw: (g: Brush) => void, solid?: (g: Brush) => void) {
  const f = (fn: (g: Brush) => void) => (g: Brush) => { g.on(g.m, e); fn(g); };
  return part(w, [0, 0, 0, 0, 0, 0], OVER, f(draw), solid && f(solid));
}
export const doorOn = (w: KitWall, e: Edge, s: number, y: number, o: DoorOpts, W = 0.92, H = 2.08) => craftDoor(w.kit, { e, s0: s - W / 2, s1: s + W / 2, y0: y, y1: y + H }, { keep: true, solid: false, casing: 'plain', casingW: 0.1, ...o });
export const glazeOn = (w: KitWall, e: Edge, s: number, y: number, W: number, H: number, o: WindowOpts) => craftWindow(on(w.kit, e), centred(s, y, W, H), o);

export function dome(g: Brush, s: number, y: number, o: number, r = 0.15, glow: Surf = MAT.lamp) {
  if (g.lod > 1) return;
  if (g.close) {
    g.use(paint(0xd8d4cc)).lathe(s, o, [[r, y - 0.03], [r + 0.01, y]], 12);
    g.use(glow).lathe(s, o, [[0, y - 0.1], [r * 0.7, y - 0.08], [r, y - 0.03]], 12);
  } else {
    g.use(glow).lathe(s, o, [[0, y - 0.09], [r, y - 0.05], [r, y]], 6, 1, true);
  }
}

export function ceiling(g: Brush, surf: Surf, a: number, b: number, y: number, o0: number, o1: number, along = false) {
  g.use(surf).q([a, y, o0], [b, y, o0], [b, y, o1], [a, y, o1], [0, -1, 0], 0.9);
  if (!g.hi) return;
  const step = g.close ? 0.12 : 0.3, wd = g.close ? 0.014 : 0.03, v = y - 0.006;
  g.use(surf, 0.78);
  if (along) for (let t = o0 + step; t < o1 - 0.04; t += step) g.q([a, v, t], [b, v, t], [b, v, t + wd], [a, v, t + wd], [0, -1, 0], 0.9);
  else for (let t = a + step; t < b - 0.04; t += step) g.q([t, v, o0], [t + wd, v, o0], [t + wd, v, o1], [t, v, o1], [0, -1, 0], 0.9);
}

export function deck(g: Brush, surf: Surf, a: number, b: number, y: number, o0: number, o1: number, sides = L | R, rim = 0.2) {
  g.use(surf, 0.86).block(a, b, y - rim, y, o0, o1, 0, 1, sides, 0.9);
  if (!g.close) { g.use(surf).q([a, y, o0], [b, y, o0], [b, y, o1], [a, y, o1], [0, 1, 0]); return; }
  const n = Math.max(1, Math.round((o1 - o0) / 0.14)), p = (o1 - o0) / n;
  g.use(surf, 0.5).q([a, y - 0.01, o0], [b, y - 0.01, o0], [b, y - 0.01, o1], [a, y - 0.01, o1], [0, 1, 0]);
  for (let i = 0; i < n; i++) {
    const u = o0 + i * p + 0.005, v = o0 + (i + 1) * p - 0.005;
    g.use(surf, 0.9 + 0.18 * hash(i, a)).q([a, y, u], [b, y, u], [b, y, v], [a, y, v], [0, 1, 0]);
  }
}

export function timberRail(g: Brush, surf: Surf, a: P3, b: P3, h = 0.95, cap: Surf = surf, newels = false) {
  if (g.lod > 1) return;
  const up = (p: P3, v: number): P3 => [p[0], p[1] + v, p[2]];
  const len = Math.hypot(b[0] - a[0], b[2] - a[2]);
  if (len < 0.1) return;
  const ns = -(b[2] - a[2]) / len, no = (b[0] - a[0]) / len;
  if (!g.hi) {
    for (const sd of [1, -1]) {
      g.use(cap).q(up(a, h - 0.04), up(b, h - 0.04), up(b, h + 0.04), up(a, h + 0.04), [ns * sd, 0, no * sd]);
      g.use(surf, 0.9).q(up(a, 0.07), up(b, 0.07), up(b, 0.13), up(a, 0.13), [ns * sd, 0, no * sd]);
    }
    const n = Math.max(1, Math.round(len / 0.6));
    for (let i = 1; i < n; i++) { const t = i / n, y = a[1] + (b[1] - a[1]) * t; g.strip(a[0] + (b[0] - a[0]) * t, y + 0.1, y + h, a[2] + (b[2] - a[2]) * t, 0.08, ns, no); }
    return;
  }
  g.use(cap).bar(up(a, h), up(b, h), 0.13, 0.045);
  g.use(surf, 0.92).bar(up(a, 0.1), up(b, 0.1), 0.09, 0.04);
  if (g.close) g.bar(up(a, h - 0.06), up(b, h - 0.06), 0.045, 0.08);
  if (newels) for (const p of [a, b]) g.use(cap).cube(p[0] - 0.055, p[0] + 0.055, p[1] - 0.1, p[1] + h + 0.08, p[2] - 0.055, p[2] + 0.055, 0, L | R | T);
  const n = Math.max(1, Math.round(len / (g.close ? 0.14 : 0.22)));
  for (let i = 1; i < n; i++) {
    const t = i / n, s = a[0] + (b[0] - a[0]) * t, y = a[1] + (b[1] - a[1]) * t, q = a[2] + (b[2] - a[2]) * t;
    g.use(surf, 0.9 + 0.16 * hash(s, q));
    if (g.close) g.bar([s, y + 0.1, q], [s, y + h - 0.08, q], 0.04);
    else g.strip(s, y + 0.1, y + h, q, 0.05, ns, no);
  }
}

export function timberPost(g: Brush, surf: Surf, s: number, o: number, y0: number, y1: number, t = 0.16) {
  const h = t / 2;
  g.use(surf, 0.94 + 0.1 * hash(s, o)).cube(s - h, s + h, y0, y1, o - h, o + h, 0.01, L | R);
  if (g.close) g.cube(s - h - 0.015, s + h + 0.015, y1 - 0.16, y1, o - h - 0.015, o + h + 0.015, 0, L | R | B);
}

export function boardFence(k: SiteKit, w: KitWall, pts: [number, number][], h: number, surf: Surf) {
  const ys = pts.map(([s, o]) => groundOn(k, w, s, o));
  pen(w, (g) => {
    if (g.lod > 1) return;
    for (let i = 0; i + 1 < pts.length; i++) {
      const [s0, o0] = pts[i], [s1, o1] = pts[i + 1], len = Math.hypot(s1 - s0, o1 - o0), ts = (s1 - s0) / len, to = (o1 - o0) / len;
      const at = (t: number, v: number, d = 0): P3 => [s0 + ts * t - to * d, ys[i] + ((ys[i + 1] - ys[i]) * t) / len + v, o0 + to * t + ts * d];
      const bays = g.hi ? Math.max(1, Math.round(len / 2.4)) : 1, bw = len / bays;
      for (let j = 0; j < bays; j++) {
        const u = j * bw, v = u + bw, base = Math.min(at(u, 0)[1], at(v, 0)[1]);
        const P = (t: number, y: number, d = 0): P3 => { const p = at(t, 0, d); return [p[0], base + y, p[2]]; };
        for (const sd of [-1, 1]) {
          g.use(surf, g.hi ? 0.62 : 0.95).q(P(u, -0.3, sd * 0.01), P(v, -0.3, sd * 0.01), P(v, h - 0.02, sd * 0.01), P(u, h - 0.02, sd * 0.01), [-to * sd, 0, ts * sd], 0.85, 1);
          if (!g.hi) continue;
          const n = Math.round(bw / (g.close ? 0.15 : 0.4)), p = bw / n;
          for (let c = 0; c < n; c++) {
            const x = u + c * p + 0.006, z = x + p - 0.012, top = h + 0.02 * hash(c, j + i * 9);
            g.use(surf, 0.86 + 0.24 * hash(j * 31 + c, i)).q(P(x, -0.3, sd * 0.025), P(z, -0.3, sd * 0.025), P(z, top, sd * 0.025), P(x, top, sd * 0.025), [-to * sd, 0, ts * sd], 0.8, 1);
          }
        }
        if (g.hi) {
          g.use(surf, 0.95).bar(P(u, h + 0.03), P(v, h + 0.03), 0.1, 0.04);
          const c = P(u, 0);
          g.use(surf, 0.85).cube(c[0] - 0.06, c[0] + 0.06, base - 0.3, base + h + 0.08, c[2] - 0.06, c[2] + 0.06, 0, L | R | T);
          if (j === bays - 1) { const e = P(v, 0); g.cube(e[0] - 0.06, e[0] + 0.06, base - 0.3, base + h + 0.08, e[2] - 0.06, e[2] + 0.06, 0, L | R | T); }
        }
      }
    }
  }, (g) => {
    for (let i = 0; i + 1 < pts.length; i++) {
      const [s0, o0] = pts[i], [s1, o1] = pts[i + 1], y = ys[i];
      g.solid(Math.min(s0, s1) - 0.05, Math.max(s0, s1) + 0.05, y - 0.3, y + h, Math.min(o0, o1) - 0.05, Math.max(o0, o1) + 0.05);
    }
  });
}

export function bicycle(g: Brush, s: number, y: number, o: number, c: number, flip = 1) {
  if (!g.hi) return;
  const r = 0.33, P = (x: number, v: number, d = 0): P3 => [s + flip * x, y + v, o + 0.14 - v * 0.16 + d];
  const n = g.close ? 16 : 8, tyre = paint(0x222224), rim = paint(0xa8acae, SURF.metal);
  for (const x of [-0.52, 0.52]) {
    const ring = (rr: number, i: number) => P(x + rr * Math.cos((i / n) * 6.2832), r + rr * Math.sin((i / n) * 6.2832));
    for (let i = 0; i < n; i++) {
      for (const sd of [1, -1]) {
        g.use(tyre).q(ring(r, i), ring(r, i + 1), ring(r - 0.045, i + 1), ring(r - 0.045, i), [0, 0, sd]);
        if (g.close) g.use(rim).q(ring(r - 0.045, i), ring(r - 0.045, i + 1), ring(r - 0.065, i + 1), ring(r - 0.065, i), [0, 0, sd]);
      }
    }
    if (g.close) {
      g.use(rim);
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI, dx = Math.cos(a) * (r - 0.06), dy = Math.sin(a) * (r - 0.06), ex = -Math.sin(a) * 0.006, ey = Math.cos(a) * 0.006;
        for (const sd of [1, -1]) g.q(P(x - dx - ex, r - dy - ey), P(x + dx - ex, r + dy - ey), P(x + dx + ex, r + dy + ey), P(x - dx + ex, r - dy + ey), [0, 0, sd]);
      }
      g.bar(P(x, r, -0.05), P(x, r, 0.05), 0.05);
    }
  }
  const A = P(-0.52, r), K = P(-0.05, 0.3), C = P(-0.2, 0.8), D = P(0.36, 0.82), D2 = P(0.4, 0.7), E = P(0.52, r);
  g.use(paint(c, SURF.metal));
  for (const [p, q] of [[A, K], [K, C], [A, C], [C, D], [K, D2], [D, D2], [D2, E]]) g.bar(p, q, 0.035);
  g.use(rim).bar(C, P(-0.24, 0.95), 0.025); g.bar(D, P(0.34, 0.97), 0.03); g.bar(P(0.34, 0.97), P(0.42, 0.98), 0.03);
  g.use(tyre).bar(P(-0.36, 0.96), P(-0.12, 0.96), 0.12, 0.05, 1, true);
  g.bar(P(0.42, 0.98, -0.26), P(0.42, 0.98, 0.26), 0.03);
  if (g.close) {
    g.use(rim).bar(P(-0.13, 0.3, 0.06), P(0.03, 0.3, 0.06), 0.02, 0.16);
    g.use(tyre).bar(P(0.05, 0.17, 0.08), P(-0.15, 0.43, 0.08), 0.02);
    g.bar(P(0.05, 0.17, 0.08), P(0.05, 0.17, 0.18), 0.08, 0.025);
  }
}

export function cooler(g: Brush, s: number, y: number, W = 0.6, H = 0.4, d = 0.1, c = 0xcfcbc2, o = 0) {
  if (g.lod > 1) return;
  const body = paint(c);
  g.use(body).box(s - W / 2, s + W / 2, y - H / 2, y + H / 2, o, o + d, 0.01);
  g.use(paint(c, SURF.louver), 0.72).front(s - W / 2 + 0.04, s + W / 2 - 0.04, y - H / 2 + 0.04, y + H / 2 - 0.04, o + d + 0.006);
  if (g.close) {
    g.use(body, 0.9).box(s - W / 2 - 0.02, s + W / 2 + 0.02, y - H / 2 - 0.02, y + H / 2 + 0.02, o, o + 0.02, 0);
    for (let i = 1; i < 4; i++) g.front(s - W / 2 + 0.04, s + W / 2 - 0.04, y - H / 2 + (i * H) / 4 - 0.01, y - H / 2 + (i * H) / 4 + 0.01, o + d + 0.012);
  }
}

export function trimRound(g: Brush, surf: Surf, r: { s0: number; s1: number; y0: number; y1: number }, cw = 0.1, o = 0, cap = true) {
  if (g.lod > 1) return;
  const { s0, s1, y0, y1 } = r, z = o + 0.03;
  g.use(surf);
  if (!g.hi) { g.frame(s0 - cw, s1 + cw, y0 - cw * 0.6, y1 + cw, cw, z, o, 1, ALL, cw * 0.6, false); return; }
  g.box(s0 - cw, s0, y0, y1, o, z, 0, L | R); g.box(s1, s1 + cw, y0, y1, o, z, 0, L | R);
  g.box(s0 - cw, s1 + cw, y1, y1 + cw * (cap ? 1.4 : 1.2), o, z + 0.008, 0, L | R | B | T);
  g.box(s0 - cw - 0.03, s1 + cw + 0.03, y0 - 0.06, y0, o - 0.05, z + 0.03, 0);
}

export function openGable(g: Brush, a: number, b: number, y: number, d: number, rise: number, roof: Surf, face: Surf, trim: Surf, over = 0.3, o0 = 0, t = 0.18) {
  const c = (a + b) / 2, k = rise / (c - a), f = d + over, yo = y - over * k;
  g.use(face).poly([[a, y - 0.02], [b, y - 0.02], [c, y + rise + 0.08]], d);
  for (const dir of [-1, 1]) {
    const x = dir < 0 ? a - over : b + over, lo = yo - 0.04, hi = y + rise - 0.04;
    g.use(roof).q([x, yo + t, o0], [x, yo + t, f], [c, y + rise + t, f], [c, y + rise + t, o0], [dir * k, 1, 0]);
    g.use(trim);
    g.q([x, lo, f], [c, hi, f], [c, y + rise + t, f], [x, yo + t, f], [0, 0, 1]);
    g.q([x, lo, o0], [x, lo, f], [x, yo + t, f], [x, yo + t, o0], [dir, 0, 0]);
    if (g.lod < 2) {
      g.q([x, lo, d - 0.05], [x, lo, f], [c, hi, f], [c, hi, d - 0.05], [-dir * k, -1, 0], 0.8);
      g.q([x, lo, o0], [x, lo, d], [dir < 0 ? a + 0.05 : b - 0.05, y - 0.04, d], [dir < 0 ? a + 0.05 : b - 0.05, y - 0.04, o0], [-dir * k, -1, 0], 0.8);
    }
  }
}

export function grille(g: Brush, s: number, y: number, W = 1.1, H = 0.4, c = 0xc8c4ba) {
  if (g.lod > 1) return;
  const a = s - W / 2, lo = y - H / 2, body = paint(c);
  g.use(body).box(a, a + W, lo, lo + H, 0, 0.03, 0);
  g.use(paint(0x4a4a48)).front(a + 0.04, a + W - 0.04, lo + 0.04, lo + H - 0.04, 0.036);
  if (!g.hi) return;
  g.use(body);
  const nx = g.close ? 8 : 4, ny = g.close ? 4 : 2;
  for (let i = 1; i < nx; i++) { const x = a + 0.04 + ((W - 0.08) * i) / nx; g.front(x - 0.012, x + 0.012, lo + 0.04, lo + H - 0.04, 0.042); }
  for (let j = 1; j < ny; j++) { const v = lo + 0.04 + ((H - 0.08) * j) / ny; g.front(a + 0.04, a + W - 0.04, v - 0.012, v + 0.012, 0.044); }
}

export function slatCooler(g: Brush, s: number, y: number, W = 0.68, H = 0.42, d = 0.22) {
  if (g.lod > 1) return;
  const body = paint(0xdcd8ce), a = s - W / 2, lo = y - H / 2;
  g.use(body).box(a, a + W, lo, lo + H, 0, d, 0.015);
  g.use(paint(0x6e6c68)).front(a + 0.05, a + W - 0.05, lo + 0.05, lo + H - 0.05, d + 0.006);
  g.use(body);
  const n = g.close ? 9 : g.hi ? 5 : 3;
  for (let i = 1; i < n; i++) { const x = a + 0.05 + ((W - 0.1) * i) / n; g.front(x - 0.014, x + 0.014, lo + 0.05, lo + H - 0.05, d + 0.012); }
}

export function bentSpout(g: Brush, surf: Surf, s: number, top: number, y: number, d: number, rise: number) {
  if (g.lod > 1) return;
  g.use(surf);
  if (!g.hi) { g.post(s, 0.09, y + rise + 0.1, top, 0.14, 0.04, 1, true); g.post(s, 0.09, 0.1, y, 0.14, 0.04, 1, true); return; }
  const p: P3[] = [[s, top, 0.1], [s, y + rise + 0.3, 0.1], [s, y + 0.26, d + 0.02], [s, y + 0.2, d + 0.1], [s, y - 0.08, d + 0.1], [s, y - 0.4, 0.1], [s, 0.3, 0.1], [s, 0.15, 0.4]];
  for (let i = 1; i < p.length; i++) g.bar(p[i - 1], p[i], 0.08, 0.09, 1, true);
}

export function inset(g: Brush, surf: Surf, a: number, b: number, y0: number, y1: number, t = 0.12, d = 0.035, o = 0) {
  if (g.lod > 1) return;
  g.use(surf);
  if (!g.hi) { g.frame(a, b, y0, y1, t, o + d, o, 1, ALL, t, false); return; }
  g.box(a, b, y0, y0 + t, o, o + d, 0, L | R | T); g.box(a, b, y1 - t, y1, o, o + d, 0, L | R | B);
  g.box(a, a + t, y0 + t, y1 - t, o, o + d, 0, L | R); g.box(b - t, b, y0 + t, y1 - t, o, o + d, 0, L | R);
}

export function streak(g: Brush, surf: Surf, s: number, y: number, W = 0.3, len = 0.9, o = 0.008) {
  if (!g.hi) return;
  g.use(surf, 0.8).q([s - W * 0.2, y - len, o], [s + W * 0.2, y - len, o], [s + W / 2, y, o], [s - W / 2, y, o], [0, 0, 1], 1, 0.75);
  g.use(surf, 0.68).q([s - W * 0.08, y - len * 0.6, o + 0.004], [s + W * 0.08, y - len * 0.6, o + 0.004], [s + W * 0.25, y, o + 0.004], [s - W * 0.25, y, o + 0.004], [0, 0, 1], 1, 0.7);
}

export function joists(g: Brush, surf: Surf, a: number, b: number, y: number, o0: number, o1: number, pitch = 0.45, h = 0.16) {
  if (!g.hi) return;
  const n = Math.max(2, Math.round((b - a) / pitch));
  g.use(surf);
  for (let i = 0; i < n; i++) {
    const x = a + ((b - a) * (i + 0.5)) / n;
    g.box(x - 0.03, x + 0.03, y - h, y, o0, o1, 0, L | R | B);
  }
}

export function vinylFence(k: SiteKit, w: KitWall, pts: [number, number][], h: number, surf: Surf) {
  const ys = pts.map(([s, o]) => groundOn(k, w, s, o));
  pen(w, (g) => {
    if (g.lod > 1) return;
    for (let i = 0; i + 1 < pts.length; i++) {
      const [s0, o0] = pts[i], [s1, o1] = pts[i + 1], len = Math.hypot(s1 - s0, o1 - o0), ts = (s1 - s0) / len, to = (o1 - o0) / len;
      const bays = g.hi ? Math.max(1, Math.round(len / 1.9)) : 1, bw = len / bays;
      for (let j = 0; j < bays; j++) {
        const u = j * bw, v = u + bw, y = ys[i] + ((ys[i + 1] - ys[i]) * (u + v)) / 2 / len;
        const P = (t: number, up: number, d = 0): P3 => [s0 + ts * t - to * d, y + up, o0 + to * t + ts * d];
        for (const sd of [-1, 1]) {
          g.use(surf, 0.96 + 0.04 * hash(i, j)).q(P(u, -0.1, sd * 0.012), P(v, -0.1, sd * 0.012), P(v, h - 0.05, sd * 0.012), P(u, h - 0.05, sd * 0.012), [-to * sd, 0, ts * sd], 0.62, 1);
          if (!g.close) continue;
          g.use(surf, 0.86);
          for (let t = u + 0.2; t < v - 0.1; t += 0.2) g.q(P(t, 0.1, sd * 0.018), P(t + 0.012, 0.1, sd * 0.018), P(t + 0.012, h - 0.1, sd * 0.018), P(t, h - 0.1, sd * 0.018), [-to * sd, 0, ts * sd], 0.8, 1);
        }
        g.use(surf).bar(P(u, h - 0.08), P(v, h - 0.08), 0.06, 0.1);
        if (g.hi) { g.use(surf, 0.7).bar(P(u, 0.12), P(v, 0.12), 0.06, 0.12); g.use(surf); }
        for (const t of j === bays - 1 ? [u, v] : [u]) {
          const c = P(t, 0);
          g.cube(c[0] - 0.06, c[0] + 0.06, y - 0.3, y + h + 0.08, c[2] - 0.06, c[2] + 0.06, 0, L | R | T);
          if (g.hi) g.cube(c[0] - 0.075, c[0] + 0.075, y + h + 0.08, y + h + 0.12, c[2] - 0.075, c[2] + 0.075, 0, L | R | T | B);
        }
      }
    }
  }, (g) => {
    for (let i = 0; i + 1 < pts.length; i++) {
      const [s0, o0] = pts[i], [s1, o1] = pts[i + 1], y = ys[i];
      g.solid(Math.min(s0, s1) - 0.05, Math.max(s0, s1) + 0.05, y - 0.3, y + h, Math.min(o0, o1) - 0.05, Math.max(o0, o1) + 0.05);
    }
  });
}

export function meterSet(g: Brush, s: number, y: number, n: number, top: number) {
  if (g.lod > 1) return;
  const grey = paint(0x94989a), w = n * 0.4, a = s - w / 2, r = a + w + 0.12;
  g.use(grey).box(a, a + w + 0.16, y - 0.55, y - 0.37, 0, 0.13, 0);
  g.box(r - 0.03, r + 0.03, y - 0.37, top, 0.02, 0.08, 0, L | R);
  g.box(s - 0.03, s + 0.03, -0.5, y - 0.55, 0.02, 0.08, 0, L | R);
  for (let i = 0; i < n; i++) {
    const x = a + 0.2 + i * 0.4;
    g.use(grey).box(x - 0.13, x + 0.13, y - 0.24, y + 0.24, 0, 0.12, 0.01);
    if (!g.hi) continue;
    g.box(x - 0.03, x + 0.03, y - 0.37, y - 0.24, 0.03, 0.09, 0, L | R);
    g.use(grey, 0.75).disc(x, y, 0.12, 0.14, 0.105, 10);
    g.use(paint(0xc8cccc)).disc(x, y, 0.14, 0.23, 0.08, 10);
    g.use(paint(0x3a3c3c)).front(x - 0.04, x + 0.04, y - 0.01, y + 0.03, 0.235);
  }
}

export function straightSpout(g: Brush, surf: Surf, s: number, top: number, foot: number) {
  if (g.lod > 1) return;
  g.use(surf).post(s, 0.09, foot + 0.3, top, 0.13, 0.04, 1, !g.hi);
  if (!g.hi) return;
  g.bar([s, foot + 0.32, 0.085], [s, foot + 0.14, 0.36], 0.09, 0.09, 1, true);
  g.use(surf, 0.8);
  for (let y = foot + 1.2; y < top - 0.5; y += 2.0) g.box(s - 0.07, s + 0.07, y, y + 0.04, 0, 0.145, 0, L | R | T | B);
  g.use(MAT.concrete).cube(s - 0.16, s + 0.16, foot - 0.3, foot + 0.06, 0.15, 0.8, 0, L | R | T);
}
