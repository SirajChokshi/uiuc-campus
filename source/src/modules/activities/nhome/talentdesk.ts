import type { MenuItem } from '../../hud/api.ts';
import type { Markers } from '../fx.ts';
import type { Hint, OfferView, ResultView } from '../missions/cards.ts';
import type { Reputation } from '../api.ts';
import type { Career, Gain } from '../missions/career.ts';
import type { Bridge, LiveRun, Result } from '../missions/flow.ts';
import { definePack, type PackHost } from '../packs.ts';
import type { Activity } from '../plan.ts';
import type { Director } from '../session.ts';
import { answered, deskOf, offerWay } from '../keys-offers/desk.ts';
import { ask } from '../keys-offers/hints.ts';
import { TalentRun, type Part, type Stage } from './talentrun.ts';
import { counts, describe, draft, MAX_RANK, RESPEC, ROLL_CAP, talent, Talents, titleOf, type Talent } from './talents.ts';

interface Loop {
  d: Director; b: Bridge; career: Career; guided: boolean; going: boolean;
  cards: { reveal(v: ResultView): void; offer(v: OfferView | null, left?: number): void; pop(t: string, p: Part[] | null): void; age(t: number): void };
  popLeft: number; resultLife: number; last?: string; cause?: [string, string];
  meter?: Stage['meter']; pacer?: Stage['pacer'];
  readonly resting: boolean; readonly reputation: Reputation;
  company?: { readonly state: ReturnType<Stage['company']> };
  lead?: { a: Activity };
  began(r: LiveRun, seated: boolean): void;
  ended(r: LiveRun, success: boolean): unknown;
  score(r: LiveRun, pay: number): Result;
  draw(fx: Markers): void;
  show(): void;
  key(a: 'radio' | 'phone'): string;
}

