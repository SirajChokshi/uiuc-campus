import type { V3 } from '../../../core/physics.ts';
import { fillPronouns, type Gender } from '../../characters/api.ts';
import { fighterGender } from '../voice/fighter.ts';
import type { GameEvents } from '../../../core/types.ts';
import type { Mind } from '../brawl/mind.ts';
import { REACT, WITHIN, ahead, arrival, signalOf, type Signal } from '../bugwalk/signal.ts';
import { Spent, followUp } from '../entry-defend/followup.ts';
import type { Fighter, MeleeService } from '../melee/api.ts';
import { CHAINS, DODGE_CHAIN, GUARD_BACK, clamp, guardCost, type Move, type Tier } from '../melee/rules.ts';

export type Opponent = Fighter & { readonly t?: number; readonly warning?: number; readonly tier?: Tier; readonly move?: Move; readonly damage?: number; readonly size?: number; readonly dist?: number; readonly passive?: boolean; readonly exposed?: number; readonly exposedNow?: boolean; readonly mind?: Pick<Mind, 'profile' | 'read'> | null; readonly answering?: boolean; readonly guarding?: boolean; readonly cover?: number; readonly leeway?: number; readonly fights?: boolean };
export type Bout = MeleeService & { readonly counter?: number; readonly spent?: boolean; readonly raised?: number; readonly fleeing?: boolean; readonly dodgeCd?: number; readonly step?: number; readonly since?: number; readonly chain?: number; sight?(): { sinceDodge: number }; readonly act?: { k: string; t?: number; impact?: number; struck?: boolean; counter?: boolean; lag?: number; len?: number; m?: Move } };

export type Control = 'attack' | 'jump' | 'back' | 'sprint';
export type Tone = 'good' | 'gold' | 'guard' | 'warn' | 'bad';

export interface Call { text: string; note: string; tone: Tone; age: number; life: number; rank: number; big: boolean; at: V3;   mine: boolean }

export interface Threat {
  who: Opponent;
  left: number; lead: number;
  window: number;
  close: number;
  now: boolean; heavy: boolean;
  safe: boolean;
  hold?: boolean;
  shut?: boolean;
}
export interface Opening { who: Opponent; left: number; share: number }
export interface Guard { share: number;   cost: number; breaks: boolean; spent: boolean; up: boolean; alpha: number }

export type Lesson = 'punch' | 'dodge' | 'counter' | 'block' | 'heavy' | 'clinch' | 'leave';
export const LESSONS: Record<Lesson, number> = { punch: 2, dodge: 2, counter: 1, block: 1, heavy: 1, clinch: 1, leave: 1 };
const ORDER = Object.keys(LESSONS) as Lesson[];
export const CARD_FIGHTS = 4;
export const FLAG = 'controls.fight';

export class Coach {
  private done = new Map<Lesson, number>();
  fights = 0;
  constructor(saved?: unknown) {
    if (typeof saved !== 'string') return;
    for (const part of saved.split(',')) {
      const [k, v] = part.split(':'), n = Math.max(0, Math.floor(Number(v)) || 0);
      if (k === 'fights') this.fights = n;
      else if (ORDER.includes(k as Lesson)) this.done.set(k as Lesson, Math.min(n, LESSONS[k as Lesson]));
    }
  }
  knows(l: Lesson) { return (this.done.get(l) ?? 0) >= LESSONS[l]; }
  did(l: Lesson) {
    if (this.knows(l)) return false;
    this.done.set(l, (this.done.get(l) ?? 0) + 1);
    return true;
  }
  get learning() { return !this.knows('dodge') || !this.knows('counter'); }
  get card() { return this.fights < CARD_FIGHTS && ORDER.some((l) => l !== 'leave' && l !== 'clinch' && !this.knows(l)); }
  get rows(): readonly Lesson[] { return ORDER; }
  save() { return [...ORDER.filter((l) => this.done.get(l)).map((l) => `${l}:${this.done.get(l)}`), `fights:${this.fights}`].join(','); }
}

