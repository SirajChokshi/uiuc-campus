
import * as P from '../realism/mf-parts.ts';
import * as Signs from '../realism/mf-craft-signs.ts';
import * as Garage from '../realism/mf-craft-garage.ts';
import { craftDoor } from '../realism/mf-craft-doors.ts';
import type { KitWall, SiteKit } from '../realism/mf-site-kit.ts';
import { SURF, type P3 } from '../mesh.ts';
import { laid, winsOf } from './_dunkin--planned-parenthood-champaign-hea-layout.ts';
import { board, ground, paintLine, pen, wallPack } from './_dunkin--planned-parenthood-champaign-hea-kit.ts';
import { DOOR, frontWall } from './_dunkin-fix.ts';
import { arrow, cap, pylon, concrete, curb, fascia, roofBox, roofLadder, shopFrame } from './_dunkin-shop.ts';

const UPPER = '#6e6c69', CREAM = '#ddd3c2', ORANGE = 0xe8480c, BROWN = 0x4a3434;
const red = P.paint(0xb52a00), alu = P.paint(0xb9bfbf, SURF.metal), dark = P.paint(0x2e2c2b, SURF.metal), cope = P.paint(0x5f5d5a, SURF.metal);
const yellow = P.paint(0xc9a02a);
const Y = 2.5, H = 0.8, OUT = 0.6, TOPY = Y + H;
const sec = (o: number): [number, number][] => [[0, 0], [o + 0.1, 0], [o + 0.1, 0.24], [o + 0.24, 0.26], [o + 0.24, H - 0.03], [0, H]];
const SERVICE: [number, number] = [14.25, 15.35];
const LANE = 3.9;

function menu(k: SiteKit, w: KitWall, s: number, o: number) {
  const y = ground(k, w, s, o);
  pen(w, (g) => {
    g.use(concrete); g.cube(s - 1.5, s + 1.5, y - 0.2, y + 0.15, o - 0.35, o + 0.35, 0);
    g.use(dark); for (const x of [-0.9, 0.9]) g.cube(s + x - 0.06, s + x + 0.06, y, y + 0.8, o - 0.06, o + 0.06, 0);
    g.cube(s - 1.35, s + 1.35, y + 0.75, y + 2.25, o - 0.12, o + 0.12, 0);
    g.use(red); g.cube(s - 1.4, s + 1.4, y + 2.25, y + 2.45, o - 0.16, o + 0.16, 0);
    for (let i = 0; i < 3; i++) {
      const a = s - 1.28 + i * 0.87;
      g.use(P.paint(0xe9e2d4, SURF.lamp)); g.sheet([[a, y + 0.85], [a + 0.82, y + 0.85], [a + 0.82, y + 2.15], [a, y + 2.15]], o - 0.13, -1);
      if (g.lod > 0) continue;
      g.use(P.paint([ORANGE, 0xda1884, BROWN][i])); g.sheet([[a + 0.05, y + 1.9], [a + 0.77, y + 1.9], [a + 0.77, y + 2.1], [a + 0.05, y + 2.1]], o - 0.14, -1);
      g.use(P.paint(0x6a5a50));
      for (let j = 0; j < (g.close ? 7 : 3); j++) { const v = y + 1.75 - j * (g.close ? 0.12 : 0.28); g.sheet([[a + 0.08, v], [a + 0.5 + 0.2 * P.hash(i, j), v], [a + 0.5 + 0.2 * P.hash(i, j), v + 0.04], [a + 0.08, v + 0.04]], o - 0.14, -1); }
    }
  }, (g) => g.solid(s - 1.4, s + 1.4, y - 0.2, y + 2.4, o - 0.2, o + 0.2));
}

function lamp(w: KitWall, s: number, y: number) {
  pen(w, (g) => {
    const r = 0.65;
    g.use(dark);
    const p: P3[] = [[s, y, 0], [s, y + 0.2, r * 0.25], [s, y + 0.27, r * 0.6], [s, y + 0.16, r]];
    if (g.lod > 0) { g.bar(p[0], p[3], 0.05); return; }
    g.box(s - 0.06, s + 0.06, y - 0.08, y + 0.08, 0, 0.03, 0);
    g.tube(p, 0.02, 5, false);
    g.cyl(s, r, y + 0.04, y + 0.18, 0.14, 8, 0.05);
    g.use(P.paint(0xfff0d8, SURF.lamp)); g.cyl(s, r, y - 0.02, y + 0.04, 0.1, 8, 0.12);
  });
}

