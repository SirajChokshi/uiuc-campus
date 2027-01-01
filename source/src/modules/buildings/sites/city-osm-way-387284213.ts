import { at, edgeAB, pt2, shade, SURF, type Edge, type MassSite, type P3, type Site, type Surf } from './_api.ts';
import * as D from './_city-0-kit.ts';

const TILE = { s: SURF.tile, c: 0x9a4e38 };
const STONE = { s: SURF.dressed, c: 0xcfc4ab };
const IRON = { s: SURF.metal, c: 0x262422 };
const WOOD = { s: SURF.plain, c: 0x4a3428 };
const DARK = { s: SURF.plain, c: 0x241c18 };
const LATH = { s: SURF.plain, c: 0x6a4030 };
const PAVE = { s: SURF.brick, c: 0x8e5a44 };
const CONC = { s: SURF.concrete, c: 0xa89c8c };
const E = edgeAB([912.2, 396.2], [938.7, 396.2]);
const C = 14.1, HALF = 3.9, DEEP = 3.0, T0 = 4.6, T1 = 23.6, TD = 5.2;

const quad = (k: MassSite, e: Edge, s0: number, s1: number, y0: number, y1: number, d: number, sg = 1) =>
  k.m.faceTo([at(e, s0, y0, d), at(e, s1, y0, d), at(e, s1, y1, d), at(e, s0, y1, d)], e.nx * sg, 0, e.nz * sg);
const cheek = (k: MassSite, e: Edge, s: number, y0: number, y1: number, d0: number, d1: number, sg: number) =>
  k.m.faceTo([at(e, s, y0, d0), at(e, s, y0, d1), at(e, s, y1, d1), at(e, s, y1, d0)], e.tx * sg, 0, e.tz * sg);
const flat = (k: MassSite, e: Edge, s0: number, s1: number, y: number, d0: number, d1: number, sg = 1) =>
  k.m.faceTo([at(e, s0, y, d0), at(e, s1, y, d0), at(e, s1, y, d1), at(e, s0, y, d1)], 0, sg, 0);
function solid(k: MassSite, e: Edge, s0: number, s1: number, y0: number, y1: number, d0: number, d1: number, open = 1) {
  const [x, z] = pt2(e, (s0 + s1) / 2, (d0 + d1) / 2);
  k.m.box(x, y0, z, s1 - s0, y1 - y0, d1 - d0, e.tx, e.tz, open);
}

function arcade(k: MassSite, e: Edge, s0: number, s1: number, y0: number, y1: number, d0: number, d1: number, holes: [number, number][], spring: number, ends = true) {
  const m = k.m, N = k.lod ? 6 : 12;
  const pier = (a: number, b: number, l: boolean, r: boolean) => {
    quad(k, e, a, b, y0, y1, d1); quad(k, e, a, b, y0, y1, d0, -1);
    if (l) cheek(k, e, a, y0, y1, d0, d1, -1);
    if (r) cheek(k, e, b, y0, y1, d0, d1, 1);
  };
  let s = s0;
  holes.forEach(([c, r], j) => {
    pier(s, c - r, j > 0 || ends, true);
    s = c + r;
    const A = (i: number, d: number): P3 => { const t = (i / N) * Math.PI; return at(e, c + Math.cos(t) * r, spring + Math.sin(t) * r, d); };
    for (let i = 0; i < N; i++) {
      const t = ((i + 0.5) / N) * Math.PI;
      for (const [d, sg] of [[d1, 1], [d0, -1]]) {
        const p = A(i, d), q = A(i + 1, d);
        m.faceTo([p, q, [q[0], y1, q[2]], [p[0], y1, p[2]]], e.nx * sg, 0, e.nz * sg);
      }
      m.faceTo([A(i, d1), A(i + 1, d1), A(i + 1, d0), A(i, d0)], -e.tx * Math.cos(t), -Math.sin(t), -e.tz * Math.cos(t));
    }
  });
  pier(s, s1, true, ends);
}

function ring(k: MassSite, e: Edge, c: number, r: number, spring: number, d: number, w = 0.22) {
  const m = k.m, N = 12, o = d + 0.03;
  const A = (i: number, g: number, dd: number): P3 => { const t = (i / N) * Math.PI; return at(e, c + Math.cos(t) * (r + g), spring + Math.sin(t) * (r + g), dd); };
  for (let i = 0; i < N; i++) {
    const t = ((i + 0.5) / N) * Math.PI, x = e.tx * Math.cos(t), y = Math.sin(t), z = e.tz * Math.cos(t);
    m.faceTo([A(i, 0, o), A(i + 1, 0, o), A(i + 1, w, o), A(i, w, o)], e.nx, 0, e.nz);
    m.faceTo([A(i, w, d), A(i + 1, w, d), A(i + 1, w, o), A(i, w, o)], x, y, z);
    m.faceTo([A(i, 0, d), A(i + 1, 0, d), A(i + 1, 0, o), A(i, 0, o)], -x, -y, -z);
  }
}

