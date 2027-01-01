import { partAllowed, storyId, storyStepAllowed, storyText } from '../../peaceful-story/gate.ts';
import { forgetTurn, keepTurn, pastOn, turnedText, type Past } from '../../peaceful-story/skip.ts';
import { friendly } from '../../peaceful-story/words.ts';
import { bind, expect, leadCar, type Ahead } from '../../play-world/story/plan.ts';
import { guard } from '../../../hud/ninput/hasty.ts';
import type { XZ } from '../../../../core/data.ts';
import { yawForward } from '../../../../core/geo.ts';
import { onceOut, ownerOutNear } from '../../entry-cast/owner.ts';
import type { Markers } from '../../fx.ts';
import { Asking } from '../../nstory/choice.ts';
import { dist, type Path } from '../../graph.ts';
import { meetStory } from '../../companions/story.ts';
import type { Icon } from '../../icons.ts';
import { getInFirst, runAhead } from '../../nfollow/hopin.ts';
import { layOut, raced } from '../../nstory/duel.ts';
import { grade } from '../../missions/career.ts';
import { again, roomToAsk } from '../../nstory/flow.ts';
import type { GaugePanel, Session } from '../../packs.ts';
import { passOn, itemIn } from '../../play-story/handover.ts';
import { heldBack } from '../../play-fix/story/alight.ts';
import { judgeKnocks } from '../../play-story/blame.ts';
import { instruct, instructing } from '../../play-story/instruct.ts';
import { wrongCar } from '../../play-fix/story/wrongcar.ts';
import { kit, type Step } from '../../plan.ts';
import { Steady } from '../../nstory/steady.ts';
import type { Leg, Stop } from './atlas.ts';
import { ownerOut } from '../../nfollow/wheel.ts';
import { parseLine, type Line } from './cast.ts';
import { pos, type Driver } from './driver.ts';
import { EnRoute, type Wayside } from './enroute.ts';
import { boarding, carrying, easeHelp, enlist, failable, finishCarried, pressure, sectionOf, waiting } from '../../play-story/help.ts';
import { doorShot, rightOf, waitingSpot } from './framing.ts';
import { anim, mover, score } from './hooks.ts';
import { amongPeople } from '../../ncam/lamp.ts';
import { stageTalk } from '../../ncam/talk.ts';
import { Stunts, flit, type Mischief } from './mayhem.ts';
import { allowanceFor, drivePar, footPar, paceMark, tallyMark, tricksAlong, type Trick } from './pacing.ts';
import type { Person } from './person.ts';
import type { PropKind } from './props.ts';
import { offstage } from './sight.ts';
import { clamp, driveHint, keepSync, leadSpeed, lineTime, loseTimer, segDist, spill, turnHint, turnsOf, type Turn } from './rules.ts';
import type { Char, Ride, Stage } from './stage.ts';
import { offerTurn } from '../../../hud/move-guide/cues.ts';

const WARM = '#ffb020', ALERT = '#ff5148', GOOD = '#5dffa0';
export const stageOf = (s: Session) => s.data.story as Stage;
export const talkTime = (l: Line[] = []) => l.reduce((t, q) => t + lineTime(parseLine(q)[1]), 0);

export interface Common {
  text: string;
  lines?: Line[];
  then?: Line[];
  later?: [number, Line][];
  enter?(st: Stage): void;
  done?(st: Stage): void;
  par?: number;
  icon?: Icon;
}

export interface Def {
  at: XZ;
  radius?: number;
  on?: 'foot' | 'car';
  music?: 'chase' | 'drive' | 'quest';
  heat?(): number;
  hide?(): boolean;
  ahead?: Ahead;
  past?: Partial<Past>;
  open?(st: Stage, step: Step): void;
  start?(st: Stage, step: Step): void;
  tick(st: Stage, dt: number, step: Step): boolean | void;
  idle?(st: Stage, dt: number): void;
  finish?(st: Stage): void;
  close?(st: Stage): void;
  spoke?(): boolean;
  draw?(st: Stage, fx: Markers, step: Step): void;
}

export const driveRate = (l: Leg | Path, rush = true) => drivePar('path' in l ? l.path : l, rush);
export const footRate = (d: number, start = 3) => footPar(d * 1.15, start);

function rescale(st: Stage, par: number) {
  const k = st.clock, s = st.s;
  if (!k || s.time === undefined) return;
  const more = allowanceFor(par) - allowanceFor(k.par);
  k.par = par; s.time = Math.max(1, s.time + more); s.data.given += more;
}

function closeClock(s: Session) {
  const st = stageOf(s), k = st.clock;
  if (s.time === undefined || !k) return;
  const v = paceMark(s.elapsed - k.from - (k.gift - k.expect) / 2, k.par);
  st.rate(v, k.par > 15 ? 2 : 1);
  if (s.plan.bonus) s.bonus += s.plan.bonus * clamp((v - 0.3) / 0.6, 0, 1);
  st.clock = null;
  s.time = undefined;
}

const strain = (s: Session) => (s.time === undefined ? 0 : clamp(Math.max(1 - s.time / (s.data.given || s.time || 1), 1 - s.time / 15), 0, 1));

