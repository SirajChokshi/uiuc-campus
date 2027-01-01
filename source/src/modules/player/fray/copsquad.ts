import { squad } from '../entry-after/squad.ts';
import type { MakePart } from './api.ts';

export const copSquad: MakePart = (field) => squad(field);
