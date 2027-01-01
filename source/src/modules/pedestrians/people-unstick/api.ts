import type { Crowd } from '../reactions/crowd.ts';
import type { Sim } from '../sim.ts';

export interface Street { readonly sim: Sim; readonly crowd: Crowd }
export interface Layer { readonly name: string; update?(dt: number): void; reset?(): void }
export type MakeLayer = (s: Street) => Layer;
