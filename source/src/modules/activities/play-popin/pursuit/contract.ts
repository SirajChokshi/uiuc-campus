import type { XZ } from '../../../../core/data.ts';
import type { Ctx, GameEvents } from '../../../../core/types.ts';
import type { Appearance, Gender } from '../../../characters/api.ts';
import type { Vehicle, VehicleKind } from '../../../vehicles/api.ts';
import type { Markers } from '../../fx.ts';
import type { Path } from '../../graph.ts';
import type { Icon } from '../../icons.ts';
import type { Bar } from '../../packs/jobs/panel.ts';
import type { Rng, Roads, Stop } from '../../packs/jobs/roads.ts';
import type { Figure, Shift } from '../../packs/jobs/shift.ts';
import type { CaseKind, CaseRef, DriveStyle, MarkKind, Phase, PursuitView, Reach, Setting, StopHow } from './api.ts';


export interface Place { name: string; setting: Setting; stop: Stop; ground: XZ }

export interface Persona {
  name: string; what: string;
    gender?: Gender;
    bolt: string;
    order: string; back: string;
    ouch: string; fret: string; yield: string;
    run?: string;
}

export interface CaseSpec {
  kind: CaseKind; index: number; count: number; level: number; reach: Reach;
    title: string;
    tip: string;
    dispatch: string;
  place: Place;
    distance: number;
    time: number;
  who: Persona; car: VehicleKind; color: string; look: Appearance;
    partner: { who: Persona; car: VehicleKind; color: string; look: Appearance };
  style: DriveStyle;
    pace: number;
    toughness: number;
    worn: number;
    bails: boolean;
    tricks: number;
}

export interface Ledger { leads: number; alarms: number; escapes: number; results: CaseResult[] }

export interface CaseResult { kind: CaseKind; caught: boolean; how: StopHow | null; score: number; seconds: number; choices: string[] }

export interface Slot { kind: CaseKind; reach: Reach }

export interface Atlas {
  readonly roads: Roads;
  readonly big: boolean;
  readonly places: readonly Place[];
  pick(what: CaseKind | 'hideout' | 'meetup', from: XZ, reach: Reach | [number, number], rng: Rng, avoid?: readonly Place[], home?: XZ): Place | null;
  groundNear(p: XZ, within?: number): { name: string; at: XZ } | null;
}

export interface Chain {
  readonly slots: readonly Slot[];
  readonly backup: number;
  next(i: number, from: XZ, ledger: Ledger): CaseSpec | null;
  forgives(spec: CaseSpec, ledger: Ledger): boolean;
  score(spec: CaseSpec, o: Outcome, seconds: number): number;
  closing(ledger: Ledger, last: CaseSpec): { note: string; finale: [string, string] };
}


export interface RouteOpts {
    toward?: XZ;
    shun?: Path | null;
    avoid?: XZ;
}

export interface Routes {
  way(a: XZ, b: XZ, style?: DriveStyle, yaw?: number): Path | null;
  escape(p: XZ, yaw: number, from: XZ, style: DriveStyle, len: number, rng: Rng, o?: RouteOpts): Path | null;
  laneOn(path: Path, s: number): { at: XZ; yaw: number };
  straightOn(path: Path, lo: number, hi: number): number | null;
}

export interface DriveOpts {
    final?: boolean;
    calm?: boolean;
}

export interface Driver {
  readonly v: Vehicle;
  readonly at: XZ;
    speed: number;
    skill: number;
  readonly path: Path | null;
    readonly s: number;
  readonly left: number;
  readonly final: boolean;
  readonly arrived: boolean;
    readonly routed: boolean;
  readonly state: 'parked' | 'drive' | 'halt' | 'still';
  ahead(d: number): XZ;
  go(path: Path | null, o?: DriveOpts): void;
  halt(): void;
  hold(on: boolean): void;
  tick(dt: number): void;
}

export interface PaceIn { style: DriveStyle; level: number; gap: number;   integrity: number;   pace: number; scale: number;   t: number}

export interface Tactics {
  readonly skill: number;
  pace(p: PaceIn): number;
  tick(dt: number, d: Driver, p: PaceIn): string | null;
  evade(d: Driver, block: XZ): boolean;
  pilot?(bold: boolean): PilotHint | null;
}


export interface Grip {
    readonly integrity: number;
  readonly disabled: boolean;
  readonly how: StopHow | null;
    readonly holding: number;
  readonly holdKind: 'pin' | 'box' | null;
    readonly busy: boolean;
    readonly pace: number;
    readonly pitReady: Vehicle | null;
  hurt(amount: number): void;
  stop(how: StopHow): void;
  attackers(list: Vehicle[]): void;
  tick(dt: number): void;
  release(): void;
}


