import type { ActivityInfo } from '../../api.ts';
import { LIMIT, Patience, Tempers, Voice, moodOf, ramp } from '../../play-patience/patience.ts';
import type { Offence, Person, Thing, Verdict } from '../api.ts';
import * as say from './lines.ts';

export type Weight = 'nudge' | 'light' | 'firm' | 'heavy';

export const HEAVY_PUNCH = 0.8;
export const FALL_FROM = 4.5, HARD_FROM = 11;
export const MOST = 0.5, GEAR_MOST = 0.25;
const GEAR = 0.05;

type Minding = 'client' | 'host' | 'ally' | 'extra';
const FUSE: Record<Minding, number> = { client: 1.5, host: 1.5, ally: 1, extra: 0.8 };
const RATE: Record<Minding, number> = { client: 0.004, host: 0.004, ally: 0.0045, extra: 0.004 };
export const FREE = 42;
const PETTY = 80, SHOVED = 60;
const UNSEEN = 0.5;

export const assault = (o: Offence) => o.cause === 'punch' || o.cause === 'vehicle' || o.cause === 'knock';
export const shove = (o: Offence) => (o.cause as string) === 'shove';

export const none = (): Verdict => ({ penalty: 'none', why: '' });

const light = (v?: Offence['vehicle']) => v?.kind === 'bike' || v?.kind === 'scooter';

export function weigh(o: Offence, stray = false, heavy?: boolean, ride?: Offence['vehicle']): Weight {
  const force = Number.isFinite(o.force) ? o.force : 0.5;
  switch (o.cause as string) {
    case 'vehicle': {
      const v = o.vehicle ?? ride, speed = o.speed ?? v?.speed, s = Math.abs(speed ?? NaN) * (light(v) ? 0.6 : 1);
      if (o.down === false && !o.ko && !(s >= HARD_FROM)) return 'nudge';
      if (!Number.isFinite(s)) return o.ko || force >= 0.8 ? 'heavy' : force < 0.3 && !o.down ? 'nudge' : 'firm';
      return s < FALL_FROM ? 'nudge' : s < HARD_FROM ? 'firm' : 'heavy';
    }
    case 'punch':
      if (stray && !o.ko) return 'nudge';
      return (heavy ?? force >= HEAVY_PUNCH) ? 'heavy' : o.down || o.ko ? 'firm' : 'light';
    case 'knock':
      return o.ko || force >= 0.85 ? 'heavy' : o.down || force >= 0.5 ? 'firm' : 'nudge';
    default: return 'nudge';
  }
}

export function severity(o: Offence, w: Weight, stray = false, ride?: Offence['vehicle']) {
  const force = Number.isFinite(o.force) ? o.force : 0.5;
  if (shove(o)) return ramp(force, 0.2, 1, 8, 16) + (o.down ? 6 : 0);
  if (w === 'heavy') return LIMIT;
  switch (o.cause as string) {
    case 'vehicle': {
      const v = o.vehicle ?? ride, raw = Math.abs(o.speed ?? v?.speed ?? NaN) * (light(v) ? 0.6 : 1);
      const s = Number.isFinite(raw) ? raw : force * 14;
      return w === 'nudge' ? ramp(s, 1, 6, 10, 22) : ramp(s, FALL_FROM, HARD_FROM, 55, 85);
    }
    case 'punch':
      if (stray && w === 'nudge') return ramp(force, 0.3, 0.9, 24, 36);
      return ramp(force, 0.3, 0.6, 32, 42) + (w === 'firm' ? 10 : 0);
    default: return w === 'nudge' ? ramp(force, 0.1, 0.5, 12, 25) : ramp(force, 0.5, 0.85, 50, 75);
  }
}

export const belongs = (s: Person | Thing, run: ActivityInfo | null) => !!run && !!s.activity && (s.activity === run || s.activity.id === run.id);

export const sparring = (a: ActivityInfo | null) => !!a && /sparring|brawl|boxing/.test(a.kind);

export interface Scene {
  live: boolean;
  pays: boolean;
  stray?: boolean;
  heavy?: boolean;
  ride?: Offence['vehicle'];
  brawl?: boolean;
  t?: number;
  witness?: { by: Person | null; seen: number };
}

export class Ledger {
  private crew = new Patience();
  private own = new Tempers<number>();
  private docked = 0;
  private gear = 0;
  private charged = new Map<number, number>();
  private pick: () => number;
  private voice: Voice;
  by: Person | null = null;
  constructor(pick: () => number = Math.random) { this.pick = pick; this.voice = new Voice(pick); }

