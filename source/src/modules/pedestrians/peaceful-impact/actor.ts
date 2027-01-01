import { asides } from '../../vehicles/peaceful-impact/people.ts';
import type { Agent } from '../agent.ts';
import { led, posted } from '../play-real/post.ts';
import type { Sim } from '../sim.ts';
import { claim } from './claim.ts';
import { calmly, clearWay, inside, rooted, spotFor } from './drawn.ts';

interface Inner {
  body: Agent; alive: boolean; hidden: boolean; moving: boolean; boarding: number; idleAnim: string; gait: string;
  order: { kind: string; fixed?: boolean; replan?: number };
  loan?: unknown; inside?: unknown; hurtKind?: unknown; ride?: unknown; kept?: unknown; lurk?: number; passage?: unknown;
  inSlip(): boolean; setPath(r: null): void; step(dt: number, leg: null): void; halt(dt: number): void; tick(dt: number): void;
}
interface Step { x: number; z: number; yaw: number; tx: number; tz: number; kept: number; wait: number; stuck: number; back: boolean; by: object; order: object; clear: () => boolean }

const WALK = 2.1, BACK = 1.4, LINGER = 0.6, LONGEST = 10;
const steps = new Map<Inner, Step>(), hooked = new WeakSet<Inner>();

const free = (a: Inner) => a.alive && !a.loan && !a.inside && !a.hurtKind && !a.hidden && !a.ride && !a.kept && !a.lurk && !a.passage
  && !(a.boarding > 0) && a.order.kind !== 'board' && !a.inSlip() && !led(a) && !rooted(a.idleAnim) && posted(a)?.awake !== false;

function end(a: Inner, s: Step) {
  steps.delete(a);
  a.halt(0.1);
  a.gait = 'idle';
  if (a.order !== s.order) return;
  if (a.order.kind === 'idle') a.body.face = s.yaw;
  else if ((a.order.kind === 'walk' || a.order.kind === 'lead') && !a.order.fixed) a.setPath(null);
  else if (a.order.kind === 'follow') a.order.replan = 0;
}

function walk(a: Inner, x: number, z: number, v: number, dt: number) {
  const b = a.body, p = b.position, dx = x - p.x, dz = z - p.z, d = Math.hypot(dx, dz);
  if (d < 0.15) return true;
  const s = Math.min(v, d / dt);
  b.velocity.x = (dx / d) * s; b.velocity.z = (dz / d) * s;
  const ox = p.x, oz = p.z;
  a.step(dt, null);
  b.velocity.x = (p.x - ox) / dt; b.velocity.z = (p.z - oz) / dt;
  b.yaw = b.face = Math.atan2(-dx, -dz);
  b.anim = 'walk';
  a.gait = 'walk';
  return false;
}

function stand(a: Inner, dt: number) { a.halt(dt); a.body.anim = 'idle'; a.gait = 'idle'; }

function tick(a: Inner, s: Step, sim: Sim, dt: number) {
  if (!calmly() || !free(a) || a.order !== s.order) { end(a, s); return false; }
  if (dt <= 0) return true;
  const p = a.body.position, ox = p.x, oz = p.z, walks = a.order.kind !== 'idle';
  a.moving = false;
  s.kept += dt;
  if (!s.back) {
    const there = walk(a, s.tx, s.tz, WALK, dt);
    if (!there) s.stuck = Math.hypot(p.x - ox, p.z - oz) < 0.15 * dt ? s.stuck + dt : 0;
    if (there || s.stuck > 1.2) {
      stand(a, dt);
      if (s.kept > 1 && s.clear()) s.wait -= dt; else s.wait = LINGER;
    }
    if (s.wait <= 0 || s.kept > LONGEST) {
      if (walks) { end(a, s); return true; }
      s.back = true; s.stuck = 0;
    }
    return true;
  }
  const cars = asides.ctx?.services.vehicles?.near(s.x, s.z, 8) ?? [];
  if (cars.some((v) => inside(v, s.x, s.z, 0.4)) || !clearWay(sim, p, s.x, s.z, s.by)) {
    stand(a, dt);
    if (s.kept > LONGEST * 2) end(a, s);
    return true;
  }
  if (walk(a, s.x, s.z, BACK, dt)) { end(a, s); return true; }
  s.stuck = Math.hypot(p.x - ox, p.z - oz) < 0.15 * dt ? s.stuck + dt : 0;
  if (s.stuck > 1.2) end(a, s);
  return true;
}

export function actorWay(sim: Sim, actor: object, x: number, z: number, x2: number, z2: number, clear: () => boolean, by: object) {
  const a = actor as Inner;
  if (!calmly() || typeof a.tick !== 'function' || !free(a)) return false;
  const had = steps.get(a);
  if (had && !had.back && had.by === by && had.stuck <= 1.2) {
    const cx = (x + x2) / 2, cz = (z + z2) / 2, l = Math.hypot(x - cx, z - cz) || 1;
    if (Math.abs(((had.tx - cx) * (x - cx) + (had.tz - cz) * (z - cz)) / l) > l - 0.6) { had.clear = clear; return true; }
  }
  const b = a.body, p = b.position, spot = spotFor(sim, p, x, z, x2, z2, by);
  if (!spot) return false;
  const s: Step = had ?? { x: p.x, z: p.z, yaw: b.face, tx: 0, tz: 0, kept: 0, wait: 0, stuck: 0, back: false, by, order: a.order, clear };
  Object.assign(s, { tx: spot[0], tz: spot[1], kept: 0, wait: LINGER, stuck: 0, back: false, by, order: a.order, clear });
  steps.set(a, s);
  claim([p], () => a.alive && steps.has(a));
  if (!hooked.has(a)) {
    hooked.add(a);
    const own = a.tick;
    a.tick = (dt) => {
      const k = steps.get(a);
      if (k && tick(a, k, sim, dt)) {
        b.dist = Math.hypot(p.x - sim.focus.x, p.z - sim.focus.z);
        return;
      }
      own.call(a, dt);
    };
  }
  return true;
}
