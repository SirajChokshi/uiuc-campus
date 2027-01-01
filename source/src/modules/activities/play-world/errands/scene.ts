import type { BufferGeometry, Object3D } from 'three/webgpu';
import type { XZ } from '../../../../core/data.ts';
import type { Ctx } from '../../../../core/types.ts';
import type { Anim, Appearance } from '../../../characters/api.ts';
import { keepWalking } from '../../../pedestrians/people-pop/onward.ts';
import type { Actor, ActorOptions } from '../../../pedestrians/api.ts';
import type { SpawnOpts, Vehicle, VehicleKind } from '../../../vehicles/api.ts';
import { dist } from '../../graph.ts';
import { letGo as downcast } from '../../nfollow/letgo.ts';
import { Props } from '../../packs/errands/props.ts';
import { ahead } from '../../packs/errands/places.ts';
import type { PackHost, Session } from '../../packs.ts';
import type { Person as Real, Role, Thing } from '../../play-real/api.ts';
import { forget, held, roster } from '../../play-real/jobs/enrol.ts';
import { kit, type Activity } from '../../plan.ts';
import { offered } from '../hooks.ts';
import { questWorld, type After, type Area, type Keep, type QuestSet, type QuestWorld } from '../index.ts';
import { castName, fitsRole, shownLook, stampLook } from '../persona.ts';

export const xz = (p: { x: number; z: number }): XZ => [p.x, p.z];
export const spotKey = (p: XZ) => `${Math.round(p[0])},${Math.round(p[1])}`;

export const layer = (ctx: Ctx | undefined): QuestWorld | undefined => ctx?.services?.questWorld;

const probes = new WeakSet<object>();
export const probe = <T extends object>(s: T) => { probes.add(s); return s; };
export const isProbe = (s: object) => probes.has(s);


export interface Member {
  id: string;
  a: Actor;
  look: Appearance;
  named: boolean;
  home: XZ; yaw: number; pose: Anim;
  stays: boolean;
  lane?: [XZ, XZ];
  role: Role;
  t: number; wait: number; next: number;
  leg: number; tries: number;
  going: boolean; posed: boolean;
}

const members = new WeakMap<Actor, Member>();
export const memberOf = (a: Actor | null | undefined) => (a ? members.get(a) : undefined);

export interface Cast { id: string; name: string; at: XZ; yaw: number; look: Appearance; anim: Anim; named: boolean; stays?: boolean; pose?: Anim; role?: Role; lane?: [XZ, XZ];
    slack?: number;   reach?: number }

const seated = (a: Anim) => a === 'sit_ground' || a === 'sit' || a === 'kneel';

const lookOf = (ctx: Ctx, c: Pick<Cast, 'name' | 'look' | 'named'> & { role?: Role }) =>
  stampLook(c.look, { name: c.named ? c.name : undefined, role: c.role ?? 'client' }, ctx.services.characters);

export function spawn(ctx: Ctx, c: Pick<Cast, 'name' | 'at' | 'yaw' | 'look' | 'anim' | 'named'> & { role?: Role }, unseen = false): Actor | null {
  const look = lookOf(ctx, c);
  const o: ActorOptions = { appearance: look, gender: look.gender, role: look.role, anim: c.anim, greet: false, invulnerable: true, indoor: false, ...(c.named ? { name: castName(c.name, look) } : {}), ...(unseen ? { unseen } : {}) };
  try { return ctx.services.pedestrians?.spawnActor?.(c.at, c.yaw, o) ?? null; } catch (e) { console.warn('[errands] actor', e); return null; }
}

const realOf = (ctx: Ctx, a: Actor) => ctx.services.real?.find(a) as Real | null | undefined;

function offDuty(ctx: Ctx, m: Member) {
  const p = realOf(ctx, m.a);
  if (!p || p.released) return;
  forget(m.a);
  ctx.services.real?.person(m.a, { role: m.stays ? 'host' : 'extra', activity: null, look: shownLook(m.a, m.look, { name: m.named ? p.name : undefined, role: m.role }, ctx.services.characters), ...(m.named ? { name: p.name || undefined } : {}) });
}

function settle(m: Member) {
  const a = m.a;
  if (m.lane) { m.leg = 1 - m.leg; void a.walkTo(m.lane[m.leg], { speed: 1.2, within: 0.6 }); return; }
  a.face(ahead(xz(a.position), m.yaw, 4));
  a.play(m.pose);
}


