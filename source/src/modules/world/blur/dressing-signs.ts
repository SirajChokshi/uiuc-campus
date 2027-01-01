import type * as THREE from 'three/webgpu';
import type { Quality } from '../../../core/types.ts';

export interface Sheet {
  scale: number;
  w: number; h: number;
  keep: number;
}

const ROOM: Partial<Record<Quality, number>> = { high: 5e6, ultra: 6e6 };
const EDGE = 4096;

export function sheetFor(q: Quality, w: number, h: number, used: number, was: number, want: number): Sheet {
  const room = ROOM[q];
  if (!room) return { scale: was, w: w * was, h: h * was, keep: 1 };
  const rows = Math.min(h, Math.max(1, used));
  const scale = Math.max(was, Math.min(want, EDGE / w, EDGE / rows, Math.sqrt(room / (w * rows))));
  const H = Math.ceil(rows * scale);
  return { scale, w: Math.round(w * scale), h: H, keep: H / (h * scale) };
}

export function fitSheet<X extends THREE.Texture>(t: X, s: Sheet): X {
  if (s.keep < 1) { t.repeat.set(1, 1 / s.keep); t.offset.set(0, 1 - 1 / s.keep); t.updateMatrix(); }
  return t;
}
