
import type { XZ } from '../../../core/data.ts';
import type { V3 } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import type { Anim } from '../../characters/api.ts';
import type { AuthoredSurvey } from '../../interiors/api.ts';
import type { Figure, Lively } from '../../interiors/hero-crowd.ts';
import { standingAt } from '../../interiors/hillclimb/walkin-folk-stand.ts';
import type { Agent } from '../../pedestrians/agent.ts';
import type { Actor } from '../../pedestrians/api.ts';
import type { Bodies } from '../../pedestrians/hillclimb/walkin-folk-bodies.ts';
import type { Anchor, AnchorPlace } from '../api.ts';
import type { Authored } from '../authored.ts';
import type { Footing } from '../footing.ts';
import { beside, dist } from '../grid.ts';
import { greetings } from '../lines.ts';
import type { Strollers } from '../strollers.ts';
import { Visit } from '../visit.ts';

type Life = { visit: Visit | null; live: unknown; prep: unknown; authored: WeakMap<AuthoredSurvey, unknown>; model(s: AuthoredSurvey): Authored | null; leave(): void; tenancy?: { bars?(au: Authored, a: Anchor): boolean } };
type Open = { ctx: Visit['ctx']; floors: Visit['floors']; job: Visit['job']; places: Visit['places']; part: Visit['part']; route: Visit['route']; sight: Visit['sight'] } & {
  cast: (from: XZ, y: number, dir: XZ, max: number) => number; work(ms: number): void; follow(): void; tend(): void;
};
type Solid = NonNullable<ReturnType<AuthoredSurvey['solid']>>;

const lifeOf = (ctx: Ctx) => { const l = ctx.services.indoorlife as unknown as Life | undefined; return l && typeof l.model === 'function' && l.authored ? l : null; };

export class EarlyVisit {
  private ctx: Ctx; private life: Life; private survey: AuthoredSurvey;
  private solid: () => Solid; private cast: Open['cast'];
  private at: V3; private level: number;
  private anchors: Anchor[];
  private placing: (fn: () => void) => void;
  private known = false;
  private failed = false;
  visit: Visit | null = null;
  asInside: <T>(fn: () => T) => T = (fn) => fn();
  read: (au: Authored, level: number) => Footing | undefined = () => undefined;

  static of(ctx: Ctx, survey: AuthoredSurvey | null, level: number, at: V3, anchors: Anchor[], solid: () => Solid, cast: Open['cast'], placing: (fn: () => void) => void) {
    const life = lifeOf(ctx);
    return life && survey ? new EarlyVisit(ctx, life, survey, level, at, anchors, solid, cast, placing) : null;
  }
  private constructor(ctx: Ctx, life: Life, survey: AuthoredSurvey, level: number, at: V3, anchors: Anchor[], solid: () => Solid, cast: Open['cast'], placing: (fn: () => void) => void) {
    this.ctx = ctx; this.life = life; this.survey = survey; this.level = level; this.at = at; this.anchors = [...anchors]; this.solid = solid; this.cast = cast; this.placing = placing;
    Promise.resolve(survey.ready()).then(() => { this.known = true; }, () => { this.known = true; });
  }
  private get v() { return this.visit as unknown as Open; }

  get done() { return this.failed || (!!this.visit && !this.anchors.length); }
  place(a: Anchor): AnchorPlace | null | undefined { return this.visit ? this.v.places.get(`${a.type}:${a.id}`) : undefined; }

  hosts(): [number, number, number][] {
    if (!this.visit) return [];
    const out: [number, number, number][] = [];
    for (const p of this.v.places.values()) if (p?.spot?.host) out.push([p.spot.host.at[0], p.spot.host.at[1], p.spot.y]);
    return out;
  }