const SCENERY: Record<string, [string, string, (p: Props) => Object3D]> = {
  mailcart: ['cart', 'Mail cart', (p) => p.mailCart()],
  table: ['table', 'Party table', (p) => p.table()],
};
export const kindOf = (o: Object3D) => (o as { geometry?: BufferGeometry }).geometry?.name ?? '';

export interface Kept { o: Object3D; at: XZ; yaw: number; kind: string }

export class Scene {
  readonly w: QuestWorld;
  readonly h: PackHost;
  readonly ctx: Ctx;
  readonly set: QuestSet;
  readonly props: Props;
  readonly id: string;
  private loose: Set<string>;
  private all: Set<string>;
  private used = new Set<string>();
  private adopted = false;

  constructor(h: PackHost, set: QuestSet, id: string) {
    this.h = h; this.ctx = h.ctx; this.w = questWorld(h.ctx); this.set = set; this.id = id;
    this.props = set.data.props ??= new Props(h.ctx.config.quality);
    this.props.root.name = 'errands-kept'; this.props.root.userData.errand = true;
    if (!this.props.root.parent) set.root.add(this.props.root);
    this.loose = set.data.loose ??= new Set<string>();
    this.all = set.data.all ??= new Set<string>();
  }

  get activity(): Activity | null { return this.h.activities?.find((a) => a.id === this.id) ?? null; }
  get data() { return this.set.data; }

  keep<T>(id: string, k: Keep<T>, once = false): T {
    this.used.add(id); this.all.add(id);
    if (once) this.loose.add(id); else this.loose.delete(id);
    return this.set.keep(id, k);
  }
  get<T>(id: string) { return this.set.get<T>(id); }

  sweep() {
    for (const id of [...this.loose]) {
      if (this.used.has(id)) continue;
      this.loose.delete(id);
      const it = this.set.get<Member>(id);
      if (!it) continue;
      if (it.a && members.get(it.a) === it) { it.stays = false; it.lane = undefined; it.wait = 0; }
      this.set.release(id, 'leave');
      if (it.a && members.get(it.a) === it) it.wait = 0;
    }
  }

  pack() {
    for (const id of this.all) {
      const it = this.set.get<Member>(id);
      if (!it) continue;
      if (it.a && members.get(it.a) === it) { it.stays = false; it.lane = undefined; }
      this.set.release(id, 'leave');
    }
  }

  own<T>(make: () => T): T { this.data.owned = (this.data.owned ?? 0) + 1; if (!this.props.root.parent) this.set.root.add(this.props.root); return make(); }
  disown() { if (--this.data.owned <= 0) this.props.dispose(); }


  private personKeep(had: Member | undefined, c: Cast, after?: After): Keep<Member | null> {
    const stays = c.stays ?? had?.stays ?? false;
    return {
      size: 1, after: after ?? (stays ? 'stay' : 'leave'), blocks: false,
      at: (m) => xz(m!.a.position),
      alive: (m) => !!m && m.a.state !== 'removed',
      build: () => {
        const shy = !stays && !seated(c.anim) && this.w.seen(c.at, 1);
        const a = spawn(this.ctx, c, shy);
        if (!a) return null;
        a.play(c.anim);
        const m: Member = { id: c.id, a, look: lookOf(this.ctx, c), named: c.named, home: c.at, yaw: c.yaw, pose: c.pose ?? c.anim, stays, lane: c.lane, role: c.role ?? 'client', t: 0, wait: 0, next: 0, leg: 0, tries: 0, going: false, posed: false };
        members.set(a, m);
        return m;
      },
      reuse: (m) => this.recall(m!, c),
      rest: (m, won) => this.farewell(m!, won),
      idle: (m, dt) => this.idle(m!, dt),
      drop: (m) => { if (m && m.a.state !== 'removed') m.a.remove(); },
    };
  }

  person(c: Cast, once = !c.stays): Member | null {
    const had = this.get<Member>(c.id);
    lookOf(this.ctx, c);
    return this.keep<Member | null>(c.id, this.personKeep(had, c), once);
  }

