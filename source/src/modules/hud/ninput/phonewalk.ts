import { BINDINGS } from '../../../core/input.ts';
import { keymap } from '../../../core/keymap.ts';
import { strolls } from '../../../core/keys/keys-world/menu.ts';
import type { App, Screen } from '../app.ts';
import { canStroll, PhoneInHand, setStroll, type Stroll } from '../../player/ninput/stroll.ts';
import { hint, show } from '../dom.ts';

const MOVES = ['forward', 'left', 'back', 'right'] as const;
const DPAD: Record<string, number> = { ArrowUp: 12, ArrowDown: 13, ArrowLeft: 14, ArrowRight: 15 };

export function walkKey(physical: string) {
  if (keymap.live) return strolls(physical);
  if (physical === 'Enter' || physical === 'NumpadEnter') return '';
  const code = keymap.code(physical);
  return MOVES.some((a) => BINDINGS[a][0] === code) ? code : '';
}

export function walkStick(x = 0, y = 0): [number, number] {
  const m = Math.hypot(x, y);
  if (!(m > 0.2)) return [0, 0];
  const k = Math.min(1, (m - 0.2) / 0.75) / m;
  return [x * k, -y * k];
}

export class PhoneWalk {
  private app: App;
  private el: HTMLElement;
  private hand = new PhoneInHand();
  private tip: HTMLElement;
  private walking = false;
  private away = false;
  private s: Stroll = { x: 0, y: 0, on: () => this.walking && this.el.isConnected && !this.el.hidden && this.read() };

  constructor(app: App, el: HTMLElement) {
    this.app = app; this.el = el;
    this.tip = hint('WASD', 'Walk', ['LS']);
    this.tip.hidden = true;
    el.querySelector('.gc-foot')?.prepend(this.tip);
    addEventListener('blur', () => { this.away = true; });
  }

  open() {
    const { ctx } = this.app;
    this.walking = canStroll(ctx);
    this.away = false;
    ctx.input.strolling = this.walking;
    setStroll(ctx.input, this.walking ? this.s : null);
    show(this.tip, this.walking);
    const cap = this.tip.querySelector('kbd');
    if (cap) cap.textContent = keymap.label('WASD');
    this.frame(0);
  }

  close() {
    this.walking = false;
    this.app.ctx.input.strolling = false;
    setStroll(this.app.ctx.input, null);
    this.hand.stop();
  }

  key(c: string, e?: KeyboardEvent): true | 'pass' | null {
    if (!this.walking) return null;
    if (e) return walkKey(c) ? 'pass' : null;
    const b = DPAD[c], pad = this.app.ctx.input.pad;
    return b !== undefined && pad && !pad.buttons[b]?.pressed ? true : null;
  }

  frame(dt: number) {
    if (!this.walking) return;
    const { ctx } = this.app, P = ctx.services.player;
    this.hand.update(P.character, canStroll(ctx) && !P.performing && !P.traversing, dt);
  }

  private read() {
    const { ctx } = this.app, i = ctx.input, s = this.s;
    s.x = s.y = 0;
    if (!canStroll(ctx)) return true;
    const k = (a: (typeof MOVES)[number]) => (i.keyDown(BINDINGS[a][0]) ? 1 : 0);
    s.x = k('right') - k('left'); s.y = k('forward') - k('back');
    const axes = i.usingPad ? i.pad?.axes : undefined;
    if (axes) {
      const [x, y] = walkStick(axes[0], axes[1]);
      if (!x && !y) this.away = false;
      else if (!this.away && !s.x && !s.y) { s.x = x; s.y = y; }
    }
    return true;
  }
}

export function walkWithPhone(app: App, phone: Screen) {
  const w = new PhoneWalk(app, phone.el);
  const shown = phone.onShow?.bind(phone), closed = phone.onClose?.bind(phone), key = phone.key?.bind(phone), frame = phone.frame?.bind(phone);
  phone.onShow = () => { shown?.(); w.open(); };
  phone.onClose = () => { w.close(); closed?.(); };
  phone.key = (c, r, e) => w.key(c, e) ?? key?.(c, r, e) ?? false;
  phone.frame = (dt) => { frame?.(dt); w.frame(dt); };
}
