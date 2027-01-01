import { guardPickup } from '../../peaceful-missions/jobs/pickup.ts';
import type { Object3D } from 'three/webgpu';
import type { XZ } from '../../../../core/data.ts';
import type { V3 } from '../../../../core/physics.ts';
import type { Ctx, GameEvents } from '../../../../core/types.ts';
import type { ScoreMood } from '../../../audio/api.ts';
import type { Anim, Appearance, Recurring } from '../../../characters/api.ts';
import type { FxEmitter, FxEmitterOpts, FxKind, FxOpts } from '../../../fx/api.ts';
import type { Actor, DismissOptions } from '../../../pedestrians/api.ts';
import type { SpawnOpts, Vehicle, VehicleKind } from '../../../vehicles/api.ts';
import type { Markers } from '../../fx.ts';
import type { Path } from '../../graph.ts';
import type { Icon } from '../../icons.ts';
import type { Session } from '../../packs.ts';
import type { Lot } from '../../packs/garage/lots.ts';
import type { Bar, Panel } from '../../packs/jobs/panel.ts';
import type { Role } from '../../play-real/api.ts';
import type { Sites } from '../../sites.ts';
import type { Area, Clearing } from '../../play-world/api.ts';
import type { Ground } from '../../play-world/garage/pickup.ts';

export type Rng = () => number;
export type Phase = 'fetch' | 'haul';
export type Line = [who: string, text: string];


export type Setting = 'dorm' | 'greek' | 'home' | 'class' | 'lab' | 'library' | 'arts' | 'sport' | 'food' | 'cafe' | 'shop' | 'green' | 'office';

export interface Place {
  name: string;
  setting: Setting;
    at: XZ;
  lane: XZ; center: XZ; curb: XZ;
  yaw: number;
  street?: string;
  oneway: boolean;
    known: boolean;
}

export interface PlaceAsk {
  from: XZ;
    near: number; far: number;
    like?: readonly Setting[];
    strict?: boolean;
    avoid?: readonly XZ[];
  gap?: number;
    ok?(p: Place): boolean;
}

export interface Atlas {
  readonly sites: Sites;
    readonly big: boolean;
    readonly scale: number;
  find(ask: PlaceAsk, rng: Rng): Place | null;
  detour(a: XZ, b: XZ, rng: Rng, o?: { lo?: number; hi?: number; like?: readonly Setting[]; avoid?: readonly XZ[]; along?: [number, number] }): Place | null;
  nameNear(p: XZ): string;
  drive(a: XZ, b: XZ): number;
}

export interface Client {
    name: string;
    whose: string;
  look: Appearance;
}

export interface CarSpec {
  kind: VehicleKind;
    name: string;
  paint: string;
    paintName: string;
    riders?: number;
}

export interface Brief {
  atlas: Atlas;
  sites: Sites;
    from: XZ;
    lot: Lot;
    hard: number;
    driving: boolean;
  rng: Rng;
    variant?: string;
  client: Client;
    taken: XZ[];
  car(kinds?: readonly VehicleKind[]): CarSpec;
}

export interface Offer<D = unknown> {
  kind: string;
  variant: string;
    title: string;
    pitch: string;
    place: Place;
  car: CarSpec;
  client: Client;
    intro: string;
    goal?: string;
    handover: string;
    waits?: XZ | null;
    work: number;
    rate?: number;
    gold: string;
  data: D;
}

export interface GigDef<D = unknown> {
    kind: string;
  variants: readonly string[];
    focus: Phase;
    weight?: number;
    encore?: boolean;
    wheels?: boolean;
  plan(b: Brief): Offer<D> | null;
  make(run: Run, offer: Offer<D>): Gig;
  ground?(offer: Offer<D>): Ground;
}
export const gigDef = <D>(d: GigDef<D>) => guardPickup(d as unknown as GigDef<unknown>);


export interface Hint {
    to?: XZ;
    cruise?: number;
    stop?: boolean;
    chase?: Vehicle;
    keep?: number;
    path?: XZ[];
    foot?: boolean;
    enter?: Vehicle;
    press?: string;
    use?: string;
    wait?: boolean;
    moment?: string;
    whole?: boolean;
}

export interface Grade {
    score: number;
    rows?: [string, string][];
    note?: string;
    finale?: string;
}

