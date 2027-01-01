
import * as Lights from '../realism/mf-craft-lights2.ts';
import * as craft from '../realism/mf-craft-rails.ts';
import { lettering } from '../realism/mf-craft-signs.ts';
import { dropTrimBand } from '../realism/mf-craft-trimband.ts';
import { drawPlaced, type WindowOpts } from '../realism/mf-craft-windows.ts';
import * as P from '../realism/mf-parts.ts';
import { site, type KitWall, type SiteKit } from '../realism/mf-site-kit.ts';
import { SURF, type P3, type Surf } from './_api.ts';
import { bicycle, deck, dome, glaze, joists } from './_1110-west-stoughton-street-fine.ts';
import { B, L, Layout, MAT, R, T, dim, door, groundOn, hash, lift, mat, paint, pen, shut, slab, type Brush } from './_1110-west-stoughton-street-kit.ts';

const FH = 2.5, SILL = 0.55, WH = 1.5, TOP = 7.5, HEAD = 7.1, RD = 1.7, OUT = 1.6, EA = 4.4, EB = 12.0, E = 1.45, F0 = 0.6, BACK = 25.2, PW = 0.1;
const TRIM = paint(0xd8ccb2), FASCIA = paint(0x8c7666), EDGE = paint(0x7a6252), POST = paint(0x8a7262), WHITE = paint(0xe6e3da), RAIL = paint(0x6e5038, SURF.wood), DECK = paint(0x8a7a68, SURF.wood), JOIST = paint(0xcfcbc2);
const WIN: WindowOpts = { kind: 'fixed', lights: [1, 2.4, 1], frame: 0xc8c0ae, frameW: 0.035, mullion: 0.045, depth: 0.08, sill: false, blinds: 0.8, blindKind: 'vertical', blindSurf: 0xe6e2d8 };
const SLIDE: WindowOpts = { kind: 'slide', lights: 2, frame: 0xc8c0ae, frameW: 0.04, depth: 0.08, sill: false, blinds: 0.6, blindKind: 'vertical', plain: true };
const CLOTH = [0x3d5a78, 0x8a3a30, 0x4a6a50, 0x6d6f73];

type Bay = [number, number, string];
function bays(len: number, door?: number): Bay[] {
  const out: Bay[] = [];
  const fill = (a: number, b: number, kinds: string) => { const p = (b - a) / kinds.length; [...kinds].forEach((k, i) => out.push([a + i * p, a + (i + 1) * p, k])); };
  if (door === undefined) { fill(0, len, 'wwwwbbwwww'); return out; }
  fill(0, door - E, 'wwwwbbww');
  out.push([door - E, door + E, 'e']);
  fill(door + E, len, 'ww');
  return out;
}
const recess = (B: Bay[]) => { const r = B.filter((b) => b[2] === 'b'); return [r[0][0], r[r.length - 1][1]]; };
const brick = () => mat('brick_split_face', 0xc8a882);
const block = () => mat('concrete_block_painted', 0xe4e1d8);

function parapet(g: Brush, lap: Surf, a: number, b: number, y: number, o: number) {
  g.use(lap).cube(a, b, y - 0.3, y + 1.0, o - 0.1, o, 0, L | R | B);
  if (g.hi) g.use(TRIM).cube(a, b, y + 1.0, y + 1.06, o - 0.13, o + 0.03, 0, B | T);
}
function floor(g: Brush, a: number, b: number, y: number, o0: number, o1: number) {
  deck(g, DECK, a, b, y, o0, o1, 0, 0.06);
  g.use(JOIST, 0.85).q([a, y - 0.06, o0], [b, y - 0.06, o0], [b, y - 0.06, o1], [a, y - 0.06, o1], [0, -1, 0], 0.8);
  joists(g, JOIST, a, b, y - 0.06, o0, o1, 0.45, 0.18);
}
function furnish(k: SiteKit, w: KitWall, a: number, b: number, y: number, o0: number, o1: number, seed: number) {
  if (k.lod > 0) return;
  const o = { over: true, solid: false, seed }, h = hash(seed, y), cloth = paint(CLOTH[Math.floor(hash(y, seed) * 4)]), m = (o0 + o1) / 2;
  if (h < 0.4) { craft.seat(w, [a + 0.7, y, m], { ...o, kind: 'folding', cloth, face: [0.4, 1] }); if (k.close) craft.seat(w, [a + 1.5, y, m + 0.1], { ...o, kind: 'folding', cloth, face: [-0.3, 1] }); }
  else if (h < 0.7) { craft.table(w, [a + 1.2, y, m], { ...o, kind: 'bistro', size: 0.3 }); craft.seat(w, [a + 0.6, y, m], { ...o, kind: 'bistro', face: [1, 0] }); }
  else craft.seat(w, [(a + b) / 2, y, o0 + 0.5], { ...o, kind: 'adirondack', surf: cloth });
  if (k.close || y < 1) craft.extra(w, [b - 0.4, y, o1 - 0.45], 'pot', o);
}
function rail(g: Brush, pts: P3[]) {
  const up = (p: P3, v: number): P3 => [p[0], p[1] + v, p[2]];
  for (let i = 1; i < pts.length; i++) {
    g.use(RAIL).bar(up(pts[i - 1], 0.92), up(pts[i], 0.92), 0.14, 0.05, 1, true);
    if (g.hi) g.use(RAIL, 0.9).bar(up(pts[i - 1], 0.5), up(pts[i], 0.5), 0.04, 0.14);
  }
  g.use(RAIL, 0.95);
  for (const p of pts) g.cube(p[0] - 0.05, p[0] + 0.05, p[1] - 0.2, p[1] + 0.9, p[2] - 0.05, p[2] + 0.05, 0, L | R);
}

