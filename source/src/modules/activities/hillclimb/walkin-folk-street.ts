
import { Hooks } from '../../../core/hillclimb/walkin-hooks.ts';
import type { XZ } from '../../../core/data.ts';
import { passingOf, spotOf } from '../../../core/hillclimb/walkin-folk-reach.ts';
import type { Ctx } from '../../../core/types.ts';

const WAIT = 25;

interface Hosts { h: { indoors: boolean }; update(dt: number): void; tend(l: unknown, here: XZ, d: number, dt: number): void }
interface Scenes { tend(l: unknown, dt: number, here: XZ): void; }
interface Customer { go?: { tick(dt: number, p: XZ): void } }
interface Desk { packs?: { hosts?: Hosts }[]; flow?: { people?: { who?: Customer; update(dt: number): void } } }

export function steadyStreet(ctx: Ctx, K = new Hooks()) {
  const D = ctx.services.activities as unknown as Desk | undefined;
  if (!D) return;
  const P = passingOf(ctx), S = ctx.services;
  const briefly = () => !!P.last && !!S.interiors?.inside && S.interiors.inside.building.id === P.last.building && ctx.time - P.when < WAIT && !S.homes?.current;

  const H = D.packs?.find((q) => q?.hosts)?.hosts;
  if (H && typeof H.update === 'function') {
    const update = H.update.bind(H), tend = H.tend.bind(H);
    let holding = false;
    K.put(H, 'tend', (l, here, d, dt) => { if (!holding) tend(l, here, d, dt); });
    K.put(H, 'update', (dt) => {
      if (!briefly()) { update(dt); return; }
      holding = true;
      Object.defineProperty(H.h, 'indoors', { value: false, configurable: true });
      try { update(dt); } finally { delete (H.h as Partial<Hosts['h']>).indoors; holding = false; }
    });
  }

  const E = (globalThis as { encounters?: Scenes }).encounters;
  if (E && typeof E.tend === 'function') {
    const tend = E.tend.bind(E);
    K.put(E, 'tend', (l, dt, here) => {
      if (briefly() && !S.activities.active && !S.player.dead && !((S.police?.level ?? 0) > 0)) return;
      tend(l, dt, here);
    });
  }

  const C = D.flow?.people;
  if (C && typeof C.update === 'function') {
    const update = C.update.bind(C), fitted = new WeakSet<object>();
    K.put(C, 'update', (dt) => {
      const go = C.who?.go;
      if (go && !fitted.has(go)) {
        fitted.add(go);
        const tick = go.tick.bind(go);
        K.put(go, 'tick', (t, p) => {
          if (P.last && S.interiors?.inside?.building.id === P.last.building) { const s = spotOf(P.last, 2.5); tick(t, [s.x, s.z]); } else tick(t, p);
        });
      }
      update(dt);
    });
  }
}
