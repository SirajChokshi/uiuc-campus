import './keys-screen.css';
import { canBind, layout } from '../../../core/keys/layout.ts';
import { now } from '../../../core/keys/prompt.ts';
import type { Router } from '../../../core/keys/router.ts';
import { KEYS } from '../../../core/keys/scheme.ts';
import type { App } from '../app.ts';
import { button, device, h, hint, kbd, padCap, text } from '../dom.ts';
import { Diagram, glyph } from './diagram.ts';
import { bindable, changed, clear, giveBack, keepHidden, rebind, resetAll } from '../peaceful-screen/bind.ts';
import { elsewhere, extras, featuresOf, groupsFor, keySections, nameIn, onlyBound, padPage, type Features, type Group, type GroupId, type Row, type Section, type Wheel } from './model.ts';
import { learnLayout, refreshPrompts } from './refresh.ts';

export { holdSky } from './sky.ts';

if (typeof location !== 'undefined' && !new URLSearchParams(location.search).has('capture')) void learnLayout((navigator as { keyboard?: Parameters<typeof learnLayout>[0] }).keyboard);

export interface ControlsPage {
  key(code: string, repeat: boolean, e?: KeyboardEvent): boolean;
  cancel(): boolean;
}

export function controlsPage(app: App, body: HTMLElement): ControlsPage | null {
  const R = app.ctx.input?.controls;
  return R && now.live ? new Page(app, body, R) : null;
}

type View = 'keys' | 'pad';

interface Stop { el: HTMLElement; row: HTMLElement; slot?: string; run: () => void }

const IDLE = 'Choose a key to change it.';
const capName = (code: string) => (!code ? '—' : code === 'Backspace' ? 'Backspace' : layout.name(code));

function groupNow(app: App, R: Router): GroupId {
  const c = R.context, v = app.ctx.services.player?.vehicle;
  if (c === 'drive') return v && (v.kind === 'bike' || v.kind === 'scooter') ? 'bike' : 'drive';
  return c === 'fight' || c === 'skate' ? c : 'foot';
}

class Page implements ControlsPage {
  private app: App;
  private R: Router;
  private body: HTMLElement;
  private f: Features;
  private groups: Group[];
  private view: View;
  private group: Group;
  private chosen = false;

  private root = h('div', 'ks');
  private tabs = h('div', 'gc-segs ks-tabs');
  private stage = h('div', 'ks-stage');
  private note = text('span', 'ks-note', IDLE);
  private bar: HTMLElement;
  private reset: HTMLButtonElement;
  private views: Record<View, HTMLButtonElement>;
  private foot: HTMLElement | null = null;
  private footSig = '';

  private stops: Stop[] = [];
  private at = -1;
  private waiting = false;
  private spent = '';
  private kept = new Set<string>();
  private diagram: Diagram | null = null;
  private seen = layout.version;
  private mouse: ((e: MouseEvent) => void) | null = null;

  constructor(app: App, body: HTMLElement, R: Router) {
    this.app = app; this.body = body; this.R = R;
    const { services, interactions, input } = app.ctx;
    const was = layout.version;
    keepHidden(); giveBack();
    if (layout.version !== was) refreshPrompts(R);
    this.f = featuresOf(services, interactions, input.tuning);
    this.groups = groupsFor(this.f);
    const here = groupNow(app, R);
    this.group = this.groups.find((g) => g.id === here) ?? this.groups[0];
    this.view = input.usingPad || device.pad ? 'pad' : 'keys';
    for (const s of KEYS) if (onlyBound(s) && layout.keyOf(s.id)) this.kept.add(s.id);

    const pick = (v: View, label: string) => { const b = button('ks-view', () => this.show(v, true), label); b.dataset.view = v; b.setAttribute('role', 'tab'); return b; };
    this.views = { keys: pick('keys', 'Keyboard & mouse'), pad: pick('pad', 'Gamepad') };
    const views = h('div', 'ks-views', this.views.keys, this.views.pad);
    views.setAttribute('role', 'tablist');
    this.tabs.setAttribute('role', 'tablist');
    for (const g of this.groups) {
      const b = button('gc-seg', () => this.open(g), g.title);
      b.dataset.group = g.id; b.setAttribute('role', 'tab');
      this.tabs.append(b);
    }
    this.reset = button('gc-btn ks-reset', () => this.resetAll(), 'Reset all keys');
    this.note.setAttribute('role', 'status');
    this.bar = h('div', 'ks-bar', this.note, this.reset);
    this.root.append(views, this.tabs, this.stage, this.bar);
    body.classList.add('ks-body');
    body.append(this.root);
    this.draw();
    queueMicrotask(() => {
      const page = body.parentElement;
      if (!page) return;
      page.querySelector('.gc-head')?.append(views);
      this.foot = page.querySelector('.gc-foot');
      this.paintFoot();
      this.diagram?.draw();
    });
  }


