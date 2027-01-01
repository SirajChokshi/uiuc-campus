import { MODE, SURF, type MassSite, type Model, type P3, type Site, type Surf, type XZ } from './_api.ts';
import { craftDoor } from '../realism/mf-craft-doors.ts';
import { bareEntry } from '../realism/mf-craft-entry2.ts';
import * as Signs from '../realism/mf-craft-signs.ts';
import { S, dim, FRAME, JOINT, PRECAST, SLATE, CLAD, SOFFIT, ALU, MULLION, CONC, DECK, PARAPET, HEAD, SIDE_HEAD, FOOT, win, glazed, FA, FB, FT, FJ, FHD, FSL, FROWS, FCOLS, FW, FRH, FIELD_GLASS, L_GLASS, G_LOBBY, F_FRONT, F_BACK, F_L, F_R, F_T, F_B, POST, HBAR, Pen, pen, around, wbox, wflat, parapet } from './_309-green-kit.ts';
import { DRIVE0, DRIVE1, driveShell, east, west, south } from './_309-green-sides.ts';
import { bikeDecal, curb, downlight, entryPanel, frontPier, roller } from './_309-green-front.ts';
import { westTower, eastTower, core, roofGear } from './_309-green-towers.ts';


const wallFacing = (model: Model, i: number, nx: number, nz: number) => model.detail![i].walls.find((w) => w.e.nx * nx + w.e.nz * nz > 0.9);

const REC = 1.3, REC1 = 5.5;
const MAIN0 = REC1 + 0.7 + 1.25, MAIN1 = MAIN0 + 1.2, SILL = -0.5357;
const PAVE = S(0x8f8e8b, SURF.concrete);
const DOOR = { kind: 'storefront' as const, color: 0xc4c8cb, frame: 0xc4c8cb, handle: 'pull' as const, closer: true, threshold: true, casing: 'none' as const };
interface Front { P: Pen; y: number; tr: number; line: number; }
const even = (a: number, b: number, n: number) => Array.from({ length: n + 1 }, (_, i) => a + ((b - a) * i) / n);

function storefront(F: Front, xs: number[], o: number, open = false, from = F.y) {
  const { P, y, tr, line } = F, a = xs[0], b = xs[xs.length - 1], low = from <= y;
  if (low) P.q(ALU, a, b, FOOT, y, o);
  P.lobby(a, b, from, HEAD, line, o);
  if (P.far) return;
  const f = P.close ? POST : F_FRONT;
  xs.forEach((s, i) => {
    const inner = i > 0 && i < xs.length - 1;
    if (open && inner) {
      P.box(ALU, s - 0.03, s + 0.03, tr, HEAD, o, o + 0.06, f);
      P.q(SEAM, s - 0.012, s + 0.012, y, tr, o + 0.003);
    } else P.box(ALU, s - 0.035, s + 0.035, from, HEAD, o, o + 0.06, f);
  });
  if (low) P.box(ALU, a, b, tr, tr + 0.09, o, o + 0.075, P.close ? HBAR : F_FRONT);
  if (!P.near) return;
  if (low) P.box(ALU, a, b, y, y + 0.14, o, o + 0.07, F_FRONT | F_T);
  P.box(ALU, a, b, HEAD - 0.1, HEAD, o, o + 0.07, F_FRONT | F_B);
}
const SEAM = S(0x6d7378), SPANDREL = S(0x343a3d);

function entry(F: Front, a: number, b: number, o: number, leaves: number) {
  const { P, y, tr } = F;
  P.q(ALU, a, b, FOOT, y, o);
  craftDoor(P.k, { e: P.e, s0: a, s1: b, y0: y, y1: tr + 0.06 }, { ...DOOR, leaves, inside: true, o });
  storefront(F, [a, b], o, false, tr + 0.06);
}

