import type { XZ } from '../../../core/data.ts';
import { GROUP } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import { driveAway } from '../../traffic/peaceful-chase/block.ts';
import type { FleeOptions } from '../../traffic/api.ts';
import type { Vehicle } from '../../vehicles/api.ts';
import { questWorld } from '../play-world/index.ts';
import { spare } from './spared.ts';

const KEEP = 180, GONE = 320;
const UNSEEN = 1, MOST = 60;

interface Cam { matrixWorldInverse: { elements: ArrayLike<number> }; projectionMatrix: { elements: ArrayLike<number> } }
interface Mover { position: { x: number; z: number }; yaw: number; speed: number; size: { x: number; z: number } }
interface Course { at(s: number): { x: number; z: number } }

export function inView(cam: Cam, x: number, y: number, z: number) {
  const m = cam.matrixWorldInverse.elements, p = cam.projectionMatrix.elements;
  const vx = m[0] * x + m[4] * y + m[8] * z + m[12], vy = m[1] * x + m[5] * y + m[9] * z + m[13], vz = m[2] * x + m[6] * y + m[10] * z + m[14];
  return vz < 0 && Math.abs((p[0] * vx) / -vz) < 1.3 && Math.abs((p[5] * vy) / -vz) < 1.5;
}

function relation(v: Mover, car: Mover | null | undefined) {
  if (!car) return { gap: 999, mine: 0 };
  const fx = -Math.sin(v.yaw), fz = -Math.cos(v.yaw);
  return { gap: (v.position.x - car.position.x) * fx + (v.position.z - car.position.z) * fz, mine: car.speed * Math.cos(car.yaw - v.yaw) };
}

export function leavingPace(bike: boolean, own: number, age: number, gap: number, mine: number) {
  const u = bike ? 0.4 : 1, most = 50 * u;
  let v = Math.max(16 * u, Math.min(most, own - age * 2.5 * u));
  if (gap > -6 * u && gap < 100 * u && mine > 3) v = Math.max(v, Math.min(most, mine + 6 * u));
  if (gap <= -6 * u && gap > -60 * u) v = Math.min(v, Math.max(4 * u, mine - 4 * u));
  return v;
}

const heading = (m: Mover) => ({ x: -Math.sin(m.yaw) * m.speed, z: -Math.cos(m.yaw) * m.speed });
const motion = (m: Vehicle) => (m.body?.isValid() && m.body.isDynamic() ? m.body.linvel() : heading(m));

export function aboutToHit(v: Mover, car: Mover, bike: boolean, theirs = heading(car), its = heading(v)) {
  const rx = v.position.x - car.position.x, rz = v.position.z - car.position.z, ux = its.x - theirs.x, uz = its.z - theirs.z;
  const rel = Math.hypot(ux, uz);
  if (rel < (bike ? 2.5 : 4)) return false;
  const t = Math.min(0.6, Math.max(0, -(rx * ux + rz * uz) / (rel * rel)));
  const cx = rx + ux * t, cz = rz + uz * t, fx = -Math.sin(v.yaw), fz = -Math.cos(v.yaw);
  const along = Math.abs(cx * fx + cz * fz), across = Math.abs(cx * fz - cz * fx);
  const turned = Math.abs(Math.sin(car.yaw - v.yaw)), straight = 1 - turned;
  const hl = (v.size.z + car.size.z * straight + car.size.x * turned) / 2, hw = (v.size.x + car.size.x * straight + car.size.z * turned) / 2;
  return along < hl + 1.5 + rel * 0.1 && across < hw + 1 + rel * 0.05;
}

interface Leaver { kept?: boolean; ghost?: boolean; v: Vehicle; order: FleeOptions; bike: boolean; own: number; age: number; unseen: number; soft: Map<number, number> | null }
let party: { ctx: Ctx; list: Leaver[] } | null = null;

function soften(l: Leaver, on: boolean) {
  const b = l.v.body;
  if (!b?.isValid()) { l.soft = null; return; }
  if (on && !l.soft) {
    l.soft = new Map();
    for (let i = 0; i < b.numColliders(); i++) {
      const c = b.collider(i), g = c.collisionGroups();
      l.soft.set(i, g);
      c.setCollisionGroups((g & ~GROUP.vehicle) >>> 0);
    }
  } else if (!on && l.soft) {
    for (const [i, g] of l.soft) if (i < b.numColliders()) b.collider(i).setCollisionGroups(g);
    l.soft = null;
  }
}

