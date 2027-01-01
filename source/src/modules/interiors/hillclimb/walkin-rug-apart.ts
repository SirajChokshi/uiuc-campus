
import * as THREE from 'three/webgpu';
import type { Item } from '../furnish.ts';
import type { Model, Part } from '../library.ts';

const SAME = 0.0012;
const FLAT = 0.08;
const COVER = /(^|[_\s:.-])(rug|rugs|runner|doormat|mat|mats|carpet|tatami|yoga_mat)([_\s:.-]|$)/i;
const NOT_COVER = /rugby|ceil|lamp|light|wall|table|desk|mouse|shelf|place_?mat|placemat|counter/i;

const KEPT = new Set(['int_siebel_design', 'osm:way/900185291', 'int_kung_fu_tea_2', 'kung-fu-tea-2', 'osm:relation/19645296']);
export const keptAsIs = (...ids: (string | undefined)[]) => ids.some((id) => !!id && (KEPT.has(id) || /siebel[_ -]design|kung[_ -]fu[_ -]tea[_ -](2|urbana)/i.test(id)));

const FINE: Record<string, readonly [number, number]> = {
  furn_home_rug: [0.01084, 468], furn_hd_var_home_rug_a: [0.01084, 468], furn_hd_var_home_rug_b: [0.01084, 468],
  furn_util_floor_mat: [0.01199, 214], furn_com_yoga_mat: [0.008, 124],
};
const learnt = new Map<string, number>(), tops = new WeakMap<Part[], number | null>();

export function fineTop(e: { id: string; lods?: readonly { path?: string; level: number; triangles?: number }[] }, h: number) {
  const had = learnt.get(e.id);
  if (had !== undefined) return had;
  const k = FINE[e.id], first = (e.lods ?? []).filter((l) => l.path).sort((a, b) => a.level - b.level)[0];
  if (k && (!first?.triangles || first.triangles === k[1])) return k[0];
  return h * (/rug|runner|carpet/i.test(e.id) ? 0.83 : 1);
}

const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
export function topOf(parts: Part[]) {
  const had = tops.get(parts);
  if (had !== undefined) return had;
  const faces: [number, number][] = [];
  let area = 0, read = true;
  for (const { geo, m } of parts) {
    const A = geo.attributes.position, X = geo.index?.array;
    if (!A?.array?.length || (geo.index && !X?.length)) { read = false; break; }
    const n = X ? X.length : A.count;
    for (let t = 0; t + 2 < n; t += 3) {
      a.fromBufferAttribute(A, X ? X[t] : t).applyMatrix4(m);
      b.fromBufferAttribute(A, X ? X[t + 1] : t + 1).applyMatrix4(m);
      c.fromBufferAttribute(A, X ? X[t + 2] : t + 2).applyMatrix4(m);
      const up = ((b.x - a.x) * (a.z - c.z) + (c.x - a.x) * (b.z - a.z)) / 2;
      if (up <= 1e-6) continue;
      faces.push([(a.y + b.y + c.y) / 3, up]);
      area += up;
    }
  }
  let top: number | null = null;
  if (read && faces.length) {
    faces.sort((p, q) => p[0] - q[0]);
    let s = 0;
    for (const [y, u] of faces) if ((s += u) >= area / 2) { top = y; break; }
  }
  tops.set(parts, top);
  return top;
}

export function rugLift(m: Model, it: Item | undefined, i: number) {
  if (!it || m.lods.length < 2 || it.solid || it.h > FLAT || !COVER.test(it.kind) || NOT_COVER.test(it.kind)) return 0;
  const parts = m.lods[0].parts, first = parts.length ? topOf(parts) : null, id = m.c.e.id;
  if (first !== null && !m.c.top && !m.c.lift) learnt.set(id, first);
  if (i === 0) return 0;
  const top = topOf(m.lods[i].parts);
  if (top === null) return 0;
  const h = m.c.def.size[1], gap = ((first ?? fineTop(m.c.e, h)) - top) * (it.h / h);
  return gap > SAME ? gap : 0;
}

export const liftsRugs = (layout: { buildingId: string; name?: string }, rooms: readonly { src?: { tenant?: string } }[]) =>
  !keptAsIs(layout.buildingId, layout.name, ...rooms.map((r) => r.src?.tenant));
