import type { Enclosed } from '../core/enclosure-view.ts';
import type { Ctx } from '../core/types.ts';
import type { Lane } from './api.ts';
import { portSight, type PortSight } from './portsight.ts';

const inlight = Object.values(import.meta.glob<{ hostWalls?(ctx: Ctx): { enclosed: Enclosed } }>('../modules/render/inlight-walls.ts', { eager: true }))[0];

let P: PortSight | null = null;

export const lane: Lane = {
  open(ctx) { P = portSight(ctx, inlight?.hostWalls?.(ctx).enclosed); },
  start() { P?.start(); },
  lateUpdate(dt) { P?.step(dt); },
};
