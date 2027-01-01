
import { SURF, at, edgeAB, pt2, type Edge, type MassSite, type MeshBuf, type P3, type Site, type Surf, type XZ } from './_api.ts';

const CREAM: Surf = { s: SURF.plain, c: 0xe0d8bc };
const VIOLET: Surf = { s: SURF.plain, c: 0x5a4fb0 };
const GOLD: Surf = { s: SURF.plain, c: 0xc9a45a };
const SCALE: Surf = { s: SURF.shingle_wood, c: 0x5f9a78 };
const ROOF: Surf = { s: SURF.shingle, c: 0x77736c };
const DECK: Surf = { s: SURF.wood, c: 0x7a6c66 };
const DARK: Surf = { s: SURF.plain, c: 0x2b2a2a };
const SKIRT: Surf = { s: SURF.plain, c: 0xb5ad98 };
const GLASS: Surf = { s: SURF.glass, c: 0x2c343a };

const X0 = 1114.4, CX = 1122.6, CZ = -733.1;
const BX0 = 1117.8, BZ = -732.1, BC = 0.9;
const XW = 1115.8, XE = 1124.8, ZS = -729.6, ZN = -737.6, CH = 1.4, EX = 1123.8, NB = -743.9;
const I = 0.12;
const POSTS: XZ[] = [[XW + I, ZS - I], [1118.0, ZS - I], [1119.0, ZS - I], [1121.6, ZS - I], [XE - CH, ZS - I], [XE - I, ZS - CH], [XE - I, -732.8], [XE - I, -735.7], [XE - I, ZN + I + 0.1]];
const OPEN = new Set([0, 7]);
const PAIRS: [number, number, number][] = [[0, 0, -0.32], [1, 0, -0.32], [4, 0, -0.32], [5, -0.32, 0], [6, -0.32, 0], [7, -0.32, 0]];
const TWINS: XZ[] = PAIRS.map(([i, dx, dz]) => [POSTS[i][0] + dx, POSTS[i][1] + dz]);
const J = 0.45, UX = EX + J;
const GX = 1123.7, GZ = -735.9;
const WX = 1112.9, WZ = -735.9, W0 = -737.4;

const p3 = (q: XZ, y: number): P3 => [q[0], y, q[1]];
type Q = [number, number];
const quad = (m: MeshBuf, e: Edge, q: Q[], o = 0, both = false) => {
  const pts = q.map(([s, y]) => at(e, s, y, o));
  m.faceTo(pts, e.nx, 0, e.nz); if (both) m.faceTo(pts, -e.nx, 0, -e.nz);
};
const bar = (m: MeshBuf, e: Edge, a: Q, b: Q, w: number, o = 0, both = false) => {
  const l = Math.hypot(b[0] - a[0], b[1] - a[1]), nx = (-(b[1] - a[1]) / l) * w / 2, ny = ((b[0] - a[0]) / l) * w / 2;
  quad(m, e, [[a[0] + nx, a[1] + ny], [b[0] + nx, b[1] + ny], [b[0] - nx, b[1] - ny], [a[0] - nx, a[1] - ny]], o, both);
};
const trim = (m: MeshBuf, e: Edge, s0: number, s1: number, y0: number, y1: number, d: number, fine: boolean) => {
  if (fine) m.relief(e, s0, s1, y0, y1, d, true); else m.wall(e, s0, s1, y0, y1, 0, 0, d);
};

function light(k: MassSite, e: Edge, c: number, w: number, y0: number, y1: number, cols = 1) {
  const m = k.m, a = c - w / 2, b = c + w / 2;
  if (k.lod < 2) { m.paint(CREAM); trim(m, e, a - 0.1, b + 0.1, y0 - 0.1, y1 + 0.12, 0.03, k.lod === 0); }
  k.pane(e, a, b, y0, y1, 0.04, { ...k.detail.style.win, frame: CREAM.c, room: 1 }, cols > 1 ? undefined : 1);
  if (k.lod === 0 && y1 - y0 > 1.2) m.paint(CREAM).wall(e, a, b, (y0 + y1) / 2 - 0.03, (y0 + y1) / 2 + 0.03, 0, 0, 0.05);
}

