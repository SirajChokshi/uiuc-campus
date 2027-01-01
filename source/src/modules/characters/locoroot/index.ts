import type { Assets } from '../../../core/assets.ts';
import { startupFor } from '../../../core/startup.ts';
import { Rig } from '../rig.ts';
import { offerMoves } from './intent.ts';
import { Library } from './library.ts';
import { loadMoves } from './load.ts';

export function prepareMoves(assets: Assets | null, joints: ArrayLike<number>) {
  Library.now = new Library();
  offerMoves(assets && (() => {
    startupFor(assets).done.then(() => loadMoves(assets, new Rig(joints))).then((L) => { Library.now = L; }).catch((e) => console.warn('characters: locomotion', e));
  }));
}
