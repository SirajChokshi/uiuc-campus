
import type * as THREE from 'three/webgpu';
import type { V3 } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import { countersIn, countersNow, signsOf, type Asked, type Sign } from '../../activities/hillclimb/walkin-folk-counters.ts';
import { standEarly } from '../../characters/hillclimb/walkin-folk-stand.ts';
import { EarlyRoam, EarlyVisit } from '../../indoorlife/hillclimb/walkin-folk-life.ts';
import { measureAhead } from '../../indoorlife/hillclimb/walkin-folk-seats.ts';
import type { Agent } from '../../pedestrians/agent.ts';
import { bodiesOf, type Bodies } from '../../pedestrians/hillclimb/walkin-folk-bodies.ts';
import type { Lively } from '../hero-crowd.ts';
import { guards } from '../hero-guard.ts';
import type { Hero, Load } from '../hero.ts';
import { gap, home, levelOf, nearestLevel, type HeroExit, type HeroLevel } from '../hero-spec.ts';
import { authoredSurvey } from '../hero-survey.ts';
import type { HallAudience } from '../int-interiors/hall-audience.ts';
import { closed, type Crossing, type Doorway, type Open, type WalkIn } from './walkin-api.ts';
import { Budget, type Urgency } from './walkin-folk-budget.ts';
import { EarlyCrowd, EarlyHall, type Turn } from './walkin-folk-crowd.ts';
import { EarlyDress } from './walkin-folk-dress.ts';
import { Intent } from './walkin-folk-intent.ts';
import { expected, floorRead, preparing, shelled, sought } from './walkin-folk-peers.ts';
import { solidOf } from './walkin-cross-parts.ts';
import { Solid } from './walkin-folk-solid.ts';
import { swap } from './walkin-folk-stand.ts';

export interface PopulateOptions {
  at?: V3;
  shown?: boolean;
}

export interface Populated {
  readonly hero: Open;
  readonly level: number;
  readonly done: boolean;
  readonly count: number;
  bodies(): THREE.Object3D[];
  spots(): V3[];
  release(): void;
}

const PATIENCE = 1.5;
const YIELD = 0.5;

type Host = Open & { audience?: HallAudience | null };
type Tenants = { tenant?: (id: string) => { name?: string } | undefined };
const tenantNames = (O: Tenants) => (id: string) => O.tenant?.(id)?.name;
const v3 = (p: { at: readonly [number, number]; y: number }): V3 => ({ x: p.at[0], y: p.y, z: p.at[1] });
const flat = (a: V3, b: V3) => Math.hypot(a.x - b.x, a.z - b.z);

class Folk implements Populated {
  readonly hero: Host;
  readonly load: Load;
  l: HeroLevel;
  at: V3;
  inside = false;
  asked = false;
  always = false;
  urgent = false;
  private veiled = false;
  idle = 0; visited = false;
  signs: Sign[] = [];
  private m: Keeper;
  private solid: Solid;
  private crowd: EarlyCrowd;
  private hall: EarlyHall | null;
  private dress: EarlyDress;
  private visit: EarlyVisit | null = null;
  private roam: EarlyRoam | null = null;
  private wanted: Asked | null = null;
  private people = new Set<Agent>();
  private turns: Turn[] = [];
  private seats: Generator<void> | null = null;
  private stage: 'read' | 'choose' | 'prepare' | 'place' | 'wait' | 'done' = 'read';
  private waited = 0; private look = 1;
  private stand: (() => void) | null = null;
  private boxes: { c: V3; s: V3; yaw: number }[] | null = null;
  private moves = -1;

  constructor(m: Keeper, hero: Host, load: Load, l: HeroLevel, at: V3) {
    this.m = m; this.hero = hero; this.load = load; this.l = l; this.at = at;
    const ctx = m.ctx, hands = { placing: (fn: () => void) => this.placing(fn) };
    this.solid = new Solid(solidOf(load));
    this.crowd = new EarlyCrowd(ctx, hero.throng, hero.spec, hands, hero.crowd);
    this.hall = hero.audience ? new EarlyHall(ctx, hero.audience, hero.spec, hands) : null;
    this.dress = new EarlyDress(hero.spec, load, (o, d, max) => this.solid.dist(o.x, o.y, o.z, d.x, d.y, d.z, max));
    m.watch(hero);
    this.outside(true);
  }

