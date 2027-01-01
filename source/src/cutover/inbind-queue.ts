import type { Any } from './api.ts';



export const ALWAYS = 0, NEXT = 1, USUAL = 2, LIKELY = 3, MAYBE = 4;
export const INNER = 2.5;

export const BUDGET = 3_200_000;
export const SECOND = 800_000;
export const BODY = 400_000;
export const HOMES = 700_000, NEARBY = 1_600_000;
export const AGAIN = 1_200_000;
export const UPTO = [1, 1, 0.95, 0.78, 0];
const upto = (order: number) => UPTO[Math.floor(order)] ?? 0;
const ELSEWHERE = 4, FADE: Record<string, number> = { authored: 1.5, generated: 0.75 };
const SHARED = 0.85;
const BATCH = 75_000;
export const EASE = { rest: [1.5, 60], door: [0.8, 40], walk: [3, 400], stroll: [12, 1500] } as const;
const BACKED = 60, LONGEST = 1500;
const CLEAR = 250;
const STRAY = 3, ODD = 500;
const CHEAP = 25;
const SMALL = 30_000;
export const WORTH = 3000;
const COVERED = 150_000, HOLD = 800, LAST = 600;
const LONGER = 1600, GUESS = 0.0015;
const HOMEWARD = 200_000;

export type Moment = keyof typeof EASE;

export interface Due { p: Any; chars: number; colors: (string | null)[]; depth?: string; samples: number; rank: number; kind?: string;
  ib?: number; base?: number; seq?: number; nth?: number;
  here?: boolean;
  of?: WeakRef<object>;
  home?: number }

export interface Peer {
  busy(): boolean;
  known(p: Any): boolean;
  spent(): number;
  rests(): number;
}

const unclaimed = (o: Due) => o.of?.deref() === undefined;

export const codeOf = (p: Any): string => `${p.vertexProgram?.id},${p.fragmentProgram?.id}`;

export const drivable = (b: Any) => !!b && !b.off && Array.isArray(b.owed) && b.seen instanceof Set && b.byCode instanceof Map && b.flight instanceof Set &&
  ['send', 'note', 'tick', 'clear', 'want', 'owes', 'drain'].every((k) => typeof b[k] === 'function');

export class Queue {
  readonly stats = { boundK: 0, spentK: 0, budgetK: BUDGET / 1000, otherK: 0, ms: 0, worst: 0, walkedK: 0, guessK: 0, drawnK: 0, doorK: 0, reused: 0, rate: 0, strays: 0, takenK: 0, homeK: 0 };
  kind: string | undefined;
  moment: Moment = 'rest';
  hold = false;
  waiting = false;
  peer: Peer | null = null;
  now: number | null = null;
  housed = () => false;
  covers = true;
  arrived: () => unknown = () => null;
  takes = true;
  readonly slow: number[][] = [];
  private born = performance.now();
  private visited = new Set<string>();
  private B: Any;
  private r: Any;
  private used = new Set<string>();
  private byKey = new Map<unknown, Any>();
  private seq = 0;
  private nth = new Map<string, number>();
  private spent = 0;
  private homed = 0;
  private forgiven = 0;
  private budget = BUDGET;
  widen(more = SECOND) { this.budget += more; this.stats.budgetK = this.budget / 1000; }
  private next = 0;
  private paidMs = 0;
  private paidK = 0;
  private idle = -1;
  private asked = -1;
  private stirred = -Infinity;
  private calm = 0;
  private length: (s: Any) => number;
  compiling = () => false;

