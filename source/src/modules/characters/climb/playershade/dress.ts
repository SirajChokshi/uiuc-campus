import * as THREE from 'three/webgpu';
import type { EyeFrame } from '../../eyes.ts';
import { HEAD, type Rig } from '../../rig.ts';
import { CARD } from '../../spec.ts';
import { at, flat, pixels, triangles, type Attr } from '../../surface-read.ts';
import { mendEyes } from './optics.ts';
import { formFace } from '../shade/face-form.ts';
import { skinTone } from '../shade/complexion.ts';
import { followStrands } from './hair-flow.ts';
import { bakeStrands } from './hair-strands.ts';

const clamp = THREE.MathUtils.clamp;

export const LIFE = 'skin_life';

export function lifeOf(m: { userData?: Record<string, unknown> } | null | undefined): number {
  const v = m?.userData?.[LIFE];
  return typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.min(1, v) : 0;
}

export function shareLife(parts: { geo: { userData: Record<string, unknown> }; mat: { userData?: Record<string, unknown> } }[]) {
  const k = Math.max(0, ...parts.map((p) => lifeOf(p.mat)));
  if (k > 0) for (const p of parts) p.geo.userData.skinLife = k;
}

export function dressFaces(parts: { geo: THREE.BufferGeometry; mat: THREE.MeshStandardMaterial }[], eyes: (EyeFrame | null)[], rig: Rig) {
  const face = formFace(parts, eyes, rig);
  const tone = skinTone(parts, face.nose);
  for (const p of parts) { p.geo.userData.face = face; p.geo.userData.skinTone = tone; mendEyes(p.geo); }
}

export function dressHair(geo: THREE.BufferGeometry, mat: THREE.MeshStandardMaterial, rig: Rig, given: Attr | undefined, eyes: (EyeFrame | null)[]) {
  if (!given) return;
  const out = geo.attributes.aSurf.array as Float32Array, n = out.length / 4;
  const head = rig.rest[HEAD], seen = eyes.filter((e): e is EyeFrame => !!e);
  const shift = (e: number, base: number) => (seen.length ? clamp(e - base, -0.06, 0.06) : 0);
  const dy = seen.length ? shift(seen[0].c.y, head.y + 0.04) : 0, dz = seen.length ? shift(seen[0].c.z - seen[0].r, head.z - 0.09) : 0;
  const skull = new THREE.Vector3(0, head.y + 0.045 + dy, head.z - 0.02 + dz);
  for (let i = 0; i < n; i++) if (Math.round((given.getX(i) * 255) / 32) * 32 === CARD.infer) {
    if (followStrands(geo, mat, given, skull)) bakeStrands(geo, mat.map, mat.userData?.soft_edges === true && !geo.userData.fringe);
    return;
  }
  deepen(flat(geo.attributes.position as Attr, 3), out, skull);
  if (geo.userData.hairLook || !geo.attributes.uv) return;
  const tex = pixels(mat.map);
  if (tex) geo.userData.hairLook = measure(tex, flat(geo.attributes.uv as Attr, 2), triangles(geo), Math.min(mat.alphaTest || 0.4, 0.4));
}

function deepen(P: Float32Array, out: Float32Array, c: THREE.Vector3) {
  const n = P.length / 3;
  let lo = 1, hi = 0;
  for (let i = 0; i < n; i++) if (out[i * 4] || out[i * 4 + 1] || out[i * 4 + 2]) { lo = Math.min(lo, out[i * 4 + 3]); hi = Math.max(hi, out[i * 4 + 3]); }
  if (hi - lo > 0.08 || hi === 0) return;
  const reach = new Float32Array(16 * 64), p = new THREE.Vector3();
  const cell = () => (Math.floor(((Math.atan2(p.z, p.x) + Math.PI) / (2 * Math.PI)) * 16) % 16) * 64 + clamp(Math.floor((p.y + 0.8) * 50), 0, 63);
  const rad = () => Math.hypot(p.x, Math.max(p.y, 0), p.z);
  for (let i = 0; i < n; i++) { if (!out[i * 4] && !out[i * 4 + 1] && !out[i * 4 + 2]) continue; p.fromArray(P, i * 3).sub(c); const k = cell(); reach[k] = Math.max(reach[k], rad()); }
  for (let i = 0; i < n; i++) { if (!out[i * 4] && !out[i * 4 + 1] && !out[i * 4 + 2]) continue; p.fromArray(P, i * 3).sub(c); out[i * 4 + 3] *= clamp(1 - (reach[cell()] - rad()) * 12, 0.65, 1); }
}

function measure(tex: Uint8ClampedArray, U: Float32Array, idx: ArrayLike<number>, cut: number) {
  let sum = 0, n = 0, part = 0, all = 0;
  const step = 3 * Math.max(1, Math.floor(idx.length / 6000)), lin = (x: number) => (x / 255) ** 2.2;
  for (let t = 0; t + 2 < idx.length; t += step) {
    const i = idx[t], j = idx[t + 1], k = idx[t + 2];
    for (const [a, b] of [[1 / 3, 1 / 3], [0.6, 0.2], [0.2, 0.6], [0.2, 0.2]]) {
      const q = at(U[i * 2] * a + U[j * 2] * b + U[k * 2] * (1 - a - b), U[i * 2 + 1] * a + U[j * 2 + 1] * b + U[k * 2 + 1] * (1 - a - b)), al = tex[q + 3] / 255;
      all++;
      if (al > 0.04 && al < 0.9) part++;
      if (al > cut) { sum += 0.2126 * lin(tex[q]) + 0.7152 * lin(tex[q + 1]) + 0.0722 * lin(tex[q + 2]); n++; }
    }
  }
  return n ? { mean: Math.max(sum / n, 0.002), fill: clamp(0.14 + (part / Math.max(all, 1)) * 0.2, 0.14, 0.26) } : undefined;
}
