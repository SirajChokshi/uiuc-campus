import type { XZ } from '../../../../core/data.ts';
import type { Anim, Appearance, Gender } from '../../../characters/api.ts';
import type { Icon } from '../../icons.ts';
import type { Bar } from '../../packs/jobs/panel.ts';
import type { Rng, Roads, Stop } from '../../packs/jobs/roads.ts';
import type { Figure, Shift } from '../../packs/jobs/shift.ts';
import type { Role } from '../../play-real/api.ts';

export type { Anim, Appearance, Bar, Icon, Rng, Roads, Stop, XZ };
export type Outfit = NonNullable<Appearance['outfit']>;


export type Setting = 'green' | 'sport' | 'study' | 'dorm' | 'food' | 'stage' | 'plaza' | 'shop' | 'street';

export interface Venue {
  name: string;
  setting: Setting;
  at: XZ;
  stop: Stop;
  known: boolean;
}

export interface VenueAsk {
  settings: readonly Setting[];
  from?: XZ;
  near?: number; far?: number;
  avoid?: XZ[];
  prefer?: RegExp;
  accept?: (v: Venue) => boolean;
  fallback?: boolean;
}

export interface Dest {
  id: string;
  name: string;
  kind: 'clinic' | 'tent' | 'home' | 'other';
  stop: Stop;
  worth: number;
  perk: string;
  time?: number;
  kits?: number;
  room?: number;
  pay?: number;
  thanks?: string;
  icon?: Icon;
  color?: string;
}


export interface PlanCtx {
  roads: Roads;
  from: XZ;
  home: XZ;
  near: number; far: number;
  level: number;
  hard: number;
  step: number;
  rng: Rng;
  avoid: XZ[];
  rough: boolean;
  variant?: string;
  before: readonly CallSpec[];
  shared: boolean;
  seats: number;
  care: readonly Dest[];
  venue(ask: VenueAsk): Venue | null;
  name(role?: string): string;
  drive(a: XZ, b: XZ): number;
}

export interface CallSpec<D = unknown> {
  kind: string;
  variant: string;
  title: string;
  venue: Venue;
  stop: Stop;
  people?: Record<string, Gender>;
  radio: string;
  work: number;
  end: XZ;
  weight?: number;
  icon?: Icon;
  data: D;
}

export interface CallDef<D = any> {
  kind: string;
  variants: readonly string[];
  slot: 'open' | 'any' | 'finale';
  from?: number;
  overlap?: boolean;
  plan(c: PlanCtx): CallSpec<D> | null;
  make(desk: Desk<D>): CallRun;
}


export interface Actor {
  readonly p: XZ;
  readonly yaw: number;
  readonly moving: boolean;
  readonly held: boolean;
  readonly gone: boolean;
  readonly fig: Figure | null;
  play(anim: Anim, or?: Anim): void;
  act(anim: Anim, seconds?: number): void;
  face(q: XZ): void;
  walk(to: XZ | (() => XZ), speed: number, arrive?: () => void, then?: Anim): void;
  follow(path: readonly XZ[], speed: number, arrive?: () => void, then?: Anim): void;
  stop(then?: Anim): void;
}

export interface Lines { hello?: string; ride?: string; thanks?: string; ouch?: readonly string[] }

export interface PatientOpts {
  name: string;
  outfit?: Outfit;
  look?: Partial<Appearance>;
  at?: XZ;
  stop?: Stop;
  pose?: Anim;
  greet?: boolean;
  comfort?: number;
  patience?: number;
  fragile?: number;
  seats?: number;
  pickup?: 'auto' | 'manual';
  radius?: number;
  dests?: Dest[];
  tag?: string;
  goal?: string;
  bonus?: number;
  priority?: number;
  lines?: Lines;
  standby?: boolean;
  data?: Record<string, any>;
}

export type PatientState = 'waiting' | 'boarding' | 'aboard' | 'done' | 'lost';

