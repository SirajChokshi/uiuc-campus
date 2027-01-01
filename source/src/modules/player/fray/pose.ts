import { slump } from '../entry-room/slump.ts';
import type { Layer } from '../brawl/layers.ts';
import { movesPose } from './movespose.ts';
import { stylesPose } from './stylespose.ts';
import { weightPose } from './weightpose.ts';
import { clinchPose } from './clinchpose.ts';
import { copPose } from './coppose.ts';
import { gangPose } from './gangpose.ts';
import { roomPose } from './roompose.ts';

export const frayLayer: Layer = (r, f) => { copPose(r, f); gangPose(r, f); roomPose(r, f); movesPose(r, f); stylesPose(r, f); weightPose(r, f); clinchPose(r, f); slump(r, f); };
