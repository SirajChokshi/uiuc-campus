import { guardIncident } from '../../peaceful-missions/jobs/parade.ts';
import type * as THREE from 'three/webgpu';
import type { XZ } from '../../../../core/data.ts';
import type { Anim, Appearance } from '../../../characters/api.ts';
import type { SpawnOpts, Vehicle, VehicleKind } from '../../../vehicles/api.ts';
import type { Markers } from '../../fx.ts';
import type { Path } from '../../graph.ts';
import type { Icon } from '../../icons.ts';
import type { Bar } from '../../packs/jobs/panel.ts';
import type { Rng, Roads, Stop } from '../../packs/jobs/roads.ts';
import type { Figure, Shift } from '../../packs/jobs/shift.ts';
import type { Casting, PilotHint } from '../job.ts';
import type { Look, Looks, RideLook, Sound, Who } from './looks.ts';
import type { Offence, ThingOpts } from '../../play-real/api.ts';

export const MARSHAL = 'Marshal Juniper';
export const GOLD = '#ffc23c';
export const RIVALS = { name: 'the Kazoo Collective', short: 'Kazoo prankster', shirt: '#8a3ffc', car: '#7b3fe4' };


export type PlaceKind = 'class' | 'engineering' | 'library' | 'dorm' | 'greek' | 'food' | 'shops' | 'sports' | 'arts' | 'quad' | 'street';
export interface Place { name: string; kind: PlaceKind; at: XZ; street: string }

export interface OnRoute { s: number; at: XZ; yaw: number; width: number }


export interface PlanCtx {
  roads: Roads; rng: Rng; level: number;
    hard: number;
    path: Path;
    from: number; to: number;
    variant?: string;
    used: readonly string[];
    taken: readonly XZ[];
    crowds?: readonly number[];
    halt?: number;
  on(s: number, side?: number): OnRoute;
  straight(span: number): OnRoute | null;
  place(p: XZ): Place;
  aside(s: number, near: number, far: number, kinds?: readonly PlaceKind[]): (Stop & { place: Place }) | null;
  branch(s: number, length: number): Path | null;
  kerb(s: number, n: number): XZ[];
}

export interface Spot<D = unknown> {
  s: number; at: XZ; place: Place; variant: string;
    seconds: number;
  data: D;
}

export interface Kind<D = unknown> {
    id: string;
  variants: readonly string[];
    minLevel?: number;
    lead?: number;
    stage?: number;
    limit?: number;
    raid?: boolean;
    solo?: boolean;
    pairs?: boolean;
    shares?: boolean;
    weight?: number;
  plan(p: PlanCtx): Spot<D> | null;
  make(h: Host, spot: Spot<D>): Incident;
}
export const kind = <D>(k: Kind<D>) => guardIncident(k as unknown as Kind);


export interface Result {
    score: number;
    title: string;
  note?: string;
    spirit?: number;
    pay?: number;
    say?: [string, string];
    tags?: string[];
    skip?: boolean;
    rush?: number;
}

export interface Cast extends Casting {
    judge?(o: Offence): boolean | void;
}
export interface Drive { cruise?: number; stop?: boolean;   keep?: number; keys?: string[] }

export interface Act { label: string; run(): void }

export interface Incident {
    prepare?(): void;
    begin(): void;
  tick(dt: number): void;
    goal(): string;
    hint?(): string;
    target?(): XZ | undefined;
    veiled?(): boolean;
    lingering?(): boolean;
    paint?(fx: Markers): void;
    bar?(): Bar | undefined;
    act?(): Act | undefined;
    honk?(): boolean;
    crashed?(force: number, other?: Vehicle): boolean;
    pilot?(): PilotHint;
    end?(result: Result | null): void;
}

export interface Float {
  v: Vehicle; name: string;
    s: number; speed: number; at: XZ; yaw: number;
  crew: Figure[];
    away: boolean;
    readonly hp: number;
    readonly pranked: boolean;
    readonly bare: boolean;
    readonly out: boolean;
}

export interface RivalFloat extends Rail { readonly deck: number; readonly riders: Figure[]; readonly shell: THREE.Object3D;
    spot(n: number): { x: number; y: number; z: number; yaw?: number };
    battered(on: boolean): void }

export interface Mark {
  at(): XZ;
    r?: number;
    up?: number;
    weight?: number;
    live?(): boolean;
    hit(): void;
    label?: string;
}
export interface Cannon {
  readonly ammo: number; readonly max: number;
    readonly range: number;
    readonly aim: Mark | null;
    target(m: Mark): () => void;
  refill(n?: number): void;
    keys(m?: Mark): string[];
}
export interface Pickup {
  at: XZ; o: THREE.Object3D; taken: boolean; remove(): void;
    carried: boolean;
    drop(p: XZ): void;
    forfeit(): void;
}

