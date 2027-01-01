import type { MotionExtension } from '../../motionfx/registry.ts';
import { homeClips } from './clips.ts';
import { homeHook } from './fit.ts';
import { timeHeld } from './items.ts';

const extension: MotionExtension = { clips: (library, rig) => { timeHeld(); return homeClips(library, rig); }, hook: homeHook };
export default extension;
