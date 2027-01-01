
import { board, lettering, shape, stand } from '../realism/mf-craft-signs.ts';
import { SURF, edgeAB, type MassSite, type P3, type Site, type Surf, type XZ } from './_api.ts';

const CX = -1579.35, CZ = 1429.15, A = 18.4, C = 8.95, T = 0.2 / 36.8;
const G = 13.0, I = 5.8, CUT = 11.5, PITCH = 0.68, LOW = 0.85, EAVE = 2.6, RIDGE = 6.5, OVER = 0.6;
const WALL: Surf = { s: SURF.siding, c: 0x45413e };
const TRIM: Surf = { s: SURF.plain, c: 0x34312f };
const SASH: Surf = { s: SURF.plain, c: 0x2c2624 };
const PALE: Surf = { s: SURF.plain, c: 0xb3ab9f };
const CONCRETE: Surf = { s: SURF.concrete, c: 0xa8a296 };
const CURB: Surf = { s: SURF.concrete, c: 0xb8b3a8 };
const CABINET: Surf = { s: SURF.plain, c: 0x6f7a76 };
const PANEL: Surf = { s: SURF.plain, c: 0xe4e2dc };
const DARK: Surf = { s: SURF.glass, c: 0x2e3a40 };

const xz = (a: number, c: number): XZ => [CX + a - c * T, CZ + c + a * T];
const hip = (a: number, c: number) => PITCH * Math.min(A - Math.abs(a), C - Math.abs(c));
const low = (c: number) => (LOW * (C - Math.abs(c))) / (C - I);
const gable = (c: number) => RIDGE - ((RIDGE - EAVE) * Math.abs(c)) / I;
const P = (y: number, a: number, c: number, h: number): P3 => { const [x, z] = xz(a, c); return [x, y + h, z]; };

function roof(k: MassSite) {
  const m = k.m, y = k.mass.y1, sh = k.detail.style.roof;
  const H = (a: number, c: number) => P(y, a, c, hip(a, c));
  const up = (pts: P3[]) => m.paint(sh).faceTo(pts, 0, 1, 0);
  const side = (pts: P3[], da: number, dc: number, s = WALL) => m.paint(s).faceTo(pts, da, 0, dc);
  for (const s of [-1, 1]) {
    up([H(s * A, -C), H(s * A, C), H(s * G, C - (A - G)), H(s * G, (A - G) - C)]);
    for (const t of [-1, 1]) {
      up([H(s * A, t * C), H(s * CUT, t * C), H(s * CUT, t * I), H(s * G, t * I), H(s * G, t * (C - (A - G)))]);
      side([P(y, s * CUT, t * C, 0), P(y, s * CUT, t * I, low(I)), H(s * CUT, t * I)], -s, 0);
    }
    side([P(y, s * G, -I, 0), P(y, s * G, I, 0), P(y, s * G, I, EAVE), P(y, s * G, 0, RIDGE), P(y, s * G, -I, EAVE)], s, 0);
  }
  for (const t of [-1, 1]) {
    up([P(y, -CUT, t * C, 0), P(y, CUT, t * C, 0), P(y, CUT, t * I, LOW), P(y, -CUT, t * I, LOW)]);
    side([P(y, -G, t * I, 0), P(y, G, t * I, 0), P(y, G, t * I, EAVE), P(y, -G, t * I, EAVE)], 0, t);
    const o = k.lod === 2 ? 0 : 0.3, e = I + o;
    up([P(y, -G - o, t * e, gable(e)), P(y, G + o, t * e, gable(e)), P(y, G + o, 0, RIDGE), P(y, -G - o, 0, RIDGE)]);
    if (k.lod === 0) {
      m.paint(WALL).faceTo([P(y, -G - o, t * e, gable(e) - 0.15), P(y, G + o, t * e, gable(e) - 0.15), P(y, G + o, t * I, EAVE - 0.15), P(y, -G - o, t * I, EAVE - 0.15)], 0, -1, 0);
      side([P(y, -G - o, t * e, gable(e)), P(y, G + o, t * e, gable(e)), P(y, G + o, t * e, gable(e) - 0.15), P(y, -G - o, t * e, gable(e) - 0.15)], 0, t, TRIM);
      for (const s of [-1, 1]) side([P(y, s * (G + o), t * e, gable(e)), P(y, s * (G + o), 0, RIDGE), P(y, s * (G + o), 0, RIDGE - 0.2), P(y, s * (G + o), t * e, gable(e) - 0.2)], s, 0, TRIM);
    }
  }
  const drop = -0.25;
  const ring: [number, number][] = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
  for (let i = 0; i < 4; i++) {
    const [a0, c0] = ring[i], [a1, c1] = ring[(i + 1) % 4];
    const q = [P(y, a0 * A, c0 * C, 0), P(y, a1 * A, c1 * C, 0), P(y, a1 * (A + OVER), c1 * (C + OVER), drop), P(y, a0 * (A + OVER), c0 * (C + OVER), drop)];
    up(q);
    if (k.lod === 2) continue;
    const dn = q.map((p): P3 => [p[0], p[1] - 0.18, p[2]]);
    m.paint(WALL).faceTo(dn, 0, -1, 0);
    side([q[3], q[2], dn[2], dn[3]], (a0 + a1) / 2, (c0 + c1) / 2, TRIM);
  }
}

