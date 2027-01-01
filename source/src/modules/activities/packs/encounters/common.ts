import { personaOf, type Gender } from '../../../characters/api.ts';
import { castAs, roleOn, type Cast } from '../../play-story/people.ts';
import type { XZ } from '../../../../core/data.ts';
import { partEncounter } from '../../companions/encounters.ts';
import type { Appearance } from '../../../characters/api.ts';
import type { Vehicle, VehicleKind } from '../../../vehicles/api.ts';
import type { Markers as Fx } from '../../fx.ts';
import { departLater } from '../../entry-thief/rejoin.ts';
import { dist, type Path, type RoadGraph } from '../../graph.ts';
import type { Icon } from '../../icons.ts';
import type { PackHost, PlanScript, Session, StepScript } from '../../packs.ts';
import { kit, type Plan, type PlannerCtx, type Step } from '../../plan.ts';
import { pick } from '../../sites.ts';
import { perform } from './extras.ts';
import { add, footSpot, fwd, keepOff, reachable, runOut, snap, type Around, type Mode, type Rng } from './layout.ts';
import type { Person, Stage } from './stage.ts';
import { reeling } from '../../play-real/sweep/encounters.ts';
import type { InWorld } from '../../play-world/encounters/ahead.ts';

export interface Env extends Around {
  pc?: PlannerCtx;
  hour: number;
  wet: boolean;
  ride?: VehicleKind;
  route?(a: XZ, b: XZ, mode: 'walk' | 'drive'): XZ[];
}

export interface Offer {
  at(): XZ;
  label: string;
  radius: number;
  within?(): boolean;
  close?: number;
  notice: number;
  life: number;
  call: [string, string];
  lift?: number;
  tick?(dt: number): void;
  over?(): boolean;
  leave?(): number;
  plan(): Plan;
  after?(): number;
  bye?: [string, string];
}

export interface Kind<L> {
  id: string;
  kind: string;
  name: string;
  description: string;
  color: string;
  icon: Icon;
  reward: number;
  weight(e: { mode: Mode; hour: number; wet: boolean; stopped: number; light?: number; speed: number }): number;
  layout(e: Env): L | null;
  draft(l: L): Plan;
  stage(l: L, st: Stage, e: Env): Offer | null;
  world?: InWorld<L>;
}

export const NAMES = ['Riley', 'Sam', 'Alex', 'Casey', 'Jamie', 'Quinn', 'Avery', 'Jordan', 'Morgan', 'Taylor', 'Robin', 'Kai', 'Noor', 'Sage', 'Emery', 'Rowan', 'Jules', 'Ari', 'Charlie', 'Drew', 'Frankie', 'Reese', 'Sky', 'Toni'];
const named = new Map<string, Gender>();
export function names(rng: Rng, n: number) {
  const out: string[] = [];
  for (let i = 0; out.length < n; i++) {
    const p = personaOf({ seed: Math.floor(rng() * 1e6) + i, names: NAMES });
    if (p.name === 'Casey' || out.includes(p.name)) continue;
    named.set(p.name, p.gender);
    out.push(p.name);
  }
  return out;
}
export const drivers = new WeakMap<object, Appearance>();
const unnamed = new Set<number>();
export const look = (rng: Rng, outfit: Appearance['outfit'] = 'student', extra: Partial<Appearance> = {}, who?: string): Appearance => {
  const a = castAs({ seed: Math.floor(rng() * 1e6), outfit, backpack: outfit === 'student', ...extra }, { name: who, role: extra.role || outfit, gender: who ? named.get(who) : undefined, stranger: true });
  if (!who && !extra.gender) { if (unnamed.size > 200) unnamed.clear(); unnamed.add(a.seed!); }
  return a;
};
export const lookOf = (who: string, a: Appearance): Cast => {
  const role = who === 'Thief' ? roleOn(a, 'thief') : a.role || a.outfit;
  const gender = named.get(who);
  if (a.seed === undefined || !unnamed.has(a.seed)) return castAs(a, { name: who, role, gender: a.gender ?? gender, stranger: true });
  const c = castAs({ ...a, gender: undefined, identity: undefined, model: undefined }, { name: who, role, gender, stranger: true });
  return c.gender === a.gender ? castAs(a, { name: who, role, stranger: true }) : c;
};
export const one = pick;

export const isBike = (k: VehicleKind) => k === 'bike' || k === 'scooter';
export const isCar = (k: VehicleKind) => /^(sedan|hatchback|suv|pickup|van|sports|taxi)$/.test(k);

export const draft = (reward: number, ...steps: [string, XZ][]): Plan => ({ reward, steps: steps.map(([text, at]) => ({ type: 'custom', text, at, radius: 3 })) });

export function step(text: string, at: XZ, radius: number, script: StepScript & Partial<Step>): Step {
  const { enter, tick, draw, hide, indoors, exit, ...rest } = script;
  return { type: 'custom', text, at, radius, ...rest, script: { enter, tick, draw, hide, indoors, exit } };
}

export const buzz = (s: PackHost, k = 0.25, ms = 90) => s.ctx.input.rumble?.(k, ms);

export const onFoot = (h: PackHost) => h.ctx.services.player.mode === 'foot' && !h.indoors;

