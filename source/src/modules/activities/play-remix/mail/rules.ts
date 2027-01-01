import { clamp, MAIL_PACE, MAIL_STOP } from '../../packs/errands/rules.ts';
import { grade } from '../../missions/career.ts';

export const KINDS = ['chain', 'movers', 'feud', 'bag', 'signature', 'mixed'] as const;
export type Kind = (typeof KINDS)[number];

export interface Parcel {
    to: number;
    from: number;
  size: number;
    after?: number;
    feud?: number;
    lost?: boolean;
    roams?: { dest: number; leave: number; speed: number };
    due: number;
    rush?: boolean;
}

export interface Spec {
  kind: Kind;
  parcels: Parcel[];
    cap: number;
    legs: number[][];
    leads: number[];
    decoy?: number;
    sure?: number;
    lucky?: boolean;
    plan: Move[];
  ideal: number; limit: number;
}

export type Move = { k: 'get'; p: number } | { k: 'give'; p: number } | { k: 'ask'; at: number };

export const nodeOf = (s: Spec, m: Move) => (m.k === 'ask' ? m.at : m.k === 'get' ? s.parcels[m.p].from : s.parcels[m.p].to);

export class Ledger {
  s: Spec;
  held: boolean[]; done: boolean[];
    found = 0;
  constructor(s: Spec) {
    this.s = s; this.held = s.parcels.map((p) => p.from < 0); this.done = s.parcels.map(() => false);
    if (!s.parcels.some((p) => p.lost)) this.found = 2;
  }
  copy() { const c = new Ledger(this.s); c.held = [...this.held]; c.done = [...this.done]; c.found = this.found; return c; }
  get load() { return this.s.parcels.reduce((n, p, i) => n + (this.held[i] ? p.size : 0), 0); }
  get over() { return this.done.every(Boolean); }
  get count() { return this.done.filter(Boolean).length; }
  waiting(i: number) { return !this.held[i] && !this.done[i]; }

  cantGet(i: number): '' | 'gone' | 'feud' | 'full' {
    const p = this.s.parcels[i];
    if (!this.waiting(i)) return 'gone';
    if (p.feud !== undefined && this.held[p.feud]) return 'feud';
    return this.load + p.size > this.s.cap ? 'full' : '';
  }
  cantGive(i: number): '' | 'gone' | 'missing' | 'early' {
    const p = this.s.parcels[i];
    if (this.done[i]) return 'gone';
    if (!this.held[i]) return 'missing';
    return p.after !== undefined && !this.done[p.after] ? 'early' : '';
  }
  canAsk(at: number) { return this.found === 0 ? this.s.leads.includes(at) : this.found === 1 && at === this.s.decoy; }
  leadsFrom(at: number) { return (this.found === 0 ? this.s.leads : this.found === 1 ? [this.s.decoy!] : []).slice().sort((a, b) => this.s.legs[at][a] - this.s.legs[at][b]); }

  can(m: Move) { return m.k === 'get' ? !this.cantGet(m.p) : m.k === 'give' ? !this.cantGive(m.p) : this.canAsk(m.at); }
  apply(m: Move) {
    if (m.k === 'get') this.held[m.p] = true;
    else if (m.k === 'give') { this.held[m.p] = false; this.done[m.p] = true; if (this.canAsk(this.s.parcels[m.p].to)) this.ask(this.s.parcels[m.p].to); }
    else this.ask(m.at);
  }
  ask(at = -1) { this.found = this.found === 0 && this.s.decoy !== undefined && at !== this.s.sure ? 1 : 2; }
  known(i: number) { return !this.s.parcels[i].lost || this.found >= (this.s.lucky ? 1 : 2); }

  moves(): Move[] {
    const out: Move[] = [], P = this.s.parcels;
    P.forEach((p, i) => {
      if (!this.cantGet(i)) out.push({ k: 'get', p: i });
      if (!this.cantGive(i) && !(p.lost && this.found < (this.s.lucky ? 1 : 2))) out.push({ k: 'give', p: i });
    });
    for (const at of this.found === 0 ? this.s.leads : this.found === 1 && !this.s.lucky ? [this.s.decoy!] : []) {
      if (!out.some((m) => m.k === 'give' && P[m.p].to === at)) out.push({ k: 'ask', at });
    }
    return out;
  }
}

export function expected(s: Spec, i: number, t: number) {
  const p = s.parcels[i], r = p.roams;
  return r && t > r.leave + s.legs[p.to][r.dest] / r.speed / 2 ? r.dest : p.to;
}
export const spotOf = (s: Spec, m: Move, t: number) => (m.k === 'give' ? expected(s, m.p, t) : nodeOf(s, m));
export const legTime = (d: number) => (d < 1 ? 1.5 : d / MAIL_PACE + MAIL_STOP);

