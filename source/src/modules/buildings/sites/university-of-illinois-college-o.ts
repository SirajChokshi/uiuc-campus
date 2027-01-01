
import { site as unloadSite, type KitSite as UnloadSite } from '../realism/mf-site-kit.ts';
import { bare, fitOf, plainWall } from '../fixes/foellinger-kit.ts';
import * as Garage from '../realism/mf-craft-garage.ts';
import * as Signs from '../realism/mf-craft-signs.ts';
import * as CW from '../realism/mf-craft-windows.ts';
import * as P from '../realism/mf-parts.ts';
import { SURF, type Surf, type Win } from './_api.ts';
import { DECK, entranceCourt, floorOf } from './_university-of-illinois-college-o-court.ts';
import { block, wornSheet } from './_university-of-illinois-college-o-form.ts';
import { Build, NO, built, dim, dirOf, faceOn, leaves, lineOf, open, r2, spread, type Doorway, type Face, type Pen, type Side } from './_university-of-illinois-college-o-kit.ts';

const ID = 'osm:way/104338289';
const BAR = 0, BAR_G = 1, RET = 2, RET_G = 3, PAV = 4, LIB = 8, PLANT = 10, LINK = 11, EAST = 12, UPPER = 13, FILL = 14;
const SOFFIT = 3.4, UNDER = 3.37, FRAME_TOP = 7.3, EAVE = 10.3, SLAB = 0.8;
const PX = [-368.1, -361.8, -357.0, -352.3, -347.5], PH = [10.3, 8.5, 6.9, 5.2], PZ = 709.5, PZ1 = 733;
const SEGS: [number, number, number, number][] = [[-451.4, -440.3, 690.4, 2], [-440.3, -433.4, 691.8, 1], [-433.4, -411.2, 690.4, 4], [-411.2, -403.6, 691.8, 1], [-403.6, -374.0, 690.4, 6]];
const PIER = 1.15, DEPTH = 0.7;
const CZ = [694.6, 697.6, 700.6, 703.6, 706.6, 709.5];
const DOCK = -377.4;

const ALU = 0xd3d6d6, GLASS = 0x3d4a50;
const S = (c: number, s: number = SURF.plain): Surf => ({ c, s });
const METAL = S(ALU, SURF.metal), FASCIA = S(0xe4e5e2, SURF.metal), FASCIA2 = S(0xc9cccb, SURF.metal), CEIL = S(0xb0a898, SURF.dressed);
const ROOF = S(0xd0d2d2, SURF.membrane), DARKGLASS = S(0x23292c, SURF.glass), PANEL = S(0x1b1f22, SURF.panel), IRON = S(0x2e3033, SURF.metal);
const LAMP = S(0xffdcae, SURF.lamp);
const LOUVRE = S(0x9a9c9c, SURF.louver), UNIT = S(0xb5b7b5, SURF.metal);

interface Look { brick: Surf; conc: Surf; tan: Surf; spandrel: Surf; stone: Surf }
const CURTAIN: Partial<Win> = { frame: ALU, glass: GLASS, lit: 1, frameW: 0.05 };
const SASH: Partial<Win> = { frame: ALU, glass: GLASS, cols: 2, rows: 2, frameW: 0.06, recess: 0.18, deep: true, lit: 0.4 };

const division = (w: number) => (w > 3.3 ? [0.27, 0.12, 0.27, 0.34] : w > 2.3 ? [0.42, 0.16, 0.42] : [0.4, 0.2, 0.4]);

function sash(B: Build, F: Side, c: number, w: number, y0: number, y1: number, dark = true, reveal?: Surf, o: CW.WindowOpts = {}) {
  const t0 = c - w / 2, t1 = c + w / 2, [s0, s1] = F.span(t0, t1);
  y0 = r2(y0);
  const stack: CW.Spec[] = dark
    ? [{ share: 0.3, fill: 'spandrel', fillSurf: DARKGLASS }, { share: 0.28, kind: 'fixed' }, 0.28, 0.14]
    : [{ share: 0.4 }, 0.42, 0.18];
  const opts: CW.WindowOpts = {
    lights: division(w).map((share) => ({ share, stack })),
    frame: ALU, frameW: 0.055, mullion: 0.06, bar: 0.05, glass: GLASS, lit: 0.5, depth: 0.12, sill: false, reveal, blinds: y0 > 3 ? 0.35 : 0, ...o,
  };
  fitOf(F.w).cuts.push({ s0, s1, y0: F.y(y0), y1: F.y(y1) });
  B.first(F.i, (g) => { CW.window(CW.on(g.k, F.w), { s0, s1, y0, y1 }, { ...opts, mount: 'open' }); });
  return [t0, t1, y0, y1];
}

