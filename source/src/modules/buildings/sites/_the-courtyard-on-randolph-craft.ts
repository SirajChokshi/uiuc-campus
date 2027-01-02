import * as CW from '../realism/mf-craft-windows.ts';
import { FIN, poly } from '../realism/roofwork-kit.ts';
import { SURF as S, mixc, type MeshBuf, type P3, type Surf } from './_api.ts';
import { B, L, LAMP, R, T, brush, paint, type Brush, type Face, type Opening, type Work } from './_the-courtyard-on-randolph-kit.ts';

export const hash = (a: number, b: number) => { const v = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return v - Math.floor(v); };

export function refit(F: Face, list: Opening[], o: (w: Opening) => CW.WindowOpts) {
  const fits = list.map((w): [Opening, CW.WindowOpts] => [w, { frame: w.win.frame, lit: w.win.lit, ...o(w) }]);
  F.on((k, b) => {
    if (k.lod === 0) { for (const [w, opts] of fits) CW.refit(CW.on(k, F.w), { s0: w.s0, s1: w.s1, y0: w.h0, y1: w.h1 }, opts); return; }
    const g = brush(k, b, F);
    for (const [w, opts] of fits) {
      const lights = typeof opts.lights === 'object' ? opts.lights : [], l = lights.find((q) => typeof q === 'object' && q.blinds);
      const drop = typeof l === 'object' ? Math.min(1, l.blinds ?? 0) : 0;
      if (drop < 0.05) continue;
      const top = w.h1 - 0.055, y = top - (w.h1 - w.h0 - 0.11) * drop;
      g.use(paint(mixc(typeof opts.blindSurf === 'number' ? opts.blindSurf : 0xb8b2a2, 0x4a5258, 0.3)), 0.8).front(w.s0 + 0.055, w.s1 - 0.055, y, top, 0.02);
    }
  });
}

export function fence(g: Brush, a: [number, number], z: [number, number], h0: number, h1: number, look: Surf, seed: number) {
  const len = Math.hypot(z[0] - a[0], z[1] - a[1]), ts = (z[0] - a[0]) / len, to = (z[1] - a[1]) / len, ns = -to, no = ts;
  const P = (t: number, y: number, d: number): P3 => [a[0] + ts * t + ns * d, y, a[1] + to * t + no * d];
  const side = (t0: number, t1: number, y0: number, y1: number, d: number, k0 = 1, k1 = 1) => g.q(P(t0, y0, d), P(t1, y0, d), P(t1, y1, d), P(t0, y1, d), [ns * Math.sign(d), 0, no * Math.sign(d)], k0, k1);
  const slab = (t0: number, t1: number, y0: number, y1: number, d: number) => {
    side(t0, t1, y0, y1, d, 0.9); side(t0, t1, y0, y1, -d, 0.9);
    g.q(P(t0, y1, -d), P(t1, y1, -d), P(t1, y1, d), P(t0, y1, d), [0, 1, 0]);
  };
  if (!g.hi) {
    g.use(look, 0.95);
    side(0, len, h0, h1, 0.015, 0.8); side(0, len, h0, h1, -0.015, 0.8);
    g.use(look, 1.03).q(P(0, h1, -0.07), P(len, h1, -0.07), P(len, h1, 0.07), P(0, h1, 0.07), [0, 1, 0]);
    return;
  }
  if (!g.close) {
    g.use(look, 0.95);
    side(0, len, h0, h1, 0.015, 0.8); side(0, len, h0, h1, -0.015, 0.8);
    const n = Math.max(1, Math.round(len / 0.7));
    for (let i = 0; i < n; i += 2) { g.use(look, 0.88 + 0.05 * hash(seed, i)); for (const d of [0.022, -0.022]) side((i * len) / n, ((i + 1) * len) / n, h0, h1, d, 0.8); }
  } else {
    g.use(look, 0.6); side(0, len, h0, h1, 0.002); side(0, len, h0, h1, -0.002);
    const n = Math.max(1, Math.round(len / 0.14)), w = len / n;
    for (let i = 0; i < n; i++) {
      const t0 = i * w + 0.006, t1 = (i + 1) * w - 0.006, r = hash(seed + i * 1.3, len);
      g.use(look, 0.9 + 0.12 * r);
      for (const d of [0.016, -0.016]) side(t0, t1, h0, h1, d, 0.72, 1);
      g.q(P(t0, h0, -0.016), P(t0, h0, 0.016), P(t0, h1, 0.016), P(t0, h1, -0.016), [-ts, 0, -to], 0.6, 0.8);
      g.q(P(t1, h0, -0.016), P(t1, h0, 0.016), P(t1, h1, 0.016), P(t1, h1, -0.016), [ts, 0, to], 0.6, 0.8);
    }
  }
  g.use(look, 1.03); slab(-0.03, len + 0.03, h1, h1 + 0.045, 0.07);
  g.q(P(-0.03, h1, -0.07), P(len + 0.03, h1, -0.07), P(len + 0.03, h1, 0.07), P(-0.03, h1, 0.07), [0, -1, 0], 0.7);
  g.use(look, 0.97).bar(P(len, h0 - 0.2, 0), P(len, h1, 0), 0.1, 0.1);
}

