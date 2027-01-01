import { PINS } from './pins.ts';
import { SEGMENTS } from './segments.ts';

const rebuilt = new Set(SEGMENTS.filter((s) => PINS[s.key] === 'lowered').flatMap((s) => s.ways));

export const creekOwns = (id: string | undefined) => !!id && rebuilt.has(id);