export { REACT };
const BUFFERED = 0.2;
const WISE = 5;
const ADVICE: Record<string, string> = {
  scrapper: 'Dodge {his} flurry, then hit back',
  bruiser: 'Wait out {his} slow swing, then dodge',
  shell: 'Break {his} guard with a heavy punch',
  slick: 'Stop swinging. Dodge and counter',
  thief: 'Watch for fakes, then dodge and counter',
};
const WAIT = 'Wait for {his} swing, then dodge';

const num = (v: unknown, d: number) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
const standing = (f: Fighter) => f.health > 0 && f.state !== 'down' && f.state !== 'out' && f.state !== 'rising';

export function markOf(f: Opponent | null | undefined): Signal {
  if (!f) return null;
  const own = f.tier ? signalOf({ tier: f.tier, state: f.state, exposedNow: !!f.exposedNow }) : null;
  if (own) return own;
  if (f.state === 'windup') return 'warn';
  return f.exposedNow && standing(f) ? 'open' : null;
}
const spot = (p: V3): V3 => ({ x: p.x, y: p.y, z: p.z });

export class FightRead {
  threat: Threat | null = null;
  after: { who: Opponent; close: number } | null = null;
  private used = new Spent();
  opening: Opening | null = null;
  call: Call | null = null;
  guard: Guard = { share: 1, cost: 0, breaks: false, spent: false, up: false, alpha: 0 };
  card = 0;
  next: Lesson | null = null;
  on = false;
  facing: Opponent | null = null;
  coach: Coach;
  dirty = false;
  private remind = 0;
  private time = 0;
  private dodged = -9; private hurtAt = -9; private late = false;
  private winds = new Map<Fighter, { at: number; lead: number }>();
  private open = 0; private span = 1; private opener: Opponent | null = null;
  private tired = 0; private broken = false; private held = 0;
  private bout = 0; private fought = false; private gap = 0; private trouble = 0;
  private guarded = 0;
  private smashed = new WeakMap<Fighter, number>();
  private told = 0; private winded = false;
  private fight: Bout;
  private me: V3;

  constructor(bout: Bout, me: V3, coach = new Coach()) { this.fight = bout; this.me = me; this.coach = coach; }

  get backsOff() { return typeof this.fight.fleeing === 'boolean'; }

  get keen() { return !!this.facing?.mind; }

  get busy() { return this.on || !!this.call || !!this.threat || this.card > 0 || this.guard.alpha > 0 || this.fought; }

  genderOf: (f: Fighter) => Gender = (f) => fighterGender(undefined, f);
  private of(f: Fighter | null | undefined, t: string) { return f ? fillPronouns(t, this.genderOf(f)) : t.replace('{his}', 'their'); }
  private learn(l: Lesson) { if (this.coach.did(l)) this.dirty = true; }
  private say(text: string, tone: Tone, at: V3, o: Partial<Call> = {}) {
    const c: Call = { text, note: '', tone, age: 0, life: 1.1, rank: 1, big: false, at: spot(at), mine: false, ...o };
    if (c.note && c.rank < 4) c.life = Math.max(c.life, 1.9);
    if (this.call && this.call.rank > c.rank && this.call.age < 0.5) return;
    this.call = c;
  }
  private tip(note: string, always = false, f = this.facing) { return always || this.coach.learning ? this.of(f, note) : ''; }

  private advice(f: Opponent | undefined) {
    if (this.guarded % 3 !== 1) return '';
    const m = f?.mind;
    if (!m) return this.tip(WAIT, false, f ?? this.facing);
    if (m.read.mash > 0.6 && this.guarded > 3) return this.tip("Mashing won't work. Dodge, then counter", this.told++ < 2);
    let a = ADVICE[m.profile.style] ?? WAIT;
    if (m.profile.style === 'shell' && this.wise(f!)) a = WAIT;
    return this.tip(a, false, f ?? this.facing);
  }
  private wise(f: Fighter) { return this.time - (this.smashed.get(f) ?? -99) < WISE; }

