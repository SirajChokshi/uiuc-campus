
import { MODE, SURF, at, edgeAB, shade, type Door, type Edge, type MassSite, type MeshBuf, type P3, type Site, type Surf, type Win, type XZ } from './_api.ts';
import * as D from './_city-0-kit.ts';

const WHITE = 0xf0efea;
const flat = (c: number, s: number = SURF.plain): Surf => ({ s, c });
const TRIM = flat(WHITE);
const SOFFIT = flat(0xd9d6cc);
const SHADE = flat(0xc9c6bd);
const GLASS = flat(0x34424c, SURF.glass);
const INFILL = flat(0xc6c6b4, SURF.stucco);
const BRICK = flat(0x8a5546, SURF.brick);
const DECK = flat(0xa39a8c, SURF.wood);
const IRON = flat(0x2c2c2c);

const X0 = 298.35, Z0 = 1455.65, W = 8.15, L = 10.15;
const EAVE = 5.55, RIDGE = 8.2, VR = 5.8, PITCH = (RIDGE - EAVE) / (L - VR);
const VN = VR - (L - VR);
const CU = 3.1, CE = 2 * CU, CROSS = EAVE + PITCH * CU;
const KICK = 0.4, LOW = EAVE - KICK * VN;
const SHELL = 4.8;
const O = 0.65, ON = 0.8, TH = 0.1, LAP = 0.35;
const PU0 = 0.25, PU1 = 4.65, PV1 = L + 2.2, PEAVE = 3.2, PRISE = 0.85, PO = 0.32, PRUN = 1.7;

const main = (v: number) => (v >= VN ? RIDGE - PITCH * Math.abs(v - VR) : EAVE - KICK * (VN - v));
const cross = (u: number) => CROSS - PITCH * Math.abs(u - CU);
const roofAt = (u: number, v: number) => (v < VR && u < CE ? Math.max(main(v), cross(u)) : main(v));

type Q = [number, number];
const P = (b: number, u: number, h: number, v: number): P3 => [X0 + u, b + h, Z0 + v];
const onMain = (b: number, pts: Q[]) => pts.map(([u, v]) => P(b, u, main(v), v));
const onCross = (b: number, pts: Q[]) => pts.map(([u, v]) => P(b, u, cross(u), v));

function slopes(b: number): P3[][] {
  const va = VN + CU;
  return [
    onMain(b, [[-O, VR], [W + O, VR], [W + O, L + O], [-O, L + O]]),
    onMain(b, [[-O, VR], [CU, VR], [CU, va], [-O, VN - O]]),
    onMain(b, [[CU, VR], [W + O, VR], [W + O, VN], [CE, VN], [CU, va]]),
    onMain(b, [[CE, VN], [W + O, VN], [W + O, -O], [CE, -O]]),
    onCross(b, [[CU, -ON], [CU, va], [-O, VN - O], [-O, -ON]]),
    onCross(b, [[CU, -ON], [CE, -ON], [CE, VN], [CU, va]]),
  ];
}

const PP = PRISE / PRUN, PRV = PV1 - PRUN;
const porchAt = (u: number, v: number) => PEAVE + PP * Math.min(u - PU0, PU1 - u, PRUN - Math.abs(v - PRV));
function porchSlopes(b: number): P3[][] {
  const f = (pts: Q[]) => pts.map(([u, v]) => P(b, u, porchAt(u, v), v));
  const a = PU0 - PO, c = PU1 + PO, e = PV1 + PO, i = PRUN - (PRV - L);
  return [
    f([[a, e], [c, e], [PU1 - PRUN, PRV], [PU0 + PRUN, PRV]]),
    f([[a, L], [a, e], [PU0 + PRUN, PRV], [PU0 + i, L]]),
    f([[c, L], [PU1 - i, L], [PU1 - PRUN, PRV], [c, e]]),
    f([[PU0 + i, L], [PU0 + PRUN, PRV], [PU1 - PRUN, PRV], [PU1 - i, L]]),
  ];
}

const west = edgeAB([X0, Z0], [X0, Z0 + L]);
const east = edgeAB([X0 + W, Z0 + L], [X0 + W, Z0]);
const north = edgeAB([X0 + W, Z0], [X0, Z0]);
const south = edgeAB([X0, Z0 + L], [X0 + W, Z0 + L]);
const pS = edgeAB([X0 + PU0, Z0 + PV1], [X0 + PU1, Z0 + PV1]);
const pW = edgeAB([X0 + PU0, Z0 + L], [X0 + PU0, Z0 + PV1]);
const pE = edgeAB([X0 + PU1, Z0 + PV1], [X0 + PU1, Z0 + L]);

