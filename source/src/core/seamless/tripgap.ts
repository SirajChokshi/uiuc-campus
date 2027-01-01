

import { busyGap } from '../hillclimb/load/ldnet-carried.ts';

export const TRIPGAP = {
  from: 400,
  scarce: 800,
  ceiling: 1050,
  narrow: 96 * 1024,
  price: 384 * 1024,
  bytes: 4 * 1024 * 1024,
  kept: 1024 * 1024,
  run: 8 * 1024 * 1024,
};

export interface GapJob { off: number; len: number; read: { part?: string; head?: boolean } }

interface Run { start: number; end: number; prev: Run | null; next: Run | null; first: GapJob; head: boolean }
interface Gap { size: number; after: Run }

const clamp = (v: number) => Math.min(1, Math.max(0, v));
const usual = TRIPGAP.narrow;
const apart = (list: GapJob[]) => list.some((j) => j.read.part !== undefined);

export const shareAt = (sent: number) => clamp((TRIPGAP.ceiling - sent) / (TRIPGAP.ceiling - TRIPGAP.scarce));
const pressure = (sent: number) => clamp((sent - TRIPGAP.from) / (TRIPGAP.scarce - TRIPGAP.from));
const priceAt = (k: number) => TRIPGAP.narrow * (TRIPGAP.price / TRIPGAP.narrow) ** k;
export const gapAt = (sent: number) => (sent >= TRIPGAP.ceiling ? Infinity : priceAt(pressure(sent)));

export class TripGaps {
  private chosen = new WeakMap<GapJob, { from: number; join: boolean }>();
  private spent: [number, number][] = [];
  private total = 0;
  private credit = 0.5;

  take<J extends GapJob>(jobs: J[], queue: Iterable<J[]>, sent: number, now: number): number {
    if (sent <= TRIPGAP.from || apart(jobs)) return 0;
    const all = sent >= TRIPGAP.ceiling;
    if (!all) this.plan(queue, sent, now);
    let n = 1, end = jobs[0].off + jobs[0].len;
    for (; n < jobs.length; n++) {
      const j = jobs[n];
      if (!all && j.off - end > usual && !this.chosen.get(j)?.join) break;
      end = Math.max(end, j.off + j.len);
    }
    return n;
  }

  private plan(queue: Iterable<GapJob[]>, sent: number, now: number) {
    const open: Gap[] = [], left: Gap[] = [];
    const kept = busyGap(sent, TRIPGAP.from, TRIPGAP.scarce, TRIPGAP.narrow, TRIPGAP.kept);
    let requests = 0;
    for (const list of queue) {
      requests++;
      if (list.length < 2 || apart(list)) continue;
      list.sort((a, b) => a.off - b.off);
      let run: Run = { start: list[0].off, end: list[0].off + list[0].len, prev: null, next: null, first: list[0], head: !!list[0].read.head };
      for (let i = 1; i < list.length; i++) {
        const j = list[i], size = j.off - run.end, was = this.chosen.get(j), known = was?.from === run.end ? was : undefined;
        const useful = !known && run.head && size <= kept && j.off - run.start <= TRIPGAP.run;
        if (useful && size > usual) this.chosen.set(j, { from: run.end, join: true });
        if (size <= usual || known?.join || useful) { run.end = Math.max(run.end, j.off + j.len); run.head ||= !!j.read.head; continue; }
        const next: Run = { start: j.off, end: j.off + j.len, prev: run, next: null, first: j, head: !!j.read.head };
        run.next = next;
        (known ? left : open).push({ size, after: next });
        requests++;
        run = next;
      }
    }
    const over = sent + requests - TRIPGAP.ceiling;
    if (!open.length && over <= 0) return;
    const cheapest = (a: Gap, b: Gap) => a.size - b.size;
    open.sort(cheapest);

    const share = shareAt(sent);
    let must = 0;
    if (share < 1 && open.length) {
      const due = open.length * share + this.credit, allowed = Math.floor(due);
      this.credit = due - allowed;
      must = open.length - allowed;
    }

    while (this.spent.length && now - this.spent[0][0] > 60000) this.total -= this.spent.shift()![1];
    const k = pressure(sent), price = priceAt(k), budget = TRIPGAP.bytes * k;

    let joined = 0;
    const decide = ({ size, after }: Gap, join: boolean) => {
      const before = after.prev!;
      this.chosen.set(after.first, { from: before.end, join });
      if (!join) return;
      joined++;
      before.end = after.end; before.next = after.next;
      if (after.next) after.next.prev = before;
    };
    for (const g of open) {
      if (joined < must) decide(g, true);
      else if (g.size <= price && this.total + g.size <= budget && g.after.end - g.after.prev!.start <= TRIPGAP.run) {
        this.spent.push([now, g.size]); this.total += g.size;
        decide(g, true);
      } else { decide(g, false); left.push(g); }
    }
    if (joined < over) for (const g of left.sort(cheapest).slice(0, over - joined)) decide(g, true);
  }
}
