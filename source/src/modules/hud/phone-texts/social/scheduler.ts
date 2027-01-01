import { calmExchanges, eventAllowed } from '../../peaceful-texts/social.ts';
import { calmPlay } from '../../peaceful-texts/judge.ts';
import type { Exchange, Trigger, Who } from './script.ts';

export const PACE = {
  welcome: 150,
  catchup: 75,
  gap: [480, 600] as const,
  hush: 120,
  afterChat: 180,
  settle: 10,
  keep: 300,
  lull: [390, 480] as const,
  ignored: 240,
  keepLong: 1500,
};

interface Rule {
  first: number;
  again: number;
  rank: number;
  sticky?: boolean;
}

export const RULES: Partial<Record<Trigger, Rule>> = {
  level: { first: 1, again: 0.75, rank: 8, sticky: true },
  photo: { first: 1, again: 1, rank: 7, sticky: true },
  busted: { first: 0.9, again: 0.4, rank: 7 },
  bought: { first: 0.9, again: 0.5, rank: 6, sticky: true },
  found: { first: 0.9, again: 0.6, rank: 5, sticky: true },
  escaped: { first: 0.7, again: 0.3, rank: 5 },
  gold: { first: 0.7, again: 0.25, rank: 4 },
  storm: { first: 0.7, again: 0.35, rank: 4 },
  night: { first: 0.6, again: 0.3, rank: 3 },
  keepsake: { first: 0.6, again: 0.4, rank: 3 },
  wiped: { first: 0.5, again: 0.2, rank: 3 },
  lost: { first: 0.35, again: 0.15, rank: 2 },
  skate: { first: 0.4, again: 0.15, rank: 2 },
  squirrel: { first: 0.35, again: 0.1, rank: 1 },
};

export type Vars = Record<string, string>;

export interface Happening {
  on: Trigger;
  n?: number;
  tag?: string;
  vars?: Vars;
  still?(): boolean;
}

export interface Saved {
  s?: string;
  t?: number;
  w?: number;
  p?: [string, string, Vars?];
  q?: [string, string, Vars?];
}

export interface Host {
  now(): number;
  free(): boolean;
  intro(): boolean;
  open(who: Who, idle?: boolean): boolean;
  send(x: Exchange, vars: Vars): void;
  moods?(): readonly string[] | null;
  save(s: Saved): void;
  rand(): number;
}

export const veteran = (played: number, completed: number, level: number) => played > 1200 || completed >= 3 || level >= 3;

export function code(id: string): string {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619);
  return ((h >>> 0) % 46656).toString(36).padStart(3, '0');
}

export function readSaved(v: unknown): Saved | null {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return null;
  const o = v as Saved, s: Saved = {};
  if (typeof o.s === 'string') s.s = o.s;
  if (Number.isFinite(o.t)) s.t = o.t;
  if (o.w === 1 || o.w === 2) s.w = o.w;
  if (Array.isArray(o.p) && typeof o.p[0] === 'string' && typeof o.p[1] === 'string') s.p = o.p;
  if (Array.isArray(o.q) && typeof o.q[0] === 'string' && typeof o.q[1] === 'string') s.q = o.q;
  return s;
}

interface Waiting { e: Happening; x: Exchange; rank: number; until: number }

export const fits = (x: Exchange, e: { n?: number; tag?: string }) =>
  (x.min === undefined || (e.n ?? 0) >= x.min) && (x.max === undefined || (e.n ?? 0) <= x.max) && (!x.tag || x.tag === e.tag);

export class Scheduler {
  private h: Host;
  private all: readonly Exchange[];
  private hidden?: Saved['p'];
  private seen = new Set<string>();
  private st: Saved;
  private waiting: Waiting[] = [];
  private calm = 0;
  private roamed = 0;
  private heard = -Infinity;
  private chatted = -Infinity;
  private last: Who | '' = '';
  private lull = 0;
  private lullFor = 0;
  private snubbed = 0;
  private smallTalk = false;

  constructor(h: Host, all: readonly Exchange[], saved: unknown, veteran: boolean) {
    this.h = h; this.all = calmExchanges(all);
    const s = readSaved(saved);
    this.st = s ?? { w: veteran ? 2 : 1 };
    if (this.st.q) { if (calmPlay()) this.hidden = this.st.q; else this.st.p = this.st.q; delete this.st.q; }
    if (calmPlay() && this.st.p && !this.find(this.st.p[0]) && all.some((x) => code(x.id) === this.st.p![0])) this.hide();
    for (let i = 0; i + 3 <= (this.st.s?.length ?? 0); i += 3) this.seen.add(this.st.s!.slice(i, i + 3));
    if ((this.st.t ?? 0) > h.now() + PACE.gap[1]) this.st.t = Math.round(h.now() + PACE.gap[0]);
    this.lullFor = this.between(PACE.lull);
    if (!s) this.store();
  }

  private between([a, b]: readonly [number, number]) { return a + (b - a) * this.h.rand(); }

  get greeted() { return !this.st.w; }
  had(x: Exchange) { return this.seen.has(code(x.id)); }
  mark(x: Exchange) { this.seen.add(code(x.id)); this.store(); }
  forget(list: readonly Exchange[]) { for (const x of list) this.seen.delete(code(x.id)); this.store(); }
  find(c: string) { return this.all.find((x) => code(x.id) === c); }

