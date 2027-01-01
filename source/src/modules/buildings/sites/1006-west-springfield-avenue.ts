
import { drawPlaced, type WindowOpts } from '../realism/mf-craft-windows.ts';
import * as P from '../realism/mf-parts.ts';
import { site } from '../realism/mf-site-kit.ts';
import { SURF } from './_api.ts';
import { deck, glaze, openings, timberRail, trimRound } from './_1006-west-springfield-avenue-fine.ts';
import { L, Layout, R, band, corners, door, flight, gableRoof, groundOn, lift, mat, paint, pen, shut, type Kind } from './_1006-west-springfield-avenue-kit.ts';

const F0 = 0.5, FH = 2.9, TOP = 6.4, D = 1.2, FOOT = 8.2, HEAD = 13.1, G = 1.0, GEND = 11.6, REAR = 10.2;
const WINX = 2.0, DOOR1 = 3.4, DOOR2 = 4.7, PAIRX = 7.6, DOOR3 = 10.6;
const WHITE = paint(0xe4e2dc), PAINT = paint(0xdcd8cc, SURF.wood), FLOOR = paint(0x77736c, SURF.wood);
const STEP = paint(0xa09c94, SURF.concrete), DARK = paint(0x5a5248, SURF.wood);
const WIN: WindowOpts = { kind: 'hung', frame: 0xe8e6e0, frameW: 0.045, mullion: 0.08, depth: 0.1, sill: false, reveal: 0xe4e2dc, blinds: 0.5, upper: [3, 1] };
const PLAIN: WindowOpts = { ...WIN, upper: [1, 1] };
const SIDE: Kind = { w: 1.0, h: 1.5, rows: 2, hung: true, cased: true, sill: true, recess: 0.1 };
const WIDE: Kind = { ...SIDE, w: 2.1, group: 2 };
const SMALL: Kind = { ...SIDE, w: 0.8, h: 1.0 };
const DOOR = { kind: 'glazed' as const, color: 0x4a5a48, frame: 0xe4e2dc, handle: 'lever' as const };

const FRONT = { kind: 'steel' as const, color: 0xe6e4de, frame: 0xe4e2dc, casing: 'plain' as const, casingW: 0.07, handle: 'lever' as const, kick: false };

