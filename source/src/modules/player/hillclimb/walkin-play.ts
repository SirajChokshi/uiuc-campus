import { Hooks } from '../../../core/hillclimb/walkin-hooks.ts';
import { onWay, wayIn, type Way } from '../../../core/hillclimb/walkin-way.ts';
import type { V3 } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import '../../skate/api.ts';

export interface Crosser { lead: number; startLead(dir: number): void }
interface Footwork { gone: number; leave(): boolean; off(guarding: boolean, k: number, d: number, moving: boolean, sprint: boolean, dt: number): boolean }
interface Walker {
  position: V3;
  body?: { free(x: number, y: number, z: number): boolean };
  melee?: { feet?: Footwork };
  unstick?(): void;
}

const CLEAR = 0.3;

export function ownSide(w: Way, p: V3) {
  return w.side !== undefined && onWay(w, p.x, p.z).t * w.side > CLEAR;
}

export function freeWalker(ctx: Ctx, core: Crosser) {
  const P = ctx.services.player as unknown as Walker;
  const H = new Hooks();

  const stepOff = () => { const K = ctx.services.skate; if (K?.riding) K.dismount?.({ stop: true }); };

  const hookFight = () => {
    const F = P.melee?.feet;
    if (H.on || !F || typeof F.leave !== 'function' || typeof F.off !== 'function') return;
    const off = F.off.bind(F);
    H.put(F, 'off', (guarding, k, d, moving, sprint, dt) => {
      if (!core.lead) return off(guarding, k, d, moving, sprint, dt);
      return guarding || F.gone < 0 ? F.leave() : true;
    });
  };

  const start = core.startLead.bind(core);
  core.startLead = (dir) => {
    stepOff();
    hookFight();
    start(dir);
  };

  const unstick = P.unstick?.bind(P);
  if (unstick) P.unstick = () => {
    const w = ctx.physics && wayIn(ctx.physics), x = P.position.x, z = P.position.z;
    unstick();
    const p = P.position;
    if (!w || Math.hypot(p.x - x, p.z - z) < 0.05) return;
    core.lead = 0;
    if (w.held && ownSide(w, p) && P.body?.free(p.x, p.y, p.z)) w.held = false;
  };

  return {
    update() { if (core.lead) stepOff(); },
    rest() { H.off(); },
  };
}
