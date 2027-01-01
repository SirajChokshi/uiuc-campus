

import { pressureAt, type Policy } from './policy.ts';

export const MiB = 1024 * 1024;

export type Pool = 'cpu' | 'gpu';
export interface Bytes { cpu: number; gpu: number }

export type Tier = 'spare' | 'idle' | 'far';
export const TIERS: readonly Tier[] = ['spare', 'idle', 'far'];

export interface Holder {
  name: string;
  held(): Partial<Bytes>;
  evict(tier: Tier, want: number, pool: Pool): number;
  tiers?: readonly Tier[];
}

export interface Limits {
  cpu: { soft: number; hard: number };
  gpu: { soft: number; hard: number };
  total: number;
}

export type Level = 'calm' | 'trim' | 'hard';

export interface Gauge {
  read(): Bytes;
  credit?(pool: Pool, bytes: number): boolean;
  combine?(pool: Pool, measured: number, ledger: number): number;
  detail?(): object;
}

export type Phase = 'boot' | 'cover' | 'play';

export interface Reservation { release(): void }

interface Entry { h: Holder; freed: number; calls: number; errors: number; rest: Record<Tier, number>; has: Bytes; ms: number; dry: number }
interface Credit { n: number; until: number }
interface Step { e: Entry; tier: Tier; want: number; pool: Pool }
interface Job { steps: Step[]; at: number; got: number; round: number; tier: number; tiers: Tier[]; pools: Pool[]; left: number }
interface Lane { now: number; asked: number; made: number; raw: number; smooth: number; credit: Credit[]; on: boolean; calmFor: number; hold: number; leftAt: number; overFor: number; next: number; hardNext: number; pressure: number; hard: boolean; misses: number }
interface Waiter { pool: Pool; go: () => void }
interface Claim { pool: Pool; n: number; at: number; open: boolean }

const LOW = 0.94;
const EVERY = 1, REST = 4;
export const PATIENCE = 1500;

const zero = (): Bytes => ({ cpu: 0, gpu: 0 });
const POOLS: readonly Pool[] = ['cpu', 'gpu'];
const lane = (hold: number): Lane => ({ now: 0, asked: 0, made: 0, raw: 0, smooth: -1, credit: [], on: false, calmFor: 0, hold, leftAt: -1e9, overFor: 0, next: 0, hardNext: 0, pressure: 0, hard: false, misses: 0 });
const serves = (e: Entry, t: Tier) => !e.h.tiers || e.h.tiers.includes(t);
const clean = (n: number | undefined) => (n !== undefined && Number.isFinite(n) && n > 0 ? n : 0);

export class Budget {
  limits: Limits;
  level: Level = 'calm';
  readonly used: Bytes = zero();
  readonly peak: Bytes = zero();
  readonly reserved: Bytes = zero();
  readonly counts = { passes: 0, freed: 0, refused: 0, waited: 0, overruns: 0, overSeconds: 0, expired: 0, ms: 0, worstMs: 0 };
  pressure = 0;
  phase: Phase = 'play';
  private graceUntil = 0;
  worst: Level = 'calm';
  private holders = new Map<string, Entry>();
  private gauge: Gauge | null = null;
  private clock = 0;
  private since = EVERY;
  private waiters: (() => void)[] = [];
  private policy: Policy | null = null;
  private lanes: Record<Pool, Lane> = { cpu: lane(0), gpu: lane(0) };
  private sum: Lane = lane(0);
  private list: Entry[] = [];
  private scan = -1;
  private scanned = -1e9;
  private book: Bytes = zero();
  private job: Job | null = null;
  private queue: Waiter[] = [];
  private claims = new Set<Claim>();
  private busy = false;
  private pending = false;

  constructor(limits: Limits, policy?: Policy) { this.limits = limits; if (policy) this.adopt(policy); }

  private adopt(p: Policy) { this.policy = p; this.lanes = { cpu: lane(p.hold), gpu: lane(p.hold) }; this.sum = lane(p.hold); }

  attach(gauge: Gauge, limits?: Limits, policy?: Policy) { this.gauge = gauge; if (limits) this.limits = limits; if (policy) this.adopt(policy); }
  get active() { return this.gauge !== null; }