  private show(v: View, chosen: boolean) {
    if (chosen) this.chosen = true;
    if (v === this.view) return;
    this.stopWaiting();
    this.view = v;
    this.at = -1;
    this.say('');
    this.app.sound();
    this.draw();
  }

  private open(g: Group, byKey = false) {
    if (g === this.group) return;
    this.stopWaiting();
    const had = this.at >= 0 || (this.diagram?.index ?? -1) >= 0;
    this.group = g;
    this.at = -1;
    this.say('');
    this.app.sound(byKey ? 'hover' : 'click');
    this.draw();
    if (byKey && had) this.select(this.diagram ? this.diagram.first : 0);
    this.paintFoot();
  }

  private turn(d: number) {
    const n = this.groups.length;
    this.open(this.groups[(this.groups.indexOf(this.group) + d + n) % n], true);
  }

  private draw() {
    this.diagram?.dispose();
    this.diagram = null;
    this.stops = [];
    this.seen = layout.version;
    this.root.dataset.view = this.view;
    this.root.dataset.group = this.group.id;
    for (const v of ['keys', 'pad'] as View[]) { this.views[v].classList.toggle('on', v === this.view); this.views[v].setAttribute('aria-selected', String(v === this.view)); }
    for (const t of this.tabs.children as HTMLCollectionOf<HTMLElement>) { const on = t.dataset.group === this.group.id; t.classList.toggle('on', on); t.setAttribute('aria-selected', String(on)); }
    this.bar.hidden = this.view !== 'keys';
    this.stage.replaceChildren(this.view === 'keys' ? this.keysView() : this.padView());
    this.stage.scrollTop = 0;
    this.paintFoot();
  }

  private wheelBox(w: Wheel, pad: boolean) {
    if (!w.items.length) return null;
    const cap = pad ? padCap(w.cap) : w.slot ? this.cap(w.slot, null) : kbd(w.cap);
    return h('section', 'ks-wheel', text('h3', 'gc-group', 'On the action wheel'),
      h('div', 'ks-wheel-row', h('span', 'ks-hold', 'Hold', cap), h('span', 'ks-chips', ...w.items.map((i) => text('span', 'ks-chip', i))), w.more ? text('span', 'ks-detail ks-pages', w.more) : null));
  }


  private cap(id: string, row: HTMLElement | null, readOnly = false) {
    const code = layout.keyOf(id), name = capName(code);
    const el = text('kbd', 'ks-cap', name);
    el.dataset.slot = id;
    if (readOnly || !bindable(id)) { el.classList.add('fixed'); return el; }
    el.classList.add('edit');
    el.classList.toggle('own', layout.moved(id));
    el.classList.toggle('empty', !code);
    el.setAttribute('role', 'button');
    el.setAttribute('aria-label', `${nameIn(id, this.group, this.f)}: ${code ? name : 'no key'}`);
    if (row) {
      const stop: Stop = { el, row, slot: id, run: () => this.ask() };
      this.stops.push(stop);
      el.addEventListener('click', (e) => { e.stopPropagation(); this.select(this.stops.indexOf(stop), false); this.ask(); });
    } else {
      el.addEventListener('click', () => {
        this.open(this.groups.find((g) => g.id === 'general') ?? this.group);
        const i = this.stops.findIndex((s) => s.slot === id);
        if (i >= 0) { this.select(i); this.ask(); }
      });
    }
    return el;
  }

