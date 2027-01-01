

import { layout } from '../../../core/keys/layout.ts';
import { controlName, fill, hasTokens, key, now } from '../../../core/keys/prompt.ts';
import type { Router } from '../../../core/keys/router.ts';
import { KEYS, MENU_PAD, PAD_NAMES, useIn, type Act, type Context } from '../../../core/keys/scheme.ts';

export interface BoardInput {
  controls?: Router | null;
  usingPad?: boolean;
  keyDown(c: string): boolean;
  keyPressed(c: string): boolean;
  padKey?(b: number): string | undefined;
}

export type Move = 'up' | 'down' | 'pick' | 'alt' | 'close';
const MOVES: readonly Move[] = ['close', 'up', 'down', 'pick', 'alt'];

const TABLE: Record<Move, { act: Act; spare: string[]; code: string }> = {
  up: { act: 'forward', spare: ['ArrowUp'], code: 'ArrowUp' },
  down: { act: 'back', spare: ['ArrowDown'], code: 'ArrowDown' },
  pick: { act: 'interact', spare: ['Enter', 'NumpadEnter'], code: 'Enter' },
  alt: { act: 'vehicle', spare: [], code: 'KeyF' },
  close: { act: 'pause', spare: ['Backspace'], code: 'Escape' },
};
const ALSO: Partial<Record<Move, Act>> = { pick: 'jump', close: 'dismiss' };
const INJECTED: Record<Move, string[]> = { up: ['KeyW', 'ArrowUp'], down: ['KeyS', 'ArrowDown'], pick: ['Enter', 'NumpadEnter', 'KeyE', 'Space'], alt: ['KeyF'], close: ['Escape', 'Backspace'] };

const CLASSIC: Record<string, string> = { 'W/S': key('updown'), E: key('interact'), F: key('vehicle'), C: key('camera'), Esc: key('pause') };

export const cap = (a: Act | 'updown', classic: string, i: { controls?: unknown } | undefined) => (i?.controls ? key(a) : classic);
const token = (k: string) => (hasTokens(k) ? k : CLASSIC[k] ?? k);

function bound(a: Act, c: Context): string[] {
  const out: string[] = [];
  for (const s of KEYS) if (useIn(s, c)?.does === a) for (const k of layout.keysOf(s.id)) if (!k.startsWith('Mouse')) out.push(k);
  return out;
}

export function boardKeys(c: Context): Record<Move, string[]> {
  const out = {} as Record<Move, string[]>, taken = new Set<string>();
  const add = (m: Move, ks: readonly string[]) => { for (const k of ks) if (!taken.has(k)) { taken.add(k); out[m].push(k); } };
  for (const m of MOVES) { out[m] = []; add(m, bound(TABLE[m].act, c)); }
  for (const m of MOVES) add(m, TABLE[m].spare);
  for (const m of MOVES) { const a = ALSO[m]; if (a) add(m, bound(a, c)); }
  return out;
}

const button = (code: string) => { for (const b in MENU_PAD) if (MENU_PAD[b] === code) return PAD_NAMES[Number(b)]; return ''; };

export function boardCap(k: string, pad: boolean, keys: Record<Move, string[]>): string {
  const t = token(k), name = (m: Move) => (keys[m][0] ? layout.name(keys[m][0]) : '');
  switch (t) {
    case key('updown'): return pad ? 'D-pad' : `${name('up')}/${name('down')}`;
    case key('interact'): return pad ? button(TABLE.pick.code) : name('pick');
    case key('vehicle'): return pad ? button(TABLE.alt.code) : name('alt');
    case key('pause'): return pad ? button(TABLE.close.code) : name('close');
    default: return fill(t, undefined, pad);
  }
}

export class BoardInputMap {
  private keys: Record<Move, string[]> = boardKeys('foot');
  private at = '';
  private i: BoardInput | null = null;
  private taps = new Map<string, string>();
  private carried?: { pressed(i: BoardInput, code: string): boolean };

  constructor(carried?: { pressed(i: BoardInput, code: string): boolean }) { this.carried = carried; }

  sync(i: BoardInput) {
    this.i = i;
    const c = i.controls?.context ?? 'foot', at = `${c}|${layout.version}`;
    if (at === this.at) return false;
    this.at = at; this.keys = boardKeys(c);
    return true;
  }

  cap(k: string, pad: boolean) { return boardCap(k, pad, this.keys); }

  heard(k: string) {
    const i = this.i, cs = i?.controls?.codes(k);
    if (cs?.length) this.taps.set(k, cs[0]);
  }
  settle() { this.taps.clear(); }

