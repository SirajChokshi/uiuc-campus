import type { MotionExtension } from '../motionfx/registry.ts';
import { rearPose, stepClip } from './pose.ts';

export default { clips: [stepClip], hook: () => rearPose } satisfies MotionExtension;