  private row(r: Row, readOnly = false) {
    const keys = h('span', 'ks-keys');
    const el = h('div', `ks-row${readOnly ? ' read' : ''}`, h('span', 'ks-text', text('span', 'ks-label', r.label), r.detail ? text('span', 'ks-detail', r.detail) : null), keys);
    el.dataset.does = r.does;
    if (r.fixed) keys.append(text('kbd', 'ks-cap fixed', r.fixed));
    const from = this.stops.length;
    r.slots.forEach((id, i) => {
      if (i && (r.chord || r.either)) keys.append(text('i', 'ks-join', r.chord ? '+' : '/'));
      keys.append(this.cap(id, el, readOnly));
    });
    this.wire(el, from);
    return el;
  }

  private wire(el: HTMLElement, from: number) {
    const first = this.stops[from];
    if (!first) return;
    el.classList.add('live');
    el.addEventListener('pointermove', (e) => {
      if (this.waiting || !(e.movementX || e.movementY) || this.stops[this.at]?.row === el) return;
      this.select(this.stops.indexOf(first), false);
    });
    el.addEventListener('click', () => { this.select(this.stops.indexOf(first), false); first.run(); });
  }

  private keysView() {
    const s: Section = keySections(this.f).find((x) => x.group.id === this.group.id)!;
    const main = h('section', 'ks-col', text('h3', 'gc-group', s.group.title), ...s.rows.map((r) => this.row(r)));
    const side = h('div', 'ks-col ks-aside');
    if (s.moves.length) side.append(h('section', 'ks-moves', text('h3', 'gc-group', s.group.id === 'fight' ? 'Combos' : 'Tricks'), ...s.moves.map((r) => this.row(r, true))));
    const wheel = this.wheelBox(s.wheel, false);
    if (wheel) side.append(wheel);
    const general = s.group.id === 'general';
    const more = extras(this.f, layout, this.kept, s.group);
    if (more.length) side.append(h('section', 'ks-extra', text('h3', 'gc-group', 'Extra keys'),
      text('p', 'ks-aside-note', 'Optional shortcuts for things you reach another way.'), ...more.map((x) => this.extraRow(x.id, x.label, x.detail))));
    if (general) side.append(text('p', 'ks-aside-note ks-tip', `${this.f.sky ? 'Time of day and weather are in Settings › World. ' : ''}On the map, drag to pan, scroll to zoom, click to set a waypoint and right-click to clear it.`));
    else if (!s.moves.length) side.append(button('ks-more', () => this.open(this.groups[this.groups.length - 1]), 'Camera, phone and map are under General ›'));
    this.reset.hidden = !changed();
    if (changed()) this.stops.push({ el: this.reset, row: this.reset, run: () => this.resetAll() });
    this.reset.classList.remove('sel');
    return h('div', 'ks-cols', main, side);
  }

  private extraRow(id: string, label: string, detail: string) {
    const keys = h('span', 'ks-keys');
    const el = h('div', 'ks-row', h('span', 'ks-text', text('span', 'ks-label', label), detail ? text('span', 'ks-detail', detail) : null), keys);
    const from = this.stops.length;
    if (layout.keyOf(id)) {
      const x = button('ks-clear', () => this.clear(id), '×');
      x.setAttribute('aria-label', `Clear ${label}`);
      x.title = 'Clear';
      keys.append(x);
    }
    keys.append(this.cap(id, el));
    this.wire(el, from);
    return el;
  }

  private select(i: number, scroll = true) {
    if (this.diagram) { this.diagram.select(i); return; }
    const was = this.stops[this.at];
    was?.el.classList.remove('sel'); was?.row.classList.remove('sel');
    this.at = i >= 0 && i < this.stops.length ? i : -1;
    const s = this.stops[this.at];
    if (s) {
      s.el.classList.add('sel'); s.row.classList.add('sel');
      if (scroll) s.row.scrollIntoView({ block: 'nearest' });
    }
    this.paintFoot();
  }

  private redraw(slot?: string) {
    const top = this.stage.scrollTop, at = this.at;
    this.draw();
    this.stage.scrollTop = top;
    const i = slot ? this.stops.findIndex((s) => s.slot === slot) : -1;
    this.select(i >= 0 ? i : Math.min(at, this.stops.length - 1), false);
  }

  private say(t: string, tone = '') {
    this.note.textContent = t || IDLE;
    this.note.className = `ks-note${tone ? ` ${tone}` : ''}`;
  }

