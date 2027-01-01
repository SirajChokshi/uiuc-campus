import { Pace } from '../entry-defend/pace.ts';
import type { MakePart } from './api.ts';

export const pace: MakePart = (field) => new Pace(field);
