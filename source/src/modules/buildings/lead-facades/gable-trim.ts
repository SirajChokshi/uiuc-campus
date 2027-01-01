import type { XZ } from '../../../core/data.ts';
import { outside } from '../carve.ts';
import { gablesOf, heightOn, type Seg } from '../gable.ts';
import { at, isBrick, isStone, shade, type MeshBuf, type Surf } from '../mesh.ts';
import type { Model } from '../model.ts';
import type { Fit, Panel } from '../place.ts';
import { clip, type Edge } from '../poly.ts';



export interface GableTrim {
  surf: Surf;
  caps: { s0: number; s1: number; y0: number; y1: number; back: number }[];
  rakes?: { segs: Seg[]; s0: number; s1: number; t: number; floor: number; depth: number };
  foot?: [number, number, number, number];
}

const trims = new WeakMap<Fit, GableTrim[]>();
const same = (a: Surf, b: Surf) => a.s === b.s && a.c === b.c;
const masonry = (p: Panel) => !p.win && p.blank && !!p.loft && (isBrick(p.wall.s) || isStone(p.wall.s)) && Array.isArray(p.src.heights);

export function trimGables(m: Model) {
  if (!m.b.panels) return;
  m.detail!.forEach((d) => {
    if (d.roof.skirt || !d.walls.some((w) => w.fit?.panels.some(masonry))) return;
    for (const g of gablesOf(d.roof)) for (const w of d.walls) {
      const e = w.e, fit = w.fit;
      if (!fit || e.nx * g.e.nx + e.nz * g.e.nz < 0.95 || Math.abs((g.e.a[0] - e.a[0]) * e.nx + (g.e.a[1] - e.a[1]) * e.nz) > 0.5) continue;
      const k = (g.e.a[0] - e.a[0]) * e.tx + (g.e.a[1] - e.a[1]) * e.tz, s0 = g.s0 + k, s1 = g.s1 + k, apex = g.apex + k;
      const segs = g.segs.map((s) => ({ ...s, s0: s.s0 + k, s1: s.s1 + k })), Y = (s: number) => heightOn({ segs, base: g.base }, s);
      const mine = fit.panels.filter((p) => masonry(p) && p.s0 > s0 - 0.3 && p.s1 < s1 + 0.3 && !same(p.wall, w.style.wall));
      if (!mine.length) continue;
      const topOf = (p: Panel) => m.base + Math.max(...p.src.heights!), W = s1 - s0;
      const T: GableTrim = { surf: mine[0].wall, caps: [] };

      for (const p of mine) {
        const left = p.s0 - s0 < 0.4, right = s1 - p.s1 < 0.4, wide = p.s1 - p.s0, top = topOf(p);
        if (left === right || wide < 0.6 || wide > Math.min(3.5, W * 0.25) || top - p.y0 > 4 || top > g.top - 0.2 || top < Y(left ? s0 : s1) + 0.2) continue;
        const corner = left ? s0 : s1, cx = e.a[0] + e.tx * corner, cz = e.a[1] + e.tz * corner;
        let back = Math.min(wide, 1.2);
        for (const o of d.walls) for (const r of o.fit?.panels ?? []) {
          if (r.win || r.loft || !same(r.wall, p.wall) || Math.abs(r.y0 - p.y0) > 0.3 || Math.abs(o.e.nx * e.nx + o.e.nz * e.nz) > 0.3) continue;
          const dist = (s: number) => Math.hypot(o.e.a[0] + o.e.tx * s - cx, o.e.a[1] + o.e.tz * s - cz);
          if (Math.min(dist(r.s0), dist(r.s1)) < 0.4) back = Math.min(3.5, Math.max(dist(r.s0), dist(r.s1)));
        }
        T.surf = p.wall;
        T.caps.push({ s0: left ? Math.min(p.s0, s0) : p.s0, s1: right ? Math.max(p.s1, s1) : p.s1, y0: p.y0, y1: top, back });
        fit.panels.splice(fit.panels.indexOf(p), 1);
        fit.cuts = fit.cuts.filter((c) => !(c.coat && c.s0 === p.s0 && c.s1 === p.s1 && c.y0 === p.y0));
      }

      const strip = mine.find((p) => p.s1 - p.s0 <= 0.8 && p.s0 < apex + 0.3 && p.s1 > apex - 0.3 && topOf(p) > g.top - 0.3);
      const band = strip && fit.bands.find((b) => same(b.surf, strip.wall) && Math.abs(b.y1 - strip.y0) < 0.4 && b.s0 < s0 + 0.5 && b.s1 > s1 - 0.5);
      if (strip && band) {
        const t = Math.min(0.4, Math.max(0.15, band.y1 - band.y0)), c = (strip.s0 + strip.s1) / 2, hw = (strip.s1 - strip.s0) / 2;
        T.surf = strip.wall;
        T.rakes = { segs, s0, s1, t, floor: band.y1, depth: Math.max(0.03, band.depth) };
        T.foot = [c - hw - 0.12, c + hw + 0.12, band.y1, band.y1 + 0.15];
      }
      if (T.caps.length || T.rakes) trims.set(fit, [...(trims.get(fit) ?? []), T]);
    }
  });
}

