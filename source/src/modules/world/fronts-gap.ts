import type { Sect } from './fronts.ts';

const WIDE = 4, LONG = 60, STEP = 3;

interface Col { s: number; x: number; z: number; nx: number; nz: number; d: number; wall: boolean }
export interface Around {
  y: number; tuck: number;
  cast(x: number, z: number, nx: number, nz: number, max: number): { d: number; wall: boolean } | undefined;
  inside(x: number, z: number): boolean;
  kept(x: number, z: number, r: number): boolean;
}

export function gapPaving(B: Col, C: Col, w: Around): Sect[] {
  const from = Math.min(B.d, C.d), back = Math.max(B.d, C.d);
  if (C.s - B.s > WIDE + 0.5 || !B.wall || !C.wall || back - from > STEP || B.nx * C.nx + B.nz * C.nz < 0.95) return [];
  const { nx, nz } = B, tx = nz, tz = -nx;
  const sides = (px: number, pz: number) => {
    if (w.inside(px, pz)) return undefined;
    const l = w.cast(px, pz, tx, tz, WIDE), r = w.cast(px, pz, -tx, -tz, WIDE);
    return l?.wall && r?.wall && l.d + r.d <= WIDE ? [l.d, r.d] : undefined;
  };
  let x = 0, z = 0, s: number[] | undefined;
  for (let i = 1; i < 10 && !s; i++) { x = B.x + ((C.x - B.x) * i) / 10 + nx * (back + 1); z = B.z + ((C.z - B.z) * i) / 10 + nz * (back + 1); s = sides(x, z); }
  if (!s) return [];
  x += tx * (s[0] - s[1]) / 2; z += tz * (s[0] - s[1]) / 2;
  s = sides(x, z);
  if (!s) return [];
  const ribs: Sect[] = [];
  const rib = (px: number, pz: number, [l, r]: number[]) => ribs.push({ x: px - tx * r, z: pz - tz * r, nx: tx, nz: tz, d: l + r, len: l + r + w.tuck, top: w.y, ease: 0, back: w.tuck });
  if (w.kept(x - nx * (back + 0.5 - from), z - nz * (back + 0.5 - from), s[0])) return [];
  rib(x - nx * (back + 1.2 - from), z - nz * (back + 1.2 - from), s);
  for (let run = 0; run <= LONG; run++) {
    if (w.kept(x, z, s[0])) { if (run < 6) return []; break; }
    rib(x, z, s);
    const qx = x + nx, qz = z + nz, ahead = w.cast(x, z, nx, nz, 1);
    if (ahead) { if (ahead.wall) { const e = ahead.d + w.tuck; rib(x + nx * e, z + nz * e, s); } break; }
    const n = sides(qx, qz);
    if (!n) break;
    const shift = (n[0] - n[1]) / 2;
    x = qx + tx * shift; z = qz + tz * shift; s = [(n[0] + n[1]) / 2, (n[0] + n[1]) / 2];
  }
  return ribs;
}