function roofSlab(g: Pen, x0: number, z0: number, x1: number, z1: number, y: number, skip = 0) {
  const top = y + SLAB;
  g.use(ROOF).flat(x0, z0, x1, z1, top);
  g.use(CEIL).flat(x0, z0, x1, z1, y, -1);
  const sides = skip | NO.top | NO.under;
  if (g.lod > 0) { g.use(FASCIA).slab(x0, z0, x1, z1, y, top, sides); return; }
  g.use(FASCIA).slab(x0, z0, x1, z1, y, y + 0.56, sides);
  g.use(S(0x8d9295, SURF.metal)).slab(x0, z0, x1, z1, y + 0.56, y + 0.6, sides);
  const e = (m: number) => (skip & m ? 0 : 0.03);
  g.use(FASCIA2).slab(x0 - e(NO.lo), z0 - e(NO.back), x1 + e(NO.hi), z1 + e(NO.front), y + 0.6, top + 0.03, skip | NO.top);
  g.use(FASCIA2);
  if (!(skip & NO.back)) g.flat(x0 - e(NO.lo), z0 - 0.03, x1 + e(NO.hi), z0 + 0.25, top + 0.03);
  if (!(skip & NO.front)) g.flat(x0 - e(NO.lo), z1 - 0.25, x1 + e(NO.hi), z1 + 0.03, top + 0.03);
  if (!(skip & NO.hi)) g.flat(x1 - 0.25, z0 + (skip & NO.back ? 0 : 0.25), x1 + 0.03, z1 - (skip & NO.front ? 0 : 0.25), top + 0.03);
  if (!(skip & NO.lo)) g.flat(x0 - 0.03, z0 + (skip & NO.back ? 0 : 0.25), x0 + 0.25, z1 - (skip & NO.front ? 0 : 0.25), top + 0.03);
  if (g.close && !(skip & NO.back)) for (let x = x0 + 1.5; x < x1 - 0.5; x += 1.5) g.use(FASCIA2).slab(x - 0.008, z0 - 0.008, x + 0.008, z0, y + 0.02, y + 0.56, NO.front | NO.top | NO.under);
}

function downlight(g: Pen, x: number, z: number, y: number) {
  if (g.lod) return;
  g.use(LAMP).flat(x - 0.2, z - 0.2, x + 0.2, z + 0.2, y - 0.015, -1);
}


function bar(B: Build, L: Look) {
  const up = B.mass(BAR).i, G = B.wall(BAR_G, 'N', -400)!;
  const base = B.m.base, H = floorOf(B);
  for (const [x0, x1, z, n] of SEGS) {
    const inset = z > 691;
    const F = B.wall(BAR, 'N', (x0 + x1) / 2)!;
    const back = lineOf(F), out = back - z;
    const pitch = (x1 - x0 - PIER) / n;
    const axes = inset ? [x0 - PIER / 2, x1 + PIER / 2] : Array.from({ length: n + 1 }, (_, j) => x0 + PIER / 2 + j * pitch);
    const piers = inset ? [] : axes;
    const mids = axes.slice(1).map((p, j) => (p + axes[j]) / 2);
    const clear = inset ? x1 - x0 : pitch - PIER;
    const w2 = r2(Math.min(3.0, clear - 0.5)), w3 = r2(Math.min(2.9, clear - 0.7));
    F.coat(x0, x1, SOFFIT, FRAME_TOP, L.conc);
    const h2 = mids.map((c) => sash(B, F, c, w2, 4.15, 6.6, true, L.conc));
    const h3 = mids.map((c) => sash(B, F, c, w3, 7.75, 9.75, false));
    for (const c of mids) { const w = r2(Math.min(3.8, clear - 0.1)); sash(B, G, c, w, Math.max(0.05, H(c + w / 2, 694.2) + 0.03), UNDER, true, undefined, { lit: 1 }); }
    const front = faceOn('N', z, base, x0, x1);
    const foot = Math.min(B.ground(x0, z), B.ground(x1, z)) - 0.5;

    B.solid(up, (g) => { for (const p of piers) g.post(p, z + DEPTH / 2, PIER, DEPTH, foot, SOFFIT, 0); });
    B.on(up, (g) => {
      g.use(L.conc);
      for (const p of piers) if (g.lod > 1) g.face(front, p - PIER / 2, p + PIER / 2, foot, SOFFIT, 0); else block(g, p - PIER / 2, z + 0.005, p + PIER / 2, z + DEPTH, foot, UNDER, { top: false, c: 0.06, worn: 1, damp: 0.1 });
      if (g.lod > 1) { g.use(L.conc).face(front, x0, x1, UNDER, FRAME_TOP, 0); g.use(DARKGLASS); for (const h of h2) g.face(front, h[0], h[1], h[2], h[3], 0.05); }
      else { g.use(L.conc); wornSheet(g, front, x0, x1, UNDER, FRAME_TOP, 0, h2, -out); }
      g.flat(x0, z, x1, back, FRAME_TOP);
      g.use(CEIL).flat(x0, z, x1, 694.2, UNDER, -1);
      g.use(L.conc);
      if (!inset) g.slab(x0, z, x1, back, UNDER, FRAME_TOP, NO.back | NO.front | NO.top | NO.under);
      if (g.lod < 2) {
        g.use(L.brick).sheet(F, x0, x1, FRAME_TOP, 10.7, 0.22, h3, 0);
        g.box(F, x0, x1, FRAME_TOP, 10.7, 0, 0.22, NO.front | NO.back | NO.under);
      }
      if (g.lod) return;
      for (const c of mids) {
        downlight(g, c, 692.8, UNDER);
        g.use(L.conc).box(F, c - w3 / 2 - 0.05, c + w3 / 2 + 0.05, 7.68, 7.76, 0, 0.28);
      }
      if (g.close) {
        g.use(dim(L.conc, 0.72));
    const skip = NO.back | NO.under | (g.close ? 0 : NO.lo | NO.hi);
        for (const p of piers.slice(1, -1)) g.face(front, p - 0.012, p + 0.012, UNDER, FRAME_TOP, 0.006);
      }
    });
  }

  for (const F of [...B.walls(BAR), ...B.walls(BAR_G)]) {
    const d = dirOf(F), line = lineOf(F);
    if (d === 'N' || (d === 'E' && line > -380)) continue;
    for (const [a, z, lo] of open(F)) {
      const len = z - a;
      if (F.q.part === BAR && lo < SOFFIT + 0.1) B.on(F.i, (g) => { if (g.lod < 2) g.use(L.conc).box(F, a, z, SOFFIT - 0.15, SOFFIT + 0.2, 0, 0.07); });
      if (len < 3.5) continue;
      const n = Math.max(1, Math.round(len / 4.8)), pitch = r2(len / n), c0 = (a + z) / 2 - ((n - 1) * pitch) / 2;
      if (F.q.part === BAR_G) B.row(F, c0, 2.4, 0.8, 1.9, { ...SASH, cols: 3 }, n, pitch);
      else {
        if (lo < 4) B.row(F, c0, 2.4, 4.4, 2.0, { ...SASH, cols: 3 }, n, pitch);
        B.row(F, c0, 2.4, 7.9, 1.8, { ...SASH, cols: 3 }, n, pitch);
      }
    }
  }
  const E = B.wall(BAR, 'E', 693)!;
  sash(B, E, 693.0, 2.2, 4.15, 6.6); sash(B, E, 693.0, 2.2, 7.5, 9.6, false);
}


