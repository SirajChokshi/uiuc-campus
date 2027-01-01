
import * as THREE from 'three';
import type { Rig } from '../../mesh.ts';

const CUTS = 6;

export const fanRig = (z0: number, z1: number): Rig => [z0, 0, 1 / (z1 - z0), 0];

export const fanShare = (rig: readonly number[], z: number) => (rig[2] > 0 ? Math.min(1, Math.max(0, (z - rig[0]) * rig[2])) : 0.5);

const v = new THREE.Vector3();
export const within = (o: THREE.Object3D, name: string) => { for (let a: THREE.Object3D | null = o; a; a = a.parent) if (a.name === name) return true; return false; };

export function fanOf(scene: THREE.Object3D, rear: string, bellows: string): Rig | null {
  if (!scene.getObjectByName(bellows) || !scene.getObjectByName(rear)) return null;
  scene.updateMatrixWorld(true);
  let front = -Infinity, back = Infinity, lo = Infinity, hi = -Infinity;
  scene.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || !m.geometry.attributes.position) return;
    const P = m.geometry.attributes.position, fold = within(m, bellows), aft = within(m, rear);
    for (let i = 0; i < P.count; i++) {
      const z = v.fromBufferAttribute(P, i).applyMatrix4(m.matrixWorld).z;
      if (fold) { lo = Math.min(lo, z); hi = Math.max(hi, z); } else if (aft) back = Math.min(back, z); else front = Math.max(front, z);
    }
  });
  const z0 = Math.max(lo, front), z1 = Math.min(hi, back);
  if (z1 - z0 > 0.2) return fanRig(z0, z1);
  return hi - lo > 0.2 ? fanRig(lo, hi) : null;
}

export function sliceFolds(mesh: THREE.Mesh, rig: Rig) {
  const g = mesh.geometry, P = g.attributes.position;
  if (!P || Array.isArray(mesh.material)) return;
  const n = P.count, I = g.index, count = I ? I.count : n;
  const along = (i: number) => (v.fromBufferAttribute(P, i).applyMatrix4(mesh.matrixWorld).z - rig[0]) * rig[2] * CUTS;
  const at = Float64Array.from({ length: n }, (_, i) => along(i));
  const corner = (t: number) => (I ? I.getX(t) : t);
  const crosses = (a: number, b: number, c: number) => {
    const lo = Math.min(at[a], at[b], at[c]), hi = Math.max(at[a], at[b], at[c]);
    return Math.floor(Math.min(hi, CUTS + 1) - 0.05) > Math.ceil(Math.max(lo, -1) + 0.05) - 1 && hi - lo > 1.2;
  };
  let any = false;
  for (let t = 0; t + 2 < count && !any; t += 3) any = crosses(corner(t), corner(t + 1), corner(t + 2));
  if (!any) return;
  const names = Object.keys(g.attributes), sizes = names.map((k) => g.attributes[k].itemSize);
  const data = names.map((k, j) => {
    const a = g.attributes[k], out: number[] = [];
    for (let i = 0; i < n; i++) for (let c = 0; c < sizes[j]; c++) out.push(a.getComponent(i, c));
    return out;
  });
  const s = Array.from(at), idx: number[] = [], made = new Map<string, number>();
  const split = (a: number, b: number, k: number) => {
    const key = a < b ? `${a},${b},${k}` : `${b},${a},${k}`, had = made.get(key);
    if (had !== undefined) return had;
    const t = (k - s[a]) / (s[b] - s[a]), id = s.length;
    data.forEach((d, j) => { for (let c = 0; c < sizes[j]; c++) d.push(d[a * sizes[j] + c] + (d[b * sizes[j] + c] - d[a * sizes[j] + c]) * t); });
    s.push(k);
    made.set(key, id);
    return id;
  };
  const clip = (q: number[], k: number, sign: number) => {
    const out: number[] = [];
    for (let i = 0; i < q.length; i++) {
      const a = q[i], b = q[(i + 1) % q.length], da = (s[a] - k) * sign, db = (s[b] - k) * sign;
      if (da >= 0) out.push(a);
      if ((da > 0 && db < 0) || (da < 0 && db > 0)) out.push(split(a, b, k));
    }
    return out;
  };
  const emit = (q: number[]) => { for (let i = 1; i + 1 < q.length; i++) idx.push(q[0], q[i], q[i + 1]); };
  for (let t = 0; t + 2 < count; t += 3) {
    let q = [corner(t), corner(t + 1), corner(t + 2)];
    if (crosses(q[0], q[1], q[2])) for (let k = 0; k <= CUTS && q.length > 2; k++) {
      if (!q.some((i) => s[i] < k - 0.02) || !q.some((i) => s[i] > k + 0.02)) continue;
      emit(clip(q, k, -1));
      q = clip(q, k, 1);
    }
    emit(q);
  }
  const out = new THREE.BufferGeometry();
  names.forEach((k, j) => out.setAttribute(k, new THREE.Float32BufferAttribute(data[j], sizes[j])));
  out.setIndex(idx);
  out.userData = { ...g.userData };
  out.computeBoundingBox();
  mesh.geometry = out;
}
