import type { Control } from './api.ts';

export const KEYS: Readonly<Record<string, Control>> = {
  ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right',
  KeyW: 'up', KeyS: 'down', KeyA: 'left', KeyD: 'right',
  Enter: 'select', NumpadEnter: 'select', Space: 'select',
  Backspace: 'back', Escape: 'back',
  KeyE: 'alt', KeyF: 'alt2', KeyR: 'alt2',
  KeyQ: 'prev', KeyC: 'next', BracketLeft: 'prev', BracketRight: 'next',
  Equal: 'zoomIn', NumpadAdd: 'zoomIn', PageUp: 'zoomIn',
  Minus: 'zoomOut', NumpadSubtract: 'zoomOut', PageDown: 'zoomOut',
};

export const PAD: Readonly<Record<string, Control>> = {
  ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right',
  Enter: 'select', Escape: 'back', Backspace: 'back',
  KeyE: 'alt', PadX: 'alt', PadY: 'alt2', KeyF: 'alt2',
  PadLB: 'prev', PadRB: 'next', PadRT: 'zoomIn', PadLT: 'zoomOut',
};

const own = <T>(t: Readonly<Record<string, T>>, k: string): T | undefined => (Object.hasOwn(t, k) ? t[k] : undefined);

export const essential = (code: string) => /^(Arrow(Up|Down|Left|Right)|Enter|NumpadEnter|Backspace|Escape)$/.test(code);

export interface Bindings {
  toggles(code: string): boolean;
  claimed(code: string): boolean;
  walks(code: string): boolean;
}

type Dirs = readonly [string, string, string, string];
const DIRS: readonly Control[] = ['up', 'down', 'left', 'right'];
const CLUSTERS: readonly Dirs[] = [
  ['KeyW', 'KeyS', 'KeyA', 'KeyD'],
  ['KeyI', 'KeyK', 'KeyJ', 'KeyL'],
  ['KeyT', 'KeyG', 'KeyF', 'KeyH'],
  ['Numpad8', 'Numpad5', 'Numpad4', 'Numpad6'],
  ['KeyO', 'KeyL', 'KeyK', 'Semicolon'],
];
const SPARE: Partial<Record<Control, readonly string[]>> = {
  select: ['Enter', 'NumpadEnter', 'Space', 'KeyJ', 'KeyK', 'KeyX', 'KeyV', 'Period'],
  back: ['Backspace', 'Escape', 'Delete', 'KeyX', 'KeyZ', 'Comma'],
  alt: ['KeyE', 'KeyV', 'KeyX', 'KeyG', 'KeyT'],
  alt2: ['KeyR', 'KeyF', 'KeyT', 'KeyG', 'KeyV', 'KeyY'],
  prev: ['KeyQ', 'BracketLeft', 'Comma', 'KeyZ', 'KeyU'],
  next: ['KeyC', 'BracketRight', 'Period', 'KeyX', 'KeyO'],
  zoomIn: ['Equal', 'NumpadAdd', 'PageUp', 'KeyI'],
  zoomOut: ['Minus', 'NumpadSubtract', 'PageDown', 'KeyO'],
};

export interface Layout {
  map: Map<string, Control>;
  main: Map<Control, string>;
  moved: Set<Control>;
}

