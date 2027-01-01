import { keymap } from './keymap.ts';
import { Router } from './keys/router.ts';
import { isAlt, judge } from './keys/keys-world/chords.ts';
import { holdsFree } from './keys/keys-world/free.ts';
import { EXTRA, type Act, type Context } from './keys/scheme.ts';
import { mayFight, sendable, situationNow } from './keys/peaceful-controls/index.ts';
import { calmPad, codeAllowed, withheldButton } from './keys/peaceful-controls/codes.ts';
import { inTransit } from './seamless/lock.ts';
import { Latches, TUNING, type Tuning } from './ninput/tuning.ts';

export const BINDINGS = {
  forward: ['KeyW', 'ArrowUp'],
  back: ['KeyS', 'ArrowDown'],
  left: ['KeyA', 'ArrowLeft'],
  right: ['KeyD', 'ArrowRight'],
  sprint: ['ShiftLeft', 'ShiftRight'],
  jump: ['Space'],
  interact: ['KeyE'],
  vehicle: ['KeyF'],
  attack: ['KeyJ'],
  heal: ['KeyG'],
  horn: ['KeyH'],
  radio: ['KeyR'],
  camera: ['KeyC'],
  map: ['KeyM'],
  phone: ['KeyP', 'Tab'],
  unstick: ['KeyU'],
  walk: ['AltLeft'],
  pause: ['Escape'],
  lights: ['KeyL'],
  time: ['KeyT'],
  weather: ['KeyY'],
  lookLeft: ['KeyQ'],
  lookRight: ['KeyZ'],
  skateboard: ['KeyB'],
  slide: ['KeyX'],
} as const;

export type Action = keyof typeof BINDINGS;
const CODES = { ...BINDINGS, ...EXTRA, attack: ['KeyJ', 'Mouse0'] } as unknown as Record<Action, readonly string[]>;
export const codeOf = (a: Act) => CODES[a as Action][0];
keymap.use(BINDINGS);

export type PadLayout = 'foot' | 'drive';

export const PAD_BINDINGS: Record<PadLayout | 'menu', Record<number, string>> = {
  foot: { 0: 'Space', 1: 'ShiftLeft', 2: 'KeyE', 3: 'KeyF', 5: 'KeyB', 7: 'KeyJ', 8: 'KeyM', 9: 'Escape', 10: 'ShiftLeft', 11: 'KeyC', 12: 'Tab', 13: 'KeyU', 14: 'KeyY', 15: 'KeyT' },
  drive: { 0: 'Space', 1: 'ShiftLeft', 2: 'KeyE', 3: 'KeyF', 4: 'KeyR', 5: 'Space', 8: 'KeyM', 9: 'Escape', 10: 'KeyH', 11: 'KeyC', 12: 'Tab', 13: 'KeyU', 14: 'KeyY', 15: 'KeyL' },
  menu: { 0: 'Enter', 1: 'Escape', 2: 'KeyE', 3: 'KeyF', 8: 'KeyM', 9: 'Escape', 12: 'ArrowUp', 13: 'ArrowDown', 14: 'ArrowLeft', 15: 'ArrowRight' },
};
export const CLASSIC_PAD = { foot: { ...PAD_BINDINGS.foot }, drive: { ...PAD_BINDINGS.drive }, menu: { ...PAD_BINDINGS.menu } };
const MENU_STICK = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'];
const MOVE_KEYS = new Set<string>([...BINDINGS.forward, ...BINDINGS.back, ...BINDINGS.left, ...BINDINGS.right, ...BINDINGS.sprint, ...BINDINGS.walk]);
const BOUND = new Set<string>(Object.values(BINDINGS).flat());
const SYSTEM_KEY = /^(Audio|Media|Brightness|Launch|Fn|CapsLock|NumLock|ScrollLock|Control|PrintScreen)|^$/;
const CLAIM = 0.3;

function connectedPads(): Gamepad[] {
  const out: Gamepad[] = [];
  try {
    for (const p of navigator.getGamepads?.() ?? []) if (p?.connected && p.mapping === 'standard') out.push(p);
  } catch {   }
  return out;
}
const busy = (p: Gamepad) => p.buttons.some((b) => b?.pressed || b?.value > CLAIM) || Math.hypot(p.axes[0] ?? 0, p.axes[1] ?? 0) > 0.4 || Math.hypot(p.axes[2] ?? 0, p.axes[3] ?? 0) > 0.4;

