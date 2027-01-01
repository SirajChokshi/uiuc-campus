import { menuCode, talks } from './keys-world/menu.ts';
import { carries, MOVING, sameMeaning } from './keys-world/carry.ts';
import { Watch } from './keys-world/watch.ts';
import { layout, type Layout } from './layout.ts';
import { allowedContext, attackLent, contextAllowed, mayFight, sendable, sentUse } from './peaceful-controls/index.ts';
import { codeAllowed, fightKey } from './peaceful-controls/codes.ts';
import { BUTTONS, GAME_ARROWS, HOLD_FOR_WHEEL, KEYS, OFFERS, type Act, type Context, type Use } from './scheme.ts';

export interface Sink {
  blocked: boolean;
  strolling?: boolean;
  press(code: string): void;
  release(code: string): void;
  keyDown?(code: string): boolean;
  keyPressed?(code: string): boolean;
}

interface Held {
  codes: string[]; tuner?: number; opened?: boolean;
  use?: Use; act?: Act | '';
  plain?: boolean;
  stroll?: boolean;
}

const OFFER_LIFE = 3;

export class Router {
  private at: Context = 'foot';
  get context(): Context { return allowedContext(this.at); }
  set context(c: Context) { this.at = allowedContext(c); }
  version = 0;
  wheeling = false;
  aim = { x: 0, y: 0, sx: 0, sy: 0, scroll: 0 };
  readonly latched = new Set<Act>();
  readonly watch = new Watch();
  steering = false;
  deaf: (() => boolean) | null = null;

  private sink: Sink;
  private code: (a: Act) => string;
  private keys: Layout;
  private held = new Map<string | number, Held>();
  private offers = new Map<Act, number>();
  private claims = new Map<Context, number>();
  private pulses: string[] = [];
  private queue: string[] = [];
  private tuned: Context | '' = '';
  private table = new Map<string, Use>();
  private built = '';
  private top: Act | '' = '';
  private wasBlocked = false;

  constructor(sink: Sink, code: (a: Act) => string, keys: Layout = layout) { this.sink = sink; this.code = code; this.keys = keys; }


  offer(a: Act) {
    if (!sendable(a, this.context)) return;
    this.offers.set(a, OFFER_LIFE);
  }
  get offered(): Act | '' { return this.top; }
  claim(c: Context) {
    if (!contextAllowed(c)) return;
    this.claims.set(c, OFFER_LIFE);
  }
  claimed(c: Context) {
    if (!contextAllowed(c)) return false;
    return this.claims.has(c);
  }

  set(c: Context) {
    c = allowedContext(c);
    if (c === this.context) return;
    this.context = c; this.version++;
    this.index();
    for (const [id, h] of this.held) {
      if (h.plain || !h.use) continue;
      if (!sameMeaning(h.use, h.act, this.useOf(id))) this.spend(id, h);
    }
    this.calm();
  }

  private calm() {
    if (mayFight()) return;
    const c = this.context;
    for (const [id, h] of this.held) if (!h.plain && ((h.act && !sendable(h.act, c)) || h.codes.some((k) => !codeAllowed(k, c)))) this.spend(id, h);
    for (const a of this.latched) if (!sendable(a, c)) this.latched.delete(a);
    if (this.queue.length) this.queue = this.queue.filter((k) => codeAllowed(k, c));
    if (this.top && !sendable(this.top, c)) { this.top = ''; this.version++; }
  }

  fire(a: Act) {
    if (!sendable(a, this.context)) return;
    if (!this.deaf?.()) this.queue.push(this.code(a));
  }
  toggle(a: Act, on = !this.latched.has(a)) {
    if (on && !sendable(a, this.context)) return;
    if (on) this.latched.add(a); else this.latched.delete(a); this.version++; }

  heard(a: Act) {
    if (!sendable(a, this.context)) return false;
    return this.sink.blocked ? this.watch.pressed(a, true) : !this.deaf?.() && !!this.sink.keyPressed?.(this.code(a)); }
  holding(a: Act) {
    if (!sendable(a, this.context)) return false;
    return this.sink.blocked ? this.watch.held(a) : !this.deaf?.() && !!this.sink.keyDown?.(this.code(a)); }
  overhear(key: string | number) { this.watch.press(key, this.means(key), this.sink.blocked); }
  means(id: string | number): Act | '' { return this.resolve(this.useOf(id)); }


