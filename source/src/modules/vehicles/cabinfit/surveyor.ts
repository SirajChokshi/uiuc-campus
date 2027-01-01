import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import type { CabinSpace } from '../../characters/api.ts';
import type { Part } from '../model.ts';
import { measure, merge, type Hints, type SeatSpot } from './measure.ts';

export interface Shape { pos: Float32Array; index: Uint16Array | Uint32Array; glass: boolean;
  coded?: Coded }
export interface Coded { blocks: Uint8Array[]; block: number; stride: number; count: number }
export type Question =
  | { level: number; shapes: Shape[] }
  | { drop: number }
  | { level: number; spot: SeatSpot; index: number; hints: Hints; had?: CabinSpace };
export interface Reply { space: CabinSpace | null; ms: number }

export const decoderReady = Promise.resolve(MeshoptDecoder.ready).catch(() => {});

export function unpackPositions({ blocks, block, stride, count }: Coded) {
  const pos = new Float32Array(count * 3), f = new Float32Array(block * stride), bytes = new Uint8Array(f.buffer);
  blocks.forEach((b, i) => {
    const from = i * block, n = Math.min(block, count - from);
    MeshoptDecoder.decodeVertexBuffer(bytes, n, stride * 4, b);
    for (let k = from * 3, o = 0, e = (from + n) * 3; k < e; k += 3, o += stride) { pos[k] = f[o]; pos[k + 1] = f[o + 1]; pos[k + 2] = f[o + 2]; }
  });
  return pos;
}

export class Surveyor {
  private levels = new Map<number, Part[]>();
  ask(q: Question): Reply | null {
    if ('shapes' in q) {
      try { for (const s of q.shapes) if (s.coded) s.pos = unpackPositions(s.coded); } catch { return null; }
      this.levels.set(q.level, q.shapes.map((s) => ({ glass: s.glass, geo: { attributes: { position: { array: s.pos, count: s.pos.length / 3 } }, index: { array: s.index } } }) as unknown as Part));
      return null;
    }
    if ('drop' in q) { this.levels.delete(q.drop); return null; }
    const t = performance.now(), parts = this.levels.get(q.level);
    try {
      const now = parts ? measure(parts, q.spot, q.index, q.hints) : null;
      return { space: now && q.had ? merge(q.had, now) : now, ms: performance.now() - t };
    } catch { return { space: null, ms: performance.now() - t }; }
  }
}

export const buffersOf = (c: CabinSpace | null | undefined): ArrayBuffer[] =>
  c ? [...new Set([...[c.top, c.bottom, c.left, c.right, c.front, c.back].map((g) => g.d.buffer as ArrayBuffer), ...(c.lining ? [c.lining.d.buffer as ArrayBuffer] : []), ...buffersOf(c.spare)])] : [];
