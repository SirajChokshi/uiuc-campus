import { guardErrand } from '../../peaceful-missions/entries.ts';
import type { Object3D } from 'three/webgpu';
import type { XZ } from '../../../../core/data.ts';
import type { Ctx } from '../../../../core/types.ts';
import { decideGender, pickModel, roleGender, type Anim, type Appearance, type Gender, type ModelInfo } from '../../../characters/api.ts';
import { errandRegular } from '../../missions/regulars.ts';
import { ERRAND_SEEDS, knownOf } from '../../play-story/people.ts';
import { roleAmong } from '../../persona.ts';
import type { Actor } from '../../../pedestrians/api.ts';
import type { SpawnOpts, Vehicle, VehicleKind } from '../../../vehicles/api.ts';
import { admits, arriving, setReach } from '../../free-roam/arrival.ts';
import { dist } from '../../graph.ts';
import { hostsPack } from '../../nmission/hosts.ts';
import { hosted } from '../../nmission/quietmark.ts';
import type { Person, Stage } from '../../packs/errands/stage.ts';
import type { PackHost, PlanScript, Session } from '../../packs.ts';
import { kit, type Plan } from '../../plan.ts';
import { gap as edge } from '../area.ts';
import { offered } from '../hooks.ts';
import type { Area, QuestSet, QuestWorld, SetOpts } from '../index.ts';
import { isProbe, layer, memberOf, Scene, spotKey, xz, type Cast, type Member } from './scene.ts';
import { castLook, castRole, namedGender, type Cast as CastWho } from '../persona.ts';

export type Survey = Pick<Stage, 'beside' | 'standable' | 'clear' | 'onWay' | 'cast' | 'route' | 'sites'>;
let surveyor: ((s: Session) => Survey) | undefined;
export const useSurveyor = (f: (s: Session) => Survey) => { surveyor = f; };

export function survey(h: PackHost, id: string, at: XZ): Survey {
  const s = Object.create(h) as Session;
  Object.defineProperties(s, { here: { value: at }, activity: { value: { id } }, data: { value: {} } });
  return surveyor!(s);
}

export type Age = 'young' | 'grown';
export interface ErrandWho { gender?: Gender;   sex?: Gender; role?: Age | (string & {}); age?: Age }
export interface Host extends ErrandWho { name: string; seed: number; pose: Anim; hail: string }

export const ageOf = (w: ErrandWho): Age => w.age ?? (w.role === 'grown' ? 'grown' : 'young');
export const errandRole = (w: ErrandWho, usual: string) => (w.role && w.role !== 'young' && w.role !== 'grown' ? w.role : usual);
export const errandGender = (w: ErrandWho, name: string, seed: number) => w.gender ?? w.sex ?? knownOf(name, { seed })?.gender;

export function errandModels(ctx: Ctx, sc: Scene, age: 'young' | 'grown' = 'young'): ModelInfo[] {
  const used: Set<string> = (sc.data.worn ??= new Set()), fits = age === 'young' ? /^(student|grad_student|casual|fan)?$/ : /^(professor|researcher|clerk|receptionist|casual)$/;
  return (ctx.services.characters?.models?.() ?? []).filter((m) => !m.onCall && m.outfit !== 'player' && m.outfit !== 'police' && fits.test(m.occupation ?? '') && !/winter/i.test(m.season) && !used.has(m.id))
    .sort((a, b) => (a.id < b.id ? -1 : 1));
}

export function errandLook(ctx: Ctx, sc: Scene, who: CastWho & { seed: number; gender: Gender; role: string }, model: ModelInfo | null, age: 'young' | 'grown' = 'young'): Appearance {
  const C = ctx.services.characters, known = who.name && ERRAND_SEEDS[who.seed] === who.name ? errandRegular(C, who.seed) : undefined;
  const plain: Appearance = model ? { seed: who.seed, outfit: model.outfit, model: model.id, backpack: model.backpack } : { seed: who.seed, outfit: age === 'young' ? 'student' : 'casual', backpack: age === 'young' };
  const look = castLook(known && roleGender(who.role) ? { ...known, role: who.role } : known ?? plain, who, C);
  if (look.model) (sc.data.worn ??= new Set()).add(look.model);
  return look;
}

export interface Venue {
  id: string;
  at: XZ;
  host: Host;
  area?: Area;
  daytime?: boolean;
  post?(g: Survey, h: PackHost): { at: XZ; yaw: number };
  furnish?(sc: Scene, g: Survey, post: { at: XZ; yaw: number }): void;
}

