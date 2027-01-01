
import { outside, union } from '../carve.ts';
import * as Garage from '../realism/mf-craft-garage.ts';
import * as craft from '../realism/mf-craft-rails.ts';
import { board, lettering } from '../realism/mf-craft-signs.ts';
import * as P from '../realism/mf-parts.ts';
import { site, type KitWall, type SiteKit } from '../realism/mf-site-kit.ts';
import { SURF } from './_api.ts';
import { ceiling, dome } from './_1010-west-springfield-avenue-fine.ts';
import { B, L, Layout, MAT, R, T, band, baysOn, corners, door, groundOn, guard, mat, paint, pen, shut, spout, type Kind } from './_1010-west-springfield-avenue-kit.ts';

const FH = 2.85, G = 3.1, TOP = 9.0, RD = 1.4, BW = 3.4, EAST = 34.0;
const WHITE = paint(0xe4e2dc), INNER = paint(0x7d8c96, SURF.siding), WOOD = paint(0x7e7266, SURF.wood), BASE = paint(0x8e8a82, SURF.concrete), SOFF = paint(0xd6d4cc), CREAM = paint(0xd9d2c0, SURF.wood);
const LOW: Kind = { w: 1.7, h: 1.25, cols: 2, recess: 0.14, sill: true, trim: 0xb8b0a2 };
const UP: Kind = { w: 1.8, h: 1.35, cols: 2, recess: 0.1, cased: true };
const SMALL: Kind = { w: 1.0, h: 1.35, rows: 2, hung: true, recess: 0.1, cased: true };
const SLIDE: Kind = { w: 1.8, h: 1.95, cols: 2, recess: 0.1, lit: 0.4 };
const TALL: Kind = { ...SMALL, w: 1.0, h: 1.45 };
const SHORT: Kind = { ...SMALL, w: 0.85, h: 1.05 };
const STACK: Kind = { w: 1.0, h: 1.45, rows: 2, hung: true, recess: 0.08 };
const lows = new Map<Kind, Kind>();
const lowOf = (k: Kind) => { let q = lows.get(k); if (!q) lows.set(k, (q = { ...k, h: Math.min(k.h, 1.3), recess: 0.14, cased: false, sill: true, trim: 0xb8b0a2 })); return q; };
const court = (z: number) => z > -615, midWing = (x: number, z: number) => z < -615 && x > 450 && x < 465;
const STRIPS = [3.7, 9.0, 16.3], NOOK = 12.6, NOTCHED = 20.4;
const SW = 1.6, PROUD = 0.22, MW = 2.2, OUT = 1.2, MID_IN = 0.6, HEAD = 2.8, HALF = 1.2, NOTCH = 2.6, SET = 2.2, END = 1.4, LOT = 4.0;
const ENTRY = { kind: 'storefront' as const, color: 0x4a4038, frame: 0x4a4038, casing: 'none' as const, closer: true };

