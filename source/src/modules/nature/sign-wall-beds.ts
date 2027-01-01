import type { XZ } from '../../core/data.ts';
import { besideWall, type SignWall } from '../world/sign-walls.ts';
import type { Put } from './dressing.ts';
import type { Plant, PlantKind, Use } from './layout.ts';
import { hash2 } from './site.ts';

const BOX = 1, MARIGOLD = 1;

export function plantSignWalls(walls: readonly SignWall[], x0: number, z0: number, size: number, put: Put) {
  for (const w of walls) {
    if (w.x < x0 || w.z < z0 || w.x >= x0 + size || w.z >= z0 + size) continue;
    const half = w.length / 2, face = w.depth / 2, top = w.height + 0.55;
    const at = (o: number, d: number): XZ => besideWall(w, o * w.walk, d);
    const square = Math.PI / 2;
    let n = 0;
    const grow = (bed: Plant, kind: PlantKind, use: Use | undefined, [x, z]: XZ, turn: number, sx: number, sy: number, sz: number, tone: number) => {
      const p = put(kind, x, z, w.yaw + turn, sx, sy, sz, hash2(++n, 7, 311), tone);
      p.bed = bed;
      if (use) p.use = use;
    };
    const strip = (o0: number, o1: number, d0: number, d1: number, across: boolean, pieces: number, each: (bed: Plant, o: number, d: number, len: number) => void) => {
      const len = (across ? o1 - o0 : d1 - d0) / pieces, turn = across ? square : 0;
      for (let i = 0; i < pieces; i++) {
        const t = (i + 0.5) / pieces, o = across ? o0 + (o1 - o0) * t : (o0 + o1) / 2, d = across ? (d0 + d1) / 2 : d0 + (d1 - d0) * t;
        const [x, z] = at(o, d);
        each(put('bed', x, z, w.yaw + turn, across ? d1 - d0 : o1 - o0, 0.05, len, 0.5), o, d, len);
      }
    };
    const side = half + 0.75, back = -face - 0.05;
    strip(-half - 1.4, side, back - 1.2, back, true, 4, (bed, o, d, len) => grow(bed, 'hedge', undefined, at(o, d), square, bed.sx - 0.05, top, len + 0.06, BOX));
    strip(half, side, back, 0.75, false, 1, (bed, o, d) => {
      grow(bed, 'shrub', 'round', at(o, d - 0.3), 0, 1.15, 1.3, 1.15, 2);
      grow(bed, 'shrub', 'round', at(o, d + 0.3), 0, 1.0, 1.0, 1.0, 2);
    });
    strip(-half, half, face, face + 0.9, true, 3, (bed, o, d, len) => grow(bed, 'flowers', 'bloom', at(o, d + 0.02), square, 0.7, 0.4, len - 0.1, MARIGOLD));
    const loose = (o: number, d: number, s: number, h: number) => { const [x, z] = at(o, d); grow(put('bed', x, z, w.yaw, s, 0.05, s, 0.5), 'shrub', 'round', [x, z], 0, s, h, s, 3); };
    loose(half * 0.62, face + 0.5, 0.95, 0.45);
    loose(-half - 0.45, 0.2, 1.3, 0.75);
  }
}
