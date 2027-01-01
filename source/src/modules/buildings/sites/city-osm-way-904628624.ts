import { MODE, SURF, at, edgeAB, pt2, shade, type Door, type Edge, type MassSite, type P3, type Site, type Surf, type Wall, type Win } from './_api.ts';
import * as D from './_city-0-kit.ts';

function pen(k: MassSite, e: Edge, o = 0) {
  const m = k.m;
  const P = (s: number, y: number, d = 0): P3 => at(e, s, y, o + d);
  const quad = (a: number, b: number, y0: number, y1: number, d: number) => m.wall(e, a, b, y0, y1, a, y0, o + d);
  const side = (s: number, y0: number, y1: number, d0: number, d1: number, g: number) => m.faceTo([P(s, y0, d0), P(s, y0, d1), P(s, y1, d1), P(s, y1, d0)], e.tx * g, 0, e.tz * g);
  const flat = (a: number, b: number, y: number, d0: number, d1: number, g: number) => m.faceTo([P(a, y, d0), P(b, y, d0), P(b, y, d1), P(a, y, d1)], 0, g, 0);
  const box = (a: number, b: number, y0: number, y1: number, d0: number, d1: number, mask = 7) => {
    quad(a, b, y0, y1, d1);
    if (k.lod > 0) return;
    if (mask & 1) flat(a, b, y1, d0, d1, 1);
    if (mask & 2) flat(a, b, y0, d0, d1, -1);
    if (mask & 4) { side(a, y0, y1, d0, d1, -1); side(b, y0, y1, d0, d1, 1); }
  };
  const along = (x: number, z: number) => (x - e.a[0]) * e.tx + (z - e.a[1]) * e.tz;
  return { P, quad, side, flat, box, along };
}

function light(k: MassSite, e: Edge, a: number, b: number, y0: number, y1: number, o: number, frame: number, cols = 1, rows = 2) {
  const w = Math.round((b - a) * 20) / 20, h = Math.round((y1 - y0) * 20) / 20;
  const win: Win = { ...k.detail.style.win, mode: MODE.punched, floorH: h, w, h, sill: 0, recess: 0.05, cols, rows, trim: frame, trimBits: 0, frame, frameW: 0.06, band: 0, group: 1, shutter: 0, accent: 0, lift: h < 1.6 ? 0.9 : 0.25, barred: true, uneven: 0 };
  const id = k.kit.id(`s${k.model.id}|${w}|${h}|${frame}|${cols}|${rows}`, win);
  k.m.paint({ s: SURF.plain, c: frame }, id, b - a).wall(e, a, b, y0, y1, 0, 0, o);
}


const DARK: Surf = { s: SURF.plain, c: 0x3a3836 };
const BLACK: Surf = { s: SURF.plain, c: 0x1a1919 };
const CONC: Surf = { s: SURF.concrete, c: 0xa9a59d };

