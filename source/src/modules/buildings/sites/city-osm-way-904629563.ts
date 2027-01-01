
import { SURF, at, pt2, shade, type Edge, type MassSite, type P3, type Site, type Surf } from './_api.ts';

const SLAT: Surf = { s: SURF.plain, c: 0xf0f0ec }, POST: Surf = { s: SURF.plain, c: 0x55585a };
const DECK: Surf = { s: SURF.concrete, c: 0xa9a7a2 }, WHITE: Surf = { s: SURF.plain, c: 0xe8e8e4 };
const DOOR: Surf = { s: SURF.plain, c: 0x3b302b }, PAVE: Surf = { s: SURF.plain, c: 0x6a6966 };
const SOLID: Surf = { s: SURF.plain, c: 0x4a352c };
const FLOOR = 7.7 / 3;

const quad = (k: MassSite, e: Edge, s0: number, s1: number, y0: number, y1: number, o: number, side = 1) =>
  k.m.faceTo([at(e, s0, y0, o), at(e, s1, y0, o), at(e, s1, y1, o), at(e, s0, y1, o)], e.nx * side, 0, e.nz * side);

function slats(k: MassSite, e: Edge, s0: number, s1: number, y0: number, y1: number, o: number) {
  if (k.lod === 2 && y1 - y0 < 2) return;
  if (k.lod > 0) {
    k.m.paint({ s: SURF.plain, c: shade(SLAT.c, 0.78) });
    quad(k, e, s0, s1, y0, y1, o);
    return;
  }
  k.m.paint(SLAT);
  const n = Math.max(2, Math.round((y1 - y0) / 0.17)), p = (y1 - y0) / n;
  for (let i = 0; i < n; i++) {
    const a = y0 + i * p, b = a + p * 0.55;
    quad(k, e, s0, s1, a, b, o);
    if (k.close) {
      k.m.faceTo([at(e, s0, b, o), at(e, s1, b, o), at(e, s1, b, o - 0.04), at(e, s0, b, o - 0.04)], 0, 1, 0);
      quad(k, e, s0, s1, a, b, o - 0.04, -1);
    }
  }
}

function cheek(k: MassSite, e: Edge, s: number, o0: number, o1: number, y0: number, y1: number, side: number) {
  const q = (a: number, b: number) => k.m.faceTo([at(e, s, a, o0), at(e, s, a, o1), at(e, s, b, o1), at(e, s, b, o0)], e.tx * side, 0, e.tz * side);
  if (k.lod === 2) return;
  if (k.lod > 0) { k.m.paint({ s: SURF.plain, c: shade(SLAT.c, 0.78) }); q(y0, y1); return; }
  k.m.paint(SLAT);
  const n = Math.max(2, Math.round((y1 - y0) / 0.17)), p = (y1 - y0) / n;
  for (let i = 0; i < n; i++) q(y0 + i * p, y0 + i * p + p * 0.62);
}

const post = (k: MassSite, e: Edge, s: number, y0: number, y1: number, o: number) => {
  if (k.lod === 2) return;
  k.m.paint(POST);
  if (k.lod === 1) quad(k, e, s - 0.06, s + 0.06, y0, y1, o + 0.03);
  else k.m.ebox(e, s - 0.06, s + 0.06, y0, y1, o - 0.12, o);
};

const slab = (k: MassSite, e: Edge, s0: number, s1: number, y: number, o0: number, o1: number, up: number) =>
  k.m.faceTo([at(e, s0, y, o0), at(e, s1, y, o0), at(e, s1, y, o1), at(e, s0, y, o1)], 0, up, 0);

