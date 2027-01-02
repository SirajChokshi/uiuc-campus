
import { dropTrimBand } from '../realism/mf-craft-trimband.ts';
import * as P from '../realism/mf-parts.ts';
import { site, type KitWall } from '../realism/mf-site-kit.ts';
import { fitFloors } from '../terrainfix/basefit/floors.ts';
import { B, GLOW, L, Plan, R, T, all, backDoor, condensers, doorway, faceOf, groundAt, laidOn, mat, metal, mullions, outside, paint, plate, roofBits, spread, trimWin, union, wallPack, type Brush, type Face, type Glaze, type Laid } from './_404-east-clark-street-kit.ts';

const ID = 'osm:way/286198554';
const FH = 3.4, SILL = 0.85, FRAME = 0x3a3c40, OUT = 0.5, CAPY = 11.6, HEAD = CAPY - 1.0;
const CHAR = paint(0x3a3d44), SHEEN = metal(0x44474e), PALE = paint(0x86c3d2), MIDT = paint(0x4f9fb0), BAND = paint(0x55575c), TOPBAND = paint(0x5f6064);
const TEAL = paint(0x0b5f66), ALU = metal(0x2a2a2c), JOINT = paint(0x08464c), GREY = paint(0x7c8086), STONE = paint(0xb4b0a6);
const pair: Glaze = { w: 1.6, h: 1.6, cols: 2, rows: 2, frame: FRAME, frameW: 0.04, recess: 0.12 };
const trio: Glaze = { w: 2.4, h: 1.7, cols: 3, frame: FRAME, frameW: 0.04, recess: 0.12 };
const tall: Glaze = { w: 1.9, h: 2.15, cols: 2, rows: 2, frame: FRAME, frameW: 0.05, recess: 0.12 };
const up: Glaze = { w: 1.2, h: 1.8, cols: 2, rows: 2, frame: FRAME, frameW: 0.04, recess: 0.12 };
const small: Glaze = { w: 1.0, h: 1.1, cols: 2, frame: FRAME, frameW: 0.04, recess: 0.12 };
const little: Glaze = { w: 0.8, h: 0.9, frame: FRAME, recess: 0.12 };
const lobby: Glaze = { w: 3.0, h: 2.5, cols: 3, frame: 0x2a2a2c, frameW: 0.06, recess: 0.12, lit: 0.85 };
const MSILL = { kind: 'metal' as const, h: 0.05, d: 0.06, ext: 0.03, surf: metal(FRAME) };
const NOTCH: [number, number] = [16.5, 21], DEEP = -1.8, STRIPS: [number, number][] = [[12.5, 16.5], [21, 25]];
const LEAF = { at: 5.5, w: 1.0, h: 2.6, end: 6.0 };

interface Bay { a: number; b: number; n: number; corner?: -1 | 1; tri?: boolean }
function bays(side: Face, len: number): Bay[] {
  if (side === 'W') return [{ a: 4.6, b: 13.0, n: 3 }, { a: len - 7.4, b: len, n: 2, corner: 1 }];
  if (side === 'S') return [{ a: 0, b: 7.0, n: 1, corner: -1, tri: true }, { a: len - 6.2, b: len - 0.6, n: 1 }];
  if (side === 'N') return [{ a: 14, b: 22.8, n: 3 }];
  return [];
}
const outOf = (b: Bay) => (b.corner ? OUT : b.a > 25 ? 0.8 : 0.25);
const footOf = (b: Bay) => (b.corner ? FH - 0.2 : FH);
const slot = (len: number): [number, number] => [len - 10.0, len - 7.4];

