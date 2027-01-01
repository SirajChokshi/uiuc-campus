import { RULES } from '../glass.ts';
import { carryGlass } from './carried.ts';

export const followGlass = (e: { id: string; extra?: Record<string, unknown> }) => carryGlass(RULES, e);
