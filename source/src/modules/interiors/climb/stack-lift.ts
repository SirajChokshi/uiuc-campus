import type { XZ } from '../../../core/data.ts';
import type { HeroHop, HeroSpec } from '../hero-spec.ts';

export interface Beyond { level: number; y: number; label: string; ride: HeroHop }
type Source = (spec: HeroSpec, level: number, at: XZ) => Beyond[];

let source: Source | null = null, ahead: ((spec: HeroSpec) => void) | null = null;
export const setBeyond = (a: (spec: HeroSpec) => void, s: Source) => { ahead = a; source = s; };
export const prepareBeyond = (spec: HeroSpec) => ahead?.(spec);
export const beyondBank = (spec: HeroSpec, level: number, at: XZ): Beyond[] => source?.(spec, level, at) ?? [];

const rides = new WeakSet<object>();
export const isBeyond = (k: HeroHop | null | undefined) => !!k && rides.has(k);
export const noteBeyond = (k: HeroHop) => { rides.add(k); return k; };
