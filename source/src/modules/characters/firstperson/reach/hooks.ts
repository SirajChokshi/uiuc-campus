import * as THREE from 'three/webgpu';
import type { Interaction } from '../../../../core/interactions.ts';
import type { Ctx } from '../../../../core/types.ts';
import { InnerDoors, type Leaf } from '../../../homes/int-homes/doors/swing.ts';
import { InnerDoor } from '../../../interiors/int-interiors/inner-doors.ts';
import type { PlayerService } from '../../../player/api.ts';
import { Reacher } from '../../../reaching/reacher.ts';
import type { Vehicle } from '../../../vehicles/api.ts';
import type { VehicleDoor } from '../../../vehicles/dooranim/api.ts';
import { link } from '../hold/link.ts';
import { buttonFor } from './buttons.ts';
import { forgetDoor, openByHand, opening, paceHome } from './doors.ts';
import { HEIGHT, kindFor, type Chosen } from './kinds.ts';
import { selfActed } from './whole.ts';
import { coverMayWalk } from '../../../vehicles/peaceful-cover/wheel.ts';

type Any = any;
const before = new THREE.Vector3(), at = new THREE.Vector3(), nrm = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);

export function behind(proto: Any, name: string, after: (self: Any, a: Any, b: Any, was: Any, r: Any, c: Any) => void, before?: (self: Any, a: Any) => Any) {
  const f = proto?.[name];
  if (typeof f !== 'function' || f.fpHooked) return;
  const g: Any = function (this: Any, a: Any, b: Any, c: Any) {
    let was: Any;
    if (before) try { was = before(this, a); } catch {   }
    const r = f.call(this, a, b, c);
    try { after(this, a, b, was, r, c); } catch (e) { console.warn('characters: reach', e); }
    return r;
  };
  g.fpHooked = true;
  proto[name] = g;
}

export const heard = { prompt: -10 };

function goalOf(ctx: Ctx, out: THREE.Vector3) {
  const A = ctx.services.activities as Any, r = A?.run, p = ctx.services.player.position;
  if (!r) return false;
  const who = A.flow?.people?.who?.a?.position;
  if (who && Math.hypot(who.x - p.x, who.z - p.z) < 8) { out.set(who.x, who.y, who.z); return true; }
  const d = r.session?.data;
  const guest = d?.errand?.chosen?.who?.body ?? (d?.errand?.k < 0 ? d?.errand?.host?.body : null);
  if (guest) { out.set(guest.x, guest.y, guest.z); return true; }
  const s = r.plan?.steps?.[r.i], q = d?.hidden ?? s?.npc?.at ?? d?.story?.goal?.at ?? s?.at;
  if (q && Math.hypot(q[0] - p.x, q[1] - p.z) < 4) { out.set(q[0], p.y, q[1]); return true; }
  return false;
}

function used(ctx: Ctx, item: Interaction, label: string, was?: { x: number; y: number; z: number } | null) {
  const P = ctx.services.player;
  if (!P || P.vehicle || P.dead) return;
  if (selfActed(ctx, item)) { heard.prompt = ctx.time; return; }
  const a = typeof item.at === 'function' ? item.at() : item.at;
  const rise = a ? a.y - P.position.y : 0;
  const c = kindFor(label, rise);
  heard.prompt = ctx.time;
  if (!c) return;
  const key = c.kind === 'press' || /elevator|lift/i.test(label) ? buttonFor(ctx, label) : null;
  if (key) { link.ask?.('press', key.at, { normal: key.n, exact: true, follow: key.follow ?? null }); return; }
  if (c.kind === 'press') c.kind = 'push';
  const fx = link.fixture;
  if (ctx.time - fx.when < 0.2 && fx.when <= ctx.time) {
    at.copy(fx.at);
    if (at.y - P.position.y < 0.3) at.y = P.position.y + HEIGHT[c.kind];
    if (fx.act === 'fridge') c.kind = 'pull';
    if (fx.act === 'lights' || fx.act === 'knock') at.y = Math.max(at.y, P.position.y + HEIGHT[c.kind]);
    link.ask?.(c.kind, at, { low: c.low });
    return;
  }
  if (a) {
    const face = item.reach ? item.reach.face : undefined, p = P.position;
    if (face && (c.kind === 'push' || c.kind === 'pull' || c.kind === 'knock') && Math.hypot(a.x - p.x, a.z - p.z) < 1.2) {
      aim(c, p.x - face[0] * 1.2, p.y, p.z - face[1] * 1.2, P);
      return;
    }
    aim(c, a.x, a.y, a.z, P); return;
  }
  if (was) { aim(c, was.x, was.y, was.z, P); return; }
  if (goalOf(ctx, at)) { aim(c, at.x, at.y, at.z, P); return; }
  link.ask?.(c.kind, null, { low: c.low });
}
function aim(c: Chosen, x: number, y: number, z: number, P: PlayerService) {
  const rise = y - P.position.y;
  at.set(x, rise > 0.4 && rise < 2.2 ? y : P.position.y + (c.low ? 0.5 : HEIGHT[c.kind]), z);
  link.ask?.(c.kind, at, { low: c.low });
}