export interface Layout {
  layout: string;
  area?: Area;
  want?: unknown;
  stage?(sc: Scene, g: Survey): void;
  bind?(b: Bound): void;
}

export const venues = new Map<string, Venue>();
let world: Ctx | undefined;
export const useWorld = (ctx: Ctx | undefined) => { world = ctx; venues.clear(); };
interface Entry { id: string; l: Layout; traffic?: number; crowd?: number; local?: boolean }
const layouts = new WeakMap<object, Entry>();
const byScript = new WeakMap<PlanScript, Entry>();

const keyOf = (v: Venue) => `errands:${v.id.replace('errands-', '')}`;
export const optsOf = (v: Venue): SetOpts => ({ key: keyOf(v), area: v.area ?? { at: v.at, r: 30 }, layout: `venue@${spotKey(v.at)}` });

export function addVenue(v: Venue) { venues.set(v.id, v); }

export function standing(ctx: Ctx | undefined, id: string): QuestSet | undefined {
  const v = venues.get(id);
  return v && layer(ctx)?.find(optsOf(v).key);
}

function postOf(v: Venue, g: Survey, h: PackHost) {
  if (v.post) return v.post(g, h);
  const at = g.beside(v.at, 6, kit.yawTo(v.at, [v.at[0] + 1, v.at[1] - 0.6]));
  return { at, yaw: kit.yawTo(at, v.at) };
}

function hostLook(sc: Scene, h: Host) {
  const role = castRole({ role: errandRole(h, 'host'), name: h.name }), gender = decideGender({ gender: namedGender(h.name) ?? errandGender(h, h.name, h.seed), role, name: h.name, seed: h.seed });
  return errandLook(sc.ctx, sc, { name: h.name, seed: h.seed, gender, role }, pickModel(errandModels(sc.ctx, sc, ageOf(h)), gender, h.seed), ageOf(h));
}

export function furnish(sc: Scene, v: Venue, g: Survey) {
  const post: { at: XZ; yaw: number } = (sc.data.post ??= postOf(v, g, sc.h));
  const look: Appearance = (sc.data.look = sc.data.look ? castLook(sc.data.look, { name: v.host.name, gender: v.host.gender ?? v.host.sex, role: errandRole(v.host, 'host') }, sc.ctx.services.characters)
    : hostLook(sc, v.host));
  sc.person({ id: 'host', name: v.host.name, at: post.at, yaw: post.yaw, look, anim: v.host.pose, pose: v.host.pose, named: true, stays: true, role: 'host', slack: 1e9 });
  v.furnish?.(sc, g, post);
  return post;
}

export function inWorld<T extends Plan | null>(plan: T, id: string, l: Layout): T {
  const sc = plan?.script;
  if (!sc) return plan;
  const e: Entry = { id, l, traffic: sc.traffic, crowd: sc.crowd };
  byScript.set(sc, e);
  if (sc.begin) layouts.set(sc.begin, e);
  const has = layer(world) && offered(world!);
  e.local = !!has && has.traffic && has.peds;
  if (e.local) { sc.traffic = 1; sc.crowd = 1; }
  sc.stage = (w, h, ahead) => {
    const v = venues.get(id);
    if (!v || !h || !surveyor) return;
    if (ahead && dist(h.here, v.at) > 200 && !w.find(optsOf(v).key)) return;
    const scene = open(w, h, v);
    scene.data.layout = l.layout; scene.data.want = l.want;
    const g = survey(h, id, v.at);
    furnish(scene, v, g);
    if (e.local) scene.calm(l.area ?? optsOf(v).area, e.traffic, e.crowd);
    l.stage?.(scene, g);
  };
  return plan;
}

const scenes = new WeakMap<QuestSet, Scene>();
function open(w: QuestWorld, h: PackHost, v: Venue) {
  const set = w.take(optsOf(v));
  (set as { fixed?: boolean }).fixed = true;
  const sc = new Scene(h, set, v.id);
  set.data.packed = false;
  scenes.set(set, sc);
  return sc;
}


interface Live { h: PackHost; w: QuestWorld; fresh: number; last?: XZ; clock: number; hailed: Set<string>; hooked: boolean }
let live: Live | undefined;

const isOpen = (v: Venue, h: PackHost) => !v.daytime || (h.hour >= 7 && h.hour < 21);

