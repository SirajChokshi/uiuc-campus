import './rebind.css';
import { BINDINGS } from '../../../core/input.ts';
import { keymap } from '../../../core/keymap.ts';
import { button, h, hint, text } from '../dom.ts';
import { boundAs } from '../gameplay.ts';
import { giveBack, keepHidden } from '../peaceful-screen/bind.ts';
import { classicAllowed, classicGiveBack, classicReset } from '../peaceful-screen/classic.ts';
import { layout as schemeKeys } from '../../../core/keys/layout.ts';

type Groups = readonly (readonly [string, readonly (readonly [string, string])[]])[];

export function startKeys(persist: boolean, redraw: () => void) {
  keymap.load(persist);
  if (persist) { if (keymap.live) { keepHidden(schemeKeys); giveBack(schemeKeys); } else classicGiveBack(keymap); }
  changed = redraw;
  const kb = (navigator as { keyboard?: { getLayoutMap?(): Promise<Iterable<[string, string]>> } }).keyboard;
  if (persist) try { kb?.getLayoutMap?.().then((m) => { keymap.learn(m); redraw(); }, () => {}); } catch {   }
}
let changed = () => {};

export function toggles(a: 'map' | 'phone' | 'pause', code: string) {
  if (keymap.live && code.startsWith('Arrow')) return false;
  return (BINDINGS[a] as readonly string[]).includes(keymap.code(code));
}

function codesOf(a: string): string[] {
  const k = (x: string) => (BINDINGS as Record<string, readonly string[]>)[x][0];
  switch (a) {
    case 'move': return [k('forward'), k('left'), k('back'), k('right')];
    case 'look': return ['', k('lookLeft'), k('lookRight')];
    case 'pedals': return [k('forward'), k('back')];
    case 'steer': return [k('left'), k('right')];
    case 'attack': return ['', k('attack')];
    default: return [...((BINDINGS as Record<string, readonly string[]>)[boundAs(a)] ?? [])];
  }
}

const NAMES: Record<string, string> = { forward: 'Move forward', back: 'Move back', left: 'Move left', right: 'Move right', lookLeft: 'Look left', lookRight: 'Look right' };

interface Cap { el: HTMLElement; a: string; row: Element }

export class KeyEditor {
  private caps: Cap[] = [];
  private names = new Map<string, string>(Object.entries(NAMES));
  private at = -1;
  private waiting = false;
  private mouse = false;
  private note = text('span', 'gc-rebind-note', '');
  private undo = button('gc-btn gc-rebind-reset', () => { classicReset(keymap); changed(); this.finish('Keys are back to their defaults.'); }, 'Reset keys');
  private sound: (n?: string) => void;
  private foot: HTMLElement | null = null;

  constructor(grid: HTMLElement, groups: Groups, sound: (n?: string) => void) {
    this.sound = sound;
    groups.forEach(([, rows], g) => {
      const els = grid.children[g]?.querySelectorAll('.gc-control') ?? [];
      rows.forEach(([a, label], r) => {
        const codes = codesOf(a), els2 = els[r]?.querySelectorAll<HTMLElement>('kbd') ?? [];
        els2.forEach((el, i) => {
          const act = keymap.actionAt(codes[i] ?? '');
          if (!act || !classicAllowed(act)) return;
          if (!this.names.has(act)) this.names.set(act, label.replace(/ \(.*\)/, ''));
          const cap = { el, a: act, row: els[r] };
          this.caps.push(cap);
          el.classList.add('gc-rebind');
          el.dataset.action = act;
          el.setAttribute('role', 'button');
          el.addEventListener('click', () => { this.mouse = true; this.select(this.caps.indexOf(cap)); this.ask(); });
        });
      });
    });
    const bar = h('div', 'gc-rebind-bar gc-kb-only', this.note, this.undo);
    grid.before(bar);
    queueMicrotask(() => {
      this.foot = grid.closest('.gc-page')?.querySelector('.gc-foot') ?? null;
      if (!this.foot) return;
      this.foot.before(bar);
      this.paint();
    });
    this.finish('');
  }

