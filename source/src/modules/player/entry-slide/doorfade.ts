import type { Baked } from '../../characters/anims.ts';
import { crossesDoor } from '../../characters/animcarin/handoff.ts';

export const restartsFade = (hero: boolean, from: Baked, next: Baked) => hero && !!next.clip.door && crossesDoor(from, next);
