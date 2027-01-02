import type { XZ } from '../../../../core/data.ts';
import type { Ctx } from '../../../../core/types.ts';
import type { Appearance } from '../../../characters/api.ts';
import type { Actor } from '../../../pedestrians/api.ts';
import { arriving } from '../../free-roam/arrival.ts';
import { hostArrives, hostStays } from '../../free-roam/arrival-hosts.ts';
import { hostsPack } from '../../nmission/hosts.ts';
import { Person, type Outing } from '../../packs/explore/outing.ts';
import { PIP } from '../../play-remix/orient/lines.ts';
import { pipWaits } from '../../play-remix/orient/pip.ts';
import type { PackHost } from '../../packs.ts';
import { kit, type Activity } from '../../plan.ts';
import type { Person as Enrolled } from '../../play-real/api.ts';
import { away } from '../../play-real/justice/absence.ts';
import { lookFor, runnerNamed } from '../../play-remix/orient/roster.ts';
import { walkerGender, type Casters } from '../../play-uniforms/gender.ts';
import type { Stamped } from '../../persona.ts';
import { roster } from '../../play-real/sweep/enrol.ts';
import type { Sites } from '../../sites.ts';
import { questWorld, type Keep, type QuestSet, type QuestWorld } from '../index.ts';
import { SCATTERED } from './grounds.ts';

export interface Part { name: string; look: Appearance }
type Cast = Part & { look: Stamped };
export const partOf = (p: Part, C?: Casters, role?: string): Cast => ({ name: runnerNamed(p.name, p.look.role ?? role).name, look: lookFor(p.name, p.look, C, role) });
const gap = (a: XZ, b: XZ) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const xz = (a: Actor): XZ => [a.position.x, a.position.z];
const tryIt = <T>(f: () => T): T | undefined => { try { return f(); } catch (e) { console.warn('[world] cast', e); return undefined; } };

interface Post { at: XZ; yaw: number; look: Appearance }
interface Greeter { a: Activity; post: Post; who: Actor; hailed: boolean; fidget: number; again?: number }
interface Greeters { live: Map<string, Greeter>; post(a: Activity): Post | null; started(id: string): void; offered(a: Activity): boolean }

const WALK = 90;
const LINGER = 2.5;
const COME = 150, GO = 200;

interface One { a: Actor; part: Cast; post: XZ | null; t: number; gone: boolean; out?: boolean }

function embody(ctx: Ctx, sites: Sites, name: string, a: Actor, look: Appearance): Person {
  const peds = Object.create(ctx.services.pedestrians, { spawnActor: { value: () => a } });
  const services = Object.create(ctx.services, { pedestrians: { value: peds } });
  const p = new Person(Object.create(ctx, { services: { value: services } }) as Ctx, sites, name, xz(a), a.yaw, look);
  (p as unknown as { ctx: Ctx }).ctx = ctx;
  p.update(0);
  return p;
}

export class Troupe {
  private h: PackHost; readonly a: Activity; readonly key: string;
  private host: () => Cast; private mate: () => Cast | null;
  private greeters: Greeters | null = null;
  private lent: Greeter | null = null;
  private stale: Actor | null = null;
  private waited = -1;
  private set: QuestSet | null = null;
  private ready = false;
  private clock = 0;
  private asks = 0; private queued = false;
  private held = new Set<Person>();

  constructor(h: PackHost, a: Activity, key: string, host: () => Part, mate: () => Part | null) {
    this.h = h; this.a = a; this.key = key; this.host = () => partOf(host(), h.ctx.services?.characters, 'host');
    this.mate = () => { const m = mate(); return m && partOf(m, h.ctx.services?.characters, 'orienteer'); };
    h.ctx.events.on('activity:end', (e) => { if (e.activity.id === a.id) { if (e.success || !this.holdBack()) this.giveBack(); this.clock = 0; } });
  }
  private get ctx() { return this.h.ctx; }
  private get w(): QuestWorld { return questWorld(this.ctx); }
  private get opts() { return { key: this.key, area: SCATTERED }; }
  private enrolled(a: Actor) { return (this.ctx.services.real?.find(a) as Enrolled | null | undefined) ?? null; }

