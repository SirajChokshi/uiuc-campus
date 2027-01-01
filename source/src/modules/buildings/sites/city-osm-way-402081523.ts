import { SURF, at, edgeAB, shade, type Edge, type MassSite, type P3, type Site, type Surf } from './_api.ts';
import * as Kit from './_city-0-kit.ts';

const TIMBER = { s: SURF.wood, c: 0x6e4636 };
const DARK = { s: SURF.wood, c: 0x5a3a2e };
const E = edgeAB([1385.8, 537.2], [1380.4, 537.2]);
const L = 5.4, C = L / 2, FOOT = 2.9, HEAD = 5.2, T = 0.17, D = 0.05, W = 1.25, SILL = 3.8;

function jetty(k: MassSite) {
  const m = k.m, y = k.model.base, lite = k.lod > 0;
  const bar = (s0: number, s1: number, y0: number, y1: number, d = D) => {
    if (lite) m.faceTo([at(E, s0, y + y0, d), at(E, s1, y + y0, d), at(E, s1, y + y1, d), at(E, s0, y + y1, d)], E.nx, 0, E.nz);
    else m.relief(E, s0, s1, y + y0, y + y1, d);
  };
  m.paint(TIMBER);
  bar(0, L, FOOT, FOOT + 0.2, D + 0.02);
  bar(0, L, HEAD - T, HEAD, D + 0.01);
  for (const s of [0, L - T, C - W - T, C + W]) bar(s, s + T, FOOT + 0.2, HEAD - T);
  bar(C - W, C + W, SILL - 0.15, SILL);
  if (k.lod < 2) for (const s of [C - W / 3, C + W / 3]) bar(s - 0.07, s + 0.07, FOOT + 0.2, SILL - 0.15, D - 0.01);

  const n = k.lod === 0 ? 6 : 1, hw = 0.09;
  for (const dir of [-1, 1]) {
    const a = C + dir * (W + T), b = dir < 0 ? T : L - T;
    const y0 = FOOT + 0.2, y1 = HEAD - T;
    const pt = (t: number, off: number, o: number): P3 => {
      const s = a + (b - a) * Math.pow(t, 1.5) + dir * off;
      return at(E, Math.min(L - 0.05, Math.max(0.05, s)), y + y0 + (y1 - y0) * t, o);
    };
    for (let i = 0; i < n; i++) {
      const t0 = i / n, t1 = (i + 1) / n, o = D - 0.015;
      m.faceTo([pt(t0, -hw, o), pt(t0, hw, o), pt(t1, hw, o), pt(t1, -hw, o)], E.nx, 0, E.nz);
      if (k.lod === 0) for (const f of [-1, 1]) m.faceTo([pt(t0, f * hw, 0), pt(t0, f * hw, o), pt(t1, f * hw, o), pt(t1, f * hw, 0)], E.tx * dir * f, 0, E.tz * dir * f);
    }
  }
  if (k.lod > 0) return;

  m.paint(DARK);
  for (const s of [0.2, 0.6, 1.0]) for (const c of [s, L - s]) m.ebox(E, c - 0.07, c + 0.07, y + FOOT - 0.16, y + FOOT, -0.4, -0.03, 2);

  const v0 = HEAD + 1.3, v1 = HEAD + 2.05;
  m.paint(TIMBER).relief(E, C - 0.22, C + 0.22, y + v0, y + v1, 0.03);
  m.paint({ s: SURF.louver, c: 0x3a2a24 }).relief(E, C - 0.15, C + 0.15, y + v0 + 0.07, y + v1 - 0.07, 0.045);
}


const STONE: Surf = { s: SURF.stone, c: 0xb8ab94 };

