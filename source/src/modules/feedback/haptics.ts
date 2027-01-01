export type Beat = readonly [at: number, strength: number, ms: number];
export type Pattern = readonly Beat[];

export const RANK = { surface: 0, light: 1, reward: 2, impact: 3, outcome: 4 } as const;

const MIN_GAP = 0.07;
const REFILL = 4;
const BURST = 6;

interface Running { beats: Pattern; i: number; t0: number; gain: number; rank: number; source: string }

export class Haptics {
  scale = 1;
  sent = 0;
  dropped = 0;
  last: { strength: number; ms: number; source: string } | null = null;
  sees = false;
  private theirs = -9;
  private grit = false;

  private out: (strength: number, ms: number) => void;
  private now = 0;
  private run: Running | null = null;
  private busyUntil = -1;
  private busy = 0;
  private busyRank = -1;
  private lastAt = -1;
  private tokens = BURST;
  private bedAt = -1;

  constructor(out: (strength: number, ms: number) => void) { this.out = out; }

  play(beats: Pattern, gain: number, rank: number, source: string): boolean {
    if (!beats.length || !(gain > 0) || !(this.scale > 0)) return false;
    const peak = peakOf(beats) * gain;
    if (this.live()) {
      const lower = rank < this.busyRank, equal = rank === this.busyRank && peak < this.busy;
      if (lower || equal) { this.dropped++; return false; }
    }
    if (rank < RANK.outcome && (this.now - this.lastAt < MIN_GAP * (rank <= RANK.light ? 1.5 : 0.6) && rank <= this.busyRank)) { this.dropped++; return false; }
    if (rank <= RANK.reward && this.tokens < 1) { this.dropped++; return false; }
    this.tokens = Math.max(0, this.tokens - 1);
    this.run = { beats, i: 0, t0: this.now, gain, rank, source };
    this.busy = peak; this.busyRank = rank;
    this.advance();
    return true;
  }

  bed(strength: number, every: number, ms: number, source: string) {
    if (!(strength > 0.02) || !(this.scale > 0) || this.live() || this.now - this.bedAt < every || this.now - this.busyUntil < 0.08) return;
    this.bedAt = this.now;
    this.send(Math.min(0.3, strength), ms, source);
  }

  yieldTo(strength: number, ms: number) {
    if (this.run && this.run.rank > RANK.impact) return;
    if (this.now < this.busyUntil && this.busyRank === RANK.impact && strength < this.busy && ms / 1000 < this.busyUntil - this.now) return;
    this.run = null;
    this.busy = strength; this.busyRank = RANK.impact; this.busyUntil = this.now + ms / 1000; this.lastAt = this.now;
  }

  heard(strength: number, ms: number, jolt: boolean) {
    if (!(strength > 0) || !(ms > 0)) return;
    if (this.grit) { this.grit = false; jolt = true; }
    if (!jolt) {
      this.theirs = this.now;
      this.run = null;
    }
    this.yieldTo(Math.min(1, strength), Math.min(1000, ms));
  }
  expectGrit() { this.grit = true; }
  answered(t: number) { return this.theirs >= t; }
  get time() { return this.now; }

  update(dt: number) {
    this.grit = false;
    this.now += dt;
    this.tokens = Math.min(BURST, this.tokens + dt * REFILL);
    this.advance();
  }

  stop() { this.run = null; this.busyUntil = -1; this.busyRank = -1; }

  free() { return !this.live(); }

  private live() { return !!this.run || this.now < this.busyUntil; }

  private advance() {
    const r = this.run;
    if (!r) return;
    let due = -1;
    while (r.i < r.beats.length && this.now - r.t0 >= r.beats[r.i][0] - 1e-6) due = r.i++;
    if (due >= 0) {
      const [, s, ms] = r.beats[due];
      this.send(s * r.gain, ms, r.source);
      this.lastAt = this.now;
      this.busy = peakOf(r.beats) * r.gain; this.busyRank = r.rank;
      this.busyUntil = this.now + ms / 1000;
    }
    if (r.i >= r.beats.length) this.run = null;
  }

  private send(s: number, ms: number, source: string) {
    const strength = Math.min(1, Math.max(0, s * this.scale));
    if (strength < 0.02) return;
    this.sent++;
    this.last = { strength, ms, source };
    this.out(strength, Math.round(Math.min(600, ms)));
  }
}

export const peakOf = (p: Pattern) => { let m = 0; for (const b of p) m = Math.max(m, b[1]); return m; };

export function listenIn(h: Haptics, input: { rumble?: (strength: number, ms?: number) => void }, body?: { shake?: (amount: number) => void }) {
  const send = input?.rumble;
  if (typeof send !== 'function' || Object.isFrozen(input)) return (s: number, ms: number) => input?.rumble?.(s, ms);
  let jolt = false, own = false;
  const shake = body?.shake;
  if (body && typeof shake === 'function' && !Object.isFrozen(body)) {
    body.shake = (amount: number) => {
      jolt = true;
      try { shake.call(body, amount); } finally { jolt = false; }
    };
  }
  input.rumble = (s: number, ms = 150) => { if (!own) h.heard(s, ms, jolt); send.call(input, s, ms); };
  h.sees = true;
  return (s: number, ms: number) => { own = true; try { input.rumble!(s, ms); } finally { own = false; } };
}