  hide() { if (this.st.p) { this.hidden = this.st.p; delete this.st.p; } }
  get prompt() { return this.st.p; }
  keep(p: Saved['p']) {
    if (!p && !this.st.p) return;
    if (p) this.st.p = p; else delete this.st.p;
    this.store();
  }

  other(at = this.h.now()) {
    const now = this.h.now();
    this.heard = Math.max(this.heard, Math.min(at, now));
    if (now - at < PACE.hush) this.lull = 0;
  }
  chat() { this.chatted = this.h.now(); this.lull = 0; this.snubbed = 0; this.smallTalk = false; }

  note(e: Happening): boolean {
    const r = RULES[e.on];
    if (!r || !eventAllowed(e.on, e.vars)) return false;
    const now = this.h.now(), due = this.st.t ?? 0;
    if (!r.sticky && (!this.greeted || now < due)) return false;
    const x = this.pick(e);
    if (!x) return false;
    const same = this.waiting.findIndex((w) => w.e.on === e.on);
    if (same < 0) {
      const before = this.all.some((q) => q.on === e.on && this.had(q));
      if (this.h.rand() >= (before ? r.again : r.first)) return false;
    } else this.waiting.splice(same, 1);
    this.waiting.push({ e, x, rank: r.rank, until: now + (r.sticky ? PACE.keepLong : PACE.keep) });
    this.waiting.sort((a, b) => b.rank - a.rank);
    return true;
  }

  pick(e: Happening): Exchange | undefined {
    let best: Exchange | undefined, top = -Infinity;
    for (const x of this.all) {
      if (x.on !== e.on || !fits(x, e) || this.had(x)) continue;
      if (Object.keys(needs(x)).some((k) => !e.vars?.[k])) continue;
      const score = (x.tag ? 1000 : 0) + (x.min !== undefined ? 100 + Math.log2(1 + x.min) * 20 : 0)
        - (x.who === this.last ? 4 : 0) + this.h.rand() * 3;
      if (score > top) { top = score; best = x; }
    }
    return best;
  }

  tick(dt: number) {
    if (this.h.intro()) { this.calm = 0; this.roamed = 0; return; }
    if (!this.h.free()) { this.calm = 0; return; }
    this.calm += dt; this.roamed += dt; this.lull += dt;
    if (this.calm < PACE.settle) return;
    const now = this.h.now();
    if (this.waiting.length) this.waiting = this.waiting.filter((w) => w.until > now && !this.had(w.x));
    if (now - this.heard < PACE.hush || now - this.chatted < PACE.afterChat) return;

    if (this.st.w) {
      const old = this.st.w === 2;
      if (this.roamed < (old ? PACE.catchup : PACE.welcome)) return;
      const x = this.all.find((q) => q.on === (old ? 'catchup' : 'welcome'));
      if (x && !this.h.open(x.who)) return;
      delete this.st.w;
      for (const w of this.waiting) w.until = Math.max(w.until, now + PACE.keepLong);
      if (x) this.fire(x, {}); else this.store();
      return;
    }
    if (now < (this.st.t ?? 0)) return;
    if (this.waiting.length) this.waiting = this.waiting.filter((w) => w.e.still?.() ?? true);
    const i = this.waiting.findIndex((w) => this.h.open(w.x.who));
    if (i < 0) { this.chatter(); return; }
    const [w] = this.waiting.splice(i, 1);
    this.waiting = this.waiting.filter((q) => RULES[q.e.on]?.sticky).slice(0, 1);
    this.fire(w.x, w.e.vars ?? {});
  }

  private chatter() {
    const snubs = this.snubbed + (this.smallTalk ? 1 : 0);
    if (this.lull < this.lullFor + snubs * PACE.ignored) return;
    this.lull = 0;
    const moods = this.h.moods ? this.h.moods() : [];
    if (!moods) return;
    let best: Exchange | undefined, top = -Infinity;
    for (const x of this.all) {
      if (x.on !== 'idle' || (x.tag && !moods.includes(x.tag)) || this.had(x) || !this.h.open(x.who, true)) continue;
      const score = (x.tag ? 3 : 0) - (x.who === this.last ? 4 : 0) + this.h.rand() * 4;
      if (score > top) { top = score; best = x; }
    }
    if (!best) return;
    this.snubbed = Math.min(3, snubs);
    this.fire(best, {});
    this.smallTalk = true;
  }

  private fire(x: Exchange, vars: Vars) {
    this.st.t = Math.round(this.h.now() + this.between(PACE.gap));
    this.lull = 0; this.lullFor = this.between(PACE.lull); this.smallTalk = false;
    this.last = x.who;
    this.seen.add(code(x.id));
    this.store();
    this.h.send(x, vars);
  }

  private store() {
    const s: Saved = { ...this.st };
    if (this.hidden) { if (s.p) s.q = this.hidden; else s.p = this.hidden; }
    if (this.seen.size) s.s = [...this.seen].join(''); else delete s.s;
    this.h.save(s);
  }
}

const cache = new WeakMap<Exchange, Record<string, true>>();
export function needs(x: Exchange): Record<string, true> {
  let n = cache.get(x);
  if (!n) {
    n = {};
    for (const m of JSON.stringify([x.say, x.open, x.turns]).matchAll(/\{(\w+)\}/g)) n[m[1]] = true;
    cache.set(x, n);
  }
  return n;
}
