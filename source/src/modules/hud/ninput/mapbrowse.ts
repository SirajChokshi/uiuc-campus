import { hint } from '../dom.ts';
import { aim, around, MapPad, type PadLike, type Target } from './mapsteer.ts';

export interface Steered<T extends Target> {
  input: { readonly pad: PadLike | null; usingPad: boolean };
  capture: boolean;
  root: HTMLElement; canvas: HTMLElement; cross: HTMLElement; cats: HTMLElement; places: HTMLElement; buses: HTMLElement; card: HTMLElement;
  hits(): readonly T[];
  centre(): [number, number];
  pan(x: number, y: number): void;
  zoom(f: number): void;
  hover(t: T | undefined): void;
  choose(t: T): void;
  list(d: number): void;
  settle(): void;
  findMe(): void;
  view(): number[];
  look(v: number[]): void;
  sound(): void;
}

export class MapBrowse<T extends Target> {
  private m: Steered<T>;
  private pad = new MapPad();
  private aiming = false;
  private aimed?: T;
  private owed = 0;
  private framed?: { was: number[]; now: number[] };

  constructor(m: Steered<T>) {
    this.m = m;
    const keys = m.root.querySelector('.gc-stage .gc-mapkeys');
    if (keys?.lastElementChild) {
      const list = [...keys.children].find((k) => k.textContent?.endsWith('List'));
      const filter = hint(['[', ']'], 'Category', ['D-pad ←→']);
      keys.insertBefore(filter, keys.lastElementChild);
      if (list) list.replaceWith(hint([], 'List', ['D-pad ↑↓']));
    }
    m.canvas.addEventListener('pointermove', (e) => { if (this.aiming && (e.movementX || e.movementY)) this.drop(); });
  }

  private get live() { return this.m.input.usingPad ? this.m.input.pad : null; }

  key(c: string, rep: boolean, typed: boolean) {
    const m = this.m;
    if (c === 'BracketLeft' || c === 'BracketRight') { if (!rep) this.filter(c === 'BracketLeft' ? -1 : 1, false); return true; }
    if (c === 'Enter' || c === 'NumpadEnter') {
      if (rep || !this.aiming || m.cross.hidden) return false;
      const t = aim(m.hits(), ...m.centre());
      if (!t) return false;
      this.drop();
      m.choose(t);
      return true;
    }
    if (!typed) {
      const r = this.pad.route(c, rep, this.live);
      if (r === 'zoom') m.zoom(c === 'PadRT' ? 1.2 : 1 / 1.2);
      else if (r === 'list') { this.drop(); m.list(c === 'ArrowUp' ? -1 : 1); }
      else if (r === 'filter' && !rep) this.filter(c === 'ArrowLeft' ? -1 : 1, true);
      if (r) return true;
    }
    if (/^(Arrow|Key[WASD]$)/.test(c)) this.aiming = true;
    return false;
  }

  private filter(d: number, withBuses: boolean) {
    const m = this.m, cats = [...m.cats.children].filter((b): b is HTMLElement => !(b as HTMLElement).hidden);
    const onBuses = m.buses.classList.contains('on');
    const ring = withBuses && !m.buses.hidden ? [...cats, m.buses] : cats;
    if (!ring.length) return;
    const at = onBuses ? (ring.includes(m.buses) ? ring.length - 1 : d > 0 ? -1 : 0) : ring.findIndex((b) => b.classList.contains('on'));
    const next = ring[at < 0 ? 0 : around(at, d, ring.length)];
    this.drop();
    m.sound();
    if (next === m.buses) { m.buses.click(); m.settle(); return; }
    const f = this.framed, same = (a: number[], b: number[]) => a.every((v, i) => v === b[i]);
    if (f && same(f.now, m.view())) m.look(f.was);
    this.framed = undefined;
    if (onBuses) m.places.click();
    const was = m.view();
    next.click();
    if (!same(was, m.view())) this.framed = { was, now: m.view() };
    next.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    m.settle();
  }

  open() { this.pad.open(this.m.input.pad); this.framed = undefined; this.drop(); }

  frame(dt: number) {
    const m = this.m;
    const f = this.pad.read(m.capture ? 1 / 30 : dt, this.live);
    if (f.x || f.y) { this.aiming = true; m.pan(f.x, f.y); }
    if (f.zoom !== 1) m.zoom(f.zoom);
    if (f.centre) { this.drop(); m.findMe(); }
    if (f.scroll && !m.card.hidden) {
      const body = m.card.querySelector<HTMLElement>('.gc-card-body');
      if (body) {
        if (f.scroll > 0 && body.scrollTop + body.clientHeight >= body.scrollHeight - 2) body.querySelector<HTMLElement>('.gc-more')?.click();
        this.owed += f.scroll;
        const px = Math.trunc(this.owed);
        this.owed -= px; body.scrollTop += px;
      }
    }
    if (this.aiming && m.cross.hidden) this.drop();
  }

  drawn() {
    if (!this.aiming || this.m.cross.hidden) return;
    this.aimed = aim(this.m.hits(), ...this.m.centre());
    this.m.hover(this.aimed);
  }

  private drop() {
    if (this.aimed) this.m.hover(undefined);
    this.aiming = false; this.aimed = undefined;
  }
}
