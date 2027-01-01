import { peacefulStarts } from '../../player/peaceful-start/start.ts';
import type { Muster, Recruit } from '../../player/fray/gangjoin.ts';
import type { Agent } from '../agent.ts';
import type { SayKind } from '../api.ts';
import { brawling } from '../melee/brawls.ts';
import { parleyOf } from '../ntrap/parley.ts';
import { calm, far, type Crowd } from '../reactions/crowd.ts';
import { fresh } from '../reactions/lines.ts';
import { mindOf, type Act, type Traits } from '../reactions/mind.ts';
import { clamp } from '../util.ts';
import type { Friends } from './friends.ts';
import { companion, companyNear, draws, follows, looking, outsider, revelry, type Company } from './onlookers.ts';
import { standDown } from './truce.ts';

export const CALLS = {
  friend: ['Hey! Get off my friend!', 'You want a fight? You got one!', 'I\'m in! Back off!', 'Nobody touches my friends!'],
  stranger: ['Alright, I\'m stepping in!', 'That\'s enough! I\'m stopping this!', 'Somebody has to stop you!'],
  crew: ['I\'ve got your back!', 'Count me in too!', 'You picked the wrong crowd!'],
  shaken: ['Whoa... did you see that?', 'Uh, maybe we should go...', 'This was a bad idea.'],
  back: ['Okay, okay, we\'re done!', 'Easy! We\'re backing off!', 'Forget it, we\'re out.'],
  run: ['Run! Get out of here!', 'Nope, I\'m out of here!', 'Go, go, go!'],
} satisfies Record<string, string[]>;
type Shout = keyof typeof CALLS;

export function pilesIn(t: Traits, n: number) {
  if (t.courage < 0.3) return 0;
  const k = clamp(t.courage + t.temper - 0.35, 0, 0.9);
  return n ? Math.max(k, 0.6) : k;
}
export const wades = (t: Traits) => peacefulStarts() && t.courage > 0.7 && t.courage + t.temper > 1.25;

const DRAWS = 0.15, DRAGS = 8;
const OFFICER = 20;

declare module '../reactions/crowd.ts' { interface Crowd {   muster?: Muster } }

interface Coming { a: Agent; act: Act; friend: boolean; at: number }

export class Call {
  private c: Crowd; private F: Friends;
  private queue: { a: Agent; at: number; crew?: boolean }[] = [];
  private coming: Coming[] = [];
  private asked = new Set<Agent>();
  private company: Company = new Map();
  private due = 0; private strangers = 0;
  private stirred = false; private revel = 0; private seek = 0;
  private spoke = -100; private cried = false;
  constructor(c: Crowd, F: Friends) { this.c = c; this.F = F; c.muster = this; }

  private get open() {
    const c = this.c, L = c.sim.wanted;
    if (!c.f.onFoot || c.f.inside || c.out.busy?.() || L >= 3) return false;
    return !L || !c.f.others?.some((o) => far(o.position, c.f.x, c.f.z) < OFFICER);
  }
  private able(a: Agent) {
    const c = this.c, m = mindOf(a);
    return a.alive && !a.npc && !a.hits && !a.passage && !m.rider && !brawling(a) && calm(a.state) && a.state !== 'sit' && a.state !== 'cross'
      && (!!m.act?.loose || c.mobile(a)) && Math.abs(a.position.y - c.f.y) < 1.8;
  }

  begin() { this.queue = []; this.coming = []; this.asked.clear(); this.cried = this.stirred = false; this.company = companyNear(this.c); this.strangers = this.c.rng() < DRAWS ? 2 : 0; this.due = DRAGS + this.c.r(0, 4); }

  rally(who: Recruit) {
    const a = who as Agent, c = this.c;
    this.asked.add(a);
    if (!this.open || !peacefulStarts()) return;
    const heat = (b: Agent) => mindOf(b).courage + mindOf(b).temper;
    let n = 0;
    for (const b of this.F.beside(a).sort((u, v) => heat(v) - heat(u))) {
      if (this.asked.has(b)) continue;
      this.asked.add(b);
      if (c.rng() >= pilesIn(mindOf(b), n)) continue;
      this.queue.push({ a: b, at: c.now + (n ? 0.4 + n * 0.8 : 0.15) + c.r(0, 0.4) });
      n++;
    }
  }

  private stir(a: Agent) {
    const c = this.c;
    this.stirred = true;
    this.revel = revelry(c, a);
    this.strangers = c.rng() < draws(this.revel) ? 1 : 0;
    this.seek = c.now + c.r(1, 2.5);
  }

