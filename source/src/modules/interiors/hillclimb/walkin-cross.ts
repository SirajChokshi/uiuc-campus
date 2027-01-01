
import type * as THREE from 'three/webgpu';
import type { Entrance } from '../../../core/data.ts';
import { inPolygon, yawForward, yawFromDir } from '../../../core/geo.ts';
import { Hooks } from '../../../core/hillclimb/walkin-hooks.ts';
import { addSteer, middle, onWay, pointOn, setWay, wayIn, width, type Way } from '../../../core/hillclimb/walkin-way.ts';
import type { Interaction } from '../../../core/interactions.ts';
import { GROUP, groups, RAPIER, refreshQueries, type V3 } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import { ledges, type Ledges } from '../../player/buginwalk/ledge.ts';
import type {} from '../../portals/api.ts';
import type { Load } from '../hero.ts';
import { sealedIn, someOpen } from '../hero-open.ts';
import { gap, levelOf, locate, roomIn, type HeroExit } from '../hero-spec.ts';
import { fittingOf } from '../hero-site.ts';
import { walkedOut } from '../hero-walkout.ts';
import { doorY } from '../threshold.ts';
import { along, aside, point, type Ahead, type Crossing, type Doorway, type Open, type Owner, type Part, type PartMaker, type Shell, type Threshold, type WalkIn } from './walkin-api.ts';
import { doorOf, surveyed, exitOfPrompt, exitPrompt, labelOf, lanes, promptAt, routeAt, thresholdOfPrompt } from './walkin-cross-doors.ts';
import { EarlyFits } from './walkin-cross-early.ts';
import { landInside, landOutside, shutIn, type Outside, type Probe } from './walkin-cross-fit.ts';
import { aim, Intent, pick, type Mouth } from './walkin-cross-intent.ts';
import { rowAim, rowStep } from './walkin-cross-row.ts';
import { drawnLeaf, misses } from './walkin-cross-leaf.ts';
import { Need } from './walkin-cross-need.ts';
import { Bringing, partsKept, partsOf, solidOf } from './walkin-cross-parts.ts';
import { walkable } from './walkin-cross-scope.ts';
import { hurry, Patience, remaining, restLoads, sample, watchLoads } from './walkin-cross-wait.ts';
import { leaveSteps, onSteps, outOver, overSteps } from './walkin-dh-view-cross.ts';
import { GUIDED } from './walkin-survey.ts';
import { surveyDoor } from './walkin-survey-doors.ts';
import { reworked } from './walkin-dh-union-hook.ts';
import { within } from './walkin-lineup.ts';
import { intentOf, type Intent as Aim } from './walkin-intent.ts';

export { soupFloor, soupHit, soupNear } from './walkin-cross-fit.ts';

const OPENS = 2.6, SHUTS = 6;
const WANTS = 20;
const PAST = 0.15;
const OFF_FROM = 0.25;
const SWING = 0.3;
const LINGER = 1.6, AFTER = 1.2;
const LINGER_SHUT = 1.3;
const LINGERS = 3, FINISHES = 1.5;
const ASIDE = 2.5, BELOW = 1, ABOVE = 2.5, STAIRS = 1.2;
const MEANT = 0.25;
const LEAD = 2.6;
const MOUTH = 0.6;
const GUIDED_PACE = 3.2;

interface Body { feet: V3; vel: V3; grounded?: boolean; floor?: unknown; underground?: boolean; ghost?: unknown; free(x: number, y: number, z: number, mask?: number): boolean; floorAt(x: number, top: number, z: number, depth: number, mask?: number): { y: number; collider: RAPIER.Collider } | null; clearLine?(a: V3, b: V3): boolean; place?(x: number, y: number, z: number): void }
interface Walker {
  position: V3; velocity: V3; yaw: number; wishX: number; wishZ: number; wishSpeed: number; body: Body;
  active?: boolean; moving?: number; swing?: number; safe?: V3; floored?: boolean; wipingOut?: boolean; traversing?: string | null; recover?(): void;
  climber?: { indoors?: () => boolean };
  cam?: { outdoorView?: { step?: { going: boolean; reset(): void } } };
}

const makers = (): PartMaker[] => {
  try {
    const found = import.meta.glob<PartMaker>('./walkin-*-part.ts', { eager: true, import: 'default' });
    return Object.keys(found).sort().map((k) => found[k]);
  } catch { return []; }
};

export function doorwayOf(hero: Open, exit: HeroExit, door: Entrance, ground: number): Doorway | null {
  const spec = hero.spec, l = levelOf(spec, exit.at.level);
  if (!l || (!someOpen(l) || (l.sealed && sealedIn(l, roomIn(l, ...exit.inside.at, exit.inside.y)))) || (l.sunken && doorY(door) === undefined) || spec.behind || exit.inside.level !== exit.at.level) return null;
  let dx = exit.at.at[0] - exit.inside.at[0], dz = exit.at.at[1] - exit.inside.at[1];
  const [fx, fz] = yawForward(exit.at.yaw), back = dx * fx + dz * fz;
  if (back < 0.4) return null;
  dx = fx; dz = fz;
  const d: Doorway = { hero, spec, exit, door, building: spec.b, at: { x: exit.at.at[0], y: exit.at.y, z: exit.at.at[1] }, nx: dx, nz: dz, yaw: yawFromDir(dx, dz), width: Math.max(0.9, exit.width), height: 2.3,
    out: { x: 0, y: 0, z: 0 }, in: { x: exit.inside.at[0], y: exit.inside.y, z: exit.inside.at[1] }, reachOut: 1.6, reachIn: back, how: 'walk' };
  const a = along(d, ...door.at), s = aside(d, ...door.at), [ex, ez] = yawForward(door.yaw);
  if (Math.abs(s) > ASIDE || a < -1.5 || a > 4 || ex * dx + ez * dz < 0.7 || ground - exit.at.y > BELOW || exit.at.y - ground > ABOVE || Math.abs(exit.inside.y - exit.at.y) > STAIRS) return null;
  d.out = point(d, d.reachOut, 0, ground);
  return d;
}

export function fitInside(d: Doorway, load: Pick<Load, 'v' | 'i' | 'boxes'>): { inner: number; floor: number } | null {
  const f = landInside(d, load);
  return f && { inner: f.inner, floor: f.floor };
}

interface Fit {
  key: Doorway;
  door: Doorway; load: Load; way: Way; ok: boolean; why?: string;
  shell: Shell | null; using: Shell | null;
  shut: boolean;
  fitted: boolean;
  retry: number;
  pending: boolean;
  gates: number;
  turn: number;
  parts?: object[];
}
interface Wait { door: Doorway; t: number; pushed: number; idle: number; old?: () => void; hurried?: boolean; patience: Patience; wall?: number; coming?: boolean }

const SOLID = GROUP.ground | GROUP.static | GROUP.prop;

export class Cross implements WalkIn {
  readonly ctx: Ctx;
  readonly owner: Owner;
  ahead: Ahead;
  now: Crossing | null = null;
  private parts: Part[] = [];
  private shells: { s: Shell; rank: number }[] = [];
  private doors = new Map<HeroExit, Doorway | null>();
  private rows = new Map<HeroExit, Doorway[]>();
  private fits = new Map<HeroExit, Fit>();
  private rowFits = new Map<Doorway, Fit>();
  private outs = new Map<Doorway, Outside>();
  private blind = new Map<Doorway, number>();
  private astray = new Set<Doorway>();
  private list: Doorway[] = [];
  private served = new Map<Doorway, Threshold>();
  private look = 0;
  private fit: Fit | null = null;
  private tail: Fit | null = null; private tailLead = false;
  private lead = 0; private leadFor = 0; private leadBest = Infinity; private leadStuck = 0;
  private leadFrom: [number, number] | null = null;
  private leadBack = false;
  private asked: Wait | null = null;
  private owed: { h: Open; t: number; at: number; patience: Patience } | null = null;
  private watching: (() => void) | null = null;
  private busy = false; private passingOn = false;
  private kept: Open | null = null; private sought: Open | null = null;
  private parting: Open | null = null;
  private plain: (fn: () => Promise<unknown>, sound?: string) => void;
  private intent = new Intent<Doorway>();
  private bound = new Intent<Doorway>();
  private lane: Doorway | null = null;
  private wish = { x: 0, z: 0, speed: 0, seen: false };
  private idle = 0; private shutFor = 0;
  private wanted: Open | null = null; private wantT = 0;
  private clock = 0;
  private using: Interaction | null = null;
  private wrapped = new WeakSet<Interaction>();
  private runs = new WeakMap<() => void, () => void>();
  private runOf(i: Interaction) { return this.runs.get(i.run) ?? i.run; }
  private fence: { was: Ledges; mine: Ledges; fit: Fit } | null = null;
  private last: V3 | null = null;
  private cool = 0; private moved = false;
  private early: EarlyFits;
  private bringing = new Bringing();
  private need = new Need<Open>(); private aim: Aim | null = null;