  ready() {
    if (this.phase !== 'boot') return;
    this.phase = 'play';
    if (!this.policy) return;
    this.graceUntil = this.clock + this.policy.grace;
    for (const l of [this.lanes.cpu, this.lanes.gpu, this.sum]) { l.smooth = -1; l.overFor = 0; l.pressure = 0; l.on = false; l.hard = false; }
    this.peak.cpu = this.peak.gpu = 0;
  }

  pressureOf(pool: Pool): number {
    if (!this.gauge) return 0;
    if (this.policy) return this.phase === 'boot' ? 0 : Math.max(this.lanes[pool].pressure, this.sum.pressure);
    return pressureAt(this.used[pool], this.limits[pool].soft, this.limits[pool].hard, 0.85);
  }

  hold(h: Holder): () => void {
    const e: Entry = { h, freed: 0, calls: 0, errors: 0, rest: { spare: 0, idle: 0, far: 0 }, has: zero(), ms: 0, dry: 0 };
    this.holders.set(h.name, e); this.list = [...this.holders.values()];
    return () => { if (this.holders.get(h.name) === e) { this.holders.delete(h.name); this.list = [...this.holders.values()]; } };
  }

  private heldBy(e: Entry): Bytes {
    try { const b = e.h.held(); return { cpu: clean(b.cpu), gpu: clean(b.gpu) }; } catch { e.errors++; return zero(); }
  }

  ledger(): Bytes {
    const s = zero();
    for (const e of this.holders.values()) { const b = this.heldBy(e); s.cpu += b.cpu; s.gpu += b.gpu; }
    return s;
  }

  measure(): Bytes {
    if (this.policy && this.gauge) { this.sample(0); return this.used; }
    const g = this.gauge?.read() ?? zero(), l = this.ledger();
    for (const p of ['cpu', 'gpu'] as const) {
      this.used[p] = Math.max(clean(g[p]), l[p]) + this.reserved[p];
      if (this.used[p] > this.peak[p]) this.peak[p] = this.used[p];
    }
    return this.used;
  }

  fill(): number {
    const { cpu, gpu, total } = this.limits;
    return Math.max(this.used.cpu / cpu.hard, this.used.gpu / gpu.hard, (this.used.cpu + this.used.gpu) / total);
  }

  tight(pool?: Pool): boolean {
    if (!this.gauge) return false;
    if (this.policy) {
      if (this.phase === 'boot') return false;
      const on = (p: Pool) => this.lanes[p].on || this.used[p] > this.limits[p].soft;
      return (pool ? on(pool) : on('cpu') || on('gpu')) || this.sum.on;
    }
    const over = (p: Pool) => this.used[p] > this.limits[p].soft;
    return (pool ? over(pool) : over('cpu') || over('gpu')) || this.used.cpu + this.used.gpu > this.limits.total * 0.92;
  }

  tick(dt: number) {
    if (!this.gauge) return;
    this.clock += dt; this.since += dt;
    if (this.policy) { this.live(this.policy); return; }
    if (this.since < EVERY) return;
    const passed = this.since; this.since = 0;
    this.enforce();
    if (this.level === 'hard') this.counts.overSeconds += Math.min(passed, 5);
  }

  enforce() {
    if (!this.gauge) return;
    if (this.policy) { this.look(this.policy, 0, true); return; }
    this.measure();
    let level: Level = 'calm';
    for (const p of ['cpu', 'gpu'] as const) {
      const { soft, hard } = this.limits[p];
      if (this.used[p] <= soft) continue;
      const atHard = this.used[p] >= hard;
      if (atHard) level = 'hard'; else if (level === 'calm') level = 'trim';
      this.shed(p, this.used[p] - soft * LOW, atHard);
    }
    const sum = this.used.cpu + this.used.gpu, cap = this.limits.total;
    if (sum > cap * 0.92) {
      const atHard = sum >= cap;
      level = atHard || level === 'hard' ? 'hard' : 'trim';
      let want = sum - cap * 0.92 * LOW;
      want -= this.shed('cpu', want, false);
      if (want > 0) want -= this.shed('gpu', want, false);
      if (want > 0 && atHard) { want -= this.shed('cpu', want, true); if (want > 0) this.shed('gpu', want, true); }
    }
    this.level = level;
    this.pressure = Math.max(this.pressureOf('cpu'), this.pressureOf('gpu'), pressureAt(sum, cap * 0.92, cap, 0.85));
    this.note();
    if (this.waiters.length) for (const w of this.waiters.splice(0)) w();
  }