function corner(B: Build, L: Look) {
  const i = B.mass(RET).i, x0 = -374, x1 = -368.1, z0 = 690.4, z1 = 694.6, foot = -0.6;
  const N = B.wall(RET, 'N', -371)!;
  N.coat(x0, -369, SOFFIT, EAVE, L.brick);
  sash(B, N, -371.4, 2.8, 4.15, 6.6, true, L.brick); sash(B, N, -371.6, 3.6, 7.5, 9.6, false, L.brick);

  const post = (g: Pen) => g.slab(x1 - 1.1, z0, x1, z0 + 1.0, foot, SOFFIT);
  B.solid(i, post);
  const F = faceOn('N', z0, B.m.base, x0, x1), E = faceOn('E', x1, B.m.base, z0, z1);
  const U = faceOn('N', 691.2, B.m.base, x0, x1), V = faceOn('E', x1 - 0.2, B.m.base, 691.2, z1);
  const top = EAVE + SLAB;
  B.on(i, (g) => {
    g.use(L.conc);
    block(g, x1 - 1.1, z0 + 0.005, x1 - 0.005, z0 + 1.0, foot, UNDER, { top: false, c: 0.06, worn: 1, damp: 0 });
    const frame = (W: Face, a: number, b: number, o0: number, o1: number) => {
      const hole = [[o0, o1, 4.15, 6.6]];
      wornSheet(g, W, a, b, UNDER, FRAME_TOP, 0, hole, -DEPTH);
      g.box(W, a, o0, UNDER, FRAME_TOP, -DEPTH, 0, NO.front | NO.hi | NO.under);
      g.box(W, o1, b, UNDER, FRAME_TOP, -DEPTH, 0, NO.front | NO.lo | NO.under);
      g.box(W, o0, o1, UNDER, 4.15, -DEPTH, 0, NO.front | NO.lo | NO.hi | NO.top | NO.under);
      g.box(W, o0, o1, 6.6, FRAME_TOP, -DEPTH, 0, NO.front | NO.lo | NO.hi | NO.under);
    };
    frame(F, x0, x1, -372.9, -369.6);
    frame(E, z0 + DEPTH, z1 - 0.36, 691.6, 693.7);
    g.slab(x0, z0 + DEPTH, x1 - DEPTH, z1, UNDER, 4.0, NO.lo | NO.front | NO.hi | NO.back);
    g.use(CEIL).flat(x0, z0, x1, z1, UNDER, -1);
    g.use(L.brick);
    const open1 = [[-373.4, -369.8, FRAME_TOP + 0.1, 9.75]], open2 = [[692.3, 693.9, FRAME_TOP + 0.1, 9.75]];
    g.sheet(U, x0, x1 - 0.2, FRAME_TOP, top, 0, open1, -0.5);
    g.sheet(V, 691.2, z1 - 0.36, FRAME_TOP, EAVE, 0, open2, -0.5);
    g.box(U, x0, -373.4, FRAME_TOP, 9.75, -0.5, 0, NO.front | NO.top | NO.under | NO.lo | NO.hi);
    g.box(U, -369.8, x1 - 0.7, FRAME_TOP, 9.75, -0.5, 0, NO.front | NO.top | NO.under | NO.lo | NO.hi);
    g.box(V, 691.7, 692.3, FRAME_TOP, 9.75, -0.5, 0, NO.front | NO.top | NO.under | NO.lo | NO.hi);
    g.box(V, 693.9, z1 - 0.36, FRAME_TOP, 9.75, -0.5, 0, NO.front | NO.top | NO.under | NO.lo | NO.hi);
    g.flat(x0, 691.7, x1 - 0.7, z1, 9.75, -1);
    g.use(L.conc).flat(x0, 691.7, x1 - 0.7, z1, FRAME_TOP + 0.1);
    g.slab(x0, 691.7, x1 - 0.7, z1, FRAME_TOP, FRAME_TOP + 0.1, NO.top | NO.under | NO.lo | NO.front);
    g.use(FASCIA).slab(x0, 691.14, x1 - 0.14, 691.5, top - 0.2, top + 0.04, NO.lo);
    downlight(g, -371, 692.8, UNDER);
    if (g.lod < 2) g.k.castLight([-377.5, g.base + 2.8, 689.6], { color: 0xffdcb0, intensity: 20, range: 20 });
    downlight(g, -371.3, 693.2, 9.75);
  });
}