function stick(x = 0, y = 0, dead = 0.15): [number, number] {
  const m = Math.hypot(x, y);
  if (!(m >= dead)) return [0, 0];
  const k = Math.min(1, (m - dead) / (0.95 - dead)) / m;
  return [x * k, y * k];
}

export class MouseGuard {
  private last = -Infinity;
  private rate = 0;
  private dropped = false;
  private fresh = true;

  reset(now: number) { this.last = now; this.rate = 0; this.dropped = false; this.fresh = true; }

  pass(dx: number, dy: number, now: number) {
    if (!Number.isFinite(dx) || !Number.isFinite(dy)) return false;
    const d = Math.hypot(dx, dy), gap = Math.min(50, Math.max(8, now - this.last));
    const recent = now - this.last > 120 ? 0 : this.rate;
    this.last = now;
    const most = this.fresh ? 200 : Math.max(450, 24 * Math.min(gap, 34));
    this.fresh = false;
    if (!this.dropped && d > most && d / gap > 5 * recent) { this.dropped = true; return false; }
    this.dropped = false;
    this.rate = Math.max(d / gap, recent * 0.7);
    return true;
  }
}

export class Input {
  private down = new Set<string>();
  private hit = new Set<string>();
  private up = new Set<string>();
  lookX = 0;
  lookY = 0;
  wheel = 0;
  blocked = false;
  sensitivity = 1;
  invertY = false;
  vibration = true;
  tuning: Tuning = { ...TUNING };
  readonly latches = new Latches();
  stickX = 0;
  stickY = 0;
  padLayout: PadLayout = 'foot';
  usingPad = false;
  lockRefused = false;
  private padDown = new Map<string | number, string>();
  private analog = new Map<Action, number>();
  private stale = new Set<number>();
  private padSeen: number[] = [];
  private padWas = '';
  private padAt = -1;
  private pushed = false;
  private idle = new Set<'move' | 'look' | 6 | 7>();
  strolling = false;
  private kept = new Set<string>();
  private resume = false;
  private everLocked = false;
  private asking = false;
  padFilter: ((p: Gamepad) => Gamepad) | null = null;
  private canvas: HTMLCanvasElement;
  private guard = new MouseGuard();
  private dragging = false;
  private menuHit = new Set<string>();
  private pedals = new Set<number>();
  controls: Router | null = null;
  before: ((dt: number) => void) | null = null;
  attach() {
    const I = this;
    if (this.controls) return this.controls;
    const R = (this.controls = new Router({
      get blocked() { return I.blocked; }, get strolling() { return I.strolling; },
      press: (c) => I.press(c), release: (c) => { if (!I.padHolds(c)) I.release(c); },
      keyDown: (c) => I.keyDown(c), keyPressed: (c) => I.keyPressed(c),
    }, codeOf));
    R.deaf = () => !I.blocked && inTransit(I);
    return R;
  }
  private means = (b: number) => this.controls?.means(b) ?? '';
  padKey(b: number) { const k = this.padDown.get(b); return k && this.withheld(k) ? undefined : k; }
  private get situation(): Context { return situationNow(this.controls?.context ?? null, this.padLayout === 'drive'); }
  private withheld(code: string) { return !mayFight() && !this.blocked && !codeAllowed(code, this.situation); }
  private refuses(a: Action) { return !mayFight() && !sendable(a, this.situation); }
  private calm() {
    if (mayFight() || this.blocked) return;
    for (const k of this.down) if (this.withheld(k)) this.down.delete(k);
    for (const k of this.hit) if (this.withheld(k)) this.hit.delete(k);
    for (const k of this.up) if (this.withheld(k)) this.up.delete(k);
  }

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.lockRefused = typeof canvas.requestPointerLock !== 'function';
    addEventListener('keydown', (e) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (this.controls && e.code !== 'MetaLeft' && e.code !== 'MetaRight') { this.routed(e, this.controls); return; }
      if (e.code === 'Tab' || e.code === 'Space' || e.code.startsWith('Arrow') || e.code === 'AltLeft') e.preventDefault();
      else if (e.altKey && !e.ctrlKey && !e.metaKey && BOUND.has(e.code)) e.preventDefault();
      if (e.code === 'MetaLeft' || e.code === 'MetaRight') { this.dropKeys(); return; }
      const code = keymap.code(e.code);
      if (keymap.moved(e.code) && !e.metaKey && !e.ctrlKey) e.preventDefault();
      if (e.metaKey || (e.ctrlKey && !MOVE_KEYS.has(code))) return;
      if (!SYSTEM_KEY.test(e.code)) this.usingPad = false;
      if (e.repeat) { if (!this.withheld(code)) this.down.add(code); }
      else { if (MOVE_KEYS.has(code) && (!this.blocked || this.strolling)) this.kept.add(code); this.press(code); }
    });
    addEventListener('keyup', (e) => {
      if (e.code === 'AltLeft' && !(e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement)) e.preventDefault?.();
      if (this.controls) {
        if (isAlt(e.code) && this.controls.owns(e.code)) e.preventDefault?.();
        this.controls.watch.lift(e.code);
        if (this.letGo(e.code)) return;
        const c = keymap.code(e.code);
        if (this.controls.holds(c) || this.padHolds(c)) return;
      }
      const code = keymap.code(e.code);
      this.kept.delete(code);
      if (e.code === 'MetaLeft' || e.code === 'MetaRight') this.dropKeys();
      this.release(code);
    });
    addEventListener('blur', () => this.dropAll());
    globalThis.document?.addEventListener?.('visibilitychange', () => { if (document.hidden) this.dropAll(); });
    canvas.addEventListener('mousedown', (e) => {
      this.usingPad = false;
      if (e.button === 1 || e.button > 2) e.preventDefault?.();
      const m = `Mouse${e.button}`, R = this.controls;
      if (!this.locked && !this.blocked) {
        if (!this.dragging || !R) { this.travel = 0; this.dragBy = e.button; }
        this.asking = this.dragging = true; this.lock();
        if (R && this.lockRefused && holdsFree(R.means(m), e.button)) { R.overhear(m); for (const c of R.down(m, m)) this.press(c); }
      }
      else if (R && !this.blocked) { R.overhear(m); for (const c of R.down(m, m)) this.press(c); }
      else this.press(m);
    });
    addEventListener('mouseup', (e) => {
      if (e.button > 2 && (this.locked || e.target === canvas || this.controls)) e.preventDefault?.();
      const m = `Mouse${e.button}`;
      if (this.controls && this.lockRefused && this.dragging && this.dragBy === e.button && this.travel < 6 && !this.blocked && !this.controls.has(m)) this.controls.tap(m);
      if (!e.buttons) this.dragging = false;
      if (this.controls) { this.controls.watch.lift(m); if (this.letGo(m)) return; }
      this.release(m);
    });
    addEventListener('mousemove', (e) => {
      const dx = e.movementX, dy = e.movementY;
      if (this.locked) {
        if (!this.guard.pass(dx, dy, e.timeStamp ?? performance.now())) return;
        this.lookX += dx; this.lookY += dy; if (Math.abs(dx) + Math.abs(dy) > 4) this.usingPad = false;
      } else if (this.dragging && e.buttons) {
        this.usingPad = false;
        if (!this.blocked && Number.isFinite(dx + dy)) { this.lookX += dx; this.lookY += dy; this.travel += Math.abs(dx) + Math.abs(dy); }
      } else this.dragging = false;
    });
    globalThis.document?.addEventListener?.('pointerlockchange', () => {
      this.dragging = false;
      if (this.locked) { this.guard.reset(performance.now()); this.everLocked = true; this.lockRefused = this.asking = false; return; }
      for (const k of this.down) if (k.startsWith('Mouse')) this.release(k);
      const R = this.controls;
      if (R) for (let b = 0; b < 5; b++) {
        const m = `Mouse${b}`, codes = R.codes(m) ?? [];
        R.watch.lift(m);
        this.letGo(m);
        for (const c of codes) if (!R.holds(c)) this.hit.delete(c);
      }
    });
    globalThis.document?.addEventListener?.('pointerlockerror', () => { if (this.asking) this.refused(); });
    canvas.addEventListener('wheel', (e) => { this.wheel += Math.sign(e.deltaY); }, { passive: true });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  private travel = 0;
  private dragBy = 0;
  private routed(e: KeyboardEvent, R: Router) {
    const key = e.code ?? '', owns = R.owns(key);
    const alt = !!e.altKey && R.keysDown().some((k) => isAlt(k) && R.owns(k));
    const { claim, keep } = judge(e, owns, alt);
    if (keep || (claim === 'play' && (key === 'Tab' || key === 'Space' || key.startsWith('Arrow')))) e.preventDefault();
    if (e.repeat) {
      R.settle();
      for (const c of R.again(key)) if (!this.withheld(c)) this.down.add(c);
      return;
    }
    if (claim === 'none') return;
    if (claim === 'move' && !MOVE_KEYS.has(codeOf((R.means(key) || 'pause') as Act))) return;
    const plain = this.blocked, rest = BOUND.has(key) || key === 'KeyK' || key === 'KeyN' || key === 'KeyV' ? `~${key}` : key;
    const codes = plain ? R.menu(key) : this.talking ? R.talk(key, rest) : R.down(key, rest);
    R.overhear(key);
    if (!SYSTEM_KEY.test(key)) this.usingPad = false;
    for (const c of codes) { if (MOVE_KEYS.has(c) && (!this.blocked || this.strolling)) this.kept.add(c); this.press(c); }
  }
  private get talking() { return !!this.veto && this.veto('forward', false) && this.veto('phone', false); }
  private letGo(id: string) {
    const R = this.controls!, live = R.has(id), codes = live ? R.end(id) : R.left(id);
    if (!codes) return false;
    for (const c of codes) {
      if (R.holds(c) || R.keeps(c)) continue;
      this.kept.delete(c);
      if (!this.padHolds(c)) this.release(c);
    }
    return true;
  }
  private padHolds(c: string) { for (const k of this.padDown.values()) if (k === c) return true; return false; }

  get locked() { return document.pointerLockElement === this.canvas; }
  lock() {
    try {
      const r = this.canvas.requestPointerLock() as Promise<void> | undefined;
      if (r) { const asked = this.asking; this.asking = false; r.catch((e) => { if (asked && e?.name !== 'WrongDocumentError') this.refused(); }); }
    } catch { this.refused(); }
  }
  unlock() { if (this.locked) document.exitPointerLock(); }
  private refused() { this.asking = false; if (!this.everLocked) this.lockRefused = true; }

  get pad(): Gamepad | null {
    const pads = connectedPads(), p = pads.find((p, i) => (p.index ?? i) === this.padAt) ?? pads[0] ?? null;
    const q = p && this.padFilter ? this.padFilter(p) : p;
    return q && !mayFight() && !this.blocked ? calmPad(q, this.situation, !this.controls) : q;
  }

  press(code: string) {
    if (this.withheld(code)) return;
    if (!this.down.has(code)) { this.hit.add(code); if (this.blocked) this.menuHit.add(code); }
    this.down.add(code);
  }
  release(code: string) { if (this.down.delete(code)) this.up.add(code); }
  clear() {
    this.controls?.clear();
    this.down.clear(); this.dragging = false; this.releasePad();
    if (this.blocked) this.resume = this.kept.size > 0; else this.kept.clear();
  }

  private dropKeys() {
    this.kept.clear(); this.resume = false;
    this.controls?.drop();
    const pad = new Set(this.padDown.values());
    for (const k of this.down) if (!pad.has(k) && !k.startsWith('Mouse')) this.release(k);
  }
  private dropAll() {
    this.kept.clear(); this.resume = false; this.pedals.clear();
    const pad = this.pad;
    if (pad) {
      pad.buttons.forEach((b, i) => { if (b?.pressed) this.stale.add(i); });
      for (const c of ['move', 'look', 6, 7] as const) this.idle.add(c);
    }
    this.controls?.drop();
    this.clear();
    this.hit.clear(); this.menuHit.clear(); this.lookX = this.lookY = this.wheel = 0;
  }

  private releasePad() {
    if (this.blocked && this.padWas === 'drive') {
      if (this.padDown.has('forward')) this.pedals.add(7);
      if (this.padDown.has('back')) this.pedals.add(6);
    }
    for (const b of this.padSeen) this.stale.add(b);
    this.controls?.dropButtons();
    for (const k of this.padDown.values()) if (!this.controls?.holds(k)) this.release(k);
    this.padDown.clear();
    this.padSeen = [];
    this.analog.clear();
    this.stickX = this.stickY = 0;
  }

  private pickPad(): Gamepad | null {
    const pads = connectedPads(), id = (i: number) => pads[i].index ?? i;
    let i = pads.findIndex((_, n) => id(n) === this.padAt);
    if (i < 0 && this.padAt >= 0) { this.releasePad(); this.pedals.clear(); this.stale.clear(); this.idle.clear(); this.pushed = false; if (!pads.length) this.usingPad = false; }
    if (i < 0 && pads.length) i = 0;
    if (pads.length > 1 && !busy(pads[i])) {
      const other = pads.findIndex((p, n) => n !== i && p.buttons.some((b, k) => k < 16 && b?.pressed));
      if (other >= 0) { this.releasePad(); this.pedals.clear(); this.stale.clear(); this.idle.clear(); this.pushed = false; i = other; }
    }
    this.padAt = i < 0 ? -1 : id(i);
    return pads[i] ?? null;
  }

  pollPad() {
    const layout = this.blocked ? 'menu' : this.padLayout;
    let resumed: Set<string> | null = null;
    if (layout !== this.padWas) {
      this.releasePad(); this.padWas = layout;
      if (layout !== 'menu') {
        this.pushed = false;
        if (layout === 'drive' && this.pedals.size) {
          resumed = new Set();
          for (const b of this.pedals) { this.stale.delete(b); resumed.add(b === 7 ? BINDINGS.forward[0] : BINDINGS.back[0]); }
        }
        this.pedals.clear();
      }
    }
    const raw = this.pickPad(), pad = raw && this.padFilter ? this.padFilter(raw) : raw;
    if (this.controls) this.controls.watch.buttons(pad?.buttons, this.means, this.blocked);
    if (!pad && !this.padSeen.length && !this.padDown.size) { this.stickX = this.stickY = 0; this.stale.clear(); return; }
    this.analog.clear();
    this.stickX = this.stickY = 0;
    const now = new Map<string | number, string>(), seen: number[] = [], map = PAD_BINDINGS[layout];
    const hold = (id: number, key?: string) => {
      seen.push(id);
      if (this.stale.has(id)) return;
      if (id !== 16 && !this.padSeen.includes(id)) this.usingPad = true;
      if (key && this.withheld(key)) return;
      if (key) now.set(id, key);
    };
    if (pad) {
      let [lx, ly] = stick(pad.axes[0], pad.axes[1], this.tuning.deadZone), [rx, ry] = stick(pad.axes[2], pad.axes[3], this.tuning.deadZone);
      const rested = (c: 'move' | 'look' | 6 | 7, on: boolean) => { if (!on) this.idle.delete(c); return !this.idle.has(c); };
      if (!rested('move', !!(lx || ly))) lx = ly = 0;
      if (!rested('look', !!(rx || ry))) rx = ry = 0;
      const t6 = rested(6, pad.buttons[6]?.value > 0.02), t7 = rested(7, pad.buttons[7]?.value > 0.02);
      const R = layout === 'menu' ? null : this.controls;
      if (R) {
        R.keepButtons(pad.buttons.flatMap((b, i) => (b?.pressed ? [i] : [])));
        const classic = this.talking ? CLASSIC_PAD[layout] : undefined;
        for (let i = 0; i < pad.buttons.length; i++) if (pad.buttons[i]?.pressed) hold(i, this.stale.has(i) ? undefined : R.button(i, classic));
      } else for (let i = 0; i < pad.buttons.length; i++) if (pad.buttons[i]?.pressed) hold(i, map[i]);
      for (const b of this.pedals) if (!(pad.buttons[b]?.value > 0.02)) this.pedals.delete(b);
      if (layout === 'menu') {
        [lx < -0.5, lx > 0.5, ly < -0.5, ly > 0.5].forEach((on, i) => { if (on) hold(100 + i, MENU_STICK[i]); });
      } else {
        this.stickX = rx; this.stickY = ry;
        const trigger = (i: 6 | 7) => (this.stale.has(i) || !(i === 6 ? t6 : t7) ? 0 : pad.buttons[i]?.value ?? 0);
        const set = (a: Action, v: number) => { if (v > 0.02) { this.analog.set(a, v); now.set(a, BINDINGS[a][0]); } };
        const steer = layout === 'drive' ? lx * (0.45 + 0.55 * Math.abs(lx)) : lx;
        set('left', -steer); set('right', steer);
        if (layout === 'drive') { set('forward', trigger(7)); set('back', trigger(6)); }
        else { set('forward', -ly); set('back', ly); }
        const push = Math.max(Math.hypot(lx, ly), Math.hypot(this.stickX, this.stickY), layout === 'drive' ? Math.max(trigger(6), trigger(7)) : 0) >= CLAIM;
        if (push && !this.pushed) this.usingPad = true;
        this.pushed = push;
      }
    }
    for (const i of this.stale) if (!seen.includes(i)) this.stale.delete(i);
    this.padSeen = seen;
    const keys = new Set(now.values()), before = new Set(this.padDown.values());
    for (const k of before) if (!keys.has(k) && !this.controls?.holds(k) && !(this.controls && this.kept.has(k) && this.controls.keeps(k))) this.release(k);
    for (const k of keys) if (!before.has(k)) { if (resumed?.has(k)) this.down.add(k); else this.press(k); }
    this.padDown = now;
  }

  rumble(strength: number, ms = 150) {
    if (!this.usingPad || !this.vibration || !(strength > 0)) return;
    const m = Math.min(1, strength) * this.tuning.rumble;
    try { this.pad?.vibrationActuator?.playEffect?.('dual-rumble', { duration: ms, strongMagnitude: m, weakMagnitude: m })?.catch(() => {}); } catch {   }
  }

  keyDown(code: string) {
    if (this.withheld(code)) return false;
    return this.down.has(code);
  }
  padHeld(b: number) {
    if (!this.blocked && withheldButton(b, this.situation, !this.controls)) return false;
    return this.padSeen.includes(b);
  }
  keyPressed(code: string) {
    if (this.withheld(code)) return false;
    return this.hit.has(code);
  }

  private codes(a: Action): readonly string[] { return CODES[a]; }
  veto?: (a: Action, fresh: boolean) => boolean;
  private latchKeys = { down: (a: string) => this.codes(a as Action).some((c) => this.down.has(c)), fresh: (a: string) => this.pressed(a as Action) };
  stepLatches(dt: number) { this.latches.step(this.tuning, this.latchKeys, dt, this.blocked, this.padLayout); }
  held(a: Action) {
    if (this.refuses(a)) return false;
    if (this.controls?.latched.size && !this.blocked && this.controls.latched.has(a)) return !this.veto?.(a, false);
    const on = (a === 'sprint' || a === 'walk') && !this.blocked ? this.latches.held(this.tuning, this.latchKeys, a) : undefined;
    if (on !== undefined) return on && !this.veto?.(a, false);
    return !this.blocked && this.codes(a).some((c) => this.down.has(c)) && !this.veto?.(a === ('vehicleFire' as Action) ? 'attack' : a, false);
  }
  pressed(a: Action) {
    if (this.refuses(a)) return false;
    return !this.blocked && this.codes(a).some((c) => this.hit.has(c) && !this.menuHit.has(c)) && !this.veto?.(a === ('vehicleFire' as Action) ? 'attack' : a, true); }
  forget(a: Action) { for (const c of this.codes(a)) this.hit.delete(c); }
  released(a: Action) {
    if (this.refuses(a)) return false;
    return !this.blocked && this.codes(a).some((c) => this.up.has(c)); }
  value(a: Action) {
    if (this.refuses(a)) return 0;
    if (this.blocked) return 0;
    const v = this.analog.get(a);
    if (v !== undefined && !this.codes(a).some((c) => this.down.has(c) && this.padDown.get(a) !== c)) return v;
    return this.held(a) ? 1 : 0;
  }
  axis(neg: Action, pos: Action) { return this.value(pos) - this.value(neg); }

  endFrame() {
    this.latches.forget();
    this.controls?.watch.endFrame();
    this.controls?.settle();
    this.hit.clear(); this.menuHit.clear(); this.up.clear(); this.lookX = this.lookY = this.wheel = 0;
    if (this.resume && !this.blocked) { this.resume = false; for (const k of this.kept) this.down.add(k); }
    this.pollPad();
    this.calm();
  }

  beginFrame(dt: number) {
    const R = this.controls;
    if (!R) { this.calm(); return; }
    this.before?.(dt);
    R.step(dt);
    this.calm();
    if (R.wheeling) {
      R.aim.x += this.lookX; R.aim.y += this.lookY; R.aim.scroll += this.wheel;
      R.aim.sx = this.stickX; R.aim.sy = this.stickY;
      this.lookX = this.lookY = this.wheel = this.stickX = this.stickY = 0;
    }
  }
}