const RUNS: [Edge, Q[]][] = [
  [west, [[0, 0], [0, VN], [0, VR], [0, L]]],
  [east, [[W, L], [W, VR], [W, VN], [W, 0]]],
  [north, [[W, 0], [CE, 0]]],
  [north, [[CE, 0], [CU, 0], [0, 0]]],
  [south, [[0, L], [W, L]]],
];
function infill(m: MeshBuf, b: number) {
  RUNS.forEach(([e, run], n) => {
    const h = (q: Q) => (n === 3 ? cross(q[0]) : n === 0 ? roofAt(q[0], q[1]) : main(q[1]));
    for (let i = 1; i < run.length; i++) {
      const p = run[i - 1], q = run[i];
      m.faceTo([P(b, p[0], SHELL - 0.02, p[1]), P(b, q[0], SHELL - 0.02, q[1]), P(b, q[0], h(q), q[1]), P(b, p[0], h(p), p[1])], e.nx, 0, e.nz);
    }
  });
}
function shell(k: MassSite, b: number, faces: P3[][]) {
  k.m.paint(k.detail.style.roof);
  for (const f of faces) k.m.faceTo(f, 0, 1, 0);
  if (k.mass.part === 0) infill(k.m.paint(k.detail.style.wall), b);
}


const quad = (m: MeshBuf, e: Edge, s0: number, s1: number, y0: number, y1: number, o: number) => m.wall(e, s0, s1, y0, y1, s0, y0, o);

function blk(m: MeshBuf, e: Edge, s0: number, s1: number, y0: number, y1: number, d: number, f = 15, back = 0) {
  quad(m, e, s0, s1, y0, y1, d);
  if (f & 1) m.faceTo([at(e, s0, y1, d), at(e, s1, y1, d), at(e, s1, y1, back), at(e, s0, y1, back)], 0, 1, 0);
  if (f & 2) m.faceTo([at(e, s0, y0, back), at(e, s1, y0, back), at(e, s1, y0, d), at(e, s0, y0, d)], 0, -1, 0);
  if (f & 4) m.faceTo([at(e, s0, y0, back), at(e, s0, y0, d), at(e, s0, y1, d), at(e, s0, y1, back)], -e.tx, 0, -e.tz);
  if (f & 8) m.faceTo([at(e, s1, y0, d), at(e, s1, y0, back), at(e, s1, y1, back), at(e, s1, y1, d)], e.tx, 0, e.tz);
}
const lift = (k: MassSite) => (k.lod === 0 ? 0.015 : k.lod === 1 ? 0.05 : 0.12);

function pane(k: MassSite, e: Edge, s0: number, s1: number, y0: number, y1: number, o: number, cols = 1, rows = 1, rail = false) {
  const w = Math.round((s1 - s0) * 100) / 100, h = Math.round((y1 - y0) * 100) / 100, like = k.detail.style.win;
  const win: Win = { ...like, mode: MODE.punched, floorH: h, w, h, sill: 0, recess: 0.03, cols, rows, trim: WHITE, trimBits: rail ? 128 : 0, frame: WHITE, frameW: 0.035, seed: 3, lit: 0.5, band: 0, glass: 0x26323a, group: 1, shutter: 0, accent: 0, lift: 0.8, uneven: 0, fit: 0, barred: true };
  const id = k.kit.id(`mgr|${w}|${h}|${cols}|${rows}|${rail ? 1 : 0}`, win);
  k.m.paint(TRIM, id, s1 - s0).wall(e, s0, s1, y0, y1, 0, 0, o);
}

function casing(k: MassSite, e: Edge, a: number, b: number, y0: number, y1: number, c = 0.09) {
  const m = k.m.paint(TRIM), o = lift(k);
  if (k.lod === 2) return;
  if (k.lod === 1) { quad(m, e, a - c, b + c, y0 - c, y1 + c, o); return; }
  const d = 0.075;
  blk(m, e, a - c, a + 0.01, y0, y1, d, 12);
  blk(m, e, b - 0.01, b + c, y0, y1, d, 12);
  blk(m, e, a - c, b + c, y1 - 0.01, y1 + c + 0.02, d, 14);
  blk(m, e, a - c - 0.04, b + c + 0.04, y0 - 0.07, y0 + 0.01, 0.12, 15);
}
const glassAt = (k: MassSite) => (k.lod === 1 ? 0.09 : lift(k));

