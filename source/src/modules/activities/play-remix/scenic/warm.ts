import type { XZ } from '../../../../core/data.ts';

const key = (p: XZ) => `${Math.round(p[0])},${Math.round(p[1])}`;

export class Routes<T> {
  private known = new Map<string, T>();
  private find: (a: XZ, b: XZ) => T;
  private most: number;
  constructor(find: (a: XZ, b: XZ) => T, most = 400) { this.find = find; this.most = most; }
  get(a: XZ, b: XZ): T {
    const k = `${key(a)}>${key(b)}`;
    if (this.known.has(k)) return this.known.get(k)!;
    const r = this.find(a, b);
    if (this.known.size >= this.most) this.known.delete(this.known.keys().next().value!);
    this.known.set(k, r);
    return r;
  }
}

export class Chores {
  private list: (() => void)[] = [];
  private budget: number;
  private now: () => number;
  constructor(budget = 1.5, now = () => performance.now()) { this.budget = budget; this.now = now; }
  get left() { return this.list.length; }
  add(...jobs: (() => void)[]) { this.list.push(...jobs); }
  first(...jobs: (() => void)[]) { this.list.unshift(...jobs); }
  run() {
    const end = this.now() + this.budget;
    do this.list.shift()?.(); while (this.list.length && this.now() < end);
  }
}

export const CUES = ['message', 'shutter', 'discover', 'handbrake', 'objective', 'coins', 'error', 'waypoint', 'checkpoint', 'collect', 'timer_tick'];
