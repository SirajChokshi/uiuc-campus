
import * as Lights from '../realism/mf-craft-lights2.ts';
import { board } from '../realism/mf-craft-signs.ts';
import { drawPlaced, type WindowOpts } from '../realism/mf-craft-windows.ts';
import * as P from '../realism/mf-parts.ts';
import { site } from '../realism/mf-site-kit.ts';
import { SURF, type P3, type Surf } from './_api.ts';
import { cooler, deck, glaze, joists, timberRail } from './_1004-west-springfield-avenue-fine.ts';
import { B, L, Layout, R, T, corners, door, groundOn, lamp, lift, mat, paint, pen, shut, type Brush } from './_1004-west-springfield-avenue-kit.ts';

const FH = 2.75, TOP = 8.3, D = 1.9, HW = 2.6, F0 = 0.1, ENTRY = -0.3, RISE = 1.5, EAVE = 0.35, PITCH = RISE / 5.4;
const TRIM = paint(0x6a5444), FASCIA = paint(0x8a7a6c), WOOD = paint(0xc8a070, SURF.wood), PLY = paint(0xcfae80, SURF.wood);
const BASE = paint(0x948e84, SURF.concrete), STAIN = paint(0x6e5a4a, SURF.wood);
const WIN: WindowOpts = { kind: 'hung', frame: 0x9a8470, frameW: 0.045, mullion: 0.05, depth: 0.1, sill: 'slim', casing: 0.07, trim: 0x6a5444, reveal: 0x6a5444, blinds: 0.6 };
const SLIDE: WindowOpts = { kind: 'slide', lights: 2, frame: 0x5e5248, frameW: 0.04, mullion: 0.05, depth: 0.08, sill: false, reveal: 0x5e5248, blinds: 0.6, blindKind: 'vertical' };
const ENTRYDOOR = { kind: 'steel' as const, color: 0x7a6452, frame: 0x6a5444, casing: 'plain' as const, casingW: 0.07, casingColor: 0x6a5444, handle: 'lever' as const, kick: false };
const SIDE = [4.7, 13.0];
const BAYS = [3.2, 11.6], BW = 2.8, OUT = 2.6;
const doorAt = (a: number) => a - 0.7, winAt = (a: number) => a - 1.85;
const lvl = (f: number) => F0 + f * FH;
const brick = () => mat('brick_blend', 0xb06e50);
const under = (len: number, x: number) => TOP + (Math.min(x, len - x) * RISE) / (len / 2);

function eaves(g: Brush, cover: Surf, len: number, deep: number) {
  const t = 0.18, f = EAVE, r = -deep - EAVE, k = RISE / (len / 2);
  const xs = [-EAVE, len / 2, len + EAVE], y = (x: number, dy = 0) => under(len, x) + dy;
  for (let i = 1; i < 3; i++) {
    const p = xs[i - 1], q = xs[i], tilt = i === 1 ? -k : k;
    for (const [o, w, n] of [[f, 0, 1], [r, -deep, -1]] as const) {
      g.use(cover).q([p, y(p), w], [q, y(q), w], [q, y(q), o], [p, y(p), o], [tilt, 1, 0]);
      g.use(FASCIA).q([p, y(p, -t), o], [q, y(q, -t), o], [q, y(q), o], [p, y(p), o], [0, 0, n]);
      g.use(TRIM).q([p, y(p, -t), w], [q, y(q, -t), w], [q, y(q, -t), o], [p, y(p, -t), o], [-tilt, -1, 0], 0.8);
    }
  }
  for (const dir of [-1, 1]) {
    const x = dir < 0 ? -EAVE : len + EAVE, w = dir < 0 ? 0 : len;
    g.use(cover).q([x, y(x), 0], [x, y(x), -deep], [w, TOP, -deep], [w, TOP, 0], [dir * k, 1, 0]);
    g.use(FASCIA).q([x, y(x, -t), r], [x, y(x, -t), f], [x, y(x), f], [x, y(x), r], [dir, 0, 0]);
    g.use(TRIM).q([x, y(x, -t), 0], [x, y(x, -t), -deep], [w, TOP - t, -deep], [w, TOP - t, 0], [-dir * k, -1, 0], 0.8);
  }
}

