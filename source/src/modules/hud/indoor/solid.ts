import type { Physics, Tag } from '../../../core/physics.ts';
import type { Geometry, Solid } from './trace.ts';

export function collision(ph: Physics | undefined, want: (t: Tag) => boolean): Geometry {
  const meshes: { v: Float32Array; i: Uint32Array; o: [number, number, number] }[] = [], boxes: Solid[] = [];
  let nv = 0, ni = 0;
  ph?.world?.forEachCollider((c) => {
    const t = ph.tagOf(c);
    if (!t || !want(t) || !c.isEnabled() || c.isSensor()) return;
    const p = c.translation(), q = c.rotation(), idx = c.indices();
    if (idx) {
      const v = c.vertices();
      if (v?.length && idx.length) { meshes.push({ v, i: idx, o: [p.x, p.y, p.z] }); nv += v.length; ni += idx.length; }
      return;
    }
    const e = c.halfExtents();
    if (!e) return;
    const xx = 1 - 2 * (q.y * q.y + q.z * q.z), xz = 2 * (q.x * q.z - q.w * q.y);
    boxes.push({ x: p.x, y: p.y, z: p.z, w: e.x * 2, h: e.y * 2, d: e.z * 2, yaw: Math.atan2(-xz, xx) });
  });
  if (meshes.length === 1 && !meshes[0].o.some(Boolean)) return { v: meshes[0].v, i: meshes[0].i, boxes };
  const v = new Float32Array(nv), i = new Uint32Array(ni);
  let a = 0, b = 0;
  for (const m of meshes) {
    for (let k = 0; k < m.v.length; k += 3) { v[a + k] = m.v[k] + m.o[0]; v[a + k + 1] = m.v[k + 1] + m.o[1]; v[a + k + 2] = m.v[k + 2] + m.o[2]; }
    for (let k = 0; k < m.i.length; k++) i[b + k] = m.i[k] + a / 3;
    a += m.v.length; b += m.i.length;
  }
  return { v, i, boxes };
}

export type Obj = Record<string, any>;
export const obj = (v: unknown): Obj => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Obj) : {});
export const list = (v: unknown): Obj[] => (Array.isArray(v) ? v.filter((q) => q && typeof q === 'object') : []);
export const fin = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
export const num = (v: unknown, d: number) => (fin(v) ? v : d);
export const str = (v: unknown) => (typeof v === 'string' ? v : '');
