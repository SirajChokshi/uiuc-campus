
import { SURF, type MassSite, type P3, type Site } from './_api.ts';

const WALL = { s: SURF.stucco, c: 0xcfc8ba }, CAP = { s: SURF.concrete, c: 0xb4b0a6 }, PAVE = { s: SURF.concrete, c: 0xa8a398 };
const GATE = { s: SURF.wood, c: 0x6e5a48 };
const X0 = 1219.15, Z0 = 999.2, Z1 = 1007.75, X1 = 1228.6, GX = 1226.6, G = 0.8, T = 0.28, H = 2.0, WALK = 1016.3;

function pave(k: MassSite, x0: number, z0: number, x1: number, z1: number) {
  const n = k.lod ? 1 : Math.max(1, Math.round((z1 - z0) / 2.5));
  const P = (x: number, i: number, dn = 0): P3 => { const z = z0 + ((z1 - z0) * i) / n; return [x, k.groundY(x, z) + 0.06 - dn, z]; };
  k.m.paint(PAVE);
  for (let i = 0; i < n; i++) {
    k.m.faceTo([P(x0, i), P(x1, i), P(x1, i + 1), P(x0, i + 1)], 0, 1, 0);
    if (k.lod === 0) for (const [x, g] of [[x0, -1], [x1, 1]]) k.m.faceTo([P(x, i), P(x, i + 1), P(x, i + 1, 0.3), P(x, i, 0.3)], g, 0, 0);
  }
}

function run(k: MassSite, x0: number, z0: number, x1: number, z1: number, top: number) {
  const m = k.m, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, sx = Math.abs(x1 - x0) || T, sz = Math.abs(z1 - z0) || T;
  const y0 = Math.min(k.groundY(x0, z0), k.groundY(x1, z1)) - 0.5;
  m.paint(WALL).box(cx, y0, cz, sx, top - y0, sz);
  if (k.col || k.lod === 2) return;
  m.paint(CAP).box(cx, top, cz, sx + 0.08, 0.08, sz + 0.08, 1, 0, k.lod ? 1 : 0);
  if (k.lod === 0) m.box(cx, y0, cz, sx + 0.04, top - H + 0.25 - y0, sz + 0.04);
}

function court(k: MassSite) {
  const m = k.m, g = k.groundY(GX, Z1), top = Math.max(g, k.groundY(X0, Z1), k.groundY(X0, Z0)) + H;
  run(k, X0, Z0, X0, Z1 + T / 2, top);
  run(k, X0 + T / 2, Z1, GX - G, Z1, top);
  run(k, GX + G, Z1, X1, Z1, top);
  if (k.col) return;
  for (const x of [X0 + 0.05, (X0 + GX - G) / 2, GX - G - 0.2, GX + G + 0.2]) {
    m.paint(WALL).box(x, g - 0.5, Z1, 0.44, top - g + 0.65, 0.44);
    if (k.lod < 2) m.paint(CAP).box(x, top + 0.15, Z1, 0.52, 0.1, 0.52, 1, 0, k.lod ? 1 : 0);
  }
  if (k.lod === 2) return;
  m.paint(GATE).box(GX - G + 0.06, g + 0.12, Z1 - 0.95, 0.06, 1.8, 1.4);
  if (k.close) for (let i = 0; i < 7; i++) m.box(GX - G + 0.1, g + 0.12, Z1 - 1.55 + i * 0.2, 0.03, 1.8, 0.17);
}

function draw(k: MassSite) {
  if (k.mass.part !== 0) return;
  court(k);
  if (k.lod === 2) return;
  pave(k, GX - 0.7, Z0 + 0.6, GX + 0.7, WALK);
}

export default { id: 'osm:way/904620278', keepCorrections: true, draw, collide: (k: MassSite) => { if (k.mass.part === 0) court(k); } } satisfies Site;