  private recall(m: Member, c: Cast) {
    const a = m.a, now = xz(a.position), d = dist(now, c.at), p = realOf(this.ctx, a);
    if (p?.released) return false;
    if (!fitsRole({ gender: m.a.gender ?? m.look.gender, role: m.a.role ?? m.look.role }, lookOf(this.ctx, c))) { this.strand(m); return false; }
    if (held(a) || p?.hurt || p?.seized || a.state === 'down' || a.state === 'hurt') {
      if (p?.ped) this.ctx.services.player?.melee?.release?.(p.ped);
      p?.resume();
      if (a.state === 'down' || a.state === 'hurt') { this.strand(m); return false; }
    }
    forget(a);
    const hidden = !this.w.seen(now, 1) && !this.w.seen(c.at, 1);
    if (d > (c.slack ?? 1.2)) {
      if (hidden && a.teleport) a.teleport(c.at, c.yaw);
      else if (d > (c.reach ?? 70)) { this.strand(m); return false; }
    }
    a.stop();
    if (!c.stays || !m.stays) { m.home = c.at; m.yaw = c.yaw; }
    m.stays = c.stays ?? m.stays; m.lane = c.lane ?? (m.stays ? m.lane : undefined);
    if (c.pose) m.pose = c.pose;
    m.going = false; m.t = 0; m.tries = 0;
    return true;
  }

  private strand(m: Member) {
    const a = m.a;
    members.delete(a);
    m.a = { state: 'removed', position: a.position, remove() {} } as unknown as Actor;
    offDuty(this.ctx, { ...m, a, stays: false });
    this.w.letGo(a);
  }

  private farewell(m: Member, won: boolean) {
    const a = m.a, me = this.h.here, near = dist(xz(a.position), me) < 60;
    offDuty(this.ctx, m);
    m.t = 0; m.next = 0; m.tries = 0; m.going = false; m.wait = 0;
    if (held(a) || realOf(this.ctx, a)?.hurt) return;
    const k = Math.random();
    m.posed = false;
    if (m.stays) {
      if (a.state === 'walk' && m.lane) return;
      if (a.state === 'follow' || a.state === 'walk') a.stop();
      if (m.role !== 'host') { m.wait = near ? 2 + k : 0; return; }
      if (won && near && !seated(m.pose)) { a.face(me); a.play('wave'); m.wait = 3 + k * 2; }
      else if (!won && near) m.wait = downcast(this.ctx, a, me, m.pose, true, k);
      return;
    }
    if (won && near) { a.stop(); a.face(me); a.play('wave'); m.wait = 3 + k * 2; }
    else if (!won) m.wait = downcast(this.ctx, a, me, a.state === 'idle' ? m.pose : 'idle', this.w.seen(xz(a.position), 1), k);
    if (!m.wait) a.stop();
  }

  private idle(m: Member, dt: number) {
    m.t += dt;
    if (m.t < m.wait) return;
    const a = m.a;
    if (!m.stays) {
      if (realOf(this.ctx, a)?.hurt) return;
      if (!m.going) {
        m.going = true;
        if ((this.ctx.services.pedestrians as { adopt?: unknown })?.adopt) {
          members.delete(a);
          m.a = { state: 'removed', position: a.position, remove() {} } as unknown as Actor;
          this.w.letGo(a);
          return;
        }
        a.play('idle');
        const at = xz(a.position);
        void a.walkTo(this.h.sites.nearby(at, 25, 45, kit.yawTo(this.h.here, at) + (Math.random() - 0.5) * 2), { speed: 1.5 });
        return;
      }
      keepWalking(a, dt, this.h.here, 1.5, this.h.sites);
      return;
    }
    if ((m.next -= dt) > 0) return;
    m.next = 0.7;
    if (a.state !== 'idle' && a.state !== undefined) return;
    const p = realOf(this.ctx, a);
    if (p?.hurt || p?.seized) { m.posed = false; return; }
    const at = xz(a.position);
    if (m.lane) { settle(m); return; }
    const d = dist(at, m.home);
    if (d > 25 && a.teleport && !this.w.seen(at, 1) && !this.w.seen(m.home, 1)) { a.teleport(m.home, m.yaw); m.posed = false; m.tries = 0; }
    else if (d > (m.posed ? 3 : 1.5) && m.tries < 4) {
      m.tries++; m.posed = false;
      void a.walkTo(m.home, { speed: d > 30 ? 2.6 : 1.5, within: 0.5 });
      return;
    }
    if (d <= 1.5) m.tries = 0;
    if (!m.posed) { m.posed = true; settle(m); }
  }


