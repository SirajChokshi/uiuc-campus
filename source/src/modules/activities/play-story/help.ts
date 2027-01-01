import { storyKept } from '../free-roam/story.ts';
import { holdForPast, watchStory, type Past } from '../peaceful-story/skip.ts';
import { storyStepAllowed } from '../peaceful-story/gate.ts';
import type { XZ } from '../../../core/data.ts';
import { yawForward, yawFromDir } from '../../../core/geo.ts';
import type { Vehicle } from '../../vehicles/api.ts';
import { dist, type Path } from '../graph.ts';
import { callOff } from '../nfollow/hopin.ts';
import type { Stop } from '../packs/story/atlas.ts';
import { CHIP_CAR } from '../packs/story/cast.ts';
import { pos, type Driver } from '../packs/story/driver.ts';
import type { Person } from '../packs/story/person.ts';
import { resumeAt, type Resume, type Saved } from '../packs/story/resume.ts';
import type { Char, Stage } from '../packs/story/stage.ts';
import type { Session } from '../packs.ts';
import { kit, type Step } from '../plan.ts';
import { ease, offerWay } from './bridge.ts';
import { comfort, known, relief, type Trouble } from './voices.ts';

export const EASE_AFTER = 2, SKIP_AFTER = 3;
const SKIPPED = 'Section skipped';

export interface Section {
  trouble: Trouble;
  to: XZ;
  yaw?: number;
  path?: Path;
  pickup?: Char[];
  crew?: Char[];
  host?: Char;
  settle?(st: Stage): void;
}

const sections = new WeakMap<object, Section>(), byStep = new WeakMap<Step, Section>(), riders = new WeakMap<Step, Char[]>();
export const failable = (c: object, s: Section) => { sections.set(c, s); };
export const boarding = (step: Step, who: Char[] = []) => { riders.set(step, who); return step; };
export function enlist(c: object, step: Step) { const s = sections.get(c); if (s) byStep.set(step, s); }
export const sectionOf = (step: Step | undefined) => (step ? byStep.get(step) : undefined);
export const ridersOf = (step: Step | undefined) => (step ? riders.get(step) : undefined);

let streak = { id: '', index: -1, n: 0 };
let armed = false;
const resumed = new Set<string>();
let forfeited = '';

export const easeFor = (n: number) => (n < EASE_AFTER ? 1 : n < SKIP_AFTER ? 0.75 : 0.6);
export const extraTime = (n: number, given: number) => (n < EASE_AFTER ? 0 : Math.max(10, Math.ceil(given * (n < SKIP_AFTER ? 0.3 : 0.45))));

interface Run {
  id: string; steps: Step[]; from: number; host: string;
  past: number;
  ease: number;
  carry: { ready: boolean; t: number } | null;
  dark: boolean;
}
const runs = new WeakMap<object, Run>();
const runOf = (st: Stage) => runs.get(st.s);

export const pressure = (st: Stage) => runOf(st)?.ease ?? 1;
export const carrying = (st: Stage) => !!runOf(st)?.carry;

function speaker(st: Stage, r: Run) {
  const near = [...st.set.people.values()].filter((p) => known(p.who.name) && (p.seat ? p.seat.car === st.car : st.d(p.at) < 30));
  return (near.find((p) => p.who.name === r.host) ?? near[0])?.who.name ?? r.host;
}

export function skipFrom(id: string, steps: Step[], kept: Saved | null): { at: Saved; cp: Resume } | null {
  const saved = kept?.id === id ? null : storyKept(id), at = saved && saved.total === steps.length ? resumeAt(steps[saved.index]) : undefined;
  resumed.delete(id);
  if (saved && at && !armed) { resumed.add(id); return { cp: at, at: saved }; }
  if (!armed || streak.id !== id || !sectionOf(steps[streak.index])) return null;
  const j = streak.index;
  for (let i = j; i >= 0; i--) {
    const cp = resumeAt(steps[i]);
    if (cp) return { cp, at: kept?.id === id && kept.index === i && kept.total === steps.length ? kept : { id, index: i, total: steps.length, marks: [], bonus: 0, note: '', data: {} } };
    if (!sectionOf(steps[i])) break;
  }
  const crew = riders.get(steps[j - 1]);
  if (!crew) return null;
  const lane = steps[j - 1].at;
  const stop: Stop = { name: '', lane, yaw: 0, center: lane, dx: 0, dz: -1, width: 8, oneway: false, curb: lane };
  return {
    at: { id, index: j, total: steps.length, marks: [], bonus: 0, note: '', data: {} },
    cp: { car: stop, crew, setup: (st) => {
      const f = st.followers[0], chip = st.get('chip');
      if (f && chip) chip.board(f.car, 0);
    } },
  };
}

export function lendSpot(cp: Resume, st: Stage): Resume {
  const v = st.car;
  return cp.car && !cp.car.name && v ? { ...cp, car: { ...cp.car, lane: pos(v), yaw: v.yaw } } : cp;
}

