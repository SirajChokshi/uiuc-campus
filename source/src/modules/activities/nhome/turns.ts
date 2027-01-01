import type { XZ } from '../../../core/data.ts';
import type { Ctx } from '../../../core/types.ts';
import '../../audio/api.ts';
import type { OfferView } from '../missions/cards.ts';
import { routeOffers } from '../phone-offers/hook.ts';
import { RoamStart, storyOwed, tendRoam } from '../free-roam/waits/roam.ts';

export type Lesson = 'find' | 'skate' | 'crowd' | 'car';

export const LESSONS: Record<Lesson, { after: number; lasts: number }> = {
  find: { after: 50, lasts: 14 },
  skate: { after: 80, lasts: 8 },
  crowd: { after: 120, lasts: 8 },
  car: { after: 160, lasts: 7 },
};
export const BREATH = 5, SPACING = 30;
const SPAN = 600;
const HANDOFF = 1.5;
const OFFER_FOR = 16;

interface Lead { a: { id: string; at: XZ }; view: OfferView; age: number }
export interface Loop {
  d: { ctx: Ctx; here(): XZ; indoors(): boolean };
  b: { run(): unknown; free(): boolean };
  guided: boolean; going: boolean; gap: number; idle: number; celebrating: boolean;
  resultLife: number; popLeft: number;
  lead?: Lead; calledAt?: XZ; endedAt?: XZ; boundLabel: string;
  nudge: { readonly on: boolean };
}
interface Voice { speech?: unknown[]; speechLeft?: number; journal?: { hold(s: number): void } }

export interface Invite {
  id: string; at: XZ; who: string; text: string;
  mark(): void;
  tell(): void;
  lost?(id: string): void;
}

const queues = new WeakMap<object, Turns>();
const gapTo = (a: XZ, b: XZ) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const SHUT = /\(closed\)|: closed\b/i;

export function takeTurn(ctx: object, what: Lesson) { return queues.get(ctx)?.take(what) ?? true; }
export function waits(ctx: object, what: Lesson) { const q = queues.get(ctx); return !!q && !q.ready(what); }
export function claimTurn(ctx: object, what: Lesson) { queues.get(ctx)?.claim(what); }
export function handOff(ctx: object, i: Invite) { return owners.get(ctx)?.invite(i) ?? false; }

const loops = new WeakMap<object, Turns>(), owners = new WeakMap<object, Turns>();
export function paceTurns(f: object, dt: number) {
  let q = loops.get(f);
  if (!q) loops.set(f, (q = new Turns(f as Loop)));
  q.update(dt);
  tendRoam((f as Loop).d.ctx, dt);
  routeOffers(f, q.handing);
}
export function turnRank(f: object, usual: number) { return loops.get(f)?.rank(usual) ?? usual; }

export class Turns {
  private f: Loop;
  private ctx: Ctx;
  private on = false;
  private roamed = 0;
  private quiet = 0;
  private until = -1;
  private kept = -Infinity;
  private ended = -Infinity;
  private last = -Infinity;
  private handoff = false;
  private waited = 0;
  private call?: Invite;
  private given = new Set<Lesson>();
  private asked = new Map<Lesson, number>();
  private first?: Lead;
  private spot?: { lead: Lead; at: XZ; over: boolean };
  private roam: RoamStart;

  constructor(f: Loop) {
    this.f = f; this.ctx = f.d.ctx;
    const ev = this.ctx.events;
    this.roam = new RoamStart(this.ctx, (f.d as { eco?: { num(k: string): number; set(k: string, v: number): void } }).eco);
    owners.set(this.ctx, this);
    ev.on('activity:end', (e) => { if (e.activity?.kind === 'intro') this.opened(e.success); this.ended = this.roamed; });
    ev.on('activity:start', (e) => { this.drop(e?.activity?.id ?? ''); this.handoff = false; this.call = undefined; this.first = undefined; this.until = -1; this.kept = -Infinity; });
    ev.on('activity:discovered', () => { if (this.on) { const was = this.kept; this.claim('find'); if (this.roamed - this.ended < 30) this.kept = was; } });
  }

  private opened(won: boolean) {
    this.roam.opened();
    if (!this.roam.began) { this.begin(won); return; }
    if (won && !this.handoff && storyOwed(this.ctx)) this.passOn();
  }
  private passOn() { if (this.f.guided && this.on) { this.handoff = true; this.waited = 0; this.quiet = 0; } }
  private drop(id: string) { const c = this.call; this.call = undefined; c?.lost?.(id); }

  private begin(won: boolean) {
    if (!this.f.guided || this.on) return;
    this.on = true; this.roamed = 0; this.quiet = 0; this.until = -1; this.last = this.kept = -Infinity;
    this.handoff = won; this.waited = 0; this.given.clear(); this.asked.clear();
    queues.set(this.ctx, this);
  }
  private stop() { this.on = false; this.handoff = false; this.call = undefined; queues.delete(this.ctx); }

