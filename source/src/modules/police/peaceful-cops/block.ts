import type { Ctx } from '../../../core/types.ts';
import { AirSupport } from '../air/support.ts';
import { Lunge } from '../bugactors/lunge.ts';
import { Overruns } from '../bugdrive/overrun.ts';
import { Manhunt } from '../bugenter/manhunt.ts';
import { Intercepts } from '../bugtraffic/intercepts.ts';
import { Roadblocks } from '../bugtraffic/roadblocks.ts';
import { IndoorTargets } from '../entry-attack/indoortargets.ts';
import { Doors } from '../footcops/doors.ts';
import { Halls } from '../footcops/halls.ts';
import { FootCops } from '../footcops/index.ts';
import { Lending } from '../footcops/lending.ts';
import { Scuffle } from '../footcops/scuffle.ts';
import { Standoff } from '../footcops/standoff.ts';
import { Team } from '../nchase2/team.ts';
import { BikePatrol } from '../ncol4/patrol.ts';
import { Scenes } from '../nfence/scene.ts';
import { Arrest } from '../njack/arrest.ts';
import { Arrests } from '../njack/stage.ts';
import { Wrench } from '../njack/wrench.ts';
import { Callout } from '../npolice/callout.ts';
import { GiveUp } from '../npolice/giveup.ts';
import { Riders } from '../npolice/riders.ts';
import { Sweep } from '../npolice/sweep.ts';
import { Ladder, Temper } from '../npolice/temper.ts';
import { Vandal } from '../npolice/vandal.ts';
import { Witnesses } from '../npolice/witness.ts';
import { Cordon } from '../nreact/cordon.ts';
import { Wind } from '../nreact/wind.ts';
import { Hunt } from '../nstairs/hunt.ts';
import { Outrun } from '../people-police/outrun.ts';
import { Rulings } from '../people-quest1/ruling.ts';
import { Hiding } from '../people-search/hide.ts';
import { Nearby } from '../people-search/nearby.ts';
import { Party } from '../people-search/party.ts';
import { Hub, hubOf } from '../pursuit/hub.ts';
import { Box } from '../tactics/box.ts';
import { Bumper } from '../tactics/bumps.ts';
import { Cutoff } from '../tactics/cutoff.ts';
import { Tackle } from '../tactics/footwork.ts';
import { Indoors } from '../tactics/indoors.ts';
import { Pacer } from '../tactics/pacer.ts';
import { Squad } from '../tactics/runners.ts';
import { Tactics } from '../tactics/tactics.ts';
import { ridersPoliceBorrow } from '../peaceful-borrow/borrow.ts';
import { deaf } from './ears.ts';
import { after, hold, off, refuse, upright, type Bag } from './seal.ts';

const no = undefined;

const HUB: Record<string, unknown> = {
    track: no, sees: false, shown: 0, drives: false, searchGoal: null, claim: false, credit: no, loosen: no, lose: no, tip: no, spot: no,
    disguise: no, help: no, warn: no, toast: no, teach: false, radio: no, speak: no, cue: no,
};

export const CLOSED: [string, { prototype: object }, Record<string, unknown>][] = [
  ['scuffle', Scuffle, { attacked: false, holds: false, update: no, grip: -1, floor: false, lend: false, offense: no, land: no, act: no, muster: no, backup: no, step: no, shove: no, shout: no, set: no }],
  ['lending', Lending, { listen: no, lend: false, update: no, fallBack: no, win: no }],
  ['indoors', Indoors, { brawlers: [], near: 0, entry: null, enter: no, hold: no, steer: no, update: no }],
  ['halls', Halls, { search: no, update: no, entry: null, steer: false, rouse: no, watch: no }],
  ['hunt', Hunt, { entry: null, mark: no, lose: no, find: no, update: no, report: no, steer: false }],
  ['doors', Doors, { track: no, judge: 'hide', begin: no, over: false, fill: 0 }],
  ['indoorTargets', IndoorTargets, { update: no, open: no }],
  ['callout', Callout, { report: null, left: no }],
  ['footCops', FootCops, { track: no, enlist: no, grip: null }],
  ['standoff', Standoff, { track: no, choose: no, move: false }],
  ['lunge', Lunge, { show: no, miss: false, carry: false }],
  ['tackle', Tackle, { update: no }],
  ['arrest', Arrest, { begin: false, stage: false, haul: false, send: no, lay: false, skip: no, update: false, cuff: no, act: no, setOff: no, escort: no, move: false, farewell: no }],
  ['arrests', Arrests, { begin: no, banner: no, hold: false, move: false }],
  ['wrench', Wrench, { update: no, recruit: no, work: no, move: false }],
  ['witnesses', Witnesses, { noticed: false, report: no, dial: no, update: no, finish: no, flush: no, deliver: no, send: no }],
  ['vandal', Vandal, { broke: no }],
  ['rulings', Rulings, { hold: false, update: no, settle: no }],
  ['riders', Riders, { struck: null }],
  ['temper', Temper, { update: no, pace: no, say: no, crash: no, offend: no }],
  ['ladder', Ladder, { offend: no, add: no, tick: null }],
  ['nearby', Nearby, { rammed: false, witnessed: false, watch: no, begin: no, pullUp: no, look: false, join: no, relieve: no, adopt: null }],
  ['roadblocks', Roadblocks, { update: no, set: false, build: false, man: no, announce: no, hold: false, guard: false }],
  ['scenes', Scenes, { backup: null, arrive: false, begin: no, holds: false, leave: false, send: no }],
  ['manhunt', Manhunt, { drive: false, begin: no }],
  ['air', AirSupport, { update: no, tell: no }],
  ['bikes', BikePatrol, { start: no, update: no, track: no, report: no, send: no, enlist: null, carry: false, hit: no, voice: false }],
  ['outrun', Outrun, { track: no, carry: false }],
  ['party', Party, { update: no, begin: no, send: no, setOff: no, next: null }],
  ['hiding', Hiding, { update: no }],
  ['sweep', Sweep, { next: null, arrive: 0, guarding: false, pose: null }],
  ['pacer', Pacer, { take: no, lead: no, pick: false, drive: false, run: no }],
  ['cutoff', Cutoff, { update: no, aim: null, post: no, hold: no }],
  ['bumper', Bumper, { update: no, start: false, drive: false }],
  ['box', Box, { start: false, update: Infinity, drive: false }],
  ['team', Team, { tick: no, pick: false, drive: false }],
  ['intercepts', Intercepts, { update: no, arrive: null, steer: false }],
  ['overruns', Overruns, { start: no, update: no, drive: false }],
  ['squad', Squad, { update: no, aim: null, sweep: null }],
  ['cordon', Cordon, { update: no, aim: null, relieve: no }],
  ['wind', Wind, { update: no, moved: no }],
  ['giveUp', GiveUp, { offence: no, update: no, begin: no, resume: no, hold: false }],
  ['hub', Hub, HUB],
  ['tactics', Tactics, {
    startChase: no, admit: false, begin: no, busted: no, disguise: false, describeOnly: no, shakeOff: no, dropTrail: no, boarded: no, hold: no,
    say: no, speak: no, voice: false, blocked: no, chatter: no, track: no, trace: false, report: no, run: no, aimFoot: null, scramble: no,
    breakAway: no, jink: no, tackled: no, grip: 0, carry: false, winded: no, searchSpot: null, muster: false, followIn: false, callIn: no,
    emerged: no, indoorFill: 0, press: no, provoke: no, credit: no, slipAway: no, drive: no, announce: null, aim: null, winding: no, bump: no,
    dodged: no, steer: false, reinforce: null, late: false, recycle: no, toast: no, teach: false, cue: no, rumble: no,
  }],
];