const KEY = 'V';
const REMIND = 90;
const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`;

export class TalentDesk {
  private f: Loop;
  private d: Director;
  readonly talents: Talents;
  run?: TalentRun;
  streak = 0;
  private owed = 0;
  private remind = 0;
  private fresh = new Set<string>();
  private bonus = 0;
  private recent?: string;

  constructor(f: Loop) {
    this.f = f; this.d = f.d;
    (f as { talents?: TalentDesk }).talents = this;
    this.talents = new Talents(f.d.eco);
    const began = f.began.bind(f), ended = f.ended.bind(f), score = f.score.bind(f), draw = f.draw.bind(f), show = f.show.bind(f);
    const reveal = f.cards.reveal.bind(f.cards), offer = f.cards.offer.bind(f.cards), record = f.career.record.bind(f.career);

    f.began = (r, seated) => { began(r, seated); this.safely(() => this.begin(r)); };
    f.ended = (r, success) => {
      const how = f.cause?.[0];
      this.safely(() => this.stop());
      if (success) { if (counts(r.a.kind)) { this.streak++; this.recent = r.a.kind; } }
      else if (how === 'failed' || how === 'down' || (how === 'quit' && r.elapsed > 15)) this.streak = 0;
      return ended(r, success);
    };
    f.career.record = (o) => {
      const g = record(o);
      if (!this.bonus) return g;
      const more = Math.round(g.points * this.bonus);
      this.bonus = 0;
      if (more <= 0) return g;
      const up: Gain = f.career.add(more);
      return { ...g, points: g.points + up.points, after: up.after };
    };
    f.score = (r, pay) => {
      const run = this.run?.r === r ? this.run : undefined;
      if (!run) return score(r, pay);
      this.bonus = run.power('study');
      let res: Result;
      try { res = score(r, pay); } finally { this.bonus = 0; }
      this.safely(() => this.settle(run, res, pay + r.paid));
      return res;
    };
    f.draw = (fx) => { draw(fx); this.run?.draw(fx); };
    f.cards.reveal = (v) => reveal(this.dressResult(v));
    f.cards.offer = (v, left) => offer(v && this.remind > 0 && this.owed && f.lead ? this.dressOffer(v) : v, left);
    f.show = () => {
      const eco = this.d.eco, open = eco.menu;
      eco.menu = (title, items) => { eco.menu = open; open.call(eco, title, this.insert(items)); };
      try { show(); } finally { eco.menu = open; }
    };
    this.sync();
    offerWay(f.d.ctx.input, 'talent', {
      slice: () => { const n = this.sync(); return n && f.guided ? { label: 'Choose a talent', detail: n === 1 ? 'Pick 1 of 3' : `${plural(n, 'pick')} ready` } : null; },
      run: () => this.choose(),
    });
    f.d.ctx.events.on('activity:levelup', () => { this.sync(); this.remind = REMIND; });
  }

  private safely(fn: () => void) { try { fn(); } catch (e) { console.warn('[activities] talents', e); } }
  private get level() { return this.f.reputation.level; }
  private sync() { this.owed = this.talents.left(this.level); if (!this.owed) this.remind = 0; return this.owed; }

  update(dt: number) {
    if (this.run) {
      try { this.run.tick(dt); } catch (e) { console.warn('[activities] talents', e); this.stop(); }
      return;
    }
    if (!this.owed) return;
    if (this.remind > 0) this.remind -= dt;
    const i = this.d.ctx.input;
    if (deskOf(i)) { if (answered(i, 'talent') && this.f.guided) this.choose(); return; }
    if (i.keyPressed(`Key${KEY}`) && !i.blocked && !i.usingPad && this.f.guided && !this.f.b.run() && !this.f.going && this.f.b.free()) this.choose();
  }

  private begin(r: LiveRun) {
    this.stop();
    if (!this.talents.spent || !counts(r.a.kind)) return;
    const f = this.f;
    const run = new TalentRun(r, this.talents, {
      d: this.d, meter: f.meter, pacer: f.pacer, resting: () => f.resting, company: () => f.company?.state ?? {},
      pop: (t, p, s = 2.2) => { f.cards.pop(t, p); f.popLeft = s; },
    });
    if (!run.active.length) { run.end(); return; }
    this.run = run;
    const news = run.active.filter((id) => this.fresh.delete(id));
    if (news.length) this.d.eco.hud.toast(`Talent active: ${news.map((id) => titleOf(talent(id), this.talents.rank(id))).join(', ')}`, 3);
  }
  private stop() { this.run?.end(); this.run = undefined; }

  private settle(run: TalentRun, res: Result, pay: number) {
    const rows = run.payout(pay), roll = Math.min(ROLL_CAP, this.streak);
    if (run.has('roll') && roll > 0) { const v = Math.round(pay * run.power('roll') * roll); if (v > 0) rows.push([`On a roll ×${this.streak + 1}`, v]); }
    for (const [name, v] of rows) { res.rows.push([name, `+$${v}`]); res.extra += v; }
    if (run.given) res.rows.push(['Talent time', `+${run.given} s`]);
  }

  private hint(): Hint | undefined {
    const i = this.d.ctx.input, P = this.d.ctx.services.player;
    if (!this.f.guided) return undefined;
    if (deskOf(i)) return ask('talent', 'Choose a talent');
    if (!i.usingPad) return { key: KEY, text: 'Choose a talent' };
    return P.vehicle ? { key: this.f.key('phone'), text: 'Choose a talent on your phone' } : { key: this.f.key('radio'), text: 'Choose a talent' };
  }
  private dressResult(v: ResultView): ResultView {
    const n = this.sync();
    if (!n || (!v.up && this.remind <= 0)) return v;
    this.remind = REMIND;
    const h = this.hint();
    return { ...v, rows: [...v.rows, ['New talent', n === 1 ? 'Pick 1 of 3' : `${plural(n, 'pick')} ready`]], hints: h ? [h] : v.hints };
  }
  private dressOffer(v: OfferView): OfferView {
    const h = this.hint();
    if (!h || v.eyebrow === 'Try again?') return v;
    const hints = v.hints.filter((q) => q.key !== h.key);
    return { ...v, hints: [...hints, h] };
  }

  private insert(items: MenuItem[]) {
    const n = this.sync(), held = this.talents.held.length, back = () => this.f.show();
    if (!n && !held && this.level > 1) return items;
    const item: MenuItem = n
      ? { label: `Choose a talent${n > 1 ? ` (${n} picks)` : ''}`, detail: 'Pick a new edge for the activities you play', run: () => this.choose(back) }
      : { label: held ? `Talents: ${held} learned` : 'Talents', detail: held ? this.talents.held.map((t) => titleOf(t, this.talents.rank(t.id))).join(', ') : 'Reach level 2 to choose your first talent', disabled: !held, run: () => this.list(back) };
    const out = [...items];
    let at = n ? out.findIndex((q) => /^\d+ \/ \d+ to /.test(q.label) || /^\d+ reputation$/.test(q.label)) : out.findIndex((q) => q.label.startsWith('Gear shop'));
    if (at < 0) at = Math.max(0, out.length - 1);
    out.splice(at, 0, item);
    return out;
  }

  offer(): Talent[] {
    const all = this.d.list(), world = new Set<string>(), played = new Map<string, number>();
    for (const a of all) {
      if (!counts(a.kind) || world.has(a.kind)) continue;
      world.add(a.kind);
      const c = this.d.eco.num(`tried.${a.kind}`);
      if (c) played.set(a.kind, c);
    }
    return draft(this.talents, { last: this.recent ?? this.f.last, next: this.f.lead?.a.kind, played, world });
  }

  choose(back?: () => void) {
    const n = this.sync(), busy = !!this.f.b.run();
    if (!n) { this.list(back); return; }
    const items: MenuItem[] = this.offer().map((t) => {
      const r = this.talents.rank(t.id) + 1;
      return { label: r > 1 ? `${titleOf(t, r)} (upgrade)` : t.name, detail: describe(t, r), disabled: busy, run: () => this.take(t, back) };
    });
    if (this.talents.spent) items.push({ label: 'Your talents', run: () => this.list(() => this.choose(back)) });
    items.push(back ? { label: 'Back', run: back } : { label: 'Later', detail: 'Your pick waits in the reputation menu', run() {} });
    this.d.eco.menu(n > 1 ? `Choose a talent · ${n} picks left` : 'Choose a talent', items);
  }

  private take(t: Talent, back?: () => void) {
    if (!this.talents.take(t.id, this.level)) return;
    this.fresh.add(t.id);
    const r = this.talents.rank(t.id), { eco, ctx } = this.d;
    eco.cue('unlock_reward', 0.7);
    ctx.services.feedback?.cue?.('level_up', { strength: 0.5, skip: ['sound'] });
    eco.hud.toast(`${titleOf(t, r)} learned: ${describe(t, r)}`, 4);
    if (this.sync()) { this.choose(back); return; }
    if (this.f.resultLife > 0) { this.f.resultLife = 0; this.f.cards.age(1); }
  }

  private list(back?: () => void) {
    const { eco, ctx } = this.d, again = () => this.list(back);
    const items: MenuItem[] = this.talents.held.map((t) => {
      const r = this.talents.rank(t.id);
      return { label: `${titleOf(t, r)}${r >= MAX_RANK ? ' (mastered)' : ''}`, detail: describe(t, r), run: again };
    });
    if (!items.length) items.push({ label: 'No talents yet', detail: 'Every level-up lets you choose one', disabled: true, run() {} });
    else items.push({ label: `Start over — $${RESPEC}`, detail: 'Give back every talent and choose again', disabled: !!this.f.b.run() || ctx.state.money < RESPEC, run: () => eco.menu('Give back every talent?', [
      { label: 'Keep my talents', run: again },
      { label: `Start over for $${RESPEC}`, run: () => { if (!eco.pay(RESPEC, 'New talents')) return; this.talents.clear(); this.fresh.clear(); this.choose(); } },
    ]) });
    items.push(back ? { label: 'Back', run: back } : { label: 'Close', run() {} });
    eco.menu('Your talents', items);
  }
}

let desk: TalentDesk | undefined;
export const talentPack = definePack({
  setup(host: PackHost) {
    desk = undefined;
    const f = (host.ctx.services.activities as { flow?: Loop } | undefined)?.flow;
    if (f?.cards && f.career && f.b) desk = new TalentDesk(f);
  },
  update(dt) { desk?.update(dt); },
});
