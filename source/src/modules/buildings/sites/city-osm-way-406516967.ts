import { SURF, at, edgeAB, type Edge, type MassSite, type P3, type Site, type Surf } from './_api.ts';

const X0 = 1352.9, X1 = 1360.9, Z0 = 195.2, Z1 = 197.5, CX = 1356.9, CEIL = 6.1;
const POSTS = [X0 + 0.12, CX - 1.3, CX + 1.3, X1 - 0.12], PZ = Z1 - 0.12, TREAD = 0.34, SW = 1.15;
const CREAM: Surf = { s: SURF.plain, c: 0xeee8d2 };
const GREEN: Surf = { s: SURF.plain, c: 0x2f6f5c };
const SKIRT: Surf = { s: SURF.plain, c: 0x2c4a40 };
const DECK: Surf = { s: SURF.wood, c: 0x6f7a74 };
const STEP: Surf = { s: SURF.concrete, c: 0xa8a49c };
const LEAF: Surf = { s: SURF.plain, c: 0xd9d2b8 };
const GLASS: Surf = { s: SURF.glass, c: 0x4a5558 };
const DARK: Surf = { s: SURF.plain, c: 0x2a2a28 };

function box(k: MassSite, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, open = 1, far = 'wesntb') {
  const m = k.m;
  if (!k.lod || k.col) return m.box((x0 + x1) / 2, y0, (z0 + z1) / 2, x1 - x0, y1 - y0, z1 - z0, 1, 0, open);
  if (far.includes('w')) m.faceTo([[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]], -1, 0, 0);
  if (far.includes('e')) m.faceTo([[x1, y0, z0], [x1, y0, z1], [x1, y1, z1], [x1, y1, z0]], 1, 0, 0);
  if (far.includes('n')) m.faceTo([[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0]], 0, 0, -1);
  if (far.includes('s')) m.faceTo([[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], 0, 0, 1);
  if (far.includes('t')) m.faceTo([[x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]], 0, 1, 0);
  if (far.includes('b')) m.faceTo([[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]], 0, -1, 0);
}

function levels(k: MassSite) {
  const o = k.doors[0];
  if (!o || k.mass.part !== 0) return undefined;
  const y = o.ground + o.rise, g = Math.min(o.ground, k.groundY(CX, Z1 + 1), y - 0.2);
  const n = Math.max(2, Math.ceil((y - g) / 0.18));
  return { y, g, n, r: (y - g) / n, up: k.model.base + 3.5, ceil: k.model.base + CEIL };
}

function rail(k: MassSite, x0: number, z0: number, x1: number, z1: number, y: number, nx: number, nz: number, h = 0.9) {
  const m = k.m, len = Math.hypot(x1 - x0, z1 - z0), ux = (x1 - x0) / len, uz = (z1 - z0) / len, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
  m.paint(GREEN);
  const strip = (a: number, b: number, lo: number, hi: number, both: boolean) => {
    const p: P3[] = [[x0 + ux * a, y + lo, z0 + uz * a], [x0 + ux * b, y + lo, z0 + uz * b], [x0 + ux * b, y + hi, z0 + uz * b], [x0 + ux * a, y + hi, z0 + uz * a]];
    m.faceTo(p, nx, 0, nz);
    if (both) m.faceTo(p, -nx, 0, -nz);
  };
  if (k.lod) {
    strip(0, len, h - 0.09, h, k.lod === 1);
    if (k.lod > 1) return;
    strip(0, len, 0.08, 0.15, true);
    const n = Math.max(1, Math.round(len / 1.2));
    for (let i = 0; i < n; i++) { const t = ((i + 0.5) / n) * len; strip(t - 0.03, t + 0.03, 0.15, h - 0.09, true); }
    return;
  }
  m.box(cx, y + h - 0.07, cz, len, 0.07, 0.11, ux, uz, 0);
  m.box(cx, y + 0.08, cz, len, 0.06, 0.07, ux, uz, 0);
  const n = Math.max(1, Math.round(len / (k.close ? 0.17 : 0.34)));
  for (let i = 0; i < n; i++) {
    const t = ((i + 0.5) / n) * len;
    if (k.close) m.box(x0 + ux * t, y + 0.14, z0 + uz * t, 0.04, h - 0.21, 0.04, ux, uz, 3);
    else strip(t - 0.025, t + 0.025, 0.14, h - 0.07, true);
  }
}

const facing = (x: number, z: number, nx: number, nz: number): Edge => edgeAB([x, z], [x + nz, z - nx]);

function door(k: MassSite, e: Edge, y: number, w: number, h: number) {
  const m = k.m, a = w / 2, near = k.lod === 0;
  const R = (s0: number, s1: number, y0: number, y1: number, d: number) => (near ? m.relief(e, s0, s1, y0, y1, d) : m.wall(e, s0, s1, y0, y1, 0, 0, d));
  m.paint(GREEN); R(-a - 0.1, a + 0.1, y, y + h + 0.12, 0.04);
  m.paint(LEAF); R(-a, a, y, y + h, 0.07);
  m.paint(GLASS); m.wall(e, -a + 0.14, a - 0.14, y + 0.85, y + h - 0.15, 0, 0, 0.08);
  if (!near) return;
  m.paint(LEAF);
  for (const s of [-1, 1]) m.wall(e, (s * (a - 0.14)) / 3 - 0.015, (s * (a - 0.14)) / 3 + 0.015, y + 0.85, y + h - 0.15, 0, 0, 0.09);
  for (let i = 1; i < 4; i++) { const v = y + 0.85 + ((h - 1.0) * i) / 4; m.wall(e, -a + 0.14, a - 0.14, v - 0.015, v + 0.015, 0, 0, 0.092); }
  m.paint(GREEN); m.relief(e, -a - 0.14, a + 0.14, y + h + 0.1, y + h + 0.2, 0.08);
  m.paint(DARK); m.ebox(e, a - 0.1, a - 0.06, y + 0.95, y + 1.0, 0.07, 0.13, 0);
}

function number(k: MassSite, e: Edge, y: number, o: number) {
  const seg: Record<string, number[]> = { a: [0, 1, 1, 1], b: [1, 0.5, 1, 1], c: [1, 0, 1, 0.5], d: [0, 0, 1, 0], e: [0, 0, 0, 0.5], f: [0, 0.5, 0, 1], g: [0, 0.5, 1, 0.5] };
  const W = 0.07, H = 0.13, t = 0.011;
  k.m.paint(DARK);
  ['abcdg', 'bc', 'abcdef'].forEach((d, i) => {
    const x = -0.15 + i * 0.115;
    for (const c of d) { const [p, q, r, s] = seg[c]; k.m.wall(e, x + p * W - t, x + r * W + t, y + q * H - t, y + s * H + t, 0, 0, o); }
  });
}

export default {
  id: 'osm:way/406516967',
  keepCorrections: true,
  style(st, { mass }) { if (mass.part === 0) st.plinth = SKIRT; },
  arrange(_city, model) {
    (model.terraces ??= []).push({ at: [CX, (Z0 + Z1) / 2], tx: 1, tz: 0, hw: (X1 - X0) / 2, hd: (Z1 - Z0) / 2 });
  },
  draw(k) {
    const L = levels(k);
    if (!L) return;
    const { y, g, n, r, up, ceil } = L, m = k.m, near = k.lod === 0, beam = up - 0.5;
    if (k.lod > 1) { m.paint(CREAM); box(k, X0, X1, g - 1, y, Z0, Z1, 2, 'wes'); }
    else {
      m.paint(SKIRT); box(k, X0 + 0.25, X1 - 0.25, g - 1, y - 0.2, Z0, Z1 - 0.25, 3, 'wes');
      m.paint(CREAM); box(k, X0, X1, y - 0.22, y - 0.03, Z0, Z1, 2, 'wes');
    }
    m.paint(DECK); box(k, X0, X1, y - 0.03, y + 0.01, Z0, Z1, 1, 't');
    m.paint(STEP);
    if (k.lod > 1) m.faceTo([[CX - SW, y, Z1], [CX + SW, y, Z1], [CX + SW, g, Z1 + (n - 1) * TREAD], [CX - SW, g, Z1 + (n - 1) * TREAD]], 0, 1, 1);
    else for (let i = 1; i < n; i++) box(k, CX - SW, CX + SW, g - 0.6, y - i * r, Z1 + (i - 1) * TREAD, Z1 + i * TREAD, 1, 'west');

    if (k.lod < 2) {
      const a = Z1 + (n - 1) * TREAD - 0.05, b = 206.0, G = (x: number, z: number): P3 => [x, k.groundY(x, z) + 0.05, z];
      m.paint(STEP);
      for (let i = 0; i < 6; i++) { const p = a + ((b - a) * i) / 6, q = a + ((b - a) * (i + 1)) / 6; m.faceTo([G(CX - 0.8, p), G(CX + 0.8, p), G(CX + 0.8, q), G(CX - 0.8, q)], 0, 1, 0); }
    }
    m.paint(CREAM);
    if (k.lod > 1) box(k, X0, X1, beam, up, Z0, Z1, 2, 'wes');
    else box(k, X0, X1, beam, up - 0.2, Z0, Z1, 2, 'wesb');
    if (k.lod < 2) box(k, X0 - 0.12, X1 + 0.12, up - 0.2, up - 0.04, Z0, Z1 + 0.12, 2, 'wesb');
    if (near) {
      box(k, X0 - 0.05, X1 + 0.05, up - 0.27, up - 0.2, Z0, Z1 + 0.05, 2);
      box(k, X0 - 0.03, X1 + 0.03, beam - 0.04, beam + 0.03, Z0, Z1 + 0.03, 0);
      number(k, facing(CX, Z1, 0, 1), beam + 0.07, 0.012);
    }
    m.paint(DECK); box(k, X0 - 0.12, X1 + 0.12, up - 0.04, up, Z0, Z1 + 0.12, 1, 't');

    m.paint(CREAM);
    for (const x of POSTS) {
      box(k, x - 0.1, x + 0.1, y, beam, PZ - 0.1, PZ + 0.1, 3, k.lod > 1 ? 's' : 'wesn');
      if (near) { box(k, x - 0.13, x + 0.13, y, y + 0.18, PZ - 0.13, PZ + 0.13); box(k, x - 0.13, x + 0.13, beam - 0.16, beam, PZ - 0.13, PZ + 0.13, 2); }
    }
    if (k.lod < 2) box(k, X0, X1, ceil - 0.25, ceil, Z0, Z0 + 0.04, 3, 's');

    rail(k, POSTS[0] + 0.1, PZ, POSTS[1] - 0.1, PZ, y, 0, 1, 0.85);
    rail(k, POSTS[2] + 0.1, PZ, POSTS[3] - 0.1, PZ, y, 0, 1, 0.85);
    if (k.lod < 2) { rail(k, POSTS[0], Z0, POSTS[0], PZ - 0.1, y, -1, 0, 0.85); rail(k, POSTS[3], Z0, POSTS[3], PZ - 0.1, y, 1, 0, 0.85); }
    rail(k, POSTS[0], PZ, POSTS[3], PZ, up, 0, 1, 0.95);
    rail(k, POSTS[0], Z0, POSTS[0], PZ, up, -1, 0, 0.95);
    rail(k, POSTS[3], Z0, POSTS[3], PZ, up, 1, 0, 0.95);
    if (k.lod > 1) return;
    m.paint(GREEN);
    for (let i = 0; i <= 5; i++) { const x = POSTS[0] + ((POSTS[3] - POSTS[0]) * i) / 5; box(k, x - 0.06, x + 0.06, up, up + 1.05, PZ - 0.06, PZ + 0.06, 1, 'wes'); }
    for (const x of [POSTS[0], POSTS[3]]) box(k, x - 0.06, x + 0.06, up, up + 1.05, (Z0 + PZ) / 2 - 0.06, (Z0 + PZ) / 2 + 0.06, 1, 'wesn');

    door(k, facing(CX, Z0, 0, 1), up, 0.95, 2.05);
    const o = k.doors[0], e = facing(CX, Z0, 0, 1), hw = o.w / 2;
    m.paint(GREEN);
    for (const [a, b, lo, hi] of [[-hw - 0.12, -hw, y, y + o.h], [hw, hw + 0.12, y, y + o.h], [-hw - 0.16, hw + 0.16, y + o.h, y + o.h + 0.16]]) {
      if (near) m.relief(e, a, b, lo, hi, 0.08); else m.wall(e, a, b, lo, hi, 0, 0, 0.08);
    }
    if (near) { m.paint({ s: SURF.lamp, c: 0xe8dcc0 }); const [lx, , lz] = at(e, 0, 0, 0.12); m.box(lx, y + o.h + 0.2, lz, 0.12, 0.14, 0.12, 1, 0, 0); }

    const dz = 191.0, dy = y - 0.3;
    door(k, facing(X0, dz, -1, 0), dy, 0.9, 2.05);
    m.paint(STEP); box(k, X0 - 0.6, X0, g - 0.6, dy, dz - 0.7, dz + 0.7, 1, 'wnst');

    if (near) {
      m.paint(CREAM);
      for (const w of k.detail.walls) if (!w.ring) {
        m.relief(w.e, -0.03, 0.14, k.model.base + 0.5, ceil, 0.03);
        m.relief(w.e, w.e.len - 0.14, w.e.len + 0.03, k.model.base + 0.5, ceil, 0.03);
      }
    }
  },
  collide(k) {
    const L = levels(k);
    if (!L) return;
    const { y, g, n } = L, m = k.m, out = Z1 + n * TREAD, a = CX - SW, b = CX + SW;
    box(k, X0, X1, g - 1, y, Z0, Z1);
    m.faceTo([[a, y, Z1], [b, y, Z1], [b, g, out], [a, g, out]], 0, 1, 0);
    for (const [x, s] of [[a, -1], [b, 1]]) m.faceTo([[x, g - 0.5, Z1], [x, y, Z1], [x, g, out], [x, g - 0.5, out]], s, 0, 0);
    box(k, X0, a, y, y + 0.9, PZ - 0.08, PZ + 0.08); box(k, b, X1, y, y + 0.9, PZ - 0.08, PZ + 0.08);
    for (const x of [POSTS[0], POSTS[3]]) box(k, x - 0.08, x + 0.08, y, y + 0.9, Z0, PZ);
    for (const x of POSTS) m.box(x, y, PZ, 0.2, L.up - y, 0.2, 1, 0, 3);
  },
} satisfies Site;