export function solve(s: Spec, from = new Ledger(s), at = 0, t0 = 0, late = false, first = -1): { plan: Move[]; time: number; cost: number } {
  let best = { plan: [] as Move[], time: Infinity, cost: Infinity };
  const seq: Move[] = [], seen = new Map<string, number>();
  const walk = (L: Ledger, here: number, t: number, pen: number) => {
    if (t + pen >= best.cost) return;
    const key = `${here}|${L.found}|${L.held.map((h, i) => (L.done[i] ? 2 : +h)).join('')}`;
    if ((seen.get(key) ?? Infinity) <= t + pen) return;
    seen.set(key, t + pen);
    if (L.over) { best = { plan: [...seq], time: t, cost: t + pen }; return; }
    const opts = L.moves().map((m) => { const n = spotOf(s, m, t); return { m, n, d: s.legs[here][n] }; }).sort((a, b) => a.d - b.d);
    for (const o of opts) {
      const t1 = t + legTime(o.d), c = L.copy(); c.apply(o.m);
      seq.push(o.m); walk(c, o.n, t1, pen + (late && o.m.k === 'give' && t1 > s.parcels[o.m.p].due ? (s.parcels[o.m.p].rush ? 120 : 60) : 0) + (o.m.k === 'give' && o.m.p === first ? t1 * 1.5 : 0)); seq.pop();
    }
  };
  walk(from, at, t0, 0);
  return best;
}

export function schedule(s: Spec, n: number, tight: number[] = []) {
  const slack = n <= 0 ? 1.35 : 1.25, pad = n <= 0 ? 16 : 12;
  let at = 0, t = 0;
  for (const m of s.plan) {
    const node = spotOf(s, m, t);
    t += legTime(s.legs[at][node]); at = node;
    if (m.k === 'give') s.parcels[m.p].due = Math.ceil(t * (tight.includes(m.p) ? 1.1 : slack) + (tight.includes(m.p) ? 8 : pad));
  }
  s.ideal = t; s.limit = Math.ceil(t * 2.1 + 50);
  return s;
}

export function suggest(L: Ledger, at: number, t: number, naive = false): Move | undefined {
  const s = L.s, opts = L.moves();
  if (!opts.length) return undefined;
  if (naive) return opts.sort((a, b) => s.legs[at][spotOf(s, a, t)] - s.legs[at][spotOf(s, b, t)])[0];
  const planned = s.plan.find((m) => L.can(m) && !(m.k === 'give' && !L.known(m.p)));
  const first = s.plan.find((m) => !(m.k === 'get' ? !L.waiting(m.p) : m.k === 'give' ? L.done[m.p] : !L.canAsk(m.at) && (m.at === s.decoy ? L.found > 1 : L.found > 0)));
  if (planned && first === planned) return planned;
  return solve(s, L, at, t, true).plan[0] ?? opts[0];
}

export function arrivals(s: Spec, plan?: Move[]) {
  const L = new Ledger(s), out = s.parcels.map(() => Infinity);
  let at = 0, t = 0;
  for (let i = 0; i < 30 && !L.over; i++) {
    const m = plan ? plan[i] : suggest(L, at, t, true);
    if (!m) break;
    const node = spotOf(s, m, t);
    t += legTime(s.legs[at][node]); at = node;
    if (m.k === 'give') out[m.p] = t;
    L.apply(m);
  }
  return out;
}

export function press(s: Spec, n: number, tight: number[] = []): number {
  const P = s.parcels, careless = arrivals(s);
  const brisk = (i: number) => careless[i] * 0.88 - 4, fair = (t: number) => t * 1.12 + 8;
  const missed = P.map((_, i) => i).filter((i) => brisk(i) > P[i].due);
  if (missed.length) {
    const i = missed.find((j) => tight.includes(j)) ?? missed[0];
    P[i].rush = true;
    return i;
  }
  let best: { i: number; plan: Move[]; gain: number } | null = null;
  P.forEach((p, i) => {
    if (p.lost) return;
    const way = solve(s, undefined, 0, 0, false, i);
    if (!way.plan.length || way.time > s.ideal * 1.35 + 10) return;
    const t = arrivals(s, way.plan)[i], gap = brisk(i) - fair(t);
    if (gap < 0) return;
    const gain = Math.min(gap, 40) - (way.time - s.ideal) * 0.5;
    if (!best || gain > best.gain) best = { i, plan: way.plan, gain };
  });
  if (!best) {
    const i = P.map((_, j) => j).filter((j) => careless[j] > P[j].due).sort((x, y) => careless[y] - P[y].due - (careless[x] - P[x].due))[0];
    if (i === undefined) return -1;
    P[i].rush = true;
    return i;
  }
  const { i, plan } = best as { i: number; plan: Move[] };
  s.plan = plan;
  schedule(s, n, [i]);
  const t = arrivals(s, plan)[i];
  P[i].due = Math.ceil((fair(t) + brisk(i)) / 2);
  P[i].rush = true;
  return i;
}

export const mark = (left: number, due: number) => (left <= 0 ? clamp(0.3 + left / 60, 0, 0.3) : 0.85 + 0.15 * clamp(left / Math.max(8, due * 0.2)));
export const roundScore = (marks: number[], bonus: number, rush?: number) => {
  let mean = marks.reduce((a, b) => a + b, 0) / Math.max(1, marks.length);
  if (rush !== undefined) { mean = (mean * marks.length + rush * 0.5) / (marks.length + 0.5); if (rush < 0.5) mean = Math.min(mean + bonus, 0.74) - bonus; }
  return grade(mean + bonus, marks.length <= 2 ? 0.45 : 0.55, 0.8);
};

export function kindFor(n: number): Kind {
  const k = Math.max(0, Math.floor(n)), cycle = Math.floor(k / KINDS.length), i = k % KINDS.length;
  if (!cycle) return KINDS[i];
  const order = cycle % 2 ? [4, 2, 1, 3, 0, 5] : [3, 0, 4, 1, 2, 5];
  return KINDS[order[i]];
}
