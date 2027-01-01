

import { withEarly, type EarlyHost } from './revisit-early.ts';

export interface Watcher { readonly on?: boolean; posed?(all: never[]): void }
interface Host<W> { watchStances?(w: W | null): void }

export function keepWatching<W extends Watcher>(host: (Host<W> & EarlyHost<W>) | undefined, standing: W | null | undefined, early?: { on: boolean; follow(turn: (on: boolean) => void): void }) {
  const stats = { lent: 0, returned: 0 };
  const set = host?.watchStances;
  if (!host || !standing || typeof set !== 'function') return stats;
  if (early) {
    const K = withEarly(host, standing, (w) => set.call(host, w), stats, early.on);
    host.watchStances = K.watch;
    early.follow(K.turn);
    return stats;
  }
  let guest: W | null = null;
  const home = () => (standing.on === false ? null : standing);
  host.watchStances = (w) => {
    if (w === standing || (w === null && !guest)) {
      if (!guest) set.call(host, w);
      return;
    }
    if (w) { guest = w; stats.lent++; set.call(host, w); return; }
    guest = null;
    const back = home();
    if (back) stats.returned++;
    set.call(host, back);
  };
  return stats;
}
