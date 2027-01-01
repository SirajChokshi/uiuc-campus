import type { Live } from '../scene.ts';

export function tailOn(l: Live, dt: number) {
  if (l.phase !== 'tail' || l.chase || l.foot || !l.view.suspicion) return false;
  l.tick(dt);
  return true;
}

export const holdsNext = (driving: boolean, grace: number) => !driving && grace > 0;
