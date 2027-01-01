
import { SURF, at, type Edge, type MassSite, type P3, type Site, type Surf } from './_api.ts';

const WOOD: Surf = { s: SURF.siding, c: 0x74604f };
const RAIL: Surf = { s: SURF.siding, c: 0x7e6856 };
const UNDER: Surf = { s: SURF.plain, c: 0x3e322b };
const FRAME: Surf = { s: SURF.plain, c: 0x3a302a };
const SLAB: Surf = { s: SURF.concrete, c: 0xa8a49c };
const FLUE: Surf = { s: SURF.metal, c: 0x9a9a98 };
const LAMP: Surf = { s: SURF.lamp, c: 0xffd9a0 };

const FACE = -1, BAYS = 5, FH = 3.0, WIDE = 3.2, OUT = 1.7;

const front = (k: MassSite) => k.detail.walls.find((w) => !w.ring && w.e.nz * FACE > 0.9);
const centre = (e: Edge, i: number) => (e.len * (i + 0.5)) / BAYS;

function fin(k: MassSite, e: Edge, s: number) {
  const y0 = k.mass.y0 - 0.5, hi = k.mass.y0 + 3 * FH + 0.2, lo = k.mass.y0 + 2 * FH + 1.1, t = 0.1;
  const side = (q: number): P3[] => [at(e, q, y0, 0), at(e, q, y0, OUT), at(e, q, lo, OUT), at(e, q, hi, 0)];
  k.m.paint(WOOD);
  k.m.faceTo(side(s - t), -e.tx, 0, -e.tz);
  k.m.faceTo(side(s + t), e.tx, 0, e.tz);
  k.m.wall(e, s - t, s + t, y0, lo, s, y0, OUT);
  k.m.faceTo([at(e, s - t, lo, OUT), at(e, s + t, lo, OUT), at(e, s + t, hi, 0), at(e, s - t, hi, 0)], e.nx, 1, e.nz);
}

function draw(k: MassSite) {
  const w = front(k);
  if (!w) return;
  const { m, lod } = k, e = w.e, y0 = k.mass.y0, win = { ...w.style.win, frame: 0x3a302a };
  for (let i = 0; i < BAYS; i++) {
    const c = centre(e, i), s0 = c - WIDE / 2, s1 = c + WIDE / 2, g = c + 0.3;
    fin(k, e, s1 + 0.1);
    for (let r = 0; r < 3; r++) {
      const y = y0 + r * FH;
      if (lod < 2 && (r || !k.doors.some((d) => d.wall === w && Math.abs(d.s - c) < 2.5))) {
        k.pane(e, g - 0.85, g + 0.85, y + 0.1, y + 2.2, 0.03, win);
        if (lod === 0) { m.paint(FRAME); m.relief(e, g - 0.04, g + 0.04, y + 0.1, y + 2.2, 0.06); m.relief(e, g - 0.92, g + 0.92, y + 2.2, y + 2.28, 0.06); }
      }
      if (lod === 0) { m.paint(LAMP); m.ebox(e, g - 1.25, g - 1.1, y + 1.8, y + 2.05, 0, 0.12); }
      if (!r) continue;
      if (lod < 2) { m.paint(UNDER); m.ebox(e, s0, s1, y - 0.2, y, 0, OUT - 0.1); }
      m.paint(RAIL); m.ebox(e, s0, s1, y - 0.3, y + 1.05, OUT - 0.1, OUT);
      if (lod < 2) m.ebox(e, s0, s0 + 0.1, y - 0.3, y + 1.05, 0, OUT - 0.1);
    }
    if (lod < 2) { m.paint(SLAB); m.ebox(e, s0, s1, y0 - 0.5, y0 + 0.06, 0, OUT + 0.5, 1); }
    if (lod === 0) {
      m.paint(FLUE);
      for (const d of [-0.35, 0.35]) { const [x, , z] = at(e, c + d, 0, -5.4); m.cyl(x, k.mass.y1, z, 0.13, 0.13, 1.2, 6); }
    }
  }
}

function collide(k: MassSite) {
  const w = front(k);
  if (!w) return;
  const e = w.e, y0 = k.mass.y0;
  for (let i = 0; i < BAYS; i++) {
    const s1 = centre(e, i) + WIDE / 2;
    k.m.ebox(e, s1, s1 + 0.2, y0 - 0.5, y0 + 2 * FH, 0, OUT);
  }
}

export default { id: 'osm:way/1549475899', draw, collide } satisfies Site;
