import { GROUP, groups, type V3 } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import type { CameraPose } from '../../player/api.ts';
import { keepIn } from '../nchase/keepin.ts';

const SOLID = GROUP.ground | GROUP.static | GROUP.vehicle | GROUP.prop;
const MARK = 'gc-busted';
const CSS = `
.gc-hud.${MARK} > :is(.gc-tl, .gc-bl, .gc-br, .gc-pins, .gc-radio) { opacity: 0; visibility: hidden; transition: none; }
.gc .gc-hud.${MARK} > .gc-banner { top: 13%; }
.gc .gc-hud.${MARK} > .gc-bc { bottom: 0.4em; }
`;
let styled = false;

export interface Arrest {
  me: V3;
  yaw: number;
  cop?: V3;
  others: V3[];
  level: number;
  clear(a: V3, b: V3): boolean;
}
export interface Framing { mid: V3; angle: number; reach: number; up: number; fov: number; turn: number }

const gap = (a: V3, b: V3) => Math.hypot(a.x - b.x, a.z - b.z);

function beside(p: V3, a: V3, b: V3) {
  const dx = b.x - a.x, dz = b.z - a.z, l = dx * dx + dz * dz || 1e-6, t = ((p.x - a.x) * dx + (p.z - a.z) * dz) / l;
  return t > 0 && t < 1 ? Math.hypot(a.x + dx * t - p.x, a.z + dz * t - p.z) : Infinity;
}

export const eyeAt = (f: Framing, angle: number, reach: number): V3 => ({ x: f.mid.x + Math.cos(angle) * reach, y: f.mid.y + f.up, z: f.mid.z + Math.sin(angle) * reach });

export function frame(s: Arrest): Framing | null {
  const { me, cop } = s, big = s.level >= 4;
  const mid = cop ? { x: me.x + (cop.x - me.x) * 0.45, y: me.y, z: me.z + (cop.z - me.z) * 0.45 } : { x: me.x, y: me.y, z: me.z };
  const face = Math.atan2(-Math.cos(s.yaw), -Math.sin(s.yaw));
  const far = (big ? 6 : 4.2) + (cop ? Math.max(0, gap(me, cop) - 1.5) * 0.6 : 0);
  const chest = { x: me.x, y: me.y + 0.9, z: me.z }, head = cop && { x: cop.x, y: cop.y + 1.5, z: cop.z };
  const tries: { f: Framing; cost: number }[] = [];
  for (const [k, up] of [[1, big ? 2.6 : 1.5], [0.75, big ? 2.2 : 1.4], [0.6, 2.4]] as const) for (let i = 0; i < 16; i++) {
    const off = ((i % 2 ? 1 : -1) * (Math.floor(i / 2) + 0.5) * Math.PI) / 8, angle = face + off, reach = far * k;
    const f: Framing = { mid, angle, reach, up, fov: k < 0.7 ? 58 : 48, turn: off > 0 ? -1 : 1 }, eye = eyeAt(f, angle, reach);
    let cost = Math.abs(Math.abs(off) - 0.7) * 2 + (Math.abs(off) > 1.6 ? 6 : 0) + (1 - k) * 6;
    if (cop) {
      const across = Math.abs((cop.x - me.x) * -Math.sin(angle) + (cop.z - me.z) * Math.cos(angle));
      cost += Math.max(0, 1.2 - across) * 8;
      if (beside(cop, eye, me) < 0.5) cost += 10;
    }
    for (const o of s.others) {
      if (gap(o, eye) < 1.2) cost += 10;
      else if (beside(o, eye, me) < 0.6 || (cop && beside(o, eye, cop) < 0.6)) cost += 8;
    }
    tries.push({ f, cost });
  }
  tries.sort((a, b) => a.cost - b.cost);
  for (const { f } of tries.slice(0, 24)) {
    const ends = [eyeAt(f, f.angle, f.reach), eyeAt(f, f.angle + f.turn * SWEEP, f.reach * (1 - PUSH))];
    if (ends.every((e) => s.clear(chest, e) && s.clear({ x: me.x, y: me.y + 0.6, z: me.z }, e) && (!head || s.clear(head, e)))) return f;
  }
  return null;
}

