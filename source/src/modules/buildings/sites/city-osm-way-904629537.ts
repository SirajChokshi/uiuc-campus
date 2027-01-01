import { SURF, type MassSite, type P3, type Site } from './_api.ts';

const WHITE = { s: SURF.plain, c: 0xf1efe8 };
const SKIRT = { s: SURF.plain, c: 0xdcdad4 };
const DECK = { s: SURF.wood, c: 0x7a6656 };
const BLUE = { s: SURF.plain, c: 0x1f2f5a };
const SHINGLE = { s: SURF.shingle, c: 0x5e5d63 };

const X0 = 1140.3, X1 = 1142.8, Z0 = -273.6, Z1 = -271.3;
const S0 = 1140.4, S1 = 1141.6;

function porch(k: MassSite) {
  const o = k.doors[0];
  if (!o) return;
  const m = k.m, y = o.ground + o.rise, g = k.groundY((S0 + S1) / 2, Z1 + 1.2), top = k.mass.y1;
  const box = (a: number, b: number, c: number, d: number, lo: number, hi: number) => m.box((a + b) / 2, lo, (c + d) / 2, b - a, hi - lo, d - c);
  m.paint(SKIRT); box(X0, X1 - 0.02, Z0, Z1 - 0.02, g - 0.4, y - 0.08);
  m.paint(DECK); box(X0, X1, Z0, Z1, y - 0.08, y);
  const n = Math.max(2, Math.round((y - g) / 0.17)), run = 0.28;
  if (k.col) {
    m.faceTo([[S0, y, Z1], [S1, y, Z1], [S1, g, Z1 + n * run], [S0, g, Z1 + n * run]], 0, 1, 0.5);
  } else {
    for (let i = 1; i < n; i++) box(S0, S1, Z1 + (i - 1) * run, Z1 + i * run, g - 0.3, y - ((y - g) * i) / n);
  }
  const px = X1 - 0.14, pz = Z1 - 0.14;
  m.paint(WHITE); box(px - 0.09, px + 0.09, pz - 0.09, pz + 0.09, y, top);
  const rail = (ax: number, az: number, bx: number, bz: number) => {
    if (k.col) { m.faceTo([[ax, y, az], [bx, y, bz], [bx, y + 0.95, bz], [ax, y + 0.95, az]], bz - az, 0, ax - bx); return; }
    m.beam([ax, y + 0.9, az], [bx, y + 0.9, bz], 0.08);
    m.beam([ax, y + 0.12, az], [bx, y + 0.12, bz], 0.06);
    if (k.lod) return;
    const c = Math.round(Math.hypot(bx - ax, bz - az) / 0.16);
    for (let i = 1; i < c; i++) { const x = ax + ((bx - ax) * i) / c, z = az + ((bz - az) * i) / c; box(x - 0.02, x + 0.02, z - 0.02, z + 0.02, y + 0.12, y + 0.9); }
  };
  rail(S1, pz, px, pz); rail(px, Z0, px, pz);
  if (k.col || k.lod === 2) return;
  for (const x of [S0 + 0.04, S1 - 0.04]) {
    const zf = Z1 + (n - 1) * run;
    box(x - 0.06, x + 0.06, pz - 0.06, pz + 0.06, y, y + 1.0);
    box(x - 0.06, x + 0.06, zf - 0.06, zf + 0.06, g, g + 1.05);
    m.beam([x, y + 0.9, pz], [x, g + 0.95, zf], 0.07);
  }
  box(X0, X1 + 0.01, Z1 - 0.25, Z1 + 0.01, top - 0.12, top + 0.12);
  box(X1 - 0.25, X1 + 0.01, Z0, Z1 - 0.25, top - 0.12, top + 0.12);
}

function oval(k: MassSite, cx: number, cy: number, z: number, rx: number, ry: number) {
  const pts: P3[] = [];
  for (let i = 0; i < 16; i++) { const a = (i / 16) * Math.PI * 2; pts.push([cx + Math.cos(a) * rx, cy + Math.sin(a) * ry, z]); }
  k.m.faceTo(pts, 0, 0, 1);
}

export default {
  id: 'osm:way/904629537',
  keepCorrections: true,
  draw(k) {
    if (k.mass.part === 1) {
      porch(k);
      if (k.lod < 2) {
        const m = k.m, y0 = k.mass.y0, y1 = k.mass.y1;
        m.paint(WHITE);
        for (const x of [1137.9 - 0.7, 1137.9 + 0.7]) m.box(x, y0 + 1.05, Z1 + 0.04, 0.3, 1.8, 0.08);
        m.paint(WHITE); oval(k, 1139.45, y0 + 2.35, Z1 + 0.04, 0.5, 0.34);
        m.paint(BLUE); oval(k, 1139.45, y0 + 2.35, Z1 + 0.06, 0.46, 0.3);
        if (!k.lod) { m.paint(WHITE); for (const [dy, w] of [[0.1, 0.6], [-0.02, 0.4], [-0.13, 0.3]]) m.box(1139.45, y0 + 2.35 + dy, Z1 + 0.07, w, 0.04, 0.01); }
      }
    }
    if (k.mass.part === 2) {
      const e = k.mass.y1, r = e + 3.4, z0 = -275.3, z1 = -278.9;
      k.m.paint(SHINGLE).faceTo([[1135.8, e, z0], [1139.3, r, z0], [1139.3, r, z1], [1135.8, e, z1]], -1, 1, 0);
      k.m.faceTo([[X1, e, z0], [1139.3, r, z0], [1139.3, r, z1], [X1, e, z1]], 1, 1, 0);
    }
    if (k.mass.part === 2 && k.lod < 2) {
      const y = k.mass.y1 - 0.1;
      for (const [x, d] of [[1135.8, 1], [X1, -1]]) {
        const a = x - d * 0.3, b = x + d * 0.85, zf = Z1 + 0.32;
        k.m.paint(WHITE).box((a + b) / 2, y - 0.22, Z1 + 0.12, Math.abs(b - a), 0.22, 0.4, 1, 0, 0);
        k.m.paint(SHINGLE).faceTo([[a, y, zf], [b, y, zf], [b - d * 0.2, y + 0.28, Z1], [a + d * 0.2, y + 0.28, Z1]], 0, 1, 1);
        k.m.faceTo([[b, y, zf], [b, y, Z1], [b - d * 0.2, y + 0.28, Z1]], d, 1, 0);
        k.m.faceTo([[a, y, zf], [a, y, Z1], [a + d * 0.2, y + 0.28, Z1]], -d, 1, 0);
      }
    }
  },
  collide(k) { if (k.mass.part === 1) porch(k); },
} satisfies Site;