function front(P: Pen) {
  const L = P.L, door = P.k.doors[0];
  const A = FA, B = FB, C = 31.4, T = FT, LT = 19.4, D = 0.85;
  const g0 = 0.9, g1 = C;
  P.q(SLATE, C, L, HEAD, DECK);
  P.q(SLATE, L, L + CLAD, HEAD, PARAPET); P.side(SLATE, L + CLAD, HEAD, PARAPET, 0, CLAD, 1); P.flat(SLATE, L, L + CLAD, PARAPET, 0, CLAD); P.side(SLATE, 0, LT, PARAPET, 0, CLAD, -1);
  P.q(SLATE, 0, C, LT, DECK);
  parapet(P, SLATE, 0, L);
  const lo = 0.1;
  P.mirror(L_GLASS, A, C, T, LT, 22, lo);
  P.glass(L_GLASS, MULLION, B, C, HEAD, T, T - 6 * 2.4, 3, lo, 19);
  P.side(SLATE, A, T, LT, -0.1, lo, -1);

  const j = FJ, hd = FHD, sl = FSL, gi = P.far ? 0.12 : 0.06;
  const ia = A + j, ib = B - j, i0 = HEAD + sl, i1 = T - hd;
  P.q(FRAME, A, ia, HEAD, T, D); P.q(FRAME, ib, B, HEAD, T, D);
  P.q(FRAME, ia, ib, i1, T, D); P.q(FRAME, ia, ib, HEAD, i0, D);
  P.side(FRAME, A, HEAD, T, -0.2, D, -1); P.side(FRAME, B, HEAD, T, -0.1, D, 1);
  P.flat(FRAME, A, B, T, -0.1, D); P.flat(SOFFIT, A, B, HEAD, -0.2, D, -1);
  P.reveal(dim(FRAME, 0.95), ia, ib, i0, i1, gi, D, 0.82);
  const rows = FROWS, cols = FCOLS, rh = FRH, cw = FW;
  P.mirror(FIELD_GLASS, ia, ib, i0, i1, cols, gi);
  if (P.near) {
    const jo = D + 0.012, jw = 0.007;
    for (let i = 0; i <= cols && P.k.close; i++) {
      const s = ia + i * cw;
      P.q(JOINT, s - jw, s + jw, i1, T, jo); P.q(JOINT, s - jw, s + jw, HEAD, i0, jo);
    }
    for (let i = 1; i < rows && P.k.close; i++) {
      const h = i0 + i * rh;
      P.q(JOINT, A, ia, h - jw, h + jw, jo); P.q(JOINT, ib, B, h - jw, h + jw, jo);
      P.side(JOINT, A - 0.012, h - jw, h + jw, -0.2, D, -1);
    }
    for (let s = 1.8; s < B - 1; s += 2 * cw) downlight(P, s, HEAD, 0.5);
  }

  const sill = -0.42, go = P.far ? 0.08 : 0.04;
  const ds = 21.2, dw = 1.26, dh = door ? door.ground + door.rise - P.base + door.h : 2.05;
  const y = dh - (door ? door.h : 2.45);
  frontPier(P, -0.03, g0, y, -REC - 0.1, 0.12);
  const F: Front = { P, y, tr: dh, line: Math.min(sill, y) };
  const sign = Signs.frame(P.k, P.e);

  const r0 = g0, r1 = REC1, ro = P.far ? go : -REC;
  if (!P.far) {
    P.flat(SOFFIT, r0, r1, HEAD, ro, 0, -1, 0.75);
    const at = (s: number, o: number) => P.p(s, P.ground(s, o) + 0.01, o);
    P.m.paint(PAVE).faceTo([at(r0, ro), at(r1, ro), at(r1, 0.3), at(r0, 0.3)], 0, 1, 0);
    if (P.near) for (const s of [2.2, 4.4]) downlight(P, s, HEAD, ro / 2);
  }
  storefront(F, [r0, 2.3, 3.6, 4.3], ro);
  entry(F, 4.3, r1, ro, 1);
  if (P.near) {
    roller(P, r0, 2.3, HEAD - 0.1, HEAD - dh - 0.35, ro); roller(P, 2.3, 3.6, HEAD - 0.1, 0.9, ro);
    Signs.mark(sign, { kind: 'square', text: '309', face: 'bold' }, 2.95, y + 1.6, 0.75, { o: ro + 0.01, color: 0xe8701c, color2: 0x2a1a10 });
  }
  frontPier(P, r1, r1 + 0.7, y, ro - 0.1, 0.22);
  const p0 = r1 + 0.7, p1 = MAIN0, p2 = MAIN1;
  storefront(F, [p0, p1], go);
  if (P.near) {
    P.q(S(0xd9dcde), p0 + 0.06, p1 - 0.06, y + 1.05, dh - 0.06, go + 0.01);
    P.q(S(0x2c2f6e), p0 + 0.06, p1 - 0.06, y + 0.15, y + 1.05, go + 0.01);
    Signs.lettering(sign, '309', (p0 + p1) / 2, y + 1.85, { o: go + 0.012, h: 0.36, w: 0.95, face: 'bold', style: 'flat', color: 0x23262c });
    Signs.lettering(sign, 'GREEN', (p0 + p1) / 2, y + 1.42, { o: go + 0.012, h: 0.14, w: 0.9, track: 0.2, face: 'sans', style: 'flat', color: 0x23262c });
    Signs.lettering(sign, ['NOW', 'LEASING'], (p0 + p1) / 2, y + 0.62, { o: go + 0.012, h: 0.13, w: 0.9, face: 'sans', style: 'flat', color: 0xf2f2f0 });
  }
  entry(F, p1, p2, go, 1);
  const w1 = p2 + 5.4;
  storefront(F, [p2, p2 + 1.8, p2 + 3.6, w1], go, true);
  Signs.lettering(sign, 'LEASING OFFICE', (p2 + w1) / 2, y + 1.5, { o: go + 0.004, h: 0.6, w: 5.1, stretch: 0.7, track: 0.04, face: 'sans', style: 'flat', color: 0xffffff });
  storefront(F, [w1, w1 + 1.5], go);
  if (P.near) Signs.mark(sign, { kind: 'square', text: '309', face: 'sans' }, w1 + 0.75, y + 1.5, 0.6, { o: go + 0.01, color: 0xc9ced2, color2: 0x3a4046 });
  const east = even(w1 + 1.5, ds - dw, 2);
  storefront(F, east, go);
  storefront(F, [ds - dw, ds + dw + 0.1], go);
  const d0 = B + 0.6, d1 = d0 + 1.25, west = even(ds + dw + 0.1, d0, 2);
  storefront(F, west, go);
  entry(F, d0, d1, go, 1);
  storefront(F, [d1, g1], go);
  if (P.near) {
    entryPanel(P, p2, y, go);
    for (const xs of [east, west]) bikeDecal(P, (xs[0] + xs[1]) / 2, y + 1.25, go);
    roller(P, d1, g1, HEAD - 0.1, 0.8, go);
    for (const s of [8, 20]) P.k.castLight(P.p(s, -3, 2.5), { intensity: 3, range: 14 });
  }
  frontPier(P, g1, g1 + 0.7, y, 0, 0.3);
  const wa = g1 + 0.7, wb = L - 1.3;
  P.q(ALU, wa, wb, FOOT, y, go);
  P.lobby(wa, wb, y, dh, F.line, go);
  P.q(SPANDREL, wa, wb, dh, HEAD, go);
  P.q(PRECAST, wb, L, FOOT, HEAD, 0);
  if (!P.far) {
    for (let i = 0; i <= 4; i++) { const s = wa + ((wb - wa) * i) / 4; P.box(ALU, s - 0.035, s + 0.035, y, dh, go, go + 0.06, P.close ? POST : F_FRONT); }
    P.box(ALU, wa, wb, dh - 0.04, dh + 0.05, go, go + 0.075, P.close ? HBAR : F_FRONT);
  }
  if (P.near) P.box(ALU, wa, wb, y, y + 0.14, go, go + 0.07, F_FRONT | F_T);
  P.flat(SOFFIT, B, C, HEAD, -0.1, Math.max(lo, go), -1);
  P.flat(dim(SLATE, 0.9), g1, L + CLAD, HEAD, -0.1, CLAD, -1);
  P.side(CONC, wb, FOOT, HEAD, 0, go, 1);
  P.side(MULLION, C, HEAD, LT, 0, lo, 1); P.flat(MULLION, 0, C, LT, 0, lo);
  P.flat(SLATE, A, 0, LT, -0.1, lo);
}


