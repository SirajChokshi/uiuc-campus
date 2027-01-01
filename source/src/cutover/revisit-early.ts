
import type { Watcher } from './revisit-stances.ts';

export const EARLY = 'people-contact';

export function earlyAsked(q: URLSearchParams): boolean {
  if (q.get(EARLY) === '0') return false;
  return !(new URLSearchParams(q.get('eng') ?? '').get('off') ?? '').split(/[+.,\s]+/).includes(EARLY);
}

export interface EarlyHost<W> { stanceBefore?(w: W): W | null; stanceWatch?(): W | null }

export function withEarly<W extends Watcher>(host: EarlyHost<W>, standing: W, set: (w: W | null) => void, stats: { lent: number; returned: number }, on: boolean) {
  const home = () => (standing.on === false ? null : standing);
  const was = host.stanceWatch ? host.stanceWatch() : home();
  let guest = host.stanceBefore?.(standing) ?? null;
  let up = standing.on !== false;
  let oldGuest: W | null = null, old = was, shown = was;
  const oldStats = { lent: 0, returned: 0 }, newStats = { lent: guest ? 1 : 0, returned: 0 };

  const show = () => {
    const next = on ? guest ?? home() : old;
    Object.assign(stats, on ? newStats : oldStats);
    if (next === shown) return;
    if (shown && shown !== standing) shown.posed?.([]);
    shown = next; set(next);
  };
  const follow = (w: W | null) => {
    if (w === standing || (w === null && !oldGuest)) { if (!oldGuest) old = w; }
    else if (w) { oldGuest = old = w; oldStats.lent++; }
    else { oldGuest = null; old = home(); if (old) oldStats.returned++; }

    const left = w === null && up && standing.on === false;
    up = standing.on !== false;
    if (left || w === standing || (w === null && !guest)) return;
    if (w) { guest = w; newStats.lent++; return; }
    guest = null;
    if (home()) newStats.returned++;
  };
  show();
  return {
    watch(w: W | null) { follow(w); show(); },
    turn(v: boolean) { on = v; show(); },
  };
}
