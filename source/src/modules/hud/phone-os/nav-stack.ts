
export type Report = (e: unknown) => void;
const log: Report = (e) => console.error('[phone]', e);

export function guard<T>(f: () => T, fallback: T, report: Report = log): T {
  try { return f(); } catch (e) { report(e); return fallback; }
}

export class Fuse {
  private fails = 0;
  private limit: number;
  private report: Report;
  constructor(limit = 3, report: Report = log) { this.limit = limit; this.report = report; }
  get blown() { return this.fails >= this.limit; }
  run<T>(f: () => T, fallback: T): T {
    if (this.blown) return fallback;
    try { const v = f(); this.fails = 0; return v; } catch (e) { if (this.fails++ === 0 || this.blown) this.report(e); return fallback; }
  }
  reset() { this.fails = 0; }
}

export class Once {
  private busy = false;
  private again = false;
  private limit: number;
  constructor(limit = 3) { this.limit = limit; }
  get running() { return this.busy; }
  run(f: () => void) {
    if (this.busy) { this.again = true; return; }
    this.busy = true;
    try {
      for (let i = 0; i < this.limit; i++) { this.again = false; f(); if (!this.again) break; }
    } finally { this.busy = this.again = false; }
  }
}

export type How = 'none' | 'push' | 'pop' | 'raise' | 'lower';

export interface Entry {
  appear(first: boolean): void;
  vanish(): void;
  gone(): void;
  wantsBack?(): boolean;
}

export interface StackView<S, E extends Entry> {
  make(spec: S, o: { depth: number; sheet: boolean; below?: E }): E;
  add(e: E, below: E | undefined, how: How): void;
  remove(e: E, below: E | undefined, how: How): void;
  moved?(e: E, depth: number, below: E | undefined): void;
  settle?(): void;
  changed?(): void;
  home(): void;
}

interface Slot<E> { e: E; sheet: boolean; seen: boolean }

export class Stack<S, E extends Entry> {
  pages: E[] = [];
  sheets: E[] = [];
  ended = false;
  active = false;
  private view: StackView<S, E>;
  private slots = new Map<E, Slot<E>>();
  private shown: E | undefined;
  private booting = false;
  private booted = false;
  private rootSwap: { spec: S; e: E } | undefined;
  private syncing = false;
  private dirty = false;
  private later: (() => void)[] = [];
  private ends: (() => void)[] = [];
  private backing = false;
  private early = new Set<E>();
  report: Report;

  constructor(view: StackView<S, E>, report: Report = log) { this.view = view; this.report = report; }

  get top(): E | undefined { return this.sheets[this.sheets.length - 1] ?? this.pages[this.pages.length - 1]; }
  get front(): E | undefined { return this.shown; }
  get starting() { return this.booting; }
  has(e: E) { return this.slots.has(e); }
  isSheet(e: E) { return !!this.slots.get(e)?.sheet; }
  depth(e: E) { return this.pages.indexOf(e); }

  whenStarted(f: () => void) { if (this.booting) this.later.push(f); else f(); }

  start(root: () => S, fallback: () => S, defer: (f: () => void) => void = queueMicrotask) {
    if (this.booted || this.ended) return;
    this.booted = this.booting = true;
    let spec: S;
    try { spec = root() ?? fallback(); } catch (e) { this.report(e); spec = fallback(); }
    if (this.ended) { this.booting = false; this.later = []; return; }
    const swap = this.rootSwap;
    this.rootSwap = undefined;
    const r = swap ? swap.e : this.make(spec, 0, false);
    if (this.ended) { this.booting = false; this.later = []; guard(() => r.gone(), undefined, this.report); return; }
    if (this.early.delete(r)) this.later.push(() => this.view.home());
    if (!swap) this.slots.set(r, { e: r, sheet: false, seen: false });
    this.pages.unshift(r);
    this.view.add(r, undefined, 'none');
    this.reindex(1);
    this.booting = false;
    this.active = true;
    this.sync();
    const later = this.later.splice(0);
    if (later.length) defer(() => { for (const f of later) if (!this.ended) guard(f, undefined, this.report); });
  }