export function beginHelp(st: Stage, id: string, steps: Step[], from: number, host: string, skip: boolean) {
  if (resumed.delete(id)) skip = false;
  if (streak.id !== id) { streak = { id, index: -1, n: 0 }; offerWay(null); }
  if (forfeited !== id || !st.s.retried) forfeited = '';
  const r: Run = { id, steps, from, host, past: skip ? streak.index : -1, ease: 1, carry: null, dark: false };
  runs.set(st.s, r);
  st.s.data.sections = steps.slice(from).flatMap((q, i) => (sectionOf(q) && storyStepAllowed(q.text, id) ? [i] : []));
  watchStory(st, (g, p: Past) => place(g, { ...p, trouble: 'clock' }));
  if (skip) forfeited = id;
  if (forfeited === id) { st.s.award = null; st.s.note = SKIPPED; }
  armed = false;
  if (skip || streak.n < SKIP_AFTER) offerWay(null);
  ease(1);
  st.s.cleanup(() => { ease(1); if (r.dark) { r.dark = false; void st.s.hud.fade(0, 0.3); } });
}

const indexIn = (st: Stage, r: Run) => st.s.plan.steps.indexOf(st.s.step) + r.from;

export function enterHelp(st: Stage) {
  const r = runOf(st);
  if (!r) return;
  const j = indexIn(st, r), sec = sectionOf(r.steps[j]);
  holdForPast(st, st.s.step);
  r.ease = 1; r.carry = null; ease(1);
  if (streak.index >= 0 && j > streak.index) streak = { id: r.id, index: -1, n: 0 };
  if (r.past >= j && sec) { r.carry = { ready: false, t: 0 }; void cover(st, r, sec); return; }
  if (r.dark) { r.dark = false; if (st.world) st.world.covered = false; void st.s.hud.fade(0, 0.5); }
  if (sec && streak.index === j) ease(r.ease = easeFor(streak.n));
}

export function easeHelp(st: Stage) {
  const r = runOf(st), sec = sectionOf(st.s.step);
  if (!r || !sec || r.ease >= 1) return;
  if (sec.trouble === 'clock' && st.s.time !== undefined) {
    const more = extraTime(streak.n, st.s.data.given || st.s.time);
    st.grant(more);
    st.s.hud.toast(`Helping hand: +${more} seconds`, 4);
  } else st.s.hud.toast(sec.trouble === 'fragile' ? 'Helping hand: sturdier cargo' : sec.trouble === 'tail' ? 'Helping hand: a slower lead and more time to catch up' : 'Helping hand: fewer boxes needed', 4);
  st.say(comfort(sec.trouble, speaker(st, r)), true);
}

function groundAt(st: Stage, p: XZ) { return st.set.crowd.height(p); }

function freeSpot(st: Stage, at: XZ, yaw: number, mine: Vehicle): XZ {
  const S = st.ctx.services, [fx, fz] = yawForward(yaw);
  if (!st.world) { S.traffic?.clear?.(at[0], at[1], 25); }
  else st.world.clear({ traffic: 0, parked: true, buses: false }, { at, r: 25 });
  return (st.world ? [0, -7, 7, -14, 14, -21, 21] : [0, -7, 7, -14]).map((k): XZ => [at[0] + fx * k, at[1] + fz * k]).find((q) => !S.vehicles.near(q[0], q[1], 4).some((o) => o !== mine)) ?? at;
}

function putDown(p: Person, at: XZ, look: XZ) {
  const yaw = kit.yawTo(at, look);
  if (p.seat) p.alight(at, yaw);
  p.place(at, yaw); p.stand('idle', look); p.watch = true;
}

async function cover(st: Stage, r: Run, sec: Section) {
  const s = st.s, c = r.carry!, S = st.ctx.services;
  try {
    if (!r.dark) { r.dark = true; await s.hud.fade(1, s.elapsed < 0.5 ? 0 : 0.3); }
    if (!s.live) return;
    if (st.world) st.world.covered = true;
    await place(st, sec);
  } catch (e) { console.warn('[story] skip', e); }
  c.ready = true;
}

