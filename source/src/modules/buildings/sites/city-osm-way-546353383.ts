import { SURF, at, edgeAB, pt2, shade, type Edge, type MassSite, type P3, type Site, type Surf, type Wall } from './_api.ts';

const paint = (c: number, s: number = SURF.plain): Surf => ({ s, c });
const WHITE = paint(0xeeeeea);
const WOOD = 0xa3a58c;
const LATTICE = 0x6e4a36;
const BRICK = paint(0xb98a5e, SURF.brick3);
const FL = 2.8;

type Q = [number, number, number];
function quad(k: MassSite, e: Edge, q: Q[], n: Q) {
  k.m.faceTo(q.map(([s, y, o]) => at(e, s, y, o)), e.tx * n[0] + e.nx * n[2], n[1], e.tz * n[0] + e.nz * n[2]);
}
const both = (k: MassSite, e: Edge, a: number, b: number, y0: number, y1: number, o: number) => {
  const q: Q[] = [[a, y0, o], [b, y0, o], [b, y1, o], [a, y1, o]];
  quad(k, e, q, [0, 0, 1]); quad(k, e, q, [0, 0, -1]);
};

function rail(k: MassSite, e: Edge, a: number, b: number, y: number, o: number) {
  const m = k.m;
  m.paint(paint(WOOD, SURF.wood));
  if (k.lod === 2) { both(k, e, a, b, y + 0.2, y + 1.05, o); return; }
  m.ebox(e, a, b, y + 0.95, y + 1.1, o - 0.06, o + 0.06);
  m.ebox(e, a, b, y - 0.05, y + 0.22, o - 0.05, o + 0.05);
  const n = Math.round((b - a) / (k.lod ? 0.36 : 0.18));
  m.paint(paint(shade(WOOD, 1.05), SURF.wood));
  for (let i = 0; i < n; i++) {
    const s = a + ((b - a) * (i + 0.5)) / n, w = k.lod ? 0.08 : 0.045;
    if (k.lod) both(k, e, s - w, s + w, y + 0.22, y + 0.95, o);
    else m.ebox(e, s - w, s + w, y + 0.22, y + 0.95, o - 0.025, o + 0.025, 3);
  }
}

function lattice(k: MassSite, e: Edge, len: number, y: number) {
  const m = k.m, h = 1.7;
  m.paint(paint(shade(LATTICE, 0.7))).ebox(e, 0, len, y, y + h, -0.02, 0.02, 3);
  if (k.lod > 0) return;
  m.paint(paint(shade(LATTICE, 1.15), SURF.wood));
  const n = Math.max(1, Math.round(len / 1.2));
  for (let i = 0; i <= n; i++) { const s = (len * i) / n; m.ebox(e, s - 0.05, s + 0.05, y - 0.2, y + h, -0.05, 0.05, 3); }
  m.ebox(e, -0.05, len + 0.05, y + h - 0.08, y + h + 0.02, -0.06, 0.06);
  m.ebox(e, 0, len, y + 0.05, y + 0.15, -0.05, 0.05, 3);
  m.paint(paint(shade(LATTICE, 1.3)));
  const lo = y + 0.15, hi = y + h - 0.08, H = hi - lo;
  for (const d of [1, -1]) for (let t = -H; t < len; t += 0.22) {
    const t0 = Math.max(0, -t), t1 = Math.min(H, len - t);
    if (t1 - t0 < 0.05) continue;
    const p = (u: number, w: number, o: number): Q => [d > 0 ? t + u + w : len - t - u - w, lo + u, o];
    for (const o of [0.03, -0.03]) quad(k, e, [p(t0, 0, o), p(t0, 0.07, o), p(t1, 0.07, o), p(t1, 0, o)], [0, 0, o]);
  }
}

const FRONT = edgeAB([-648.5, -890.9], [-636.8, -890.9]);
const SA = 2.2, SB = 5.5, SD = 1.4;

function stack(k: MassSite, wall: Surf) {
  const e = FRONT, m = k.m, y = k.model.base, top = y + 3 * FL - 0.45, near = k.lod === 0;
  const g = k.groundY(...pt2(e, (SA + SB) / 2, SD));
  m.paint(wall);
  m.ebox(e, SA, SA + 0.15, y + FL - 0.25, top, 0, SD); m.ebox(e, SB - 0.15, SB, y + FL - 0.25, top, 0, SD);
  m.paint(WHITE);
  m.ebox(e, SA - 0.02, SA + 0.17, y + FL - 0.25, top, SD - 0.1, SD + 0.02, 3); m.ebox(e, SB - 0.17, SB + 0.02, y + FL - 0.25, top, SD - 0.1, SD + 0.02, 3);
  m.ebox(e, SA - 0.1, SB + 0.1, top, top + 0.22, 0, SD + 0.2);
  m.paint(paint(0x74767a, SURF.shingle));
  quad(k, e, [[SA - 0.1, top + 0.23, SD + 0.2], [SB + 0.1, top + 0.23, SD + 0.2], [SB + 0.1, top + 0.4, 0], [SA - 0.1, top + 0.4, 0]], [0, 1, 0.1]);
  for (const f of [1, 2]) {
    const d = y + f * FL;
    m.paint(paint(shade(WOOD, 0.75), SURF.wood)).ebox(e, SA + 0.15, SB - 0.15, d - 0.2, d, 0, SD - 0.05);
    rail(k, e, SA + 0.15, SB - 0.15, d, SD - 0.08);
    if (near) {
      m.paint(paint(shade(WOOD, 0.85), SURF.wood));
      for (let s = SA + 0.4; s < SB - 0.3; s += 0.4) m.ebox(e, s - 0.03, s + 0.03, d - 0.36, d - 0.2, 0, SD - 0.02);
    }
  }
  m.paint(paint(0xa8a49c, SURF.concrete)).ebox(e, SA, SB, g - 0.3, g + 0.08, 0, SD + 0.1, 1);
  lattice(k, edgeAB(pt2(e, SA, SD), pt2(e, SB, SD)), SB - SA, g + 0.05);
  lattice(k, edgeAB(pt2(e, SA, 0), pt2(e, SA, SD)), SD, g + 0.05);
  if (near) m.paint(WHITE).ebox(e, SA + 0.02, SA + 0.12, g, y + FL - 0.2, SD + 0.06, SD + 0.14, 3);
}