  private read(m: Move, fresh: boolean) {
    const i = this.i!, R = i.controls!, on = (c: string) => (fresh ? i.keyPressed(c) : i.keyDown(c));
    for (const k of this.keys[m]) {
      const cs = R.codes(k);
      if (cs && cs.some(on)) return true;
      const t = fresh && this.taps.get(k);
      if (t && on(t)) return true;
    }
    const code = TABLE[m].code;
    if (on(code)) for (const b in MENU_PAD) if (MENU_PAD[Number(b)] === code && i.padKey?.(Number(b)) === code) return true;
    for (const c of INJECTED[m]) {
      const hit = fresh && this.carried ? this.carried.pressed(i, c) : on(c);
      if (hit && !this.owned(c, R, i)) return true;
    }
    return false;
  }

  private owned(code: string, R: Router, i: BoardInput) {
    if (R.holds(code)) return true;
    for (const c of this.taps.values()) if (c === code) return true;
    for (const b in MENU_PAD) if (i.padKey?.(Number(b)) === code) return true;
    return false;
  }

  pressed(m: Move) { return this.read(m, true); }
  held(m: Move) { return this.read(m, false); }
}

export const rideCaps = (hints: [string, string][], pad: boolean): [string, string][] => hints.map(([k, t]) => [fill(token(k), 'ride', pad), t]);

export const rideStamp = (pad: boolean) => `${+pad}|${now.version}|${layout.version}`;

export const padRideCaps = (i: { controls?: unknown } | undefined, cabin: boolean): [string, string][] =>
  i?.controls && cabin && controlName('camera', 'ride', true) ? [[key('camera'), 'Change view']] : [];

interface Cap { textContent: string | null }
interface Stick { pressed(i: BoardInput, code: string): boolean }

export interface BoardHost { close(): void; move(rows: number): void; pick(alt: boolean): void }

export class LiveBoard extends BoardInputMap {
  private hear = (e: KeyboardEvent) => { if (!e.repeat) this.heard(e.code); };
  private on = false;
  private caps: Cap[] = [];
  private hint: [string, string][] = [];
  private pad = false;
  private way = 0;
  private wait = 0;
  private input!: BoardInput;

  open(i: BoardInput, caps: ArrayLike<Cap>, hint: [string, string][]) {
    this.input = i; this.caps = Array.from(caps); this.hint = hint; this.way = 0;
    this.sync(i); this.settle(); this.paint();
    if (!this.on && typeof addEventListener === 'function') { this.on = true; addEventListener('keydown', this.hear); }
  }
  close() {
    this.settle();
    if (this.on) { this.on = false; removeEventListener('keydown', this.hear); }
  }

  private paint() {
    this.pad = !!this.input.usingPad;
    this.caps.forEach((c, n) => { c.textContent = this.cap(this.hint[n]?.[0] ?? '', this.pad); });
  }

  move(dt: number) {
    const hit = (this.pressed('down') ? 1 : 0) - (this.pressed('up') ? 1 : 0);
    if (hit) { this.way = hit; this.wait = 0.38; return hit; }
    if (!this.way) return 0;
    if (!this.held(this.way > 0 ? 'down' : 'up')) { this.way = 0; return 0; }
    if ((this.wait -= dt) > 0) return 0;
    this.wait = 0.09;
    return this.way;
  }

  step(dt: number, ready: boolean, host: BoardHost) {
    if (this.sync(this.input) || !!this.input.usingPad !== this.pad) this.paint();
    const done = ready && this.answer(dt, host);
    this.settle();
    return done;
  }
  private answer(dt: number, host: BoardHost) {
    if (this.pressed('close')) { host.close(); return true; }
    const mv = this.move(dt);
    if (mv) host.move(mv);
    if (this.pressed('pick')) { host.pick(false); return true; }
    if (this.pressed('alt')) { host.pick(true); return true; }
    return false;
  }
}

const boards = new WeakMap<object, LiveBoard>();

export function openBoard(ui: object, i: BoardInput, stick: Stick, panel: ParentNode | null, hint: [string, string][]) {
  if (!i.controls || !panel) return;
  let b = boards.get(ui);
  if (!b) boards.set(ui, (b = new LiveBoard(stick)));
  b.open(i, panel.querySelectorAll('.tr-key'), hint);
}
export const closeBoard = (ui: object) => boards.get(ui)?.close();
export const boardOf = (ui: object, i: BoardInput) => (i.controls ? boards.get(ui) : undefined);