  get level() { return this.l.level; }
  get drawn() { return !this.inside && !!this.load.group.parent && this.load.group.visible !== false; }
  get done() { return this.inside || this.stage === 'done'; }
  get count() { return this.crowd.count + (this.hall?.count ?? 0); }
  bodies() { return this.m.bodies?.bodies(this.people).map((c) => c.object) ?? []; }
  spots() { return [...this.people].filter((a) => a.alive).map((a) => a.position); }
  release() { if (!this.inside) this.m.drop(this); }

  show() {
    const hide = !this.inside && !this.always && !this.drawn;
    if (hide === this.veiled) return;
    this.veiled = hide;
    this.m.bodies?.veil(this.people, hide);
  }

  private outside(on: boolean) {
    this.m.bodies?.hold(this.people, on, this.hero.spec.b.id);
    this.show();
    this.stand?.(); this.stand = null;
    if (!on) return;
    this.stand = standEarly({
      has: (x, z) => { for (const a of this.people) if (a.alive && Math.abs(a.position.x - x) < 0.05 && Math.abs(a.position.z - z) < 0.05) return true; return false; },
      floor: (x, y, z) => {
        if (!this.solid.ready) return undefined;
        for (const a of this.people) {
          const p = a.position;
          if (Math.abs(p.x - x) < 0.7 && Math.abs(p.z - z) < 0.7 && Math.abs(p.y - y) < 0.6 && a.alive) return this.solid.floor(x, y, z, 0.45, 0.45) ?? p.y;
        }
        return undefined;
      },
    });
  }

  private placing(fn: () => void) {
    const B = this.m.bodies, ph = this.m.ctx.physics;
    const run = () => { if (B) for (const a of B.catch(fn)) { this.people.add(a); if (!this.inside) { B.hold([a], true, this.hero.spec.b.id); if (this.veiled) B.veil([a], true); } } else fn(); };
    if (this.inside || !ph?.raycast) { run(); return; }
    const undo = swap(ph, 'raycast', ((o: V3, d: V3, max: number) => { const h = this.solid.raycast(o, d, max); return h && { ...h, collider: null, tag: { kind: 'interior', id: this.hero.spec.b.id } }; }) as unknown as typeof ph.raycast);
    try { run(); } finally { undo(); }
  }

  private queue(turns: Turn[]) {
    const at = this.at, far = (t: Turn) => Math.hypot(t.at.x - at.x, (t.at.y - at.y) * 2, t.at.z - at.z) + t.rank * 6;
    this.turns = [...this.turns, ...turns].map((t) => ({ t, k: far(t) })).sort((a, b) => b.k - a.k).map((o) => o.t);
  }

  private prepare() {
    const ctx = this.m.ctx, h = this.hero;
    this.wanted = countersIn(ctx, h.spec.b.id);
    const survey = authoredSurvey(closed(h), undefined, ctx.assets, tenantNames(this.m.w.owner as unknown as Tenants));
    const solid = () => {
      const all = solidOf(this.load);
      this.boxes ??= [...all.boxes, ...guards(h.spec, (x, y, z) => this.solid.floor(x, y, z, 1, 1.5) !== undefined)];
      return { meshes: [{ v: all.v, i: all.i }], boxes: this.boxes.map((b) => ({ c: [b.c.x, b.c.y, b.c.z] as [number, number, number], s: [b.s.x, b.s.y, b.s.z] as [number, number, number], yaw: b.yaw })) };
    };
    this.visit = EarlyVisit.of(ctx, survey, this.l.level, this.at, this.wanted.anchors, solid, (from, y, dir, max) => Math.min(max, this.solid.dist(from[0], y, from[1], dir[0], 0, dir[1], max)), (fn) => this.placing(fn));
    if (this.visit) this.visit.read = (au, level) => floorRead(this.m.w, h, this.load, au, level);
    if (this.visit) this.visit.asInside = (fn) => { const was = h.here; h.here = was ?? { l: this.l, r: null }; try { return fn(); } finally { h.here = was; } };
  }
  private sign() { if (this.visit && this.wanted) this.signs = signsOf(this.wanted, (a) => this.visit!.place(a), this.l.h); }

