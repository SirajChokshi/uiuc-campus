import type { Ctx } from '../core/types.ts';
import { cut, type Any, type Lane } from './api.ts';
import { EARLY, earlyAsked } from './revisit-early.ts';
import { keepWatching } from './revisit-stances.ts';


export const lane: Lane = {
  start(ctx: Ctx) {
    if (ctx.config.params.get('revisit') === 'off') return;
    const ground: Any = (globalThis as Any).__compose?.grounding;
    if (!ground) return;
    const asked = earlyAsked(ctx.config.params), app: Any = cut.engine?.app;
    let turn = (_on: boolean) => {};
    const sw = app?.switch?.(EARLY, (on: boolean) => turn(on && asked));
    cut.notes.revisit = { stances: keepWatching((ctx.services as Any).characters, ground, { on: asked && sw?.on !== false, follow: (f) => { turn = f; } }) };
  },
};
