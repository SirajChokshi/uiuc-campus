import { withParked } from '../peaceful-missions/park.ts';
import { key as capToken } from '../../../core/keys/prompt.ts';
import { ACT } from '../../../core/keys/scheme.ts';
import { keepPause, tendPause } from '../nmission/fade-pause.ts';
import { Nudge } from '../nmission/nudge.ts';
import { guardEncounters, guardMissions } from '../peaceful-missions/guard.ts';
import { takeUnfinished, watchUnfinished } from '../nsave/unfinished.ts';
import type { XZ } from '../../../core/data.ts';
import { keepAccounts } from '../../../core/peaceful-theft/ledger.ts';
import { askMissions, type Missions } from '../../../core/peaceful-theft/missions.ts';
import { clearWay, noteStart, wayBack, type Back } from '../nmission/restart.ts';
import { expectGreeters } from '../play-world/gigs/greeters.ts';
import { walkAlone } from '../free-roam/alone-hook.ts';
import { PAD_BINDINGS, type Action } from '../../../core/input.ts';
import { tripCover } from '../travelui.ts';
import { failNote } from '../nmission/failnote.ts';
import type { MenuItem } from '../../hud/api.ts';
import { retryRank } from '../nmission/yieldkey.ts';
import type { Anim } from '../../characters/api.ts';
import type { Medal, Objective, Reputation } from '../api.ts';
import type { Markers } from '../fx.ts';
import { addChoices } from '../nmission/choices.ts';
import { paceTurns, turnRank } from '../nhome/turns.ts';
import { dist, type Path } from '../graph.ts';
import { quietHeld, retryOrSkip, skipItems } from '../play-story/bridge.ts';
import { leanings, type PackApp, type PackHost } from '../packs.ts';
import type { Activity, Plan, Step } from '../plan.ts';
import { colorOf, type Director, type RunSession } from '../session.ts';
import { noteEnding } from '../../feedback/nhome/outcome.ts';
import { rngFrom, type Shop } from '../sites.ts';
import { clock } from '../store.ts';
import { reword } from '../cabby-words/words.ts';
import { Encore } from '../controls/afterglow.ts';
import { watchWins } from '../nhome/summary.ts';
import { standingsUp } from '../controls/clearance.ts';
import { Cards, type OfferView, type RankView } from './cards.ts';
import { Career, DISCOVERY_POINTS, isMedal, KEEPSAKE_POINTS, medalFor, MEDAL_COLOR, medalName, GEAR, gearPrice, noted, rankPrize, RANKS, scoreRun, standing, tipShare, TRIM_LEVEL, type Gain } from './career.ts';
import { coursePath, lengthOf, outline } from './course.ts';
import { starText } from './gigs.ts';
import { addGoal, explain } from '../nplay/goals.ts';
import { Company } from './gigs/company.ts';
import { extendOpening, rideOf } from './opening.ts';
import { dashHeading } from '../njobs/nightshift.ts';
import { dashOf, DASH_RECOVERY, deepenJobs, jobOf } from './jobs.ts';
import { castPlan, type KeptPerson } from './cast.ts';
import { DashMeter, Meter, type Tab } from './meter.ts';
import { mendObjective } from '../play-fix/tours/race.ts';
import { companyOnApproach, leadOf, showCompany } from '../casey-objective/objective.ts';
import { People } from './people.ts';
import { recommend, walkable, type Mood } from './recommend.ts';
import { dismountHint } from '../nmission/dismount.ts';
import { keepRetry } from '../play-real/justice/settle.ts';

interface Attempt {
  a: Activity; from: XZ; yaw: number; n: number; seed: string; kitchen?: Shop;
  outdoors: boolean;
  claimed: Set<number>;
  retried: boolean;
  cast?: KeptPerson[];
}
export interface LiveRun {
  guide?: Path;
  a: Activity; plan: Plan; i: number; approach: boolean; time?: number; given: number; elapsed: number; countdown: number;
  paid: number; bonus: number; ghost: number; s: number; session?: RunSession;
}
export interface Bridge {
  run(): LiveRun | null;
  slot(a: Activity): string;
  offered(): Activity[];
  unlocked(a: Activity): boolean;
  mayStart(): boolean;
  launch(a: Activity, travel: boolean, kitchen?: Shop): void;
  stop(): void;
  tradeIn(): void;
  free(): boolean;
  scale(a: Activity, v: number): number;
  apps(): PackApp[];
  host: PackHost;
}
type Ending = 'won' | 'failed' | 'quit' | 'down' | 'swapped';
export interface Result { medal?: Medal; extra: number; gain: Gain; rows: [string, string][]; note?: string }

const RETRY_FOR = 20, NEXT_FOR = 16, RESULT_FOR = 7.5, ARM = 1.2;
const YIELD = -20;
const KEYS = { interact: ['E', 'KeyE'], phone: ['P', 'Tab'], radio: ['R', 'KeyR'] } as const;
const PAD: Record<string, string> = { 2: 'X', 4: 'LB', 12: 'D-pad ↑' };

const tint = (a: Activity) => a.color ?? colorOf(a.kind);
const rankView = (r: Reputation): RankView => ({ level: r.level, title: r.title, fill: r.next ? Math.round(((r.points - r.from) / (r.next - r.from)) * 100) / 100 : 1 });
const pct = (v: number) => `+${Math.round(v * 100)}%`;
const pretty = (k: string) => { const t = (k === 'taxi' ? 'cabby' : k).replace(/[_-]+/g, ' '); return (t[0]?.toUpperCase() ?? '') + t.slice(1); };

