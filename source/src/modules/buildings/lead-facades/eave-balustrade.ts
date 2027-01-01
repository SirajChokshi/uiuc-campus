import type { Detail } from '../model.ts';

export const carriesBalustrade = (d: Detail) => d.roof.shape === 'flat' || (d.roof.shape !== 'dome' && !d.style.feat.has('balustrade'));
