import type { XZ } from '../../../core/data.ts';
import type { Creek } from './build.ts';
import type { Run } from './run.ts';
import type { AbutmentSpec } from './seams-spot.ts';
import type { Channel } from './water.ts';

export type { XZ };
export type Side = 'left' | 'right';
export type EdgeKind = 'natural' | 'mown' | 'stone' | 'sheet' | 'concrete';
export type Mode = 'grade' | 'lowered';

export interface SegmentDef { key: string; area: 'north' | 'campustown' | 'urbana' | 'branch'; axis: 'x' | 'z'; lo: number; hi: number; ways: string[] }

export interface Finish { layer: string; tint?: number; k?: number; wear?: number;
  ground?: string;
  blocks?: [number, number] }

export interface Tier {
  rise: number;
  batter?: number;
  tread?: number;
}

export interface Profile {
  edge?: EdgeKind;
  shift?: number;
  run?: number;
  tiers?: Tier[];
  shape?: [number, number | null, boolean?][];
  lip?: number;
  crest?: number;
  face?: Finish;
  top?: Finish;
  faces?: (Finish | null)[];
  bed?: Finish;
  bare?: boolean;
}

export interface BankAt {
  s: number;
  len: number;
  side: Side;
  x: number; z: number;
  level: number; ground: number;
  half: number; room: number;
  stretch: number;
}

export interface BankSpec {
  side?: Side | 'both';
  from?: number; to?: number;
  stretch?: number;
  blend?: number;
  mode?: Mode;
  profile: Profile | ((at: BankAt) => Profile);
}

export type WaterRock = { at: XZ; r: number; top: number };
export type WaterCover = { outline: XZ[]; under: number; top: number };

export interface StepSpec {
  s: number;
  drop: number;
  kind?: 'weir' | 'step' | 'riffle';
  run?: number;
  stretch?: number;
  crest?: Finish | null;
}

export interface WaterSpec {
  depth?: number; speed?: number; rough?: number;
  steps?: StepSpec[];
  rocks?: WaterRock[];
  along?(s: number, stretch: number): { depth?: number; speed?: number; rough?: number };
  covers?: WaterCover[];
  bare?: boolean | XZ[][];
  channel?(derived: Channel, stretch: number, live: [boolean, boolean], run: Run): Partial<Channel> | null;
}

export interface Segment {
  active: boolean;
  mode?: Mode;
  banks?: BankSpec[];
  water?: WaterSpec;
  blend?: number;
  free?: (0 | 1)[];
  abutments?: AbutmentSpec[];
  lining?: boolean;
  exits?: boolean;
  guards?: boolean;
  ownStone?: boolean;
  keepTerraces?: boolean;
  clearDecks?: boolean;
  build?(c: Creek): void;
}