function sideBalconies(k: MassSite) {
  const e = edgeAB([-634.1, -896.9], [-634.1, -903.3]), y = k.model.base, a = 1.7, b = 4.7, D = 1.3;
  for (const f of [1, 2]) {
    const d = y + f * FL;
    k.m.paint(paint(shade(WOOD, 0.75), SURF.wood)).ebox(e, a, b, d - 0.2, d, 0, D);
    rail(k, e, a, b, d, D - 0.05);
    if (k.lod < 2) for (const s of [a + 0.05, b - 0.05]) rail(k, edgeAB(pt2(e, s, 0), pt2(e, s, D)), 0, D - 0.1, d, 0);
  }
}

function strips(k: MassSite, w: Wall) {
  const m = k.m, near = k.lod === 0;
  for (const p of w.fit?.panels ?? []) {
    if (!p.win || p.win.w > 1.2) continue;
    const e = p.depth ? edgeAB(pt2(w.e, 0, p.depth), pt2(w.e, w.e.len, p.depth)) : w.e;
    const c = p.a + p.bw / 2, hw = p.win.w / 2, { sill, h, floorH } = p.win;
    const lo = p.base + sill, hi = p.base + (p.rows - 1) * floorH + sill + h;
    const put = (a: number, b: number, y0: number, y1: number, d: number) => (near ? m.relief(e, a, b, y0, y1, d) : m.wall(e, a, b, y0, y1, a, y0, d));
    m.paint(BRICK);
    for (let r = 0; r < p.rows - 1; r++) put(c - hw, c + hw, lo + r * floorH + h, lo + (r + 1) * floorH, 0.03);
    if (!p.depth) put(c - hw, c + hw, p.base - 0.3, lo, 0.03);
    m.paint(WHITE);
    const foot = p.depth ? lo - 0.1 : p.base - 0.3;
    put(c - hw - 0.14, c - hw, foot, hi + 0.12, 0.07); put(c + hw, c + hw + 0.14, foot, hi + 0.12, 0.07);
    put(c - hw, c + hw, hi, hi + 0.12, 0.07);
    if (p.depth) {
      m.paint(WHITE);
      for (const s of [p.s0, p.s1 - 0.14]) m.ebox(w.e, s - 0.02, s + 0.16, p.y0, p.y1, p.depth - 0.14, p.depth + 0.02, 3);
      m.ebox(w.e, p.s0 - 0.1, p.s1 + 0.1, p.y1, p.y1 + 0.2, 0, p.depth + 0.15);
    }
  }
}

function roofAt(faces: P3[][], x: number, z: number) {
  for (const f of faces) for (let i = 1; i < f.length - 1; i++) {
    const [a, b, c] = [f[0], f[i], f[i + 1]], det = (b[2] - c[2]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[2] - c[2]);
    if (Math.abs(det) < 1e-6) continue;
    const u = ((b[2] - c[2]) * (x - c[0]) + (c[0] - b[0]) * (z - c[2])) / det, v = ((c[2] - a[2]) * (x - c[0]) + (a[0] - c[0]) * (z - c[2])) / det;
    if (u >= 0 && v >= 0 && u + v <= 1) return u * a[1] + v * b[1] + (1 - u - v) * c[1];
  }
  return NaN;
}

export default {
  id: 'osm:way/546353383',
  keepCorrections: true,
  draw(k) {
    const part = k.mass.part, wall = k.detail.style.wall;
    if (part === 0) stack(k, wall);
    if (part === 2) sideBalconies(k);
    if (k.lod === 2) return;
    for (const w of k.detail.walls) {
      strips(k, w);
    }
    if (part === 0) {
      k.m.paint(WHITE);
      for (const x of [-648.5, -636.8]) k.m.box(x, k.model.base - 0.3, -890.9, 0.16, k.mass.y1 - k.model.base, 0.16, 1, 0, 3);
    }
    if (part === 2) for (const x of [-644.5, -640.5, -636.8]) for (const z of [-902.2, -901.0, -899.8]) {
      const hit = roofAt(k.detail.roof.faces, x, z), y = Number.isNaN(hit) ? k.mass.y1 + 2 * (1 - Math.abs(x + 641.3) / 7.2) : hit;
      k.m.paint(paint(0xb4b5b0, SURF.metal)).box(x, y - 0.2, z, 0.7, 0.85, 0.7);
      if (k.lod === 0) k.m.paint(paint(0x3a3b3c)).box(x, y + 0.65, z, 0.5, 0.02, 0.5);
    }
  },
  collide(k) {
    if (k.mass.part !== 0) return;
    const y = k.model.base;
    k.m.ebox(FRONT, SA, SB, y - 0.5, y + 1.7, SD - 0.05, SD + 0.05, 3);
    k.m.ebox(FRONT, SA - 0.05, SA + 0.05, y - 0.5, y + 1.7, 0, SD, 3);
  },
} satisfies Site;
