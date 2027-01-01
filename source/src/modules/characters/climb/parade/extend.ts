import type { MotionExtension } from '../../motionfx/registry.ts';
import { paradeClips } from './clips.ts';
import { followHook } from './follow.ts';

export { PARADE_ITEMS, THROW, type ParadeItem } from './names.ts';
export { setParadeScore } from './holds.ts';
export { prepareParadeItems, releaseParadeItems, wearSnare, paradeItem, throwFrom, type ParadeKit } from './items.ts';

const extension: MotionExtension = { clips: paradeClips, hook: followHook };
export default extension;