function courtWall(B: Build, L: Look) {
  const F = B.wall(RET, 'E', 700)!, G = B.wall(RET_G, 'E', 700)!, i = F.i;
  const mids = CZ.slice(1).map((z, j) => (z + CZ[j]) / 2);
  const holes: number[][] = [];
  for (const c of mids) { holes.push(sash(B, F, c, 1.8, 4.05, 6.7)); holes.push(sash(B, F, c, 1.8, 7.4, 9.9, false)); }
  const H = floorOf(B);
  for (const c of mids.slice(2)) sash(B, G, c, 1.9, H(-371, c) + 0.12, UNDER, true, undefined, { lit: 0.8 });
  const end = B.wall(RET_G, 'N', -369.5)!;
  sash(B, end, -369.55, 2.0, H(-369.55, 709.5) + 0.1, UNDER, true, undefined, { lit: 0.8 });

  const piers = (g: Pen, top: number) => { for (const z of CZ) g.slab(-369.0, z - 0.36, -368.1, Math.min(z + 0.36, PZ + 0.3), -0.5, top, NO.under | NO.top); };
  B.solid(i, (g) => piers(g, SOFFIT));
  B.on(i, (g) => {
    g.use(L.brick);
    piers(g, EAVE);
    g.use(L.tan);
    if (g.lod < 2) g.sheet(F, CZ[0], PZ, SOFFIT, EAVE, 0.16, holes, 0);
    g.use(L.spandrel);
    for (let j = 0; j < mids.length; j++) {
      const a = CZ[j] + 0.36, b = CZ[j + 1] - 0.36;
      g.box(F, a, b, UNDER, 4.05, 0.1, 0.3, NO.back | NO.lo | NO.hi | NO.under);
      if (g.lod < 2) g.box(F, a, b, 6.7, 7.4, 0.1, 0.3, NO.back | NO.lo | NO.hi);
    }
    g.use(CEIL).flat(-371, 694.6, -368.7, PZ, UNDER, -1);
    for (const c of mids) downlight(g, -370, c, UNDER);
    g.use(ROOF).flat(-374, 691.2, -368.3, 694.6, EAVE + SLAB);
    g.use(L.brick).slab(-374, 691.2, -368.3, 694.6, EAVE, EAVE + SLAB, NO.front | NO.back | NO.hi | NO.top | NO.under);
    roofSlab(g, -368.3, 691.2, -367.3, 694.6, EAVE, NO.front | NO.lo);
    roofSlab(g, -374.0, 694.6, -367.3, 707.9, EAVE, NO.front | NO.back);
    roofSlab(g, -374.0, 707.9, -367.3, PZ1 + 0.8, EAVE, NO.back | NO.hi);
  });

  for (const W of [...B.walls(RET), ...B.walls(FILL)]) {
    const d = dirOf(W);
    if (d === 'W') { W.coat(698, PZ1, 7.1, EAVE, L.brick); B.row(W, 701, 1.8, 8.0, 1.7, SASH, 9, 3.6); }
    if (d === 'S') { W.coat(W.t0, W.t1, 4.2, EAVE, L.brick); if (W.e.len > 3) { B.row(W, -371.5, 2.2, 5.0, 1.7, SASH); B.row(W, -371.5, 2.2, 8.0, 1.7, SASH); } }
  }
}


