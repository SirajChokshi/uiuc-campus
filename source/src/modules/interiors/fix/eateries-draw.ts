import type { Item } from '../furnish.ts';
import { rgb, shade, type Mat, type Mesher } from '../mesher.ts';
import { BRASS } from '../ornament.ts';

export type Piece = 'lantern' | 'mosaic' | 'cloth' | 'cloth_round' | 'festoon';
export type Made = Item & { fix?: string; dye?: number };
const hex = (c: number) => (c & 0xffffff).toString(16).padStart(6, '0');
export const mark = (what: Piece, c: number) => `eat:${what}:${hex(c)}`;
export const pieceOf = (it: Made) => (it.fix?.startsWith('eat:') ? (it.fix.split(':')[1] as Piece) : undefined);

const INK = 0x262428, WALNUT = 0x4e3424;

function lathe(M: Mesher, m: Mat, rings: [number, number][], seg: number, col: (band: number, i: number) => number, rib = 0) {
  const b = M.buf(m);
  for (let j = 0; j < rings.length - 1; j++) {
    const [r0, y0] = rings[j], [r1, y1] = rings[j + 1], l = Math.hypot(y1 - y0, r0 - r1) || 1, out = (y1 - y0) / l, up = (r0 - r1) / l;
    for (let i = 0; i < seg; i++) {
      const c = rgb(col(j, i)), n0 = b.n;
      for (const q of [i, i + 1]) {
        const a = (q / seg) * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a), f = rib && q % 2 ? 1 - rib : 1, k = rib && q % 2 ? 0.72 : 1;
        M.vert(b, ca * r0 * f, y0, sa * r0 * f, ca * out, up, sa * out, (q / seg) * 2, y0, c, k);
        M.vert(b, ca * r1 * f, y1, sa * r1 * f, ca * out, up, sa * out, (q / seg) * 2, y1, c, k);
      }
      b.idx.push(n0, n0 + 1, n0 + 2, n0 + 2, n0 + 1, n0 + 3);
    }
  }
}

export function drawEatery(M: Mesher, it: Made, detail = true): boolean {
  const what = pieceOf(it);
  if (!what) return false;
  const c = parseInt(it.fix!.split(':')[2], 16), { w, h, d } = it, hw = w / 2, hd = d / 2;
  const cord = (y: number) => { M.box('paint', INK, 0, y, 0, 0.012, Math.max(0.01, h - y), 0.012, 'tb'); M.cyl('metal', BRASS, 0, h - 0.025, 0, 0.05, 0.025, 0.05, 8); };
  switch (what) {
    case 'lantern': {
      const y0 = 0.2, s = Math.min(0.46, h - y0 - 0.1), cap = hw * 0.48, rows = detail ? 8 : 5, seg = detail ? 32 : 12;
      M.cyl('fabric', shade(c, 0.85), 0, 0, 0, 0.028, 0.15, 0.012, 8);
      M.cyl('metal', BRASS, 0, 0.15, 0, 0.012, 0.06, 0.012, 6);
      M.cyl('metal', BRASS, 0, y0, 0, cap, 0.04, cap, 12);
      const rings: [number, number][] = [];
      for (let j = 0; j <= rows; j++) { const t = j / rows; rings.push([cap + (hw - cap) * Math.sin(t * Math.PI) ** 0.75, y0 + 0.03 + t * (s - 0.06)]); }
      lathe(M, 'glow', rings, seg, (j) => shade(c, 0.5 + 0.32 * Math.sin(((j + 0.5) / rows) * Math.PI)), detail ? 0.035 : 0);
      M.cyl('metal', BRASS, 0, y0 + s - 0.04, 0, cap, 0.05, cap, 12);
      cord(y0 + s);
      break;
    }
    case 'mosaic': {
      const tiles = [0xd0602a, 0xe0a040, 0xc03a30, 0x2a8a8a, 0xf0c060], lead = Math.abs(it.tint | 0), y0 = 0.1, s = 0.4, rows = detail ? 7 : 4;
      M.cyl('metal', BRASS, 0, 0, 0, 0.008, y0 + 0.02, 0.04, 8);
      const rings: [number, number][] = [];
      for (let j = 0; j <= rows; j++) { const t = j / rows; rings.push([0.04 + (hw - 0.04) * Math.sin(t * Math.PI) ** 0.8, y0 + t * s]); }
      lathe(M, 'glow', rings, detail ? 16 : 8, (j, i) => shade((i + j) % 2 ? tiles[(lead + j) % 5] : tiles[lead % 4], 0.62));
      M.cyl('metal', BRASS, 0, y0 + s - 0.02, 0, 0.06, 0.07, 0.02, 8);
      cord(y0 + s + 0.04);
      break;
    }
    case 'festoon': {
      const sag = Math.min(0.3, h - 0.12), top = h - 0.1 - sag, n = Math.max(3, Math.round(w / (detail ? 0.5 : 1)));
      const at = (i: number): [number, number, number] => [(i / n - 0.5) * w, top + sag * (2 * (i / n) - 1) ** 2, 0];
      for (const s of [-1, 1]) M.box('paint', INK, s * hw, top + sag, 0, 0.012, h - top - sag, 0.012, 'tb');
      for (let i = 0; i < n; i++) {
        const p = at(i), q = at(i + 1);
        M.rod('paint', 0x4a4440, p, q, 0.007);
        M.ball('glow', shade(c, 0.9), (p[0] + q[0]) / 2, (p[1] + q[1]) / 2 - 0.04, 0, 0.026, 0.032, 0.026, detail ? 10 : 6);
      }
      break;
    }
    case 'cloth': {
      const drop = 0.26, base = h - drop, flare = 0.03;
      for (const a of [-1, 1]) for (const b of [-1, 1]) M.box('wood', WALNUT, a * (hw - 0.07), 0, b * (hd - 0.07), 0.045, base, 0.045, 'tb');
      M.quad('fabric', c, [-hw, h, hd], [w, 0, 0], [0, 0, -d]);
      const b = M.buf('fabric'), col = rgb(c);
      for (const [nx, nz] of [[0, 1], [1, 0], [0, -1], [-1, 0]]) {
        const half = nx ? hd : hw, out = nx ? hw : hd, tx = nz, tz = -nx, n = detail ? Math.max(4, Math.round(half / 0.06)) : 2, n0 = b.n;
        for (let i = 0; i <= n; i++) {
          const u = (i / n) * 2 - 1, fold = i % 2, edge = Math.abs(u) ** 4, o = out + flare * (fold ? 0.3 : 1), s = u * (half + flare);
          M.vert(b, nx * o + tx * s, base - edge * 0.1, nz * o + tz * s, nx, 0.1, nz, s, 0, col, fold ? 0.68 : 0.86);
          M.vert(b, nx * out + tx * u * half, h, nz * out + tz * u * half, nx, 0.1, nz, u * half, drop, col, 1);
          if (i) { const q = n0 + i * 2; b.idx.push(q - 2, q, q - 1, q - 1, q, q + 1); }
        }
      }
      break;
    }
    case 'cloth_round':
      M.cyl('wood', WALNUT, 0, 0, 0, hw * 0.25, h - 0.28, hw * 0.25, 10);
      lathe(M, 'fabric', [[hw + 0.04, h - 0.3], [hw, h]], detail ? 32 : 14, () => c, detail ? 0.03 : 0);
      M.cyl('fabric', c, 0, h - 0.01, 0, hw, 0.01, hw, detail ? 24 : 14);
      break;
    default: { const never: never = what; return never; }
  }
  return true;
}
