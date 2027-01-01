import { castPlan, readCast, type KeptPerson } from '../missions/cast.ts';
import type { Plan } from '../plan.ts';
import { taxiAllowed } from '../peaceful-cabby/taxi.ts';
import { gigIdBlocked } from '../peaceful-gigs/index.ts';
import type { XZ } from '../../../core/data.ts';
import type { Ctx } from '../../../core/types.ts';
import type { OfferView } from '../missions/cards.ts';
import { idAllowed, settleUnfinished, shelve, shelveRefused } from '../peaceful-missions/saves.ts';
import { keepLater, later, putLater } from '../free-roam/kept.ts';
import type { Activity } from '../plan.ts';
import type { Shop } from '../sites.ts';

const KEY = 'activities.unfinished';

interface Try { a: Activity; from: XZ; yaw: number; n: number; seed: string; kitchen?: Shop; outdoors: boolean; claimed: Set<number>; retried: boolean; cast?: KeptPerson[] }
interface Lead { a: Activity; view: OfferView; travel: boolean; age: number; held: number; stays: boolean }
export interface Loop {
  d: { ctx: Ctx; sites: { shops: readonly Shop[] }; here(): XZ; indoors(): boolean; list(): readonly Activity[] };
  b: { run(): unknown; unlocked(a: Activity): boolean; free(): boolean };
  guided: boolean; going: boolean; gap: number; idle: number;
  attempt?: Try; lead?: Lead; failed?: { t: Try; why: string; age: number; wait: number };
  canReplay(r: never): boolean; retry(): boolean; title(a: Activity, p: never): string;
}
interface Kept { id: string; title: string; from: XZ; yaw: number; n: number; seed: string; kitchen?: string; outdoors: boolean; claimed: number[];   cast?: KeptPerson[] }

export function readKept(raw: unknown): Kept | null {
  if (typeof raw !== 'string') return null;
  try {
    const k = JSON.parse(raw) as Kept;
    const ok = typeof k?.id === 'string' && typeof k.seed === 'string' && Array.isArray(k.from) && [k.from[0], k.from[1], k.yaw, k.n].every(Number.isFinite) && Array.isArray(k.claimed);
    if (!ok) return null;
    const cast = readCast(k.cast);
    if (cast) k.cast = cast; else delete k.cast;
    return k;
  } catch { return null; }
}

const keepers = new WeakMap<object, Keeper>();
const keeper = (f: object) => { let k = keepers.get(f); if (!k) keepers.set(f, (k = new Keeper(f as Loop))); return k; };
export const watchUnfinished = (f: object, dt: number) => keeper(f).update(dt);
export const takeUnfinished = (f: object) => keeper(f).take();
export function holdUnfinished(f: object) {
  later.read = readKept;
  later.offered = (l) => keeper(l).held();
  const forget = keepLater(f);
  keeper(f).forget = forget;
}

class Keeper {
  private f: Loop;
  private waiting: Kept | null;
  private offer?: { lead: Lead; t: Try };
  private noted?: Try;
  private paid = 0;
  private calm = 0;
  private refusing = false;
  forget?: (id: string) => void;

  constructor(f: Loop) {
    this.f = f;
    const { ctx } = f.d;
    settleUnfinished(ctx.state);
    this.waiting = readKept(ctx.state.flags[KEY]);
    if (this.waiting?.cast) {
      const raw = JSON.stringify(this.waiting);
      if (raw !== ctx.state.flags[KEY]) { ctx.state.flags[KEY] = raw; ctx.state.save(); }
    }
    ctx.events.on('activity:end', (e) => {
      if (this.forget && this.noted) {
        if (e.cause === 'down' || e.cause === 'swapped' || e.cause === 'failed') putLater(this.f, readKept(ctx.state.flags[KEY]));
      }
      if (this.forget && !this.noted && (this.waiting || this.offer)) this.aside();
      this.drop();
    });
  }

  held() { return this.waiting ?? (this.offer && readKept(this.f.d.ctx.state.flags[KEY])) ?? null; }
  private aside() {
    const k = this.held(), now = this.f.attempt?.a.id;
    if (this.forget && k && k.id !== now) putLater(this.f, k);
    if (this.forget && k) { delete this.f.d.ctx.state.flags[KEY]; this.f.d.ctx.state.save(); }
    this.waiting = null; this.offer = undefined;
  }