export function deck(g: Brush, a: number, z: number, y: number, D: number, frame: Surf, floor: Surf, rich: boolean) {
  g.use(frame, 0.95);
  if (!g.hi) {
    g.block(a, z, y - 0.24, y, 0, D, 0, 1, L | R | B);
    g.use(floor).q([a, y, 0], [z, y, 0], [z, y, D], [a, y, D], [0, 1, 0]);
    return;
  }
  g.box(a, z, y - 0.26, y - 0.03, D - 0.07, D, 0.006, L | R | B);
  for (const s of [a, z - 0.06]) g.box(s, s + 0.06, y - 0.24, y - 0.03, 0, D - 0.07, 0, L | R | B);
  g.use(frame, 0.78);
  g.q([a + 0.06, y - 0.03, 0], [z - 0.06, y - 0.03, 0], [z - 0.06, y - 0.03, D - 0.07], [a + 0.06, y - 0.03, D - 0.07], [0, -1, 0], 0.5, 0.6);
  g.q([a + 0.06, y - 0.26, D - 0.07], [z - 0.06, y - 0.26, D - 0.07], [z - 0.06, y - 0.03, D - 0.07], [a + 0.06, y - 0.03, D - 0.07], [0, 0, -1], 0.6);
  if (rich || g.close) {
    g.box(a + 0.06, z - 0.06, y - 0.24, y - 0.03, 0, 0.05, 0, B);
    for (let s = a + 0.41; s < z - 0.2; s += 0.41) {
      g.q([s - 0.022, y - 0.22, 0.05], [s + 0.022, y - 0.22, 0.05], [s + 0.022, y - 0.22, D - 0.07], [s - 0.022, y - 0.22, D - 0.07], [0, -1, 0], 0.8);
      for (const u of [-1, 1]) g.q([s + u * 0.022, y - 0.22, 0.05], [s + u * 0.022, y - 0.22, D - 0.07], [s + u * 0.022, y - 0.03, D - 0.07], [s + u * 0.022, y - 0.03, 0.05], [u, 0, 0], 0.9, 0.6);
    }
  }
  if (g.close && rich) {
    const n = Math.round(D / 0.15), w = D / n;
    for (let i = 0; i < n; i++) g.use(floor, 0.94 + 0.1 * hash(i, y + a)).box(a, z, y - 0.03, y, i * w + 0.005, (i + 1) * w - 0.005, 0, T);
    g.use(floor).front(a, z, y - 0.03, y, D);
  } else g.use(floor).box(a, z, y - 0.03, y, 0, D, 0, L | R | T);
}

