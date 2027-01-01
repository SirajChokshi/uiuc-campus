import type { XZ } from '../../../core/data.ts';
import { at, bowArc, pt2, type MeshBuf, type P3 } from '../mesh.ts';
import type { Model } from '../model.ts';
import type { Edge } from '../poly.ts';
import { BODY, Keep, face, local, upright } from './keep.ts';
import { beforeDoor } from './passages.ts';

function enclosure(b: MeshBuf, keep: Keep, e: Edge, line: XZ[], y: number, railed: boolean) {
  const pts = line.map(([s, o]) => pt2(e, s, o));
  const g = Math.max(...pts.map((p) => keep.ground(p[0], p[1])));
  if (y - g > BODY || y + 1.1 < g + 0.5) return;
  for (let i = 1; i < pts.length; i++) if (!keep.clear(pts[i - 1], pts[i])) return;
  const lo = y - g < 1.2 ? Math.min(y - 0.1, g - 0.5) : y - 0.1, hi = railed ? y + 1.1 : y + 0.08;
  for (let i = 1; i < pts.length; i++) upright(b, pts[i - 1], pts[i], lo, hi);
  b.faceTo(line.map(([s, o]) => at(e, s, y + 0.08, o)), 0, 1, 0);
  if (lo === y - 0.1) b.faceTo(line.map(([s, o]) => at(e, s, lo, o)), 0, -1, 0);
}

export function lowBalconies(b: MeshBuf, keep: Keep) {
  for (const d of keep.m.detail!) {
    if (d.style.arch === 'canopy') continue;
    for (const w of d.walls) for (const k of w.fit?.balconies ?? []) {
      const { s0, s1, y, depth } = k;
      if (k.access || k.kind === 'loggia' || depth < 0.45) continue;
      if (k.kind === 'frame') {
        const g = keep.ground(...pt2(w.e, (s0 + s1) / 2, depth)), t = Math.min(k.thick, (s1 - s0) / 3, k.h / 3);
        if (y - g > BODY || y + k.h < g + 0.5) continue;
        for (const s of [s0, s1 - t]) if (keep.clear(pt2(w.e, s + t / 2, 0.1), pt2(w.e, s + t / 2, depth))) b.ebox(w.e, s, s + t, Math.min(y, g - 0.3), y + k.h, 0, depth, 3);
        continue;
      }
      enclosure(b, keep, w.e, k.curved ? bowArc(s0 + 0.05, s1 - 0.05, depth - 0.05, 10) : [[s0 + 0.05, 0], [s0 + 0.05, depth - 0.05], [s1 - 0.05, depth - 0.05], [s1 - 0.05, 0]], y, k.rail !== 'none');
    }
  }
}

const reachesGround = (m: Model) => m.detail!.some((d, i) => [...d.ids.keys()].some((s) =>
  (s.feat.has('bay_window') && !Array.isArray(m.b.bayWindows)) || (s.feat.has('balconies') && m.masses[i].grounded && (s.ground ? s.ground.h < 2.5 : s.floors < 2 || s.floorH < 2.5))));

let taking: { scratch: MeshBuf; b: MeshBuf; keep: Keep } | null = null;

export function takeOrnaments(scratch: MeshBuf, b: MeshBuf, m: Model, lay: () => void) {
  if (!reachesGround(m)) return;
  taking = { scratch, b, keep: new Keep(m) };
  try { lay(); } finally { taking = null; }
}

export function tookBalcony(m: MeshBuf, e: Edge, s: number, y: number, hw: number) {
  if (taking?.scratch !== m) return false;
  if (y < taking.keep.m.base + 6) enclosure(taking.b, taking.keep, e, [[s - hw, 0], [s - hw, 1.4], [s + hw, 1.4], [s + hw, 0]], y, true);
  return true;
}

export function tookBay(m: MeshBuf, pts: XZ[], y0: number, y1: number) {
  if (taking?.scratch !== m) return false;
  const { b, keep } = taking, g = keep.ground(...pts[1]);
  if (y0 - g > BODY || y1 < g) return true;
  const a = pts[0], z = pts[pts.length - 1], l = Math.hypot(z[0] - a[0], z[1] - a[1]) || 1, tx = (z[0] - a[0]) / l, tz = (z[1] - a[1]) / l;
  const doors = keep.m.doors!.filter((o) => o.kind !== 'garage' && local(face(o), a)[1] < 1.5);
  for (let i = 1; i < pts.length; i++) {
    const p = pts[i - 1], q = pts[i], n = Math.max(1, Math.ceil(Math.hypot(q[0] - p[0], q[1] - p[1]) / 0.5));
    for (let j = 0; j <= n; j++) {
      const c: XZ = [p[0] + ((q[0] - p[0]) * j) / n, p[1] + ((q[1] - p[1]) * j) / n];
      if (doors.some((o) => beforeDoor(o, c, 0, Math.max(0.45, Math.min(o.w, 3) / 2)))) return true;
      if (!keep.outside(c, 0.1) || keep.onWalk(c, 0.1, tx, tz)) return true;
    }
  }
  for (let i = 1; i < pts.length; i++) upright(b, pts[i - 1], pts[i], Math.min(y0, g - 0.5), y1);
  b.faceTo(pts.map(([x, z]): P3 => [x, y1, z]), 0, 1, 0);
  return true;
}