  private scope = new Set<Open>();
  private resting = false;
  private awake = new Hooks();
  private unsteer: (() => void) | null = null;
  private mine: Way | null = null;
  private sunk: Way | null = null;
  private hosts = false;

  constructor(ctx: Ctx, owner: Owner, parts: PartMaker[] = makers()) {
    this.ctx = ctx; this.owner = owner; this.early = new EarlyFits(ctx);
    for (const h of owner.heroes?.values() ?? []) if (walkable(h.spec)) this.scope.add(h);
    this.ahead = {
      ready: (h) => !!h.got,
      want: (h) => {
        const was = this.sought;
        this.sought = h;
        if (was && was !== h && was !== this.kept && was !== owner.hero && was !== this.now?.door.hero && was.loading) was.release();
        h.preload();
      },
      keep: (h) => {
        const was = this.kept;
        this.kept = h; this.sought = null;
        if (was && was !== h && was !== owner.hero && was.loading) was.release();
        return true;
      },
      holds: (h) => h === this.kept || h === this.now?.door.hero || h === this.asked?.door.hero || (h === this.sought && h === this.wanted),
      spareAs: (h) => (h === this.kept && h !== this.now?.door.hero && h !== this.asked?.door.hero ? 'idle' : null),
      surrender: (h) => { if (h !== this.kept || this.now?.door.hero === h) return false; this.kept = null; h.release(); return true; },
      update: () => {
        const k = this.kept;
        if (!k || k === owner.hero) return;
        const p = ctx.services.player.position;
        if (k.spec.exits.every((x) => gap(x.at.at, [p.x, p.z]) > 30)) { this.kept = null; k.release(); }
      },
    };
    for (const make of parts) {
      try { const p = make(this); if (p) { this.parts.push(p); if (p.ahead) this.ahead = p.ahead; if (p.shell) { this.shells.unshift({ s: p.shell, rank: p.shellPriority ?? p.shell.priority ?? 0 }); this.shells.sort((a, b) => b.rank - a.rank); } } } catch (e) { console.warn('[walkin] part failed', e); }
    }
    this.plain = (fn, sound) => { const was = this.passingOn; this.passingOn = true; try { owner.go(fn, sound); } finally { this.passingOn = was; } };
    if (!ctx.services?.player || typeof owner.go !== 'function') { this.hosts = true; return; }
    this.hook();
    this.aim = intentOf(this);
    watchLoads(ctx, this.scope);
    this.wake();
    ctx.events.on('player:mode', () => this.ride(this.riding()));
    ctx.events.on('player:teleport', () => { if (!this.busy) this.lose(); });
    ctx.events.on('player:died', () => this.reset());
  }

  get shell(): Shell | undefined { return this.fit ? this.fit.using ?? this.fit.shell ?? this.shells[0]?.s : this.shells[0]?.s; }

  private get P() { return this.ctx.services.player as unknown as Walker; }
  private get items(): Iterable<Interaction> { return (this.ctx.interactions as unknown as { items?: Set<Interaction> }).items ?? []; }
  private each(f: (p: Part) => void) { for (const p of this.parts) try { f(p); } catch (e) { console.warn('[walkin]', e); } }

  private hook() {
    const O = this.owner, go = O.go.bind(O);
    O.go = (fn, sound) => {
      if (!sound && !this.busy && !this.passingOn && this.misread()) return;
      if (!sound && !this.busy && !this.passingOn && !this.elsewhere()) {
        let took = false;
        const used = this.ctx.interactions?.using?.item ?? null;
        try { took = this.press(() => this.naming(used, () => this.plain(fn, sound))); } catch (e) { console.warn('[walkin]', e); this.reset(); }
        if (took) return;
      }
      go(fn, sound);
    };
    for (const h of this.scope) {
      const o = h, leave = o.host.leave, release = o.release.bind(o);
      o.host.leave = (x) => { if (this.now?.door.hero === o && !this.busy) this.drop(); return leave(x); };
      o.release = () => { if (this.parting === o) return; if (this.now?.door.hero === o && !this.busy) this.lost(); this.forget(o); release(); };
    }
  }

  private wake() {
    const O = this.owner, H = this.awake;
    if (typeof O.stream === 'function') H.wrap(O, 'stream', (stream) => (p) => {
      const held: Open[] = [];
      for (const h of this.scope) if (h.loading && this.ahead.holds?.(h)) held.push(h);
      if (!held.length) { stream(p); return; }
      const was = held.map((h) => h.release);
      for (const h of held) h.release = () => {};
      try { stream(p); } finally { held.forEach((h, k) => { h.release = was[k]; }); }
    });
    const c = this.P.climber;
    if (c?.indoors) H.wrap(c as { indoors(): boolean }, 'indoors', (was) => () => was() || this.atMouth());
    const P = this.P as Walker & { recover(): void };
    if (typeof P.recover === 'function') H.wrap(P, 'recover', (was) => () => {
      const w = this.mine, b = P.body, p = b.feet;
      if (w?.held && !b.underground && wayIn(this.ctx.physics) === w && p.y < this.ctx.geo.height(p.x, p.z) - 0.3) { b.underground = true; this.sunk = w; }
      if (this.sunk && !(this.sunk.held && wayIn(this.ctx.physics) === this.sunk)) this.surface();
      was();
    });
    this.unsteer = addSteer(this.ctx, (dt) => this.steer(dt));
  }

  private surface() {
    const w = this.sunk, b = this.P.body;
    this.sunk = null;
    if (w && b.underground && !this.owner.inside && w.a.y > this.ctx.geo.height(w.a.x, w.a.z) - 0.3) b.underground = false;
  }

  private taken() {
    const w = wayIn(this.ctx.physics);
    if (!w || w === this.mine) return false;
    return w.open || (w.armed !== undefined && !!w.held);
  }
  private lay(w: Way) { this.mine = w; setWay(this.ctx.physics, w); }
  private forOther(f: Fit, p: V3) {
    const W = this.wish;
    for (const t of this.owner.shown.keys() as Iterable<Threshold>) {
      const dx = t.at.x - p.x, dz = t.at.z - p.z;
      if (Math.abs(dx) > 6 || Math.abs(dz) > 6) continue;
      const n = Math.hypot(dx, dz);
      if (n > 6 || n < 0.1 || (n > 1.5 && (dx * W.x + dz * W.z) / n < 0.7)) continue;
      const [fx, fz] = yawForward(t.e.yaw);
      if (-(W.x * fx + W.z * fz) < 0.5 || gap(t.e.at, f.key.door.at) < 1 || this.served.get(f.key) === t) continue;
      if (!routeAt(this.owner, t)) return true;
    }
    return false;
  }
  private lift() { leaveSteps(this.mine); if (this.mine && wayIn(this.ctx.physics) === this.mine) setWay(this.ctx.physics, null); this.mine = null; }

  private atMouth() {
    const f = this.fit, p = this.P.position;
    if (!f || !this.now) return false;
    const a = along(f.door, p.x, p.z);
    return (!!f.way.held || !!f.way.armed) && a < f.way.out + 2 && a > -1 && Math.abs(aside(f.door, p.x, p.z)) < f.door.width / 2 + 1.5;
  }

  private forget(h: Open) {
    for (const x of h.spec.exits) { this.fits.delete(x); for (const d of this.rows.get(x) ?? []) this.rowFits.delete(d); }
  }

  private endTail(place = true) {
    const f = this.tail;
    if (!f) return;
    this.tail = null; this.tailLead = false;
    if (place && f.way.held && !this.P.moving && !this.moved) this.setDown(f, false);
    this.lift();
  }

  private reset() {
    this.endTail();
    this.drop();
    this.asked = null; this.lane = null; this.intent.set(null); this.bound.set(null); this.wanted = null; this.last = null; this.look = 0;
    this.wish.speed = 0;
  }

  private elsewhere() {
    const O = this.owner, S = this.ctx.services;
    return !!O.fading || !!S.portals?.active || !!O.transit || !!O.moving || !!S.homes?.busy || (S.player.mode === 'foot' && !S.homes?.current && !O.free());
  }

  private lose() { this.moved = true; try { this.reset(); } finally { this.moved = false; } }

   
  private watch(i: Interaction | undefined | null) {
    if (!i || this.wrapped.has(i)) return;
    this.wrapped.add(i);
    const run = i.run, on = i.enabled;
    i.run = () => { this.using = i; try { run(); } finally { this.using = null; } };
    this.runs.set(i.run, run);
    i.enabled = () => (!on || on()) && !this.passing(i);
  }