function sash(k: MassSite, e: Edge, c: number, w: number, y0: number, h: number, cols = 4, rows = 3) {
  const m = k.m, a = c - w / 2, b = c + w / 2, y1 = y0 + h, mid = y0 + h / 2, o = glassAt(k);
  casing(k, e, a, b, y0, y1);
  if (k.lod > 0) {
    pane(k, e, a, b, y0, y1, o, 1, 1, true);
    if (k.lod === 1 && cols > 1) {
      m.paint(flat(0x9aa0a0));
      quad(m, e, c - 0.035, c + 0.035, mid, y1, o + 0.05);
    }
    return;
  }
  pane(k, e, a, b, y0, y1, o);
  m.paint(TRIM);
  const g = o + 0.02, t = 0.016;
  blk(m, e, a, b, mid - 0.035, mid + 0.035, g + 0.015, 3, o);
  quad(m, e, a, a + 0.05, y0, y1, g); quad(m, e, b - 0.05, b, y0, y1, g);
  quad(m, e, a, b, y0, y0 + 0.06, g); quad(m, e, a, b, y1 - 0.05, y1, g);
  const ia = a + 0.04, ib = b - 0.04, lo = mid + 0.03, hi = y1 - 0.04;
  for (let i = 1; i < cols; i++) { const s = ia + ((ib - ia) * i) / cols; quad(m, e, s - t, s + t, lo, hi, g); }
  for (let j = 1; j < rows; j++) { const y = lo + ((hi - lo) * j) / rows; quad(m, e, ia, ib, y - t, y + t, g); }
}

function light(k: MassSite, e: Edge, c: number, w: number, y0: number, h: number, cols: number, rows: number, cw = 0.08) {
  casing(k, e, c - w / 2, c + w / 2, y0, y0 + h, cw);
  pane(k, e, c - w / 2, c + w / 2, y0, y0 + h, glassAt(k), cols, rows);
}


function leaf(k: MassSite, d: Door, cols: number, rows: number, panels: number) {
  const m = k.m, e = d.wall.e, y = d.ground + d.rise, a = d.s - d.w / 2, b = d.s + d.w / 2, top = y + d.h;
  const o = k.lod ? 0.16 : 0.125;
  m.paint(TRIM); quad(m, e, a, b, y, top, o);
  const ga = a + 0.15, gb = b - 0.15, g0 = y + d.h * 0.5, g1 = top - 0.14;
  m.paint(GLASS); quad(m, e, ga, gb, g0, g1, o + (k.lod ? 0.05 : 0.01));
  if (k.lod) return;
  m.paint(TRIM);
  const g = o + 0.025;
  for (let i = 1; i < cols; i++) { const s = ga + ((gb - ga) * i) / cols; blk(m, e, s - 0.022, s + 0.022, g0, g1, g, 12, o); }
  for (let j = 1; j < rows; j++) { const h = g0 + ((g1 - g0) * j) / rows; blk(m, e, ga, gb, h - 0.022, h + 0.022, g, 3, o); }
  blk(m, e, ga - 0.03, gb + 0.03, g0 - 0.06, g0, g + 0.02, 15, o);
  for (let i = 0; i < panels; i++) {
    const span = (g0 - 0.2 - (y + 0.18)) / panels, p0 = y + 0.18 + i * span + 0.05, p1 = p0 + span - 0.1;
    m.paint(SHADE); quad(m, e, ga, gb, p0, p1, o + 0.006);
    m.paint(TRIM); blk(m, e, ga + 0.05, gb - 0.05, p0 + 0.05, p1 - 0.05, o + 0.022, 15, o);
  }
  m.paint(flat(0x3a3530, SURF.metal)); blk(m, e, b - 0.11, b - 0.06, y + 0.95, y + 1.08, o + 0.06, 15, o);
}

