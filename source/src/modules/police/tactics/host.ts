import type { XZ } from '../../../core/data.ts';
import type { Anim, Character } from '../../characters/api.ts';
import type { Vehicle } from '../../vehicles/api.ts';
import type { Crime } from '../api.ts';
import type { Body, Driver } from '../driver.ts';
import type { Obstacles, RoadGraph, Snap } from '../nav.ts';
import type { Wanted } from '../wanted.ts';
import type { Unit } from './pacer.ts';

export interface Cruiser extends Unit { v: Vehicle; d: Driver; age: number; rank: number; sees: boolean }

export interface Officer {
  stamina: number; side: number;
  id: number; position: { x: number; y: number; z: number }; yaw: number; state: 'patrol' | 'chase' | 'search' | 'return' | 'down' | 'leave' | 'hold';
  ch: Character; path: unknown; repath: number; speed: number; sees: boolean; timer: number; stuck: number; age: number; anim: string;
  anchor: XZ; anchorT: number; push: XZ; wait: number; grab: number;
}

export interface Host {
  wanted: Wanted; cars: Cruiser[]; roads: RoadGraph; obs: Obstacles;
  q: { cars: number; cops: number };
  walks: RoadGraph; sprint: number;
  makeCop(x: number, z: number, yaw: number, state: 'chase', car: null): Officer;
  dropCop(c: Officer): void;
  bust: unknown; arrest: number; cops: Officer[];
  known: XZ; knownVel: XZ; seen: boolean; everSeen: boolean; lostTrail: boolean; warnedArrest: boolean; talkT: number; spawnT: number;
  readonly indoors: boolean;
  setLevel(level: number): void;
  canReport(): boolean;
  changed(before: number): void;
  anim(c: Officer, a: Anim, speed?: number): void;
  groundY(x: number, z: number, near?: number): number;
  mark(x: number, z: number): void;
  say(who: string, text: string, force?: boolean): void;
  inView(x: number, z: number): boolean;
  makeCar(x: number, z: number, yaw: number, mode: 'chase'): Cruiser | null;
  enlist(c: Cruiser): void;
  dropCar(c: Cruiser, remove: boolean): void;
  onStreet(x: number, z: number, r?: number): Snap | null;
  streetOfTarget(x: number, z: number): Snap | null;
  bodies(c: Cruiser, chase?: boolean): Body[];
}
