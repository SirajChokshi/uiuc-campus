import { layout, type Layout } from '../layout.ts';

const NAV = /^(Arrow(Up|Down|Left|Right)|Enter|NumpadEnter|Space|Backspace|Escape|Tab)$/;
const TALK = /^(Arrow(Up|Down|Left|Right)|Enter|NumpadEnter|Backspace|Digit\d)$/;

const SHARED: Partial<Record<string, string>> = { forward: 'KeyW', back: 'KeyS', left: 'KeyA', right: 'KeyD', interact: 'KeyE', vehicle: 'KeyF', map: 'KeyM', phone: 'KeyP' };
const WALKS = new Set(['forward', 'back', 'left', 'right']);

export const navigates = (key: string) => NAV.test(key);
export const talks = (key: string) => TALK.test(key);

export function walkOf(key: string, keys: Layout = layout) {
  for (const id of WALKS) if (keys.keysOf(id).includes(key)) return SHARED[id]!;
  return '';
}

export const strolls = (key: string, keys: Layout = layout) => (/^(Enter|NumpadEnter|Backspace|Escape)$/.test(key) ? '' : walkOf(key, keys));

export function menuCode(key: string, keys: Layout = layout, strolling = false): string {
  if (!keys.changed) return key;
  if (strolling) { const w = strolls(key, keys); if (w) return w; }
  if (NAV.test(key)) return key;
  for (const id in SHARED) if (keys.moved(id) && keys.keyOf(id) === key) return SHARED[id]!;
  for (const id in SHARED) if (SHARED[id] === key && keys.moved(id)) return `~${key}`;
  return key;
}
