
import type * as THREE from 'three/webgpu';
import type { Ctx } from '../../../core/types.ts';
import type { Load } from '../hero.ts';
import type { Steps } from '../hero-pace.ts';
import type { Doorway } from './walkin-api.ts';
import type { Step } from './walkin-dh.ts';
import type { Ask, Face, Layout } from './walkin-dh-steps-plan.ts';
import type { Frame, Soup } from './walkin-sill-probe.ts';

export interface Wish { side?: 'in' | 'out'; outY?: number; inY?: number; landing?: number; note?: string }

export interface Site {
  ctx: Ctx;
  door: Doorway;
  load: Load;
  step: Step;
  wish: Wish;
  frame: Frame;
  ask: Ask;
  drawnY?: number;
  soup: Soup;
  ground(a: number, s: number): number;
}

export interface Dress extends Site {
  layout: Layout;
  faces: Face[];
  walled: [boolean, boolean];
  stuff: 'stone' | 'concrete' | 'wood' | 'tile';
  donor: number;
}

export interface Dressed { mesh: THREE.Mesh; src?: THREE.Mesh }

export type Block = [number, number, number, number, number, number];

export const stepHooks = {
  plan: [] as ((site: Site, base: Layout | null) => Layout | null | undefined)[],
  shape: [] as ((d: Dress) => Face[] | undefined)[],
  dress: [] as ((d: Dress) => Dressed[] | Steps<Dressed[] | undefined> | undefined)[],
  extra: [] as ((d: Dress) => Dressed[] | Steps<Dressed[]> | undefined)[],
  solid: [] as ((d: Dress, blocks: Block[]) => Block[] | undefined)[],
  leaves: false,
  raised: false,
  motion: false,
};