function woodSteps(k: MassSite, d: Door, cheeks = false) {
  const m = k.m, e = d.wall.e, y = d.ground + d.rise, a = d.s - 0.62, b = d.s + 0.62, land = 0.8, n = 3, r = d.rise / n, t = 0.3;
  const end = land + (n - 1) * t;
  if (k.col) {
    m.ebox(e, a, b, d.ground - 0.5, y, 0, land, 1);
    m.faceTo([at(e, a, y, land), at(e, b, y, land), at(e, b, d.ground, end + t), at(e, a, d.ground, end + t)], e.nx, 1, e.nz);
    return;
  }
  if (k.lod === 2) { m.paint(DECK).faceTo([at(e, a, y, 0), at(e, b, y, 0), at(e, b, d.ground, end), at(e, a, d.ground, end)], e.nx, 1, e.nz); return; }
  m.paint(DECK);
  for (let i = 0; i < (k.lod ? 1 : n); i++) {
    const o0 = i ? land + (i - 1) * t : 0, o1 = k.lod ? end : land + i * t, top = y - i * r;
    m.ebox(e, a, b, k.lod ? d.ground - 0.3 : top - 0.06, top, o0, o1 + 0.03, 1);
    if (!k.lod) { m.paint(flat(0x6e665c, SURF.wood)).ebox(e, a + 0.04, b - 0.04, top - r - (i === n - 1 ? 0.3 : 0), top - 0.06, o0, o1 - 0.02, 3); m.paint(DECK); }
  }
  if (!k.lod) { m.paint(flat(0x6e665c, SURF.wood)).ebox(e, a + 0.04, b - 0.04, d.ground - 0.3, y - r, 0, land - 0.02, 3); }
  if (cheeks) {
    for (const [c0, c1] of [[a - 0.24, a], [b, b + 0.24]]) {
      m.paint(k.detail.style.ground!.wall).ebox(e, c0, c1, d.ground - 0.4, y + 0.12, 0, end, 3);
      m.paint(TRIM).ebox(e, c0 - 0.03, c1 + 0.03, y + 0.12, y + 0.2, 0, end + 0.03, k.lod);
    }
    return;
  }
  m.paint(TRIM);
  for (const s of [a + 0.03, b - 0.03]) {
    const hi = at(e, s, y + 0.9, land - 0.1), lo = at(e, s, d.ground + r + 0.85, end - 0.1);
    if (k.lod) { m.faceTo([at(e, s, y + 0.8, land - 0.1), at(e, s, d.ground + r + 0.75, end - 0.1), lo, hi], e.tx * (s < d.s ? -1 : 1), 0, e.tz * (s < d.s ? -1 : 1)); continue; }
    m.ebox(e, s - 0.05, s + 0.05, y, y + 0.95, land - 0.15, land - 0.05, 1);
    m.ebox(e, s - 0.05, s + 0.05, d.ground - 0.2, d.ground + r + 0.9, end - 0.15, end - 0.05, 1);
    m.beam(hi, lo, 0.07);
    m.beam(at(e, s, y + 0.9, 0.1), hi, 0.07);
    m.beam(at(e, s, y + 0.15, land - 0.1), at(e, s, d.ground + r + 0.12, end - 0.1), 0.05);
    for (let i = 1; i < 4; i++) {
      const f = i / 4, o = land - 0.1 + (end - land) * f, y0 = y + 0.15 + (d.ground + r + 0.12 - y - 0.15) * f;
      m.ebox(e, s - 0.02, s + 0.02, y0, y0 + 0.74, o - 0.02, o + 0.02, 3);
    }
  }
}


function fascia(k: MassSite, p: P3, q: P3, nx: number, nz: number, h = 0.2) {
  const m = k.m.paint(TRIM), f = k.lod ? 0.04 : 0.02;
  const A = (r: P3, dy: number): P3 => [r[0] + nx * f, r[1] + dy, r[2] + nz * f];
  m.faceTo([A(p, 0.01), A(q, 0.01), A(q, -h), A(p, -h)], nx, 0, nz);
  if (k.lod === 0) {
    const B = (r: P3): P3 => [r[0] - nx * 0.04, r[1] - h, r[2] - nz * 0.04];
    m.faceTo([A(p, -h), A(q, -h), B(q), B(p)], 0, -1, 0);
  }
}

function tail(m: MeshBuf, p: P3, q: P3, w = 0.035, h = 0.13) {
  let dx = q[0] - p[0], dz = q[2] - p[2];
  const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
  const S = (r: P3, s: number, dy: number): P3 => [r[0] - dz * s, r[1] - TH + dy, r[2] + dx * s];
  for (const s of [-w, w]) m.faceTo([S(p, s, 0), S(q, s, 0), S(q, s, -h * 0.7), S(p, s, -h)], -dz * s, 0, dx * s);
  m.faceTo([S(p, -w, -h), S(q, -w, -h * 0.7), S(q, w, -h * 0.7), S(p, w, -h)], 0, -1, 0);
}

