import type { Ctx } from '../../../core/types.ts';
import { frame } from '../roadlife/state.ts';
import type { Car } from '../vehicle.ts';

export const FLUNG = 1.6;

let ready: (v: Car, door: number) => boolean = () => true;
export const flingOnly = (f: typeof ready) => { ready = f; };

export function flingOnBail(ctx: Ctx) {
  ctx.events?.on('vehicle:bailout', (e) => {
    const v = e.vehicle as Car, p = ctx.services.player?.position;
    if (!p || !v?.alive || v.spec.two || v.size.z >= 7) return;
    const lx = frame(v, p.x, p.z)[0];
    if (Math.abs(lx) < v.size.x / 2) return;
    const doors = v.doors, d = doors.near(Math.sign(lx) * Math.max(0.3, Math.abs(v.seat.x)), v.seat.z);
    if (d && ready(v, doors.list.indexOf(d))) doors.fling(d, FLUNG);
  });
}
