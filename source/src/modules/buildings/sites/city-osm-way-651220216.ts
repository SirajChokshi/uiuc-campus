
import { MODE, SURF, at, edgeAB, pt2, shade, type Edge, type MassSite, type P3, type Site, type Surf, type Win, type XZ } from './_api.ts';
import * as D from './_city-0-kit.ts';

const WHITE: Surf = { s: SURF.plain, c: 0xeeeeea };
const SOFFIT: Surf = { s: SURF.plain, c: 0xf4f1ea };
const DARK: Surf = { s: SURF.plain, c: 0x4a2a2c };
const WALK: Surf = { s: SURF.concrete, c: 0xa8a59e };
const LOT: Surf = { s: SURF.concrete, c: 0x8a8987 };
const JOINT: Surf = { s: SURF.plain, c: 0x6c6b6a };
const BOLLARD: Surf = { s: SURF.plain, c: 0xb89a48 };
const BLIND: Surf = { s: SURF.plain, c: 0x9aa19c };
const IRON: Surf = { s: SURF.plain, c: 0x2a2b2d };
const RED: Surf = { s: SURF.plain, c: 0xa8244a };
const PAPER: Surf = { s: SURF.plain, c: 0xe4e4e0 };
const MULCH: Surf = { s: SURF.gravel, c: 0x5a4a3e };

const F = edgeAB([877.75, -977.35], [877.75, -970.0]);
const NW = edgeAB([878.2, -970.0], [854.9, -970.3]);
const P = edgeAB([854.9, -970.3], [854.8, -959.2]);
const G0 = 1.85, G1 = 5.65, HEAD = 2.4, DEPTH = 0.65;
const BAND0 = 2.62, BAND1 = 3.0, RISE = 1.15;
const WALK0 = 2.78, WALK1 = 3.02, OUT = 0.95;
const SX = 891.2, SZ = -980.4;

const quad = (k: MassSite, e: Edge, s0: number, s1: number, y0: number, y1: number, o = 0) => k.m.wall(e, s0, s1, y0, y1, s0, y0, o);
const shelf = (k: MassSite, e: Edge, s0: number, s1: number, y: number, o0: number, o1: number, up: number) =>
  k.m.faceTo([at(e, s0, y, o0), at(e, s1, y, o0), at(e, s1, y, o1), at(e, s0, y, o1)], 0, up, 0);
const end = (k: MassSite, e: Edge, s: number, y0: number, y1: number, o0: number, o1: number, f: number) =>
  k.m.faceTo([at(e, s, y0, o0), at(e, s, y0, o1), at(e, s, y1, o1), at(e, s, y1, o0)], e.tx * f, 0, e.tz * f);
const flat = (k: MassSite, x0: number, z0: number, x1: number, z1: number, y: number, up = 1) =>
  k.m.faceTo([[x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1]], 0, up, 0);
const inset = (e: Edge, d: number): Edge => edgeAB(pt2(e, 0, -d), pt2(e, e.len, -d));

function bar(k: MassSite, e: Edge, s0: number, s1: number, y0: number, y1: number, d: number) {
  if (k.lod === 0) k.m.relief(e, s0, s1, y0, y1, d);
  else if (k.lod === 1) quad(k, e, s0, s1, y0, y1, d);
}
function stile(k: MassSite, e: Edge, s: number, w: number, y0: number, y1: number, d: number) {
  quad(k, e, s - w, s + w, y0, y1, d);
  if (k.lod === 0) { end(k, e, s - w, y0, y1, 0, d, -1); end(k, e, s + w, y0, y1, 0, d, 1); }
}
function rail(k: MassSite, e: Edge, s0: number, s1: number, y0: number, y1: number, d: number) {
  quad(k, e, s0, s1, y0, y1, d);
  if (k.lod === 0) { shelf(k, e, s0, s1, y1, 0, d, 1); shelf(k, e, s0, s1, y0, 0, d, -1); }
}
function ledge(k: MassSite, e: Edge, s0: number, s1: number, y0: number, y1: number, d: number) {
  quad(k, e, s0, s1, y0, y1, d);
  shelf(k, e, s0, s1, y1, -0.1, d, 1);
  if (k.lod === 2) return;
  shelf(k, e, s0, s1, y0, -0.1, d, -1);
  end(k, e, s0, y0, y1, -0.1, d, -1); end(k, e, s1, y0, y1, -0.1, d, 1);
}