  shed(pool: Pool, want: number, all: boolean): number {
    if (want <= 0) return 0;
    if (this.policy) return this.cut(this.policy, [pool], want, all ? [...TIERS] : ['spare', 'idle'], all);
    this.counts.passes++;
    let got = 0;
    const order = [...this.holders.values()].map((e) => ({ e, n: this.heldBy(e)[pool] })).filter((x) => x.n > 0).sort((a, b) => b.n - a.n);
    for (const tier of TIERS) {
      if (tier === 'far' && !all) break;
      for (const { e } of order) {
        if (got >= want) break;
        if (e.h.tiers && !e.h.tiers.includes(tier)) continue;
        if (!all && e.rest[tier] > this.clock) continue;
        let n = 0;
        try { n = clean(e.h.evict(tier, want - got, pool)); } catch { e.errors++; }
        e.calls++;
        if (n > 0) { e.freed += n; got += n; } else e.rest[tier] = this.clock + REST;
      }
      if (got >= want) break;
    }
    this.used[pool] = Math.max(0, this.used[pool] - got);
    this.counts.freed += got;
    return got;
  }

  private fits(pool: Pool, n: number) {
    return this.used[pool] + n <= this.limits[pool].hard && this.used.cpu + this.used.gpu + n <= this.limits.total;
  }

  private take(pool: Pool, n: number): Reservation {
    this.reserved[pool] += n; this.used[pool] += n;
    if (this.used[pool] > this.peak[pool]) this.peak[pool] = this.used[pool];
    let open = true;
    return { release: () => {
      if (!open) return;
      open = false;
      this.reserved[pool] = Math.max(0, this.reserved[pool] - n);
      if (this.waiters.length) for (const w of this.waiters.splice(0)) w();
    } };
  }

  private room(pool: Pool, n: number, all: boolean) {
    if (this.fits(pool, n)) return true;
    const over = Math.max(this.used[pool] + n - this.limits[pool].hard, this.used.cpu + this.used.gpu + n - this.limits.total);
    this.shed(pool, over, all);
    return this.fits(pool, n);
  }

  tryReserve(pool: Pool, n: number): Reservation | null {
    n = clean(n);
    if (!this.gauge) return { release() {} };
    if (this.policy) return this.offer(this.policy, pool, n);
    if (this.room(pool, n, false)) return this.take(pool, n);
    this.counts.refused++;
    return null;
  }

  async reserve(pool: Pool, n: number, patience = PATIENCE): Promise<Reservation> {
    n = clean(n);
    if (!this.gauge) return { release() {} };
    if (this.policy) return this.demand(this.policy, pool, n, patience);
    if (this.room(pool, n, true)) return this.take(pool, n);
    if (this.reserved[pool] > 0 && patience > 0) {
      this.counts.waited++;
      const end = Date.now() + patience;
      while (Date.now() < end && this.reserved[pool] > 0) {
        await new Promise<void>((ok) => { const t = setTimeout(ok, Math.max(0, end - Date.now())); this.waiters.push(() => { clearTimeout(t); ok(); }); });
        this.measure();
        if (this.room(pool, n, true)) return this.take(pool, n);
      }
    }
    this.counts.overruns++;
    return this.take(pool, n);
  }

  private note() { if (this.level === 'hard' || (this.level === 'trim' && this.worst === 'calm')) this.worst = this.level; }


  private live(P: Policy) {
    if (this.scan >= 0) this.survey(P);
    if (this.job) this.work(P, this.phase === 'play' ? P.slice : P.coverSlice);
    if (this.since < (this.phase === 'play' ? P.every : P.every / 2)) return;
    const passed = Math.min(this.since, 5); this.since = 0;
    this.look(P, passed, false);
    if (this.level === 'hard') this.counts.overSeconds += passed;
  }

