import type { Object3D } from 'three/webgpu';
import { borrowing } from '../../../core/peaceful-borrow/borrow.ts';
import type { Ctx } from '../../../core/types.ts';
import type { Character } from '../../characters/api.ts';
import { keptBorrow } from '../peaceful-borrow-keep/keep.ts';
import { frame, spot } from '../roadlife/state.ts';
import type { Car } from '../vehicle.ts';

export type FrameState = 'there' | 'stolen' | 'gone';

const BIKE = ['Hey! Get off my bike!', 'That\'s my ride!', 'You can\'t just take that!'];
const SCOOTER = ['Hey! That\'s on my account!', 'I was riding that!', 'Get your own scooter!'];
export const theftLine = (v: Car) => { const l = v.kind === 'scooter' ? SCOOTER : BIKE; return l[Math.abs(v.id) % l.length]; };

const taken = new WeakSet<Car>();
export const markTaken = (v: Car, is: boolean) => { if (is) taken.add(v); else taken.delete(v); };

export class Frame {
  private v: Car;
  private x: number;
  private z: number;
  private ai: boolean;
  state: FrameState = 'there';
  constructor(v: Car, gone: boolean) {
    this.v = v; this.x = v.position.x; this.z = v.position.z;
    this.ai = v.driver === 'ai';
    if (gone) this.state = 'gone';
  }
  lose() { if (this.state === 'there') this.state = 'gone'; }
  check(ctx: Ctx, all: readonly Car[] | null): FrameState {
    const v = this.v, S = ctx.services;
    const mine = taken.has(v) || v.driver === 'player' || S.player?.vehicle === v || S.vehicles?.current === v || (!!v.rider && v.riderMine);
    if (keptBorrow(v) || (mine && borrowing())) return (this.state = 'gone');
    if (mine) return (this.state = 'stolen');
    if (this.state !== 'there') return this.state;
    const moved = Math.hypot(v.position.x - this.x, v.position.z - this.z);
    if (!v.alive || v.wrecked || v.disabled || (all && !all.includes(v)) || moved > 12 || (!this.ai && v.driver === 'ai')) this.state = 'gone';
    return this.state;
  }
}

export function beside(v: Car, from: { x: number; z: number }, open: (x: number, z: number) => boolean, turn = 0) {
  const side = Math.sign(frame(v, from.x, from.z)[0]) || 1, out = (v.spec?.w ?? 0.6) / 2 + 0.8, z = v.seat?.z ?? 0;
  const spots = [[side * out, z], [-side * out, z], [0, (v.spec?.l ?? 1.7) / 2 + 0.5], [0, -(v.spec?.l ?? 1.7) / 2 - 0.5]];
  for (let i = 0; i < spots.length; i++) {
    const [x, k] = spots[(i + turn) % spots.length], p = spot(v, x, 0, k);
    if (open(p.x, p.z)) return p;
  }
  return spot(v, side * out, 0, z);
}

export function shown(c: Character | null | undefined) {
  let o: Object3D | null | undefined = c?.object;
  if (!o) return false;
  while (o) {
    if (!o.visible) return false;
    if (!o.parent) return !!(o as Object3D & { isScene?: boolean }).isScene || o.type === 'Scene';
    o = o.parent;
  }
  return false;
}
