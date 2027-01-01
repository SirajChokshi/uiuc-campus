import type * as THREE from 'three/webgpu';
import type { XZ } from '../../../core/data.ts';
import type { Actor } from '../../pedestrians/api.ts';
import type { SpawnOpts, Vehicle, VehicleKind } from '../../vehicles/api.ts';
import type { Breakable } from '../../world/api.ts';
import type { PackHost } from '../packs.ts';
import type { PersonOpts, ThingOpts } from '../play-real/api.ts';
import type { Drawn, FigureOpts } from './figures.ts';
import type { Activity, Plan } from '../plan.ts';

export type Area = { at: readonly [number, number]; r: number } | { path: readonly (readonly [number, number])[]; r: number };

export type After = 'stay' | 'leave' | 'now';

export interface Keep<T> {
  build(): T;
  drop(it: T): void;
  reuse?(it: T): boolean | void;
  rest?(it: T, won: boolean): void;
  idle?(it: T, dt: number): void;
  at?: XZ | ((it: T) => XZ);
  size?: number;
  after?: After;
  blocks?: boolean;
  alive?(it: T): boolean;
  real?: PersonOpts | ThingOpts | false;
}

export interface Watchers { kind?: 'game' | 'show'; crowd?: number; focus?: readonly [number, number] }

export interface Clearing {
  parked?: boolean;
  traffic?: number | 'closed';
  people?: number;
  watchers?: Watchers;
  buses?: boolean;
  stay?: boolean;
}

export interface SetOpts {
  key: string;
  area: Area;
  layout?: string;
  own?: boolean;
  indoor?: boolean;
}

export interface QuestSet {
  readonly key: string;
  readonly area: Area;
  readonly reused: boolean;
  readonly held: boolean;
  readonly root: THREE.Group;
  readonly data: Record<string, any>;

  keep<T>(id: string, k: Keep<T>): T;
  soon<T>(id: string, k: Keep<T> & { at: XZ } & SoonOpts): Soon<T>;
  get<T>(id: string): T | undefined;
  release(id: string, after?: After): void;

  prop<T extends THREE.Object3D>(id: string, at: XZ, make: () => T, o?: Partial<Omit<Keep<T>, 'build' | 'at'>>): T;
  car(id: string, kind: VehicleKind, at: XZ, yaw: number, o?: SpawnOpts & { after?: After; blocks?: boolean;   anywhere?: boolean }): Vehicle | null;
  person(id: string, make: () => Actor | null, o?: { after?: After; real?: PersonOpts | false;   wait?: number }): Actor | null;

  figure?<F extends Drawn>(id: string, make: () => F | null, o?: FigureOpts<F>): F | null;

  clear(c: Clearing, area?: Area): () => void;
  hide?(area?: Area, which?: (b: Breakable) => boolean): void;
  done(won?: boolean): void;
}

export interface Soon<T> { readonly it: T | undefined;   now(): T }
export interface SoonOpts { due?(): boolean; within?: number }

export interface Fixture extends SetOpts {
  activity?: string;
  open?(h: PackHost): boolean;
  stage(set: QuestSet, h: PackHost): void;
  patience?: number;
}

export interface Areas { loaded(at: XZ, was: boolean): boolean }

export interface WorldStats { sets: number; resting: number; things: number; cars: number; waiting: number; builtInView: number; droppedInView: number }

export interface Zoned { traffic: boolean; crowd: boolean; buses: boolean }

export interface QuestWorld {
  take(o: SetOpts): QuestSet;
  find(key: string): QuestSet | undefined;
  readonly sets: readonly QuestSet[];
  seen(p: XZ, r?: number): boolean;
  unseen(p: XZ, fn: () => void, r?: number): () => void;
  letGo(who: Vehicle | Actor): void;
  letFigureGo?(f: Drawn, wait?: number): boolean;
  fixture(f: Fixture): () => void;
  vacate(area: Area): void;
  areas: Areas;
  stats?(): WorldStats;
  holds?(v: Vehicle): boolean;

   
  chosen(a: Activity, plan: Plan, ahead: boolean): void;
  arrived(): void;
  began(a: Activity, plan: Plan): void;
  calm(traffic: number, crowd: number, street: boolean): boolean;
  zone?(traffic: number, crowd: number, street: boolean): Zoned;
  ended(won: boolean): void;
  update(dt: number): void;
}

declare module '../../../core/types.ts' {
  interface Services { questWorld?: QuestWorld; }
}

