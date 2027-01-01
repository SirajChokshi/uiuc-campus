import type { Model } from '../model.ts';
import type { Edge } from '../poly.ts';
import { ROOM } from '../style.ts';

export const LONE_FULL = 0.9;
export const LONE_STOREY = 2.4, LONE_SHIFT = 0.1371;
export const LONE_STEP = 2;
export const LONE_BELOW = 0.8;

export const loneLit = (room: number) => (room === ROOM.home ? 0.5 : room === ROOM.office ? 0.4 : LONE_FULL);

export const paneLit = (m: Model, e: Edge, s0: number, s1: number, y0: number, y1: number, room: number) =>
  m.doors?.some((o) => o.wall.e === e && o.s + o.w / 2 > s0 && o.s - o.w / 2 < s1 && y0 < o.ground + o.rise + o.h && y1 > o.ground + o.rise) ? LONE_FULL : loneLit(room);

export const loneRows = (lift: number, lit: number, room: number, foot: number) =>
  lift > 0.01 && lit <= LONE_BELOW && room <= 1.5 ? LONE_STEP * Math.floor((foot + LONE_SHIFT) / LONE_STOREY) : 0;