export interface Gig {
  begin?(): void;
  fetch?(dt: number): void;
    spawns?: boolean;
  spawned?(car: Vehicle): void;
  ready?(): boolean;
  haul?(): void;
  drive?(dt: number): void;
  arrived?(): boolean;
  grace?(): number;
  crashed?(force: number, other?: Vehicle): void;
  bars?(): Bar[];
  hint?(): string;
  draw?(fx: Markers): boolean | void;
  pilot?(bold: boolean): Hint | null;
  grade?(): Grade;
  end?(won: boolean): void;
}

export interface Folk {
  readonly name: string;
  readonly actor: Actor;
  readonly at: XZ;
  readonly hurt: boolean;
  readonly gone: boolean;
    readonly riding: boolean;
  play(anim: Anim, seconds?: number): void;
  face(p: XZ): void;
    bubble(text: string): void;
  walk(to: XZ, o?: { run?: boolean; then?: () => void; anim?: Anim }): void;
  follow(): void;
  board(v: Vehicle): void;
    alight(then?: () => void): void;
    leave(o?: DismissOptions & { bye?: Anim }): void;
  remove(): void;
}

export interface FolkOpts {
  name?: string; look?: Appearance; who?: Recurring; anim?: Anim; role?: Role;
    unseen?: boolean;
}

export interface Use {
  label: string | (() => string);
    at: XZ | (() => XZ) | null;
  radius?: number;
    when?: 'foot' | 'car' | 'any';
  ready?(): boolean;
  run(): void;
}

export interface Run {
  readonly s: Session;
  readonly ctx: Ctx;
  readonly sites: Sites;
  readonly atlas: Atlas;
  readonly offer: Offer;
  readonly lot: Lot;
  readonly rng: Rng;
  readonly hard: number;
  readonly panel: Panel;
  readonly phase: Phase;
    readonly t: number;
  readonly me: XZ;
    readonly car: Vehicle | null;
    readonly carAt: XZ;
    readonly driving: boolean;
    readonly client: Folk | null;
    readonly wheels: Vehicle | null;
    readonly condition: number;
    dents: number;
    needWheels: boolean;
    keepsClient: boolean;
    readonly choices: string[];

  spawnCar(spot?: { at: XZ; yaw: number }, o?: SpawnOpts): Vehicle | null;
  parkAt(p: Place): { at: XZ; yaw: number };
  lock(why: string | null): void;
  vehicle(kind: VehicleKind, at: XZ, yaw: number, o?: SpawnOpts, id?: string): Vehicle | null;
  drop(v: Vehicle | null): void;
  fate?(v: Vehicle | null, f: 'stay' | 'go' | 'away' | 'park' | 'auto'): void;
  left?(id: string, at: XZ): Vehicle | null;
  clear?(c: Clearing, area: Area): void;
  due?(p: XZ): boolean;
  rideOff?(f: Folk, v: Vehicle): void;
  free(v: Vehicle): void;

  goal(text: string, at?: XZ | null): void;
  aim(at: XZ | null): void;
  progress(text: string): void;
  mark(at: XZ | (() => XZ), label: string, o?: { color?: string; icon?: string; rival?: boolean }): () => void;
  use(u: Use): () => void;
  parked(p: XZ, r?: number): boolean;
  near(p: XZ, r: number): boolean;
  seen(p: XZ): boolean;
  route(a: XZ, b: XZ): Path | null;

  clock(seconds: number | null, why?: string): void;
  later(seconds: number, fn: () => void): void;
  on<K extends keyof GameEvents>(name: K, fn: (e: GameEvents[K]) => void): void;
  cleanup(fn: () => void): void;

    say(who: string, text: string): void;
    also(who: string, text: string): void;
  chat(who: string, text: string | readonly string[], key?: string, every?: number): boolean;
  good(title: string, note?: string): void;
  bad(title: string, note?: string): void;
  call(title: string, note?: string): void;
    tip(share: number, title: string): void;
  choose(what: string): void;
  sound(name: string, volume?: number, at?: V3): void;
  burst(kind: FxKind, at: V3, o?: FxOpts): void;
  emit(kind: FxKind, at: V3 | (() => V3 | null), o?: FxEmitterOpts): FxEmitter | null;
  music(level: number, mood?: ScoreMood): void;
  fail(why: string): void;

  person(at: XZ, yaw: number, o?: FolkOpts): Folk | null;
  expect?(at: XZ, yaw: number, o?: FolkOpts): void;
  forget?(at: XZ): void;
  prop(ids: readonly string[], at: XZ, yaw?: number, what?: string): Object3D | null;
  beacon(fx: Markers, p: XZ, r?: number, color?: string, icon?: Icon): void;
  cue(fx: Markers, p: XZ, color?: string, icon?: Icon): void;
}
