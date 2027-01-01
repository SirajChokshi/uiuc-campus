import { MODE, SURF, edgeAB, type MassSite, type Site, type Surf } from './_api.ts';

const X0 = 1427.0, X1 = 1431.2, Z0 = 7.2, Z1 = 9.5, CEIL = 3.75;
const SA = 1427.1, SB = 1428.95, TREAD = 0.3;
const COLS = [1429.15, 1430.98], CZ = Z0 + 0.22;
const BX = 1424.2, BW = 1.65, BD = 0.5;

const WHITE: Surf = { s: SURF.plain, c: 0xf1efe9 };
const DECK: Surf = { s: SURF.wood, c: 0xa9a69e };
const STEP: Surf = { s: SURF.plain, c: 0xdcd9d2 };
const BRICK: Surf = { s: SURF.brick, c: 0x9a4c3a };

const box = (k: MassSite, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, open = 1) =>
  k.m.box((x0 + x1) / 2, y0, (z0 + z1) / 2, x1 - x0, y1 - y0, z1 - z0, 1, 0, open);

function levels(k: MassSite) {
  const o = k.doors[0];
  if (!o || k.mass.part !== 0) return undefined;
  const y = o.ground + o.rise, g = Math.min(o.ground, k.groundY((SA + SB) / 2, Z0 - 1));
  const n = Math.max(2, Math.ceil((y - g) / 0.18));
  return { y, g, n, r: (y - g) / n, ceil: k.model.base + CEIL };
}

function rail(k: MassSite, x0: number, z0: number, x1: number, z1: number, y: number) {
  const m = k.m, len = Math.hypot(x1 - x0, z1 - z0), ux = (x1 - x0) / len, uz = (z1 - z0) / len, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
  m.paint(WHITE);
  m.box(cx, y + 0.82, cz, len, 0.07, 0.1, ux, uz, 0);
  m.box(cx, y + 0.08, cz, len, 0.06, 0.07, ux, uz, 0);
  const gap = k.lod ? 0.6 : k.fine ? 0.16 : 0.32, n = Math.max(1, Math.round(len / gap));
  for (let i = 0; i < n; i++) { const t = (i + 0.5) / n; m.box(x0 + (x1 - x0) * t, y + 0.14, z0 + (z1 - z0) * t, 0.045, 0.68, 0.045, ux, uz, 3); }
}

function column(k: MassSite, x: number, y0: number, y1: number) {
  const m = k.m;
  m.paint(WHITE);
  if (k.lod) { m.cyl(x, y0, CZ, 0.16, 0.14, y1 - y0, k.lod > 1 ? 4 : 8, false); return; }
  m.box(x, y0, CZ, 0.4, 0.12, 0.4);
  m.cyl(x, y0 + 0.12, CZ, 0.19, 0.16, 0.1, 12, false);
  m.cyl(x, y0 + 0.22, CZ, 0.16, 0.135, y1 - y0 - 0.46, 12, false);
  m.box(x, y1 - 0.2, CZ, 0.4, 0.14, 0.3, 1, 0, 0);
  for (const s of [-1, 1]) m.box(x + s * 0.2, y1 - 0.26, CZ, 0.12, 0.18, 0.32, 1, 0, 0);
  m.box(x, y1 - 0.06, CZ, 0.5, 0.06, 0.42, 1, 0, 2);
}

