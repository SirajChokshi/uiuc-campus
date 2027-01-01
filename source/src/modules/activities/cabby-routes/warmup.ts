import '../../hud/api.ts';
import type { Routes } from '../cabby-core/parts.ts';
import type { PackHost } from '../packs.ts';

export const WARM_AFTER = 20, WARM_MS = 0.5;
export const HURRY_MS = 1.2;

export function warmUp(routes: Routes): (dt: number, indoors: boolean, soon?: boolean) => void {
  let waited = 0, over = !routes.warm, hurry = false;
  return (dt, indoors, soon = false) => {
    if (over) return;
    hurry ||= soon;
    if (!hurry && waited < WARM_AFTER) { waited += dt; return; }
    if (indoors) return;
    try { over = routes.warm!(hurry ? HURRY_MS : WARM_MS); } catch (e) { over = true; console.warn('[cabby]', e); }
  };
}

export function warmFor(routes: Routes, h: PackHost) {
  const step = warmUp(routes);
  let soon = false;
  return {
    soon: () => { soon = true; },
    tick: (dt: number) => step(dt, h.indoors, soon || h.ctx.services.phone?.current === 'cabby'),
  };
}
