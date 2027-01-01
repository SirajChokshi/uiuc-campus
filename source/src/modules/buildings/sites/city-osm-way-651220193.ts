import { SURF, TRIM, at, type Edge, type MassSite, type P3, type Site, type Surf } from './_api.ts';
import * as D from './_city-0-kit.ts';

const BLUE: Surf = { s: SURF.plain, c: 0x3f5aa6 };
const WOOD: Surf = { s: SURF.wood, c: 0xb08a5e };
const GLASS: Surf = { s: SURF.glass, c: 0x3a4652 };

function half(e: Edge, s: number, y: number, r: number, o: number, n: number): P3[] {
  return Array.from({ length: n + 1 }, (_, i) => at(e, s + r * Math.cos((i / n) * Math.PI), y + r * Math.sin((i / n) * Math.PI), o));
}

function fan(k: MassSite) {
  const w = D.wallsFacing(k, 'E')[0];
  if (!w || k.col) return;
  const e = w.e, n = k.lod === 0 ? 12 : 4, y = k.model.base + 4.5;
  const s = e.tz > 0 ? 2.3 : e.len - 2.3;
  const c = e.tz > 0 ? 1.8 : e.len - 1.8, t = k.model.base + 7.5;
  if (k.lod === 2) { k.m.paint(BLUE).faceTo(half(e, s, y, 1.05, 0.05, 3), e.nx, 0, e.nz); k.m.wall(e, c - 1.1, c + 1.1, t - 0.15, t + 1.0, 0, 0, 0.06); return; }
  k.m.paint(BLUE).faceTo(half(e, s, y, 1.05, 0.05, n), e.nx, 0, e.nz);
  if (k.lod === 0) k.m.ebox(e, s - 1.1, s + 1.1, y - 0.12, y + 0.02, 0, 0.09);
  if (k.lod === 0) k.m.ebox(e, c - 1.1, c + 1.1, t - 0.15, t + 1.0, 0, 0.06); else k.m.wall(e, c - 1.1, c + 1.1, t - 0.15, t + 1.0, 0, 0, 0.06);
  k.m.paint(GLASS).faceTo([at(e, c - 0.95, t, 0.08), at(e, c + 0.95, t, 0.08), at(e, c + 0.95, t + 0.85, 0.08), at(e, c - 0.95, t + 0.85, 0.08)], e.nx, 0, e.nz);
  k.m.paint(GLASS).faceTo(half(e, s, y + 0.1, 0.78, 0.07, n), e.nx, 0, e.nz);
}

function build(k: MassSite) {
  const p = k.mass.part;
  if (p === 0) fan(k);
  for (const d of k.doors) {
    if (d.main) {
      const deck = D.porch(k, d, { width: 2.4, depth: 1.5, roof: 'none', rail: 'picket', stair: 1.2, color: WOOD, deck: WOOD, base: WOOD, steps: WOOD });
      if (!deck) D.stoop(k, d, { width: 2.2, landing: 1.4, rails: 'both', rail: 'picket', railColor: WOOD, color: WOOD });
    } else {
      D.stoop(k, d, { width: 2.4, landing: 1.4, rails: 'both', rail: 'picket', railColor: WOOD, color: WOOD });
      D.hood(k, d, { kind: 'shed', width: 2.6, depth: 1.4, roof: { s: SURF.shingle, c: 0x8d8a84 } });
    }
    if (!k.lod || k.col) D.entrance(k, d, { kind: 'casing', color: { s: SURF.plain, c: 0xe6e4de } });
  }
  if (p === 4 && !k.col && k.lod === 0) for (const { end } of k.detail.gables ?? []) {
    if (end.e.nx < 0.9) continue;
    k.m.paint({ s: SURF.louver, c: 0x8a8478 }).ebox(end.e, end.apex - 0.25, end.apex + 0.25, end.top - 1.1, end.top - 0.6, 0, 0.06);
  }
  if (k.col || k.lod === 2) return;
  const east = k.detail.walls.filter((w) => w.e.nx > 0.5);
  if (k.lod === 1) {
    k.m.paint(BLUE);
    const ring = (o: D.Opening, c: number) => {
      const e = o.wall.e, f = (a: number, b: number, y0: number, y1: number) => k.m.wall(e, a, b, y0, y1, 0, 0, o.o + 0.05);
      f(o.s0 - c, o.s0, o.y0, o.y1 + c); f(o.s1, o.s1 + c, o.y0, o.y1 + c); f(o.s0, o.s1, o.y1, o.y1 + c);
    };
    for (const o of D.windows(k, east)) ring(o, 0.16);
    return;
  }
  D.surround(k, D.windows(k, east), { casing: { width: 0.16, d: 0.06, closed: true }, head: false, sill: 'wood', color: BLUE });
  D.casing(k, D.windows(k, D.wallsFacing(k, 'S')), { width: 0.14, d: 0.05, color: BLUE });
}

export default {
  id: 'osm:way/651220193',
  arrange(city, model, reg) { D.prepare(city, model, reg, { doors: 'all', trim: true });
    for (const det of model.detail ?? []) for (const w of det.walls) {
      if (w.side !== 'S' || !w.style.win.mode) continue;
      w.style.win = { ...w.style.win, trim: BLUE.c, trimBits: w.style.win.trimBits | TRIM.surround };
      reg(det, w.style);
    }
  },
  draw: build,
  collide: build,
} satisfies Site;
