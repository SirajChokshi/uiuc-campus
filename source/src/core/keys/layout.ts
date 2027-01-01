import { CONTEXTS, KEYS, useIn, type Slot } from './scheme.ts';

export const STORE = 'commons-campus.keys.v2';
export const OLD_STORE = 'commons-campus.keys.v1';

const NAMES: Record<string, string> = {
  Space: 'Space', Enter: 'Enter', Tab: 'Tab', Backspace: '⌫', Escape: 'Esc', ShiftLeft: 'Shift', ShiftRight: 'R Shift', AltLeft: 'Alt', AltRight: 'R Alt', CapsLock: 'Caps',
  ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→',
  Mouse0: 'Click', Mouse1: 'Middle click', Mouse2: 'Right click', Mouse3: 'Mouse 4', Mouse4: 'Mouse 5',
  Minus: '-', Equal: '=', BracketLeft: '[', BracketRight: ']', Backslash: '\\', IntlBackslash: '\\', Semicolon: ';', Quote: "'",
  Comma: ',', Period: '.', Slash: '/', Backquote: '`', Insert: 'Ins', Delete: 'Del', Home: 'Home', End: 'End', PageUp: 'PgUp', PageDown: 'PgDn',
  NumpadAdd: 'Num +', NumpadSubtract: 'Num -', NumpadMultiply: 'Num *', NumpadDivide: 'Num /', NumpadDecimal: 'Num .', NumpadEnter: 'Num Enter',
};

export const canBind = (code: string) => typeof code === 'string' && (/^(Key[A-Z]|Digit\d|Numpad\d)$/.test(code) || (Object.hasOwn(NAMES, code) && !/^(Escape|Mouse[02])$/.test(code)));
export const plainName = (code: string) => (Object.hasOwn(NAMES, code) ? NAMES[code] : code.replace(/^Numpad/, 'Num ').replace(/^(Key|Digit)/, ''));
const printable = (ch: unknown): ch is string => typeof ch === 'string' && [...ch].length === 1 && !/[\s<>&"{}\p{C}]/u.test(ch);
const LEARNED = /^(Key[A-Z]|Minus|Equal|BracketLeft|BracketRight|Backslash|IntlBackslash|Semicolon|Quote|Comma|Period|Slash|Backquote)$/;
const upper = (ch: string) => { const u = ch.toUpperCase(); return [...u].length === 1 ? u : ch; };

const SLOTS = new Map(KEYS.map((s) => [s.id, s]));
export const slot = (id: string) => SLOTS.get(id);

export const CLASSIC_KEYS: Readonly<Record<string, readonly [id: string, was: string]>> = {
  forward: ['forward', 'KeyW'], back: ['back', 'KeyS'], left: ['left', 'KeyA'], right: ['right', 'KeyD'],
  sprint: ['sprint', 'ShiftLeft'], jump: ['jump', 'Space'], interact: ['interact', 'KeyE'], vehicle: ['vehicle', 'KeyF'],
  attack: ['attackKey', 'KeyJ'], heal: ['heal', 'KeyG'], horn: ['horn', 'KeyH'], radio: ['radio', 'KeyR'],
  camera: ['camera', 'KeyC'], map: ['map', 'KeyM'], phone: ['phone', 'KeyP'], unstick: ['unstick', 'KeyU'],
  walk: ['walk', 'AltLeft'], lights: ['lights', 'KeyL'], time: ['time', 'KeyT'], weather: ['weather', 'KeyY'],
  lookLeft: ['lookLeft', 'KeyQ'], lookRight: ['lookRight', 'KeyZ'], skateboard: ['board', 'KeyB'], slide: ['slide', 'KeyX'],
};
const ALSO: Record<string, string> = { horn: 'garage', radio: 'activities' };
const WAS = new Map<string, string>([['more', 'KeyR'], ['quick', 'KeyB'], ...Object.values(CLASSIC_KEYS), ...Object.entries(ALSO).map(([a, b]): [string, string] => [b, CLASSIC_KEYS[a][1]])]);

const SPARE = [
  ...'KNBZIOJLP'.split('').map((c) => `Key${c}`),
  ...'ABCDEFGHMQRSTUVWXY'.split('').map((c) => `Key${c}`),
  ...'1234567890'.split('').map((c) => `Digit${c}`),
  ...'1234567890'.split('').map((c) => `Numpad${c}`),
];

export function clash(a: Slot, b: Slot) { return a !== b && CONTEXTS.some((c) => useIn(a, c) && useIn(b, c)); }

function table(raw: unknown): Record<string, unknown> | null {
  return raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, unknown>) : null;
}
function parse(s: string | null) {
  if (s === null) return null;
  try { return table(JSON.parse(s)); } catch { return null; }
}

export interface Displaced { id: string; to: string }

export class Layout {
  private chosen = new Map<string, string>();
  private printed = new Map<string, string>();
  private persist = false;
  version = 0;

  keyOf(id: string) { return this.chosen.get(id) ?? SLOTS.get(id)?.keys[0] ?? ''; }
  keysOf(id: string): readonly string[] {
    const s = SLOTS.get(id);
    if (!s) return [];
    const c = this.chosen.get(id);
    if (c !== undefined) return c ? [c] : [];
    return s.keys.length > 1 ? s.keys.filter((k, i) => !i || !this.owner(k, s)) : s.keys;
  }
  get changed() { return this.chosen.size > 0; }
  moved(id: string) { return this.chosen.has(id); }
  movable(id: string) { const s = SLOTS.get(id); return !!s && !s.fixed; }
  optional(id: string) { const s = SLOTS.get(id); return !!s && !s.fixed && !s.keys.length; }