  private name(id: string) { return nameIn(id, this.group, this.f); }

  private ask() {
    const s = this.stops[this.at];
    if (!s?.slot || !bindable(s.slot)) return;
    this.stopWaiting();
    this.waiting = true;
    s.el.classList.add('wait');
    s.el.textContent = '…';
    this.app.sound();
    const also = elsewhere(s.slot, this.group, this.f);
    this.say(`Press a new key for ${this.name(s.slot)}.${also ? ` The same key is also ${also}.` : ''} Esc cancels.`, 'ask');
    this.mouse = (e) => {
      if (!this.body.isConnected) { this.stopWaiting(); return; }
      const code = `Mouse${e.button}`;
      if (canBind(code)) {
        e.preventDefault(); e.stopPropagation();
        const swallow = (u: Event) => { u.preventDefault(); u.stopPropagation(); };
        addEventListener('mouseup', (u) => {
          swallow(u);
          addEventListener('auxclick', swallow, true);
          setTimeout(() => removeEventListener('auxclick', swallow, true), 0);
        }, { capture: true, once: true });
        this.take(code);
      }
      else if (!s.el.contains(e.target as Node)) this.cancel();
    };
    addEventListener('mousedown', this.mouse, true);
    this.paintFoot();
  }

  private stopWaiting() {
    if (this.mouse) { removeEventListener('mousedown', this.mouse, true); this.mouse = null; }
    if (!this.waiting) return;
    this.waiting = false;
    const s = this.stops[this.at];
    if (s?.slot) { const k = layout.keyOf(s.slot); s.el.classList.remove('wait'); s.el.textContent = capName(k); }
  }

  cancel() {
    if (!this.waiting) return false;
    this.stopWaiting();
    this.say('');
    this.paintFoot();
    return true;
  }

  private take(code: string, typed?: string) {
    const id = this.stops[this.at]?.slot;
    if (!id) return;
    if (!bindable(id)) { this.cancel(); return; }
    if (layout.keyOf(id) === code) { this.cancel(); return; }
    const old = layout.keyOf(id), moved = rebind(id, code, typed);
    if (!moved) { this.say('That key can’t be used. Press another key, or Esc to cancel.', 'warn'); return; }
    this.stopWaiting();
    this.app.sound();
    refreshPrompts(this.R);
    const k = capName(code);
    if (!moved.length) this.say(`${this.name(id)} is now ${k}.`, 'done');
    else {
      const others = moved.map((m) => (m.to ? `${this.name(m.id)} moved to ${capName(m.to)}` : `${this.name(m.id)} has no key now`)).join(', ');
      const swapped = moved.length === 1 && old && moved[0].to === old;
      this.say(`${swapped ? 'Swapped' : `${k} was taken`}: ${this.name(id)} is now ${k} and ${others}.`, 'swap');
    }
    this.redraw(id);
    for (const m of moved) for (const s of this.stops) if (s.slot === m.id) s.el.classList.add('flash');
  }

  private clear(id: string) {
    this.stopWaiting();
    clear(id);
    this.app.sound();
    refreshPrompts(this.R);
    this.say(`${this.name(id)} has no key now.`);
    this.redraw(id);
  }

  private resetAll() {
    this.stopWaiting();
    resetAll();
    this.app.sound();
    refreshPrompts(this.R);
    this.say('All keys are back to their defaults.', 'done');
    this.redraw(this.stops[this.at]?.slot);
  }

  private nextRow(d: number) {
    const n = this.stops.length;
    if (this.at < 0) return d > 0 ? 0 : n - 1;
    const row = this.stops[this.at].row;
    let i = this.at;
    do i = (i + d + n) % n; while (this.stops[i].row === row && i !== this.at);
    while (d < 0 && i > 0 && this.stops[i - 1].row === this.stops[i].row) i--;
    return i;
  }