  private passing(i: Interaction) {
    const c = this.now, f = this.fit;
    if (!c || !f || !(this.lead || (f.way.held && c.open > 0.5 && Math.hypot(this.P.velocity.x, this.P.velocity.z) > 1))) return false;
    const at = promptAt(i);
    return !!at && Math.hypot(at.x - c.door.at.x, at.z - c.door.at.z) < 5;
  }

  private press(old: () => void): boolean {
    const O = this.owner, p = this.P.position, I = this.ctx.interactions;
    const used = this.using ?? I.active.find((q) => this.ctx.input.pressed(q.action))?.item;
    if (!used || !/^(Enter|Leave)\b/.test(labelOf(used))) return false;
    if (this.lead && this.now) return true;
    if (O.hero) {
      const x = exitOfPrompt(O.hero.spec, used);
      if (!x || !this.doorway(O.hero, x)) return false;
      const d = this.closest(x, p);
      if (!d || gap([p.x, p.z], [d.at.x, d.at.z]) > 6 || along(d, p.x, p.z) > 0.5) return false;
      if (!this.take(d, true) || !this.reaches(this.fit!, p)) return false;
      this.startLead(1);
      return true;
    }
    if (O.inside) return false;
    const act = this.runOf(used), t = thresholdOfPrompt(O.shown.keys(), used, (q) => { const o = Math.abs(q.at.x - p.x) < 25 && Math.abs(q.at.z - p.z) < 25 ? this.ctx.interactions.at?.(q.at) : undefined; return !!o && this.runOf(o) === act; }), r = t && routeAt(O, t);
    if (!t || !r || !this.doorway(r.h, r.x, t.e)) return false;
    const d = this.lane?.exit === r.x ? this.lane : this.closest(r.x, p);
    if (!d || gap([p.x, p.z], [d.at.x, d.at.z]) > 6.5) return false;
    this.served.set(d, t);
    if (this.astray.has(d) || (!d.hero.got && this.early.get(d) === null)) return false;
    this.want(d.hero, true);
    if (!d.hero.got) this.early.ask(d);
    if (this.take(d, false)) {
      if (!this.reaches(this.fit!, p)) return false;
      this.startLead(-1);
      return true;
    }
    const f = this.fitOf(d);
    if (f && (!f.ok || f.retry > this.clock)) return false;
    this.asked = { door: d, t: this.spent(d), pushed: 0, idle: 0, old, patience: this.asked?.door === d ? this.asked.patience : this.patience(d) };
    return true;
  }

  private reaches(f: Fit, p: V3) {
    const w = f.way, q = onWay(w, p.x, p.z), inside = !!this.now?.inside, end = inside ? -w.in : w.out;
    if (Math.abs(q.t) <= Math.abs(end) + 0.3) {
      if (w.held || Math.abs(q.s - middle(w, q.t)) <= width(w, q.t) + 0.5 || q.t * end < 0) return true;
      const sees = (t: number) => { const e = pointOn(w, t, middle(w, t)); return this.P.body.clearLine?.({ x: p.x, y: p.y + 1, z: p.z }, { x: e.x, y: e.y + 1, z: e.z }) ?? true; };
      return sees(q.t) || sees(end);
    }
    const e = pointOn(w, end, middle(w, end));
    return this.P.body.clearLine?.({ x: p.x, y: p.y + 1, z: p.z }, { x: e.x, y: e.y + 1, z: e.z }) ?? true;
  }

  private startLead(dir: number) {
    this.lead = dir; this.leadFor = 0; this.leadBack = false; this.leadBest = Infinity; this.leadStuck = 0; this.leadFrom = null;
    this.asked = null; this.idle = 0;
    if (this.fit) this.fit.way.armed = true;
  }

  private naming(i: Interaction | null | undefined, f: () => void) {
    const I = this.ctx.interactions;
    if (!i || !I || I.using) { f(); return; }
    I.using = { action: i.action ?? 'interact', label: labelOf(i), item: i };
    try { f(); } finally { I.using = null; }
  }

  private handOver(d: Doorway, old?: () => void) {
    this.asked = null; this.owed = null; this.intent.set(null); this.cool = 1.5;
    this.need.hand();
    if (this.now && !this.now.inside) this.drop();
    if (old) { old(); return; }
    const O = this.owner, t = this.served.get(d), item = t && this.ctx.interactions.at?.(t.at);
    if (item && (!item.enabled || item.enabled())) {
      this.busy = true;
      try { this.naming(item, () => item.run()); } finally { this.busy = false; }
      return;
    }
    this.naming(item, () => this.plain(() => O.enterVia(t?.b.id ?? d.building.id, {}, t?.e ?? d.door)));
  }

  private ground(x: number, z: number) { return this.ctx.services.world?.groundY(x, z) ?? this.ctx.geo.height(x, z); }

  doorway(hero: Open, exit: HeroExit, _door?: Entrance): Doorway | null {
    if (!this.scope.has(hero)) return null;
    let d = this.doors.get(exit);
    if (d !== undefined) return d;
    const e = doorOf(this.owner, hero, exit, this.ctx.geo);
    d = null;
    if (e) {
      d = doorwayOf(hero, exit, e, doorY(e) ?? this.ground(...exit.at.at));
    }
    for (const p of this.parts) if (d && p.judge) d = p.judge(d);
    if (!e && !surveyed(this.owner, exit.at.at)) return null;
    if (d) {
      const row = lanes(this.ctx, d);
      this.rows.set(exit, row);
      d = row[0];
    }
    this.doors.set(exit, d);
    return d;
  }
  near() { return this.list; }
  serves(hero: Open) { return this.scope.has(hero); }
  private row(x: HeroExit) { return this.rows.get(x) ?? []; }
  private closest(x: HeroExit, p: V3) { return pick(this.row(x), (d) => (this.fitOf(d)?.ok === false ? Infinity : Math.hypot(d.at.x - p.x, d.at.z - p.z))); }

  private scan() {
    const O = this.owner, out: Doorway[] = [], p = this.P.position, best = new Map<HeroExit, { t: Threshold; h: Open; off: number }>();
    for (const t of O.shown.keys() as Iterable<Threshold>) {
      if (Math.abs(t.at.x - p.x) > 30 || Math.abs(t.at.z - p.z) > 30) continue;
      const r = routeAt(O, t);
      if (!r) continue;
      const off = gap(t.e.at, r.x.at.at), had = best.get(r.x);
      if (!had || off < had.off) best.set(r.x, { t, h: r.h, off });
    }
    this.served.clear();
    for (const [x, { t, h }] of best) {
      if (!this.doorway(h, x, t.e)) continue;
      for (const d of this.row(x)) { out.push(d); this.served.set(d, t); }
      if (Math.hypot(t.at.x - p.x, t.at.z - p.z) < 12) this.watch(this.ctx.interactions.at?.(t.at));
    }
    this.list = out;
  }

  private within(h: Open, p: V3) {
    const out: Doorway[] = [];
    for (const x of h.spec.exits) {
      if (Math.abs(x.at.y - p.y) > 2 || Math.abs(x.at.at[0] - p.x) > 10 || Math.abs(x.at.at[1] - p.z) > 10) continue;
      if (this.doorway(h, x)) out.push(...this.row(x));
    }
    return out;
  }

  shellColliders(d: Doorway) {
    const ph = this.ctx.physics, out: RAPIER.Collider[] = [], c = point(d, -0.5, 0, d.at.y + 1);
    ph.world.intersectionsWithShape(c, { x: 0, y: 0, z: 0, w: 1 }, new RAPIER.Ball(1.5), (k) => { const t = ph.tagOf(k); if (t?.kind !== 'interior' && t?.kind !== 'player' && k !== ph.ground) out.push(k); return true; }, undefined, groups(GROUP.all, GROUP.static | GROUP.prop));
    return out;
  }

  showOnly(h: Open, on: boolean): THREE.Object3D | null {
    const g = h.got?.group;
    if (!g) return null;
    if (on) { if (!g.parent) this.ctx.scene.add(g); } else if (!h.cols.length) g.removeFromParent();
    return g;
  }

  private fitOf(d: Doorway) {
    const f = this.rowFits.get(d);
    return f && (f === this.fit || partsKept(f.load, f.parts)) ? f : undefined;
  }

  private brought(d: Doorway, load: Load) {
    const at = d.exit.inside;
    if (this.owner.hero === d.hero) return load.parts!.holds(at.level);
    const other = this.now?.door ?? this.asked?.door;
    return this.bringing.bring(load, at, !other || other.hero !== d.hero || other.exit.inside.level === at.level) === 'here';
  }