function roofTrim(k: MassSite, b: number) {
  const m = k.m;
  if (k.lod === 2) return;
  m.paint(SOFFIT);
  for (const f of slopes(b)) m.faceTo(f.map(([x, y, z]): P3 => [x, y - TH, z]), 0, -1, 0);
  const M = (u: number, v: number) => P(b, u, main(v), v), C = (u: number, v: number) => P(b, u, cross(u), v);
  fascia(k, M(-O, L + O), M(W + O, L + O), 0, 1);
  fascia(k, M(-O, VR), M(-O, L + O), -1, 0); fascia(k, M(-O, VR), M(-O, VN - O), -1, 0);
  fascia(k, M(W + O, VR), M(W + O, L + O), 1, 0); fascia(k, M(W + O, VR), M(W + O, VN), 1, 0); fascia(k, M(W + O, VN), M(W + O, -O), 1, 0);
  fascia(k, C(-O, -ON), C(-O, VN - O), -1, 0);
  fascia(k, C(CU, -ON), C(-O, -ON), 0, -1); fascia(k, C(CU, -ON), C(CE + LAP, -ON), 0, -1);
  fascia(k, M(CE, -O), M(W + O, -O), 0, -1);
  const lap = onCross(b, [[CE, -ON], [CE + LAP, -ON], [CE + LAP, VN - LAP], [CE, VN]]);
  m.paint(k.detail.style.roof).faceTo(lap, 0, 1, 0);
  m.paint(SOFFIT).faceTo(lap.map(([x, y, z]): P3 => [x, y - TH, z]), 0, -1, 0);
  m.paint(k.detail.style.wall).faceTo([C(CE, 0), C(CE, VN), M(CE, 0)], 1, 0, 0);
  m.paint(SOFFIT).faceTo([C(CE, -O), C(CE, 0), M(CE, 0), M(CE, -O)], 1, 0, 0);
  m.faceTo([C(CE, -O), C(CE, 0), M(CE, 0), M(CE, -O)], -1, 0, 0);
  fascia(k, C(CE + LAP, -ON), C(CE + LAP, VN - LAP), 1, 0, 0.16);
  if (k.lod) return;
  m.paint(TRIM);
  const r = O - 0.06;
  for (let u = 0.3; u < W; u += 0.75) tail(m, M(u, L), M(u, L + r));
  for (let u = CE + 0.7; u < W; u += 0.75) tail(m, M(u, 0), M(u, -r));
  for (let v = 0.3; v < VN; v += 0.7) tail(m, C(0, v), C(-r, v));
  for (let v = VN + 0.4; v < L - 0.1; v += 0.85) { tail(m, M(0, v), M(-r, v)); tail(m, M(W, v), M(W + r, v)); }
  for (let u = 0.5; u < CE - 0.2; u += 0.85) tail(m, C(u, 0), C(u, -ON + 0.06));
  blk(m, south, 0, W, b + EAVE - 0.3, b + EAVE - TH, 0.03, 2);
  blk(m, west, 0, VN, b + EAVE - 0.36, b + EAVE - TH, 0.03, 2);
  blk(m, north, 0, W - CE, b + LOW - 0.36, b + LOW - TH, 0.03, 2);
  const cap = flat(shade(k.detail.style.roof.c, 0.9));
  m.paint(cap);
  const ridge = (p: P3, q: P3, du: number, dv: number) => {
    for (const s of [-1, 1]) {
      const F = (t: P3): P3 => [t[0] + du * s * 0.16, t[1] - 0.16 * PITCH + 0.015, t[2] + dv * s * 0.16], T = (t: P3): P3 => [t[0], t[1] + 0.03, t[2]];
      m.faceTo([T(p), T(q), F(q), F(p)], 0, 1, 0);
    }
  };
  ridge(M(-O, VR), M(W + O, VR), 0, 1);
  ridge(C(CU, -ON), C(CU, VN + CU), 1, 0);
}

function timbers(k: MassSite, e: Edge, c: number, apex: number, foot: number, n: number, gap: number) {
  const m = k.m, o = lift(k), half = (apex - foot) / PITCH, top = apex - 0.05;
  m.paint(INFILL).faceTo([at(e, c - half, foot, o), at(e, c + half, foot, o), at(e, c, top, o)], e.nx, 0, e.nz);
  if (k.lod === 2) return;
  m.paint(TRIM);
  const w = k.lod ? 0.07 : 0.06, d = k.lod ? o + 0.05 : 0.05;
  for (let i = 0; i < n; i++) {
    const s = c + (i - (n - 1) / 2) * gap, y = (x: number) => apex - PITCH * Math.abs(x - c) - 0.02;
    m.wall(e, s - w, s + w, foot, y(s - w), 0, 0, d, y(s + w));
    if (!k.lod) {
      m.faceTo([at(e, s - w, foot, 0), at(e, s - w, foot, d), at(e, s - w, y(s - w), d), at(e, s - w, y(s - w), 0)], -e.tx, 0, -e.tz);
      m.faceTo([at(e, s + w, foot, 0), at(e, s + w, foot, d), at(e, s + w, y(s + w), d), at(e, s + w, y(s + w), 0)], e.tx, 0, e.tz);
    }
  }
  if (k.lod) quad(m, e, c - half, c + half, foot - 0.06, foot + 0.08, d);
  else blk(m, e, c - half + 0.1, c + half - 0.1, foot - 0.05, foot + 0.08, 0.06, 3);
}

function spout(k: MassSite, e: Edge, s: number, b: number, top: number, reach = O) {
  if (k.lod) return;
  const m = k.m.paint(TRIM);
  blk(m, e, s - 0.045, s + 0.045, b + 0.1, top - 0.45, 0.12, 12, 0.03);
  m.beam(at(e, s, top - 0.47, 0.08), at(e, s, top - 0.12, reach - 0.05), 0.08);
}