const IRON = S(0x3b3632);
const CLOTH = S(0x4d4a48), CANVAS = [S(0xd2c6ae), S(0xd9cdb6)], LINING = S(0xa89c86), VALANCE = S(0xcbbfa8);

function slabQ(k: MassSite, c: Surf, q: P3[], n: P3) { k.m.paint(c).faceTo(q, n[0], n[1], n[2]); k.m.faceTo(q, -n[0], -n[1], -n[2]); }

function lounger(k: MassSite, x: number, z: number, dir: number) {
  const y = k.model.base + DECK;
  const at3 = (u: number, v: number, h: number): P3 => (dir ? [x + u, y + h, z + v] : [x + v, y + h, z + u]);
  if (dir) wbox(k, CLOTH, x + 0.55, x + 1.9, z, z + 0.68, DECK + 0.26, DECK + 0.34, 1);
  else wbox(k, CLOTH, x, x + 0.68, z + 0.55, z + 1.9, DECK + 0.26, DECK + 0.34, 1);
  slabQ(k, CLOTH, [at3(0.55, 0, 0.34), at3(0.55, 0.68, 0.34), at3(0.05, 0.68, 0.85), at3(0.05, 0, 0.85)], dir ? [1, 1, 0] : [0, 1, 1]);
  if (k.close) for (const u of [0.6, 1.77]) slabQ(k, IRON, [at3(u, 0.02, 0), at3(u, 0.66, 0), at3(u, 0.66, 0.26), at3(u, 0.02, 0.26)], dir ? [1, 0, 0] : [0, 0, 1]);
}