  work(ms: number) {
    if (this.done) return true;
    if (!this.known) return false;
    try {
      if (!this.visit) {
        const s = this.survey, m = this.life.authored.has(s) || s.source || s.inside ? this.life.model(s) : this.asInside(() => this.life.model(s));
        if (!m) { if (this.life.authored.get(s) !== 'wait') this.failed = true; return this.failed; }
        this.visit = new Visit(this.ctx, m, this.level);
        return false;
      }
      const V = this.visit, v = this.v, au = V.au;
      if (!this.anchors.length) return true;
      if (!v.floors.has(V.level)) {
        const had = this.read(au, V.level);
        if (had) { v.floors.set(V.level, had); v.job = null; }
      }
      if (!v.floors.has(V.level)) {
        v.job ??= { level: V.level, it: au.footing(V.level, this.solid()) };
        v.work(ms);
        return false;
      }
      const a = this.anchors.shift()!;
      if (this.life.tenancy?.bars?.(au, a)) return this.done;
      const real = v.cast;
      v.cast = this.cast;
      try { this.placing(() => standingAt(v, this.at, () => V.locate(a))); } finally { v.cast = real; }
    } catch (e) { console.warn('[walkin]', e); this.failed = true; }
    return this.done;
  }

  follow() { if (this.visit) this.placing(() => this.v.tend()); }

  handOver() {
    const L = this.life, V = this.visit;
    if (!V) return;
    if (L.live || L.prep || (L.visit && L.visit !== V)) { this.clear(); return; }
    if (V.level !== this.level) V.move(this.level);
    L.visit = V;
    this.anchors = [];
    this.steady(V);
  }
  takeBack(at: V3, level: number) {
    const L = this.life, V = L.visit;
    this.visit = null; this.at = at; this.level = level; this.anchors = [];
    if (!V || V.au.s !== this.survey) { this.failed = true; return; }
    L.visit = null;
    this.visit = V; this.failed = false;
    this.v.route = null; this.v.sight = null;
    if (V.level !== level) V.move(level);
  }

  private steady(V: Visit) {
    const v = V as unknown as Open & { steadied?: boolean };
    if (v.steadied) return;
    v.steadied = true;
    const follow = v.follow.bind(V), ways = this.survey.ways.filter((w) => w.kind === 'exit');
    v.follow = () => {
      const p = this.ctx.services.player.position;
      if (v.part && ways.some((w) => w.level === V.level && Math.hypot(w.at[0] - p.x, w.at[1] - p.z) < 2.5)) return;
      follow();
    };
  }

  clear() {
    if (this.visit && this.life.visit !== this.visit) this.visit.clear();
    this.visit = null; this.anchors = []; this.failed = true;
  }
}

interface Stop { at: XZ; look: XZ; act: Anim }
interface Walker { f: Figure; actor: Actor; y: number; pace: number; anim: Anim; wait: number; goal: XZ | null; late: number; span: number; trip: number; met: number; facing: boolean; stop: Stop }
type Roam = { list: Strollers['list']; max: Strollers['max']; level: Strollers['level']; broken: Strollers['broken']; } & {
  take(f: Figure): boolean; show(s: Walker, a: Anim): void; kind(r: Figure['room']): string; pos(s: Walker): XZ; steadied?: boolean; roam?: EarlyRoam | null; late?: boolean; due: boolean; fresh: boolean; recruit(l: unknown): void;
};
interface Parked { f: Figure; a: Agent | undefined; off: () => void; at: V3; yaw: number; stop: Stop; pace: number; met: number; wait: number }

export class EarlyRoam {
  private r: Roam; private ctx: Ctx; private bodies: Bodies;
  private parked: Parked[] = [];
  private placing: (fn: () => void) => void;

