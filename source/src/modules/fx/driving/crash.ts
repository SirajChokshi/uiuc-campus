import { mayVent } from '../fire/bikes/index.ts';
import type { V3 } from '../../../core/physics.ts';
import type { Vehicle } from '../../vehicles/api.ts';
import { debris as torn } from '../../vehicles/wreck/debris/link.ts';
import type { Effects, RGB } from '../effects.ts';
import { carry, fragments } from '../ngarage/debris.ts';
import { metalHaze } from '../nport2/haze.ts';
import type { Surface } from '../ground.ts';
import { CHIP } from '../pool.ts';
import { crashWall } from '../nbridge1/wallmarks.ts';
import type { Fx } from '../system.ts';
import { obstacleAt } from './contact.ts';
import { METAL, matterOf, type Matter } from './model.ts';

const TRIM: RGB = [0.07, 0.07, 0.075], GLASS: RGB = [0.32, 0.4, 0.42], RED: RGB = [0.55, 0.03, 0.02];

export function matterAt(s: Fx, from: V3, at: V3): Matter {
  const tag = obstacleAt(s.ctx.physics, from, at);
  return matterOfTag(s, tag?.kind, tag?.id);
}
export function matterOfTag(s: Fx, kind?: string, id?: string): Matter {
  const b = kind === 'building' && id ? s.ctx.geo.buildings?.get(id) : undefined;
  return matterOf(kind, b?.facade?.material);
}

export function shed(fx: Effects, m: Matter, x: number, y: number, z: number, floor: number, count: number, vx: number, vz: number, power: number) {
  const n = fx.n(count);
  if (m.leafy) { if (n) fx.emit('leaves', { x, y, z }, { count: n, radius: 0.4, floor, palette: [m.chips] }); return; }
  fx.spawned.debris += n;
  for (let i = 0; i < n; i++) {
    const c = fx.chip(x, y, z, floor, CHIP.chunk, m.chips, fx.r(0.018, 0.045));
    c.vel(vx + fx.sym(power), fx.r(0.2, 1) * power, vz + fx.sym(power)); c.rest = fx.r(2, 5);
    fx.chips.spawn(c);
  }
}

function shards(fx: Effects, x: number, y: number, z: number, floor: number, count: number, vx: number, vz: number, power: number, tint: RGB) {
  const n = fx.n(count);
  fx.spawned.debris += n;
  for (let i = 0; i < n; i++) {
    const c = fx.chip(x + fx.sym(0.15), y + fx.sym(0.1), z + fx.sym(0.15), floor, CHIP.shard, tint, fx.r(0.014, 0.032));
    c.vel(vx + fx.sym(power * 0.7), fx.r(-0.1, 0.4) * power, vz + fx.sym(power * 0.7)); c.bounce = 0.25; c.rest = fx.r(8, 14);
    fx.chips.spawn(c);
  }
}

function glints(fx: Effects, at: V3, floor: number, count: number, sx: number, sz: number, sev: number, c: { x: number; z: number }) {
  const n = fx.n(count * 0.25);
  fx.spawned.debris += n;
  for (let i = 0; i < n; i++) {
    const q = fx.chip(at.x + fx.sym(0.2), Math.max(floor + 0.25, at.y + fx.sym(0.15)), at.z + fx.sym(0.2), floor, CHIP.shard, GLASS, fx.r(0.015, 0.03));
    const sp = fx.r(0.5, 2.6) * (0.7 + sev * 0.6), k = fx.r(0.4, 1.2);
    q.vel(c.x * k + sx * sp + fx.sym(0.8), fx.r(0, 1.6) * (0.6 + sev * 0.5), c.z * k + sz * sp + fx.sym(0.8));
    q.bounce = 0.25; q.rest = fx.r(8, 14);
    fx.chips.spawn(q);
  }
}

export interface Crash { v: Vehicle; other?: Vehicle; paint?: RGB; at: V3; sev: number;   ox: number; oz: number;   vx: number; vz: number;   ovx?: number; ovz?: number;   surf?: Surface; floor: number }