  windup(e: GameEvents['melee:windup']) { this.winds.set(e.fighter, { at: this.time, lead: e.seconds }); this.late = false; }
  slip(e: GameEvents['melee:slip']) {
    this.trouble++; this.guarded++;
    this.say('Slipped', 'guard', e.fighter.position, { note: this.advice(e.fighter) });
  }
  swing(e: GameEvents['melee:swing']) {
    if (e.by !== 'player') return;
    this.open = 0;
    if (e.move === 'haymaker' && e.fighter) this.learn('heavy');
  }
  dodge() {
    this.dodged = this.time; this.used.began();
    if (this.keen && this.fight.hostile.some((f) => f.state === 'windup')) return;
    if (this.time - this.hurtAt < 0.5 && !this.late) { this.late = true; this.say('Too late', 'warn', this.me, { mine: true, rank: 2, note: this.tip(this.when) }); }
  }
  evade(e: GameEvents['melee:evade']) {
    this.learn('dodge'); this.trouble = 0; this.remind = 0;
    this.dodged = -9; this.used.worked();
    this.offer(e.fighter, e.clean ? 1.3 : 1.0);
    this.say(e.clean ? 'Clean dodge' : 'Dodged', 'good', this.me, { mine: true, rank: 2, life: 0.9 });
  }
  private get when() { return this.keen ? 'Dodge as {his} blow comes in' : 'Dodge when {his} mark appears'; }
  private offer(f: Fighter | undefined, s: number) { this.opener = f ?? null; this.open = this.span = s; }

  hit(e: GameEvents['melee:hit']) {
    const f = e.fighter as Opponent | undefined;
    if (!f) return;
    const at = f.position;
    if (e.by === 'player') {
      if (e.outcome === 'blocked') {
        this.trouble++; this.guarded++;
        this.say('Guarded', 'guard', at, { note: this.advice(f) });
        return;
      }
      this.learn('punch');
      if (e.counter) { this.learn('counter'); this.trouble = 0; }
      if (e.brokeGuard) this.smashed.set(f, this.time);
      if (e.outcome === 'ko') this.say('Knockout', 'gold', at, { big: true, rank: 4, life: 1.6, note: e.counter ? 'Finished with a counter' : '' });
      else if (e.outcome === 'knockdown') this.say(e.counter ? 'Counter knockdown' : 'Knockdown', 'gold', at, { big: true, rank: 3, life: 1.2 });
      else if (e.counter) this.say('Counter!', 'good', at, { big: true, rank: 3, life: 0.9 });
      else if (e.brokeGuard) this.say('Guard smashed', 'good', at, { big: true, rank: 3, life: 0.9 });
      return;
    }
    this.tired = e.outcome === 'blocked' || e.guardBroken ? 2.5 : this.tired;
    if (e.outcome === 'blocked') {
      this.learn('block');
      const live = this.fight.counter, riposte = typeof live === 'number' ? live > 0 : this.held < 1.1;
      if (riposte) { this.offer(f, 0.8); this.say('Parried', 'guard', this.me, { mine: true, rank: 2, life: 0.9 }); }
      else this.say('Blocked', 'guard', this.me, { mine: true, life: 0.8, note: f.mind && ++this.guarded % 3 === 1 ? this.tip('Raise your guard just before the blow to counter') : '' });
      return;
    }
    this.open = 0; this.hurtAt = this.time; this.late = false; this.trouble++;
    if (e.guardBroken) { this.broken = true; this.say('Guard broken', 'bad', this.me, { mine: true, rank: 3, big: true, note: 'Catch your breath and dodge' }); return; }
    const early = f.mind ? this.sinceDodge : this.time - this.dodged, w = num(f.tier?.window, 0.43);
    if (early > w * 0.95 && early < 1.1 && !this.used.on) {
      this.late = true;
      const note = !f.mind ? 'Wait a moment after {his} mark appears' : early > num(f.warning, 0.5) ? 'Save your dodge for {his} swing' : 'Dodge just before the blow lands';
      this.say('Too early', 'warn', this.me, { mine: true, rank: 2, note: this.tip(note, false, f) });
    }
    else if (!this.coach.knows('dodge') && this.trouble % 3 === 2) this.say('Try a dodge', 'warn', this.me, { mine: true, note: this.of(f, f.mind ? 'Dodge as {his} blow comes in' : 'Dodge when {his} mark appears') });
  }