function spout(w: KitWall, s: number, top: number) {
  if (w.kit.lod > 0) return;
  pen(w, (g) => {
    g.use(cope);
    const p: P3[] = [[s, top - 0.5, 0.1], [s, TOPY + 0.25, 0.1], [s, TOPY + 0.05, 0.36], [s, Y - 0.05, 0.36], [s, Y - 0.3, 0.1], [s, 0.25, 0.1], [s, 0.1, 0.35]];
    for (let i = 0; i + 1 < p.length; i++) g.bar(p[i], p[i + 1], 0.1, 0.1, 1, true);
    g.box(s - 0.16, s + 0.16, top - 0.6, top - 0.3, 0, 0.24, 0);
  });
}

function wornCurb(k: SiteKit, w: KitWall, a: number, b: number, o: number) {
  if (k.lod > 0) { curb(k, w, [[a, o], [b, o]], yellow); return; }
  const n = Math.max(1, Math.round((b - a) / 1.3));
  for (let i = 0; i < n; i++) {
    const h = P.hash(a + i, o), c = [0xc9a02a, 0xb8942e, 0xa8946a, 0xc4a43c][Math.floor(h * 4) % 4];
    curb(k, w, [[a + ((b - a) * i) / n, o], [a + ((b - a) * (i + 1)) / n, o]], P.paint(c, SURF.concrete));
  }
}