function grid(B: Build, F: Side, t0: number, t1: number, y0: number, y1: number, cols: number, rows: number, heavy = true) {
  const cells = Math.max(1, Math.round(rows / 4)), sub = Math.max(1, Math.round(rows / cells));
  rows = cells * sub;
  B.curtain(F, t0, t1, y0, y1, cols, cells, { ...CURTAIN, rows: sub });
  if (!heavy) return;
  B.on(F.i, (g) => {
    if (g.lod) return;
    g.use(METAL);
    for (let j = 1; j < cols; j++) g.stile(F, t0 + ((t1 - t0) * j) / cols, y0, y1, 0.06, 0, 0.09);
    for (let j = 1; j < rows; j++) g.rail(F, t0, t1, y0 + ((y1 - y0) * j) / rows, 0.05, 0, 0.06);
    g.rail(F, t0, t1, y1 - 0.05, 0.1, 0, 0.1);
  });
}

function banner(g: Pen, x: number, top: number, text: string) {
  const F = faceOn('N', PZ - 0.75, g.base, x - 0.3, x + 0.3), y0 = 1.0, y1 = top - 0.35;
  Signs.board(Signs.frame(g.k, F.e), text, F.s(x), (y0 + y1) / 2, 0.24, y1 - y0, {
    bg: 0xe6e8ea, fg: Signs.ILLINI.blue, face: 'bold', dir: 'down', track: 0.3, depth: 0.02, pad: 0.22,
  });
}

function pavilion(B: Build, L: Look) {
  for (let s = 0; s < 4; s++) {
    const x0 = PX[s], x1 = PX[s + 1], top = PH[s], next = s < 3 ? PH[s + 1] + SLAB : 4.2;
    const N = B.wall(PAV + s, 'N')!, i = N.i;
    const a = s ? x0 + 0.3 : x0, b = x1 - 0.3, sill = 0.5;
    const D = B.doors(N)[0];
    const rows = (h: number) => Math.max(1, Math.round(h / 0.8));
    if (D) {
      D.o.kind = 'store';
      const head = r2(D.head + 0.12), l = D.c - D.o.w / 2 - 0.12, r = D.c + D.o.w / 2 + 0.12;
      grid(B, N, a, b, head, top, 4, rows(top - head));
      grid(B, N, r, b, sill, head, 2, 3);
      leaves(B, D, METAL, METAL, 0.22, 0.06, { mid: 1.05, handle: 'pull' });
      B.on(i, (g) => {
        g.use(METAL).box(N, a, b, head + 0.02, head + 0.16, 0, 0.16);
        g.box(N, a, l, -0.3, head + 0.02, 0, 0.16, NO.back | NO.top | NO.under);
      });
    } else grid(B, N, a, b, sill, top, 3, rows(top - sill));

    const E = B.wall(PAV + s, 'E')!, Sf = B.wall(PAV + s, 'S')!;
    E.coat(PZ, PZ1, next, top, L.brick); Sf.coat(x0, x1, 4.2, top, L.brick);
    grid(B, E, PZ + 0.6, PZ1 - 0.6, next, top, 15, 1, false);
    grid(B, Sf, x0 + 0.4, x1 - 0.4, 4.2, top, 3, rows(top - 4.2), false);

    const pier = (g: Pen) => g.slab(x1 - 0.3, PZ - 0.75, x1 + 0.3, PZ + 0.05, -0.5, top, NO.under | NO.top);
    B.solid(i, pier);
    B.on(i, (g) => {
      g.use(L.brick); pier(g);
      g.use(L.conc);
      g.box(N, D ? D.c + D.o.w / 2 + 0.12 : a, b, -0.5, sill, 0, 0.18, NO.back | NO.under);
      roofSlab(g, s ? x0 : -367.3, 707.9, x1 + 1.0, PZ1 + 0.8, top, NO.lo);
      if (g.lod < 2) {
        downlight(g, (x0 + x1) / 2, PZ - 0.8, top);
        if (s === 1) banner(g, x1, top, 'COLLEGE OF LAW');
        if (s === 2) banner(g, x1, top, 'ILLINOIS LAW');
        g.use(L.brick).box(Sf, x1 - 0.3, x1 + 0.3, 4.2, top, 0, 0.4);
      }
    });
  }
}


function coping(B: Build, F: Side, h = 0.22) {
  const top = F.top + F.d.style.parapet;
  const runs = open(F);
  if (!runs.length) return;
  B.on(F.i, (g) => {
    if (g.lod > 1) return;
    g.use(FASCIA);
    for (const [a, b] of runs) {
      const e0 = a - F.t0 < 0.01 ? 0.06 : 0, e1 = F.t1 - b < 0.01 ? 0.06 : 0;
      if (g.lod) g.face(F, a, b, top - h, top, 0.04);
      else g.box(F, a - e0, b + e1, top - h, top + 0.04, -0.32, 0.06, 0);
    }
  });
}

