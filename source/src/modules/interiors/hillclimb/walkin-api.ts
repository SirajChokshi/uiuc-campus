
import type * as THREE from 'three/webgpu';
import type { Building, Entrance } from '../../../core/data.ts';
import type { RAPIER, V3 } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import type { Hero, Load } from '../hero.ts';
import type { HeroExit, HeroSpec, Place } from '../hero-spec.ts';
import type { Interiors } from '../index.ts';
import type { Roster } from '../roster.ts';
import type { Siting } from '../siting.ts';

export interface Threshold { b: Building; e: Entrance; at: V3 }

export type Owner = { inside: Interiors['inside']; floor: Interiors['floor']; hero: Open | null; heroes: Roster<Open>; site: Siting<Open>; shown: Interiors['shown']; entered: Interiors['entered']; left: Interiors['left']; fading: Interiors['fading']; moving: Interiors['moving']; transit: Interiors['transit']; ahead: Interiors['ahead']; lib: Interiors['lib']; walked: Interiors['walked']; walkIns: Interiors['walkIns']; peek: Interiors['peek']; drawn: Interiors['drawn']; } & {
  free(): boolean;
  go(fn: () => Promise<unknown>, sound?: string): void;
  serial<T>(fn: () => Promise<T>): Promise<T>;
  enterVia(id: string, o: { level?: number }, via?: Entrance): Promise<void>;
  enterHero(h: Open, o?: { level?: number }, via?: Place): Promise<boolean>;
  leaveHero(x?: HeroExit): Promise<void>;
  dropHero(keep?: boolean): void;
  unload(): void;
  stream(p: V3): void;
  streetDoor(b: Building, e: Entrance): Entrance;
};

export type Open = { [K in keyof Hero]: Hero[K] } & { got: Hero['got']; job: Hero['job']; cols: Hero['cols']; off: Hero['off']; throng: Hero['throng']; crowd: Hero['crowd']; safe: Hero['safe']; lamps: Hero['lamps']; lampLevel: Hero['lampLevel']; pace: Hero['pace']; } & {
  e: Hero['e']; host: Hero['host'];
  floorAt(x: number, y: number, z: number, up?: number, down?: number): number | undefined;
  footing(x: number, y: number, z: number): number | undefined;
  sync(): void;
};

export interface Doorway {
  hero: Open;
  spec: HeroSpec;
  exit: HeroExit;
  door: Entrance;
  building: Building;
  at: V3;
  nx: number; nz: number;
  yaw: number;
  width: number; height: number;
  out: V3; in: V3;
  reachOut: number; reachIn: number;
  how: 'walk' | 'lead';
}

export const along = (d: Doorway, x: number, z: number) => (x - d.at.x) * d.nx + (z - d.at.z) * d.nz;
export const aside = (d: Doorway, x: number, z: number) => (z - d.at.z) * d.nx - (x - d.at.x) * d.nz;
export const point = (d: Pick<Doorway, 'at' | 'nx' | 'nz'>, a: number, s = 0, y = d.at.y): V3 => ({ x: d.at.x + d.nx * a - d.nz * s, y, z: d.at.z + d.nz * a + d.nx * s });

export interface Crossing {
  door: Doorway;
  load: Load;
  inside: boolean;
  depth: number; eye: number;
  open: number;
}

export interface Ahead {
  ready(hero: Open): boolean;
  want(hero: Open): void;
  keep(hero: Open): boolean;
  holds?(hero: Open): boolean;
  spareAs?(hero: Open): 'idle' | 'ahead' | null;
  surrender?(hero: Open): boolean;
  update(dt: number): void;
}

export interface Shell {
  priority?: number;
  prepare(door: Doorway, load: Load): Promise<boolean>;
  open(c: Crossing): void;
  crossed(c: Crossing): void;
  update(c: Crossing, dt: number): void;
  close(c: Crossing): void;
  hides?(c: Crossing): boolean;
  readonly usable?: boolean;
  readonly trailing?: boolean;
}

export interface Part {
  ahead?: Ahead;
  shell?: Shell;
  shellPriority?: number;
  judge?(door: Doorway): Doorway | null;
  fitted?(door: Doorway, load: Load): Doorway | null;
  readying?(door: Doorway, load: Load): Promise<unknown> | void;
  hold?(door: Doorway, load: Load, waited: number): boolean;
  left?(door: Doorway, load: Load): number | null | undefined;
  opened?(c: Crossing): void;
  crossing?(c: Crossing): void;
  crossed?(c: Crossing): void;
  update?(c: Crossing, dt: number): void;
  lingers?(c: Crossing, left?: number): boolean;
  closed?(c: Crossing): void;
  tick?(dt: number): void;
  rest?(): void;
}

export interface WalkIn {
  ctx: Ctx;
  owner: Owner;
  ahead: Ahead;
  readonly now: Crossing | null;
  near(): readonly Doorway[];
  serves?(hero: Open): boolean;
  doorway(hero: Open, exit: HeroExit): Doorway | null;
  shellColliders(door: Doorway): RAPIER.Collider[];
  showOnly(hero: Open, on: boolean): THREE.Object3D | null;
  readonly heading?: Doorway | null;
  readonly shell?: Shell;
}

export const opened = (h: Hero) => h as unknown as Open;
export const closed = (h: Open) => h as unknown as Hero;

export type PartMaker = (w: WalkIn) => Part | null | undefined;