function levels(k: MassSite) {
  const d = k.model.doors?.find((o) => o.main);
  const g = d ? d.ground : k.model.base, f = g + (d?.rise ?? 0.5) + 0.01;
  return { g, f, c: f + 2.65 };
}

const OUTLINE: XZ[] = [[XW, CZ], [XW, ZS], [XE - CH, ZS], [XE, ZS - CH], [XE, ZN], [CX, ZN]];
function deck(m: MeshBuf, g: number, f: number) {
  m.cap([[...OUTLINE, [CX, CZ]]], f);
  for (let i = 0; i < OUTLINE.length - 1; i++) { const e = edgeAB(OUTLINE[i], OUTLINE[i + 1]); m.wall(e, 0, e.len, g - 0.8, f, 0, 0); }
}
function stairs(k: MassSite, f: number, ramp: boolean) {
  const m = k.m, t = 0.3;
  for (const i of OPEN) {
    const e = edgeAB(POSTS[i], POSTS[i + 1]), a = 0.1, b = e.len - 0.1;
    const [x, z] = pt2(e, e.len / 2, 1), g = Math.min(k.groundY(x, z), f - 0.2), n = Math.max(2, Math.ceil((f - g) / 0.18));
    if (ramp) { m.faceTo([at(e, a, f, I), at(e, b, f, I), at(e, b, g, I + n * t), at(e, a, g, I + n * t)], 0, 1, 0); continue; }
    for (let j = 1; j < n; j++) m.ebox(e, a, b, g - 0.4, f - ((f - g) * j) / n, I + (j - 1) * t, I + j * t, 1);
  }
}

function gableRoof(m: MeshBuf, e: Edge, c: number, hw: number, y: number, rise: number, o: number, back: number, lod: number, fill: Surf) {
  const ov = 0.22, drop = Math.min(0.12, (ov / hw) * rise);
  m.paint(ROOF);
  for (const sg of [-1, 1]) {
    const q = [at(e, c + sg * (hw + ov), y - drop + 0.06, o + ov), at(e, c, y + rise + 0.06, o + ov), at(e, c, y + rise + 0.06, -back), at(e, c + sg * (hw + ov), y - drop + 0.06, -back)];
    m.faceTo(q, e.tx * sg, 1, e.tz * sg);
    if (lod === 0) m.faceTo(q, -e.tx * sg, -1, -e.tz * sg);
  }
  m.paint(fill); quad(m, e, [[c - hw, y], [c + hw, y], [c, y + rise]], o);
  if (lod === 2) return;
  m.paint(CREAM);
  for (const sg of [-1, 1]) quad(m, e, [[c + sg * (hw + ov), y - drop - 0.1], [c, y + rise - 0.1], [c, y + rise + 0.08], [c + sg * (hw + ov), y - drop + 0.08]], o + ov + 0.01);
  if (lod === 0) for (const sg of [-1, 1]) quad(m, e, [[c + sg * (hw - 0.12), y + 0.02], [c, y + rise - 0.1], [c, y + rise - 0.24], [c + sg * (hw - 0.3), y + 0.02]].map(([s, v]) => [s, v] as Q), o + 0.02);
}

