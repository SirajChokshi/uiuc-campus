import { SURF, type P3, type Site, type Surf } from './_api.ts';

const POST: Surf = { s: SURF.wood, c: 0x5e4c3e };
const BACK: Surf = { s: SURF.wood, c: 0x3e332b };
const DEPTH = 1.5;

export default {
  id: 'overture:381_1917',
  draw(k) {
    const h = k.detail.hollows?.[0];
    if (!h) return;
    const m = k.m, y = k.model.base, foot = Math.min(k.mass.foot, y) - 0.4;
    for (const l of h.sides) m.paint(BACK).wall(l.e, l.s0, l.s1, foot, h.top, l.s0, 0, 0.03);
    m.paint({ s: 0, c: 0x2e2823 });
    for (const r of h.roof) m.faceTo(r.map(([x, z]): P3 => [x, h.top - 0.03, z]), 0, -1, 0);
    const b = h.sides.reduce((p, q) => (q.s1 - q.s0 > p.s1 - p.s0 ? q : p)), e = b.e, L = b.s1 - b.s0;
    const S = (t: number) => b.s0 + t * L;
    m.paint({ s: 0, c: 0xd6d6d0 }).wall(e, S(0.42), S(0.58), y + 0.5, y + 1.9, 0, 0, 0.06);
    m.paint({ s: 0, c: 0x3f5a78 }).wall(e, S(0.14), S(0.3), y + 0.6, y + 1.8, 0, 0, 0.06);
    m.paint(POST);
    for (let i = 0; i <= 4; i++) {
      const s = Math.min(b.s1 - 0.1, Math.max(b.s0 + 0.1, S(i / 4)));
      if (k.lod === 2) m.wall(e, s - 0.08, s + 0.08, y, h.top, 0, 0, DEPTH - 0.05);
      else m.ebox(e, s - 0.08, s + 0.08, foot, h.top, DEPTH - 0.2, DEPTH - 0.04, 3);
    }
    if (k.lod < 2) {
      m.ebox(e, b.s0, b.s1, y + 0.85, y + 1.0, DEPTH - 0.16, DEPTH - 0.08);
      m.ebox(e, b.s0, b.s1, h.top - 0.2, h.top, DEPTH - 0.2, DEPTH - 0.04);
    }
  },
} satisfies Site;
