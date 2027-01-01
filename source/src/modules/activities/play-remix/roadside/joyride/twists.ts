import type { SoundHandle } from '../../../../audio/api.ts';
import type { Path } from '../../../graph.ts';
import type { Gauge } from '../../../packs.ts';
import { moodOf, Voice } from '../../../play-patience/patience.ts';
import { Ambush } from '../ambush.ts';
import type { Hint, Run, Runner } from '../contract.ts';
import { clamp, Nerve } from '../rules.ts';
import { blow, ramp } from '../temper.ts';
import { fill, type Ride } from './rides.ts';
import { shortcutTo, type Trip } from './route.ts';
import { Resolve } from './rules.ts';

export interface Twist {
    join(): void;
  tick(dt: number): void;
  hit?(kind: string, speed: number): void;
  honk?(): void;
    speed(): number | null;
    open(): boolean;
  gauge?(): Gauge | null;
  line(): string;
    pilot(): Hint | null;
  stop(): void;
}

interface Kit { run: Run; r: Runner; v: Ride; trip: Trip }

export const chaseGoal = (v: Ride) => `Chase down ${v.car}`;

export function twistFor(run: Run, r: Runner, v: Ride, trip: Trip): Twist {
  const k = { run, r, v, trip };
  switch (v.twist) {
    case 'sputter': return sputter(k);
    case 'fob': return fob(k);
    case 'shortcut': return shortcut(k);
    case 'lecture': return lecture(k);
  }
}

function press({ run, r, v }: Kit, will: Resolve, caught = false) {
  const { mood } = will.press(r.gap, run.t, caught);
  run.say(v.friend, will.g.say(v.press!, mood));
  if (mood === 'done') return true;
  r.shout(will.g.say(v.rattle!, mood));
  return false;
}

function sputter(k: Kit): Twist {
  const { run, r, v } = k, will = new Resolve('sputter', run.rng);
  let pal = false, next = 10, left = 0, cool = 1, warned = false, puff = 0, told = false;
  const cough = (called: boolean) => {
    left = pal ? 5 : 4; next = 12; warned = false; puff = 0;
    run.sound('engine_misfire', r.at, 1); run.sound('backfire', r.at, 0.8);
    if (called) {
      run.ride.honk?.();
      if (press(k, will)) run.later(1.5, () => r.stop('yield'));
      return;
    }
    r.shout(v.answer);
    if (pal) run.say(v.friend, v.twistLine[0]);
    else if (!told) { told = true; run.toast('Bessie’s sputtering! Pull in front of her', 3); }
  };
  const can = () => pal && r.chasing && left <= 0 && cool <= 0 && r.gap < 55 && run.driving;
  run.act(v.button, can, () => { cool = 8; cough(true); });
  return {
    join() { pal = true; next = Math.max(next, 6); },
    tick(dt) {
      cool -= dt;
      if (left > 0) {
        left -= dt;
        if ((puff -= dt) <= 0) { puff = 1.2; r.puff('smoke', 8); run.sound('engine_misfire', r.at, 0.7); }
        return;
      }
      next -= dt;
      if (pal && !warned && next < 3) { warned = true; run.say(v.friend, v.warn); }
      if (next <= 0 && !r.busy) { if (r.gap < 70 && !(pal && cool > 0)) cough(false); else next = 2; }
    },
    hit(kind, speed) { if (pal) will.rattle(kind, speed, run.t); },
    speed: () => (left > 0 ? (pal ? 5 : 7) : null),
    open: () => left > 0,
    gauge: () => (pal ? { name: 'Drew’s patience', value: will.left(run.t) } : { name: 'Bessie’s engine', value: left > 0 ? 0 : clamp(next / 12) }),
    line: () => (left > 0 ? 'Bessie’s sputtering! Pull in front and slow down' : pal ? (can() ? 'Give Bessie’s secret honk' : v.tip) : v.soloTip),
    pilot: () => ({ chase: r, keep: 16, press: can() && r.gap < 50 }),
    stop() { left = 0; },
  };
}