export function guard(g: Brush, a: [number, number], z: [number, number], h: number, look: Surf, rich: boolean, tall = 1.0) {
  const len = Math.hypot(z[0] - a[0], z[1] - a[1]);
  const P = (t: number, y: number): P3 => [a[0] + (z[0] - a[0]) * t, h + y, a[1] + (z[1] - a[1]) * t];
  const ns = -(z[1] - a[1]) / len, no = (z[0] - a[0]) / len;
  g.use(look);
  if (g.close) {
    g.bar(P(0, tall - 0.03), P(1, tall - 0.03), 0.13, 0.05); g.bar(P(0, 0.11), P(1, 0.11), 0.07, 0.06);
    const n = Math.max(1, Math.round(len / 0.17));
    for (let j = 0; j < n; j++) {
      const p = P((j + 0.5) / n, 0);
      if (rich) g.bar([p[0], h + 0.13, p[2]], [p[0], h + tall - 0.05, p[2]], Math.abs(no) > 0.5 ? 0.025 : 0.09, Math.abs(no) > 0.5 ? 0.09 : 0.025, 0.95);
      else g.strip(p[0], h + 0.13, h + tall - 0.05, p[2], 0.1, ns, no);
    }
    return;
  }
  const n = Math.max(1, Math.round(len / (g.hi ? (rich ? 0.17 : 0.25) : 0.75))), w = (0.58 / n) * 0.5;
  const sheet = (t0: number, t1: number, y0: number, y1: number) => {
    g.q(P(t0, y0), P(t1, y0), P(t1, y1), P(t0, y1), [ns, 0, no]);
    if (g.hi || Math.abs(ns) > 0.5) g.q(P(t0, y0), P(t1, y0), P(t1, y1), P(t0, y1), [-ns, 0, -no]);
  };
  if (g.hi) { g.bar(P(0, tall - 0.03), P(1, tall - 0.03), 0.13, 0.05); g.bar(P(0, 0.11), P(1, 0.11), 0.07, 0.06); }
  else { sheet(0, 1, tall - 0.08, tall); sheet(0, 1, 0.08, 0.14); }
  for (let j = 0; j < n; j++) { const t = (j + 0.5) / n; sheet(t - w, t + w, 0.13, tall - 0.05); }
}

export function afar(g: Brush, a: number, z: number, up: number[], D: number, look: Surf, floor: Surf, patio: number) {
  const cheek = (s: number, k: number, y0: number, y1: number) => g.q([s, y0, 0], [s, y0, D], [s, y1, D], [s, y1, 0], [k, 0, 0]);

  for (const f of up) {
    g.use(look, 0.94).front(a, z, f - 0.24, f + 0.6, D);
    cheek(a, -1, f - 0.24, f + 0.55);
    cheek(z, 1, f - 0.24, f + 0.55);
    g.use(floor).q([a, f, 0], [z, f, 0], [z, f, D], [a, f, D], [0, 1, 0]);
  }
  g.use(look, 0.94).front(a, z, patio - 0.1, patio + 0.6, D);
}

const CLOTH = [0x8a3b32, 0x3d5a78, 0xc9b48a, 0x5d6e4a, 0xd8d4c8, 0x6b4a6e].map((c) => paint(c));