const glassOf = (k: MassSite, glass = 0x3a434b): Win => ({ ...k.detail.style.win, frame: DARK.c, glass, cols: 1, rows: 1 });

function post(k: MassSite, [x, z]: XZ, y1: number, w = 0.18) {
  const g = k.groundY(x, z) - 0.2;
  if (k.col) { k.m.box(x, g, z, w, y1 - g, w, 1, 0, 3); return; }
  k.m.paint(WHITE);
  if (k.lod === 1) {
    k.m.faceTo([[x - 0.1, g, z - 0.1], [x - 0.1, g, z + 0.1], [x - 0.1, y1, z + 0.1], [x - 0.1, y1, z - 0.1]], -1, 0, 0);
    k.m.faceTo([[x - 0.1, g, z - 0.1], [x + 0.1, g, z - 0.1], [x + 0.1, y1, z - 0.1], [x - 0.1, y1, z - 0.1]], 0, 0, -1);
    k.m.faceTo([[x - 0.1, g, z + 0.1], [x + 0.1, g, z + 0.1], [x + 0.1, y1, z + 0.1], [x - 0.1, y1, z + 0.1]], 0, 0, 1);
    return;
  }
  k.m.box(x, g, z, w, y1 - g, w, 1, 0, 3);
  k.m.box(x, y1 - 0.08, z, w + 0.08, 0.08, w + 0.08, 1, 0, 2);
  k.m.box(x, y1 - 0.15, z, w + 0.04, 0.07, w + 0.04, 1, 0, 2);
  k.m.box(x, g, z, w + 0.04, 0.45, w + 0.04);
}

const BAYS = 6, W0 = 2.4, W1 = NW.len - 0.25;
const walkPosts = (): XZ[] => Array.from({ length: BAYS + 1 }, (_, i) => pt2(NW, W0 + ((W1 - W0) * i) / BAYS, OUT - 0.16));
const wingPosts: XZ[] = [[878.3, -978.3], [882.3, -978.3], [886.3, -978.3]];
const porchPosts = (): XZ[] => [1.05, 5.9, 10.15].map((s) => pt2(P, s, -0.2));

function rowlock(k: MassSite, e: Edge, s0: number, s1: number, y: number) {
  const w = k.detail.style.wall;
  k.m.paint({ s: w.s, c: shade(w.c, 0.9) });
  if (k.lod > 0) { if (k.lod === 1) quad(k, e, s0, s1, y - 0.1, y, 0.05); return; }
  quad(k, e, s0, s1, y - 0.12, y - 0.03, 0.07);
  k.m.faceTo([at(e, s0, y - 0.03, 0.07), at(e, s1, y - 0.03, 0.07), at(e, s1, y + 0.02, 0), at(e, s0, y + 0.02, 0)], 0, 1, 0);
  shelf(k, e, s0, s1, y - 0.12, 0, 0.07, -1);
  end(k, e, s0, y - 0.12, y - 0.02, 0, 0.07, -1); end(k, e, s1, y - 0.12, y - 0.02, 0, 0.07, 1);
  if (!k.close) return;
  k.m.paint({ s: w.s, c: shade(w.c, 0.65) });
  for (let s = s0 + 0.08; s < s1; s += 0.08) quad(k, e, s, s + 0.012, y - 0.12, y - 0.03, 0.075);
}

