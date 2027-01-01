import type { Assets } from '../../../core/assets.ts';
import { startupFor } from '../../../core/startup.ts';
import type { Animator } from '../motion.ts';
import { Rig } from '../rig.ts';
import { Library } from './library.ts';
import { loadCrossings } from './load.ts';
import { Poser } from './poser.ts';

let source: (() => void) | null = null;

export function prepareCrossings(assets: Assets | null, joints: ArrayLike<number>) {
  Library.now = new Library();
  source = assets && (() => {
    startupFor(assets).done.then(() => loadCrossings(assets, new Rig(joints))).then((L) => { Library.now = L; }).catch((e) => console.warn('characters: crossings', e));
  });
}

export function crossingsOf(joints: ArrayLike<number>, who: () => Animator) {
  const go = source; source = null; go?.();
  return new Poser(joints, who);
}