export class Flow {
  private d: Director;
  private b: Bridge;
  readonly career: Career;
  private cards: Cards;
  private guided: boolean;
  private tab: Tab = { streak: 0 };
  private meter?: Meter;
  private pacer?: DashMeter;
  private attempt?: Attempt;
  get retrying() { return !!this.attempt?.retried; }
  private coming?: Attempt;
  private serial = 0;
  private going = false;
  private cause?: [Ending, string];
  outcome: Ending = 'won';
  private shots: number[] = [];
  private footRace = false;
  private result?: Result;
  private resultAge = 0;
  private resultLife = 0;
  private encore = new Encore();
  get celebrating() { return this.encore.waiting || this.resultLife > 0 || standingsUp(); }
  private popLeft = 0;
  private failed?: { t: Attempt; why: string; age: number; wait: number };
  private lead?: { a: Activity; view: OfferView; travel: boolean; age: number; held: number; stays: boolean };
  private idle = 0;
  private gap = 5;
  private recheck = 3;
  private last?: string;
  private endedAt?: XZ;
  private passed = new Set<string>();
  private unbind?: () => void;
  private bound?: () => void;
  private boundLabel = '';
  private boundPrio = 0;
  private pending = 0;
  private described = new Map<string, string>();
  readonly people: People;
  readonly company: Company;
  private still = 0;
  private bumper = true;
  private nudge: Nudge;
  private calledAt?: XZ;
  private seenMark: XZ | null = null;
  private seen = new Set<string>();

  constructor(d: Director, b: Bridge) {
    this.d = d; this.b = b;
    const { ctx, eco } = d, q = ctx.config.params;
    askMissions(() => ctx.services.activities as Missions);
    keepAccounts(d, ctx.state);
    this.career = new Career(eco);
    this.cards = new Cards(ctx.ui);
    this.people = new People(d); this.nudge = new Nudge(ctx); companyOnApproach(ctx.services.activities as Parameters<typeof companyOnApproach>[0]);
    this.guided = q.has('guide') || (!ctx.config.capture && !q.has('noguide'));
    const all = d.list() as Activity[];
    this.career.backfill(withParked(ctx.state), all.map((a) => ({ slot: b.slot(a), kind: a.kind })));
    for (const k of Object.keys(ctx.state.flags)) if (k.startsWith('activities.tried.')) this.seen.add(k.slice(17));
    extendOpening(all, d.sites, ctx, (c) => this.people.sendOff(c, 'cheer', 3.5));
    deepenJobs(all, d.sites, () => ({ level: this.reputation.level, owns: this.career.owns, walk: (a, b) => this.walkLength(a, b) }));
    this.company = new Company(d, this.people, (title, parts, secs) => { this.cards.pop(title, parts); this.popLeft = secs; });
    const ev = ctx.events;
    watchWins(ctx); walkAlone(this, d, b);
    ev.on('activity:collected', () => this.trickle(KEEPSAKE_POINTS));
    ev.on('activity:discovered', () => this.trickle(DISCOVERY_POINTS));
    ev.on('player:died', () => { if (b.run()) this.cause = ['down', 'You wiped out']; });
    ev.on('police:busted', () => { if (b.run()) this.cause = ['down', 'You got busted']; });
    guardMissions(ctx.services.activities, d, b, this as unknown as Parameters<typeof guardMissions>[3]);
  }

  private get P() { return this.d.ctx.services.player; }
  get reputation() { return this.career.standing; }
  get retryable() { return !this.b.run() && this.failed && this.b.unlocked(this.failed.t.a) ? this.failed.t.a : null; }
  get suggestion() { return this.lead?.a ?? null; }

  private key(a: keyof typeof KEYS & Action) {
    const input = this.d.ctx.input, [name, code] = KEYS[a];
    if (input.controls) return capToken(a === 'radio' ? 'activities' : a);
    if (!input.usingPad) return name;
    const find = (l: keyof typeof PAD_BINDINGS) => Object.entries(PAD_BINDINGS[l]).find(([, c]) => c === code), hit = find(input.padLayout) ?? find('drive');
    return (hit && PAD[hit[0]]) || name;
  }

  sync(a: Activity) {
    const m = this.career.medal(this.b.slot(a)), old = this.described.get(a.id) ?? '', now = m ? ` Best: ${medalName(m)} medal.` : '';
    if (m) a.medal = m;
    addGoal(a);
    if (now === old || a.pack) return;
    const base = old && a.description.endsWith(old) ? a.description.slice(0, -old.length) : a.description;
    a.description = base + now;
    this.described.set(a.id, now);
  }

   
  plan(a: Activity, here: XZ, n: number, kitchen: Shop | undefined) {
    const t: Attempt = this.coming?.a === a ? this.coming : {
      a, from: here, yaw: this.P.yaw, n, kitchen, seed: `${a.id}:${++this.serial}:${this.d.ctx.rng(`activities.${this.serial}`)()}`,
      outdoors: !this.d.indoors(), claimed: new Set(), retried: false,
    };
    const nth = t.retried && a.pack ? Math.max(t.n, 1) : t.n;
    this.company.planning(t.seed);
    const plan = a.plan(a.dynamic ? t.from : a.at, nth, rngFrom(t.seed));
    if (plan) t.cast = castPlan(plan, t.cast, this.d.ctx.services.characters);
    return { plan, t };
  }
  title(a: Activity, p: Plan) { return jobOf(p)?.title ?? a.name; }