  ready(what: Lesson) {
    if (!this.on) return true;
    this.asked.set(what, this.roamed);
    if (this.handoff || this.call || this.roamed < LESSONS[what].after || this.roamed - this.last < SPACING || this.quiet < BREATH) return false;
    if (this.given.has(what) && this.roamed - this.last < SPACING + 15) for (const [k, t] of this.asked) if (!this.given.has(k) && this.roamed - t < 5 && this.roamed >= LESSONS[k].after) return false;
    return true;
  }
  take(what: Lesson) {
    if (!this.on) return true;
    if (!this.ready(what)) return false;
    this.claim(what);
    return true;
  }
  claim(what: Lesson) { if (this.on) { this.given.add(what); this.last = this.roamed; this.until = this.kept = this.roamed + LESSONS[what].lasts; this.quiet = 0; } }

  invite(i: Invite) {
    if (this.roam.began) { if (this.f.guided && !this.on) { this.on = true; this.roamed = Math.min(this.roamed, SPAN - 60); queues.set(this.ctx, this); } if (!this.handoff) this.passOn(); }
    else this.begin(true);
    if (!this.on || !this.handoff) return false;
    this.call = i;
    return true;
  }

  private get voice() { return (this.ctx.services.activities ?? {}) as Voice; }
  private shown(sel: string) { const e = this.ctx.ui?.querySelector?.<HTMLElement>(sel); return !!e && !e.hidden; }

  private busy() {
    const f = this.f, v = this.voice;
    return f.resultLife > 0 || f.celebrating || f.popLeft > 0.01 || !!v.speech?.length || (v.speechLeft ?? 0) > 0
      || (!!f.lead && f.lead.age < OFFER_FOR && !f.d.indoors()) || this.roamed < this.until || this.shown('.gc-find');
  }

  get handing() { return this.handoff; }

  update(dt: number) {
    if (this.f.guided && this.roam.due(dt, this.on || !!this.f.b.run())) this.begin(false);
    if (!this.on) return;
    const f = this.f;
    if (f.b.run()) { this.quiet = 0; return; }
    this.roamed += dt;
    this.quiet = this.busy() ? 0 : this.quiet + dt;
    if (this.roamed > SPAN && !this.handoff) { this.stop(); return; }
    if (!this.ready('find')) this.voice.journal?.hold(0.6);
    if (this.handoff) this.pass(dt);
    else if (!f.lead && this.roam.holds(this.roamed)) this.hold();
    else if (!f.lead && this.roamed < this.kept + 2) this.hold();
    if (this.first && f.lead !== this.first) this.first = undefined;
  }

  private hold() { const f = this.f; if (f.gap - f.idle < 0.5) f.idle = f.gap - 0.5; }

  private pass(dt: number) {
    const f = this.f, c = this.call;
    if (f.lead) {
      this.handoff = false;
      this.first = f.lead;
      if (c) {
        this.call = undefined;
        if (f.lead.a.id === c.id) {
          f.lead.view = { ...f.lead.view, eyebrow: `Text from ${c.who}`, text: `“${c.text}” ${f.lead.view.text}`.trim() };
          this.ctx.services.audio?.play('message', { volume: 0.8 });
          c.mark();
        } else c.tell();
      }
      return;
    }
    const open = f.b.free() && !f.going && !f.d.indoors() && !this.ctx.input.blocked;
    if (this.quiet < HANDOFF) { this.hold(); return; }
    if (this.ctx.input.blocked) return;
    this.waited += dt;
    if (!f.nudge.on || this.waited > (open ? 3 : 12)) {
      this.handoff = false; this.call = undefined;
      if (c) { c.tell(); this.until = this.roamed + 6; this.quiet = 0; }
      return;
    }
    if (!open) return;
    if (c) { f.calledAt = c.at; f.endedAt ??= f.d.here(); }
    if (f.gap - f.idle > 0.1) f.idle = f.gap - 0.1;
  }

  rank(usual: number) {
    const f = this.f, l = f.lead;
    if (!this.on || !l || usual >= 0) return usual;
    const here = f.d.here();
    if (this.spot?.lead !== l) this.spot = { lead: l, at: [here[0], here[1]], over: false };
    const s = this.spot;
    if (gapTo(s.at, here) > 3) { s.over = false; s.at = [Infinity, Infinity]; return usual; }
    if (l === this.first && !this.roam.began) return 1.5;
    const p = this.ctx.interactions.active.find((q) => q.action === 'interact');
    if (p && p.label !== f.boundLabel) s.over = SHUT.test(p.label);
    return s.over ? 1.5 : usual;
  }
}
