import type { Input } from '../../../core/input.ts';
import { menuCode, navigates, strolls } from '../../../core/keys/keys-world/menu.ts';
import { layout } from '../../../core/keys/layout.ts';
import { controlName, now } from '../../../core/keys/prompt.ts';
import type { App, Screen } from '../app.ts';

type Answer = boolean | 'pass';

const MAP_OWN = /^(Key[QFTBCGXLE]|Slash|Equal|Minus|Numpad(Add|Subtract)|Page(Up|Down)|Bracket(Left|Right)|Home|Delete|Digit0)$/;
const STEERS = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyE']);

export function screenCode(code: string, kind: Screen['toggle']) {
  if (navigates(code) || (kind === 'map' && MAP_OWN.test(code)) || (kind === 'phone' && /^Digit/.test(code))) return code;
  const c = menuCode(code);
  return STEERS.has(c) ? c : code;
}

export const closeCap = () => (now.live ? controlName('map', now.context, false) || 'Esc' : 'M');

export class ScreenKeys {
  private input: Input;
  private sent = new Map<string, string>();
  private wrapped = new WeakSet<Screen>();
  constructor(input: Input) { this.input = input; }

  static watch(app: Pick<App, 'push' | 'close'>, input: Input) {
    const K = new ScreenKeys(input), push = app.push;
    app.push = (s) => { K.wrap(s, () => (s.back ? s.back() : app.close(s))); push.call(app, s); };
    addEventListener('blur', () => K.sent.clear());
  }

  wrap(s: Screen, back?: () => void) {
    if (this.wrapped.has(s)) return;
    this.wrapped.add(s);
    const key = s.key?.bind(s), up = s.keyUp?.bind(s);
    s.key = (c, r, e) => (e && this.input.controls ? this.key(s, (k) => key?.(k, r, e) ?? false, c, r, e, back) : key?.(c, r, e) ?? false);
    if (up) s.keyUp = (c) => { const k = this.sent.get(c) ?? c; this.sent.delete(c); up(k); };
  }

  private key(s: Screen, ask: (c: string) => Answer, code: string, repeat: boolean, e: KeyboardEvent, back?: () => void): Answer {
    const typing = e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement;
    if (typing) return ask(code);
    if (!repeat) this.input.controls!.overhear(code);
    if ((s.toggle === 'map' || s.toggle === 'phone') && !navigates(code) && layout.moved(s.toggle) && layout.keyOf(s.toggle) === code) return false;
    if (repeat && code === 'Backspace' && s.toggle === 'phone') return true;
    if ((s.toggle === 'phone' && this.input.strolling && strolls(code)) || s.el.querySelector?.('.gc-page-controls:not([hidden])')) return ask(code);
    const c = (repeat && this.sent.get(code)) || screenCode(code, s.toggle);
    if (c !== code) this.sent.set(code, c); else this.sent.delete(code);
    const r = ask(c);
    if (!r && back && c === 'Backspace' && s.toggle === 'phone') { back(); return true; }
    return r;
  }
}

export function nameClose(root: HTMLElement) {
  if (!now.live) return;
  const cap = root.querySelector('.gc-mapkeys > :last-child .gc-kb-only kbd');
  if (cap) cap.textContent = closeCap();
}

export function skipsNow(R: NonNullable<Input['controls']>, e: KeyboardEvent, plain: boolean) {
  if (e.repeat || e.ctrlKey || e.metaKey || R.has(e.code)) return false;
  if (e.altKey && !R.owns('AltLeft') && !R.owns('AltRight')) return false;
  return plain || R.owns(e.code);
}