function arrange(p: Plan) {
  const brick = mat(ID, 'brick_crisp_neutral', '#45464a');
  p.each((f) => {
    const len = f.len, bs = bays(f.side, len);
    dropTrimBand(f.w);
    for (const o of f.doors) {
      o.rise = 0;
      if (f.side === 'S' && Math.abs(o.s - LEAF.at) < 1) { o.s = LEAF.at; o.w = LEAF.w; o.h = LEAF.h; }
    }
    f.coat(0, len, 0, FH, brick);
    for (const b of bs) {
      const y0 = footOf(b);
      if (b.corner) f.coat(b.a, b.b, 0, FH, CHAR);
      if (b.tri) {
        f.block(b.a, b.b, y0, CAPY, OUT, TEAL, { g: trio, count: 1, y: FH + SILL, rows: 2, pitch: FH, inset: 1.8, at: 2.2 - (b.a + b.b) / 2 });
        continue;
      }
      const g = b.n === 1 ? trio : pair;
      f.block(b.a, b.b, y0, CAPY, outOf(b), TEAL, { g, count: b.n, y: FH + SILL, rows: 2, pitch: FH, inset: b.corner ? 0.7 : 0.5 });
      if (b.corner) { f.stack(len - 2.0, 0.2, lobby); f.stack(len - 5.6, SILL, pair); continue; }
      for (const c of spread(b.a + 0.5, b.b - 0.5, b.n)) if (f.side !== 'N' || Math.abs(c - 18.4) > 1.5) f.stack(c, SILL, g);
    }
    if (f.side === 'S') {
      f.block(NOTCH[0], NOTCH[1], 0, f.crown, DEEP, f.w.style.wall, { g: small, count: 1, y: 1.2, rows: 3, pitch: FH });
      for (const [a, b] of STRIPS) { f.coat(a, b, FH, f.crown, GREY); f.stack((a + b) / 2, 0.6, tall, 3, FH); }
      f.stack(9.8, 1.2, small, 3, FH);
      f.stack(28.2, 1.2, small, 3, FH);
      return;
    }
    const stops = bs.map((b) => [b.a, b.b]);
    if (f.side === 'W') {
      const [a, b] = slot(len);
      f.block(a, b, FH, 10.5, -0.3, paint(0xa4a6a8), { g: little, count: 1, y: FH + 0.3, rows: 2, pitch: FH, inset: 0.5, at: 0.3 });
      stops.splice(1, 0, [a, b]);
      for (const c of spread(13.3, a - 0.3, 3)) f.stack(c, 0.75, up, 3, FH);
      for (const c of [1.15, 3.3]) f.stack(c, 0.75, up, 3, FH);
      return;
    }
    let s = 0;
    for (const [a, b] of [...stops, [len, len]]) {
      const n = Math.floor((a - s + 0.4) / 3.3);
      for (const c of spread(s, a, n)) f.stack(c, SILL, pair, 3, FH);
      s = b;
    }
  });
}

function panels(g: Brush, b: Bay, wins: Laid[], s0: number, s1: number) {
  const o = outOf(b) + 0.012, lo = footOf(b);
  g.use(JOINT);
  for (let y = lo + 0.9; y < HEAD - 0.3; y += 0.9) {
    const cut = wins.filter((r) => y > r.y0 - 0.05 && y < r.y1 + 0.05).map((r): [number, number] => [r.s0, r.s1]);
    for (const [a, c] of outside(s0, s1, cut)) g.front(a, c, y, y + 0.02, o);
  }
  for (const r of wins) if (r.row === 0) for (const x of [r.s0, r.s1]) for (const [p, q] of outside(lo, HEAD, wins.filter((k) => k.s === r.s).map((k): [number, number] => [k.y0, k.y1]))) g.front(x - 0.01, x + 0.01, p, q, o);
}