function porchGable(m: MeshBuf, e: Edge, y: number, lod: number) {
  const c = e.len / 2, hw = Math.min(1.3, e.len / 2 + 0.15), rise = 1.0, o = 0.3;
  gableRoof(m, e, c, hw, y, rise, o, 2.0, lod, SCALE);
  if (lod === 2) return;
  m.paint(CREAM); trim(m, e, c - hw - 0.1, c + hw + 0.1, y - 0.16, y + 0.04, o + 0.05, lod === 0);
  m.paint(VIOLET);
  const hub: Q = [c, y + 0.06], R = 0.5, on = (a: number, r = R): Q => [c + Math.cos(a) * r, hub[1] + Math.sin(a) * r];
  bar(m, e, hub, on(Math.PI / 2), 0.08, o + 0.03);
  if (lod > 0) return;
  for (const a of [0.25, 0.75]) bar(m, e, hub, on(a * Math.PI), 0.07, o + 0.03);
  for (let i = 0; i < 8; i++) {
    const A = (i / 8) * Math.PI, B = ((i + 1) / 8) * Math.PI;
    quad(m, e, [on(A, R + 0.05), on(B, R + 0.05), on(B, R - 0.04), on(A, R - 0.04)], o + 0.035);
  }
}

function bracket(m: MeshBuf, e: Edge, s: number, sg: number, c: number, r: number, fine: boolean) {
  const h = r * 1.35, P = (u: number, v: number): Q => [s + sg * u, c - v];
  if (!fine) { quad(m, e, [P(0, 0), P(r, 0), P(0, h)]); return; }
  quad(m, e, [P(0, 0), P(r, 0), P(r - 0.08, 0.08), P(0, 0.1)], 0, true);
  quad(m, e, [P(0, 0), P(0.1, 0), P(0.07, h - 0.1), P(0, h + 0.08)], 0, true);
  const n = 4, R = r * 0.85;
  const q = (a: number, k: number) => P(R - Math.cos(a) * R * k, R * 1.2 - Math.sin(a) * R * 1.2 * k);
  for (let i = 0; i < n; i++) {
    const A = (i / n) * 1.5708, B = ((i + 1) / n) * 1.5708;
    quad(m, e, [q(A, 1), q(B, 1), q(B, 0.78), q(A, 0.78)], 0, true);
  }
  quad(m, e, [P(0, 0), P(R * 0.42, 0), P(0, R * 0.5)], 0, true);
  bar(m, e, P(0.05, 0.05), q(0.785, 0.9), 0.06, 0, true);
}

