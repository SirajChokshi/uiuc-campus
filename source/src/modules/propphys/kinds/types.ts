
export type Material = 'metal' | 'wood' | 'plastic' | 'rubber' | 'stone' | 'glass';
export type Stuff = Material | 'cardboard' | 'cloth' | 'foliage';
export type Fixing = 'loose' | 'fixed' | 'solid';
export type Tendency = 'auto' | 'shove' | 'tip' | 'bend' | 'snap';
export type Anchor = 'free' | 'wheeled' | 'flexible' | 'bolted' | 'embedded' | 'plumbed' | 'structural';
export type Outcome = 'hold' | 'shove' | 'tip' | 'topple' | 'bend' | 'snap' | 'shatter';
export type Debris = 'none' | 'litter' | 'paper' | 'cardboard' | 'splinters' | 'planks' | 'plastic' | 'metal' | 'shards' | 'chips' | 'soil' | 'cloth';
export type Water = 'gush' | 'spurt';
export type Basis = 'kind' | 'model' | 'guess' | 'unknown';

export interface Size { x: number; y: number; z: number }

export interface Query {
  source?: string;
  id?: string;
  kind?: string;
  model?: string;
  material?: string;
  mass?: number;
  post?: boolean;
  panel?: boolean;
  size?: Readonly<Size>;
  tags?: Readonly<Record<string, string>>;
  low?: boolean;
  fixed?: boolean;
  beacon?: boolean;
  lit?: boolean;
  drawn?: boolean;
  mapped?: string;
}

export interface ManifestEntry {
  id: string;
  name?: string;
  category?: string;
  subcategory?: string;
  tags?: readonly string[];
  scale?: { size_m?: readonly number[]; origin?: string };
  collider?: { type?: string };
  extra?: Readonly<Record<string, unknown>>;
}

export interface Band {
  readonly outcome: Exclude<Outcome, 'hold'>;
  readonly speed: number;
  readonly energy: number;
}

export interface Scatter { readonly style: Debris; readonly amount: number; readonly color?: number }

export interface Profile {
  readonly family: string;
  readonly fixing: Fixing;
  readonly mass: number;
  readonly material: Material;
  readonly outcome: Tendency;
  readonly threshold: number;
  readonly snapAt?: number;
  readonly minSpeed?: number;
  readonly fractureAt?: number;
  readonly gush?: boolean;
  readonly friction: number;
  readonly restitution: number;
  readonly bikes?: boolean;
  readonly fx: Readonly<Record<string, unknown>>;

  readonly id: string;
  readonly stuff: Stuff;
  readonly anchor: Anchor;
  readonly breakable: boolean;
  readonly speed: number;
  readonly bands: readonly Band[];
  readonly typical: Outcome;
  readonly debris: Scatter;
  readonly water?: Water;
  readonly lightsOut?: true;
  readonly glass?: true;
  readonly sparks?: true;
  readonly effective: number;
  readonly basis: Basis;
  readonly why?: string;
}
