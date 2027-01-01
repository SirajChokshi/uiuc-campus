import type { Body } from '../body.ts';
import { PARTS, bit } from '../looks.ts';
import { buildMesh, type MeshData, type Shape } from '../mesh.ts';
import { thin } from './simplify.ts';

const SMALL = bit('glasses') | bit('badge');

export function leanMesh(S: Shape, b: Body): MeshData {
  const n = b.meta.count, attrs = new Float32Array(n * 5);
  for (let i = 0; i < n; i++) attrs.set([b.nrm[i * 3], b.nrm[i * 3 + 1], b.nrm[i * 3 + 2], b.mask[i * 4] / 255, b.mask[i * 4 + 1] / 255], i * 5);
  const body = thin(Uint32Array.from(b.lods[0]), Float32Array.from(b.pos), attrs, [0.3, 0.3, 0.3, 0.5, 0.5], 5000);
  const d = buildMesh(S, 0, false, { q: 0.6, body });
  const index: number[] = [];
  for (const p of d.parts) {
    const start = index.length;
    if (!p.part || !(bit(PARTS[p.part - 1]) & SMALL)) for (let i = p.start; i < p.start + p.count; i++) index.push(d.index[i]);
    p.start = start; p.count = index.length - start;
  }
  d.index = index;
  return d;
}