function hip(k: MassSite, x0: number, z0: number, x1: number, z1: number, y: number, rise: number, back = false, roof: Surf = TILE) {
  if (z1 - z0 > x1 - x0 + 0.01) {
    const m = k.m.paint(roof), i = (x1 - x0) / 2, A: P3 = [x0 + i, y + rise, z0 + i], B: P3 = [x0 + i, y + rise, z1 - i];
    m.faceTo([[x0, y, z0], [x0, y, z1], B, A], -1, 1, 0); m.faceTo([[x1, y, z0], [x1, y, z1], B, A], 1, 1, 0);
    m.faceTo([[x0, y, z0], [x1, y, z0], A], 0, 1, -1); m.faceTo([[x0, y, z1], [x1, y, z1], B], 0, 1, 1);
    if (k.lod < 2) m.paint(WOOD).faceTo([[x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1]], 0, -1, 0);
    return;
  }
  const m = k.m.paint(roof), i = Math.min(x1 - x0, z1 - z0) / 2, t = y + rise;
  const zc = back ? z0 : (z0 + z1) / 2, r = back ? Math.min(1.2, (x1 - x0) / 3) : i;
  const A: P3 = [x0 + r, t, zc], B: P3 = [x1 - r, t, zc];
  m.faceTo([[x0, y, z1], [x1, y, z1], B, A], 0, 1, 1);
  if (!back) m.faceTo([[x1, y, z0], [x0, y, z0], A, B], 0, 1, -1);
  m.faceTo([[x0, y, z0], [x0, y, z1], A], -1, 1, 0);
  m.faceTo([[x1, y, z1], [x1, y, z0], B], 1, 1, 0);
  if (k.lod < 2) {
    m.paint(WOOD).faceTo([[x0, y - 0.14, z0], [x1, y - 0.14, z0], [x1, y - 0.14, z1], [x0, y - 0.14, z1]], 0, -1, 0);
    m.box((x0 + x1) / 2, y - 0.14, (z0 + z1) / 2, x1 - x0, 0.14, z1 - z0, 1, 0, 3);
  }
}

function cap(k: MassSite, s0: number, s1: number, y: number, d0: number, d1: number) {
  const m = k.m.paint(TILE), along = s1 - s0 > d1 - d0, h = 0.18, sm = (s0 + s1) / 2, dm = (d0 + d1) / 2;
  const A = at(E, s0, y, d0), B = at(E, s1, y, d0), Cc = at(E, s1, y, d1), Dd = at(E, s0, y, d1);
  if (along) {
    const p = at(E, s0, y + h, dm), q = at(E, s1, y + h, dm);
    m.faceTo([Dd, Cc, q, p], 0, 1, 1); m.faceTo([A, B, q, p], 0, 1, -1);
    m.faceTo([A, Dd, p], -1, 0, 0); m.faceTo([B, Cc, q], 1, 0, 0);
  } else {
    const p = at(E, sm, y + h, d0), q = at(E, sm, y + h, d1);
    m.faceTo([A, Dd, q, p], -1, 1, 0); m.faceTo([B, Cc, q, p], 1, 1, 0);
    m.faceTo([Dd, Cc, q], 0, 0, 1);
  }
}