function porch(k: MassSite) {
  const m = k.m, { g, f, c } = levels(k), lod = k.lod, fine = lod === 0, top = c + 0.28, hi = top + 0.95;
  m.paint(DECK);
  if (lod === 2) {
    m.faceTo([[XW, f, ZS], [XE, f, ZS], [XE, f, ZN], [XW, f, ZN]], 0, 1, 0);
    m.faceTo([[XW, g - 0.5, ZS], [XE, g - 0.5, ZS], [XE, f, ZS], [XW, f, ZS]], 0, 0, 1);
    m.faceTo([[XE, g - 0.5, ZS], [XE, g - 0.5, ZN], [XE, f, ZN], [XE, f, ZS]], 1, 0, 0);
  } else { deck(m, g, f); stairs(k, f, !fine); }
  const o = 0.3;
  const E: XZ = [XW - o, CZ], A: XZ = [XW - o, ZS + o], B: XZ = [XE - CH + 0.12, ZS + o], C: XZ = [XE + o, ZS - CH - 0.12], D: XZ = [XE + o, ZN], F: XZ = [CX, ZN];
  const a: XZ = [XW + 0.5, CZ], b: XZ = [CX - 0.6, BZ - 0.3], d: XZ = [CX, BZ - 1.2];
  m.paint(ROOF);
  m.faceTo([p3(A, top), p3(B, top), p3(b, hi), p3(a, hi)], 0, 1, 1);
  if (lod === 2) m.faceTo([p3(B, top), p3(C, top), p3(d, hi), p3(b, hi)], 1, 1, 1);
  else { m.faceTo([p3(B, top), p3(C, top), p3(b, hi)], 1, 1, 1); m.faceTo([p3(C, top), p3(d, hi), p3(b, hi)], 1, 1, 1); }
  const G: XZ = [CX, GZ], G2: XZ = [GX, GZ], lo2 = k.model.base + 3.95;
  if (lod === 2) m.faceTo([p3(C, top), p3(D, top), p3(F, lo2), p3(d, hi)], 1, 1, 0);
  else {
    m.faceTo([p3(C, top), p3(D, top), p3(G2, lo2)], 1, 1, 0);
    m.faceTo([p3(C, top), p3(G2, lo2), p3(G, lo2)], 1, 1, 0);
    m.faceTo([p3(C, top), p3(G, lo2), p3(d, hi)], 1, 1, 0);
    m.faceTo([p3(D, top), p3(F, lo2), p3(G2, lo2)], 1, 1, 0);
  }
  m.faceTo([p3(E, top), p3(A, top), p3(a, hi)], -1, 1, 0);
  m.faceTo([p3(a, hi), p3(b, hi), p3(d, hi), p3([CX, CZ], hi)], 0, 1, 0);
  porchGable(m, edgeAB(POSTS[0], POSTS[1]), top, lod);
  porchGable(m, edgeAB(POSTS[4], POSTS[5]), top, lod);
  const ring = [E, A, B, C, D];
  if (lod === 2) {
    m.paint(CREAM);
    for (const i of [0, 3, 5, 7]) { const [x, z] = POSTS[i]; m.faceTo([[x - 0.1, f, z - 0.1], [x + 0.1, f, z + 0.1], [x + 0.1, top, z + 0.1], [x - 0.1, top, z - 0.1]], 1, 0, 1); }
    return;
  }
  m.paint(CREAM);
  for (let i = 0; i < ring.length - 1; i++) { const e = edgeAB(ring[i], ring[i + 1]); m.wall(e, 0, e.len, top - 0.16, top, 0, 0); }
  m.faceTo([p3(E, top - 0.16), p3(A, top - 0.16), p3(B, top - 0.16), p3(C, top - 0.16), [C[0], top - 0.16, CZ]], 0, -1, 0);
  m.faceTo([[C[0], top - 0.16, CZ], p3(D, top - 0.16), p3(F, top - 0.16), [CX, top - 0.16, CZ]], 0, -1, 0);
  if (!fine) {
    m.paint(CREAM);
    for (const [x, z] of POSTS) m.box(x, f, z, 0.14, c - f, 0.14, 1, 0, 3);
    for (const [x, z] of TWINS) m.faceTo([[x - 0.08, f, z - 0.08], [x + 0.08, f, z + 0.08], [x + 0.08, c, z + 0.08], [x - 0.08, c, z - 0.08]], 1, 0, 1);
  }
  if (fine) for (const [x, z] of [...POSTS, ...TWINS]) {
    m.paint(VIOLET).box(x, f, z, 0.18, 0.42, 0.18);
    m.paint(CREAM).box(x, f + 0.4, z, 0.14, 0.5, 0.14);
    m.cyl(x, f + 0.9, z, 0.065, 0.06, 0.85, 6, false);
    m.box(x, f + 1.75, z, 0.14, c - f - 1.75, 0.14, 1, 0, 2);
    m.paint(VIOLET).box(x, f + 1.3, z, 0.15, 0.08, 0.15, 1, 0, 3);
  }
  const runs: [XZ, XZ, boolean][] = [[[XW + I, CZ], POSTS[0], false]];
  for (let i = 0; i < POSTS.length - 1; i++) runs.push([POSTS[i], POSTS[i + 1], OPEN.has(i)]);
  for (const [p, q, open] of runs) {
    const e = edgeAB(p, q), L = e.len;
    m.paint(CREAM);
    if (fine) m.ebox(e, 0, L, c, top - 0.14, -0.07, 0.07, 2); else m.wall(e, 0, L, c, top - 0.14, 0, 0, 0.07);
    m.paint(VIOLET);
    const r = Math.min(0.62, L * 0.42);
    bracket(m, e, 0.07, 1, c, r, fine); if (fine || L > 1.5) bracket(m, e, L - 0.07, -1, c, r, fine);
    if (open) continue;
    m.paint(SKIRT).wall(e, -0.05, L + 0.05, g - 0.3, f - 0.06, 0, 0, I + 0.01);
    m.paint(DARK).wall(e, 0.15, L - 0.15, f - 0.5, f - 0.22, 0, 0, I + 0.02);
    if (fine) {
      m.paint(SKIRT).wall(e, 0.15, L - 0.15, f - 0.385, f - 0.335, 0, 0, I + 0.03);
      for (let s = 0.27; s < L - 0.2; s += 0.17) m.wall(e, s, s + 0.05, f - 0.5, f - 0.22, 0, 0, I + 0.03);
    }
  }
}