  private walkLength(a: XZ, b: XZ) {
    if (dist(a, b) < 200 && this.d.sites.clearLine(a, b) && !this.d.sites.fenced(a, b)) return dist(a, b);
    try {
      const way = this.d.ctx.services.world?.route(a, b, 'walk');
      return way && way.length > 1 ? lengthOf([a, ...way, b]) : undefined;
    } catch { return undefined; }
  }

  describe(r: LiveRun, o: Objective) {
    const s = r.plan.steps[r.i], c = r.plan.course;
    if (r.approach) return;
    showCompany(r, o);
    mendObjective(this.d, r, o);
    if (c) {
      const path = coursePath(c, r.s, s.s, o.target);
      if (path) { o.path = path; o.course = outline(c); }
    } else if (s.script) {
      const ride = rideOf(r.plan);
      if (ride && r.i >= ride.first) {
        const path = coursePath(ride.leg.course, ride.along, s.s, o.target);
        if (path) { o.path = path; o.course = outline(ride.leg.course); }
      }
    } else if (this.meter && s.act && this.people.handles(s)) {
      o.text = this.people.indoorsText(s) ?? o.text;
      const h = this.people.hint(s);
      if (h) o.progress = h;
    }
    dismountHint(this.d, s, o);
  }
  ownArrows(r: LiveRun) { const ride = r.session ? rideOf(r.plan) : undefined; return !!ride && r.i >= ride.first && !!this.d.car() && !leadOf(r); }
  ready(s: Step) { return this.meter && this.people.handles(s) ? this.people.ready(s) : undefined; }
  sendOff(n: NonNullable<Step['npc']>, anim: Anim, secs: number) { const r = this.b.run(); return !!r && (!r.session || !!rideOf(r.plan)) && this.people.sendOff(n, anim, Math.min(4, secs * 0.6)); }
  get resting() { return !!this.meter && this.people.resting; }

  private canReplay(r: LiveRun) { return !!this.attempt && (keepRetry(this.attempt) || r.a.kind !== 'intro') && r.plan.script?.retry !== false && !r.session?.broken; }
  private get canRestart() { const r = this.b.run(); return !!r && this.canReplay(r); }
  quitting() { if (this.b.run()) this.cause = ['quit', '']; }
  failing(r: LiveRun, why: string) {
    why = this.company.failed(why);
    this.cause = ['failed', why];
    return failNote(why, this.canReplay(r) && this.b.unlocked(r.a), this.guided);
  }

  retry() {
    const live = this.b.run(), old = live ? (this.canReplay(live) ? this.attempt : undefined) : this.failed?.t;
    if (!old || this.going || !this.b.unlocked(old.a) || !this.b.mayStart()) return false;
    const t: Attempt = { ...old, claimed: new Set(old.claimed), retried: true }, { a } = t;
    if (live) this.b.stop();
    this.b.tradeIn();
    const away = (p: XZ, m: number) => this.d.indoors() || dist(this.d.here(), p) > m;
    const go = () => {
      this.coming = t;
      try { this.b.launch(a, !a.dynamic && away(a.at, 20), t.kitchen); } finally { this.coming = undefined; }
      return this.b.run()?.a === a;
    };
    const back = wayBack(this.d, t);
    if (back === null || (!back && (!a.dynamic || !t.outdoors || !away(t.from, 25)))) return go();
    void this.returnTo(t, go, back);
    return true;
  }
  private async returnTo(t: Attempt, go: () => boolean, back?: Back) {
    const to = back?.at ?? t.from;
    this.going = true; this.failed = undefined; this.lead = undefined;
    const hud = this.d.eco.hud, { interiors } = this.d.ctx.services;
    let ok = false;
    const lift = tripCover(hud, t.a, to, true);
    try {
      await hud.fade(1, 0.25);
      if (interiors?.inside) await interiors.exit();
      clearWay(this.d, back);
      await this.P.teleport(to[0], to[1], back?.yaw ?? t.yaw);
      ok = true;
    } catch (e) { console.warn('[activities] retry', e); }
    if (lift) await lift(0.35, ok);
    this.going = false;
    if (!lift) void hud.fade(0, 0.35);
    if (ok && !this.b.run()) go();
  }

  launched(t: Attempt) {
    this.flush();
    keepPause(this.d.ctx, () => !!(this.d.ctx.services.activities as unknown as { travelling?: boolean } | undefined)?.travelling);
    this.attempt = t; this.cause = undefined; this.failed = undefined; this.lead = undefined; this.endedAt = undefined;
    this.close(); this.people.end();
    this.calledAt = undefined;
    this.shots = []; this.footRace = false; this.result = undefined;
    this.cards.age(1); this.resultLife = 0; this.encore.drop();
    this.idle = 0;
  }

