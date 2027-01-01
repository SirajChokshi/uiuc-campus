import { doorway } from '../core/hillclimb/walkin-view-hooks.ts';
import { cut, type Any, type Lane } from './api.ts';
import { door } from './door.ts';
import { doorExt, type DoorHooks } from './door-ext.ts';
import { wrap } from './doorlight-hooks.ts';
import { ExitCast, exitCastFell, firstHook } from './steady-exit-cast.ts';

const NAME = 'steady-exit-cast';

export const lane: Lane = {
  start(ctx) {
    void door.whenUsable().then((ok) => {
      const V = doorExt.core?.views;
      if (!ok) return;
      if (typeof V?.skips !== 'function' || typeof V.street !== 'function' || !V.I?.sight) { exitCastFell('steady-exit-cast-views', 'doorway views cannot route the player shadow'); return; }
      const sw = cut.engine?.app?.switch?.(NAME) ?? { on: true };
      const cast = new ExitCast(V, ctx, () => sw.on, () => (globalThis as Any).__compose);
      cast.install();
      const hook: DoorHooks = { begin: (f) => cast.begin(doorway.view === f.view ? f.view : null), hdr: () => cast.leave(), around: (_f, draw) => { cast.leave(); draw(); } };
      doorExt.hooks.unshift(hook);
      wrap(V, 'draw', (was) => (y: number, post: () => void) => {
        firstHook(doorExt.hooks, hook);
        try { return was.call(V, y, post); } finally { cast.end(); }
      });
      cut.notes.steadyExitCast = cast.stats;
    });
  },
};