interface InnerLeaf { x: number; z: number; ux: number; uz: number; len: number; y0: number; pivot: THREE.Object3D }

function innerDoor(ctx: Ctx, d: Any) {
  const P = ctx.services.player.position, leaves: InnerLeaf[] = d.leaves;
  const k = (P.z - d.z) * d.ux - (P.x - d.x) * d.uz;
  let best = leaves[0], low = Infinity;
  for (const l of leaves) { const g = Math.hypot(l.x + l.ux * l.len * 0.8 - P.x, l.z + l.uz * l.len * 0.8 - P.z); if (g < low) { low = g; best = l; } }
  const l = best;
  const o = openByHand(ctx, d, {
    hx: l.x, hz: l.z, floor: d.floor, len: l.len, model: l.pivot, away: d.side * k < 0, open: () => d.open,
    dir: (o) => { const a = d.turn(l), c = Math.cos(a), s = Math.sin(a); return o.set(l.ux * c + l.uz * s, 0, l.uz * c - l.ux * s); },
  });
  if (o) {
    const V = ctx.services.player.velocity, vx = V?.x ?? 0, vz = V?.z ?? 0;
    const closing = -(vz * d.ux - vx * d.uz) * Math.sign(k);
    if (Math.abs(k) > 1 && closing > 0.6 && closing > 0.7 * Math.hypot(vx, vz)) o.afar = true;
  }
}

function homeDoor(ctx: Ctx, l: Leaf, mate?: Leaf) {
  const w = l.way;
  if (!w || l.t > 0.1) return;
  const P = ctx.services.player.position, vx = w.bx - w.ax, vz = w.bz - w.az, len = Math.hypot(vx, vz) || 1;
  const o = new THREE.Vector3(vx, 0, vz).applyAxisAngle(UP, l.swing * 0.5);
  const away = (o.x - vx) * (P.x - w.ax) + (o.z - vz) * (P.z - w.az) < 0;
  const got = openByHand(ctx, l, {
    hx: w.ax, hz: w.az, floor: w.y, len, model: l.o, away, open: () => Math.max(0, l.t),
    dir: (e) => e.set(vx / len, 0, vz / len).applyAxisAngle(UP, l.o.rotation.y - l.closed),
  });
  if (got && mate) mates.set(mate, l);
}
const mates = new Map<Leaf, Leaf>();

export const car = { v: null as Vehicle | null, door: null as VehicleDoor | null, t: -10 };

export function handleOf(v: Vehicle, d: VehicleDoor, out: THREE.Vector3, n: THREE.Vector3) {
  const s = Math.sign(d.handle.x) || 1;
  out.copy(d.handle as THREE.Vector3);
  if (d.motion === 'swing') {
    const a = s * 1.1 * d.open, c = Math.cos(a), q = Math.sin(a), x = out.x - d.hinge.x, z = out.z - d.hinge.z;
    out.x = d.hinge.x + x * c + z * q; out.z = d.hinge.z - x * q + z * c;
    n.set(s * c, 0, -s * q);
  } else n.set(s, 0, 0);
  out.addScaledVector(n, 0.02).applyMatrix4(v.object.matrixWorld);
  n.transformDirection(v.object.matrixWorld);
  return out;
}