export function beat(c: Common, b: Def): Step {
  const text = storyText(friendly(c.text));
  let seated = 0, st: Stage | null = null, began = false, out = false, back = b.at, t = 0, away = 0, later: [number, Line][] = [], level = 0, warned = false, early = 0;
  const music = b.music ?? (c.par ? 'quest' : undefined), time = c.par ? allowanceFor(c.par) : undefined;
  const step: Step = {
    type: 'custom', text, at: b.at, radius: b.radius ?? 4, time,
    script: {
      enter(s) {
        st = stageOf(s); began = out = false; seated = 0; t = away = level = early = 0; warned = false; later = [...(c.later ?? [])];
        forgetTurn(step); step.text = st.key(text); step.at = b.at; step.progress = undefined;
        if (c.par) { s.time = s.data.given = time; st.clock = { par: c.par, from: s.elapsed, gift: 0, expect: 0 }; st.ctx.state.stamina = 100; }
        c.enter?.(st);
        if (c.lines) st.carry(c.lines);
        b.open?.(st, step);
      },
      tick(s, dt) {
        const g = st!;
        if (carrying(g)) {
          if (waiting(g, dt)) return;
          finishCarried(g, () => c.done?.(g));
          return true;
        }
        if (/\([FY]\)$/.test(step.text)) step.text = g.key(step.text);
        if (!began && mover(g.ctx).boarding === 'exit' && (early += dt) < 1.2) return;
        if (g.P.mode === 'locked' && g.P.vehicle) return;
        if (b.on === 'foot' && g.P.vehicle) { if (c.par) g.brake(g.P.vehicle, dt); if (c.par && !began && s.time !== undefined) { s.time += heldBack(seated, dt); seated += dt; } step.progress = g.key('Get out of the car (F)'); g.goal = { mode: 'exit', at: step.at }; return; }
        if (b.on === 'car') {
          g.adoptCar();
          if (!g.driving) {
            if (!out) { out = true; back = step.at; away = 0; }
            const o = g.car;
            step.text = g.key(o ? `Get back in ${g.carName} (F)` : storyText('Find a car to drive (F)'));
            if (o) step.at = pos(o);
            g.goal = { mode: 'enter', at: o ? pos(o) : g.here };
            away += dt;
            step.progress = away > 10 ? `Hurry · ${Math.ceil(45 - away)} s` : undefined;
            b.idle?.(g, dt);
            if (away > 45) s.fail(o ? `You left ${g.carName} behind` : 'No car, no story');
            return;
          }
          if (out) { out = false; step.text = g.key(text); step.at = back; }
        }
        if (b.on === 'foot' && !g.onFoot) return;
        if (!began) {
          began = true;
          if (g.clock && b.on === 'foot') { const spent = s.elapsed - g.clock.from; g.clock.from = s.elapsed; const owed = spent - heldBack(0, seated); if (owed > 0.5) s.time = (s.time ?? 0) + Math.min(owed, 6); }
          step.progress = undefined; if (music) score(g.ctx, level = music === 'chase' ? 0.7 : 0.45, music); b.start?.(g, step);
          easeHelp(g);
        }
        t += dt;
        if (music && began) {
          const want = (music === 'chase' ? 0.7 : 0.45) + (music === 'chase' ? 0.3 : 0.4) * Math.max(strain(s), b.heat?.() ?? 0);
          if (Math.abs(want - level) > 0.08) score(g.ctx, level = want, music);
        }
        if (!warned && s.time !== undefined && s.time < 10 && t > 2) { warned = true; g.feel(0.4); g.sound('timer_tick', 0.8); }
        if (later.length && later[0][0] <= t && !g.busy) g.chat([later.shift()![1]]);
        if (!b.tick(g, dt, step)) return;
        b.finish?.(g);
        if (c.par) closeClock(s);
        if (c.then && !b.spoke?.()) g.carry(c.then);
        c.done?.(g);
        return true;
      },
      draw(s, fx) {
        if (!st) return;
        if (out) { fx.beacon(step.at[0], step.at[1], 3, s.color, 'taxi', st.d(step.at) > 50); return; }
        if (b.draw && began) b.draw(st, fx, step);
        else if (!b.hide?.()) fx.beacon(step.at[0], step.at[1], b.on === 'car' ? 4 : 2, s.color, c.icon ?? s.icon);
      },
      hide: () => !out && !!b.hide?.(),
      exit() { if (st) { st.clock = null; st.onCrash = undefined; st.s.gauges = null; if (music) score(st.ctx, null); b.close?.(st); } if (st) keepTurn(st, step); step.text = turnedText(step) ?? text; st = null; },
    },
  };
  if (b.on !== 'car') amongPeople(step, c);
  enlist(c, step);
  bind(c, step, b.ahead);
  const sec = sectionOf(step);
  pastOn(step, {
    to: b.at, ...sec, ...b.past,
    before: (g) => { c.enter?.(g); b.past?.before?.(g); },
    after: (g) => { b.past?.after?.(g); sec?.settle?.(g); c.done?.(g); },
  });
  return step;
}

function mark(st: Stage, fx: Markers, at: XZ, icon: Icon = st.s.icon, person = false) {
  if (person && st.d(at) < 90) { fx.cue(at[0], at[1], st.s.color, icon); return; }
  fx.beacon(at[0], at[1], 2, st.s.color, icon, !st.s.sites.inVista(at));
}
export const overCar = (st: Stage, fx: Markers, v: { position: { x: number; y: number; z: number }; size: { y: number } }, icon: Icon, k = 1) => {
  const d = st.d([v.position.x, v.position.z]), size = clamp(d * 0.022, 0.45, 2.6) * k;
  fx.icon(icon, v.position.x, v.position.y + v.size.y + 0.7 + size, v.position.z, size);
};
export const reached = (st: Stage, at: XZ, r: number) => segDist(at, st.prev, st.here) < r;
const prompt = (st: Stage, label: string, enabled: () => boolean, run: () => void) => st.s.cleanupStep(st.s.prompt({ label, at: null, enabled, run }));
export const skippable = (st: Stage) => prompt(st, 'Next', () => st.busy, () => st.next());


export function meet(c: Common & { who: Char; at: XZ; call?: string }): Step {
  let p: Person, hailed = false;
  return beat(c, {
    at: c.at, on: 'foot', ahead: { cast: [{ who: c.who, at: c.at, pose: 'wave' }] },
    past: { host: c.who, before: (st) => { st.need(c.who, c.at); } },
    open(st) { hailed = false; p = st.get(c.who) ?? (st.s.elapsed > 1 ? st.enter(c.who, c.at, 'wave') : st.cast(c.who, c.at, 'wave')); if (p.mode !== 'stand' && dist(p.at, c.at) < 3) p.stand('wave'); },
    tick(st) {
      const d = st.d(p.at);
      meetStory(st, p);
      st.goal = { mode: 'walk', at: p.at };
      if (!hailed && d < 16 && d > 5) { hailed = true; p.gesture('wave', 2.5); if (c.call) p.bark(c.call); }
      return d < 3.6;
    },
    draw: (st, fx) => mark(st, fx, p.at, c.icon ?? st.s.icon, true),
  });
}

export interface Choice { ask: string; key: string; options: { label: string; detail?: string; reply: Line[] }[] }

const firstAllowed = (st: Stage, c: Choice | undefined) => c?.options.findIndex((o) => storyStepAllowed(o.label, storyId(st))) ?? -1;