function light(k: MassSite, e: Edge, s0: number, s1: number, y0: number, y1: number, blind = 0) {
  k.pane(e, s0, s1, y0, y1, 0.02, glassOf(k), MODE.punched);
  if (k.lod === 2) return;
  if (blind) {
    const yb = y1 - (y1 - y0) * blind;
    k.m.paint(BLIND); quad(k, e, s0, s1, yb, y1, 0.03);
    if (k.close) { k.m.paint({ s: SURF.plain, c: shade(BLIND.c, 0.86) }); for (let y = yb + 0.08; y < y1; y += 0.09) quad(k, e, s0, s1, y, y + 0.015, 0.036); }
  }
  k.m.paint(DARK);
  const t = 0.06;
  stile(k, e, s0, t, y0, y1, 0.09); stile(k, e, s1, t, y0, y1, 0.09);
  rail(k, e, s0 - t, s1 + t, y1 - t, y1 + t, 0.1); rail(k, e, s0 - t, s1 + t, y0 - t, y0 + t, 0.1);
  rowlock(k, e, s0 - 0.1, s1 + 0.1, y0 - t);
}

function front(k: MassSite) {
  const st = k.detail.style, b = k.model.base, y = k.mass.y1, L = F.len, top = y + RISE, BK = -0.6;
  k.m.paint(st.wall);
  if (k.lod === 2) {
    quad(k, F, 0, L, b - 0.3, top);
    k.pane(F, G0, G1, b + 0.05, b + HEAD, 0.04, glassOf(k, 0x262b30), MODE.ribbon);
  } else {
    quad(k, F, 0, G0, b - 0.3, top); quad(k, F, G1, L, b - 0.3, top); quad(k, F, G0, G1, b + HEAD, top);
    end(k, F, G0, b - 0.3, b + HEAD, -DEPTH, 0, 1); end(k, F, G1, b - 0.3, b + HEAD, -DEPTH, 0, -1);
    k.m.paint({ s: st.wall.s, c: shade(st.wall.c, 0.8) }); shelf(k, F, G0, G1, b + HEAD, -DEPTH, 0, -1);
    const R = inset(F, DEPTH), w = (G1 - G0) / 3, win = glassOf(k, 0x262b30);
    for (let i = 0; i < 3; i++) k.pane(R, G0 + i * w, G0 + (i + 1) * w, b, b + HEAD, 0.02, win, MODE.punched);
    k.m.paint(DARK);
    for (let i = 0; i <= 3; i++) stile(k, R, G0 + i * w, 0.06, b, b + HEAD, 0.1);
    rail(k, R, G0, G1, b + HEAD - 0.1, b + HEAD, 0.1); rail(k, R, G0, G1, b - 0.05, b + 0.22, 0.1);
    if (k.lod === 0) {
      k.m.paint(WALK); shelf(k, F, G0, G1, b + 0.09, -DEPTH, 0.02, 1);
      k.m.paint({ s: st.wall.s, c: shade(st.wall.c, 0.9) }); quad(k, F, G0 - 0.1, G1 + 0.1, b + HEAD, b + HEAD + 0.2, 0.012);
      if (k.close) { k.m.paint({ s: st.wall.s, c: shade(st.wall.c, 0.65) }); for (let s = G0 - 0.1; s < G1 + 0.1; s += 0.085) quad(k, F, s, s + 0.012, b + HEAD, b + HEAD + 0.2, 0.018); }
    }
  }
  k.m.paint(st.wall);
  end(k, F, 0, b - 0.3, top, BK, 0, -1); end(k, F, L, b - 0.3, y, BK, 0, 1);
  const back = -2.6, hi = top - 0.1, lo = y + 0.6, foot = y - 0.1, n0 = 0.2;
  k.m.faceTo([at(F, n0, foot, BK), at(F, n0, foot, back), at(F, n0, lo, back), at(F, n0, hi, BK)], -F.tx, 0, -F.tz);
  k.m.faceTo([at(F, n0, foot, BK), at(F, 0, foot, BK), at(F, 0, top, BK), at(F, n0, top, BK)], -F.nx, 0, -F.nz);
  k.m.paint(st.roof);
  k.m.faceTo([at(F, n0 - 0.08, hi, BK), at(F, L, hi, BK), at(F, L, lo, back), at(F, n0 - 0.08, lo, back)], 0, 1, 0);
  k.m.paint(WHITE);
  k.m.faceTo([at(F, L, foot, 0), at(F, L, foot, back), at(F, L, lo, back), at(F, L, hi, BK), at(F, L, hi, 0)], F.tx, 0, F.tz);
  if (k.lod < 2) bar(k, F, L - 0.4, L, y - 0.15, top - 0.4, 0.04);
  if (k.lod === 2) { quad(k, F, 0, L, top - 0.4, top, 0.08); shelf(k, F, 0, L, top, BK, 0.08, 1); }
  else {
    k.m.ebox(F, -0.08, L + 0.08, top - 0.42, top - 0.12, BK - 0.04, 0.1, 2);
    k.m.ebox(F, -0.2, L + 0.2, top - 0.14, top + 0.02, BK - 0.1, 0.24);
    if (k.lod === 0) { k.m.ebox(F, -0.14, L + 0.14, top - 0.22, top - 0.14, BK - 0.06, 0.17, 2); k.m.ebox(F, -0.11, L + 0.11, top - 0.46, top - 0.42, BK - 0.04, 0.13, 2); }
  }
  if (k.lod === 0) {
    const s = L - 0.75;
    stile(k, F, s, 0.045, b + 0.1, b + BAND0, 0.09);
    k.m.ebox(F, s - 0.045, s + 0.045, b + 0.08, b + 0.17, 0, 0.3, 1);
  }
}

