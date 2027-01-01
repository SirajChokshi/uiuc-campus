import type { Baked } from '../anims.ts';

const seated = (c: Baked) => !!c.clip.door || c.clip.name === 'drive';

export const crossesDoor = (was: Baked, next: Baked) => (!!was.clip.door || !!next.clip.door) && seated(was) !== seated(next);
