
import { SURF, at, pt2, shade, type Edge, type MassSite, type P3, type Site, type Surf, type XZ } from './_api.ts';

const WOOD: Surf = { s: SURF.wood, c: 0xb3aa9c };
const DECK: Surf = { s: SURF.wood, c: 0x8f8476 };
const DOOR: Surf = { s: SURF.plain, c: 0x4a3c34 };
const PAVE: Surf = { s: SURF.concrete, c: 0xb4b0a8 };
const SOFFIT: Surf = { s: SURF.plain, c: 0xd8d4ca };
const SOLAR: Surf = { s: SURF.solar, c: 0x414752 };
const LAMP: Surf = { s: SURF.lamp, c: 0xffe2a8 };
const BLOCK: Surf = { s: SURF.block_split, c: 0x8c8072 };
const UNIT: Surf = { s: SURF.louver, c: 0x8a8a86 };
const LID: Surf = { s: SURF.plain, c: 0x4a4a48 };

const OX = 979.8, OZ = -682.8, UX = 0.984947, UZ = 0.172855;
const X = (u: number, v: number): XZ => [OX + UX * u + UZ * v, OZ + UZ * u - UX * v];
const P = (u: number, v: number, y: number): P3 => { const [x, z] = X(u, v); return [x, y, z]; };
const G = (k: MassSite, u: number, v: number) => k.groundY(...X(u, v));

function box(k: MassSite, u0: number, v0: number, u1: number, v1: number, y0: number, y1: number, open = 0) {
  const [x, z] = X((u0 + u1) / 2, (v0 + v1) / 2);
  k.m.box(x, y0, z, u1 - u0, y1 - y0, v1 - v0, UX, UZ, open);
}

function slope(k: MassSite, u0: number, u1: number, va: number, ya: number, vb: number, yb: number, t: number) {
  const m = k.m;
  m.faceTo([P(u0, va, ya), P(u0, vb, yb), P(u0, vb, yb - t), P(u0, va, ya - t)], -UX, 0, -UZ);
  m.faceTo([P(u1, va, ya), P(u1, vb, yb), P(u1, vb, yb - t), P(u1, va, ya - t)], UX, 0, UZ);
  m.faceTo([P(u0, va, ya), P(u1, va, ya), P(u1, vb, yb), P(u0, vb, yb)], 0, 1, 0);
  m.faceTo([P(u0, va, ya - t), P(u1, va, ya - t), P(u1, vb, yb - t), P(u0, vb, yb - t)], 0, -1, 0);
}

function rail(k: MassSite, u0: number, v0: number, u1: number, v1: number, y: number) {
  const du = u1 - u0, dv = v1 - v0, L = Math.abs(du + dv);
  const bar = (a: number, b: number, h0: number, h1: number, w = 0.03) => {
    const ua = u0 + (du * a) / L, ub = u0 + (du * b) / L, va = v0 + (dv * a) / L, vb = v0 + (dv * b) / L;
    box(k, ua - w, va - w, ub + w, vb + w, y + h0, y + h1);
  };
  k.m.paint(WOOD);
  bar(0, L, 0.94, 1.02, 0.04);
  if (k.lod) { bar(0, L, 0.45, 0.52); return; }
  bar(0, L, 0.1, 0.17);
  const n = Math.round(L / 0.2);
  for (let i = 1; i < n; i++) bar((L * i) / n, (L * i) / n, 0.17, 0.94, 0.025);
}

function flight(k: MassSite, u0: number, u1: number, va: number, ya: number, vb: number, yb: number) {
  const m = k.m.paint(DECK);
  if (k.lod) slope(k, u0, u1, va, ya + 0.15, vb, yb, 0.22);
  else {
    const n = 8;
    for (let i = 0; i < n; i++) {
      const a = va + ((vb - va) * i) / n, b = va + ((vb - va) * (i + 1)) / n, y = ya + ((yb - ya) * (i + 1)) / n;
      box(k, u0, Math.min(a, b), u1, Math.max(a, b), y - 0.06, y);
    }
    m.paint(WOOD);
    for (const u of [u0 - 0.03, u1 - 0.03]) slope(k, u, u + 0.06, va, ya + 0.2, vb, yb + 0.02, 0.3);
  }
  m.paint(WOOD);
  slope(k, u0 - 0.04, u0 + 0.04, va, ya + 1.1, vb, yb + 1.0, 0.08);
  if (k.lod) return;
  for (let i = 1; i < 12; i++) {
    const v = va + ((vb - va) * i) / 12, y = ya + ((yb - ya) * i) / 12;
    box(k, u0 - 0.025, v - 0.025, u0 + 0.025, v + 0.025, y, y + 1.05, 3);
  }
}