  private select(i: number) {
    this.caps[this.at]?.el.classList.remove('sel', 'wait');
    this.at = i;
    const el = this.caps[i]?.el;
    if (el) { el.classList.add('sel'); el.scrollIntoView({ block: 'nearest' }); }
  }
  private ask() {
    const c = this.caps[this.at];
    if (!c) return;
    this.waiting = true;
    this.sound();
    this.paint();
  }
  private finish(said: string) {
    this.waiting = false;
    if (this.mouse) { this.mouse = false; this.select(-1); }
    this.note.textContent = said || 'Choose a key to change it.';
    this.paint();
  }
  private paint() {
    this.caps.forEach((c, i) => {
      const wait = this.waiting && i === this.at;
      c.el.textContent = wait ? '…' : keymap.name(keymap.keyOf(c.a));
      c.el.classList.toggle('wait', wait);
      c.el.classList.toggle('own', keymap.moved(keymap.keyOf(c.a)));
      c.el.setAttribute('aria-label', `${this.names.get(c.a)}: ${keymap.name(keymap.keyOf(c.a))}`);
    });
    if (this.waiting) this.note.textContent = `Press a new key for ${this.names.get(this.caps[this.at].a)}. Esc cancels.`;
    this.undo.hidden = !keymap.changed;
    if (this.foot) {
      this.foot.replaceChildren(...(this.waiting ? [hint('Esc', 'Cancel', ['B'])]
        : [hint(['↑', '↓'], 'Select', ['D-pad'], 'Scroll'), hint('Enter', 'Change key', null), ...(keymap.changed ? [hint('Del', 'Reset', null)] : []), hint('Esc', 'Back')]));
    }
  }

  private next(down: number, side: number) {
    const n = this.caps.length, wrap = (i: number) => (i + n) % n;
    if (this.at < 0) return 0;
    if (side) return wrap(this.at + side);
    let i = this.at;
    do i = wrap(i + down); while (this.caps[i].row === this.caps[this.at].row && i !== this.at);
    while (down < 0 && i > 0 && this.caps[i - 1].row === this.caps[i].row) i--;
    return i;
  }

  cancel() { if (!this.waiting) return false; this.finish(''); return true; }

  key(code: string, repeat: boolean, e?: KeyboardEvent): boolean {
    if (!e || !this.caps.length) return false;
    if (this.waiting) {
      if (repeat) return true;
      if (code === 'Escape') return this.cancel();
      const a = this.caps[this.at].a;
      if (keymap.keyOf(a) === code) { this.finish(''); return true; }
      if (!classicAllowed(a)) { this.cancel(); return true; }
      const before = keymap.version, other = keymap.bind(a, code, e.key);
      if (keymap.version === before) { this.note.textContent = 'That key can’t be used. Press another, or Esc to cancel.'; return true; }
      this.sound(); changed();
      const now = `${this.names.get(a)} is now ${keymap.name(code)}.`;
      this.finish(other ? `${now} ${this.names.get(other) ?? other} moved to ${keymap.name(keymap.keyOf(other))}.` : now);
      return true;
    }
    const down = code === 'ArrowDown' || code === 'KeyS' ? 1 : code === 'ArrowUp' || code === 'KeyW' ? -1 : 0;
    const side = code === 'ArrowRight' || code === 'KeyD' ? 1 : code === 'ArrowLeft' || code === 'KeyA' ? -1 : 0;
    this.mouse = false;
    if (down || side) { this.select(this.next(down, side)); this.sound('hover'); return true; }
    if (code === 'Delete' && keymap.changed) {
      if (!repeat) { classicReset(keymap); changed(); this.finish('Keys are back to their defaults.'); }
      return true;
    }
    if (code === 'Enter' || code === 'NumpadEnter') {
      if (!repeat) { if (this.at < 0) this.select(0); else this.ask(); }
      return true;
    }
    return false;
  }
}