  private setup() {
    if (this.ready) return;
    this.ready = true;
    const G = hostsPack.hosts as unknown as Greeters | undefined, post = G?.post(this.a);
    if (G && post) {
      this.greeters = G;
      post.look = this.host().look;
      this.stale = G.live.get(this.a.id)?.who ?? null;
      const started = G.started.bind(G), offered = G.offered.bind(G);
      G.started = (id) => {
        const l = id === this.a.id ? G.live.get(id) : undefined;
        this.waited = -1;
        if (l && l.who !== this.stale && this.fits(l.who) && l.who.state !== 'removed' && !this.enrolled(l.who)?.hurt) { G.live.delete(id); this.lent = l; l.who.stop(); l.who.play('idle'); }
        started(id);
      };
      G.offered = (a) => offered(a) && !(a.id === this.a.id && this.lent);
    }
  }

  private fits(a: Actor) {
    const g = walkerGender(a, this.ctx.services?.characters);
    return !g || g === (this.lead ??= this.host()).look.gender;
  }

  private open() { return gap(this.h.here, this.a.at) < COME && !this.h.indoors && (!this.greeters || !!this.mate()); }

  private posts: XZ[] = []; private lead?: Cast;
  private post(i: number): XZ { return (this.posts[i] ??= this.find(i)); }
  private find(i: number): XZ {
    const at = this.a.at, g = this.greeters?.post(this.a)?.at;
    const yaw = g && gap(g, at) > 0.5 ? kit.yawTo(g, at) : 0.8;
    return i ? this.h.sites.nearby(at, 4, 6, yaw + 0.6) : this.h.sites.nearby(at, 2.5, 4, yaw);
  }

  private spawn(p: Cast, at: XZ, face: XZ, shy: boolean): Actor | null {
    const y = this.h.ground(at).y;
    return tryIt(() => this.ctx.services.pedestrians?.spawnActor?.({ x: at[0], y, z: at[1] }, kit.yawTo(at, face), { name: p.name, appearance: p.look, gender: p.look.gender, role: p.look.role, indoor: false, greet: false, invulnerable: true, crime: false, unseen: shy })) ?? null;
  }

  private entry(p: Cast, at: XZ, face: XZ, post: XZ | null, shy: boolean): Keep<One | null> {
    return {
      at: (o) => xz(o!.a), size: 1, blocks: false,
      build: () => { const a = this.spawn(p, at, face, shy); if (a && p.name === PIP.name) pipWaits(a); return a ? { a, part: p, post, t: 0, gone: false } : null; },
      alive: (o) => !!o && o.a.state !== 'removed' && !o.out,
      reuse: (o) => { if (o!.part.look.gender !== p.look.gender) return false; o!.a.stop(); o!.a.play('idle'); o!.t = 0; o!.gone = false; },
      rest: (o) => this.rest(o!),
      idle: (o, dt) => this.idle(o!, dt),
      drop: (o) => { if (o && !o.out && o.a.state !== 'removed') { if (this.w.seen(xz(o.a), 1)) this.w.letGo(o.a); else o.a.remove(); } },
    };
  }

  private muster(set: QuestSet) {
    const want: [Cast, number][] = [];
    if (!this.greeters) want.push([(this.lead ??= this.host()), 0]);
    const m = this.mate();
    if (m) want.push([m, 1]);
    const names = new Set(want.map(([p]) => p.name));
    const all: Map<string, One> = (set.data.all ??= new Map());
    const again = this.ctx.services.activities?.retryable?.id === this.a.id;
    for (const [n, o] of all) {
      if (o.a.state === 'removed' || o.out) { all.delete(n); continue; }
      if (!names.has(n) && o.post) { o.post = null; o.gone = false; }
    }
    if (again || away(this.ctx, this.a.id) || this.h.indoors) return;
    let comes = true;
    if (arriving(this.ctx)) {
      const there = want.some(([p]) => set.get<One>(p.name)) || !!this.greeters?.live.has(this.a.id);
      if (there) hostStays(this.ctx, this.a.id);
      else if (want.length) comes = this.arrives();
    }
    for (const [p, i] of want) {
      const had = set.get<One>(p.name), at = this.post(i);
      if (had) { if (!had.post && !had.gone && gap(xz(had.a), at) < 70) had.post = at; continue; }
      if (!comes) continue;
      const o = set.keep(p.name, this.entry(p, at, this.a.at, at, true));
      if (!o) continue;
      all.set(p.name, o); this.free(o);
      if (!set.held) { set.release(p.name); o.t = LINGER; }
    }
  }

