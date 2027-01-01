


import { beyondSettle, wholeSettle } from '../../../core/seamless/popfix-near-wait.ts';
import { nearHomeStats } from './near-homes.ts';

export const NEARBY = { reach: 100, most: 25000, lead: 1000 };

const ears = new Set<(x: number, z: number) => void>();
export const onNear = (f: (x: number, z: number) => void) => { ears.add(f); return () => { ears.delete(f); }; };
export function nearAhead(x: number, z: number) { for (const f of ears) f(x, z); }

const lifts = new Set<() => void>();
export const onLift = (f: () => void) => { lifts.add(f); return () => { lifts.delete(f); }; };
export function nearLift() { for (const f of lifts) f(); }

export const nearStats = { trips: 0, inTime: 0, late: 0, taken: 0 };

export interface NearHome {
  away(x: number, z: number): number;
  pick(d: number): number;
  levels(): number;
  has(i: number): boolean;
  load(i: number): Promise<unknown>;
  stream(x: number, z: number): void;
  end(): void;
  screened(): boolean;
  door(): boolean;
  fine?(on: boolean): void;
}

interface Hold { x: number; z: number; mid: number; want: number; until: number; over: () => void }

export class Nearby {
  private h: NearHome;
  private hold: Hold | null = null;
  private late = -1; private lost = false;
  private now: () => number;

  constructor(h: NearHome, now = () => performance.now()) { this.h = h; this.now = now; }

  get at(): { x: number; z: number } | null {
    if (this.hold && (!this.h.screened() || this.now() > this.hold.until)) this.lift();
    return this.hold;
  }

  get midFirst() { return this.h.levels() > 2 && !this.h.has(0) && (this.hold ? !(this.h.fine && this.hold.mid === 1 && (this.lost || this.h.has(1))) : this.late === 1); }

  land(x: number, z: number) {
    const h = this.h, d = h.away(x, z), i = h.pick(d), last = h.levels() - 1;
    if (h.door()) return false;
    this.hold?.over();
    this.hold = null;
    if (!(d < NEARBY.reach) || i < 0 || i >= last) return false;
    nearStats.trips++;
    let over = () => {};
    const ended = new Promise<void>((ok) => { over = ok; });
    const mid = h.has(i) ? i : Math.max(1, i);
    const hold: Hold = (this.hold = { x, z, mid, want: i, until: this.now() + NEARBY.most, over });
    this.late = -1; this.lost = false;
    const there = () => { for (let k = 0; k <= last; k++) if (h.has(k)) return true; return false; };
    const coarse = h.load(last).catch(() => {});
    const got = h.load(mid).catch(() => {});
    const whole = () => { if (this.hold === hold && this.at && there()) { h.stream(x, z); h.end(); } };
    const any = new Promise<void>((ok) => {
      const came = () => { if (there()) { whole(); ok(); } };
      void coarse.then(came); void got.then(came);
      void Promise.all([coarse, got]).then(() => ok());
    });
    wholeSettle(Promise.race([any, ended]), there);
    beyondSettle(Promise.race([got, ended]));
    h.stream(x, z);
    if (h.has(mid)) h.end();
    let begun = false;
    const begin = () => {
      if (begun || mid !== 1 || i !== 0 || !h.fine || this.hold !== hold || !this.at) return;
      begun = true;
      this.lost = !h.has(mid);
      nearHomeStats.beside++;
      h.fine(true);
      h.stream(x, z);
      void h.load(0).then(() => {
        h.fine?.(false);
        if (this.hold === hold && this.at && h.has(0)) { h.stream(x, z); h.end(); }
      }, () => h.fine?.(false));
    };
    if (h.fine && mid === 1 && i === 0) { const t = setTimeout(() => void any.then(begin), NEARBY.lead); (t as { unref?: () => void }).unref?.(); }
    void got.then(() => {
      if (this.hold === hold && this.at) {
        h.end();
        begin();
      }
      if (this.late === mid) { this.late = -1; this.next(mid, i); }
    });
    return true;
  }

  lift() {
    const hold = this.hold;
    if (!hold) return;
    this.hold = null;
    if (this.h.has(hold.mid)) { nearStats.inTime++; this.h.end(); this.next(hold.mid, hold.want); }
    else if (this.h.fine && hold.want === 0 && (this.lost || this.h.has(0))) { nearStats.late++; this.next(hold.mid, hold.want); }
    else { nearStats.late++; this.late = hold.mid; }
    hold.over();
  }

  private next(mid: number, want: number) {
    if (mid !== want && !this.h.door()) { if (want === 0 && this.h.fine) { this.h.fine(true); void this.h.load(want).then(() => this.h.fine?.(false), () => this.h.fine?.(false)); } else void this.h.load(want).catch(() => {}); }
  }

  yield() {
    this.late = -1;
    this.h.fine?.(false);
    const hold = this.hold;
    if (!hold) return;
    this.hold = null;
    nearStats.taken++;
    hold.over();
  }
}
