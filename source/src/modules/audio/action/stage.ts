import type { Ctx, GameEvents } from '../../../core/types.ts';
import type { Vehicle } from '../../vehicles/api.ts';
import type { Engines } from '../engines.ts';
import type { SoundDef, Surface } from '../library.ts';
import type { Mixer, PlayOpts } from '../mixer.ts';
import type { Cue } from './model.ts';
import type { Shot } from './voicing.ts';

export type On = <K extends keyof GameEvents>(k: K, f: (p: GameEvents[K]) => void) => void;
export interface Out {
  play(cues: Cue[], o?: PlayOpts, scale?: number): void;
  from(v: Vehicle, mine: boolean): PlayOpts;
  ground(v: Vehicle): Surface;
  floor(): Surface;
}
export interface Pending { fam?: string; def: SoundDef; o: PlayOpts }

export interface Part {
  request?(def: SoundDef, o: PlayOpts): boolean;
  update?(dt: number): void;
  settle?(queue: Pending[], held: Pending[]): void;
}

export interface Stage { ctx: Ctx; m: Mixer; e: Engines; shot: Shot; out: Out; on: On; queue: Pending[]; held: () => Pending[] }
