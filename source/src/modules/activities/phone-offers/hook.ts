import type { XZ } from '../../../core/data.ts';
import { allows } from '../../../core/peaceful.ts';
import type { Ctx } from '../../../core/types.ts';
import type { ActivityInfo } from '../api.ts';
import type { OfferView } from '../missions/cards.ts';
import { calmDesk, offerAllowed } from '../../hud/peaceful-texts/desk.ts';
import { pitchFor, walkable, type Mood } from '../missions/recommend.ts';
import { missionOpen } from '../peaceful-missions/guard.ts';
import { quietHeld } from '../play-story/bridge.ts';
import { hostIn, worldPerson, type WorldPerson } from './people.ts';

export interface Job {
  key: string;
  a: ActivityInfo;
  aliases: readonly string[];
  pay: number;
  pitch: string;
  fresh?: { title: string; text: string };
  invited?: boolean;
  passing?: boolean;
  host?: WorldPerson;
}

export interface Desk {
  readonly guided: boolean;
  readonly wanted: boolean;
  readonly busy: boolean;
  readonly chased: boolean;
  readonly held: boolean;
  readonly tied?: boolean;
  blocked(): string;
  jobs(): Job[];
  known(): Job[];
  nearby?(): Job[];
  next(allow: (j: Job) => boolean, peek?: boolean): Job | null;
  find(j: Job): Job | null;
  start(j: Job): boolean;
  pass(j: Job): void;
  keyOf(a: ActivityInfo): string;
  chain?(): string;
  person?(id: string): WorldPerson | null;
}

export interface Listener {
  raised(j: Job, desk: Desk): void;
  hush?(secs: number): void;
}

interface Act extends ActivityInfo { dynamic: boolean; themed?: boolean; pack?: boolean; available?: unknown }
interface Lead { a: Act; view: OfferView; travel: boolean; age: number; held: number; stays: boolean }
export interface Loop {
  d: { ctx: Ctx; here(): XZ; indoors(): boolean; list(): readonly Act[] };
  b: { run(): unknown; slot(a: Act): string; offered(): Act[]; unlocked(a: Act): boolean; mayStart(): boolean; free(): boolean; scale(a: Act, v: number): number };
  guided: boolean; going: boolean; gap: number; idle: number; celebrating: boolean; resultLife: number; popLeft: number;
  lead?: Lead; failed?: { age: number }; calledAt?: XZ; endedAt?: XZ; passed?: Set<string>; declined?: Set<string>; unveiling?: string[];
  nudge?: { readonly on: boolean };
  reputation?: { payBonus: number };
  mood(): Mood; offerNext(): void; take(): void;
  menuItems?(): { label: string; detail?: string }[];
}

const RETRY_FOR = 20, HOLD = 30, HANDOFF = 60;
const OWN = /^(Up next|Just unlocked|Job chain|Challenge|Text from .*)$/;
const KEPT = 'Left unfinished';

const PASSING = /^(encounters|inside(gym|night|study|union))-/;
const passing = (a: Act) => !!a.available && PASSING.test(a.id);

const far = (a: XZ, b: XZ) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const listeners = new WeakMap<object, Listener>();
const desks = new WeakMap<object, FlowDesk>();
const loops = new WeakMap<object, Loop>();
const leads = new WeakMap<Job, Lead>();

export function listen(ctx: object, l: Listener) {
  listeners.set(ctx, l);
  return () => { if (listeners.get(ctx) === l) listeners.delete(ctx); };
}

export function deskOf(ctx: object): Desk | null {
  const f = loops.get(ctx) ?? ((ctx as Ctx).services?.activities as { flow?: Loop } | undefined)?.flow;
  return f && usable(f) ? calmDesk(deskFor(f), () => f.d.list()) : null;
}

const usable = (f: Loop) => typeof f.offerNext === 'function' && typeof f.take === 'function' && typeof f.b?.offered === 'function';
function deskFor(f: Loop) {
  let d = desks.get(f);
  if (!d) desks.set(f, (d = new FlowDesk(f)));
  return d;
}