  private fitted(d: Doorway): Fit | null {
    const load = d.hero.got;
    if (!load) return null;
    if (load.parts && this.fit?.key !== d && !this.brought(d, load)) return null;
    let f = this.fitOf(d);
    if (f && f.load === load) return f;
    const half = Math.max(0.05, d.width / 2 - 0.4);
    const way: Way = { a: d.out, m: d.at, b: d.in, half, out: 0.8, in: 0.8, open: true, nx: d.nx, nz: d.nz, armed: false, mouth: MOUTH, catch: 0.45, assist: true, headroom: Math.max(0.2, d.height - 1.85) };
    f = { key: d, door: d, load, way, ok: false, shell: null, using: null, shut: true, fitted: false, retry: 0, pending: false, turn: 0, gates: 0 };
    if (load.parts) f.parts = partsOf(load, d.exit.inside);
    const solid = solidOf(load);
    this.rowFits.set(d, f);
    if (this.row(d.exit)[0] === d || !this.rows.has(d.exit)) this.fits.set(d.exit, f);
    if (this.astray.has(d) || misses(drawnLeaf(d, load))) { this.astray.add(d); f.why = 'drawn door elsewhere'; return f; }
    const early = this.early.get(d, solid.i.length), inner = early !== undefined ? early : landInside(d, solid);
    if (!inner) { f.why = 'no room inside'; return f; }
    const mine: Doorway = { ...d, reachIn: inner.inner, in: point(d, -inner.inner, inner.side, inner.floor) };
    let door: Doorway | null = mine, fit = inner;
    const was = { at: mine.at, in: mine.in };
    for (const p of this.parts) if (door && p.fitted) door = p.fitted(door, load);
    if (!door) { f.why = 'refused'; return f; }
    if (door.at !== was.at || door.in !== was.in) {
      const again = landInside({ ...door, in: d.in }, solid);
      if (again) { fit = again; Object.assign(door, { reachIn: again.inner, in: point(door, -again.inner, again.side, again.floor) }); }
      else door = mine;
    }
    if (fit.side) door.how = 'lead';
    f.door = door; f.ok = true; f.shut = fit.shut;
    way.a = door.out; way.m = door.at; way.b = door.in; way.nx = door.nx; way.nz = door.nz;
    way.in = Math.max(0.5, -along(door, door.in.x, door.in.z));
    f.turn = Math.min(0, along(door, ...door.exit.at.at));
    if (f.turn > -0.1) f.turn = 0;
    f.turn = Math.max(f.turn, -(way.in - 0.4));
    way.halfIn = fit.half;
    if (fit.side) way.half = Math.min(half, 0.15);
    if (door.how === 'lead') way.pace = GUIDED_PACE;
    reworked.lay?.(door, load, way);
    const F = f;
    way.free = (x, y, z) => {
      const a = along(F.door, x, z), b = this.P.body;
      if (a > 0 ? a < way.out - 0.35 : a > -way.in + 0.35) return a < 0 && this.stepsOff(F, x, y, z);
      const was = b.underground;
      if (a > 0 && this.sunk === way && way.a.y > this.ctx.geo.height(way.a.x, way.a.z) - 0.3) b.underground = false;
      try {
        const g = b.floorAt(x, y + 0.4, z, 0.8, GROUP.ground | GROUP.static);
        return !!g && b.free(x, g.y, z);
      } finally { b.underground = was; }
    };
    const known = this.outs.get(d);
    if (known) this.setOut(f, known);
    if (this.shells.length) { f.pending = true; void this.dress(f); }
    for (const p of this.parts) if (p.readying) try {
      const g = p.readying(door, load);
      if (g) { F.gates++; const done = () => { F.gates--; }; Promise.resolve(g).then(done, (e) => { done(); console.warn('[walkin]', e); }); }
    } catch (e) { console.warn('[walkin]', e); }
    return f;
  }

  private stepsOff(f: Fit, x: number, y: number, z: number) {
    const c = this.now, p = this.P.position, b = this.P.body, d = f.door, w = f.way;
    if (!c?.inside || this.fit !== f || this.lead || this.owner.hero !== d.hero) return false;
    const a = along(d, x, z);
    if (a > f.turn - OFF_FROM || along(d, p.x, p.z) > f.turn - OFF_FROM) return false;
    const dx = x - p.x, dz = z - p.z, l = Math.hypot(dx, dz) || 1, ux = dx / l, uz = dz / l;
    const floor = (u: number, v: number) => {
      const g = d.hero.floorAt(u, y, v, 0.3, 0.3);
      return g !== undefined && !!locate(d.spec, u, g, v).r ? g : undefined;
    };
    if (floor(p.x, p.z) === undefined) return false;
    const g = floor(x, z), ahead = floor(x + ux * 0.3, z + uz * 0.3);
    if (g === undefined || ahead === undefined || Math.abs(ahead - g) > 0.2) return false;
    const t = onWay(w, p.x, p.z).t, m = pointOn(w, t, middle(w, t));
    if (b.clearLine && !b.clearLine({ x: m.x, y: y + 1, z: m.z }, { x: x + ux * 0.3, y: g + 1, z: z + uz * 0.3 })) return false;
    return b.free(p.x, p.y, p.z, SOLID) && b.free(x, g, z, SOLID) && b.free(x + ux * 0.15, g, z + uz * 0.15, SOLID);
  }

  private async dress(f: Fit) {
    for (const { s } of this.shells) {
      let ok = false;
      try { ok = await s.prepare(f.door, f.load); } catch (e) { console.warn('[walkin]', e); }
      if (ok) { f.shell = s; break; }
    }
    f.pending = false;
    if (!f.shell) this.undrawn(f);
  }

  private undrawn(f: Fit) { f.ok = false; f.why = 'no shell'; }

  private barred(f: Fit) {
    let no = f.gates > 0 || f.pending;
    const waited = this.asked?.door === f.key ? this.asked.t : 0;
    for (const p of this.parts) if (p.hold) try { if (p.hold(f.door, f.load, waited)) no = true; } catch (e) { console.warn('[walkin]', e); }
    return no;
  }

  private leftOf(f: Fit | undefined) {
    let most: number | null = null;
    if (f?.ok) for (const p of this.parts) if (p.left) try { const t = p.left(f.door, f.load); if (typeof t === 'number' && Number.isFinite(t)) most = Math.max(most ?? 0, t); } catch (e) { console.warn('[walkin]', e); }
    return most;
  }

  get heading(): Doorway | null {
    const d = this.asked?.door ?? this.intent.now ?? this.bound.now;
    return d ? this.rowFits.get(d)?.door ?? d : null;
  }

  private openShell(f: Fit, c: Crossing) {
    if (!f.shell || f.using) return;
    try { f.using = f.shell; f.shell.open(c); } catch (err) { f.using = f.shell = null; this.undrawn(f); console.warn('[walkin]', err); }
  }

  private probe(d?: Doorway): Probe {
    const b = this.P.body, ph = this.ctx.physics;
    const polys = d ? [d.building, ...(fittingOf(d.spec)?.joined ?? []).map((id) => this.ctx.geo.buildings?.get(id))].flatMap((q) => (q?.polygon?.[0]?.length ? [q.polygon] : [])) : [];
    const ray = new RAPIER.Ray({ x: 0, y: 0, z: 0 }, { x: 1, y: 0, z: 0 });
    const wall = (c: RAPIER.Collider) => { const k = ph.tagOf(c)?.kind; return k === 'building' || k === 'landmark'; };
    const shells = {
      within: (x: number, z: number) => polys.some((q) => inPolygon(q, x, z)),
      walled: (a: V3, e: V3) => {
        const dx = e.x - a.x, dz = e.z - a.z, n = Math.hypot(dx, dz) || 1;
        ray.origin = a; ray.dir = { x: dx / n, y: 0, z: dz / n };
        return !!ph.world.castRay(ray, n, true, RAPIER.QueryFilterFlags.EXCLUDE_SENSORS, groups(GROUP.all, GROUP.static), undefined, undefined, wall);
      },
    };
    return {
      ...(d && polys.length && { shutIn: (p: V3) => shutIn(d, p, shells) }),
      walled: shells.walled,
      floor: (x, top, z, depth) => b.floorAt(x, top, z, depth, GROUP.ground | GROUP.static)?.y,
      free: (x, y, z) => b.free(x, y, z, SOLID | GROUP.vehicle),
      clear: (p, q) => b.clearLine?.(p, q) ?? true,
    };
  }

  private setOut(f: Fit, o: Outside) {
    const d = f.door;
    d.reachOut = o.out; d.out = point(d, o.out, o.side, o.floor);
    f.way.a = d.out; f.way.out = o.out; f.way.halfOut = o.half;
    f.way.span = !!o.side;
    if (o.side) { f.way.half = Math.min(f.way.half, 0.15); d.how = 'lead'; }
    f.way.pace = d.how === 'lead' ? GUIDED_PACE : undefined;
    f.fitted = true;
    overSteps(d, f.way, f.load);
  }

