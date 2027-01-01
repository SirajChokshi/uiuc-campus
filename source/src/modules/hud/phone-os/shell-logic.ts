import type { KeyHint, Params } from './api.ts';

export const SCREEN = { w: 360, h: 760, r: 44 } as const;
export const EDGE = 10;
export const BODY = { w: SCREEN.w + EDGE * 2, h: SCREEN.h + EDGE * 2 } as const;

export interface Fit {
  k: number;
  left: number; top: number; width: number; height: number;
  hint: number; hints: boolean;
}

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

export function fit(vw: number, vh: number, hud = 1, ui = 1): Fit {
  vw = Math.max(200, vw || 0); vh = Math.max(200, vh || 0); ui = ui > 0 ? ui : 1;
  const s = clamp(Number(hud) || 1, 0.7, 1.4);
  const margin = clamp(Math.min(vw, vh) * 0.03, 10, 72);
  const share = 0.95 - 0.15 * clamp((vh - 760) / 320, 0, 1);
  const narrow = vw < 700 || vw < vh;
  const room = Math.min(vh - margin * 2, ((narrow ? vw - margin * 2 : vw * 0.46) * BODY.h) / BODY.w);
  const base = Math.min(vh * share, room * 0.985);
  const tall = s <= 1 ? base * s : base + Math.min(room - base, base * 0.4) * ((s - 1) / 0.4);
  const k = tall / BODY.h, w = BODY.w * k, h = tall;
  const right = narrow ? (vw - w) / 2 : clamp(vw * 0.022, margin, 96);
  const left = vw - right - w, top = vh - margin - h;
  const hint = clamp(clamp(Math.min(vw, vh) * 0.013 + 4.5, 11, 28) * s, 11, 40);
  const r = (v: number) => Math.round((v / ui) * 100) / 100;
  return { k: k / ui, left: r(left), top: r(top), width: r(w), height: r(h), hint: r(hint), hints: !narrow && left > hint * 11 };
}


export const RECENT = 20;
export const KEEP = 180;

export interface Opening {
  asked?: { app?: string; params?: Params };
  banner?: { app: string; params?: Params; run?: unknown } | null;
  away: number;
  held: boolean;
  locked: boolean;
  notices: number; fresh: number;
  has(app: string): boolean;
}
export type Landing =
  | { to: 'app'; app: string; params: Params; banner: boolean }
  | { to: 'run' }
  | { to: 'resume' }
  | { to: 'lock' }
  | { to: 'home' };

export function landing(o: Opening): Landing {
  if (o.asked?.app && o.has(o.asked.app)) return { to: 'app', app: o.asked.app, params: o.asked.params ?? {}, banner: false };
  const b = o.banner;
  if (b?.run) return { to: 'run' };
  if (b && o.has(b.app)) return { to: 'app', app: b.app, params: b.params ?? {}, banner: true };
  if (o.away >= 0 && o.away < RECENT) {
    if (o.held) return { to: 'resume' };
    return { to: o.notices > 0 && (o.locked || o.fresh > 0) ? 'lock' : 'home' };
  }
  return { to: o.notices > 0 ? 'lock' : 'home' };
}

export const linked = (p?: Params) => !!p && Object.values(p).some((v) => v !== undefined);


export const ARROWS = '←↑↓→';

export interface Shown { keys: string[]; pad: string[]; label: string }

const PAD: Record<string, string> = {
  enter: 'A', return: 'A', '↵': 'A', '⏎': 'A', space: 'A', spacebar: 'A',
  esc: 'B', escape: 'B', backspace: 'B', '⌫': 'B', bksp: 'B',
  e: 'X', r: 'Y', f: 'Y',
  q: 'LB', '[': 'LB', c: 'RB', ']': 'RB',
  '+': 'RT', '=': 'RT', pageup: 'RT', pgup: 'RT', '-': 'LT', '−': 'LT', pagedown: 'LT', pgdn: 'LT',
  '↑': 'D-pad ↑', '↓': 'D-pad ↓', '←': 'D-pad ←', '→': 'D-pad →',
  up: 'D-pad ↑', down: 'D-pad ↓', left: 'D-pad ←', right: 'D-pad →',
  arrowup: 'D-pad ↑', arrowdown: 'D-pad ↓', arrowleft: 'D-pad ←', arrowright: 'D-pad →',
  w: 'D-pad ↑', s: 'D-pad ↓', a: 'D-pad ←', d: 'D-pad →',
  arrows: 'D-pad', wasd: 'D-pad',
};
const CAP: Record<string, string> = {
  backspace: '⌫', escape: 'Esc', esc: 'Esc', return: 'Enter', '↵': 'Enter', '⏎': 'Enter',
  arrowup: '↑', arrowdown: '↓', arrowleft: '←', arrowright: '→', up: '↑', down: '↓', left: '←', right: '→',
  pageup: 'PgUp', pagedown: 'PgDn', '=': '+',
};
const PAD_NAME: Record<string, string> = { pada: 'A', padb: 'B', padx: 'X', pady: 'Y', padlb: 'LB', padrb: 'RB', padlt: 'LT', padrt: 'RT', l1: 'LB', r1: 'RB', l2: 'LT', r2: 'RT', dpad: 'D-pad', 'd-pad': 'D-pad', l3: 'LS', r3: 'RS' };

