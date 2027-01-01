import type { MotionExtension } from '../motionfx/registry.ts';
import { looseHook } from './loose.ts';

export default { hook: looseHook } satisfies MotionExtension;