const S0 = 9.8, S1 = 12.0, N0 = 14.6, N1 = 16.2, OUT = -2.5, MID = -1.3, STOREY = 2.75;

function stair(k: MassSite) {
  const g = G(k, -1.2, 12), y = (v: number) => g + 2 * STOREY + 2.9 - (v - S0) * 0.14;
  k.m.paint(DECK);
  for (const v of [S0, S1]) box(k, OUT - 0.07, v - 0.07, OUT + 0.07, v + 0.07, g - 0.3, y(v), 1);
  for (const v of [N0, N1]) box(k, OUT - 0.07, v - 0.07, OUT + 0.07, v + 0.07, g - 0.3, g + 1.5 * STOREY + 1.05, 1);
  if (k.col) { box(k, OUT, S1, MID, N0, g - 0.3, g + 1.6, 1); return; }
  for (let i = 0; i < 2; i++) {
    const a = g + i * STOREY, h = a + STOREY / 2, b = a + STOREY;
    flight(k, OUT, MID, S1, a, N0, h);
    flight(k, MID + 0.08, -0.1, N0, h, S1, b);
    k.m.paint(DECK);
    box(k, OUT, N0, 0.05, N1, h - 0.22, h);
    box(k, OUT, S0, 0.05, S1, b - 0.22, b);
    rail(k, OUT, N0, OUT, N1, h);
    rail(k, OUT, N1, 0, N1, h);
    rail(k, OUT, S0, OUT, S1, b);
    rail(k, OUT, S0, 0, S0, b);
    if (i) rail(k, OUT, S1, MID, S1, b);
    k.m.paint(DOOR);
    box(k, -0.08, 10.4, 0.05, 11.4, b, b + 2.05, 1);
  }
  const ya = y(S0 - 0.2), yb = y(S1 + 0.2);
  k.m.paint(SOFFIT);
  slope(k, OUT - 0.25, 0.05, S0 - 0.2, ya + 0.2, S1 + 0.2, yb + 0.2, 0.2);
  for (const [v, yy, d] of [[S0 - 0.2, ya, -1], [S1 + 0.2, yb, 1]]) k.m.faceTo([P(OUT - 0.25, v, yy), P(0.05, v, yy), P(0.05, v, yy + 0.2), P(OUT - 0.25, v, yy + 0.2)], UZ * d, 0, -UX * d);
}

function walk(k: MassSite) {
  const m = k.m.paint(PAVE), L = 0.07;
  const Q = (u: number, v: number, d = L) => P(u, v, G(k, u, v) + d);
  const strip = (u0: number, u1: number, v0: number, v1: number, n: number) => {
    for (let i = 0; i < n; i++) {
      const a = u0 + ((u1 - u0) * i) / n, b = u0 + ((u1 - u0) * (i + 1)) / n;
      m.faceTo([Q(a, v0), Q(b, v0), Q(b, v1), Q(a, v1)], 0, 1, 0);
      for (const v of [v0, v1]) m.faceTo([Q(a, v, -0.3), Q(b, v, -0.3), Q(b, v), Q(a, v)], 0, 0.3, v === v0 ? 1 : -1);
    }
  };
  strip(-3.9, 0, 10.0, 16.6, 2);
  strip(-6.6, -3.9, 14.4, 16.6, k.lod ? 1 : 3);
  m.faceTo([Q(-7.4, 14.4, -0.02), Q(-6.6, 14.4), Q(-6.6, 16.6), Q(-7.4, 16.6, -0.02)], 0, 1, 0);
}

function solar(k: MassSite) {
  const r = k.detail.roof, Q = (u: number, v: number) => P(u, v, r.heightAt(...X(u, v)) + 0.12);
  k.m.paint(SOLAR).faceTo([Q(1.2, 12.6), Q(13, 12.6), Q(13, 16.8), Q(1.2, 16.8)], 0, 1, 0);
}