function plinth(B: Build, F: Side, L: Look) {
  const runs = open(F).filter((r) => r[2] < 0.5), gaps = B.doors(F).map((D) => [D.c - D.o.w / 2 - 0.15, D.c + D.o.w / 2 + 0.15]);
  if (F.q.part === LIB && dirOf(F) === 'S' && lineOf(F) < 745) gaps.push([DOCK - 1.4, DOCK + 1.4]);
  gaps.sort((p, q) => p[0] - q[0]);
  B.on(F.i, (g) => {
    if (g.lod) return;
    g.use(dim(L.conc, 0.72));
    const skip = NO.back | NO.under | (g.close ? 0 : NO.lo | NO.hi);
    for (const [a, b] of runs) {
      let t = a;
      for (const [p, q] of gaps) { if (q < a || p > b) continue; g.box(F, t, p, -1, 0.25, 0, 0.04, skip); t = q; }
      g.box(F, t, b, -1, 0.25, 0, 0.04, skip);
    }
  });
}

function punched(B: Build, F: Side, L: Look, a: number, b: number, pitch: number, w: number, rows: [number, number][], o: Partial<Win> = SASH) {
  const n = Math.floor((b - a) / pitch + 0.25);
  if (n < 1) return;
  const step = r2((b - a) / n), cs = spread((a + b) / 2 - (n * step) / 2, (a + b) / 2 + (n * step) / 2, n), doors = B.doors(F);
  const put: number[][] = [], divided = rows[0][0] < 3;
  const look = divided ? { ...o, cols: 1, rows: 1, recess: 0.1 } : o;
  for (const [y0, y1] of rows) {
    const free = cs.filter((c) => !doors.some((D) => Math.abs(D.c - c) < w / 2 + D.o.w / 2 + 1.3 && y0 < D.head + 0.6));
    if (free.length === n) B.row(F, cs[0], w, y0, y1 - y0, look, n, step);
    else for (const c of free) B.row(F, c, w, y0, y1 - y0, look);
    for (const c of free) put.push([c, y0, y1]);
  }
  bays(B, F, L, cs, step, w, rows);
  B.on(F.i, (g) => {
    if (g.lod > 1) return;
    const d = division(w), m1 = d[0], m2 = d[0] + d[1];
    for (const [c, y0, y1] of put) {
      const t0 = c - w / 2, t1 = c + w / 2, h = y1 - y0, low = y0 + h * 0.3, high = y1 - h * 0.16, o1 = g.lod ? 0.03 : -0.05;
      if (divided) {
        g.use(PANEL).face(F, t0, t1, y0, low, o1);
        g.use(METAL);
        if (!g.close) { for (const m of g.lod ? [m1] : [m1, m2]) g.face(F, t0 + w * m - 0.05, t0 + w * m + 0.05, y0, y1, o1 + 0.02); continue; }
        for (const m of [m1, m2]) g.stile(F, t0 + w * m, y0, y1, 0.07, o1 - 0.02, o1 + 0.04);
        for (const y of [low, (low + high) / 2, high]) g.rail(F, t0, t1, y, 0.06, o1 - 0.02, o1 + 0.03);
      }
      if (g.close) g.use(L.conc).box(F, t0 - 0.06, t1 + 0.06, y0 - 0.1, y0, 0, 0.08, NO.back);
    }
  });
}

function bays(B: Build, F: Side, L: Look, cs: number[], step: number, w: number, rows: [number, number][]) {
  if (rows[0][0] > 3) return;
  const doors = B.doors(F), two = rows.length > 1, top = F.top + F.d.style.parapet - 0.22;
  const clearOf = (t: number, m: number) => !doors.some((D) => Math.abs(D.c - t) < D.o.w / 2 + 1.4 + m);
  const posts = [...cs.map((c) => c - step / 2), cs[cs.length - 1] + step / 2].filter((t) => clearOf(t, 0.4));
  const hw = 0.35, d = 0.28, a = cs[0] - step / 2, b = cs[cs.length - 1] + step / 2, head = F.q.part === UPPER ? 4.6 : top - 0.1;
  B.solid(F.i, (g) => { for (const t of posts) g.box(F, t - hw, t + hw, -1, 3, 0, d, NO.back | NO.under); });
  B.on(F.i, (g) => {
    if (g.lod > 1) return;
    g.use(L.brick);
    for (const t of posts) g.box(F, t - hw, t + hw, -1, head, 0, d, NO.back | NO.under | NO.top);
    g.use(L.conc);
    if (g.close) for (const t of posts) g.box(F, t - hw - 0.03, t + hw + 0.03, head - 0.12, head, 0, d + 0.03);
    if (two) {
      g.use(L.spandrel);
      for (const c of cs) g.face(F, c - w / 2, c + w / 2, rows[0][1] + 0.14, rows[1][0] - 0.1, 0.03);
    }
    g.use(L.conc).box(F, a, b, head - 0.45, head - 0.15, 0, 0.12, g.lod ? NO.back | NO.top | NO.under | NO.lo | NO.hi : NO.back);
    if (g.lod) return;
    g.use(L.conc);
    for (const c of cs) for (const [y0, y1] of rows) if (y0 > 3.5 || clearOf(c, w / 2)) g.box(F, c - w / 2 - 0.08, c + w / 2 + 0.08, y1, y1 + 0.14, 0, 0.07, g.close ? NO.back : NO.back | NO.under | NO.lo | NO.hi);
  });
}

