import type { Action } from '../../../../../core/input.ts';
import { EXTRA } from '../../../../../core/keys/scheme.ts';
import type { Ctx } from '../../../../../core/types.ts';
import type { Vehicle } from '../../../../vehicles/api.ts';

const CODES: readonly string[] = EXTRA.vehicleFire;
const guarded = new WeakSet<object>();

export function dropCarriedHold(ctx: Ctx, ride: Vehicle, session: { readonly live: boolean; cleanup(fn: () => void): void } | undefined) {
  const input = ctx?.input;
  if (!input?.keyDown || !ctx.events?.on || !session?.cleanup || guarded.has(session)) return;
  guarded.add(session);
  let undo: (() => void) | undefined;

  const off = ctx.events.on('vehicle:exit', ({ vehicle }) => {
    if (vehicle !== ride || undo || !CODES.some((k) => input.keyDown(k))) return;
    const was = input.veto;
    let on = true;
    const mine = (a: Action, fresh: boolean) => {
      if (on && a === 'attack') {
        if (!fresh && !CODES.some((k) => input.keyPressed(k))) return true;
        undo?.();
      }
      return !!was?.(a, fresh);
    };
    const back = ctx.events.on('vehicle:enter', () => undo?.());
    undo = () => { on = false; undo = undefined; back(); if (input.veto === mine) input.veto = was; };
    input.veto = mine;
  });
  session.cleanup(() => { off(); undo?.(); });
}
