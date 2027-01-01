
export const PACE = {
  load: 75,
  afterRun: 50,
  afterChase: 30,
  calm: 6,
  gap: 260,
  jitter: 0.1,
  later: 15,
  ignored: 25,
  declined: 45,
  stretch: 15,
  most: 390,
  breath: 90,
  overheard: 75,
  empty: 60,
  early: 60,
  life: 150,
  late: 420,
  askedLife: 300,
  linger: 90,
  rest: { taken: 600, later: 720, ignored: 900, declined: 1800 },
  unasked: 1,
  open: 2,
} as const;

export type Outcome = keyof typeof PACE.rest;

export interface Moment {
  busy: boolean;
  chased: boolean;
  held: boolean;
  muted: boolean;
  open: number;
  unasked: number;
}

export class Pacer {
  now = 0;
  due: number = PACE.load;
  streak = 0;
  private calm = 0;
  private floor: number = PACE.load;
  private yielded = -Infinity;
  private last = -Infinity;
  private was: 'free' | 'busy' | 'chased' = 'free';
  private rng: () => number;
  private resting = new Map<string, number>();
  private settledAt = new Map<string, number>();

  constructor(rng: () => number = Math.random) { this.rng = rng; }

  private vary(s: number) { return Math.min(PACE.most, s * (1 + (this.rng() * 2 - 1) * PACE.jitter)); }
  wait(s: number) { this.due = Math.max(this.due, this.now + s); }
  hush(s: number) { this.floor = Math.max(this.floor, this.now + s); this.wait(s); }

  tick(dt: number, m: Moment): boolean {
    this.now += dt;
    const is = m.busy ? 'busy' : m.chased ? 'chased' : 'free';
    if (is !== this.was) {
      if (this.was === 'busy') this.hush(PACE.afterRun);
      if (this.was === 'chased') this.hush(PACE.afterChase);
      this.was = is;
    }
    if (is !== 'free' || m.held || m.muted) { this.calm = 0; return false; }
    this.calm += dt;
    return this.calm >= PACE.calm && this.now >= this.due && m.unasked < PACE.unasked && m.open < PACE.open;
  }

  mayPass(m: Moment) {
    if (m.busy || m.chased || m.held || m.muted || m.unasked >= PACE.unasked || m.open >= PACE.open) return false;
    return this.now >= this.floor && this.now >= this.due - (this.streak ? 0 : PACE.early);
  }

  resumed(ago: number) { this.last = this.now - ago; this.wait(PACE.gap - ago); }

  get settled() { return this.calm >= PACE.calm; }

  sent() { this.last = this.now; this.wait(this.vary(PACE.gap)); }
  nothing() { this.wait(PACE.empty); }
  overheard() {
    if (this.now - this.yielded > PACE.gap) this.yielded = this.now;
    if (this.now - this.yielded < PACE.overheard) this.hush(Math.min(PACE.overheard, this.yielded + PACE.overheard * 1.5 - this.now));
  }

  ended(key: string, how: Outcome, asked = false) {
    this.resting.set(key, this.now + PACE.rest[how]);
    this.settledAt.set(key, this.now);
    if (how === 'taken') { this.streak = 0; return; }
    if (asked) { this.wait(PACE.gap / 2); return; }
    const gap = Math.min(PACE.most, this.vary(PACE.gap + PACE[how] + PACE.stretch * this.streak));
    this.streak = Math.min(this.streak + 1, 4);
    this.wait(Math.max(PACE.breath, (Number.isFinite(this.last) ? this.last : this.now) + gap - this.now));
  }

  played(key: string) {
    this.streak = 0;
    this.settledAt.set(key, this.now);
    this.resting.set(key, Math.max(this.resting.get(key) ?? 0, this.now + PACE.rest.taken));
    this.due = Math.min(this.due, this.now + PACE.gap);
  }

  since(key: string) { return this.now - (this.settledAt.get(key) ?? -Infinity); }
  rests(key: string) {
    const t = this.resting.get(key);
    if (t === undefined) return false;
    if (t > this.now) return true;
    this.resting.delete(key);
    return false;
  }
}

export function tag(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return ((h >>> 0) % 1679616).toString(36).padStart(4, '0');
}

export class Recent {
  private tags: string[];
  private max: number;
  constructor(saved: unknown = '', max = 40) {
    this.max = max;
    this.tags = typeof saved === 'string' && /^[0-9a-z]*$/.test(saved) ? (saved.match(/.{4}/g) ?? []).slice(-max) : [];
  }
  note(s: string) {
    const t = tag(s);
    this.tags = [...this.tags.filter((q) => q !== t), t].slice(-this.max);
  }
  rank(s: string) { return this.tags.indexOf(tag(s)) + 1; }
  lately(s: string, n: number) { const r = this.rank(s); return r > 0 && r > this.tags.length - n; }
  pick<T>(list: readonly T[], key: (t: T) => string, rng?: () => number): T | undefined {
    let best: T | undefined, low = Infinity, ties = 0;
    for (const t of list) {
      const r = this.rank(key(t));
      if (r < low) { low = r; best = t; ties = 1; if (!r && !rng) break; }
      else if (!r && rng && rng() * ++ties < 1) best = t;
    }
    return best;
  }
  save() { return this.tags.join(''); }
}