function fob(k: Kit): Twist {
  const { run, r, v } = k, will = new Resolve('fob', run.rng);
  let pal = false, next = 8, burst = 0, rest = 0, alarm = 0, cool = 1, honk = 0, warned = false, told = false;
  let siren: SoundHandle | null = null;
  const hush = () => { siren?.stop(); siren = null; if (r.v.indicator === 'hazard') r.v.indicator = null; alarm = 0; };
  const can = () => pal && r.chasing && cool <= 0 && r.gap < 60 && run.driving;
  run.act(v.button, can, () => {
    hush();
    const over = press(k, will, burst > 0);
    cool = 6; burst = 0; rest = 0; next = 12; warned = false;
    run.sound('car_lock', undefined, 1); run.sound('horn_double', r.at, 1);
    r.v.indicator = 'hazard';
    if (over) { r.v.honk?.(); r.stop('yield'); return; }
    alarm = 5.5; honk = 0;
    siren = run.ctx.services.audio?.loop('car_alarm', { at: r.v.position, volume: 0.6 }) ?? null;
  });
  return {
    join() { pal = true; },
    tick(dt) {
      cool -= dt;
      if (alarm > 0) {
        alarm -= dt; siren?.setPosition(r.v.position);
        if ((honk -= dt) <= 0) { honk = 1.4; r.v.honk?.(); }
        if (alarm <= 0) hush();
        return;
      }
      if (burst > 0) {
        if ((burst -= dt) <= 0) { r.boost = 1; rest = 4; }
        return;
      }
      rest -= dt; next -= dt;
      if (pal && !warned && next < 2.5 && r.gap < 60) { warned = true; run.say(v.friend, v.warn); }
      if (next <= 0 && r.gap < 60 && !r.busy) {
        burst = 4; next = 13; warned = false; r.boost = 1.25;
        run.sound('boost_surge', r.at, 0.7); r.puff('smoke', 6); r.shout('Eat my dust!');
        if (!told && !pal) { told = true; run.toast('Kai’s showing off! Hang on until they ease off', 3); }
      }
    },
    hit(kind, speed) { if (pal) will.rattle(kind, speed, run.t); },
    speed: () => (alarm > 0 ? 7 : rest > 0 ? 11 : null),
    open: () => alarm > 0 || rest > 0,
    gauge: () => (pal ? { name: 'Kai’s nerve', value: will.left(run.t) } : null),
    line: () => (alarm > 0 ? 'Alarm blaring! Pull in front or pin Comet' : burst > 0 ? 'Kai’s flooring it!' : rest > 0 ? 'Kai’s easing off. Close in!' : pal ? (can() ? 'Set off the alarm' : v.tip) : v.soloTip),
    pilot: () => ({ chase: r, keep: 18, press: can() && r.gap < 55 }),
    stop() { hush(); r.boost = 1; },
  };
}

