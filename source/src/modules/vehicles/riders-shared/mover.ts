import type { Ctx } from '../../../core/types.ts';
import type { Car } from '../vehicle.ts';

type V3 = { x: number; y: number; z: number };
type P3 = [number, number, number];
export type MoverId = string | number;
export interface MoverAgent { kind: 'car' | 'foot'; halfWidth: number; length: number; height: number }
export interface MoverBody {
  readonly id: MoverId;
  readonly at: V3;
  readonly agent: MoverAgent;
  readonly ref: unknown;
  moved: number;
  hit: { kind: string; t: number; nx: number; nz: number; id: MoverId | null; speed: number } | null;
  stuck: number;
  tracked: boolean;
  aboard: MoverId | null;
  boarding: MoverId | null;
  down: boolean;
  yaw: number;
}
interface MoverOptions { at: V3; yaw?: number; ref?: unknown; vehicle?: Car; tracked?: boolean; guard?: boolean; ground?: boolean; avoid?: boolean; alive?: () => boolean; ai?: boolean; driven?: () => boolean }
export interface MoverStep { yaw?: number; avoid?: boolean; ignore?: MoverId | null; maxSpeed?: number; air?: number; speed?: number }
export type MoverPlace = 'spawn' | 'travel' | 'recover' | 'stage';
export interface MoverWhere { yaw?: number; search?: number; from?: V3; seen?: boolean }
export interface RiderMover {
  add(o: MoverOptions & { id: MoverId }): MoverBody;
  spawn(o: MoverOptions & { id: MoverId }, why?: MoverPlace, p?: MoverWhere): MoverBody | null;
  place(b: MoverBody, to: V3, why: MoverPlace, o?: MoverWhere): boolean;
  at(p: V3): MoverBody | undefined;
  release(id: object | MoverId): void;
  take?(b: MoverBody): boolean;
  of(id: MoverId, o: () => MoverOptions): MoverBody;
  get(id: MoverId): MoverBody | undefined;
  remove(id: MoverId): void;
  move(b: MoverBody, dx: number, dz: number, dt: number, o?: MoverStep): number;
  step(b: MoverBody, vx: number, vz: number, dt: number, o?: MoverStep): number;
  follow(b: MoverBody, to: V3, speed: number, dt: number, o?: MoverStep & { within?: number; path?: readonly P3[] }): boolean;
  sync(b: MoverBody, dt?: number): void;
  free(p: V3, agent: MoverAgent, o?: { search?: number; from?: V3; self?: MoverId | null }): P3 | null;
  fits(p: V3, agent: MoverAgent, yaw?: number, self?: MoverId | null, ignore?: MoverId | null): boolean;
  clear(a: V3, b: V3, agent: MoverAgent, ignore?: MoverId | null, self?: MoverId | null): boolean;
  overlaps(p: V3, agent: MoverAgent, yaw?: number, self?: MoverId | null): { kind: string; id: MoverId | null; depth: number }[];
  floor(x: number, y: number, z: number): number;
  board(b: MoverBody, vehicle: MoverId): boolean;
  alight(b: MoverBody, vehicle: MoverId, door?: string): P3 | null;
  boarding(b: MoverBody, vehicle: MoverId | null, door?: string): boolean;
  seen(p: V3): boolean;
  refresh(): void;
}

export const riderMover = (ctx: Ctx): RiderMover | null => (ctx.services as { mover?: RiderMover }).mover ?? null;
export const frameId = (v: Car) => `v${v.id}`;
export const pedId = (id: number | string) => `ped${id}`;
export const copId = (id: number | string) => `cop${id}`;
export const riderId = (v: Car) => `rider${v.id}`;

export function keepAboard(m: RiderMover, id: MoverId, v: Car, at: V3, ref: unknown, alive: () => boolean) {
  const f = frameId(v);
  if (!m.get(f)) m.of(f, () => ({ at: v.position, vehicle: v, yaw: v.yaw, tracked: true, ref: v }));
  const b = m.get(id) ?? m.of(id, () => ({ at, ref, alive, yaw: v.yaw }));
  b.down = false;
  if (b.aboard !== f) {
    if (!m.board(b, f)) { b.aboard = f; b.boarding = null; }
    m.sync(b);
  }
  return b;
}

export function leaveSaddle(m: RiderMover, b: MoverBody, v: Car) {
  const f = frameId(v);
  if (!m.get(f)) m.of(f, () => ({ at: v.position, vehicle: v, yaw: v.yaw, tracked: true, ref: v }));
  b.aboard = null;
  b.boarding = f;
  m.sync(b);
}

export function groundToRise(m: RiderMover, b: MoverBody): P3 | null {
  if (m.fits(b.at, b.agent, b.yaw, b.id)) return null;
  return m.free(b.at, b.agent, { search: 2, from: b.at, self: b.id }) ?? m.free(b.at, b.agent, { search: 3, self: b.id });
}
