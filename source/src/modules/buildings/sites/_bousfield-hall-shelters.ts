
import { SURF, edgeAB, type MassSite, type Surf, type XZ } from './_api.ts';
import { Brush } from '../realism/mf-parts-core.ts';

const SHELTERS: XZ[] = [[-869.4, 618.6], [-859.0, 620.4]];
const LEN = 9.6, DEEP = 4.2, BAYS = 3, POST = 0.7, LOW = 2.75, RISE = 0.3, THICK = 0.16;
const UX = -0.9958, UZ = 0.0916;
const paint = (c: number, s: number = SURF.plain): Surf => ({ c, s });
const STEELWORK = paint(0x8e959b), EDGE = paint(0xc3c8cc), DECK = paint(0xaeb3b7), RACK = paint(0x3a3d40), LENS = paint(0xe6dcc8, SURF.lamp);

const posts = Array.from({ length: BAYS + 1 }, (_, i) => 0.6 + ((LEN - 1.2) * i) / BAYS);
const under = (o: number) => LOW + (RISE * o) / DEEP;
const world = ([x, z]: XZ, s: number, o: number): XZ => [x + UX * s - UZ * o, z + UZ * s + UX * o];
const BRUSH = new Brush();

export function drawShelters(k: MassSite) {
  const q = k.lod >= 2 ? 0 : k.lod === 1 || !k.fine ? 1 : k.close ? 3 : 2, g = BRUSH;
  for (const A of SHELTERS) {
    const ground = (s: number, o: number) => k.groundY(...world(A, s, o));
    const g0 = ground(LEN / 2, 0), y = (o: number) => g0 + under(o);
    g.on(k.m, edgeAB(A, world(A, LEN, 0)));
    g.base = 0; g.off = 0; g.col = false;
    g.lod = q >= 2 ? 0 : 2 - q; g.hi = q >= 2; g.close = q === 3;
    k.m.style = 0; k.m.bay = 0;
    g.use(EDGE).cheek([[0, y(0)], [DEEP, y(DEEP)], [DEEP, y(DEEP) + THICK], [0, y(0) + THICK]], 0, LEN, 1, true);
    g.use(STEELWORK);
    for (const s of posts) {
      g.cube(s - 0.1, s + 0.1, g0 - 0.4, y(POST) + 0.02, POST - 0.1, POST + 0.1, 0.01);
      if (q < 1) continue;
      g.cheek([[0.15, y(0.15) - 0.1], [POST, y(POST) - 0.3], [DEEP - 0.1, y(DEEP - 0.1) - 0.08], [DEEP - 0.1, y(DEEP - 0.1)], [0.15, y(0.15)]], s - 0.06, s + 0.06, 0.9, true);
    }
    if (q < 1) continue;
    g.cube(posts[0], posts[BAYS], y(POST) - 0.26, y(POST) + 0.01, POST - 0.07, POST + 0.07, 0);
    if (q < 2) continue;
    for (const o of [1.9, 3.1]) g.cube(0.1, LEN - 0.1, y(o) - 0.1, y(o) + 0.01, o - 0.04, o + 0.04, 0, undefined, 0.85);
    for (let i = 0; i < BAYS; i++) {
      const a = posts[i] + 0.1, c = posts[i + 1] - 0.1, o0 = 0.12, o1 = DEEP - 0.12, m = (a + c) / 2;
      g.use(DECK).q([a, y(o0) - 0.01, o0], [c, y(o0) - 0.01, o0], [c, y(o1) - 0.01, o1], [a, y(o1) - 0.01, o1], [0, -1, 0], 0.8);
      g.use(LENS).cube(m - 0.3, m + 0.3, y(2.5) - 0.06, y(2.5), 2.42, 2.58, 0);
      g.use(RACK);
      for (const f of q === 3 ? [0.25, 0.5, 0.75] : [0.35, 0.65]) {
        const s = posts[i] + (posts[i + 1] - posts[i]) * f, o = POST + 0.9, h = ground(s, o), r = 0.35, t = h + 0.85;
        if (q === 3) g.tube([[s, h - 0.1, o - r], [s, t - 0.12, o - r], [s, t, o - r + 0.12], [s, t, o + r - 0.12], [s, t - 0.12, o + r], [s, h - 0.1, o + r]], 0.025, 6, false);
        else { g.bar([s, h - 0.1, o - r], [s, t, o - r], 0.05); g.bar([s, h - 0.1, o + r], [s, t, o + r], 0.05); g.bar([s, t, o - r], [s, t, o + r], 0.05); }
      }
    }
  }
}

export function collideShelters(k: MassSite) {
  for (const A of SHELTERS) for (const s of posts) {
    const [x, z] = world(A, s, POST);
    k.m.box(x, k.groundY(x, z) - 0.3, z, 0.24, 3, 0.24);
  }
}
