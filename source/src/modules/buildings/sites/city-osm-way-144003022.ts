import { SURF, at, type Edge, type MassSite, type MeshBuf, type Site, type Surf } from './_api.ts';


const STONE: Surf = { s: SURF.dressed, c: 0xcfc5b6 };
const WHITE: Surf = { s: SURF.plain, c: 0xe9e7e2 };
const VENT: Surf = { s: SURF.plain, c: 0x3a2622 };
const PALE: Surf = { s: SURF.brick, c: 0x9a6a58 };

function box(k: MassSite, e: Edge, a: number, b: number, lo: number, hi: number, d: number) {
  k.m.wall(e, a, b, lo, hi, a, lo, d);
}

function block(m: MeshBuf, e: Edge, a: number, b: number, lo: number, hi: number, o0: number, o1: number, skip = 0) {
  m.wall(e, a, b, lo, hi, a, lo, o1);
  if (!(skip & 1)) m.faceTo([at(e, a, hi, o0), at(e, b, hi, o0), at(e, b, hi, o1), at(e, a, hi, o1)], 0, 1, 0);
  if (!(skip & 2)) m.faceTo([at(e, a, lo, o0), at(e, b, lo, o0), at(e, b, lo, o1), at(e, a, lo, o1)], 0, -1, 0);
  if (!(skip & 4)) for (const [s, d] of [[a, -1], [b, 1]]) m.faceTo([at(e, s, lo, o0), at(e, s, lo, o1), at(e, s, hi, o1), at(e, s, hi, o0)], e.tx * d, 0, e.tz * d);
}

function frames(k: MassSite) {
  const { m, lod } = k, y = k.model.base;
  for (const w of k.detail.walls) {
    const ps = w.fit?.panels ?? [], e = w.e;
    const low = ps.find((p) => p.depth < -0.5 && p.win), up = ps.find((p) => p.win && p.n > 1 && p.rows > 1);
    if (!low || !up || !up.win) continue;
    const a = up.s0 - 0.9, b = up.s1 + 0.9, street = low.y0 < y + 13.6;
    const fh = up.win.floorH, gap = up.win.sill, sill = up.win.sill, headroom = fh - up.win.sill - up.win.h;
    const D = 0.9, y0 = up.base - headroom, y1 = up.base + up.rows * fh + gap;
    m.paint(STONE);
    if (lod === 2) {
      box(k, e, a, b, y0, up.base + sill, D); box(k, e, a, b, y1 - gap - headroom, y1, D);
      box(k, e, a, up.s0, y0, y1, D); box(k, e, up.s1, b, y0, y1, D);
      for (let i = 1; i < up.rows; i++) box(k, e, up.s0, up.s1, up.base + i * fh - headroom, up.base + i * fh + sill, D);
      if (street) for (let i = 0; i < 4; i++) box(k, e, a, b, y + 4.6 + i * 2.9 - 0.3, y + 4.6 + i * 2.9 + 0.5, 0.4);
      continue;
    }
    const T = lod ? 1 : 0;
    block(m, e, a, b, y0, up.base + sill, low.depth, D, T);
    block(m, e, a, b, y1 - gap - headroom, y1, 0, D, T);
    block(m, e, a, up.s0, up.base + sill, y1 - gap - headroom, 0, D, 3);
    block(m, e, up.s1, b, up.base + sill, y1 - gap - headroom, 0, D, 3);
    for (let i = 1; i < up.rows; i++) block(m, e, up.s0, up.s1, up.base + i * fh - headroom, up.base + i * fh + sill, 0, D - 0.12, 4 | T);
    const n = up.n, every = n >= 6 ? 2 : n, spots: number[] = [up.s0 + 0.35];
    for (let i = every; i < n; i += every) spots.push(up.a + i * up.bw);
    spots.push(up.s1 - 0.35);
    for (const s of spots) { const [x, , z] = at(e, s, 0, 0.35); m.cyl(x, low.y0, z, 0.36, 0.36, y0 - low.y0, lod ? 5 : k.close ? 12 : 8, false); }
    if (street) {
      const L = 0.4, f0 = y + 4.6;
      block(m, e, a, b, f0 - 0.2, f0 + 0.55, 0, L);
      block(m, e, a, b, low.y0 - 0.3, low.y0 + 0.25, low.depth, L, T);
      block(m, e, a, a + 0.9, f0 + 0.55, low.y0 - 0.3, 0, L, 3);
      block(m, e, b - 0.9, b, f0 + 0.55, low.y0 - 0.3, 0, L, 3);
      for (let i = 1; i < 3; i++) block(m, e, a + 0.9, b - 0.9, f0 + i * 2.9 - 0.25, f0 + i * 2.9 + 0.55, 0, L - 0.08, 4 | T);
    } else block(m, e, a, b, low.y0 - 0.1, low.y0 + 0.3, low.depth, 0.4, T);
    if (lod) continue;
    m.paint(VENT);
    for (let i = 0; i < up.rows; i++) for (let j = 1; j < n; j++) {
      const s = up.a + j * up.bw, v = up.base + i * fh + sill + 0.25;
      for (const d of [-0.45, 0.45]) m.wall(e, s + d - 0.2, s + d + 0.2, v, v + 0.4, 0, 0, 0.03);
    }
  }
}

function endWall(k: MassSite) {
  const { m, lod } = k, y = k.model.base;
  const w = k.detail.walls.find((q) => !q.ring && q.e.nx < -0.9 && q.e.len > 18);
  if (!w) return;
  const e = w.e, c = e.len / 2, top = k.top;
  m.paint(w.style.wall);
  if (lod === 2) {
    box(k, e, c - 5.5, e.len, top - 0.1, top + 1.0, 0);
    m.faceTo([at(e, e.len, top - 0.1, -0.4), at(e, e.len, top - 0.1, -5), at(e, e.len, top + 1.3, -5), at(e, e.len, top + 1.3, -0.4)], e.tx, 0, e.tz);
    return;
  }
  m.ebox(e, c - 5.5, e.len, top - 0.1, top + 1.0, -0.4, 0, 1);
  m.ebox(e, e.len - 0.4, e.len, top - 0.1, top + 1.3, -5, -0.4, 1);
  m.paint(PALE); m.wall(e, 0, e.len - 2.5, y + 14, y + 19.3, 0, y + 14, 0.03);
}

function corner(k: MassSite) {
  const { m, lod } = k, y = k.model.base;
  for (const w of k.detail.walls) {
    const e = w.e, east = e.nx > 0.9, north = e.nz < -0.9;
    if (lod < 2) { m.paint({ s: SURF.plain, c: 0x8d959c }); m.wall(e, 0, e.len, y + 33.6, k.top, 0, y + 33.6, 0.06); }
    if (!east && !north) continue;
    m.paint(WHITE);
    const a = north ? -0.7 : 0, b = east ? e.len + 0.7 : e.len;
    if (lod === 2) { m.wall(e, a, b, y + 4.0, y + 4.8, 0, 0, 0.7); continue; }
    block(m, e, north ? 0 : a, b, y + 4.0, y + 4.8, 0, 0.7);
    if (east) { const [x, , z] = at(e, e.len + 0.1, 0, 0.1); m.cyl(x, y - 0.5, z, 0.4, 0.4, 4.5, lod ? 5 : 12, false); }
  }
}

export default {
  id: 'osm:way/144003022',
  keepCorrections: true,
  draw(k) {
    if (k.mass.part === 0) { frames(k); endWall(k); }
    else if (k.mass.part === 2) corner(k);
  },
} satisfies Site;