function bays(k: MassSite) {
  const h = k.detail.hollows?.[0], w = k.detail.walls.find((q) => q.fit?.panels.some((p) => p.depth > 0));
  if (!h || !w) return;
  const e: Edge = w.e, m = k.m, brick = k.detail.style.wall;
  const list = w.fit!.panels.filter((p) => p.depth > 0).sort((a, b) => a.s0 - b.s0);
  list.forEach((p, i) => {
    const s = Math.min(p.s1 - 0.45, 17.6), g = h.ground(...pt2(e, s, -1));
    m.paint(brick).ebox(e, s - 0.45, s + 0.45, Math.min(g, h.floor) - 0.4, h.top + 0.05, -6, p.depth - 0.2, 3);
    if (k.col) return;
    const d = p.depth, fl = (p.y1 - p.y0) / 3;
    m.paint({ s: SURF.plain, c: shade(p.wall.c, 0.86) });
    for (let f = 1; f < 3; f++) {
      const y = p.y0 + f * fl;
      m.ebox(e, p.s0 - 0.04, p.s1 + 0.04, y - 0.07, y + 0.07, 0, d + 0.04, k.lod ? 3 : 0);
    }
    m.paint(p.wall).ebox(e, p.s0, p.s1, h.top, p.y0 + 0.02, 0, d, 2);
    const c0 = p.s0 - 0.6, fl0 = Math.max(h.floor, h.ground(...pt2(e, c0 + 1, -1)));
    m.paint(PAVE).ebox(e, c0 - 0.6, s - 0.45, fl0 - 0.6, fl0 + 0.18, -2.2, -0.3, 1);
    for (const t of k.lod ? [c0 + 0.6] : [c0, c0 + 1.1, c0 + 2.2]) {
      if (t + 0.4 > s - 0.45) continue;
      m.paint(UNIT).ebox(e, t - 0.4, t + 0.4, fl0 + 0.18, fl0 + 1.0, -1.7, -0.9, 1);
      if (!k.lod) m.paint(LID).ebox(e, t - 0.42, t + 0.42, fl0 + 1.0, fl0 + 1.05, -1.72, -0.88, 1);
    }
    if (k.lod) return;
    m.paint({ s: SURF.plain, c: shade(p.wall.c, 0.86) });
    for (let t = p.s0 + 0.4; t < p.s1 - 0.2; t += 0.4) m.wall(e, t - 0.015, t + 0.015, p.y0, p.y1, 0, 0, d + 0.015);
    for (let o = 0.25; o < d - 0.1; o += 0.27) for (const [t, dir] of [[p.s0 - 0.015, -1], [p.s1 + 0.015, 1]])
      m.faceTo([at(e, t, p.y0, o - 0.015), at(e, t, p.y0, o + 0.015), at(e, t, p.y1, o + 0.015), at(e, t, p.y1, o - 0.015)], e.tx * dir, 0, e.tz * dir);
    if (i === 0 || i === 3) {
      const c = (p.s0 + p.s1) / 2;
      m.paint(LAMP).ebox(e, c - 0.1, c + 0.1, p.y0 + fl + 0.3, p.y0 + fl + 0.6, d, d + 0.12);
    }
  });
}

function drive(k: MassSite) {
  const m = k.m, L = 0.1, v0 = -6.5, v1 = 1.0, u0 = -7.2, u1 = 19.5, n = k.lod ? 3 : 9;
  const Q = (u: number, v: number, d = L) => P(u, v, G(k, u, v) + d);
  m.paint(PAVE);
  for (let i = 0; i < n; i++) {
    const a = u0 + ((u1 - u0) * i) / n, b = u0 + ((u1 - u0) * (i + 1)) / n, c = (v0 + v1) / 2;
    m.faceTo([Q(a, v0), Q(b, v0), Q(b, c), Q(a, c)], 0, 1, 0);
    m.faceTo([Q(a, c), Q(b, c), Q(b, v1), Q(a, v1)], 0, 1, 0);
    m.faceTo([Q(a, v0 - 0.5, -0.05), Q(b, v0 - 0.5, -0.05), Q(b, v0), Q(a, v0)], 0, 1, 0);
    if (a < 0) m.faceTo([Q(a, v1), Q(b, v1), Q(b, v1 + 0.5, -0.05), Q(a, v1 + 0.5, -0.05)], 0, 1, 0);
  }
  m.faceTo([Q(u0 - 0.8, v0, -0.02), Q(u0, v0), Q(u0, v1), Q(u0 - 0.8, v1, -0.02)], 0, 1, 0);
  m.faceTo([Q(u1, v0), Q(u1 + 0.5, v0, -0.05), Q(u1 + 0.5, v1, -0.05), Q(u1, v1)], 0, 1, 0);
  m.paint(BLOCK);
  for (const [a, b, v] of [[-6.4, 0.1, 1.5], [-6.4, -1, -7.0]]) {
    const g = Math.min(G(k, a, v), G(k, b, v));
    box(k, a, v - 0.2, b, v + 0.2, g - 0.4, Math.max(G(k, a, v), G(k, b, v)) + 0.5, 1);
  }
}

export default {
  id: 'osm:way/651220165',
  keepCorrections: true,
  draw(k) {
    if (k.lod === 2) return;
    if (k.mass.part === 0) { bays(k); drive(k); }
    if (k.mass.part === 1) { walk(k); stair(k); solar(k); }
  },
  collide(k) {
    if (k.mass.part === 0) bays(k);
    if (k.mass.part === 1) stair(k);
  },
} satisfies Site;
