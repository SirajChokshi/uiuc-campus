import * as Lights from '../realism/mf-craft-lights2.ts';
import * as Garage from '../realism/mf-craft-garage.ts';
import { lettering } from '../realism/mf-craft-signs.ts';
import { drawPlaced, type WindowOpts } from '../realism/mf-craft-windows.ts';
import { intercom, sconce } from '../realism/mf-parts.ts';
import { site } from '../realism/mf-site-kit.ts';
import { SURF } from './_api.ts';
import { dome, glaze, meterSet, openGable, openings, straightSpout } from './_204-north-harvey-street-fine.ts';
import { B, L, Layout, R, T, corners, door, groundOn, handrail, hash, lift, mat, paint, pen, racks, shut, skirt, type Brush } from './_204-north-harvey-street-kit.ts';

const FH = 2.95, G = 2.8, C = 11, SERVICE = 5.5;
const TRIM = paint(0xc4bcaa), WHITE = paint(0xe8e6de), TEAL = paint(0x3f9a98), YEL = paint(0xd8a020), ALU = 0xb8a88c;
const blockOf = () => mat('split_face_block', 0xbcae94);
const WIN: WindowOpts = { kind: 'slide', frame: 0xf2f2ee, frameW: 0.045, mullion: 0.05, depth: 0.06, sill: false, blinds: 0.9, blindKind: 'fine', blindSurf: 0xf4f0e6 };
const drawn = (n: number): WindowOpts => ({ lights: [{ blinds: 0.88 + 0.12 * hash(n, 3) }] });
const SLIM: WindowOpts = { kind: 'fixed', frame: 0x6a645a, frameW: 0.04, depth: 0.08, sill: false, blinds: 0 };

function wallCooler(g: Brush, s: number, y: number) {
  const body = paint(0xcfc6b2), W = 0.72, H = 0.44, d = 0.36, a = s - W / 2, lo = y - H / 2;
  g.use(body).box(a, a + W, lo, lo + H, 0, d, 0.015);
  const cw = (W - 0.08) / 3;
  g.use(paint(0x5e5a52, SURF.louver));
  for (let i = 0; i < 3; i++) g.front(a + 0.06 + i * cw, a + 0.02 + (i + 1) * cw, lo + 0.06, lo + H - 0.06, d + 0.006);
  if (!g.hi) return;
  for (const [x, n] of [[a - 0.006, -1], [a + W + 0.006, 1]] as const) g.q([x, lo + 0.08, 0.08], [x, lo + 0.08, d - 0.06], [x, lo + H - 0.08, d - 0.06], [x, lo + H - 0.08, 0.08], [n, 0, 0]);
  g.use(paint(0x8a8478));
  g.box(a + 0.04, a + W - 0.04, lo - 0.04, lo, 0, d - 0.04, 0, L | R | B);
  for (const x of [a + 0.12, a + W - 0.12]) g.bar([x, lo - 0.18, 0.01], [x, lo - 0.03, d - 0.14], 0.035);
}