  resolve(use: Use | undefined): Act | '' {
    if (!use) return '';
    const a: Act | '' = use.does === 'more' ? this.top || use.idle || '' : use.does === 'tuner' ? 'radio' : use.does;
    return !a || sendable(a, this.context) ? a : '';
  }

  private index() {
    const sig = `${this.context}|${mayFight() ? '' : attackLent() ? 'l' : 'p'}|${this.keys.version}`;
    if (sig === this.built) return;
    if (this.built && !this.built.endsWith(`|${this.keys.version}`)) this.version++;
    this.built = sig;
    this.table.clear();
    for (const s of KEYS) {
      const use = sentUse(s, this.context);
      if (use) for (const k of this.keys.keysOf(s.id)) if (!this.table.has(k)) this.table.set(k, use);
    }
  }

  private useOf(id: string | number): Use | undefined {
    if (typeof id === 'number') { const btn = BUTTONS.find((x) => x.b === id); return btn && sentUse(btn, this.context); }
    if ((this.steering || this.context === 'game') && Object.hasOwn(GAME_ARROWS, id)) return GAME_ARROWS[id];
    this.index();
    return this.table.get(id);
  }

  owns(key: string) { return KEYS.some((s) => this.keys.keysOf(s.id).includes(key)); }

  private begin(id: string | number, use: Use | undefined, otherwise: string): string[] {
    this.forget(id);
    const h: Held = { codes: [], use, act: this.resolve(use) };
    if (use?.does === 'tuner') h.tuner = 0;
    else if (h.act) h.codes.push(this.code(h.act));
    else if (otherwise) h.codes.push(otherwise);
    this.held.set(id, h);
    return h.codes;
  }

  private forget(id: string | number) {
    const was = this.held.get(id)?.codes ?? (typeof id === 'string' ? this.gone.get(id) : undefined);
    this.held.delete(id);
    if (typeof id !== 'string') return;
    this.gone.delete(id);
    if (was) for (const c of was) if (!this.holds(c)) this.sink.release(c);
  }

  private spend(id: string | number, h: Held) {
    const was = h.codes;
    h.codes = []; h.tuner = undefined; h.use = undefined; h.act = '';
    if (typeof id === 'string') for (const c of was) if (!this.holds(c)) this.sink.release(c);
  }

  down(key: string, otherwise: string) {
    this.settle();
    if (this.deaf?.()) { this.forget(key); this.gone.set(key, []); return []; }
    const use = this.useOf(key);
    return this.begin(key, use, codeAllowed(otherwise, this.context) && !fightKey(key, this.context, (id) => this.keys.keysOf(id)) ? otherwise : '');
  }
  plain(key: string | number, code: string) { this.forget(key); const codes = code ? [code] : []; this.held.set(key, { codes, plain: true }); return codes; }
  menu(key: string) {
    this.wasBlocked = true;
    const stroll = !!this.sink.strolling, codes = this.plain(key, menuCode(key, this.keys, stroll));
    this.held.get(key)!.stroll = stroll;
    return codes;
  }
  talk(key: string, otherwise: string) {
    if (talks(key)) return this.plain(key, key);
    const use = this.useOf(key), a = this.resolve(use);
    return this.plain(key, a ? this.code(a) : codeAllowed(otherwise, this.context) ? otherwise : '');
  }
  tap(key: string) { const a = this.means(key); if (a) this.fire(a); }
  adopt(id: string | number, c: Context, a: Act) {
    const h = this.held.get(id);
    if (!contextAllowed(c) || !sendable(a, c)) return;
    if (!h || h.plain) return;
    h.act = a;
    if (typeof id === 'number') { const b = BUTTONS.find((x) => x.b === id); h.use = b && sentUse(b, c); return; }
    const s = KEYS.find((x) => sentUse(x, c) && this.keys.keysOf(x.id).includes(id));
    h.use = s && sentUse(s, c);
  }
  codes(id: string | number) { return this.held.get(id)?.codes; }
  has(id: string | number) { return this.held.has(id); }
  keysDown() { return [...this.held.keys(), ...this.gone.keys()].filter((k): k is string => typeof k === 'string'); }

