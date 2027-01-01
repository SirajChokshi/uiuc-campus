import type { Lane } from './wide.ts';
import { drawSheets } from './wide-campusoffice-draw.ts';
import { mendOffice } from './wide-campusoffice-room.ts';

export const lane: Lane = { mend: mendOffice, after: { everywhere: true, draw: drawSheets } };