export function clutter(g: Brush, a: number, z: number, y: number, D: number, seed: number, flat = false, patio = false) {
  const r = (i: number) => hash(seed * 1.37, i * 2.9), flip = r(0) < 0.5, X = (u: number) => (flip ? z - u : a + u);
  const box = (u: number, w: number, h0: number, h1: number, o0: number, o1: number) => {
    if (g.close) g.cube(X(u) - w / 2, X(u) + w / 2, y + h0, y + h1, o0, o1, 0, L | R | T);
    else g.box(X(u) - w / 2, X(u) + w / 2, y + h0, y + h1, o0, o1, 0, L | R | T);
  };
  const drawn = Math.floor(r(1) * 6), kind = patio && drawn === 3 ? 0 : drawn, c = CLOTH[Math.floor(r(2) * CLOTH.length)];
  if (flat || !g.hi) {
    const W = z - a, sheet = (u: number, w: number, h: number, o: number) => g.front(X(u) - w / 2, X(u) + w / 2, y + 0.14, y + h, o);
    if (kind === 0) { g.use(c); sheet(0.6, 0.5, 0.85, 0.5); sheet(1.4, 0.5, 0.85, 0.5); }
    else if (kind === 1) { g.use(paint(0x3c4a5c)); sheet(0.6, 0.7, 0.72, 0.55); g.use(c); sheet(1.35, 0.6, 0.38, 0.55); }
    else if (kind === 2) { g.use(paint(0x4d6a35, S.foliage)); sheet(0.4, 0.4, 0.74, 0.5); g.use(paint(0xd6d4cc)); sheet(1.3, 0.5, 0.85, 0.5); }
    else if (kind === 3) return;
    else if (kind === 4) { g.use(paint(0x2e3032)); sheet(0.7, 0.9, 1.12, 0.7); g.use(c); sheet(W - 0.7, 0.5, 0.85, 0.5); }
    else { g.use(c); sheet(0.45, 0.36, 0.45, 0.7); sheet(1.75, 0.36, 0.45, 0.7); }
    return;
  }
  const chair = (u: number, o: number, look: Surf) => {
    g.use(look); box(u, 0.5, 0.38, 0.44, o, o + 0.48); box(u, 0.5, 0.44, 0.85, o, o + 0.06);
    g.use(paint(0x2c2c2c));
    if (!g.close) { g.strip(X(u), y, y + 0.38, o + 0.24, 0.3, 0, 1); return; }
    for (const d of [-0.22, 0.22]) for (const e of [o + 0.03, o + 0.45]) g.bar([X(u) + d, y, e], [X(u) + d, y + 0.38, e], 0.03);
  };
  const pot = (u: number, o: number) => {
    g.use(paint(0x9a5c40)).cyl(X(u), o, y, y + 0.32, 0.13, 6, 0.18, false);
    g.use(paint(0x4d6a35, S.foliage)).ball(X(u), y + 0.5, o, 0.24, 6, 1, 3);
  };
  const W = z - a;
  switch (kind) {
    case 0: chair(0.6, 0.35, c); chair(1.4, 0.4, c); break;
    case 1:
      g.use(paint(0x3c4a5c)); box(0.6, 0.7, 0, 0.4, 0.15, 0.6); g.use(paint(0x6a6c6e)); box(0.62, 0.6, 0.4, 0.72, 0.18, 0.56); g.use(c); box(1.35, 0.6, 0, 0.38, 0.15, 0.58); break;
    case 2: pot(0.4, 0.4); pot(W - 0.45, D - 0.5); chair(1.3, 0.3, paint(0xd6d4cc)); break;
    case 3: {
      const o = 0.22, u = 0.45;
      g.use(paint(0x1e1e1e));
      for (const d of [0, 1.05]) { const ring: P3[] = []; const m = g.close ? 10 : 6; for (let i = 0; i <= m; i++) { const t = (i / m) * Math.PI * 2; ring.push([X(u + d) + Math.cos(t) * 0.32, y + 0.33 + Math.sin(t) * 0.32, o]); } g.tube(ring, 0.02, 3, false); }
      g.use(c);
      const p = (d: number, h: number): P3 => [X(u + d), y + h, o];
      g.bar(p(0, 0.33), p(0.42, 0.33), 0.03); g.bar(p(0.42, 0.33), p(0.32, 0.8), 0.03); g.bar(p(0.32, 0.8), p(0.88, 0.8), 0.03); g.bar(p(0.42, 0.33), p(0.88, 0.8), 0.03); if (g.close) g.bar(p(0, 0.33), p(0.32, 0.8), 0.03); g.bar(p(1.05, 0.33), p(0.85, 0.95), 0.03);
      g.use(paint(0x1e1e1e)); box(u + 0.3, 0.24, 0.86, 0.91, o - 0.06, o + 0.06); g.bar([X(u + 0.85), y + 0.95, o - 0.2], [X(u + 0.85), y + 0.95, o + 0.2], 0.03);
      break;
    }
    case 4:
      g.use(paint(0x2e3032)); box(0.7, 0.9, 0, 0.85, 0.2, 0.75); box(0.7, 0.75, 0.85, 1.12, 0.25, 0.68); chair(W - 0.7, 0.35, c); break;
    default:
      g.use(paint(0x333333)).cyl(X(1.1), 0.7, y, y + 0.7, 0.03, 4, 0.03, false);
      g.use(paint(0x8c8478)).cyl(X(1.1), 0.7, y + 0.7, y + 0.74, 0.35, 8);
      g.use(c); box(0.45, 0.36, 0, 0.45, 0.52, 0.88); box(1.75, 0.36, 0, 0.45, 0.52, 0.88);
  }
}