function bayGable(k: MassSite) {
  const m = k.m, lod = k.lod, fine = lod === 0, y0 = k.mass.y0, y = k.mass.y1;
  const e = edgeAB([BX0, BZ], [CX, BZ]), L = e.len, c = L / 2, o = 0.22, base = y + 0.4, rise = 2.8;
  m.paint(ROOF).faceTo([at(e, -0.4, y + 0.1, o + 0.3), at(e, L + 0.4, y + 0.1, o + 0.3), at(e, L, base + 0.05, o - 0.1), at(e, 0, base + 0.05, o - 0.1)], 0, 1, 1);
  for (const [s, sg] of [[0, -1], [L, 1]]) m.faceTo([at(e, s + sg * 0.4, y + 0.1, o + 0.3), at(e, s, base + 0.05, o - 0.1), at(e, s, base + 0.05, -1.6), at(e, s + sg * 0.4, y + 0.1, -1.6)], sg, 1, 0);
  gableRoof(m, e, c, L / 2 + 0.05, base, rise, o - 0.1, 6.0, lod, SCALE);
  for (const [s, sg] of [[0, -1], [L, 1]]) m.paint(k.detail.style.wall).faceTo([at(e, s, y - 0.1, o - 0.1), at(e, s, y - 0.1, -4), at(e, s, base + 0.1, -4), at(e, s, base + 0.1, o - 0.1)], sg, 0, 0);
  const go = o - 0.1;
  if (lod === 2) { m.paint(GLASS).wall(e, c - 0.6, c + 0.6, base + 0.25, base + 0.95, 0, 0, go + 0.05); return; }
  m.paint(CREAM);
  m.wall(e, -0.4, L + 0.4, y - 0.1, y + 0.1, 0, 0, o + 0.3);
  for (const [s, sg] of [[-0.4, -1], [L + 0.4, 1]]) m.faceTo([at(e, s, y - 0.1, o + 0.3), at(e, s, y - 0.1, -1.6), at(e, s, y + 0.1, -1.6), at(e, s, y + 0.1, o + 0.3)], sg, 0, 0);
  m.faceTo([at(e, -0.4, y - 0.1, o + 0.3), at(e, L + 0.4, y - 0.1, o + 0.3), at(e, L + 0.4, y - 0.1, -1.05), at(e, -0.4, y - 0.1, -1.05)], 0, -1, 0);
  const w = 1.2, lo = base + 0.12, hi = base + 1.25;
  trim(m, e, c - w, c + w, lo, hi, go + 0.06, fine);
  m.paint(SCALE);
  for (const sg of [-1, 1]) m.wall(e, c + sg * 0.95 - 0.13, c + sg * 0.95 + 0.13, lo + 0.12, hi - 0.1, 0, 0, go + 0.07);
  m.paint(GLASS).wall(e, c - 0.7, c + 0.7, lo + 0.14, hi - 0.12, 0, 0, go + 0.07);
  m.paint(VIOLET); trim(m, e, c - w - 0.12, c + w + 0.12, hi, hi + 0.12, go + 0.14, fine);
  m.paint(CREAM); quad(m, e, [[c - w - 0.1, hi + 0.12], [c + w + 0.1, hi + 0.12], [c, base + rise - 0.15]], go + 0.1);
  m.paint(SCALE); quad(m, e, [[c - w + 0.15, hi + 0.22], [c + w - 0.15, hi + 0.22], [c, base + rise - 0.35]], go + 0.11);
  if (fine) {
    m.paint(CREAM);
    for (const s of [-0.55, 0.55]) m.wall(e, c + s - 0.02, c + s + 0.02, lo + 0.14, hi - 0.12, 0, 0, go + 0.08);
    for (const v of [lo + 0.26, hi - 0.26]) m.wall(e, c - 0.7, c + 0.7, v - 0.02, v + 0.02, 0, 0, go + 0.08);
    m.paint(GOLD);
    for (const sg of [-1, 1]) bar(m, e, [c + sg * (L / 2 - 0.45), base + 0.12], [c + sg * (w + 0.15), base + 0.95], 0.06, go + 0.03);
  }
  const faces: [XZ, XZ][] = [[[BX0, BZ - BC], [BX0 + BC, BZ]], [[BX0 + BC, BZ], [CX - BC, BZ]], [[CX - BC, BZ], [CX, BZ - BC]]];
  faces.forEach(([p, q], i) => {
    const f = edgeAB(p, q);
    m.paint(CREAM);
    for (const s of [0, f.len - 0.12]) trim(m, f, s, s + 0.12, y0 + 0.55, y - 0.1, 0.03, fine);
    m.wall(f, 0, f.len, y - 0.32, y - 0.1, 0, 0, 0.035);
    if (i === 1) return;
    m.paint(VIOLET);
    for (const [s, sg] of [[0.1, 1], [f.len - 0.1, -1]]) {
      const P = (u: number, v: number): Q => [s + sg * u, y - 0.3 - v];
      quad(m, f, [P(0, 0), P(0.4, 0), P(0.12, 0.12), P(0, 0.55)], 0.05);
    }
  });
}

