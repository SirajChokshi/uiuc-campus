import type { XZ } from '../../../../core/data.ts';
import type { Ctx } from '../../../../core/types.ts';
import type { Anim, Appearance } from '../../../characters/api.ts';
import type { FxKind } from '../../../fx/api.ts';
import type { TakedownHit, Vehicle, VehicleKind } from '../../../vehicles/api.ts';
import type { Markers } from '../../fx.ts';
import type { Path } from '../../graph.ts';
import type { Icon } from '../../icons.ts';
import type { Env } from '../../packs/encounters/common.ts';
import type { Rng } from '../../packs/encounters/layout.ts';
import type { Person, Stage } from '../../packs/encounters/stage.ts';
import type { Gauge, Session } from '../../packs.ts';
import type { Role } from './cast.ts';
import type { Plan } from '../../plan.ts';
import type { Chart, DriveStyle } from './routes.ts';
import type { How } from './rules.ts';

export type Line = string | readonly string[];

export interface Variant {
  id: string;
  fits?(e: Env): boolean;
}

export interface Layout<V extends Variant = Variant> { v: V }

export interface Spec<V extends Variant, L extends Layout<V>> {
  id: string;
  kind: string;
  name: string;
  description: string;
  color: string;
  icon: Icon;
  reward: number;
  choices: readonly string[];
  variants: readonly V[];
  layout(e: Env, v: V): L | null;
  draft(l: L): Plan;
  stage(l: L, sc: Scene): Staging | null;
}

export interface Staging {
  at(): XZ;
  label: string;
  call: [string, string];
  bye?: [string, string];
  reach?: number;
  notice?: number;
  life?: number;
  tick?(dt: number): void;
  over?(): boolean;
  reward: number;
  goal: string;
  time?: number;
  timeout?: string;
  begin(run: Run): Play;
  after?(): number;
  heir?: { car: Runner; p: Person };
}

export interface Play {
  tick(dt: number): void;
  draw?(fx: Markers): void;
  pilot?(choice: string): Hint | null;
  end?(won: boolean): void;
}

export interface Hint { chase?: Runner; honk?: boolean; keep?: number; to?: XZ; stop?: boolean; wait?: boolean; press?: boolean;   via?: Path }

export interface CarOpts {
  kind: VehicleKind;
  at: XZ;
  yaw: number;
  name: string;
  color?: string;
  look?: Appearance;
}

export interface ChaseOpts {
  style?: DriveStyle;
  pace?: number;
  toughness?: number;
  ease?: number;
  holdTime?: number;
  tricks?: number;
  to?: Path;
  cruise?: () => number | null | undefined;
  leash?: { far: number; seconds: number } | false;
  wreckEnds?: boolean;
  showDamage?: boolean;
  ram?: number;
  lines?: { bolt?: Line; ouch?: Line; fret?: Line; yield?: Line };
  hit?(e: TakedownHit): void;
  trick?(name: string): void;
  caught?(how: How): void;
  arrived?(): void;
  escaped?(): void;
}

export interface Runner {
  readonly v: Vehicle;
  readonly name: string;
  readonly look: Appearance;
  readonly at: XZ;
  readonly gap: number;
  readonly path: Path | null;
  readonly s: number;
  readonly left: number;
  readonly chasing: boolean;
  readonly t: number;
  readonly integrity: number;
  readonly how: How | null;
  readonly busy: boolean;
  readonly escape: number;
  readonly hits: number;
  readonly pits: number;
  boost: number;
  cap: number;
  spared: boolean;
  readonly person: Person | null;
  cruise(path: Path | null, speed?: number, final?: boolean): void;
  loiter(path: Path | null, lead?: number): void;
  wait(path: Path, room?: number): void;
  park(): void;
  chase(o?: ChaseOpts): void;
  reroute(to: Path | null): void;
  hurt(amount: number): void;
  stop(how: How): void;
  drop(): void;
  leave(): void;
  ahead(d: number): XZ;
  shout(line: Line): void;
  puff(kind: FxKind, count?: number, color?: string): void;
  climbOut(done?: (p: Person | null) => void): void;
}

export interface Scene {
  readonly ctx: Ctx;
  readonly st: Stage;
  readonly e: Env;
  readonly rng: Rng;
  readonly chart: Chart;
  readonly me: XZ;
  readonly runners: readonly Runner[];
  car(o: CarOpts): Runner | null;
  person(name: string, at: XZ, yaw: number, o?: { look?: Appearance; pose?: Anim; role?: Role; free?: boolean }): Person;
  pick(line: Line): string;
  sound(name: string, at?: XZ, volume?: number): void;
  seen(p: XZ): boolean;
}

export interface MarkOpts { label: string; color?: string; icon?: Icon;   ring?: number; mapOnly?: boolean; car?: boolean }

export interface Result {
  score: number;
  note?: string;
  bonus?: number;
  pay?: number;
  finale?: [string, string];
  delay?: number;
}

export interface Run extends Scene {
  readonly s: Session;
  readonly ride: Vehicle;
  readonly driving: boolean;
  readonly t: number;
  readonly choice: string | null;
  readonly over: boolean;
  readonly target: Runner | null;
  afoot: boolean;

  goal(text: string, to?: XZ | Runner | null): void;
  progress(text: string): void;
  panel(title: string | null, gauges?: Gauge[], line?: string, aside?: string): void;
  clock(seconds: number | undefined): void;
  toast(text: string, seconds?: number): void;
  say(who: string, line: Line): void;
  chat(who: string, line: Line): boolean;
  choose(choice: string): void;
  mark(at: XZ | (() => XZ), o: MarkOpts): () => void;
  trail(path: Path, color?: string): () => void;
  act(label: string | (() => string), ready: () => boolean, fn: () => void): () => void;
  later(seconds: number, fn: () => void): void;
  onHonk(fn: () => void): void;
  board(p: Person, done: () => void): void;
  alight(p: Person): void;
  winFor(r: Runner, how: How, o?: Partial<Result> & { par?: number; extra?: number }): void;
  win(r: Result): void;
  fail(why: string): void;
}