function chair(k: MassSite, x: number, z: number, dx: number, dz: number) {
  const y = k.model.base + DECK;
  k.m.paint(IRON).box(x, y + 0.42, z, 0.46, 0.04, 0.46, 1, 0, 1);
  const bx = x + dx * 0.22, bz = z + dz * 0.22, wx = dz ? 0.23 : 0, wz = dx ? 0.23 : 0;
  slabQ(k, IRON, [[bx - wx, y + 0.46, bz - wz], [bx + wx, y + 0.46, bz + wz], [bx + wx, y + 0.88, bz + wz], [bx - wx, y + 0.88, bz - wz]], [dx, 0, dz]);
  if (k.close) slabQ(k, IRON, [[x - wx, y, z - wz], [x + wx, y, z + wz], [x + wx, y + 0.42, z + wz], [x - wx, y + 0.42, z - wz]], [dx, 0, dz]);
}

function umbrella(k: MassSite, x: number, z: number) {
  const y = k.model.base + DECK;
  k.m.paint(IRON).cyl(x, y, z, 0.03, 0.03, 2.7, 4, false);
  k.m.cyl(x, y + 0.7, z, 0.62, 0.62, 0.04, 8);
  for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) chair(k, x + dx * 0.85, z + dz * 0.85, dx, dz);
  const rim = (i: number): P3 => [x + Math.cos(i * 0.7854) * 1.45, y + 2.2, z + Math.sin(i * 0.7854) * 1.45];
  const lo = (p: P3): P3 => [p[0], p[1] - 0.12, p[2]];
  const tip: P3 = [x, y + 2.7, z];
  for (let i = 0; i < 8; i++) {
    const a = rim(i), b = rim(i + 1);
    k.m.paint(CANVAS[i % 2]).faceTo([a, b, tip], 0, 1, 0);
    k.m.paint(LINING).faceTo([a, b, tip], 0, -1, 0);
    if (k.close) slabQ(k, VALANCE, [a, b, lo(b), lo(a)], [Math.cos((i + 0.5) * 0.7854), 0, Math.sin((i + 0.5) * 0.7854)]);
  }
}

function pool(k: MassSite, x0: number, x1: number, z0: number, z1: number) {
  const cope = S(0xd9d2c4, SURF.dressed), water = S(0x5cc8f0);
  if (k.lod === 2) { wflat(k, water, x0, x1, z0, z1, DECK + 0.15); return; }
  const t = 0.45, h = DECK + 0.1;
  wbox(k, cope, x0 - t, x1 + t, z0 - t, z0, DECK, h); wbox(k, cope, x0 - t, x1 + t, z1, z1 + t, DECK, h);
  wbox(k, cope, x0 - t, x0, z0, z1, DECK, h); wbox(k, cope, x1, x1 + t, z0, z1, DECK, h);
  wflat(k, S(0x2a6fb0), x0, x1, z0, z1, DECK + 0.04);
  wflat(k, water, x0 + 0.18, x1 - 0.18, z0 + 0.18, z1 - 0.18, DECK + 0.055);
  if (k.lod) return;
  const R = around(k, x0 + 0.01, x1 - 0.01, z0 + 0.01, z1 - 0.01);
  for (const P of [R.N, R.S, R.E, R.W]) P.back(S(0x24508c), 0, P.L, DECK + 0.04, h, 0);
}

