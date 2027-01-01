import type { Area } from '../../../core/data.ts';
import { FACTS } from '../../world/infra/construction/facts.ts';

export const atWork = (a: Pick<Area, 'id'>) => FACTS[a.id]?.stage !== 'none';
