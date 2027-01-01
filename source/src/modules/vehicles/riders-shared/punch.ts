import { keptBorrow } from '../peaceful-borrow-keep/keep.ts';
import { ridersMayBeHit } from '../peaceful-riders/rules.ts';
import type { Ctx } from '../../../core/types.ts';
import type { Appearance, Character } from '../../characters/api.ts';
import type { MeleeMove } from '../../player/melee/api.ts';
import type { Actor } from '../../pedestrians/api.ts';
import type { Car } from '../vehicle.ts';

export interface RiderPunch {
  dirX: number; dirZ: number;
  move: MeleeMove;
  heavy: boolean;
  damage: number;
  zone: 'head' | 'body';
  x: number; y: number; z: number;
  actor?: Actor;
  mover?: string;
}

export interface DownedRider {
  v: Car;
  who: Character;
  pos: { x: number; y: number; z: number };
  yaw: number;
  look: Appearance;
  punch: RiderPunch;
  remount(): void;
  abandon(): void;
  release(): void;
  alive(): boolean;
  mover?: string;
  hold?(on: boolean): void;
  stay?(): boolean;
}

export type RiderKnocker = (ctx: Ctx, v: Car, punch: RiderPunch) => boolean;
export type RiderReactor = (ctx: Ctx, down: DownedRider) => void;
export type RiderTicker = (ctx: Ctx, all: readonly Car[], dt: number) => void;

export interface RiderOwner {
  claims(v: Car): boolean;
  open(ctx: Ctx, v: Car): boolean;
  knock: RiderKnocker;
  react?(ctx: Ctx, down: DownedRider): boolean;
  actor?(v: Car): Actor | undefined;
  crime?(ctx: Ctx, v: Car): boolean;
  officer?(v: Car): { id: number } | undefined;
  mover?(v: Car): string | undefined;
  body?(v: Car): Character | null | undefined;
}

const owners = new Set<RiderOwner>();
export const addRiderOwner = (o: RiderOwner) => { owners.add(o); };
export const ownerOf = (v: Car) => { for (const o of owners) if (o.claims(v)) return o; return null; };

let knocker: RiderKnocker | null = null, reactor: RiderReactor | null = null;
const tickers = new Set<RiderTicker>();
const down = new WeakSet<Car>();

export const setKnocker = (k: RiderKnocker | null) => { knocker = k; };
export const setReactor = (r: RiderReactor | null) => { reactor = r; };
export const addRiderTicker = (t: RiderTicker) => { tickers.add(t); };

const watchers = new Set<(ctx: Ctx, v: Car, punch: RiderPunch) => void>();
export const addKnockWatcher = (w: (ctx: Ctx, v: Car, punch: RiderPunch) => void) => { watchers.add(w); };

export function knockOff(ctx: Ctx, v: Car, punch: RiderPunch) {
  if (!ridersMayBeHit() || down.has(v)) return false;
  const o = ownerOf(v);
  const ok = o ? o.open(ctx, v) && o.knock(ctx, v, punch) : !!knocker && knocker(ctx, v, punch);
  if (ok) for (const w of watchers) w(ctx, v, punch);
  return ok;
}
export const knockOffUsual = (ctx: Ctx, v: Car, punch: RiderPunch) => ridersMayBeHit() && !!knocker && !down.has(v) && knocker(ctx, v, punch);
let refuser: ((ctx: Ctx, v: Car) => boolean) | null = null;
export const setRefuser = (r: (ctx: Ctx, v: Car) => boolean) => { refuser = r; };
export const canKnockOff = (ctx: Ctx, v: Car) => {
  if (!ridersMayBeHit() || down.has(v)) return false;
  const o = ownerOf(v);
  return o ? o.open(ctx, v) : !!knocker && !refuser?.(ctx, v);
};

export const markDown = (v: Car, is: boolean) => { if (is) down.add(v); else down.delete(v); };
export const isDown = (v: Car) => down.has(v);

let canceller: ((ctx: Ctx, v: Car) => void) | null = null;
export const setCanceller = (c: (ctx: Ctx, v: Car) => void) => { canceller = c; };
export function cancelKnock(ctx: Ctx, v: Car) { canceller?.(ctx, v); markDown(v, false); }

export function riderUp(ctx: Ctx, d: DownedRider) {
  if (keptBorrow(d.v)) { d.abandon(); return; }
  if (!ridersMayBeHit()) { d.remount(); return; }
  if (ownerOf(d.v)?.react?.(ctx, d)) return;
  if (reactor) reactor(ctx, d); else d.remount();
}

export const tickRiders = (ctx: Ctx, all: readonly Car[], dt: number) => { for (const t of tickers) t(ctx, all, dt); };