  began(r: LiveRun, seated: boolean) {
    noteStart(this.d, this.attempt, r.plan, seated);
    this.footRace = !!r.plan.course && !seated && !!r.plan.vehicle;
    if (r.session) r.session.retried = !!this.attempt?.retried;
    const job = jobOf(r.plan), retried = !!this.attempt?.retried, dash = dashOf(r.plan);
    if (dash) {
      const s = r.plan.steps[0];
      this.pacer = new DashMeter(this.d, dash, s.at, s.radius, tint(r.a), () => {
        if (r.time === undefined) return;
        r.time += 1; r.given += 1;
        this.cards.pop('Shortcut!', [{ good: '+1 s' }]); this.popLeft = 1.8;
        this.d.ctx.services.audio?.play('checkpoint', { volume: 0.4, pitch: 1.2 });
        this.d.ctx.input.rumble?.(0.2, 60);
      });
      this.pacer.aside = () => this.company.note;
      this.pacer.view.eyebrow = dashHeading(r.plan, this.pacer.view.eyebrow);
    }
    expectGreeters(this.d.ctx, r);
    if (!job) { this.company.begin(r, undefined, retried, (v) => this.b.scale(r.a, v)); return; }
    if (this.last !== r.a.kind) this.tab.streak = 0;
    const share = (1 + this.reputation.payBonus) * tipShare(this.career.owns);
    this.people.begin(job, r.plan, this.reputation.level >= TRIM_LEVEL);
    const scale = (v: number) => Math.round(this.b.scale(r.a, v) * share);
    this.meter = new Meter(this.d, this.cards, tint(r.a), scale, this.reputation.level, this.tab);
    this.meter.solo = job.deals.size === 1;
    this.company.begin(r, this.meter, retried, scale);
  }

  private close() {
    this.company.end();
    this.meter?.end(); this.meter = undefined;
    this.pacer?.end(); this.pacer = undefined;
    this.popLeft = Math.min(this.popLeft, 0.001);
  }

  entered(s: Step) {
    const r = this.b.run();
    if (r) this.company.enter(s);
    if (!r || !this.meter) return;
    const job = jobOf(r.plan), deal = job?.deals.get(s);
    this.meter.goal = s.at;
    if (job?.via?.step === s && job.via.deal) this.meter.beginEarly(job.via.deal); else this.meter.begin(deal);
    this.people.enter(s, deal);
  }
  shot(great: boolean) { this.shots.push(great ? 1 : 0); }

  owed(r: LiveRun) { return !this.attempt?.claimed.has(r.i); }

  finishing(r: LiveRun, s: Step): [string, string] | undefined {
    this.company.before();
    const v = this.meter?.early ? undefined : this.meter?.finish(), claimed = this.attempt?.claimed, seen = !!claimed?.has(r.i), last = r.i >= r.plan.steps.length - 1;
    if (!last && (s.pay || v)) claimed?.add(r.i);
    if (this.meter) this.people.served(s, v?.stars);
    if (!v) {
      const line = this.company.finished(s, s.done);
      if (line && !s.lore?.length && this.people.boarding) { this.people.boarded = () => { this.d.hush(); this.d.say(line); }; return undefined; }
      return line;
    }
    const tip = seen ? 0 : v.paid;
    if (tip) { this.d.eco.earn(tip, 'Tip'); r.paid += tip; }
    this.d.ctx.events.emit('activity:tip', { activity: r.a, stars: v.stars, tip });
    if (!last && !seen) {
      this.cards.pop(starText(v.stars), [tip ? { good: `+$${tip} tip` } : 'No tip this time', ...(this.company.parting ? [this.company.parting] : []), ...(v.streak > 1 ? [` · Hot streak ×${v.streak}`] : [])]);
      this.popLeft = 3;
    }
    return this.company.finished(s, jobOf(r.plan)?.keeps.has(s) ? s.done : [v.who, v.line], v.stars, v.streak);
  }

  score(r: LiveRun, pay: number): Result {
    const ses = r.session, c = r.plan.course, slot = this.b.slot(r.a), m = this.meter;
    let medal: Medal | undefined, note: string | undefined;
    if (isMedal(ses?.award)) medal = ses.award;
    else if (ses?.award !== null) {
      const dash = dashOf(r.plan), told = ses?.note ? noted(ses.note) : undefined;
      const legs = ses?.reclocked && !r.plan.script?.par && told === undefined ? ses.legs.spare(r.time, r.given) : undefined;
      if (ses && told !== undefined && ses.score === undefined) note = ses.note.replace(/^(bronze|silver|gold)( medal)?( · |$)/i, '').replace(/(.)$/, '$1 · ');
      const q = typeof ses?.score === 'number' && Number.isFinite(ses.score) ? ses.score
        : m ? m.runScore
        : told ??
        scoreRun({ given: legs !== undefined ? 1 : ses?.reclocked ? 0 : r.given, left: legs ?? r.time ?? 0, elapsed: this.pacer?.judged(r.elapsed) ?? r.elapsed, par: r.plan.script?.par ?? dash?.par, slow: dash?.slow, onFoot: this.footRace,
          ghostLeft: r.plan.ghost && c ? (c.length - r.ghost) / c.length : undefined,
          photos: this.shots.length ? this.shots.reduce((x, y) => x + y, 0) / this.shots.length : undefined });
      medal = q === undefined ? undefined : medalFor(q);
    }
    const extra = r.a.kind === 'intro' ? 0 : Math.round(pay * this.reputation.payBonus);
    const rows: [string, string][] = [];
    explain(ses, medal, rows);
    if (m?.rated.length) rows.push(['Average rating', `${m.average.toFixed(1)} / 5 ★`], ['Tips', `$${m.tips}`]);
    if (this.pacer && r.time !== undefined) rows.push(['Time to spare', clock(Math.ceil(Math.max(0, r.time)))]);
    if (this.pacer?.shortcuts) rows.push(['Shortcuts', `+${this.pacer.shortcuts} s`]);
    this.company.score(rows);
    if (extra) rows.push(['Reputation bonus', `+$${extra}`]);
    const before = standing(this.reputation.points - this.pending);
    this.pending = 0;
    const g = this.career.record({ kind: r.a.kind, slot, pay: pay + r.paid, first: !this.d.eco.num(`done.${slot}`), medal, repeatable: r.a.dynamic && !!r.a.pack,
      fixed: typeof ses?.rep === 'number' && Number.isFinite(ses.rep) ? ses.rep : undefined });
    this.seen.add(r.a.kind);
    return (this.result = { medal, extra, rows, note, gain: { ...g, before } });
  }

