import { SURF, at, edgeAB, pt2, shade, type Door, type Edge, type MassSite, type MeshBuf, type P3, type Site, type Surf } from './_api.ts';
import * as D from './_city-0-kit.ts';

const TRIM: Surf = { s: SURF.plain, c: 0xd6d0c2 };
const STONE: Surf = { s: SURF.plain, c: 0xcfc6b2 };
const CARVED: Surf = { s: SURF.plain, c: 0xb0a794 };
const STEP: Surf = { s: SURF.plain, c: 0xb8b0a0 };
const WHITE: Surf = { s: SURF.plain, c: 0xeeece6 };
const FINIAL: Surf = { s: SURF.plain, c: 0x8f8776 };
const BALLC: Surf = { s: SURF.plain, c: 0x6c665c };
const GLASS: Surf = { s: SURF.glass, c: 0x2c3438 };

const FRONT = 0, WING = 1, HALL = 2, CHIMNEY = 9;
const WINGS = new Set([0, 1, 3, 4, 5, 7, 8]);

function turn(m: MeshBuf, x: number, y: number, z: number, prof: number[], n: number, k = 1) {
  const rows = prof.length / 2, s0 = m.nv;
  for (let j = 0; j < rows; j++) {
    const a = Math.max(0, j - 1) * 2, b = Math.min(rows - 1, j + 1) * 2;
    const dr = prof[b] - prof[a], dy = prof[b + 1] - prof[a + 1], l = Math.hypot(dr, dy) || 1;
    const r = prof[j * 2] * k, h = prof[j * 2 + 1] * k;
    for (let i = 0; i <= n; i++) {
      const t = (-i / n) * Math.PI * 2, c = Math.cos(t), s = Math.sin(t);
      m.v(x + c * r, y + h, z + s * r, (c * dy) / l, -dr / l, (s * dy) / l, i * 0.2, h);
    }
  }
  for (let j = 0; j + 1 < rows; j++) for (let i = 0; i < n; i++) { const v = s0 + j * (n + 1) + i; m.q(v, v + 1, v + n + 2, v + n + 1); }
}
const BALL = [0.2, 0, 0.13, 0.1, 0.12, 0.2, 0.24, 0.3, 0.31, 0.46, 0.3, 0.62, 0.2, 0.76, 0, 0.82];
const URN = [0.24, 0, 0.13, 0.12, 0.1, 0.3, 0.2, 0.42, 0.3, 0.62, 0.31, 0.95, 0.38, 1.02, 0.38, 1.08, 0.24, 1.16, 0.1, 1.3, 0.07, 1.42, 0.11, 1.5, 0, 1.6];

function cap(m: MeshBuf, x: number, y: number, z: number, a: number, b: number, h: number) {
  const c = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
  for (let i = 0; i < 4; i++) {
    const [u, v] = c[i], [p, q] = c[(i + 1) % 4];
    m.faceTo([[x + u * a, y, z + v * a], [x + p * a, y, z + q * a], [x + p * b, y + h, z + q * b], [x + u * b, y + h, z + v * b]], u + p, 1, v + q);
  }
  m.faceTo(c.map(([u, v]): P3 => [x + u * b, y + h, z + v * b]), 0, 1, 0);
}

function pier(k: MassSite, x: number, z: number, w: number, y0: number, y1: number, urn: boolean) {
  const m = k.m, wall = k.detail.style.wall, prof = urn ? URN : BALL, g = urn ? 1.1 : 0.95;
  m.paint(wall, 0, k.gr).box(x, y0, z, w, y1 - y0, w);
  if (k.lod === 2) { m.paint(TRIM).box(x, y1, z, w + 0.3, 0.3, w + 0.3, 1, 0, 2); return; }
  m.paint(TRIM).box(x, y1, z, w + 0.14, 0.14, w + 0.14, 1, 0, 0);
  m.box(x, y1 + 0.14, z, w + 0.36, 0.16, w + 0.36, 1, 0, 0);
  cap(m.paint(urn ? FINIAL : { s: SURF.plain, c: 0x6f6c66 }), x, y1 + 0.3, z, w / 2 + 0.1, 0.3, 0.28);
  m.paint(urn ? FINIAL : BALLC);
  if (k.lod === 0) { m.box(x, y1 + 0.58, z, 0.56, 0.14, 0.56); turn(m, x, y1 + 0.72, z, prof, 8, g); }
  else m.cyl(x, y1 + 0.58, z, 0.3, 0.06, prof[prof.length - 1] * g + 0.14, 5, false);
}

const frontPiers = (k: MassSite): [number, number][] => {
  const b = k.mass.box;
  return [[b.minX + 0.05, b.minZ - 0.05], [b.maxX - 0.05, b.minZ - 0.05]];
};