  private fitOutside(f: Fit) {
    if (f.fitted) {
      const e = f.door.out;
      if (this.P.body.free(e.x, e.y, e.z, SOLID | GROUP.vehicle)) return true;
    }
    if (f.retry > this.clock) return false;
    const o = this.outside(f.key, f.door);
    if (!o) { f.retry = this.clock + 2; f.why = 'no room outside'; return false; }
    f.why = undefined;
    this.outs.set(f.key, o);
    this.setOut(f, o);
    return true;
  }

  private outside(key: Doorway, d: Doorway) {
    let lean = 0, least = 0;
    if (key.how === 'lead' && this.row(key.exit)[0] === key && Math.abs(aside(key, ...key.exit.at.at)) < 0.3) try {
      const q = surveyDoor(this.ctx, d.spec, d.exit, d.door);
      if (q.source !== 'record' && !q.outside.ways?.length) {
        const s = aside(d, ...q.outside.at), a = along(d, ...q.outside.at);
        if (Math.abs(s) > 0.4 && Math.abs(s) <= GUIDED.along && !within(s, q.inside.width, q.outside.width)) lean = s;
        if (a > 0.4 && a <= GUIDED.through) least = a + 0.5;
      }
    } catch {   }
    const probe = this.probe(d), over = outOver(d, probe, lean, least);
    return over !== undefined ? over : landOutside(d, probe, lean, least);
  }

  private mouth(d: Doorway, inside: boolean): Mouth {
    const f = this.rowFits.get(d);
    if (f?.ok && inside) return { reach: f.way.in, side: aside(f.door, f.door.in.x, f.door.in.z) };
    if (f?.ok && f.fitted) return { reach: f.way.out, side: aside(f.door, f.door.out.x, f.door.out.z), span: true };
    const o = !inside && this.outs.get(d);
    return o ? { reach: o.out, side: o.side, span: true } : { reach: 0.8, side: 0 };
  }

  private take(d: Doorway, inside: boolean) {
    if (this.fit?.key === d && this.now) return true;
    if (this.elsewhere() || this.taken()) return false;
    if (!inside && !this.ahead.ready(d.hero)) return false;
    const f = this.fitted(d);
    if (f?.ok && f.shell?.usable === false) this.undrawn(f);
    if (!f?.ok) return false;
    if (!inside ? this.barred(f) : f.pending) return false;
    if (!inside && !this.fitOutside(f)) return false;
    if (inside && !f.fitted && this.blind.has(d)) return false;
    if (inside && !f.fitted) { f.door.reachOut = 1.2; f.door.out = point(f.door, 1.2, 0, f.door.out.y); f.way.a = f.door.out; f.way.out = 1.2; }
    overSteps(f.door, f.way, f.load);
    this.drop(d.hero); this.endTail();
    const p = this.P.position, e = this.ctx.camera.position;
    this.fit = f; this.idle = 0; this.shutFor = 0;
    this.now = { door: f.door, load: f.load, inside, depth: along(f.door, p.x, p.z), eye: along(f.door, e.x, e.z), open: 0 };
    f.way.held = false; f.way.limp = false; f.way.armed = false; f.way.side = inside ? -1 : 1;
    this.lay(f.way);
    if (inside) { this.guard(f); this.watchExits(f.door); }
    const c = this.now;
    f.using = null;
    this.openShell(f, c);
    if (!f.ok) { this.drop(); return false; }
    this.each((q) => q.opened?.(c));
    return true;
  }

  private watchExits(d: Doorway) {
    const first = exitPrompt(this.items, d.exit);
    if (first) for (const i of this.items) if (i.run === first.run) this.watch(i);
    for (const i of this.items) if (i.priority === -1 && i.at && typeof i.at !== 'function' && gap([i.at.x, i.at.z], d.spec.spawn.at) < 0.02 && /^Leave\b/.test(labelOf(i))) this.watch(i);
  }

  private guard(f: Fit) {
    this.unguard();
    const was = ledges.get(this.ctx.physics);
    if (!was) return;
    const mine: Ledges = { own: was.own, out: (x, y, z) => was.out(x, y, z) || (this.fence?.mine === mine && this.inLane(this.fence.fit, x, y, z)) };
    ledges.set(this.ctx.physics, mine);
    this.fence = { was, mine, fit: f };
  }
  private unguard() {
    if (this.fence && ledges.get(this.ctx.physics) === this.fence.mine) ledges.set(this.ctx.physics, this.fence.was);
    this.fence = null;
  }
  private inLane(f: Fit, x: number, y: number, z: number) {
    const a = along(f.door, x, z);
    return a > -f.way.in - 0.6 && a < 4 && Math.abs(y - f.door.at.y) < 1.5 && Math.abs(aside(f.door, x, z) - middle(f.way, a)) < f.door.width / 2 + 0.3;
  }

  private drop(next?: Open) {
    const c = this.now, f = this.fit;
    this.lead = 0;
    if (!c) return;
    if (f?.way.held && !this.P.moving && !this.moved) this.setDown(f, c.inside);
    this.now = null; this.fit = null;
    this.lift();
    this.unguard();
    if (f?.using) { const s = f.using; f.using = null; try { s.close(c); } catch (e) { console.warn('[walkin]', e); } }
    this.each((q) => q.closed?.(c));
    if (!c.inside) this.showOnly(c.door.hero, false);
    if (this.parting && this.parting !== next) this.part();
  }

  private part() {
    const h = this.parting, O = this.owner;
    if (!h || (!this.resting && (O.fading || O.transit) && !this.busy)) return;
    this.parting = null;
    if (h !== O.hero && h.loading) h.release();
  }

  private setDown(f: Fit, inside: boolean) {
    const P = this.P, b = P.body, p = b.feet;
    if (inside !== (this.owner.hero === f.door.hero)) return;
    if (!inside) this.surface();
    const g = b.floorAt(p.x, p.y + 0.4, p.z, 1, GROUP.ground | GROUP.static), e = inside ? f.door.in : f.door.out;
    const sound = inside || !g || !f.fitted || g.y > e.y - 0.4 || along(f.door, p.x, p.z) >= f.way.out || onSteps(f.way, p);
    if (g && sound && b.free(p.x, g.y, p.z, SOLID) && (inside ? along(f.door, p.x, p.z) < 0 : along(f.door, p.x, p.z) > 0)) return;
    b.place?.(e.x, e.y, e.z);
    P.position.x = e.x; P.position.y = e.y; P.position.z = e.z;
  }

  private enter(c: Crossing) {
    const O = this.owner, S = this.ctx.services, { hero: h, spec, exit, door } = c.door, id = spec.b.id, p = this.P.position, f = this.fit!;
    this.each((q) => q.crossing?.(c));
    this.busy = true; O.transit++;
    try {
      if (O.ahead) O.ahead.drop = true;
      O.ahead = null; void O.lib.use([]);
      if (O.site.far) O.site.far.visit = null;
      if (!f.using || f.using.hides?.(c) !== false) S.buildings?.setHidden(id, true);
      if (f.load.parts) void f.load.parts.ready(exit.inside)?.catch(() => {});
      O.hero = h; h.show();
      O.entered = { exit, door: this.served.get(f.key)?.e ?? door };
      if (this.kept === h) this.kept = null;
      this.parting = null;
      this.wanted = null;
      h.arrived({ at: [p.x, p.z], y: p.y, yaw: this.P.yaw, level: exit.inside.level });
      h.safe = exit.inside;
      this.P.safe = { ...f.door.in };
      c.inside = true; f.way.side = -1;
      this.guard(f); this.watchExits(f.door);
      f.using?.crossed(c);
    } finally { O.transit--; this.busy = false; }
    this.idle = -AFTER;
    this.each((q) => q.crossed?.(c));
  }

  private leave(c: Crossing) {
    const O = this.owner, S = this.ctx.services, h = c.door.hero, st = O.inside, f = this.fit!;
    if (!st) { this.drop(); return; }
    this.each((q) => q.crossing?.(c));
    this.busy = true; O.transit++;
    try {
      O.entered = null;
      this.unguard();
      if (!this.ahead.keep(h)) this.parting = h;
      O.dropHero(true);
      O.unload(); O.inside = null; O.walked = null; O.left = st.building.id;
      S.buildings?.setHidden(st.building.id, false);
      S.env?.setIndoors(false);
      refreshQueries(this.ctx.physics);
      const b = this.P.body, under = !!b.underground;
      b.underground = false; b.ghost = null;
      c.inside = false; f.way.side = 1;
      f.retry = 0;
      const known = f.fitted;
      this.ctx.events.emit('interior:exit', { building: st.building });
      refreshQueries(this.ctx.physics);
      const lost = !this.fitOutside(f) && !known;
      if (lost) { f.way.out = 0.6; f.way.a = f.door.out = point(f.door, 0.6, 0, f.door.out.y); f.door.reachOut = 0.6; }
      if (under && f.door.out.y <= this.ctx.geo.height(f.door.out.x, f.door.out.z) - 0.3) b.underground = true;
      this.P.safe = { ...f.door.out };
      f.using?.crossed(c);
      if (lost && this.stepOut(f, st.building)) {
        this.each((q) => q.crossed?.(c));
        this.moved = true;
        try { this.drop(); } finally { this.moved = false; }
        return;
      }
    } finally { O.transit--; this.busy = false; }
    this.idle = -AFTER;
    this.each((q) => q.crossed?.(c));
  }