  end(e: GameEvents['melee:end']) {
    this.winds.delete(e.fighter);
    if (this.opener === e.fighter) this.open = 0;
    if (e.reason === 'escaped') { this.learn('leave'); if (this.fought && !this.fight.hostile.length) this.say('Got away', 'good', this.me, { mine: true, rank: 2, life: 1.3 }); }
  }

  clear() {
    this.after = null; this.threat = this.opening = this.call = this.facing = this.opener = null;
    this.winds.clear(); this.open = this.card = this.remind = this.tired = this.guard.alpha = 0;
    this.on = this.broken = this.winded = false; this.trouble = 0;
    this.finish();
  }
  private finish() {
    if (this.fought && this.bout > 3 && this.coach.fights < CARD_FIGHTS) { this.coach.fights++; this.dirty = true; }
    this.fought = false; this.bout = 0; this.gap = 0; this.trouble = 0; this.remind = 0; this.guarded = 0; this.told = 0;
  }

  private get sinceDodge() { return num(this.fight.sight?.().sinceDodge, this.time - this.dodged); }

  private reach(f: Opponent) {
    const B = this.fight, a = B.act, st = num(B.step, 0);
    let wait = 0;
    if (a?.k === 'swing' && a.m) wait = Math.max(0, num(a.impact, 0) + (a.m.chain - a.m.impact) + num(a.lag, 0) - num(a.t, 0));
    else if (a?.k === 'dodge') wait = Math.max(0, DODGE_CHAIN * 0.75 - num(a.t, 0));
    else if (a?.k === 'hurt') wait = Math.max(0, num(a.len, 0) * 0.75 - num(a.t, 0));
    const going = (a?.k === 'swing' || num(B.since, 9) + wait < 0.55) && st > 0 && st < 3;
    const m = going ? CHAINS[num(B.chain, 0)]?.[st] : undefined;
    return wait + arrival(num(f.dist, 1.2), (m?.impact ?? 0.17) + 0.03);
  }

