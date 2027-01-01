import { partAllowed, partOr, storyStepAllowed } from '../../peaceful-story/gate.ts';
import { alsoPast, holdForPast, nextPast, pastOn, skipInner, turnedRough } from '../../peaceful-story/skip.ts';
import type { XZ } from '../../../../core/data.ts';
import type { Vehicle } from '../../../vehicles/api.ts';
import type { Markers } from '../../fx.ts';
import { dist } from '../../graph.ts';
import type { Icon } from '../../icons.ts';
import { Duel, lineFrom, RIVALRIES, type Rivalry } from '../../nstory/duel.ts';
import type { EnRoute, Wayside } from '../../packs/story/enroute.ts';
import type { Path } from '../../graph.ts';
import { beat, stageOf, type Common, type Def } from '../../packs/story/beats.ts';
import { parseLine, who as cast, type Line } from '../../packs/story/cast.ts';
import { pos } from '../../packs/story/driver.ts';
import { allowanceFor, paceMark } from '../../packs/story/pacing.ts';
import type { Person } from '../../packs/story/person.ts';
import { clamp } from '../../packs/story/rules.ts';
import type { Char, Stage } from '../../packs/story/stage.ts';
import { kit, type Step } from '../../plan.ts';
import { clearCourse } from '../../play-world/finale/keep.ts';
import { forced } from './plan.ts';
import type { Call, Fair } from './contract.ts';

export const GOLD = '#ffc531', GOOD = '#5dffa0', ALERT = '#ff5148';

export function startClock(st: Stage, par: number, slack = 0) {
  const s = st.s;
  s.time = s.data.given = allowanceFor(par) + slack;
  st.clock = { par, from: s.elapsed, gift: 0, expect: 0 };
  st.ctx.state.stamina = 100;
}
export function retime(st: Stage, par: number) {
  const k = st.clock, s = st.s;
  if (!k || s.time === undefined) return;
  const more = allowanceFor(par) - allowanceFor(k.par);
  k.par = par; s.time = Math.max(1, s.time + more); s.data.given += more;
}
export function stopClock(st: Stage, weight = 1): number {
  const k = st.clock, s = st.s;
  if (s.time === undefined || !k) { s.time = undefined; return 0.6; }
  const v = paceMark(s.elapsed - k.from - (k.gift - k.expect) / 2, k.par);
  if (weight) st.rate(v, weight);
  if (s.plan.bonus) s.bonus += s.plan.bonus * clamp((v - 0.3) / 0.6, 0, 1) * 0.35;
  st.clock = null; s.time = undefined;
  return v;
}

export function heard(st: Stage, lines: Line[]): Line[] {
  return lines.filter((l) => {
    const who = parseLine(l)[0];
    if (!who || /text/i.test(who)) return true;
    const p = st.set.people.get(who);
    return !!p && (p.seat ? p.seat.car === st.car : st.d(p.at) < 40);
  });
}

export const hornKey = (st: Stage) => (st.ctx.input.usingPad ? '(L3)' : '(H)');
export const useKey = (st: Stage) => (st.ctx.input.usingPad ? '(X)' : '(E)');

export const prompt = (st: Stage, label: string, enabled: () => boolean, run: () => void) => st.s.cleanupStep(st.s.prompt({ label, at: null, enabled, run }));

export function mark(st: Stage, fx: Markers, at: XZ, icon: Icon = st.s.icon, color = st.s.color, person = false) {
  if (person && st.d(at) < 90) { fx.cue(at[0], at[1], color, icon); return; }
  fx.beacon(at[0], at[1], 1.6, color, icon, !st.s.sites.inVista(at));
}

export function letOut(st: Stage, p: Person | undefined, toward: XZ = st.here) {
  const v = p?.seat?.car;
  if (!p || !v) return p;
  const own = p.wayOut, at = own && !st.s.sites.blocked(own) && dist(own, st.here) > 0.9 ? own : st.door(v, toward);
  p.alight(at, kit.yawTo(at, st.here));
  st.sound('car_door', 0.6, at);
  return p;
}