  ended(r: LiveRun, success: boolean): Medal | undefined {
    const [how, why] = success ? ['won', ''] : this.cause ?? ['swapped', ''];
    noteEnding(this.d.ctx.events, how);
    const t = this.attempt, can = this.canReplay(r);
    this.attempt = this.cause = undefined;
    this.close();
    this.people.end();
    this.cards.meter(null);
    this.seenMark = this.d.ctx.state.waypoint; this.outcome = how as Ending;
    this.idle = 0; this.endedAt = undefined;
    if (how === 'won') { this.last = r.a.kind; this.gap = 1; this.endedAt = this.d.here(); return this.result?.medal; }
    this.flush();
    this.tab.streak = 0;
    if (how === 'swapped') return undefined;
    if (how === 'quit') { this.passed.add(r.a.id); this.gap = 12; return undefined; }
    if (can && t) this.failed = { t, why, age: 0, wait: how === 'down' ? 2.5 : 0.6 };
    this.gap = 8;
    return undefined;
  }

  celebrate(a: Activity, plan: Plan, res: Result, pay: number, time: number, again: boolean) {
    const { gain, medal } = res, { before, after } = gain, up = after.level > before.level;
    if (a.kind === 'intro') this.gap = 0.5;
    this.d.ctx.events.emit('activity:result', { activity: a, pay, time, medal, reputation: gain.points });
    const prize = this.promote(gain), unlocks = RANKS[after.level - 1].unlocks;
    const note = up ? `Level up! +$${prize} · Rewards ${pct(after.payBonus)}${unlocks ? ` · Unlocked: ${unlocks.toLowerCase()}` : ''}`
      : after.next ? `${after.next - after.points} reputation to ${RANKS[after.level].title}` : 'The highest standing on campus';
    const view = { eyebrow: medal ? `${medalName(medal)} medal${gain.improved && again ? ' · Improved' : ''}` : 'Complete', color: medal ? MEDAL_COLOR[medal] : tint(a),
      medal: medal && MEDAL_COLOR[medal], title: this.title(a, plan), rows: res.rows, gain: `+${gain.points} rep`, before: rankView(before).fill, rank: rankView(after), note, up, hints: up && this.guided && !this.P.vehicle ? [{ key: this.key('radio'), text: 'See your reputation', dim: true }] : undefined };
    this.resultAge = 0; this.resultLife = RESULT_FOR + (up ? 2 : 0);
    this.cards.age(1); this.encore.hold(() => this.cards.reveal(view), this.resultLife, this.cards.space.busy);
  }

  private promote({ before, after }: Gain) {
    if (after.level <= before.level) return 0;
    let prize = 0;
    for (let l = before.level + 1; l <= after.level; l++) { prize += rankPrize(l); this.d.ctx.events.emit('activity:levelup', { level: l, title: RANKS[l - 1].title }); }
    this.d.eco.earn(prize, `Level ${after.level} reward`);
    this.d.ctx.services.audio?.play('level_up', { volume: 0.8 });
    return prize;
  }
  private trickle(n: number) {
    const g = this.career.add(n);
    if (this.b.run()) this.pending += n; else this.announce(g);
  }
  private flush() {
    if (!this.pending) return;
    const after = this.reputation, before = standing(after.points - this.pending);
    this.pending = 0;
    this.announce({ points: 0, before, after, improved: false });
  }
  private announce(g: Gain) {
    const prize = this.promote(g), u = RANKS[g.after.level - 1].unlocks;
    if (prize) this.d.eco.hud.banner(`Level ${g.after.level}: ${g.after.title}`, `+$${prize} · Activity rewards ${pct(g.after.payBonus)}${u ? ` · ${u}` : ''}`);
  }
  addReputation(n: number, reason: string) {
    if (!(n > 0) || !Number.isFinite(n)) return;
    const g = this.career.add(n);
    if (reason && g.points) this.d.eco.hud.toast(`+${g.points} reputation · ${reason}`, 2.5);
    this.announce(g);
  }