function terrace(k: MassSite) {
  const o = k.doors[0];
  if (!o) return;
  const m = k.m, g = o.ground, y = g + o.rise, brick = k.detail.style.wall;
  const n = Math.max(2, Math.round(o.rise / 0.16)), r = o.rise / n, G = 0.9, T = 0.3, top = y + 0.6, PW = 0.6;
  const foot = TD + 0.3, head = foot - (n - 1) * T;
  const walls: [number, number, number, number][] = [[T0, C - G - PW, TD - 0.3, TD], [C + G + PW, T1, TD - 0.3, TD], [T0, T0 + 0.3, 0, TD - 0.3], [T1 - 0.3, T1, 0, TD - 0.3]];
  const deck: [number, number, number][] = [[T0, C - G, TD], [C + G, T1, TD], [C - G, C + G, head]];
  const piers: [number, number][] = [[C - G - PW, C - G], [C + G, C + G + PW]];
  if (k.col) {
    for (const [a, b, d] of deck) m.ebox(E, a, b, g - 1, y, 0, d, 1);
    for (const [a, b, d0, d1] of walls) m.ebox(E, a, b, y, top, d0, d1, 1);
    for (const [a, b] of piers) m.ebox(E, a, b, g - 1, top + 0.5, head - 0.1, foot, 1);
    m.faceTo([at(E, C - G, y, head), at(E, C + G, y, head), at(E, C + G, g, foot + T), at(E, C - G, g, foot + T)], 0, 1, 0);
    return;
  }
  m.paint(brick);
  if (k.lod === 2) {
    m.ebox(E, T0, T1, g - 1, top, 0, TD, 1);
    m.paint(CONC).wall(E, C - G, C + G, g, y, 0, 0, TD + 0.03);
    return;
  }
  for (const [a, b, d] of deck) {
    m.paint(brick); solid(k, E, a, b, g - 1, y, 0, d, 3);
    m.paint(PAVE); flat(k, E, a, b, y, 0, d);
  }
  for (const [a, b, d0, d1] of walls) {
    m.paint(brick); solid(k, E, a, b, y, top, d0, d1, 3);
    const along = b - a > d1 - d0;
    cap(k, along ? a - 0.06 : a - 0.07, along ? b + (b === T1 ? 0.06 : 0) : b + 0.07, top, along ? d0 - 0.07 : d0, along ? d1 + 0.07 : d1 - 0.07);
  }
  m.paint(CONC);
  for (let i = 1; i < n; i++) {
    const d = head + (i - 1) * T, yy = y - i * r;
    flat(k, E, C - G, C + G, yy, d, d + T); quad(k, E, C - G, C + G, g - 1, yy, d + T);
  }
  for (const [a, b] of piers) {
    m.paint(brick); solid(k, E, a, b, g - 1, top + 0.5, head - 0.1, foot, 3);
    m.paint(STONE); solid(k, E, a - 0.04, b + 0.04, top + 0.5, top + 0.6, head - 0.14, foot + 0.04, 0);
  }
  if (!k.lod) {
    m.paint(IRON);
    const W = G + PW / 2, base = top + 0.6 + 1.2, d = foot - 0.35;
    for (const sg of [-1, 1]) m.beam(at(E, C + sg * W, top + 0.6, d), at(E, C + sg * W, base, d), 0.06);
    const A = (i: number) => { const t = (i / 8) * Math.PI; return at(E, C + Math.cos(t) * W, base + Math.sin(t) * 0.6, d); };
    for (let i = 0; i < 8; i++) m.beam(A(i), A(i + 1), 0.06);
    for (const s of [C - G + 0.08, C + G - 0.08]) {
      const p = at(E, s, y + 0.9, head), q = at(E, s, g + r + 0.9, foot - 0.1);
      m.beam(p, q, 0.04); m.beam(q, [q[0], g + r, q[2]], 0.04); m.beam(p, [p[0], y, p[2]], 0.04);
    }
  }
}

function rail(k: MassSite, e: Edge, a: number, b: number, y: number, d: number, h = 0.85) {
  const m = k.m.paint(IRON);
  m.ebox(e, a, b, y + h, y + h + 0.05, d - 0.025, d + 0.025);
  if (k.lod) return;
  for (const sg of [1, -1]) {
    quad(k, e, a, b, y + 0.1, y + 0.14, d + sg * 0.01, sg);
    for (let s = a + 0.12; s < b - 0.05; s += 0.15) quad(k, e, s - 0.015, s + 0.015, y, y + h, d + sg * 0.01, sg);
  }
}

