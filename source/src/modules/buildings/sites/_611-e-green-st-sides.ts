import type { KitWall, Surf } from '../realism/mf-site-kit.ts';
import * as P from '../realism/mf-parts.ts';
import { B, L, R, T } from '../realism/mf-parts-core.ts';
import * as Signs from '../realism/mf-craft-signs.ts';
import { SURF, mixc, shade, type MassSite } from './_api.ts';
import { CORNICE, OVER } from './_611-e-green-st-front.ts';
import { wash, weather, type Wash } from './_611-e-green-st-wear.ts';

const FLASHING = 8.3, FLOORLINE = 6.35;

export function frontWear(k: MassSite, w: KitWall) {
  const top = w.crown - 0.2;
  const W: Wash[] = [
    wash(1.25, 0.9, CORNICE, 2.4, 0.12),
    wash(12.05, 0.6, CORNICE, 2.0, 0.1),
    wash(4.8, 0.6, CORNICE, 1.8, 0.1),
    wash(9.1, 0.6, CORNICE, 1.5, 0.08),
    wash(2.2, 0.8, top, 1.2),
    wash(11.4, 0.7, top, 1.1),
  ];
  weather(k, w.raw.e, w.finish, W);
}

function scrap(g: P.Brush, s: number, y: number, l: number, h: number, seed: number) {
  const n = g.close ? 7 : 4, pts: P.P2[] = [[s, y]];
  for (let i = 1; i < n; i++) {
    const t = i / n, env = Math.sin(Math.PI * t) ** 0.6;
    pts.push([s + l * t + (P.hash(i, seed) - 0.5) * l * 0.06, y - h * env * (0.45 + 0.75 * P.hash(seed, i))]);
  }
  pts.push([s + l, y]);
  g.sheet(pts, 0.012);
}

export function west(k: MassSite, w: KitWall, face: Surf) {
  const top = w.crown, c = w.finish.c, end = w.length, foot = 4.8;
  weather(k, w.raw.e, w.finish, [], true, foot, FLASHING);

  P.part(w, [0, w.length, foot, top, 0, 0.12], OVER, (g) => {
    g.use(face); g.m.bay = g.w.kit.gr;
    g.block(0, 0.36, 4.6, top - 0.2, 0, 0.03, 0, 1, R);
    g.use(w.finish); g.m.bay = g.w.kit.gr;
    g.block(0.1, end - 0.1, FLASHING, FLASHING + 0.08, 0, 0.08, 0, 0.4, L | B | T | R);
    g.front(0.36, end, FLOORLINE, FLOORLINE + 0.06, 0.01, 0.5);
    if (!g.hi) return;
    const bits: [number, number, number][] = [[1.0, 0.5, 0.16], [2.3, 0.35, 0.1], [2.9, 0.6, 0.14], [4.6, 0.9, 0.16], [6.8, 0.4, 0.1], [9.2, 0.7, 0.13], [12.5, 0.5, 0.1], [16.8, 0.8, 0.12]];
    bits.forEach(([s, l, h], i) => {
      if (!g.close && l < 0.6) return;
      g.use({ s: SURF.plain, c: mixc(0xcfc2ae, c, 0.3 + 0.2 * P.hash(i, 4)) });
      scrap(g, s, FLASHING, l, h, i * 1.7 + 1);
    });
    g.use({ s: SURF.concrete, c: 0xb0a08e }).slab([[0.62, FLASHING - 0.45], [0.72, FLASHING - 0.45], [0.76, FLASHING - 0.2], [0.95, FLASHING - 0.06], [0.95, FLASHING], [0.62, FLASHING]], 0, 0.09);
    g.use({ s: SURF.metal, c: 0x4a4440 }).post(0.46, 0.04, foot, top - 0.3, 0.06, 0.01);
  });

  const gold = [0.95, 0.85, 1, 0.82, 0.92, 0.88, 0.8].map((t) => mixc(shade(c, 0.75), 0xf0c890, t));
  Signs.lettering(w, 'PARADOX', 2.1, top - 0.8, { face: 'serifBold', style: 'flat', h: 0.42, w: 2.8, color: gold, o: 0.02, track: 0.06 });
}

export function base(w: KitWall, y0: number, y1: number, f: Surf) {
  const L0 = w.length;
  P.part(w, [0, L0, y0, y1 + 0.1, 0, 0.06], OVER, (g) => {
    g.use(f).front(0, L0, y0, y1, 0.035, 0.7, 1);
    g.use(f, 0.92).quad([0, y1, 0.035, L0, y1, 0.035, L0, y1 + 0.05, 0, 0, y1 + 0.05, 0], 0, 1, 0.7);
  });
}