  private called() {
    const at = this.calledAt;
    return at && (this.d.list() as Activity[]).find((a) => !a.dynamic && !a.done && dist(a.at, at) < 4);
  }
  private watchMark() {
    const w = this.d.ctx.state.waypoint;
    if (w === this.seenMark) return;
    this.seenMark = w;
    this.calledAt = w && this.endedAt ? w : undefined;
    const c = this.called();
    if (c && this.lead?.a !== c) { this.lead = undefined; this.gap = Math.min(this.gap, 1); }
  }

  private mood(): Mood {
    const car = this.d.car();
    return { here: this.d.here(), hour: this.d.ctx.services.env?.time ?? 12, last: this.last, passed: this.passed, seen: this.seen, called: this.called()?.id,
      driving: car ? (car.kind === 'bike' || car.kind === 'scooter' ? 'bike' : 'car') : undefined };
  }
  private next() {
    const all = this.b.offered().map((a) => ({ id: a.id, kind: a.kind as string, at: a.at, dynamic: a.dynamic, done: a.done, reward: a.reward, tried: this.d.eco.num(`tried.${a.kind}`), suggest: leanings.get(a.id), a }));
    return recommend(all, this.mood(), (c) => c.a.description);
  }

  private offerNext() {
    if (this.passed.size > 3) this.passed.clear();
    const n = this.next();
    if (!n) { this.gap = 30; this.idle = 0; return; }
    const a = n.pick.a, travel = !a.dynamic && dist(a.at, this.d.here()) > walkable(this.mood());
    this.lead = { a, travel, age: 0, held: 0, stays: !!n.step, view: {
      eyebrow: 'Up next', aside: n.step ? `${n.step} of ${n.of} to try` : pretty(a.kind), title: a.name, text: n.pitch, color: tint(a),
      pay: a.reward > 0 ? `$${Math.round(this.b.scale(a, a.reward) * (1 + this.reputation.payBonus))}` : undefined,
      meta: [a.dynamic ? 'Starts right here' : travel ? 'Quick trip to the start' : dist(a.at, this.d.here()) > 80 ? 'A short walk away' : 'Nearby'], hints: [], rank: rankView(this.reputation) } };
    this.gap = 150;
  }

  private take() {
    const l = this.lead;
    if (!l || takeUnfinished(this)) return;
    this.lead = undefined; this.idle = 0; this.gap = 20;
    this.b.launch(l.a, l.travel);
  }

  private bind(label: string, fn?: () => void, priority = YIELD) {
    this.bound = fn; if (fn) priority = turnRank(this, priority);
    if (label === this.boundLabel && (!fn || priority === this.boundPrio)) return;
    this.unbind?.();
    this.unbind = undefined; this.boundLabel = label; this.boundPrio = priority;
    if (fn) this.unbind = this.d.ctx.interactions.add({ label, at: null, priority, enabled: () => !!this.bound && !this.b.run(), run: () => this.bound?.() });
  }
  private reachable() {
    const p = this.d.ctx.interactions.active.find((q) => q.action === 'interact');
    return !p || (!!this.boundLabel && p.label === this.boundLabel);
  }