  private making = 0;
  private make(spec: S, depth: number, sheet: boolean, below?: E) {
    this.making++;
    try { return this.view.make(spec, { depth, sheet, below }); } finally { this.making--; }
  }
  private stillborn(e: E) {
    if (!this.early.delete(e) && !this.ended) return false;
    guard(() => e.gone(), undefined, this.report);
    return true;
  }
  private reindex(from: number) {
    for (let i = Math.max(0, from); i < this.pages.length; i++) this.view.moved?.(this.pages[i], i, this.pages[i - 1]);
  }
  private dead(spec: S, sheet: boolean): E {
    const e = this.make(spec, 1, sheet);
    guard(() => e.gone(), undefined, this.report);
    return e;
  }

  push(spec: S): E {
    if (this.ended) return this.dead(spec, false);
    this.view.settle?.();
    const depth = this.pages.length + (this.booting ? 1 : 0);
    const e = this.make(spec, depth, false, this.pages[this.pages.length - 1]);
    if (this.stillborn(e)) return e;
    const covered = this.sheets.length > 0;
    const old = this.lowerAll('lower');
    const below = this.pages[this.pages.length - 1];
    this.slots.set(e, { e, sheet: false, seen: false });
    this.pages.push(e);
    this.view.add(e, below, this.live && below && !covered ? 'push' : 'none');
    if (this.pages.length - 1 !== depth) this.reindex(this.pages.length - 1);
    this.finish(old);
    return e;
  }

  replace(spec: S): E {
    if (this.ended) return this.dead(spec, false);
    this.view.settle?.();
    const sheet = this.sheets.length > 0, list = sheet ? this.sheets : this.pages;
    if (this.booting && !sheet && !list.length) {
      const e = this.make(spec, 0, false);
      if (this.stillborn(e)) return e;
      const prev = this.rootSwap;
      this.slots.set(e, { e, sheet: false, seen: false });
      this.rootSwap = { spec, e };
      if (prev) { this.slots.delete(prev.e); guard(() => prev.e.gone(), undefined, this.report); }
      return e;
    }
    const at = Math.max(0, list.length - 1);
    const e = this.make(spec, sheet ? 0 : at + (this.booting ? 1 : 0), sheet, sheet ? undefined : list[at - 1]);
    if (this.stillborn(e)) return e;
    const now = this.sheets.length ? this.sheets : this.pages;
    if ((now === this.sheets) !== sheet) return this.attach(e, sheet);
    const old = now.pop();
    if (old !== undefined) { this.slots.delete(old); this.view.remove(old, now[now.length - 1], 'none'); }
    this.slots.set(e, { e, sheet, seen: false });
    now.push(e);
    this.view.add(e, now[now.length - 2], 'none');
    if (!sheet && now.length - 1 !== at) this.reindex(now.length - 1);
    this.finish(old === undefined ? [] : [old]);
    return e;
  }
  private attach(e: E, sheet: boolean) {
    const list = sheet ? this.sheets : this.pages, below = list[list.length - 1];
    this.slots.set(e, { e, sheet, seen: false });
    list.push(e);
    this.view.add(e, below, 'none');
    if (!sheet) this.reindex(list.length - 1);
    this.sync();
    return e;
  }

  sheet(spec: S): E {
    if (this.ended) return this.dead(spec, true);
    this.view.settle?.();
    const e = this.make(spec, 0, true);
    if (this.stillborn(e)) return e;
    const below = this.sheets[this.sheets.length - 1];
    this.slots.set(e, { e, sheet: true, seen: false });
    this.sheets.push(e);
    this.view.add(e, below, this.live ? 'raise' : 'none');
    this.sync();
    return e;
  }

  private get live() { return this.active && !this.booting; }

