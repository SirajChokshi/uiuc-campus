
import { FINISHES } from '../../../core/building-garden.ts';
import type { XZ } from '../../../core/data.ts';
import type { Mesh } from '../mesh.ts';
import { L, type LayerId } from '../surfaces.ts';

export const FINISH_AT = -6144, FINISH_BAND = 512;

const UNDER: [LayerId, number, number][] = [
  ['gravel', 0xfff8ec, 1.75], ['gravel', 0xfff0e0, 1.35], ['gravel', 0xf0f4ff, 0.55],
  ['concrete', 0xff9c80, 1.0], ['concrete', 0xffd8c0, 0.95], ['concrete', 0xf4f6ff, 0.8],
  ['concrete', 0xd8e0f0, 0.8], ['concrete', 0xfff8f0, 1.0], ['concrete', 0xffe8d0, 0.85], ['concrete', 0xffffff, 1.05],
  ['gravel', 0xfff6ea, 1.6], ['concrete', 0xf4f6ff, 0.8],
];

export function finishOn(g: Mesh, name: string, box: { cx: number; cz: number; ux: number; uz: number }, bias: number) {
  const f = FINISHES[name];
  if (!f) return undefined;
  const [layer, tint, k] = UNDER[f.look];
  g.use(L[layer], tint, k, bias);
  const o = FINISH_AT - (f.look + 0.5) * FINISH_BAND;
  return (p: XZ, h: number) => {
    const x = p[0] - box.cx, z = p[1] - box.cz;
    return [p[0], p[1], o + x * box.ux + z * box.uz, 256 - x * box.uz + z * box.ux, h];
  };
}