function wrap(k: MassSite) {
  const b = k.model.base, y0 = b + BAND0, y1 = b + BAND1;
  const x0 = 877.35, x1 = 886.55, z0 = -978.5, z1 = -970.9;
  k.m.paint(WHITE);
  const W = edgeAB([x0, z0], [x0, z1]), N = edgeAB([x1, z0], [x0, z0]);
  quad(k, W, 0, W.len, y0, y1); quad(k, N, 0, N.len, y0, y1);
  end(k, W, W.len, y0, y1, -0.5, 0, 1); end(k, N, 0, y0, y1, -1.45, 0, -1);
  flat(k, x0, z0, 877.8, z1, y1); flat(k, 877.8, z0, x1, -977.0, y1);
  if (k.lod === 2) return;
  k.m.paint(SOFFIT); flat(k, x0, z0, 877.8, z1, y0, -1); flat(k, 877.8, z0, x1, -977.0, y0, -1);
  if (k.lod === 0) {
    k.m.paint(WHITE);
    k.m.ebox(W, -0.06, W.len + 0.06, y1 - 0.02, y1 + 0.06, -0.5, 0.06);
    k.m.ebox(N, -0.06, N.len - 0.44, y1 - 0.02, y1 + 0.06, -1.45, 0.06);
    k.m.paint({ s: SURF.plain, c: shade(WHITE.c, 0.9) });
    k.m.relief(W, 0, W.len, y0, y0 + 0.06, 0.02, true); k.m.relief(N, 0, N.len, y0, y0 + 0.06, 0.02, true);
  }
  const S = edgeAB([886.3, -977.1], [878.2, -977.2]);
  for (const c of [2.1, 6.2]) light(k, S, c - 1.1, c + 1.1, b + 0.6, b + 2.3);
}

function walk(k: MassSite) {
  const b = k.model.base, w = (W1 - W0) / BAYS;
  k.m.paint(WHITE);
  ledge(k, NW, W0 - 0.4, NW.len + 0.05, b + WALK0, b + WALK1, OUT);
  if (k.lod === 0) { k.m.ebox(NW, W0 - 0.45, NW.len + 0.1, b + WALK1 - 0.02, b + WALK1 + 0.05, 0, OUT + 0.05); }
  for (let i = 0; i < BAYS; i++) {
    const c = W0 + w * (i + 0.5);
    light(k, NW, c - 0.75, c + 0.75, b + 0.75, b + 2.3, i === 1 || i === 4 ? 0.5 : 0);
  }
}

