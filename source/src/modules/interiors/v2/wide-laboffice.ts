import type { Lane } from './wide.ts';
import { drawSheets } from './wide-laboffice-draw.ts';
import { mendOffice } from './wide-laboffice-room.ts';

export const lane: Lane = { mend: mendOffice, after: { everywhere: true, draw: drawSheets } };
