import type { Crowd } from '../reactions/crowd.ts';
import { make as clear } from './clear/index.ts';
import { freeOn, installLife, lifeOf } from './hub.ts';
import { make as paths } from './paths/index.ts';

if (typeof document !== 'undefined') installLife([paths, clear]);

export const keepFree = (c: Crowd, dt: number) => freeOn(c, dt);
export { lifeOf };