  work(dt: number) {
    const A = this.m.budget.allow, p = this.m.ctx.services.player.position;
    const hurry = this.drawn || this.urgent, k = hurry ? 3 : 1;
    if (this.stage === 'read') {
      if (!this.solid.work(A.read * k)) return;
      if (!hurry && (this.waited += dt) < YIELD && preparing(this.m.w, this.hero, this.load)) return;
      this.stage = 'choose';
      if (!hurry) return;
    }
    if (this.stage === 'choose') {
      this.dress.set(this.at);
      this.moves = this.load.parts?.moves ?? -1;
      this.queue([...this.crowd.open(this.l, this.at), ...(this.hall?.open(this.l, this.at) ?? [])]);
      this.roam = EarlyRoam.of(this.m.ctx, this.crowd.lively, this.m.bodies, (fn) => this.placing(fn));
      this.seats = measureAhead(this.m.ctx, this.hero.spec, this.load.group, this.crowd.lively, this.crowd.figures);
      this.stage = 'prepare';
      if (!hurry) return;
    }
    if (this.stage === 'prepare') {
      const end = performance.now() + A.read * k;
      try { while (this.seats) { if (this.seats.next().done) this.seats = null; else if (performance.now() > end) return; } } catch (e) { console.warn('[walkin]', e); this.seats = null; }
      this.prepare(); this.stage = 'place'; if (!hurry) return;
    }
    if (!this.solid.ready) this.solid.work(A.read);
    this.follow();
    this.dress.update(dt, p, !(this.drawn && shelled(this.m.w)));
    if (this.turns.length) {
      const end = performance.now() + A.ms * k;
      for (let n = 0; n < A.each * k && this.turns.length && (n === 0 || performance.now() < end); n++) this.turns.pop()!.place();
      this.m.bodies?.refresh();
    }
    if (this.visit && !this.visit.done && this.visit.work(A.read)) this.sign();
    if (this.stage === 'place' && !this.turns.length) { this.stage = 'wait'; this.waited = 0; }
    if (this.stage === 'wait') {
      this.waited += dt;
      const B = this.m.bodies, drawn = this.waited > PATIENCE || ((B?.settled(this.people) ?? true) && (!this.veiled || B!.fetch(this.people, this.at)));
      if (drawn && (!this.visit || this.visit.done || this.waited > PATIENCE * 2)) this.stage = 'done';
    }
    if (this.stage === 'done' && (this.look -= dt) <= 0) {
      this.look = 1;
      if (this.veiled) this.m.bodies?.fetch(this.people, this.at);
      const more = [...(this.crowd.stale ? this.crowd.again(this.at) : []), ...(this.hall?.stale ? this.hall.again(this.at) : [])];
      if (more.length) { for (const a of this.people) if (!a.alive) this.people.delete(a); this.m.bodies?.prune(); this.queue(more); this.stage = 'place'; }
    }
  }

  private follow() {
    const parts = this.load.parts;
    if (!parts?.winged || parts.moves === this.moves) return;
    this.moves = parts.moves;
    this.queue([...this.crowd.follow(this.at), ...(this.hall?.follow(this.l, this.at) ?? [])]);
    this.visit?.follow();
    for (const a of this.people) if (!a.alive) this.people.delete(a);
    this.m.bodies?.prune();
    if (this.turns.length && (this.stage === 'done' || this.stage === 'wait')) this.stage = 'place';
  }

  enter(): () => void {
    if (this.stage === 'read' || this.stage === 'choose') { this.m.drop(this); return () => {}; }
    if (this.stage === 'prepare') this.prepare();
    const me = this.m.ctx.services.player.position, shown = this.signs.length > 0 && this.m.seen(this.hero);
    this.follow();
    this.crowd.finish(); this.hall?.finish(); this.turns = [];
    this.inside = true; this.visited = true; this.stage = 'done';
    this.outside(false);
    this.visit?.handOver();
    const after = [this.crowd.handOver(me), this.hall?.handOver(me), this.dress.hold(), shown ? countersNow(this.m.ctx) : undefined];
    return () => { for (const f of after) f?.(); this.roam?.resume(); this.m.bodies?.refresh(); };
  }

