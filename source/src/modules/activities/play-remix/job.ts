import type { XZ } from '../../../core/data.ts';
import type { Appearance } from '../../characters/api.ts';
import type { Vehicle } from '../../vehicles/api.ts';
import type { Session } from '../packs.ts';
import type { Rng, Roads, Stop } from '../packs/jobs/roads.ts';
import type { Figure, Setup, Shift } from '../packs/jobs/shift.ts';
import type { Casting } from '../play-real/jobs/patrol.ts';

export type { Casting };

export interface JobDef<T> {
  blurb: string; timeout: string; traffic?: number; crowd?: number; lineup?: boolean;
    goal?: string;
  brief(level: number): string;
    work?(level: number): number;
  plan(roads: Roads, from: XZ, level: number, rng: Rng, rough: boolean): Setup<T> | null;
  open(c: Setup<T>): { text: string; first: Stop; time: number };
  make(s: Session, c: Setup<T>, v: Vehicle, tales?: string[]): Shift<T>;
}

export interface PilotHint {
  goal?: XZ; cruise?: number; stop?: boolean; gentle?: boolean;
    chase?: Vehicle;
    path?: XZ[];
    keys?: string[];
    moment?: string;
    handled?: boolean;
}
export interface Probed {
  pilot?(): PilotHint;
    probe?(): void;
    probeFail?(): void;
    casting?(f: Figure, look: Appearance): Casting | undefined;
}
export const probed = (sh: unknown) => sh as Probed;
export const jobDef = <T>(d: JobDef<T>) => d as unknown as JobDef<unknown>;
