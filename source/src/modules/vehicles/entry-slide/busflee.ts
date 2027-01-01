
import { GROUP, type V3 } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import type { Route } from '../../pedestrians/actors/router.ts';
import type { Actor } from '../../pedestrians/api.ts';
import type { Beat } from '../carin/api.ts';
import { streetAt } from '../njack/refuge.ts';
import { frame, spot } from '../roadlife/state.ts';
import type { Car } from '../vehicle.ts';

const NEAR = 14;
const BEHIND = 5;

export interface Doorstep { at: { position: V3; yaw: number }; hw: number; hl: number; door: number; way: number }

const gap = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);

export function doorstep(v: Car, p: V3): Doorstep | null {
  if (v.kind !== 'bus' || !v.position || !v.size) return null;
  const d = v.doorFor?.('driver');
  if (d?.id !== 'bus' || d.side === 'left') return null;
  const [x, z] = frame(v, p.x, p.z), hw = v.size.x / 2, door = d.center.z;
  if (x < hw - 0.2 || Math.hypot(x - hw, z - door) > 5) return null;
  return { at: { position: { x: v.position.x, y: v.position.y, z: v.position.z }, yaw: v.yaw }, hw, hl: v.size.z / 2, door, way: z < door - 0.3 ? -1 : 1 };
}

function holds(s: Doorstep | null, v: Car, me: V3, p: V3): s is Doorstep {
  if (!s) return false;
  const [x, z] = frame(s.at, p.x, p.z), [mx, mz] = frame(s.at, me.x, me.z);
  if (x < 0 || Math.hypot(x - s.hw, z - s.door) > NEAR) return false;
  return gap(me, v.position) < 1 ? gap(v.position, s.at.position) < 8 : (mz - z) * s.way < 1 && gap(me, s.at.position) < 14;
}

export function awayFromDoor(s: Doorstep | null, v: Car, me: V3, p: V3, by = 3): V3 | null {
  if (!holds(s, v, me, p)) return null;
  const [x, z] = frame(s.at, p.x, p.z);
  return { ...spot(s.at, x - by * 0.35, 0, z - s.way * by), y: p.y };
}

function clear(ctx: Ctx, a: V3, b: V3) {
  const dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz);
  return d < 0.05 || !ctx.physics?.raycast({ x: a.x, y: a.y + 1, z: a.z }, { x: dx / d, y: 0, z: dz / d }, d + 0.4, GROUP.static | GROUP.prop | GROUP.vehicle);
}

export function curbFromDoor(s: Doorstep | null, ctx: Ctx, v: Car, me: V3, p: V3, curb: (p: V3) => V3 | null): V3 | null {
  const usual = curb(p);
  if (!holds(s, v, me, p)) return usual;
  const [x, z] = frame(s.at, p.x, p.z);
  const onward = (q: V3 | null): q is V3 => {
    if (!q) return false;
    const [qx, qz] = frame(s.at, q.x, q.z);
    return qx > s.hw && (qz - z) * s.way > -0.5 && gap(p, q) < 16;
  };
  if (onward(usual)) return usual;
  for (const [out, on] of [[3, 3], [5, 6], [2, 8], [8, 4], [4, 12]]) {
    const q = curb({ ...spot(s.at, x + out, 0, z + s.way * on), y: p.y });
    if (onward(q) && clear(ctx, p, q)) return q;
  }
  return usual && gap(p, usual) > 3 ? null : usual;
}