  private drop() {
    this.noted = undefined;
    if (this.f.d.ctx.state.flags[KEY] === undefined) return;
    if (this.refusing && shelveRefused(this.f.d.ctx.state)) return;
    delete this.f.d.ctx.state.flags[KEY];
    this.f.d.ctx.state.save();
  }

  private note(t: Try, r: { plan: never }) {
    const k: Kept = { id: t.a.id, title: this.f.title(t.a, r.plan), from: [t.from[0], t.from[1]], yaw: t.yaw, n: t.n, seed: t.seed, outdoors: t.outdoors, claimed: [...t.claimed],
      ...(t.kitchen && { kitchen: t.kitchen.business.id }), cast: t.cast ?? castPlan(r.plan as Plan, undefined, this.f.d.ctx.services?.characters) };
    this.noted = t; this.paid = t.claimed.size;
    this.f.d.ctx.state.flags[KEY] = JSON.stringify(k);
    this.f.d.ctx.state.save();
  }

  update(dt: number) {
    const f = this.f, r = f.b.run() as { plan: never } | null;
    if (r) {
      if (this.forget && (this.waiting || this.offer)) this.aside();
      if (this.forget && f.attempt && f.attempt !== this.noted) this.forget(f.attempt.a.id);
      this.waiting = null; this.offer = undefined;
      const t = f.attempt;
      if (t && !idAllowed(t.a.id)) return;
      if (t && (t !== this.noted || t.claimed.size !== this.paid) && f.canReplay(r as never)) this.note(t, r);
      else if (this.noted && this.noted !== t) this.drop();
      return;
    }
    if (this.noted) this.drop();
    if (this.offer && f.lead !== this.offer.lead) { if (this.forget) this.aside(); this.offer = undefined; this.drop(); }
    if (this.offer && this.offer.lead.age > 1.5 && this.offer.lead.age < 16 && !f.d.indoors()) this.offer.lead.age = Math.max(1.5, this.offer.lead.age - dt / 2);
    if (!this.waiting) return;
    if (shelve(f.d.ctx.state, this.waiting.id)) { this.waiting = null; return; }
    if (!f.guided || f.going || f.failed || f.d.indoors() || !f.b.free() || f.d.ctx.input.blocked) return;
    if ((this.calm += dt) < 2) return;
    this.refusing = true;
    try { this.show(this.waiting); } finally { this.refusing = false; }
  }

  private show(k: Kept) {
    const f = this.f;
    this.waiting = null;
    if (gigIdBlocked(k.id, k.title)) return this.drop();
    const a = f.d.list().find((q) => q.id === k.id && !!q.plan);
    if (!a && !taxiAllowed({ id: k.id, kind: 'taxi', name: k.title ?? '' }) && /(^|[-_:])(taxi|cabby|cabs?)([-_:]|$)/i.test(k.id)) return;
    if (a && !taxiAllowed(a)) return;
    if (!a || !f.b.unlocked(a)) return this.drop();
    const kitchen = k.kitchen ? f.d.sites.shops.find((s) => s.business.id === k.kitchen) : undefined;
    const t: Try = { a, from: k.from, yaw: k.yaw, n: k.n, seed: k.seed, kitchen, outdoors: !!k.outdoors, claimed: new Set(k.claimed.filter(Number.isInteger)), retried: false, cast: k.cast };
    const p = f.d.here(), start = a.dynamic ? k.from : a.at, travel = Math.hypot(p[0] - start[0], p[1] - start[1]) > (a.dynamic ? 25 : 20);
    const resumed = f.d.ctx.state.flags[`activities.story.cp.${a.id}`] !== undefined;
    const lead: Lead = { a, travel, age: 0, held: 0, stays: false, view: {
      eyebrow: 'Left unfinished', title: typeof k.title === 'string' && k.title && a.kind !== 'taxi' ? k.title : a.name, text: 'You were in the middle of this when the game closed.',
      color: a.color ?? '#f7bb45', meta: [resumed ? 'Continues from your checkpoint' : 'Starts again from the beginning'], hints: [] } };
    this.offer = { lead, t };
    f.lead = lead; f.gap = 150;
  }

  take() {
    const f = this.f, o = this.offer;
    if (!o || f.lead !== o.lead) return false;
    this.offer = undefined;
    f.lead = undefined; f.idle = 0; f.gap = 20;
    f.failed = { t: o.t, why: '', age: 0, wait: 0 };
    const k = this.forget && readKept(f.d.ctx.state.flags[KEY]);
    if (k) putLater(f, k);
    const ok = f.retry();
    if (!ok) { f.failed = undefined; this.drop(); }
    return true;
  }
}