  judge(o: Offence, scene: Scene): Verdict {
    this.by = null;
    if (!o.byPlayer || !scene.live || sparring(o.activity)) return none();
    if (!assault(o) && !(shove(o) && o.person)) return none();
    if (o.person) return belongs(o.person, o.activity) ? this.person(o, o.person, scene) : none();
    if (o.thing) return belongs(o.thing, o.activity) ? this.thing(o, o.thing, scene) : none();
    return none();
  }

  private cut(share: number, why: string, scene: Scene): Verdict {
    const s = Math.round(Math.min(share, MOST - this.docked) * 100) / 100;
    if (!scene.pays || s <= 0) return { penalty: 'warn', why };
    this.docked += s;
    return { penalty: 'dock', why, share: s };
  }

  private person(o: Offence, p: Person, scene: Scene): Verdict {
    const role = p.role;
    switch (role) {
      case 'foe': case 'exempt': return none();
      case 'client': case 'host': case 'ally': case 'extra': break;
      default: { const never: never = role; void never; return none(); }
    }
    const now = scene.t ?? 0, kind = o.activity!.kind, extra = role === 'extra';
    if (shove(o)) {
      const f = this.own.of(p.id).note(severity(o, 'nudge'), now, 1, SHOVED);
      this.by = p;
      return { penalty: 'warn', why: say.react(p, kind, 'shove', f.mood, this.voice) };
    }
    const w = weigh(o, scene.stray, scene.heavy, scene.ride), boss = role === 'client' || role === 'host';
    const how: say.Slight = o.cause === 'vehicle' ? (w === 'nudge' ? 'bump' : 'car') : scene.stray && w === 'nudge' ? 'stray' : 'blow';
    const petty = how === 'bump';
    const cap = petty ? PETTY : scene.brawl ? LIMIT - 1 : LIMIT;
    const sudden = w === 'heavy' || (boss && w !== 'nudge');
    let cost = sudden ? LIMIT : severity(o, w, scene.stray, scene.ride) * FUSE[role];
    const mine = extra ? this.own.of(p.id) : this.crew, was = mine.strain(now);
    if (!sudden && o.cause === 'punch' && w === 'firm' && was > 10) cost -= 10 * FUSE[role];
    if (how === 'stray') cost *= 1 + was / 40;

    const eye = extra ? scene.witness : undefined, seen = eye ? eye.seen : 1;
    const felt = extra ? mine.note(cost, now, 1, cap) : null;
    const held = this.crew.note(cost, now, UNSEEN + (1 - UNSEEN) * seen, cap);
    if (held.mood === 'done') return { penalty: 'fail', why: say.enough(p, o, sudden, this.pick) };

    const strain = Math.max(held.strain, felt?.strain ?? 0);
    const mood = moodOf(Math.min(LIMIT - 1, Math.max(strain, cost * 1.1)));
    const caller = eye?.by && seen > 0.5 && (o.ko || o.down || mood !== 'easy') ? eye.by : null;
    this.by = caller ?? p;
    const why = caller ? say.saw(caller, kind, this.voice) : say.react(p, kind, how, mood, this.voice);
    const over = held.strain - Math.max(held.before, FREE);
    let share = Math.max(0, over) * RATE[role] * (petty ? 0.6 : 1);
    if (w === 'firm' || w === 'heavy') share = Math.max(share, held.cost * 0.0015);
    if (scene.brawl && sudden) share = 0.15;
    return share >= 0.02 ? this.cut(share, why, scene) : { penalty: 'warn', why };
  }

  private thing(o: Offence, t: Thing, scene: Scene): Verdict {
    if (t.kind !== 'gear' || (o.force < 0.1 && !t.down)) return none();
    const now = scene.t ?? 0, was = this.charged.get(t.id);
    if (was !== undefined && (t.opts.restore === undefined || now - was < Math.max(3, t.opts.restore))) return none();
    this.charged.set(t.id, now);
    const eye = scene.witness, force = Number.isFinite(o.force) ? o.force : 0.5;
    if (eye && eye.seen < 0.2 && force < 0.3) return none();
    const cost = ramp(force, 0.1, 1, GEAR * 0.6, GEAR * 1.4) * (eye ? 0.6 + 0.4 * eye.seen : 1);
    const left = GEAR_MOST - this.gear, share = left - cost < 0.02 ? left : cost;
    if (share < 0.005) return none();
    this.by = eye?.by && eye.seen > 0.4 ? eye.by : null;
    const v = this.cut(share, this.by ? say.minded(this.by, o.activity!.kind, this.voice) : say.toppled(say.what(t), this.pick), scene);
    this.gear += v.share ?? share;
    return v;
  }
}