export const gableTrimOf = (fit: Fit): GableTrim[] => trims.get(fit) ?? [];

export function drawGableTrim(b: MeshBuf, e: Edge, fit: Fit, lod: number, gr: number) {
  for (const T of gableTrimOf(fit)) drawOne(b, e, T, lod, gr);
}

function drawOne(b: MeshBuf, e: Edge, T: GableTrim, lod: number, gr: number) {
  const out = 0.1;
  for (const { s0, s1, y0, y1, back } of T.caps) {
    b.paint(T.surf, 0, gr);
    b.ebox(e, s0 - out, s1 + out, y0, y1, -back, out);
    if (lod > 0) continue;
    b.paint({ c: shade(T.surf.c, 0.62), s: T.surf.s }, 0, gr);
    const n = Math.max(2, Math.round((y1 - y0) / 0.42));
    for (let i = 1; i < n; i++) { const y = y0 + ((y1 - y0) * i) / n; b.ebox(e, s0 - out - 0.015, s1 + out + 0.015, y - 0.03, y + 0.03, -back - 0.015, out + 0.015); }
    b.paint({ c: shade(T.surf.c, 0.9), s: T.surf.s }, 0, gr);
    b.ebox(e, s0 - out - 0.04, s1 + out + 0.04, y1 - 0.1, y1 + 0.04, -back - 0.04, out + 0.04);
  }
  const R = T.rakes;
  if (!R) return;
  b.paint(T.surf, 0, gr);
  const o = lod > 1 ? Math.max(0.1, R.depth) : R.depth;
  for (const k of R.segs) for (const [a, z] of outside(Math.max(k.s0, R.s0), Math.min(k.s1, R.s1), T.caps.map((c): [number, number] => [c.s0, c.s1]))) {
    if (z - a < 0.05) continue;
    const slope = (k.y1 - k.y0) / (k.s1 - k.s0), v = R.t * Math.hypot(1, slope), ya = k.y0 + slope * (a - k.s0), yz = k.y0 + slope * (z - k.s0);
    const p = clip<XZ>([[a, ya - v], [z, yz - v], [z, yz], [a, ya]], (q) => q[1] - R.floor);
    if (p.length < 3) continue;
    b.faceTo(p.map(([s, y]) => at(e, s, y, o)), e.nx, 0, e.nz);
    if (lod > 1) continue;
    for (let i = 0; i < p.length; i++) {
      const [s, y] = p[i], [s2, y2] = p[(i + 1) % p.length], ds = s2 - s, dy = y2 - y;
      b.faceTo([at(e, s, y, 0), at(e, s2, y2, 0), at(e, s2, y2, o), at(e, s, y, o)], e.tx * dy, -ds, e.tz * dy);
    }
  }
  if (T.foot && lod < 2) b.relief(e, ...T.foot, o);
}