  back() {
    if (this.ended || this.backing) return;
    const t = this.top;
    if (t?.wantsBack) {
      this.backing = true;
      let held = false;
      try { held = !!t.wantsBack(); } catch (e) { this.report(e); } finally { this.backing = false; }
      if (held || this.top !== t || this.ended) return;
    }
    if (this.sheets.length || this.pages.length > (this.booting ? 0 : 1)) { this.close(t!); return; }
    if (this.booting) return;
    this.view.home();
  }

  close(e: E) {
    if (this.ended) return;
    if (this.rootSwap?.e === e) { this.rootSwap = undefined; this.slots.delete(e); guard(() => e.gone(), undefined, this.report); return; }
    const slot = this.slots.get(e);
    if (!slot) { if (this.making) this.early.add(e); return; }
    const list = slot.sheet ? this.sheets : this.pages, i = list.indexOf(e);
    if (i < 0) return;
    if (!slot.sheet && list.length === 1 && !this.booting) { this.view.home(); return; }
    this.view.settle?.();
    list.splice(i, 1);
    this.slots.delete(e);
    const wasTop = i === list.length;
    const how: How = !this.live ? 'none' : slot.sheet ? (wasTop ? 'lower' : 'none') : wasTop && !this.sheets.length ? 'pop' : 'none';
    this.view.remove(e, list[i - 1], how);
    if (!slot.sheet && !wasTop) this.reindex(i);
    this.finish([e]);
  }

  popToRoot() {
    if (this.ended) return;
    this.view.settle?.();
    const old = this.lowerAll('lower');
    const keep = this.booting ? 0 : 1;
    if (this.pages.length > keep) {
      const out = this.pages.splice(keep);
      out.forEach((e, i) => {
        this.slots.delete(e);
        this.view.remove(e, this.pages[keep - 1], i === out.length - 1 && this.live ? 'pop' : 'none');
      });
      old.push(...out.reverse());
    }
    this.finish(old);
  }

  private lowerAll(how: How): E[] {
    const out = this.sheets.splice(0);
    out.forEach((e, i) => { this.slots.delete(e); this.view.remove(e, out[i - 1], this.live ? how : 'none'); });
    return out.reverse();
  }

  private finish(old: E[]) {
    if (this.shown !== undefined && old.includes(this.shown)) this.hideFront();
    for (const e of old) guard(() => e.gone(), undefined, this.report);
    this.sync();
  }
  private hideFront() {
    const s = this.shown;
    if (s === undefined) return;
    this.shown = undefined;
    guard(() => s.vanish(), undefined, this.report);
  }

  private sync() {
    if (this.syncing) { this.dirty = true; return; }
    this.syncing = true;
    try {
      for (let n = 0; n < 64; n++) {
        this.dirty = false;
        const want = this.live && !this.ended ? this.top : undefined;
        if (want !== this.shown) {
          if (this.shown !== undefined) { this.hideFront(); continue; }
          const slot = this.slots.get(want!)!;
          const first = !slot.seen;
          slot.seen = true;
          this.shown = want;
          guard(() => want!.appear(first), undefined, this.report);
          continue;
        }
        if (!this.dirty) break;
      }
    } finally { this.syncing = false; }
    if (!this.ended && !this.booting) this.view.changed?.();
  }

  resume() { if (this.ended || this.booting) return; this.active = true; this.sync(); }
  suspend() { this.view.settle?.(); this.active = false; this.hideFront(); }

  onEnd(f: () => void) { if (this.ended) guard(f, undefined, this.report); else this.ends.push(f); }

  end() {
    if (this.ended) return;
    this.ended = true; this.active = false;
    this.view.settle?.();
    this.hideFront();
    const all = [...this.sheets.splice(0).reverse(), ...this.pages.splice(0).reverse()];
    if (this.rootSwap) { all.push(this.rootSwap.e); this.rootSwap = undefined; }
    this.slots.clear();
    for (const e of all) guard(() => e.gone(), undefined, this.report);
    for (const f of this.ends.splice(0)) guard(f, undefined, this.report);
  }
}
