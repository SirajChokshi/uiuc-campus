import type * as THREE from 'three';
import { L, RIG } from '../../mesh.ts';
import { packSpot, SPOTS } from './code.ts';
import type { Model, Part } from '../../model.ts';
import type { Spec } from '../../specs.ts';

const S = 19;
const verts = (q: Part) => {
  const b = (q.geo?.attributes.position as THREE.InterleavedBufferAttribute | undefined)?.data;
  return b && b.stride === S && b.array?.length ? (b.array as Float32Array) : null;
};
const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));

export interface Lens { x: number; y: number; z: number; size: number }
export interface Fit {
  rigged: boolean;
  fy: number; fz: number; ry: number; rz: number; r: number;
  axis: number; rake: number;
  crown: number; head: number;
  barY: number; barZ: number;
  lamps: [Lens | null, Lens | null];
  spots: Float32Array;
  packed: Float32Array;
}

const known = new WeakMap<readonly Part[], Fit>();

export function fitOf(m: Model | undefined, s: Spec, parts: readonly Part[] | undefined): Fit {
  const had = parts && known.get(parts);
  if (had) return had;
  const f = measure(m, s, parts ?? []);
  if (parts) known.set(parts, f);
  return f;
}

function measure(m: Model | undefined, s: Spec, parts: readonly Part[]): Fit {
  const F = m?.wheels?.find((w) => w.front), R = m?.wheels?.find((w) => !w.front);
  const r0 = clamp(m?.wheelR || s.r || 0.3, 0.08, 0.5);
  const fy = F?.y || r0, fz = F?.z ?? s.axles?.[0] ?? -0.55, ry = R?.y || r0, rz = R?.z ?? s.axles?.[1] ?? 0.55;
  const rake = m?.rake || 0, axis = fz + (m?.forkShift || 0), slope = Math.tan(rake);
  const o = m?.surface ?? [0, 0.9, 0.2], h = m?.fit?.hand;
  let barY = h ? h[1] + o[1] : 1.05, barZ = h ? h[2] + o[2] : axis + (barY - fy) * slope + 0.1;

  let wheels = 0, fork = 0, reach = 0, top = 0;
  const box = () => [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
  const boxes = [box(), box()];
  const on = new Uint8Array(100);
  for (const q of parts) {
    const b = verts(q);
    if (!b || q.glass) continue;
    for (let i = 0; i < b.length; i += S) {
      const x = b[i], y = b[i + 1], z = b[i + 2], code = b[i + 18], ch = b[i + 12];
      if (y > top) top = y;
      if (ch === L.head || ch === L.tail || ch === L.brake) {
        const B = boxes[ch === L.head ? 0 : 1];
        for (let k = 0; k < 3; k++) { if (b[i + k] < B[k]) B[k] = b[i + k]; if (b[i + k] > B[k + 3]) B[k + 3] = b[i + k]; }
      }
      if (code === RIG.steerRoll) { wheels++; const d = Math.hypot(y - fy, z - fz); if (d > reach) reach = d; }
      else if (code === RIG.steer) { fork++; }
      else if (code === RIG.fixed) {
        const ax = Math.abs(x);
        if (ax < 0.05 && Math.abs(z - (axis + (y - fy) * slope)) < 0.06) { const k = Math.floor(y / 0.02); if (k >= 0 && k < 100) on[k] = 1; }
      }
    }
  }
  const r = wheels ? clamp(reach, 0.08, 0.5) : r0, rigged = wheels > 0 && fork > 0;
  if (!h && top > 0.6) barY = top - 0.04;
  let crown = fy + r + 0.02, head = crown + 0.16;
  if (rigged) {
    let lo = -1, hi = -1;
    for (let k = Math.floor((fy + r * 0.8) / 0.02); k < Math.min(100, barY / 0.02); k++) if (on[k]) { if (lo < 0) lo = k; hi = k; }
    if (lo >= 0) { crown = lo * 0.02; head = hi * 0.02 + 0.02; }
  }
  crown = clamp(crown, fy + r * 0.75, Math.max(fy + r * 0.8, barY - 0.2));
  head = clamp(head, crown + 0.06, Math.max(crown + 0.08, barY - 0.08));
  const lens = (B: number[]): Lens | null => (B[0] > B[3] ? null : { x: (B[0] + B[3]) / 2, y: (B[1] + B[4]) / 2, z: (B[2] + B[5]) / 2, size: clamp(Math.max(B[3] - B[0], B[4] - B[1]) / 2, 0.015, 0.2) });
  const spots = contacts(parts, fy, fz, ry, rz, r, barY, barZ), packed = new Float32Array(8);
  for (let i = 0; i < SPOTS; i++) packed[i] = packSpot(spots[i * 3], spots[i * 3 + 1], spots[i * 3 + 2]);
  return { spots, packed, rigged, fy, fz, ry, rz, r, axis, rake, crown, head, barY, barZ, lamps: [lens(boxes[0]), lens(boxes[1])] };
}

function contacts(parts: readonly Part[], fy: number, fz: number, ry: number, rz: number, r: number, barY: number, barZ: number) {
  const N = 16, M = 12, z0 = fz - r - 0.1, len = rz - fz + 2 * r + 0.2, tall = 1.5;
  const best = new Float32Array(N * M * 3);
  for (const q of parts) {
    const b = verts(q);
    if (!b || q.glass) continue;
    for (let i = 0; i < b.length; i += S) {
      const ax = Math.abs(b[i]);
      if (ax < 0.015 || b[i + 12] > 0 || Math.abs(b[i + 3]) < 0.4) continue;
      const c = Math.floor(((b[i + 2] - z0) / len) * N), w = Math.floor((b[i + 1] / tall) * M);
      if (c < 0 || c >= N || w < 0 || w >= M) continue;
      const k = (w * N + c) * 3;
      if (ax > best[k]) { best[k] = ax; best[k + 1] = b[i + 1]; best[k + 2] = b[i + 2]; }
    }
  }
  const out = new Float32Array(SPOTS * 3);
  let n = 0;
  for (; n < SPOTS; n++) {
    let pick = -1, top = 0;
    for (let k = 0; k < best.length; k += 3) {
      const ax = best[k];
      if (ax <= 0) continue;
      let score = ax - 0.06 * best[k + 1];
      for (let j = 0; j < n; j++) if (Math.hypot(best[k + 1] - out[j * 3 + 1], best[k + 2] - out[j * 3 + 2]) < 0.3) { score = -1; break; }
      if (score > top) { top = score; pick = k; }
    }
    if (pick < 0) break;
    out.set([best[pick], best[pick + 1], best[pick + 2]], n * 3);
  }
  if (!n) out.set([0.3, barY, barZ, 0.05, fy, fz, 0.05, ry, rz]);
  return out;
}