export default site({
  id: 'osm:way/556890507',
  far: true,
  noPosters: true,
  style(st) { st.plinthH = 0; st.cornice = 0; st.bands = false; },
  arrange(city, m) {
    const lay = new Layout(city, m, 0xeeeeea), block = blockOf();
    for (const o of m.doors ?? []) lift(m, o, 0.1);
    let n = 0;
    for (const f of lay.walls()) {
      f.coat(0, f.L, block, -1e4, G + 0.3).dry();
      const plain = f.side !== 'W';
      const up = (c: number, tag = '', w = 1.9) => { for (const r of [0, 1]) glaze(m, f.w, c, G + 1.15 + r * FH, w, 1.3, { ...WIN, ...drawn(n), seed: ++n, plain }, tag); };
      const slim = (c: number, lift0 = 0) => { for (const r of [0, 1]) { const u = r ? 0 : lift0; glaze(m, f.w, c, G + 1.15 + r * FH + u, 0.75, 1.45 - u, SLIM); } };
      const low = (c: number, tag = '') => glaze(m, f.w, c, 1.05, 1.7, 1.15, { ...WIN, ...drawn(n), depth: 0.1, seed: ++n, plain }, tag);
      if (f.side === 'W') {
        up(2.6); up(7.6, 'l'); slim(C - 0.2, 0.25); slim(C + 1.8, 0.25); up(15.8, 'l'); up(18.6, '', 1.5); up(23.6, 'r'); up(28.4, 'r');
        low(3.6, 'l'); low(7.6);
      } else if (f.side === 'E') { for (const c of [3.5, 9.5, 22, 28]) up(c, 'r'); slim(14.8); slim(16.6); low(6.5); low(25); }
      else { up(3.8, 'l'); up(f.L - 3.8, 'r'); if (f.side === 'N') { low(3.8, 'l'); low(f.L / 2 + 0.6); } }
      f.done();
    }
  },
  draw: drawPlaced,
  build(k) {
    const roof = k.masses[0].roofFinish, lap = k.masses[0].finish;
    for (const bay of Garage.baysOf(k)) {
      const big = bay.s1 - bay.s0 > 6;
      Garage.parking(k, bay, { columns: [], rows: [], wall: paint(0x6a645a, SURF.block), ceiling: paint(0x5e5a54, SURF.concrete), band: false, beams: false, header: false, cast: big });
      const w = k.walls.find((q) => q.raw === bay.wall);
      if (w) pen(w, (g) => {
        const { s0, s1, y, top, depth } = bay;
        g.use(blockOf());
        g.block(s0 - 0.03, s0 + 0.1, y - 0.5, top + 0.05, -0.5, 0.015, 0, 1, R, 0.85); g.block(s1 - 0.1, s1 + 0.03, y - 0.5, top + 0.05, -0.5, 0.015, 0, 1, L, 0.85);
        g.use(paint(0xd0c8b6)).block(s0 + 0.1, s1 - 0.1, top - (big ? 0.4 : 0.15), top + 0.05, -0.6, -0.12, 0, 1, B, 0.85);
        g.use(paint(0x8c867a)).front(s0 + 0.05, s1 - 0.05, y + 1.0, y + 1.7, -depth + 0.08);
      });
      if (big && w) {
        const cols: [number, number][] = [[bay.s0 + 1.3, -2.2], [bay.s1 - 1.3, -2.2], [bay.s0 + 1.3, -5.6], [bay.s1 - 1.3, -5.6]];
        pen(w, (g) => { g.use(YEL); for (const [s, o] of cols) g.cyl(s, o, -0.3, bay.top, 0.2, g.hi ? 12 : 6, 0.2, false); }, (g) => { for (const [s, o] of cols) g.solid(s - 0.2, s + 0.2, 0, bay.top, o - 0.2, o + 0.2); });
      }
    }
    for (const w of k.walls) {
      const d = w.doors[0];
      if (d) {
        const fit = door(w, d, { kind: 'storefront', color: ALU, frame: ALU, layout: [{ h: 1.1, glass: true }, { h: 1, glass: true }], rail: 0.2, stile: 0.11, bottom: 0.22, sidelights: [0, 1.15], sideRows: 3, base: 0.15, closer: true, casing: 'none' });
        const [a, b] = fit?.fixed[0] ?? [d.s1 + 0.07, d.s1 + 1.22], o = (fit?.glass ?? 0.02) + 0.02;
        if (k.lod < 2) {
          lettering(w, '204', (a + b) / 2, d.y1 - 0.28, { h: 0.15, face: 'bold', color: '#f4f0e6', style: 'flat', o, over: true });
          lettering(w, 'North Harvey', (a + b) / 2, d.y1 - 0.45, { w: 0.5, box: 0.07, track: 0, face: 'bold', color: '#f4f0e6', style: 'flat', o, over: true });
          sconce(w, d.s1 + 1.65, d.floor + 1.95, { kind: 'globe', size: 0.7, over: true });
          intercom(w, d.s0 - 0.42, d.floor + 1.4, { over: true });
        }
        Lights.downlight(w, d.s + 0.6, G - 0.15, 1.0, { intensity: 1.2, range: 4.5, spread: 110 });
        shut(w, SERVICE, 0.1, { kind: 'steel', color: 0xa8946e, frame: 0x9c8864, casing: 'none', depth: 0.04, handle: 'lever', latch: 'left', kick: false }, 0.95, 2.05);
        racks(k, w, 4.6, 2.5, 3, TEAL);
        for (const x of [18.8, 30.0]) Garage.bollard(w, x, { kind: 'pipe', out: 0.3, over: true, band: false, surf: YEL });
      }
      pen(w, (g) => {
        skirt(g, 0, w.length, G, 0.8, 0.45, roof, TRIM, 0.8, 0.8);
        if (d) {
          const c = d.s + 0.6;
          openGable(g, c - 1.4, c + 1.4, G + 0.05, 1.3, 1.15, roof, lap, WHITE, 0.12, 0, 0.1);
          g.use(WHITE).block(c - 1.4, c + 1.4, G - 0.05, G + 0.05, 0, 1.31, 0, 1, L | R | B, 0.85);
        }
        if (k.lod === 2) return;
        corners(g, w, TRIM, G + 0.5, w.top - 0.4);
        for (const h of openings(w)) {
          if (h.tag === 'l') wallCooler(g, h.s0 - 0.7, h.y1 - 0.22);
          if (h.tag === 'r') wallCooler(g, h.s1 + 0.7, h.y1 - 0.22);
        }
        if (w.length > 20) for (const x of [0.4, w.length - 0.4]) straightSpout(g, TRIM, x, w.top - 0.4, groundOn(k, w, x, 0.5));
        if (w.side === 'E') meterSet(g, 12.6, 1.6, 4, G);
        if (!d) return;
        dome(g, d.s + 0.6, G - 0.05, 1.0, 0.13);
        g.use(paint(0xa09c94, SURF.concrete)).block(SERVICE - 0.6, SERVICE + 0.6, -0.6, 0.1, 0, 0.35, 0, 1, L | R | T, 0.8);
        for (const x of [d.s - 0.95, d.s + 2.05]) handrail(g, TEAL, [x, groundOn(k, w, x, 0.6), 0.6], [x, groundOn(k, w, x, 2.8), 2.8]);
      });
    }
  },
});