function chimney(k: MassSite, b: number) {
  const m = k.m, u = 4.25, v = VR + 0.75, x = X0 + u, z = Z0 + v, y0 = b + main(v + 0.5) - 0.1, y1 = b + RIDGE + 0.6;
  m.paint(BRICK).box(x, y0, z, 0.9, y1 - y0, 0.7, 1, 0, k.lod === 2 ? 1 : 3);
  if (k.lod === 2) return;
  m.paint(flat(shade(BRICK.c, 0.85), SURF.brick)).box(x, y1 - 0.3, z, 1.07, 0.16, 0.87, 1, 0, 0);
  m.paint(flat(0x8f887e, SURF.concrete)).box(x, y1, z, 1.05, 0.08, 0.85, 1, 0, k.lod);
  if (k.lod) return;
  m.paint(IRON).box(x, y1 + 0.08, z, 0.5, 0.03, 0.34);
  m.paint(flat(0x4a4644, SURF.metal)).cyl(X0 + 1.6, b + RIDGE - 0.6, Z0 + VR + 0.6, 0.06, 0.06, 0.75, 6);
}


function bay(k: MassSite, b: number) {
  const m = k.m, e = east, c = L - 3.4, hw = 1.3, d = 0.65, y0 = b + 1.15, y1 = b + 3.05;
  const pts: XZ[] = [[c - hw, 0], [c - hw + 0.6, d], [c + hw - 0.6, d], [c + hw, 0]].map(([s, o]): XZ => { const p = at(e, s, 0, o); return [p[0], p[2]]; });
  if (k.col) { for (let i = 0; i < 3; i++) { const f = edgeAB(pts[i], pts[i + 1]); m.wall(f, 0, f.len, y0 - 1.2, y1, 0, 0); } return; }
  for (let i = 0; i < 3; i++) {
    const f = edgeAB(pts[i], pts[i + 1]), mid = f.len / 2, w = f.len - (i === 1 ? 0.4 : 0.3);
    m.paint(TRIM).wall(f, 0, f.len, y0 - (k.lod ? 1.3 : 0.25), y1, 0, 0);
    if (!k.lod) m.paint(k.detail.style.ground!.wall).wall(f, 0, f.len, b - 0.3, y0 - 0.25, 0, 0);
    sash(k, f, mid, w, y0 + 0.3, 1.35, i === 1 ? 4 : 3, 2);
  }
  const out = (i: number, g: number, y: number): P3 => { const s = [c - hw - g, c - hw + 0.6 - g * 0.4, c + hw - 0.6 + g * 0.4, c + hw + g][i]; return at(e, s, y, i === 0 || i === 3 ? 0 : d + g); };
  const r0 = at(e, c - 0.5, y1 + 0.55, 0), r1 = at(e, c + 0.5, y1 + 0.55, 0), g = 0.18;
  m.paint(k.detail.style.roof);
  m.faceTo([out(0, g, y1), out(1, g, y1), r0], 0, 1, 0);
  m.faceTo([out(1, g, y1), out(2, g, y1), r1, r0], 0, 1, 0);
  m.faceTo([out(2, g, y1), out(3, g, y1), r1], 0, 1, 0);
  if (k.lod < 2) {
    m.paint(SOFFIT).faceTo([out(0, g, y1 - 0.1), out(1, g, y1 - 0.1), out(2, g, y1 - 0.1), out(3, g, y1 - 0.1)], 0, -1, 0);
    for (let i = 0; i < 3; i++) { const f = edgeAB(pts[i], pts[i + 1]); fascia(k, out(i, g, y1), out(i + 1, g, y1), f.nx, f.nz, 0.12); }
  }
}

function diamonds(k: MassSite, e: Edge, c: number, y0: number) {
  const m = k.m, w = 1.95, h = 0.95, a = c - w / 2, b = c + w / 2, o = glassAt(k);
  casing(k, e, a, b, y0, y0 + h);
  pane(k, e, a, b, y0, y0 + h, o, k.lod ? 3 : 1, 1);
  if (k.lod) return;
  m.paint(TRIM);
  const g = o + 0.02, cw = w / 3;
  for (let i = 1; i < 3; i++) blk(m, e, a + i * cw - 0.05, a + i * cw + 0.05, y0, y0 + h, g + 0.02, 12, o);
  const bar = (s0: number, t0: number, s1: number, t1: number) => m.faceTo([at(e, s0 - 0.014, t0, g), at(e, s0 + 0.014, t0, g), at(e, s1 + 0.014, t1, g), at(e, s1 - 0.014, t1, g)], e.nx, 0, e.nz);
  for (let i = 0; i < 3; i++) {
    const x = a + i * cw + 0.05, iw = cw - 0.1, nx = 2, ny = 3;
    for (let p = 0; p < nx; p++) for (let q = 0; q < ny; q++) {
      const s = x + (iw * p) / nx, t = y0 + (h * q) / ny, ds = iw / nx, dt = h / ny;
      bar(s, t + dt / 2, s + ds / 2, t + dt); bar(s + ds / 2, t + dt, s + ds, t + dt / 2);
      bar(s, t + dt / 2, s + ds / 2, t); bar(s + ds / 2, t, s + ds, t + dt / 2);
    }
  }
}


