import type { Any } from './api.ts';
import type { GlCore, GlEngine, GlView } from './gl-api.ts';
import { fault, notes } from './glplay-guard.ts';
import { Indoors } from './glplay-indoors.ts';
import { link } from './glplay-link.ts';
import { Streak, text } from './glplay-policy.ts';

interface Held { E: GlEngine; indoors: Indoors | null; dispose(): void }

function broke(E: GlEngine, e: unknown) {
  const L = link.now;
  if (!L?.on || L.leaving) return;
  try { E.dispose(); } catch {   }
  L.broke(`WebGL2 scenery failed: ${text(e)}`, e);
}

export function ready(gl: GlCore, E: GlEngine) {
  const held: Held = (gl.shared.glplay = { E, indoors: null, dispose() { held.indoors?.dispose(); held.indoors = null; } });
  const forced = fault(gl.ctx, 'gldraw');
  if (!link.now?.on && !forced) return;
  const count = <A extends Any[], R>(f: (...a: A) => R, force = false) => {
    const streak = new Streak();
    return (...a: A): R => {
      try {
        if (force && (globalThis as Any).game?.ready) throw new Error('test fault');
        const r = f(...a); streak.note(false); return r;
      } catch (e) {
        notes.faults++;
        if (streak.note(true)) broke(E, e);
        throw e;
      }
    };
  };
  const S = gl.submit, L = gl.app.loader;
  S.prepare = count<[GlView], void>(S.prepare.bind(S), forced);
  if (typeof L?.update === 'function') L.update = count(L.update.bind(L));
}

export function start(gl: GlCore) {
  const held: Held | undefined = gl.shared.glplay, ctx = gl.ctx, q = ctx.config.params;
  if (!held || q.get('inlight') === 'off' || q.get('inside') === 'off' || !(ctx.services as Any).interiors || !(ctx.services.env as Any)?.host) return;
  held.indoors = new Indoors(gl, held.E);
  notes.indoors = held.indoors.stats;
  (globalThis as Any).__glplayGl = held;
}