function frame(g: Brush, w: KitWall, b: Bay, side: Face) {
  const len = w.length, o = outOf(b), y0 = footOf(b), d = o + 0.45;
  const a = b.corner === -1 ? -OUT : b.a, z = b.corner === 1 ? len + OUT : b.b;
  const foot = side === 'W' ? -0.6 : y0;
  if (g.hi) panels(g, b, laidOn(w).filter((r) => r.o === o && r.s > b.a && r.s < b.b), b.corner === -1 ? a : a + 0.5, b.tri ? 4.2 : b.corner === 1 ? z : z - 0.5);
  g.use(SHEEN);
  if (b.corner !== -1) g.block(a - 0.1, a + 0.5, foot, CAPY, 0, d, 0.01, 1, L | R | B);
  if (b.corner !== 1) g.block(z - 0.5, z + 0.1, foot, CAPY, 0, d, 0.01, 1, L | R | B);
  g.block(b.corner === -1 ? a - 0.2 : a, z, HEAD, CAPY, b.corner === 1 ? 0 : o, o + 0.2, 0, 1, B | L | R);
  if (b.corner === -1) g.use(TEAL).block(-OUT, 0, y0, HEAD, 0, OUT, 0, 1, L | B);
  const ca = b.corner === -1 ? a - 0.7 : a - 0.4, cz = b.corner === 1 ? len - 3 : z + 0.4;
  g.use(SHEEN).cube(ca, cz, CAPY, CAPY + 0.3, -3, o + 0.7, 0);
  if (g.hi) {
    for (let s = a + 1.8; s < z - 1; s += 1.8) g.front(s, s + 0.025, HEAD, CAPY, o + 0.205);
    for (const s of [a - 0.1, z - 0.5]) if (s > 0 && s < len - 1) for (const v of [FH + 2.4, 2 * FH, 2 * FH + 2.4]) g.front(s, s + 0.6, v, v + 0.025, d + 0.005);
  }
  g.use(SHEEN);
  g.use(CHAR).cube(b.corner === -1 ? 0 : a, b.corner === 1 ? len - 3 : z, 10.4, CAPY, -3, 0.01, 0, L | R);
  if (b.corner) {
    const p = b.corner < 0 ? -1.2 : slot(len)[0], q = b.corner > 0 ? len : z + 0.6;
    g.block(p, q, y0 - 0.35, y0, 0, 1.2, 0.01);
    if (g.hi) { g.use(GLOW); for (const s of spread(b.a + 0.3, b.b - 0.3, 3)) g.q([s - 0.12, y0 - 0.36, 0.7], [s + 0.12, y0 - 0.36, 0.7], [s + 0.12, y0 - 0.36, 0.94], [s - 0.12, y0 - 0.36, 0.94], [0, -1, 0]); }
  } else g.block(a, z, y0 - 0.15, y0 + 0.05, 0, o + 0.1, 0);
  if (b.tri) {
    const s0 = 4.2, s1 = s0 + 2.3, lo = y0, hi = HEAD, mid = (lo + hi) / 2, q = o + 0.02;
    g.use(MIDT).front(s0, s1, lo, hi, q);
    g.use(PALE);
    g.poly([[s0, lo], [s1, lo], [s0, mid]], q + 0.01);
    g.poly([[s1, mid], [s1, hi], [s0, hi]], q + 0.01);
  }
}

function dress(w: KitWall, side: Face) {
  const len = w.length, bs = bays(side, len);
  all(w, (g) => {
    g.use(CHAR);
    for (const [a, b] of outside(-0.1, len + 0.1, side === 'S' ? [NOTCH] : [])) g.block(a, b, w.crown - 0.18, w.crown + 0.06, -0.3, 0.1, 0, 1, T | B);
    const taken = union([...bs.map((b): [number, number] => [b.a, b.b]), ...(side === 'W' ? [slot(len)] : side === 'S' ? [NOTCH] : [])]);
    for (const [a, b] of outside(0, len, taken)) {
      g.use(TOPBAND).block(a, b, w.top - 0.7, w.crown - 0.1, 0, 0.06, 0, 1, 0);
      g.use(BAND).block(a, b, FH - 0.1, FH + 0.08, 0, 0.05, 0, 1, T | B);
    }
    for (const b of bs) frame(g, w, b, side);
    if (side === 'S') {
      const [a, b] = NOTCH;
      g.use(CHAR).block(a, b, w.crown - 0.18, w.crown + 0.06, DEEP - 0.3, DEEP + 0.1, 0, 1, T | B);
      for (const x of [a, b - 0.1]) g.block(x, x + 0.1, w.crown - 0.18, w.crown + 0.06, DEEP, 0.1, 0, 1, T | B | L | R);
      g.use(TOPBAND).block(a, b, w.top - 0.7, w.crown - 0.1, DEEP, DEEP + 0.06, 0, 1, 0);
      g.use(CHAR);
      for (const [p, q] of [[7.6, a], [b, len - 0.6]]) g.block(p, q, FH - 0.3, FH - 0.05, 0, 1.1, 0.01);
      if (g.hi) { g.use(paint(0x5e6268)); for (const [p, q] of STRIPS) { for (const x of [p + 0.9, q - 0.92]) g.front(x, x + 0.02, FH + 0.1, w.top - 0.7, 0.01); for (const y of [FH + 3.15, 2 * FH + 3.15]) g.front(p, q, y, y + 0.02, 0.01); } }
    }
    if (side === 'W') {
      const [a, b] = slot(len);
      g.use(TOPBAND).block(a, b, w.top - 0.7, 10.5, -0.3, -0.26, 0, 1, B);
      g.block(a, b, 10.5, w.crown - 0.1, 0, 0.06, 0, 1, 0);
      if (g.hi) { g.use(paint(0x7c7e82)); for (const s of [a + 0.6, b - 0.62]) g.front(s, s + 0.025, FH, w.top - 0.7, -0.29); }
      for (const r of laidOn(w)) if (r.g === lobby) {
        mullions(g, w, r, ALU, [], [0.36, 0.8], 0.06);
        g.use(CHAR).block(r.s0 - 0.1, r.s1 + 0.1, -0.6, r.y0, 0, 0.04, 0, 1, T);
      }
    }
  });
  if (w.kit.lod > 0 || (side !== 'S' && side !== 'W')) return;
  for (const r of laidOn(w)) {
    if (r.g === lobby) continue;
    if (r.g === up && r.y0 < 3) { trimWin(w, r, STONE, STONE, { h: 0.14, d: 0.08, ext: 0.12, hh: 0.2, hd: 0.04, hext: 0.12 }); continue; }
    P.sill(w, r, MSILL);
  }
  all(w, (g) => {
    g.use(metal(0x55585c));
    for (const r of laidOn(w)) if (r.g === pair && r.y0 > 3 && r.y1 + 0.5 < w.top - 0.7) for (const s of [r.s - 0.4, r.s + 0.4]) g.block(s - 0.09, s + 0.09, r.y1 + 0.3, r.y1 + 0.48, r.o, r.o + 0.07, 0, 1, L | R | B);
  });
}

