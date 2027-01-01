import { yawFromDir } from '../../../core/geo.ts';
import type { Loan } from '../actors/host.ts';
import type { Agent } from '../agent.ts';
import type { Sim } from '../sim.ts';

const PACE = 2.2;
const busy = new WeakSet<object>();

export function makeWay(sim: Sim, ped: unknown, x: number, z: number, x2: number, z2: number, clear: () => boolean) {
  const a = ped as Agent, p = a.position, obs = sim.obs;
  if (!p || !('npc' in a)) return false;
  if (busy.has(a)) return true;
  if (a.passage || a.mind?.rider === 'on') return false;
  let tx = x, tz = z;
  if (!obs.free(x, z, 0.3) || !obs.clearLine(p.x, p.z, x, z, 0.2)) {
    if (!obs.free(x2, z2, 0.3) || !obs.clearLine(p.x, p.z, x2, z2, 0.2)) return false;
    tx = x2; tz = z2;
  }
  if (!a.npc) {
    const c = sim.crowd;
    if (a.reaction === 'aside') return true;
    if (a.state === 'sit' || a.state === 'dodge' || !c.mobile(a)) return false;
    const act = c.start(a, 'aside', 2.5, 'idle');
    if (!act) return false;
    c.walk(a, act, { x: tx, z: tz }, PACE);
    return true;
  }
  const actor = a.npc.actor;
  if (!actor) return false;
  const hx = p.x, hz = p.z;
  let t = 0, back = false, loan: Loan | null = null;
  loan = actor.borrow?.({
    suspend: true,
    ended: () => { busy.delete(a); loan = null; },
    tick: (dt) => {
      if (!loan) return;
      t += dt;
      const gx = back ? hx : tx, gz = back ? hz : tz, dx = gx - p.x, dz = gz - p.z, d = Math.hypot(dx, dz);
      if (d > 0.2) {
        const s = Math.min(PACE, d / dt);
        a.anim = 'walk';
        a.yaw = a.face = yawFromDir(dx / d, dz / d);
        loan.show('walk');
        loan.move((dx / d) * s, (dz / d) * s, dt);
        if (t > 12) loan.giveBack();
        return;
      }
      if (back || t > 12) { loan.giveBack(); return; }
      a.anim = 'idle';
      loan.show('idle');
      loan.move(0, 0, dt);
      if (t > 3 && clear()) { back = true; t = 0; }
      else if (t > 20) loan.giveBack();
    },
  }) ?? null;
  if (!loan) return false;
  busy.add(a);
  return true;
}