  private credited(l: Lane) { let n = 0; for (const c of l.credit) n += c.n; return n; }

  private sample(dt: number) {
    const P = this.policy!, g = this.gauge!.read();
    for (const p of POOLS) {
      const l = this.lanes[p], raw = clean(g[p]);
      if (l.credit.length) {
        let paid = Math.max(0, l.raw - raw);
        for (const c of l.credit) { const k = Math.min(paid, c.n); c.n -= k; paid -= k; }
        l.credit = l.credit.filter((c) => c.n > 0 && c.until > this.clock);
      }
      l.raw = raw;
      const m = Math.max(0, raw - this.credited(l));
      const v = this.gauge!.combine ? this.gauge!.combine(p, m, this.book[p]) : Math.max(m, this.book[p]);
      if (l.smooth < 0) l.smooth = v;
      else if (dt > 0) {
        const tau = (v > l.smooth ? P.rise[p] : P.fall[p]) * (this.phase === 'play' ? 1 : 0.5);
        l.smooth += (v - l.smooth) * (tau > 0 ? 1 - Math.exp(-dt / tau) : 1);
      }
      l.now = v;
      this.used[p] = l.smooth + this.reserved[p];
      if (this.used[p] > this.peak[p] && this.phase !== 'boot') this.peak[p] = this.used[p];
    }
  }

  private survey(P: Policy) {
    const t = P.now();
    do {
      const e = this.list[this.scan++];
      if (!e) { this.scan = -1; this.tally(); if (this.pending) { this.pending = false; this.look(P, 0, false); } return; }
      e.has = this.heldBy(e);
    } while (P.now() - t < 0.25);
  }
  private surveyNow() { for (const e of this.list) e.has = this.heldBy(e); this.scan = -1; this.tally(); }
  private tally() {
    this.scanned = this.clock;
    const b = zero();
    for (const e of this.list) { b.cpu += e.has.cpu; b.gpu += e.has.gpu; }
    this.book = b;
  }

  private judge(P: Policy, l: Lane, used: number, now: number, soft: number, hard: number, dt: number, confirm: number) {
    const target = pressureAt(used, soft, hard, P.onset);
    if (target >= l.pressure) l.pressure = target;
    else l.pressure = Math.max(target, l.pressure - P.ease * dt * (P.hold / Math.max(l.hold, 1e-9)));
    l.overFor = now >= hard ? l.overFor + Math.max(dt, 1e-3) : 0;
    l.hard = l.overFor > 0 && (l.overFor >= confirm || now >= hard * (1 + P.surge));
    if (used > soft || l.hard) {
      if (!l.on) { l.on = true; l.hold = this.clock - l.leftAt < 60 ? Math.min(P.holdMax, l.hold * 2) : P.hold; }
      l.calmFor = 0;
      return true;
    }
    if (l.on) {
      l.calmFor += dt;
      if (l.calmFor >= l.hold && used < soft * ((1 + P.low) / 2)) { l.on = false; l.leftAt = this.clock; l.calmFor = 0; }
    }
    return false;
  }

