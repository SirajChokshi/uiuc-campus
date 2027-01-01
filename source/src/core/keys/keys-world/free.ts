import type { Act } from '../scheme.ts';

export const holdsFree = (a: Act | '', button: number) => !!a && (button !== 0 || a === 'vehicleFire');
