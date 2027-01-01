import { SURF } from '../mesh.ts';
import { Pen, dim, plain } from './pc-campus-kit.ts';
import type { Look, MassSite } from './pc-campus-site.ts';

export const LUNDGREN = 'osm:way/138062540';
const STONE = plain(0xd9d2c0, SURF.dressed), JAMB = 0.38, DEEP = 0.24, RISE = 0.45;

function draw(k: MassSite) {
  if (k.lod > 1) return;
  for (const o of k.doors) {
    const e = o.wall.e;
    if (e.nz < 0.9) continue;
    const p = new Pen(k, e), y = o.ground + o.rise, head = y + o.h, a = o.s - o.w / 2, b = o.s + o.w / 2, base = head + 0.6, l = a - JAMB - 0.1, r = b + JAMB + 0.1;
    p.paint(STONE);
    p.b.ebox(e, a - JAMB, a - 0.02, y - 0.1, head + 0.08, 0, DEEP, 3);
    p.b.ebox(e, b + 0.02, b + JAMB, y - 0.1, head + 0.08, 0, DEEP, 3);
    p.b.paint(dim(STONE, 0.95)).ebox(e, a - JAMB, b + JAMB, head + 0.02, head + 0.46, 0, DEEP, 3);
    p.paint(STONE).b.ebox(e, l, r, head + 0.46, base, 0, DEEP + 0.08, 0);
    p.paint(dim(STONE, 0.9)).poly([[l + 0.1, base], [r - 0.1, base], [o.s, base + RISE]], DEEP);
    p.paint(STONE);
    for (const [x, sg] of [[l, -1], [r, 1]]) {
      p.face([p.P(x, base + 0.1, 0), p.P(x, base + 0.1, DEEP + 0.08), p.P(o.s, base + RISE + 0.14, DEEP + 0.08), p.P(o.s, base + RISE + 0.14, 0)], sg * 0.4, 1, 0);
      p.poly([[x, base], [x, base + 0.1], [o.s, base + RISE + 0.14], [o.s, base + RISE - 0.02]], DEEP + 0.08);
    }
  }
}

export const lundgren: Look = { draw };