  private arrives() {
    const lead = (this.lead ??= this.host()), comes = hostArrives(this.ctx, this.a.id, this.a.at, this.post(this.greeters ? 1 : 0), lead.name);
    this.queued = !comes; this.asks = 0.4;
    return comes;
  }

  private free(o: One) {
    const e = this.ctx.services.real?.person(o.a, { role: 'host', source: 'explore', name: o.part.name, look: o.part.look, activity: null });
    if (e) e.opts.judge = undefined;
  }

  private rest(o: One) {
    this.free(o);
    if (o.part.name === PIP.name) pipWaits(o.a);
    o.t = 0; o.gone = false;
    if (o.a.state !== 'idle' && o.a.state !== undefined) o.a.stop();
    if (o.post && gap(xz(o.a), o.post) > 70) o.post = null;
  }

  private idle(o: One, dt: number) {
    if (o.gone || (o.t += dt) < LINGER) return;
    if (!o.post && o.t < 20 && this.ctx.services.activities?.retryable?.id === this.a.id) return;
    if (this.enrolled(o.a)?.hurt) return;
    o.gone = true;
    if (o.post) {
      const to = o.post;
      if (gap(xz(o.a), to) > 2) void o.a.walkTo(to, { speed: gap(xz(o.a), to) > 12 ? 3.2 : 1.5, within: 0.8 }).then((ok) => { if (ok && o.gone) o.a.face(this.a.at); });
      else o.a.face(this.a.at);
      return;
    }
    o.out = true;
    this.w.letGo(o.a);
  }

  tick(dt: number) {
    const due = (this.clock -= dt) <= 0;
    if (!due && (!this.queued || (this.asks -= dt) > 0)) return;
    this.queued = false;
    if (due) this.clock = 1;
    this.setup();
    if (due && this.waited >= 0) this.linger();
    if (this.h.active) return;
    let set = this.w.find(this.key);
    const d = gap(this.h.here, this.a.at);
    if (!set && this.open()) {
      if (arriving(this.ctx) && !this.retrying && !away(this.ctx, this.a.id) && !this.greeters?.live.has(this.a.id) && !this.arrives()) return;
      set = this.w.take(this.opts); this.muster(set); set.done();
    }
    else if (set && !set.held) {
      if (d < GO) this.muster(set);
      else for (const [n, o] of (set.data.all ?? []) as Map<string, One>) if (!o.out && o.post) { o.post = null; set.release(n, 'leave'); }
    }
    if (set) this.set = set;
  }

  private get retrying() { return this.ctx.services.activities?.retryable?.id === this.a.id; }

  private holdBack() {
    const l = this.lent;
    if (!l || l.who.state === 'removed' || !l.who.teleport || !this.retrying || this.enrolled(l.who)?.hurt) return false;
    if (gap(xz(l.who), l.post.at) <= 70 && gap(this.h.here, this.a.at) <= 95) return false;
    if (this.w.seen(xz(l.who), 1) || this.w.seen(l.post.at, 1)) return false;
    l.who.stop(); l.who.teleport(l.post.at, l.post.yaw); l.who.play('idle');
    this.waited = 0;
    return true;
  }
  private linger() {
    this.waited++;
    const going = (this.ctx.services.activities as { flow?: { going?: boolean } } | undefined)?.flow?.going;
    if ((this.retrying || going) && this.waited < 60) return;
    this.giveBack();
  }

  private giveBack() {
    const l = this.lent, G = this.greeters;
    this.lent = null; this.waited = -1;
    if (!l || !G || l.who.state === 'removed') return;
    const e = this.enrolled(l.who), d = gap(xz(l.who), l.post.at);
    if (e) e.opts.judge = undefined;
    if (d > 70 || gap(this.h.here, this.a.at) > 95 || e?.hurt || G.live.has(this.a.id)) { this.w.letGo(l.who); return; }
    const lead = (this.lead ??= this.host());
    this.ctx.services.real?.person(l.who, { role: 'host', source: 'hosts', name: lead.name, look: lead.look, activity: null });
    l.hailed = true; l.fidget = 8; if (l.again !== undefined) l.again = 0;
    G.live.set(this.a.id, l);
    l.who.stop(); l.who.play('idle');
    if (d > 1.5) void l.who.walkTo(l.post.at, { speed: d > 12 ? 3.2 : 1.5, within: 0.6 }).then((ok) => { if (ok && G.live.get(this.a.id) === l) l.who.face(this.a.at); });
    else l.who.face(this.h.here);
  }