  leave(d: Doorway): () => void {
    const h = this.hero, l = levelOf(h.spec, d.exit.inside.level) ?? this.l;
    this.l = l; this.at = { ...d.in };
    this.inside = false; this.idle = 0; this.look = 1; this.veiled = false;
    this.moves = this.load.parts?.moves ?? -1;
    this.roam ??= EarlyRoam.of(this.m.ctx, this.crowd.lively, this.m.bodies, (fn) => this.placing(fn));
    this.roam?.park();
    this.visit?.takeBack(this.at, l.level);
    this.gather();
    const after = [this.crowd.takeBack(l), this.hall?.takeBack(), this.dress.hold()];
    return () => {
      for (const f of after) f?.();
      this.outside(true);
      this.sign();
    };
  }

  private gather() {
    const B = this.m.bodies;
    if (!B) return;
    for (const a of this.people) if (!a.alive) this.people.delete(a);
    for (const f of this.crowd.figures) {
      const o = f as typeof f & { at: V3 };
      if (f.now) continue;
      const a = B.at(o.at.x, o.at.z, o.at.y);
      if (a) this.people.add(a);
    }
    for (const s of this.hero.audience?.shown ?? []) { const a = B.at(s.at[0], s.at[1], s.y); if (a) this.people.add(a); }
    for (const a of this.visit?.hosts() ?? []) { const b = B.at(a[0], a[1], a[2]); if (b) this.people.add(b); }
  }

  adopt() {
    this.inside = true; this.visited = true; this.stage = 'done';
    this.outside(false);
    this.prepare();
  }

  unhook() { this.roam?.clear(); this.roam = null; this.stand?.(); this.stand = null; this.m.bodies?.hold(this.people, false); if (this.veiled) { this.veiled = false; this.m.bodies?.veil(this.people, false); } }
  clear() {
    this.turns = []; this.seats = null;
    this.crowd.clear(); this.hall?.clear(); this.visit?.clear(); this.dress.clear();
    this.unhook(); this.m.bodies?.prune();
    this.people.clear(); this.signs = [];
  }
}

export class Keeper {
  readonly w: WalkIn; readonly ctx: Ctx;
  readonly budget: Budget;
  readonly bodies: Bodies | null;
  readonly all = new Map<Open, Folk>();
  crossing = false;
  private after: (() => void) | null = null;
  private look = 0;
  private intent = new Intent();

  constructor(w: WalkIn, budget = new Budget(w.ctx)) { this.w = w; this.ctx = w.ctx; this.budget = budget; this.bodies = bodiesOf(w.ctx); }

  private get me() { return this.ctx.services.player.position; }

  private entry(h: Open, l: HeroLevel): V3 {
    const me: [number, number] = [this.me.x, this.me.z];
    let best: HeroExit | null = null;
    for (const x of h.spec.exits) if (x.inside.level === l.level && (!best || gap(x.at.at, me) < gap(best.at.at, me))) best = x;
    if (!best) return v3(home(h.spec, l, me));
    return { ...(this.w.doorway(h, best)?.in ?? v3(best.inside)) };
  }

  want(h: Open, level: number | HeroLevel | undefined, o: PopulateOptions = {}, how: 'ask' | 'need' = 'ask'): Folk | null {
    const load = h.got;
    if (!load || h.broken || this.ctx.config.capture) return null;
    const n = typeof level === 'object' && level ? level.level : level;
    const l = (n === undefined ? null : levelOf(h.spec, n)) ?? (n === undefined ? levelOf(h.spec, h.spec.spawn.level) ?? h.spec.levels[0] : nearestLevel(h.spec, n));
    if (!l) return null;
    const had = this.all.get(h);
    let f: Folk | null;
    if (had && (had.inside || (had.load === load && had.l === l))) { had.idle = 0; f = had; }
    else {
      if (had) this.drop(had);
      if (this.w.owner.inside || h.here || h.cols.length) return null;
      if (how !== 'need' && this.budget.waits(h.spec.id)) return null;
      f = this.make(h, load, l, o.at ? { x: o.at.x, y: o.at.y, z: o.at.z } : this.entry(h, l), how);
      if (!f) return null;
    }
    if (how === 'ask') f.asked = true;
    if (how === 'need') f.urgent = true;
    if (o.shown) { f.always = true; f.show(); }
    return f;
  }