function havens(s: Doorstep, ctx: Ctx, p: V3, far: number, curb: (p: V3) => V3 | null, free: (a: V3, b: V3) => boolean): V3[] {
  const [x, z] = frame(s.at, p.x, p.z), out: V3[] = [], open: V3[] = [];
  const good = (q: V3 | null, least = far * 0.55, on = 0.45): q is V3 => {
    if (!q || ctx.geo?.buildingAt?.(q.x, q.z)) return false;
    const [qx, qz] = frame(s.at, q.x, q.z), d = gap(p, q);
    return qx > s.hw + 0.3 && (qz - z) * s.way > d * on && d > least && d < far * 1.4;
  };
  for (const k of [1, 0.7]) for (const turn of [0.3, 0.6, 0.1, 0.95]) {
    const q = { ...spot(s.at, x + Math.sin(turn) * far * k, 0, z + s.way * Math.cos(turn) * far * k), y: p.y };
    const c = curb(q);
    if (good(c) && out.length < 2 && !out.some((o) => gap(o, c) < 5)) out.push(c);
    if (!open.length && good(q) && free(p, q) && !(ctx.geo && streetAt(ctx.geo, q.x, q.z))) open.push(q);
    if (out.length > 1 && open.length) break;
  }
  let more = 0;
  for (const [d, turn] of [[far * 0.7, 1.3], [10, 0.4], [10, 1.0], [10, 0.1], [6, 0.6], [6, 1.3], [6, 0.1]]) {
    const q = { ...spot(s.at, x + Math.sin(turn) * d, 0, z + s.way * Math.cos(turn) * d), y: p.y };
    if (good(q, 5, 0.2) && free(p, q)) { open.push(q); if (++more > (out.length ? 0 : 1)) break; }
  }
  return [...out, ...open];
}

interface Planner {
  order?: { kind: string; to: V3 };
  plan?(to: V3, bold: boolean, direct: number): unknown;
  ask?(job: unknown, then: (r: Route | null) => void): void;
  take?(o: { to: V3 }): (r: Route | null) => void;
  finish?(ok: boolean): void;
  clear?(ax: number, az: number, bx: number, bz: number): boolean;
}

function keepsOn(s: Doorstep, r: Route, p: V3, to: V3) {
  if (r.slip || r.line.len > gap(p, to) * 1.6 + 3) return false;
  const z0 = frame(s.at, p.x, p.z)[1];
  for (let u = 1; u < r.line.len; u += 1) {
    const m = r.line.sample(u), [x, z] = frame(s.at, m.x, m.z);
    if ((z - z0) * s.way < -0.8 || (x < s.hw - 0.3 && z * s.way < s.hl + 1)) return false;
  }
  return true;
}

function dash(s: Doorstep, a: Actor, p: V3, to: V3) {
  const trip = a.walkTo(to, { speed: 5.2, within: 1.2 }), k = a as unknown as Planner, o = k.order;
  if (o?.kind === 'walk' && k.plan && k.ask && k.take && k.finish) {
    const take = k.take(o);
    k.ask(k.plan(to, true, 45), (r) => { if (r && keepsOn(s, r, p, to)) take(r); else k.finish!(false); });
  }
  return trip;
}

export function fleeDoor(s: Doorstep | null, ctx: Ctx, v: Car, a: Actor, me: V3, distance: number, time: number, curb: (p: V3) => V3 | null): Beat | null {
  const p = { x: a.position.x, y: a.position.y, z: a.position.z }, from = awayFromDoor(s, v, me, p, BEHIND);
  if (!from || !s || !a.flee) return null;
  const door = spot(s.at, s.hw, 0, s.door), far = Math.max(6, distance - 2 - gap(door, p));
  const k = a as unknown as Planner;
  const tries = havens(s, ctx, p, far, curb, (u, w) => (k.clear ? k.clear(u.x, u.z, w.x, w.z) : clear(ctx, u, w)));
  let over = false, tried = false, lost = false;
  const loose = () => {
    tried = true; over = false;
    void a.flee!(() => from, { speed: 5.2, distance: gap(from, a.position) + far, time }).then(() => { over = true; });
  };
  const next = () => {
    const to = tries.shift();
    lost = false;
    if (!to) { loose(); return; }
    void dash(s, a, p, to).then((ok) => { if (tried) return; if (ok) over = true; else lost = true; });
  };
  a.play('idle');
  next();
  const z0 = frame(s.at, p.x, p.z)[1];
  return {
    dur: time + 0.5,
    until: () => {
      if (!tried && !over) {
        if (lost && a.state === 'idle') next();
        else if (!lost && (frame(s.at, a.position.x, a.position.z)[1] - z0) * s.way < -0.8) loose();
      }
      return over || a.state === 'idle';
    },
  };
}
