import { chain } from '../../core/bc7.ts';
import { encodeFast } from '../../core/blocks-fast.ts';
import type { Mip } from './pixels.ts';

export function encodeBlocks(l: Mip[], srgb: boolean): Mip[] | undefined {
  const { data, width, height } = l[0];
  if (width < 64 || height < 64 || width % 4 || height % 4) return undefined;
  try { return encodeFast(l.length > 1 ? l : chain(data, width, height, srgb), !srgb); } catch { return undefined; }
}