export default laid({
  id: 'osm:way/335827970',
  noPosters: true,
  look: { frame: 0xb9bfbf, recess: 0.14, cols: 2, lit: 0.9 },
  lay(L) {
    const up = L.mat('paint', UPPER), cream = L.mat('paint', CREAM);
    for (const side of ['E', 'S', 'N', 'W']) L.on(side)?.coat(-1, 30, Y + 0.3, 9, up);
    L.on('E')?.coat(3.3, 10.5, Y + 0.6, 9, cream);
    const s = L.on('S');
    if (s) for (const x of [8.6, 12.2]) s.win(x, 0.85, 2.2, 1.5);
    L.on('W')?.win(10.5, 1.0, 1.3, 1.2);
    L.on('N')?.win(3.0, 0.9, 1.8, 1.4);
  },
  build(k, L) {
    const skin = k.masses[0].finish;
    for (const w of k.walls) {
      cap(w, cope);
      shopFrame(w, winsOf(L, w), alu);
      if (w.side === 'E') fascia(w, -0.24, w.length + 0.24, Y, sec(OUT), red, 2.4);
      else if (w.side === 'S') fascia(w, -0.24, w.length + OUT + 0.24, Y, sec(0), red, 2.4);
      else if (w.side === 'N') fascia(w, -OUT - 0.24, w.length + 0.24, Y, sec(0), red, 2.4);
      else fascia(w, -0.24, w.length + 0.24, Y, sec(0), red, 2.4);
    }

    const e = L.kit(k, 'E');
    if (e) {
      frontWall(e, skin, OUT, Y, SERVICE, ground(k, e, DOOR, OUT + 0.3));
      craftDoor(e, { s0: SERVICE[0], s1: SERVICE[1], y0: 0, y1: 2.34 }, { kind: 'steel', color: 0x45474a, frame: 0x3a3c3f, inside: true, o: OUT - 0.15, over: true, closer: true });
      for (const s of [0.9, 2.4, 12.0, 14.2]) lamp(e, s, 4.5);
      e.castLight(1.65, 4.4, 1.2, { color: 0xfff0dc, intensity: 2.2, range: 10 });
      e.castLight(13.1, 4.4, 1.2, { color: 0xfff0dc, intensity: 2.2, range: 10 });
      pen(e, (g) => { g.use(P.MAT.white); g.box(12.3, 12.42, 2.2, 2.34, OUT, OUT + 0.2, 0); g.use(P.MAT.dark); g.ball(12.36, 2.14, OUT + 0.15, 0.08, 8, 0.9, 4); });
      wornCurb(k, e, -1.6, 8.6, 2.3); wornCurb(k, e, 10.8, 16.1, 2.3);
      Garage.stalls(e, 1.5, 8.3, { from: 2.45, length: 5.0, width: 3.4, accessible: 0, stops: false, line: yellow, over: true, lift: 0.03, stains: k.lod === 0 });
      Garage.stalls(e, 11.1, 16.7, { from: 2.45, length: 5.0, width: 2.8, stops: false, line: yellow, over: true, lift: 0.03, stains: k.lod === 0 });
      if (k.lod === 0) Garage.stalls(Garage.turned(e, 17.6, 19.0, -1, 0, 20), 0, 16.2, { length: 5.2, width: 2.7, line: yellow, over: true, lift: 0.03, stains: k.lod === 0 });
    }

    const s = L.kit(k, 'S');
    if (s) {
      for (const x of [8.6, 12.2]) lamp(s, x, 4.5);
      wornCurb(k, s, 4.5, s.length + 2.2, 1.7);
      Garage.stalls(s, 5.5, 13.9, { from: 1.9, length: 5.0, width: 2.8, stops: false, line: yellow, over: true, lift: 0.03, stains: k.lod === 0 });
      spout(s, 3.0, s.crown);
      board(s, concrete, 0, s.length, -0.4, 0.2, 0.03);
    }

    const n = L.kit(k, 'N');
    if (n) {
      curb(k, n, [[2, LANE + 0.3], [n.length - 1, LANE + 0.3]], concrete);
      paintLine(k, n, [[1, LANE, n.length, LANE], [1, 0.5, n.length, 0.5]], yellow);
      arrow(k, n, 3, 2.2, 1, 0); arrow(k, n, 11, 2.2, 1, 0);
      menu(k, n, 9, LANE + 0.9);
      const bar = Garage.turned(n, 1.0, 0.3, 0, 1, LANE);
      Garage.clearanceBar(bar, 0, LANE, { clear: 2.75, from: 3.3, posts: true, over: true });
      if (k.lod === 0) {
        P.meter(n, 6.5, 1.5, { count: 2 }); P.conduit(n, [[6.5, 1.9], [6.5, Y - 0.05]], { count: 2 });
        P.vent(n, 12.5, 1.9, { kind: 'louvre', width: 0.8, h: 0.5 });
      }
      wallPack(n, 8.5, 4.3);
      for (const x of [0.4, n.length - 0.4]) if (k.lod === 0) Garage.bollard(n, x, { out: 0.45, band: false });
    }
    const w = L.kit(k, 'W');
    if (w) {
      const c = 10.5;
      paintLine(k, w, [[0, LANE, w.length + 3, LANE]], yellow);
      arrow(k, w, 4.5, 2.2, 1, 0);
      wornCurb(k, w, c - 2.5, c + 2.5, 0.45);
      P.canopy(w, c - 1.3, c + 1.3, 2.28, { surf: red, under: P.paint(0xd8d4cc), depth: 1.0, thick: 0.2, rods: false, over: true });
      pen(w, (g) => { g.use(P.paint(0xfff0d8, SURF.lamp)); g.q([c - 0.4, 2.26, 0.4], [c + 0.4, 2.26, 0.4], [c + 0.4, 2.26, 0.7], [c - 0.4, 2.26, 0.7], [0, -1, 0]); });
      board(w, alu, c - 0.7, c + 0.7, 0.92, 1.0, 0.3);
      Signs.lettering(w, 'DRIVE THRU', c, 4.3, { w: 4.5, h: 0.55, face: 'bold', style: 'channel', color: ORANGE, lit: true, on: 0x6e6c69 });
      for (const x of [c - 1.6, c + 1.6]) Garage.bollard(w, x, { out: 0.5, band: false });
      wallPack(w, 5, 4.3);
      roofLadder(w, 2.0, TOPY + 0.3, w.crown);
      if (k.lod === 0) { P.meter(w, 6.5, 0.7, { kind: 'gas' }); P.vent(w, 14, 1.9, { kind: 'hood', width: 0.5, h: 0.4 }); }
    }

    if (e) pylon(k, e, -1405.5, -310.8, 180, 3.0, 1.9, 4.4, red, { bg: 0xf6f6f4, fg: ORANGE, face: 'bold', lit: true, text: "DUNKIN'",
      foot: { text: 'BASKIN ROBBINS', bg: BROWN, fg: 0xffffff, h: 0.3 } });

    if (s) pen(s, (g) => { roofBox(g, 8, -7, s.top, 2.6, 1.6, 0.9); roofBox(g, 7, -12.4, s.top, 2.4, 1.6, 1.0); });
    if (k.lod === 0) { P.roofVent(k, -1431, -334, { kind: 'mushroom' }); P.roofVent(k, -1430, -328, { kind: 'stack' }); }
  },
});
