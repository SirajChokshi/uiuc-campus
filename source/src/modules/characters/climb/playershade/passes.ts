import * as THREE from 'three/webgpu';
import { flat, type Attr } from '../../surface-read.ts';
import { SHELL, TUFT } from './hair-flow.ts';
import { strandsOf } from './hair-strands.ts';

const LOOSE = 1.8;
const SOLID = 0.9;
const GRID = 256;

type Cover = { w: number; h: number; low: Float32Array; flip: boolean };

function least(px: ArrayLike<number>, W: number, H: number, flip: boolean, also?: (x: number, y: number) => number): Cover {
  const k = Math.min(1, GRID / Math.max(W, H)), w = Math.max(1, Math.round(W * k)), h = Math.max(1, Math.round(H * k));
  const cell = new Float32Array(w * h).fill(1);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const c = Math.min(h - 1, Math.floor((y * h) / H)) * w + Math.min(w - 1, Math.floor((x * w) / W));
    cell[c] = Math.min(cell[c], px[(y * W + x) * 4 + 3] / 255);
  }
  const low = new Float32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let m = also ? also((x + 0.5) / w, (y + 0.5) / h) : 1;
    for (let j = Math.max(0, y - 2); j <= Math.min(h - 1, y + 2); j++) for (let i = Math.max(0, x - 2); i <= Math.min(w - 1, x + 2); i++) m = Math.min(m, cell[j * w + i]);
    low[y * w + x] = m;
  }
  return { w, h, low, flip };
}

function coverOf(map: THREE.Texture | null, strands: THREE.DataTexture | null): Cover | null {
  const img = (map?.source?.data ?? map?.image) as (CanvasImageSource & { width: number; height: number }) | undefined;
  if (!map || !img?.width || !img.height || typeof document === 'undefined' || (map as THREE.CompressedTexture).isCompressedTexture) return null;
  try {
    const k = Math.min(1, 1024 / Math.max(img.width, img.height)), W = Math.max(1, Math.round(img.width * k)), H = Math.max(1, Math.round(img.height * k));
    const c = document.createElement('canvas'); c.width = W; c.height = H;
    const g = c.getContext('2d', { willReadFrequently: true });
    if (!g) return null;
    g.drawImage(img, 0, 0, W, H);
    const s = strands?.image as { data: Uint8Array; width: number; height: number } | undefined;
    const also = s && ((u: number, v: number) => {
      let m = 255;
      for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) {
        const x = Math.min(s.width - 1, Math.max(0, Math.floor(u * s.width) + i * 2)), y = Math.min(s.height - 1, Math.max(0, Math.floor(v * s.height) + j * 2));
        m = Math.min(m, s.data[(y * s.width + x) * 4 + 3]);
      }
      return m / 255;
    });
    return least(g.getImageData(0, 0, W, H).data, W, H, map.flipY, also || undefined);
  } catch { return null; }
}

export function splitHair(g: THREE.BufferGeometry, cover: Cover | null) {
  const I = g.index!.array as Uint16Array | Uint32Array, S = flat(g.attributes.aSurf as Attr, 4), U = flat(g.attributes.uv as Attr, 2);
  const len = (i: number) => Math.hypot(S[i * 4], S[i * 4 + 1], S[i * 4 + 2]);
  let core = I.length;
  while (core >= 3 && len(I[core - 3]) > LOOSE) core -= 3;
  const edge: number[] = [];
  for (let t = 0; t + 2 < core; t += 3) {
    const a = I[t], b = I[t + 1], c = I[t + 2];
    if (cover && [a, b, c].every((i) => len(i) > (TUFT + SHELL) / 2)) {
      const us = [a, b, c].map((i) => U[i * 2] * cover.w), vs = [a, b, c].map((i) => (cover.flip ? 1 - U[i * 2 + 1] : U[i * 2 + 1]) * cover.h);
      const x0 = Math.max(0, Math.floor(Math.min(...us))), x1 = Math.min(cover.w - 1, Math.floor(Math.max(...us)));
      const y0 = Math.max(0, Math.floor(Math.min(...vs))), y1 = Math.min(cover.h - 1, Math.floor(Math.max(...vs)));
      let solid = x0 <= x1 && y0 <= y1;
      for (let y = y0; y <= y1 && solid; y++) for (let x = x0; x <= x1; x++) if (cover.low[y * cover.w + x] < SOLID) { solid = false; break; }
      if (solid) continue;
    }
    edge.push(a, b, c);
  }
  for (let t = core; t < I.length; t++) edge.push(I[t]);
  return { core, edge: I instanceof Uint16Array ? Uint16Array.from(edge) : Uint32Array.from(edge) };
}

export function edgePass(g: THREE.BufferGeometry, map: THREE.Texture | null): THREE.BufferGeometry {
  if (!g.index || g.groups.length || !g.attributes.aSurf || !g.attributes.uv) return g;
  const strands = strandsOf(g);
  if (!strands) return g;
  const { core, edge } = splitHair(g, coverOf(map, strands));
  if (!edge.length || !core) return g;
  const e = new THREE.BufferGeometry();
  e.attributes = g.attributes; e.userData = g.userData;
  e.setIndex(new THREE.BufferAttribute(edge, 1));
  e.boundingSphere = g.boundingSphere; e.boundingBox = g.boundingBox; e.name = g.name;
  g.setDrawRange(0, core);
  g.userData.shell = true;
  g.addEventListener('dispose', () => { const lent = e.attributes; e.attributes = {}; e.dispose(); e.index?.dispose(); e.attributes = lent; });
  return e;
}
