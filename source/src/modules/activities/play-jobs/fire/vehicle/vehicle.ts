import type { KindDef } from '../api.ts';
import { CAR_VARIANTS, planCar } from './cars.ts';
import { DUMPSTER_VARIANTS, planDumpster } from './dumpsters.ts';
import { live } from './live.ts';
import { planTailgate, TAILGATE_VARIANTS } from './tailgates.ts';

export const car: KindDef = { kind: 'car', variants: CAR_VARIANTS, plan: planCar, live };
export const dumpster: KindDef = { kind: 'dumpster', variants: DUMPSTER_VARIANTS, plan: planDumpster, live };
export const tailgate: KindDef = { kind: 'tailgate', variants: TAILGATE_VARIANTS, plan: planTailgate, live };