function shortcut(k: Kit): Twist {
  const { run, r, v, trip } = k, will = new Resolve('shortcut', run.rng);
  let pal = false, amb: Ambush | null = null, via: Path | null = null, stuck = 0, busy = 0, cool = 0, told = false;
  const cruise = clamp(trip.path.length / 62, 10, 15);
  const goal = `Chase down ${v.car} before ${trip.place}`;
  const can = () => pal && !amb?.live && r.chasing && cool <= 0 && r.gap < 55 && run.driving;
  const phone = (line: string) => { cool = 1; run.say(v.friend, line); run.goal(goal, r); };
  run.act(v.button, can, () => {
    cool = 6;
    run.sound('phone_open', undefined, 0.8);
    if (press(k, will)) { r.stop('yield'); return; }
    busy = 5.5;
  });
  return {
    join() {
      pal = true; told = true;
      run.mark(trip.to, { label: trip.place, icon: v.icon, mapOnly: true });
      const car = run.s.car ?? run.ride;
      const cut = r.path && shortcutTo(run.chart, r.path, r.s, run.me, car.yaw, 1.3);
      if (!cut) { phone(`Toni’s headed for ${trip.place}. Get close and I’ll call!`); return; }
      via = cut.via;
      run.say(v.friend, fill(v.aboard, trip.place));
      run.goal(`Cut off ${v.car} or chase it`, cut.at);
      amb = new Ambush(run, r, cut.at, {
        via: cut.via, label: `Cut off ${v.thief}`,
        committed: () => run.goal(`Cut off ${v.car}`, cut.at),
        waiting: () => run.goal(`Wait here for ${v.thief}`),
        missed: () => phone(v.warn),
      });
    },
    tick(dt) {
      cool -= dt; busy -= dt;
      amb?.tick(dt);
      if (amb?.state === 'waiting') {
        stuck = r.gap < 30 && Math.abs(r.v.speed) < 3 ? stuck + dt : 0;
        if (stuck > 2 || (amb.togo < 4 && r.gap < 30)) { amb.close('done'); r.stop('block'); return; }
      }
      if (!told && run.t > 15 && r.left < Math.min(350, trip.path.length * 0.5)) {
        told = true;
        run.mark(trip.to, { label: trip.place, icon: v.icon, mapOnly: true });
        run.goal(goal, r);
        run.say(v.friend, `I just worked it out. Toni’s headed for ${trip.place}!`);
      }
    },
    hit(kind, speed) { if (pal) will.rattle(kind, speed, run.t); if (amb?.state === 'open' && r.gap < 15) { amb.close(); run.goal(goal, r); } },
    speed() {
      if (busy > 0) return 7;
      if (amb?.live && via) {
        if (amb.state === 'waiting') return amb.togo > 90 ? 20 : 14;
        if (amb.state === 'going' || r.gap > 35) return clamp(amb.togo / ((via.length - via.project(run.me).s) / 15 + 3), 7, 19);
      }
      return r.gap < 50 ? null : pal && r.gap > 110 ? Math.min(cruise, 10) : cruise;
    },
    open: () => busy > 0,
    gauge: () => (pal && !amb?.live ? { name: 'Toni’s stubbornness', value: will.left(run.t) } : { name: 'Road to the gig', value: clamp(r.left / trip.path.length) }),
    line() {
      if (amb?.state === 'waiting') return 'Hold still in the van’s way';
      if (amb?.live) return v.tip;
      if (busy > 0) return 'Toni’s distracted! Pull in front or pin the van';
      return pal ? (can() ? 'Call Toni to distract them' : 'Get close so Jules can call Toni') : v.soloTip;
    },
    pilot: () => amb?.hint() ?? { chase: r, keep: 18, press: can() && r.gap < 45 },
    stop() { amb?.close(); busy = 0; },
  };
}

function lecture({ run, r, v }: Kit): Twist {
  const nerve = new Nerve({ seconds: 12, reach: 35, knock: 0.25 }), voice = new Voice(run.rng);
  const mood = () => moodOf(nerve.value * 100);
  let pal = false, bend = false, look = 0, panic = 0, scold = 2, n = 0, told = false;
  return {
    join() { pal = true; },
    tick(dt) {
      if (panic > 0 && (panic -= dt) <= 0) r.boost = 1;
      if ((look -= dt) <= 0) {
        look = 0.25;
        const p = r.path;
        if (p) {
          const a = p.sample(r.s), b = p.sample(r.s + 30);
          bend = a.dx * b.dx + a.dz * b.dz < 0.6;
        } else bend = false;
        if (bend && !told && r.gap < 50 && !pal) { told = true; run.say(v.friend, v.warn); }
      }
      if (!pal) return;
      nerve.tick(dt, r.gap);
      if ((scold -= dt) <= 0 && nerve.pressing(r.gap)) {
        scold = 5;
        if (n % 2 === 0) run.say(v.friend, voice.say(v.press![mood()] ?? v.press!.cross)); else r.shout(voice.say(v.rattle![mood()] ?? v.rattle!.cross));
        n++;
      }
      if (nerve.broken) r.stop('yield');
    },
    hit(kind, speed) {
      const k = blow(kind, speed);
      nerve.hit(ramp(k, 0.2, 1, 0.5, 1));
      if (panic <= 0) { panic = ramp(k, 0.2, 1, 2.5, 4); r.boost = ramp(k, 0.2, 1, 1.1, 1.2); }
    },
    honk() { if (pal && nerve.honk(r.gap)) r.shout('I hear you!'); },
    speed: () => (panic > 0 ? null : bend ? 8 : pal && nerve.value > 0.1 && r.gap < 40 ? 13 - nerve.value * 4 : null),
    open: () => bend && panic <= 0,
    gauge: () => (pal ? { name: 'Sam’s nerve', value: 1 - nerve.value } : null),
    line() {
      if (panic > 0) return 'Sam panicked! Ease off';
      if (pal) return nerve.pressing(r.gap) ? 'Keep close while Frankie lectures. Honk to help' : v.tip;
      return bend ? 'Sam’s crawling round the corner. Cut in front!' : v.soloTip;
    },
    pilot: () => ({ chase: r, keep: 15 }),
    stop() { panic = 0; r.boost = 1; },
  };
}