  constructor(B: Any, r: Any, length: (s: Any) => number) {
    this.B = B; this.r = r; this.length = length;
    const self = this, note = B.note, want = B.want, owes = B.owes, drain = B.drain;
    for (const o of B.byCode.values()) this.adopt(o);
    B.note = function (ro: Any, job: Promise<unknown>) {
      const p = ro.pipeline;
      if (!p) return;
      const code = codeOf(p);
      if (self.used.has(code)) return;
      if (!B.seen.has(code)) {
        const chars = length(p.vertexProgram) + length(p.fragmentProgram);
        if (chars < 6000 && chars >= WORTH) self.enlist(ro, p, code, chars, job);
        else note.call(B, ro, job);
      }
      const o: Due | undefined = B.byCode.get(code);
      if (!o) return;
      if (o.ib === undefined) self.adopt(o); else if (self.now !== null) self.want(p, self.now);
      if (B.rank <= 1 && self.now === null) o.here = true;
    };
    B.want = function (p: Any, rank: number) {
      want.call(B, p, rank);
      if (!p) return;
      if (self.now !== null) self.want(p, self.now);
      else if (rank <= 1 && self.housed()) self.need(p);
    };
    B.owes = (rank: number) => (this.housed() ? !B.off && this.covers && (this.claim(), B.flight.size > 0 || this.due().length > 1) : owes.call(B, rank));
    B.drain = (rank: number, until?: number) => {
      if (!this.housed()) return drain.call(B, rank, until);
      this.claim();
      let chars = 0;
      for (const o of this.due()) chars += o.chars;
      const each = this.paidK > 200 ? this.paidMs / this.paidK / 1000 : GUESS;
      return this.drain(until ?? performance.now() + (this.takes ? Math.min(LONGER, Math.max(HOLD, chars * each * 1.5)) : HOLD));
    };
    B.tick = (resting: boolean) => this.tick(resting);
    B.clear = () => { this.sift(); for (const o of B.byCode.values() as Iterable<Due>) o.here = false; };
    const pipes = r._pipelines, update = pipes.updateForRender, be = r.backend, draw = be.draw;
    pipes.updateForRender = function (ro: Any) {
      update.call(this, ro);
      const p = ro.pipeline;
      if (p !== null && p !== undefined && p.inbindSeen !== true && be.get(p).pipeline) {
        if (be.draw !== draw && r._handleObjectFunction !== r._renderObjectDirect) return;
        self.drew(p);
      }
    };
  }

  settle() {
    for (const p of this.r._pipelines.caches?.values?.() ?? []) if (p?.vertexProgram && !this.B.byCode.has(codeOf(p))) { this.used.add(codeOf(p)); p.inbindSeen = true; }
  }

  private enlist(ro: Any, p: Any, code: string, chars: number, job: Promise<unknown>) {
    const B = this.B, U = this.r.backend.utils, rc = ro.context;
    B.seen.add(code);
    const o: Due = { p, chars, colors: Array.from(U.getCurrentColorFormats(rc)), depth: U.getCurrentDepthStencilFormat(rc) || undefined, samples: U.getSampleCountRenderContext(rc) || 1, rank: B.rank, kind: B.kind };
    B.byCode.set(code, o);
    const f: Promise<unknown> = Promise.resolve(job).then(() => { if (this.used.has(code)) return; B.owed.push(o); B.order?.(); B.stats.left = B.owed.length; }, () => {}).finally(() => B.flight.delete(f));
    B.flight.add(f);
  }

  take(ro: Any, job: Promise<unknown>, order: number) {
    const was = this.now, rank = this.B.rank, kind = this.B.kind;
    this.now = order; this.B.rank = 2; this.B.kind = undefined;
    try { this.B.note(ro, job); } finally { this.now = was; this.B.rank = rank; this.B.kind = kind; }
  }

  lend(ro: Any, job: Promise<unknown>, root: unknown) {
    const p = ro.pipeline, B = this.B;
    if (!this.takes || !p || B.off) return;
    const code = codeOf(p);
    if (this.used.has(code)) return;
    if (!B.seen.has(code)) {
      const chars = this.length(p.vertexProgram) + this.length(p.fragmentProgram);
      if (chars < WORTH) return;
      this.enlist(ro, p, code, chars, job);
      const o: Due = B.byCode.get(code);
      o.rank = 3; o.kind = undefined; o.seq = this.seq++; o.nth = 0; o.ib = o.base = MAYBE; o.of = new WeakRef(root as object);
    } else { const o: Due | undefined = B.byCode.get(code); if (o && unclaimed(o)) o.of = new WeakRef(root as object); }
  }

  forHome(ro: Any, job: Promise<unknown>, near = false) {
    const p = ro.pipeline, B = this.B;
    if (!p || B.off) return;
    const code = codeOf(p);
    if (this.used.has(code) || B.seen.has(code)) return;
    const chars = this.length(p.vertexProgram) + this.length(p.fragmentProgram);
    if (chars < WORTH) return;
    this.enlist(ro, p, code, chars, job);
    const o: Due = B.byCode.get(code);
    o.rank = 3; o.kind = undefined; o.seq = this.seq++; o.nth = 0; o.ib = o.base = MAYBE; o.home = near ? 2 : 1;
  }
  nearHome(p: Any) { const o = this.owed(p); if (o?.home) o.home = 2; }