export function talk(c: Common & { at: XZ; with: Char[]; choice?: Choice }): Step {
  let people: Person[] = [], phase: 'talk' | 'ask' | 'end' = 'talk', waited = 0, ask = (_guarded?: boolean) => {}, hurried = false;
  const finishAsk = (st: Stage, i: number) => {
    if (phase !== 'ask') return;
    const ch = c.choice!, o = ch.options[i];
    asking?.close(); if (asked) asked.progress = undefined; st.remember(ch.key, i + 1); st.say(o.reply, true); st.feel(0.15);
    phase = 'end';
    st.emote('talk', 1.5, people[0]?.at);
  };
  let asking: Asking | null = null, asked: Step | undefined;
  return beat({ ...c, lines: undefined }, {
    at: c.at, hide: () => true, ahead: { uses: c.with },
    past: { still: true, after: (st) => { if (c.choice && !st.recall(c.choice.key)) st.remember(c.choice.key, firstAllowed(st, c.choice) + 1); } },
    start(st) {
      phase = 'talk'; waited = 0; hurried = false;
      people = c.with.map((w) => st.get(w)).filter((p): p is Person => !!p);
      for (const p of people) if (p.visible) { p.stand('idle', st.here); if (st.d(p.at) > 6) { const q = st.beside(st.here, people.indexOf(p), 2); p.walk(q, 4); } } stageTalk(st, people);
      st.carry(c.lines);
      asking?.close(); asking = c.choice ? new Asking(c.choice.ask) : null;
      if (people[0] && !st.P.vehicle) { const who = people[0]; st.frame(() => who.at, 4, 3.6); }
      if (!st.P.vehicle) prompt(st, 'Next', () => phase !== 'ask' && st.busy, () => { hurried = true; st.next(); });
      if (c.choice) { const ch = c.choice; ask = (g) => st.s.hud.menu(ch.ask, guard(ch.options.map((o, i) => ({ label: o.label, detail: o.detail, run: () => { if (st.s.live) finishAsk(st, i); } })).filter((o) => storyStepAllowed(o.label, storyId(st))), !!g)); prompt(st, 'Answer', () => phase === 'ask', () => ask()); }
    },
    tick(st, dt, step) {
      for (const p of people) if (p.mode === 'stand' && p.visible && !p.talking && st.d(p.at) > 1) p.face(st.here);
      if (phase === 'ask') { asked = step; st.goal = { mode: 'choose', at: st.here }; }
      if (phase === 'ask' && asking) { if (asking.lapsed(dt, st.here, !st.P.vehicle && people[0] ? st.d(people[0].at) : null)) finishAsk(st, firstAllowed(st, c.choice)); step.progress = (phase as string) === 'ask' ? asking.note : undefined; return; }
      st.goal = { mode: phase === 'ask' ? 'choose' : 'talk', at: st.here };
      if (phase === 'ask') { waited += dt; if (waited > 25 || (!st.P.vehicle && people[0] && st.d(people[0].at) > 14)) finishAsk(st, firstAllowed(st, c.choice)); return; }
      if (phase === 'talk' && !st.busy && c.choice && firstAllowed(st, c.choice) >= 0) { phase = 'ask'; st.goal = { mode: 'choose', at: st.here }; ask(hurried); return; }
      if ((!c.choice || firstAllowed(st, c.choice) < 0) && people[0] && !st.P.vehicle && st.d(people[0].at) > 12) return true;
      return !st.busy;
    },
    close(st) { asking?.close(); st.frame(null); },
  });
}

export function go(c: Common & {   start?: number; at: XZ; with?: Char[]; act?: string; to?: Char; radius?: number; lag?: Line; pace?: number; gesture?: string }): Step {
  let pals: Person[] = [], used = false, host: Person | undefined, warned = false, waited = 0, released = false, early = -1;
  const r = c.radius ?? 3.5;
  const racing = !!c.par;
  if (c.par) failable(c, { trouble: 'clock', to: c.at, crew: c.with, host: c.to });
  const together = (st: Stage) => racing || released || pals.every((p) => st.d(p.at) < 10);
  const gatherPals = (st: Stage) => pals.forEach((p, i) => {
    if (st.d(p.at) <= 6) return;
    const q = !st.sees(p.at) && offstage(st.ctx, st.s.sites, st.here, [5, 7]);
    if (q) { p.place(q, kit.yawTo(q, st.here)); st.follow(p, i); }
  });
  return beat(c, {
    at: c.at, radius: r, on: 'foot',
    ahead: { uses: c.with, cast: c.to ? [{ who: c.to, at: (st) => st.s.sites.nearby(c.at, 1.8, 3.3, 1.6) }] : [] },
    past: { host: c.to, crew: c.with, before: (st) => { if (c.to) st.need(c.to, st.beside(c.at, 0, 1.8)); } },
    open(st) {
      used = warned = false; early = -1;
      host = c.to ? st.need(c.to, st.beside(c.at, 0, 1.8)) : undefined;
    },
    start(st) {
      st.unload();
      waited = 0;
      if (st.clock) rescale(st, footPar(st.walkRoute(st.here, c.at).length + (c.act ? 2 : 0), c.start));
      released = false;
      pals = (c.with ?? []).map((w, i) => st.need(w, st.beside(st.here, i)));
      pals.forEach((p, i) => { p.top = (c.pace ?? 9) - i * 0.2; st.follow(p, i, () => c.at, pals.length === 1); });
      if (c.act) prompt(st, c.act, () => st.onFoot && reached(st, c.at, r + 0.5) && together(st) && (st.ctx.interactions.reachesSpot?.(st.P.position, c.at[0], c.at[1], r, c) ?? true), () => { used = true; });
    },
    tick(st, dt, step) {
      const lag = racing ? undefined : pals.find((p) => st.d(p.at) > 18);
      if (lag && !warned && c.lag) { warned = true; if (!st.busy) st.chat([c.lag]); }
      const there = reached(st, c.at, r);
      waited = there && !together(st) ? waited + dt : 0;
      if (waited > 5) { gatherPals(st); if (waited > 9) { released = true; waited = 0; } }
      if (c.act && !there && !used && reached(st, c.at, r + 2.5) && st.ctx.input.pressed('interact') && !st.ctx.interactions.active.length) early = st.s.elapsed + 0.5;
      if (early > st.s.elapsed && reached(st, c.at, r + 0.5) && together(st)) used = true;
      st.goal = { mode: c.act && there && together(st) ? 'use' : 'walk', at: c.at, with: !racing && pals[0] ? () => pals[pals.length - 1].at : undefined };
      step.progress = pals.length && !together(st) && (there || lag) ? `Wait for ${(lag ?? pals.find((p) => st.d(p.at) >= 10))!.who.name}` : undefined;
      if (c.act) return used;
      return there && together(st);
    },
    finish(st) {
      pals.forEach((p) => p.stand('idle', st.here));
      st.feel(0.2);
      if (c.act) { st.sound('pickup'); st.emote(anim(st.ctx, c.gesture ?? (host ? 'handoff' : 'pick_up'), 'interact'), 1, host?.at ?? c.at); }
      if (host) host.gesture(c.act ? anim(st.ctx, 'receive', 'cheer') : 'cheer', c.act ? 1 : 1.5);
      if (host && !c.done) passOn(st, host, itemIn(c.act));
      st.burst(c.at);
    },
    draw: (st, fx) => mark(st, fx, host ? host.at : c.at, c.icon ?? st.s.icon, !!host),
  });
}

