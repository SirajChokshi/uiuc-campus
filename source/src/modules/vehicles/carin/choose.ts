import type { V3 } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import type { Vehicle } from '../api.ts';
import { nearSide } from '../entry-hands/small.ts';
import { pickWay } from '../entry-choose/pick.ts';
import type { WayIn } from './api.ts';
import { coverMayWalk } from '../peaceful-cover/wheel.ts';

export function chooseWay(ctx: Ctx, v: Vehicle, from: V3): WayIn | null { return coverMayWalk(v) ? nearSide(v, from) ?? pickWay(ctx, v, from) : null; }
