import { cut, type Lane } from './api.ts';
import { refuseClosed } from './doorrest.ts';

export const lane: Lane = { start(ctx) { const s = refuseClosed(ctx.renderer); if (s) cut.notes.doorrest = s; } };
