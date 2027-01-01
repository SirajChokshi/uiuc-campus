import { SURF, type MassSite, type P3, type Site, type Surf } from './_api.ts';
import * as D from './_city-0-kit.ts';

const WHITE: Surf = { s: SURF.plain, c: 0xeeebe4 };
const DECK: Surf = { s: SURF.concrete, c: 0xa9a59d };
const SKIRT: Surf = { s: SURF.concrete, c: 0x8c877f };
const SHINGLE: Surf = { s: SURF.shingle, c: 0x8f8c89 };

const X0 = 441.4, XE = 449.2, X1 = 451, ZS = -1210.7, Z1 = -1209.1, ZN = -1213, DOOR = 445.7;

function porch(k: MassSite) {
  const d = k.doors[0];
  if (!d || k.index !== 0) return;
  const m = k.m, col = !!k.col, far = !col && k.lod === 2, mid = !col && k.lod === 1;
  const f = d.ground + d.rise, g = k.groundY(DOOR, Z1 + 1), foot = Math.min(g, d.ground) - 0.6;
  const c = Math.max(f + 2.45, k.model.base + 3.0), top = c + 0.6;
  const box = (x0: number, x1: number, z0: number, z1: number, y0: number, y1: number, open = 1) => m.box((x0 + x1) / 2, y0, (z0 + z1) / 2, x1 - x0, y1 - y0, z1 - z0, 1, 0, open);
  const q = (p: P3[], x: number, y: number, z: number) => m.faceTo(p, x, y, z);

  m.paint(SKIRT);
  box(X0, X1, ZS, Z1, foot, f, far ? 1 : 3);
  box(XE, X1, ZN, ZS, foot, f, far ? 1 : 3);
  if (!far) {
    m.paint(DECK);
    q([[X0, f, ZS], [X1, f, ZS], [X1, f, Z1], [X0, f, Z1]], 0, 1, 0);
    q([[XE, f, ZN], [X1, f, ZN], [X1, f, ZS], [XE, f, ZS]], 0, 1, 0);
  }
  const a = DOOR - 0.8, b = DOOR + 0.8, n = Math.max(1, Math.ceil((f - g) / 0.19)), t = 0.3, end = Z1 + n * t;
  m.paint(DECK);
  if (col || far) {
    q([[a, f, Z1], [b, f, Z1], [b, g, end], [a, g, end]], 0, 1, 0.5);
    if (col) for (const [x, s] of [[a, -1], [b, 1]]) q([[x, foot, Z1], [x, f, Z1], [x, g, end], [x, foot, end]], s, 0, 0);
  } else for (let i = 1; i < n; i++) box(a, b, Z1, Z1 + i * t, foot, f - ((f - g) * i) / n);

  const o = 0.25, e = c + 0.18, ex0 = X0 - o, ex1 = X1 + o, ez1 = Z1 + o, ezn = ZN - o, hip = 1.1;
  const A: P3 = [ex0, e, ez1], B: P3 = [ex1, e, ez1], C: P3 = [ex1, e, ezn];
  const A2: P3 = [ex0 + hip, top, ZS], B2: P3 = [XE, top, ZS], C2: P3 = [XE, top, ezn + hip];
  if (!col) {
    m.paint(SHINGLE);
    q([A, B, B2, A2], 0, 3, 1);
    q([B, C, C2, B2], 1, 3, 0);
    q([[ex0, e, ZS], A, A2], -1, 2, 0);
    q([C, [XE, e, ezn], C2], 0, 2, -1);
  }
  if (far) return;
  m.paint(WHITE);
  if (!col) {
    q([[ex0, c, ez1], [ex1, c, ez1], B, A], 0, 0, 1);
    q([[ex1, c, ez1], [ex1, c, ezn], C, B], 1, 0, 0);
    q([[ex0, c, ZS], [ex0, c, ez1], A, [ex0, e, ZS]], -1, 0, 0);
    q([[ex1, c, ezn], [XE, c, ezn], [XE, e, ezn], C], 0, 0, -1);
    q([[ex0, c, ZS], [ex1, c, ZS], [ex1, c, ez1], [ex0, c, ez1]], 0, -1, 0);
    q([[XE, c, ezn], [ex1, c, ezn], [ex1, c, ZS], [XE, c, ZS]], 0, -1, 0);
  }
  const pz = Z1 - 0.15, px = X1 - 0.15;
  const posts: [number, number][] = [[X0 + 0.15, pz], [444.0, pz], [a - 0.1, pz], [b + 0.1, pz], [447.3, pz], [px, pz], [px, ZN + 0.15]];
  for (const [x, z] of posts) box(x - 0.1, x + 0.1, z - 0.1, z + 0.1, f, c, 3);
  const rails: [number, number, number, number][] = [[X0 + 0.15, pz, a - 0.1, pz], [b + 0.1, pz, px, pz], [px, pz, px, ZN + 0.15], [X0 + 0.15, ZS, X0 + 0.15, pz], [XE, ZN + 0.15, px, ZN + 0.15]];
  for (const [x0, z0, x1, z1] of rails) {
    const r = (h0: number, h1: number, w: number) => box(Math.min(x0, x1) - w, Math.max(x0, x1) + w, Math.min(z0, z1) - w, Math.max(z0, z1) + w, f + h0, f + h1, 0);
    if (col) { r(0, 0.9, 0.05); continue; }
    r(0.82, 0.9, 0.05);
    r(0.12, 0.18, 0.03);
    if (mid) continue;
    const L = Math.hypot(x1 - x0, z1 - z0), nb = Math.floor(L / 0.2);
    for (let i = 1; i < nb; i++) {
      const x = x0 + ((x1 - x0) * i) / nb, z = z0 + ((z1 - z0) * i) / nb;
      box(x - 0.02, x + 0.02, z - 0.02, z + 0.02, f + 0.18, f + 0.82, 3);
    }
  }
}

export default {
  id: 'osm:way/1349696829',
  arrange(city, model, reg) { D.prepare(city, model, reg, { noSteps: true, bands: true, drop: ['belt'] }); },
  draw: porch,
  collide: porch,
} satisfies Site;