const SWEEP = 0.22, PUSH = 0.12, LENGTH = 3.4;

export function poseAt(f: Framing, t: number, out: CameraPose): CameraPose {
  const u = Math.min(1, Math.max(0, t / LENGTH)), k = u * (1.4 - 0.4 * u);
  out.from = eyeAt(f, f.angle + f.turn * SWEEP * k, f.reach * (1 - PUSH * k));
  out.at = { x: f.mid.x, y: f.mid.y + 1.25 + f.reach * 0.06, z: f.mid.z };
  out.fov = f.fov;
  return out;
}

function curtain(ctx: Ctx, on: boolean) {
  const hud = ctx.ui?.querySelector?.('.gc-hud');
  if (!hud) return;
  if (on && !styled) { styled = true; document.head.append(Object.assign(document.createElement('style'), { textContent: CSS })); }
  hud.classList.toggle(MARK, on);
}

export function bustCamera(ctx: Ctx) {
  let level = 1, on = false, staged = false;
  const S = ctx.services;
  let ball: InstanceType<Ctx['physics']['R']['Ball']> | undefined;
  const clear = (a: V3, b: V3) => {
    const x = b.x - a.x, y = b.y - a.y, z = b.z - a.z, d = Math.hypot(x, y, z) || 1e-3, ph = ctx.physics;
    ball ??= new ph.R.Ball(0.35);
    return !ph.world.castShape(a, { x: 0, y: 0, z: 0, w: 1 }, { x: x / d, y: y / d, z: z / d }, ball, 0, d, false, ph.R.QueryFilterFlags.EXCLUDE_SENSORS, groups(GROUP.all, SOLID));
  };
  const end = () => {
    if (!on) return;
    on = false;
    curtain(ctx, false);
    if (!staged && S.player.cameraShotActive) S.player.cameraShot?.(null, { blend: 0 });
  };
  ctx.events.on('police:level', (e) => { if (e.level > 0) level = e.level; });
  ctx.events.on('player:teleport', end);
  ctx.events.on('player:died', end);
  ctx.events.on('police:released', end);
  ctx.events.on('player:mode', (e) => { if (e.mode !== 'locked') end(); });
  ctx.events.on('police:busted', (e) => {
    const P = S.player;
    staged = !!e?.staged;
    if (staged) { on = true; curtain(ctx, true); return; }
    if (!P.cameraShot || P.mode !== 'locked' || P.vehicle || P.dead || S.interiors?.inside || S.homes?.current) return;
    try {
      const me = { x: P.position.x, y: P.position.y, z: P.position.z };
      const cops = (S.police.officers ?? []).filter((o) => o.state !== 'down' && gap(o.position, me) < 14).map((o) => o.position).sort((a, b) => gap(a, me) - gap(b, me));
      const cop = cops[0] && gap(cops[0], me) < 5 ? cops.shift() : undefined;
      const others = [...cops, ...(S.pedestrians?.near(me.x, me.z, 8) ?? []).map((q) => q.position)];
      const shot = keepIn({ me, yaw: P.yaw, cop, others, level, clear }, ctx.camera?.aspect || 16 / 9, { frame, poseAt, length: LENGTH }, S.vehicles?.near(me.x, me.z, 8), P.position);
      if (!shot) return;
      const t0 = ctx.time, pose: CameraPose = { from: me, at: me };
      on = true;
      curtain(ctx, true);
      P.cameraShot(() => {
        if (on && ctx.time - t0 < 8) return shot(ctx.time - t0, pose);
        on = false; curtain(ctx, false);
        return null;
      }, { blend: 0 });
    } catch (e) { console.warn('[police] arrest camera', e); end(); }
  });
}