  private stepOut(f: Fit, b: Doorway['building']) {
    const O = this.owner as Owner & { footing?(x: number, z: number, y: number): number | undefined; put?(at: [number, number], yaw: number, y?: number, out?: boolean): Promise<void> };
    if (typeof O.put !== 'function' || typeof O.site?.out !== 'function' || typeof O.streetDoor !== 'function') return false;
    const out = O.streetDoor(b, this.served.get(f.key)?.e ?? f.key.door), step = O.site.out(out, (u, v, y) => O.footing?.(u, v, y));
    this.blind.set(f.key, Infinity);
    void O.put(step.at as [number, number], out.yaw, step.y, true);
    return true;
  }

  private lost() {
    const c = this.now!, f = this.fit;
    if (c.inside || !f || this.owner.inside) { this.drop(); return; }
    if (f.way.held) { this.carryOn(f); return; }
    const led = this.lead < 0;
    this.drop();
    if (led) this.asked = { door: f.key, t: 0, pushed: 0, idle: 0, old: () => this.handOver(f.key), patience: new Patience() };
  }

  private carryOn(f: Fit) {
    const lead = this.lead, carry = !!f.way.held;
    this.moved = true;
    try { this.drop(); } finally { this.moved = false; }
    if (carry) { this.tail = f; f.way.held = true; f.way.armed = false; f.way.limp = false; this.lay(f.way); this.tailLead = !!lead; }
  }

   
  steer(dt: number) {
    const P = this.P, W = this.wish;
    const room = (this.lead || this.tailLead || this.asked?.old) ? P.cam?.outdoorView?.step : undefined;
    if (room?.going) { room.reset(); P.wishSpeed = 0; }
    W.x = P.wishX; W.z = P.wishZ; W.speed = P.wishSpeed; W.seen = true;
    if ((this.now || this.tail) && this.elsewhere()) { W.speed = 0; this.lead = 0; return; }
    this.own(dt);
  }

  private giveUp(c: Crossing, f: Fit, dir: number) {
    this.lead = 0; this.P.wishSpeed = 0;
    if ((dir < 0) === c.inside) return;
    if (dir < 0) this.handOver(f.key);
    else { const h = c.door.hero, x = c.door.exit; this.drop(); this.naming(exitPrompt(this.items, x), () => this.plain(() => h.host.leave(x))); }
  }

  private own(dt: number) {
    const P = this.P, W = this.wish;
    const c = this.now, f = this.fit;
    if (this.tail) {
      if (this.tailLead && W.speed <= 0) { P.wishX = this.tail.door.nx; P.wishZ = this.tail.door.nz; P.wishSpeed = LEAD; }
      return;
    }
    if (!this.lead && !f?.way.held && this.steerRow()) return;
    if (!this.lead && f?.way.held && c && this.lane === f.key) this.holdRow(f, c.inside);
    if (!c || !f) return;
    if (!this.lead) {
      if (f.way.armed && !f.way.held && W.speed > 0) this.funnel(f, c.inside);
      return;
    }
    const w = f.way, q = onWay(w, P.position.x, P.position.z), dir = this.lead;
    this.leadFor += dt;
    if (W.speed > 0) {
      this.leadFrom ??= this.leadFor < 0.2 ? [W.x, W.z] : [9, 9];
      const onward = (W.x * c.door.nx + W.z * c.door.nz) * dir;
      if (this.leadFor > 0.25 && onward < 0.3 && W.x * this.leadFrom[0] + W.z * this.leadFrom[1] < 0.8) { this.lead = 0; return; }
    } else this.leadFrom = [9, 9];
    const goal = dir < 0 ? w.in + 0.35 : w.out + 0.35;
    const near = dir < 0 ? w.out : -w.in, off = w.held ? 0 : Math.max(0, Math.abs(q.s - middle(w, q.t)) - width(w, q.t));
    if (goal - q.t * dir <= 0) {
      if ((dir < 0) !== c.inside) { this.giveUp(c, f, dir); return; }
      this.lead = 0; if (!W.speed) P.wishSpeed = 0; return;
    }
    if (w.held && this.leadBack) { this.leadBack = false; this.leadBest = Infinity; }
    const left = (this.leadBack ? Math.abs(q.t - near) : goal - q.t * dir) + off;
    if (left < this.leadBest - 0.05) { this.leadBest = left; this.leadStuck = 0; } else this.leadStuck += dt;
    if (this.leadStuck > 0.8 || this.leadFor > 5) {
      this.giveUp(c, f, dir);
      return;
    }
    let t = (q.t - near) * -dir > 0.4 ? near : q.t + dir * 1;
    if (off > 0.2 && q.t * dir < 0) {
      if (!this.leadBack && this.leadStuck > 0.3) { this.leadBack = true; this.leadBest = Infinity; }
      const ahead = Math.min(q.t * dir + Math.max(0, 1 - off), Math.max(q.t * dir, -0.5));
      t = this.leadBack ? near : Math.max(ahead, near * dir) * dir;
    }
    const aimAt = pointOn(w, t, middle(w, t) + (w.held ? (q.s - middle(w, q.t)) * 0.5 : 0));
    const dx = aimAt.x - P.position.x, dz = aimAt.z - P.position.z, n = Math.hypot(dx, dz) || 1;
    P.wishX = dx / n; P.wishZ = dz / n; P.wishSpeed = Math.max(Math.min(W.speed, 4.3), LEAD);
    w.armed = true;
  }

  private laneFor(list: readonly Doorway[], inside: boolean) {
    const p = this.P.position, W = this.wish, side = inside ? -1 : 1;
    for (const d of list) {
      const row = this.row(d.exit);
      if (row.length < 2 || row[0] !== d || Math.hypot(d.at.x - p.x, d.at.z - p.z) > 12) continue;
      const q = rowAim(row, p, W.x, W.z, side, (k) => this.mouth(k, inside), this.lane);
      if (!q) continue;
      const usable = (k: Doorway) => { const f = this.fitOf(k); return !this.astray.has(k) && !(f && (!f.ok || f.retry > this.clock)); };
      const best = usable(q) ? q : pick(row.filter(usable), (k) => Math.hypot(k.at.x - p.x, k.at.z - p.z));
      if (best) return best;
    }
    return null;
  }

  private steerRow() {
    const P = this.P, W = this.wish, O = this.owner, inside = !!O.hero;
    if (W.speed <= 0.3 || (O.inside && !inside)) { this.lane = null; return false; }
    const list = inside ? this.within(O.hero!, P.position) : O.free() ? this.list : [];
    let d = this.laneFor(list, inside);
    if (!d && this.lane && list.includes(this.lane)) {
      const q = this.lane, side = inside ? -1 : 1, a = along(q, P.position.x, P.position.z) * side;
      const toward = -(W.x * q.nx + W.z * q.nz) * side;
      if (a > 0 && a < 6 && toward > 0.5 && Math.abs(aside(q, P.position.x, P.position.z) - this.mouth(q, inside).side) <= q.width / 2) d = q;
    }
    if (!d || !this.sight(d, P.position, inside)) { this.lane = null; return false; }
    this.lane = d;
    const m = this.mouth(d, inside), e = rowStep(d, m, P.position, inside ? -1 : 1);
    const dx = e.x - P.position.x, dz = e.z - P.position.z, n = Math.hypot(dx, dz) || 1;
    P.wishX = dx / n; P.wishZ = dz / n;
    return true;
  }

  private holdRow(f: Fit, inside: boolean) {
    const P = this.P, W = this.wish, w = f.way, dir = inside ? 1 : -1;
    const q = onWay(w, P.position.x, P.position.z), t = q.t + dir, toward = (W.x * f.door.nx + W.z * f.door.nz) * dir;
    if (q.t * dir > 0.25) { this.lane = null; return; }
    const across = W.z * f.door.nx - W.x * f.door.nz, inward = (aside(f.door, ...f.door.exit.at.at) - aside(f.door, P.position.x, P.position.z)) * across > 0;
    if (W.speed <= 0.3 || toward < (inward && !inside && q.t * dir > -1 ? 0.05 : 0.5)) { this.lane = null; return; }
    const e = pointOn(w, t, middle(w, t)), dx = e.x - P.position.x, dz = e.z - P.position.z, n = Math.hypot(dx, dz) || 1;
    P.wishX = dx / n; P.wishZ = dz / n;
  }