function front(k: MassSite) {
  if (k.lod === 2) return;
  const m = k.m, y0 = k.mass.y0, fine = k.lod === 0, e = edgeAB([X0, CZ], [BX0, CZ]);
  m.paint({ s: SURF.shingle_wood, c: 0x8a7a68 }).wall(e, 0.14, e.len, y0 + 3.57, y0 + 4.55, 0, 0, 0.015);
  m.paint(CREAM);
  for (const h of [3.45, 4.55]) trim(m, e, 0, e.len, y0 + h, y0 + h + 0.12, 0.03, fine);
  trim(m, e, 0, 0.14, y0 + 0.55, k.mass.y1, 0.03, fine);
  m.wall(e, 0, e.len, k.mass.y1 - 0.3, k.mass.y1, 0, 0, 0.035);
}

function westBay(k: MassSite) {
  const m = k.m, lod = k.lod, fine = lod === 0, y0 = k.mass.y0, y = y0 + 6.3, back = k.mass.y1 + 0.05;
  const f = edgeAB([WX, WZ], [X0, WZ]), w = edgeAB([WX, W0], [WX, WZ]), r = edgeAB([1111.2, W0], [WX, W0]);
  m.paint(k.detail.style.wall);
  m.wall(f, 0, f.len, y0 - 0.5, y, 0, 0);
  m.wall(w, 0, w.len, y0 - 0.5, back, 0, 0, 0, y);
  m.paint(ROOF).faceTo([[WX - 0.3, y - 0.05, WZ + 0.3], [X0, y - 0.05, WZ + 0.3], [X0, back + 0.05, W0 - 0.3], [WX - 0.3, back + 0.05, W0 - 0.3]], 0, 1, 1);
  if (lod === 2) return;
  light(k, f, f.len / 2, 0.8, y0 + 1.3, y0 + 3.15);
  light(k, f, f.len / 2, 0.8, y0 + 4.4, y0 + 6.0);
  light(k, r, r.len / 2, 1.1, y0 + 4.2, y0 + 5.6, 2);
  light(k, r, r.len / 2, 1.1, y0 + 2.1, y0 + 2.7, 2);
  m.paint({ s: SURF.brick, c: 0x6e4a40 });
  for (const e of [f, w]) m.wall(e, 0, e.len, y0 - 0.5, y0 + 0.55, 0, 0, 0.02);
  m.paint(CREAM);
  m.faceTo([[WX - 0.3, y - 0.2, WZ + 0.3], [X0, y - 0.2, WZ + 0.3], [X0, y - 0.05, WZ + 0.3], [WX - 0.3, y - 0.05, WZ + 0.3]], 0, 0, 1);
  m.faceTo([[WX - 0.3, y - 0.2, WZ + 0.3], [WX - 0.3, back - 0.1, W0 - 0.3], [WX - 0.3, back + 0.05, W0 - 0.3], [WX - 0.3, y - 0.05, WZ + 0.3]], -1, 0, 0);
  m.faceTo([[WX - 0.3, y - 0.2, WZ + 0.3], [X0, y - 0.2, WZ + 0.3], [X0, back - 0.1, W0 - 0.3], [WX - 0.3, back - 0.1, W0 - 0.3]], 0, -1, 0);
  for (const e of [f, w]) {
    for (const h of [3.4, 4.15]) trim(m, e, 0, e.len, y0 + h, y0 + h + 0.12, 0.03, fine);
    m.wall(e, 0, e.len, y - 0.2, y, 0, 0, 0.035);
    for (const s of [0, e.len - 0.13]) m.wall(e, s, s + 0.13, y0 + 0.55, y, 0, 0, 0.025);
  }
}

