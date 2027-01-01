import type { Ctx } from '../../../core/types.ts';
import { allows } from '../../../core/peaceful.ts';

export const skyHolders = (S: Ctx['services']): Ctx['services'] => (allows('police') ? S : ({ ...S, police: undefined } as unknown as Ctx['services']));