  update(dt: number) {
    tendPause(this.d.ctx);
    guardEncounters();
    const { ctx } = this.d; watchUnfinished(this, dt); paceTurns(this, dt);
    this.cards.pad = ctx.input.usingPad;
    this.cards.space.tick(dt);
    this.people.update(dt);
    if (this.popLeft > 0 && (this.popLeft -= dt) <= 0) this.cards.pop('', null);
    if (this.encore.waiting) { const life = this.encore.tick(dt, () => this.cards.space.busy); if (life) this.resultLife = life; }
    else if (this.resultLife > 0) {
      this.resultAge += dt;
      this.cards.age(this.resultAge / this.resultLife);
      if (this.resultAge >= this.resultLife) this.resultLife = 0;
    }
    const r = this.b.run();
    if (r) {
      this.bumper = true;
      this.bind('');
      this.cards.offer(null);
      if (!r.approach && r.countdown <= 0) {
        if (!this.people.resting) this.meter?.tick(dt);
        this.company.tick(dt);
        this.pacer?.tick(dt, r.elapsed, this.d.here(), r.guide);
        const at = this.people.at;
        if (this.meter && at && r.a.kind === 'delivery') this.meter.goal = at;
        if (!this.P.vehicle && dashOf(r.plan) && ctx.state.stamina < 100) ctx.state.stamina = Math.min(100, ctx.state.stamina + DASH_RECOVERY * dt);
      }
      const g = r.session?.gauges;
      this.cards.meter(g?.gauges ? { eyebrow: g.title, stars: g.aside ?? '', color: r.session!.color, gauges: g.gauges, tip: g.line ?? '', note: g.note ?? '' } : this.people.boarding ? null : this.meter?.showing ?? (r.approach || r.countdown > 0 ? null : this.pacer?.view) ?? null);
      return;
    }
    if (!this.guided) return;
    this.watchMark();

    let view: OfferView | null = null, left: number | undefined, label = '', fn: (() => void) | undefined, prio = YIELD;
    const free = !this.going && this.b.free(), chased = (ctx.services.police?.level ?? 0) > 0, f = this.failed;
    const car = this.d.car(), skids = !!car && (car.kind === 'bike' || car.kind === 'scooter') && Math.abs(car.speed) > 2.5;
    this.still = Math.abs(car ? car.speed : Math.hypot(this.P.velocity.x, this.P.velocity.z)) < 1 ? this.still + dt : 0;
    if (this.menuKey() && free && this.P.mode === 'foot') { this.show(); return; }
    if (f) {
      if (chased && f.age > 0) f.age = keepRetry(f.t) ? 0 : RETRY_FOR;
      else if (free && f.age < RETRY_FOR && (f.wait -= dt) <= 0) {
        f.age += dt;
        if (!this.b.unlocked(f.t.a)) f.age = RETRY_FOR;
        else {
          if (f.age > ARM * 0.6 && !skids) { label = `Retry: ${f.t.a.name}`; fn = () => { this.retry(); }; prio = retryRank(f, ctx, this.d.here(), 3, YIELD); }
          view = { eyebrow: 'Try again?', title: f.t.a.name, text: f.why, color: '#ef5a62', hints: [prio === YIELD && fn && !this.reachable() ? { key: this.key('phone'), text: 'Retry from your phone', dim: true } : { key: this.key('interact'), text: 'Retry now' }] };
          left = 1 - f.age / RETRY_FOR;
          const both = retryOrSkip(f.t.a.id, () => this.retry(), view);
          if (both && fn) { label = both.label; fn = both.run; }
        }
      }
    }
    const waiting = !!f && f.age < RETRY_FOR;
    if (chased && this.lead && !this.lead.stays) this.lead = undefined;
    const asked = this.lead, pause = this.nudge.tend(asked, NEXT_FOR, !waiting && free && !this.resultLife && !this.d.indoors());
    if (pause !== undefined) { this.lead = undefined; this.gap = pause; }
    if (!waiting && free && !this.resultLife && !this.d.indoors() && !quietHeld()) {
      this.idle += dt;
      if (!this.lead && this.idle > this.gap && (!ctx.state.waypoint || this.endedAt)) { this.offerNext(); paceTurns(this, 0); }
      const l = this.lead;
      if (l?.a.kind === 'taxi') l.view.text = reword(l.view.text);
      if (l && (this.recheck -= dt) <= 0) { this.recheck = 3; l.view.rank = rankView(this.reputation); if (!this.b.unlocked(l.a)) { this.lead = undefined; this.gap = 0; } }
      if (l && this.lead) {
        const open = this.reachable() && !skids, more = { key: this.key('radio'), text: 'More', dim: true };
        const other = car ? { key: this.key('phone'), text: 'Choose it on your phone', dim: true } : { key: this.key('radio'), text: 'Open to accept', dim: true };
        if (open || l.age < ARM + 0.2 || l.age >= NEXT_FOR || (l.held += dt) > 20) l.age += dt;
        if (l.age < NEXT_FOR) {
          if (l.age > ARM && !skids) { label = `${l.travel ? 'Go to' : 'Start'}: ${l.a.name}`; fn = () => this.take(); prio = YIELD; }
          view = { ...l.view, hints: open ? [{ key: this.key('interact'), text: l.travel ? 'Go there and start' : 'Start now' }, car ? { key: this.key('phone'), text: 'More', dim: true } : more] : [other] };
          view = this.nudge.dress(view);
          left = 1 - l.age / NEXT_FOR;
        } else if (l.stays) {
          if (l.age > NEXT_FOR + 90) { this.lead = undefined; this.gap = 0; }
          else if (this.still >= 5 && this.still - dt < 5 && l.age > NEXT_FOR + 10 && this.reachable() && !skids) { l.age = 0; l.held = 0; }
          view = { ...l.view, text: '', hints: [other] };
        } else {
          this.passed.add(l.a.id);
          this.lead = undefined; this.idle = 0; this.endedAt = undefined; this.gap = 180;
        }
      }
    }
    this.gap = this.nudge.after(asked, this.lead, NEXT_FOR) ?? this.gap;
    this.bind(label, fn, prio);
    this.cards.offer(view, left);
  }

  private menuKey() {
    const input = this.d.ctx.input;
    if (input.controls) return input.pressed(ACT.activities);
    const down = input.padHeld(4);
    if (!input.usingPad) { this.bumper = down; return input.pressed('radio'); }
    const hit = down && !this.bumper && !input.blocked;
    this.bumper = down;
    return hit;
  }

  carry(dt: number) { this.people.carry(dt); }

  point(fx: Markers, r: LiveRun) {
    const at = this.meter && r.a.kind === 'delivery' ? this.people.at : undefined;
    if (!at || dist(at, this.d.here()) > 45) return false;
    fx.cue(at[0], at[1], tint(r.a), 'delivery');
    return true;
  }

  draw(fx: Markers) {
    this.company.draw(fx);
    const m = this.meter;
    if (!m) return;
    m.burst ??= (x, y, z) => fx.burst(x, y, z, '#ffd38a');
    const f = m.favor;
    if (f) fx.beacon(f[0], f[1], 5, '#ffd38a', 'taxi', true);
  }

  menuItems(a?: Activity): MenuItem[] {
    const r = this.reputation, m = a && this.career.medal(this.b.slot(a)), again = a ? null : this.retryable;
    const items: MenuItem[] = [{ label: `Reputation: Level ${r.level}`, detail: `${m ? `Your best: ${medalName(m)} medal · ` : ''}${r.title}${r.next ? ` · ${r.next - r.points} to the next level` : ''}`, run: () => this.show() }];
    return again ? [{ label: `Retry: ${again.name}`, run: () => { this.retry(); } }, ...skipItems(again.id, () => this.retry()), ...items] : items;
  }
  restartItems(): MenuItem[] { return this.canRestart ? [{ label: 'Restart activity', detail: 'Back to the start', run: () => { this.retry(); } }, ...skipItems(this.b.run()?.a.id, () => this.retry())] : []; }