export const task = (c: Omit<Common, 'par'>, b: Def): Step => beat(c, { music: 'quest', ...b });

interface Hooks { enter?(st: Stage): void; tick?(st: Stage, dt: number): boolean | void; done?(st: Stage): void; close?(st: Stage): void }
export function also(step: Step, h: Hooks): Step {
  const sc = step.script!;
  alsoPast(step, { before: h.enter, after: h.done });
  step.script = {
    ...sc,
    enter: (s) => { sc.enter?.(s); h.enter?.(stageOf(s)); },
    tick: (s, dt) => { const over = sc.tick?.(s, dt) || h.tick?.(stageOf(s), dt); if (over) h.done?.(stageOf(s)); return over; },
    exit: (s) => { sc.exit?.(s); h.close?.(stageOf(s)); },
  };
  return step;
}

export function fork(c: Call, o: Omit<Common, 'par'> & { options: { id: 'bold' | 'safe'; at: XZ; act: string; icon?: Icon; color?: string; lines?: Line[] }[]; pick(id: 'bold' | 'safe'): void }): Step {
  const st = c.st;
  let took: (typeof o.options)[number] | undefined;
  const left = o.options.filter((q) => partAllowed(`finale:${q.id}`) && storyStepAllowed(q.act, 'story-5'));
  if (left.length !== o.options.length) o = { ...o, options: left };
  return task(o, {
    at: o.options[0]?.at ?? c.spot, on: 'foot',
    past: { still: true, after: () => o.pick(o.options[0]?.id ?? 'safe') },
    open() {
      took = undefined;
      o.options.forEach((q, i) => {
        st.s.cleanupStep(st.s.marker({ id: `finale-fork-${i}`, at: q.at, kind: 'goal', label: q.act, color: q.color ?? GOLD }));
        prompt(st, q.act, () => !took && st.onFoot && st.d(q.at) < 3.5, () => { took = q; });
      });
    },
    tick(_st, _dt, step) {
      if (took) return true;
      const q = kit.nearest(o.options, st.here)[0];
      step.at = q.at; step.progress = 'Your call';
      const aim = o.options.find((x) => x.id === forced.pick) ?? o.options[0];
      st.goal = { mode: st.d(aim.at) < 3 ? 'use' : 'walk', at: aim.at };
    },
    finish() { st.sound('pickup'); st.emote('interact', 1, took!.at); st.burst(took!.at); if (took!.lines) st.say(took!.lines, true); o.pick(took!.id); },
    draw(_st, fx) { for (const q of o.options) fx.beacon(q.at[0], q.at[1], 1.8, q.color ?? GOLD, q.icon ?? 'check'); },
  });
}

export function rideAlong(p: Person, v: Vehicle) {
  (p as unknown as { drop?(): void }).drop?.();
  p.board(v, 1);
}

export function rideWithChip(st: Stage, who: Char, car: () => Vehicle | null) {
  const seat = () => {
    const v = car();
    if (!v || !st.s.live || st.s.data.arrived) return false;
    const p = st.get(who) ?? [...st.set.leaving].find((q) => q.who.name === cast(who).name);
    if (p?.seat?.car === v) return false;
    if (p?.visible && (st.sees(p.at, 100) || st.d(p.at) < 60)) return true;
    rideAlong(st.get(who) ?? st.cast(who, pos(v)), v);
    return false;
  };
  if (seat()) st.set.movers.add(seat);
}