function raise(v: Venue, set: QuestSet, h: PackHost) {
  const sc = new Scene(h, set, v.id);
  scenes.set(set, sc);
  furnish(sc, v, survey(h, v.id, v.at));
}

export function installVenues(h: PackHost) {
  const w = layer(h.ctx);
  if (!w || !surveyor) return;
  const L: Live = (live = { h, w, fresh: 3, clock: 0, hailed: new Set(), hooked: false });
  for (const v of venues.values()) {
    if (!h.activities.some((a) => a.id === v.id)) continue;
    const o = optsOf(v);

    w.fixture({ ...o, activity: v.id, open: (q) => !w.find(o.key)?.held && q.active?.id !== v.id && (isOpen(v, q) || (!!w.find(o.key) && w.seen(v.at, 30))), stage: (set, q) => raise(v, set, q) });
  }
  h.ctx.events?.on('player:teleport', () => { L.fresh = 1.5; L.clock = 0; });
}

function standIn(h: PackHost, w: QuestWorld) {
  const hosts = hostsPack.hosts as unknown as { offered?(a: { id: string }): boolean } | undefined;
  if (hosts?.offered) {
    const was = hosts.offered.bind(hosts);
    hosts.offered = (a) => { const v = venues.get(a.id); return v && isOpen(v, h) ? false : was(a); };
  }
  const mark = hosted.at;
  hosted.at = (x, z) => {
    let acts: typeof h.activities | undefined;
    for (const v of venues.values()) {
      const m = w.find(keyOf(v))?.get<Member>('host');
      if (!m || Math.hypot(m.a.position.x - x, m.a.position.z - z) >= 25) continue;
      const a = (acts ??= h.activities).find((q) => q.id === v.id);
      if (a && a.at[0] === x && a.at[1] === z) return m.a.position;
    }
    return mark?.(x, z);
  };
}

function arrives(ctx: Ctx, o: SetOpts, at: XZ, me: XZ, d: number) {
  const off = (p: XZ) => edge(o.area, p), reach = setReach(ctx, 260, (p) => Math.min(off(p), dist(p, at)));
  if (!arriving(ctx)) return d < reach;
  const w = ctx.state?.waypoint;
  return off(me) < reach && admits(ctx, 'set', o.key, off(me), w && off(w) < 10 ? w : at);
}

export function tendVenues(dt: number) {
  const L = live;
  if (!L) return;
  L.fresh -= dt;
  if ((L.clock -= dt) > 0) return;
  L.clock = 0.5;
  const { h, w } = L, me = h.here;
  if (!L.hooked) { L.hooked = true; standIn(h, w); }
  if (L.last && dist(L.last, me) > 60) L.fresh = 1.5;
  L.last = me;
  if (h.active || h.indoors) return;
  const paced = arriving(h.ctx);
  for (const v of venues.values()) {
    const o = optsOf(v), d = dist(v.at, me);
    let set = w.find(o.key);
    if (!set && (L.fresh > 0 || paced) && d < 260 && isOpen(v, h) && h.activities.some((a) => a.id === v.id) && arrives(h.ctx, o, v.at, me, d)) {
      set = w.take(o); (set as { fixed?: boolean }).fixed = true;
      raise(v, set, h); set.done(false);
    } else if (set && !set.held && !isOpen(v, h) && !w.seen(v.at, 30)) {
      if (!set.data.packed) { set.data.packed = true; scenes.get(set)?.pack(); }
      continue;
    }
    const m = set?.get<Member>('host');
    if (!m || set!.held) continue;
    const gap = dist(xz(m.a.position), me);
    if (gap > 35) L.hailed.delete(v.id);
    else if (gap < 12 && !L.hailed.has(v.id) && m.a.state === 'idle' && h.ctx.services.player?.mode === 'foot') {
      L.hailed.add(v.id);
      if (m.pose !== 'kneel') { m.a.face(me); m.a.play('wave', 2); }
      m.a.say(v.host.hail);
    }
  }
}


export class Bound {
  sc: Scene;
  v: Venue;
  st: Stage;
  private n = 0;
  begun?: () => void;
  ended?: () => void;
  constructor(sc: Scene, v: Venue, st: Stage) { this.sc = sc; this.v = v; this.st = st; }

  get host(): Member | undefined { return this.sc.get<Member>('host'); }

