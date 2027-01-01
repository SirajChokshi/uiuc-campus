import type { XZ } from '../../../../core/data.ts';
import type { Appearance } from '../../../characters/api.ts';
import type { Vehicle } from '../../../vehicles/api.ts';
import type { Markers } from '../../fx.ts';
import type { Path } from '../../graph.ts';
import type { Icon } from '../../icons.ts';
import type { PullUp, Rng } from '../../packs/roadtrips/routes.ts';
import type { Mood } from '../../packs/roadtrips/rules.ts';
import type { Sight } from '../../packs/roadtrips/scenic.ts';
import type { Person, Trip } from '../../packs/roadtrips/trip.ts';
import type { Row } from '../../packs/roadtrips/ui.ts';
import type { Guest } from '../../packs/roadtrips/voices.ts';

export type Kind = 'pair' | 'closing' | 'lost' | 'rival';
export const KINDS: readonly Kind[] = ['pair', 'closing', 'lost', 'rival'];

export type Flavor = 'arts' | 'books' | 'science' | 'social' | 'sport';

export interface Stop extends Sight {
  seen: boolean;
  shut: boolean;
  name: string;
  flavor: Flavor;
  fan: number;
  held: boolean;
}

export interface Rider { guest: Guest; mood: Mood; body: Person | null }

export interface Tag {
  right: string;
  color: string;
  icon?: Icon;
  pull?: number;
  offer?: boolean;
  label?: string;
}

export interface Detour { at: XZ; name: string; color: string }

export interface Reaction {
  note?: string;
  color?: string;
  line?: string;
  who?: string;
}

export interface Hint {
  to: XZ;
  stop?: Stop;
  cruise?: number;
  key?: string;
}

export interface Place { name: string; stop: PullUp; kind: string }

export interface Surprise {
  readonly kind: Kind | 'purpose';
  readonly variant: string;
  readonly over: boolean;
  readonly busy?: boolean;
  tick(dt: number): void;
  visited?(s: Stop): Reaction | void;
  tag?(s: Stop): Tag | undefined;
  detour?(): Detour | null;
  alt?(): Detour | null;
  rows?(): Row[];
  note?(): string;
  paint?(fx: Markers): void;
  horn?(): boolean;
  crashed?(force: number, other?: Vehicle, mine?: boolean): void;
  stunt?(size: number): void;
  end(won: boolean): void;
  farewell?(): [string, string] | undefined;
  hint?(): Hint | undefined;
}

export interface SurpriseDef {
  kind: Kind;
  variants: readonly string[];
  opening?: boolean;
  prepare?(tour: Tour, variant: string): (() => void)[];
  open(tour: Tour, variant: string): Surprise | null;
}

export interface Tour {
  readonly trip: Trip;
  readonly dice: Rng;
  readonly big: boolean;
  readonly riders: Rider[];
  readonly stops: readonly Stop[];
  readonly unvisited: Stop[];
  readonly done: readonly Stop[];
  readonly left: number;
  readonly heading: Stop;
  readonly at: Stop | null;
  readonly here: XZ;
  readonly clock: number;
  readonly crowded: boolean;
  readonly pending?: boolean;

  way(to: XZ, from?: XZ): number;
  route(from: XZ, to: XZ): Path | null;
  pick(min: number, max: number, o?: { not?: Stop[]; prefer?: (s: Stop) => number }): Stop | null;
  wants?(s: Stop): boolean;
  must?(s: Stop): boolean;
  claimed(s: Stop): boolean;
  aside(min: number, max: number, kinds?: RegExp): Place | null;
  allow(metres: number, slack?: number): number;

  aim(s: Stop): void;
  lead(d: Detour): void;
  more(min: number, max: number): Stop | null;
  shut(s: Stop): boolean;

  say(line: string | readonly string[], who?: string, now?: boolean): void;
  fill(line: string | readonly string[], to: string): string;
  announce(big: string, small: string, color?: string): void;
  score(what: string, got: number, weight?: number): void;
  cheer(d: number, rider?: number): void;
  reward(n: number): void;
  extra(look: Appearance, p: XZ, anim?: 'idle' | 'wave' | 'phone' | 'talk'): Person | null;
  dismiss(f: Person | null): void;
  flag(id: string, at: XZ | (() => XZ), label: string, color: string, kind?: string): () => void;
  refresh(): void;
}

export const clockText = (s: number) => { const n = Math.max(0, Math.ceil(s)); return `${Math.floor(n / 60)}:${String(n % 60).padStart(2, '0')}`; };