const LAYER = { update: no, lost: no, found: no, steer: false, aim: null, searchGoal: null, tune: no, aimFoot: null, searchSpot: null, guess: null };

export function closePolice() {
  if (!off()) return;
  for (const [tag, C, list] of CLOSED) refuse(C.prototype, list, tag);
  after(Scuffle.prototype, 'of', (b) => upright(b, 'scuffle.of'));
  after(Indoors.prototype, 'lend', (b) => upright(b, 'indoors.lend'));
  after(Lending.prototype, 'bodyOf', (_b, a) => upright(a[0], 'lending.bodyOf'));
}

export function peacefulForce<F>(ctx: Ctx, build: () => F): F {
  if (!off()) return build();
  closePolice();
  const f = deaf(ctx, build) as Bag;
  closeForce(f);
  return f as F;
}

export function peacefulStart(ctx: Ctx, f: object, start: () => void) {
  if (!off()) { start(); return; }
  deaf(ctx, start, () => f as Bag);
  closeForce(f as Bag);
  tending = ridersPoliceBorrow(ctx, f);
}

function closeForce(f: Bag) {
  const t = f.tac;
  const seen = new Set<object>();
  const walk = (o: Bag | null | undefined, depth: number) => {
    if (!o || typeof o !== 'object' || seen.has(o) || o.isObject3D || o === f || o === f.ctx) return;
    seen.add(o);
    for (const [tag, C, list] of CLOSED) if (o instanceof (C as unknown as new () => object)) refuse(o, list, tag);
    if (depth && Object.getPrototypeOf(o) !== Object.prototype) for (const k of Object.keys(o)) walk((o as Bag)[k], depth - 1);
  };
  walk(t, 3);
  for (const k of ['callers', 'blocks', 'arrests', 'nearby', 'riders', 'wrench', 'air']) walk(f[k], 1);
  if (t) {
    hold(t, { inside: null, pinned: false, clinging: false, tackler: null, jolt: null, queue: null }, 'tactics');
    if (t.tackle) {
      refuse(t.tackle.ev, { wind: no, hit: no, miss: no }, 'tackle.ev');
      hold(t.tackle, { now: null }, 'tackle');
    }
    if (t.cutoff) refuse(t.cutoff.lead, { on: false, arrive: null }, 'cutoff.lead');
    const hub = hubOf(t) as Bag | undefined;
    if (hub) {
      refuse(hub, HUB, 'hub');
      hold(hub, { on: false, zone: null }, 'hub');
      for (const l of hub.layers) refuse(l, LAYER, `layer.${l.name}`);
    }
  }
}

let tending = () => {};
export function quietPatrols(force: object) {
  if (!off()) return;
  tending();
  const f = force as Bag;
  for (const c of f.cars) {
    hold(c.v, { siren: false }, 'patrol');
    hold(c, { sees: false, pulling: false, cutting: false }, 'patrol');
    guard(c, 'mode', CARS, 'patrol');
  }
  for (const c of f.cops) {
    hold(c, { sees: false, grab: 0 }, 'patrol');
    guard(c, 'state', COPS, c.car ? 'return' : 'patrol');
  }
}
const CARS = new Set(['patrol', 'leave', 'parked']), COPS = new Set(['patrol', 'leave', 'return']);
const guarded = new WeakSet<object>();
function guard(o: Bag, k: string, ok: Set<string>, rest: string) {
  if (guarded.has(o)) return;
  const was = Object.getOwnPropertyDescriptor(o, k);
  if (!was || !('value' in was) || !was.configurable) return;
  guarded.add(o);
  let v = ok.has(was.value) ? was.value : rest;
  Object.defineProperty(o, k, {
    configurable: true, enumerable: true,
    get: () => v,
    set: (n) => { v = off() && !ok.has(n) ? rest : n; },
  });
}