function porch(k: MassSite) {
  const b = k.model.base, y = k.mass.y1, R = inset(P, 1.6), s0 = 0.45, s1 = P.len - 0.45;
  light(k, R, 1.6, 3.7, b + 0.5, b + 2.55, 1);
  light(k, R, 6.9, 9.0, b + 0.5, b + 2.55);
  const d = k.doors.find((o) => o.main);
  if (d && k.lod < 2) {
    const c = d.s, h = d.w / 2, y0 = d.ground + d.rise, y1 = y0 + d.h;
    k.m.paint(DARK);
    if (k.lod === 0) {
      k.m.relief(R, c - h - 0.14, c - h + 0.01, y0, y1 + 0.14, 0.2); k.m.relief(R, c + h - 0.01, c + h + 0.14, y0, y1 + 0.14, 0.2);
      k.m.relief(R, c - h, c + h, y1 - 0.01, y1 + 0.14, 0.2);
      rail(k, R, c - h, c + h, y0, y0 + 0.25, 0.08);
      k.m.paint({ s: SURF.metal, c: 0xb8bcc0 }).ebox(R, c + h - 0.16, c + h - 0.13, y0 + 0.85, y0 + 1.35, 0.05, 0.12);
    } else { stile(k, R, c - h - 0.07, 0.07, y0, y1 + 0.14, 0.1); stile(k, R, c + h + 0.07, 0.07, y0, y1 + 0.14, 0.1); rail(k, R, c - h, c + h, y1, y1 + 0.14, 0.1); }
  }
  k.m.paint(WHITE);
  quad(k, P, s0 - 0.05, s1 + 0.05, b + 2.74, y, 0.06);
  if (k.lod === 2) return;
  shelf(k, P, s0 - 0.05, s1 + 0.05, b + 2.74, -0.4, 0.06, -1);
  k.m.paint(SOFFIT); shelf(k, P, s0, s1, b + 2.88, -1.6, -0.4, -1);
  k.m.faceTo([at(P, s1, b + 2.74, -0.4), at(P, s0, b + 2.74, -0.4), at(P, s0, b + 2.88, -0.4), at(P, s1, b + 2.88, -0.4)], -P.nx, 0, -P.nz);
  k.m.paint(WALK);
  if (k.lod === 0) k.m.ebox(P, s0, s1, b - 0.6, b + 0.0, -1.6, 0.0, 1);
  else shelf(k, P, s0, s1, b, -1.6, 0.3, 1);
  if (k.lod > 0) return;
  k.m.paint(BOLLARD);
  for (const s of [1.35, 6.2]) { const [x, z] = pt2(P, s, 0.2); k.m.cyl(x, b - 0.2, z, 0.07, 0.07, 1.25, 8); }
}

function pave(k: MassSite, x0: number, z0: number, x1: number, z1: number, surf: Surf, joints = false) {
  const step = k.lod === 0 ? 4.5 : k.lod === 1 ? 12 : 40, lift = k.lod === 2 ? 0.15 : 0.07;
  const nx = Math.max(1, Math.ceil((x1 - x0) / step)), nz = Math.max(1, Math.ceil((z1 - z0) / step));
  const G = (i: number, j: number, up = 0, dx = 0, dz = 0): P3 => { const x = x0 + ((x1 - x0) * i) / nx, z = z0 + ((z1 - z0) * j) / nz; return [x + dx, k.groundY(x, z) + lift + up, z + dz]; };
  k.m.paint(surf);
  for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) k.m.faceTo([G(i, j), G(i + 1, j), G(i + 1, j + 1), G(i, j + 1)], 0, 1, 0);
  if (!joints || k.lod > 0) return;
  k.m.paint(JOINT);
  const t = 0.02, u = 0.012;
  for (let i = 1; i < nx; i++) for (let j = 0; j < nz; j++) k.m.faceTo([G(i, j, u, -t), G(i, j, u, t), G(i, j + 1, u, t), G(i, j + 1, u, -t)], 0, 1, 0);
  for (let j = 1; j < nz; j++) for (let i = 0; i < nx; i++) k.m.faceTo([G(i, j, u, 0, -t), G(i + 1, j, u, 0, -t), G(i + 1, j, u, 0, t), G(i, j, u, 0, t)], 0, 1, 0);
}