  private look(P: Policy, dt: number, forced: boolean) {
    for (const c of this.claims) if (this.clock - c.at > P.expire) { this.counts.expired++; this.drop(c); }
    this.sample(dt);
    const boot = this.phase === 'boot', early = this.clock < this.graceUntil;
    const most: Tier[] = early ? ['spare'] : [...TIERS], usual: Tier[] = early ? ['spare'] : ['spare', 'idle'];
    let level: Level = 'calm', want = false;
    for (const p of POOLS) {
      const l = this.lanes[p], { soft, hard } = this.limits[p];
      const over = this.judge(P, l, this.used[p], l.now + this.reserved[p], soft, hard, dt, forced ? 0 : P.confirm[p]);
      if (boot) {
        l.on = false;
        if (l.hard && this.clock >= l.hardNext) { l.hardNext = this.clock + P.hardGap * 2; this.cut(P, [p], l.now - hard, ['spare'], false); }
        continue;
      }
      if (l.hard) {
        level = 'hard';
        if (forced || this.clock >= l.hardNext) {
          this.job = null;
          const need = Math.max(l.now, l.smooth) + this.reserved[p] - soft;
          const got = this.cut(P, [p], need, most, !early);
          l.hardNext = this.clock + (got > 0 ? P.hardGap : P.hardGap * 4);
        }
      } else if (l.on) {
        if (level === 'calm') level = 'trim';
        if (over) { want = true; this.trim(P, l, [p], this.used[p] - soft * P.low, soft, forced, usual); }
      }
    }
    const cap = this.limits.total, soft = cap * 0.92, sum = this.used.cpu + this.used.gpu;
    const now = this.lanes.cpu.now + this.lanes.gpu.now + this.reserved.cpu + this.reserved.gpu;
    const over = this.judge(P, this.sum, sum, now, soft, cap, dt, forced ? 0 : Math.max(P.confirm.cpu, P.confirm.gpu));
    if (boot) this.sum.on = false;
    else if (this.sum.hard) {
      level = 'hard';
      if (forced || this.clock >= this.sum.hardNext) {
        this.job = null;
        const got = this.cut(P, ['cpu', 'gpu'], Math.max(now, sum) - soft, most, !early);
        this.sum.hardNext = this.clock + (got > 0 ? P.hardGap : P.hardGap * 4);
      }
    } else if (this.sum.on) {
      if (level === 'calm') level = 'trim';
      if (over) { want = true; this.trim(P, this.sum, ['cpu', 'gpu'], sum - soft * P.low, soft, forced, usual); }
    }
    const near = Math.max(this.lanes.cpu.pressure, this.lanes.gpu.pressure, this.sum.pressure);
    if (!want && near > 0.25 && this.list.length && this.scan < 0 && this.clock - this.scanned > 5) this.scan = 0;
    this.pressure = boot ? 0 : near;
    this.level = level; this.note();
    this.wake();
  }

  private trim(P: Policy, l: Lane, pools: Pool[], want: number, soft: number, forced: boolean, tiers: Tier[]) {
    if (!this.list.length) return;
    if (forced) { this.cut(P, pools, want, tiers, false); return; }
    if (this.job || this.clock < l.next) return;
    if (this.clock - this.scanned > P.gap) { if (this.scan < 0) this.scan = 0; this.pending = true; return; }
    l.next = this.clock + P.gap;
    const most = soft * P.rate * P.gap * (this.phase === 'play' ? 1 : 3);
    const j: Job = { steps: [], at: 0, left: Math.min(want, most), round: 0, tiers, pools, tier: 0, got: 0 };
    if (!this.plan(j, false)) return;
    this.counts.passes++;
    this.job = j;
  }

  private plan(j: Job, all: boolean): boolean {
    while (j.tier < j.tiers.length) {
      const tier = j.tiers[j.tier];
      if (j.round >= 2 || (j.round === 1 && j.steps.length < 2)) { j.tier++; j.round = 0; continue; }
      const cands: { e: Entry; pool: Pool; n: number }[] = [];
      let total = 0;
      for (const pool of j.pools) for (const e of this.list) {
        if (e.has[pool] <= 0 || !serves(e, tier)) continue;
        if (e.rest[tier] > this.clock && !(all && e.dry < 3)) continue;
        cands.push({ e, pool, n: e.has[pool] }); total += e.has[pool];
      }
      j.round++;
      if (!cands.length) { j.tier++; j.round = 0; continue; }
      cands.sort((a, b) => b.n - a.n);
      j.steps = cands.map(({ e, pool, n }) => ({ e, tier, pool, want: j.round === 1 ? (j.left * n) / total : j.left }));
      j.at = 0;
      return true;
    }
    return false;
  }