export function follow(c: Common & { who: Char; from: XZ; to: XZ; pace?: number;   stops?: [number, Line[], number?][]; waitLine?: Line }): Step {
  let p: Person, path: Path, stops: [number, Line[], number?][] = [], pause = 0, arrived = false, nag = 0, fast = false, swap = 0;
  return beat(c, {
    at: c.from, on: 'foot', ahead: { uses: [c.who] },
    past: { to: c.to, host: c.who, before: (st) => { st.need(c.who, c.to); } },
    start(st) {
      st.unload();
      p = st.need(c.who, st.beside(st.here));
      path = st.walkRoute(p.at, c.to); stops = [...(c.stops ?? [])]; pause = 0.3; arrived = false; nag = 0; fast = false;
      p.walk(path, c.pace ?? 3.8, () => { arrived = true; });
      p.halt(true);
    },
    tick(st, dt, step) {
      const d = st.d(p.at);
      step.at = arrived ? c.to : [p.at[0], p.at[1]];
      st.goal = { mode: arrived ? 'walk' : 'lead', at: [p.at[0], p.at[1]] };
      if (arrived) { st.goal.at = c.to; step.progress = undefined; return st.d(c.to) < 6; }
      if (pause > 0) { pause -= dt; p.halt(true); step.progress = p.progress > 1 ? `${p.who.name} has paused` : undefined; return; }
      const w = stops[0];
      if (w && p.progress > w[0] * path.length && d < (w[2] === 0 ? 14 : 8)) {
        stops.shift();
        if (w[2] === 0) st.carry(w[1]);
        else { st.say(w[1], true); pause = w[2] ?? talkTime(w[1]); p.halt(true); p.gesture('talk', pause); p.face(st.here); return; }
      }
      const behind = p.halted ? d > 6 : d > 14;
      if (behind && !p.halted && c.waitLine && nag-- <= 0) { nag = 1; p.bark(c.waitLine); }
      p.halt(behind);
      const hurry = fast ? d < 6 : d < 3.5, mine = Math.hypot(st.P.velocity.x, st.P.velocity.z);
      if ((swap -= dt) <= 0 && !behind && (hurry !== fast || hurry)) { fast = hurry; swap = 2; p.setPace(fast ? clamp(mine * 1.1, (c.pace ?? 3.8) * 1.2, 8) : c.pace ?? 3.8); }
      step.progress = behind ? `Catch up with ${p.who.name}` : undefined;
    },
    draw: (st, fx) => mark(st, fx, p.at, c.icon ?? st.s.icon, true),
  });
}

interface Gusty {   which: number[];   toward?: XZ; size?: number; line?: Line }

export function gather(c: Common & { spots: XZ[]; prop: PropKind; from?: XZ; each?: Line[]; sound?: string; labels?: string[];   named?: boolean; gusty?: Gusty }): Step {
  let left: { at: XZ; o: ReturnType<Stage['prop']>; i: number; off: () => void; land: number; stop?: () => void }[] = [], n = 0, focus = -1, blown = new Set<number>(), age = 0, gusted = false, spoke = -9;
  const r = 2.2;
  return beat(c, {
    at: c.spots[0], on: 'foot', past: { still: true },
    ahead: c.from ? undefined : { props: c.spots.map((at, i) => ({ kind: c.prop, at, yaw: i, pickup: true, size: c.gusty?.size })) },
    open(st) {
      n = age = 0; focus = -1; blown = new Set(); gusted = false; spoke = -9;
      left = c.spots.map((at, i) => {
        const o = st.prop(c.prop, at, i, true);
        if (c.from) o.from(c.from);
        if (c.gusty?.size) o.o.children[0].scale.setScalar(c.gusty.size);
        return { at, o, i, land: 0, off: st.s.marker({ id: `story-item-${i}`, at, kind: 'package', label: c.labels?.[i] ?? 'Pick up' }) };
      });
    },
    tick(st, dt, step) {
      age += dt;
      const g = c.gusty;
      if (g && !gusted) for (const it of left) {
        if (gusted) break;
        if (!g.which.includes(it.i) || blown.has(it.i) || st.d(it.at) > 6) continue;
        blown.add(it.i);
        if (c.from && age < 2.2) continue;
        const on = kit.nearest(left.filter((q) => q !== it), it.at)[0]?.at ?? g.toward, hop = flit(st, it.o.o, it.at, st.here, on);
        if (!hop) continue;
        if (g.line) { st.say(g.line, true); spoke = age; }
        gusted = true; st.feel(0.15);
        it.at = hop.to; it.stop = hop.stop; it.land = age + 0.8; it.off();
        it.off = st.s.marker({ id: `story-item-${it.i}`, at: hop.to, kind: 'package', label: c.labels?.[it.i] ?? 'Pick up' });
      }
      for (const it of [...left]) if (age >= it.land && reached(st, it.at, r)) {
        it.stop?.();
        it.o.remove(() => st.here); it.off(); left.splice(left.indexOf(it), 1);
        st.sound(c.sound ?? 'pickup', 0.9, undefined, 1 + n * 0.08); if (c.sound) st.sound('collect', 0.45, undefined, 1 + n * 0.1); st.burst(it.at); st.feel(0.2);
        const l = c.each?.[c.named ? (n++, it.i) : n++];
        if (l && (age - spoke > 2.5 || !left.length)) { if (age - spoke > 2.5) st.say(l, true); else st.carry([l]); spoke = age; }
        if (focus === it.i) focus = -1;
      }
      if (!left.length) return true;
      const near = kit.nearest(left, st.here)[0], cur = left.find((q) => q.i === focus);
      if (!cur || st.d(cur.at) > st.d(near.at) + 25) focus = near.i;
      const f = left.find((q) => q.i === focus)!;
      step.at = f.at; step.progress = `${n}/${c.spots.length}`;
      st.goal = { mode: 'walk', at: f.at };
      for (const p of st.set.people.values()) if (p.escort) p.escort.goal = () => f.at;
    },
    close() { for (const it of left) { it.stop?.(); it.o.remove(); it.off(); } left = []; },
    draw(st, fx) {
      for (const it of left) if (it.i === focus || st.d(it.at) < 90) fx.beacon(it.at[0], it.at[1], 1.3, st.s.color, c.icon ?? 'delivery', it.i === focus && !st.s.sites.inVista(it.at));
    },
  });
}

export function pause(c: Common & { at: XZ; tick(st: Stage, dt: number): boolean }): Step {
  return beat(c, { at: c.at, hide: () => true, past: { still: true }, tick(st, dt) { st.goal = { mode: 'wait', at: st.here }; return c.tick(st, dt); } });
}