export function layout(b: Bindings): Layout {
  const map = new Map<string, Control>(), main = new Map<Control, string>(), moved = new Set<Control>();
  const lost = (code: string) => b.walks(code) || b.claimed(code) || (b.toggles(code) && !essential(code));
  const free = (code: string) => !b.walks(code) && !b.claimed(code) && !b.toggles(code);
  for (const [code, c] of Object.entries(KEYS)) if (!lost(code)) map.set(code, c);

  const arrows = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'];
  if (arrows.some((k) => lost(k) || b.toggles(k))) {
    const set = CLUSTERS.find((s) => s.every(free)) ?? CLUSTERS[CLUSTERS.length - 1];
    set.forEach((code, i) => { if (free(code)) map.set(code, DIRS[i]); });
    DIRS.forEach((c, i) => { main.set(c, lost(arrows[i]) ? set[i] : arrows[i]); if (lost(arrows[i])) moved.add(c); });
  } else DIRS.forEach((c, i) => main.set(c, arrows[i]));

  for (const [c, list] of Object.entries(SPARE) as [Control, readonly string[]][]) {
    const usual = list.find((k) => own(KEYS, k) === c && map.get(k) === c && !b.toggles(k));
    let pick = usual;
    if (!pick) {
      pick = list.find((k) => free(k) && (!map.has(k) || map.get(k) === c));
      if (!pick) pick = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'].map((l) => `Key${l}`).find((k) => free(k) && !map.has(k));
      if (pick) map.set(pick, c);
    }
    if (map.get(list[0]) !== c || (b.toggles(list[0]) && c !== 'back')) moved.add(c);
    if (pick) main.set(c, pick);
  }
  return { map, main, moved };
}

export function resolve(code: string, pad: boolean, bound: boolean, l?: Layout): Control | null {
  if (pad) return own(PAD, code) ?? own(KEYS, code) ?? null;
  if (code.startsWith('Pad')) return own(PAD, code) ?? null;
  if (bound) return essential(code) ? own(KEYS, code) ?? null : null;
  if (l) return l.map.get(code) ?? null;
  return own(KEYS, code) ?? null;
}

export function digit(code: string): number {
  const m = /^(?:Digit|Numpad)([1-9])$/.exec(code);
  return m ? Number(m[1]) - 1 : -1;
}

const CAPS: Record<string, string> = {
  ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', Enter: 'Enter', NumpadEnter: 'Enter', Space: 'Space',
  Backspace: '⌫', Escape: 'Esc', Delete: 'Del', BracketLeft: '[', BracketRight: ']', Comma: ',', Period: '.', Semicolon: ';',
  Equal: '=', Minus: '-', PageUp: 'PgUp', PageDown: 'PgDn',
};
export const capOf = (code: string) => own(CAPS, code) ?? code.replace(/^Numpad/, 'Num ').replace(/^(Key|Digit)/, '');

const NAMED: [string, Control][] = [
  ['Enter', 'select'], ['⌫', 'back'], ['↑', 'up'], ['↓', 'down'], ['←', 'left'], ['→', 'right'],
  ['E', 'alt'], ['R', 'alt2'], ['F', 'alt2'], ['Q', 'prev'], ['[', 'prev'], ['C', 'next'], [']', 'next'],
  ['+', 'zoomIn'], ['PgUp', 'zoomIn'], ['-', 'zoomOut'], ['PgDn', 'zoomOut'],
];
const CODE_OF: Record<string, string> = { Enter: 'Enter', '⌫': 'Backspace', '↑': 'ArrowUp', '↓': 'ArrowDown', '←': 'ArrowLeft', '→': 'ArrowRight', '[': 'BracketLeft', ']': 'BracketRight', '+': 'Equal', '-': 'Minus', PgUp: 'PageUp', PgDn: 'PageDown' };
const codeOf = (cap: string) => own(CODE_OF, cap) ?? `Key${cap}`;

export function recaps(keys: readonly string[], l: Layout, cap: (c: Control) => string, all: string): string[] {
  if (!l.moved.size) return keys as string[];
  const out: string[] = [];
  for (const k of keys) {
    if (k === all) {
      if (DIRS.some((d) => l.moved.has(d))) out.push(...(['left', 'up', 'down', 'right'] as const).map(cap)); else out.push(k);
      continue;
    }
    const c = NAMED.find(([n]) => n === k)?.[1];
    const code = c && codeOf(k);
    out.push(c && code && (l.map.get(code) !== c || (l.moved.has(c) && c === 'select')) ? cap(c) : k);
  }
  return [...new Set(out)];
}