export interface Rail {
  v: Vehicle; path: Path; s: number; speed: number;
    cruise: number;
    side: number;
    yields: boolean;
    park(side: number): void;
  readonly at: XZ; readonly done: boolean;
    follow(path: Path): void;
    tick(dt: number): void;
}

export interface Host {
    sh: Shift<unknown>;
  roads: Roads; rng: Rng; level: number; hard: number;
  path: Path;
    readonly here: XZ; readonly pos: number;
    readonly floats: Float[];
    readonly lead: Float;
  readonly spirit: number;
    readonly near: boolean;
    readonly age: number;
    readonly tags: ReadonlySet<string>;
    readonly history: readonly { id: string; variant: string; score: number }[];

  on(s: number, side?: number): OnRoute;
  place(p: XZ): Place;
  kerb(s: number, n: number): XZ[];
    way(a: XZ, b: XZ): Path | null;
    along(s: number, path?: Path): XZ[];
    drive(goal: XZ, o?: Drive): PilotHint;
    seen(p: XZ): boolean;

    mood(d: number): void;

  readonly cannon: Cannon;
  readonly looks: Looks;
    sfx(s: Sound, volume?: number, at?: XZ): void;
    readonly healthy: Float[];
    readonly bite: number;
    hurt(f: Float, amount: number, why?: string): void;
  repair(f: Float, amount: number): void;
    prank(f: Float, on?: boolean): void;
    knock(f: Float, to?: XZ): Pickup | null;
    pickup(look: Look, p: XZ, take: () => void, o?: { color?: string; r?: number; label?: string;   keep?: boolean }): Pickup;
    crate(p: XZ): Pickup;
    readonly crowds: readonly CrowdView[];
    sway(c: CrowdView, k: number): void;
    claim(c: CrowdView): void;
    readonly halt: number;
    readonly forking: boolean;
    readonly busy: boolean; readonly held: boolean;
    readonly standing: number;
  shift(d: number): void;
    pace(k: number): void;
    hold(s: number | null): void;
    excused(on: boolean): void;
    borrow(f: Float, path: Path): Rail | null;
    rejoin(f: Float): void;
    stray(p: XZ, yaw: number): Float | null;
    cheer(f?: Float): void;

    dress(look: Look, p: XZ, yaw?: number, thing?: ThingOpts): THREE.Object3D;
    wear(look: Look, on: THREE.Object3D, x?: number, y?: number, z?: number): THREE.Object3D;
    cast(who: Who, p: XZ, yaw: number, anim?: Anim, cast?: Cast): Figure | null;
    raider(r: RideLook, path: Path, cruise: number): Rail | null;
    rivalFloat(path: Path, cruise: number, riders?: number): RivalFloat | null;
    unseen(p: XZ, fn: () => void): void;
    stretch(from: number, to: number): Path;

  person(p: XZ, yaw: number, look: Appearance, anim?: Anim, cast?: Cast): Figure | null;
    lost(f: Figure | null | undefined): boolean;
  car(kind: VehicleKind, p: XZ, yaw: number, o?: SpawnOpts): Vehicle | null;
    rail(kind: VehicleKind, path: Path, cruise: number, o?: SpawnOpts): Rail | null;
  prop(name: string, p: XZ, yaw?: number, thing?: ThingOpts): THREE.Object3D;
  model(id: string, p: XZ, yaw?: number, o?: { spare?: string; thing?: ThingOpts }): THREE.Object3D;
    mark(at: XZ | (() => XZ), label: string, color?: string, icon?: Icon): () => void;
    later(t: number, fn: () => void): void;

  done(r: Result): void;
}

export interface CrowdView { readonly s: number; readonly at: XZ; readonly name: string; readonly people: readonly Figure[]; readonly sway: number; readonly done: boolean }


export interface Branch {
  path: Path; from: number; to: number;
    gate: OnRoute;
    laid?: number;
  place: Place;
    turn: string;
    offer: Offer;
}
export interface Offer {
  title: string; note: string; color: string; icon: Icon;
    crowds: number;
    fans?: string[];
    hype: number;
    pace: number;
    trouble: string[];
    time: number;
  tags?: string[];
}
export interface Fork { s: number; branches: [Branch, Branch] }
export interface ForkKind {
  dress(p: PlanCtx, fork: Fork): void;
  make(h: Host, fork: Fork, choose: (i: number) => void): Incident;
}


export interface FinaleKind {
  id: string; variants: readonly string[];
  plan(p: PlanCtx): Spot | null;
  make(h: Host, spot: Spot): Incident;
}

export interface Slice {
    looks?: Look[];   models?: string[]; kinds?: Kind[]; fork?: ForkKind; finales?: FinaleKind[] }
