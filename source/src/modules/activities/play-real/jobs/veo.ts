import type { XZ } from '../../../../core/data.ts';
import type { Appearance, Character } from '../../../characters/api.ts';
import type { Session } from '../../packs.ts';
import { stamp } from '../../play-story/people.ts';
import { enrolled, enrol, held, xz } from './enrol.ts';

interface Body { ch: Character; at: XZ; yaw: number; goal?: XZ; pace: number; go(to: XZ, pace: number): void }
interface Errand { phase: string; robin?: Body }

export function veoPerson<T extends Body>(s: Session, errand: Errand, e: T, look: Appearance, robin: boolean, replay: () => void): T {
  const home: XZ = [e.at[0], e.at[1]];
  let back: XZ | undefined;
  enrol(s.ctx, e.ch, {
    role: robin ? 'client' : 'host', name: robin ? 'Robin' : undefined, look: stamp(e.ch.appearance ?? look, robin ? { name: 'Robin', role: 'rider' } : { role: 'host' }), activity: s.activity ?? null,
    touchable: () => (robin ? errand.phase === 'ride' || errand.phase === 'leave' : errand.phase !== 'give'),
    resume: (at, yaw) => {
      e.at = xz(at); e.yaw = yaw;
      replay();
      if (e.goal && e.goal !== back) e.go(e.goal, e.pace);
      else if (robin && errand.phase === 'ride' && Math.hypot(e.at[0] - home[0], e.at[1] - home[1]) > 1.5) e.go((back = [home[0], home[1]]), 1.8);
    },
  });
  return e;
}

export function veoFree(errand: Errand) {
  const r = errand.robin;
  if (!r || !held(r.ch)) return;
  if (errand.phase === 'stop' || errand.phase === 'take') enrolled(r.ch)?.resume();
  else { const p = enrolled(r.ch)!; r.at = xz(p.position); r.yaw = p.yaw; }
}