  private ask(P: Policy, s: Step, want: number, all: boolean) {
    const e = s.e, t = P.now();
    let n = 0;
    this.busy = true;
    try { n = clean(e.h.evict(s.tier, want, s.pool)); } catch { e.errors++; } finally { this.busy = false; }
    const ms = P.now() - t;
    e.calls++; e.ms += ms; this.counts.ms += ms;
    if (ms > this.counts.worstMs) this.counts.worstMs = ms;
    if (n > 0) {
      e.freed += n; e.dry = 0;
      e.has[s.pool] = Math.max(0, e.has[s.pool] - n);
      this.book[s.pool] = Math.max(0, this.book[s.pool] - n);
      this.gave(P, s.pool, n);
    } else {
      e.dry++;
      e.rest[s.tier] = this.clock + (all ? REST : Math.min(60, REST * 2 ** Math.min(4, e.dry - 1)));
    }
    return n;
  }

  private gave(P: Policy, p: Pool, n: number) {
    const l = this.lanes[p];
    this.counts.freed += n;
    const g = this.gauge;
    if (g) {
      const raw = clean(g.read()[p]), shown = Math.max(0, l.raw - raw);
      l.raw = raw;
      const rest = n - shown;
      if (rest > 0) {
        if (g.credit?.(p, rest)) l.raw = clean(g.read()[p]);
        else if (P.credit[p] > 0) l.credit.push({ n: rest, until: this.clock + P.credit[p] });
      }
    }
    l.now = Math.max(0, l.now - n); l.smooth = Math.max(0, l.smooth - n);
    this.used[p] = Math.max(0, this.used[p] - n);
  }

  private work(P: Policy, ms: number) {
    const j = this.job!, t = P.now();
    do {
      if (j.left <= 0) break;
      if (j.at >= j.steps.length) { if (!this.plan(j, false)) break; }
      const s = j.steps[j.at];
      const want = Math.min(s.want, j.left, this.limits[s.pool].soft * P.chunk);
      if (want <= 0 || this.holders.get(s.e.h.name) !== s.e || s.e.rest[s.tier] > this.clock) { j.at++; continue; }
      const n = this.ask(P, s, want, false);
      j.left -= n; j.got += n; s.want -= n;
      if (n <= 0 || s.want <= 0) j.at++;
    } while (P.now() - t < ms);
    if (j.left <= 0 || j.tier >= j.tiers.length) { this.job = null; this.wake(); }
  }

  private cut(P: Policy, pools: Pool[], want: number, tiers: Tier[], all: boolean): number {
    if (want <= 0 || this.busy || !this.list.length) return 0;
    if (this.clock - this.scanned > 0.5 || this.scanned < 0) this.surveyNow();
    const j: Job = { steps: [], at: 0, left: want, round: 0, tiers, pools, tier: 0, got: 0 };
    const t = P.now();
    let any = false;
    while (j.left > 0 && this.plan(j, all)) {
      if (!any) { any = true; this.counts.passes++; }
      for (const s of j.steps) {
        if (j.left <= 0) break;
        const n = this.ask(P, s, Math.min(s.want, j.left), all);
        j.left -= n; j.got += n;
        if (P.now() - t > P.hardSlice) return j.got;
      }
    }
    return j.got;
  }

  private bound(P: Policy, p: Pool) { return this.limits[p].hard * P.inflight * (this.phase === 'boot' ? 2 : 1); }
  private claim(p: Pool, n: number): Reservation {
    const c: Claim = { pool: p, n, at: this.clock, open: true };
    this.claims.add(c);
    this.reserved[p] += n; this.used[p] += n;
    if (this.used[p] > this.peak[p] && this.phase !== 'boot') this.peak[p] = this.used[p];
    return { release: () => { if (c.open) { this.drop(c); this.wake(); } } };
  }
  private drop(c: Claim) {
    c.open = false; this.claims.delete(c);
    this.reserved[c.pool] = Math.max(0, this.reserved[c.pool] - c.n);
    this.used[c.pool] = Math.max(0, this.used[c.pool] - c.n);
  }
  private wake() { if (this.queue.length) for (const w of [...this.queue]) w.go(); }

  private excess(p: Pool, n: number) {
    const u = (q: Pool) => Math.max(this.used[q], this.lanes[q].now + this.reserved[q]);
    return Math.max(u(p) + n - this.limits[p].hard, u('cpu') + u('gpu') + n - this.limits.total);
  }