function upperBlock(B: Build) {
  const Sf = B.wall(UPPER, 'S', -312)!, E = B.wall(UPPER, 'E', 725)!;
  const top = E.top + E.d.style.parapet, head = 7.3, sill = 5.5, z0 = 717.2, z1 = 736.4, n = 4, pitch = (z1 - z0) / n;
  B.row(E, z0 + pitch / 2, pitch - 1.1, sill, head - sill - 0.05, { ...SASH, cols: 3, rows: 2, recess: 0.25 }, n, pitch);
  B.on(E.i, (g) => {
    if (g.lod > 1) return;
    g.use(FASCIA2).box(E, z0 - 0.4, z1, head, top + 0.02, 0, 0.3, NO.back);
    g.use(LOUVRE).box(Sf, -312.6, -309.8, 5.6, 7.4, 0, 0.05);
    if (g.lod) return;
    g.use(FASCIA);
    g.rail(Sf, -312.7, -309.7, 7.45, 0.1, 0, 0.09); g.rail(Sf, -312.7, -309.7, 5.55, 0.1, 0, 0.09);
    g.stile(Sf, -312.65, 5.6, 7.4, 0.1, 0, 0.09); g.stile(Sf, -309.75, 5.6, 7.4, 0.1, 0, 0.09);
  });
}

function entry(B: Build, F: Side, D: Doorway, L: Look, canopy = true) {
  const hw = D.o.w / 2;
  if (D.o.leaf === 'glass') {
    D.o.kind = 'store';
    const room = Math.min(hw + 0.9, D.c - F.t0 - 0.2, F.t1 - D.c - 0.2), head = r2(D.head + 0.12), top = Math.min(F.top - 0.5, head + 0.8);
    grid(B, F, D.c - room, D.c + room, head, top, 3, 1);
    for (const k of [-1, 1]) {
      const p = D.c + k * (hw + 0.12), q = D.c + k * room;
      if (room - hw > 0.5) grid(B, F, Math.min(p, q), Math.max(p, q), r2(D.floor + 0.25), head, 1, 2);
    }
    leaves(B, D, METAL, METAL, 0.22, 0.06);
    const c0 = Math.max(F.t0, D.c - room - 0.4), c1 = Math.min(F.t1, D.c + room + 0.4);
    if (canopy) B.craftOn(F, (w) => { const [s0, s1] = F.span(c0, c1); P.canopy(w, s0, s1, top + 0.12, { surf: FASCIA2, under: CEIL, depth: 1.5, thick: 0.24, rods: F.top - top > 1.3, over: true }); });
    B.on(F.i, (g) => {
      if (g.lod > 1) return;
      g.use(METAL).box(F, D.c - room, D.c + room, head, head + 0.12, 0, 0.14);
      g.use(L.conc);
      for (const k of [-1, 1]) {
        const p = D.c + k * room, q = Math.max(F.t0, Math.min(F.t1, p + k * 0.25));
        g.box(F, p, q, D.floor - 0.3, top + 0.12, 0, 0.3, NO.back | NO.under);
        if (room - hw > 0.5) g.box(F, D.c + k * (hw + 0.12), p, D.floor - 0.3, D.floor + 0.25, 0, 0.2, NO.back | NO.under);
      }
    });
    return;
  }
  D.o.kind = 'store';
  leaves(B, D, IRON, L.conc, 0.24, 0.14, { color: 0x4a4f52, lights: [1, 1], handle: 'lever' });
  B.craftAt(D, (w, d) => {
    P.canopy(w, Math.max(0.05, d.s0 - 0.4), Math.min(w.length - 0.05, d.s1 + 0.4), d.y1 + 0.35, { surf: FASCIA2, under: CEIL, depth: 0.8, thick: 0.14, rods: false, over: true });
    if (d.s1 + 0.6 < w.length) P.sconce(w, d.s1 + 0.5, d.floor + 2.0, { kind: 'box' });
  });
}

