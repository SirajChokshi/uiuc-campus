import './api.ts';
import type { Ctx } from '../../../core/types.ts';
import type { RunAccess } from './api.ts';
import type { Part } from './contract.ts';
import { Registry } from './registry.ts';
import { install as bump } from './bump/index.ts';
import { install as cast } from './cast/index.ts';
import { install as justice } from './justice/index.ts';
import { install as jobs } from './jobs/index.ts';
import { install as melee } from './melee/index.ts';
import { install as props } from './props/index.ts';
import { install as story } from './story/index.ts';
import { install as sweep } from './sweep/index.ts';
import { install as indoor } from './hard-play-indoor/index.ts';
import { install as traffic } from './traffic/index.ts';

const safely = <T>(f: () => T): T | undefined => { try { return f(); } catch (e) { console.warn('[real]', e); return undefined; } };

export function installReal(ctx: Ctx, run: RunAccess): Required<Part> {
  if (!ctx.events?.on || !ctx.services?.player || !ctx.scene) return { update() {}, lateUpdate() {} };
  const reg = new Registry(ctx, run);
  ctx.services.real = reg;
  const parts = [cast, story, jobs, sweep, justice, melee, traffic, props, bump, indoor].map((i) => safely(() => i(ctx, reg))).filter((p): p is Part => !!p);
  return {
    update(dt) { reg.update(dt); for (const p of parts) safely(() => p.update?.(dt)); },
    lateUpdate(dt) { for (const p of parts) safely(() => p.lateUpdate?.(dt)); reg.lateUpdate(dt); },
  };
}
