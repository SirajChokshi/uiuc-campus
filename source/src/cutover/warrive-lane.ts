
import type { Ctx } from '../core/types.ts';
import { covered } from '../core/warmup.ts';
import { cut, type Any, type Lane } from './api.ts';

const HOP = 4;
const HANDOVER = 10;

let A: Any = null, wait = 0, hop = false;
const was = { x: NaN, y: NaN, z: NaN };

const doorway = () => { const G = globalThis as Any; return !!G.__door?.view?.live || !!(G.__doorlight?.usable && G.__doorlight.occupied); };

function indoors(ctx: Ctx) {
  const S: Any = ctx.services;
  return !!S.env?.indoors || !!S.interiors?.inside;
}

export const lane: Lane = {
  start(ctx) {
    A = cut.engine?.app?.arrive ?? null;
    if (!A) return;
    ctx.events.on('player:teleport', (p) => {
      hop = Math.hypot(p.x - was.x, p.y - was.y, p.z - was.z) <= HOP;
      wait = HANDOVER;
    });
  },
  lateUpdate(_dt, ctx) {
    if (!A) return;
    const env: Any = ctx.services.env, P: Any = ctx.services.player, door = doorway();
    const inside = indoors(ctx), off = inside || (!!env?.housed && !door);
    A.covered = covered();
    A.away = off;
    if (off && A.settling) A.drop();
    if (wait > 0) {
      if (inside) wait = 0;
      else if (off) wait--;
      else {
        wait = 0;
        if (!(hop && !A.covered && (door || env?.host?.shared?.walkinLight))) A.land();
      }
    }
    if (P?.position && !P.moving) { was.x = P.position.x; was.y = P.position.y; was.z = P.position.z; }
  },
};
