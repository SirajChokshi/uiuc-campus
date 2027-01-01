import type { MotionExtension } from '../motionfx/registry.ts';
import { carryIn, learnCarry } from './carry.ts';

export default {
  clips(library, rig) { learnCarry(library, rig); return []; },
  hook: () => (r, f) => carryIn(f.animator, r, f.dt, f.x, f.z),
} satisfies MotionExtension;
