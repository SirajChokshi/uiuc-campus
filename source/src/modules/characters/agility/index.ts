import type { Assets } from '../../../core/assets.ts';
import { startupFor } from '../../../core/startup.ts';
import type { Animator } from '../motion.ts';
import { Rig } from '../rig.ts';
import { AgileClips, loadAgile } from './clips.ts';
import { AgilePoser } from './poser.ts';

let source: (() => void) | null = null;

export function prepareAgile(assets: Assets | null, joints: ArrayLike<number>) {
  const into = (AgileClips.now = new AgileClips());
  source = assets && (() => {
    startupFor(assets).done.then(() => loadAgile(assets, new Rig(joints), into)).catch((e) => console.warn('characters: agility', e));
  });
}

export function agileOf(joints: ArrayLike<number>, who: () => Animator) {
  const go = source; source = null; go?.();
  return new AgilePoser(joints, who);
}
