import type { Body } from '../body.ts';

interface Walker {
  body: Body; vehicle: unknown; dead: boolean; bail: unknown; knocked: number; carryOn: number;
  wishSpeed: number; strafe: number; jumpBuffer: number; sprintLatch: boolean; pace: number;
  jumps: { winding: boolean; release(): void };
  cam: { outdoorView: { step: { reset(): void } } };
}

export function dropIntent(player: object, on: boolean) {
  const P = player as Walker;
  P.wishSpeed = P.strafe = P.jumpBuffer = 0;
  P.sprintLatch = false;
  P.cam.outdoorView.step.reset();
  if (!on) return;
  if (P.jumps.winding) P.jumps.release();
  P.body.descent.drop();
}

export function standStill(player: object) {
  const P = player as Walker;
  if (P.vehicle || P.dead || P.bail || P.knocked > 0 || P.carryOn > 0) return;
  P.jumpBuffer = P.pace = 0;
  P.body.vel.x = P.body.vel.z = 0;
}
