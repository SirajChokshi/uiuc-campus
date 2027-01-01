
import { NEAR, type Budget, type Candidate } from '../budget.ts';

export const CLOSE = {
  boot: 3000,
  light: 80000,
  extra: 2,
  rank: -5e5,
  stall: 45000,
  give: 90000,
  retry: [4, 15, 60],
  reach: 120,
  most: 30,
  spare: 60,
  gap: 1,
  soon: 4,
  parked: 60,
};

export function backoff(n: number, near = true) {
  const r = CLOSE.retry, wait = r[Math.min(n, r.length - 1)];
  return near ? Math.min(CLOSE.most, wait) : wait;
}

interface Hero extends Candidate { slots: { keys(): Iterable<number>; has(k: number): boolean } }

export function lift(h: Hero, far: number, b: Budget): number {
  if (h.want < 0 || h.want >= far || h.d > NEAR || !b.wait) return -1;
  for (const k of h.slots.keys()) if (k < far) return -1;
  const most = Math.min(CLOSE.light, b.wait * 1.6);
  for (let k = far - 1; k >= h.want; k--) if (!h.broken.has(k) && h.levels[k].tris <= most) return k;
  return -1;
}

export const extraLoads = (rank: number) => (rank >= CLOSE.rank && rank <= CLOSE.rank + NEAR ? CLOSE.extra : 0);

export function within(jobs: Promise<unknown>[], ms: number): Promise<void> {
  if (!jobs.length) return Promise.resolve();
  let t: ReturnType<typeof setTimeout>;
  return Promise.race([Promise.allSettled(jobs).then(() => {}), new Promise<void>((r) => { t = setTimeout(r, ms); })]).finally(() => clearTimeout(t));
}

interface Try { n: number; at: number; since: number; stalls: number;   away: boolean; spared?: number }

export class Retries<H extends { broken: Set<number>; d?: number }> {
  private tries = new Map<H, Map<number, Try>>();
  private next = -Infinity;
  private parked = new Map<H, Set<number>>();
  private parkedUntil = 0;
  private readonly jitter: () => number;

  constructor(jitter: () => number = Math.random) { this.jitter = jitter; }

  private of(h: H, k: number) {
    let m = this.tries.get(h);
    if (!m) this.tries.set(h, (m = new Map()));
    let t = m.get(k);
    if (!t) m.set(k, (t = { n: 0, at: Infinity, since: 0, stalls: 0, away: false }));
    return t;
  }

  failed(h: H, k: number, now: number, stalled = false) {
    const t = this.of(h, k);
    t.since = now; t.away = (h.d ?? 0) > CLOSE.reach; t.at = now + backoff(t.n++, !t.away);
    if (stalled) t.stalls++;
  }

  park(h: H, k: number, now: number) {
    if (!this.parked.size) this.parkedUntil = now + CLOSE.parked;
    let s = this.parked.get(h);
    if (!s) this.parked.set(h, (s = new Set()));
    s.add(k);
  }

  unpark() {
    for (const [h, s] of this.parked) for (const k of s) h.broken.delete(k);
    const any = this.parked.size > 0;
    this.parked.clear();
    return any;
  }

  recovered(now: number) {
    let any = false;
    for (const [h, m] of this.tries) {
      if ((h.d ?? 0) > CLOSE.reach) continue;
      for (const [k, t] of m) {
        if (t.at === Infinity || now - (t.spared ?? -Infinity) < CLOSE.spare) continue;
        t.spared = now; t.at = Infinity; t.away = false; h.broken.delete(k); any = true;
      }
    }
    return any;
  }

  ok(h: H, k: number) {
    const m = this.tries.get(h);
    if (m?.delete(k) && !m.size) this.tries.delete(h);
  }

  patience(h: H, k: number) { return CLOSE.give * 2 ** Math.min(2, this.tries.get(h)?.get(k)?.stalls ?? 0); }

  state(h: H, k: number, now: number) {
    const t = this.tries.get(h)?.get(k);
    return t ? { tries: t.n, stalls: t.stalls, wait: Number.isFinite(t.at) ? Math.max(0, t.at - now) : null } : null;
  }

  adopt(h: H, now: number) {
    for (const k of h.broken) if (!this.parked.get(h)?.has(k) && !Number.isFinite(this.tries.get(h)?.get(k)?.at ?? Infinity)) this.failed(h, k, now);
  }

  due(now: number) {
    if (this.parked.size && now >= this.parkedUntil) return this.unpark();
    if (!this.tries.size || now < this.next) return false;
    let pick: [H, number, Try] | null = null, best = Infinity;
    for (const [h, m] of this.tries) {
      const d = h.d ?? 0, near = d <= CLOSE.reach;
      for (const [k, t] of m) {
        if (t.at === Infinity || d >= best) continue;
        const back = near && t.away;
        if (back ? now < t.since + CLOSE.soon : t.at > now || (!near && t.n > CLOSE.retry.length)) continue;
        pick = [h, k, t]; best = d;
      }
    }
    if (!pick) return false;
    const [h, k, t] = pick;
    if (t.away && best <= CLOSE.reach) { t.n = 0; t.away = false; }
    t.at = Infinity; h.broken.delete(k);
    this.next = now + CLOSE.gap * (0.5 + this.jitter());
    return true;
  }
}
