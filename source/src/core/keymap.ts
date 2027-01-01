type Table = Record<string, readonly string[]>;

const STORE = 'commons-campus.keys.v1';
const NAMES: Record<string, string> = {
  Space: 'Space', Enter: 'Enter', ShiftLeft: 'Shift', ShiftRight: 'R Shift', AltLeft: 'Alt',
  Minus: '-', Equal: '=', BracketLeft: '[', BracketRight: ']', Backslash: '\\', IntlBackslash: '\\', Semicolon: ';', Quote: "'",
  Comma: ',', Period: '.', Slash: '/', Backquote: '`', Insert: 'Ins', Delete: 'Del', Home: 'Home', End: 'End', PageUp: 'PgUp', PageDown: 'PgDn',
  NumpadAdd: 'Num +', NumpadSubtract: 'Num -', NumpadMultiply: 'Num *', NumpadDivide: 'Num /', NumpadDecimal: 'Num .', NumpadEnter: 'Num Enter',
};

export const bindable = (code: string) => /^(Key[A-Z]|Digit\d|Numpad\d)$/.test(code) || Object.hasOwn(NAMES, code);
const plain = (code: string) => NAMES[code] ?? code.replace(/^Numpad/, 'Num ').replace(/^(Key|Digit)/, '');
const printable = (ch: unknown): ch is string => typeof ch === 'string' && [...ch].length === 1 && !/[\s<>&"]/.test(ch);

const K = '(WASD|Shift|Space|[BCEFHJLMPRTUY])';
const WORDS = new RegExp([
  `\\b(?:[Pp]ress|[Hh]old|[Tt]ap) (${K})\\b(?![-'’])`,
  `\\((${K})(?=\\)| (?:to|on foot)\\b)`,
  `\\b(${K})(?= on foot\\b)`,
  `\\b(?:off |hold )(Shift|W)\\b(?= (?:to|and)\\b)`,
  `\\b(Shift)(?= boosts\\b)`,
  `\\((S)(?=\\))`,
].join('|'), 'g');

export class Keymap {
  private base = new Map<string, string>();
  private chosen = new Map<string, string>();
  private into = new Map<string, string>();
  private shown = new Map<string, string>();
  private printed = new Map<string, string>();
  private said = new Map<string, string>();
  private done = new Set<string>();
  private persist = false;
  version = 0;
  live: { code(c: string): string; moved(c: string): boolean; label(k: string): string; words(t: string): string; keyOf(a: string): string } | null = null;

  use(table: Table) {
    this.base.clear();
    for (const [a, codes] of Object.entries(table)) if (a !== 'pause' && bindable(codes[0])) this.base.set(a, codes[0]);
    this.build();
  }

  get actions() { return [...this.base.keys()]; }
  has(a: string) { return this.base.has(a); }
  get changed() { return this.chosen.size > 0; }
  keyOf(a: string) { if (this.live) return this.live.keyOf(a); return this.chosen.get(a) ?? this.base.get(a) ?? ''; }
  actionAt(code: string) { for (const [a, c] of this.base) if (c === code) return a; return ''; }
  owner(code: string) { for (const a of this.base.keys()) if (this.keyOf(a) === code) return a; return ''; }

  bind(a: string, code: string, typed?: string): string {
    const old = this.keyOf(a);
    if (!this.base.has(a) || !bindable(code) || old === code) return '';
    const other = this.owner(code);
    if (printable(typed) && /^Key/.test(code) && !this.printed.has(code)) this.printed.set(code, typed.toUpperCase());
    this.put(a, code);
    if (other) this.put(other, old);
    this.build(); this.save();
    return other;
  }
  reset() { this.chosen.clear(); this.build(); this.save(); }
  private put(a: string, code: string) { if (code === this.base.get(a)) this.chosen.delete(a); else this.chosen.set(a, code); }

  code(physical: string) { if (this.live) return this.live.code(physical); return this.into.size ? this.into.get(physical) ?? physical : physical; }
  moved(physical: string) { if (this.live) return this.live.moved(physical); return this.into.size > 0 && this.into.has(physical) && this.into.get(physical)![0] !== '~'; }

  name(code: string) { return this.printed.get(code) ?? plain(code); }
  learn(layout: Iterable<[string, string]>) {
    for (const [c, ch] of layout) if (/^Key/.test(c) && printable(ch)) this.printed.set(c, ch.toUpperCase());
    this.build();
  }

  label(k: string) {
    if (this.live) return this.live.label(k);
    if (!this.shown.size) return k;
    const one = this.shown.get(k);
    if (one !== undefined) return one;
    if (k === 'WASD') {
      const ks = [...k].map((c) => this.shown.get(c) ?? c);
      return ks.join(ks.every((c) => c.length === 1) ? '' : ' ');
    }
    if (/^[WASD]([ /][WASD])+$/.test(k)) return k.replace(/[WASD]/g, (c) => this.shown.get(c) ?? c);
    return k;
  }

  words(t: string) {
    if (this.live) return !t || this.done.has(t) ? t : this.live.words(t);
    if (!this.shown.size || !t || this.done.has(t)) return t;
    let v = this.said.get(t);
    if (v === undefined) {
      v = t.replace(WORDS, (m, ...g: (string | undefined)[]) => { const k = g.slice(0, 6).find(Boolean)!; return m.slice(0, m.length - k.length) + this.label(k); });
      if (this.said.size > 300) this.said.clear();
      this.said.set(t, v);
    }
    return v;
  }
  filled(t: string) {
    if (this.shown.size || this.live) { if (this.done.size > 100) this.done.clear(); this.done.add(t); }
    return t;
  }

  private build() {
    this.into.clear(); this.shown.clear(); this.said.clear(); this.done.clear();
    this.version++;
    for (const [a] of this.chosen) this.into.set(this.base.get(a)!, `~${this.base.get(a)}`);
    if (this.chosen.has('sprint') && this.base.get('sprint') === 'ShiftLeft') this.into.set('ShiftRight', '~ShiftRight');
    for (const [a, c] of this.chosen) this.into.set(c, this.base.get(a)!);
    for (const [a, c] of this.base) { const n = this.name(this.keyOf(a)); if (n !== plain(c)) this.shown.set(plain(c), n); }
  }

  load(persist: boolean) {
    if (this.live) return;
    this.persist = persist;
    this.chosen.clear();
    if (persist) try {
      const raw = JSON.parse(localStorage.getItem(STORE) ?? '{}');
      for (const a of this.base.keys()) if (typeof raw?.[a] === 'string' && bindable(raw[a])) this.put(a, raw[a]);
      if (new Set(this.actions.map((a) => this.keyOf(a))).size !== this.base.size) this.chosen.clear();
    } catch {   }
    this.build();
  }
  private save() {
    if (!this.persist) return;
    try { if (this.chosen.size) localStorage.setItem(STORE, JSON.stringify(Object.fromEntries(this.chosen))); else localStorage.removeItem(STORE); } catch {   }
  }
}

export const keymap = new Keymap();
export const keyLabel = (k: string) => keymap.label(k);
export const keyWords = (t: string) => keymap.words(t);