export function enterCar(c: Common & { at: XZ; riders?: Char[] }): Step {
  let pals: Person[] = [];
  return boarding(beat(c, {
    at: c.at, ahead: { uses: c.riders, boards: true },
    past: { still: true, after: (st) => {
      st.adoptCar();
      const v = st.car;
      if (!v) return;
      if (st.P.vehicle && st.P.vehicle !== v) st.ctx.services.vehicles.exit();
      if (!st.driving) st.ctx.services.vehicles.enter(v);
      v.indicator = null;
      for (const w of c.riders ?? []) st.seat(w);
    } },
    open(st, step) {
      pals = (c.riders ?? []).map((w, i) => st.need(w, st.beside(st.here, i)));
      pals.forEach((p, i) => { if (p.visible) st.follow(p, i, () => step.at, pals.length === 1); });
      if (!st.car && !partAllowed('drive:adopt-car')) st.adoptCar();
      if (st.car) { step.at = pos(st.car); if (st.world) st.s.cleanupStep(st.world.clear({ traffic: 0, buses: false }, { at: step.at, r: 15 })); else if (!st.sees(step.at, 300)) st.ctx.services.traffic?.clear?.(step.at[0], step.at[1], 15); }
    },
    tick(st, _dt, step) {
      st.adoptCar();
      const v = st.car;
      if (!v) { step.text = st.key(storyText('Find a car to drive (F)')); st.goal = { mode: 'enter', at: st.here }; return; }
      step.at = pos(v); st.goal = { mode: 'enter', at: step.at };
      const other = wrongCar(st.P.vehicle, v, st.carName); step.progress = other && st.key(other);
      runAhead(st, v, pals); getInFirst(st, v, pals);
      pals.forEach((p, i) => {
        if (p.visible && p.mode === 'follow' && dist(p.at, pos(v)) < 35 && st.d(pos(v)) < 30) p.walk(p.wayIn(v)?.at(-1) ?? st.door(v, p.at, i), 7.5);
      });
      return st.driving;
    },
    finish(st) { pals.forEach((p) => st.board(p.who)); if (st.car) st.car.indicator = null; },
    draw: (st, fx) => { if (st.car) { if (st.d(pos(st.car)) < 60) overCar(st, fx, st.car, 'taxi'); else fx.beacon(st.car.position.x, st.car.position.z, 3, st.s.color, 'taxi'); } },
  }), c.riders);
}

export interface Fragile { label: string; fail: string; hits?: Line[] }

