
import { SURF, edgeAB, type MassSite, type P3, type Site, type Surf, type XZ } from './_api.ts';

const C: XZ = [-85.5, 1239.6];
const R = 4.95, NOTCH = 1.3, INNER = 1.35, MOUTH = 2.65;
const EYE = 1.15, RISE = 0.95, POST = 2.75;

const surf = (s: number, c: number): Surf => ({ s, c });
const ROOF = surf(SURF.seam, 0x3d5f9c), FASCIA = surf(SURF.plain, 0x2f4c84), LIP = surf(SURF.plain, 0x4a6aa3);
const SOFFIT = surf(SURF.plain, 0x8d98a8), BRACE = surf(SURF.plain, 0xd5d8dc), STONE = surf(SURF.stone, 0xcfc6b2), STONE_D = surf(SURF.dressed, 0xb9b09c);

function P(i: number, u: number, d: number, y: number): P3 {
  const [x, z] = [[u, -d], [d, u], [-u, d], [-d, -u]][i & 3];
  return [C[0] + x, y, C[1] + z];
}
const OUT: XZ[] = [[0, -1], [1, 0], [0, 1], [-1, 0]];
const lift = (d: number) => (RISE * (R - d)) / (R - EYE);

const posts = (): XZ[] => [[1, 1], [1, -1], [-1, 1], [-1, -1]].map(([a, b]) => [C[0] + a * POST, C[1] + b * POST]);

function roof(k: MassSite) {
  const m = k.m, y0 = k.mass.y0, y1 = k.mass.y1;
  const edge: [number, number][] = [[-R, R], [-MOUTH, R], [-INNER, R - NOTCH], [INNER, R - NOTCH], [MOUTH, R], [R, R]];
  for (let i = 0; i < 4; i++) {
    const [ox, oz] = OUT[i];
    if (k.lod === 2) {
      m.paint(ROOF).faceTo([P(i, -R, R, y1), P(i, R, R, y1), P(i, EYE, EYE, y1 + RISE), P(i, -EYE, EYE, y1 + RISE)], 0, 1, 0);
      m.paint(FASCIA).faceTo([P(i, -R, R, y0), P(i, R, R, y0), P(i, R, R, y1), P(i, -R, R, y1)], ox, 0, oz);
      continue;
    }
    for (let j = 0; j < 5; j++) {
      const [ua, da] = edge[j], [ub, db] = edge[j + 1];
      const top = (u: number, d: number) => P(i, u, d, y1 + lift(d));
      const ta = (ua / da) * EYE, tb = (ub / db) * EYE;
      m.paint(ROOF).faceTo([top(ua, da), top(ub, db), top(tb, EYE), top(ta, EYE)], 0, 1, 0);
      m.paint(FASCIA).faceTo([P(i, ua, da, y0), P(i, ub, db, y0), top(ub, db), top(ua, da)], ox, 0, oz);
      m.paint(SOFFIT).faceTo([P(i, ua, da, y0), P(i, ub, db, y0), P(i, tb, EYE, y0), P(i, ta, EYE, y0)], 0, -1, 0);
      if (k.lod === 0) m.paint(LIP).faceTo([P(i, ua, da + 0.02, y0), P(i, ub, db + 0.02, y0), P(i, ub, db + 0.02, y0 + 0.08), P(i, ua, da + 0.02, y0 + 0.08)], ox, 0, oz);
    }
    const yt = y1 + RISE;
    m.paint(FASCIA).faceTo([P(i, -EYE, EYE, y0), P(i, EYE, EYE, y0), P(i, EYE, EYE, yt), P(i, -EYE, EYE, yt)], -ox, 0, -oz);
    m.paint(LIP).beam(P(i, R - 0.05, R - 0.05, y1 + 0.03), P(i, EYE, EYE, yt + 0.03), 0.1);
  }
  const yb = y1 + RISE - 0.12;
  m.paint(BRACE).beam(P(0, -EYE, -EYE, yb), P(0, EYE, EYE, yb), 0.16);
  m.beam(P(0, -EYE, EYE, yb - 0.01), P(0, EYE, -EYE, yb - 0.01), 0.16);
}

function columns(k: MassSite) {
  const m = k.m, y0 = k.mass.y0, head = k.mass.y1;
  for (const [x, z] of posts()) {
    const g = k.groundY(x, z);
    m.paint(STONE).box(x, g - 0.5, z, 0.5, head - g + 0.5, 0.5, 1, 0, 3);
    if (k.lod === 2) continue;
    m.paint(STONE_D).box(x, g - 0.5, z, 0.66, 0.95, 0.66, 1, 0, 1);
    m.box(x, y0 - 0.4, z, 0.68, 0.4, 0.68, 1, 0, 2);
    if (k.lod === 0) for (let y = g + 0.95; y < y0 - 0.6; y += 0.5) m.paint(STONE_D).box(x, y, z, 0.515, 0.025, 0.515, 1, 0, 3);
  }
  if (k.lod === 2) return;
  const y = y0 - 0.1;
  m.paint(BRACE);
  for (let i = 0; i < 4; i++) m.beam(P(i, -POST, POST, y), P(i, POST, POST, y), 0.24);
}

export default {
  id: 'osm:way/1164985615',
  style(st) { st.parapet = 0; st.cornice = 0; },
  arrange(_city, m) {
    for (const c of m.columns ?? []) {
      c.wall = { ...c.wall, e: edgeAB([C[0] - POST, C[1] + POST], [C[0] + POST, C[1] + POST]) };
      c.at = [0, 2 * POST]; c.out = 0.001; c.r = 0.1; c.arc = undefined; c.path = undefined;
    }
  },
  draw(k) {
    if (k.mass.part !== 0) return;
    roof(k);
    columns(k);
  },
  collide(k) {
    if (k.mass.part !== 0) return;
    for (const [x, z] of posts()) k.m.box(x, k.model.base - 0.5, z, 0.6, k.mass.y1 - k.model.base + 0.5, 0.6);
  },
} satisfies Site;