export default site({
  id: ID,
  arrange: (city, m) => {
    arrange(new Plan(city, m));
    fitFloors(city, m);
  },
  build(k) {
    for (const w of k.walls) {
      const side = faceOf(w.raw.e), len = w.length;
      dress(w, side);
      for (const d of w.doors) {
        const fit = doorway(w, d, { kind: 'store', leaf: ALU, more: { run: [0.7, LEAF.end + 0.06], bay: 1.3, height: LEAF.h, leaves: 1, width: LEAF.w, at: LEAF.at, frameW: 0.04, base: 0.1, mid: 0.4 } });
        all(w, (g) => {
          g.use(CHAR).block(0.6, LEAF.end + 0.1, -0.6, d.floor, 0, 0.06, 0, 1, T);
          if (fit && g.hi) { g.use(ALU); for (const [p, q] of fit.fixed) g.rail(d.floor + 0.4, 0.04, p, q, fit.glass + 0.05, fit.glass); }
        });
        w.castLight(LEAF.end - 2.1, 2.5, 1.0, { intensity: 2.5, range: 10 });
        plate(w, '404', 6.55, 2.1, 0.7, 0.34, '#f2f2ee', 0x3a3d44, 0, true);
        P.intercom(w, 6.5, 1.35, { buttons: 12 });
      }
      if (side === 'S') {
        roofBits(k, w, 29.8, 0x8a8d90);
        for (const s of [6, 16, 26]) condensers(w, s, 10, 4, w.top, 2);
        for (const s of [11.6, 26.6]) P.sconce(w, s, 2.3, { kind: 'cylinder', size: 1.3 });
        const y = groundAt(k, w, 27.8, 1.0);
        if (k.lod === 0) all(w, (g) => { g.use(metal(0x8a8c90)); for (const s of [27.4, 28.2]) g.tube([[s, y - 0.1, 0.6], [s, y + 0.7, 0.6], [s, y + 0.85, 0.75], [s, y + 0.85, 1.25], [s, y + 0.7, 1.4], [s, y - 0.1, 1.4]], 0.025, 6); });
      }
      if (side === 'W') {
        P.sconce(w, len - 8.7, 2.2, { kind: 'cylinder', size: 1.3 });
        P.sconce(w, len - 3.95, 2.3, { kind: 'cylinder', size: 1.3 });
        w.castLight(len - 3, 2.5, 1.0, { intensity: 2, range: 9 });
      }
      if (side === 'N') { backDoor(w, 18.4, groundAt(k, w, 18.4), paint(0x55585c), ALU); wallPack(w, 6.85, 2.8); wallPack(w, 29.85, 2.8); }
    }
  },
});