export default site({
  id: 'osm:way/556860504',
  noPosters: true,
  style(st) { st.plinthH = 0; st.cornice = 0; st.bands = false; },
  arrange(city, m) {
    const lay = new Layout(city, m, 0xe4e2dc), brick = mat('brick_tan', 0xb89a6c);
    for (const f of lay.walls()) {
      if (f.side === 'S' && f.L > 40) {
        const c = f.doors[0]?.s ?? 19.1;
        for (const [a, b] of [[END, c - HALF], [EAST + HALF, f.L - END]]) {
          const bay = Garage.openBay(city, m, { wall: f.w, s0: a, s1: b, depth: LOT, h: HEAD });
          if (!bay) continue;
          const fit = f.w.fit!, top = m.base + HEAD, hs = m.detail![0].hollows!;
          for (const q of fit.portals) if (q.s0 === bay.s0) q.top = top;
          for (const q of fit.cuts) if (q.s0 === bay.s0 && !q.coat) q.y1 = top;
          hs[hs.length - 1].top = top; bay.top = HEAD;
        }
        f.coat(0, c - HALF, brick, -1e4, G).coat(c + HALF, EAST - HALF, brick, -1e4, G).coat(EAST + HALF, f.L, brick, -1e4, G).dry();
        for (const x of [c, EAST]) {
          f.coat(x - HALF, x + HALF, brick, HEAD, G).bay(x - HALF, x + HALF, f.y0, HEAD, -SET, brick, { entered: true });
          const ps = f.w.fit!.panels, p = ps[ps.length - 1];
          p.y0 = p.base = m.base + f.y0 - 2;
        }
        const d = f.doors[0];
        if (d) { d.seat = -SET; d.room = [c - HALF, c + HALF]; d.span = 2 * HALF - 0.1; d.rise = 0; d.ramp = false; }
      } else f.coat(0, f.L, brick, -1e4, G).dry();
      const col = (c: number, low = true, k = UP) => { if (low) f.col(c, 0.95, LOW, 1, 1.8, brick); f.col(c, G + 0.9, k, 2, FH); };
      const bal = (c: number) => f.bay(c - BW / 2, c + BW / 2, G, TOP - 0.25, -RD, INNER, { kind: SLIDE, y: G + 0.3, rows: 2, fh: FH });
      const one = (c: number, fl: number, k: Kind) => {
        const q = fl ? k : lowOf(k);
        f.col(c, fl ? G + 2.25 + (fl - 1) * FH - q.h : 2.25 - q.h, q, 1, 2, fl ? undefined : brick);
      };
      const all = (c: number, k: Kind, from = 0) => { for (let fl = from; fl < 3; fl++) one(c, fl, k); };
      if (f.side === 'S' && f.L > 40) {
        const C = f.L / 2;
        f.bay(C - MW + 0.4, C + MW - 0.4, G, TOP - 0.25, -MID_IN, INNER, { kind: SLIDE, y: G + 0.3, rows: 2, fh: FH });
        for (const c of pair(f.L, [NOOK])) bal(c);
        for (const c of pair(f.L, [NOTCHED])) f.bay(c - BW / 2, c + BW / 2, G, TOP - 0.25, -NOTCH, INNER, { kind: SLIDE, y: G + 0.3, rows: 2, fh: FH });
        for (const c of pair(f.L, STRIPS)) f.col(c, G + 0.8, STACK, 2, FH);
      } else if (f.side === 'W' && f.mid[0] < 431) {
        if (f.L > 7) { all(2.4, UP); all(5.6, TALL); }
        else { all(2.0, TALL); all(4.6, UP); }
      } else if (f.side === 'N' && f.L > 10) {
        const [x, z] = f.mid, low = !court(z) && !midWing(x, z);
        if (!court(z)) bal(f.L / 2); else col(f.L / 2, low);
        col(2.0, false, SMALL); col(f.L - 2.0, low);
      } else if (f.L > 9) { col(f.L * 0.27); col(f.L * 0.73, false, SMALL); }
      else if (f.L > 6) col(f.L / 2);
      f.done();
    }
  },
  build(k) {
    const front = k.walls.find((w) => w.length > 40);
    let no = 0;
    if (front) frontage(k, front);
    for (const bay of k.lod === 2 ? [] : Garage.baysOf(k)) {
      if (bay.wall === front?.raw) continue;
      const e = bay.wall.e, z = e.a[1] + e.tz * bay.s0, n = court(z) ? 3 : 4, sw = (bay.s1 - bay.s0) / n;
      const open = court(z);
      Garage.parking(k, bay, { back: open, rows: [], columns: Array.from({ length: n - 1 }, (_, i) => bay.s0 + (i + 1) * sw), post: 0.3, width: sw - 0.5, column: paint(0x6e7072, SURF.metal), wall: paint(0xa8a296, SURF.block), ceiling: paint(0xb4b0a6), band: false, beams: k.lod === 0, pipes: k.lod === 0, stalls: k.lod === 0 && !open, stains: true, line: paint(0xd8c060), header: false, lights: 'strip', cast: false });
      if (!open) Garage.serviceDoor(Garage.backOf(k, bay), (bay.s0 + bay.s1) / 2 + sw / 2, { kind: 'lite', over: true, cast: false });
      const w = k.walls.find((q) => q.raw === bay.wall);
      if (!w) continue;
      pen(w, (g) => {
        g.use(paint(0x5c5e60, SURF.metal)).block(bay.s0 - 0.1, bay.s1 + 0.1, bay.top - 0.3, bay.top + 0.15, -0.4, 0.06, 0, 1, L | R | B | T, 0.8);
        if (!g.hi || open) return;
        const back = -5.2, mx = bay.s0 + 1.0, my = bay.top - 1.3;
        g.use(MAT.steel).box(mx - 0.5, mx + 0.5, my - 0.3, my + 0.3, back, back + 0.16, 0);
        g.post(mx, 0.06, my + 0.3, bay.top - 0.1, back + 0.1, back + 0.02);
        g.use(MAT.glass); for (let i = 0; i < 3; i++) g.disc(mx - 0.32 + i * 0.32, my, back + 0.16, back + 0.26, 0.09, 8);
      });
      if (k.lod === 0) Garage.stalls(w, bay.s0, bay.s1, { width: sw, from: 0.1, length: 3.0, stops: false, stains: true, line: paint(0xc8b060), over: true });
      if (k.lod === 0) for (let i = 0; i < n; i++) lettering(w, String(++no), bay.s0 + (i + 0.5) * sw, bay.top - 0.08, { h: 0.14, face: 'bold', color: '#f0ece2', style: 'flat', o: 0.09, over: true });
    }
    for (const w of k.walls) {
      const rec = w === front ? baysOn(w).filter((b) => b[2] <= -RD) : baysOn(w), rail = w === front ? CREAM : WOOD;
      if (k.lod === 2) continue;
      pen(w, (g) => {
        if (w !== front) band(g, w, WHITE, G - 0.08, G + 0.08, 0.04);
        if (!w.raw.fit?.portals.length) band(g, w, BASE, -0.5, 0.4, 0.02);
        corners(g, w, WHITE, G + 0.08, TOP - 0.4);
        for (const [a, b, dep] of rec) {
          g.use(WHITE);
          if (w === front) { g.box(a - 0.25, a, G + 0.12, TOP - 0.25, 0, 0.05, 0, g.hi ? L | R : 0); g.box(b, b + 0.25, G + 0.12, TOP - 0.25, 0, 0.05, 0, g.hi ? L | R : 0); }
          else if (g.hi) { g.box(a - 0.12, a, G + 0.08, TOP - 0.25, 0, 0.03, 0, L | R); g.box(b, b + 0.12, G + 0.08, TOP - 0.25, 0, 0.03, 0, L | R); }
          for (let f = 0; f < 2; f++) {
            const y = G + 0.2 + f * FH, cy = f ? TOP - 0.27 : y + FH - 0.21;
            g.use(MAT.concrete).box(a, b, y - 0.2, y, dep, 0, 0);
            if (w === front) ceiling(g, SOFF, a, b, cy, dep, 0);
            else g.use(SOFF).q([a, cy, -RD], [b, cy, -RD], [b, cy, 0], [a, cy, 0], [0, -1, 0], 0.85);
            g.use(rail);
            if (g.hi) for (const x of [a + 0.06, b - 0.06]) g.cube(x - 0.05, x + 0.05, y, y + 1.05, -0.15, -0.05, 0, L | R | T);
            guard(g, rail, [a, y, -0.1], [b, y, -0.1], { wood: true, gap: w === front ? 0.16 : 0.25 });
            if (g.hi) dome(g, (a + b) / 2, cy, dep / 2, 0.14);
          }
        }
        if (w === front) for (const x of [0.4, w.length - 0.4]) spout(g, x, 0, TOP - 0.4, WHITE);
        else if (w.length > 12) spout(g, 0.4, 0, TOP - 0.4, WHITE);
      });
      if (w !== front && w.length > 12 && !w.raw.fit?.portals.length) P.meter(w, w.length / 2, 1.5, { count: 4, ground: 0.2 });
      if (w.side === 'E' && w.length > 10) { P.meter(w, 8.2, 1.5, { count: 5, ground: 0.1 }); P.conduit(w, [[8.2, 1.8], [8.2, 2.6], [0.3, 2.6]], { r: 0.03, count: 2 }); }
      if (w.side === 'W' && w.length > 9.5) { P.meter(w, 6.5, 1.5, { count: 5, ground: 0.2 }); P.conduit(w, [[6.5, 1.8], [6.5, 2.6], [9.7, 2.6]], { r: 0.03, count: 2 }); }
      if (w === front && k.close) rec.forEach(([a, , dep], i) => [0, 1].forEach((f) => {
        const y = G + 0.2 + f * FH, z = dep + 0.6, o = { over: true, solid: false, seed: i * 3 + f }, cloth = paint([0x3d5a78, 0x8c3b32, 0x4f6b55, 0xb08a3e, 0x6d6f73][(i + f * 2) % 5]);
        switch ((i * 2 + f * 3) % 5) {
          case 0: craft.seat(w, [a + 0.5, y, z], { ...o, kind: 'folding', cloth }); craft.seat(w, [a + 2.9, y, z], { ...o, kind: 'folding', cloth }); break;
          case 1: craft.extra(w, [a + 0.45, y, dep + 0.9], 'pot', o); break;
          case 2: craft.seat(w, [a + 2.8, y, z], { ...o, kind: 'adirondack', surf: paint(0xcfcac0) }); break;
          case 3: craft.table(w, [a + 0.5, y, z], { ...o, kind: 'bistro', size: 0.25 }); break;
          default: break;
        }
      }));
    }
    const e = k.doors[0];
    if (!e) return;
    const { wall: w, door: d } = e;
    door(w, d, { ...ENTRY, lit: false });
    if (k.lod < 2) shut(w, EAST, d.floor, { ...ENTRY, o: -SET }, 1.1, 2.2);
    for (const c of [d.s, EAST]) w.castLight(c, 2.3, -0.8, { intensity: 1.4, range: 8 });
    board(w, '1010', w.length / 2, 1.75, 1.5, 0.95, { bg: '#d8d4c8', fg: '#3a3c3e', frame: '#5a5650', size: 0.32, face: 'bold', over: true });
  },
});