  owner(code: string, s?: Slot) {
    if (!code) return '';
    for (const o of KEYS) if (this.keyOf(o.id) === code && (!s || clash(o, s))) return o.id;
    return '';
  }

  bind(id: string, code: string, typed?: string): string { return this.rebind(id, code, typed)?.[0]?.id ?? ''; }

  rebind(id: string, code: string, typed?: string): Displaced[] | null {
    const s = SLOTS.get(id), old = this.keyOf(id);
    if (!s || s.fixed || !canBind(code) || old === code) return null;
    if (printable(typed) && /^Key/.test(code) && !this.printed.has(code)) this.printed.set(code, upper(typed));
    const others = KEYS.filter((o) => clash(o, s) && this.keyOf(o.id) === code).sort((a, b) => +!a.keys.length - +!b.keys.length);
    for (const o of others) this.chosen.set(o.id, '');
    this.put(id, code);
    const out: Displaced[] = [];
    for (const o of others) {
      const free = (k: string | undefined): k is string => !!k && canBind(k) && !this.owner(k, o);
      let to = free(old) ? old : '';
      if (!to && o.keys.length) to = [o.keys[0], ...SPARE].find(free) ?? '';
      this.put(o.id, to);
      out.push({ id: o.id, to });
    }
    this.commit();
    return out;
  }
  unbind(id: string) { if (SLOTS.get(id)?.keys.length === 0 && this.chosen.delete(id)) this.commit(); }
  reset() { this.chosen.clear(); this.commit(); }

  private put(id: string, code: string) { if (code === (SLOTS.get(id)?.keys[0] ?? '')) this.chosen.delete(id); else this.chosen.set(id, code); }
  private commit() { this.version++; this.save(); }

  name(code: string) { return this.printed.get(code) ?? plainName(code); }
  learn(map: Iterable<[string, string]>) {
    try {
      for (const [c, ch] of map) if (typeof c === 'string' && LEARNED.test(c) && printable(ch)) this.printed.set(c, upper(ch));
    } catch {   }
    this.version++;
  }

  load(persist: boolean) {
    this.persist = persist;
    this.chosen.clear();
    if (persist) try {
      const now = localStorage.getItem(STORE), saved = parse(now);
      if (saved) this.read(saved);
      else {
        const old = localStorage.getItem(OLD_STORE);
        if (old !== null) this.migrate(parse(old));
        if (old !== null || now !== null) this.save();
      }
    } catch { this.chosen.clear(); }
    this.version++;
  }

  private read(raw: Record<string, unknown>) {
    const want = new Map<string, string>();
    for (const s of KEYS) {
      const c = Object.hasOwn(raw, s.id) ? raw[s.id] : undefined;
      if (!s.fixed && typeof c === 'string' && canBind(c) && c !== s.keys[0]) want.set(s.id, c);
    }
    this.settle(want, (id) => SLOTS.get(id)?.keys[0]);
  }

  migrate(raw: unknown) {
    this.chosen.clear();
    const saved = table(raw);
    if (!saved) return;
    const want = new Map<string, string>(), used = new Set<string>();
    for (const [a, [id, was]] of Object.entries(CLASSIC_KEYS)) {
      const c = Object.hasOwn(saved, a) ? saved[a] : undefined;
      if (typeof c !== 'string' || !canBind(c) || c.startsWith('Mouse') || c === was || used.has(c) || !this.movable(id)) continue;
      used.add(c);
      want.set(id, c);
    }
    for (const [a, b] of Object.entries(ALSO)) { const c = want.get(a); if (c && this.movable(b)) want.set(b, c); }
    this.settle(want, (id) => WAS.get(id));
  }

  private settle(want: Map<string, string>, freed: (id: string) => string | undefined) {
    const placed = new Map<Slot, string>();
    for (const s of KEYS) if (s.fixed) placed.set(s, s.keys[0] ?? '');
    const holder = (c: string, s: Slot) => { for (const [o, k] of placed) if (k === c && clash(o, s)) return o; };
    const free = (c: string | undefined, s: Slot): c is string => !!c && canBind(c) && !holder(c, s);
    for (const [id, c] of want) {
      const s = SLOTS.get(id)!;
      if (free(c, s)) placed.set(s, c);
    }
    const kept = [...placed.keys()].filter((s) => want.has(s.id));
    const rest = KEYS.filter((s) => !placed.has(s) && s.keys[0]);
    const pushed = rest.filter((s) => holder(s.keys[0], s));
    for (const s of rest) if (!pushed.includes(s)) placed.set(s, s.keys[0]);
    const opened = (s: Slot) => {
      let c = s.keys[0];
      for (let i = 0; i < kept.length; i++) {
        const by = kept.find((o) => placed.get(o) === c && clash(o, s));
        const next = by && freed(by.id);
        if (!next) return undefined;
        if (free(next, s)) return next;
        c = next;
      }
    };
    const left = kept.map((s) => freed(s.id));
    const place = (s: Slot, c: string) => placed.set(s, c);
    const waiting = pushed.filter((s) => { const c = opened(s); if (c) place(s, c); return !c; });
    for (const s of waiting) place(s, [WAS.get(s.id), ...left, ...SPARE].find((k) => free(k, s)) ?? '');
    this.chosen.clear();
    for (const s of KEYS) if (!s.fixed) this.put(s.id, placed.get(s) ?? '');
  }

  private save() {
    if (!this.persist) return;
    try {
      localStorage.setItem(STORE, JSON.stringify(Object.fromEntries(this.chosen)));
      localStorage.removeItem(OLD_STORE);
    } catch {   }
  }
}

export const layout = new Layout();