  private offer(P: Policy, p: Pool, n: number): Reservation | null {
    if (this.phase === 'boot') return this.claim(p, n);
    const l = this.lanes[p];
    const ok = this.reserved[p] + n <= this.bound(P, p) / 2 || this.reserved[p] === 0;
    if (ok && !l.hard && !this.sum.hard && !this.queue.length) {
      let over = this.excess(p, n);
      if (over > 0 && over <= n && this.clock >= l.asked) { l.asked = this.clock + P.gap; this.cut(P, [p], over, this.clock < this.graceUntil ? ['spare'] : ['spare', 'idle'], false); over = this.excess(p, n); }
      if (over <= 0) return this.claim(p, n);
    }
    this.counts.refused++;
    return null;
  }

  private make(P: Policy, p: Pool, n: number) {
    const over = this.excess(p, n);
    if (over <= 0) return true;
    const l = this.lanes[p];
    if (this.clock >= l.made) {
      l.made = this.clock + 0.5;
      const gentle = this.phase === 'boot' || this.clock < this.graceUntil, all = !gentle && (l.hard || this.sum.hard);
      this.cut(P, [p], over, gentle ? ['spare'] : all ? [...TIERS] : ['spare', 'idle'], all);
    }
    return this.excess(p, n) <= 0;
  }

  private admits(P: Policy, p: Pool, n: number) {
    const fits = this.make(P, p, n);
    if (this.reserved[p] <= 0) return true;
    if (this.reserved[p] + n > this.bound(P, p)) return false;
    return fits || this.phase === 'boot';
  }

  private async demand(P: Policy, p: Pool, n: number, patience: number): Promise<Reservation> {
    const l = this.lanes[p];
    const queued = this.queue.some((w) => w.pool === p);
    if ((!queued || this.reserved[p] <= 0) && this.admits(P, p, n)) {
      if (this.excess(p, n) > 0) this.counts.overruns++; else l.misses = 0;
      return this.claim(p, n);
    }
    const wait = Math.min(patience, PATIENCE * 4) / 2 ** Math.min(3, l.misses);
    if (wait > 0) {
      this.counts.waited++;
      const got = await new Promise<Reservation | null>((done) => {
        const end = (r: Reservation | null) => { clearTimeout(timer); const i = this.queue.indexOf(w); if (i >= 0) this.queue.splice(i, 1); done(r); };
        const w: Waiter = { pool: p, go: () => {
          if (this.queue.find((x) => x.pool === p) !== w) return;
          if (this.admits(P, p, n)) end(this.claim(p, n));
        } };
        const timer = setTimeout(() => { end(null); this.wake(); }, wait);
        this.queue.push(w);
      });
      if (got) { l.misses = 0; return got; }
      l.misses++;
    }
    this.counts.overruns++;
    return this.claim(p, n);
  }

  stats() {
    const mb = (b: Bytes) => ({ cpu: Math.round(b.cpu / MiB), gpu: Math.round(b.gpu / MiB) });
    return {
      active: this.active, level: this.level, fill: +this.fill().toFixed(3),
      usedMB: mb(this.used), peakMB: mb(this.peak), reservedMB: mb(this.reserved), ledgerMB: mb(this.ledger()),
      limitsMB: { cpu: [this.limits.cpu.soft / MiB, this.limits.cpu.hard / MiB], gpu: [this.limits.gpu.soft / MiB, this.limits.gpu.hard / MiB], total: this.limits.total / MiB },
      ...this.counts, freedMB: Math.round(this.counts.freed / MiB),
      pressure: +this.pressure.toFixed(3), phase: this.phase, worst: this.worst,
      ...(this.policy && { rawMB: { cpu: Math.round(this.lanes.cpu.raw / MiB), gpu: Math.round(this.lanes.gpu.raw / MiB) }, waiting: this.queue.length, holdS: { cpu: this.lanes.cpu.hold, gpu: this.lanes.gpu.hold }, gauge: this.gauge?.detail?.() }),
      holders: Object.fromEntries([...this.holders].map(([k, e]) => [k, { ...mb(this.heldBy(e)), freedMB: Math.round(e.freed / MiB), calls: e.calls, errors: e.errors, ms: +e.ms.toFixed(1) }])),
    };
  }
}
