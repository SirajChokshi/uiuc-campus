import { SURF, at, edgeAB, pt2, shade, type Edge, type MassSite, type Site, type Surf } from './_api.ts';
import * as D from './_city-0-kit.ts';

const CLEAR = 4.1, DEPTH = 20;
const DARK: Surf = { s: SURF.metal, c: 0x26292a };
const BENCH: Surf = { s: SURF.metal, c: 0x2f3a35 };
const LAMP: Surf = { s: SURF.lamp, c: 0xffd9a0 };
const LETTER: Surf = { s: SURF.metal, c: 0xa9acae };
const LETTER_SIDE: Surf = { s: SURF.metal, c: 0x77797a };
const MAROON: Surf = { s: SURF.plain, c: 0x7a1c2c };
const INK: Surf = { s: SURF.plain, c: 0xe6e2dc };
const LINING = 0x55565a;

const front = edgeAB([967.1, -1056.6], [985.8, -1056.9]);

type Glyph = [number, number[], number[], number[]];
const FONT: Record<string, Glyph> = {
  C: [105, [27], [72,20,83,34,101,27,94,15,84,6,71,0,56,-1,35,2,19,12,9,29,6,50,9,72,19,88,34,98,56,101,71,100,84,94,100,74,81,69,72,81,56,85,34,76,29,65,27,50,29,35,35,24,56,15], [19,18,17,17,16,15,15,14,13,13,12,11,11,10,9,9,8,7,7,6,5,5,4,3,3,2,1,19,17,15,15,13,11,11,9,7,7,5,3,3,1,0,20,19,15,7,3,0,21,20,15,7,0,26,21,15,11,7,26,25,22,21,11,7,25,24,23,22,11,11,7,24,24,23,11]],
  E: [97, [12], [10,0,10,100,88,100,88,84,31,84,31,59,84,59,84,43,31,43,31,16,91,16,91,0], [0,11,10,8,7,6,4,3,2,0,10,9,8,6,5,4,2,1,1,0,9,5,4,1,1,9,8,8,5,1]],
  G: [113, [29], [73,17,85,23,85,37,60,37,60,53,104,53,104,16,83,3,57,-1,35,2,19,12,9,28,6,50,9,72,19,88,35,98,57,101,78,99,93,90,102,75,83,70,73,81,57,85,35,76,29,65,27,50,29,35,35,24,57,15], [21,20,19,19,18,17,17,16,15,15,14,13,13,12,11,11,10,9,9,8,7,7,6,5,5,4,3,22,21,19,19,17,15,15,13,11,11,9,7,5,3,2,22,19,15,5,2,1,23,22,15,7,5,1,24,23,15,7,1,0,24,15,11,7,0,28,25,24,11,11,7,28,26,25,11,11,28,27,27,26,11]],
  H: [105, [12], [74,0,74,43,31,43,31,0,10,0,10,100,31,100,31,60,74,60,74,100,95,100,95,0], [1,0,11,11,10,9,7,6,5,5,4,3,11,9,8,5,3,2,1,11,8,7,5,2,2,1,8,8,7,2]],
  I: [40, [4], [10,0,10,100,31,100,31,0], [1,0,3,3,2,1]],
  L: [89, [6], [10,0,10,100,31,100,31,16,84,16,84,0], [0,5,4,3,2,1,0,4,3,3,1,0]],
  M: [121, [21], [93,0,93,61,93,65,93,82,86,56,68,0,53,0,35,56,27,82,28,61,28,0,10,0,10,100,38,100,56,44,57,39,61,25,65,41,83,100,111,100,111,0], [1,0,20,18,17,16,15,14,13,12,11,10,10,9,8,8,7,6,6,5,4,2,1,20,16,15,13,12,10,8,6,4,3,3,2,20,13,12,8,3,20,19,16,13,8,3,19,18,16,8,6,3,18,16,16,6,3]],
  N: [105, [12], [71,0,27,77,28,59,28,0,10,0,10,100,34,100,78,22,77,42,77,100,95,100,95,0], [1,0,11,11,10,9,9,8,7,7,6,5,5,4,3,3,2,1,11,9,7,5,3,1,1,11,7,7,5,1]],
  O: [113, [17,12], [105,36,101,23,83,5,71,0,56,-1,35,2,19,12,9,29,6,50,9,72,19,88,35,98,56,101,78,98,94,88,104,72,107,50,84,65,78,76,56,85,35,76,29,65,27,50,29,36,35,25,56,15,78,24,84,35,86,50], [8,22,21,23,22,8,8,7,6,6,5,4,4,3,2,2,1,0,0,16,15,15,14,13,13,12,11,11,10,9,9,8,21,24,23,8,8,6,4,4,2,0,0,15,13,13,11,9,9,21,20,24,8,4,13,9,20,25,24,4,13,20,19,26,25,4,13,19,18,26,4,0,0,13,18,27,26,0,0,18,17,28,27,0,0,17,28]],
  R: [105, [13,7], [78,0,55,38,31,38,31,0,10,0,10,100,60,100,76,98,87,92,97,70,91,52,75,42,102,0,71,80,57,84,31,84,31,54,58,54,71,58,76,69], [4,16,15,4,3,2,1,0,12,11,10,9,9,8,7,7,6,5,5,4,15,16,4,2,1,12,11,7,5,15,17,16,2,2,1,11,7,15,14,18,17,2,2,11,9,7,14,13,18,2,9,9,7,13,19,18,9,9,13,19]],
  S: [97, [38], [89,16,80,6,67,1,48,-1,31,0,18,5,4,26,24,29,32,18,49,14,65,18,71,28,68,35,61,39,44,44,28,48,20,52,14,57,10,64,9,74,19,94,32,100,49,101,65,100,77,96,89,76,68,74,62,83,48,87,34,84,29,75,31,68,37,64,53,60,74,54,84,48,89,40,91,29], [1,0,37,37,36,35,35,34,33,27,26,25,25,24,23,23,22,21,21,20,19,19,18,17,17,16,15,8,7,6,6,5,4,4,3,2,2,1,37,37,35,33,28,27,25,25,23,21,21,19,17,17,15,14,8,6,4,4,2,37,37,33,32,28,25,21,17,14,13,9,8,4,29,28,21,10,9,4,30,29,21,10,4,37,30,21,17,11,10,37,31,30,17,12,11,37,32,31,17,13,12,37,37,32,17,17,13,37]],
  V: [97, [10], [59,0,38,0,1,100,23,100,43,36,49,17,50,23,54,36,74,100,96,100], [0,9,8,8,7,6,4,3,2,0,8,6,5,4,2,0,6,5,5,2,1,1,0,5]],
  Y: [97, [9], [59,41,59,0,38,0,38,41,2,100,24,100,48,58,73,100,95,100], [0,8,7,6,5,4,3,2,1,0,7,6,6,4,3,3,1,0,0,6,3]],
};

