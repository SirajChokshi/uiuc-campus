
import * as P from '../realism/mf-parts.ts';
import { leasing, plaque } from '../realism/mf-craft-signs.ts';
import { stalls } from '../realism/mf-craft-garage.ts';
import * as Lights from '../realism/mf-craft-lights2.ts';
import type { WindowOpts } from '../realism/mf-craft-windows.ts';
import type { KitWall } from '../realism/mf-site-kit.ts';
import { SURF, type Surf } from '../mesh.ts';
import { laid, winsOf, type Face } from './_309-east-clark-street--planned-parenthood-champaign-hea-layout.ts';
import { OVER, band, board, entry, ground, pen, slab, wallPack } from './_309-east-clark-street--planned-parenthood-champaign-hea-kit.ts';

const F = 2.8, TRIM = 0xe9e7e1, RETURN = 0.9, STRIP = 1.0, FOOT = 2.75, PROUD = 0.3;
const dark = P.paint(0x2c2e30, SURF.metal), white = P.paint(TRIM), stone = P.paint(0xb9b2a4, SURF.dressed), grey = P.paint(0x8e9294, SURF.metal);
const SIDING = '#dcdad3';
const BAY = 1.8, baysOf = (len: number) => [-9.2, -2.4, 2.4, 9.2].map((d) => len / 2 + d);
const flank: WindowOpts = { kind: 'fixed', lights: [1, { share: 2, kind: 'slide' }, 1], depth: 0.08, frame: TRIM, frameW: 0.06, mullion: 0.08, reveal: TRIM, trim: TRIM, casing: 0.06, sill: false, blinds: 0.6, blindKind: 'vertical', blindSurf: 0xe2ded2, ac: 0.15, lit: 0.45 };
const stair: WindowOpts = { kind: 'fixed', lights: 2, mullion: 0.08, depth: 0.08, frame: TRIM, frameW: 0.06, reveal: TRIM, trim: TRIM, casing: 0.06, sill: false, lit: 0.8 };
const end: WindowOpts = { kind: 'hung', lights: 2, depth: 0.12, frame: TRIM, frameW: 0.06, trim: stone, sill: 'stone', blinds: 0.5, lit: 0.45 };

function strip(w: KitWall, surf: Surf, s0: number, s1: number, y0: number, y1: number, d: number, o = 0) {
  pen(w, (g) => {
    const from = g.m.nv;
    g.use(surf); slab(g, s0, s1, y0, y1, o, o + d);
    const f = g.m.f, { nx, nz } = w.raw.e;
    for (let n = from * 10; n < g.m.nv * 10; n += 10) { const l = Math.hypot(f[n + 3], f[n + 4], f[n + 5]); f[n + 3] = nx * l; f[n + 4] = 0; f[n + 5] = nz * l; }
  });
}

function pipe(w: KitWall, pts: [number, number][], t = 0.04) {
  if (w.kit.lod > 0) return;
  pen(w, (g) => {
    g.use(P.MAT.steel);
    for (let i = 0; i + 1 < pts.length; i++) {
      const [a, b] = pts[i], [c, d] = pts[i + 1];
      slab(g, Math.min(a, c) - t / 2, Math.max(a, c) + t / 2, Math.min(b, d) - t / 2, Math.max(b, d) + t / 2, 0.015, 0.015 + t);
    }
  });
}

function flood(w: KitWall, s: number, y: number) {
  wallPack(w, s, y);
  Lights.wash(w, s, y - 0.15, 0.4, { shape: 'down', spread: 120, range: 6.5, intensity: 2, color: 0xfff0dc });
}

function meters(w: KitWall, s: number, g0: number) {
  pen(w, (g) => {
    if (g.lod > 1) return;
    const y = g0 + 1.5;
    g.use(grey, 0.85); slab(g, s - 1.0, s + 1.0, y - 0.15, y + 0.15, 0, 0.14);
    slab(g, s - 0.03, s + 0.03, y + 0.15, w.top + 0.6, 0.04, 0.1);
    if (g.lod > 0) return;
    slab(g, s - 0.07, s + 0.07, w.top + 0.55, w.top + 0.68, 0.02, 0.16);
    slab(g, s + 1.1, s + 1.5, y - 0.3, y + 0.3, 0, 0.18); slab(g, s + 1.0, s + 1.1, y - 0.03, y + 0.03, 0.03, 0.09);
    for (let i = 0; i < 6; i++) {
      const x = s - 0.8 + i * 0.32, v = y + (i % 2 ? 0.3 : -0.3);
      g.use(grey); slab(g, x - 0.13, x + 0.13, v - 0.17, v + 0.17, 0, 0.12);
      g.use(P.paint(0xb8c0c2, SURF.glass)); g.disc(x, v, 0.12, 0.2, 0.09, g.close ? 12 : 8);
    }
  });
}

