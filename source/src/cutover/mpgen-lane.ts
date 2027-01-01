import type { Ctx } from '../core/types.ts';
import { cut, type Any, type Lane } from './api.ts';
import { libraryKeeper, libraryStats } from './mpgen-library.ts';
import { endSheet, holdSheet, keepSheets, openSheet, sheetStats } from './mpgen-sheets.ts';
import { keepStreamed, streamStats } from './mpgen-stream.ts';


export const lane: Lane = {
  open(ctx: Ctx) {
    if (ctx.config.capture) return;
    const G = globalThis as Any;
    const keep = libraryKeeper(ctx.renderer);
    if (keep) G.__mpgenLibrary = keep;
    if (keepSheets(ctx.renderer)) G.__mpgenSheets = { hold: holdSheet, open: openSheet, end: endSheet };
  },
  start(ctx: Ctx) {
    if (ctx.config.capture) return;
    keepStreamed(ctx.renderer, (globalThis as Any).__insideMaterials);
    cut.notes.mpgen = { stream: streamStats, library: libraryStats, sheets: sheetStats };
  },
};
