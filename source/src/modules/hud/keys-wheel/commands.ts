import { layout } from '../../../core/keys/layout.ts';
import { controlName } from '../../../core/keys/prompt.ts';
import { BUTTONS, KEYS, MENU_PAD, PAD, PAD_NAMES, useIn, type Act, type Context, type Does, type Use } from '../../../core/keys/scheme.ts';

export type Opener = 'wheel' | 'radioWheel';
export type Command = 'pick' | 'close' | 'flip' | 'other' | 'next' | 'prev' | 'again';

const opens = (d: Does | undefined): Opener | '' => (d === 'wheel' ? 'wheel' : d === 'tuner' ? 'radioWheel' : '');
const menuButton = (code: string) => Number(Object.keys(MENU_PAD).find((b) => MENU_PAD[Number(b)] === code));

const PICK = menuButton('Enter'), BACK = menuButton('Escape');
const PREV = menuButton('ArrowLeft'), NEXT = menuButton('ArrowRight');
const FLIP = PAD.RB;
const ENTER = ['Enter', 'NumpadEnter'];
const CLICK = 'Mouse0', UNCLICK = 'Mouse2';

function openers(c: Context, by: Opener): string[] {
  return KEYS.filter((s) => opens(useIn(s, c)?.does) === by).flatMap((s) => layout.keysOf(s.id));
}
export const openerOf = (b: number, c: Context) => opens(useIn(BUTTONS.find((x) => x.b === b) ?? { use: {} }, c)?.does);

const doesOf = (code: string, c: Context) => {
  for (const s of KEYS) { const u = useIn(s, c); if (u && layout.keysOf(s.id).includes(code)) return u.does; }
  return undefined;
};

export function flipKey(c: Context, by: Opener): string {
  const other = openers(c, by === 'wheel' ? 'radioWheel' : 'wheel')[0];
  if (other) return other;
  for (const id of ['quick', 'more']) {
    const k = layout.keyOf(id);
    if (k && !opens(doesOf(k, c))) return k;
  }
  return '';
}

export interface Inside { context: Context; by: Opener; latched: boolean; pages: number }

export function keyCommand(code: string, w: Inside): Command | '' {
  const d = doesOf(code, w.context), o = opens(d);
  if (o) {
    if (o !== w.by) return w.pages > 1 ? 'other' : 'close';
    return w.latched ? 'again' : '';
  }
  if (d === 'pause') return 'close';
  if (code === CLICK) return 'pick';
  if (code === UNCLICK && (!d || d === 'jump' || d === 'sprint')) return 'close';
  if (ENTER.includes(code) && !moves(d)) return 'pick';
  if (d === 'lookLeft') return 'prev';
  if (d === 'lookRight') return 'next';
  if (w.pages > 1 && code === flipKey(w.context, w.by)) return 'flip';
  if (d === 'dismiss') return 'close';
  return '';
}

const moves = (d: Does | undefined) => d === 'forward' || d === 'back' || d === 'left' || d === 'right';

export function padCommand(b: number, w: Inside): Command | '' {
  const o = openerOf(b, w.context);
  if (o) return o !== w.by ? (w.pages > 1 ? 'other' : 'close') : w.latched ? 'again' : '';
  if (b === PICK) return 'pick';
  if (MENU_PAD[b] === 'Escape') return 'close';
  if (b === FLIP) return w.pages > 1 ? 'flip' : '';
  if (b === PREV) return 'prev';
  if (b === NEXT) return 'next';
  return '';
}

function openerName(by: Opener, c: Context, pad: boolean) {
  if (pad) { const b = BUTTONS.find((x) => openerOf(x.b, c) === by); return b ? PAD_NAMES[b.b] : controlName(by, c, true); }
  const k = openers(c, by)[0];
  return k ? layout.name(k) : controlName(by, c, false);
}

export interface Hint { caps: string[]; label: string; before?: string }

export function hints(w: Inside, pad: boolean, lit: boolean, sure: boolean): Hint[] {
  const c = w.context, name = (code: string) => layout.name(code), out: Hint[] = [];
  const add = (caps: string[], label: string, before?: string) => { const k = caps.filter(Boolean); if (k.length) out.push({ caps: k, label, before }); };
  const held = openerName(w.by, c, pad);
  add([controlName('look', c, pad)], 'Choose');
  if (!w.latched) {
    add([held], lit ? 'Select' : 'Cancel', 'Release');
    if (lit) add([pad ? PAD_NAMES[BACK] : controlName('pause', c, false)], 'Cancel');
    return out;
  }
  const enter = ENTER.find((k) => keyCommand(k, w) === 'pick');
  add(pad ? [PAD_NAMES[PICK]] : [controlName('attack', c, false), enter ? name(enter) : ''], sure ? 'Confirm' : 'Select');
  add([pad ? PAD_NAMES[BACK] : controlName('pause', c, false), held], 'Close');
  return out;
}

export function flipName(w: Inside, pad: boolean) {
  if (pad) return PAD_NAMES[FLIP];
  const k = flipKey(w.context, w.by);
  return k ? layout.name(k) : '';
}

export function shortcut(a: Act, c: Context, pad: boolean, offered: Act | '' = '') {
  const sends = (u: Use | undefined) => !!u && (u.does === a || (u.does === 'more' && (offered || u.idle) === a));
  if (pad) { const b = BUTTONS.find((x) => sends(useIn(x, c))); return b ? PAD_NAMES[b.b] : ''; }
  const s = KEYS.find((x) => layout.keyOf(x.id) && sends(useIn(x, c)));
  return s ? layout.name(layout.keyOf(s.id)) : '';
}
