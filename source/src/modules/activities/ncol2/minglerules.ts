import { variantAllowed } from '../peaceful-friendly/variants.ts';
import { ACTS, balloonName, clueFor, shuffle, type Guest, type Ticket } from '../packs/errands/rules.ts';

export type Turn = 'plain' | 'double' | 'swap' | 'smudge';

export function turns(orders: number, n: number): Turn[] {
  const t: Turn[] = new Array<Turn>(Math.max(0, orders)).fill('plain');
  if (orders < 4) return t;
  const middle: Turn[] = orders >= 5 ? (n % 2 ? ['swap', 'double', 'double'] : ['double', 'double', 'swap']) : n % 2 ? ['swap', 'plain'] : ['double', 'double'];
  middle.forEach((m, i) => { t[i + 1] = m; });
  t[orders - 1] = 'smudge';
  return t.map((k) => (variantAllowed('errands-party', k) ? k : 'plain'));
}

export function swapBalloons(crowd: Guest[], guest: number, rng: () => number, pairs = 3, later: number[] = []) {
  for (let attempt = 0; attempt < 40; attempt++) {
    const next = crowd.map((g) => ({ ...g })), trades: [number, number][] = [];
    const free = [guest, ...shuffle(crowd.map((_g, i) => i).filter((i) => i !== guest), rng)];
    while (free.length > 1 && trades.length < pairs) {
      const a = free.shift()!, j = free.findIndex((b) => next[b].balloon !== next[a].balloon);
      if (j < 0) continue;
      const [b] = free.splice(j, 1);
      [next[a].balloon, next[b].balloon] = [next[b].balloon, next[a].balloon];
      trades.push([a, b]);
    }
    if (trades[0]?.[0] !== guest) continue;
    const clue = clueFor(next, guest, true, false) ?? clueFor(next, guest, false, false);
    if (!clue?.includes('balloon')) continue;
    const rest = later.map((g): Ticket | null => { const c = clueFor(next, g, true, false); return c ? { guest: g, clue: c, tricky: true } : null; });
    if (rest.every((t): t is Ticket => !!t)) return { crowd: next, trades, ticket: { guest, clue, tricky: clue.includes(' who ') } as Ticket, later: rest };
  }
  return null;
}

export function smudge(crowd: Guest[], guest: number) {
  const g = crowd[guest];
  const byB = crowd.filter((o) => o.balloon === g.balloon).length, byA = crowd.filter((o) => o.act === g.act).length;
  const useB = byB >= byA;
  const fits = (o: Guest) => (useB ? o.balloon === g.balloon : o.act === g.act);
  return { text: useB ? `${balloonName(g.balloon)} + ???` : `??? + ${ACTS[g.act].label.toLowerCase()}`, fits, full: `${balloonName(g.balloon)} + ${ACTS[g.act].label.toLowerCase()}` };
}

export function missed(crowd: Guest[], t: Ticket, wrong: number) {
  const g = crowd[t.guest], o = crowd[wrong];
  const b = t.clue.includes('balloon') && g.balloon !== o.balloon, a = t.clue.includes(ACTS[g.act].doing) && g.act !== o.act;
  return b && a ? 'wrong balloon and activity' : b ? 'wrong balloon' : a ? 'wrong activity' : '';
}

export const QUICK = 14;
export class Chain {
  n = 0; best = 0;
  serve(secs: number) { if (secs > QUICK) { this.n = 0; return 0; } this.n++; this.best = Math.max(this.best, this.n); return this.n >= 2 ? Math.min(5, this.n + 1) : 0; }
  drop() { this.n = 0; }
}