export function crashFx(s: Fx, crash: Crash) {
  const { v, other, paint, at, sev, ox, oz, vx, vz, floor } = crash;
  const { fx } = s, light = v.kind === 'bike' || v.kind === 'scooter', k = fx.density * (light ? 0.4 : 1);
  const m = other ? METAL : matterAt(s, v.position, at);
  crashWall(s, crash, m);
  const fwX = -Math.sin(v.yaw), fwZ = -Math.cos(v.yaw), rx = -fwZ, rz = fwX;
  const dx = at.x - v.position.x, dz = at.z - v.position.z;
  const along = (dx * fwX + dz * fwZ) / (v.size.z / 2), across = (dx * rx + dz * rz) / (v.size.x / 2);
  const end = Math.abs(along) > 0.75, half = light ? 0.3 : end ? v.size.x * 0.45 : 0.7;
  const slide = vz * ox - vx * oz, vel = { x: -oz * slide * 0.5, y: 0, z: ox * slide * 0.5 };
  const sparks = !s.claimed('sparks', at) && m.sparks > 0, debris = sev > 0.1 && !s.claimed('debris', at), bare = metalHaze(s, m, crash, half, k), dust = !bare && sev > 0.25 && !s.claimed('dust', at);
  const palette = paint ? [paint, paint, TRIM] : [TRIM], on = carry(v, other, ox, oz, vx, vz), T = light ? null : torn(), own = !!T && (!T.threw || T.threw(v) || (!!other && T.threw(other)));

  for (const f of [1, -1]) {
    const sx = -oz * f, sz = ox * f, side = { x: at.x + sx * half - ox * 0.1, y: at.y, z: at.z + sz * half - oz * 0.1 };
    const bias = Math.min(1.6, Math.max(0.35, 1 + (slide * f) / 10));
    if (sparks) fx.emit('sparks', side, { count: Math.ceil((8 + sev * 34) * k * bias * m.sparks), dir: { x: sx - ox * 0.5, y: 0.6, z: sz - oz * 0.5 }, power: 0.8 + sev * 0.5, velocity: vel, floor });
    if (debris && own) glints(fx, side, floor, (2 + sev * 8) * k * bias, sx, sz, sev, on);
    else if (debris) fragments(fx, side, floor, (2 + sev * 8) * k * bias, sx, sz, sev, on, paint);
    if (dust) fx.emit('dust', { x: side.x, y: floor + 0.3, z: side.z }, { count: fx.n((3 + sev * 7) * k * m.dust), dir: { x: sx - ox * 0.3, y: 0.35, z: sz - oz * 0.3 }, scale: 0.7 + sev * 0.7, rgb: m.haze, alpha: 0.85, velocity: vel, floor });
  }
  if (!bare && sev > 0.4 && (!light || mayVent(s.ctx, v)) && !s.claimed('smoke', at)) fx.emit('smoke', { x: at.x - ox * 0.3, y: at.y, z: at.z - oz * 0.3 }, { count: fx.n(sev * 6 * k), scale: 0.6, alpha: 0.6, rgb: [0.4, 0.4, 0.4], radius: 0.6, linger: 0.5, velocity: vel, floor });
  if (!debris) return;
  if (!other || light) shed(fx, m, at.x - ox * 0.2, at.y, at.z - oz * 0.2, floor, (3 + sev * 10) * k, on.x, on.z, 1 + sev * 1.2);
  if (light) return;

  const bx = on.x, bz = on.z;
  if (end) {
    for (const sd of [-1, 1]) {
      if (sev < 0.3 && sd * across < -0.3) continue;
      const off = (sd * 0.7 - across) * v.size.x * 0.5;
      shards(fx, at.x + rx * off, floor + Math.min(v.size.y * 0.5, 1), at.z + rz * off, floor, (4 + sev * 11) * k, bx + rx * sd * 1.2, bz + rz * sd * 1.2, 1 + sev * 2, along < 0 ? RED : GLASS);
    }
  } else if (sev > 0.35) shards(fx, at.x, floor + v.size.y * 0.75, at.z, floor, (8 + sev * 16) * k, bx + ox * 0.5, bz + oz * 0.5, 1.5 + sev * 1.5, GLASS);

  if (sev > 0.3 && !own) {
    const n = fx.n((2 + sev * 5) * k);
    fx.spawned.debris += n;
    for (let i = 0; i < n; i++) {
      const f = fx.rand() < 0.5 ? -1 : 1, sp = fx.r(0.8, 2.2) * (0.7 + sev * 0.6);
      const c = fx.chip(at.x - ox * 0.3, at.y, at.z - oz * 0.3, floor, CHIP.panel, fx.pick(palette), fx.r(0.04, 0.075));
      c.vel(bx - oz * f * sp, fx.r(0.4, 1.4), bz + ox * f * sp); c.rest = fx.r(10, 16);
      fx.chips.spawn(c);
    }
  }
  if (sev > 0.7) s.decal('oil', { x: at.x - ox * 0.6, y: floor, z: at.z - oz * 0.6 }, { size: 0.8 + sev * 0.6, opacity: 0.5 });
}
