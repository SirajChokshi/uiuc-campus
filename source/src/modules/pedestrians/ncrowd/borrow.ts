import type { Appearance } from '../../characters/api.ts';
import { askedOf, become, keptLook, pedGender } from '../people-pdata9/persona.ts';
import type { Actor, ActorOptions } from '../actors/api.ts';
import type { Agent } from '../agent.ts';
import type { Ped, PedestriansService } from '../api.ts';
import type { Sim } from '../sim.ts';
import type { View } from '../view.ts';

export interface Borrowed { actor: Actor; look: Appearance }

declare module '../api.ts' {
  interface PedestriansService {
    borrow?(ped: Ped, opts?: ActorOptions): Borrowed | null;
  }
}

export function borrow(sim: Sim, view: View, svc: PedestriansService, ped: Ped, opts: ActorOptions = {}): Borrowed | null {
  const a = ped as Agent;
  if (a?.far >= 0) sim.far.promote(a, 2);
  if (!a?.look || !a.view || !sim.crowd.free(a) || !sim.crowd.mobile(a) || a.state !== 'walk' || a.group || a.goal || a.spot || a.jogger || a.mind?.errand || a.name) return null;
  if ((a.look.outfit !== 'casual' && a.look.outfit !== 'student') || a.look.occupation) return null;
  const look = keptLook(a), gender = pedGender(a), asked = askedOf(opts);
  if (asked && asked !== gender) return null;
  const actor = svc.spawnActor?.({ ...a.position }, a.yaw, { ...opts, gender, role: opts.role ?? look.role, appearance: look, indoor: false });
  const b = actor?.ped as Agent | undefined;
  if (!actor || !b) return null;
  if (Math.hypot(b.position.x - a.position.x, b.position.z - a.position.z) > 0.3) { actor.remove(); return null; }
  become(b, opts.role && opts.role !== look.role ? { ...look } : look, { gender, role: opts.role ?? look.role, name: b.name });
  b.position.y = a.position.y;
  b.velocity.x = a.velocity.x; b.velocity.z = a.velocity.z;
  b.speed = a.speed; b.anim = a.anim;
  view.handOver(a, b);
  sim.remove(a);
  return { actor, look: b.look };
}