export function routeOffers(f: object, handing = false) {
  const l = f as Loop, ctx = l.d?.ctx;
  if (!ctx) return;
  const who = listeners.get(ctx);
  if (!who || !ctx.services?.phone) { desks.get(l)?.release(); return; }
  if (!usable(l)) return;
  loops.set(ctx, l);
  if (!l.guided) return;
  const desk = deskFor(l);
  const lead = l.lead;
  if (lead) {
    if (!missionOpen(lead.a)) { desk.drop(lead); return; }
    if (lead.view?.eyebrow === KEPT) return;
    if (lead.view?.eyebrow === KEPT && offerAllowed(desk.job(lead.a, lead))) return;
    desk.drop(lead);
    if (desk.handing) who.hush?.(HANDOFF);
    else if (offerAllowed(desk.job(lead.a, lead))) try { who.raised(desk.job(lead.a, lead), calmDesk(desk, () => l.d.list())); } catch (e) { console.error('[phone] offers', e); }
  } else {
    const s = desk.asked();
    if (s) who.hush?.(s);
  }
  desk.handing = handing;
  if (!handing) desk.hold();
}

class FlowDesk implements Desk {
  private f: Loop;
  private holding = false;
  handing = false;
  private set = NaN;
  private kin?: Map<string, string[]>;
  private fleeting?: Act[];
  constructor(f: Loop) { this.f = f; }

  private get ctx() { return this.f.d.ctx; }
  private get A() { return (this.ctx.services.activities ?? {}) as { speech?: unknown[]; speechLeft?: number; enRoute?: boolean }; }

  get guided() { return !!this.f.guided; }
  get wanted() { return this.f.nudge?.on ?? true; }
  get busy() { return !!this.f.b.run() || !!this.f.going; }
  get chased() { return allows('police') && (this.ctx.services.police?.level ?? 0) > 0; }
  get tied() {
    const f = this.f;
    return f.resultLife > 0 || !!f.celebrating || !!f.lead || (!!f.failed && f.failed.age < RETRY_FOR) || quietHeld() || !f.b.free();
  }
  get held() {
    const v = this.A;
    return this.tied || this.f.popLeft > 0.01 || !!v.speech?.length || (v.speechLeft ?? 0) > 0;
  }

  blocked() {
    const f = this.f, S = this.ctx.services;
    if (f.b.run() && !this.A.enRoute) return 'Finish or abandon the current activity first';
    if (this.chased) return 'Lose the police first';
    if ((S.transit as { riding?: unknown } | undefined)?.riding) return 'Get off the bus first';
    if (f.going || S.player?.dead || S.player?.mode === 'locked') return 'Not available right now';
    return '';
  }

  hold() {
    const f = this.f;
    this.holding = true;
    if (f.gap - f.idle < HOLD / 2) f.gap = f.idle + HOLD;
    this.set = f.gap;
  }
  asked() {
    const f = this.f;
    if (!this.holding || f.gap === this.set) return 0;
    this.set = f.gap;
    return f.idle === 0 && f.gap > 20 && f.gap < 600 && !f.b.run() ? f.gap : 0;
  }
  release() {
    if (!this.holding) return;
    this.holding = false;
    this.f.gap = 20; this.f.idle = 0;
  }
  drop(lead: Lead) {
    const f = this.f;
    f.lead = undefined; f.idle = 0; f.endedAt = undefined; f.gap = HOLD;
    if (f.calledAt && far(lead.a.at, f.calledAt) < 4) f.calledAt = undefined;
  }

  keyOf(a: ActivityInfo) { return this.f.b.slot(a as Act); }
  person(id: string) { return worldPerson(id, this.ctx); }

  private aliases(a: Act, key: string) {
    if (!a.dynamic || a.themed) return [];
    if (!this.kin) {
      this.kin = new Map();
      for (const q of this.f.d.list()) if (q.dynamic && !q.themed && missionOpen(q)) { const k = this.keyOf(q); (this.kin.get(k) ?? this.kin.set(k, []).get(k)!).push(q.id); }
    }
    return this.kin.get(key) ?? [];
  }

