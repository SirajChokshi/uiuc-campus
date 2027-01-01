import type { CellBuckets } from '../../../core/geo-index.ts';

export const narrow = (a: Int32Array, count: number): Int32Array | Uint16Array => (count <= 65536 ? new Uint16Array(a.length) : a);

export function narrowList(b: CellBuckets | undefined, count: number) {
  if (b && count <= 65536) (b as { list: Int32Array | Uint16Array }).list = Uint16Array.from(b.list);
  return b;
}