function band(k: MassSite) {
  const y = k.mass.y1, e = edgeAB(xz(CUT, -I), xz(-CUT, -I)), m = k.m;
  const y0 = y + LOW + 0.3, y1 = y + EAVE - 0.3;
  if (k.lod === 2) { m.paint(DARK).wall(e, 0.4, e.len - 0.4, y0, y1, 0, 0, 0.05); return; }
  const win = { ...k.detail.style.win, frame: SASH.c };
  const n = 9, w = e.len / n;
  m.paint(PALE).wall(e, 0.1, e.len - 0.1, y0 - 0.1, y1 + 0.1, 0, 0, 0.03);
  for (let i = 0; i < n; i++) k.pane(e, i * w + 0.15, (i + 1) * w - 0.15, y0, y1, 0.06, win);
  if (!k.lod) m.paint(TRIM).ebox(e, 0.05, e.len - 0.05, y0 - 0.18, y0 - 0.1, 0, 0.12);
}

const ZN = 1413.4, ZR = 1415.8, XW = -1616.8, XR = -1613.8, ZS = 1442.4, ZQ = 1439.6, XE = -1549.2;
const EDGE: XZ[] = [
  [XW, ZQ], [XR, ZQ], [-1611.5, ZQ], [-1611.5, ZS], [-1604.6, ZS], [-1604.6, 1438.6], [-1597.4, 1438.6], [-1597.4, 1420.8],
  [-1561.2, 1420.8], [-1561.2, 1437.4], [-1558.8, 1436.2], [-1558.4, 1433.0], [-1553.2, 1432.8], [-1551.2, 1431.8], [XE, 1430.4],
];

function stops(a: number, b: number, cell: number, keep: number[] = []) {
  const at = [a, ...keep.filter((v) => v > a + 0.3 && v < b - 0.3), b], out = [a];
  for (let i = 0; i + 1 < at.length; i++) {
    const n = Math.max(1, Math.ceil((at[i + 1] - at[i]) / cell - 0.15));
    for (let j = 1; j <= n; j++) out.push(at[i] + ((at[i + 1] - at[i]) * j) / n);
  }
  return out;
}

