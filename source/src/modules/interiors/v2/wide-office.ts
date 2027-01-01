import type { Pass } from './pass.ts';
import { drawOffice } from './wide-office-draw.ts';
import { mendOffice } from './wide-office-mend.ts';
import type { Lane } from './wide.ts';

const after: Pick<Pass, 'everywhere' | 'draw'> = { everywhere: true, draw: drawOffice };

export const lane: Lane = { mend: mendOffice, after };
