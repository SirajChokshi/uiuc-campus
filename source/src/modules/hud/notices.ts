import { now as live } from '../../core/keys/prompt.ts';
import { liveHints, wheelLast } from './keys-text/hints.ts'; import { noticeFits, promptFits } from './peaceful-hud/view.ts';
import type { ActivePrompt } from '../../core/interactions.ts';

export const MAX_TOASTS = 2;
const MAX_WAITING = 3;
const CROWDED = 1.8;

export interface Notice<T = unknown> { key: string; channel: string; life: number; age: number; view?: T }

function channelOf(t: string) {
  const m = /^(Weather|Route set to|Waypoint set|Discovered)\b/.exec(t);
  return m ? m[1] : t;
}

export class NoticeQueue<T> {
  shown: Notice<T>[] = [];
  waiting: Notice<T>[] = [];
  private mount: (n: Notice<T>) => T;
  private unmount: (n: Notice<T>) => void;
  private renew: (n: Notice<T>) => void;

  constructor(mount: (n: Notice<T>) => T, unmount: (n: Notice<T>) => void, renew: (n: Notice<T>) => void) { this.mount = mount; this.unmount = unmount; this.renew = renew; }

  push(key: string, life: number) { if (!noticeFits(key)) return;
    const ch = channelOf(key);
    const live = this.shown.find((n) => n.channel === ch);
    if (live) { live.key = key; live.life = Math.max(live.age, 0) + life; this.renew(live); return; }
    const held = this.waiting.find((n) => n.channel === ch);
    if (held) { held.key = key; held.life = life; return; }
    this.waiting.push({ key, channel: ch, life, age: 0 });
    if (this.waiting.length > MAX_WAITING) this.waiting.shift();
    for (const n of this.shown) n.life = Math.min(n.life, Math.max(CROWDED, n.age + 0.5));
    this.fill();
  }

  tick(dt: number) {
    if (!this.shown.length) return;
    for (const n of this.shown) n.age += dt;
    this.drop((n) => n.age >= n.life);
  }

  remove(match: (key: string) => boolean) {
    this.waiting = this.waiting.filter((n) => !match(n.key));
    this.drop((n) => match(n.key));
  }
  clear() { this.remove(() => true); }

  private drop(gone: (n: Notice<T>) => boolean) {
    let hit = false;
    for (const n of this.shown) if (gone(n)) { this.unmount(n); hit = true; }
    if (!hit) return;
    this.shown = this.shown.filter((n) => !gone(n));
    for (const n of this.shown) if (this.waiting.length) n.life = Math.min(n.life, Math.max(CROWDED, n.age + 0.5));
    this.fill();
  }

  private fill() {
    while (this.waiting.length && this.shown.length < MAX_TOASTS) {
      const n = this.waiting.shift()!;
      if (this.waiting.length) n.life = Math.min(n.life, CROWDED);
      this.shown.push(n);
      n.view = this.mount(n);
    }
  }
}

export function keyHints(t: string): [string, string][] | null {
  if (live.live) return liveHints(t);
  if (!t.includes('·')) return null;
  const parts = t.split(/\s*·\s*/).map((p) => /^([A-Z]|Space|Shift|Enter|Tab|\{key:\w+(?:@\w+)?\}): (.{1,24})$/.exec(p));
  return parts.length > 1 && parts.every(Boolean) ? parts.map((p) => [p![1], p![2][0].toUpperCase() + p![2].slice(1)]) : null;
}

export function pickPrompts(list: readonly ActivePrompt[], driving: boolean) {
  const rank = (p: ActivePrompt) => (p.item?.priority ?? 0) * 10 + (p.item && !p.item.at ? -1 : 0);
  const keep = list.filter((p) => p.label && promptFits(p) && !(driving && p.action === 'vehicle' && !p.item?.at));
  return wheelLast(keep.sort((a, b) => rank(b) - rank(a))).slice(0, 2);
}
