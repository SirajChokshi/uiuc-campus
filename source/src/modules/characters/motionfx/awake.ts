import type { Ctx } from '../../../core/types.ts';
import { surround } from '../climb/look/surround.ts';
import { listen } from '../express/cues.ts';
import { feelCrashes } from '../animseat/jolt.ts';
import { WORLD, type Happening, type V3 } from './controls.ts';
import type { Riding } from './rider.ts';

const riding: Riding = { kind: '', effort: 0, winded: false, cadence: 0, hopping: false, skid: 0, lean: 0, x: 0, y: 0, z: 0, speed: 0 };

function note(ctx: Ctx, x: number, y: number, z: number, reach: number, alarm: boolean, extra: Partial<Happening> = {}) {
  if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) return;
  if (extra.follow && !Number.isFinite(extra.follow.x)) extra.follow = undefined;
  const H = WORLD.happenings;
  if (H.length > 8) H.shift();
  H.push({ id: ++WORLD.count, x, y, z, until: ctx.time + (alarm ? 3 : 2.5), reach, alarm, ...extra });
}

export function awake(ctx: Ctx) {
  feelCrashes(ctx);
  listen(ctx);
  const around = surround(ctx);
  WORLD.refresh = () => { if (WORLD.time !== ctx.time) { notice(ctx); around(); } };
  WORLD.alive = true; WORLD.rich = ctx.config.quality !== 'low'; WORLD.happenings.length = 0; WORLD.hurt = null;
  const hero = (): V3 | undefined => ctx.services.player?.position;
  ctx.events.on('ped:say', (e) => note(ctx, e.x, e.y - 0.35, e.z, e.kind === 'chatter' ? 3.5 : e.kind === 'panic' ? 14 : 8, e.kind === 'panic' || e.kind === 'pain', { follow: e.ped?.position, up: e.ped?.position && e.y - 0.35 - e.ped.position.y }));
  ctx.events.on('ped:hit', (e) => {
    const from = e.vehicle?.position ?? (e.byPlayer ? hero() : undefined), at = e.ped?.position;
    if (at) note(ctx, at.x, at.y + 1.2, at.z, 16, true, { follow: at, hit: from ? { x: from.x, z: from.z, k: 0.8 } : undefined });
  });
  ctx.events.on('vehicle:crash', (e) => { if (e.force > 3) note(ctx, e.x, e.y + 0.8, e.z, 25, true); });
  ctx.events.on('vehicle:horn', (e) => { const p = e.vehicle?.position; if (p) note(ctx, p.x, p.y + 1.2, p.z, 15, false, { follow: p }); });
  ctx.events.on('player:damaged', (e) => {
    const P = ctx.services.player;
    if (!P?.character || P.vehicle || e.source === 'fall' || e.amount < 3) return;
    let from: V3 | null = null, best = 16;
    for (const o of ctx.services.police?.officers ?? []) { const d = Math.hypot(o.position.x - P.position.x, o.position.z - P.position.z); if (d < best) { best = d; from = o.position; } }
    from ??= { x: P.position.x - Math.sin(P.yaw), y: P.position.y, z: P.position.z - Math.cos(P.yaw) };
    WORLD.hurt = { x: from.x, z: from.z, k: Math.min(1, 0.35 + e.amount / 30) };
  });
}

function notice(ctx: Ctx) {
  WORLD.time = ctx.time;
  const P = ctx.services.player;
  WORLD.hero = P && !P.vehicle && P.mode !== 'drive' && P.mode !== 'ride' ? P.position : null;
  WORLD.scripted = P?.mode === 'locked';
  const r = ctx.services.vehicles?.ride, v = r?.vehicle;
  WORLD.riding = r && v && !r.fallen ? riding : null;
  if (r && v && WORLD.riding) {
    riding.kind = r.kind; riding.effort = r.effort; riding.winded = r.winded; riding.cadence = r.cadence; riding.hopping = r.hopping; riding.skid = r.skid; riding.lean = r.lean;
    riding.x = v.position.x; riding.y = v.position.y; riding.z = v.position.z; riding.speed = v.speed;
  }
  WORLD.heroSpeed = P ? Math.hypot(P.velocity.x, P.velocity.z) : 0;
  const H = WORLD.happenings;
  while (H.length && H[0].until < ctx.time) H.shift();
}