export function drive(c: Common & { to: Stop; pickup?: Char[];   handoff?: Char; rush?: boolean; calls?: [number, Line[]][]; fragile?: Fragile;   way?: Wayside;   stunts?: Mischief }): Step {
  const stop = c.to, meets = !!(c.pickup || c.handoff);
  let way: EnRoute | null = null, along = 0, off = 0, stunts: Stunts | null = null, wobble = 0, steady: Steady | null = null;
  let at = stop.lane, facing = 0, settled = 0, sweepT = 0, jam = 0, began = false, patience = 6;
  const R = c.rush ? 13 : 11;
  if (c.par || c.fragile) failable(c, { trouble: c.par ? 'clock' : 'fragile', to: stop.lane, yaw: stop.yaw, pickup: c.pickup });
  let path: Path, turns: Turn[], s = 0, len0 = 1, again = 0, hold = 0, calls: [number, Line[]][], health = 100, loading = -1, riders: Person[] = [], hintT = 0, best = 0, handed = false;
  const plan = (st: Stage) => { path = st.route(st.here, at); turns = turnsOf(path); s = 0; again = 2; };
  const lineUp = (st: Stage, k: number) => {
    if (k === facing || riders.some((p) => st.sees(p.at, 250))) return;
    facing = k;
    const dir: XZ = [stop.dx * k, stop.dz * k];
    at = k > 0 || stop.oneway ? stop.lane : [2 * stop.center[0] - stop.lane[0], 2 * stop.center[1] - stop.lane[1]];
    (c.pickup ?? (c.handoff ? [c.handoff] : [])).forEach((who, i) => {
      const q = st.s.sites.open(waitingSpot(stop, dir, -1 - i * 1.6, 1, 2), 10, 0.7);
      if (riders[i]) { riders[i].place(q, kit.yawTo(q, at)); riders[i].stand('wave', at); } else riders[i] = st.s.elapsed > 1 ? st.enter(who, q, 'wave', at) : st.cast(who, q, 'wave', at);
    });
  };
  const guests = c.pickup ?? (c.handoff ? [c.handoff] : []);
  expect(c, {
    cast: guests.map((who, i) => ({ who, pose: 'wave' as const, face: stop.lane, at: (st: Stage) => st.s.sites.open(waitingSpot(stop, [stop.dx, stop.dz], -1 - i * 1.6, 1, 2), 10, 0.7) })),
    drive: { to: stop.lane, open: !!c.rush, lay: c.way ? (st, path) => EnRoute.ahead(st, c, path, c.way!) : undefined },
  });
  return raced(c, beat(c, {
    at, radius: R, on: 'car', music: c.rush ? 'chase' : c.par || c.fragile ? 'drive' : undefined, heat: () => 1 - health / 100,
    spoke: () => loading >= 0,
    past: { to: stop.lane, yaw: stop.yaw, pickup: c.pickup, after: (st) => { if (c.handoff) st.need(c.handoff, st.s.sites.open(waitingSpot(stop, [stop.dx, stop.dz], -1, 1, 2), 10, 0.7)); } },
    open(st) { loading = -1; riders = []; at = stop.lane; facing = settled = sweepT = jam = 0; began = false; if (meets) lineUp(st, 1); },
    idle(st) { if (loading >= 0) st.cut(); },
    start(st) {
      plan(st); len0 = Math.max(1, path.length);
      rescale(st, drivePar(path, !!c.rush));
      along = off = wobble = 0; way = null;
      stunts = c.stunts && partAllowed('mayhem:stunts') ? new Stunts(st, c.stunts) : null;
      hold = 0; calls = [...(c.calls ?? [])]; health = 100; loading = -1; hintT = 0; best = 0;
      const f = c.fragile, hits = [...(f?.hits ?? [])];
      let cool = -9;
      const hurt = (loss: number) => {
        if (!f || !loss || loading >= 0 || st.s.elapsed - cool < 1) return;
        loss *= pressure(st);
        cool = st.s.elapsed; health -= loss; wobble = 1; hintT = 0; st.sound('wood_break', 0.4 + loss / 60); st.feel(0.3 + loss / 50);
        if (health <= 35 && health + loss > 35 && health > 0) { st.s.hud.toast(`${f.label} can’t take much more!`, 3); st.sound('timer_tick'); }
        if (st.s.gauges) st.s.gauges.gauges[0].value = Math.max(0, health / 100);
        const l = hits.shift(); if (l) st.say(l, true);
        if (health <= 0) st.s.fail(f.fail);
      };
      if (f) { st.s.gauges = { title: 'Fragile cargo', gauges: [{ name: f.label, value: 1 }], ...(c.way?.cues.includes('easy') ? { line: `Bumps: stay under ${Math.round((c.way.limit ?? 11) * 2.237)} mph` } : {}) }; st.onCrash = (force) => hurt(spill(force)); }
      steady = f ? new Steady(st, path, (n) => { cool = -9; hurt(n); }) : null;
      if (c.rush) st.world?.open(path, 0, Math.max(0, path.length - 110)); else st.world?.calm(path);
      if (c.way) {
        const wayside = { ...c.way, forgive: !!c.stunts, jolt: () => { cool = -9; hurt(15); } };
        way = EnRoute.claim(st, c, path, wayside) ?? new EnRoute(st, path, wayside);
        if (!way.total) way = null; else if (!f) st.s.gauges = way.own;
        if (way && c.way.bonus && st.clock) st.clock.expect = way.total * c.way.bonus * 0.75;
      }
      layOut(st, path, way);
    },
    tick(st, dt, step) {
      const v = st.car!, d = st.d(at);
      if (c.fragile) {
        judgeKnocks(st);
        const m = v.object.getObjectByName('story-load');
        const rough = st.goal.cap !== undefined && v.speed > 5 ? 0.3 : 0;
        wobble = Math.max(rough, wobble - dt * 0.8);
        if (m && (wobble || m.rotation.x)) m.rotation.set(Math.sin(st.s.elapsed * 17) * 0.2 * wobble, 0, Math.cos(st.s.elapsed * 13) * 0.25 * wobble);
      }
      if (loading >= 0) {
        st.brake(v, dt); loading += dt;
        st.goal = { mode: 'wait', at };
        step.progress = c.handoff ? `Handing it to ${riders[0].who.name}` : `${riders.map((p) => p.who.name).join(' & ')} ${riders.length > 1 ? 'are' : 'is'} getting in`;
        if (!began && (Math.abs(v.speed) < 0.8 || loading > 0.8)) {
          began = true;
          const r = riders[0], [fx, fz] = yawForward(v.yaw), side = c.handoff && rightOf(pos(v), fx, fz, r.at) < 0 ? -1 : 1;
          doorShot(st, v, side, () => r.at);
          if (c.handoff) r.walk(st.door(v, r.at), 6, () => { handed = true; r.stand('idle', pos(v)); r.gesture(anim(st.ctx, 'receive', 'interact'), 1); st.sound('pickup'); passOn(st, r, itemIn(c.text), { car: v }); });
          else riders.forEach((p) => st.board(p.who, true));
        }
        const done = c.handoff ? handed : riders.every((p) => p.seat && !p.inDoorway);
        settled = done ? settled + dt : 0;
        if (settled <= (c.handoff ? 0.9 : 0.35) && loading < patience) return;
        if (!c.handoff) riders.forEach((p) => st.seat(p.who));
        return true;
      }
      st.goal = { mode: 'drive', at, race: !!c.rush, path };
      const q = path.project(st.here, Math.max(0, s - 20), s + 80);
      if (q.d < 15) s = q.s;
      let cue: string | undefined;
      if (d > 40) stunts?.tick(dt);
      if (way) {
        let m = way.path.project(st.here, Math.max(0, along - 30), along + 100);
        if (m.d > 25) m = way.path.project(st.here);
        off = m.d; if (off < 150) along = m.s;
        cue = way.tick(dt, along, off < 25 ? off : 1e3);
        if (c.fragile && st.s.gauges) st.s.gauges.aside = `${way.got}/${way.scored}`;
        if (way.path === path || (off < 15 && path.project(way.path.sample(Math.min(way.path.length, along + 60)).at, s, s + 120).d < 6)) st.goal = way.aim(st.goal, along, off);
      }
      if (steady) cue = steady.tick(dt, d) ?? cue;
      if ((again -= dt) <= 0 && q.d >= 15) plan(st);
      if ((sweepT -= dt) <= 0) {
        sweepT = 1;
        if (meets && d > 90 && path.length > 40) {
          const e = path.sample(path.length - 15), f = path.sample(path.length - 25), k = e.dx * stop.dx + e.dz * stop.dz;
          if (Math.abs(k) > 0.7 && f.dx * e.dx + f.dz * e.dz > 0.7) { lineUp(st, Math.sign(k)); step.at = at; }
        }
        if (c.rush && !st.world && d > 70 && d < 450) for (const k of [0, 40, 80]) { const m = path.sample(Math.max(0, path.length - k)).at; if (![-30, 0, 30].some((o) => st.sees(path.sample(clamp(path.length - k + o, 0, path.length)).at, 260))) st.ctx.services.traffic?.clear?.(m[0], m[1], 30); }
      }
      best = Math.max(best, 1 - (path.length - s) / len0);
      if (calls.length && best >= calls[0][0] && !st.busy && d > 70) {
        const l = calls.shift()![1];
        if (l.length > 1) st.carry(l); else st.chat(l);
      }
      for (const p of riders) if (d < 60 && p.mode === 'stand') p.face(st.here);
      const near = d < R || (d < R + 12 && !c.rush);
      hold = near && Math.abs(v.speed) < 5 ? hold + dt : 0;
      if ((hintT -= dt) <= 0 || (near && hold > 0)) {
        hintT = 0.25;
        const shared = offerTurn(st.ctx, turns, path, s, d < R || (d < 50 && !c.rush));
        const hint = d < R ? 'Stop here' : d < 50 && !c.rush ? 'Pull over here' : shared ? cue : driveHint(turnHint(turns, s), cue);
        step.progress = hint;
      }
      jam = c.rush && d < 30 && Math.abs(v.speed) < 4 ? jam + dt : 0;
      if (c.rush ? reached(st, at, R) || jam > 1 : hold > (d < R ? 0.25 : 1.5)) {
        st.burst(at); if (c.rush) st.accent(1); st.feel(c.rush ? 0.35 : 0.15); if (c.rush) st.sound('checkpoint', 0.7);
        if (!riders.length) return true;
        loading = 0; handed = false;
        patience = (c.handoff ? 4 : 6.5) + Math.max(0, ...riders.map((p) => st.d(p.at) - 8)) / 5;
        if (c.par) closeClock(st.s);
        if (c.then) st.carry(c.then);
      }
    },
    close(st) { if (loading >= 0) st.cut(0.6); way?.clear(); way = null; stunts = null; if (c.fragile) st.car?.object.getObjectByName('story-load')?.rotation.set(0, 0, 0); },
    finish(st) {
      steady?.finish();
      if (way?.scored) st.rate(tallyMark(way.got, way.scored), c.fragile ? 2 : 0.5);
      if (c.handoff) riders.forEach((p) => { p.stand('idle'); p.gesture('cheer', 3); passOn(st, p, itemIn(c.text), { car: st.car }); }); else riders.forEach((p) => { if (!p.seat && p.mode !== 'walk') st.board(p.who); });
      if (c.fragile) { const k = Math.max(0, Math.round(health)); st.rate(grade(k, 65, 95)); st.s.bonus += kit.five(k * 0.4); st.s.note = `${c.fragile.label} ${k}%`; st.s.data.intact = k; }
    },
    hide: () => loading >= 0,
    draw(st, fx) {
      if (loading >= 0) return;
      way?.draw(fx, along);
      if (c.rush) { const e = path.sample(Math.max(0, path.length - 12)).at; fx.gate(stop.center[0], stop.center[1], kit.yawTo(e, stop.center), clamp(stop.width + 2, 9, 16), WARM, 'finish', 0); return; }
      fx.beacon(at[0], at[1], 4.5, st.s.color, c.icon ?? (c.pickup ? 'intro' : c.handoff ? 'delivery' : 'taxi'));
    },
  }));
}

