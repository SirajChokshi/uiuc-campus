import type { AssetEntry } from '../../core/assets.ts';
import { colliderOf } from './build-props.ts';
import type { Solid } from './library.ts';
import type { Item } from './props.ts';

export const LOWEST = 0.4;
const SHORT_LAMP = 2;
const STUB = 1;

export function fitted(it: Item, e: AssetEntry, ky = 1): Solid[] | undefined {
  const size = e.scale?.size_m?.[1];
  if (!size) return undefined;
  const top = size * ky;
  if (it.kind === 'bike_rack') return top < LOWEST ? [] : undefined;
  if ((it.kind === 'post_lamp' || it.kind === 'lamp') && top < SHORT_LAMP) {
    const [r] = colliderOf(it)!, h = Math.max(top, STUB);
    return [{ x: 0, y: h / 2, z: 0, w: r, h, d: r, round: true }];
  }
  return undefined;
}