  private funnel(f: Fit, inside: boolean) {
    const P = this.P, w = f.way, q = onWay(w, P.position.x, P.position.z), side = inside ? -1 : 1, end = inside ? -w.in : w.out;
    const toward = -(P.wishX * f.door.nx + P.wishZ * f.door.nz) * side;
    if (toward < 0.4) return;
    if (!inside && w.span) return;
    const off = q.s - middle(w, end), room = (inside ? w.halfIn : w.halfOut) ?? w.half;
    if (Math.abs(off) <= room) return;
    const run = Math.max(0.3, (q.t - end) * side), e = pointOn(w, end - side * 0.3, middle(w, end) + Math.sign(off) * room * 0.5);
    const dx = e.x - P.position.x, dz = e.z - P.position.z, n = Math.hypot(dx, dz) || 1, k = Math.max(0, Math.min(1, 1.4 - run / 2));
    const x = P.wishX + (dx / n - P.wishX) * k, z = P.wishZ + (dz / n - P.wishZ) * k, m = Math.hypot(x, z) || 1;
    P.wishX = x / m; P.wishZ = z / m;
  }

  private want(h: Open, now = false) {
    if (!now && this.wanted === h && this.wantT > this.clock) return;
    this.wanted = h; this.wantT = this.clock + 0.5;
    this.ahead.want(h);
  }

  private riding() { const pl = this.ctx.services.player; return !!pl.vehicle || pl.mode === 'drive' || pl.mode === 'ride'; }

  private ride(on: boolean) {
    if (on === this.resting) return;
    if (on) this.rest();
    else { this.resting = false; this.last = null; restLoads(false); this.wake(); }
  }

  private rest() {
    this.resting = true;
    this.reset(); this.part(); this.unwatch(); this.owed = null; restLoads(true);
    this.need.set(null); this.aim?.clear();
    this.list = []; this.served.clear();
    this.awake.off(); this.unsteer?.(); this.unsteer = null;
    this.each((q) => { if (q.rest) q.rest(); else q.tick?.(1); });
    this.fits.clear(); this.rowFits.clear();
    const k = this.kept; this.kept = this.sought = null;
    if (k && k !== this.owner.hero && k.loading) k.release();
  }

  update(dt: number) {
    if (this.resting) {
      if (this.riding()) return;
      this.ride(false);
    }
    const O = this.owner, pl = this.ctx.services?.player;
    if (this.hosts || !pl) { this.ahead.update(dt); this.each((q) => q.tick?.(dt)); return; }
    const riding = this.riding();
    if (riding !== this.resting) this.ride(riding);
    if (riding) return;
    this.aim?.follow(dt);
    if (this.parting && this.now?.door.hero !== this.parting) this.part();
    if (O.fading || (O.transit && !this.taken())) this.need.hand();
    else this.need.set(O.inside || O.hero ? null : this.parting ?? this.asked?.door.hero ?? this.aim?.door?.hero ?? (this.now && (this.lead < 0 || this.fit?.way.held) ? this.now.door.hero : null));
    this.ahead.update(dt);
    this.each((q) => q.tick?.(dt));
    this.clock += dt; this.cool -= dt;
    if (this.watching && !this.asked) this.unwatch();
    sample();
    const P = this.P, W = this.wish;
    if (!W.seen) W.speed = 0;
    W.seen = false;
    if (P.moving) return;
    const p = pl.position;
    if (this.last && Math.hypot(p.x - this.last.x, p.z - this.last.z) > 2 + 25 * dt && (this.now || this.asked || this.tail)) this.lose();
    this.last ??= { x: 0, y: 0, z: 0 };
    this.last.x = p.x; this.last.y = p.y; this.last.z = p.z;
    if (pl.dead) { if (this.now || this.asked) this.reset(); return; }
    if (this.elsewhere()) {
      this.asked = null; this.lead = 0; this.intent.set(null);
      if (this.fit) { this.fit.way.armed = false; if (this.now && !this.now.inside && !this.fit.way.held) this.drop(); }
      this.unwatch();
      return;
    }
    let c = this.now;
    if (c && (c.inside ? O.hero !== c.door.hero : !!O.inside || c.door.hero.got !== c.load)) { this.lost(); c = null; }
    if (this.mine && wayIn(this.ctx.physics) !== this.mine) { this.mine = null; this.reset(); c = null; }
    if (this.taken()) { this.asked = null; this.intent.set(null); return; }

    const down = pl.mode !== 'foot' || !!P.floored || !!P.wipingOut || !!P.traversing;
    if (this.tail) {
      const w = this.tail.way;
      if (O.inside) { this.endTail(false); return; }
      w.limp = down || (!this.tailLead && W.speed > 0 && W.x * this.tail.door.nx + W.z * this.tail.door.nz < 0);
      if (w.held) return;
      this.endTail(false);
    }
    if (down) {
      this.asked = null; this.lead = 0; this.intent.set(null);
      if (!c || !this.fit) return;
      if (this.fit.way.held) { this.fit.way.limp = true; this.fit.way.armed = false; this.follow(c, dt); return; }
      if (!c.inside || pl.mode !== 'foot') this.drop();
      else this.fit.way.armed = false;
      return;
    }
    if (this.fit) this.fit.way.limp = false;
    if ((this.look -= dt) <= 0) { this.look = 0.25; if (!O.inside) this.scan(); }

    const moving = W.speed > 0.3 && !((P.swing ?? -1) >= 0);
    const inside = !!O.hero;
    if (O.inside && !inside) return;
    const held = !!this.fit?.way.held;
    if (!this.lead && !held) {
      const list = inside ? this.within(O.hero!, p) : O.free() ? this.list : [];
      const side = inside ? -1 : 1, range = OPENS + Math.max(0, W.speed - 4) * 0.4;
      let seen: Doorway | null = null;
      if (moving && list.length) {
        if (!inside) for (const d of list) if (d.how === 'lead' && !this.outs.has(d) && Math.hypot(d.at.x - p.x, d.at.z - p.z) < 9 && (this.blind.get(d) ?? -1) < this.clock) { this.learn(d); break; }
        seen = pick(list, (d) => {
          const f = this.fitOf(d);
          if ((f && (!f.ok || f.retry > this.clock)) || this.astray.has(d)) return Infinity;
          const m = this.mouth(d, inside), k = this.fit?.key === d ? 0.3 : 0;
          const unknown = !inside && !this.outs.has(d) ? 1.5 : 0;
          return aim(d, m, p, W.x, W.z, side, range + unknown, k) - k;
        });
        if (seen && (!this.sight(seen, p, inside) || aim(seen, this.mouth(seen, inside), p, W.x, W.z, side, range, this.fit?.key === seen ? 0.3 : 0) === Infinity)) seen = null;
        if (this.lane && list.includes(this.lane) && (!seen || seen.exit === this.lane.exit)) {
          const a = along(this.lane, p.x, p.z) * side;
          if (a < this.mouth(this.lane, inside).reach + range) seen = this.lane;
        }
        if (!inside) {
          const far = this.bound.step(seen ?? this.lane ?? pick(list, (d) => aim(d, this.mouth(d, false), p, W.x, W.z, 1, WANTS, 0.6) - (d === this.bound.now ? 1 : 0)), true, dt * 0.4, !!seen, 0.3);
          if (far) {
            this.want(far.hero);
            if (!far.hero.got) this.early.ask(far);
            else if (far !== seen) this.fitted(far);
          }
        }
      }
      if (this.wanted && this.clock > this.wantT + 4 && !this.asked) this.wanted = null;
      if (!inside && this.bound.now && !moving) { const d = this.bound.now; if (d.hero.got && this.wanted === d.hero) this.fitted(d); }
      if (inside && !c && list.length && this.look > 0.24) { const d = pick(list, (q) => Math.hypot(q.at.x - p.x, q.at.z - p.z)); if (d) this.fitted(d); }
      const close = !!seen && Math.abs(along(seen, p.x, p.z)) < this.mouth(seen, inside).reach + 0.8;
      const meant = this.intent.step(seen, moving, dt, close);
      if (!inside && this.wait(dt, seen, moving)) return;
      if (meant && meant !== this.fit?.key && !this.asked && this.cool <= 0) {
        if (this.take(meant, inside)) c = this.now;
      } else if (!meant && inside && !c && list.length) {
        for (const d of list) {
          const f = this.fitted(d);
          if (f?.ok && !f.shut && Math.abs(aside(d, p.x, p.z)) < d.width / 2 + 0.5 && along(d, p.x, p.z) > -0.6 && this.take(d, true)) { c = this.now; break; }
        }
      }
      if (this.fit && c) {
        const f = this.fit, on = meant === f.key;
        if (on) this.idle = Math.min(this.idle, 0);
        else this.idle += moving ? dt * 2 : dt;
        f.way.armed = on || (!moving && this.idle < LINGER && Math.hypot(P.velocity.x, P.velocity.z) > 0.5 && f.way.armed === true);
        if (!on && !c.inside && moving && this.forOther(f, p)) { this.drop(); return; }
      }
    }
    if (inside && this.strayed(p)) return;
    c = this.now;
    if (!c) return;
    this.follow(c, dt);
  }