function spout(k: MassSite, e: Edge, s: number) {
  if (k.lod > 0) return;
  const m = k.m.paint(WHITE), top = k.mass.y1 - 0.55;
  m.ebox(e, s - 0.06, s + 0.06, k.mass.foot - 0.2, top - 0.3, 0.04, 0.15, 3);
  m.ebox(e, s - 0.17, s + 0.17, top - 0.32, top, 0, 0.26, 0);
  m.ebox(e, s - 0.21, s + 0.21, top - 0.06, top + 0.02, 0, 0.3, 0);
  m.beam(at(e, s, top, 0.15), at(e, s, top + 0.3, 0.42), 0.1);
}


const COLS = [-1.95, -1.3, 1.3, 1.95], CR = 0.175, OUT = 1.2, HALF = 2.18, DEEP = 1.42;

function portico(k: MassSite, d: Door) {
  const m = k.m, e = d.wall.e, y = d.ground + d.rise, c = d.s, solid = !!k.col, lod = solid ? 2 : k.lod;
  const ceil = k.mass.y1 - 0.55, top = k.mass.y1 + 0.12;
  const f = D.stoop(k, d, { width: 2 * HALF + 0.7, landing: DEEP + 0.15, rails: 'none', color: STEP });
  const floor = f?.top ?? y;
  if (solid) {
    for (const o of COLS) m.ebox(e, c + o - CR, c + o + CR, floor, ceil, OUT - CR, OUT + CR);
    m.ebox(e, c - HALF, c + HALF, ceil, top, 0, DEEP);
    return;
  }
  m.paint(STONE);
  for (const o of COLS) {
    const s = c + o, [x, z] = pt2(e, s, OUT), h = ceil - floor;
    if (lod) { m.cyl(x, floor, z, CR, CR * 0.86, h, lod > 1 ? 4 : 6, false); continue; }
    m.box(x, floor, z, 0.44, 0.1, 0.44, e.tx, e.tz);
    turn(m, x, floor, z, [0.215, 0.1, 0.22, 0.16, 0.175, 0.22, 0.175, h * 0.4, 0.15, h - 0.24, 0.165, h - 0.2, 0.205, h - 0.1], 12);
    m.box(x, ceil - 0.1, z, 0.44, 0.1, 0.44, e.tx, e.tz, 2);
  }
  if (lod < 2) for (const o of COLS) {
    const s = c + o, inner = Math.abs(o) < 1.5, w = inner ? 0.2 : 0.18, dep = inner ? 0.28 : 0.1;
    m.relief(e, s - w, s + w, floor, ceil, dep, lod > 0);
    if (!lod) { m.relief(e, s - w - 0.03, s + w + 0.03, floor, floor + 0.2, dep + 0.04); m.relief(e, s - w - 0.04, s + w + 0.04, ceil - 0.14, ceil, dep + 0.05); }
  }
  const a = c - HALF, b = c + HALF, H = top - ceil;
  if (lod === 2) m.ebox(e, a, b, ceil, top, 0, DEEP);
  else {
    m.relief(e, a, b, ceil, ceil + H * 0.7, DEEP);
    m.relief(e, a - 0.06, b + 0.06, ceil + H * 0.7, ceil + H * 0.82, DEEP + 0.06);
    m.relief(e, a - 0.14, b + 0.14, ceil + H * 0.82, top, DEEP + 0.14);
    if (!lod) {
      m.relief(e, a - 0.03, b + 0.03, ceil + H * 0.26, ceil + H * 0.32, DEEP + 0.03);
      m.paint({ s: SURF.plain, c: shade(STONE.c, 0.9) }).wall(e, a + 0.25, b - 0.25, ceil + H * 0.38, ceil + H * 0.64, 0, 0, DEEP + 0.01);
    }
  }
  const R = k.detail.roof, roof = k.detail.style.roof, hw = HALF + 0.1, rise = 0.5, ridge = top + rise;
  let back = -0.5;
  while (back > -5 && R.heightAt(...pt2(e, c, back)) < ridge) back -= 0.25;
  const P = (s: number, h: number, o: number) => at(e, c + s, h, o);
  const A = P(-hw, top, DEEP + 0.1), B = P(hw, top, DEEP + 0.1), T = P(0, ridge, DEEP - 1.0), Q = P(0, ridge, back - 0.2);
  m.paint(roof);
  m.faceTo([A, B, T], e.nx, 1, e.nz);
  m.faceTo([A, T, Q, P(-hw, top, -0.6)], -e.tx, 1, -e.tz);
  m.faceTo([B, T, Q, P(hw, top, -0.6)], e.tx, 1, e.tz);

  const a0 = c - d.w / 2, b0 = c + d.w / 2, head = y + d.h, tr = Math.min(ceil - 0.35, head + 0.6), o = 0.12;
  m.paint(GLASS).wall(e, a0, b0, head, tr, 0, 0, o);
  m.paint(WHITE);
  m.relief(e, a0 - 0.14, a0, y, tr + 0.12, 0.22, lod > 0);
  m.relief(e, b0, b0 + 0.14, y, tr + 0.12, 0.22, lod > 0);
  m.relief(e, a0, b0, tr, tr + 0.12, 0.22, lod > 0);
  m.relief(e, a0, b0, head - 0.06, head + 0.14, 0.2, lod > 0);
  if (lod) return;
  const bar = (s0: number, s1: number, y0: number, y1: number) => m.wall(e, s0, s1, y0, y1, 0, 0, o + 0.07);
  for (let i = 1; i < 6; i++) { const s = a0 + (d.w * i) / 6; bar(s - 0.02, s + 0.02, head + 0.14, tr); }
  const lw = d.w / 2;
  for (let i = 0; i < 2; i++) {
    const p = a0 + i * lw, q = p + lw, g0 = y + 0.28, g1 = head - 0.16;
    bar(p, q, y, g0); bar(p, q, g1, head - 0.06); bar(p, p + 0.1, g0, g1); bar(q - 0.1, q, g0, g1);
    bar((p + q) / 2 - 0.02, (p + q) / 2 + 0.02, g0, g1);
    for (let j = 1; j < 5; j++) { const h = g0 + ((g1 - g0) * j) / 5; bar(p + 0.12, q - 0.12, h - 0.02, h + 0.02); }
  }
  m.paint({ s: SURF.lamp, c: 0xffd9a0 }).ebox(e, c - 0.12, c + 0.12, tr + 0.14, Math.min(ceil - 0.02, tr + 0.3), 0.05, 0.2);
}


