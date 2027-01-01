
import { Face, NO } from '../realism/brickwork-kit.ts';
import { SURF, edgeAB, pt2, shade, type MassSite, type Site, type Surf, type Wall } from './_api.ts';

const BACK: Surf = { s: SURF.plain, c: 0xc9c7c0 };
const WHITE: Surf = { s: SURF.plain, c: 0xeeede8 };
const SEAM: Surf = { s: SURF.plain, c: 0xa9a7a1 };
const TRIM: Surf = { s: SURF.plain, c: 0xd8d0c0 };
const GLASS: Surf = { s: SURF.glass, c: 0x2e3438 };

const FRAME: Surf = { s: SURF.plain, c: 0xf1f0ec };
const DARK: Surf = { s: SURF.plain, c: 0x55575a };
const STONE: Surf = { s: SURF.dressed, c: 0xbdbcb8 };
const SILL: Surf = { s: SURF.plain, c: 0xdedcd6 };
const FROST: Surf = { s: SURF.plain, c: 0x9da3a6 };
const FROST2: Surf = { s: SURF.plain, c: 0x8e9498 };
const SMOKE: Surf = { s: SURF.plain, c: 0x6b6e70 };

interface Open { s0: number; s1: number; y0: number; y1: number; back: number }
const openings = (w: Wall): Open[] => (w.fit?.panels ?? []).filter((p) => p.win && !p.blank).map((p) => {
  const c = p.a + p.bw / 2, y0 = p.base + p.win!.sill;
  return { s0: c - p.win!.w / 2, s1: c + p.win!.w / 2, y0, y1: y0 + p.win!.h, back: -(p.win!.recess ?? 0.1) + 0.012 };
}).sort((a, b) => a.s0 - b.s0);

function box(k: MassSite, f: Face, s: Surf, a: number, b: number, p: number, q: number, d: number, o = 0, skip = 0) {
  f.paint(s);
  if (k.lod) f.front(a, b, p, q, d);
  else f.slab(a, b, p, q, d, skip, o);
}
function ring(k: MassSite, f: Face, s: Surf, o: Open, t: number, d: number, back: number) {
  box(k, f, s, o.s0, o.s0 + t, o.y0 + t, o.y1 - t, d, back, NO.left | NO.top | NO.bottom);
  box(k, f, s, o.s1 - t, o.s1, o.y0 + t, o.y1 - t, d, back, NO.right | NO.top | NO.bottom);
  box(k, f, s, o.s0, o.s1, o.y0, o.y0 + t, d, back, NO.left | NO.right | NO.bottom);
  box(k, f, s, o.s0, o.s1, o.y1 - t, o.y1, d, back, NO.left | NO.right | NO.top);
}

function north(k: MassSite, w: Wall) {
  const e = w.e, L = e.len, f = new Face(k.m, e), wall = w.style.wall, top = k.top;
  f.lite = k.lod > 0; f.gr = k.gr;
  const os = openings(w), bay = (w.fit?.panels ?? []).find((p) => p.depth < 0);
  box(k, f, STONE, 0, L, top - 0.2, top + 0.04, 0.07, 0, NO.left | NO.right);
  if (k.lod === 2) return;
  f.paint({ s: SURF.concrete, c: 0xa8a7a3 }).front(0, L, top - 0.55, top - 0.2, 0.012, 0.98, 0.92);
  if (os.length < 2) return;
  const wins = os, belt = wins[0].y1 + 0.24;
  box(k, f, SILL, 0, L, belt, belt + 0.07, 0.05, 0, NO.left | NO.right);

  wins.forEach((o, i) => {
    f.paint(i ? FROST2 : FROST).front(o.s0, o.s1, o.y0, o.y1, o.back, 0.92, 1.04);
    ring(k, f, DARK, o, 0.08, o.back + 0.05, o.back);
    box(k, f, SILL, o.s0 - 0.02, o.s1 + 0.02, o.y0 - 0.1, o.y0, 0.07);
    if (k.lod) return;
    if (i === 0) f.paint({ s: SURF.plain, c: 0x7f8589 }).front(o.s0 + 0.08, o.s1 - 0.08, o.y1 - 0.42, o.y1 - 0.08, o.back + 0.006);
    else f.paint({ s: SURF.plain, c: 0xb3b6b6 }).front(o.s0 + 0.08, o.s1 - 0.08, o.y0 + 0.08, o.y0 + 0.32, o.back + 0.006);
  });

  if (bay) {
    const g = k.mass.y0 + 0.2, h = bay.y1, back = bay.depth + 0.01, fr = back + 0.06;
    const mid = bay.s0 + 1.12, side: Open = { s0: bay.s0, s1: mid - 0.06, y0: g + 0.1, y1: h, back };
    f.paint(SMOKE).front(side.s0, side.s1, side.y0, side.y1, back, 0.9, 1.05);
    ring(k, f, DARK, side, 0.07, fr, back);
    const c = (side.s0 + side.s1) / 2;
    box(k, f, FRAME, c - 0.03, c + 0.03, side.y0 + 0.07, side.y1 - 0.07, fr, back, NO.top | NO.bottom);
    box(k, f, FRAME, bay.s0, mid, bay.y0, side.y0, fr, back, NO.left | NO.bottom);
    box(k, f, FRAME, side.s1, mid + 0.06, g + 0.1, h, fr + 0.03, back, NO.top | NO.bottom);
    const a = mid + 0.06, b = bay.s1, t = 0.11, kick = g + 0.45;
    f.paint(SMOKE).front(a, b, g, h, back, 0.9, 1.05);
    box(k, f, FRAME, a, a + t, bay.y0, h, fr, back, NO.top | NO.bottom);
    box(k, f, FRAME, b - t, b, bay.y0, h, fr, back, NO.top | NO.bottom | NO.right);
    box(k, f, FRAME, a + t, b - t, h - t, h, fr, back, NO.left | NO.right | NO.top);
    box(k, f, FRAME, a + t, b - t, bay.y0, kick, fr, back, NO.left | NO.right | NO.bottom);
    box(k, f, FRAME, a + t, b - t, g + 1.0, g + 1.07, fr + 0.02, back, NO.left | NO.right);
    if (!k.lod) f.paint({ s: SURF.plain, c: 0xd2d1cc }).front(a + t + 0.08, b - t - 0.08, g + 0.1, kick - 0.08, fr + 0.005);
    const l = bay.s0 - 0.2, r = bay.s1 + 0.2, o = 0.05;
    box(k, f, FRAME, l, bay.s0, g - 0.3, h, o, 0, NO.top | NO.bottom);
    box(k, f, FRAME, bay.s1, r, g - 0.3, h, o, 0, NO.top | NO.bottom);
    box(k, f, FRAME, l, r, h, belt - 0.08, o);
    if (!k.lod) k.m.paint({ s: SURF.concrete, c: 0xa9a69f }).ebox(e, l, r, g - 0.5, g + 0.03, 0, 1.3);
    if (!k.lod) f.paint({ s: SURF.plain, c: 0xdedcd7 }).front(l + 0.14, r - 0.14, h + 0.1, belt - 0.18, o + 0.005);
  }
  if (k.lod) return;
  const v = (wins[0].s0 + 0.25), y = top - 1.25;
  box(k, f, { s: wall.s, c: shade(wall.c, 0.95) }, v - 0.2, v + 0.2, y, y + 0.55, 0.05);
  f.paint({ s: SURF.louver, c: 0xb9b8b4 }).front(v - 0.14, v + 0.14, y + 0.07, y + 0.48, 0.056);
  const pc = (wins[0].s1 + wins[1].s0) / 2, py = top - 0.95;
  const oval: [number, number][] = Array.from({ length: 14 }, (_, i) => { const t = (i / 14) * Math.PI * 2; return [pc + Math.cos(t) * 0.32, py + Math.sin(t) * 0.1]; });
  f.paint({ s: SURF.plain, c: shade(wall.c, 0.97) }).prism(oval, 0.03, 0.01);
}

