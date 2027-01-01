import type { Path } from '../../graph.ts';
import type { Atlas, Leg } from '../../packs/story/atlas.ts';
import type { Line } from '../../packs/story/cast.ts';
import type { Base, World } from '../../packs/story/chapter.ts';
import type { PropKind } from '../../packs/story/props.ts';
import type { Ride, Stage } from '../../packs/story/stage.ts';
import type { Step } from '../../plan.ts';
import type { Lot } from '../../play-world/wake/ground.ts';
import type { Site } from '../../sites.ts';


export type Perk =
  | 'reach'
  | 'chance'
  | 'headstart'
  | 'cheer';

export const PERKS: Record<Perk, string> = {
  reach: 'Sal reaches further for cargo',
  chance: 'Mo and Sal shrug off more slip-ups',
  headstart: 'Extra time to beat Mo and get home',
  cheer: 'Everything you save pays more',
};

export interface Echo {
  lines: Line[];
  tag?: string;
  prop?: PropKind;
}

export interface Roused extends Echo {
  id: string;
  perk: Perk;
  mark: number;
  ride?: Line;
}

export type ForkKind = 'prize' | 'cutoff';
export interface ForkResult { kind: ForkKind; took: 'stayed' | 'won' | 'lost';   treasure?: string }

export interface Haul {
  got: number; of: number;
  forks: ForkResult[];
  treasures: string[];
  headstart: number;
}

export interface Homecoming extends Echo {
  id: string;
  mark: number;
}

export interface Run {
  seed: number;
  roused?: Roused;
  haul?: Haul;
  home?: Homecoming;
}

type Kept = [number, number] & { run?: Run };

export function runOf(st: Stage, seed = 0): Run {
  const d = st.s.data;
  const kept: Kept = d.saved ?? (d.saved = [1, 1]);
  return (kept.run ??= { seed });
}

export function keepSaved(st: Stage, got: number, of: number) {
  const run = runOf(st), kept: Kept = [got, of];
  kept.run = run;
  st.s.data.saved = kept;
}


export interface Scene {
  w: World;
  A: Atlas;
  base: Base;
  cafe: Site;
  leg: Leg;
  forks?: Path[];
  home: Leg;
  truck: Ride;
  retry: boolean;
  seed: number;
  rng(part: string): () => number;
  force(part: string): string | undefined;
}

export interface Rouse {
  stage?(lot: Lot): void;
  setup?(st: Stage): void;
  steps: Step[];
}

export interface Homeward {
  stage?(lot: Lot): void;
  setup?(st: Stage): void;
  step: Step;
}

export type MakeRouse = (scene: Scene) => Rouse;
export type MakeHomeward = (scene: Scene) => Homeward;
