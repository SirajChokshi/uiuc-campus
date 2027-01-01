import type { Business } from '../../../core/data.ts';
import { isOpen, parseHours, type Hours } from '../../signage/hours.ts';

const books = new WeakMap<object, Map<string, Hours>>();

export function noteHours(owner: object, list: readonly Business[] = []) {
  const book = new Map<string, Hours>();
  for (const b of list) {
    const h = parseHours(b.hours);
    if (h) book.set(b.id, h);
  }
  books.set(owner, book);
}

export function shut(owner: object, id: string, hour: number | undefined) {
  if (hour === undefined) return false;
  const h = books.get(owner)?.get(id);
  return !!h && !isOpen(h, hour);
}


const seen = new WeakMap<object, number>();
export function turned(owner: object, hour: number) {
  const q = Math.floor(hour * 4), was = seen.get(owner);
  seen.set(owner, q);
  return was !== undefined && was !== q;
}
