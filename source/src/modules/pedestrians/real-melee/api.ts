import type { V3 } from '../../../core/physics.ts';
import type { Anim, Appearance, Character } from '../../characters/api.ts';
import type { Fighter, MeleeBody } from '../../player/api.ts';
import type { Ped } from '../api.ts';

export type CastErrand = 'stand' | 'go';

export interface CastDouble {
  readonly position: V3;
  yaw: number;
  character(): Character | null;
  anim(): Anim | undefined;
  move(vx: number, vz: number, dt: number): void;
  play(anim: Anim, speed: number): void;
}

export interface CastClient {
  terms(ped: Ped): 'open' | 'shield' | null;
  seize(ped: Ped): boolean;
  held(grip: CastGrip, body: MeleeBody | null): void;
  after(grip: CastGrip, how: 'flee' | 'leave' | 'fight'): void;
  lost(grip: CastGrip): void;
  clear(a: V3, x: number, z: number): boolean;
}

export interface CastGrip {
  readonly ped: Ped;
  readonly errand: CastErrand;
  readonly home: V3;
  readonly homeYaw: number;
  readonly seated: boolean;
  readonly recalled: boolean;
  readonly jumped: boolean;
  readonly live: boolean;
  yaw: number;
  move(vx: number, vz: number, dt: number): void;
  play(anim: Anim, speed?: number): void;
  show(s: 'walk' | 'flee' | 'wait'): void;
  open(x: number, z: number): boolean;
  squared(f: Fighter): void;
  fight(): boolean;
  tick(dt: number): void;
  release(): void;
}

export interface CastLesson { landed(damage: number): void; passed(): void }

export interface CastBrawls {
  lesson(f: Fighter): CastLesson | null;
  swung(): void;
  serve(client: CastClient | null): void;
  double(d: CastDouble, look?: Appearance, name?: string): Ped;
  open(ped: Ped): boolean;
  brave(ped: Ped): boolean;
  lend(ped: Ped): MeleeBody | null;
  runDown(ped: Ped, knock: boolean): void;
}

declare module '../melee/api.ts' {
  interface Brawls {
    readonly cast?: CastBrawls;
    readonly afoot?: AfootRiders;
  }
}

export type AfootAnswer = 'fight' | 'complain' | 'flee';

export type AfootNow = 'busy' | 'fled' | 'calm' | 'gone';

export interface AfootRider {
  readonly ped: Ped;
  readonly body: Character | null;
  readonly drawn: boolean;
  readonly now: AfootNow;
  readonly fighting: boolean;
  readonly lent: boolean;
  follow(at: { pos: V3; readonly yaw: number } | null): void;
  readonly blows: number;
  answer(): AfootAnswer;
  walk(x: number, z: number, speed: number): boolean;
  stand(x: number, z: number): boolean;
  open(x: number, z: number): boolean;
  settle(now?: boolean): void;
  robbed(line: string): boolean;
  leave(flee: boolean): void;
  drop(): void;
}

export interface AfootRiders {
  witness(key: object, at: V3, heavy: boolean): void;
  put(key: object, at: V3, yaw: number, look: Appearance, punch: { dirX: number; dirZ: number; heavy: boolean; damage: number }, lent?: { body: Character; owner(): boolean; again?: boolean }): AfootRider | null;
  drawn(view: object | null, fn: () => void): () => void;
  seen(x: number, z: number): boolean;
  forget(key: object): void;
  judge(ped: Ped, heavy: boolean): AfootAnswer;
}
