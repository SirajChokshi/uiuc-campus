import { wrapAngle, yawFromDir } from '../../../core/geo.ts';
import type { V3 } from '../../../core/physics.ts';
import type { ActorControl, Loan } from '../../pedestrians/actors/host.ts';
import type { Actor } from '../../pedestrians/api.ts';
import type { Beat } from '../carin/api.ts';

export function stepUp(a: Actor, way: V3 | readonly V3[], speed: number, stop: () => boolean): Beat | null {
  const ctl = (a.ped as { npc?: { actor?: ActorControl } } | undefined)?.npc?.actor;
  if (!ctl?.borrow) return null;
  const path: readonly V3[] = 'x' in way ? [way] : way;
  let len = 0, from: V3 = a.position;
  for (const q of path) { len += Math.hypot(q.x - from.x, q.z - from.z); from = q; }
  const most = 1.5 + len / speed * 1.5;
  a.stop(); a.play('idle');
  let loan: Loan | null = null, over = false, pace = 0, age = 0, i = 0;
  const end = () => { if (!over) { over = true; loan?.giveBack(); } };
  loan = ctl.borrow({
    ended() { over = true; },
    tick(dt) {
      if (!loan || dt <= 0) return;
      const b = loan.body, p = b.position;
      age += dt;
      let to = path[i], dx = to.x - p.x, dz = to.z - p.z, d = Math.hypot(dx, dz);
      while (i < path.length - 1 && d < 0.45) { to = path[++i]; dx = to.x - p.x; dz = to.z - p.z; d = Math.hypot(dx, dz); }
      const last = i === path.length - 1;
      if ((last && d < 0.08) || age > most || stop() || (age > 0.6 && b.speed < 0.2)) { end(); return; }
      const turn = wrapAngle(yawFromDir(dx, dz) - b.yaw), spin = 7 * dt;
      b.yaw = b.face = b.yaw + Math.max(-spin, Math.min(spin, turn));
      const want = Math.min(speed, last ? 0.6 + d * 2.2 : speed) * Math.max(0.3, 1 - Math.abs(turn) / 2.2);
      pace = Math.min(pace + 7 * dt, want);
      const v = Math.min(pace, d / dt);
      loan.move((dx / d) * v, (dz / d) * v, dt);
      b.anim = b.speed > 2.4 ? 'run' : 'walk';
    },
  });
  if (!loan) return null;
  loan.show('walk');
  return { dur: most + 0.5, until: () => over };
}
