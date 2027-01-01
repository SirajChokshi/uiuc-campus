import type { Context } from '../../../core/keys/scheme.ts';
import type { Page, Slice } from '../../../core/keys/wheel.ts';
import { Aim } from './aim.ts';
import type { Command, Inside, Opener } from './commands.ts';
import { chosenNow, wheelContext } from '../peaceful-wheel/index.ts';
import { peaceful } from '../../../core/peaceful.ts';

export const TAP = 0.3;
export const SURE_AFTER = 0.35;
export const MOST = 10;

const ORDER: readonly Page[] = ['radio', 'actions', 'pack'];

export interface Sheet { page: Page; slices: Slice[]; part: number; parts: number }
export type Cue = 'open' | 'close' | 'move' | 'pick' | 'refuse' | 'flip' | 'ask';
export interface Input { x: number; y: number; sx: number; sy: number; scroll: number }

export interface Hooks {
  slices(c: Context, page: Page): Slice[];
  cue(c: Cue): void;
  choose(s: Slice): void;
  refused(s: Slice): void;
}

export function sheetsOf(page: Page, slices: Slice[]): Sheet[] {
  if (!slices.length) return [];
  const parts = Math.ceil(slices.length / MOST), each = Math.ceil(slices.length / parts), out: Sheet[] = [];
  for (let i = 0; i < slices.length; i += each) out.push({ page, slices: slices.slice(i, i + each), part: out.length, parts });
  for (const s of out) s.parts = out.length;
  return out;
}

export const sameScene = (a: Context, b: Context) => a === b || ((a === 'foot' || a === 'fight') && (b === 'foot' || b === 'fight'));

export class Model {
  open = false;
  latched = false;
  by: Opener = 'wheel';
  context: Context = 'foot';
  sheets: Sheet[] = [];
  index = 0;
  readonly aim = new Aim();
  sure = '';
  private age = 0;
  private asked = 0;
  private hooks: Hooks;

  constructor(hooks: Hooks) { this.hooks = hooks; }

  get sheet(): Sheet { return this.sheets[this.index]; }
  get slices(): Slice[] { return this.sheets[this.index]?.slices ?? []; }
  get lit(): Slice | undefined { return this.slices[this.aim.at]; }
  get inside(): Inside { return { context: this.context, by: this.by, latched: this.latched, pages: this.sheets.length }; }

  private gather(c: Context) { return ORDER.flatMap((p) => sheetsOf(p, this.hooks.slices(c, p))); }

  show(by: Opener, c: Context, latched = false): boolean {
    c = wheelContext(c);
    const sheets = this.gather(c);
    if (!sheets.length) return false;
    this.sheets = sheets;
    this.index = Math.max(0, this.home(by));
    this.open = true; this.latched = latched; this.by = by; this.context = c;
    this.age = 0; this.sure = '';
    this.aim.reset(this.slices.length);
    this.hooks.cue('open');
    return true;
  }

  close(quiet = false) {
    if (!this.open) return;
    this.open = false; this.latched = false; this.sure = '';
    if (!quiet) this.hooks.cue('close');
  }

  refresh(c: Context = this.context) {
    if (!this.open) return;
    c = wheelContext(c);
    const sheets = this.gather(c);
    if (!sheets.length) { this.close(); return; }
    const was = this.sheet, id = this.lit?.id;
    this.context = c;
    this.sheets = sheets;
    let i = sheets.findIndex((s) => s.page === was.page && s.part === was.part);
    if (i < 0) i = Math.max(0, sheets.findIndex((s) => s.page === was.page));
    this.index = i;
    const n = this.slices.length;
    if (n === this.aim.n) {
      const j = id === undefined ? -1 : this.slices.findIndex((s) => s.id === id);
      if (j >= 0) this.aim.at = j;
    } else {
      const j = id === undefined ? -1 : this.slices.findIndex((s) => s.id === id);
      this.aim.n = n;
      this.aim.put(j);
    }
    if (this.sure && (this.lit?.id !== this.sure || this.lit.off)) this.sure = '';
  }

  frame(dt: number, held: boolean, a: Input, cmds: readonly Command[] = []) {
    if (!this.open) return;
    this.age += dt; this.asked += dt;
    const was = this.aim.at;
    this.aim.move(a.x, a.y);
    this.aim.tilt(a.sx, a.sy);
    this.aim.scroll(a.scroll, dt, this.start());
    this.moved(was);
    for (const c of cmds) { this.command(c); if (!this.open) return; }
    if (!this.latched && !held) this.letGo();
  }

  point(x: number, y: number) {
    if (!this.open) return;
    const was = this.aim.at;
    this.aim.point(x, y);
    this.moved(was);
  }

  private start() { return this.sheet.page === 'radio' ? this.slices.findIndex((s) => s.on) : -1; }

  private moved(was: number) {
    if (this.aim.at === was) return;
    this.sure = '';
    if (this.aim.at >= 0) this.hooks.cue('move');
  }

  private letGo() {
    const s = this.lit;
    if (!s) {
      if (this.age >= TAP) this.close();
      else if (this.by === 'radioWheel' && this.sheet.page === 'radio') { this.close(); this.hooks.choose({ id: 'next-station', label: '', icon: '', act: 'radio' }); }
      else this.latched = true;
      return;
    }
    if (s.off) { this.hooks.cue('refuse'); this.close(true); this.hooks.refused(s); return; }
    this.pick(s);
  }

  private home(by: Opener) { const p: Page = by === 'radioWheel' ? 'radio' : 'actions'; return this.sheets.findIndex((s) => s.page === p); }

  turnTo(i: number) {
    const n = this.sheets.length;
    if (!this.open || n < 2) return;
    const j = ((i % n) + n) % n;
    if (j === this.index) return;
    this.index = j; this.sure = '';
    this.aim.reflow(this.slices.length);
    this.hooks.cue('flip');
  }

  command(c: Command) {
    if (!this.open) return;
    const was = this.aim.at;
    switch (c) {
      case 'close': case 'again': this.close(); return;
      case 'flip': this.turnTo(this.index + 1); return;
      case 'other': {
        const i = this.home(this.by === 'wheel' ? 'radioWheel' : 'wheel');
        this.turnTo(i >= 0 && this.sheets[i].page !== this.sheet.page ? i : this.index + 1);
        return;
      }
      case 'next': case 'prev': this.aim.step(c === 'next' ? 1 : -1, this.start()); this.moved(was); return;
      case 'pick': {
        const s = this.lit;
        if (!s) { if (this.latched) this.close(); return; }
        if (s.off) { this.hooks.cue('refuse'); return; }
        this.pick(s);
        return;
      }
      default: { const never: never = c; void never; }
    }
  }

  private pick(s: Slice) {
    if (peaceful() && !chosenNow(s, this.context, this.hooks.slices)) { this.sure = ''; this.refresh(this.context); return; }
    if (s.confirm) {
      if (this.sure !== s.id) {
        this.sure = s.id; this.asked = 0; this.latched = true;
        this.hooks.cue('ask');
        return;
      }
      if (this.asked < SURE_AFTER) return;
    }
    this.hooks.cue('pick');
    this.close(true);
    this.hooks.choose(s);
  }
}
