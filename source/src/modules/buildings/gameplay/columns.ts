import type { XZ } from '../../../core/data.ts';
import { pt2, type MeshBuf } from '../mesh.ts';
import type { Colonnade } from '../model.ts';
import type { Edge } from '../poly.ts';
import { upright, type Keep } from './keep.ts';
import { PASS, beforeDoor, blocksDoor } from './passages.ts';

const COVERED = new Set(['vestibule', 'porch', 'portico', 'canopy']);
const LANE = 0.45;

const stands = (keep: Keep, p: XZ, r: number, e: Edge) => keep.free(p, r) && !keep.onWalk(p, r, e.tx, e.tz);

export function columns(b: MeshBuf, keep: Keep, k: Colonnade) {
  const m = keep.m;
  if (k.under || k.door || m.detail![k.mass].style.arch === 'canopy') return;
  const y0 = Math.min(k.y0, m.masses[k.mass].foot) - 0.5, y1 = k.y0 + k.h;
  if (k.path) {
    for (const f of k.path.feet) {
      if (k.out < 1 ? m.doors!.some((o) => o.kind !== 'garage' && beforeDoor(o, f.a, k.r, LANE)) : blocksDoor(m, f.a, k.r)) continue;
      if (keep.outside(f.a, k.r) && !keep.onWalk(f.a, k.r, f.tx, f.tz)) b.box(f.a[0], y0, f.a[1], k.r * 2, y1 - y0, k.r * 2, f.tx, f.tz, 3);
    }
    return;
  }
  if (k.out < 0.3 || !k.at.length) return;
  const e = k.wall.e, spot = (i: number) => pt2(e, k.at[i], k.arc?.out[i] ?? k.out);
  const doors = k.arc ? [] : m.doors!.filter((o) => o.wall === k.wall);
  let last: XZ | undefined;
  k.at.forEach((s, i) => {
    if (k.out < 1 && doors.some((o) => Math.abs(o.s - s) < o.w / 2 + k.r + 0.1)) return;
    if (doors.some((o) => COVERED.has(o.kind) && Math.abs(o.s - s) < o.span / 2 + 0.2)) return;
    const p = spot(i);
    if (!stands(keep, p, k.r, e)) { last = undefined; return; }
    b.box(p[0], y0, p[1], k.r * 2, y1 - y0, k.r * 2, e.tx, e.tz, 3);
    if (last && Math.hypot(p[0] - last[0], p[1] - last[1]) - 2 * k.r < PASS) upright(b, last, p, y0, y1);
    last = p;
  });
}