function front(k: MassSite, w: Wall) {
  const m = k.m, e = w.e, { P, quad, box } = pen(k, e), c = e.len / 2, y = k.model.base, st = w.style;
  const lw = 0.98, gap = 0.24, half = (3 * lw + 2 * gap) / 2, y0 = y + 4.25, y1 = y0 + 1.6, t0 = y1 + 0.18, t1 = t0 + 0.5;
  if (k.lod < 2) {
    m.paint(DARK); quad(c - half - 0.16, c + half + 0.16, y0 - 0.12, t1 + 0.14, 0.03);
    for (let i = -1; i <= 1; i++) {
      const a = c + i * (lw + gap) - lw / 2;
      light(k, e, a, a + lw, y0, y1, 0.045, DARK.c, 4, 6);
      light(k, e, a, a + lw, t0, t1, 0.045, DARK.c, 4, 2);
    }
    m.paint(DARK);
    box(c - half - 0.22, c + half + 0.22, t1 + 0.12, t1 + 0.22, 0, 0.14);
    box(c - half - 0.2, c + half + 0.2, y0 - 0.16, y0 - 0.06, 0, 0.12);
    if (k.lod === 0) for (const g of [-1, 1]) box(c + g * (lw + gap) / 2 - 0.08, c + g * (lw + gap) / 2 + 0.08, y0, t1, 0.03, 0.08, 4);
    const vy = t1 + 0.68, n = k.lod ? 8 : 16;
    const disc = (r: number, d: number) => m.faceTo(Array.from({ length: n }, (_, i) => P(c + Math.cos((i / n) * 6.2832) * r, vy + Math.sin((i / n) * 6.2832) * r, d)), e.nx, 0, e.nz);
    disc(0.42, 0.04);
    if (k.lod === 0) {
      box(c - 0.05, c + 0.05, vy - 0.52, vy + 0.6, 0, 0.035); box(c - 0.68, c + 0.68, vy - 0.05, vy + 0.05, 0, 0.035);
      m.paint(BLACK); disc(0.32, 0.05);
      if (k.close) { m.paint(DARK); for (let j = -3; j <= 3; j++) { const hw = Math.sqrt(0.32 * 0.32 - (j * 0.085) ** 2); quad(c - hw, c + hw, vy + j * 0.085 - 0.015, vy + j * 0.085 + 0.015, 0.06); } }
    }
    const top = k.mass.y1;
    for (const g of [-1, 1]) {
      const o0 = g < 0 ? 0 : e.len, a = Math.min(o0 + g * 0.5, o0 - g * 0.85), b = Math.max(o0 + g * 0.5, o0 - g * 0.85), lo = top - 0.3, hi = top - 0.08;
      m.paint(DARK); m.ebox(e, a, b, lo, hi, 0, 0.36);
      const inner = g < 0 ? b : a, outer = g < 0 ? a : b;
      m.paint(k.detail.style.roof);
      m.faceTo([P(a, hi, 0.4), P(b, hi, 0.4), P(b, hi + 0.16, 0), P(a, hi + 0.16, 0)], e.nx, 2, e.nz);
      m.paint(DARK);
      m.faceTo([P(inner, hi, 0.36), P(inner, hi + 0.16, 0), P(inner, hi, 0)], -e.tx * g, 0, -e.tz * g);
      m.faceTo([P(outer, hi, 0.36), P(outer, hi + 0.16, 0), P(outer, hi, 0)], e.tx * g, 0, e.tz * g);
    }
  } else {
    light(k, e, c - half, c + half, y0, t1, 0.05, DARK.c, 3, 1);
  }
  const bc = c - 2.45, bw = 1.5, fw = 0.72, dep = 0.62, foot = y - 0.5, sill = y + 1.0, head = y + 3.0, cap = head + 0.24;
  const pts = [pt2(e, bc - bw, 0), pt2(e, bc - fw, dep), pt2(e, bc + fw, dep), pt2(e, bc + bw, 0)];
  for (let i = 0; i < 3; i++) {
    const f = edgeAB(pts[i], pts[i + 1]), q = pen(k, f);
    if (k.col) { q.quad(0, f.len, foot, cap, 0.001); continue; }
    m.paint(st.wall); q.quad(0, f.len, foot, sill, 0.001);
    m.paint(DARK); q.quad(0, f.len, sill, cap, 0.001);
    light(k, f, 0.12, f.len - 0.12, sill + 0.1, head - 0.06, 0.015, DARK.c, 1, 2);
    if (k.lod === 0) { m.paint(DARK); q.box(-0.03, f.len + 0.03, head + 0.02, cap, 0, 0.12, 6); q.box(0, f.len, sill - 0.04, sill + 0.06, 0, 0.07, 3); }
  }
  if (k.col) return;
  const out = [P(bc - bw - 0.2, cap, 0), P(bc - fw - 0.1, cap, dep + 0.22), P(bc + fw + 0.1, cap, dep + 0.22), P(bc + bw + 0.2, cap, 0)];
  const r0 = P(bc - 0.7, cap + 0.3, 0), r1 = P(bc + 0.7, cap + 0.3, 0);
  m.paint(k.detail.style.roof);
  m.faceTo([out[0], out[1], r0], -e.tx + e.nx, 2, -e.tz + e.nz);
  m.faceTo([out[1], out[2], r1, r0], e.nx, 2, e.nz);
  m.faceTo([out[2], out[3], r1], e.tx + e.nx, 2, e.tz + e.nz);
  if (k.lod === 0) { m.paint(DARK); m.faceTo(out, 0, -1, 0); }
}

function build(k: MassSite) {
  const d = D.mainDoor(k);
  if (d) {
    const p = D.porch(k, d, { s0: 0, s1: 99, depth: 2.6, height: 2.4, roof: 'shed', rise: 0.35, posts: 'square', spacing: 6, rail: 'picket', stair: 1.8, color: DARK, steps: CONC, base: CONC });
    if (!p) { D.stoop(k, d, { color: CONC }); D.hood(k, d, { kind: 'shed', color: DARK }); }
    else if (!k.col && k.lod < 2) {
      const s = p.s0 + 0.16, o = p.depth - 0.16;
      k.m.paint({ s: SURF.plain, c: shade(d.wall.style.wall.c, 0.85) }).ebox(d.wall.e, s - 0.15, s + 0.15, p.floor, p.ceiling, o - 0.15, o + 0.15, 3);
    }
    D.entrance(k, d, { kind: 'casing', color: DARK });
  }
  const north = D.wallsFacing(k, 'N');
  if (k.mass.part === 0 && north[0]) front(k, north[0]);
  if (k.col) return;
  const all = D.outerWalls(k);
  D.surround(k, D.windows(k, north), { casing: { width: 0.15, d: 0.06 }, head: { kind: 'cap', h: 0.16, d: 0.12 }, sill: 'wood', color: DARK });
  D.surround(k, D.windows(k, all.filter((w) => !north.includes(w))), { casing: 0.12, head: false, color: DARK });
  D.eaves(k, all, { fascia: 0.26, frieze: 0.18, color: DARK });
}

export default {
  id: 'osm:way/904628624',
  keepCorrections: true,
  arrange(city, model, reg) { D.prepare(city, model, reg, { doors: 'main' }); },
  draw: build,
  collide: build,
} satisfies Site;
