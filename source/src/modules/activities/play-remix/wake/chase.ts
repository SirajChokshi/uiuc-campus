import { friendly } from '../../peaceful-story/words.ts';
import { wakeForks } from '../../peaceful-story/wake.ts';
import type * as THREE from 'three/webgpu';
import type { XZ } from '../../../../core/data.ts';
import type { Ctx } from '../../../../core/types.ts';
import type { Vehicle } from '../../../vehicles/api.ts';
import { dist, type Path } from '../../graph.ts';
import { holdForCargo } from '../../nstory/leash.ts';
import { fleeSide, fleeSpeed, truckPace } from '../../nstory/runaway.ts';
import type { GaugePanel } from '../../packs.ts';
import { beat, overCar, reached, stageLeader, type Common } from '../../packs/story/beats.ts';
import type { Line } from '../../packs/story/cast.ts';
import { pos, type Driver } from '../../packs/story/driver.ts';
import { clamp, hop, loseTimer, shedSpeed, toPath, turnsOf } from '../../packs/story/rules.ts';
import { toss } from '../../packs/story/spill.ts';
import type { Ride, Stage } from '../../packs/story/stage.ts';
import { losingMo, waitForChoice } from '../../play-fix/story/nags.ts';
import { failable, pressure } from '../../play-story/help.ts';
import { instruct, remark } from './instruct.ts';
import { kit, type Step } from '../../plan.ts';
import { isCarRoad } from '../../sites.ts';
import { keepSaved, PERKS, runOf, type ForkResult, type Perk } from './contract.ts';
import type { Course, Fork } from './course.ts';
import { boxes, cornerBefore, guideOn } from './guide.ts';
import { Voice } from '../../play-patience/patience.ts';
import { across, arrows, choose, COLORS, Shout } from './kit.ts';
import { questWorld, type QuestWorld } from '../../play-world/index.ts';
import { offered } from '../../play-world/hooks.ts';
import { corridor, lotOf, Patch, spotKey, type Lot, type Thing } from '../../play-world/wake/ground.ts';
import { chaseMark, chasePay, CUTOFF_TIME, DETOURS, forkCredit, FOUND, meetPace, pilotTakes, racePace, raceTime, settleHaul, TREASURES, type Treasure } from './lore.ts';
import { HOLD_LINES, holdUp, LOST_LINES, missCost, RATTLED, temperFor } from './temper.ts';
import { ofMo } from './mo.ts';

const R = 2.9;
const NOTICE = 190;

interface Item {
  o: THREE.Object3D; it: Thing; at: XZ; y: number; s: number; side: number;
  t: number; x0: number; y0: number; z0: number;
  rolls: boolean; v: number; hit: boolean;
  end: '' | 'got' | 'lost'; k: number; grace: number;
  fork: Live | null;
  wide?: number;
}

interface Live {
  f: Fork; state: 'ahead' | 'open' | 'taken' | 'over';
  stake: number; t: number; along: number;
  treasure?: Treasure; why?: (typeof DETOURS)[number];
  o?: THREE.Object3D; it?: Thing; from?: { x: number; y: number; z: number }; fly: number; at: XZ;
  result?: ForkResult['took']; off?: () => void;
  settled: boolean;
  clock: number;
  lead0: number;
  kept: number;
  aimAt?: number;
}

export interface Chase extends Common {
  course: Course; ride: Ride; lead: number; speed: number;
  rng: () => number;
  pilot?: string;
  calls?: [number, Line[]][];
}

export function chaseGround(lot: Lot, course: Course) {
  const road = course.leg.path;
  const g = new Patch(lot, { key: `wake:chase:${course.name}`, area: corridor(road, 12), layout: course.forks.map((f) => `${f.kind}@${spotKey(f.way.sample(f.way.length / 2).at)}`).join() });
  for (const f of course.forks) g.set.clear({ parked: true }, corridor(f.way, 4.2));
  return g;
}

export function hushRoads(w: QuestWorld, ctx: Ctx, course: Course) {
  const road = course.leg.path, r = offered(ctx).traffic ? 30 : 70;
  const hush = w.take({ key: 'wake:chase-traffic', area: corridor(road, 12) });
  for (const p of [road, ...course.forks.map((f) => f.way)]) hush.clear({ traffic: 'closed' }, corridor(p, r));
  return () => hush.done();
}