function brickBay(g: Brush, cover: Surf, a: number) {
  const b = a + BW, t = 0.18, ov = 0.25, y = (o: number) => TOP - o * PITCH;
  g.use(brick()).cheek([[0, -1], [OUT, -1], [OUT, y(OUT) - t + 0.02], [0, TOP - t + 0.02]], a, b);
  const p = a - ov, q = b + ov, f = OUT + ov;
  g.use(cover).q([p, y(0) + 0.01, 0], [q, y(0) + 0.01, 0], [q, y(f) + 0.01, f], [p, y(f) + 0.01, f], [0, 1, PITCH]);
  g.use(FASCIA).front(p, q, y(f) - t, y(f) + 0.01, f);
  for (const [x, n] of [[p, -1], [q, 1]] as const) g.q([x, y(0) - t, 0], [x, y(f) - t, f], [x, y(f) + 0.01, f], [x, y(0) + 0.01, 0], [n, 0, 0]);
  g.use(TRIM).q([p, y(0) - t, 0], [q, y(0) - t, 0], [q, y(f) - t, f], [p, y(f) - t, f], [0, -1, -PITCH], 0.8);
  if (g.lod < 2) g.use(BASE).block(a - 0.03, b + 0.03, -1, -0.05, 0, OUT + 0.03, 0, 0.8, L | R | T, 0.7);
}

function balconies(g: Brush, a: number) {
  const x = a - 1.3, d = 0.9;
  for (const f of [1, 2]) {
    const y = lvl(f);
    if (g.lod > 1) { g.use(STAIN).block(x, a, y - 0.2, y + 1.0, 0, d, 0, 1, L | T | B, 0.85); continue; }
    g.use(STAIN, 0.85).block(x, a, y - 0.2, y, 0, d, 0, 1, L | T | B, 0.85);
    g.use(STAIN).cube(x, a, y, y + 1.0, d - 0.06, d, 0, L | T);
    g.cube(x, x + 0.06, y, y + 1.0, 0, d - 0.06, 0, L | R | T);
    if (g.hi) g.use(TRIM).cube(x - 0.02, a, y + 1.0, y + 1.05, d - 0.08, d + 0.02, 0, L | T | B);
  }
}

function condenser(g: Brush, s: number, y: number) {
  if (g.lod > 1) return;
  const body = paint(0xbab8b0), o = 0.8, h = 0.38, top = y + 0.85;
  g.use(BASE).cube(s - 0.48, s + 0.48, y - 0.3, y + 0.08, o - 0.48, o + 0.48, 0, L | R | T);
  g.use(body).cube(s - h, s + h, y + 0.08, top, o - h, o + h, 0.01);
  g.use(paint(0x77766f, SURF.louver));
  g.front(s - h + 0.06, s + h - 0.06, y + 0.16, top - 0.08, o + h + 0.006);
  for (const d of [-1, 1]) { const x = s + d * (h + 0.006); g.q([x, y + 0.16, o - h + 0.06], [x, y + 0.16, o + h - 0.06], [x, top - 0.08, o + h - 0.06], [x, top - 0.08, o - h + 0.06], [d, 0, 0]); }
  g.use(paint(0x2c2c2c)).cyl(s, o, top, top + 0.015, 0.3, g.hi ? 14 : 6);
  if (!g.hi) return;
  g.use(body, 0.85);
  for (const d of [-0.2, -0.1, 0, 0.1, 0.2]) { const e = Math.sqrt(0.09 - d * d); g.bar([s - e, top + 0.025, o + d], [s + e, top + 0.025, o + d], 0.015); }
  g.cyl(s, o, top + 0.015, top + 0.04, 0.07, 8);
  const line: P3[] = [[s + 0.2, y + 0.25, o - h], [s + 0.2, y + 0.25, 0.06], [s + 0.2, y + 1.1, 0.06], [s + 0.2, y + 1.1, 0]];
  g.use(paint(0x262626)).tube(line, 0.03, 6);
  g.use(paint(0x8e9294)).box(s - 0.3, s - 0.1, y + 1.2, y + 1.5, 0, 0.1, 0);
  g.tube([[s - 0.2, y + 1.2, 0.05], [s - 0.2, y + 0.5, 0.05], [s - 0.2, y + 0.45, o - h]], 0.015, 5);
}

function meterBank(g: Brush, s: number, n: number) {
  const grey = paint(0x909496), w = n * 0.42, a = s - w / 2;
  g.use(grey).box(a, a + w, 0.95, 1.17, 0, 0.14, 0);
  g.box(s - 0.035, s + 0.035, -0.2, 0.95, 0.02, 0.09, 0, L | R);
  g.box(a + w + 0.08, a + w + 0.15, 1.03, TOP - 0.2, 0.02, 0.09, 0, L | R); g.box(a + w, a + w + 0.15, 1.03, 1.1, 0.02, 0.09, 0, B | T);
  for (let i = 0; i < n; i++) {
    const x = a + 0.21 + i * 0.42;
    g.use(grey).box(x - 0.14, x + 0.14, 1.32, 1.82, 0, 0.13, 0.01);
    g.box(x - 0.03, x + 0.03, 1.17, 1.32, 0.03, 0.09, 0, L | R);
    if (!g.hi) continue;
    g.use(grey, 0.8).disc(x, 1.57, 0.13, 0.15, 0.11, 10);
    g.use(paint(0xc6cccc, SURF.glass)).disc(x, 1.57, 0.15, 0.25, 0.085, 10);
    g.use(paint(0x303030)).front(x - 0.04, x + 0.04, 1.56, 1.6, 0.255);
  }
}