function grounds(k: MassSite) {
  const m = k.m, cell = k.lod ? 30 : 4.5, up = k.lod ? 0.24 : 0.18;
  const ease = (d: number, r: number) => Math.min(1, Math.max(0, d / r));
  const Q = (x: number, z: number, h = 0): P3 => {
    const t = Math.min(ease(z - ZN, ZR - ZN), ease(x - XW, XR - XW), ease(ZS - z, ZS - ZQ));
    return [x, k.groundY(x, z) + 0.03 + (up - 0.03) * t + h, z];
  };
  const lay = (p: P3[]) => {
    const i = p.map(([x, y, z]) => m.v(x, y, z, 0, 1, 0, x, -z));
    const turn = (p[1][2] - p[0][2]) * (p[2][0] - p[0][0]) - (p[1][0] - p[0][0]) * (p[2][2] - p[0][2]);
    for (let j = 1; j + 1 < i.length; j++) if (turn > 0) m.tri(i[0], i[j], i[j + 1]); else m.tri(i[0], i[j + 1], i[j]);
  };
  const rows = stops(ZN, ZS, cell, k.lod ? [ZR] : [ZR, ZQ]);
  const strip = (xa: number, za: number, xb: number, zb: number, z0 = ZN) => {
    const cuts = [z0, ...rows.filter((z) => z > z0 + 0.3 && z < Math.max(za, zb) - 0.3)];
    for (let j = 0; j < cuts.length; j++) {
      const t = cuts[j], u = cuts[j + 1] ?? Infinity;
      const a0 = Math.min(t, za), b0 = Math.min(t, zb), a1 = Math.min(u, za), b1 = Math.min(u, zb);
      if (a1 - a0 < 0.01 && b1 - b0 < 0.01) continue;
      if (a1 - a0 < 0.01) lay([Q(xa, a0), Q(xb, b0), Q(xb, b1)]);
      else if (b1 - b0 < 0.01) lay([Q(xa, a0), Q(xb, b0), Q(xa, a1)]);
      else lay([Q(xa, a0), Q(xb, b0), Q(xb, b1), Q(xa, a1)]);
    }
  };
  const rim = (xa: number, za: number, xb: number, zb: number) => {
    const L = Math.hypot(xb - xa, zb - za), ox = -(zb - za) / L, oz = (xb - xa) / L;
    const p = (f: number, o: number, h: number) => Q(f ? xb + ox * o : xa + ox * o, f ? zb + oz * o : za + oz * o, h);
    m.paint(CURB);
    m.faceTo([p(0, 0, -0.4), p(1, 0, -0.4), p(1, 0, 0.06), p(0, 0, 0.06)], ox, 0, oz);
    lay([p(0, -0.2, 0.06), p(1, -0.2, 0.06), p(1, 0, 0.06), p(0, 0, 0.06)]);
    m.faceTo([p(0, -0.2, 0), p(1, -0.2, 0), p(1, -0.2, 0.06), p(0, -0.2, 0.06)], -ox, 0, -oz);
    m.paint(CONCRETE);
  };
  m.paint(CONCRETE);
  for (let c = 0; c + 1 < EDGE.length; c++) {
    const [xa, za] = EDGE[c], [xb, zb] = EDGE[c + 1], open = !k.lod && Math.min(za, zb) > 1421 && !(za === ZS && zb === ZS);
    if (xb - xa < 0.01) { if (open) rim(xa, za, xb, zb); continue; }
    const xs = stops(xa, xb, cell), Z = (x: number) => za + ((zb - za) * (x - xa)) / (xb - xa);
    for (let i = 0; i + 1 < xs.length; i++) {
      strip(xs[i], Z(xs[i]), xs[i + 1], Z(xs[i + 1]));
      if (open) rim(xs[i], Z(xs[i]), xs[i + 1], Z(xs[i + 1]));
    }
  }
  strip(-1587, 1439.6, -1580.7, 1439.6, 1437.8);
  if (k.lod) return;
  rim(XE, 1430.4, XE, ZR);
  rim(-1580.7, 1437.8, -1580.7, 1439.6); rim(-1587, 1439.6, -1580.7, 1439.6); rim(-1587, 1437.8, -1587, 1439.6);
}