  static of(ctx: Ctx, lively: Lively | null, bodies: Bodies | null, placing: (fn: () => void) => void) {
    const r = lively as unknown as Roam | null;
    return r && bodies && Array.isArray(r.list) && typeof r.take === 'function' ? new EarlyRoam(ctx, r, bodies, placing) : null;
  }
  private constructor(ctx: Ctx, r: Roam, bodies: Bodies, placing: (fn: () => void) => void) {
    this.ctx = ctx; this.r = r; this.bodies = bodies; this.placing = placing;
    r.roam = this;
    if (r.steadied) return;
    r.steadied = true;
    const recruit = r.recruit.bind(r);
    r.recruit = (l) => {
      const st = ctx.services.interiors?.inside;
      if (st && bodies.sim.focus.inside !== st.building.id) { r.due = true; r.late = r.fresh; return; }
      if (r.late) { r.fresh = true; r.late = false; }
      r.roam?.wake();
      recruit(l);
    };
    const take = r.take.bind(r);
    r.take = (f) => {
      const from = bodies.at(f.p.at[0], f.p.at[1], f.p.y), off = f.off;
      if (!from || !off) return take(f);
      f.off = () => { const to = bodies.sim.npcs.findLast((a) => a !== from && !!a.npc?.actor && Math.hypot(a.position.x - f.p.at[0], a.position.z - f.p.at[1]) < 0.2); bodies.pass(from, to); off(); };
      const ok = take(f);
      if (!ok) f.off = off;
      return ok;
    };
  }
  private get list() { return this.r.list as unknown as Walker[]; }

  park() {
    const peds = this.ctx.services.pedestrians;
    for (const s of [...this.list]) {
      const a = s.actor.ped as Agent | undefined, f = s.f;
      if (!a || !f.opts || (s.actor.state !== 'idle' && s.actor.state !== 'walk')) continue;
      const at = { x: a.position.x, y: s.y, z: a.position.z }, yaw = a.yaw, anim: Anim = s.goal ? 'idle' : s.anim;
      let off = () => {}, b: Agent | undefined;
      this.placing(() => { [b] = this.bodies.catch(() => { off = peds.spawnNpc({ ...at }, yaw, { ...f.opts!, appearance: a.look, anim, reserved: true }); }); });
      this.bodies.pass(a, b);
      const stop = s.goal ? { at: [at.x, at.z] as XZ, look: beside([at.x, at.z], yaw, 3), act: 'idle' as Anim } : s.stop;
      f.off!();
      const p: Parked = { f, a: b, off, at, yaw, stop, pace: s.pace, met: s.met, wait: Math.max(s.wait, 3) };
      this.parked.push(p);
      f.now = () => [at.x, at.z];
      f.off = () => { f.now = undefined; this.parked = this.parked.filter((q) => q !== p); off(); };
    }
  }

  resume() { if (this.parked.length) this.r.due = true; }
  clear() { if (this.r.roam === this) this.r.roam = null; }
  private wake() {
    const r = this.r, peds = this.ctx.services.pedestrians;
    if (!r.level || r.broken || !peds.spawnActor) return;
    for (const p of [...this.parked]) {
      if (this.list.length >= r.max || p.f.p.level !== r.level.level) continue;
      const f = p.f, o = f.opts!;
      const actor = peds.spawnActor({ ...p.at }, p.yaw, { appearance: { ...(p.a?.look ?? o.appearance!) }, indoor: true, greet: true, lines: greetings(r.kind(f.room), false) });
      if (!actor) continue;
      if (Math.abs(actor.position.y - p.at.y) > 0.15 || dist([actor.position.x, actor.position.z], [p.at.x, p.at.z]) > 0.1) { actor.remove(); continue; }
      this.bodies.pass(p.a, actor.ped as Agent | undefined);
      f.off!();
      const s: Walker = { f, actor, y: actor.position.y, pace: p.pace, anim: p.stop.act, wait: p.wait, goal: null, late: 0, span: 0, trip: 0, met: p.met, facing: false, stop: p.stop };
      f.now = () => r.pos(s);
      f.off = () => { s.trip++; f.now = undefined; r.list = this.list.filter((q) => q !== s) as unknown as Roam['list']; actor.remove(); };
      this.list.push(s);
      r.show(s, s.stop.act);
      actor.face(s.stop.look);
    }
  }
}