export interface Suspect {
  readonly who: Persona;
  readonly look: Appearance;
  readonly v: Vehicle;
  readonly d: Driver;
  readonly at: XZ;
    readonly gap: number;
  grip: Grip | null;
    fig: Figure | null;
}

export interface Act { label: () => string; ready: () => boolean; run: () => void; refusal?: () => string;   afoot?: boolean }

export interface Outcome {
  caught: boolean;
  how?: StopHow;
    suspect?: Suspect;
    why?: string;
  leads?: number; alarms?: number;
    bonus?: number;
    pay?: number;
    title?: string; note?: string;
}

export interface ChaseOpts {
  style?: DriveStyle; pace?: number; toughness?: number; worn?: number; tricks?: number;
    to?: Path;
    arrived?: () => boolean;
    time?: number;
    bails?: boolean | ((how: StopHow) => boolean);
    backup?: boolean;
    noLeads?: boolean;
    title?: string; note?: string;
  goal?: string;
    bars?: () => Bar[]; hint?: () => string;
    done?: (o: Outcome) => void;
}

export interface Chase {
  readonly suspect: Suspect;
  readonly t: number;
    boost: number;
  readonly tactics: Tactics; readonly style: DriveStyle; readonly toughness: number;
    cap: number;
    readonly stopped: StopHow | null;
  reroute(to: Path | null): void;
  stop(how: StopHow): void;
  escape(why: string): void;
  cancel(): void;
}

export interface FootOpts { toward?: { name: string; at: XZ };   from?: string; done?: (o: Outcome) => void }

export interface FootChase {
  readonly fig: Figure | null;
  readonly stamina: number;
  readonly escape: number;
  readonly act?: Act;
  tick(dt: number): void;
  bars(): Bar[];
  hint(): string;
  paint?(fx: Markers): void;
    readonly toward?: string;
  pilot?(bold: boolean): PilotHint | null;
  end(): void;
}

export interface Backup {
  left: number;
  readonly max: number;
  readonly active: boolean;
    readonly units: readonly Vehicle[];
  readonly act: Act;
  tick(dt: number, chase: Chase | null): void;
  bars(): Bar[];
  paint?(fx: Markers): void;
  clear(): void;
  pilot?(bold: boolean): PilotHint | null;
}

export interface MarkOpts { kind: MarkKind; label: string; color?: string; icon?: Icon;   ring?: number;   mapOnly?: boolean }

type Name = Extract<keyof GameEvents, `pursuit:${string}`>;
export type Payload<K extends Name> = Omit<GameEvents[K], keyof CaseRef>;

export interface Scene {
  readonly ctx: Ctx;
  readonly sh: Shift<unknown>;
  readonly spec: CaseSpec;
  readonly level: number;
  readonly rng: Rng;
  readonly atlas: Atlas;
  readonly routes: Routes;
  readonly ledger: Ledger;
  readonly backup: Backup;
    readonly me: XZ;
  readonly ride: Vehicle;
  readonly driving: boolean;
  readonly phase: Phase;
  readonly phaseTime: number;
  readonly chase: Chase | null;
  readonly foot: FootChase | null;
    readonly view: { -readonly [K in 'suspicion' | 'timing' | 'escape']: PursuitView[K] };

  setPhase(p: Phase): void;
    goal(text: string, to?: XZ): void;
    aim(to: XZ): void;
  clock(seconds: number): void;
  siren(on: boolean): void;
    seen(p: XZ): boolean;

  suspect(at: XZ, yaw: number, who?: 'main' | 'partner'): Suspect | null;
    focus(s: Suspect | null): void;
    dismiss(s: Suspect): void;
    climbOut(s: Suspect, done: (f: Figure | null) => void): void;

  pursue(s: Suspect, o?: ChaseOpts): Chase;
  run(s: Suspect, o?: FootOpts): void;
  finish(o: Outcome): void;

  choose(choice: string, option: string, good?: boolean): void;
  lead(why: string, n?: number): void;
  alarm(why: string, n?: number): void;
  emit<K extends Name>(name: K, e: Payload<K>): void;
  mark(at: XZ | (() => XZ), o: MarkOpts): () => void;
    later(t: number, fn: () => void): void;
    onEnd(fn: () => void): void;
    radio(text: string, queue?: boolean): void;
    speak(s: Suspect | Persona, text: string, queue?: boolean): void;
}

export interface CaseRun {
  start(): void;
  tick(dt: number): void;
  bars?(): Bar[];
  hint?(): string;
  act?: Act;
  paint?(fx: Markers): void;
  afoot?(): boolean;
  pilot?(bold: boolean): PilotHint | null;
}
export interface PilotHint { to?: XZ; keep?: number; stop?: boolean; press?: boolean; wait?: boolean }
export type CaseMaker = (sc: Scene) => CaseRun;