const SIGN: XZ = [-1555.8, 1433.9], SW = 2.6, S0 = 2.5, S1 = 6.2, SD = 0.3;

const ring = (x: number, y: number, r: number, n = 14): [number, number][] => Array.from({ length: n }, (_, i) => [x + Math.cos((i / n) * 6.2832) * r, y + Math.sin((i / n) * 6.2832) * r]);

function pylon(k: MassSite) {
  const [x, z] = SIGN, g = k.groundY(x, z), m = k.m;
  m.paint(TRIM);
  for (const d of [-0.75, 0.75]) m.box(x + d, g - 0.3, z, 0.22, S0 + 0.4, 0.22);
  if (k.col) return;
  m.paint(CABINET).box(x, g + S0, z, SW, S1 - S0, SD * 2, 1, 0, 0);
  if (!k.lod) m.paint(CURB).box(x, g - 0.3, z, SW + 0.6, 0.5, 1.2);
  if (k.lod === 2) return;
  const RED = 0xa93338, GREY = 0x4f5a63, INK = 0x231f20, HOT = 0xd81e25, pw = SW - 0.3;
  for (const face of ['N', 'S'] as const) {
    const on = stand(k, x, z, face, g - k.model.base), o = SD;
    const ink = { style: 'flat' as const, o: o + 0.04, on: PANEL, lit: true };
    const panel = (y0: number, y1: number) => board(on, {}, 0, (y0 + y1) / 2, pw, y1 - y0, { bg: PANEL.c, lit: true, o, depth: 0.02 });
    panel(4.85, 6.05); panel(3.5, 4.7); panel(2.65, 3.35);
    lettering(on, 'Jones', -0.4, 5.65, { ...ink, face: 'bold', h: 0.36, w: 1.3, color: RED });
    lettering(on, 'optical', 0.52, 5.17, { ...ink, face: 'sans', h: 0.2, w: 1.0, color: GREY });
    lettering(on, 'ALEXANDER', 0, 3.92, { ...ink, face: 'sans', h: 0.24, w: 2.1, stretch: 1.25, color: INK });
    if (k.lod) continue;
    const mark = { o: o + 0.04, lit: true };
    for (const cx of [0.5, 0.88]) shape(on, ring(cx, 5.66, 0.17, 12), { ...mark, color: GREY, holes: [ring(cx, 5.66, 0.125, 12)] });
    shape(on, [[0.66, 5.72], [0.72, 5.72], [0.72, 5.76], [0.66, 5.76]], { ...mark, color: GREY });
    for (let i = 0; i < 6; i++) shape(on, ring(-0.98 + i * 0.17, 5.13, 0.035, 6), { ...mark, color: RED });
    shape(on, ring(0.02, 4.46, 0.06, 8), { ...mark, color: HOT });
    shape(on, [[-0.02, 4.38], [0.1, 4.38], [0.3, 4.14], [0.22, 4.12], [0.08, 4.24], [-0.08, 4.12], [-0.16, 4.14]], { ...mark, color: HOT });
  }
}

export default {
  id: 'osm:way/332343455',
  keepCorrections: true,
  arrange(_city, model) {
    const R = model.detail![0].roof, y = model.masses[0].y1;
    R.faces = []; R.eaves = []; R.walls = []; R.ridges = []; R.flat = [];
    R.top = y + RIDGE;
    R.heightAt = (x, z) => {
      const a = Math.abs(x - CX), c = Math.abs(z - CZ);
      if (a < G && c < I) return y + gable(c);
      return y + Math.max(0, a < CUT && c >= I ? low(c) : hip(a, c));
    };
  },
  draw(k) {
    if (k.index !== 0) return;
    roof(k);
    band(k);
    pylon(k);
    if (k.lod < 2) grounds(k);
  },
  collide(k) { roof(k); pylon(k); },
} satisfies Site;