  tick(age: number, room: number) {
    const c = this.c;
    if (!peacefulStarts()) { this.halt(); return 0; }
    this.coming = this.coming.filter((k) => k.a.alive && k.a.mind?.act === k.act);
    for (const k of this.coming) {
      if (k.act.phase === 0 && c.now - k.at > 0.3 && far(k.a.position, c.f.x, c.f.z) < 5 && !c.sim.obs.crossesWall(k.a.position.x, k.a.position.z, c.f.x, c.f.z)) { k.act.go = null; c.next(k.act, 1.3); k.act.t = 1; }
      else if (k.act.phase === 1 && k.act.t < 0.8) k.act.t = 0.8;
      k.act.len = Math.max(k.act.len, k.act.t + 1);
      if (c.now - k.at > 9) { mindOf(k.a).cool = c.now + 30; c.end(k.a); }
    }
    if (!this.open) { this.halt(); standDown(c); return 0; }
    room -= this.coming.length;
    while (this.queue.length && c.now >= this.queue[0].at) {
      const { a, crew } = this.queue.shift()!;
      if (room <= 0 || !this.able(a)) continue;
      if (crew) { if (looking(c, a) && this.send(a, false, 'crew')) room--; continue; }
      if (this.F.claims(a) && this.send(a, true)) { room--; if (!this.stirred) this.stir(a); }
    }
    if (this.stirred) {
      if (this.strangers > 0 && c.now >= this.seek && !this.queue.length) {
        this.seek = c.now + 0.75;
        if (room < 2) this.strangers = 0;
        else this.draw();
      }
    } else if (this.strangers > 0 && age > this.due && room > 0) {
      this.due = age + 1.5;
      const b = this.stranger();
      if (b && this.send(b, false)) { this.strangers = c.rng() < 0.4 ? this.strangers - 1 : 0; this.due = age + 6; }
    }
    return this.coming.length;
  }

  private draw() {
    const c = this.c, may = (a: Agent) => !this.asked.has(a) && this.able(a);
    const b = outsider(c, this.revel, this.company, may);
    if (!b) return;
    const pal = c.rng() < follows(this.revel) ? companion(c, b, this.company, may) : null;
    if (!this.send(b, false)) return;
    this.strangers = 0;
    if (pal) { this.asked.add(pal); this.queue.push({ a: pal, at: c.now + c.r(0.6, 1.2), crew: true }); }
  }

  private stranger() {
    const c = this.c, me = c.f;
    let best: Agent | null = null, top = 0;
    for (const a of c.people(me.x, me.z, 14)) {
      if (a.npc || this.asked.has(a)) continue;
      const m = mindOf(a), k = m.act?.kind;
      if (!wades(m) || a.timid || m.errand?.hurry) continue;
      if (k ? k !== 'gape' && k !== 'film' && k !== 'gawk' : !c.free(a)) continue;
      if (!this.able(a) || c.sim.obs.crossesWall(a.position.x, a.position.z, me.x, me.z)) continue;
      const s = m.courage + m.temper - far(a.position, me.x, me.z) * 0.03;
      if (s > top) { top = s; best = a; }
    }
    return best;
  }

  private send(a: Agent, friend: boolean, what: Shout = friend ? 'friend' : 'stranger') {
    const c = this.c;
    this.asked.add(a);
    const go = () => { const act = c.start(a, 'intervene', 8, 'angry', { loose: true }); if (act) act.n = 1; return act; };
    const act = friend ? this.F.enlist(a, go) : go();
    if (!act) return false;
    this.coming.push({ a, act, friend, at: c.now });
    this.say(a, what, 'annoyed', 2);
    return true;
  }

  halt() {
    const c = this.c;
    this.queue = [];
    if (!this.coming.length) return;
    this.coming = [];
    standDown(c);
  }

  private say(a: Agent, what: Shout, kind: SayKind, gap = 1.5) {
    const c = this.c;
    if (c.now - this.spoke < gap) return;
    this.spoke = c.now;
    a.lastSaid = c.now; c.floor(a, 2.6); c.host.quiet(3);
    const text = fresh(c.rng, CALLS[what]);
    if (c.out.shout) c.out.shout(a, text, kind); else c.sim.say(a, text, kind);
  }

  shaken(who: Recruit) { this.say(who as Agent, 'shaken', 'panic', 4); }

  nerve(who: Recruit) { const m = mindOf(who as Agent); return (m.courage * 2 + m.temper) / 3; }

  yields(who: Recruit) { parleyOf(this.c)?.yield(who as Agent); }

  quit(who: Recruit, run: boolean) {
    const a = who as Agent, c = this.c, me = c.f;
    if (!a.alive || brawling(a)) return;
    mindOf(a).cool = c.now + 60;
    this.F.letGo(a);
    if (!this.cried) { this.cried = true; this.say(a, run ? 'run' : 'back', 'panic', 0); }
    if (run || !parleyOf(c)?.withdraw(a)) c.flee(a, me.x, me.z, 7);
  }
}