export function lantern(g: Brush, s: number, h: number, flat = false) {
  if (flat || !g.hi) { g.use(LAMP).front(s - 0.08, s + 0.08, h - 0.13, h + 0.13, 0.18); return; }
  g.use(paint(0x2a2a2a)).box(s - 0.07, s + 0.07, h - 0.16, h + 0.16, 0, 0.04, 0);
  g.use(LAMP).box(s - 0.08, s + 0.08, h - 0.13, h + 0.13, 0.04, 0.18, 0, L | R | B);
  g.use(paint(0x2a2a2a)).box(s - 0.1, s + 0.1, h + 0.13, h + 0.17, 0.03, 0.2, 0);
}

export function rakes(W: Work) {
  W.m.detail!.forEach((d, i) => {
    const list = d.roof.eaves.filter((e) => e.rake).map((e) => e.q), trim = d.style.trim;
    if (!list.length) return;
    W.on((k, b) => {
      if (k.lod > 1 || !k.fine) return;
      for (const [A, Bq, C, D] of list) {
        const ox = D[0] - A[0], oz = D[2] - A[2], over = Math.hypot(ox, oz), nx = ox / over, nz = oz / over;
        const at = (p: P3, drop: number): P3 => [p[0] + nx * 0.035, p[1] - drop, p[2] + nz * 0.035];
        dropQuad(b, [at(A, 0.42), at(Bq, 0.42), at(Bq, 0.2), at(A, 0.2)]);
        const [I, O] = A[1] < Bq[1] ? [A, D] : [Bq, C], [J] = A[1] < Bq[1] ? [Bq] : [A];
        const len = Math.hypot(I[0] - J[0], I[2] - J[2]), tx = (I[0] - J[0]) / len, tz = (I[2] - J[2]) / len;
        const run = Math.min(0.45, len), back = (p: P3, y: number): P3 => [p[0] - tx * run, y, p[2] - tz * run];
        const y = O[1] - 0.2, slope = y + ((J[1] - I[1]) / len) * run;
        b.paint(trim, FIN.enamel);
        const o0: P3 = [O[0], y, O[2]], o1 = back(O, y), o2 = back(O, slope + 0.02), i0: P3 = [I[0], y, I[2]], i1 = back(I, y);
        poly(b, [o0, o1, o2], [nx, 0, nz], 0.95);
        poly(b, [i0, o0, o1, i1], [0, -1, 0], 0.75);
        poly(b, [i1, o1, o2, back(I, slope + 0.02)], [-tx, 0, -tz], 0.85);
      }
    }, i);
  });
}

function dropQuad(b: MeshBuf, q: P3[]) {
  const f = b.f, idx = b.idx;
  const on = (v: number) => { const i = v * 10; return f[i + 9] === FIN.enamel && q.some((p) => Math.abs(f[i] - p[0]) < 0.01 && Math.abs(f[i + 1] - p[1]) < 0.01 && Math.abs(f[i + 2] - p[2]) < 0.01); };
  for (let t = b.ni - 3; t >= 0; t -= 3) if (on(idx[t]) && on(idx[t + 1]) && on(idx[t + 2])) idx[t + 1] = idx[t + 2] = idx[t];
}

export function condenser(g: Brush, s: number, h: number, o: number, seed: number) {
  const r = hash(seed, 1.1), w = 0.34 + r * 0.1, t = 0.65 + hash(seed, 2.2) * 0.3, y = h + 0.12;
  const body = paint([0x9a9c98, 0xb0aa9c, 0x7d8183, 0xa4a7a6][Math.floor(hash(seed, 3.3) * 4)]);
  if (!g.hi) { g.use(body, 0.8).cube(s - w, s + w, y - 0.3, y + t, o - w, o + w, 0, L | R | T); return; }
  g.use(paint(0x4c4e50, S.metal)).cube(s - w, s + w, y - 0.4, y, o - w, o + w, 0, L | R);
  g.use(paint(0x5f6262, S.louver)).cube(s - w, s + w, y, y + t, o - w, o + w, 0, L | R);
  g.use(body).cube(s - w - 0.015, s + w + 0.015, y + t, y + t + 0.05, o - w - 0.015, o + w + 0.015, 0);
  g.use(paint(0x2a2c2d)).lathe(s, o, [[w * 0.75, y + t + 0.06], [0, y + t + 0.06]], 8);
  if (g.close) { g.use(body); for (const u of [-1, 1]) for (const v of [-1, 1]) g.bar([s + u * w, y, o + v * w], [s + u * w, y + t, o + v * w], 0.06); }
}

