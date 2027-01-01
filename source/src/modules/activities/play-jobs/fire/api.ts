import type * as THREE from 'three/webgpu';
import type { Building, XZ } from '../../../../core/data.ts';
import type { Ctx } from '../../../../core/types.ts';
import type { Anim, Appearance, Gender } from '../../../characters/api.ts';
import type { SpawnOpts, Vehicle, VehicleKind } from '../../../vehicles/api.ts';
import type { Markers } from '../../fx.ts';
import type { Icon } from '../../icons.ts';
import type { Bar } from '../../packs/jobs/panel.ts';
import type { Rng, Roads, Stop } from '../../packs/jobs/roads.ts';
import type { Tank } from '../../packs/jobs/rules.ts';
import type { Figure, Shift } from '../../packs/jobs/shift.ts';
import type { Sim } from './sim/sim.ts';

export type V3 = { x: number; y: number; z: number };
export type Extra = Record<string, any>;

export const KINDS = ['building', 'car', 'dumpster', 'tailgate', 'rescue', 'triage', 'finale'] as const;
export type Kind = (typeof KINDS)[number];

export const RANGE = 34;
export const REACH = 24;
export const MOST_LIT = 5;


export type Setting = 'kitchen' | 'dorm' | 'apartments' | 'house' | 'campus' | 'lot' | 'kerb' | 'tailgate';

export interface Facade {
  building: Building;
  at: XZ;
  along: XZ; out: XZ;
  width: number;
  base: number; height: number;
  floors: number;
  door?: number;
}

export interface Place {
  setting: Setting;
  name: string;
  stop: Stop;
  center: XZ;
  facade?: Facade;
  rear?: boolean;
  bays?: { at: XZ; yaw: number }[];
  lot?: string;
  extra?: Extra;
}

export interface Ask {
  from: XZ;
  near: number; far: number;
  settings: readonly Setting[];
  avoid: readonly XZ[];
  home?: XZ;
  rng: Rng;
  rough?: boolean;
  width?: number;
  rear?: boolean;
  bays?: number;
  accept?: (p: Place) => boolean;
}


export type Form = 'window' | 'door' | 'roof' | 'car' | 'tank' | 'dumpster' | 'bin' | 'grease' | 'gas' | 'grill' | 'table' | 'transformer';

export interface SpotSpec {
  form: Form;
  label: string;
  at: XZ;
  up: number;
  base?: number;
  yaw: number;
  tough: number;
  lit?: number;
  hazard?: boolean;
  wave?: number;
  on?: number;
  car?: { kind: VehicleKind; model?: string; color?: string };
  post?: XZ;
  model?: string;
  facade?: Facade;
  extra?: Extra;
}

export interface ChainSpec { row: number[]; every: number; hold: number; extra?: Extra }
export interface HazardSpec { at: number; source: number; fuse: number; catches?: number; extra?: Extra }
export interface StakesSpec { at: number; fuse: number; what: string; catches?: number; extra?: Extra }
export interface SurgeSpec { at: number; catches: number[]; extra?: Extra }
export interface VictimSpec {
  name: string;
  gender?: Gender;
  role: string;
  at: XZ;
  safe: XZ;
  blockers: number[];
  fuse: number;
  how: 'door' | 'cornered' | 'car' | 'roof';
  car?: number;
  up?: number;
  extra?: Extra;
}

export interface Recipe { spots: SpotSpec[]; chains?: ChainSpec[]; hazards?: HazardSpec[]; stakes?: StakesSpec[]; surges?: SurgeSpec[]; victims?: VictimSpec[]; extra?: Extra }

export interface Lines {
  title: string;
  call: string;
  go: string;
  goal: string;
  advice: string;
  who: string; here: string; bye: string;
}

export interface Call {
  kind: Kind;
  variant: string;
  place: Place;
  stop: Stop;
  time: number;
  recipe: Recipe;
  lines: Lines;
  hydrant: { at: XZ; yaw: number; hookup: XZ; mapped?: boolean };
  crowd?: XZ[];
  decor?: { form: Form; at: XZ; yaw: number; car?: SpotSpec['car'] }[];
  extra?: Extra;
}

export interface PlanCtx {
  roads: Roads; from: XZ; home: XZ; near: number; far: number;
  level: number;   step: number;
  rng: Rng; avoid: readonly XZ[]; rough: boolean;
  variant?: string;
  before: readonly Call[];
}