  private learn(d: Doorway) {
    if (this.outs.has(d) || (this.blind.get(d) ?? -1) >= this.clock) return;
    const f = this.rowFits.get(d), o = this.outside(d, f?.ok ? f.door : d);
    if (o) this.outs.set(d, o); else this.blind.set(d, this.clock + 2);
  }

  private sight(d: Doorway, p: V3, inside: boolean) {
    if (!inside) this.learn(d);
    if (inside && !this.fitOf(d)) this.fitted(d);
    const m = this.mouth(d, inside), a = along(d, p.x, p.z) * (inside ? -1 : 1);
    if (a < m.reach + 0.5) return true;
    const e = point(d, (m.reach + 0.2) * (inside ? -1 : 1), m.side);
    return this.P.body.clearLine?.({ x: p.x, y: p.y + 1.2, z: p.z }, { x: e.x, y: Math.max(p.y, d.at.y) + 1.2, z: e.z }) ?? true;
  }

  private unwatch() { this.watching?.(); this.watching = null; }

  private spent(d: Doorway) { const o = this.owed; return o && o.h === d.hero && this.clock - o.at < 5 ? o.t : 0; }
  private patience(d: Doorway) { const o = this.owed; return o && o.h === d.hero && this.clock - o.at < 5 ? o.patience : new Patience(); }

  private wait(dt: number, seen: Doorway | null, moving: boolean) {
    const p = this.P.position;
    let A = this.asked;
    const atDoor = (d: Doorway) => { const m = this.mouth(d, false); return along(d, p.x, p.z) < m.reach + 1.1 && Math.abs(aside(d, p.x, p.z) - m.side) < d.width / 2 + 0.8; };
    if (!A) {
      if (!seen || this.cool > 0 || this.fit?.key === seen || !atDoor(seen)) return false;
      this.want(seen.hero);
      if (this.ahead.ready(seen.hero)) { const f = this.fitted(seen); if (!f || !f.ok || !this.barred(f)) return false; }
      A = this.asked = { door: seen, t: this.spent(seen), pushed: 0, idle: 0, patience: this.patience(seen), coming: true };
    }
    const d = A.door, h = d.hero;
    const wall = performance.now() / 1000, gone = A.wall === undefined ? 0 : Math.min(1, wall - A.wall);
    A.wall = wall;
    if (A.coming && (A.old || !moving || Math.hypot(this.P.velocity.x, this.P.velocity.z) < 1.2 || A.pushed > 0.8)) A.coming = false;
    if (!A.coming) A.t += Math.max(dt, gone);
    this.owed = { h, t: A.t, at: this.clock, patience: A.patience };
    if (!A.hurried && h.job && !h.got && (A.old || A.pushed >= MEANT)) {
      A.hurried = true; this.unwatch(); this.watching = hurry(h);
      this.ctx.services.audio?.play('unlock', { volume: 0.5, at: d.at });
    }
    this.want(d.hero);
    if (A.old) { if (gap([p.x, p.z], [d.at.x, d.at.z]) > 7) { this.asked = null; return false; } }
    else {
      const toward = moving ? -(this.wish.x * d.nx + this.wish.z * d.nz) : 0;
      if (moving && toward > 0.4) { A.pushed += dt; A.idle = 0; } else A.idle += dt;
      if (!atDoor(d) || (moving && toward < 0.2 && A.idle > 0.1) || (!moving && A.pushed < MEANT && A.idle > 0.15)) { this.asked = null; return false; }
    }
    if (this.take(d, false)) {
      this.asked = null; this.owed = null;
      if (A.old && !this.reaches(this.fit!, p)) { this.handOver(d, A.old); return true; }
      if (A.old || !moving) this.startLead(-1);
      else { this.intent.set(d); this.fit!.way.armed = true; }
      return false;
    }
    const f = this.fitOf(d), got = h.got, coming = !!got && this.bringing.busy(got), loaded = !!got && !coming;
    const hopeless = d.hero.broken || (!f && this.early.get(d) === null) || (!!f && (!f.ok || f.retry > this.clock)) || (!!got && this.bringing.failed(got, d.exit.inside));
    const sure = !!A.old || (!A.coming && (A.pushed >= MEANT || A.t > 0.5));
    if (hopeless || A.patience.givesUp(A.t, !!h.job, loaded, got ? null : remaining(h), this.leftOf(f), sure)) { this.handOver(d, A.old); return true; }
    return false;
  }

  private misread() {
    const c = this.now, f = this.fit, h = c?.door.hero, p = this.P.position;
    if (!c?.inside || !f || !h || this.owner.hero !== h || this.using || this.ctx.interactions?.using) return false;
    const x = walkedOut(h.spec, p, (a, y, b) => h.floorAt(a, y, b) !== undefined);
    return !!x && (!!f.way.held || (x !== c.door.exit && this.inLane(f, p.x, p.y, p.z)));
  }

  private strayed(p: V3) {
    const h = this.owner.hero;
    if (!h || this.fit?.way.held || !this.owner.free()) return false;
    const x = walkedOut(h.spec, p, (a, y, b) => h.floorAt(a, y, b) !== undefined);
    if (!x || !this.doorway(h, x)) return false;
    const d = this.closest(x, p);
    if (!d || Math.abs(aside(d, p.x, p.z)) > d.width / 2 + 1) return false;
    if (!this.take(d, true)) return false;
    const c = this.now!, f = this.fit!;
    f.way.held = true;
    c.depth = along(c.door, p.x, p.z);
    this.leave(c);
    return true;
  }

  private lingers(c: Crossing, f: Fit) {
    if (f.using?.trailing) return false;
    const over = this.shutFor - LINGER_SHUT - LINGERS;
    if (!c.inside && over > FINISHES) return false;
    const left = c.inside ? Infinity : Math.max(0, -over);
    let on = false;
    for (const q of this.parts) if (q.lingers) try { if (q.lingers(c, left)) on = true; } catch (e) { console.warn('[walkin]', e); }
    return on;
  }

  private follow(c: Crossing, dt: number) {
    const f = this.fit!, d = c.door, p = this.P.position, e = this.ctx.camera.position, w = f.way;
    if (!w.held) overSteps(d, w, f.load, true);
    c.depth = along(d, p.x, p.z); c.eye = along(d, e.x, e.z);
    const r = gap([d.at.x, d.at.z], [p.x, p.z]), off = Math.abs(aside(d, p.x, p.z) - middle(w, c.depth));
    const lane = !!w.held || off < d.width / 2 + 0.3;
    if (lane && Math.abs(c.depth) < 5 && Math.abs(p.y - d.at.y) < 2.2) {
      if (!c.inside && c.depth < f.turn - PAST && (w.held || (w.armed && c.depth > f.turn - 1.5))) { w.held = true; this.enter(c); }
      else if (c.inside && c.depth > f.turn + PAST && (w.held || !f.shut || !locate(d.spec, p.x, p.y, p.z).r)) { w.held = true; this.leave(c); }
    }
    if (this.now !== c) return;
    const busy = !!this.lead || !!w.held;
    if (!busy && (r > SHUTS + Math.max(w.in, w.out) || Math.abs(p.y - d.at.y) > 2.2) && !(this.parting && f.using?.trailing && r < SHUTS + w.out + 6)) { this.drop(); return; }
    const want = busy || w.armed || this.idle < LINGER ? 1 : 0;
    c.open = Math.max(0, Math.min(1, c.open + (want ? dt : -dt) / SWING));
    if (!want && c.open <= 0 && (this.shutFor += dt) > LINGER_SHUT && !(this.shutFor < 8 && f.using?.trailing) && !this.lingers(c, f)) { this.drop(); return; }
    if (want) this.shutFor = 0;
    if (f.using) try { f.using.update(c, dt); } catch (err) { console.warn('[walkin]', err); }
    this.each((q) => q.update?.(c, dt));
  }
}

export function startWalkIn(ctx: Ctx, owner: object) {
  if (ctx.config.capture || !ctx.physics || !ctx.services.player || !(ctx.services.player as unknown as Walker).body) return null;
  const live = new Cross(ctx, owner as Owner);
  Object.defineProperty(owner, 'walkIn', { value: live, configurable: true });
  return live;
}