function porchBay(k: MassSite, e: Edge, a: number, b: number, y: number, shake: Surf) {
  const m = k.m, o = lift(k), sill = y + 2.05, head = y + 2.82;
  m.paint(shake);
  if (k.lod) quad(m, e, a, b, y + 0.75, sill - 0.1, o); else blk(m, e, a, b, y + 0.75, sill - 0.1, 0.02, 0);
  if (k.lod === 2) { pane(k, e, a, b, sill, head, o); return; }
  pane(k, e, a, b, sill, head, o + 0.01, 4, 1);
  if (k.lod) return;
  m.paint(TRIM);
  blk(m, e, a - 0.02, b + 0.02, sill - 0.1, sill, 0.08, 15);
  blk(m, e, a - 0.02, b + 0.02, y + 0.65, y + 0.75, 0.06, 15);
  blk(m, e, a - 0.06, a, y + 0.65, head, 0.06, 12); blk(m, e, b, b + 0.06, y + 0.65, head, 0.06, 12);
}

function porch(k: MassSite, b: number) {
  const m = k.m, shake = k.model.detail![k.model.masses.findIndex((q) => q.part === 0)].style.wall;
  const d = k.doors[0];
  shell(k, b, porchSlopes(b));
  porchBay(k, pS, 1.95, 4.1, b, shake);
  porchBay(k, pW, 0.25, 1.95, b, shake);
  porchBay(k, pE, 0.25, 1.95, b, shake);
  if (k.lod < 2) {
    m.paint(SOFFIT);
    for (const f of porchSlopes(b)) m.faceTo(f.map(([x, y, z]): P3 => [x, y - TH, z]), 0, -1, 0);
    const h = porchAt(PU0 - PO, L), A = P(b, PU0 - PO, h, L), B = P(b, PU0 - PO, h, PV1 + PO), C = P(b, PU1 + PO, h, PV1 + PO), E = P(b, PU1 + PO, h, L);
    fascia(k, A, B, -1, 0, 0.18); fascia(k, B, C, 0, 1, 0.18); fascia(k, C, E, 1, 0, 0.18);
    for (const e of [pS, pW, pE]) {
      m.paint(flat(0xa9a69c, SURF.stucco));
      if (k.lod) quad(m, e, 0, e.len, b - 0.3, b + 0.55, 0.03); else blk(m, e, -0.02, e.len + 0.02, b - 0.4, b + 0.55, 0.03, 1);
      if (k.lod) continue;
      m.paint(TRIM);
      blk(m, e, -0.05, e.len + 0.05, b + PEAVE - 0.33, b + PEAVE - TH, 0.06, 2);
      for (const s of [0, e.len - 0.2]) if (!(e === pW && s === 0) && !(e === pE && s > 0)) blk(m, e, s - (s ? 0 : 0.05), s + 0.2 + (s ? 0.05 : 0), b + 0.55, b + PEAVE - 0.33, 0.05, 12);
    }
    if (!k.lod) { m.paint(TRIM); blk(m, pS, 1.62, 1.84, b + 0.55, b + PEAVE - 0.33, 0.05, 12); }
  }
  if (d) { leaf(k, d, 1, 1, 2); woodSteps(k, d); }
}