export default site({
  id: 'osm:way/556874142',
  far: true,
  noPosters: true,
  style(st) { st.plinthH = 0; st.cornice = 0; st.bands = false; },
  arrange(city, m) {
    const lay = new Layout(city, m, 0xe4e2dc), BASE = mat('concrete_block', 0x9a968e);
    let sill = F0;
    for (const o of m.doors ?? []) { sill = o.ground - m.base + 0.15; lift(m, o, sill); }
    let n = 0;
    for (const f of lay.walls()) {
      f.coat(0, f.L, BASE, -1e4, f.side === 'E' ? sill : 0.45).dry();
      const one = (c: number, fl: number, w = 0.95, h = 1.5, o: WindowOpts = {}) => glaze(m, f.w, c, F0 + fl * FH + 2.35 - h, w, h, { ...WIN, seed: ++n, ...o });
      const pair = (c: number, fl: number) => one(c, fl, 1.9, 1.5, { lights: 2 });
      const col = (c: number, k = SIDE) => f.col(c, F0 + 0.85, k, 2, FH);
      const tall = (c: number, fl: number, w = 0.85, o: WindowOpts = {}) => glaze(m, f.w, c, sill + fl * FH + 0.6, w, 1.6, { ...PLAIN, seed: ++n, ...o });
      if (f.side === 'S') {
        for (const c of [2.2, 5.0]) { tall(c, 0); tall(c, 1); }
      } else if (f.side === 'N') {
        pair(2.8, 0); pair(2.8, 1);
        one(6.4, 0); one(6.4, 1, 0.8, 1.05); one(REAR, 1, 0.8, 1.05); one(12.4, 0, 0.8, 1.05); one(12.6, 1);
      } else if (f.side === 'E') {
        tall(WINX, 0); tall(WINX, 1);
        for (const fl of [0, 1]) tall(PAIRX, fl, 1.8, { lights: 2 });
        col(13.4, WIDE);
      }
      else { col(3.2, WIDE); col(8.4); f.col(12.6, F0 + 1.3, SMALL, 2, FH); }
      f.done();
    }
  },
  draw: drawPlaced,
  build(k) {
    const roof = k.masses[0].roofFinish;
    for (const x of k.walls) {
      const end = x.side === 'S' || x.side === 'N';
      pen(x, (g) => {
        if (k.lod === 2) return;
        corners(g, x, WHITE, x.side === 'E' ? (k.doors[0]?.door.floor ?? 0.45) : 0.45, TOP - 0.3);
        band(g, x, WHITE, TOP - 0.42, TOP - (end ? 0.12 : 0.25), 0.025);
        for (const h of openings(x)) trimRound(g, WHITE, h, 0.09);
      });
      if (k.lod === 2) continue;
      if (end) P.vent(x, x.length / 2, TOP + 0.85, { kind: 'louvre', width: 0.8, h: 0.5, surf: WHITE, over: true });
      else for (const s of x.side === 'E' ? [x.length - 0.4] : [0.4, x.length - 0.4]) P.downspout(x, s, { surf: WHITE, y1: TOP - 0.25, out: 0.5, kind: 'box' });
    }
    const n = k.wall('N');
    if (n) {
      const fit = shut(n, REAR, F0, DOOR);
      P.steps(n, REAR - 0.8, REAR + 0.8, F0, groundOn(k, n, REAR, 1.8), { landing: 1.1, rails: 'none', surf: STEP });
      pen(n, (g) => {
        gableRoof(g, REAR - 0.75, REAR + 0.75, F0 + 2.45, 0.85, 0.4, roof, n.finish, WHITE, 0.12);
        if (g.hi) for (const x of [REAR - 0.68, REAR + 0.68]) { g.use(WHITE).bar([x, F0 + 2.3, 0.02], [x, F0 + 2.3, 0.8], 0.08, 0.12); g.bar([x, F0 + 1.75, 0.02], [x, F0 + 2.28, 0.6], 0.07); }
      });
      if (fit) P.lantern(n, REAR - 1.1, F0 + 1.9, { size: 0.8 });
      P.meter(n, 14.05, 1.5, { count: 3, ground: 0.2, over: true });
      n.castLight(REAR, F0 + 2.0, 1.0, { intensity: 1.4, range: 8 });
    }
    const e = k.doors[0];
    if (!e) return;
    const { wall: w, door: d } = e;
    door(w, d, { ...FRONT, lit: false });
    w.castLight(d.s, d.floor + 2.2, 1.4, { intensity: 1.2, range: 6 });
    const y0 = d.floor, y1 = y0 + FH, gy = groundOn(k, w, d.s, 2), r = D - 0.07;
    const shutDoors = [[DOOR2, y0], [DOOR3, y0], [DOOR1, y1]];
    const q = G - 0.06, props = [1.0, 6.0, 9.3, GEND - 0.07];
    P.steps(w, d.s - 0.8, DOOR2 + 0.7, y0 - 0.01, gy, { landing: 1.0, rails: 'none', surf: STEP, over: true });
    if (k.lod === 0) for (const [x, y] of shutDoors) shut(w, x, y, FRONT, 0.92, 2.1);
    pen(w, (g) => {
      deck(g, DARK, -D, GEND, y1, 0, G, L | R, 0.28);
      g.use(DARK, 0.8).q([-D, y1 - 0.28, 0], [GEND, y1 - 0.28, 0], [GEND, y1 - 0.28, G], [-D, y1 - 0.28, G], [0, -1, 0], 0.8);
      g.use(PAINT);
      for (const x of props) g.cube(x - 0.06, x + 0.06, y0 - 0.8, y1 - 0.28, q - 0.06, q + 0.06, 0, L | R);
      if (k.lod === 2) return;
      timberRail(g, PAINT, [-r, y1, q], [GEND - 0.06, y1, q], 0.95, PAINT, true);
      timberRail(g, PAINT, [GEND - 0.06, y1, q], [GEND - 0.06, y1, 0.02], 0.95);
      if (k.lod === 1) { g.use(WHITE); for (const [x, y] of shutDoors) g.front(x - 0.46, x + 0.46, y, y + 2.1, 0.03); }
    }, (g) => {
      for (const x of props) g.solid(x - 0.06, x + 0.06, y0 - 0.5, y1, q - 0.06, q + 0.06);
    });
    const s = k.wall('S');
    if (!s) return;
    const END = s.length, foot = groundOn(k, s, FOOT, 0.6), posts = [HEAD + 0.07, END + q];
    pen(s, (g) => {
      deck(g, DARK, HEAD, END, y1, 0, D, L, 0.28);
      g.use(DARK, 0.8).q([HEAD, y1 - 0.28, 0], [END, y1 - 0.28, 0], [END, y1 - 0.28, D], [HEAD, y1 - 0.28, D], [0, -1, 0], 0.8);
      g.use(PAINT);
      for (const x of posts) g.cube(x - 0.07, x + 0.07, y0 - 0.8, y1 - 0.28, r - 0.07, r + 0.07, 0, L | R);
      flight(g, PAINT, FLOOR, FOOT, foot, HEAD, y1, 0.12, r);
      if (k.lod === 2) return;
      timberRail(g, PAINT, [HEAD, y1, r], [END + q, y1, r], 0.95, PAINT, true);
    }, (g) => {
      for (const x of posts) g.solid(x - 0.07, x + 0.07, y0 - 0.5, y1, r - 0.07, r + 0.07);
      for (let i = 0; i < 5; i++) { const a = FOOT + ((HEAD - FOOT) * i) / 5, b = a + (HEAD - FOOT) / 5, h = foot + ((y1 - foot) * i) / 5; g.solid(a, b, i ? h : h - 0.3, h + 1.2, 0.1, r); }
    });
  },
});
