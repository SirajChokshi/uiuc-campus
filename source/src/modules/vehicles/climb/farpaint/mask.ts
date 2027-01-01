import type * as THREE from 'three';
import { linearLevels, STRIDE } from '../../compiled.ts';
import { RIG } from '../../mesh.ts';
import type { Part } from '../../model.ts';



const CELL = 0.12;
const key = (x: number, y: number, z: number) => `${Math.floor(x / CELL)},${Math.floor(y / CELL)},${Math.floor(z / CELL)}`;
const bufOf = (p: Part) => (p.geo.attributes.position as THREE.InterleavedBufferAttribute).data.array as Float32Array;
const top = (r: number, g: number, b: number) => Math.max(r, g, b);

function paintedCells(parts: Part[]) {
  const cells = new Set<string>();
  for (const p of parts) {
    if (p.glass || !p.geo.index) continue;
    const b = bufOf(p), I = p.geo.index.array;
    for (let t = 0; t < I.length; t += 3) {
      const a = I[t] * STRIDE, c = I[t + 1] * STRIDE, d = I[t + 2] * STRIDE;
      if (b[a + 11] < 1.5) continue;
      const n = Math.min(8, Math.ceil(Math.max(Math.hypot(b[c] - b[a], b[c + 1] - b[a + 1], b[c + 2] - b[a + 2]), Math.hypot(b[d] - b[a], b[d + 1] - b[a + 1], b[d + 2] - b[a + 2])) / CELL));
      for (let i = 0; i <= n; i++) for (let j = 0; i + j <= n; j++) {
        const u = i / (n || 1), v = j / (n || 1), w = 1 - u - v;
        cells.add(key(b[a] * w + b[c] * u + b[d] * v, b[a + 1] * w + b[c + 1] * u + b[d + 1] * v, b[a + 2] * w + b[c + 2] * u + b[d + 2] * v));
      }
    }
  }
  return cells;
}

function near(cells: Set<string>, x: number, y: number, z: number) {
  for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (let k = -1; k <= 1; k++) if (cells.has(key(x + i * CELL, y + j * CELL, z + k * CELL))) return true;
  return false;
}

export function shareOf(r: number, g: number, b: number, swatch: THREE.Color) {
  const s = top(swatch.r, swatch.g, swatch.b), c = top(r, g, b);
  if (c < 0.02 || s < 0.02) return 0;
  const off = Math.max(Math.abs(r / c - swatch.r / s), Math.abs(g / c - swatch.g / s), Math.abs(b / c - swatch.b / s));
  const k = c / s;
  return off < 0.18 && k > 0.15 && k < 1.6 ? Math.min(1, k) : 0;
}

export function restorePaint(far: Part[], mid: Part[], swatch: THREE.Color, read: (t: THREE.Texture) => { raw: ArrayLike<number>; side: number } | null): number {
  if ((top(swatch.r, swatch.g, swatch.b) - Math.min(swatch.r, swatch.g, swatch.b)) / top(swatch.r, swatch.g, swatch.b) < 0.35) return 0;
  const cells = paintedCells(mid);
  if (!cells.size) return 0;
  let n = 0;
  for (const p of far) {
    if (p.glass) continue;
    const tex = p.skin ? read(p.skin.map) : null;
    if (p.skin && !tex) continue;
    const b = bufOf(p), lin = linearLevels(), count = b.length / STRIDE;
    const seen = new Float32Array(count * 3), hits = new Float32Array(count);
    if (tex) {
      const I = p.geo.index!.array;
      const at = (u: number, v: number) => (Math.min(tex.side - 1, Math.floor((v - Math.floor(v)) * tex.side)) * tex.side + Math.min(tex.side - 1, Math.floor((u - Math.floor(u)) * tex.side))) * 4;
      for (let t = 0; t < I.length; t += 3) for (let j = 0; j < 3; j++) {
        const i = I[t + j], o = i * STRIDE;
        let u = b[o + 13] * 0.7, v = b[o + 14] * 0.7;
        for (let k = 1; k < 3; k++) { const q = I[t + ((j + k) % 3)] * STRIDE; u += b[q + 13] * 0.15; v += b[q + 14] * 0.15; }
        const q = at(u, v);
        if (tex.raw[q + 3] < 100) continue;
        for (let c = 0; c < 3; c++) seen[i * 3 + c] += lin[tex.raw[q + c]] * b[o + 6 + c];
        hits[i]++;
      }
    }
    const s = [swatch.r, swatch.g, swatch.b];
    for (let i = 0, o = 0; i < count; i++, o += STRIDE) {
      if (b[o + 12] !== 0 || b[o + 11] >= 1.5 || b[o + 18] === RIG.roll || b[o + 18] === RIG.steerRoll) continue;
      const r = tex ? seen[i * 3] / (hits[i] || 1) : b[o + 6], g = tex ? seen[i * 3 + 1] / (hits[i] || 1) : b[o + 7], bl = tex ? seen[i * 3 + 2] / (hits[i] || 1) : b[o + 8];
      const k = shareOf(r, g, bl, swatch);
      if (!k || !near(cells, b[o], b[o + 1], b[o + 2])) continue;
      const c = [r, g, bl];
      for (let j = 0; j < 3; j++) {
        const neutral = s[j] > 0.1 ? Math.min(1, c[j] / s[j], k * 1.2) : k;
        b[o + 6 + j] = tex ? (b[o + 6 + j] * neutral) / Math.max(c[j], 0.01) : neutral;
      }
      b[o + 11] = 2.99;
      n++;
    }
  }
  return n;
}