function pediment(k: MassSite, e: Edge, rise: number, north: boolean) {
  const m = k.m, y = k.mass.y1, L = e.len, c = L / 2, lod = k.lod;
  const P = (s: number, h: number, o: number) => at(e, s, h, o);
  const slope = rise / c;
  const rake = (drop: number, t: number, o: number, under: boolean) => {
    for (const sg of [-1, 1]) {
      const s0 = sg < 0 ? 0.6 : L - 0.6, y0 = y + 0.6 * slope - drop, y1 = y + rise - drop;
      m.faceTo([P(s0, y0 - t, o), P(c, y1 - t, o), P(c, y1, o), P(s0, y0, o)], e.nx, 0, e.nz);
      if (under) m.faceTo([P(s0, y0 - t, 0), P(c, y1 - t, 0), P(c, y1 - t, o), P(s0, y0 - t, o)], -sg * e.tx * slope, -1, -sg * e.tz * slope);
    }
  };
  m.paint(TRIM);
  rake(-0.06, 0.3, 0.34, lod < 2);
  if (lod < 2) rake(0.24, 0.22, 0.14, !lod);
  if (lod < 2) {
    m.paint(k.detail.style.roof);
    for (const s0 of [0.6, L - 0.6]) m.faceTo([P(s0, y + 0.6 * slope + 0.06, 0.34), P(c, y + rise + 0.06, 0.34), P(c, y + rise + 0.04, -0.1), P(s0, y + 0.6 * slope + 0.04, -0.1)], 0, 1, 0);
  }
  m.paint(STONE);
  if (lod === 2) m.wall(e, 0.9, L - 0.9, y - 0.2, y + 0.2, 0, 0, 0.2);
  else {
    m.relief(e, 0.9, L - 0.9, y - 0.22, y + 0.04, 0.12, lod > 0);
    m.relief(e, 0.9, L - 0.9, y + 0.04, y + 0.2, 0.24, lod > 0);
  }
  const cy = y + rise * 0.45, hw = 0.68, hh = 0.8;
  m.paint(STONE).relief(e, c - hw, c + hw, cy - hh, cy + hh, 0.12, lod > 0);
  if (lod > 0 && !(north && lod === 1)) return;
  m.paint(CARVED).wall(e, c - hw + 0.14, c + hw - 0.14, cy - hh + 0.14, cy + hh - 0.14, 0, 0, 0.135);
  if (lod) return;
  const sh: [number, number][] = [[-0.4, 0.52], [0.4, 0.52], [0.4, 0.05], [0.32, -0.25], [0, -0.55], [-0.32, -0.25], [-0.4, 0.05]];
  m.paint(STONE).faceTo(sh.map(([u, v]) => P(c + u, cy + v, 0.19)), e.nx, 0, e.nz);
  for (let i = 0; i < sh.length; i++) {
    const [u, v] = sh[i], [p, q] = sh[(i + 1) % sh.length], du = (u + p) / 2;
    m.faceTo([P(c + u, cy + v, 0.13), P(c + p, cy + q, 0.13), P(c + p, cy + q, 0.19), P(c + u, cy + v, 0.19)], e.tx * du, (v + q) / 2, e.tz * du);
  }
  m.paint({ s: SURF.plain, c: 0xbdb4a0 }).faceTo(sh.map(([u, v]) => P(c + u * 0.7, cy + v * 0.7 + 0.02, 0.2)), e.nx, 0, e.nz);
}

