import { ridersMayBeHit } from '../peaceful-riders/rules.ts';
import { wrapAngle, yawFromDir } from '../../../core/geo.ts';
import { GROUP, type V3 } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import { throwFrom } from '../../characters/animseat/thrown.ts';
import type { Anim, Character } from '../../characters/api.ts';
import { beHeard } from '../../hud/njack/heard.ts';
import type { Actor } from '../../pedestrians/api.ts';
import { awaitShove, waits } from '../entry-mount/grab.ts';
import { handOn, keepsPose, shove, shovedAlong, stumbleOn } from '../entry-mount/shoved.ts';
import { bodyFor, driverOf, noteWalker, seatDriver, seenPerson, type Person, onFoot } from '../occupant.ts';
import { frame, spot } from '../roadlife/state.ts';
import { clamp, smooth } from '../twowheel/model.ts';
import type { Car } from '../vehicle.ts';
import { coverTheftOff } from '../peaceful-cover/off.ts';

export const STUMBLE = 0.9;
const TRAVEL = 0.75;
const SWAP = 0.5;
const PROTEST = 4;
const SOLID = GROUP.static | GROUP.prop | GROUP.vehicle, DOWN = { x: 0, y: -1, z: 0 };

const BIKE = ['Hey! Get off my bike!', 'That\'s my ride!', 'I was using that!', 'You can\'t just shove me off!'];
const SCOOTER = ['Hey! That\'s on my account!', 'I was riding that!', 'Get your own scooter!'];

interface Pulled {
  c: Character; look: Person; from: V3; to: V3; yaw0: number; yaw: number; t: number; rate: number;
  eject: () => void; kind: string; n: number;
  swap: number; who: { readonly position: V3 } | null;
}

const all = new WeakMap<Ctx, Pulled[]>();

function floor(ctx: Ctx, x: number, z: number, near: number) {
  const hit = ctx.physics.raycast({ x, y: near + 1, z }, DOWN, 2.5, GROUP.ground | GROUP.static);
  return hit ? hit.point.y : ctx.geo.height(x, z);
}

export function landing(ctx: Ctx, v: Car, by: V3): V3 | null {
  const side = -(Math.sign(frame(v, by.x, by.z)[0]) || 1), out = v.spec.w / 2 + 0.8, on = -clamp(v.speed * 0.25, 0, 1.2), z = v.seat.z;
  const o = { x: v.position.x, y: v.position.y + 0.8, z: v.position.z };
  for (const [lx, lz] of [[side * out, z + 0.1 + on], [side * out, z + 0.5], [side * out * 0.8, z - 0.6], [0, v.spec.l / 2 + 0.7], [-side * out, v.spec.l / 2 + 0.5]]) {
    const p = spot(v, lx, 0, lz), dx = p.x - o.x, dz = p.z - o.z, d = Math.hypot(dx, dz);
    p.y = floor(ctx, p.x, p.z, v.position.y);
    if (Math.abs(p.y - v.position.y) > 0.8 || Math.hypot(p.x - by.x, p.z - by.z) < 0.8) continue;
    if (ctx.physics.raycast(o, { x: dx / d, y: 0, z: dz / d }, d + 0.35, SOLID, v.body ?? undefined)) continue;
    return p;
  }
  return null;
}

export function pullOff(ctx: Ctx, v: Car, eject: () => void) {
  if (coverTheftOff()) return;
  const S = ctx.services, C = S.characters, me = S.player?.position;
  if (!ridersMayBeHit() || !v.spec?.two || v.unoccupied || v.kind === 'police' || !S.pedestrians?.spawnActor || !C?.create || !C.clipInfo?.('stumble') || !ctx.scene || !ctx.physics?.raycast || !me) { eject(); return; }
  const to = landing(ctx, v, me);
  if (!to) { eject(); return; }
  const asked = driverOf(C, v), c = bodyFor(C, asked), look = seatDriver(C, v, seenPerson(C, c, asked, asked.role, true));
  const from = spot(v, 0, 0, v.seat.z);
  from.y = floor(ctx, from.x, from.z, v.position.y);
  const yaw = v.yaw + clamp(wrapAngle(yawFromDir(to.x - from.x, to.z - from.z) - v.yaw), -1.4, 1.4);
  c.play('stumble'); c.update(1 / 60);
  c.object.position.set(from.x, from.y, from.z); c.object.rotation.set(0, v.yaw, 0);
  ctx.scene.add(c.object);
  shove(c);
  const rustle = () => { S.audio?.play('body_rustle', { at: from, volume: 1.2 }); };
  if (v.rider && !v.riderMine) { v.rider.object.updateWorldMatrix(true, false); if (!awaitShove(ctx, v, c, from, to, rustle)) { throwFrom(c.object, v.rider.object); rustle(); } }
  else rustle();
  let list = all.get(ctx);
  if (!list) all.set(ctx, (list = []));
  list.push({ c, look, from, to, yaw0: v.yaw, yaw, t: 0, rate: (C.clipInfo('stumble')?.duration || STUMBLE) / STUMBLE, eject, kind: v.kind, n: v.id, swap: -1, who: null });
}

