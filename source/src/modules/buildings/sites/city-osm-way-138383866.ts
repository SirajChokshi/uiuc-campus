import { SURF, at, type Edge, type MassSite, type Site } from './_api.ts';

const FRAME = { s: SURF.dressed, c: 0xddd5c4 };
const BACK = { s: SURF.dressed, c: 0xb9b1a2 };
const STEEL = { s: SURF.metal, c: 0x2c2a2a };
const PIER = { s: SURF.stucco, c: 0xd6cebd };
const LAMP = { s: SURF.lamp, c: 0xffe2b0 };

const west = (k: MassSite): Edge | undefined => k.detail.walls.find((w) => w.e.nx < -0.9 && !w.ring)?.e;

function portal(k: MassSite) {
  const o = k.doors[0];
  if (!o) return;
  const { m } = k, e = o.wall.e, c = o.s, y = o.ground + o.rise, base = k.model.base;
  const hw = 1.0, ow = 1.5, head = base + 5.0, top = base + 5.6, d = 0.22;
  m.paint(FRAME);
  m.relief(e, c - ow, c - hw, base - 0.3, head, d);
  m.relief(e, c + hw, c + ow, base - 0.3, head, d);
  m.relief(e, c - ow, c + ow, head, top, d);
  if (k.lod === 2) return;
  const cy = Math.max(y + o.h + 0.25, base + 3.35);
  m.paint(BACK).wall(e, c - hw, c + hw, cy, head, 0, cy, 0.03);
  m.paint(STEEL).ebox(e, c - 1.25, c + 1.25, cy, cy + 0.16, 0, 1.25);
  for (const s of [-1, 1]) {
    const q = c + s * 2.25;
    m.paint(FRAME).relief(e, q - 0.4, q + 0.4, base + 1.35, base + 3.2, 0.05);
    m.paint({ s: SURF.plain, c: 0xa9b0b4 }).wall(e, q - 0.28, q + 0.28, base + 1.47, base + 3.08, 0, 0, 0.06);
    if (k.lod) continue;
    m.paint(STEEL).beam(at(e, c + s * 0.85, cy + 0.14, 1.15), at(e, c + s * 0.85, head - 0.15, 0.03), 0.035);
    m.paint(LAMP).ebox(e, c + s * 1.25 - 0.06, c + s * 1.25 + 0.06, cy - 0.1, cy + 0.2, d, d + 0.1);
  }
}

function piers(k: MassSite) {
  const e = west(k);
  if (!e || k.lod === 2) return;
  const base = k.model.base;
  k.m.paint(PIER);
  for (const z of [-478.2, -473.0]) for (const o of [-1.42, 0, 1.42]) {
    const s = (z + o - e.a[1]) * e.tz;
    k.m.relief(e, s - 0.11, s + 0.11, base - 0.2, base + 5.95, 0.1, k.lod > 0);
  }
}

export default {
  id: 'osm:way/138383866',
  keepCorrections: true,
  draw(k) {
    if (k.mass.part === 1) portal(k);
    else if (k.mass.part === 0) piers(k);
  },
} satisfies Site;