function twin(id: string, num: string, wide: number, tall: number) {
  const bold = num === '307', out = bold ? PROUD : 0;
  return laid({
    id,
    look: { frame: TRIM, recess: 0.1, cols: 2 },
    lay(L) {
      const sid = L.mat('siding', SIDING);
      for (const side of ['N', 'S']) {
        const f = L.on(side);
        if (!f) continue;
        const c = f.doors[0]?.s ?? f.len / 2;
        if (bold) {
          const b = f.bay(c - STRIP, c + STRIP, FOOT, f.top, PROUD, sid);
          for (const y of [F, 2 * F]) b.win(STRIP, y + 0.75, 1.4, 1.5, { cols: 2, recess: 0.08, lit: 0.8, tag: 'stair' });
          for (const x of [2.8, f.len - 2.8]) for (let i = 0; i < 3; i++) {
            if (i === 0 && (side === 'S' || x < c)) continue;
            f.craft(x, i * F + 0.85, 1.5, 1.35, end, 'end');
          }
        } else if (side === 'N') {
          f.coat(c - STRIP, c + STRIP, FOOT, f.top, sid);
          for (const y of [F, 2 * F]) f.craft(c, y + 0.75, 1.4, 1.5, stair, 'stair');
        }
      }
      for (const side of ['E', 'W']) {
        const f: Face | undefined = L.on(side);
        if (!f) continue;
        if (!bold) {
          for (const x of baysOf(f.len)) {
            f.coat(x - BAY, x + BAY, 0, f.top, sid);
            for (let j = 0; j < 3; j++) f.craft(x, j * F + 0.75, wide, tall, flank, 'side');
          }
          continue;
        }
        f.coat(RETURN, f.len - RETURN, 0, f.top, sid);
        const a = RETURN + 0.3, p = (f.len - 2 * a) / 4;
        for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) {
          const x = a + (i + 0.5) * p, y = j * F + 0.75;
          if (bold && (i === 1 || i === 2)) f.craft(x, y, wide - 1.0, tall, { ...flank, lights: 2, kind: 'slide' }, 'side');
          else f.craft(x, y, wide, tall, flank, 'side');
        }
      }
    },
    build(k, L) {
      const m = k.masses[0];
      for (const w of k.walls) {
        w.box(white, -0.12, w.length + 0.12, w.top - 0.22, w.crown + 0.04, -0.25, 0.12, OVER);
        band(w, P.paint(0x8f8b83, SURF.concrete), -0.4, 0.3, 0.03);
        if ((w.side === 'E' || w.side === 'W') && !bold) {
          for (const x of baysOf(w.length)) for (let j = 0; j < 3; j++) strip(w, white, x - BAY, x + BAY, j * F + 0.6, j * F + 0.75, 0.05);
          P.downspout(w, w.length / 2 - 5.8, { surf: white, kind: 'box', y1: w.top - 0.22, over: true });
          if (k.lod === 0) P.vent(w, w.length / 2 + 5.8, 1.6 + F, { kind: 'hood', width: 0.25, h: 0.22, surf: white });
        } else if (w.side === 'E' || w.side === 'W') {
          for (let j = 0; j < 3; j++) strip(w, white, RETURN, w.length - RETURN, j * F + 0.6, j * F + 0.75, 0.05);
          P.downspout(w, RETURN + 0.15, { surf: white, kind: 'box', y1: w.top - 0.22, over: true });
          if (k.lod === 0) for (const x of [w.length * 0.38, w.length * 0.62]) P.vent(w, x, 1.6 + F, { kind: 'hood', width: 0.25, h: 0.22, surf: white });
        }
        if (bold && k.lod === 0) for (const r of winsOf(L, w)) {
          if (r.tag === 'stair') { strip(w, white, r.s0 - 0.06, r.s1 + 0.06, r.y1, r.y1 + 0.06, 0.03, r.o); strip(w, white, r.s0 - 0.06, r.s1 + 0.06, r.y0 - 0.06, r.y0, 0.03, r.o); strip(w, white, r.s0 - 0.06, r.s0, r.y0, r.y1, 0.03, r.o); strip(w, white, r.s1, r.s1 + 0.06, r.y0, r.y1, 0.03, r.o); }
          if (r.tag === 'end') strip(w, k.shade(m.finish, 0.8), r.s0 - 0.1, r.s1 + 0.1, r.y1, r.y1 + 0.2, 0.025);
        }
      }
      for (const { wall: w, door: d } of k.doors) {
        const c = d.s, g0 = ground(k, w, c);
        if (bold) {
          w.box(white, c - STRIP - 0.1, c + STRIP + 0.1, w.top - 0.22, w.crown + 0.06, -0.3, out + 0.1, OVER);
        }
        if (d.main) {
          entry(w, d, { kind: 'storefront', color: 0x2c2e30, frame: 0x2c2e30, inside: true, leaves: 1, sidelights: 0.32, base: 0.25, mid: 1.0, closer: true, handle: 'pull' });
          const y = d.y1 + 0.25;
          P.canopy(w, c - 1.4, c + 1.4, y, { surf: dark, under: P.paint(0xcfcfcb), depth: 1.2, thick: 0.14, rods: false, over: true });
          Lights.downlight(w, c, y - 0.1, 0.7, { range: 5, spread: 100, intensity: 2 });
          w.castLight(c, y - 0.5, 0.9, { intensity: 1.0, range: 6 });
          plaque(w, num, c + 1.55, d.floor + 1.95, { kind: 'number', w: 0.5, h: 0.24, face: 'sans' });
          P.intercom(w, c + 1.45, d.floor + 1.35, { buttons: 8 });
          P.sconce(w, c - 1.45, d.floor + 1.9, { kind: 'cylinder', over: true });
          Lights.wash(w, c - 1.45, d.floor + 1.9, 0.3, { shape: 'both', range: 2.5, intensity: 1.5 });
          leasing(w, bold ? 1.7 : 2.2, bold ? 2.2 : 2.5, 0.9, 1.1, { name: 'University Group', brand: 0x1f4e8c, headline: `${num} E. Clark`, lines: ['Studio apartments'], contact: 'ugroupcu.com', depth: 0.03, frame: 0x9a9ea1, o: 0.02, over: true });
          if (bold) flood(w, 4.7, 4.6);
          else {
            flood(w, 3.6, 5.0); pipe(w, [[3.6, 4.95], [3.6, y + 0.45], [c - 1.7, y + 0.45]], 0.03);
            if (k.lod === 0) board(w, grey, c - 1.8, c - 1.6, y + 0.35, y + 0.55, 0.08);
          }
          P.downspout(w, 0.25, { surf: white, kind: 'box', y1: w.top - 0.22, over: true });
        } else {
          entry(w, d, { kind: 'steel', color: 0x3a3d40, frame: 0x2c2e30, lights: [1, 1], handle: 'lever', closer: true });
          w.box(dark, c - 0.85, c + 0.85, d.y1 + 0.2, d.y1 + 0.3, 0, 0.8, OVER);
          if (k.lod === 0) pen(w, (g) => { g.use(dark); for (const x of [c - 0.75, c + 0.75]) g.bar([x, d.y1 - 0.3, 0], [x, d.y1 + 0.2, 0.65], 0.04); });
          P.intercom(w, c + 1.05, d.floor + 1.35, { buttons: 4 });
          flood(w, c - 1.3, d.floor + 2.5);
          w.castLight(c, d.y1, 1.0, { intensity: 0.8, range: 6 });
          for (const x of [c - 0.98, c + 0.98]) w.box(P.paint(0x9c988f, SURF.concrete), x - 0.08, x + 0.08, g0 - 0.2, g0 + 0.1, 1.2, 6.0, OVER);
          for (const [a, b] of [[0.1, c - 1.5], [c + 1.5, w.length - 0.1]]) stalls(w, a, b, { from: 0.8, length: 5.2, width: 2.65, line: P.paint(0x9a988e), stops: P.paint(0x8c8982, SURF.concrete), stains: true, over: true });
          meters(w, bold ? 2.6 : 2.4, g0);
          if (k.close) P.meter(w, w.length - 2.2, g0 + 0.7, { kind: 'gas', ground: g0 });
          else if (k.lod === 0) board(w, grey, w.length - 2.35, w.length - 2.05, g0 + 0.5, g0 + 0.82, 0.3);
          if (!bold) flood(w, w.length - 2.8, 3.6);
          P.downspout(w, w.length - 0.25, { surf: white, kind: 'box', y1: w.top - 0.22, over: true });
        }
      }
      const [cx, cz] = m.center;
      const s = L.kit(k, 'S');
      if (s) {
        const c = s.length / 2, y = s.top, skin = num === '309' ? P.paint(0x55575b) : P.paint(0x9a8a78);
        pen(s, (g) => {
          g.use(skin); g.cube(c - 1.1, c + 1.1, y - 0.1, y + 2.0, -3.8, -0.9, 0);
          g.use(P.dim(skin, 1.15)); g.cube(c - 1.2, c + 1.2, y + 2.0, y + 2.1, -3.9, -0.8, 0);
          if (g.lod > 1) return;
          g.use(P.MAT.steel); g.cube(c - 1.13, c + 1.13, y - 0.1, y + 0.25, -3.83, -0.87, 0);
          g.use(P.paint(0x8a8d90)); g.q([c + 1.12, y + 0.25, -2.8], [c + 1.12, y + 0.25, -1.9], [c + 1.12, y + 1.9, -1.9], [c + 1.12, y + 1.9, -2.8], [1, 0, 0]);
        }, (g) => g.solid(c - 1.1, c + 1.1, y - 0.1, y + 2.0, -3.8, -0.9));
      }
      if (k.lod === 0) for (const [x, z] of [[-3.5, -7], [3.5, -6], [-3.5, -1], [3.5, 0], [-3.5, 5], [3.5, 6]]) P.roofVent(k, cx + x, cz + z, { kind: 'stack' });
    },
  });
}

export default twin('osm:way/245487832', '309', 3.2, 1.5);