  prop(id: string, kind: string, at: XZ, yaw: number, make: (p: Props) => Object3D, o: { once?: boolean; size?: number; after?: After } = {}): Kept {
    return this.keep<Kept>(id, this.propKeep(kind, at, yaw, make, o), !!o.once);
  }
  private propKeep(kind: string, at: XZ, yaw: number, make: (p: Props) => Object3D, o: { once?: boolean; size?: number; after?: After }): Keep<Kept> {
    const put = (k: Kept) => { const g = this.h.ground(k.at); k.o.position.set(g.x, g.y, g.z); k.o.rotation.set(0, k.yaw, 0); };
    const enrol = (k: Kept) => {
      const s = SCENERY[kind], r = roster(this.ctx);
      if (s && r) r.prop(k.o, { kind: 'scenery', what: s[0], name: s[1], activity: this.set.held && this.h.active?.id === this.id ? this.activity : null, restore: 20 }, 0.3);
    };
    return {
      at, size: o.size ?? 1.5, after: o.after ?? (o.once && this.h.sites.onRoadway?.(at) ? 'leave' : 'stay'), blocks: false,
      build: () => { const k = { o: this.own(() => make(this.props)), at, yaw, kind }; put(k); enrol(k); return k; },
      reuse: (k) => {
        const t = this.ctx.services.real?.find(k.o) as Thing | null | undefined;
        if (t?.down) { t.remove(); put(k); }
        if (!k.o.parent) this.props.root.add(k.o);
        enrol(k);
      },
      drop: (k) => { this.ctx.services.real?.find(k.o)?.remove(); k.o.removeFromParent(); this.disown(); },
    };
  }

  later(id: string, kind: string, at: XZ, yaw: number, make: (p: Props) => Object3D, once = true): Object3D | undefined {
    if (!once || this.get(id) || !this.w.seen(at, 1.5) || dist(at, this.h.here) < 30) return this.prop(id, kind, at, yaw, make, { once }).o;
    this.used.add(id); this.loose.add(id);
    const k = this.propKeep(kind, at, yaw, make, { once });
    return this.set.soon(id, { ...k, at, due: () => dist(at, this.h.here) < 30 }).it?.o;
  }

  adopt(o: Object3D, at: XZ, yaw: number): Object3D | null {
    const kind = kindOf(o), s = SCENERY[kind];
    if (!s) return null;
    const fixed = this.data.fixed as string | undefined;
    const had = fixed ? this.get<Kept>(fixed) : undefined;
    const id = fixed && (!had || had.kind === kind) && !this.adopted ? fixed : `${kind}@${spotKey(at)}`;
    if (id === fixed) this.adopted = true;
    o.removeFromParent();
    return this.later(id, kind, at, yaw, s[2], id !== fixed) ?? o;
  }


  ride(id: string, kind: VehicleKind, at: XZ, yaw: number, opts: SpawnOpts, near?: XZ): Vehicle | null {
    const vs = this.ctx.services.vehicles;
    if (!vs) return null;
    const alive = (v: Vehicle | null) => !!v && vs.all.includes(v) && v.owner === 'activities';
    const had = this.get<Vehicle>(id);
    if (had && alive(had)) {
      const now = xz(had.position), goal = near ?? at;
      const close = dist(now, goal) < 30 && had.health > 40 && had.driver === 'none';
      if (!close) {
        if (!this.w.seen(now, 2) && !this.w.seen(at, 2) && had.driver === 'none') { vs.repair?.(had); had.place(at[0], this.h.ground(at).y, at[1], yaw, 0); }
        else this.orphan(id, had);
      }
    }
    return this.keep<Vehicle | null>(id, {
      size: 1.5, blocks: false, at: (v) => xz(v!.position), alive,
      build: () => { try { return vs.spawn(kind, at[0], at[1], yaw, { owner: 'activities', ...opts }) ?? null; } catch (e) { console.warn('[errands] ride', e); return null; } },
      drop: (v) => { if (alive(v)) { if (v!.driver === 'player') (this.h as { d?: { keep?(v: Vehicle): void } }).d?.keep?.(v!); else vs.remove(v!); } },
    });
  }
  private orphan(id: string, v: Vehicle) {
    this.set.keep<Vehicle>(id, { build: () => v, drop: () => {} });
    this.set.release(id, 'now');
    this.w.letGo(v);
  }

  calm(area: Area, traffic?: number, crowd?: number) {
    const has = offered(this.ctx);
    if (!has.traffic || !has.peds) return false;
    this.set.clear({ ...(traffic !== undefined ? { traffic } : {}), ...(crowd !== undefined ? { people: crowd } : {}) }, area);
    return true;
  }
}