export function raceChip(f: Fair, step: Step, r: Partial<Rivalry> = {}, edge = 0): Step {
  const sc = step.script!, st = f.st, rival: Rivalry = { ...RIVALRIES['Confetti run'], ...r, joins: true };
  let duel: Duel | null = null, reopen = () => {};
  step.script = {
    ...sc,
    enter: (s) => {
      sc.enter?.(s); duel = null; s.data.laid = undefined;
      reopen();
      reopen = s.elapsed < 1 && st.car ? clearCourse(st, st.route(pos(st.car), f.gate.lane)) : () => {};
    },
    tick: (s, dt) => {
      duel?.tick(dt);
      const done = sc.tick?.(s, dt), l = s.data.laid as { route: Path; way: EnRoute | null } | undefined;
      if (l) {
        s.data.laid = undefined;
        duel = Duel.begin(st, rival, lineFrom(st.here, l.route), l.way);
        if (duel && edge) {
          const pace = duel.pace, want = pace.want.bind(pace), by = edge * (l.way?.total ?? 3);
          pace.want = (share) => { const own = pace.edge; pace.edge = own + by; const g = want(share); pace.edge = own; return g; };
        }
        if (duel) { rideWithChip(st, f.last, () => (st.s.data.duel as Duel | undefined)?.d.car ?? null); }
      }
      if (done) { duel?.finish(); f.ledger.arrival = { ...f.ledger.arrival, won: duel ? duel.over === 'won' : true }; }
      else if (duel) st.goal = duel.aim(st.goal);
      return done;
    },
    draw: (s, fx) => { sc.draw?.(s, fx); if (st.driving) duel?.draw(fx); },
    exit: (s) => { sc.exit?.(s); reopen(); if (duel && !duel.over) duel.d.park(); duel = null; },
  };
  alsoPast(step, { after: () => { f.ledger.arrival ??= { won: true }; } });
  return step;
}


export function sayFirst(st: Stage, lines: Line[]) {
  const v = st as unknown as { queue?: [string, string][]; filler?: boolean };
  if (!lines.length) return;
  if (!Array.isArray(v.queue) || v.filler) { st.say(lines, true); return; }
  v.queue.unshift(...lines.map(parseLine));
}

export function later(st: Stage, make: () => Step[]): Step {
  let queue: Step[] = [], cur: Step | null = null;
  const sync = () => { if (cur) { step.text = cur.text; step.at = cur.at; step.progress = cur.progress; step.radius = cur.radius; } };
  const end = () => { const k = st.clock; cur?.script?.exit?.(st.s); cur = null; if (st.s.time !== undefined) st.clock = k; };
  const next = (): boolean => {
    end(); cur = nextPast(st, queue);
    if (cur) { holdForPast(st, cur); cur.script?.enter?.(st.s); if (turnedRough(st, cur)) { const c = cur; end(); skipInner(st, c); return next(); } }
    sync(); return !!cur;
  };
  const step: Step = {
    type: 'custom', text: '', at: st.here, radius: 4,
    script: {
      enter: () => { cur = null; queue = [...make()]; next(); },
      tick: (s, dt) => { if (!cur) return true; const c = cur, over = keepClock(st, () => c.script?.tick?.(s, dt)); if (turnedRough(st, c)) { end(); skipInner(st, c); return !next(); } sync(); return over ? !next() : false; },
      draw: (s, fx) => cur?.script?.draw?.(s, fx),
      hide: () => !cur || !!cur.script?.hide?.(),
      exit: () => end(),
    },
  };
  return step;
}

export function keepClock<T>(st: Stage, fn: () => T): T {
  const k = st.clock, s = st.s;
  if (!k || !s.data.settled || s.time === undefined) {
    const r = fn();
    if (k && st.clock === k && !st.P.vehicle && st.onFoot) s.data.settled = true;
    return r;
  }
  const from = k.from, par = k.par, time = s.time;
  const r = fn();
  if (st.clock === k && k.from !== from) {
    k.from = from;
    if (k.par === par && s.time !== undefined && s.time > time) s.time = time;
  }
  return r;
}

const TRAILED = ['Lost property', 'Buying time', 'Loose pieces', 'Street cred', 'Early fans', 'Confetti run'];
export function trailFor(w: Wayside) {
  if (TRAILED.includes(w.title)) return w.title;
  if (w.cues.some((c) => partOr('cue', c, 'grab') === 'smash')) return 'Confetti run';
  return ({ acorn: 'Loose pieces', suitcase: 'Street cred', bag: 'Early fans' } as Record<string, string>)[w.prop ?? ''] ?? 'Lost property';
}
