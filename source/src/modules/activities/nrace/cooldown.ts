import type { Ctx } from '../../../core/types.ts';
import type { Vehicle } from '../../vehicles/api.ts';
import { clearArea, type Cleared } from '../play-world/hooks.ts';
import { questWorld } from '../play-world/index.ts';

export const FROM = 22, CALM = 12, EASY = 18;
const MOST = 6, AFTER = 1.5;

export function ceiling(v0: number, age: number, pushing: boolean) {
  const floor = pushing ? EASY : CALM;
  const rate = Math.min(16, Math.max(8, (v0 - CALM) / 3));
  return Math.max(floor, v0 - rate * age);
}

interface Cooling { ctx: Ctx; car: Vehicle; v0: number; cap: number; age: number; left: number; hp: number; body: number; calm: boolean; scan: number; off: () => void; way?: Cleared }
let now: Cooling | null = null;

function spare(c: Cooling) {
  const st = c.ctx.state, P = c.ctx.services.player;
  if (c.car.health < c.body) c.car.health = c.body;
  if (st.health > 0 && st.health < c.hp) P.heal(c.hp - st.health);
}

function clearAhead(c: Cooling): Cleared {
  const v = c.car, fx = -Math.sin(v.yaw), fz = -Math.cos(v.yaw), reach = Math.min(160, 40 + v.speed * 3), w = questWorld(c.ctx);
  return clearArea(c.ctx, { path: [[v.position.x, v.position.z], [v.position.x + fx * reach, v.position.z + fz * reach]], r: 12 }, { traffic: 'closed', buses: false }, (p, r) => w.seen(p, r));
}

export function watchCooldown(ctx: Ctx) {
  ctx.events.on('activity:start', () => endCooldown());
  ctx.events.on('activity:end', (e) => { if (e.activity.kind === 'street_race') coolDown(ctx); });
}

export function coolDown(ctx: Ctx) {
  endCooldown();
  const S = ctx.services, car = S.player.vehicle;
  if (!car || car.speed < FROM || S.player.dead) return;
  const c: Cooling = { ctx, car, v0: car.speed, cap: car.speed, age: 0, left: AFTER, hp: ctx.state.health, body: car.health, calm: false, scan: 0, off: () => {} };
  c.off = ctx.events.on('vehicle:crash', (e) => { if (e.vehicle === car || e.other === car) spare(c); });
  const police = S.police;
  if (police && !police.suspended && !police.level) { police.suspended = true; c.calm = true; }
  now = c;
}

export function endCooldown() {
  if (!now) return;
  const police = now.ctx.services.police;
  now.off(); now.way?.off();
  if (now.calm && police?.suspended) police.suspended = false;
  now = null;
}
export const cooling = () => !!now;

export function tickCooldown(dt: number) {
  const c = now;
  if (!c || dt <= 0) return;
  const { ctx, car } = c, S = ctx.services;
  if (S.player.vehicle !== car || S.player.dead || S.activities?.active) { endCooldown(); return; }
  c.age += dt;
  spare(c);
  c.hp = ctx.state.health; c.body = car.health;
  const pushing = ctx.input.held('forward'), floor = pushing ? EASY : CALM;
  const b = car.body;
  if (c.cap > floor && c.age < MOST && b?.isValid() && b.isDynamic()) {
    c.cap = Math.min(c.cap, Math.max(car.speed, floor), ceiling(c.v0, c.age, pushing));
    const l = b.linvel(), sp = Math.hypot(l.x, l.z);
    if (sp > c.cap && !car.handling?.airborne) {
      const k = c.cap / sp;
      b.setLinvel({ x: l.x * k, y: l.y, z: l.z * k }, true);
    }
    if (car.speed <= floor + 0.5) c.cap = 0;
    if (c.age < 1.5 && (c.scan -= dt) <= 0) { c.scan = 0.25; if (c.way) c.way.tend?.(); else c.way = clearAhead(c); }
    return;
  }
  c.cap = 0;
  if ((c.left -= dt) <= 0) endCooldown();
}