export function tried(ctx: Ctx) {
  const P = ctx.services.player, list = ctx.interactions?.active;
  if (!list || P.vehicle || !ctx.input.pressed('vehicle')) return;
  for (let i = 0; i < list.length; i++) {
    const q = list[i];
    if (q.action !== 'vehicle' || !q.item.at || /^(ride|leave it|flip)/i.test(q.label)) continue;
    const a = typeof q.item.at === 'function' ? q.item.at() : q.item.at;
    let best: Vehicle | null = null, low = 4;
    for (const v of ctx.services.vehicles?.near(a.x, a.z, 6) ?? []) { const d = Math.hypot(v.position.x - a.x, v.position.z - a.z); if (d < low && v.doors?.list.length) { low = d; best = v; } }
    const d = best?.doorFor?.({ world: P.position });
    if (best && d && d.id !== 'bus' && coverMayWalk(best)) { car.v = best; car.door = d; car.t = ctx.time; }
    return;
  }
}

const kept = new WeakSet<object>();
export function upright(ctx: Ctx) {
  const ch = ctx.services.player?.character;
  if (!ch || kept.has(ch)) return;
  kept.add(ch);
  const on = () => !!ctx.services.characters?.firstPerson?.shown;
  const stoop = () => { if (ctx.time - heard.prompt > 0.6 && !selfActed(ctx)) link.ask?.('take', null, { low: true }); };
  const play = ch.play.bind(ch), once = ch.oneShot?.bind(ch);
  ch.play = (anim, speed) => { if (anim === 'pick_up' && on()) { stoop(); play('idle'); } else play(anim, speed); };
  if (once) ch.oneShot = (anim, o) => {
    const clip = anim === 'pick_up' && on() ? ctx.services.characters.clipInfo?.(anim) : null;
    if (!clip) return once(anim, o);
    stoop();
    return o?.seconds !== undefined && o.seconds > 0 && Number.isFinite(o.seconds) ? Math.min(o.seconds, 60) : clip.duration;
  };
}

export function listen(ctx: Ctx) {
  behind(Reacher.prototype, 'used', (_s, item, label, was) => used(ctx, item, label, was), (_s, item) => { heard.prompt = ctx.time; return !item.at && goalOf(ctx, before) ? before : null; });
  behind(Reacher.prototype, 'reach', (_s, g, _b, _w, ok) => { if (ok && ctx.time - heard.prompt > 0.5 && (g === 'take' || g === 'accept')) link.ask?.('take', null); });
  behind(InnerDoor.prototype, 'update', (d, dt, p, was) => {
    if (was === 0 && d.want && d.side && d.open < 0.9) innerDoor(ctx, d);
    const o = opening(d);
    if (!o) return;
    if (!d.want || !ctx.services.characters?.firstPerson?.shown) { forgetDoor(d); return; }
    const V = ctx.services.player.velocity, to = o.pace(dt, p.x, p.z, Math.hypot(V?.x ?? 0, V?.z ?? 0));
    if (to >= 1 || o.t > 4) { forgetDoor(d); return; }
    d.open = Math.max(was ?? 0, Math.min(d.open, to)); d.pose();
  }, (d) => (d.fresh || (!d.want && d.open > 0) ? -1 : d.open));
  behind(InnerDoors.prototype, 'latch', (_s, d, _b, was) => { if (was) homeDoor(ctx, d.leaf, d.mate?.leaf); }, (_s, d) => !!d && !d.open);
  behind(InnerDoors.prototype, 'track', (_s, _l, _p, _w, _r, dt) => {
    paceHome(ctx, dt);
    for (const [m, l] of mates) { if (opening(l)) m.t = l.t; else { m.t = Math.max(0, m.t); mates.delete(m); } }
  });
  ctx.events.on('player:board', (e) => {
    if (!e.entering || e.done) { if (e.done) car.v = null; return; }
    const v = e.vehicle, side = (ctx.services.player as PlayerService & { climbSide?: number }).climbSide;
    const d = v.doorFor?.(side ? { x: side * 0.5, z: v.seat?.z ?? 0 } : 'driver') ?? null;
    if (!d || d.id === 'bus') return;
    car.v = v; car.door = d; car.t = ctx.time;
  });
}
