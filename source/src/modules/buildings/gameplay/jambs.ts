import { pt2, type MeshBuf } from '../mesh.ts';
import type { Door } from '../model.ts';
import { face, type Keep } from './keep.ts';

export function jambs(b: MeshBuf, keep: Keep, o: Door) {
  const d = o.depth;
  if (d < 0.4 || o.w < 0.9 || (o.ramp && o.rise > 0.1)) return;
  const e = face(o), w = o.wall.style.arch === 'house' ? 0.2 : 0.35, y = o.ground + o.rise;
  for (const [s0, s1] of [[o.s - o.w / 2 - w, o.s - o.w / 2], [o.s + o.w / 2, o.s + o.w / 2 + w]])
    if (keep.clear(pt2(e, (s0 + s1) / 2, 0.2), pt2(e, (s0 + s1) / 2, d), o)) b.ebox(e, s0, s1, y, y + o.h, 0, d, 3);
}
