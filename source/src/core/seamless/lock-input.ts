
import type { Action, Input } from '../input.ts';
import type { Interactions } from '../interactions.ts';
import { keymap } from '../keymap.ts';
import { lockOf } from './lock.ts';

const UP = { pressed: false, touched: false, value: 0 } as GamepadButton;

export function restingPad(p: Gamepad): Gamepad {
  return {
    id: p.id, index: p.index, connected: p.connected, mapping: p.mapping, timestamp: p.timestamp,
    axes: Array.from(p.axes ?? [], () => 0), buttons: Array.from(p.buttons ?? [], () => UP),
    vibrationActuator: p.vibrationActuator, hapticActuators: p.hapticActuators,
  } as unknown as Gamepad;
}

interface Inner {
  down: Set<string>; kept: Set<string>; up: Set<string>; stale: Set<number>; idle: Set<'move' | 'look' | 6 | 7>;
  canvas: HTMLCanvasElement;
  dropAll(): void;
}
const typing = (e: Event) => e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement;

export function guardInput(ctx: { input: Input; interactions: Interactions }) {
  const lock = lockOf(ctx), I = ctx.input, prompts = ctx.interactions, P = I as unknown as Inner;
  const deaf = () => lock.held && !I.blocked;
  const spent = new Set<string>();
  let using: Action | null = null;
  let began: Action | null = null;

  const pad = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(I), 'pad')!.get!.bind(I) as () => Gamepad | null;
  let open = false;
  Object.defineProperty(I, 'pad', { configurable: true, get: () => { const p = pad(); return p && !open && deaf() ? restingPad(p) : p; } });

  lock.watch((on) => {
    began = on ? using : null;
    for (const k of [...P.down, ...P.kept]) if (!k.startsWith('Mouse')) spent.add(k);
    open = true;
    try { P.dropAll(); } finally { open = false; }
    P.up.clear();
  });

  addEventListener('keydown', (e) => {
    if (typing(e) || I.controls) return;
    const code = keymap.code(e.code);
    if (deaf()) spent.add(code); else if (!e.repeat) spent.delete(code);
  }, true);
  addEventListener('keyup', (e) => { spent.delete(keymap.code(e.code)); }, true);
  addEventListener('keydown', (e) => {
    if (!spent.size || typing(e) || I.controls) return;
    const code = keymap.code(e.code);
    if (spent.has(code)) { P.down.delete(code); P.kept.delete(code); }
  });
  const hush = () => { if (lock.held) I.lookX = I.lookY = I.wheel = 0; };
  addEventListener('mousemove', hush);
  P.canvas.addEventListener('wheel', hush, { passive: true });

  const press = I.press.bind(I), held = I.held.bind(I), pressed = I.pressed.bind(I), released = I.released.bind(I), value = I.value.bind(I);
  const keyDown = I.keyDown.bind(I), keyPressed = I.keyPressed.bind(I), padHeld = I.padHeld.bind(I), poll = I.pollPad.bind(I), end = I.endFrame.bind(I);
  I.press = (code) => { if (!deaf()) press(code); };
  I.held = (a) => !lock.held && held(a);
  I.released = (a) => !lock.held && released(a);
  I.value = (a) => (lock.held ? 0 : value(a));
  I.keyDown = (c) => !deaf() && keyDown(c);
  I.keyPressed = (c) => !deaf() && keyPressed(c);
  I.padHeld = (b) => !deaf() && padHeld(b);
  I.endFrame = () => { began = null; end(); };
  I.pollPad = () => {
    if (!deaf()) return poll();
    const filter = I.padFilter;
    const down: number[] = [];
    const mute = (p: Gamepad) => {
      const q = filter ? filter(p) : p;
      q.buttons.forEach((b, i) => { if (b?.pressed) down.push(i); });
      return restingPad(q);
    };
    I.padFilter = mute;
    try { poll(); } finally { if (I.padFilter === mute) I.padFilter = filter; }
    for (const b of down) P.stale.add(b);
    for (const c of ['move', 'look', 6, 7] as const) P.idle.add(c);
  };

  const update = prompts.update.bind(prompts);
  let asking = false;
  I.pressed = (a) => {
    if (lock.held) return !asking && a === began;
    const hit = pressed(a);
    if (asking && hit) using = a;
    return hit;
  };
  prompts.update = (pos, from) => {
    hush();
    if (lock.held) { prompts.active = []; return; }
    asking = true;
    try { update(pos, from); } finally { asking = false; using = null; }
  };
}