  meant(p: Any, root: unknown) { const o: Due | undefined = this.takes && p ? this.B.byCode.get(codeOf(p)) : undefined; if (o && unclaimed(o)) o.of = new WeakRef(root as object); }

  private claim() {
    const root = this.takes ? this.arrived() : null;
    if (!root) return;
    for (const o of this.B.byCode.values() as Iterable<Due>) if (o.of?.deref() === root && !o.here && !this.peer?.known(o.p)) { o.here = true; this.stats.takenK += o.chars / 1000; }
  }

  private adopt(o: Due) {
    o.seq = this.seq++;
    const k = o.kind ?? '';
    o.nth = this.nth.get(k) ?? 0; this.nth.set(k, o.nth + 1);
    o.ib = o.base = this.now ?? (o.rank <= 0 ? ALWAYS : o.rank === 1 ? NEXT : o.rank === 2 ? LIKELY : MAYBE);
    if (o.ib === NEXT) o.base = o.kind ? LIKELY : MAYBE;
  }

  private drew(p: Any) {
    p.inbindSeen = true;
    const code = codeOf(p);
    if (this.used.has(code)) return;
    this.used.add(code);
    if (!this.housed() && this.length(p.vertexProgram) + this.length(p.fragmentProgram) > SMALL) this.stirred = performance.now();
    const o: Due | undefined = this.B.byCode.get(code);
    if (!o) return;
    this.B.byCode.delete(code);
    const i = this.B.owed.indexOf(o);
    if (i >= 0) { this.B.owed.splice(i, 1); this.B.stats.left = this.B.owed.length; this.stats.drawnK += o.chars / 1000; }
  }

  learn(key: unknown, p: Any) { if (p && key !== undefined && !this.byKey.has(key)) this.byKey.set(key, p); }
  owedFor(key: unknown): Due | undefined { const p = this.byKey.get(key); return p && this.owed(p); }
  pending(order: number): Due[] { return (this.B.owed as Due[]).filter((o) => (o.ib ?? MAYBE) <= order && !this.peer?.known(o.p)).sort((a, b) => a.ib! - b.ib! || a.seq! - b.seq!); }
  owedBy(gpu: Any): Due | undefined { const be = this.r.backend; for (const o of this.B.byCode.values() as Iterable<Due>) if (be.has(o.p) && be.get(o.p).pipeline === gpu) return this.owed(o.p); return undefined; }
  owed(p: Any): Due | undefined {
    const o: Due | undefined = p && p.inbindSeen !== true ? this.B.byCode.get(codeOf(p)) : undefined;
    return o && !this.peer?.known(p) ? o : undefined;
  }

  want(p: Any, order: number) {
    const o: Due | undefined = p && this.B.byCode.get(codeOf(p));
    if (!o) return;
    if (o.ib === undefined) this.adopt(o);
    if (order !== NEXT && order < o.base!) o.base = order;
    if (order < o.ib!) { o.ib = order; if (order <= NEXT) this.next = Math.min(this.next, performance.now() + 100); }
  }

  need(p: Any) {
    const o = this.owed(p);
    if (!o || o.here) return;
    o.here = true;
    if (o.rank > 1) this.stats.reused++;
  }

  private due(): Due[] { return (this.B.owed as Due[]).filter((o) => o.here || o.ib === ALWAYS); }

   
  homeward(until: number, more: () => boolean) { return this.drain(until, more); }
  onward(until: number, more: () => boolean) { return this.drain(until, more, true); }
  owes() { return !this.B.off && this.covers && this.due().length > 0; }