function porch(k: MassSite) {
  const o = k.doors[0];
  if (!o) return;
  const m = k.m, y = o.ground + o.rise, top = y + 3.4, spring = y + 2.3, th = 0.45, R = 0.85, S = 2.3, x = 912.2 + C, brick = k.detail.style.wall;
  const L = DEEP - th, holes: [number, number][] = [[C - S, R], [C, R], [C + S, R]];
  m.paint(brick);
  if (k.col) {
    m.ebox(E, C - HALF, C - R, y, top, L, DEEP, 1); m.ebox(E, C + R, C + HALF, y, top, L, DEEP, 1);
    for (const sg of [-1, 1]) m.ebox(E, C + sg * (HALF - th / 2) - th / 2, C + sg * (HALF - th / 2) + th / 2, y, top, 0, DEEP, 1);
    return;
  }
  if (k.lod === 2) {
    m.ebox(E, C - HALF, C + HALF, y, top, 0, DEEP, 3);
    m.paint(DARK);
    for (const [c] of holes) m.wall(E, c - R, c + R, y, spring + R * 0.7, 0, 0, DEEP + 0.03);
  } else {
    const W = edgeAB([x - HALF, 396.2], [x - HALF, 396.2 + L]), Ea = edgeAB([x + HALF, 396.2 + L], [x + HALF, 396.2]);
    arcade(k, E, C - HALF, C + HALF, y, top, L, DEEP, holes, spring);
    arcade(k, W, 0, L, y, top, -th, 0, [[1.3, 0.75]], spring, false);
    arcade(k, Ea, 0, L, y, top, -th, 0, [[L - 1.3, 0.75]], spring, false);
    if (!k.lod) {
      m.paint({ s: brick.s, c: shade(brick.c, 0.88) });
      for (const [c, r] of holes) ring(k, E, c, r, spring, DEEP);
      ring(k, W, 1.3, 0.75, spring, 0); ring(k, Ea, L - 1.3, 0.75, spring, 0);
      m.paint(DARK);
      const pts: P3[] = [];
      for (let i = 0; i <= 10; i++) { const t = (i / 10) * Math.PI; pts.push(at(E, C + Math.cos(t) * 0.7, y + o.h + Math.sin(t) * 0.6, 0.03)); }
      m.faceTo(pts, 0, 0, 1);
      m.paint({ s: brick.s, c: shade(brick.c, 0.85) }); ring(k, E, C, 0.7, y + o.h - 0.05, 0.03, 0.2);
    }
    rail(k, W, 0.55, 2.05, y, -0.22); rail(k, Ea, L - 2.05, L - 0.55, y, -0.22);
    for (const sg of [-1, 1]) rail(k, E, C + sg * S - R, C + sg * S + R, y, DEEP - 0.22);
  }
  hip(k, x - HALF - 0.3, 396.2, x + HALF + 0.3, 396.2 + DEEP + 0.3, top + 0.14, 0.8, true);
}

function front(k: MassSite) {
  if (k.lod === 2) return;
  const m = k.m, b = k.model.base;
  for (let i = -2; i <= 2; i++) {
    const c = C + i * 2.65, y0 = b + 7.7, y1 = b + 8.3, a = c - 0.48, z = c + 0.48;
    m.paint(DARK).wall(E, a, z, y0, y1, 0, 0, 0.03);
    m.paint(LATH);
    if (k.lod) { m.wall(E, a, z, y0 + 0.27, y0 + 0.33, 0, 0, 0.05); continue; }
    for (const [p, q, u, v] of [[a - 0.05, z + 0.05, y0 - 0.05, y0], [a - 0.05, z + 0.05, y1, y1 + 0.05], [a - 0.05, a, y0, y1], [z, z + 0.05, y0, y1]]) m.relief(E, p, q, u, v, 0.08, true);
    for (let j = 0; j < 4; j++) {
      const s = a + j * 0.24;
      for (const [u, v] of [[y0, y0 + 0.3], [y0 + 0.3, y1]]) {
        m.faceTo([at(E, s, u, 0.05), at(E, s + 0.05, u, 0.05), at(E, s + 0.24, v, 0.05), at(E, s + 0.19, v, 0.05)], 0, 0, 1);
        m.faceTo([at(E, s + 0.19, u, 0.05), at(E, s + 0.24, u, 0.05), at(E, s + 0.05, v, 0.05), at(E, s, v, 0.05)], 0, 0, 1);
      }
    }
  }
  for (const sg of [-1, 1]) {
    const c = C + sg * 5.5, y = b + 2.15;
    m.paint(STONE).relief(E, c - 1.05, c + 1.05, y - 0.15, y, 0.12);
    if (k.lod) m.relief(E, c - 0.09, c + 0.09, y, y + 1.5, 0.1);
    else {
      const [x, z] = pt2(E, c, 0.06);
      m.cyl(x, y, z, 0.08, 0.07, 1.35, 8, false);
      m.relief(E, c - 0.13, c + 0.13, y, y + 0.12, 0.16); m.relief(E, c - 0.14, c + 0.14, y + 1.33, y + 1.5, 0.17);
    }
    m.relief(E, c - 0.16, c + 0.16, b + 4.35, b + 4.67, 0.04, true);
    m.paint({ s: SURF.plain, c: 0x3c6a8a }).wall(E, c - 0.09, c + 0.09, b + 4.42, b + 4.6, 0, 0, 0.05);
  }
}

