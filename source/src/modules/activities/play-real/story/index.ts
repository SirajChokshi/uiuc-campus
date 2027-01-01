import { actorOpts, ahead } from '../cast/gender.ts';
import { SEEDED, stamp } from '../../play-story/people.ts';
import type { Object3D } from 'three/webgpu';
import type { XZ } from '../../../../core/data.ts';
import type { V3 } from '../../../../core/physics.ts';
import type { Ctx } from '../../../../core/types.ts';
import type { Anim, Character } from '../../../characters/api.ts';
import type { Actor } from '../../../pedestrians/api.ts';
import type { Person as Cast } from '../../packs/story/person.ts';
import type { Stage } from '../../packs/story/stage.ts';
import type { Person, RealService } from '../api.ts';
import type { Install } from '../contract.ts';
import { watchGuards } from '../hard-real-story/guards.ts';
import { watchMascot } from './mascot.ts';
import { gone, Member, SLACK, memberOf, stageOn, taken } from './member.ts';
import { Prop } from './props.ts';
import { greeterRole } from './rules.ts';

interface Post { p: Person; at: XZ; yaw: number; pose: Anim; moved: boolean; rest: number }
interface World { ctx: Ctx; real: RealService; posts: Set<Post>; props: Set<Prop>; left: { p: Person; seed?: number } | null; mascot?: (dt: number) => boolean; guards?: (dt: number) => boolean }
const worlds = new WeakMap<object, World>();
const props = new WeakMap<Object3D, Prop>();
const of = (ctx: Ctx | undefined) => (ctx?.services ? worlds.get(ctx.services) : undefined);
const safely = <T>(f: () => T, or: T): T => { try { return f(); } catch (e) { console.warn('[real] story', e); return or; } };

export const install: Install = (ctx, real) => {
  const w: World = { ctx, real, posts: new Set(), props: new Set(), left: null };
  worlds.set(ctx.services, w);
  const peds = ctx.services.pedestrians, spawn = peds?.spawnActor;
  if (spawn) peds.spawnActor = (at, yaw, o) => {
    const look = o?.appearance && o.greet ? ahead(o.appearance, o.name, o.role || 'host', ctx.services.characters, false, o.gender) : undefined;
    const who = spawn.call(peds, at, yaw, look ? actorOpts(o, look) : o);
    if (who && o?.greet && o.invulnerable && o.unseen !== undefined && !real.activity()) {
      enlistHost(ctx, who, { at: Array.isArray(at) ? [at[0], at[1]] : [at.x, at.z], yaw, role: { idle: o.anim ?? 'idle' } });
    }
    return who;
  };
  return {
    update(dt) {
      w.left = null;
      for (const k of w.posts) if (!tend(w, k, dt)) w.posts.delete(k);
      for (const p of w.props) if (!p.tick()) w.props.delete(p);
      if (w.mascot && !w.mascot(dt)) w.mascot = undefined;
      if (w.guards && !w.guards(dt)) w.guards = undefined;
    },
  };
};


export function stageCrew(st: Stage) {
  const w = of(st.ctx);
  if (!w) return;
  stageOn(st.set.crowd, st);
  w.guards = watchGuards(st);
  if (st.set.root) w.mascot = watchMascot(st.ctx, st.set.root);
}

export function enlist(crowd: { ctx: Ctx }, p: Cast, who: object) {
  const w = of(crowd.ctx);
  if (w) safely(() => { const m = memberOf(p) ?? new Member(w.ctx, w.real, crowd, p); m.rejoin(crowd); m.bind(who as Actor | Character); }, undefined);
}
export const dismissMember = (p: Cast) => memberOf(p)?.drop();
export const heldBy = (p: Cast) => memberOf(p)?.tick() ?? false;
export const reclaim = (p: Cast) => memberOf(p)?.force();

export function enlistProp(ctx: Ctx, p: { o: Object3D; spin?: boolean; grow?: number; go?: unknown; from?: unknown }, kind: string, loose = !!p.spin) {
  const w = of(ctx);
  if (!w) return;
  safely(() => { const q = new Prop(w.real, p, kind, loose); props.set(p.o, q); w.props.add(q); }, undefined);
}
export const rehome = (o: Object3D) => props.get(o)?.rehome();


export function enlistHost(ctx: Ctx, who: Actor, post: { at: XZ; yaw: number; role: { idle: Anim } }) {
  const w = of(ctx), p = w && safely(() => w.real.person(who, { role: 'host', source: 'hosts', activity: null }), null);
  if (w && p) w.posts.add({ p, at: post.at, yaw: post.yaw, pose: post.role.idle, moved: false, rest: 0 });
}

function tend(w: World, k: Post, dt: number) {
  const a = k.p.actor;
  if (!a || !k.p.alive || k.p.released || a.state === 'removed') return false;
  if (taken(w.ctx, k.p)) { k.moved = true; k.rest = 0.8; return true; }
  if (!k.moved || (k.rest -= dt) > 0 || (a.state && a.state !== 'idle')) return true;
  k.moved = false;
  const off = Math.hypot(a.position.x - k.at[0], a.position.z - k.at[1]);
  const settle = () => {
    if (!k.p.alive || taken(w.ctx, k.p)) return;
    a.face([k.at[0] - Math.sin(k.yaw) * 3, k.at[1] - Math.cos(k.yaw) * 3]); a.play(k.pose);
  };
  if (off > SLACK) void a.walkTo(k.at, { speed: off > 8 ? 3.5 : 1.6, within: 0.4 }).then(settle); else settle();
  return true;
}


export function greeter(ctx: Ctx, at: V3, off: (() => void) | undefined, seed?: number) {
  const w = of(ctx);
  if (!w || !off) return off;
  const p = w.real.near(at.x, at.z, 1).filter((q) => q.actor && !q.released).at(-1);
  if (!p) return off;
  const a = w.real.activity(), known = seed === undefined ? undefined : SEEDED[seed], name = known?.name;
  w.real.person(p.actor!, { role: greeterRole(a?.kind), ...(name ? { name } : {}), ...(known && p.look ? { look: stamp(p.look, { name, role: known.role, gender: known.gender }) } : {}), ...(a?.kind === 'intro' ? { source: 'opening' } : {}) });
  return () => { off(); gone.add(p); w.left = { p, seed }; };
}

export function reeling(ctx: Ctx, seed?: number) {
  const l = of(ctx)?.left;
  return !!l && l.seed === seed && l.p.alive && l.p.actor!.state !== 'removed';
}