  private padView() {
    const p = padPage(this.group, this.f);
    const d = (this.diagram = new Diagram(p.callouts, (i) => d.select(i)));
    const under = h('div', 'ks-under');
    if (p.moves.length) under.append(h('section', 'ks-padmoves', text('h3', 'gc-group', p.group.id === 'fight' ? 'Combos' : 'Tricks'),
      h('div', 'ks-movelist', ...p.moves.map((m) => h('span', 'ks-move', h('span', 'ks-keys', ...m.caps.flatMap((c, i) => (i && m.chord ? [text('i', 'ks-join', '+'), glyph(c)] : [glyph(c)]))),
        h('span', 'ks-call-text', text('span', 'ks-label', m.label), m.detail ? text('span', 'ks-detail', m.detail) : null))))));
    const wheel = this.wheelBox(p.wheel, true);
    if (wheel) under.append(wheel);
    if (p.note) under.append(text('p', 'ks-aside-note ks-tip', p.note));
    return h('div', 'ks-padview', d.el, under);
  }


  key(code: string, repeat: boolean, e?: KeyboardEvent): boolean {
    const fromPad = !e && !!this.app.ctx.input.usingPad;
    if (this.waiting) {
      if (repeat) return true;
      if (code === 'Escape') return this.cancel();
      if (!e) { if (code === 'Enter' || code === 'Backspace') this.cancel(); return true; }
      this.take(code, e.altKey ? undefined : e.key);
      if (!this.waiting) this.spent = code;
      return true;
    }
    if (repeat && code === this.spent) return true;
    this.spent = '';
    if (fromPad && !this.chosen && this.view === 'keys') this.show('pad', false);
    if (this.seen !== layout.version) this.redraw(this.stops[this.at]?.slot);
    const down = code === 'ArrowDown' || code === 'KeyS' ? 1 : code === 'ArrowUp' || code === 'KeyW' ? -1 : 0;
    const side = code === 'ArrowRight' || code === 'KeyD' ? 1 : code === 'ArrowLeft' || code === 'KeyA' ? -1 : 0;
    const turn = code === 'PadRB' || code === 'PageDown' || (e && code === 'KeyE') ? 1 : code === 'PadLB' || code === 'PageUp' || (e && code === 'KeyQ') ? -1 : 0;
    if (turn) { if (!repeat || !fromPad) this.turn(turn); return true; }
    if ((e && code === 'Tab') || code === 'PadY') { if (!repeat) this.show(this.view === 'keys' ? 'pad' : 'keys', true); return true; }

    if (this.diagram) {
      if (side) { if (!repeat) this.turn(side); return true; }
      if (down) { this.select(this.diagram.step(down)); this.app.sound('hover'); return true; }
      return code === 'Enter' || code === 'Space' || code === 'KeyE';
    }

    const s = this.stops[this.at];
    if (down) { this.select(this.nextRow(down)); this.app.sound('hover'); return true; }
    if (side) {
      const n = s && this.stops[this.at + side];
      if (n && n.row === s.row) { this.select(this.at + side); this.app.sound('hover'); } else if (!repeat) this.turn(side);
      return true;
    }
    if (code === 'Delete' && s?.slot && layout.optional(s.slot) && layout.keyOf(s.slot)) { if (!repeat) this.clear(s.slot); return true; }
    if (code === 'Enter' || code === 'NumpadEnter' || code === 'Space') {
      if (!repeat) { if (s) s.run(); else this.select(0); }
      return true;
    }
    return false;
  }

  private paintFoot() {
    if (!this.foot) return;
    const s = this.stops[this.at], clear = !!s?.slot && layout.optional(s.slot) && !!layout.keyOf(s.slot);
    const sig = `${this.view}|${this.waiting}|${clear}`;
    if (sig === this.footSig) return;
    this.footSig = sig;
    const back = hint('Esc', 'Back');
    if (this.waiting) this.foot.replaceChildren(hint('Esc', 'Cancel', ['B']));
    else if (this.view === 'pad') this.foot.replaceChildren(hint(['←', '→'], 'Category', ['LB', 'RB']), hint(['↑', '↓'], 'Inspect'), hint('Tab', 'Keyboard view', ['Y']), back);
    else this.foot.replaceChildren(...[hint(['↑', '↓'], 'Select'), hint(['Q', 'E'], 'Category', ['LB', 'RB']), hint('Enter', 'Change key'),
      clear ? hint('Del', 'Clear', null) : null, hint('Tab', 'Gamepad view', ['Y']), back].filter((x): x is HTMLSpanElement => !!x));
  }
}