interface Convoy extends Common {
  path: Path; ride: Ride; speed: number;
  who: string;
  lead: number;
  near?: number; reach: number;
  calls?: [number, Line[]][];
  close?: Line; far: Line; lost: string;
  tricks?: { swag: Wayside; surge: Line; crawl: Line;   reply?: { ask: Line; yes: Line; no: Line } };
}

export const leader = (st: Stage) => st.s.data.leader as Driver | undefined;
const head = (path: Path, lead: number) => Math.min(lead, path.length * 0.2);

export function stageLeader(st: Stage, path: Path, ride: Ride, lead: number) {
  const old = leader(st);
  if (old) return old;
  const d = st.driver(ride, path, head(path, lead));
  if (d) st.s.data.leader = d;
  return d;
}

export function convoy(c: Convoy): Step {
  let d: Driver | null, lost = 0, calls: [number, Line[]][], told = -20, end = 0, sync = 0.6, closeT = 0, t = 0, panel: GaugePanel;
  let good = 0, all = 0, ease = 0, ask = 0, asked = false, nags = { close: 0, far: 0 };
  let tricks: [number, Trick][] = [], mood: '' | 'surge' | 'crawl' = '', moodT = 0, swag: EnRoute | null = null, along = 0, mid: Path;
  failable(c, { trouble: 'tail', to: c.path.sample(c.path.length).at, path: c.path });
  const near0 = c.near ?? 0, R = 200;
  const hold = c.near ? (c.near + c.reach) / 2.4 : 20;
  return beat(c, {
    at: c.path.sample(head(c.path, c.lead)).at, on: 'car', music: 'drive', heat: () => clamp(lost / 8, 0, 1),
    ahead: { car: leadCar(c.path, c.ride, c.lead), drive: { from: c.path.sample(0).at, to: c.path.sample(c.path.length).at, path: c.path } },
    past: { before: (st) => { stageLeader(st, c.path, c.ride, c.lead); } },
    open(st, step) { d = stageLeader(st, c.path, c.ride, c.lead); if (d) step.at = d.at; },
    start(st) {
      lost = end = closeT = t = 0; sync = 0.6; nags = { close: 0, far: 0 }; calls = [...(c.calls ?? [])]; told = -20;
      panel = { title: 'Convoy', aside: '', gauges: [{ name: 'In sync', value: sync }] };
      if (!d) return;
      st.s.gauges = panel;
      st.world?.calm(c.path);
      d.yieldTo = () => st.s.here;
      d.skill = c.speed > 16 ? 0.7 : 0.45;
      const q = d; st.frame(() => q.at, 1.5);
      mid = c.path; moodT = good = all = ease = ask = 0; asked = false; mood = ''; along = mid.project(st.here).s;
      tricks = c.tricks ? tricksAlong(mid) : [];
      swag = tricks.length && c.tricks ? new EnRoute(st, mid, c.tricks.swag, false) : null;
      if (swag) swag.planned = tricks.filter(([, k]) => k === 'swag').length;
    },
    close() { swag?.clear(); swag = null; },
    idle() { if (d) d.want = 0; },
    tick(st, dt, step) {
      if (!d) return true;
      t += dt;
      const raw = d.gap(st.here), near = st.d(d.at), gap = d.live ? Math.sign(raw || 1) * near : raw;
      d.want = leadSpeed(c.speed, gap, c.reach);
      if (t < 4) d.want = Math.max(d.want, c.speed * 0.8);
      const mine = swag ? mid.project(st.here, Math.max(0, along - 40), along + 160) : { s: 0, d: 0 }, lead = tricks.length ? mid.project(d.at).s : 0;
      if (swag) along = mine.s;
      if (swag && c.tricks && tricks.length && lead > tricks[0][0] && !mood && !d.done) {
        const kind = tricks.shift()![1];
        if (kind === 'swag') { const o = d.car.position; swag.add(Math.max(mine.s + 20, lead + 2), 'grab', { x: o.x, y: o.y + 1.3, z: o.z }); st.sound('impact_soft', 0.8, d.at); }
        else { mood = kind; moodT = 0; instruct(st, c.tricks[kind]); st.sound('horn_double', 0.6, d.at); }
      }
      ease -= dt;
      if (mood) {
        moodT += dt;
        if (mood === 'surge') d.want = gap < 85 ? c.speed * 1.4 : leadSpeed(c.speed, gap, c.reach * 1.3);
        else d.want = gap < -5 ? c.speed : 6;
        if (moodT > (mood === 'surge' ? 7 : 6)) { mood = ''; ease = 5; }
      }
      const cue = swag?.tick(dt, mine.s, mine.d < 25 ? 0 : 1e3), reply = c.tricks?.reply;
      if (reply && !d.done) {
        if (!asked && !mood && !cue && ease < 3 && near < 80 && d.portion > 0.3 && (!st.busy || d.portion > 0.6) && roomToAsk(tricks, lead, c.speed)) { asked = true; ask = 7; st.sound('horn_double', 1, d.at); instruct(st, reply.ask); st.feel(0.2); }
        else if (ask > 0) {
          ask -= dt;
          const honk = st.ctx.input.pressed('horn');
          if (honk || ask <= 0) {
            ask = 0; st.chat([honk ? reply.yes : reply.no]);
            if (honk) { good += 3; all += 3; sync = keepSync(sync, true, 3); st.s.bonus += 5; st.s.hud.toast('Honk answered! +$5', 1.8); st.sound('collect', 0.6); st.burst(d.at, 20); st.feel(0.2); }
          }
        }
      }
      const honkHint = ask > 0 ? st.key(`Honk back at ${c.who} ${st.ctx.input.usingPad ? '(L3)' : '(H)'}`) : undefined;
      step.at = d.at;
      st.goal = { mode: 'convoy', at: d.at, gap: hold, path: d.live ? undefined : d.path };
      const aim = swag && mine.d < 15 ? swag.aim({ mode: 'sweep', at: swag.next()?.at ?? d.at, path: mid }, mine.s, 0) : null;
      if (aim?.lane !== undefined && !d.done) st.goal = aim;
      if (ask > 0 && ask < 6) st.goal.honk = true;
      if (calls.length && d.portion >= calls[0][0] && !st.busy && !mood && !ask) {
        const l = calls.shift()![1];
        if (l.length > 1) st.carry(l); else st.chat(l);
      }
      if (d.done) {
        if (!end) { st.rate(all > 5 ? grade(good / all, 0.6, 0.92) : grade(sync, 0.5, 0.8), 1.5); if (swag?.items.length) st.rate(tallyMark(swag.got, swag.items.length)); d.want = 0; st.s.bonus += kit.five(sync * 30); st.sound('checkpoint', 0.7); st.s.gauges = null; }
        end += dt; d.park();
        step.progress = `Pull in behind ${c.who}`;
        return near < (c.near ? 60 : 35) || end > 10;
      }
      const crowding = near < near0 && t > 3, lagging = near > c.reach * (mood === 'surge' || ease > 0 ? 1.3 : 1) && t > 4, ahead = gap < -8;
      closeT = crowding ? closeT + dt : 0;
      if (t > 3) { sync = keepSync(sync, !crowding && !lagging && !ahead, dt); all += dt; if (!crowding && !lagging && !ahead) good += dt; }
      if (swag?.total) panel.line = `${c.tricks!.swag.title}: ${swag.got}/${swag.total}`;
      panel.gauges[0].value = sync;
      panel.aside = `${Math.round(d.portion * 100)}% of the way`;
      const was = lost;
      lost = t > 6 ? loseTimer(lost, near, dt, R) : 0;
      if (lost > 0 && !was) { st.feel(0.4); st.sound('timer_tick'); }
      if (t - told > 14 && !ask && !instructing(st)) {
        if (closeT > 1.5 && c.close) { told = t; st.chat([again(c.close, nags.close++)]); } else if (near > Math.max(c.reach * 1.6, 110)) { told = t; st.chat([again(c.far, nags.far++)]); }
      }
      if (lost > 18) { st.s.fail(c.lost); return; }
      step.progress = lost > 0 ? `Falling behind! ${Math.ceil(18 - lost)} s` : ahead ? `Let ${c.who} lead` : crowding ? 'Give them some room' : honkHint ?? (lagging ? `Catch up with ${c.who}` : cue ?? (mood === 'surge' ? `${c.who} is showing off. Keep up!` : mood === 'crawl' ? `${c.who} is crawling. Hang back!` : 'Nice and together'));
    },
    draw(st, fx) { swag?.draw(fx, along); if (d) { overCar(st, fx, d.car, d.done ? 'check' : 'intro', 1.5); if (st.d(d.at) > 110) fx.beacon(d.at[0], d.at[1], 4, lost > 0 ? ALERT : GOOD, 'intro'); } },
  });
}

