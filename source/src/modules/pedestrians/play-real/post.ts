import type { V3 } from '../../../core/physics.ts';
import { isSeated } from '../../characters/climb/indoor/names.ts';
import type { Anim } from '../../characters/api.ts';
import { ActorBody, type Cast } from '../actors/cast.ts';
import type { Agent } from '../agent.ts';

interface Inner { cast: Cast; inside: string | null; idleAnim: Anim; order: { kind: string }; loan: unknown; hurtKind: string | null; going: unknown; faceAt: unknown }

export const seated = (a: string) => isSeated(a) || a === 'sit_ground' || a === 'down';
const far = (p: { x: number; z: number }, q: { x: number; z: number }) => Math.hypot(p.x - q.x, p.z - q.z);

export function rise(a: ActorBody) {
  const i = a as unknown as Inner, b = a.body, p = b.position, { env, sim, world } = i.cast;
  const chair = isSeated(b.anim) || isSeated(i.idleAnim);
  i.idleAnim = 'idle';
  if (!chair) return;
  const fx = -Math.sin(b.yaw), fz = -Math.cos(b.yaw);
  if (i.inside) {
    for (const [f, s] of [[0.55, 0], [0.3, 0.55], [0.3, -0.55], [0, 0.7], [0, -0.7]]) {
      const q = env.freeInside?.(p.x + fx * f - fz * s, p.z + fz * f + fx * s);
      if (q && Math.abs(q.y - p.y) < 1.2 && far(q, p) < 1.6) { p.x = q.x; p.y = q.y; p.z = q.z; return; }
    }
    return;
  }
  const x = p.x + fx * 0.6, z = p.z + fz * 0.6;
  if (sim.obs.free(x, z, 0.25)) { p.x = x; p.z = z; }
  const g = sim.obs.lift(p.x, p.z, world.groundY(p.x, p.z, p.y));
  if (Math.abs(g - p.y) < 1.2) p.y = g;
}

export class Homeward {
  private a: ActorBody; private i: Inner;
  private wait = 0.8; private walking = false; private tried = false; private t = 0;
  readonly at: V3;
  gliding = false;
  constructor(a: ActorBody, at: V3) { this.a = a; this.i = a as unknown as Inner; this.at = { x: at.x, y: at.y, z: at.z }; }
  again() { this.gliding = false; this.wait = 0.8; this.walking = this.tried = false; this.t = 0; }
  step(dt: number, walk: ActorBody['walkTo'], stop: () => void): boolean {
    const b = this.a.body, p = b.position, d = far(p, this.at);
    this.gliding = false;
    if (this.i.loan || this.i.hurtKind) { if (this.walking) { this.walking = false; stop(); } this.again(); return false; }
    if ((this.wait -= dt) > 0) return false;
    this.t += dt;
    if (d > 1.2 && !this.tried) {
      if (!this.walking) { this.walking = true; void walk(this.at, { speed: 1.4, within: 0.5 }).then(() => { if (this.walking) { this.walking = false; this.tried = true; this.t = 0; } }); }
      if (this.t > 20) { this.walking = false; this.tried = true; this.t = 0; stop(); }
      return false;
    }
    if (d > 0.03 || Math.abs(p.y - this.at.y) > 0.05) {
      const k = Math.min(1, (1.3 * dt) / Math.max(d, 1e-3));
      if (d > 0.25) { b.face = Math.atan2(-(this.at.x - p.x), -(this.at.z - p.z)); b.yaw = b.face; b.anim = 'walk'; b.speed = 1.3; this.gliding = true; }
      p.x += (this.at.x - p.x) * k; p.z += (this.at.z - p.z) * k; p.y += (this.at.y - p.y) * k;
      if (k < 1) return false;
    }
    p.x = this.at.x; p.y = this.at.y; p.z = this.at.z;
    b.velocity.x = b.velocity.z = b.speed = 0;
    return true;
  }
}

export const leading = new WeakSet<object>();
export const leads = new WeakMap<object, () => boolean>();
export const led = (a: object) => leading.has(a);
export const unlead = (a: object) => leads.get(a)?.() ?? false;

const posts = new WeakMap<object, Post>();
export const posted = (a: object) => posts.get(a);

export class Post {
  awake = false;
  private a: ActorBody; private i: Inner; private home: Homeward;
  private tick: (dt: number) => void;
  private greet: boolean | undefined;
  private building: string | undefined;

  constructor(a: ActorBody, o: { walk: ActorBody['walkTo']; stop: () => void; sense: (dt: number) => void; kept: () => boolean }) {
    posts.set(a, this);
    this.a = a; this.i = a as unknown as Inner; this.home = new Homeward(a, a.position);
    this.tick = a.tick.bind(a);
    const b = a.body, n = b.npc!, sim = this.i.cast.sim as unknown as { tickNpc(a: Agent, dt: number): void };
    this.greet = n.opts.greet; this.building = n.building;
    a.tick = (dt) => {
      if (!this.awake) {
        sim.tickNpc(b, dt);
        if (!n.indoor && b.dist < 60) o.sense(dt);
        return;
      }
      if (this.i.inside && this.i.cast.env.inside?.()?.key !== this.i.inside) {
        if (o.kept()) { a.remove(); return; }
        this.settle(); return;
      }
      if (n.opts.reserved) n.react = 0.6;
      if (!o.kept() && !this.i.going && this.home.step(dt, o.walk, o.stop)) { this.settle(); return; }
      const x = b.position.x, z = b.position.z, y = b.position.y, gliding = this.home.gliding;
      this.tick(dt);
      if (gliding && this.i.order.kind === 'idle' && !this.i.loan && !this.i.hurtKind) { b.position.x = x; b.position.y = y; b.position.z = z; b.anim = 'walk'; b.speed = 1.3; }
    };
  }

  can() {
    const b = this.a.body, n = b.npc!, f = this.i.cast.sim.focus;
    if (this.awake) return true;
    if (!n.indoor) return true;
    return !!this.i.cast.room(b.position.x, b.position.z) && Math.abs(b.position.y - f.y) < 2.5;
  }
  wake() {
    if (this.awake) return;
    const b = this.a.body, n = b.npc!, i = this.i;
    this.awake = true; this.home.again();
    this.greet = n.opts.greet;
    i.inside = n.indoor ? i.cast.room(b.position.x, b.position.z) : null;
    n.react = n.opts.reserved ? 0.6 : 0; n.reactAnim = 'hit';
    if (seated(n.anim) || seated(b.anim)) { i.idleAnim = n.anim; rise(this.a); }
    i.idleAnim = 'idle'; b.anim = 'idle';
  }
  private settle() {
    const a = this.a, b = a.body, n = b.npc!, h = this.home.at;
    a.stop(); this.i.faceAt = null; this.i.hurtKind = null; this.i.inside = null;
    b.position.x = h.x; b.position.y = h.y; b.position.z = h.z;
    b.velocity.x = b.velocity.y = b.velocity.z = b.speed = 0;
    a.hidden = false; a.gaze = null;
    n.react = 0; n.opts.greet = this.greet; n.building = this.building;
    b.state = 'npc'; b.anim = n.anim; b.face = n.yaw;
    if (seated(n.anim)) b.yaw = n.yaw;
    this.awake = false;
  }
}

export function attach(cast: Cast, b: Agent): ActorBody {
  const n = b.npc!, anim = b.anim;
  const a = new ActorBody(cast, b, { ...n.opts, anim: undefined, greet: false }, null);
  b.anim = anim; n.actor = a;
  cast.list.push(a);
  return a;
}