export interface Patient {
  readonly name: string;
  readonly look: Appearance;
  readonly state: PatientState;
  readonly p: XZ;
  readonly actor: Actor | null;
  readonly standby: boolean;
  readonly dest?: Dest;
  readonly score: number;
  comfort: number;
  drain: number;
  rideDrain: number;
  fragile: number;
  seats: number;
  stop: Stop;
  pickup: 'auto' | 'manual';
  radius: number;
  dests: Dest[];
  tag: string;
  goal: string;
  bonus: number;
  priority: number;
  lines: Lines;
  data: Record<string, any>;
}


export interface ErrandOpts {
  text: string;
  at: XZ | (() => XZ);
  how?: 'park' | 'pass' | 'walk' | 'either';
  park?: XZ;
  radius?: number;
  dwell?: number;
  optional?: boolean;
  suggest?: () => boolean;
  priority?: number;
  icon?: Icon;
  color?: string;
  label?: string;
  enabled?: () => boolean;
  repeat?: boolean;
  run(): void;
}
export interface Errand { readonly done: boolean; text: string; cancel(): void }

export interface Act { label(): string; ready(): boolean; run(): void;   auto?(bold: boolean): boolean }

export interface Feel {
    readonly speed: number;
    readonly brake: number; readonly turn: number;
    readonly rough: number;
    readonly strain: number;
}

export interface Advice {
    to?: XZ;
    walk?: XZ;
  cruise?: number; gentle?: boolean; stop?: boolean;
    wait?: boolean;
}

export interface Result { score: number; title?: string; note?: string; bye?: [string, string] }


export interface Desk<D = any> {
  readonly spec: CallSpec<D>;
  readonly data: D;
  readonly roads: Roads;
  readonly level: number;
  readonly hard: number;
  readonly rng: Rng;
  readonly sh: Shift<unknown> | null;
  readonly t: number;
  readonly me: XZ;
  readonly car: XZ;
  readonly carYaw: number;
  readonly driving: boolean;
  readonly feel: Feel;
  readonly time: number;
  readonly care: readonly Dest[];
  readonly patients: readonly Patient[];
  readonly aboard: readonly Patient[];
  readonly seats: number;
  readonly free: number;
  readonly loading: boolean;
  kits: number;
  hold: boolean;
  bonus: number;
  slack?: number;

  patient(o: PatientOpts): Patient;
  wake(p: Patient): void;
  board(p: Patient): boolean;
  escort(p: Patient, speed?: number): void;
  release(p: Patient, score: number, bye?: Anim): void;
  soothe(p: Patient, by: number): void;

  errand(o: ErrandOpts): Errand;
  extra(at: XZ, o?: { outfit?: Outfit; look?: Partial<Appearance>;   group?: string; pose?: Anim; face?: XZ; role?: Role; name?: string; ready?: (a: Actor) => void }): { readonly actor: Actor | null; dismiss(bye?: Anim): void };
  prop(id: string, at: XZ, yaw?: number): void;
  mark(at: XZ | (() => XZ), label: string, o?: { icon?: Icon; color?: string }): () => void;

  radio(text: string | readonly string[]): void;
  say(who: string, text: string | readonly string[]): void;
  chat(who: string, text: string | readonly string[]): boolean;
  any<T>(list: readonly T[]): T;
  tell(text: string, note?: string, tone?: 'good' | 'warn' | 'bad' | 'info'): void;
  sound(name: string, volume?: number): void;
  addTime(sec: number): void;
  award(share: number, what: string, note?: string): void;
  chose(choice: string, option: string): void;
  later(t: number, fn: () => void): void;
  drive(a: XZ, b: XZ): number;
  finish(r?: Partial<Result>): void;
}

export interface CallRun {
  start?(): void;
  tick?(dt: number): void;
  boarded?(p: Patient): void;
  dropped?(p: Patient, d: Dest): void;
  lost?(p: Patient): void;
  crashed?(force: number): void;
  bars?(): Bar[];
  hint?(): string;
  act?: Act;
  afoot?(): boolean;
  advise?(bold: boolean): Advice | null;
  end?(): void;
}
