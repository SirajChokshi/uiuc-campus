import { Brink } from '../entry-room/brink.ts';
import type { MakePart } from './api.ts';

export const brink: MakePart = (field) => new Brink(field);