  cast(name: string, at: XZ, yaw: number, look: Appearance, anim: Anim, named: boolean, first: boolean): { a: Actor; m: Member; walk?: XZ } | null {
    let c: Cast;
    if (first && name === this.v.host.name) {
      const had = this.host, post = this.sc.data.post as { at: XZ; yaw: number };
      c = { id: 'host', name, at: had ? xz(had.a.position) : at, yaw, look: had?.look ?? look, anim, named, stays: true, pose: this.v.host.pose, role: 'host', slack: 1e9 };
      const m = this.sc.person(c);
      if (!m) return null;
      m.home = post.at; m.yaw = post.yaw;
      return { a: m.a, m };
    }
    const custom = (this.sc.data.cast as ((i: number, c: Cast) => Cast) | undefined);
    c = { id: named ? `who:${name}` : `extra:${this.n}`, name, at, yaw, look: this.laid(name, look, named), anim, named, role: named ? 'client' : 'extra', slack: 6 };
    if (custom) c = custom(this.n, c);
    this.n++;
    const m = this.sc.person(c, !c.stays);
    if (!m) return null;
    return { a: m.a, m, walk: !c.lane && dist(xz(m.a.position), c.at) > (c.slack ?? 1.2) ? c.at : undefined };
  }

  private laid(name: string, look: Appearance, named: boolean) {
    const had = named ? this.sc.get<Member>(`who:${name}`)?.look : undefined;
    if (!had) return look;
    return roleGender(look.role) && roleAmong(had.role, look.role) !== had.role ? castLook({ ...had, role: look.role }, { name, role: look.role }, this.sc.ctx.services.characters) : had;
  }

  enrol(p: Person, f: () => void) {
    const m = memberOf(p.actor), b = p.live, was = { ...b };
    if (m && m.stays && m.id !== 'host') { b.x = m.home[0]; b.z = m.home[1]; }
    try { f(); } finally { Object.assign(b, was); }
  }

  meet(): XZ | undefined {
    const m = this.host, here = this.st.here;
    if (!m) return undefined;
    const now = xz(m.a.position);
    if (dist(now, here) < 45 || this.sc.w.seen(now, 1)) return now;
    return undefined;
  }
  fetch(to: XZ) {
    const m = this.host;
    if (m && dist(xz(m.a.position), to) > 1) m.a.teleport?.(to, kit.yawTo(to, this.st.here));
  }

  prop(o: Object3D, at: XZ, yaw: number) { return this.sc.adopt(o, at, yaw); }

  ride(kind: VehicleKind, at: XZ, yaw: number, opts: SpawnOpts) {
    const spot = (this.sc.data.ride as { at: XZ; yaw: number } | undefined);
    const here = this.st.here, fixed = spot && dist(spot.at, here) < 25;
    return this.sc.ride('ride', kind, fixed ? spot.at : at, fixed ? spot.yaw : yaw, opts, here);
  }

  lane(p: Person) { return memberOf(p.actor)?.lane; }
  home(p: Person): XZ { const m = memberOf(p.actor); return m && (p.hold === 'walk' || dist(p.at, m.home) > 6) ? m.home : p.at; }

  leave(p: Person) { const m = memberOf(p.actor); if (m) this.sc.set.release(m.id); }

  end(won: boolean) {
    if (!this.sc.set.held) return;
    this.ended?.();
    this.sc.data.cast = undefined;
    this.sc.sweep();
    this.sc.set.done(won);
  }
}

export function bind(st: Stage): Bound | undefined {
  guardErrand(st);
  const s = st.s, w = layer(s.ctx);
  if (!w || isProbe(s) || !s.plan?.script) return undefined;
  const e = byScript.get(s.plan.script) ?? (s.plan.script.begin && layouts.get(s.plan.script.begin));
  const v = e && venues.get(e.id);
  if (!e || !v) return undefined;
  let set = w.find(optsOf(v).key), sc = set && scenes.get(set);
  if (!set?.held || !sc) {
    sc = open(w, s, v); set = sc.set; sc.data.want = e.l.want; sc.data.layout = e.l.layout;
    if (e.local) sc.calm(e.l.area ?? optsOf(v).area, e.traffic, e.crowd);
    const g = survey(s, v.id, v.at);
    furnish(sc, v, g);
    e.l.stage?.(sc, g);
  }
  const b = new Bound(sc, v, st);
  e.l.bind?.(b);
  return b;
}