  private make(h: Open, load: Load, l: HeroLevel, at: V3, how: 'ask' | 'need') {
    const id = h.spec.id, others = [...this.all.values()].filter((f) => !f.inside).sort((a, b) => this.away(b, this.me) - this.away(a, this.me));
    if (how === 'need') for (const o of others) { if (!o.asked || this.budget.full) this.drop(o); }
    else if (this.budget.full) {
      const old = others.find((f) => !f.drawn && !f.urgent);
      if (!old) { this.budget.refuse(id); return null; }
      this.drop(old);
    }
    const first = how === 'need' || !this.budget.count;
    if (!this.budget.take(id, h.spec.people.length + (h.spec.audience ? 60 : 0), first ? 'now' : 'near', this.evictor(h))) return null;
    const f = new Folk(this, h, load, l, at);
    this.all.set(h, f);
    return f;
  }
  private evictor(h: Open) { return () => { const f = this.all.get(h); if (f && !f.inside) this.drop(f); }; }

  private watched = new WeakSet<Open>();
  watch(h: Open) {
    if (this.watched.has(h)) return;
    this.watched.add(h);
    const show = h.show.bind(h), hide = h.hide.bind(h), release = h.release.bind(h);
    const early = () => { const f = this.all.get(h); if (f && !f.inside && !this.crossing) this.drop(f); };
    h.show = () => { early(); show(); };
    h.release = () => { early(); release(); };
    h.hide = () => { const f = this.all.get(h); if (f?.inside && !this.crossing) this.forget(f); hide(); };
  }

  drop(f: Folk) { if (this.all.get(f.hero) !== f) return; this.forget(f); f.clear(); }
  rest() { for (const f of [...this.all.values()]) if (!f.inside) this.drop(f); this.bodies?.rest(); }
  forget(f: Folk) { this.all.delete(f.hero); this.budget.free(f.hero.spec.id); f.unhook(); }

  signs(): Sign[] {
    const out: Sign[] = [];
    for (const f of this.all.values()) if (!f.inside && f.signs.length && this.seen(f.hero)) out.push(...f.signs);
    return out;
  }
  seen(h: Open) { return !!h.got?.group.parent || !!this.all.get(h)?.always; }

  sync() { for (const f of this.all.values()) if (!f.inside) f.show(); }

  before(c: Crossing) {
    const h = c.door.hero;
    this.crossing = true; this.after = null;
    try {
      let f = this.all.get(h);
      if (!c.inside) {
        for (const o of [...this.all.values()]) if (o !== f) this.drop(o);
        if (f && (f.level !== c.door.exit.inside.level || f.load !== c.load)) { this.drop(f); f = undefined; }
        if (f) { this.budget.free(h.spec.id); this.after = f.enter(); f.urgent = false; }
        if (!this.all.has(h)) this.after = () => { EarlyRoam.of(this.ctx, (h.throng as unknown as { lively: Lively | null }).lively, this.bodies, (fn) => fn()); };
      } else {
        if (!f) {
          const l = levelOf(h.spec, c.door.exit.inside.level);
          if (!l || !h.got) return;
          f = new Folk(this, h, h.got, l, { ...c.door.in });
          this.all.set(h, f); f.adopt();
        }
        const F = f, then = f.leave(c.door);
        this.after = () => {
          then();
          if (h.got) this.budget.take(h.spec.id, F.count, 'now', this.evictor(h)); else this.drop(F);
        };
      }
    } catch (e) { console.warn('[walkin]', e); const f = this.all.get(h); if (f) this.drop(f); }
  }
  crossed() {
    const f = this.after; this.after = null;
    try { f?.(); } finally { this.crossing = false; }
  }

