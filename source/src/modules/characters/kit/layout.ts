import type * as THREE from 'three/webgpu';
import type { Slot } from './format.ts';

export interface Range {
  slot: Slot; name: string;
  v: number; vn: number;
  i: number; n: number;
}

export interface Layout {
  ranges: Range[];
  layers: number[][];
}

const layouts = new WeakMap<THREE.BufferGeometry, Layout>();
export const layoutOf = (g: THREE.BufferGeometry | undefined) => (g && layouts.get(g)) || null;
export const setLayout = (g: THREE.BufferGeometry, l: Layout) => { layouts.set(g, l); };

export function pick(all: ArrayLike<number>, l: Layout, which: readonly number[]): Uint32Array {
  let n = 0;
  for (const r of which) n += l.ranges[r].n;
  const out = new Uint32Array(n);
  let o = 0;
  for (const r of which) {
    const { i, n: c } = l.ranges[r];
    for (let k = 0; k < c; k++) out[o++] = all[i + k];
  }
  return out;
}

export function layersOf(ranges: Range[], first: (r: Range) => boolean): number[][] {
  const by = new Map<Slot, string[]>();
  for (const r of ranges) {
    const names = by.get(r.slot) ?? [];
    if (!names.includes(r.name)) { if (first(r)) names.unshift(r.name); else names.push(r.name); }
    by.set(r.slot, names);
  }
  for (const [s, names] of by) if (!ranges.some((r) => r.slot === s && first(r))) names.unshift('');
  const count = Math.max(1, ...[...by.values()].map((n) => n.length));
  return Array.from({ length: count }, (_, k) => ranges.flatMap((r, i) => {
    const names = by.get(r.slot)!;
    return names[k < names.length ? k : 0] === r.name ? [i] : [];
  }));
}
