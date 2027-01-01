import { voiceOf } from '../../../characters/api.ts';
import { shownGender } from '../../play-story/people.ts';
import type { Ctx } from '../../../../core/types.ts';
import { beHeard } from '../../../hud/njack/heard.ts';
import type { Ped } from '../../../pedestrians/api.ts';
import { notice, ramp } from '../../play-patience/patience.ts';
import { spares } from '../../peaceful-people/rules.ts';
import type { Offence, Person, RealService, Verdict } from '../api.ts';
import type { Install } from '../contract.ts';
import { excuse } from './absence.ts';
import { Chase } from './hard-real-justice/chase.ts';
import { hostOff, speaker } from './lines.ts';
import { Desk } from './police.ts';
import { belongs, Ledger, none, severity, sparring, weigh, type Scene } from './rules.ts';
import { failing, runOf } from './settle.ts';

const TWICE = 0.12;
const FRAY = 3;

interface Pending { o: Offence; t: number; stray: boolean; run: number; gone: boolean }

export class Justice {
  private ctx: Ctx;
  private real: RealService;
  private desk: Desk;
  private chase: Chase;
  private pick: () => number;
  private ledger: Ledger;
  private queue: Pending[] = [];
  private last = new Map<number, { t: number; cause: string }>();
  private run = 0;
  private fray = -99;
  private rival: Person | null = null;
  private voices = new WeakMap<Person, Ped>();
  private told = -99;
  private spoke = -99;

  constructor(ctx: Ctx, real: RealService) {
    this.ctx = ctx; this.real = real;
    this.pick = ctx.rng?.('real-justice') ?? Math.random;
    this.ledger = new Ledger(this.pick);
    this.desk = new Desk(ctx, real);
    this.chase = new Chase(ctx, real);
    const ev = ctx.events;
    ev.on('real:offence', (o) => this.hear(o));
    ev.on('activity:start', () => this.fresh());
    ev.on('activity:end', () => this.fresh());
    ev.on('melee:hit', (e) => {
      const who = e.fighter ? this.desk.cast(e.fighter) : null;
      if (who ? who.role === 'foe' || who.role === 'exempt' : e.by === 'opponent') { this.fray = ctx.time; this.rival = who; }
    });
  }

  private fresh() { this.run++; this.ledger = new Ledger(this.pick); this.last.clear(); this.chase.reset(); }

  private hear(o: Offence) {
    if (spares('offence')) return;
    const s = o.person ?? o.thing;
    if (!s) return;
    const t = this.ctx.time, was = this.last.get(s.id);
    if (was && was.cause === o.cause && t - was.t < TWICE) return;
    this.last.set(s.id, { t, cause: o.cause });
    if (o.person?.role === 'foe' && o.byPlayer) { this.fray = t; this.rival = o.person; }
    const stray = o.cause === 'punch' && !!o.person && o.person.role !== 'foe' && t - this.fray < FRAY && this.apart(o.person);
    this.queue.push({ o, t, stray, run: this.run, gone: !!o.person?.released });
  }

  private apart(p: Person) {
    if (this.rival) return this.rival !== p;
    const f = this.ctx.services.player.melee?.target;
    return !!f && Math.hypot(f.position.x - p.position.x, f.position.z - p.position.z) > 1;
  }

  update(dt: number) {
    this.chase.update();
    if (this.queue.length) for (const q of this.queue.splice(0)) this.settle(q);
  }

