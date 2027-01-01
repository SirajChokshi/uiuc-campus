import type { Plan, PRoom } from '../plan.ts';
import { fittedOf } from './beside-plan.ts';

export const namedTower = (p: Plan, r: PRoom) => r.kind === 'stairs' && !!r.src.name?.trim() && !!fittedOf(p.floor);
