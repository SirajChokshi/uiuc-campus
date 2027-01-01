
import * as THREE from 'three/webgpu';
import type { Quality } from '../../../core/types.ts';
import { writeFloats } from '../bake.ts';

type Attr = THREE.BufferAttribute | THREE.InterleavedBufferAttribute;
interface Mip { data: Uint8Array; width: number; height: number }

export const TRIM = {
  pixels: { low: 700, medium: 850, high: 1050, ultra: 1500 } as Record<Quality, number>,
  nearest: 10,
  ignore: 0.02,
  least: 64,
};

export type Sight = (source: object) => number;

const SLOTS = ['map', 'emissiveMap', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap'];
const MOST = 4000;

function floats(a: Attr, n: number) {
  const b = a as THREE.BufferAttribute;
  if (b.isBufferAttribute && b.array instanceof Float32Array && b.itemSize === n) return b.array;
  const out = new Float32Array(a.count * n);
  writeFloats(a, n, out, 0);
  return out;
}

export function density(meshes: readonly THREE.Mesh[], channel: number): number {
  const seen: number[] = [];
  let all = 0;
  for (const o of meshes) {
    const g = o.geometry, p = g?.attributes.position, uv = g?.attributes[channel ? `uv${channel}` : 'uv'];
    if (!p || !uv) return 0;
    const P = floats(p, 3), U = floats(uv, 2), I = g.index?.array, tris = Math.floor((I ? I.length : p.count) / 3);
    const k = Math.min(Math.abs(o.scale.x), Math.abs(o.scale.y), Math.abs(o.scale.z)) || 1;
    const step = Math.max(1, Math.floor(tris / MOST));
    for (let t = 0; t < tris; t += step) {
      const i = I ? I[t * 3] : t * 3, j = I ? I[t * 3 + 1] : t * 3 + 1, l = I ? I[t * 3 + 2] : t * 3 + 2;
      const x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2];
      const ax = P[j * 3] - x, ay = P[j * 3 + 1] - y, az = P[j * 3 + 2] - z, bx = P[l * 3] - x, by = P[l * 3 + 1] - y, bz = P[l * 3 + 2] - z;
      const cx = ay * bz - az * by, cy = az * bx - ax * bz, cz = ax * by - ay * bx, twice = Math.sqrt(cx * cx + cy * cy + cz * cz);
      const la = Math.sqrt(ax * ax + ay * ay + az * az);
      if (!(twice > 1e-8) || !(la > 0)) continue;
      const ex = (ax * bx + ay * by + az * bz) / la, ey = twice / la;
      const u = U[i * 2], v = U[i * 2 + 1];
      const du1 = U[j * 2] - u, dv1 = U[j * 2 + 1] - v, du2 = U[l * 2] - u, dv2 = U[l * 2 + 1] - v;
      const m00 = du1 / la, m10 = dv1 / la, m01 = (du2 - m00 * ex) / ey, m11 = (dv2 - m10 * ex) / ey;
      const s = m00 * m00 + m01 * m01 + m10 * m10 + m11 * m11, det = m00 * m11 - m01 * m10;
      const d = Math.sqrt((s + Math.sqrt(Math.max(0, s * s - 4 * det * det))) / 2) / k;
      if (!Number.isFinite(d)) return 0;
      const w = twice * k * k * step;
      seen.push(d, w); all += w;
    }
  }
  if (!(all > 0)) return 0;
  const order = Array.from({ length: seen.length / 2 }, (_, i) => i * 2).sort((a, b) => seen[b] - seen[a]);
  let left = all * TRIM.ignore;
  for (const i of order) if ((left -= seen[i + 1]) <= 0) return seen[i];
  return seen[order[order.length - 1]];
}

export function sightOf(root: THREE.Object3D, mats: Iterable<THREE.Material>, q: Quality, reach: number): Sight | undefined {
  const px = TRIM.pixels[q];
  if (!px || !(reach > 0)) return undefined;
  const need = px / TRIM.nearest;
  const by = new Map<THREE.Material, THREE.Mesh[] | null>();
  for (const c of root.children as THREE.InstancedMesh[]) {
    if (!c.isMesh || Array.isArray(c.material)) continue;
    const l = by.get(c.material);
    if (c.isInstancedMesh || l === null) by.set(c.material, null);
    else if (l) l.push(c); else by.set(c.material, [c]);
  }
  const most = new Map<object, number>(), known = new Map<THREE.Material, Map<number, number>>();
  for (const m of mats) {
    const rec = m as unknown as Record<string, THREE.Texture | null>, meshes = by.get(m);
    for (const key in rec) {
      const t = rec[key];
      if (!t?.isTexture) continue;
      const was = most.get(t.source) ?? 0;
      if (was === Infinity) continue;
      if (!meshes || !SLOTS.includes(key)) { most.set(t.source, Infinity); continue; }
      let d = known.get(m);
      if (!d) known.set(m, (d = new Map()));
      let r = d.get(t.channel);
      if (r === undefined) d.set(t.channel, (r = density(meshes, t.channel)));
      most.set(t.source, r > 0 ? Math.max(was, r) : Infinity);
    }
  }
  return (source) => { const r = most.get(source); return r && r < Infinity ? need / r : 0; };
}

export function surplus(w: number, h: number, edge: number) {
  let n = 0;
  if (!(edge > 0)) return 0;
  for (;;) {
    const W = w >> (n + 1), H = h >> (n + 1);
    if (Math.max(W, H) < edge || Math.min(W, H) < TRIM.least || W % 4 || H % 4) return n;
    n++;
  }
}

const whole = new WeakMap<object, number>();
export const untrimmed = (t: THREE.Texture) => whole.get(t.source);

export function tail<M extends Mip>(mips: M[], n: number): M[] {
  return n > 0 && n < mips.length && mips[n].width === mips[0].width >> n ? mips.slice(n) : mips;
}
export function noteTrim(t: THREE.Texture, w: number, h: number) { whole.set(t.source, Math.sqrt(w * h)); }