  tick(dt: number) {
    if (this.crossing) this.crossed();
    const O = this.w.owner, P = this.ctx.services.player;
    if (!this.all.size && (O.inside || P.mode !== 'foot')) return;
    const A = this.budget.allow, me = P.position, W = P as unknown as { wishX?: number; wishZ?: number; wishSpeed?: number };
    this.budget.tick(dt);
    this.intent.track(me, dt, W.wishSpeed === undefined ? undefined : { x: W.wishX ?? 0, z: W.wishZ ?? 0, speed: W.wishSpeed });
    const c = this.w.now;
    const goal = O.inside ? null : this.goal();
    if (goal && (this.all.has(goal.hero) || goal.hero.got)) this.want(goal.hero, goal.exit.inside.level, { at: goal.in }, 'need');
    let lead: Folk | null = null, ld = Infinity;
    for (const f of this.all.values()) {
      if (f.inside) { if (O.hero !== f.hero) this.forget(f); continue; }
      if (O.inside || f.hero.got !== f.load) { this.drop(f); continue; }
      f.show();
      const here = c?.door.hero === f.hero || f.drawn, d = here ? 0 : this.away(f, me);
      if (d > A.reach) f.urgent = false;
      f.idle = here || d < A.reach ? 0 : f.idle + dt;
      if (d > A.drop + (f.asked ? 30 : 0) || f.idle > (f.asked ? A.lease : f.visited ? A.linger : 3)) { this.drop(f); continue; }
      if (d < ld) { ld = d; lead = f; }
    }
    for (const f of this.all.values()) {
      if (f.inside) continue;
      const how: Urgency = f === lead ? 'now' : f.visited ? 'idle' : 'near';
      this.budget.mark(f.hero.spec.id, how, this.evictor(f.hero));
      try { f.work(dt); } catch (e) { console.warn('[walkin]', e); this.drop(f); }
    }
    if (O.inside || (this.look -= dt) > 0) return;
    this.look = 0.25;
    this.follow();
  }

  private goal(): Doorway | null {
    const s = sought<Doorway>(this.w);
    if (s) return s.hero.got ? s : null;
    const c = this.w.now;
    if (c && !c.inside && this.meant(c.door)) return c.door;
    if (this.intent.speed < 0.8 && this.intent.still < 0.4) return null;
    const next = expected<Open>(this.w.ahead);
    let best: Doorway | null = null, bd = Infinity;
    for (const d of this.w.near()) {
      if (!d.hero.got || d.hero.broken) continue;
      const r = flat(d.at, this.me);
      if (next !== undefined && next?.hero !== d.hero && r > 6) continue;
      if (r < bd && this.meant(d)) { bd = r; best = d; }
    }
    return best;
  }

  meant(d: Doorway) {
    const me = this.me, e = this.ctx.camera?.matrixWorld?.elements, dx = d.at.x - me.x, dz = d.at.z - me.z;
    const look = e ? -(dx * e[8] + dz * e[10]) / ((Math.hypot(dx, dz) || 1) * (Math.hypot(e[8], e[10]) || 1)) : 1;
    return this.intent.means(me, d, this.budget.allow.reach, look);
  }

  private follow() {
    const all = this.w.owner.heroes;
    if (!all) return;
    for (const h of all.values()) {
      const g = h.got;
      if (!g?.group.parent || g.group.visible === false || h.here || h.cols.length || this.all.has(h) || this.w.now?.door.hero === h || this.w.serves?.(h) === false) continue;
      const me: [number, number] = [this.me.x, this.me.z];
      let best: HeroExit | null = null;
      for (const x of h.spec.exits) if (g.nodes.get(x.inside.level)?.visible !== false && (!best || gap(x.at.at, me) < gap(best.at.at, me))) best = x;
      const level = best?.inside.level ?? [...g.nodes].find(([, n]) => n.visible)?.[0];
      this.want(h, level, {}, 'ask');
    }
  }

  private away(f: Folk, me: V3) {
    let d = flat(f.at, me);
    for (const x of f.hero.spec.exits) if (x.inside.level === f.l.level) d = Math.min(d, Math.hypot(x.at.at[0] - me.x, x.at.at[1] - me.z));
    return d;
  }
}

const keepers = new WeakMap<object, Keeper>();
const byHero = new WeakMap<object, Keeper>();

export function keeperOf(w: WalkIn) {
  let k = keepers.get(w);
  if (!k) keepers.set(w, (k = new Keeper(w)));
  return k;
}

export function populateAhead(w: WalkIn, hero: Open | Hero, level?: number | HeroLevel, o?: PopulateOptions): Populated | null {
  const k = keeperOf(w), f = k.want(hero as unknown as Open, level, o);
  if (f) byHero.set(hero, k);
  return f;
}

export function populateDone(hero: Open | Hero): boolean {
  const h = hero as unknown as Open;
  if (h.here) return true;
  const k = byHero.get(hero);
  return !!k?.all.get(h)?.done;
}
