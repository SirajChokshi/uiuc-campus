
import type * as THREE from 'three/webgpu';
import type { XZ } from './data.ts';
import { Gauge, indoorWork, setIndoor, watchDownloads, type Work } from './progress.ts';
import type { Ctx } from './types.ts';
import { holdLock } from './seamless/lock.ts';

export type DoorKind = 'swing' | 'double' | 'glass' | 'sliding' | 'open';
export type DoorFinish = 'wood' | 'glazed_wood' | 'metal' | 'glass' | 'elevator';
export type PortalWay = 'enter' | 'leave' | 'within';
export type PortalSpace = 'generated' | 'hero' | 'home';

export interface PortalSpec {
  kind?: DoorKind;
  finish?: DoorFinish;
  leaves?: 1 | 2;
  width?: number;
  height?: number;
  color?: string;
  hinge?: 'left' | 'right';
  offsets?: number[];
  inset?: number;
  vestibule?: boolean;
}

export interface BuildingPortalSpec extends PortalSpec {
  panorama?: unknown;
  outdoors?: 'auto' | 'live';
}

export interface PortalDoor {
  at: XZ;
  y: number;
  yaw: number;
  width: number;
  height: number;
  kind: DoorKind;
  finish: DoorFinish;
  leaves: 1 | 2;
  color: number;
  hinge: -1 | 1;
  recess?: number;
  exact?: boolean;
  placed?: boolean;
  clear?: boolean;
  climb?: 'up' | 'down';
}

export interface Crossing {
  way: PortalWay;
  space: PortalSpace;
  buildingId: string;
  asset?: string;
  exit?: string;
  door: PortalDoor;
  street?: { at: XZ; yaw: number };
  spec?: PortalSpec;
  room?: THREE.Object3D | null;
  glide?: boolean;
}

export type CrossingPhase = 'idle' | 'approach' | 'hold' | 'through';
export interface CrossingState {
  phase: CrossingPhase;
  crossing: Crossing | null;
  progress: number;
  open: number;
  mix: number;
  inside: number;
  waited: number;
}

export interface PortalHub {
  crossing: ((c: Crossing, go: () => Promise<unknown>) => Promise<void>) | null;
  readonly state: CrossingState;
  loadProgress(): number | null;
}

const hubs = new WeakMap<object, PortalHub>();
const loads = new WeakMap<PortalHub, Gauge>();

export function measured<T>(ctx: Ctx, fn: () => Promise<T>): Promise<T> {
  if (!ctx) return fn();
  const hub = portalsFor(ctx);
  if (loads.has(hub)) return fn();
  const g = new Gauge();
  loads.set(hub, g); setIndoor(g);
  const unwatch = watchDownloads(), free = holdLock(ctx, 'indoors');
  const end = () => {
    if (g.over) return;
    const mine = indoorWork() === g.work;
    g.finish(); unwatch(); free();
    if (loads.get(hub) === g) loads.delete(hub);
    if (mine) setIndoor(null);
  };
  try { return Promise.resolve(fn()).finally(end); } catch (e) { end(); throw e; }
}

export const loadWork = (): Work | null => indoorWork();

export const idleState = (): CrossingState => ({ phase: 'idle', crossing: null, progress: 0, open: 0, mix: 0, inside: 0, waited: 0 });

export function portalsFor(ctx: Pick<Ctx, 'config'>): PortalHub {
  let h = hubs.get(ctx);
  if (!h) hubs.set(ctx, (h = { crossing: null, state: idleState(), loadProgress: () => { const g = loads.get(h!); return g?.known ? g.read() : null; } }));
  return h;
}

declare module './types.ts' {
  interface GameEvents {
    'portal:start': Crossing;
    'portal:swap': Crossing & { failed?: boolean };
    'portal:end': Crossing & { failed?: boolean };
  }
}
