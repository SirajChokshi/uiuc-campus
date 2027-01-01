import { partAllowed } from '../../peaceful-story/gate.ts';
import { actorOf, roleOn, stamp } from '../../play-story/people.ts';
import type { XZ } from '../../../../core/data.ts';
import type { V3 } from '../../../../core/physics.ts';
import type { Ctx } from '../../../../core/types.ts';
import type { Anim, Character, Gender } from '../../../characters/api.ts';
import type { NpcOptions } from '../../../pedestrians/api.ts';
import type { Vehicle } from '../../../vehicles/api.ts';

export interface Actor {
  readonly position: V3;
  readonly yaw: number;
  readonly state?: string;
  readonly speed?: number;
  walkTo(at: XZ, opts?: { speed?: number; run?: boolean; within?: number }): Promise<boolean>;
  follow(target: () => XZ, opts?: { gap?: number; run?: boolean; speed?: number; catchUp?: boolean; mark?: boolean }): void;
  enter?(v: Vehicle, opts?: { seat?: 'driver' | 'passenger'; run?: boolean; instant?: boolean }): Promise<boolean>;
  exit?(opts?: { instant?: boolean }): Promise<boolean>;
  dismiss?(opts?: { speed?: number; delay?: number }): Promise<boolean>;
  readonly vehicle?: Vehicle | null;
  teleport?(at: XZ, yaw?: number): void;
  stop(): void;
  face(at: XZ): void;
  play(anim: Anim): void;
  say(text: string): void;
  lookAt?(at: V3 | null, seconds?: number): void;
  emote?(anim: Anim | null, seconds?: number, upper?: boolean): number;
  remove(): void;
  readonly gender?: Gender;
  readonly role?: string;
  recast?(role: string, o?: { name?: string; gender?: Gender }): void;
}
interface PedExtras { spawnActor?(at: XZ, yaw: number, opts?: NpcOptions): Actor | null }
interface ScoreExtras { setIntensity?(level: number | null, mood?: 'explore' | 'quest' | 'drive' | 'chase'): void }
interface GestureExtras { oneShot?(anim: Anim, opts?: { seconds?: number; upper?: boolean }): number }
interface DriveExtras {
  pursue?(v: Vehicle, target: () => XZ, opts?: { speed?: number; gap?: number; mode?: 'follow' }): void;
  race?(v: Vehicle, points: XZ[], opts?: { speed?: number; skill?: number }): Promise<boolean>;
  driver?(v: Vehicle): { state: string; remaining: number; progress: number } | null;
}
interface MoveExtras { focusCamera?(target: V3 | (() => V3) | null, opts?: { seconds?: number; distance?: number }): void; perform?(anim: Anim, seconds?: number, opts?: { face?: number; hold?: boolean }): Promise<boolean>; performing?: Anim | null; boarding?: string | null; traversing?: string | null;
  cameraShot?(shot: (() => { from: V3; at: V3; fov?: number }) | null, opts?: { blend?: number; collide?: boolean; smooth?: number; releaseOnLook?: boolean }): void;
  cameraShotActive?: boolean;
  cameraAccent?(a: { fov?: number; push?: number; seconds?: number; strength?: number }): void;
}
interface RideExtras { handling?: { drift?: number; lateral?: number } }

export function attempt<T>(fn: () => T): T | undefined {
  try { return fn(); } catch (e) { console.warn('[story] optional api', e); return undefined; }
}

export const spawnActor = (ctx: Ctx, at: XZ, yaw: number, o: NpcOptions) => {
  const look = o.appearance;
  const worn = look && look.outfit !== 'player' ? stamp(look, { name: o.name, role: roleOn(look, o.role), gender: o.gender }, ctx.services.characters) : look;
  return attempt(() => (ctx.services.pedestrians as PedExtras | undefined)?.spawnActor?.(at, yaw, worn ? { ...o, ...actorOf(worn, o.role) } : o)) ?? null;
};
export const drivers = (ctx: Ctx) => ctx.services.traffic as (Ctx['services']['traffic'] & DriveExtras) | undefined;
export const mover = (ctx: Ctx) => ctx.services.player as Ctx['services']['player'] & MoveExtras;
export const drifting = (v: Vehicle) => (v as Vehicle & RideExtras).handling?.drift ?? (Math.abs(v.speed) > 8 ? (v.slip ?? 0) * 0.9 : 0);
export const gestures = (c: Character) => c as Character & GestureExtras;
export const score = (ctx: Ctx, level: number | null, mood?: 'quest' | 'drive' | 'chase') => attempt(() => (ctx.services.audio as ScoreExtras | undefined)?.setIntensity?.(level, mood === 'chase' && !partAllowed('drive:music-chase') ? 'drive' : mood));
export const anim = (ctx: Ctx, rich: string, plain: Anim): Anim => (attempt(() => ctx.services.characters?.clipInfo?.(rich as Anim)) ? (rich as Anim) : plain);