export function leash(spot: () => XZ, max: number, why: string, grace = 8): NonNullable<PlanScript['tick']> {
  let away = 0, warned = false;
  return (s, dt) => {
    away = dist(s.here, spot()) > max ? away + dt : 0;
    if (away > 0 && !warned) { warned = true; s.hud.toast('You’re leaving them behind. Head back!', 3); s.eco.cue('error', 0.5); buzz(s, 0.3, 150); }
    if (away === 0) warned = false;
    if (away > grace) s.fail(why);
  };
}

export function stayAboard(v: () => Vehicle | null, why: string, grace = 15) {
  let out = 0;
  return (s: Session, dt: number) => {
    const car = v();
    if (car && s.car === car) { out = 0; return; }
    if (out === 0) { s.hud.toast('Get back in quick', 3); s.eco.cue('error', 0.5); }
    if ((out += dt) > grace) s.fail(why);
  };
}

export const aim = (st: Step, p: XZ) => { st.at = [p[0], p[1]]; };
export function sayNow(s: PackHost, who: string, text: string) { s.hush(); s.say(who, text); }


export function personCue(p: () => XZ) {
  return (s: Session, fx: Fx) => {
    const [x, z] = p(), c = s.ctx.camera.position, d = Math.hypot(c.x - x, c.z - z);
    if (d < 70) fx.cue(x, z, s.color, s.icon);
    else { const k = Math.min(2.4, d * 0.016); fx.icon(s.icon, x, s.ground([x, z], 2.7 + k).y, z, k); }
  };
}

export function arrows(s: Session, fx: Fx, path: Path, to: number) {
  const on = path.project(s.here);
  if (on.d > 25 || to - on.s < 10) return;
  const k0 = Math.ceil((on.s + 5) / 2) * 2, pts: XZ[] = [];
  for (let k = k0; k <= Math.min(to - 3, on.s + 45); k += 2) pts.push(path.sample(k).at);
  fx.guide(pts, s.color, 1, k0);
}

export function flare() {
  let at: XZ | null = null;
  return { fire(p: XZ) { at = [p[0], p[1]]; }, draw(s: Session, fx: Fx) { if (at) { const g = s.ground(at, 0.5); fx.burst(g.x, g.y, g.z, s.color); at = null; } } };
}

export const toward = (a: XZ, b: XZ): XZ => { const d = dist(a, b) || 1; return [(b[0] - a[0]) / d, (b[1] - a[1]) / d]; };


export function handoff(text: string, p: Person, label: string, o: { enter?(s: Session): void; move?(s: Session, dt: number, st: Step): void; gave?(s: Session): void; intro?: [string, string]; guide?(s: Session, fx: Fx): void } = {}): Step {
  let t = -1;
  const cue = personCue(() => p.pos);
  const st = step(text, p.pos, 3, {
    ...(o.intro ? { intro: o.intro } : {}),
    enter(s) {
      t = -1;
      s.data.handoff = label;
      s.cleanupStep(() => { s.data.handoff = undefined; });
      s.cleanupStep(s.prompt({ label, at: () => p.position, radius: 3.5, enabled: () => t < 0 && onFoot(s) && !reeling(p), run: () => {
        t = 0;
        st.progress = '';
        p.stop().play('idle').face = () => s.here;
        const gap = dist(s.here, p.pos);
        if (gap > 1.5 && !p.actor) p.goTo(add(s.here, toward(s.here, p.pos), 1.2), 3.5, () => p.gesture('receive'));
        else p.gesture('receive');
        perform(s.ctx, 'handoff', 1, kit.yawTo(s.here, p.pos), true);
        s.eco.cue('pickup', 0.6); buzz(s);
        o.gave?.(s);
      } }));
      o.enter?.(s);
    },
    tick(s, dt) {
      aim(st, p.pos);
      if (t >= 0) return (t += dt) > 0.9;
      st.progress = '';
      o.move?.(s, dt, st);
      if (s.car && dist(s.here, p.pos) < 18) st.progress = 'Get off to hand it over';
    },
    draw(s, fx) { cue(s, fx); o.guide?.(s, fx); },
  });
  return st;
}

export function stroll(st: Stage, p: Person, rng: Rng, delay: number, speed = 1.5) {
  partEncounter(p);
  st.after(delay, () => {
    if (departLater(p, () => { if (st.people.includes(p)) stroll(st, p, rng, 0, speed); })) return;
    const from: XZ = [p.pos[0], p.pos[1]], a = kit.yawTo(st.host.here, from) + (rng() - 0.5) * 1.4;
    p.play('idle');
    const path = runOut(st.host.sites.graph('bike'), from, { len: 120, min: 30, dir: fwd(a), rng });
    if (!path || dist(path.points[0].at, from) > 20 || (path.points.length > 1 && !st.host.sites.clearLine(from, path.points[1].at))) return;
    if (p.actor) p.goTo(path.sample(path.length).at, speed);
    else p.follow(keepOff(st.host.sites, path, from), speed);
  });
}

export function startSpot(e: Env, g: RoadGraph, min: number, max: number): XZ | null {
  for (let i = 0; i < 4; i++) {
    const p = footSpot(e, min, max + i * 8, 0.5 + i * 0.2);
    const q = p && snap(g, p);
    if (p && q && dist(p, q.at) < 25 && reachable(e.sites, p, q.at)) return p;
  }
  return null;
}

export function grade(s: Session, v: number) { s.award = undefined; s.score = Math.min(1, Math.max(0, v)); }