function chimney(k: MassSite) {
  const m = k.m, y = k.model.base, cx = 1387.0, cz = 539.6;
  const ring = (h: number, w: number, d: number): P3[] => [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]): P3 => [cx + (i * w) / 2, y + h, cz + (j * d) / 2]);
  const run = (surf: Surf, h0: number, w0: number, h1: number, w1: number) => {
    const a = ring(h0, w0, w0 * 0.9), b = ring(h1, w1, w1 * 0.9);
    m.paint(surf);
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4;
      m.faceTo([a[i], a[j], b[j], b[i]], (a[i][0] + a[j][0]) / 2 - cx, 0, (a[i][2] + a[j][2]) / 2 - cz);
    }
  };
  const wall = k.detail.style.wall, brick: Surf = { s: SURF.brick, c: 0x94604c };
  if (k.lod) {
    run(STONE, -0.6, 1.15, 3.6, 0.9);
    run(wall, 3.6, 0.9, 6.3, 0.78);
    run(brick, 6.3, 0.78, 8.3, 0.66);
    m.paint({ s: SURF.plain, c: 0x3a3530 }).faceTo(ring(8.3, 0.66, 0.6), 0, 1, 0);
    if (k.lod === 1) m.box(cx, y + 8.3, cz, 0.28, 0.25, 0.28);
    return;
  }
  run(STONE, -0.6, 1.15, 2.9, 1.05);
  run(STONE, 2.9, 1.05, 3.6, 0.85);
  run(wall, 3.6, 0.85, 6.3, 0.78);
  run(brick, 6.3, 0.78, 8.2, 0.64);
  m.paint({ s: SURF.concrete, c: 0x6a645c }).box(cx, y + 8.2, cz, 0.7, 0.1, 0.64, 1, 0, 0);
  m.paint({ s: SURF.plain, c: 0x2a2624 }).cyl(cx, y + 8.3, cz, 0.16, 0.14, 0.25, 6);
}

function entry(k: MassSite) {
  const o = k.doors[0];
  if (!o || k.lod === 2) return;
  const m = k.m, e = o.wall.e, y = o.ground + o.rise, c = o.s, r = 0.5, spring = y + 1.7, d = 0.2, n = k.lod ? 4 : 12;
  const P = (t: number, R: number, dd: number): P3 => at(e, c + Math.cos(t) * R, spring + Math.sin(t) * R, dd);
  m.paint(k.detail.style.wall).wall(e, c - 0.7, c + 0.7, y, y + o.h + 0.2, 0, 0, d - 0.01);
  const leaf: P3[] = [at(e, c - r, y, d), at(e, c + r, y, d)];
  for (let i = 0; i <= n; i++) leaf.push(P((i / n) * Math.PI, r, d));
  m.paint({ s: SURF.wood, c: 0x4a2e26 }).faceTo(leaf, e.nx, 0, e.nz);
  const out = d + 0.16;
  for (let i = 0; i < n; i++) {
    const t0 = (i / n) * Math.PI, t1 = ((i + 1) / n) * Math.PI, tm = (t0 + t1) / 2, R = r + (k.lod ? 0.3 : i % 2 ? 0.26 : 0.38);
    m.paint({ s: STONE.s, c: shade(STONE.c, [1, 0.9, 1.07][i % 3]) });
    m.faceTo([P(t0, r, out), P(t1, r, out), P(t1, R, out), P(t0, R, out)], e.nx, 0, e.nz);
    if (!k.lod) m.faceTo([P(t0, r, d), P(t1, r, d), P(t1, r, out), P(t0, r, out)], -e.tx * Math.cos(tm), -Math.sin(tm), -e.tz * Math.cos(tm));
    if (!k.lod) m.faceTo([P(t0, R, 0), P(t1, R, 0), P(t1, R, out), P(t0, R, out)], e.tx * Math.cos(tm), Math.sin(tm), e.tz * Math.cos(tm));
  }
  const rows = k.lod ? 1 : 6, h = 1.7 / rows;
  for (let i = 0; i < rows; i++) for (const s of [-1, 1]) {
    const w = k.lod ? 0.3 : i % 2 ? 0.24 : 0.38, a = c + s * r, b = a + s * w;
    m.paint({ s: STONE.s, c: shade(STONE.c, [0.93, 1.06, 1][i % 3]) });
    if (k.lod) m.wall(e, Math.min(a, b), Math.max(a, b), y, y + h, 0, 0, out);
    else m.relief(e, Math.min(a, b), Math.max(a, b), y + i * h, y + (i + 1) * h, out);
  }
  if (k.lod) return;
  m.paint({ s: SURF.glass, c: 0x3a3c3c }).wall(e, c - 0.12, c + 0.12, y + 1.45, y + 1.8, 0, 0, d + 0.01);
  m.paint({ s: SURF.wood, c: 0x3a241e });
  for (const s of [-0.25, 0, 0.25]) m.wall(e, c + s - 0.01, c + s + 0.01, y, y + 1.4, 0, 0, d + 0.01);
}

