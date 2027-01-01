import type { Kind, KindDef } from './api.ts';
import { building } from './building/building.ts';
import { finale } from './chain/finale.ts';
import { rescue } from './rescue/rescue.ts';
import { triage } from './triage/triage.ts';
import { car, dumpster, tailgate } from './vehicle/vehicle.ts';

export const DEFS: Record<Kind, KindDef> = { building, car, dumpster, tailgate, rescue, triage, finale };
