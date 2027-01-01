import { SURF, at, edgeAB, type Edge, type MassSite, type P3, type Site, type Surf } from './_api.ts';

const H = 6.0, Z0 = -1034.6, Z1 = -1027.6;
const TOWERS: [number, number, number][] = [[925.6, 930.6, 13.6], [931.2, 936.2, 13.6], [937.0, 942.4, 12.4], [943.2, 949.0, 13.3], [949.8, 960.0, 12.6]];
const DARK: Surf = { s: SURF.plain, c: 0x2f3235 };
const SLAT: Surf = { s: SURF.plain, c: 0x8e9295 };
const CASING: Surf = { s: SURF.panel, c: 0xa9adb0 };
const PIPE: Surf = { s: SURF.metal, c: 0x6d7276 };
const BLACK: Surf = { s: SURF.plain, c: 0x26282a };
const RAIL: Surf = { s: SURF.plain, c: 0xc4c7c9 };

function bar(k: MassSite, e: Edge, s0: number, s1: number, y0: number, y1: number, d: number) {
  if (k.lod === 0) k.m.relief(e, s0, s1, y0, y1, d);
  else k.m.wall(e, s0, s1, y0, y1, 0, 0, d);
}

function grille(k: MassSite, e: Edge, s0: number, s1: number, y0: number, y1: number) {
  k.m.paint(DARK).wall(e, s0, s1, y0, y1, 0, 0, 0.03);
  if (k.lod === 2) return;
  k.m.paint(SLAT);
  const rows = k.lod === 0 ? 7 : 4, cols = Math.max(2, Math.round((s1 - s0) / 1.1));
  for (let i = 1; i < rows; i++) { const y = y0 + ((y1 - y0) * i) / rows; bar(k, e, s0, s1, y - 0.05, y + 0.05, 0.08); }
  if (k.lod === 0) for (let i = 1; i < cols; i++) { const s = s0 + ((s1 - s0) * i) / cols; bar(k, e, s - 0.05, s + 0.05, y0, y1, 0.08); }
  k.m.paint(CASING);
  bar(k, e, s0 - 0.12, s1 + 0.12, y1, y1 + 0.14, 0.12);
  bar(k, e, s0 - 0.12, s1 + 0.12, y0 - 0.14, y0, 0.12);
}

function rail(k: MassSite, e: Edge, y: number) {
  k.m.paint(RAIL);
  const n = Math.max(2, Math.round(e.len / 1.8));
  for (let i = 0; i <= n; i++) { const s = 0.1 + ((e.len - 0.2) * i) / n; k.m.beam(at(e, s, y, -0.1), at(e, s, y + 1.05, -0.1), 0.06); }
  for (const h of [0.55, 1.05]) k.m.beam(at(e, 0.1, y + h, -0.1), at(e, e.len - 0.1, y + h, -0.1), 0.06);
}

function run(k: MassSite, pts: P3[], w: number) {
  for (let i = 0; i < pts.length - 1; i++) k.m.beam(pts[i], pts[i + 1], w);
}

export default {
  id: 'osm:way/651220239',
  keepCorrections: true,
  draw(k) {
    if (k.index !== 0) return;
    const b = k.model.base, zc = (Z0 + Z1) / 2;
    TOWERS.forEach(([x0, x1, t], i) => {
      const top = b + t, cells = x1 - x0 > 8 ? 2 : 1, w = (x1 - x0) / cells;
      const S = edgeAB([x0, Z1], [x1, Z1]), N = edgeAB([x1, Z0], [x0, Z0]);
      for (let c = 0; c < cells; c++) {
        const a = c * w + 0.45, z = (c + 1) * w - 0.45;
        if (!(i === 2)) grille(k, S, a, z, top - 3.3, top - 0.5);
        grille(k, N, a, z, top - 3.3, top - 0.5);
        const cx = x0 + (c + 0.5) * w;
        if (k.lod < 2) {
          k.m.paint(CASING).cyl(cx, top, zc, 2.1, 1.95, 0.7, k.lod === 0 ? 14 : 8, false);
          k.m.paint(BLACK).cyl(cx, top, zc, 1.9, 1.9, 0.55, k.lod === 0 ? 14 : 8, true);
        } else {
          k.m.paint(BLACK).faceTo([[cx - 1.8, top + 0.05, zc - 1.8], [cx + 1.8, top + 0.05, zc - 1.8], [cx + 1.8, top + 0.05, zc + 1.8], [cx - 1.8, top + 0.05, zc + 1.8]], 0, 1, 0);
        }
      }
      if (k.lod === 2) return;
      if (k.lod === 0) { rail(k, S, top); rail(k, N, top); }
      k.m.paint(PIPE);
      const px = x0 + 0.25;
      run(k, [[px, b + H, Z0 - 0.6], [px, top - 1.2, Z0 - 0.6], [px, top - 1.2, Z0]], 0.35);
    });
    if (k.lod === 2) return;
    k.m.paint(PIPE);
    run(k, [[942.0, b + 11.0, Z1 + 0.35], [938.0, b + 11.0, Z1 + 0.35], [938.0, b + H, Z1 + 0.35]], 0.5);
    k.m.paint(CASING).box(940.4, b + 11.2, Z1 + 0.3, 1.4, 0.9, 0.6);
    k.m.paint(BLACK);
    run(k, [[960.0, b + 11.2, -1032.5], [960.5, b + 11.2, -1032.5], [960.5, b + 11.2, -1030.0], [960.5, b + H, -1030.0]], 0.4);
    k.m.paint(PIPE).beam([925.8, b + 9.9, Z0 - 0.6], [959.5, b + 9.9, Z0 - 0.6], 0.4);
    k.m.paint(CASING).box(956.5, b + H, -1021.8, 1.8, 1.1, 1.2);
    k.m.paint(BLACK).cyl(956.5, b + H + 1.1, -1021.8, 0.45, 0.45, 0.05, 8);
    if (k.lod === 0) {
      k.m.paint({ s: SURF.plain, c: 0x3c3f43 });
      const ribs: Edge[] = [edgeAB([937.5, -1024.0], [964.6, -1024.0]), edgeAB([964.6, -1024.0], [964.6, -1037.8]), edgeAB([964.6, -1037.8], [924.6, -1037.8])];
      for (const e of ribs) for (let s = 1.5; s < e.len - 0.5; s += 1.5) k.m.relief(e, s - 0.05, s + 0.05, b + H, b + 9.6, 0.06);
    }
  },
} satisfies Site;
