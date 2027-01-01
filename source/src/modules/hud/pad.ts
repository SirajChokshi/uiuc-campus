import { BINDINGS, PAD_BINDINGS, type Action, type PadLayout } from '../../core/input.ts';
import { garageWords, namesButton } from './nhome/padwords.ts';
import { CarriedStick } from './ninput/stick.ts';
import { keyName } from './util.ts';
import { legacyCap, legacyText, now as live, reach, reachable as reaches, type Act } from '../../core/keys/index.ts';

type Layout = keyof typeof PAD_BINDINGS;
const BUTTONS = ['A', 'B', 'X', 'Y', 'LB', 'RB', 'LT', 'RT', 'View', 'Menu', 'LS', 'RS', 'D-pad ↑', 'D-pad ↓', 'D-pad ←', 'D-pad →'];
export const buttonName = (i: number) => BUTTONS[i] ?? '';

export function padForCode(code: string, layout: Layout = 'foot') {
  const b = Object.entries(PAD_BINDINGS[layout]).find(([, c]) => c === code);
  return b ? buttonName(Number(b[0])) : '';
}

export function padFor(a: string, layout: PadLayout = 'foot', strict = false) {
  if (live.live) {
    const c = layout === 'drive' ? 'drive' : live.context === 'drive' ? 'foot' : live.context;
    if (strict && !reaches(a as Act, c, true)) return '';
    return reach(a as Act, c, true)?.name ?? '';
  }
  const codes: readonly string[] = (BINDINGS as Record<string, readonly string[]>)[a] ?? [];
  if (a === 'left' || a === 'right') return 'LS';
  if (a === 'lookLeft' || a === 'lookRight') return 'RS';
  if (a === 'forward' || a === 'back') return layout === 'foot' ? 'LS' : a === 'forward' ? 'RT' : 'LT';
  const find = (l: PadLayout) => { for (const c of codes) { const n = padForCode(c, l); if (n) return n; } return ''; };
  return find(layout) || (strict ? '' : find(layout === 'foot' ? 'drive' : 'foot'));
}

const BY_NAME = new Map<string, Action>();
for (const a of Object.keys(BINDINGS) as Action[]) if (!/^(forward|back|left|right|look)/.test(a)) BY_NAME.set(keyName(BINDINGS[a][0]), a);

export const padForName = (name: string, layout: PadLayout = 'foot', strict = false) => {
  if (live.live) return legacyCap(name, layout === 'drive' ? 'drive' : live.context === 'drive' ? 'foot' : live.context, true);
  if (name === 'WASD') return layout === 'drive' ? 'RT' : 'LS';
  const a = BY_NAME.get(name);
  return a ? padFor(a, layout, strict) : '';
};

const K = '(WASD|Shift|Space|Tab|Esc|[EFJMPUHRLCTY])';
const VERB = new RegExp(`\\b([Pp]ress|[Hh]old|[Tt]ap) ${K}\\b(?![-'’])`, 'g');
const PAREN = new RegExp(`\\(${K}( to [^)]{1,30})?\\)`, 'g');

export function padText(t: string, layout: PadLayout = 'foot') {
  if (!t) return t;
  if (live.live) return legacyText(t, layout === 'drive' ? 'drive' : live.context === 'drive' ? 'foot' : live.context, true);
  const n = (k: string) => (namesButton(k, t) ? k : padForName(k, layout) || k);
  return garageWords(t, padFor('vehicle')).replace(VERB, (_, v, k) => `${v} ${n(k)}`).replace(PAREN, (_, k, rest = '') => `(${n(k)}${rest})`);
}

const EXTRA: [number, string][] = [[4, 'PadLB'], [5, 'PadRB'], [6, 'PadLT'], [7, 'PadRT']];
const DIRS = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'];

export class MenuPad {
  private held = new Map<string, number>();
  private fresh = true;
  readonly carried = new CarriedStick();

  reset() { this.held.clear(); this.fresh = true; }

  poll(dt: number, down: (c: string) => boolean, pressed: (c: string) => boolean, raw: readonly ({ pressed: boolean } | undefined)[], send: (c: string, repeat: boolean) => void, lift: (c: string) => void) {
    const due = (c: string, on: boolean, hit: boolean) => {
      const t = this.held.get(c);
      if (t === undefined) { if (hit) { if (on) this.held.set(c, c.endsWith('T') ? 0.25 : 0.38); send(c, false); } }
      else if (!on) { this.held.delete(c); lift(c); }
      else if (t - dt <= 0) { this.held.set(c, c.startsWith('Pad') ? 0.2 : 0.09); send(c, true); }
      else this.held.set(c, t - dt);
    };
    for (const [i, c] of EXTRA) {
      const on = !!raw[i]?.pressed;
      if (this.fresh) { if (on) this.held.set(c, Infinity); } else due(c, on, on);
    }
    this.fresh = false;
    for (const c of DIRS) if (!this.carried.hides(c, down(c))) due(c, down(c), pressed(c));
  }
}

export function rawPad(input: { readonly pad: Gamepad | null }) { return input.pad?.buttons ?? []; }
