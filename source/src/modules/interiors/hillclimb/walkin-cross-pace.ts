
import type { Size, Track } from './walkin-cross-wait.ts';

const FIXED = 0.15, PER = 1.5;
const BEFORE = 0.45;
const TAIL = 0.15;
const RATE = 250, PACKING = 4;
const NET = 6, TRUST = 0.6;
const SEEN = 0.4;
const LEARN = 0.3, LEAST = 0.4, MOST = 4, ODD = 2.5;
const IDLE = 0.6;
const STALE = 30;

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const ease = (was: number, now: number, k: number) => was * (now / was) ** k;

export const expected = (s: Size) => FIXED + PER * Math.max(0, s.load || 0);

const rest = (e: number, s: number) => Math.max(e - s, Math.min(1, 0.2 * e + 0.2 * Math.max(0, s - e)));
const readAt = (T: Track) => T.model ?? T.early ?? T.pack;

function flow(T: Track, t: number) {
  if (T.from === undefined) return null;
  const s = (T.fetched ?? t) - T.from, b = T.got - (T.fromGot ?? 0);
  return s >= SEEN && b > 0.3 ? { s, b } : null;
}

export class Pace {
  k = 1;
  before = BEFORE;
  net = NET;
  private hurried = new WeakMap<Track, number>();

  hurry(T: Track, t: number) { if (!this.hurried.has(T)) this.hurried.set(T, t); }

  left(T: Track, t: number): number {
    if (T.end !== undefined) return 0;
    if (T.packed !== undefined) return rest(TAIL, t - T.packed);
    const all = expected(T.size) * this.k, gone = Math.max(0, t - T.start), after = all * (1 - this.before);
    if (T.pack !== undefined) {
      const s = t - T.pack, run = t - (T.preFrom ?? T.early ?? T.pack), done = Math.max(0, T.all - T.left);
      const rate = (done + (RATE / this.k) * 0.5) / (run + 0.5);
      return Math.min(Math.max(0, PACKING - s), Math.max(0, T.left) / rate) + TAIL;
    }
    const read = readAt(T);
    if (read !== undefined) return Math.max(0.1, (rest(after, t - read) + rest(all, gone)) / 2);
    const left = rest(all, gone), f = T.fetched === undefined ? flow(T, t) : null;
    if (!f) return left;
    const rate = (f.b + this.net * TRUST) / (f.s + TRUST);
    return Math.max(left, Math.max(0, T.mb - T.got) / rate + TAIL + after);
  }

  learn(T: Track) {
    if (T.end === undefined) return;
    const took = T.end - T.start;
    if (!(took > 0.05 && took < STALE)) return;
    const e = expected(T.size), read = readAt(T), f = T.fetched !== undefined ? flow(T, T.end) : null;
    if (f) this.net = clamp(ease(this.net, clamp(f.b / f.s, 0.5, 100), 0.5), 0.5, 100);
    const held = f && read !== undefined ? Math.max(0, read - T.start - e * this.k * this.before) : 0, work = took - held;
    const from = this.hurried.get(T) ?? (T.hurried ? T.start : T.end), idle = clamp(from - T.start, 0, took);
    const counted = work - Math.max(0, Math.min(idle - held, work - e * this.k)) * 0.5;
    const w = LEARN * (IDLE + (1 - IDLE) * (1 - idle / took));
    this.k = clamp(ease(this.k, clamp(counted / e, this.k / ODD, this.k * ODD), w), LEAST, MOST);
    if (read !== undefined && !held) this.before = clamp(this.before + (clamp((read - T.start) / took, 0.1, 0.9) - this.before) * w, 0.2, 0.75);
  }
}
