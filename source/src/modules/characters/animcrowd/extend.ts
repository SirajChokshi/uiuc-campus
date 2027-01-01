import type { MotionExtension } from '../motionfx/registry.ts';
import { coverHook } from './rainpose.ts';

const ext: MotionExtension = { hook: coverHook };
export default ext;