function letters(k: MassSite, e: Edge, text: string, mid: number, y: number, h: number) {
  const u = h / 100, track = 4, m = k.m, back = 0.0, face = 0.06, solid = k.lod === 0 && k.fine;
  const adv = (ch: string) => (FONT[ch]?.[0] ?? 40) + track;
  const width = [...text].reduce((a, ch) => a + adv(ch), -track);
  let x0 = mid - (width * u) / 2;
  for (const ch of text) {
    const g = FONT[ch];
    if (g) {
      const [, runs, p, t] = g;
      const P = (i: number, o: number) => at(e, x0 + p[i * 2] * u, y + p[i * 2 + 1] * u, o);
      m.paint(LETTER);
      for (let i = 0; i < t.length; i += 3) m.faceTo([P(t[i], face), P(t[i + 1], face), P(t[i + 2], face)], e.nx, 0, e.nz);
      if (solid) {
        m.paint(LETTER_SIDE);
        let a = 0;
        for (const n of runs) {
          for (let i = a; i < a + n; i++) {
            const j = i + 1 < a + n ? i + 1 : a, dx = p[j * 2] - p[i * 2], dy = p[j * 2 + 1] - p[i * 2 + 1];
            m.faceTo([P(i, back), P(j, back), P(j, face), P(i, face)], -e.tx * dy, dx, -e.tz * dy);
          }
          a += n;
        }
      }
    }
    x0 += adv(ch) * u;
  }
}

function bench(k: MassSite, e: Edge, s: number, y: number) {
  const m = k.m, a = s - 1.1, b = s + 1.1;
  m.paint(BENCH);
  if (k.col) { m.ebox(e, a, b, y, y + 0.9, 0.1, 0.65, 1); return; }
  if (k.lod) {
    m.ebox(e, a, b, y + 0.42, y + 0.48, 0.15, 0.62);
    m.ebox(e, a, b, y + 0.55, y + 0.95, 0.1, 0.15);
    return;
  }
  for (let i = 0; i < 4; i++) m.ebox(e, a, b, y + 0.43, y + 0.47, 0.18 + i * 0.11, 0.27 + i * 0.11);
  for (let i = 0; i < 4; i++) m.ebox(e, a, b, y + 0.56 + i * 0.105, y + 0.645 + i * 0.105, 0.12 - i * 0.015, 0.16 - i * 0.015);
  m.paint(DARK);
  for (const x of [a + 0.08, b - 0.14]) {
    m.ebox(e, x, x + 0.06, y - 0.1, y + 0.68, 0.56, 0.62, 1);
    m.ebox(e, x, x + 0.06, y - 0.1, y + 0.92, 0.07, 0.13, 1);
    m.ebox(e, x - 0.01, x + 0.07, y + 0.66, y + 0.7, 0.1, 0.66);
    m.ebox(e, x, x + 0.06, y + 0.38, y + 0.43, 0.1, 0.6);
  }
}