  update(dt: number, stamina: number, hints = true) {
    this.time += dt;
    const B = this.fight, target = B.target as Opponent | null;
    if (this.on && !target && B.fleeing) { this.learn('leave'); this.say('Breaking away', 'guard', this.me, { mine: true, rank: 2, life: 1.2 }); }
    this.on = !!target;
    if (target) { this.facing = target; this.fought = true; this.bout += dt; this.gap = 0; }
    else if (this.fought && (this.gap += dt) > 4) this.finish();

    if (this.call && (this.call.age += dt) > this.call.life) this.call = null;

    let t: Threat | null = null;
    for (const f of B.hostile as readonly Opponent[]) {
      if (markOf(f) !== 'warn') continue;
      const w = this.winds.get(f), lead = Math.max(0.1, num(f.warning, w?.lead ?? 0.5));
      const left = Math.max(0, lead - num(f.t, w ? this.time - w.at : 0));
      if (num(f.dist, Math.hypot(f.position.x - this.me.x, f.position.z - this.me.z)) > 5 || (t && t.left <= left)) continue;
      const window = num(f.tier?.window, 0.43), since = f.mind ? this.sinceDodge : this.time - this.dodged;
      t = { who: f, left, lead, window, close: clamp(1 - left / lead, 0, 1), now: left <= window + REACT, heavy: !!f.move?.heavy, safe: since + left <= window };
      if (f.mind) {
        const cool = Math.max(0, num(B.dodgeCd, 0)), from = Math.min(window, left - Math.max(0, cool - BUFFERED)), head = ahead(window);
        t.shut = !t.safe && cool >= left - 0.02;
        t.now = !t.shut && left <= from + head;
        t.hold = !t.now && !t.shut && lead > window + head + 0.15;
      }
    }
    this.threat = t; this.after = followUp(B.hostile as readonly Opponent[], t);

    this.open -= dt;
    const counter = Math.max(0, num(B.counter, this.open));
    const who = this.opener && counter > 0 ? this.opener : target;
    let left = who ? Math.max(counter, markOf(who) === 'open' ? num(who.exposed, 0) : 0) : 0;
    if (who?.mind && left > 0) {
      const far = num(who.dist, Math.hypot(who.position.x - this.me.x, who.position.z - this.me.z));
      const a = B.act, need = this.reach(who);
      let open = markOf(who) === 'open' ? num(who.exposed, 0) : 0;
      if (a?.k === 'swing' && !a.struck) {
        const fly = Math.max(0, num(a.impact, 0) - num(a.t, 0));
        if (a.counter || open > fly) open = Math.max(open, fly + 0.65);
      }
      open -= need;
      left = far > WITHIN || who.answering ? 0 : Math.max(counter, open, 0);
    }
    if (left > this.span || (!this.opening && left > 0)) this.span = left;
    this.opening = left > 0 && who && target && standing(who) && !t ? { who, left, share: clamp(left / this.span, 0, 1) } : null;

    const G = this.guard, up = B.action === 'block';
    this.held = up ? this.held + dt : B.action === 'dodge' ? this.held : 0;
    if (this.broken && stamina >= GUARD_BACK) this.broken = false;
    const spent = B.spent ?? this.broken;
    if (up || spent) this.tired = Math.max(this.tired, 1.5); else this.tired -= dt;
    let cost = 0, breaks = false;
    if (up && t?.who.tier && t.who.move) {
      const c = guardCost(stamina, t.who.tier, t.who.move, num(t.who.damage, 6) * t.who.move.damage, num(B.raised, this.held));
      cost = c.cost / 100; breaks = c.broke;
    }
    G.up = up; G.spent = spent; G.cost = cost; G.breaks = breaks;
    G.share = clamp(stamina / 100, 0, 1);
    const show = this.on && this.tired > 0 && (up || spent || stamina < 99);
    G.alpha = clamp(G.alpha + dt * (show ? 8 : -3), 0, 1);

    this.next = t ? (up ? 'block' : 'dodge') : this.opening ? 'counter' : up ? 'heavy' : null;
    if (target?.mind) {
      if (t && !up && t.shut) this.next = spent ? null : 'block';
      else if (!t && !this.opening && up && !this.breakable(target)) this.next = null;
      if (stamina < 20 && !this.winded && !spent && !t && !this.call) { this.winded = true; this.say('Out of breath', 'warn', this.me, { mine: true, note: this.tip('They press when you tire. Be ready to dodge') }); }
      else if (stamina > 40) this.winded = false;
    }

    if (this.trouble >= 4 && !this.coach.card) { this.remind = 6; this.trouble = 0; }
    this.remind -= dt;
    const card = hints && this.on && (this.coach.card || this.remind > 0) && !(target?.passive && !B.hostile.some((f) => !(f as Opponent).passive));
    this.card = clamp(this.card + dt * (card ? 4 : -3), 0, 1);
  }

  private breakable(f: Opponent) {
    return f.fights !== false && !f.answering && !this.wise(f) && (!!f.guarding || num(f.cover, 0) > 0 || num(f.leeway, 3) < 1);
  }
}