function steps(k: MassSite) {
  Kit.stoop(k, k.doors[0], { width: 2.0, landing: 1.0, rails: 'none' });
}

function rolled(k: MassSite) {
  if (k.lod === 2) return;
  const m = k.m, roof = k.detail.style.roof, n = k.lod ? 2 : 4, R = 0.17;
  m.paint({ s: roof.s, c: shade(roof.c, 0.92) });
  for (const { q, inner } of k.detail.roof.eaves) {
    if (inner) continue;
    const [ia, , ob, oa] = q;
    const ox = oa[0] - ia[0], oz = oa[2] - ia[2], l = Math.hypot(ox, oz);
    if (l < 0.05 || Math.hypot(ob[0] - oa[0], ob[2] - oa[2]) < 0.8) continue;
    const ux = ox / l, uz = oz / l;
    const P = (p: P3, i: number): P3 => {
      const t = Math.PI / 2 - (i / n) * Math.PI * 1.15, out = Math.cos(t) * R - 0.06;
      return [p[0] + ux * out, p[1] - R + 0.06 + Math.sin(t) * R, p[2] + uz * out];
    };
    for (let i = 0; i < n; i++) {
      const t = Math.PI / 2 - ((i + 0.5) / n) * Math.PI * 1.15;
      m.faceTo([P(oa, i), P(ob, i), P(ob, i + 1), P(oa, i + 1)], ux * Math.cos(t), Math.sin(t), uz * Math.cos(t));
    }
  }
}

function posts(k: MassSite) {
  if (k.lod === 2) return;
  const y = k.model.base;
  k.m.paint(TIMBER);
  for (const z of [540.4, 544.0]) k.m.box(1377.6, y - 0.3, z, 0.24, 3.2, 0.24, 1, 0, k.lod ? 3 : 1);
  const band = (e: Edge) => k.m.wall(e, 0, e.len, y + 2.6, y + 2.9, 0, 0, 0.03);
  band(edgeAB([1379.8, 540.4], [1377.6, 540.4])); band(edgeAB([1377.6, 540.4], [1377.6, 544.0]));
}

export default {
  id: 'osm:way/402081523',
  keepCorrections: true,
  style(st) {
    st.feat = new Set([...st.feat].filter((f) => f !== 'half_timber' && f !== 'timber'));
  },
  arrange(city, model, reg) { Kit.prepare(city, model, reg); },
  draw(k) {
    const p = k.mass.part;
    if (p === 2) steps(k);
    rolled(k);
    if (p === 0) jetty(k);
    else if (p === 2) { chimney(k); entry(k); }
    else if (p === 5) posts(k);
  if ((p === 1 || p === 5) && k.lod === 0) Kit.surround(k, Kit.windows(k, Kit.outerWalls(k)), { casing: 0.14, head: 'cap', sill: 'wood', color: TIMBER });
  },
  collide(k) {
    if (k.mass.part === 2) steps(k);
    if (k.mass.part === 2) k.m.box(1387.0, k.model.base - 0.5, 539.6, 1.1, 3.5, 1.0);
  },
} satisfies Site;
