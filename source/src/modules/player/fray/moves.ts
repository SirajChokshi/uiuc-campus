import { choosing } from '../entry-feel/moves.ts';
import type { MakePart } from './api.ts';

export const moves: MakePart = (field) => choosing(field);
