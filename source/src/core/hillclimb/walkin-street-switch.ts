
import { outlook, thinOutdoors } from '../outlook.ts';
import { gateThinning } from './walkin-street.ts';

const APART = 2;

export class Thinning {
  wish = false;
  parked = false;
  held = false;
  private on = false;
  private own = false;
  private queue: (() => void)[] = [];
  private wait = 0;
  private again: () => void;
  outside = false;

  constructor(again: () => void) { this.again = again; }

  private ask = (on: boolean, parked: boolean, own: boolean) => {
    if (this.own) return false;
    if (!own && !on) { this.outside = this.wish; this.flush(); return false; }
    this.outside = false;
    this.wish = on; this.parked = on && parked;
    if (this.held && on) return true;
    if (on !== outlook.thin) this.flush();
    return false;
  };

  begin() {
    this.flush();
    this.wish = outlook.thin; this.parked = outlook.parked;
    this.on = this.held = true; this.outside = false;
    gateThinning(this.ask);
    if (outlook.thin) this.set(false, false, false);
  }

  get active() { return this.on; }
  get owed() { return this.queue.length > 0; }

  thin(spread = true) {
    if (!this.on || !this.held) return;
    this.flush();
    this.held = false;
    this.spread(spread, () => {
      this.again();
      if (this.wish !== outlook.thin && !this.outside) this.set(this.wish, this.parked, false);
    });
  }

  restore(spread = true) {
    if (!this.on || this.held) return;
    this.flush();
    this.held = true;
    this.set(false, false, spread);
  }

  end(give: boolean) {
    if (!this.on) return;
    const was = this.held;
    this.on = this.held = false;
    gateThinning(null);
    this.flush();
    if (give && was && this.wish) { this.again(); if (this.wish && !outlook.thin) thinOutdoors(true, this.parked); }
  }

  private set(on: boolean, parked: boolean, spread: boolean) {
    this.spread(spread, () => { this.own = true; try { thinOutdoors(on, parked); } finally { this.own = false; } });
  }

  private spread(spread: boolean, f: () => void) {
    if (!spread) { f(); return; }
    const all = [...outlook.follow], before = outlook.thin;
    outlook.follow.clear();
    try { f(); } finally {
      for (const q of all) outlook.follow.add(q);
      if (outlook.thin !== before) { this.queue = all; this.wait = 1; }
    }
  }

  tick() {
    if (!this.queue.length || this.wait-- > 0) return;
    this.wait = APART - 1;
    const f = this.queue.shift()!;
    if (outlook.follow.has(f)) f();
  }

  flush() {
    const q = this.queue;
    this.queue = [];
    for (const f of q) f();
  }
}