function bay(k: MassSite) {
  const m = k.m, b = k.model.base, lo = b + 1.5, hi = b + 4.1, f = Z0 - BD;
  const win = k.detail.style.win;
  m.paint(WHITE);
  box(k, BX - BW, BX + BW, lo, hi, f, Z0, 0);
  if (k.lod < 2) {
    box(k, BX - BW - 0.08, BX + BW + 0.08, hi - 0.12, hi + 0.04, f - 0.1, Z0, 0);
    box(k, BX - BW - 0.05, BX + BW + 0.05, lo - 0.04, lo + 0.1, f - 0.06, Z0, 0);
    box(k, BX - BW + 0.15, BX + BW - 0.15, lo - 0.2, lo, f + 0.15, Z0, 2);
  }
  const e = edgeAB([BX + BW, f], [BX - BW, f]);
  const y0 = lo + 0.25, y1 = hi - 0.6;
  for (const [a, c, split] of [[0.22, 0.9, true], [1.15, 2.15, false], [2.4, 3.08, true]] as [number, number, boolean][]) {
    k.pane(e, a, c, y0, y1, 0.02, win, MODE.punched);
    if (k.lod === 0) {
      m.paint(WHITE);
      const t = y1 - 0.6;
      m.ebox(e, a, c, t - 0.03, t + 0.03, 0.02, 0.05, 0);
      if (split) for (let i = 1; i < 4; i++) { const s = a + ((c - a) * i) / 4; m.ebox(e, s - 0.012, s + 0.012, t, y1, 0.02, 0.04, 3); }
    }
  }
}

export default {
  id: 'osm:way/406516964',
  keepCorrections: true,
  arrange(_city, model) {
    (model.terraces ??= []).push({ at: [(X0 + X1) / 2, (Z0 + Z1) / 2], tx: 1, tz: 0, hw: (X1 - X0) / 2, hd: (Z1 - Z0) / 2 });
  },
  draw(k) {
    const L = levels(k);
    if (!L) return;
    const { y, g, n, r, ceil } = L, m = k.m;
    m.paint(BRICK); box(k, X0, X1, g - 1, y - 0.06, Z0, Z1, 3);
    m.paint(DECK); box(k, X0, X1 + 0.03, y - 0.08, y + 0.01, Z0 - 0.03, Z1, 0);
    m.paint(STEP);
    if (k.lod === 2) {
      const out = Z0 - (n - 1) * TREAD;
      m.faceTo([[SA, y, Z0], [SB, y, Z0], [SB, g, out], [SA, g, out]], 0, 1, 0);
    } else for (let i = 1; i < n; i++) box(k, SA - i * 0.06, SB + i * 0.06, g - 0.6, y - i * r, Z0 - i * TREAD, Z0 - (i - 1) * TREAD);
    for (const x of COLS) column(k, x, y, ceil - (k.lod < 2 ? 0.22 : 0));
    if (k.lod < 2) {
      rail(k, COLS[0] + 0.15, CZ, COLS[1] - 0.15, CZ, y);
      rail(k, COLS[1], CZ + 0.15, COLS[1], Z1, y);
      m.paint(WHITE);
      box(k, X0, X1 + 0.04, ceil - 0.22, ceil + 0.5, Z0 - 0.04, Z0 + 0.42, 2);
      box(k, X1 - 0.42, X1 + 0.04, ceil - 0.22, ceil + 0.5, Z0 + 0.42, Z1, 2);
      box(k, X0, X1, ceil - 0.02, ceil, Z0 + 0.42, Z1, 2);
    }
    bay(k);
  },
  collide(k) {
    const L = levels(k);
    if (!L) return;
    const { y, g, n, ceil } = L, m = k.m, out = Z0 - n * TREAD, b = k.model.base;
    box(k, X0, X1, g - 1, y, Z0, Z1);
    m.faceTo([[SA, y, Z0], [SB, y, Z0], [SB, g, out], [SA, g, out]], 0, 1, 0);
    for (const [x, s] of [[SA, -1], [SB, 1]]) m.faceTo([[x, g - 0.5, Z0], [x, y, Z0], [x, g, out], [x, g - 0.5, out]], s, 0, 0);
    box(k, COLS[0] - 0.15, X1, y, y + 0.9, CZ - 0.1, CZ + 0.1);
    box(k, COLS[1] - 0.1, X1, y, y + 0.9, CZ, Z1);
    for (const x of COLS) m.box(x, y, CZ, 0.3, ceil - y, 0.3, 1, 0, 3);
    box(k, BX - BW, BX + BW, b + 1.5, b + 4.1, Z0 - BD, Z0, 0);
  },
} satisfies Site;
