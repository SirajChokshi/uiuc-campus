import { forget, record, take, takenBy } from '../entry-recoil/heft.ts';
import type { MakePart } from './api.ts';

export const weight: MakePart = (field) => {
  let countered = false;
  const away = (p: { x: number; z: number }): [number, number] => {
    const me = field.player.position, dx = p.x - me.x, dz = p.z - me.z, d = Math.hypot(dx, dz) || 1;
    return [dx / d, dz / d];
  };
  return {
    hit(_f, m, o, next) {
      const r = next(m, o);
      countered = o.counter;
      return r;
    },
    struck(f, m, r) {
      const pose = f.doll.pose, counter = countered;
      countered = false;
      if (!pose) return;
      forget(pose);
      if (f.timid || r.outcome === 'blocked') return;
      const [dx, dz] = away(f.position), fall = r.outcome === 'ko' ? 'ko' : r.outcome === 'knockdown' ? 'down' : '';
      const back = pose.clip === 'knockdown_back' && !pose.info('knockdown_back').timing;
      take(pose, record(m, dx, dz, () => f.body.yaw, { counter, fall, lands: f.lands ?? (back ? 0.32 : 0.48) }));
    },
    reel(f, m, r) {
      const pose = field.pose, [dx, dz] = away(f.position);
      if (pose) take(pose, record(m, -dx, -dz, () => field.player.yaw));
      return r;
    },
    tick() {
      const pose = field.pose;
      if (pose && !pose.clip && takenBy(pose)) forget(pose);
    },
  };
};
