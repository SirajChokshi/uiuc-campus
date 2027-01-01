import type { Ctx } from '../../../core/types.ts';
import { CRITICAL } from '../roadlife/rules.ts';
import type { Car } from '../vehicle.ts';

const HURRIED = /race|chase|pursuit|dash|rush|sprint|trial|stoplight|stunt|paramedic|firefighter|escape/;
const FOOT = 25, CRUISER = 50;
const GRAB = 8;
const SHAKEN = 1.5;

const near = (a: { x: number; z: number }, b: { x: number; z: number }, r: number) => (a.x - b.x) ** 2 + (a.z - b.z) ** 2 < r * r;

let game: Ctx | null = null, wanted = false;
const isWanted = (ctx: Ctx) => (ctx.services?.police?.level ?? 0) > 0;
export const watchWanted = (ctx?: Ctx) => { if (ctx) game = ctx; wanted = !!game && isWanted(game); };

function timed(ctx: Ctx) {
  const A = ctx.services?.activities;
  if (!A?.active) return false;
  const o = A.objective;
  if (o?.timeLeft !== undefined && Number.isFinite(o.timeLeft)) return true;
  return !!A.holdsTravel && (HURRIED.test(A.active.kind) || !!o?.course);
}

function hunted(ctx: Ctx, v: Car) {
  const C = ctx.services?.police;
  if (!C || !(C.level > 0)) return 0;
  if ((C.arrest ?? 0) > 0.4) return 3;
  if ((C.arrest ?? 0) > 0 || C.status?.warn) return 2;
  const at = v.position;
  let k = 0;
  for (const o of C.officers ?? []) {
    if (o.state === 'down' || o.state === 'leave' || o.state === 'return' || !near(o.position, at, FOOT)) continue;
    if (near(o.position, at, GRAB)) return 2;
    k = 1;
  }
  if (!k) for (const u of C.units ?? []) if (u !== v && near(u.position, at, CRUISER)) return 1;
  return k;
}

export function pressed(ctx: Ctx, v: Car, before: boolean): boolean {
  if (before) watchWanted(ctx);
  if (v.owner === 'activities' || v.flooded || v.health < CRITICAL || timed(ctx)) return true;
  if (before) return wanted || ctx.time - v.lastCrash < SHAKEN;
  return hunted(ctx, v) > 0;
}

export const cameWanted = (ctx: Ctx) => (game === ctx ? wanted && isWanted(ctx) : (ctx.services?.police?.level ?? 0) > 1);

export function urgency(ctx: Ctx, v: Car, chased: boolean) {
  if (v.flooded || v.health <= 0) return 2;
  return hunted(ctx, v) || (v.health < CRITICAL || (chased && isWanted(ctx)) || timed(ctx) ? 1 : 0);
}