export function joinWalls(W: Work) {
  for (const F of W.faces) F.on((k, b) => {
    if (k.lod < 2) return;
    const { e } = F, f = b.f, c = b.c, idx = b.idx, wall = F.wall, E = 0.005;
    const sOf = (v: number) => (f[v * 10] - e.a[0]) * e.tx + (f[v * 10 + 2] - e.a[1]) * e.tz;
    const flat = (v: number) => Math.abs((f[v * 10] - e.a[0]) * e.nx + (f[v * 10 + 2] - e.a[1]) * e.nz) < E && f[v * 10 + 3] * e.nx + f[v * 10 + 5] * e.nz > 0.9;
    const brick = (v: number) => f[v * 10 + 9] === 0 && c[v * 4 + 3] === wall.s && ((c[v * 4] << 16) | (c[v * 4 + 1] << 8) | c[v * 4 + 2]) === wall.c;
    const quads: { i: number; v: number; s0: number; s1: number; y0: number; y1: number; brick: boolean }[] = [];
    for (let i = 0; i + 5 < b.ni; i += 3) {
      const v = idx[i];
      if (idx[i + 1] !== v + 1 || idx[i + 2] !== v + 2 || idx[i + 3] !== v || idx[i + 4] !== v + 2 || idx[i + 5] !== v + 3) continue;
      if (!flat(v) || !flat(v + 1) || !flat(v + 2) || !flat(v + 3)) continue;
      const s0 = sOf(v), s1 = sOf(v + 1), y0 = f[v * 10 + 1], y1 = f[v * 10 + 21];
      if (Math.abs(f[v * 10 + 11] - y0) > E || Math.abs(f[v * 10 + 31] - y1) > E || Math.abs(sOf(v + 2) - s1) > E || Math.abs(sOf(v + 3) - s0) > E) continue;
      if (s0 < -E || s1 > e.len + E || s1 <= s0 || y1 <= y0 || y1 > F.q.y1 + E) continue;
      quads.push({ i, v, s0, s1, y0, y1, brick: brick(v) && brick(v + 2) });
      i += 3;
    }
    const base = quads.filter((q) => q.brick);
    if (base.length < 3) return;
    const first = base.reduce((p, q) => (q.s1 - q.s0 > p.s1 - p.s0 ? q : p)), { s0, s1 } = first;
    const along = quads.filter((q) => q.s0 > s0 - E && q.s1 < s1 + E), y1 = Math.max(...along.map((q) => q.y1));
    const whole = (y: number) => Math.abs(along.reduce((t, q) => t + (q.s1 - q.s0) * Math.max(0, q.y1 - Math.max(q.y0, y)), 0) - (s1 - s0) * (y1 - y)) < 0.05;
    const y0 = [...new Set(along.map((q) => q.y0))].sort((p, q) => p - q).find(whole);
    if (y0 === undefined) return;
    const inside = along.filter((q) => q.y1 > y0 + E);
    const sheet = inside.find((q) => q.brick && q.y0 > y0 - E);
    if (!sheet) return;
    const u = f[sheet.v * 10 + 6] - sheet.s0, w = f[sheet.v * 10 + 7] - sheet.y0;
    const gone = new Set<number>();
    for (const q of inside) {
      if (!q.brick || q === sheet) continue;
      if (q.y0 > y0 - E) { gone.add(q.i); continue; }
      for (const v of [q.v + 2, q.v + 3]) { f[v * 10 + 1] = y0; f[v * 10 + 7] = y0 + w; }
    }
    [[s0, y0], [s1, y0], [s1, y1], [s0, y1]].forEach(([t, y], j) => {
      const q = (sheet.v + j) * 10;
      f[q] = e.a[0] + e.tx * t - e.nx * 0.08; f[q + 1] = y; f[q + 2] = e.a[1] + e.tz * t - e.nz * 0.08;
      f[q + 6] = t + u; f[q + 7] = y + w;
    });
    let n = 0;
    for (let i = 0; i < b.ni; i++) {
      if (gone.has(i)) { i += 5; continue; }
      idx[n++] = idx[i];
    }
    b.ni = n;
  });
}