export default site({
  id: 'osm:way/207763836',
  far: true,
  noPosters: true,
  style(st) { st.plinthH = 0; st.cornice = 0; st.bands = false; },
  arrange(city, m) {
    const lay = new Layout(city, m, 0xcfc8b8, 0x8aa4a6), BL = block();
    for (const o of m.doors ?? []) lift(m, o, F0);
    let n = 0;
    for (const f of lay.walls()) {
      f.dry(); dropTrimBand(f.w);
      const plain = f.side === 'N' || f.side === 'E';
      const sliders = (a: number, b: number, o = 0) => {
        const p = (b - a) / 2;
        for (let i = 0; i < 2; i++) for (let r = 0; r < 3; r++) glaze(m, f.w, a + (i + 0.5) * p, 0.25 + r * FH, Math.min(2.2, p - 0.6), 1.8, { ...SLIDE, seed: ++n, ...(o ? { o } : {}) });
      };
      if (f.side === 'S' || f.side === 'N') {
        const d = f.doors[0], B = bays(f.L, d?.s), [a, b] = recess(B);
        for (const [p, q, k] of B) {
          const c = (p + q) / 2, w = q - p - 2 * PW + 0.02;
          if (k === 'e') glaze(m, f.w, c, 3.15, w, HEAD - 3.2, { ...WIN, lights: [{ stack: [1.3, 1] }, { stack: [1.3, 1] }], frame: 0xdcdad2, blinds: 0, lit: 1 });
          else if (k === 'w') for (let r = 0; r < 3; r++) {
            if (!d && !r && Math.abs(c - BACK) < 1) continue;
            n++;
            const h = r === 2 ? HEAD - 0.04 - (SILL + 2 * FH) : WH, t = hash(n, 3);
            const side = t < 0.3 ? { share: 1, stack: [1, 2.2] } : 1;
            glaze(m, f.w, c, SILL + r * FH, w, h, { ...WIN, seed: n, plain, lights: [side, 2.4, 1], ...(t > 0.93 ? { ac: { at: 0 } } : {}) });
          }
        }
        f.bay(a, b, 0, HEAD, -RD, BL);
        sliders(a, b, -RD);
      } else {
        f.coat(0, EA, brick()); f.coat(EB, f.L, brick()); f.coat(EA, EB, BL);
        sliders(EA, EB);
      }
      f.done();
    }
  },
  draw: drawPlaced,
  build(k) {
    const lap = k.wall('S')?.finish ?? TRIM, BL = block();
    for (const w of k.walls) {
      if (k.lod < 2) pen(w, (g) => {
        g.use(FASCIA).box(-0.06, w.length + 0.06, HEAD, TOP + 0.06, -0.3, 0.06, 0, L | R | B);
        if (g.hi) g.use(EDGE).box(-0.09, w.length + 0.09, TOP + 0.06, TOP + 0.14, -0.3, 0.09, 0);
      });
      if (w.length > 25) {
        const d = w.doors[0], B = bays(w.length, d?.s), [a, b] = recess(B), c = (a + b) / 2, p = c - a;
        if (k.lod === 2) { pen(w, (g) => { g.use(dim(lap, 0.6)).front(a, b, 0, HEAD, 0.03); g.use(lap); for (const y of [FH, 2 * FH]) g.front(a, b, y, y + 1.1, 0.06); }); continue; }
        pen(w, (g) => {
          g.use(POST);
          for (const [x, , kind] of B) { if (kind === 'b' && x > a + 0.1) continue; const s = Math.max(PW, x); g.box(s - PW, s + PW, -0.3, HEAD, -0.1, 0.04, 0, g.hi ? L | R : 0); }
          g.box(w.length - 2 * PW, w.length, -0.3, HEAD, -0.1, 0.04, 0, L | R);
          if (g.hi) {
            g.use(TRIM);
            for (const [x0, x1, kind] of B) if (kind === 'w') for (let r = 0; r < 3; r++) {
              if (!d && !r && Math.abs((x0 + x1) / 2 - BACK) < 1) continue;
              const y = SILL + r * FH; g.box(Math.max(2 * PW, x0 + PW), Math.min(w.length - 2 * PW, x1 - PW), y - 0.04, y, -0.06, 0.025, 0, 4 | T);
            }
          }
          g.use(BL).cube(c - 0.1, c + 0.1, -0.3, HEAD, -RD, 0.25, 0, L | R);
          g.use(MAT.concrete).box(a, b, -0.5, 0.2, -RD, 0.05, 0);
          g.use(JOIST, 0.85).q([a, HEAD - 0.01, -RD], [b, HEAD - 0.01, -RD], [b, HEAD - 0.01, 0], [a, HEAD - 0.01, 0], [0, -1, 0], 0.8);
          joists(g, JOIST, a, b, HEAD - 0.01, -RD, 0);
          for (const y of [FH + 0.2, 2 * FH + 0.2]) {
            floor(g, a, b, y, -RD, 0.2);
            parapet(g, lap, a, c - 0.1, y, 0.3); parapet(g, lap, c + 0.1, b, y, 0.3);
            if (g.hi) { dome(g, a + p / 2, y - 0.24, -RD / 2, 0.12); dome(g, c + p / 2, y - 0.24, -RD / 2, 0.12); }
          }
          if (!d) {
            g.use(MAT.concrete).block(BACK - 0.8, BACK + 0.8, -0.4, 0.3, 0, 1.0, 0, 1, L | R | T, 0.85);
            slab(g, FASCIA, BACK - 0.9, BACK + 0.9, 2.6, 2.78, 0, 1.0, WHITE);
            dome(g, BACK, 2.6, 0.5, 0.13);
          }
        }, (g) => g.solid(c - 0.1, c + 0.1, 0, 3, -RD, 0.25));
        if (!d) {
          shut(w, BACK, 0.3, { kind: 'storefront', color: 0xe4e1d9, frame: 0xe4e1d9, casing: 'none' });
          continue;
        }
        for (const y of [0.2, FH + 0.2, 2 * FH + 0.2]) { furnish(k, w, a, c - 0.1, y, -RD, 0.1, 3 + y); furnish(k, w, c + 0.1, b, y, -RD, 0.1, 11 + y * 2); }
        const y = d.y1 + 0.12, l = d.s - E + PW + 0.02, r = d.s + E - PW - 0.02;
        const fit = door(w, d, { kind: 'storefront', color: 0xc9c9c4, frame: 0xc9c9c4, run: [l, r], bay: 1.0, casing: 'none', frameW: 0.035, stile: 0.06, bottom: 0.16, closer: false });
        const gy = groundOn(k, w, d.s, 2.8), n = Math.max(1, Math.ceil((F0 - gy) / 0.17 - 1e-6)), end = 1.5 + (n - 1) * 0.32;
        P.steps(w, d.s - 1.4, d.s + 1.4, F0, gy, { landing: 1.5, rails: 'none', surf: MAT.concrete });
        pen(w, (g) => {
          slab(g, paint(0x7e6250), l, r, y, y + 0.3, 0, 1.9, WHITE);
          dome(g, d.s, y, 1.0, 0.16);
          for (const x of [d.s - 1.3, d.s + 1.3]) rail(g, [[x, F0, 0.3], [x, F0, 1.45], [x, gy + (F0 - gy) / n, end - 0.1]]);
          const lean = (t: number, o: number, s: number): P3 => [d.s + 1.85 - 0.46 * t + s + (o - 1.0) * 0.35, gy + (F0 + 0.7 - gy) * t, o];
          g.use(paint(0xb0a898));
          for (const s of [0, 0.025]) g.q(lean(0, 1.0, s), lean(0, 1.7, s), lean(1, 1.7, s), lean(1, 1.0, s), [s ? 1 : -1, 0.25, 0]);
          g.q(lean(0, 1.7, 0), lean(0, 1.7, 0.025), lean(1, 1.7, 0.025), lean(1, 1.7, 0), [0, 0, 1]);
          g.q(lean(1, 1.0, 0), lean(1, 1.7, 0), lean(1, 1.7, 0.025), lean(1, 1.0, 0.025), [0, 1, 0]);
          if (g.hi && fit) {
            const [f0, f1] = fit.fixed[fit.fixed.length - 1] ?? [d.s1 + 0.1, r - 0.05], o = fit.glass + 0.012, x = (f0 + f1) / 2, hw = Math.min(0.16, (f1 - f0) / 2 - 0.05);
            for (let i = 0; i < 6; i++) {
              const v = F0 + 1.85 - i * 0.17, ww = hw * (0.7 + 0.3 * hash(i, 2));
              g.use(paint([0xeeeeea, 0xd8dce4, 0xf0e6c8, 0xeeeeea, 0xc8d8e8, 0xe8e0d8][i])).front(x - ww, x + ww, v - 0.12, v, o);
              if (g.close) { g.use(paint(i === 1 ? 0xa83a30 : 0x55585c)); for (let j = 0; j < 3; j++) g.front(x - ww + 0.03, x + ww * (0.8 - 0.4 * hash(i, j)), v - 0.035 - j * 0.03, v - 0.022 - j * 0.03, o + 0.004); }
            }
          }
          bicycle(g, d.s + 2.7, groundOn(k, w, d.s + 2.7, 0.7), 0.7, 0x2f4a8a);
        });
        pen(w, (g) => { g.use(POST).box(d.s + E - 0.13, d.s + E + 0.13, 3.5, 4.5, 0.04, 0.12, 0); for (const [i, ch] of [...'1110'].entries()) lettering(g, ch, d.s + E, 4.3 - i * 0.2, { h: 0.14, face: 'bold', color: '#f4f0e6', style: 'raised', depth: 0.01, o: 0.13 }); });
        Lights.downlight(w, d.s, y - 0.1, 1.0, { intensity: 1.4, range: 6, spread: 120 });
        for (const v of [FH, 2 * FH]) for (const x of [a + p / 2, c + p / 2]) Lights.downlight(w, x, v - 0.1, -RD / 2, { range: 3, spread: 110, back: RD + 0.5 });
      } else {
        const c = (EA + EB) / 2;
        pen(w, (g) => {
          g.use(BL).box(c - 0.12, c + 0.12, -0.5, HEAD, 0, OUT - 0.1, 0, L | R);
          slab(g, FASCIA, EA - 0.15, EB + 0.15, HEAD, TOP + 0.06, 0, OUT + 0.2, dim(JOIST, 0.85), L | R | B);
          if (k.lod === 2) { g.use(lap); for (const y of [FH, 2 * FH]) g.front(EA, EB, y, y + 1.1, OUT); return; }
          g.use(EDGE).box(EA - 0.18, EB + 0.18, TOP + 0.06, TOP + 0.14, 0.09, OUT + 0.23, 0);
          joists(g, JOIST, EA - 0.1, EB + 0.1, HEAD, 0, OUT + 0.15);
          for (const y of [FH + 0.2, 2 * FH + 0.2]) {
            floor(g, EA + 0.1, EB - 0.1, y, 0, OUT - 0.1);
            parapet(g, lap, EA, EB, y, OUT);
            g.use(lap).box(EA, EA + 0.1, y - 0.3, y + 1.0, 0, OUT - 0.1, 0, L | R | B); g.box(EB - 0.1, EB, y - 0.3, y + 1.0, 0, OUT - 0.1, 0, L | R | B);
            g.use(TRIM).box(EA - 0.03, EA + 0.13, y + 1.0, y + 1.06, 0, OUT - 0.13, 0, L | R | B | T); g.box(EB - 0.13, EB + 0.03, y + 1.0, y + 1.06, 0, OUT - 0.13, 0, L | R | B | T);
            if (g.hi) { dome(g, EA + 1.9, y - 0.24, OUT / 2, 0.12); dome(g, EB - 1.9, y - 0.24, OUT / 2, 0.12); }
          }
          g.use(MAT.concrete).box(EA, EB, -0.5, 0.2, 0, OUT, 0);
        }, (g) => g.solid(EA, EB, -0.5, HEAD, 0, OUT));
        if (w.side === 'W') for (const y of [0.2, FH + 0.2, 2 * FH + 0.2]) furnish(k, w, c + 0.2, EB - 0.1, y, 0, OUT - 0.1, 20 + y);
      }
    }
    if (k.lod === 2) return;
    const west = k.wall('W');
    if (!west) return;
    lettering(west, ['STOUGHTON - GOODWIN', 'APARTMENTS'], (EB + west.length) / 2, 3.4, { h: 0.4, w: 4.2, stretch: 0.85, track: 0.06, lead: 1.6, face: 'condensed', color: '#2a1e16', style: 'raised', depth: 0.03, on: brick() });
    pen(west, (g) => {
      const x = west.length - 1.4;
      g.use(MAT.steel).cyl(x, -1.3, TOP, TOP + 1.3, 0.04, 6);
      g.use(WHITE).disc(x, TOP + 1.35, -1.27, -1.2, 0.3, 10);
      g.bar([x, TOP + 1.15, -1.2], [x, TOP + 1.25, -0.9], 0.03);
    });
  },
});