  private async drain(until: number, more?: () => boolean, own = false) {
    const B = this.B, q = this.r.backend.device.queue, most = more ? HOMEWARD : COVERED;
    const wait = (p: Promise<unknown>, ms: number) => { let t: ReturnType<typeof setTimeout> | undefined; return Promise.race([p.catch(() => {}), new Promise((ok) => { t = setTimeout(ok, Math.max(0, ms)); })]).finally(() => clearTimeout(t)); };
    while (!B.off && this.covers && performance.now() < until) {
      if (B.busy) { await wait(q.onSubmittedWorkDone(), this.takes ? Math.max(LAST, until - performance.now()) : LAST); await null; if (B.busy) { if (this.takes) continue; return; } continue; }
      const due = this.due();
      if (!due.length) {
        if (more?.()) { await new Promise((ok) => { setTimeout(ok, 20); }); continue; }
        if (own || !B.flight.size) return;
        await wait(Promise.race(B.flight), 100);
        continue;
      }
      const batch: Due[] = [];
      let chars = 0;
      for (const o of due) if (!batch.length || chars + o.chars <= most) { batch.push(o); chars += o.chars; }
      if (batch.length === due.length && !B.flight.size && !more) return;
      for (const o of batch) this.paid(o);
      B.paid = (B.paid ?? 0) + chars; B.stats.coveredK = (B.stats.coveredK ?? 0) + chars / 1000; this.stats.doorK += chars / 1000;
      const t0 = performance.now();
      if (!B.send(batch)) return;
      B.busy = true;
      await wait(q.onSubmittedWorkDone(), Math.max(LAST, until - t0));
      B.busy = false;
      const took = performance.now() - t0;
      B.stats.ms += took; B.stats.worst = Math.max(B.stats.worst, took);
    }
  }

  private paid(o: Due) {
    const B = this.B, code = codeOf(o.p);
    B.owed.splice(B.owed.indexOf(o), 1);
    B.byCode.delete(code); this.used.add(code); o.p.inbindSeen = true;
  }

  forget() { for (const o of this.B.byCode.values() as Iterable<Due>) if (o.ib === NEXT) o.ib = o.base ?? MAYBE; }
  visit(kind: string | undefined) { if (kind) this.visited.add(kind); this.forgiven = Math.max(this.forgiven, this.total - (this.budget - AGAIN)); }

  private sift() {
    const B = this.B, be = this.r.backend;
    B.owed = B.owed.filter((o: Due) => {
      const code = codeOf(o.p), d = be.has(o.p) ? be.get(o.p) : null;
      if (!this.used.has(code) && d?.pipeline && !d.error && !this.peer?.known(o.p)) return true;
      B.byCode.delete(code); return false;
    });
    B.stats.left = B.owed.length;
  }

  get cheap() { return this.paidK > 300 && (this.paidMs / this.paidK) * 100 < CHEAP; }

  get total() { return this.spent + (this.peer?.spent() ?? 0); }
  get spare() { return Math.max(0, this.budget - (this.total - this.forgiven)); }
  affords(order: number, chars: number, more = 0) { return this.total - (order <= NEXT ? this.forgiven : 0) + more + chars <= this.budget * (order === LIKELY && this.peer ? SHARED : upto(order)); }

  private may(o: Due, m: Moment, more = 0) {
    const at = o.ib ?? MAYBE;
    if (o.home && at >= MAYBE) return (m === 'rest' || m === 'door' || this.cheap || (o.home === 2 && o.chars <= SMALL)) && this.homed + more + o.chars <= (o.home === 2 ? NEARBY : HOMES) && !this.peer?.known(o.p);
    if (at >= MAYBE || !this.affords(at, o.chars, more)) return false;
    if (at === LIKELY) {
      const k = o.kind ?? '';
      if (m === 'walk' || m === 'stroll' || this.visited.has(k) || this.waiting || (this.peer && k === 'authored')) return false;
      if (this.hold && k === this.kind) return false;
    }
    if (m === 'stroll') return this.cheap || o.chars <= SMALL;
    return !this.peer?.known(o.p);
  }

  private place(o: Due) {
    if (o.ib !== LIKELY) return o.seq!;
    const k = o.kind ?? '';
    return o.nth! * (FADE[k] ?? 1) + (k && this.kind && k !== this.kind ? ELSEWHERE : 0);
  }
  private before(a: Due, b: Due) { return a.ib! < b.ib! || (a.ib === b.ib && ((a.home ?? 0) > (b.home ?? 0) || ((a.home ?? 0) === (b.home ?? 0) && this.place(a) < this.place(b)))); }