const low = (k: string) => k.trim().toLowerCase();
const arrows = (k: string) => /^[↑↓←→]{2,}$/.test(k);

function split(keys: string | readonly string[]): string[] {
  const out: string[] = [];
  for (const raw of typeof keys === 'string' ? [keys] : keys ?? []) {
    const k = String(raw ?? '').trim();
    if (!k) continue;
    if (arrows(k)) out.push(...k);
    else if (k.length > 2 && /^[^/\s]+(\s*\/\s*[^/\s]+)+$/.test(k)) out.push(...k.split('/').map((q) => q.trim()));
    else out.push(k);
  }
  return out;
}

export function padFor(keys: readonly string[]): string[] {
  const out: string[] = [];
  for (const k of keys) {
    const b = PAD[low(k)];
    if (b) out.push(b);
    else if (/^[+-]{2}$/.test(k)) out.push(PAD[k[0]], PAD[k[1]]);
    else return [];
  }
  return tidyPad(out);
}
function tidyPad(list: string[]) {
  const u = [...new Set(list)];
  return u.filter((b) => b.startsWith('D-pad')).length > 1 ? [...new Set(u.map((b) => (b.startsWith('D-pad') ? 'D-pad' : b)))] : u;
}

export function shown(h: KeyHint, taken: (cap: string) => boolean = () => false): Shown | null {
  const keys = split(h.keys);
  const pad = h.pad === null ? [] : h.pad ? tidyPad(h.pad.filter(Boolean).map((b) => PAD_NAME[low(b)] ?? b)) : padFor(keys);
  const caps = keys.map((k) => {
    const c = CAP[low(k)] ?? (k.length === 1 ? k.toUpperCase() : k);
    if (!taken(c)) return c;
    return SPARE[c]?.find((q) => !taken(q)) ?? '';
  });
  const kb = caps.every(Boolean) ? caps : [];
  return kb.length || pad.length ? { keys: kb, pad, label: h.label } : null;
}
const SPARE: Record<string, string[]> = { R: ['F'], F: ['R'], Q: ['['], C: [']'], Enter: ['Space'], Space: ['Enter'] };

export interface Where {
  at: 'lock' | 'home' | 'app';
  pick: boolean;
  adjust?: boolean;
  tabs?: boolean;
  sheet?: boolean;
  away?: string;
  awayPad?: string;
}

export function hintsFor(w: Where): Shown[] {
  const out: Shown[] = [];
  const add = (keys: string[], pad: string[], label: string) => out.push({ keys, pad, label });
  if (w.at === 'lock') {
    add(['Enter'], ['A'], w.pick ? 'Open' : 'Unlock');
    add(['⌫'], ['B'], 'Close');
  } else if (w.at === 'home') {
    add([ARROWS], ['D-pad'], 'Move');
    add(['Enter'], ['A'], 'Open');
    add(['⌫'], ['B'], 'Close');
  } else {
    if (w.tabs) add(['Q', 'C'], ['LB', 'RB'], 'Tabs');
    if (w.adjust) add(['←', '→'], ['D-pad'], 'Adjust');
    if (w.pick) add(['Enter'], ['A'], 'Select');
    add(['⌫'], ['B'], w.sheet ? 'Done' : 'Back');
    if (w.away || w.awayPad) add(w.away ? [w.away] : [], w.awayPad ? [w.awayPad] : [], 'Close');
  }
  return out;
}


export class Sway {
  x = 0; y = 0; turn = 0;
  private amount = 0;
  private phase = 0;
  private lean = 0;
  step(dt: number, speed: number, side = 0): boolean {
    const want = clamp((speed - 0.3) / 1.2, 0, 1);
    if (!want && !this.amount && !this.lean) return false;
    dt = clamp(dt, 0, 0.1);
    this.amount += (want - this.amount) * (1 - Math.exp(-dt * (want > this.amount ? 5 : 7)));
    this.lean += (clamp(side, -1, 1) * want - this.lean) * (1 - Math.exp(-dt * 5));
    if (!want && this.amount < 0.01) { this.rest(); return true; }
    this.phase = (this.phase + dt * Math.PI * 2 * 0.95) % (Math.PI * 2);
    const a = this.amount, s = Math.sin(this.phase);
    this.x = s * 1.3 * a - this.lean * 2;
    this.y = -Math.abs(Math.cos(this.phase)) * 2.2 * a;
    this.turn = s * 0.22 * a + this.lean * 0.5;
    return true;
  }
  rest() { this.x = this.y = this.turn = this.amount = this.lean = this.phase = 0; }
}