function sideBay(k: MassSite) {
  const m = k.m, lod = k.lod, fine = lod === 0, y = k.mass.y1 - 0.2, lo = k.mass.y0 + 3.95;
  const f = edgeAB([CX, GZ], [GX, GZ]), e = edgeAB([GX, GZ], [GX, ZN]);
  m.paint(k.detail.style.wall);
  m.wall(f, 0, f.len, lo, y, 0, 0);
  m.wall(e, 0, e.len, lo, y, 0, 0, 0, y + 0.2);
  m.paint(ROOF).faceTo([[CX, y - 0.05, GZ + 0.35], [GX + 0.25, y - 0.05, GZ + 0.35], [GX + 0.25, y + 0.25, ZN - 0.05], [CX - 0.3, y + 0.25, ZN - 0.05]], 0, 1, 1);
  if (lod === 2) return;
  m.paint(CREAM);
  m.faceTo([[CX, y - 0.22, GZ + 0.35], [GX + 0.25, y - 0.22, GZ + 0.35], [GX + 0.25, y - 0.05, GZ + 0.35], [CX, y - 0.05, GZ + 0.35]], 0, 0, 1);
  m.faceTo([[GX + 0.25, y - 0.22, GZ + 0.35], [GX + 0.25, y + 0.08, ZN - 0.05], [GX + 0.25, y + 0.25, ZN - 0.05], [GX + 0.25, y - 0.05, GZ + 0.35]], 1, 0, 0);
  m.faceTo([[CX, y - 0.22, GZ + 0.35], [GX + 0.25, y - 0.22, GZ + 0.35], [GX + 0.25, y + 0.08, ZN - 0.05], [CX, y + 0.08, ZN - 0.05]], 0, -1, 0);
  m.faceTo([[CX, lo - 0.01, GZ], [GX, lo - 0.01, GZ], [GX, lo - 0.01, ZN], [CX, lo - 0.01, ZN]], 0, -1, 0);
  for (const q of [f, e]) {
    trim(m, q, 0, q.len, lo, lo + 0.14, 0.03, fine);
    m.wall(q, 0, q.len, y - 0.4, y - 0.2, 0, 0, 0.03);
  }
  m.wall(f, f.len - 0.13, f.len, lo, y, 0, 0, 0.025);
  m.wall(e, 0, 0.13, lo, y, 0, 0, 0.025);
}