function arrow(k: MassSite, e: Edge, s: number, y: number, r: number, left = false) {
  const o = 0.012, t = r * 0.16;
  const tri = (a: number[], c: number[], d: number[]) => k.m.faceTo([a, c, d].map(([u, v]) => at(e, s + u * r, y + v * r, o)), e.nx, 0, e.nz);
  if (left) {
    quad(k, e, s + 0.5 * r - t, s + 0.5 * r + t, y - r, y + 0.4 * r + t, o);
    quad(k, e, s - 0.4 * r, s + 0.5 * r, y + 0.4 * r - t, y + 0.4 * r + t, o);
    tri([-1, 0.4], [-0.3, 0.95], [-0.3, -0.15]);
  } else {
    quad(k, e, s - t, s + t, y - r, y + 0.2 * r, o);
    tri([0, 1], [-0.6, 0.15], [0.6, 0.15]);
  }
}

function monument(k: MassSite) {
  const g = k.groundY(SX, SZ), y0 = g + 0.95, y1 = g + 3.35, W = 2.7;
  if (k.col) { k.m.box(SX, g - 0.3, SZ, 0.4, 3.65, W); return; }
  const e = edgeAB([SX - 0.15, SZ - W / 2], [SX - 0.15, SZ + W / 2]);
  const r0 = y1 - 1.05, r1 = y1 - 0.62;
  k.m.paint(IRON).box(SX, g - 0.3, SZ, 0.26, 1.25, W - 0.5);
  if (k.lod < 2) k.m.box(SX, y0 - 0.05, SZ, 0.28, y1 - y0 + 0.1, W + 0.1, 1, 0, 0);
  if (k.lod === 0) { k.m.paint({ s: SURF.plain, c: 0x8d8f91 }); quad(k, edgeAB([SX + 0.15, SZ + W / 2], [SX + 0.15, SZ - W / 2]), 0, W, y0, y1); }
  if (k.lod === 2) { k.m.paint(PAPER); quad(k, e, 0, W, y0, r0, 0.02); quad(k, e, 0, W, r1, y1, 0.02); k.m.paint(RED); quad(k, e, 0, W, r0, r1, 0.02); return; }
  k.m.paint(PAPER); quad(k, e, 0, W, y0, r0); quad(k, e, 0, W, r1, y1);
  k.m.paint(RED); quad(k, e, 0, W, r0, r1);
  if (k.lod > 0) return;
  const label = (text: string, s: number, y: number, w: number, h: number, fg: number, bg: number, lines?: string[]) =>
    k.signs.push({ text, ...(lines ? { lines } : {}), p: at(e, s, y, 0.01), nx: -1, nz: 0, w, h, fg, bg, serif: false, lit: false });
  label('Carle', 1.55, y1 - 0.31, 1.9, 0.6, 0x8e2a45, 0xf2f2ee);
  label('EMERGENCY', 1.5, (r0 + r1) / 2, 2.2, 0.34, 0xffffff, RED.c);
  const row = (r0 - y0) / 3, mid = (i: number) => r0 - row * (i + 0.5);
  label('Hospital Entrance', 1.55, mid(0), 2.15, row * 0.8, 0x2c2c2c, 0xf2f2ee);
  label('Orchard', 1.7, mid(1) - row / 2, 1.8, row * 1.8, 0x2c2c2c, PAPER.c, ['Orchard', 'McCullough']);
  k.m.paint(PAPER); arrow(k, e, 0.24, (r0 + r1) / 2, 0.13, true);
  k.m.paint(IRON);
  for (let i = 0; i < 3; i++) arrow(k, e, 0.24, mid(i), 0.12);
  k.m.paint({ s: SURF.plain, c: 0x2f4f8f });
  for (const i of [1, 2]) quad(k, e, 0.48, 0.74, mid(i) - 0.13, mid(i) + 0.13, 0.012);
  k.m.paint(PAPER);
  for (const i of [1, 2]) { quad(k, e, 0.55, 0.59, mid(i) - 0.09, mid(i) + 0.09, 0.018); quad(k, e, 0.59, 0.68, mid(i) - 0.01, mid(i) + 0.09, 0.018); }
  k.m.paint({ s: SURF.plain, c: 0x8e2a45 });
  for (let i = 0; i < 7; i++) { const h = i % 6 < 2 || i > 4 ? 0.08 : 0.22, yy = y1 - 0.5 + i * 0.058; quad(k, e, 0.45 - h, 0.45 + h, yy, yy + 0.034, 0.012); }
  pave(k, SX - 1.3, SZ - 1.9, SX + 1.2, SZ + 1.9, MULCH);
  k.m.paint(WALK).box(SX - 1.35, g - 0.3, SZ, 0.15, 0.45, 4.0);
  k.m.paint(IRON);
  const fx = SX - 1.1;
  for (const h of [0.25, 0.85]) k.m.beam([fx, g + h, SZ - 1.9], [fx, g + h, SZ + 1.9], 0.035);
  for (const z of [-1.9, 0, 1.9]) k.m.box(fx, g, SZ + z, 0.06, 1.02, 0.06);
  const pitch = k.close ? 0.13 : 0.26;
  for (let z = SZ - 1.9 + pitch; z < SZ + 1.85; z += pitch) k.m.faceTo([[fx, g + 0.15, z - 0.012], [fx, g + 0.15, z + 0.012], [fx, g + 0.96, z + 0.012], [fx, g + 0.96, z - 0.012]], -1, 0, 0);
}