function recesses(k: MassSite) {
  const base = k.model.base;
  for (const w of k.detail.walls) for (const p of w.fit?.panels ?? []) {
    if (p.depth >= 0 || p.index === 7) continue;
    const e = w.e, d = p.depth, { y1 } = p, i = p.index;
    const s0 = Math.max(0, p.s0), s1 = Math.min(e.len, p.s1);
    if (i === 2 || i === 3) {
      const a = i === 3 ? s0 - 0.1 : s0, b = i === 2 ? s1 + 0.1 : s1 + 0.05;
      if (k.col) { k.m.ebox(e, s0, s1, base - 0.5, y1, -0.1, 0.1); continue; }
      slats(k, e, a, b, base - 0.1, base + FLOOR - 0.1, 0.1);
      slats(k, e, a, b, base + FLOOR + 0.1, y1, 0.1);
      const end = i === 3 ? e.len - 3.0 : b;
      if (k.lod === 2) { k.m.paint(WHITE); quad(k, e, a, end, base + FLOOR - 0.12, base + FLOOR + 0.12, 0.3); continue; }
      k.m.paint(WHITE).ebox(e, i === 3 ? -0.6 : a, i === 2 ? s1 + 0.6 : end, base + FLOOR - 0.1, base + FLOOR + 0.1, 0, i === 3 ? 0.6 : 0.3);
      if (i === 2) k.m.ebox(e, s1 - 1.6, s1, base + FLOOR - 0.1, base + FLOOR + 0.1, 0.3, 0.6);
      if (i === 3) {
        post(k, e, s0, base - 0.3, y1, 0.1);
        post(k, e, (s0 + s1) / 2, base - 0.3, y1, 0.1);
        if (k.lod === 0) for (const s of [1.0, 4.2, end - 0.6]) k.m.paint(WHITE).beam(at(e, s, base + FLOOR + 0.08, 0.55), at(e, s, base + FLOOR + 0.9, 0.02), 0.03);
      }
      continue;
    }
    if (i === 5) {
      if (k.col) { k.m.ebox(e, s0, s1, base - 0.5, y1, -0.1, 0); continue; }
      const win = { ...k.detail.style.win, frame: 0xe8e8e4 };
      for (let f = 0; f < 3; f++) {
        const y = base + f * FLOOR;
        if (k.lod === 2) break;
        k.pane(e, s0 + 0.25, s0 + 0.95, y + 0.55, y + 2.1, d + 0.03, win, 1);
        if (k.lod < 2) k.m.paint(DECK).ebox(e, s0 + 1.15, s1, y - 0.15, y + 0.05, d, -0.02);
        slats(k, e, s0 + 1.15, s1, y + 0.12, y + 1.05, -0.05);
      }
      continue;
    }
    if (i <= 1 && !k.col && k.lod < 2) {
      k.m.paint(p.wall);
      if (i === 0) quad(k, e, e.len, p.s1, base - 0.5, y1, d + 0.02); else quad(k, e, p.s0, 0, base - 0.5, y1, d + 0.02);
      if (i === 1 && k.lod < 2) { k.m.paint(DECK); slab(k, e, p.s0, 0, y1 - 0.02, d, 0, -1); }
    }
    for (const f of [1, 2]) {
      const y = base + f * FLOOR;
      if (k.lod < 2 || k.col) k.m.paint(DECK).ebox(e, p.s0, s1, y - 0.2, y, d, -0.02);
      if (k.col) k.m.ebox(e, s0, s1, y, y + 1.05, -0.12, -0.04);
      else slats(k, e, s0, s1, y + 0.08, y + 1.05, -0.05);
    }
    if (i > 1) continue;
    if (!k.col && k.lod < 2) {
      k.m.paint(PAVE);
      const a = i === 0 ? s0 : p.s0, n = k.lod ? 1 : 4;
      const G = (s: number, o: number): P3 => at(e, s, k.groundY(...pt2(e, s, o)) + 0.06, o);
      for (let j = 0; j < n; j++) {
        const u = a + ((s1 - a) * j) / n, v = a + ((s1 - a) * (j + 1)) / n;
        k.m.faceTo([G(u, d), G(v, d), G(v, 0.15), G(u, 0.15)], 0, 1, 0);
      }
    }
    const posts = i === 0 ? [s0 + 0.08, s1 - 0.08] : [2.6, 5.2, s1 - 0.08];
    for (const s of posts) {
      if (k.col) k.m.ebox(e, s - 0.06, s + 0.06, base, y1, -0.16, -0.04);
      else post(k, e, s, base, y1, -0.04);
    }
  }
}