async function place(st: Stage, sec: Section) {
  const s = st.s, S = st.ctx.services;
  {
    st.adoptCar();
    if (sec.yaw !== undefined || sec.path) {
      const v = st.car;
      if (v) {
        if (s.car !== v) { if (st.P.vehicle) S.vehicles.exit(); S.vehicles.enter(v); }
        callOff(st);
        let to = sec.to, yaw = sec.yaw ?? 0;
        if (sec.path) {
          const L = sec.path.length, end = sec.path.sample(L), back = sec.path.sample(Math.max(0, L - 16));
          const d = s.data.leader as Driver | undefined;
          if (st.world) st.world.clear({ traffic: 0, parked: true, buses: false }, { at: end.at, r: 30 }); else S.traffic?.clear?.(end.at[0], end.at[1], 30);
          if (d) { d.park(); d.car.place(end.at[0], groundAt(st, end.at), end.at[1], yawFromDir(end.dx, end.dz), 0); }
          to = back.at; yaw = yawFromDir(back.dx, back.dz);
        }
        to = freeSpot(st, to, yaw, v);
        await s.teleport(to, yaw);
        if (!s.live) return;
        if (dist(pos(v), to) > 3) v.place(to[0], groundAt(st, to), to[1], yaw, 0);
        if (s.car !== v) S.vehicles.enter(v);
        for (const w of sec.pickup ?? []) st.seat(w);
        const rival = s.data.rival as Driver | undefined;
        if (rival) { s.data.rival = undefined; if (st.get('chip')?.seat?.car === rival.car) st.exit('chip'); st.dismiss(rival); }
        tagAlong(st, to, yaw);
      }
    } else {
      if (st.P.vehicle) S.vehicles.exit();
      st.unload();
      const from = st.here, d = dist(from, sec.to) || 1, back = Math.min(2.5, d);
      const near: XZ = [sec.to[0] + ((from[0] - sec.to[0]) / d) * back, sec.to[1] + ((from[1] - sec.to[1]) / d) * back];
      const to = s.sites.blocked(near) ? sec.to : near;
      await s.teleport(to, kit.yawTo(to, sec.to));
      if (!s.live) return;
      const host = sec.host && st.get(sec.host);
      if (host && (dist(host.at, sec.to) > 6 || host.mode === 'walk')) putDown(host, st.beside(sec.to, 0, 1.8), to);
      (sec.crew ?? []).forEach((w, i) => { const p = st.need(w, st.beside(to, i + 1)); putDown(p, st.beside(to, i + 1, 2.6, sec.to), sec.to); });
    }
    st.prev = st.here;
  }
}

function tagAlong(st: Stage, to: XZ, yaw: number) {
  const f = st.followers[0];
  if (!f || dist(pos(f.car), to) < 40) return;
  const inside = [...st.set.people.values()].filter((p) => p.seat?.car === f.car).map((p) => p.who);
  inside.forEach((w) => st.exit(w));
  st.parkFollowers(true);
  const [fx, fz] = yawForward(yaw), lane: XZ = [to[0] - fx * 14, to[1] - fz * 14];
  const g = st.shadow(CHIP_CAR, { name: '', lane, yaw, center: lane, dx: fx, dz: fz, width: 8, oneway: false, curb: lane });
  if (g) inside.forEach((w) => st.cast(w, lane).board(g.car, 0));
}

export function waiting(st: Stage, dt: number) {
  const c = runOf(st)?.carry;
  if (!c) return false;
  st.s.time = undefined; st.clock = null;
  st.goal = { mode: 'wait', at: st.here };
  if (st.car && st.driving) st.s.hold(st.car);
  if (!c.ready) return true;
  return (c.t += dt) < 0.2;
}

export function finishCarried(st: Stage, finish: () => void) {
  const r = runOf(st)!, s = st.s, sec = sectionOf(s.step)!, bonus = s.bonus, j = indexIn(st, r);
  st.quiet(); st.frame(null);
  finish();
  sec.settle?.(st);
  s.bonus = bonus; s.note = SKIPPED; s.award = null;
  r.carry = null;
  if (j >= r.past) {
    r.past = -1;
    st.say(relief(speaker(st, r)), true);
    st.after(0.3, () => { r.dark = false; if (st.world) st.world.covered = false; void s.hud.fade(0, 0.5); });
  }
}

export function tendHelp(st: Stage) {
  const r = runOf(st);
  if (r && forfeited === r.id) { st.s.award = null; st.s.note = SKIPPED; }
}

export function closeHelp(s: Session) {
  const r = runs.get(s);
  if (r) closed = { r, s, j: s.plan.steps.indexOf(s.step) + r.from };
}
let closed: { r: Run; s: Session; j: number } | null = null;

export function endHelp(cause: string | undefined) {
  const c = closed;
  closed = null;
  if (!c) return;
  const { r, s, j } = c;
  if (cause === 'won') { forfeited = ''; streak = { id: '', index: -1, n: 0 }; offerWay(null); return; }
  if (cause === 'quit') { forfeited = ''; armed = false; offerWay(null); return; }
  if (cause !== 'failed' || !sectionOf(r.steps[j])) return;
  streak = streak.id === r.id && streak.index === j ? { ...streak, n: streak.n + 1 } : { id: r.id, index: j, n: 1 };
  offerWay(null);
  if (streak.n < SKIP_AFTER || !reachable(r.steps, j)) return;
  const hud = s.hud;
  offerWay({ id: r.id, open: () => streak.id === r.id && streak.index === j && streak.n >= SKIP_AFTER, arm: (on) => { armed = on; }, menu: (t, i) => hud.menu(t, i) });
}

function reachable(steps: Step[], j: number) {
  for (let i = j; i >= 0; i--) {
    if (resumeAt(steps[i])) return true;
    if (!sectionOf(steps[i])) return i === j - 1 && riders.has(steps[i]);
  }
  return false;
}
