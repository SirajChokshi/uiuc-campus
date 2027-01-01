import type { Ctx } from '../../../core/types.ts';
import type { Vehicle } from '../api.ts';

export interface OwnCar {
  readonly car: Vehicle | null;
  call(): boolean;
  recover(): boolean;
  is(v: Vehicle | null | undefined): boolean;
}

export interface PeacePart {
  name: string;
  init(ctx: Ctx, fleet: unknown): void;
  update?(dt: number): void;
}

export const peace: {
  own: OwnCar | null;
  mayUse(v: Vehicle): boolean | null;
  deliver: ((v: Vehicle, x: number, z: number, y?: number) => boolean) | null;
  repair: ((v: Vehicle) => boolean) | null;
  guard: ((v: Vehicle, dt: number) => void) | null;
  parts: PeacePart[];
} = { own: null, mayUse: () => null, deliver: null, repair: null, guard: null, parts: [] };

export function addPart(p: PeacePart) { if (!peace.parts.some((q) => q.name === p.name)) peace.parts.push(p); }