export default {
  id: 'osm:way/138260166',
  keepCorrections: true,
  arrange(city, model, reg) {
    D.prepare(city, model, reg, { doors: 'main', cornice: true, bands: true });
    for (const d of model.detail ?? []) for (const w of d.walls) for (const g of w.fit?.dormers ?? []) {
      if (g.kind !== 'arched') continue;
      g.rise = 0.32;
      let back = g.inset + 0.6;
      while (back < g.back && d.roof.heightAt(...pt2(w.e, (g.s0 + g.s1) / 2, -back)) < g.head + g.rise) back += 0.2;
      g.back = Math.min(g.back, back + 0.15);
    }
  },
  draw(k) {
    const q = k.mass, b = q.box, m = k.m;
    if (WINGS.has(q.part)) {
      const walls = D.outerWalls(k, { min: 1 });
      if (q.part === FRONT) {
        for (const [x, z] of frontPiers(k)) pier(k, x, z, 1.5, q.foot - 0.3, q.y1 + 0.7, false);
        const d = D.mainDoor(k);
        if (d) portico(k, d);
      }
      D.eaves(k, walls, { frieze: 0.26, color: TRIM, rakes: false });
      if (k.lod === 2) return;
      const wins = D.windows(k, walls);
      const near = wins.filter((w) => q.part === FRONT || (q.part === WING && w.wall.e.nz < -0.9));
      D.surround(k, near, { casing: { width: 0.1, d: 0.05, color: WHITE }, head: false, sill: { kind: 'stone', color: STONE } });
      if (!k.lod) for (const w of wins) if (!near.includes(w)) {
        const e = w.wall.e, t = 0.1; m.paint(WHITE);
        m.wall(e, w.s0 - t, w.s0, w.y0, w.y1, 0, 0, 0.03); m.wall(e, w.s1, w.s1 + t, w.y0, w.y1, 0, 0, 0.03); m.wall(e, w.s0 - t, w.s1 + t, w.y1, w.y1 + t, 0, 0, 0.03);
      }
      if (q.part === FRONT) for (const w of wins) if (w.wall.e.nz < -0.9) m.paint(STONE).relief(w.wall.e, w.s - 0.8, w.s + 0.8, w.y1 + 0.42, w.y1 + 0.84, 0.04, k.lod > 0);
      if (q.part === FRONT) for (const w of walls) {
        if (w.e.nz < -0.9) { spout(k, w.e, 1.1); spout(k, w.e, w.e.len - 1.1); }
      }
      return;
    }
    if (q.part === HALL) {
      const rise = k.detail.roof.top - k.detail.roof.eave;
      for (const x of [b.minX + 0.45, b.maxX - 0.45]) for (const z of [b.minZ + 0.45, b.maxZ - 0.45]) pier(k, x, z, 1.1, q.y1 - 2.2, q.y1 + 0.8, true);
      pediment(k, edgeAB([b.maxX, b.minZ], [b.minX, b.minZ]), rise, true);
      pediment(k, edgeAB([b.minX, b.maxZ], [b.maxX, b.maxZ]), rise, false);
      D.cornice(k, k.detail.walls.filter((w) => Math.abs(w.e.nx) > 0.9), { kind: 'plain', h: 0.5, d: 0.34, y: q.y1 + 0.04, color: TRIM });
      return;
    }
    if (q.part === CHIMNEY && k.lod === 0) {
      const wall = k.detail.style.wall;
      for (const w of k.detail.walls) {
        const e = w.e, i = e.len * 0.3;
        m.paint({ s: wall.s, c: shade(wall.c, 0.72) }).wall(e, i, e.len - i, q.y1 - 5.2, q.y1 - 0.9, 0, 0, 0.02);
        m.paint(wall).relief(e, 0, i, q.y1 - 5.2, q.y1 - 0.9, 0.08); m.relief(e, e.len - i, e.len, q.y1 - 5.2, q.y1 - 0.9, 0.08);
        m.relief(e, 0, e.len, q.y1 - 0.9, q.y1 - 0.25, 0.08); m.relief(e, 0, e.len, q.y1 - 5.8, q.y1 - 5.2, 0.08);
      }
    }
  },
  collide(k) {
    if (k.mass.part !== FRONT) return;
    for (const [x, z] of frontPiers(k)) k.m.box(x, k.mass.foot, z, 1.5, k.mass.y1 - k.mass.foot, 1.2);
    const d = D.mainDoor(k);
    if (d) portico(k, d);
  },
} satisfies Site;