export function seeOff(ctx: Ctx, course: Course, rivals: readonly { v: Vehicle; s: number }[], bike: boolean, kept = false) {
  clearLeavers();
  const S = ctx.services, T = S.traffic, me = S.player.position, car = S.player.vehicle;
  if (kept && (!T?.flee || !T.driver)) { party = { ctx, list: rivals.filter(({ v }) => S.vehicles.all.includes(v)).map(({ v }) => ({ kept, v, order: {}, bike, own: 0, age: 0, unseen: 0, soft: null })) }; return; }
  if (!T?.flee || !T.driver || (!kept && (S.player.dead || ctx.state?.health <= 0))) return;
  const list: Leaver[] = [];
  rivals.forEach(({ v, s }, i) => {
    const p = v.position, q = v.object.quaternion;
    const off = Math.hypot(p.x - me.x, p.z - me.z), upright = 1 - 2 * (q.x * q.x + q.z * q.z) >= 0.7;
    if (kept) {
      if (v.driver !== 'ai' || !S.vehicles.all.includes(v)) return;
      if (off > GONE || !upright) { list.push({ kept, v, order: {}, bike, own: 0, age: 0, unseen: 0, soft: null }); return; }
    } else {
      if (off > KEEP || v.driver !== 'ai' || !S.vehicles.all.includes(v) || !upright) return;
      if (!inView(ctx.camera, p.x, p.y + 1, p.z)) return;
    }
    const back = course.at(s - 60), from: XZ = Math.hypot(back.x - p.x, back.z - p.z) > 30 ? [back.x, back.z] : [p.x + Math.sin(v.yaw) * 60, p.z + Math.cos(v.yaw) * 60];
    const { gap, mine } = relation(v, car), own = Math.max(0, v.speed);
    const order: FleeOptions = { speed: leavingPace(bike, own, 0, gap, mine), evasion: [0.1, 0.4, 0.7][i % 3] };
    if (gap > 0 && gap < (bike ? 12 : 30) && mine > own) v.place(p.x, p.y, p.z, v.yaw, Math.min(order.speed!, mine + 2));
    driveAway(T, v, () => from, order, true);
    if (!T.driver!(v)) { if (kept) list.push({ kept, v, order: {}, bike, own, age: 0, unseen: 0, soft: null }); return; }
    spare(v);
    const l: Leaver = { kept, v, order, bike, own, age: 0, unseen: 0, soft: null };
    if (car && aboutToHit(v, car, bike, motion(car), motion(v))) soften(l, true);
    list.push(l);
  });
  if (list.length) party = { ctx, list };
}

function remove(ctx: Ctx, v: Vehicle) {
  const S = ctx.services;
  if (!S.vehicles.all.includes(v)) return;
  S.traffic?.release(v);
  S.vehicles.remove(v);
}

const hidden = (ctx: Ctx, v: Vehicle) => !questWorld(ctx).seen([v.position.x, v.position.z], 3);

export function clearLeavers() {
  if (!party) return;
  const { ctx } = party, stay = party.list.filter((l) => l.kept && !hidden(ctx, l.v));
  for (const l of party.list) if (!stay.includes(l)) remove(ctx, l.v);
  party = stay.length ? { ctx, list: stay } : null;
}

export function passOn(v: Vehicle) {
  const l = party?.list.find((q) => q.v === v);
  if (!l || !party!.ctx.services.traffic?.driver?.(v)) return false;
  l.ghost = true; soften(l, true);
  return true;
}

export const passing = (v: Vehicle) => !!party?.list.some((q) => q.ghost && q.v === v);

export function reclaim(v: Vehicle) {
  const l = party?.list.find((q) => q.v === v);
  if (!l || !party) return;
  soften(l, false);
  party.ctx.services.traffic?.release(v);
  party.list.splice(party.list.indexOf(l), 1);
  if (!party.list.length) party = null;
}
export const leavers = () => party?.list.length ?? 0;

export function tickLeavers(dt: number) {
  if (!party || dt <= 0) return;
  const { ctx, list } = party, S = ctx.services, me = S.player.position, car = S.player.vehicle;
  for (let i = list.length - 1; i >= 0; i--) {
    const l = list[i], v = l.v, p = v.position, far = Math.hypot(p.x - me.x, p.z - me.z), u = l.bike ? 0.5 : 1;
    l.age += dt;
    l.unseen = inView(ctx.camera, p.x, p.y + 1, p.z) ? 0 : l.unseen + dt;
    if (l.ghost) {
      if (!S.vehicles.all.includes(v)) { list.splice(i, 1); continue; }
      if (hidden(ctx, v)) { remove(ctx, v); list.splice(i, 1); continue; }
      soften(l, true);
      if (!S.traffic?.driver?.(v) && !v.kinematic) v.control(0, 0, 1);
      continue;
    }
    if (l.kept) {
      const going = !!S.traffic?.driver?.(v);
      if (!S.vehicles.all.includes(v)) { list.splice(i, 1); continue; }
      if ((far > GONE || (l.unseen > UNSEEN && far > 15 * u) || (!going && l.unseen > UNSEEN)) && hidden(ctx, v)) { remove(ctx, v); list.splice(i, 1); continue; }
      if (!going) continue;
    }
    const done = !l.kept && (far > GONE || (l.unseen > UNSEEN && far > 15 * u) || (l.age > MOST && far > 150 * u) || l.age > MOST * 3);
    if (done || !S.traffic?.driver?.(v)) { remove(ctx, v); list.splice(i, 1); continue; }
    const { gap, mine } = relation(v, car);
    l.order.speed = leavingPace(l.bike, l.own, l.age, gap, mine);
    if (car && aboutToHit(v, car, l.bike, motion(car), motion(v))) soften(l, true);
    else if (l.soft && (!car || far > (car.size.z + v.size.z) / 2 + 4)) soften(l, false);
  }
  if (!list.length) party = null;
}