export interface KindDef {
  kind: Kind;
  variants: readonly string[];
  plan(c: PlanCtx): Call | null;
  live?(crew: Crew): Behaviour;
}

export interface FirePlan { scenes: Call[];   tank: number; extra?: Extra }


export interface Spot {
  readonly i: number;
  readonly spec: SpotSpec;
  at: XZ;
  src: V3;
  vehicle?: Vehicle;
  prop?: THREE.Object3D;
  dist: number;
}

export interface Behaviour {
  arrive?(): void;
  tick?(dt: number): void;
  on?(e: SimEvent): boolean | void;
  goal?(): string | undefined;
  hint?(): string | undefined;
  bars?(bars: Bar[]): Bar[];
  busy?(): boolean;
  paint?(fx: Markers): void;
  end?(): void;
}

export interface Crew {
  readonly shift: Shift<FirePlan>;
  readonly ctx: Ctx;
  readonly call: Call;
  readonly index: number;
  readonly level: number;
  readonly sim: Sim;
  readonly spots: readonly Spot[];
  readonly tank: Tank;
  readonly ride: Vehicle;
  readonly here: XZ;
  readonly aim: Spot | null;
  readonly spraying: boolean;
  readonly dousing: boolean;
  readonly arrived: boolean;
  readonly onScene: number;
  readonly refilling: boolean;
  readonly picked?: boolean;
  aimAt(i: number | null): void;
  actor(at: XZ, yaw: number, anim?: Anim, look?: Partial<Appearance>): Figure | null;
  vehicle(kind: VehicleKind, at: XZ, yaw: number, o?: SpawnOpts): Vehicle | null;
  prop(form: Form | 'cone' | 'chair' | 'hydrant', at: XZ, yaw: number, model?: string): THREE.Object3D;
  add(spec: SpotSpec): Spot | null;
  own(off: () => void): void;
  send<K extends keyof FireEvents>(name: K, e: FireEvents[K]): void;
  mark(key: object, at: V3, icon: Icon): void;
}


export type SimEvent =
  | { type: 'out'; at: number }
  | { type: 'caught'; at: number; from: number }
  | { type: 'warn'; at: number; what: ThreatKind }
  | { type: 'soaked'; at: number }
  | { type: 'cooled'; at: number }
  | { type: 'blown'; at: number; source: number }
  | { type: 'freed'; who: number }
  | { type: 'fled'; who: number }
  | { type: 'saved'; at: number; what: string }
  | { type: 'lost'; at: number; what: string }
  | { type: 'held'; at: number }
  | { type: 'burst'; at: number }
  | { type: 'wave'; wave: number };

export type ThreatKind = 'victim' | 'stakes' | 'hazard' | 'spread' | 'surge';
export interface Threat { at: number; what: ThreatKind; label: string; left: number; share: number; cost: number; who?: number }


export interface FireEvents {
  'fire:incident': { phase: 'dispatch' | 'arrive' | 'done' | 'abandon'; kind: Kind; variant: string; title: string; place: string; setting: Setting; index: number; count: number; at: V3; setbacks?: number; score?: number };
  'fire:spread': { at: V3; from: V3; form: Form; label: string };
  'fire:warn': { at: V3; what: ThreatKind; label: string };
  'fire:out': { at: V3; form: Form; left: number };
  'fire:rescue': { at: V3; name: string; saved: boolean };
  'fire:outcome': { at: V3; what: ThreatKind; good: boolean; label: string };
  'fire:target': { at: V3; label: string; form: Form };
  'fire:wave': { at: V3; wave: number };
  'fire:water': { state: 'low' | 'empty' | 'refill' | 'full'; at: V3 };
}

declare module '../../../../core/types.ts' {
  interface GameEvents extends FireEvents {}
}

export interface FireState {
  readonly kind: Kind; readonly variant: string; readonly title: string; readonly place: string; readonly setting: Setting;
  readonly index: number; readonly count: number; readonly level: number;
  readonly phase: 'drive' | 'scene' | 'between';
  readonly water: number; readonly spraying: boolean; readonly dousing: boolean; readonly refilling: boolean;
  readonly burning: number; readonly setbacks: number;
  readonly aim: number;
  readonly spots: readonly { readonly i: number; readonly label: string; readonly form: Form; readonly at: V3; readonly heat: number; readonly targetable: boolean }[];
  readonly threats: readonly Threat[];
  readonly victims: readonly { readonly name: string; readonly at: V3; readonly state: 'trapped' | 'freed' | 'fled'; readonly share: number }[];
}
