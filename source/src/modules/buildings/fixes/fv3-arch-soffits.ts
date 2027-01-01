
import type { P3 } from '../mesh.ts';
import type { Edge } from '../poly.ts';

export const underArch = (e: Edge, run: number, climb: number): P3 => [e.tx * climb, -run, e.tz * climb];
