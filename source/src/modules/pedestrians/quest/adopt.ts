import type { Actor, ActorOptions } from '../actors/api.ts';
import { adopted } from '../people-pdata9/members.ts';
import { become, keptLook, pedGender } from '../people-pdata9/persona.ts';
import type { Agent } from '../agent.ts';
import type { PedestriansService } from '../api.ts';
import { brawling } from '../melee/brawls.ts';
import { walkEdge } from '../network.ts';
import type { Sim } from '../sim.ts';
import type { Adopted } from './api.ts';

const FREE = new Set(['idle', 'walk', 'follow', 'lead', 'wait']);

function carry(from: Agent, to: Agent, hand: (a: Agent, b: Agent) => void) {
  become(to, keptLook(from), { gender: pedGender(from), role: from.look.role, name: to.name });
  to.position.x = from.position.x; to.position.y = from.position.y; to.position.z = from.position.z;
  to.velocity.x = from.velocity.x; to.velocity.z = from.velocity.z;
  to.yaw = to.face = from.yaw; to.speed = from.speed;
  if (from.speed > 0.3) to.anim = from.anim;
  hand(from, to);
}

export function adopt(sim: Sim, svc: PedestriansService, actor: Actor, hand: (a: Agent, b: Agent) => void): Adopted | null {
  const a = actor?.ped as Agent | undefined, n = a?.npc, ctl = n?.actor;
  if (!a?.alive || !n || !ctl || n.indoor || n.hidden || ctl.hidden || actor.vehicle || !FREE.has(actor.state ?? 'idle')) return null;
  if (sim.focus.inside) return null;
  const { x, z } = a.position;
  if (!sim.net.nearest(x, z, 40, walkEdge)) return null;
  const opts: ActorOptions = { ...((ctl as unknown as { opts?: ActorOptions }).opts ?? n.opts), appearance: keptLook(a), gender: pedGender(a), role: a.look.role, indoor: false, unseen: false, anim: undefined };
  const host = sim.crowd.host, b = host.make(x, z, 'home', sim.demand.mix(x, z));
  b.pace = 1.3 + (b.id % 5) * 0.05;
  carry(a, b, hand);
  adopted.add(b);
  actor.remove();
  b.state = 'walk'; b.timer = 60;
  host.rejoin(b);
  if (b.alive && b.edge && b.edge.kind !== 'crossing') {
    const e = b.edge, q = e.line.sample(b.dir > 0 ? b.s : e.len - b.s), f = sim.focus, d = Math.hypot(x - f.x, z - f.z);
    const away = d > 0.5 && d < 30 ? ((q.dx * (x - f.x) + q.dz * (z - f.z)) / d) * b.dir : 0;
    const on = Math.abs(away) > 0.3 ? away : -(q.dx * Math.sin(b.yaw) + q.dz * Math.cos(b.yaw)) * b.dir;
    if (on < -0.3) { const g = b.goal; host.setEdge(b, e, -b.dir, e.len - b.s); b.goal = g; }
  }
  let back = false;
  return {
    ped: b,
    release() {
      if (back || !b.alive || brawling(b) || b.state === 'down' || b.state === 'hit' || b.passage) return null;
      if (b.far >= 0) sim.far.promote(b, 2);
      const again = svc.spawnActor?.({ ...b.position }, b.yaw, { ...opts, gender: pedGender(b), appearance: keptLook(b) }), c = again?.ped as Agent | undefined;
      if (!again || !c) return null;
      back = true;
      carry(b, c, hand);
      sim.remove(b);
      return again;
    },
  };
}