function eastGable(k: MassSite) {
  const m = k.m, lod = k.lod, fine = lod === 0, y0 = k.model.base, y = k.mass.y1, lo = k.mass.y0, e = edgeAB([UX, ZN], [UX, NB]), c = e.len / 2;
  m.paint(ROOF).faceTo([at(e, -0.4, y, 0.45), at(e, e.len + 0.4, y, 0.45), at(e, e.len, y + 0.35, -0.02), at(e, 0, y + 0.35, -0.02)], 1, 1, 0);
  const lights: [number, number, number][] = [[0, 0.32, 1.95], [-0.72, 0.22, 1.45], [0.72, 0.22, 1.45]];
  if (lod === 2) { m.paint(GLASS).wall(e, c - 0.8, c + 0.8, y + 0.53, y + 1.4, 0, 0, 0.06); return; }
  for (const [s, w, h] of lights) {
    m.paint(CREAM); trim(m, e, c + s - w - 0.08, c + s + w + 0.08, y + 0.45, y + h + 0.08, 0.05, fine);
    m.paint(GLASS).wall(e, c + s - w, c + s + w, y + 0.53, y + h, 0, 0, 0.06);
  }
  m.paint(CREAM);
  m.wall(e, -0.4, e.len + 0.4, y - 0.14, y, 0, 0, 0.45);
  m.faceTo([at(e, -0.4, y - 0.14, 0.45), at(e, e.len + 0.4, y - 0.14, 0.45), at(e, e.len, y - 0.14, 0), at(e, 0, y - 0.14, 0)], 0, -1, 0);
  m.faceTo([at(e, 0, lo - 0.01, 0), at(e, e.len, lo - 0.01, 0), at(e, e.len, lo - 0.01, -J), at(e, 0, lo - 0.01, -J)], 0, -1, 0);
  for (const f of [e, edgeAB([GX, ZN], [UX, ZN])]) {
    trim(m, f, 0, f.len, lo, lo + 0.16, 0.04, fine);
    trim(m, f, 0, f.len, y0 + 4.55, y0 + 4.67, 0.03, fine);
    trim(m, f, f === e ? 0 : f.len - 0.14, f === e ? 0.14 : f.len, lo, y, 0.03, fine);
  }
  m.wall(edgeAB([EX, ZN], [EX, NB]), 0, 0.14, y0 + 0.55, lo, 0, 0, 0.03);
  if (fine) for (const z of [ZN - 0.25, (ZN + NB) / 2, NB + 0.25]) {
    m.box(EX + 0.05, lo - 0.6, z, 0.1, 0.6, 0.1, 1, 0, 3);
    m.beam([EX + 0.05, lo - 0.5, z], [UX - 0.08, lo - 0.04, z], 0.08);
  }
  m.paint({ s: SURF.brick, c: 0x8a5040 }).box(1120.6, y + 2.0, -739.2, 0.6, 3.0, 0.8);
}

export default {
  id: 'osm:way/1581714096',
  keepCorrections: true,
  arrange(_city, model) {
    for (const d of model.doors ?? []) model.terraces = [...(model.terraces ?? []), { at: pt2(d.wall.e, d.s, 1), tx: d.wall.e.tx, tz: d.wall.e.tz, hw: 2, hd: 2 }];
  },
  draw(k) {
    if (k.mass.part === 0) { porch(k); front(k); sideBay(k); }
    if (k.mass.part === 1) bayGable(k);
    if (k.mass.part === 2) eastGable(k);
    if (k.mass.part === 3) westBay(k);
  },
  collide(k) {
    if (k.mass.part !== 0) return;
    const { g, f } = levels(k);
    deck(k.m, g, f); stairs(k, f, true);
    for (const [x, z] of [...POSTS, ...TWINS]) k.m.box(x, f, z, 0.16, 2.6, 0.16);
    k.m.box((WX + X0) / 2, g - 0.5, (WZ + W0) / 2, X0 - WX, 6.8, WZ - W0);
  },
} satisfies Site;
