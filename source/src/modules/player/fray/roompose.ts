import type { Layer } from '../brawl/layers.ts';
import { jostle } from '../entry-recoil/collide.ts';
import { press } from '../entry-recoil/cramped.ts';

export const roomPose: Layer = (r, f) => { press(r, f); jostle(r, f); };