function southStack(k: MassSite) {
  const w = k.detail.walls.find((q) => q.e.nz > 0.9);
  if (!w) return;
  const e = w.e, base = k.model.base;
  for (const p of w.fit?.panels ?? []) {
    const { s0, s1, depth: d } = p, c = (s0 + s1) / 2;
    if (d >= 0) {
      continue;
    }
    const o = 0.35, g = Math.max(base, k.groundY(...pt2(e, c, 0.4)));
    if (k.col) {
      k.m.ebox(e, s0, s1, base - 0.5, g + 1.15, -0.1, o);
      for (const f of [1, 2]) k.m.ebox(e, s0, s1, base + f * FLOOR - 0.2, base + f * FLOOR + 1.05, d, o);
      continue;
    }
    k.m.paint(SOLID);
    if (k.lod === 2) { quad(k, e, s0, s1, base, g + 1.15, o); continue; }
    k.m.ebox(e, s0, s1, base - 0.6, g + 1.15, -0.1, o, 1);
    if (k.lod < 2) { k.m.paint(DECK); slab(k, e, s0, s1, g + 0.05, d, -0.1, 1); }
    for (const f of [1, 2]) {
      const y = base + f * FLOOR;
      k.m.paint(DECK).ebox(e, s0, s1, y - 0.2, y, d, o);
      slats(k, e, s0, s1, y + 0.08, y + 1.05, o);
      cheek(k, e, s0, 0, o, y + 0.08, y + 1.05, -1);
      cheek(k, e, s1, 0, o, y + 0.08, y + 1.05, 1);
    }
    if (k.lod < 2) {
      k.m.paint(SOLID).ebox(e, c - 0.06, c + 0.06, g, p.y1, d, o - 0.05, 3);
      for (const s of [s0 + 0.08, s1 - 0.08]) post(k, e, s, g + 1.15, p.y1, o);
    }
  }
}

function sideDoor(k: MassSite) {
  const w = k.detail.walls.find((q) => q.e.nx < -0.9 && q.e.a[0] < 970);
  if (!w || k.col || k.lod === 2) return;
  const e = w.e, s = e.len - 1.7, g = k.groundY(...pt2(e, s, 0.4));
  k.m.paint(WHITE).relief(e, s - 0.57, s + 0.57, g - 0.2, g + 2.2, 0.03, true);
  k.m.paint(DOOR).relief(e, s - 0.47, s + 0.47, g - 0.2, g + 2.1, 0.06, true);
}

function court(k: MassSite) {
  if (k.col || k.lod === 2) return;
  k.m.paint(PAVE);
  const n = k.lod ? 1 : 4, X0 = 958, X1 = 974.1, Z0 = -503, Z1 = -492;
  const P = (i: number, j: number): P3 => { const x = X0 + ((X1 - X0) * i) / n, z = Z0 + ((Z1 - Z0) * j) / n; return [x, k.groundY(x, z) + 0.06, z]; };
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) k.m.faceTo([P(i, j), P(i + 1, j), P(i + 1, j + 1), P(i, j + 1)], 0, 1, 0);
}

function build(k: MassSite) {
  if (k.index !== 0) return;
  court(k);
  recesses(k);
  southStack(k);
  sideDoor(k);
}

export default {
  id: 'osm:way/904629563',
  arrange(_city, model) {
    const all = (model.detail?.[0]?.walls ?? []).flatMap((w) => w.fit?.panels ?? []);
    const A = all.find((p) => p.index === 0), B = all.find((p) => p.index === 1);
    if (A && B && A.depth < 0 && B.depth < 0) { A.s1 -= B.depth; B.s0 += A.depth; }
  },
  draw: build,
  collide: build,
} satisfies Site;