function ladder(k: MassSite, x: number, z: number) {
  const y = k.model.base + DECK;
  k.m.paint(S(0xd0d4d8));
  for (const dx of [-0.25, 0.25]) {
    const X = x + dx;
    k.m.beam([X, y + 0.1, z - 0.3], [X, y + 0.9, z - 0.3], 0.045);
    k.m.beam([X, y + 0.9, z - 0.3], [X, y + 0.9, z + 0.12], 0.045);
    k.m.beam([X, y + 0.9, z + 0.12], [X, y + 0.05, z + 0.12], 0.045);
  }
}

function deck(k: MassSite) {
  pool(k, -612.6, -597.9, -261.6, -257.6);
  pool(k, -621.2, -616.8, -261.8, -257.9);
  if (k.lod === 2) return;
  const x0 = -613.5, x1 = -597, za = -263.7, zb = -261.0, ha = DECK + 3.05, hb = DECK + 3.3, y = k.model.base;
  const sh = S(0xdfe6ea), steel = S(0xd5d8da);
  const P3s = (x: number, f: number, dh = 0): P3 => [x, y + ha + (hb - ha) * f + dh, za + (zb - za) * f];
  const sheet = [P3s(x0, 0), P3s(x1, 0), P3s(x1, 1), P3s(x0, 1)];
  k.m.paint(sh).faceTo(sheet, 0, 1, 0);
  k.m.paint(S(0xc4d0d8)).faceTo(sheet, 0, -1, 0);
  if (k.close) {
    for (let i = 0; i <= 16; i += 2) { const x = x0 + ((x1 - x0) * i) / 16; k.m.paint(steel).beam(P3s(x, 0, -0.04), P3s(x, 1, -0.04), i % 4 ? 0.06 : 0.1); }
    k.m.paint(steel).beam(P3s(x0, 0.5, -0.03), P3s(x1, 0.5, -0.03), 0.05);
  }
  k.m.paint(steel).beam(P3s(x0, 1, -0.04), P3s(x1, 1, -0.04), 0.12);
  k.m.beam(P3s(x0, 0, -0.04), P3s(x1, 0, -0.04), 0.12);
  for (let i = 0; i <= 4; i++) { const x = x0 + ((x1 - x0) * i) / 4; wbox(k, steel, x - 0.12, x + 0.12, -262.35, -262.11, DECK, DECK + 3.12, 3); }
  wbox(k, steel, x0, x1, -262.3, -262.16, DECK + 3.0, DECK + 3.2, 0);
  if (k.lod) return;
  const joint = S(0x9a968e), jy = DECK + 0.015;
  if (k.close) for (let x = -627.6; x < -590; x += 1.2) wflat(k, joint, x - 0.012, x + 0.012, -275.5, -256.3, jy);
  if (k.close) for (let z = -275.4; z < -256.3; z += 1.2) wflat(k, joint, -628.1, -590.1, z - 0.012, z + 0.012, jy);
  for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) lounger(k, x0 + 0.55 + i * ((x1 - x0) / 4) + j * 1.15, -264.3, 0);
  for (let z = -262.2; z < -257.5; z += 1.25) lounger(k, -594.4, z, 1);
  if (k.close) ladder(k, -611.4, -261.6);
  umbrella(k, -605.5, -268.2); umbrella(k, -605.5, -272.4); umbrella(k, -624.8, -260);
  const R = S(0x6c7278);
  for (const [a, b] of [[[-628.3, -255.8], [-589.7, -256.1]], [[-628.4, -266], [-628.33, -255.9]], [[-589.67, -256.2], [-589.73, -264]]] as [XZ, XZ][]) {
    const P = pen(k, a, b);
    P.box(R, 0, P.L, PARAPET + 0.55, PARAPET + 0.61, -0.03, 0.03, k.close ? F_FRONT | F_BACK | F_T | F_B : F_FRONT | F_BACK);
    P.box(R, 0, P.L, PARAPET + 0.28, PARAPET + 0.31, -0.015, 0.015, F_FRONT | F_BACK);
    const n = Math.round(P.L / 2);
    for (let i = 0; i <= n; i++) { const s = (P.L * i) / n; P.box(R, s - 0.025, s + 0.025, PARAPET, PARAPET + 0.56, -0.025, 0.025, k.close ? F_FRONT | F_BACK | F_L | F_R : F_FRONT | F_BACK); }
  }
}


