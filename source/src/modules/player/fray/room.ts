import { Indoor } from '../entry-room/indoor.ts';
import type { MakePart } from './api.ts';

export const room: MakePart = (field) => new Indoor(field);