export default {
  id: 'osm:way/615234471', keepCorrections: true,
  draw(k) {
    const m = k.m;
    const n = k.detail.walls.find((v) => v.side === 'N' && !v.ring);
    if (n) north(k, n);
    if (k.lod === 2) return;
    for (const d of k.doors) {
      if (d.leaf !== 'overhead') continue;
      const e = d.wall.e, a = d.s - d.w / 2, b = d.s + d.w / 2, y = d.ground + d.rise, h = d.h, o = 0.1;
      const f = edgeAB(pt2(e, 0, o), pt2(e, e.len, o));
      m.paint(TRIM);
      m.relief(e, a - 0.16, a, y - 0.2, y + h, 0.2); m.relief(e, b, b + 0.16, y - 0.2, y + h, 0.2);
      m.relief(e, a - 0.16, b + 0.16, y + h, y + h + 0.18, 0.2);
      const crest = d.wall.fit?.crests[0];
      if (crest) {
        const c = e.len / 2, t = crest.y + crest.rise - 0.55;
        m.paint({ s: SURF.concrete, c: shade(0xd9d4c8, 1) }).relief(e, c - 0.4, c + 0.4, t - 0.8, t, 0.04, k.lod === 1);
      }
      const cols = 5, rows = 5, cw = d.w / cols, rh = h / rows, gx = 0.08, gy = 0.09;
      if (k.lod === 1) {
        m.paint(WHITE).wall(f, a, b, y, y + h, 0, 0, 0);
        m.paint(GLASS);
        for (let c = 0; c < cols; c++) m.wall(f, a + c * cw + gx, a + (c + 1) * cw - gx, y + h - rh + gy, y + h - gy, 0, 0, 0.02);
        continue;
      }
      m.paint(BACK).wall(f, a, b, y, y + h, 0, 0, 0);
      for (let r = 0; r < rows; r++) {
        const y0 = y + r * rh, y1 = y0 + rh;
        m.paint(WHITE);
        m.relief(f, a, b, y0, y0 + gy, 0.025, true); m.relief(f, a, b, y1 - gy, y1, 0.025);
        for (let c = 0; c <= cols; c++) {
          const s = a + c * cw;
          m.relief(f, Math.max(a, s - gx), Math.min(b, s + gx), y0 + gy, y1 - gy, 0.025);
        }
        for (let c = 0; c < cols; c++) {
          const s0 = a + c * cw + gx, s1 = a + (c + 1) * cw - gx;
          if (r === rows - 1) m.paint(GLASS).wall(f, s0, s1, y0 + gy, y1 - gy, 0, 0, 0.008);
          else m.paint(WHITE).relief(f, s0 + 0.06, s1 - 0.06, y0 + gy + 0.05, y1 - gy - 0.05, 0.015);
        }
        if (r) m.paint(SEAM).wall(f, a, b, y0 - 0.006, y0 + 0.006, 0, 0, 0.03);
      }
    }
  },
} satisfies Site;