export function retire(st: Stage, onward: Path) {
  const d = leader(st);
  if (!d) return;
  st.s.data.leader = undefined;
  const at = d.at, fx = -Math.sin(d.car.yaw), fz = -Math.cos(d.car.yaw);
  const split = onward.sample(Math.min(260, onward.length * 0.5));
  const tries: XZ[] = [[split.at[0] - split.dz * 250, split.at[1] + split.dx * 250], [split.at[0] + split.dz * 250, split.at[1] - split.dx * 250], onward.sample(onward.length).at];
  for (const to of tries) {
    const r = st.route(at, st.s.sites.open(to, 20)), ahead = r.sample(25).at;
    if (r.points.length > 2 && (ahead[0] - at[0]) * fx + (ahead[1] - at[1]) * fz > 5 && d.leave(r.points.map((q) => q.at))) { d.want = 26; return; }
  }
  d.park(); d.leaving = true;
}
export function regroup(c: Common & { at: XZ; who: Char; with?: Char[] }): Step {
  let p: Person, spot: XZ, pals: Person[] = [];
  return beat(c, {
    at: c.at, ahead: { uses: [c.who, ...(c.with ?? [])] },
    past: { host: c.who, crew: c.with, before: (st) => { const d = leader(st); if (d) { d.park(); d.car.unoccupied = true; } st.need(c.who, c.at); } },
    open(st, step) {
      const d = leader(st);
      pals = [];
      if (d) {
        d.park(); d.car.unoccupied = true;
        const side = st.s.sites.open(st.door(d.car, c.at), 14, 1.2);
        spot = dist(d.at, c.at) < 25 ? c.at : dist(side, d.at) < 20 ? side : d.at;
      } else spot = c.at;
      const out = d && !st.get(c.who) ? ownerOut(st, c.who, d.car) ?? ownerOutNear(st, c.who, d.car) : null;
      p = st.get(c.who) ?? (d ? st.cast(c.who, st.door(d.car, spot, 0.4)) : st.enter(c.who, spot, 'wave'));
      if (d) { if (!out) d.car.doors?.use({ world: spot }, { entering: false, sound: false }); onceOut(p, () => { st.sound('car_door', 0.8, d.at); st.send(p, spot, 'wave'); }); }
      step.at = spot;
    },
    tick(st, _dt, step) {
      if (st.P.vehicle) {
        const near = st.d(spot) < 100;
        step.progress = near ? st.key('Stop and get out (F)') : undefined;
        st.goal = near ? { mode: 'exit', at: spot } : { mode: 'drive', at: spot };
        return;
      }
      if (!st.onFoot) return;
      step.progress = undefined;
      if (!pals.length && c.with) { st.unload(); pals = c.with.map((w, i) => st.need(w, st.beside(st.here, i))); pals.forEach((q, i) => st.follow(q, i, () => spot, pals.length === 1)); }
      st.goal = { mode: 'walk', at: p.at };
      return st.d(p.at) < 3.8;
    },
    finish() { pals.forEach((q) => q.stand('idle')); },
    draw: (st, fx) => mark(st, fx, p.at, c.icon ?? st.s.icon, true),
  });
}