const ready = (m: Model) => m.masses.length === 5 && m.masses.every((q, i) => q.part === i);

export default {
  id: 'osm:way/207763577',
  style(st, { model }) {
    if (!ready(model)) return;
    st.win = { ...st.win, mode: MODE.none };
    st.ground = undefined; st.top = undefined; st.second = undefined;
    st.exact = true; st.bands = false; st.cornice = 0; st.plinthH = 0; st.parapet = 0; st.trimGiven = true;
    st.feat = new Set(['no_clutter', 'no_sign', 'no_cornice']);
  },
  arrange(_city, model) {
    if (!ready(model)) return;
    for (const d of model.detail!) for (const w of d.walls) {
      w.fit = { cuts: [{ s0: -1, s1: w.e.len + 1, y0: -1e4, y1: 1e4 }], panels: [], balconies: [], shades: [], crests: [], portals: [], dormers: [], bows: [], bands: [], crossings: [] };
    }
    const e = wallFacing(model, 0, 1, 0);
    if (e?.fit) e.fit.portals.push({ s0: DRIVE0, s1: DRIVE1, top: model.base + SIDE_HEAD, arch: false, trim: false, vault: 0 });
    for (const o of model.doors ?? []) if (!o.main && o.kind === 'garage') bareEntry(model, o);
    const n = wallFacing(model, 0, 0, -1);
    if (n?.fit) n.fit.portals.push({ s0: 0.9, s1: REC1, top: model.base + HEAD, arch: false, trim: false, vault: 0 });
    for (const o of model.doors ?? []) if (o.main) {
      o.s = (MAIN0 + MAIN1) / 2; o.w = MAIN1 - MAIN0 - 0.12;
      o.rise = Math.max(0, model.base + SILL - o.ground); o.kind = 'store';
      o.wall.style = { ...o.wall.style, ground: { wall: o.wall.style.wall, win: { ...glazed(G_LOBBY, o.wall.style.win), mode: MODE.none, floorH: 4.3 }, bay: 1.5, h: 4.3, frontOnly: false, pattern: 'none' } };
      model.detail![o.mass].ids.set(o.wall.style, [0, 0, 0]);
    }
  },
  *draw(k) {
    if (!ready(k.model)) return;
    const part = k.mass.part;
    if (part === 0) {
      for (const w of k.detail.walls) {
        const P = new Pen(k, w.e);
        if (w.e.nz < -0.9) front(P); else if (w.e.nz > 0.9) south(P); else if (w.e.nx > 0.9) east(P); else west(P);
        if (w.e.nz < -0.9) curb(P);
        yield;
      }
      deck(k);
    } else if (part === 1) yield* westTower(k);
    else if (part === 2) yield* eastTower(k);
    else if (part === 3) core(k);
    roofGear(k, part);
  },
  collide(k) {
    if (!ready(k.model) || k.mass.part !== 0) return;
    const n = wallFacing(k.model, 0, 0, -1);
    if (n) {
      const P = new Pen(k, n.e), o = k.doors[0] ?? k.model.doors?.[0], y = o ? o.ground + o.rise - P.base : -0.54;
      curb(P);
      P.q(ALU, 0.9, REC1, FOOT, HEAD, -REC); P.flat(ALU, 0.9, REC1, HEAD, -REC, 0, -1); P.flat(ALU, 0.9, REC1, Math.min(y, P.ground(3, -0.6)), -REC, 0.1);
      P.side(ALU, 0.9, FOOT, HEAD, -REC, 0, 1); P.side(ALU, REC1, FOOT, HEAD, -REC, 0, -1);
    }
    const e = wallFacing(k.model, 0, 1, 0);
    if (e) driveShell(new Pen(k, e.e));
  },
} satisfies Site;