function handOver(ctx: Ctx, p: Pulled) {
  const P = ctx.services.pedestrians, npc = P.spawnNpc, actor = P.spawnActor!, at = { ...p.to };
  const clip = (a: Anim, or: Anim) => (ctx.services.characters?.clipInfo?.(a) ? a : or);
  P.spawnActor = (_at, _yaw, o) => { const a = actor(at, p.yaw, { ...o, ...onFoot(p.look), ...(o?.sex ? { sex: p.look.gender } : {}) }); if (a) { p.who = a; noteWalker(ctx.services.characters, a, p.look); } return a; };
  P.spawnNpc = (_at, _yaw, o) => {
    const a: Actor | null = actor(at, p.yaw, { ...onFoot(p.look), anim: 'idle', greet: false, indoor: false, tone: () => 'annoyed' });
    if (!a) { p.who = { position: at }; return npc(at, p.yaw, { ...o, ...onFoot(p.look), ...(o?.sex ? { sex: p.look.gender } : {}) }); }
    p.who = a;
    noteWalker(ctx.services.characters, a, p.look);
    const lines = p.kind === 'scooter' ? SCOOTER : BIKE, thief = ctx.services.player?.position;
    if (thief) a.face({ x: thief.x, y: thief.y, z: thief.z });
    if (a.ped) beHeard(a.ped.position);
    a.say(lines[Math.abs(p.n) % lines.length]);
    a.play(clip('angry', 'talk'));
    if (a.dismiss) void a.dismiss({ delay: PROTEST });
    else return () => a.remove();
    return () => {};
  };
  try { p.eject(); } finally { P.spawnNpc = npc; P.spawnActor = actor; }
}

export function stepPulled(ctx: Ctx, dt: number) {
  const list = all.get(ctx);
  if (!list?.length) return;
  for (let i = list.length - 1; i >= 0; i--) {
    const p = list[i], o = p.c.object;
    if (p.swap < 0) {
      if (waits(p.c, dt)) continue;
      p.t += dt;
      const u = clamp(p.t / (STUMBLE * TRAVEL), 0, 1), k = shovedAlong(p.c, u, 1 - (1 - u) * (1 - u));
      o.position.set(p.from.x + (p.to.x - p.from.x) * k, p.from.y + (p.to.y - p.from.y) * k, p.from.z + (p.to.z - p.from.z) * k);
      o.rotation.y = p.yaw0 + wrapAngle(p.yaw - p.yaw0) * smooth(0, 0.35, p.t);
      if (!stumbleOn(p.c, p.t, STUMBLE, dt * p.rate)) p.c.update(dt * p.rate);
      if (p.t < STUMBLE) continue;
      if (!keepsPose(p.c)) { p.c.play('idle'); p.c.update(1.2); }
      p.swap = 0;
      handOver(ctx, p);
      if (p.who) continue;
    } else {
      p.swap += dt;
      const q = p.who!.position;
      o.position.set(q.x, q.y, q.z);
      p.c.update(dt);
      if (p.swap < SWAP && !ctx.scene.children.some((b) => b !== o && b.name === 'character' && Math.abs(b.position.x - q.x) < 0.05 && Math.abs(b.position.z - q.z) < 0.05)) continue;
    }
    if (p.who) handOn(p.c, ctx.scene, p.who.position);
    o.removeFromParent(); p.c.dispose();
    list.splice(i, 1);
  }
}