function ranges(B: Build, L: Look) {
  for (const part of [BAR, LIB, EAST, UPPER]) for (const F of B.walls(part)) {
    if (part === BAR && dirOf(F) === 'N') {
      B.on(F.i, (g) => { if (g.lod < 2) g.use(FASCIA).box(F, F.t0 - 0.06, F.t1 + 0.06, F.top + 0.08, F.top + 0.34, -0.32, 0.28, 0); });
    } else coping(B, F, part === UPPER ? 0.3 : 0.22);
  }
  for (const F of B.walls(BAR_G)) if (dirOf(F) !== 'N') plinth(B, F, L);
  for (const part of [LIB, EAST, UPPER, LINK]) for (const F of B.walls(part)) {
    const d = dirOf(F), line = lineOf(F);
    plinth(B, F, L);
    for (const D of B.doors(F)) entry(B, F, D, L);
    for (const [a, b, lo] of open(F)) {
      if (b - a < 5) continue;
      if (part === LIB) {
        if (d === 'S' && line < 745) continue;
        if (d === 'E') continue;
        punched(B, F, L, a + 0.8, b - 0.8, 5.0, 2.6, [[1.0, 3.0], [4.3, 6.3]], { ...SASH, cols: 3 });
      } else if (part === EAST) {
        if (d === 'N' && line > 716) punched(B, F, L, a + 0.5, b - 0.5, 3.6, 2.4, [[1.2, 3.0]], { ...SASH, cols: 3 });
        if (d === 'S' && line > 748) punched(B, F, L, a + 0.8, b - 0.8, 5.2, 2.6, [[1.1, 3.1]], { ...SASH, cols: 3 });
      } else if (part === UPPER) {
        if (d === 'E') { if (lo < 1) punched(B, F, L, a + 3.2, b - 0.8, 5, 3.0, [[1.1, 3.3]], { ...SASH, cols: 3 }); }
        else if (d !== 'S' && lo > 4) punched(B, F, L, a + 1, b - 1, 6, 4.6, [[5.8, 7.1]], { ...SASH, cols: 4, rows: 1 });
      }
    }
  }
  upperBlock(B);

  const dock = B.wall(LIB, 'S', -377)!;
  B.craftOn(dock, (w) => {
    Garage.garageDoor(w, dock.s(DOCK), { kind: 'rollup', width: 2.6, h: 2.7, surf: S(0x7c8082, SURF.metal), frame: L.conc, lamp: true, bollards: true });
    P.vent(w, dock.s(DOCK), 5.0, { kind: 'louvre', width: 2.2, h: 1.1 });
    P.downspout(w, dock.s(-379.9), { kind: 'box', hopper: true, surf: FASCIA2 });
  });

  const blank = B.wall(EAST, 'N', -335)!;
  B.craftOn(blank, (w) => { for (const x of [-343, -335, -327]) P.sconce(w, blank.s(x), 3.8, { kind: 'box', size: 1.4 }); });
}

function roofs(B: Build) {
  const east = B.mass(EAST).i;
  B.craft((k) => {
    for (const [x, z, y, width, depth, h] of [[-386, 713, 7.1, 4, 2.4, 1.2], [-386, 717, 7.1, 4, 2.4, 1.2], [-416, 705, 7.1, 3, 2, 1.0], [-390, 705, 7.1, 2.4, 1.8, 0.9], [-330, 742, 5.0, 3, 2, 0.9]]) P.rooftopUnit(k, x, z, { y, width, depth, h, surf: UNIT });
    for (const [x, z] of [[-400, 705], [-425, 710], [-378, 720]]) P.roofVent(k, x, z, { y: 7.1 });
  });
  B.on(east, (g) => {
    if (g.lod > 1) return;
    g.use(FASCIA2).slab(-338.2, 710, -336.8, 727, 5.0, 6.0, NO.under);
    g.use(S(0x4c4c50, SURF.membrane)).flat(-308.0, 717.1, -299.8, 730.6, 5.03);
    g.flat(-308.0, 735.3, -299.8, 747.0, 5.03);
  });
  B.on(B.mass(PLANT).i, (g) => {
    if (g.lod) return;
    g.use(LOUVRE).slab(-409, 709, -404, 709.05, 7.5, 8.5, NO.back);
  });
}

function make(B: Build) {
  const brick = B.mass(BAR).d.style.wall;
  const tan = B.mass(RET).d.style.wall, cast = (c: number) => S(c, SURF.dressed);
  const L: Look = { brick, conc: cast(0xd3c3a8), tan, spandrel: cast(0xb5a58c), stone: cast(0xcdbea6) };
  for (const d of B.m.detail!) { d.elements = []; }
  for (let p = 0; p <= FILL; p++) for (const F of B.walls(p)) F.clear();
  bar(B, L); corner(B, L); courtWall(B, L); pavilion(B, L); ranges(B, L); roofs(B); entranceCourt(B, B.mass(PAV + 1).i, L.stone);
}

const unloadMade = () => (built(ID, (m) => m.b.parts?.length === FILL + 1 && m.b.parts[PAV].height === PH[0], make, (st) => {
  plainWall(st); bare(st); st.plinthH = 0; st.trimGiven = false; st.feat.clear(); st.feat.add('no_sign');
})) as Partial<UnloadSite>;
export default unloadSite({
  id: 'osm:way/104338289',
  style: (...a: Parameters<NonNullable<UnloadSite['style']>>) => unloadMade().style!(...a),
  arrange: (...a: Parameters<NonNullable<UnloadSite['arrange']>>) => unloadMade().arrange!(...a),
  draw: (...a: Parameters<NonNullable<UnloadSite['draw']>>) => unloadMade().draw!(...a),
  collide: (...a: Parameters<NonNullable<UnloadSite['collide']>>) => unloadMade().collide!(...a),
  build: (...a: Parameters<NonNullable<UnloadSite['build']>>) => unloadMade().build!(...a),
});