function vents(k: MassSite) {
  if (k.lod > 0) return;
  k.m.paint({ s: SURF.plain, c: 0x3c3d41 });
  const spots: XZ[] = [[861.5, -964.2], [864, -964.2], [866.5, -964.2], [871, -962.6], [873, -962.6], [875, -962.6], [877, -962.6], [883.4, -972.5], [883.4, -970], [883.4, -967.5], [883.4, -965]];
  for (const [x, z] of spots) k.m.box(x, k.detail.roof.heightAt(x, z) - 0.12, z, 0.36, 0.3, 0.36);
}

export default {
  id: 'osm:way/651220216',
  keepCorrections: true,
  arrange(city, model, reg) {
    D.prepare(city, model, reg, { doors: 'none', noSign: true });
    for (const d of model.doors ?? []) if (d.main) d.color = DARK.c;
  },
  collide(k) {
    if (k.index !== 0) return;
    const b = k.model.base;
    k.m.ebox(F, 0, G0, b - 0.3, b + 3.2, -0.6, 0); k.m.ebox(F, G1, F.len, b - 0.3, b + 3.2, -0.6, 0);
    for (const p of [...walkPosts(), ...wingPosts, ...porchPosts()]) post(k, p, b + 2.8);
    monument(k);
  },
  draw(k) {
    if (k.index !== 0) return;
    const b = k.model.base;
    front(k); wrap(k); walk(k); porch(k);
    if (k.lod < 2) {
      for (const p of walkPosts()) post(k, p, b + WALK0);
      for (const p of wingPosts) post(k, p, b + BAND0);
      for (const p of porchPosts()) post(k, p, b + 2.74);
    }
    pave(k, 844.6, -982.75, 854.9, -960.0, LOT, true);
    pave(k, 854.9, -982.75, 878.3, -971.6, LOT, true);
    pave(k, 854.9, -971.6, 878.3, -970.0, WALK);
    pave(k, 878.3, -982.75, 889.5, -978.9, LOT);
    pave(k, 878.3, -978.9, 886.1, -977.05, WALK);
    pave(k, 886.1, -978.9, 889.5, -962.0, WALK);
    if (k.lod < 2) { pave(k, 884.0, -962.0, 889.5, -955.0, WALK); pave(k, 863.4, -956.5, 884.0, -955.0, WALK); }
    monument(k); vents(k);
    if (k.lod === 2) return;
    const walls = D.outerWalls(k).filter((q) => q.e.len > 3 && (q.e.nz > 0.9 || q.e.nx > 0.9));
    D.eaves(k, walls, { frieze: 0.22, brackets: 'none', color: WHITE });
    D.sill(k, D.windows(k, walls), { kind: 'brick', color: k.detail.style.wall });
  },
} satisfies Site;
