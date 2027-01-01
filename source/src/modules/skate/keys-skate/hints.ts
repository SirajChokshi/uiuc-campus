import { layout } from '../../../core/keys/layout.ts';
import { now } from '../../../core/keys/prompt.ts';
import { capsFor, mountFrom, seated, viaWheel, type Move } from './moves.ts';

export type Row = [string[], string[], string, string?];
type AnyRow = readonly [readonly string[], readonly string[], string, string?];
export interface Teach { moves: Move[]; label: string; note?: string }

export const teach = (moves: Move | Move[], label: string, note?: string): Teach => ({ moves: ([] as Move[]).concat(moves), label, note });

interface Kept { classic: AnyRow[]; rows: () => Teach[]; stamp: number }
const kept = new WeakMap<readonly unknown[], Kept>();

let version = 0, live = false, keysAt = -1, where = '', onPad = false;
export function hintsVersion() {
  const at = now.live ? (seated() ? now.context : mountFrom()) : '';
  if (now.live !== live || (now.live && (layout.version !== keysAt || at !== where || now.pad !== onPad))) {
    live = now.live; keysAt = layout.version; where = at; onPad = now.pad; version++;
  }
  return version;
}

function row({ moves, label, note }: Teach): Row {
  const of = (pad: boolean) => moves.flatMap((m) => capsFor(m, pad));
  const text = moves.some((m) => viaWheel(m, now.pad)) ? `${label} (hold for the wheel)` : label;
  return note ? [of(false), of(true), text, note] : [of(false), of(true), text];
}

export function fresh<T extends readonly AnyRow[]>(list: T): T {
  const k = kept.get(list);
  if (!k) return list;
  const v = hintsVersion();
  if (v === k.stamp) return list;
  k.stamp = v;
  const out = list as unknown as AnyRow[];
  out.splice(0, out.length, ...(now.live ? k.rows().map(row).filter(([a, b]) => a.length || b.length) : k.classic));
  return list;
}

export function hints<T extends AnyRow>(list: T[], rows: Teach[] | (() => Teach[])): T[] {
  if (!kept.has(list)) kept.set(list, { classic: [...list], rows: typeof rows === 'function' ? rows : () => rows, stamp: -1 });
  return fresh(list);
}

const drawnAt = new WeakMap<object, number>();
export const stale = (box: object | undefined) => !!box && drawnAt.get(box) !== hintsVersion();

export function nameCaps(box: HTMLElement, list: readonly AnyRow[], pad: boolean) {
  drawnAt.set(box, hintsVersion());
  if (!now.live || !kept.has(list)) return;
  list.forEach(([keys, buttons], i) => {
    const caps = box.children[i]?.querySelectorAll('kbd');
    if (caps) (pad ? buttons : keys).forEach((n, j) => { if (caps[j] && caps[j].textContent !== n) caps[j].textContent = n; });
  });
}

declare module '../api.ts' {
  interface SkateService {
    readonly controls?: readonly (readonly [readonly string[], readonly string[], string, string?])[];
  }
}

export function teachRiding(service: object, riding: Row[], first: Row[], again: Row[]) {
  hints(riding, [
    teach('push', 'Push'), teach('hard', 'Push harder'),
    teach('ollie', 'Ollie, hold for height'), teach('brake', 'Brake'),
    teach('trick', 'Flip in the air'), teach('manual', 'Hold to manual'),
    teach('trick', 'Grind a curb or ledge'), teach('spin', 'Spin in the air'),
    teach('grab', 'Grab in the air'), teach('off', 'Get off'),
  ]);
  hints(first, [teach('mount', 'Hop on your skateboard', first[0]?.[3])]);
  hints(again, [teach('mount', 'Hop on your skateboard')]);
  Object.defineProperty(service, 'controls', { configurable: true, enumerable: true, get: () => fresh(riding) });
}
