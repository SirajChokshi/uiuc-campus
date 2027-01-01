import type { XZ } from '../../../core/data.ts';
import { wrapAngle, yawFromDir } from '../../../core/geo.ts';
import type { Ctx } from '../../../core/types.ts';
import { dist } from '../graph.ts';
import type { Plan, Step } from '../plan.ts';

interface Arrived {
  plan: Plan; i: number;
  session?: { live: boolean; moving: boolean; data: Record<string, any>; teleport(at: XZ, yaw?: number, y?: number): Promise<void> };
}

export function opening(step: Step, data: Record<string, any> = {}): XZ | null {
  if (data.opening) return data.opening;
  if (data.explore) return data.explore.target ?? null;
  if (step.script?.hide?.()) return null;
  return step.npc?.at ?? step.at;
}

export function faceOpening(ctx: Ctx, r: Arrived) {
  const P = ctx.services.player, s = r.session, step = r.plan.steps[r.i], first = r.plan.steps[0];
  if (!s?.live || s.moving || !step || r.plan.vehicle || first.site) return;
  if (P.vehicle || P.mode !== 'foot' || P.cameraShotActive || ctx.services.interiors?.inside) return;
  const to = opening(step, s.data), here: XZ = [P.position.x, P.position.z];
  if (!to || dist(here, to) < 1.5) return;
  const yaw = yawFromDir(to[0] - here[0], to[1] - here[1]);
  if (Math.abs(wrapAngle(yaw - P.cameraYaw)) < 0.2) return;
  void s.teleport(here, yaw, P.position.y);
}
