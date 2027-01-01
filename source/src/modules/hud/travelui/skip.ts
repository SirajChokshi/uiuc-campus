import type { Input } from '../../../core/input.ts';
import { skipsNow } from '../keys-world/screens.ts';

const PLAY_KEY = /^(Key[A-Z]|Digit\d|Numpad\w+|Arrow\w+|Space|Enter|Tab|Escape|Backspace|Shift(Left|Right)|AltLeft|Minus|Equal|Bracket(Left|Right)|Backslash|IntlBackslash|Semicolon|Quote|Backquote|Comma|Period|Slash)$/;

export const skips = (e: Pick<KeyboardEvent, 'code' | 'repeat' | 'ctrlKey' | 'metaKey' | 'altKey'>) =>
  !e.repeat && !e.ctrlKey && !e.metaKey && !(e.altKey && e.code === 'Tab') && PLAY_KEY.test(e.code ?? '');

const UP = { pressed: false, touched: false, value: 0 } as GamepadButton;
const firm = (b: GamepadButton) => b.pressed || b.value > 0.3;
const touched = (b: GamepadButton) => b.pressed || b.value > 0.02;

export class PadTake {
  private pads = new Map<number, { before: Set<number>; taken: Set<number> }>();
  on: (() => boolean) | null = null;

  private of(p: Gamepad) {
    const id = p.index ?? 0;
    let s = this.pads.get(id);
    if (!s) this.pads.set(id, (s = { before: new Set(), taken: new Set() }));
    return s;
  }
  arm(pads: Iterable<Gamepad | null>, on: () => boolean) {
    for (const s of this.pads.values()) s.before.clear();
    for (const p of pads) if (p) {
      const s = this.of(p);
      p.buttons?.forEach((b, i) => { if (b && touched(b) && !s.taken.has(i)) s.before.add(i); });
    }
    this.on = on;
  }
  get idle() { if (this.on) return false; for (const s of this.pads.values()) if (s.taken.size) return false; return true; }

  filter(p: Gamepad): Gamepad {
    const s = this.of(p);
    for (let i = 0; i < Math.min(16, p.buttons?.length ?? 0); i++) {
      const b = p.buttons[i];
      if (!b) continue;
      if (s.taken.has(i) || s.before.has(i)) { if (!touched(b)) { s.taken.delete(i); s.before.delete(i); } }
      else if (this.on && firm(b)) {
        s.taken.add(i);
        if (!this.on()) { s.taken.delete(i); s.before.add(i); }
      }
    }
    if (!s.taken.size) return p;
    return {
      id: p.id, index: p.index, connected: p.connected, mapping: p.mapping, timestamp: p.timestamp, axes: p.axes,
      buttons: Array.from(p.buttons, (b, i) => (s.taken.has(i) ? UP : b)), vibrationActuator: p.vibrationActuator, hapticActuators: p.hapticActuators,
    } as unknown as Gamepad;
  }
}

function pads(): Gamepad[] {
  try { return Array.from(navigator.getGamepads?.() ?? []).filter((p): p is Gamepad => !!p?.connected && p.mapping === 'standard'); } catch { return []; }
}

export class Skip {
  private input: Input;
  private on: (() => void) | null = null;
  private keys = new Set<string>();
  private pad = new PadTake();

  constructor(input: Input) {
    this.input = input;
    addEventListener('keydown', (e) => {
      if (this.keys.has(e.code)) { if (e.repeat) return this.eat(e); this.keys.delete(e.code); }
      if (!this.on || (input.controls ? !skipsNow(input.controls, e, skips(e)) : !skips(e) || input.keyDown(e.code)) || e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (!this.fire(false)) return;
      this.keys.add(e.code);
      this.eat(e);
    }, true);
    addEventListener('keyup', (e) => { if (this.keys.delete(e.code)) this.eat(e); }, true);
    addEventListener('blur', () => this.keys.clear());
  }

  private eat(e: KeyboardEvent) { e.preventDefault(); e.stopImmediatePropagation(); }
  private fire(pad: boolean) {
    if (!this.on || this.input.blocked) return false;
    this.input.usingPad = pad;
    const on = this.on;
    this.disarm();
    on();
    return true;
  }

  arm(on: () => void) {
    this.on = on;
    this.pad.arm(pads(), () => this.fire(true));
    this.input.padFilter = (p) => {
      const out = this.pad.filter(p);
      if (this.pad.idle) this.input.padFilter = null;
      return out;
    };
  }
  disarm() {
    this.on = null;
    this.pad.on = null;
    if (this.pad.idle) this.input.padFilter = null;
  }
}