  job(a: Act, lead?: Lead): Job {
    const f = this.f, key = this.keyOf(a), v = lead?.view;
    const pay = a.reward > 0 ? Math.round(f.b.scale(a, a.reward) * (1 + (f.reputation?.payBonus ?? 0))) : 0;
    const j: Job = { key, a, aliases: this.aliases(a, key), pay, pitch: v?.text || pitchFor(a.kind, a.description ?? '') };
    if (passing(a)) j.passing = true;
    const host = hostIn(this.ctx, a.id);
    if (host) j.host = host;
    if (lead && v) {
      leads.set(j, lead);
      if (v.eyebrow === 'Just unlocked') j.fresh = { title: v.title, text: v.text };
      else if (!OWN.test(v.eyebrow)) j.invited = true;
    }
    return j;
  }

  known() {
    const seen = new Set<string>();
    return this.f.d.list().filter((a) => { const k = this.keyOf(a); return missionOpen(a) && !seen.has(k) && !!seen.add(k); }).map((a) => this.job(a));
  }
  nearby() {
    if (this.f.b.run()) return [];
    this.fleeting ??= this.f.d.list().filter(passing);
    const out: Job[] = [];
    for (const a of this.fleeting) if (missionOpen(a) && this.f.b.unlocked(a)) out.push(this.job(a));
    return out;
  }
  jobs() { return this.f.b.run() ? [] : this.f.b.offered().filter(missionOpen).map((a) => this.job(a)); }

  next(allow: (j: Job) => boolean, peek = false) {
    const f = this.f, b = f.b;
    if (f.lead || this.busy) return null;
    const all = b.offered, list = all().filter((a) => allow(this.job(a)));
    if (!list.length) return null;
    const { calledAt, endedAt, unveiling } = f;
    b.offered = () => list;
    try { f.offerNext(); } finally { b.offered = all; if (peek && unveiling) f.unveiling = unveiling; }
    const lead = f.lead as Lead | undefined;
    f.lead = undefined; f.idle = 0; f.gap = this.set = HOLD;
    if (!lead || !missionOpen(lead.a)) return null;
    f.calledAt = calledAt && far(lead.a.at, calledAt) >= 4 ? calledAt : undefined;
    f.endedAt = endedAt;
    const j = this.job(lead.a, lead);
    return allow(j) ? j : null;
  }

  private live(j: Job): Act | undefined {
    const a = j.a as Act, all = this.f.d.list();
    if (!missionOpen(a)) return undefined;
    if (a.dynamic && !a.themed) {
      const p = this.f.d.here();
      let best: Act | undefined;
      for (const q of all) if (q.dynamic && this.keyOf(q) === j.key && (!best || far(q.at, p) < far(best.at, p))) best = q;
      return best;
    }
    return all.includes(a) ? a : all.find((q) => q.id === a.id);
  }

  find(j: Job) {
    const a = this.live(j);
    if (!a || !missionOpen(a) || !this.f.b.unlocked(a) || (a.done && a.kind === 'collectibles')) return null;
    if (a === j.a) return j;
    const now = { ...j, a }, lead = leads.get(j);
    if (lead) leads.set(now, lead);
    return now;
  }

  start(j: Job) {
    const f = this.f, now = this.find(j);
    if (!now || this.blocked() || !f.b.mayStart()) return false;
    const a = now.a as Act, was = leads.get(now);
    const travel = !a.dynamic && (f.d.indoors() || far(a.at, f.d.here()) > walkable(f.mood()));
    const lead: Lead = { view: was?.view ?? { eyebrow: 'Up next', title: a.name, text: j.pitch, color: a.color ?? '#fff', hints: [] }, a, travel, age: 0, held: 0, stays: false };
    const before = f.lead;
    f.lead = lead;
    try { f.take(); } finally { if (f.lead === lead) f.lead = before; this.set = f.gap; }
    return (f.b.run() as { a?: Act } | null)?.a === a;
  }

  chain() {
    const i = this.f.menuItems?.().find((q) => typeof q.detail === 'string' && q.detail.startsWith('Keep your chain going'));
    return (i && /\+\d+%/.exec(i.label)?.[0]) || '';
  }

  pass(j: Job) {
    const f = this.f;
    if (f.passed) { if (f.passed.size > 3) f.passed.clear(); f.passed.add(j.a.id); }
    if (f.declined) { if (f.declined.size > 5) f.declined.clear(); f.declined.add(j.a.kind); }
  }
}