  private settle({ o, t, stray, run, gone }: Pending) {
    const s = (o.person ?? o.thing)!;
    let mine = false;
    if (!gone) try { mine = s.opts.judge?.(o) === true; } catch (e) { console.warn('[real] judge', e); }
    if (mine || (run === this.run && !gone && this.chase.forgives(o))) { this.desk.report(o, t, false); return; }

    const now = this.real.activity(), r = runOf(this.ctx);
    const current = run === this.run && !!now && !!o.activity && now.id === o.activity.id;
    const heavy = this.desk.landed(o, t)?.heavy, ride = this.ctx.services.player.vehicle ?? undefined;
    const verdict: Verdict = current && !gone ? this.ledger.judge(o, {
      live: !r || (!r.approach && r.countdown <= 0),
      pays: r ? r.plan.reward + r.bonus + r.paid > 0 || r.plan.steps.some((q) => !!q.pay) : now!.reward > 0,
      stray, heavy, ride, brawl: !!r?.session?.data.brawl, t,
      witness: o.byPlayer && (o.thing?.kind === 'gear' || o.person?.role === 'extra') ? this.witness(o, severity(o, weigh(o, stray, heavy, ride), stray, ride) / 100) : undefined,
    }) : none();
    if (verdict.penalty !== 'none' && this.ledger.by) verdict.by = this.ledger.by;

    const cares = Desk.cares(o) && !(current && sparring(now)) && !(stray && verdict.penalty === 'warn');
    switch (verdict.penalty) {
      case 'fail':
        failing(() => this.real.fail(verdict.why));
        break;
      case 'dock': {
        this.real.dock(verdict.share!);
        const lost = `−${Math.round(verdict.share! * 100)}% pay`;
        if (verdict.by) { this.speak(verdict.by, verdict.why, o, true); this.tell(lost, true); } else this.tell(`${verdict.why} · ${lost}`, true);
        break;
      }
      case 'warn': if (!verdict.by) this.tell(verdict.why, false); else if (o.cause !== 'shove') this.speak(verdict.by, verdict.why, o, false); break;
      case 'none': break;
      default: { const never: never = verdict.penalty; void never; }
    }
    if (o.person) verdict.police = this.desk.report(o, t, cares);
    if (cares && o.person && !belongs(o.person, now)) this.scare(o, o.person);
    this.ctx.events.emit('real:verdict', { offence: o, verdict });
  }

  private witness(o: Offence, loud: number): Scene['witness'] {
    const ride = this.ctx.services.player.vehicle;
    let any = false, by: Person | null = null, seen = 0;
    for (const q of this.real.people) {
      if (q === o.person || !q.alive || q.released || !belongs(q, o.activity)) continue;
      if (q.role !== 'client' && q.role !== 'host' && q.role !== 'ally') continue;
      const aboard = !!ride && q.actor?.vehicle === ride;
      if (!aboard && !q.touchable()) continue;
      any = true;
      const k = aboard ? 1 : Math.abs(q.position.y - o.at.y) > 6 ? 0 : notice(q.position, q.yaw, o.at, ramp(loud, 0.2, 1, 0.2, 0.9));
      if (k > seen) { seen = k; by = q; }
    }
    return any ? { by, seen } : undefined;
  }

  private speak(p: Person, text: string, o: Offence, always: boolean) {
    if (!text || (!always && this.ctx.time - this.spoke < 1.5)) return;
    this.spoke = this.ctx.time;
    let ped = p.ped ?? this.voices.get(p);
    if (!ped) this.voices.set(p, (ped = { id: -1000 - p.id, position: p.position, state: 'npc' }));
    const q = ped.position;
    beHeard(q);
    const hurt = p === o.person && (o.down || o.ko);
    this.ctx.events.emit('ped:say', { text, x: q.x, y: q.y + 1.95, z: q.z, ped, name: speaker(p, o.activity?.kind ?? ''), kind: hurt ? 'pain' : 'annoyed', gender: shownGender(p), voice: voiceOf(shownGender(p), p.look?.seed ?? p.id) });
  }

  private scare(o: Offence, p: Person) {
    if (!p.actor || weigh(o) === 'nudge') return;
    const a = p.actor;
    if (p.released || a.vehicle) return;
    const send = () => { a.say(hostOff(this.pick)); p.remove(); if (!p.released && a.dismiss) void a.dismiss({ run: true }); return true; };
    if (excuse(this.ctx, a, send)) this.tell(`${p.name || 'They'} stormed off. They’ll be back later`, true);
  }

  private tell(text: string, always: boolean) {
    if (!always && this.ctx.time - this.told < 2) return;
    this.told = this.ctx.time;
    this.ctx.services.hud?.toast(text, 3);
  }
}

export const install: Install = (ctx, real) => new Justice(ctx, real);