export function chase(c: Chase & { ground?: (lot: Lot) => Patch }): Step {
  const fresh = (p: Path) => toPath(p.points.map((q) => q.at));
  const { leg, path, spots, roller } = c.course, road = fresh(leg.path), total = spots.length, bends = turnsOf(road);
  const runEnd = Math.min(road.length - 25, (c.course.forks.find((f) => f.from > (spots[roller] ?? 0))?.from ?? Infinity) - 15);
  const need = total >= 5 ? Math.ceil(total * 0.35) : 0;
  const treasure = choose(TREASURES, c.rng), why = choose(DETOURS, c.rng), found0 = Math.floor(c.rng() * FOUND.length);
  let d: Driver | null = null, items: Item[] = [], forks: Live[] = [], next = 0, got = 0, lost = 0, given = 0, credit = 0, streak = 0, me = 0, gapLost = 0, end = 0, t = 0;
  let ground: Patch;
  let nag = -20, said = -20, chances = 0, nags = 0, rescued = 0, pile = 0, reach = 0, leading = false, beaten = false, rejoin = 0, lastDrop = -100;
  let perk: Perk | undefined, calls: [number, Line[]][] = [], mo = temperFor(), voice = new Voice(), panel: GaugePanel, boast = false, cheered = false, shout: Shout;

  failable(c, { trouble: 'cargo', to: path.sample(path.length).at, path, settle: (st) => {
    if (!total) return;
    const n = Math.max(need, Math.ceil(total / 2));
    runOf(st).haul = settleHaul(n, total, []); keepSaved(st, n, total); st.load('boxes');
  } });
  const speak = (st: Stage, l: Line | undefined, force = false, how?: 'tell' | 'answer') => {
    if (!l || (!force && (st.busy || t - said < 6))) return;
    said = t; if (how === 'tell') instruct(st, l); else remark(st, l, how === 'answer');
  };
  const forkAt = (s: number) => forks.find((q) => s > q.f.from && s < q.f.to) ?? null;
  const colorOf = (q: Live) => (q.f.kind === 'prize' ? COLORS.prize : COLORS.cut);
  const arrow = (q: Live) => (q.f.turn > 0 ? 'Turn left' : q.f.turn < 0 ? 'Turn right' : 'Go straight');

  function stock(st: Stage) {
    const want = got >= total / 2 ? 2 : 1;
    if (want > pile) { pile = want; st.load(want > 1 ? 'boxes' : 'box'); }
  }

  const aboard = (st: Stage, t: Thing, v: Vehicle, secs: number, then?: () => void) => ground.aboard(t, (o, done) => toss(st, o, v, secs, () => { done(); then?.(); }));
  const abandon = (it: Item) => { if (it.it.used) ground.settle(it.it, { to: it.at }); };

  function drop(st: Stage, car: Vehicle) {
    const i = next++, rolls = i === roller, fork = forkAt(spots[i]);
    if (fork && (fork.state === 'taken' || (fork.result && fork.result !== 'stayed'))) return;
    const s = Math.min(road.length - 40, road.project(pos(car)).s + 8), q = road.sample(s);
    lastDrop = s - 8;
    const h = st.ctx.geo.nearestRoad(q.at[0], q.at[1], 10, isCarRoad), half = clamp((h?.road.width ?? 10) / 2 - 2.8, 1, 4);
    const inner = h?.road.oneway ? -half : -Math.min(half, 2.6);
    let side = i % 2 ? Math.max(half, i === 1 ? 2.6 : 0) : inner;
    const parked = (o: number) => st.ctx.services.vehicles.near(...across(road, s, o), 3.5).some((v) => v !== car && v !== st.car && Math.abs(v.speed) < 1);
    if (parked(side)) side = (i === 1 ? [half + 0.8, inner - 0.5] : [inner, half, 0]).find((o) => !parked(o)) ?? (i === 1 ? inner : 0);
    const thing = ground.loose(rolls ? 'suitcase' : 'parcel', across(road, s, side), 1.6), o = thing.o;
    const fx = -Math.sin(car.yaw), fz = -Math.cos(car.yaw), back = car.size.z * 0.35;
    const it: Item = { o, it: thing, at: across(road, s, side), y: 0, s, side, t: 0, x0: car.position.x - fx * back, y0: car.position.y + car.size.y * 0.6, z0: car.position.z - fz * back, rolls, v: 0, hit: false, end: '', k: 0, grace: 0, fork };
    it.y = st.set.crowd.height(it.at, car.position.y);
    o.position.set(it.x0, it.y0, it.z0);
    items.push(it);
    if (rolls) it.v = Math.max(10, d?.v ?? 12, Math.abs(st.car?.speed ?? 0));
    st.sound('impact_soft', 0.9, it.at, 0.8 + (i % 4) * 0.07);
    if (i === 0) speak(st, 'Sal: Tailgate! I’ll lean out and grab them. Just drive right past each one.', true, 'tell');
    if (rolls) { speak(st, 'Sal: That’s my suitcase! Why is it so fast?', true, 'tell'); shout.say('Runaway suitcase!', 'Run it down', COLORS.cut); st.sound('countdown', 0.7); st.feel(0.3); }
    const load = car.object.getObjectByName('story-load');
    if (load) load.scale.setScalar(1.1 - 0.4 * (next / total));
  }

  function offer(st: Stage, q: Live) {
    q.state = 'open'; q.t = 0;
    const car = d!.car, stake = q.treasure ? boxes(q.stake) : 'the rest of the boxes';
    if (q.treasure) {
      q.it = ground.loose(q.treasure.kind, d!.at, q.treasure.size); q.o = q.it.o;
      q.from = { x: car.position.x, y: car.position.y + car.size.y, z: car.position.z }; q.fly = 0;
      q.o.position.set(q.from.x, q.from.y, q.from.z);
      shout.say(`${q.treasure.name}!`, `${arrow(q)} for it, or stay with Mo for ${stake}`, COLORS.prize, 3.6);
      speak(st, q.treasure.fell, true, 'tell');
      st.sound('impact_metal', 0.6, d!.at);
    } else {
      shout.say('Shortcut!', ofMo(`${arrow(q)} to head Mo off, or follow {him} for ${stake}`), COLORS.cut, 3.6);
      speak(st, q.why!.line, true, 'tell');
    }
    st.sound('objective', 0.7); st.feel(0.3);
    const at = q.treasure ? q.at : road.sample(q.f.to).at;
    q.off = st.s.marker?.({ id: `wake-fork-${Math.round(q.f.from)}`, at, kind: 'package', label: q.treasure ? q.treasure.name : 'Head Mo off', color: colorOf(q) });
    if (q.off) st.s.cleanupStep(q.off);
    (st.s.data.wakeSeen as string[]).push(`offer-${q.f.kind}`);
  }

  function take(st: Stage, q: Live) {
    q.state = 'taken';
    for (const it of items) if (it.fork === q && !it.end) { it.end = 'lost'; it.grace = 0; }
    given += q.stake;
    for (const it of items) if (!it.end) { it.end = 'lost'; if (it.grace > 0 || it.s < me) lost++; else given++; it.grace = 0; }
    q.clock = raceTime(q.f.way.length - q.along, perk) / Math.max(0.6, pressure(st));
    st.sound('whoosh_car', 0.6); st.accent(0.8); st.feel(0.3);
    shout.say(q.treasure ? 'Going for it!' : ofMo('Cut {him} off!'), q.treasure ? `Grab ${q.treasure.the} by ${q.f.place}` : `Beat Mo to ${q.f.meet}`, colorOf(q));
    (st.s.data.wakeSeen as string[]).push(`take-${q.f.kind}`);
  }

  function settle(st: Stage, q: Live, took: ForkResult['took']) {
    if (q.settled) return;
    q.settled = true; q.result = took;
    q.off?.(); q.off = undefined;
    credit += forkCredit({ kind: q.f.kind, took }, q.stake);
    (st.s.data.wakeSeen as string[]).push(`${took}-${q.f.kind}`);
    const v = st.car!;
    if (took === 'won') {
      st.sound('checkpoint', 0.8); st.sound('cheer', 0.5); st.feel(0.5); st.accent(1.1);
      if (q.treasure) {
        st.burst(q.at, 60); st.s.bonus += q.treasure.pay + 10;
        if (q.it) { aboard(st, q.it, v, 0.4); q.o = q.it = undefined; }
        shout.say('Treasure saved!', q.treasure.boon, COLORS.prize, 3);
        speak(st, q.treasure.got, true, 'answer');
      } else {
        leading = true; st.burst(st.here, 60); st.s.bonus += 15;
        for (const it of items) if (!it.end) { it.end = 'lost'; got++; }
        got += q.stake; given -= q.stake; credit -= q.stake; next = total;
        stock(st);
        shout.say(ofMo('Headed {him} off!'), `Mo will bring the rest · +${CUTOFF_TIME} s on the way home`, COLORS.cut, 3.2);
        st.say(['Text from Mo: Whoa! Why didn’t you call about the tailgate?', 'Sal: I did. Nine times.'], true);
        st.sound('horn_double', 0.9);
      }
    } else if (took === 'lost') {
      st.sound('error', 0.5); st.feel(0.3);
      if (!q.treasure) { const kept = forkCredit({ kind: 'cutoff', took }, q.stake); got += kept; credit -= kept; given -= q.stake; streak = 0; next = total; beaten = true; stock(st); }
      shout.say(q.treasure ? 'It got away' : 'Mo beat you there', q.treasure ? 'Catch back up with Mo' : 'A couple of boxes got left behind', COLORS.alert);
      speak(st, q.treasure ? q.treasure.gone : ofMo('Sal: {He} won. Mo never wins. This is historic.'), true, 'answer');
    }
    if (q.it) { const far = dist([q.it.o.position.x, q.it.o.position.z], q.at); ground.settle(q.it, { to: q.at, secs: clamp(far / 30, 0.5, 3), lift: far > 6 ? 1.2 : 0 }); q.o = q.it = undefined; }
  }

  function tendForks(st: Stage, dt: number, lead: number, off: number) {
    for (const q of forks) {
      const f = q.f;
      if (q.state === 'over') continue;
      if (q.state === 'ahead') {
        if (me > f.from + 30) { q.state = 'over'; continue; }
        if (f.from - me < NOTICE && !cornerBefore(bends, me, f.from) && lead > f.from - 140 && next >= Math.min(2, total) && (f.from - me < 70 || !items.some((i) => !i.end && i.grace > 0)) && !items.some((i) => i.rolls && !i.end) && !(roller >= next && spots[roller] < f.from) && !forks.some((o) => o.state === 'taken' || o.state === 'open')) { q.lead0 = lead; offer(st, q); }
        continue;
      }
      q.t += dt;
      if (q.o && q.from && q.treasure) {
        q.fly += dt;
        const pre = Math.max(0, f.from - q.lead0), L = pre + f.spot, run = 1.5 + L / 40, k = clamp(q.fly / run, 0, 1), u = L * (1 - (1 - k) ** 1.6);
        const at = u < pre ? road.sample(q.lead0 + u).at : f.way.sample(u - pre).at, y = st.set.crowd.height(at);
        const j = clamp(q.fly / 0.6, 0, 1), x = q.from.x + (at[0] - q.from.x) * j, z = q.from.z + (at[1] - q.from.z) * j;
        const lift = k < 1 ? Math.abs(Math.sin(q.fly * 4.5)) * 2.5 * (1 - k * 0.7) + 0.8 : 1 + Math.sin(q.t * 3) * 0.2;
        q.o.position.set(x, q.from.y + (y + lift - q.from.y) * j, z);
        q.o.rotation.y += dt * (k < 1 ? 7 : 2);
      }
      const w = f.way.project(st.here);
      if (q.state === 'open') {
        if (off > 14 && w.d < 18 && w.s > 12 && w.s < f.way.length - 20) { q.along = w.s; take(st, q); }
        else if (me > f.from + 45 && off < 20) { settle(st, q, 'stayed'); q.state = 'over'; shout.say('Sticking with Mo', q.treasure ? q.stake === 1 ? ofMo('Catch the box on {his} side') : ofMo(`Catch all ${q.stake} boxes on {his} side`) : ofMo('Catch the rest of {his} boxes'), COLORS.gold); speak(st, q.treasure ? 'Sal: Sticking with Mo. Responsible. Gross, but responsible.' : 'Sal: The long way. More time with Mo. Bold.'); }
        continue;
      }
      if (w.d < 30) q.along = Math.max(q.along, w.s);
      const meet = road.sample(f.to).at, back = dist(st.here, meet) < 24 || (off < 15 && me > f.to - 15) || q.along > f.way.length - 18 || (!q.treasure && off < 15 && q.along > f.way.length - 60 && road.project(st.here, f.to - 60, f.to + 40).s > f.to - 20);
      if (!q.settled) {
        if (q.treasure) {
          const now: XZ = q.o ? [q.o.position.x, q.o.position.z] : q.at;
          if (q.fly > 1.5 && (reached(st, now, 5 + reach) || reached(st, q.at, 5))) settle(st, q, 'won');
          else if (back || q.along > f.spot + 70) settle(st, q, 'lost');
        } else {
          q.clock -= dt;
          if (back) settle(st, q, 'won');
          else if (q.clock <= 0) settle(st, q, 'lost');
        }
      }
      if (back || (!q.treasure && q.settled) || (off < 15 && me > f.to - 60 && q.settled) || q.t > 90) {
        settle(st, q, 'lost');
        q.state = 'over';
        me = road.project(st.here, f.from, Math.min(road.length, f.to + 200)).s;
        nag = t; rejoin = 15;
        while (next < total && spots[next] < f.to) { if (forkAt(spots[next]) === q) next++; else break; }
      }
    }
  }

  return beat(c, {
    at: path.sample(Math.min(c.lead, path.length * 0.2)).at, on: 'car', music: 'chase',
    past: { before: (st) => { stageLeader(st, path, c.ride, c.lead); } },
    heat: () => Math.max(clamp(gapLost / 8, 0, 1), forks.some((q) => q.state === 'taken') || items.some((i) => i.rolls && !i.end) ? 1 : d && d.portion > 0.5 ? 0.6 : 0.25),
    open(st, step) {
      d = stageLeader(st, path, c.ride, c.lead); if (d) step.at = d.at;
      if (d && total) st.s.cleanupStep(hushRoads(questWorld(st.ctx), st.ctx, c.course));
    },
    start(st) {
      items = []; next = got = lost = given = credit = streak = gapLost = end = t = pile = chances = nags = rescued = 0; leading = beaten = false; rejoin = 0; lastDrop = -100; cheered = boast = false; nag = said = -20;
      calls = [...(c.calls ?? [])]; voice = new Voice(c.rng);
      me = road.project(st.here).s;
      st.s.data.wakeSeen ??= [];
      const r = runOf(st).roused;
      perk = r?.perk; mo = temperFor(perk); reach = perk === 'reach' ? 1.3 : 0;
      forks = wakeForks(c.course.forks).map((f0) => ({ ...f0, guide: fresh(f0.guide) })).map((f) => ({ f, state: 'ahead', stake: spots.filter((s) => s > f.from && s < f.to).length, t: 0, along: 0, fly: 0, at: f.way.sample(f.spot).at, settled: false, clock: 0, lead0: 0, kept: 0,
        ...(f.kind === 'prize' ? { treasure } : { why }) }));
      if (!d || !total) return;
      shout = new Shout(st);
      panel = { title: 'Loose cargo', aside: `0/${total}`, gauges: [{ name: 'Saved', value: 0 }], ...(perk ? { note: PERKS[perk] } : {}) };
      st.s.gauges = panel;
      if (r?.ride) st.carry([r.ride]);
      ground = c.ground?.(lotOf(st)) ?? chaseGround(lotOf(st), c.course);
      d.yieldTo = () => st.s.here; d.skill = 0.7;
      const q = d; st.frame(() => q.at, 1.5);
    },
    idle() { if (d) d.want = 0; },
    tick(st, dt, step) {
      if (!d || !total) return true;
      t += dt; shout.tick(dt);
      const v = st.car!;
      const away = forks.find((q) => q.state === 'taken');
      const lead = road.project(d.at, Math.max(0, (away?.f.from ?? me) - 150), (away?.f.to ?? me) + 400).s;
      const mine = away ? road.project(st.here, away.f.from - 20, away.f.to + 150) : road.project(st.here, Math.max(0, me - 60), me + 120);
      if (!away) me = mine.d < 25 ? mine.s : road.project(st.here).s;
      const far = st.d(d.at), gap = lead >= me ? Math.max(far, lead - me) : -far;
      const open = forks.find((q) => q.state === 'open');

      if (away) {
        const left = away.f.way.length - away.along, rest = away.f.to - lead;
        if (away.f.kind === 'cutoff' && !away.settled) d.want = racePace(rest, away.clock, left, Math.abs(v.speed));
        else d.want = rest > -30 ? meetPace(rest + 30, left, Math.abs(v.speed)) : 8;
      } else {
        d.want = d.done ? 0 : truckPace(shedSpeed(c.speed, gap, t < 4 ? 35 : 55), roller >= 0 && ((next === roller && lead > spots[next] - 120) || items.some((i) => i.rolls && !i.end && !i.grace && i.t < 6)), gap, Math.abs(v.speed));
        if ((items.filter((i) => !i.end).length > 2 && gap > 90) || holdForCargo(lead, gap, items)) d.want = 0;
        if (open && lead > open.f.from) d.want = waitForChoice(d.want, gap, open.t);
      }
      if ((leading || beaten) && !d.done) d.want = 14;
      if (rejoin > 0) { rejoin = far < 100 ? 0 : rejoin - dt; if (!away && !leading && !beaten && gap > 80) d.want = 0; }
      if (boast && !st.busy) { boast = false; speak(st, 'Sal: I’m a natural. I should try sports. Or not.', true); }
      if (calls.length && d.portion >= calls[0][0] && !st.busy && t - said > 6 && !away && !open) { said = t; st.chat(calls.shift()![1]); }

      tendForks(st, dt, lead, mine.d);
      const now = forks.find((q) => q.state === 'taken');

      const owed = items.find((i) => !i.end && i.grace > 0);
      if (owed) {
        const q = road.sample(me), vel = st.P.velocity, on = vel.x * q.dx + vel.z * q.dz;
        d.want = on < 7 ? 0 : Math.min(d.want, c.speed * 0.6);
      }
      if (next < total && ((!owed && lead > spots[next] - 8 && (now || gap < 130) && !(now && spots[next] > now.f.to) && lead > lastDrop + 30) || d.done || d.remaining < 60)) drop(st, d.car);

      let aim: Item | undefined;
      for (const it of [...items]) {
        if (it.end) {
          if (it.end === 'lost') abandon(it);
          items.splice(items.indexOf(it), 1);
          continue;
        }
        it.t += dt;
        if (it.rolls && it.t > 0.85 && !it.grace) {
          const want = fleeSpeed(it.t, Math.abs(v.speed), it.s - me, runEnd - it.s);
          it.v += clamp(want - it.v, -8 * dt, 14 * dt);
          it.s += it.v * dt;
          const m = road.sample(lead), lane = (d.at[0] - m.at[0]) * -m.dz + (d.at[1] - m.at[1]) * m.dx;
          it.side += (fleeSide(it.t, lead - it.s, lane) - it.side) * Math.min(1, dt * 1.5);
          it.at = across(road, it.s, it.side); it.y = st.set.crowd.height(it.at, it.y);
        }
        const b = hop(it.t, it.y0 - it.y, 0.9, 2.6), e = 1 - (1 - b.k) ** 1.5;
        const x = it.x0 + (it.at[0] - it.x0) * e, z = it.z0 + (it.at[1] - it.z0) * e;
        if (!it.hit && it.t > 0.9) { it.hit = true; st.ctx.services.fx?.burst('dust', st.s.ground([x, z], 0.2), { count: 8, scale: 0.8 }); }
        const float = it.rolls ? 0 : clamp((it.t - 1.6) * 2, 0, 1);
        it.o.position.set(x, it.y + b.y + float * (0.9 + Math.sin(it.t * 3) * 0.15), z);
        if (it.rolls && it.t > 0.75) { const q = road.sample(it.s); it.o.rotation.set(0, Math.atan2(-q.dx, -q.dz) + Math.sin(it.t * 5) * 0.4, Math.sin(it.t * 7) * 0.12 * Math.min(1, it.v / 3)); }
        else { it.o.rotation.x = b.rest ? 0 : Math.sin(b.k * Math.PI * 3) * 0.5 * (1 - b.k); it.o.rotation.y += dt * (b.rest ? 2.2 : 6); }
        const p: XZ = [x, z];
        if (it.t > 0.4 && reached(st, p, R + (it.grace ? 0.8 : it.rolls ? 0.6 : reach))) {
          it.end = 'got'; got++; streak++;
          if (it.grace) { rescued++; st.accent(0.7); } else mo.soothe(6, t);
          aboard(st, it.it, v, 0.35, () => stock(st));
          st.sound('collect', 0.7, undefined, 1 + Math.min(streak, 8) * 0.06); st.sound('drop', 0.6, p, 1.1);
          st.burst(p, it.rolls ? 50 : it.grace ? 30 : 0); st.feel(it.rolls ? 0.5 : 0.15 + Math.min(streak, 6) * 0.03);
          if (it.rolls) { st.sound('cheer', 0.5); st.accent(1); speak(st, 'Sal: Got it! Most cardio I’ve watched all year.', true, 'answer'); }
          else if (it.grace) speak(st, 'Sal: Salvaged! Tell nobody about the first try.', true, 'answer');
          else {
            if (streak === 4 && !cheered) cheered = boast = true;
            if (it.fork && ++it.fork.kept === it.fork.stake && it.fork.stake > 1) {
              st.s.bonus += 10; st.sound('checkpoint', 0.5); st.burst(p, 25);
              shout.say('Loyal wingman!', 'Every box on Mo’s side · +$10', COLORS.good);
            }
            if (got % 3 === 0 && !shout.fresh) st.s.hud.toast?.(`Found: ${FOUND[(found0 + got / 3) % FOUND.length]}`, 1.6);
          }
          continue;
        }
        const passed = !it.grace && me > it.s + 12 && dist(p, st.here) > 8;
        const busyFork = (it.fork?.f.kind === 'prize' && chances > 0) || forks.some((q) => q.state === 'taken');
        if (!it.grace && me > it.s - 15) it.wide = Math.min(it.wide ?? 99, dist(p, st.here));
        const held = passed && !busyFork ? holdUp(mo, t, it.wide ?? 8, Math.abs(v.speed)) : null;
        if (passed && !held) mo.note(missCost(it.wide ?? 8, Math.abs(v.speed)) * 0.5, t, 1, RATTLED);
        if (held) {
          it.grace = held.wait; streak = 0;
          st.sound('error', 0.3); st.feel(0.25);
          speak(st, chances === 0 ? HOLD_LINES.easy[0] : voice.say(HOLD_LINES[held.felt.mood]), true, 'tell');
          chances++;
        }
        if (it.grace) {
          it.grace -= dt;
          if (it.grace > 1 && me - it.s > 140) it.grace = 1;
          if (it.grace > 0) continue;
          it.grace = -1;
        }
        if (passed || it.grace < 0) {
          it.end = 'lost'; lost++; streak = 0;
          st.sound('error', 0.35);
          const spare = total - lost - Math.floor(need * pressure(st));
          if (need && spare < 0) { st.s.fail('Too many boxes left in the street'); return; }
          if (need && spare === 1) { speak(st, 'Sal: The roof’s looking awfully empty. Junie’s going to notice.', true, 'tell'); st.sound('timer_tick'); st.feel(0.4); }
          else if (!st.busy && t - said > 6) speak(st, voice.say(LOST_LINES[mo.mood(t)]));
          continue;
        }
        if (!aim || it.s < aim.s) aim = it;
      }
      const of = Math.max(1, total - given);
      panel.gauges[0].value = clamp(got / of, 0, 1);
      panel.aside = `${got}/${of}${streak > 1 ? ` · ×${streak} streak` : ''}`;
      const left = items.find((i) => !i.end && i.grace > 0);
      const live = forks.find((q) => q.state === 'open' || q.state === 'taken');
      panel.line = left ? `Mo’s waiting on that box · ${Math.ceil(left.grace)} s`
        : live?.state === 'open' ? (live.treasure ? `Treasure by ${live.f.place} · or ${boxes(live.stake)} with Mo` : ofMo(`${live.why!.why} · race {him} to ${live.f.meet}`))
        : live?.state === 'taken' && !live.settled ? (live.treasure ? live.treasure.boon : `Mo gets there in ${Math.max(0, Math.ceil(live.clock))} s`)
        : mo.mood(t) === 'easy' ? 'Mo’s in good spirits' : mo.mood(t) === 'sore' ? 'Mo’s getting antsy' : 'Mo’s in a hurry now';

      const q0 = road.sample(me), head = -Math.sin(v.yaw) * q0.dx - Math.cos(v.yaw) * q0.dz;
      const fetching = (i: Item) => v.speed < -0.5 || head < 0.2 || (d!.done && dist(i.at, st.here) < 60);
      const arrived = (leading || beaten) && !now;
      if (arrived || (!leading && !beaten && d.done && !aim && !now && !(left && fetching(left)))) {
        if (!end) {
          for (const i of items) if (!i.end) { i.end = 'lost'; lost++; }
          const results: ForkResult[] = forks.filter((q) => q.result).map((q) => ({ kind: q.f.kind, took: q.result!, ...(q.treasure ? { treasure: q.treasure.id } : {}) }));
          st.rate(chaseMark({ got, total, rescued, credit }), 3);
          st.s.bonus += kit.five(chasePay(got, perk));
          const haul = settleHaul(got, of, results);
          runOf(st).haul = haul; keepSaved(st, got, of);
          st.s.data.rescued = rescued;
          st.s.note = `Saved ${got}/${of} boxes`;
          st.sound('checkpoint', 0.7); st.s.gauges = null;
          if (leading || beaten) st.s.data.wakeLed = true;
          if (beaten) st.carry(['Text from Mo: Why didn’t you call about the tailgate?', 'Sal: I did. Nine times.']);
          (st.s.data.wakeSeen as string[]).push('done');
        }
        end += dt;
        if (beaten) { if (d.done) d.park(); return end > 1.5; }
        if (leading) {
          if (d.done) d.park();
          st.brake(v, dt); st.goal = { mode: 'wait', at: st.here }; step.progress = undefined;
          return end > 2.5 && (Math.abs(v.speed) < 3 || end > 5);
        }
        d.park();
        step.at = d.at; step.progress = 'Pull up behind Mo';
        st.goal = { mode: 'drive', at: d.path.sample(Math.max(0, d.path.project(d.at).s - 16)).at };
        if (far < 35) st.brake(v, dt);
        return (far < 35 && Math.abs(v.speed) < 3) || end > 12;
      }

      if (now) {
        const f = now.f, target = now.treasure && !now.settled ? now.at : road.sample(Math.min(road.length, f.to + 25)).at;
        if (now.treasure && !now.settled) step.at = now.at;
        else {
          if (now.aimAt === undefined || (now.aimAt < f.way.length && now.along > now.aimAt - 50)) now.aimAt = st.route ? guideOn((a, b) => st.route(a, b), f.way, st.here, now.along) : f.way.length;
          step.at = now.aimAt < f.way.length ? f.way.sample(now.aimAt).at : road.sample(f.to).at;
        }
        st.goal = f.guide.project(st.here).d < 25 ? { mode: 'sweep', at: target, path: f.guide } : { mode: 'sweep', at: step.at };
        gapLost = 0;
        step.progress = now.settled ? (leading ? 'You beat Mo!' : 'Get back behind Mo') : now.treasure ? `Grab ${now.treasure.the}!` : `Beat Mo to ${f.meet}! ${Math.max(0, Math.ceil(now.clock))} s`;
        return;
      }
      const go = live && live.state === 'open' && pilotTakes(live.f.kind, c.pilot) && (live.f.from - me < 60 || ((!aim || aim.s > live.f.from - 5) && !(next < total && spots[next] < live.f.from))) ? live : null;
      if (go) {
        step.at = d.at;
        st.goal = { mode: 'sweep', at: go.f.way.sample(Math.min(go.f.way.length, 80)).at, path: go.f.guide };
      } else if (aim) {
        step.at = [aim.at[0], aim.at[1]];
        st.goal = mine.d < 15 ? { mode: 'sweep', at: aim.at, path: road, lane: aim.side } : { mode: 'sweep', at: aim.at };
      } else if (left && fetching(left)) {
        step.at = [left.at[0], left.at[1]];
        st.goal = { mode: 'sweep', at: left.at };
      } else {
        step.at = d.at;
        st.goal = { mode: 'convoy', at: d.at, gap: 22, path: d.live ? undefined : d.path };
      }
      if (left) st.goal.owed = left.at;
      const was = gapLost;
      gapLost = t > 6 && !left && gap > 0 && rejoin <= 0 ? loseTimer(gapLost, aim ? Math.min(far, st.d(aim.at)) : far, dt, 200) : 0;
      if (gapLost > 0 && !was) { st.feel(0.4); st.sound('timer_tick'); }
      if (far > 120 && !left && t - nag > 14 && gap > 0) { nag = t; speak(st, losingMo(nags++), true); }
      if (gapLost > 18) { st.s.fail('Mo got too far ahead'); return; }
      step.progress = gapLost > 0 ? `Falling behind! ${Math.ceil(18 - gapLost)} s`
        : left && !aim?.rolls ? 'Go back for the green box, or carry on'
        : live?.state === 'open' ? `${arrow(live)} for ${live.treasure ? live.treasure.the : 'the shortcut'}, or follow Mo`
        : aim?.rolls ? friendly('Run down that suitcase!') : aim ? 'Drive close past the box' : 'Stay behind Mo';
    },
    spoke: () => leading || beaten,
    close() {
      for (const it of items) if (it.end !== 'got') abandon(it);
      for (const q of forks) if (q.it) ground.settle(q.it, { to: q.at, secs: 1 });
      items = []; forks = [];
    },
    draw(st, fx) {
      if (!d) return;
      let any = false;
      for (const it of items) if (!it.end) {
        any = true;
        fx.beacon(it.at[0], it.at[1], R * clamp(it.t * 3, 0.1, 1) * 0.9, it.grace ? COLORS.again : it.rolls ? COLORS.cut : COLORS.gold, it.rolls ? 'bag' : 'delivery', !!it.grace);
      }
      for (const q of forks) {
        if (q.state !== 'open' && q.state !== 'taken') continue;
        const f = q.f, col = q.settled ? COLORS.gold : colorOf(q), a = q.state === 'taken' ? q.along : 0;
        arrows(fx, f.way, a, a + 110, col, t);
        if (q.state === 'open' && me < f.from - 10) arrows(fx, road, Math.max(me, f.from - 50), f.from, col, t, 0.5, 2);
        if (q.state === 'open') {
          const g = f.way.sample(Math.min(22, f.way.length / 3));
          fx.gate(g.at[0], g.at[1], kit.yawTo(g.at, f.way.sample(30).at), 10, col, 'next', 0);
        }
        if (!q.settled) {
          if (q.treasure) fx.beacon(q.at[0], q.at[1], 4, col, 'collectibles', true);
          else { const g = road.sample(f.to); fx.gate(g.at[0], g.at[1], kit.yawTo(g.at, road.sample(f.to + 8).at), 12, col, 'next', 0); }
        }
      }
      overCar(st, fx, d.car, d.done ? 'check' : 'intro', any ? 0.9 : 1.4);
      if (forks.some((q) => q.state === 'taken') && st.d(d.at) > 60) fx.beacon(d.at[0], d.at[1], 4, COLORS.good, 'intro');
    },
  });
}