function house(k: MassSite, b: number) {
  const m = k.m, y = (h: number) => b + h;
  shell(k, b, slopes(b));
  roofTrim(k, b);
  chimney(k, b);
  const foot = y(6.05);
  timbers(k, west, VR, y(RIDGE), foot, 6, 0.72);
  timbers(k, east, L - VR, y(RIDGE), foot, 6, 0.72);
  const nc = W - CU;
  timbers(k, north, nc, y(CROSS), y(EAVE + 0.05), 6, 0.78);
  if (k.lod < 2) {
    m.paint(TRIM); quad(m, north, nc - 0.3, nc + 0.3, y(CROSS - 0.95), y(CROSS - 0.5), k.lod ? 0.15 : 0.07);
    m.paint(flat(0x8f8c84, SURF.louver)); quad(m, north, nc - 0.23, nc + 0.23, y(CROSS - 0.89), y(CROSS - 0.56), k.lod ? 0.2 : 0.085);
  }

  sash(k, west, 1.35, 0.95, y(1.45), 1.6);
  sash(k, west, 8.05, 0.8, y(1.85), 1.2, 4, 2);
  sash(k, west, VR - 2.55, 0.92, y(4.3), 1.6);
  sash(k, west, 4.95, 0.9, y(3.7), 1.6, 1, 1);
  sash(k, west, VR + 1.45, 0.85, y(4.75), 1.2, 4, 2);
  sash(k, east, L - (VR - 2.3), 0.92, y(4.3), 1.6);
  sash(k, east, L - (VR + 1.6), 0.92, y(4.3), 1.6);
  diamonds(k, east, L - 8.0, y(2.0));
  bay(k, b);
  sash(k, south, 5.55, 0.9, y(1.45), 1.6); sash(k, south, 7.05, 0.9, y(1.45), 1.6);
  sash(k, south, 6.3, 0.8, y(3.95), 1.05, 3, 2);
  sash(k, north, nc + 1.45, 0.95, y(1.45), 1.6); sash(k, north, nc - 1.45, 0.95, y(1.45), 1.6);
  sash(k, north, nc + 1.45, 0.9, y(3.85), 1.45); sash(k, north, nc - 1.45, 0.9, y(3.85), 1.45);
  if (k.lod < 2) {
    light(k, west, 1.45, 0.75, y(0.22), 0.38, 3, 1, 0.07);
    light(k, west, 8.0, 0.7, y(0.22), 0.38, 3, 1, 0.07);
    light(k, east, L - 8.0, 0.75, y(0.22), 0.38, 3, 1, 0.07);
    light(k, north, nc, 0.75, y(0.22), 0.38, 3, 1, 0.07);
  }
  spout(k, west, 0.25, b, y(EAVE - PITCH * O));
  spout(k, south, 4.85, b, y(EAVE - PITCH * O));
  spout(k, east, 0.3, b, y(EAVE - PITCH * O));

  for (const d of k.doors) {
    if (d.wall.e.nx < -0.5) { leaf(k, d, 2, 2, 3); continue; }
    leaf(k, d, 1, 1, 2);
    if (d.rise >= 0.08) woodSteps(k, d, true);
    if (k.lod === 0) {
      const e = d.wall.e, f = d.ground + d.rise, t = f + d.h, hw = d.w / 2;
      m.paint(TRIM);
      blk(m, e, d.s - hw - 0.2, d.s - hw, f, t, 0.26, 12); blk(m, e, d.s + hw, d.s + hw + 0.2, f, t, 0.26, 12);
      blk(m, e, d.s - hw - 0.2, d.s + hw + 0.2, t, t + 0.24, 0.26, 14);
      blk(m, e, d.s - hw - 0.27, d.s + hw + 0.27, t + 0.24, t + 0.32, 0.29, 15);
    }
  }
}

export default {
  id: 'osm:way/1375441339',
  keepCorrections: true,
  arrange(city, model, reg) {
    const i0 = model.masses.findIndex((q) => q.part === 0), i1 = model.masses.findIndex((q) => q.part === 1);
    if (i0 < 0 || i1 < 0 || !model.detail) return;
    D.prepare(city, model, reg, { doors: 'all', noSteps: 'all', noSign: true });
    const q0 = model.masses[i0], q1 = model.masses[i1], d0 = model.detail[i0], d1 = model.detail[i1], b = q0.y0;
    q0.y1 = b + SHELL;
    const bare = { faces: [], walls: [], flat: [], eaves: [], ridges: [], withGable: undefined, variant: undefined };
    d0.roof = { ...d0.roof, ...bare, shape: 'gabled', eave: b + SHELL, top: b + RIDGE, heightAt: (x, z) => b + roofAt(x - X0, z - Z0) };
    d1.roof = { ...d1.roof, ...bare, shape: 'hipped', eave: q1.y1, top: b + PEAVE + PRISE, heightAt: (x, z) => b + porchAt(x - X0, z - Z0) };
    for (const d of [d0, d1]) { d.gables = undefined; d.elements = []; d.style.bands = false; d.style.cornice = 0; }
    for (const w of d0.walls) w.style.bands = false;
  },
  draw(k) {
    const q0 = k.model.masses.find((q) => q.part === 0);
    if (!q0) return;
    if (k.mass.part === 0) house(k, q0.y0);
    else if (k.mass.part === 1) porch(k, q0.y0);
  },
  collide(k) {
    const q0 = k.model.masses.find((q) => q.part === 0);
    if (!q0) return;
    if (k.mass.part === 0) { shell(k, q0.y0, slopes(q0.y0)); bay(k, q0.y0); for (const d of k.doors) if (d.rise >= 0.08) woodSteps(k, d, true); }
    else if (k.mass.part === 1) { shell(k, q0.y0, porchSlopes(q0.y0)); if (k.doors[0]) woodSteps(k, k.doors[0]); }
  },
} satisfies Site;