const pair = (L: number, offs: number[]) => offs.flatMap((o) => [L / 2 - o, L / 2 + o]).sort((a, b) => a - b);

function frontage(k: SiteKit, w: KitWall) {
  const len = w.length, C = len / 2, brick = mat('brick_tan', 0xb89a6c);
  const all = Garage.baysOf(k), lots = all.filter((b) => b.wall === w.raw);
  const f = w.raw.e;
  const through = union(all.filter((b) => b.wall !== w.raw && court(b.wall.e.a[1])).map((b): [number, number] => {
    const e = b.wall.e, s = (t: number) => (e.a[0] + e.tx * t - f.a[0]) * f.tx + (e.a[1] + e.tz * t - f.a[1]) * f.tz;
    return [Math.min(s(b.s0), s(b.s1)), Math.max(s(b.s0), s(b.s1))];
  }));
  const west = w.doors[0]?.s ?? 19.1, ends: [number, number][] = [[END, west + HALF], [EAST - HALF, len - END]];
  const posts = (b: Garage.Bay) => { const n = Math.max(1, Math.round((b.s1 - b.s0) / 6)); return Array.from({ length: n - 1 }, (_, i) => b.s0 + ((b.s1 - b.s0) * (i + 1)) / n); };
  if (k.lod < 2) for (const b of lots) Garage.parking(k, b, { back: true, columns: [], post: 0.35, wall: brick, ceiling: SOFF, floor: k.lod === 0 ? paint(0x6a6866, SURF.concrete) : false, band: false, beams: false, header: false, pipes: false, stalls: false, lights: k.lod === 0 ? 'round' : false, cast: false });
  pen(w, (g) => {
    const far = g.lod > 1;
    for (const b of lots) {
      g.use(brick, 0.85);
      for (const [p, q] of outside(b.s0, b.s1, through)) g.front(p, q, b.y - 0.6, b.top, -b.depth + 0.04, 0.7);
      g.use(brick);
      if (far) g.front(b.s0, b.s1, b.y - 0.5, b.y + 1.05, 0);
      else g.cube(b.s0, b.s1, b.y - 0.5, b.y + 1.05, -0.3, 0, 0, L | R | T);
      for (const x of posts(b)) g.box(x - 0.2, x + 0.2, b.y + 1.05, b.top, -0.35, -0.02, 0, L | R);
    }
    g.use(WHITE);
    for (const [a, c] of ends) {
      const top = HEAD - 0.12;
      if (far) g.front(a, c, top, G + 0.12, 0.05);
      else g.cube(a, c, top, G + 0.12, -0.4, 0.05, 0, L | R | B);
    }
    if (!far) {
      for (const [a, c] of [[0, END], [west + HALF, EAST - HALF], [len - END, len]]) g.box(a, c, G - 0.08, G + 0.12, 0, 0.04, 0, g.hi ? B | T : 0);
      for (const c of [west, EAST]) {
        ceiling(g, SOFF, c - HALF, c + HALF, HEAD - 0.03, -SET, 0);
        if (g.hi) dome(g, c, HEAD - 0.03, -1.1, 0.14);
        const p = c - HALF, q = c + HALF, y = (s: number, o: number) => groundOn(k, w, s, o) + 0.06;
        g.use(MAT.concrete).q([p, y(p, -SET), -SET], [q, y(q, -SET), -SET], [q, y(q, 0.05), 0.05], [p, y(p, 0.05), 0.05], [0, 1, 0]);
        g.q([p, y(p, 0.05) - 0.4, 0.05], [q, y(q, 0.05) - 0.4, 0.05], [q, y(q, 0.05), 0.05], [p, y(p, 0.05), 0.05], [0, 0, 1]);
      }
    }
    g.use(WHITE);
    for (const c of pair(len, STRIPS)) {
      const a = c - SW / 2, z = c + SW / 2;
      g.box(a, a + 0.12, G, TOP - 0.2, 0, PROUD, 0, L | R);
      g.box(z - 0.12, z, G, TOP - 0.2, 0, PROUD, 0, L | R);
      if (far) continue;
      g.box(a + 0.12, z - 0.12, G - 0.05, G + 0.2, 0, PROUD, 0, B | T);
      g.box(a + 0.12, z - 0.12, TOP - 0.45, TOP - 0.2, 0, PROUD, 0, B);
    }
    const a = C - MW, z = C + MW, ch = 0.35;
    g.use(WHITE);
    for (const [p, q] of [[a, a + ch], [z - ch, z]]) g.block(p, q, G - 0.1, TOP, 0, OUT, 0, 1, L | R | B, 0.8);
    g.box(a + ch, z - ch, TOP - 0.35, TOP, 0, OUT, 0, B);
    g.use(k.masses[0].roofFinish).q([a - 0.1, TOP + 0.02, -0.2], [z + 0.1, TOP + 0.02, -0.2], [z + 0.1, TOP + 0.02, OUT + 0.1], [a - 0.1, TOP + 0.02, OUT + 0.1], [0, 1, 0]);
    for (let fl = 0; fl < 2; fl++) {
      const y = G + 0.15 + fl * FH;
      g.use(CREAM).box(a + ch, z - ch, y - 0.25, y, -MID_IN, OUT - 0.05, 0, B | T);
      if (g.hi) ceiling(g, SOFF, a + ch, z - ch, fl ? TOP - 0.37 : y + FH - 0.27, -MID_IN, OUT - 0.05);
      guard(g, CREAM, [a + ch, y, OUT - 0.15], [z - ch, y, OUT - 0.15], { wood: true, gap: 0.16 });
    }
  }, (g) => {
    for (const b of lots) g.solid(b.s0, b.s1, b.y - 0.5, b.y + 1.05, -0.3, 0);
  });
}
