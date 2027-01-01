import { bold, timid, wary, wasStaged } from '../entry-after/scene.ts';
import type { After, Beat } from './api.ts';
import { coverTheftOff } from '../peaceful-cover/off.ts';

export function* aftermath(k: After): Generator<Beat> {
  if (coverTheftOff()) return;
  const staged = wasStaged(k.v), temper = k.plan.temper;
  switch (temper) {
    case 'timid': yield* timid(k, staged); return;
    case 'wary': yield* wary(k, staged); return;
    case 'bold': yield* bold(k, staged); return;
    default: { const never: never = temper; void never; yield* k.plan.angry ? k.confront() : k.resign(); }
  }
}