  pick(m: Moment): Due[] {
    const owed: Due[] = this.B.owed;
    let best: Due | null = null;
    for (const o of owed) {
      if (o.ib === undefined) this.adopt(o);
      if ((!best || this.before(o, best)) && this.may(o, m)) best = o;
    }
    if (!best) return [];
    const batch = [best], most = m === 'stroll' && !this.cheap ? SMALL : BATCH;
    let chars = best.chars;
    for (const o of owed) if (o !== best && chars + o.chars <= most && o.ib === best.ib && this.may(o, m, chars)) { batch.push(o); chars += o.chars; }
    return batch;
  }

  private backed(now: number) {
    if (this.asked >= 0) return now - this.asked > BACKED;
    const t = (this.asked = now), end = () => {
      const w = performance.now() - t; this.asked = -1;
      if (w <= BACKED) this.idle = this.idle < 0 ? w : Math.min(w, this.idle * 0.95 + w * 0.05);
    };
    this.r.backend.device.queue.onSubmittedWorkDone().then(end, end);
    return false;
  }

  tick(resting: boolean) {
    const B = this.B, now = performance.now();
    if (B.off || B.busy || !B.owed.length || this.peer?.busy()) return;
    const backed = this.backed(now);
    if (now < this.next || (this.peer && now < this.peer.rests())) return;
    if (backed && now - this.asked < LONGEST) return;
    if (now - this.stirred < CLEAR || this.compiling()) {
      this.calm ||= now;
      if (now - this.calm < LONGEST) return;
    }
    this.calm = 0;
    const m: Moment = resting ? (this.moment === 'door' || this.moment === 'walk' ? 'door' : 'rest') : this.moment === 'door' || this.moment === 'walk' ? 'walk' : 'stroll';
    const batch = this.pick(m);
    if (!batch.length) { this.next = now + 400; return; }
    let chars = 0;
    const urgent = batch[0].ib! <= NEXT;
    for (const o of batch) {
      this.paid(o); o.p.inbindAhead = o.chars;
      chars += o.chars;
      if (o.ib === LIKELY) this.stats.guessK += o.chars / 1000;
      if (o.home && o.ib === MAYBE) { this.homed += o.chars; this.stats.homeK += o.chars / 1000; } else this.spent += o.chars;
    }
    if (m === 'walk') this.stats.walkedK += chars / 1000;
    if (m === 'walk' || m === 'stroll') B.moved = (B.moved ?? 0) + chars;
    if (!B.send(batch)) return;
    const q = this.r.backend.device.queue, S = this.stats;
    B.busy = true;
    const done = () => {
      const took = performance.now() - now;
      B.busy = false; B.stats.ms += took; B.stats.worst = Math.max(B.stats.worst, took);
      S.boundK += chars / 1000; S.ms += took; S.worst = Math.max(S.worst, took);
      const own = Math.max(0, took - Math.max(0, this.idle)), k = chars / 1000;
      const stray = took > ODD && own > STRAY * k * (this.paidK > 200 ? this.paidMs / this.paidK : 2);
      if (stray) S.strays++;
      if (took > 300) { this.slow.push([Math.round(took), Math.round(k), Math.round((now - this.born) / 1000)]); this.slow.sort((a, b) => b[0] - a[0]); this.slow.length = Math.min(this.slow.length, 5); }
      else { this.paidMs += own; this.paidK += k; S.rate = Math.round((this.paidMs / this.paidK) * 100); }
      const [ease, least] = m === 'walk' && urgent ? EASE.door : EASE[m];
      const rest = Math.max(least, stray ? Math.min(took, 1000) : Math.min(took, 500) * ease);
      this.next = performance.now() + (batch[0].home ? Math.max(rest, 300, Math.min(took, 500) * 3) : rest);
      if (!B.owed.length) { for (const t of B.textures?.splice(0) ?? []) t.destroy(); B.passes?.clear(); }
    };
    q.onSubmittedWorkDone().then(done, done);
  }

  count() { this.stats.otherK = (this.peer?.spent() ?? 0) / 1000; this.stats.spentK = this.total / 1000; }

  left(order = LIKELY) { let n = 0; for (const o of this.B.byCode.values() as Iterable<Due>) if ((o.ib ?? MAYBE) <= order) n += o.chars; return n; }
}
