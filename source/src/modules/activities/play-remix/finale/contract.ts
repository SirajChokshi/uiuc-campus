import type { XZ } from '../../../../core/data.ts';
import type { Anim } from '../../../characters/api.ts';
import type { Vehicle } from '../../../vehicles/api.ts';
import type { Icon } from '../../icons.ts';
import type { Atlas, Stop } from '../../packs/story/atlas.ts';
import type { Line, Who } from '../../packs/story/cast.ts';
import type { Base, World } from '../../packs/story/chapter.ts';
import type { Wayside } from '../../packs/story/enroute.ts';
import type { Mischief } from '../../packs/story/mayhem.ts';
import type { Person } from '../../packs/story/person.ts';
import type { PropKind } from '../../packs/story/props.ts';
import type { Char, Stage } from '../../packs/story/stage.ts';
import type { Step } from '../../plan.ts';

export type CrewId = 'arlo' | 'bea' | 'sal';
export const CREW: readonly CrewId[] = ['arlo', 'bea', 'sal'];
export type Rank = 0 | 1 | 2;
export type Placed = ReturnType<Stage['prop']>;

export const TIRES = 1, PARTY = 2;

export interface Outcome {
  who: CrewId;
  variant: string;
  rank: Rank;
  score: number;
  choice?: 'bold' | 'safe';
    implied?: boolean;
  note?: string;
}

export interface Ledger {
  seed: number;
  done: Outcome[];
  arrival?: { won: boolean; note?: string; choice?: string };
}

export interface Theme {
  name: string;
  claim: Line;
  perk: string;
}

export interface Call {
  readonly st: Stage;
  readonly A: Atlas;
  readonly w: World;
  readonly who: CrewId;
  readonly variant: string;
  readonly rank: Rank;
  readonly stop: Stop;
  readonly spot: XZ;
  readonly allies: readonly CrewId[];
  readonly ally: CrewId | undefined;
  readonly heat: number;
  readonly past: { fund: number; chip: number; joined: number };
  readonly rng: () => number;
  readonly data: Record<string, any>;

  member(): Person;
  bringAlly(): Person | undefined;
  extra(who: Who, at: XZ, pose?: Anim, face?: XZ): Person;
  prop(kind: PropKind, at: XZ, yaw?: number, spin?: boolean): Placed;
  cleanup(fn: () => void): void;
  open(a: XZ, b: XZ): boolean;
  ground(from: XZ, d: number, yaw: number): XZ;
  by<T>(list: readonly [T, T, T]): T;
  result(score: number, more?: { choice?: Outcome['choice']; note?: string }): void;
  retime(par: number): void;
}

export interface Variant {
  id: string;
  title: string;
  plea: readonly [Line, Line, Line];
  places?: (string | RegExp)[];
  onFoot: boolean;
  par(c: Pick<Call, 'heat' | 'rank' | 'ally'>): number;
  way?(c: Call): Wayside | undefined;
  prepare?(c: Call): void;
  play(c: Call): Step[];
  aboard?: Line;
}

export interface Member {
  who: CrewId;
  color: string;
  icon: Icon;
  places: (string | RegExp)[];
  theme: Theme;
  variants: Variant[];
  aboard: Line;
  withChip: Line;
  load?: PropKind;
  stunts?: Mischief;
  banter?: Partial<Record<'crash' | 'fast' | 'drift' | 'horn', Line[]>>;
}

export interface Grounds {
  w: World;
  A: Atlas;
  base: Base;
  gate: Stop;
  lawn: XZ;
  back: XZ;
  facing: number;
  fans: Who[];
}

export interface Fair extends Grounds {
  st: Stage;
  ledger: Ledger;
  host: CrewId;
  theme: Theme;
  last: CrewId;
  riders: Char[];
  score: number;
  outcome(who: CrewId): Outcome;
  past: Call['past'];
  from: Stop;
  boost(w: Wayside): Wayside;
  chipCar(): Vehicle | null;
  at(ahead: number, right: number): XZ;
}

export interface Arrival {
  par: { drive: number; walk: number };
  dress(f: Fair): void;
  drive(f: Fair): Step;
  walk(f: Fair): Step;
  curtain(f: Fair): Line[];
}