function tower(k: MassSite) {
  const m = k.m, b = k.model.base, brick = k.detail.style.wall, x0 = 912.15, z0 = 393.55, w = 2.7, sill = b + 7.8, spring = b + 8.65, y1 = b + 9.25, th = 0.28;
  const cx = x0 + w / 2, cz = z0 + w / 2;
  m.paint(brick);
  const c: [number, number][] = [[x0, z0], [x0, z0 + w], [x0 + w, z0 + w], [x0 + w, z0], [x0, z0]];
  if (k.lod === 2) m.box(cx, b + 6.5, cz, w, y1 - b - 6.5, w, 1, 0, 3);
  else {
    m.box(cx, b + 6.5, cz, w, sill - b - 6.5, w, 1, 0, 1);
    for (let f = 0; f < 3; f++) {
      const e = edgeAB(c[f], c[f + 1]);
      arcade(k, e, f === 2 ? th : 0, f === 0 ? w - th : w, sill, y1, -th, 0, [[0.9, 0.33], [1.8, 0.33]], spring);
    }
    m.box(cx, sill, z0 + th / 2, w - 2 * th, y1 - sill, th, 1, 0, 3);
  }
  hip(k, x0 - 0.4, z0 - 0.4, x0 + w + 0.4, z0 + w + 0.4, y1 + 0.14, 0.9);
  const X = 919.5, Z = 390.4, sx = 1.5, sz = 2.4;
  m.paint(brick).box(X, b + 9, Z, sx, 2.9, sz, 1, 0, 3);
  if (k.lod === 2) m.box(X, b + 11.9, Z, sx + 0.36, 0.6, sz + 0.36, 1, 0, 0);
  else {
    m.box(X, b + 11.8, Z, sx + 0.14, 0.15, sz + 0.14, 1, 0, 0);
    m.box(X, b + 11.95, Z, sx + 0.28, 0.15, sz + 0.28, 1, 0, 0);
    m.box(X, b + 12.1, Z, sx + 0.4, 0.4, sz + 0.4, 1, 0, 0);
  }
  m.box(X, b + 12.5, Z, 1.0, 0.3, 1.6, 1, 0, 3);
  hip(k, X - 0.7, Z - 1.0, X + 0.7, Z + 1.0, b + 12.8, 0.45);
}

function dress(k: MassSite) {
  const b = k.model.base, brick = k.detail.style.wall;
  const walls = [...D.wallsFacing(k, 'S'), ...(k.mass.part === 1 ? D.wallsFacing(k, 'W') : [])];
  const up = D.windows(k, walls, { where: (o) => o.y0 > b + 5 });
  D.surround(k, up, { sill: { kind: 'brick', h: 0.12, d: 0.1, color: brick }, head: { kind: 'soldier', h: 0.2, color: brick }, casing: false });
  if (k.mass.part === 1 && k.lod < 2) for (const d of k.doors) {
    const e = d.wall.e, y = d.ground + d.rise + d.h, r = d.w / 2, pts: P3[] = [];
    for (let i = 0; i <= 10; i++) { const t = (i / 10) * Math.PI; pts.push(at(e, d.s + Math.cos(t) * r, y + Math.sin(t) * r, 0.03)); }
    k.m.paint({ s: SURF.glass, c: 0x2a3034 }).faceTo(pts, e.nx, 0, e.nz);
    if (!k.lod) { k.m.paint(WOOD); ring(k, e, d.s, r - 0.06, y, 0.03, 0.07); k.m.relief(e, d.s - r, d.s + r, y - 0.02, y + 0.05, 0.07, true); }
  }
  if (k.lod || k.mass.part !== 1) return;
  for (const o of D.windows(k, walls, { all: true, where: (o) => o.y0 < b + 2 && o.height > 2.4 })) rail(k, o.wall.e, o.s0 - 0.05, o.s1 + 0.05, o.y0, 0.1, 0.8);
}

function build(k: MassSite) {
  if (k.mass.part === 0) {
    terrace(k); porch(k);
    if (!k.col) { front(k); tower(k); }
  }
  if (k.col) return;
  dress(k);
  D.eaves(k, [...D.wallsFacing(k, 'S'), ...D.wallsFacing(k, 'N')], { brackets: 'rafter', pitch: 0.7, frieze: 0, rakes: false, color: WOOD, bracketColor: WOOD });
}

export default {
  id: 'osm:way/387284213',
  keepCorrections: true,
  arrange(city, model, reg) {
    while ((model.seed % 7) % 2) model.seed += 12;
    D.prepare(city, model, reg, { doors: 'main', noSign: true, bands: true, cornice: true });
    const o = model.doors?.find((d) => d.main);
    if (o) model.terraces = [{ at: pt2(o.wall.e, o.s, 1), tx: o.wall.e.tx, tz: o.wall.e.tz, hw: 3, hd: 1 }];
  },
  draw: build,
  collide: build,
} satisfies Site;