function bin(k: MassSite, e: Edge, s: number, y: number) {
  const [x, z] = pt2(e, s, 0.5), m = k.m.paint(DARK);
  if (k.col || k.lod) { m.cyl(x, y - 0.1, z, 0.3, 0.32, 1.05, 6); return; }
  m.cyl(x, y - 0.1, z, 0.28, 0.31, 0.95, 12, false);
  m.cyl(x, y + 0.85, z, 0.35, 0.35, 0.08, 12);
  m.cyl(x, y + 0.93, z, 0.3, 0.2, 0.1, 12);
}

function wayfinding(k: MassSite, e: Edge, s: number, y: number) {
  const m = k.m, w = 0.85, o = 0.75, d = 0.1, lo = y + 0.45, hi = y + 1.95;
  if (k.col) { m.ebox(e, s - w, s + w, y, hi, o - d, o + d, 1); return; }
  m.paint(DARK).ebox(e, s - 0.6, s + 0.6, y - 0.15, lo, o - 0.08, o + 0.08, 3);
  m.paint(MAROON).ebox(e, s - w, s + w, lo, hi, o - d, o + d);
  if (k.lod) return;
  const f = o + d + 0.012, bar = (x0: number, x1: number, v: number, t = 0.07) => m.wall(e, s + x0, s + x1, hi - v - t, hi - v, 0, 0, f);
  m.paint(INK);
  for (const [v, l1, l2] of [[0.14, 0.7, 0.45], [0.72, 0.6, 0.3]]) {
    bar(-0.72, -0.6, v + 0.02, 0.12);
    bar(-0.5, l1, v); bar(-0.5, l2, v + 0.16); bar(-0.5, l2 - 0.15, v + 0.32);
  }
  bar(-0.72, -0.2, 1.3, 0.06);
}

function ground(k: MassSite, e: Edge, s: number, o: number) {
  const [x, z] = pt2(e, s, o);
  return k.groundY(x, z);
}

function street(k: MassSite) {
  const e = front;
  wayfinding(k, e, 9.45, ground(k, e, 9.45, 0.75));
  bench(k, e, 13, ground(k, e, 13, 0.4));
  bin(k, e, 16.65, ground(k, e, 16.65, 0.5));
}

export default {
  id: 'osm:way/1374550515',
  keepCorrections: true,
  draw(k) {
    if (k.index !== 0 || k.lod === 2) return;
    const e = front, m = k.m, y = k.model.base;
    letters(k, e, 'EMERGENCY', 4, y + 4.92, 0.33);
    letters(k, e, 'VEHICLES ONLY', 4, y + 4.42, 0.33);
    for (const s of [0.52, 7.46, 14.83]) {
      m.paint(DARK).ebox(e, s - 0.18, s + 0.18, y + CLEAR - 0.16, y + CLEAR, 0, 0.2, 0);
      m.paint(LAMP).ebox(e, s - 0.14, s + 0.14, y + CLEAR - 0.2, y + CLEAR - 0.12, 0.03, 0.21, 2);
    }
    street(k);
    const wall = D.wallsFacing(k, 'S', { min: 15 })[0];
    m.paint({ s: SURF.metal, c: 0xb9bcbe });
    for (const p of wall?.fit?.panels ?? []) if (p.win) {
      const v = p.y1 - (p.y1 - p.y0) / 3;
      m.ebox(wall!.e, p.s0, p.s1, v - 0.04, v + 0.04, p.depth, p.depth + 0.06);
    }
    if (wall) D.sill(k, (wall.fit?.panels ?? []).filter((p) => p.win).map((p) => D.opening(wall, p.s0, p.s1, p.y0, p.y1)), { kind: 'metal', color: 0xa9acae });
    const top = y + CLEAR, lo = y - 0.6, end = -DEPTH + 0.05;
    const tone = (t: number): Surf => ({ s: SURF.concrete, c: shade(LINING, t) });
    const line = (s0: number, o0: number, s1: number, o1: number, dx: number, dz: number) =>
      m.faceTo([at(e, s0, lo, o0), at(e, s1, lo, o1), at(e, s1, top + 0.02, o1), at(e, s0, top + 0.02, o0)], dx, 0, dz);
    const steps = k.lod ? [0.05, -end] : [0.05, 5, 10, 15, -end];
    for (let i = 0; i + 1 < steps.length; i++) {
      const a = -steps[i], b = -steps[i + 1], t = k.lod ? 0.75 : 0.9 - i * 0.1;
      m.paint(tone(t * 0.85)).faceTo([at(e, 1.05, top - 0.02, a), at(e, 6.95, top - 0.02, a), at(e, 6.95, top - 0.02, b), at(e, 1.05, top - 0.02, b)], 0, -1, 0);
      m.paint(tone(t));
      line(6.91, a, 6.91, b, -e.tx, -e.tz);
      line(1.09, a, 1.09, b, e.tx, e.tz);
    }
    line(1.05, end, 6.95, end, e.nx, e.nz);
  },
  collide(k) {
    if (k.index === 0) street(k);
  },
} satisfies Site;
