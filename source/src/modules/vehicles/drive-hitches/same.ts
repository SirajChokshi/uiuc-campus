import type { InterleavedBufferAttribute } from 'three';
import type { Part } from '../model.ts';

const stamps = new WeakMap<object, number>();
const bufOf = (p: Part) => (p.geo.attributes.position as InterleavedBufferAttribute | undefined)?.data;

export function stamp(p: Part) { const b = bufOf(p); if (b) stamps.set(b, (stamps.get(b) ?? 0) + 1); }

export function stampsOf(parts: Part[] | null) {
  let n = 0;
  if (parts) for (let i = 0; i < parts.length; i++) { const b = bufOf(parts[i]); if (b) n += stamps.get(b) ?? 0; }
  return n;
}

export interface Basis { boxes: number[]; stamps: number }

export const basisOf = (parts: Part[], boxes: number[]): Basis => ({ boxes, stamps: stampsOf(parts) });

export function sameBasis(a: Basis | null, parts: Part[], boxes: number[]) {
  if (!a || a.boxes.length !== boxes.length || a.stamps !== stampsOf(parts)) return false;
  for (let i = 0; i < boxes.length; i++) if (a.boxes[i] !== boxes[i]) return false;
  return true;
}
