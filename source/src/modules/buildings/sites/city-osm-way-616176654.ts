
import { SURF, at, edgeAB, pt2, type Edge, type MassSite, type P3, type Site, type Surf } from './_api.ts';

const WOOD: Surf = { s: SURF.siding, c: 0x7d6d5c };
const INNER: Surf = { s: SURF.siding, c: 0x5e5145 };
const POST: Surf = { s: SURF.plain, c: 0x5a4c40 };
const ROOF: Surf = { s: SURF.shingle, c: 0x7a6e66 };
const HOLE: Surf = { s: SURF.plain, c: 0x1e1915 };
const DOOR: Surf = { s: SURF.plain, c: 0x3e3028 };

const DEEP = 3.0, LEN = 24, LOW = 5.3, HIGH = 6.5, DECK = 3.0, BACK = 1.2;

const north = (k: MassSite) => k.detail.walls.find((w) => !w.ring && w.e.nz < -0.9)?.e;

function draw(k: MassSite) {
  const e = north(k);
  if (!e) return;
  const { m, lod } = k, y0 = k.mass.y0, s1 = e.len - BACK, s0 = s1 - LEN, roofAt = (o: number) => y0 + HIGH + ((LOW - HIGH) * o) / DEEP;
  const face = (p: P3[], x: number, y: number, z: number) => m.faceTo(p, x, y, z);

  const a = s0 - 0.3, b = s1 + 0.3, o = DEEP + 0.35;
  m.paint(ROOF); face([at(e, a, roofAt(o), o), at(e, b, roofAt(o), o), at(e, b, roofAt(0), 0), at(e, a, roofAt(0), 0)], e.nx * 0.3, 1, e.nz * 0.3);
  m.paint(INNER); face([at(e, a, roofAt(o) - 0.08, o), at(e, b, roofAt(o) - 0.08, o), at(e, b, roofAt(0) - 0.08, 0), at(e, a, roofAt(0) - 0.08, 0)], 0, -1, 0);
  m.paint(POST); m.ebox(e, a, b, roofAt(o) - 0.2, roofAt(o) + 0.02, o - 0.08, o);

  m.paint(INNER); m.ebox(e, s0, s1, y0 + DECK - 0.25, y0 + DECK, 0, DEEP);
  m.paint(WOOD); m.ebox(e, s0, s1, y0 + DECK - 0.25, y0 + DECK + 1.05, DEEP - 0.1, DEEP);
  m.paint(POST);
  const n = lod === 2 ? 3 : 7;
  for (let i = 0; i <= n; i++) { const s = s0 + ((LEN - 0.2) * i) / n; m.ebox(e, s, s + 0.2, y0 - 0.5, y0 + LOW, DEEP - 0.2, DEEP + 0.02, 3); }
  if (lod < 2) {
    m.paint(DOOR);
    for (let i = 0; i < 4; i++) for (const y of [0.1, DECK]) { const s = s0 + 2 + i * 5.5; m.wall(e, s, s + 0.95, y0 + y, y0 + y + 2.05, 0, 0, 0.03); }
  }

  const f = edgeAB(pt2(e, s1, DEEP), pt2(e, s1, 0)), gap = 1.3, w = DEEP - gap;
  const top = (s: number) => roofAt(DEEP - s);
  m.paint(WOOD);
  const slab = (p: number, q: number, lo: number, hi0: number, hi1: number) => {
    m.wall(f, p, q, lo, hi0, p, lo, 0.06, hi1);
    face([at(f, p, lo, -0.06), at(f, q, lo, -0.06), at(f, q, hi1, -0.06), at(f, p, hi0, -0.06)], -f.nx, 0, -f.nz);
  };
  slab(0, w, y0 - 0.5, top(0), top(w));
  slab(w, DEEP, y0 + 2.4, y0 + DECK + 0.8, y0 + DECK + 0.8);
  m.ebox(f, w - 0.02, w, y0 - 0.5, y0 + 2.4, -0.06, 0.06, 3);
  if (lod < 2) {
    m.paint(HOLE);
    m.wall(f, w, DEEP, y0 + DECK + 0.8, top(w), 0, 0, -2.5, top(DEEP));
    for (const [s, y] of [[0.5, 2.9], [1.15, 3.7], [1.15, 2.2], [0.5, 1.5], [1.15, 0.8]]) m.wall(f, s - 0.13, s + 0.13, y0 + y, y0 + y + 0.8, 0, 0, 0.08);
  }

  const west = k.detail.walls.find((q) => !q.ring && q.e.nx < -0.9)?.e;
  if (west && lod === 0) k.signs.push({ text: '302', p: at(west, 0.8, y0 + 2.9, 0.04), nx: west.nx, nz: west.nz, w: 0.7, h: 0.35, fg: 0xf2eee6, bg: 0x6e5f50, serif: false, lit: false });
}

function collide(k: MassSite) {
  const e: Edge | undefined = north(k);
  if (!e) return;
  const y0 = k.mass.y0, s1 = e.len - BACK, s0 = s1 - LEN;
  k.m.ebox(e, s1 - 0.06, s1 + 0.06, y0 - 0.5, y0 + LOW, 1.3, DEEP);
  k.m.ebox(e, s0, s1, y0 + DECK - 0.25, y0 + DECK + 1.05, 0, DEEP);
  for (let i = 0; i <= 7; i++) { const s = s0 + ((LEN - 0.2) * i) / 7; k.m.ebox(e, s, s + 0.2, y0 - 0.5, y0 + DECK, DEEP - 0.2, DEEP); }
}

export default { id: 'osm:way/616176654', draw, collide } satisfies Site;
