import type { Area, Prop, XZ } from '../../../../core/data.ts';
import type { GameEvents } from '../../../../core/types.ts';
import type { Anim, Appearance } from '../../../characters/api.ts';
import type { RideState, Vehicle } from '../../../vehicles/api.ts';
import type { Markers } from '../../fx.ts';
import type { Path } from '../../graph.ts';
import type { Icon } from '../../icons.ts';
import type { Session } from '../../packs.ts';
import type { Person } from '../../packs/encounters/stage.ts';
import type { Scenery } from '../../play-world/veo/keep.ts';
import type { Network } from '../../packs/veo/hubs.ts';
import type { Site, Sites } from '../../sites.ts';

export const LEAD = 'Robin';
export const TEAL = '#22c7b4', AMBER = '#ffb52e', VIOLET = '#b48cff';

export type Group = 'plain' | 'quirk' | 'stray';

export type Setting = 'class' | 'library' | 'dorm' | 'sport' | 'arts' | 'other';

export interface BikeKind {
  id: string;
  group: Group;
  title: string;
  blurb: string;
  icon: Icon;
  pay: number;
  extra: number;
  stuck?: boolean;
  weight?(ask: PlaceAsk): number;
  place?(ask: PlaceAsk): Spot | null;
  start(b: BikeCtx): BikeRun;
}

export interface PlaceAsk {
  ground: Ground;
  from: XZ;
  place: string;
  setting: Setting;
  near: number;
  far: number;
  leg: number;
  forced: boolean;
  rng: () => number;
  ok(p: XZ): boolean;
  usual(): Spot | null;
}

export interface Spot {
  at: XZ;
  yaw: number;
  where?: string;
  anchor?: XZ;
  tag?: string;
}

export interface Ground {
  readonly net: Network;
  readonly sites: Sites;
  readonly big: boolean;
  props(p: XZ, r: number, kind: RegExp): Prop[];
  areas(p: XZ, r: number, kinds: readonly string[]): { area: Area; edge: XZ; d: number }[];
  areaAt(p: XZ): string;
  landmarks(p: XZ, r: number): Site[];
  path(p: XZ, r?: number): { at: XZ; dx: number; dz: number; width: number } | null;
  beside(thing: XZ, toward: XZ, gap: number): XZ | null;
  name(p: XZ): string;
  way(a: XZ, b: XZ): Path;
}

export interface Meter { name: string;   value: number;   aside?: string;   line?: string }

export interface BikeCtx {
  readonly s: Session;
  readonly ground: Ground;
  readonly kind: BikeKind;
  readonly spot: Spot;
  readonly bike: Vehicle;
  readonly rng: () => number;
  readonly at: XZ;
  readonly phase: 'wait' | 'offer' | 'ride' | 'over';
  readonly riding: boolean;
  readonly ride: Readonly<RideState> | null;
  readonly t: number;
  readonly route: Path;
  readonly along: number;
  readonly nav: { path: Path; s: number } | null;
  readonly par: number;
  readonly goal: { at: XZ; name: string; setting: Setting };

  free(): void;
  say(text: string, who?: string): void;
  flash(text: string): void;
  sound(name: string, volume?: number, pitch?: number, there?: boolean | XZ): void;
  key(what: 'use' | 'boost' | 'bell' | 'hop' | 'brake'): string;

  prompt(label: string | (() => string), enabled: () => boolean, run: () => void): () => void;
  on<K extends keyof GameEvents>(name: K, fn: (e: GameEvents[K]) => void): void;
  own(fn: () => void): void;

  person(name: string, at: XZ, o?: CastOpts): Person;
  dismiss(p: Person): void;
  readonly scenery: Scenery;
  busy(p: Person): boolean;
  strain(p: Person): number;
  soothe(p: Person, points: number): void;
  act(a: Anim, seconds?: number, toward?: XZ): void;

  limit(top: number, dt: number, ease?: number): void;
  push(top: number, dt: number, gain?: number): void;

  beside(k: number, off: number): XZ;
  around(p: XZ, min: number, max: number): XZ;
  passed(p: XZ, r: number): boolean;
}

export interface CastOpts {
  look?: Partial<Appearance>;
  pose?: Anim;
  role?: 'client' | 'extra';
  face?: XZ | null;
  own?: boolean;
}

export interface BikeRun {
  offer?: string;
  brief?: string;
  seek?(): { at: XZ; text: string; own?: boolean } | null;
  tick?(dt: number): void;
  ready?(): void;
  mount?(): void;
  reroute?(): void;
  meter?(): Meter | null;
  draw?(fx: Markers): void;
  score(): number;
  finish?(score: number): string | void;
  end?(): void;
  pilot?(): PilotHint | null;
}
export interface PilotHint { to?: XZ; use?: boolean; wait?: boolean; top?: number; boost?: boolean; bell?: boolean; hop?: boolean }

export type Slice = readonly BikeKind[];
