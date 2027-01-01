import { guardErrand } from '../../peaceful-missions/entries.ts';
import type { Object3D } from 'three/webgpu';
import type { XZ } from '../../../../core/data.ts';
import type { Ctx } from '../../../../core/types.ts';
import type { Anim, Appearance } from '../../../characters/api.ts';
import type { Actor } from '../../../pedestrians/api.ts';
import type { SpawnOpts, Vehicle, VehicleKind } from '../../../vehicles/api.ts';
import { dist } from '../../graph.ts';
import { hostsPack } from '../../nmission/hosts.ts';
import { hosted } from '../../nmission/quietmark.ts';
import type { Person, Stage } from '../../packs/errands/stage.ts';
import type { PackHost, PlanScript, Session } from '../../packs.ts';
import { kit, type Plan } from '../../plan.ts';
import { offered } from '../hooks.ts';
import type { Area, QuestSet, QuestWorld, SetOpts } from '../index.ts';
import { isProbe, layer, memberOf, Scene, spotKey, xz, type Cast, type Member } from './scene.ts';

export type Survey = Pick<Stage, 'beside' | 'standable' | 'clear' | 'onWay' | 'cast' | 'route' | 'sites'>;
let surveyor: ((s: Session) => Survey) | undefined;
export const useSurveyor = (f: (s: Session) => Survey) => { surveyor = f; };

export function survey(h: PackHost, id: string, at: XZ): Survey {
  const s = Object.create(h) as Session;
  Object.defineProperties(s, { here: { value: at }, activity: { value: { id } }, data: { value: {} } });
  return surveyor!(s);
}

export interface Host { name: string; seed: number; sex: 'male' | 'female'; role?: 'young' | 'grown'; pose: Anim; hail: string }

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

const venues = new Map<string, Venue>();
let world: Ctx | undefined;
export const useWorld = (ctx: Ctx | undefined) => { world = ctx; venues.clear(); };
interface Entry { id: string; l: Layout; traffic?: number; crowd?: number; local?: boolean }
const layouts = new WeakMap<object, Entry>();
const byScript = new WeakMap<PlanScript, Entry>();

export const optsOf = (v: Venue): SetOpts => ({ key: `errands:${v.id.replace('errands-', '')}`, area: v.area ?? { at: v.at, r: 30 }, layout: `venue@${spotKey(v.at)}` });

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

function furnish(sc: Scene, v: Venue, g: Survey) {
  const post: { at: XZ; yaw: number } = (sc.data.post ??= postOf(v, g, sc.h));
  const look: Appearance = (sc.data.look ??= g.cast(v.host.seed, v.host.sex, v.host.role));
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
    for (const v of venues.values()) {
      const a = h.activities.find((q) => q.id === v.id);
      if (!a || a.at[0] !== x || a.at[1] !== z) continue;
      const m = w.find(optsOf(v).key)?.get<Member>('host');
      if (m && dist(xz(m.a.position), a.at) < 25) return m.a.position;
    }
    return mark?.(x, z);
  };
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
  for (const v of venues.values()) {
    const o = optsOf(v), d = dist(v.at, me);
    let set = w.find(o.key);
    if (!set && L.fresh > 0 && d < 260 && isOpen(v, h) && h.activities.some((a) => a.id === v.id)) {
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
      c = { id: 'host', name, at: had ? xz(had.a.position) : at, yaw, look, anim, named, stays: true, pose: this.v.host.pose, role: 'host', slack: 1e9 };
      const m = this.sc.person(c);
      if (!m) return null;
      m.home = post.at; m.yaw = post.yaw;
      return { a: m.a, m };
    }
    const custom = (this.sc.data.cast as ((i: number, c: Cast) => Cast) | undefined);
    c = { id: named ? `who:${name}` : `extra:${this.n}`, name, at, yaw, look, anim, named, role: named ? 'client' : 'extra', slack: 6 };
    if (custom) c = custom(this.n, c);
    this.n++;
    const m = this.sc.person(c, !c.stays);
    if (!m) return null;
    return { a: m.a, m, walk: !c.lane && dist(xz(m.a.position), c.at) > (c.slack ?? 1.2) ? c.at : undefined };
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