export default site({
  id: 'osm:way/556874143',
  far: true,
  noPosters: true,
  style(st) { st.plinthH = 0; st.cornice = 0; st.bands = false; },
  arrange(city, m) {
    const lay = new Layout(city, m, 0x9a8470), B0 = brick();
    for (const o of m.doors ?? []) lift(m, o, ENTRY);
    const det = m.detail![0];
    det.roof = { ...det.roof, eaves: [], ridges: [], walls: det.roof.walls.map((w) => ({ ...w, surf: B0 })) };
    if (det.gables) det.gables = [];
    let n = 0;
    for (const f of lay.walls()) {
      f.dry();
      if (f.side === 'S' || f.side === 'N') f.coat(0, f.L, B0);
      else if (f.side === 'E') {
        for (const a of BAYS) for (let r = 0; r < 3; r++) glaze(m, f.w, winAt(a), r ? lvl(r) + 0.6 : ENTRY + 0.6, 0.85, 1.65, { ...WIN, seed: ++n, plain: a > 5 });
      } else {
        for (const c of SIDE) for (let r = 0; r < 3; r++) {
          glaze(m, f.w, c - 1.3, lvl(r) + 0.03, 1.8, 2.05, { ...SLIDE, seed: ++n, plain: true });
          glaze(m, f.w, c + 0.3, lvl(r) + 0.85, 0.85, 1.25, { ...WIN, seed: ++n });
        }
      }
      f.done();
    }
  },
  draw: drawPlaced,
  build(k) {
    const front = k.wall('S'), e = k.wall('E'), west = k.wall('W'), cover = k.masses[0].roofFinish;
    if (front) pen(front, (g) => eaves(g, cover, front.length, e?.length ?? 17.6));
    if (e) for (const a of BAYS) {
      const dx = doorAt(a), closed = a === BAYS[0] ? [1, 2] : [0, 1, 2], y = (f: number) => (f ? lvl(f) : ENTRY);
      pen(e, (g) => {
        brickBay(g, cover, a);
        balconies(g, a);
        if (k.lod < 2) g.use(BASE).block(a - 1.5, a, -1, ENTRY - 0.01, 0, 1.1, 0, 1, L | T, 0.7);
        if (k.lod === 1) { g.use(paint(0x7a6452)); for (const f of closed) g.front(dx - 0.46, dx + 0.46, y(f), y(f) + 2.05, 0.03); }
        lamp(g, dx, ENTRY + 2.5);
      }, (g) => g.solid(a, a + BW, -1, TOP - 0.8, 0, OUT));
      if (k.lod === 0) for (const f of closed) shut(e, dx, y(f), ENTRYDOOR, 0.92, 2.05);
      if (a !== BAYS[0]) e.castLight(dx, ENTRY + 2.2, 1.2, { intensity: 1.2, range: 6 });
    }
    if (west) for (const c of SIDE) {
      const a = c - HW, b = c + HW, dx = c + 1.7, p0 = c - 0.1, p1 = c + 1.1, r = D - 0.08;
      const posts = [a + 0.08, p0, b - 0.08];
      pen(west, (g) => {
        for (const x of posts) {
          g.use(WOOD).block(x - 0.08, x + 0.08, -0.8, lvl(2) + 1.08, D - 0.16, D, 0, 1, L | R | (k.lod < 2 ? T : 0), 0.92);
          if (g.hi) g.use(BASE).cube(x - 0.18, x + 0.18, -0.8, lvl(0) + 0.1, D - 0.26, D + 0.1, 0, L | R | T);
        }
        g.use(BASE).block(a, b, -0.8, lvl(0), 0, D + 0.05, 0, 1, L | R | T, 0.7);
        for (let f = 0; f < 3; f++) {
          const y = lvl(f);
          if ((f + (c > 8 ? 1 : 0)) % 2 === 0 || f === 0) cooler(g, c + 0.3, y + 1.08, 0.62, 0.4, 0.3);
          if (k.lod === 1) g.use(paint(0xe6e4de)).front(dx - 0.45, dx + 0.45, y, y + 2.05, 0.03);
          if (!f) continue;
          deck(g, WOOD, a, b, y, 0, D);
          g.use(WOOD, 0.8).q([a, y - 0.2, 0], [b, y - 0.2, 0], [b, y - 0.2, D], [a, y - 0.2, D], [0, -1, 0], 0.8);
          joists(g, WOOD, a, b, y - 0.2, 0, D - 0.05, 0.6, 0.14);
          if (k.lod === 2) g.use(PLY).front(p0 + 0.08, p1, y, y + 1.0, r); else g.use(PLY).cube(p0 + 0.08, p1, y, y + 1.0, r - 0.02, r + 0.02, 0, R | T);
          if (k.lod < 2) { g.use(WOOD).cube(p1 - 0.05, p1 + 0.05, y, y + 1.05, r - 0.05, r + 0.05, 0, L | R | T); g.box(p0, p1 + 0.06, y + 1.0, y + 1.05, r - 0.07, r + 0.07, 0); }
          timberRail(g, WOOD, [a + 0.08, y, 0], [a + 0.08, y, r], 1.0); timberRail(g, WOOD, [a + 0.08, y, r], [p0, y, r], 1.0);
          timberRail(g, WOOD, [p1, y, r], [b - 0.08, y, r], 1.0); timberRail(g, WOOD, [b - 0.08, y, r], [b - 0.08, y, 0], 1.0);
        }
      }, (g) => { for (const x of posts) g.solid(x - 0.08, x + 0.08, 0, 3, D - 0.16, D); });
      if (k.lod > 0) continue;
      for (const f of [0, 1, 2]) {
        const y = lvl(f);
        shut(west, dx, y, { kind: 'steel', color: 0xe8e6e0, frame: 0xe8e6e0, casing: 'plain', casingW: 0.07, handle: 'lever' }, 0.9, 2.05);
        P.sconce(west, dx - 0.65, y + 1.95, { kind: 'box', over: true, size: 0.8 });
        if (f < 2) Lights.downlight(west, c, y + 2.1, 1.0, { intensity: 1.2, range: 3.5, spread: 120 });
      }
    }
    const q = k.doors[0];
    if (q) door(q.wall, q.door, ENTRYDOOR);
    if (k.lod === 2) return;
    for (const w of k.walls) {
      const gaps: [number, number][] = w.side === 'W' ? SIDE.map((c): [number, number] => [c - HW, c + HW]) : w.side === 'E' ? BAYS.map((a): [number, number] => [a - 1.5, a + BW]) : [];
      pen(w, (g) => {
        let p = -0.03;
        for (const [q, nx] of [...gaps, [w.length + 0.03, 0]]) {
          const n = Math.max(1, Math.round((q - p) / 3)), top = (x: number) => Math.max(-0.3, groundOn(k, w, x, 0.3) + 0.3);
          for (let i = 0; i < n; i++) {
            const u = p + ((q - p) * i) / n, v = p + ((q - p) * (i + 1)) / n, tu = top(u), tv = top(v);
            g.use(BASE).q([u, tu - 0.7, 0.03], [v, tv - 0.7, 0.03], [v, tv, 0.03], [u, tu, 0.03], [0, 0, 1], 0.45, 1);
            g.use(BASE, 0.9).q([u, tu, 0], [v, tv, 0], [v, tv, 0.03], [u, tu, 0.03], [0, 1, 0]);
          }
          for (const [x, dir] of [[p, -1], [q, 1]] as const) g.q([x, top(x) - 0.7, 0], [x, top(x) - 0.7, 0.03], [x, top(x), 0.03], [x, top(x), 0], [dir, 0, 0], 0.7);
          p = nx;
        }
        if (w.length > 15) corners(g, w, TRIM, -0.4, TOP - 0.15);
      });
      if (w.length > 15) for (const x of [0.45, w.length - 0.45]) P.downspout(w, x, { surf: TRIM, y1: TOP - 0.35, out: EAVE, kind: 'box' });
      if (w.side === 'N') pen(w, (g) => {
        meterBank(g, 6.6, 4);
        for (const x of [8.6, 9.8]) condenser(g, x, groundOn(k, w, x, 0.8));
      });
    }
    if (q) Lights.wash(q.wall, q.door.s, ENTRY + 2.5, 0.3, { intensity: 1.4, range: 3 });
    if (front) board(front, { text: [{ text: 'Bailey', face: 'bold' }], bg: '#f4f2ec', fg: '#2c3e5c', foot: { bg: '#3e6a8a', h: 0.25 } }, front.length - 0.8, ENTRY + 2.3, 0.9, 0.7, { frame: '#2c3e5c' });
  },
});