  show() {
    const { eco } = this.d, r = this.reputation, nextRank = RANKS[r.level], busy = !!this.b.run(), back: MenuItem = { label: 'Back', run: () => this.show() };
    const items: MenuItem[] = [{
      label: nextRank ? `${r.points - r.from} / ${nextRank.at - r.from} to ${nextRank.title}` : `${r.points} reputation`,
      detail: `${r.payBonus ? `Activity rewards ${pct(r.payBonus)}.` : 'Activities, keepsakes and discoveries raise your standing.'}${nextRank ? ` Next: $${rankPrize(r.level + 1)} and rewards ${pct(r.payBonus + 0.03)}${nextRank.unlocks ? `, plus ${nextRank.unlocks.toLowerCase()}` : ''}.` : ' You have reached the top.'}`,
      run: () => eco.menu('Campus reputation', [...RANKS.map((k, i) => ({ label: `${i + 1}. ${k.title}${i + 1 === r.level ? ' (you)' : ''}`,
        detail: i ? [`${k.at} rep`, `$${rankPrize(i + 1)}`, `rewards ${pct(i * 0.03)}`, k.unlocks].filter(Boolean).join(' · ') : 'Where everyone starts', disabled: i + 1 > r.level, run: back.run })), back]),
    }, ...this.restartItems()];
    const again = this.retryable;
    if (again) items.push({ label: `Retry: ${again.name}`, run: () => { this.retry(); } });
    const play = (a: Activity) => () => this.b.launch(a, !a.dynamic && (this.d.indoors() || dist(this.d.here(), a.at) > 40));
    const l = busy ? undefined : this.lead;
    if (l && this.b.unlocked(l.a)) items.unshift({ label: `Start: ${l.a.name} · $${l.a.reward}`, detail: l.view.text, run: () => this.take() });
    else if (!busy) {
      const n = this.next();
      if (n) items.unshift({ label: `Suggested: ${n.pick.a.name} · $${n.pick.a.reward}`, detail: n.pitch, run: play(n.pick.a) });
    }
    if (again) items.unshift(...items.splice(items.findIndex((q) => q.label.startsWith('Retry')), 1));
    if (again) items.splice(1, 0, ...skipItems(again.id, () => this.retry()));
    if (!busy) addChoices(items, this.b.offered(), this.d.here(), play, (t, i) => eco.menu(t, i), back);
    const slots = new Set<string>(), won = this.d.list().filter((a) => { const s = this.b.slot(a); if (slots.has(s) || !this.career.medal(s)) return false; slots.add(s); return true; });
    const of = (a: Activity) => this.career.medal(this.b.slot(a))!, count = (m: Medal) => won.filter((a) => of(a) === m).length;
    items.push({ label: `Medals: ${count('gold')} gold · ${count('silver')} silver · ${count('bronze')} bronze`, detail: 'Faster finishes, happier customers and better photos earn gold', disabled: !won.length,
      run: () => eco.menu('Your medals', [...won.map((a) => ({ label: `${medalName(of(a))} · ${a.name}`, detail: 'Play again', disabled: busy || !this.b.unlocked(a), run: play(a) })), back]) });
    const have = GEAR.filter((g) => this.career.owns(g.id)).length;
    items.push({ label: `Gear shop: ${have} of ${GEAR.length} owned`, detail: 'Upgrades for deliveries, fares and dashes', run: () => this.gear(back) });
    for (const app of this.b.apps()) {
      const h = this.b.host, say = (t: string | ((h: PackHost) => string) | undefined) => (typeof t === 'function' ? t(h) : t);
      try {
        if (app.available && !app.available(h)) continue;
        items.push({ label: say(app.label) ?? '', detail: say(app.detail), run: () => { try { app.open(h); } catch (e) { console.error('[activities] app', e); } } });
      } catch (e) { console.warn('[activities] app', e); }
    }
    items.push(...this.nudge.menu(l && (() => { l.age = NEXT_FOR; })));
    items.push({ label: 'Close', run() {} });
    eco.menu(`Level ${r.level} · ${r.title}`, items);
  }

  private gear(back: MenuItem) {
    const { eco, ctx } = this.d, level = this.reputation.level, money = Math.floor(ctx.state.money);
    eco.menu(`Gear shop ($${money})`, [...GEAR.map((g): MenuItem => {
      const own = this.career.owns(g.id), price = gearPrice(g, level), shut = level < g.level;
      return {
        label: own ? `${g.name} — owned` : shut ? `${g.name} — Level ${g.level}` : `${g.name} — $${price}`,
        detail: shut ? `${g.about} · Unlocks at level ${g.level} for $${price}` : g.about,
        disabled: own || shut || money < price,
        run: () => {
          if (this.career.owns(g.id) || !eco.pay(price, g.name)) return;
          this.career.keep(g.id); eco.cue('unlock_reward', 0.7); eco.hud.toast(`${g.name}: ${g.about}`, 3.5);
          this.gear(back);
        },
      };
    }), back]);
  }
}
