import { SURF, at, edgeAB, pt2, type Edge, type MassSite, type P3, type Site, type Surf, type XZ } from './_api.ts';

const A: XZ = [153.65, 1129.0], Z: XZ = [153.75, 1116.2], DEPTH = 2.25;
const HOME = false;

const surf = (s: number, c: number): Surf => ({ s, c });
const BRICK = surf(SURF.brick, 0x9a5a48), BLOCK = surf(SURF.block, 0xb3a48c), STEEL = surf(SURF.plain, 0x25272b);
const SEAT = surf(SURF.plain, 0x2c2f35), FLOOR = surf(SURF.concrete, 0x8d8a84), PAD = surf(SURF.plain, 0x26324a), ORANGE = surf(SURF.plain, 0xe8501f);

function frame(): Edge {
  const e = edgeAB(A, Z);
  return e.nx + -e.nz > 0 ? e : edgeAB(Z, A);
}

function walls(k: MassSite, e: Edge) {
  const top = k.mass.y0, foot = k.model.base - 1.5, L = e.len;
  k.m.paint(BRICK).ebox(e, 0, L, foot, top, 0, 0.25, 3);
  k.m.paint(BLOCK).ebox(e, 0, 0.25, foot, top, 0.25, DEPTH - 0.1, 3);
  k.m.ebox(e, L - 0.25, L, foot, top, 0.25, DEPTH - 0.1, 3);
}

export default {
  id: 'osm:way/856838419',
  style(st) { st.parapet = 0; st.cornice = 0; },
  draw(k) {
    if (k.index !== 0) return;
    const e = frame(), L = e.len, top = k.mass.y0, m = k.m;
    walls(k, e);
    const g = (s: number, o: number) => k.groundY(...pt2(e, s, o));
    const floor = Math.max(g(1, 1), g(L / 2, 1), g(L - 1, 1), g(L / 2, DEPTH)) + 0.06;
    const gap = HOME ? 0.25 : 1 / 3, posts = [0.3, L * gap, L * (1 - gap), L - 0.3];
    m.paint(STEEL);
    for (const s of posts) { const [x, z] = pt2(e, s, DEPTH - 0.15); m.box(x, floor - 0.6, z, 0.12, top - floor + 0.6, 0.12, e.tx, e.tz, 3); }
    const r0 = 1.8, r1 = L - 1.8, ro = DEPTH - 0.15;
    m.paint(PAD).ebox(e, r0, r1, floor + 0.85, floor + 0.95, ro - 0.07, ro + 0.07);
    if (k.lod === 2) return;
    const P = (s: number, o: number, y: number): P3 => at(e, s, y, o);
    m.paint(FLOOR).faceTo([P(0, 0, floor), P(L, 0, floor), P(L, DEPTH, floor), P(0, DEPTH, floor)], 0, 1, 0);
    m.wall(e, 0, L, floor - 0.8, floor, 0, 0, DEPTH);
    m.paint(SEAT).ebox(e, 0.6, L - 0.6, floor + 0.4, floor + 0.47, 0.35, 0.75);
    if (HOME) {
      const y1 = top - 0.12, y0 = Math.max(floor + 0.95, y1 - 0.7), h = y1 - y0 - 0.08;
      m.paint(PAD).wall(e, 0.25, L - 0.25, floor, top, 0, 0, 0.265);
      m.paint(ORANGE).wall(e, 0.25, L - 0.25, y0, y1, 0, 0, 0.28);
      k.signs.push({ text: 'FIGHTING ILLINI SOFTBALL', p: at(e, L / 2, (y0 + y1) / 2, 0.3), nx: e.nx, nz: e.nz, w: L * (1 - 2 * gap) - 0.5, h, fg: 0x13294b, bg: ORANGE.c, serif: false, lit: false, font: 'condensed' });
    }
    if (k.lod === 1) return;
    m.paint(STEEL);
    m.ebox(e, r0, r1, floor + 0.42, floor + 0.47, ro - 0.03, ro + 0.03);
    for (let s = r0; s <= r1 + 0.01; s += (r1 - r0) / Math.round((r1 - r0) / 2)) m.ebox(e, s - 0.04, s + 0.04, floor, floor + 0.85, ro - 0.04, ro + 0.04, 3);
    for (let s = 1; s < L - 0.8; s += (L - 2) / 6) m.ebox(e, s - 0.04, s + 0.04, floor, floor + 0.4, 0.45, 0.65, 3);
  },
  collide(k) {
    if (k.index !== 0) return;
    const e = frame();
    walls(k, e);
    const g = k.groundY(...pt2(e, e.len / 2, DEPTH));
    k.m.ebox(e, 1.8, e.len - 1.8, g - 0.5, g + 1.0, DEPTH - 0.22, DEPTH - 0.08);
  },
} satisfies Site;