  take() {
    this.setup();
    this.held.clear();
    const set = (this.set = this.w.take(this.opts));
    for (const [n, o] of (set.data.all ?? []) as Map<string, One>) if (set.get(n) === o) { set.keep(n, this.entry(o.part, xz(o.a), this.a.at, o.post, true)); set.release(n); }
  }

  person(o: Outing, name: string, at: XZ, look: Appearance, face: XZ): Person | null {
    this.setup();
    const set = this.set?.held ? this.set : (this.set = this.w.take(this.opts));
    const part = partOf({ name, look }, this.ctx.services?.characters), host = part.name === (this.lead ??= this.host()).name, w = this.w;
    let a: Actor | null = null, kept = part.look;
    if (host && this.lent && this.lent.who.state !== 'removed') { a = this.lent.who; kept = this.lead!.look; }
    else {
      const had = set.get<One>(part.name);
      if (had && gap(xz(had.a), at) > WALK && (w.seen(xz(had.a), 1) || w.seen(at, 1))) {
        had.out = true; w.letGo(had.a);
      }
      const post = host && !this.greeters ? this.post(0) : null;
      const one = set.keep(part.name, this.entry(part, at, face, post, w.seen(at, 1)));
      if (!one) return null;
      one.post = post;
      (set.data.all ??= new Map()).set(part.name, one);
      a = one.a; kept = one.part.look;
    }
    const d = gap(xz(a), at);
    if (d > 12 && !w.seen(xz(a), 1) && !w.seen(at, 1)) a.teleport?.(at, kit.yawTo(at, face));
    const p = embody(this.ctx, o.s.sites, part.name, a, kept);
    o.people.push(p);
    this.held.add(p);
    roster(this.ctx)?.enrol(a, { source: 'explore', role: host ? 'host' : 'client', name: part.name, look: kept, activity: o.s.activity });
    const e = this.enrolled(a);
    if (e) e.opts.judge = undefined;
    if (gap(p.at, at) > (host ? 14 : 7)) p.stand = (to, pose) => {
      delete (p as Partial<Person>).stand;
      if (o.t < 0.5) p.walk(at, host ? 2.5 : 5, () => p.stand(to, pose)); else p.stand(to, pose);
    };
    return p;
  }

  release(o: Outing) {
    for (const p of this.held) { p.gone = true; p.actor = null; }
    o.people = o.people.filter((p) => !this.held.has(p));
    this.held.clear();
  }
}

const troupes = new WeakMap<object, Map<string, Troupe>>();

export function troupe(h: PackHost, id: string, key: string, host: () => Part, mate: () => Part | null = () => null) {
  const a = h.activities?.find((q) => q.id === id);
  if (!a || !h.ctx.services?.pedestrians?.spawnActor || !h.ctx.services.questWorld) return;
  const m = troupes.get(h.ctx) ?? new Map<string, Troupe>();
  m.set(id, new Troupe(h, a, key, host, mate)); troupes.set(h.ctx, m);
}
export const troupeOf = (ctx: Ctx, id: string) => troupes.get(ctx)?.get(id);
export function tendTroupes(ctx: Ctx, dt: number) { const m = troupes.get(ctx); if (m) for (const t of m.values()) tryIt(() => t.tick(dt)); }

export function castFor(o: Outing, own: Outing['person'] = o.person.bind(o)) {
  const t = troupeOf(o.ctx, o.s.activity?.id);
  const C = o.ctx.services?.characters;
  if (!t) { o.person = (name, at, look, face = o.here) => { const p = partOf({ name, look }, C); return own(p.name, at, p.look, face); }; return; }
  const close = o.close.bind(o);
  o.person = (name, at, look, face = o.here) => {
    const p = partOf({ name, look }, C);
    return t.person(o, p.name, o.s.sites.blocked(at, 0.5) ? o.s.sites.open(at, 12, 0.6) : at, p.look, face) ?? own(p.name, at, p.look, face);
  };
  o.close = () => { t.release(o); close(); };
}
