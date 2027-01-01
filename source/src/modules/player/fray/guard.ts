import { Answer } from '../entry-counter/answer.ts';
import type { MakePart } from './api.ts';

export const guard: MakePart = (F) => new Answer(F);