  button(b: number, classic?: Record<number, string>): string | undefined {
    let h = this.held.get(b);
    if (!h) {
      if (classic) this.held.set(b, (h = { codes: classic[b] ? [classic[b]] : [], plain: true }));
      else { this.begin(b, this.useOf(b), ''); h = this.held.get(b)!; }
    }
    return h.codes[0];
  }
  keepButtons(seen: readonly number[]) {
    for (const id of [...this.held.keys()]) if (typeof id === 'number' && !seen.includes(id)) this.end(id);
  }
  dropButtons() { for (const id of [...this.held.keys()]) if (typeof id === 'number') this.held.delete(id); }

  end(id: string | number): string[] {
    const h = this.held.get(id);
    if (!h) return [];
    this.held.delete(id);
    if (h.tuner !== undefined && !h.opened && !this.sink.blocked) { this.fire('radio'); this.tuned = this.context; }
    return h.codes;
  }
  clear() {
    for (const [id, h] of this.held) if (typeof id === 'string') this.gone.set(id, h.plain && !h.stroll ? [] : h.codes);
    this.held.clear();
    this.wasBlocked = false;
  }
  drop() { this.clear(); for (const k of this.gone.keys()) this.gone.set(k, []); this.queue = []; this.pulses = []; this.watch.clear(); }
  private gone = new Map<string, string[]>();
  left(key: string) { const c = this.gone.get(key); this.gone.delete(key); return c; }
  again(key: string) {
    const h = this.held.get(key);
    if (h) return h.codes;
    return (this.gone.get(key) ?? []).filter((c) => MOVING.some((a) => this.code(a) === c));
  }
  keeps(code: string) {
    if (!this.gone.size || !MOVING.some((a) => this.code(a) === code)) return false;
    for (const cs of this.gone.values()) if (cs.includes(code)) return true;
    return false;
  }

  holds(code: string) { for (const h of this.held.values()) if (h.codes.includes(code)) return true; return false; }

  settle() {
    if (this.sink.blocked) { this.wasBlocked = true; return; }
    if (!this.wasBlocked) return;
    this.wasBlocked = false;
    for (const [id, h] of this.held) {
      if (typeof id !== 'string') continue;
      if (h.plain ? !h.stroll : !(h.act && carries(h.act))) this.spend(id, h);
    }
  }

  step(dt: number) {
    this.settle();
    if (!mayFight()) this.calm();
    for (const c of this.pulses) if (!this.holds(c)) this.sink.release(c);
    this.pulses = [];
    if (this.tuned) { if (this.tuned !== this.context) this.queue = this.queue.filter((c) => c !== this.code('radio')); this.tuned = ''; }
    if (this.queue.length) {
      for (const c of this.queue) { this.sink.press(c); this.pulses.push(c); }
      this.queue = [];
    }
    for (const [id, h] of this.held) {
      if (h.tuner === undefined || h.opened) continue;
      if (this.sink.blocked) { this.spend(id, h); continue; }
      if ((h.tuner += dt) < HOLD_FOR_WHEEL) continue;
      h.opened = true;
      h.codes = [this.code('radioWheel')];
      if (typeof id === 'string') this.sink.press(h.codes[0]);
    }
    let top: Act | '' = '', best = -Infinity;
    for (const [a, n] of this.offers) {
      if (n <= 0) { this.offers.delete(a); continue; }
      if (!sendable(a, this.context)) continue;
      if (dt > 0) this.offers.set(a, n - 1);
      if (this.context === 'fight' && a in OFFERS && a !== 'unstick') continue;
      const p = OFFERS[a] ?? 0;
      if (p > best) { best = p; top = a; }
    }
    if (top !== this.top) { this.top = top; this.version++; }
    if (dt > 0) for (const [c, n] of this.claims) if (n <= 0) this.claims.delete(c); else this.claims.set(c, n - 1);
    this.index();
  }
}
