import type { Ctx } from '../../../core/types.ts';
import type { Character } from '../../characters/api.ts';
import { acting, arrestFromCar } from '../../characters/climb/jack/acts.ts';
import type { Vehicle } from '../../vehicles/api.ts';

const KNEEL = 3.2;

let hauled = -1;

export function pullOut(ctx: Ctx, v: Vehicle | null, officer?: Character | null) {
  const P = ctx.services.player;
  hauled = -1;
  if (v && officer && !P.vehicle && arrestFromCar(ctx, v, P.character, officer)) { hauled = ctx.time; return; }
  if (!v || P.vehicle || !P.showExit?.(v)) return;
  v.doors?.use({ x: (Math.sign(sideOf(v, P.position)) || -1) * 0.4, z: v.seat?.z ?? 0 }, { entering: false, seconds: 0.6, clip: true, sound: false });
}

export function kneel(ctx: Ctx) {
  const P = ctx.services.player;
  if (hauled === ctx.time && acting()) return;
  if (P.boarding !== 'exit') { P.character?.oneShot?.('kneel', { seconds: KNEEL }); return; }
  const since = ctx.time;
  const off = ctx.events.on('player:board', (e) => {
    if (e.entering || !e.done) return;
    off();
    const left = KNEEL - (ctx.time - since);
    if (P.mode === 'locked' && !P.vehicle && left > 0.5) P.character?.oneShot?.('kneel', { seconds: left });
  });
}

const sideOf = (v: Vehicle, p: { x: number; z: number }) => (p.x - v.position.x) * Math.cos(v.yaw) - (p.z - v.position.z) * Math.sin(v.yaw);
