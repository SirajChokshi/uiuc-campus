import type * as THREE from 'three/webgpu';
import type { V3 } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import type { Load } from '../hero.ts';
import type { Doorway, Open, WalkIn } from './walkin-api.ts';

const one = <T>(found: () => Record<string, unknown>): T | null => { try { return (Object.values(found())[0] as T | undefined) ?? null; } catch { return null; } };

export interface Swung { at: V3; width: number; height: number; floor: number; top: number; nx: number; nz: number; reach: number; blocked: number; meshes: THREE.Mesh[]; own?: THREE.Mesh[]; leaves: unknown[] }
export interface ClearBox { center: V3; half: V3; nx: number; nz: number }
interface Rig { hung: boolean; open?: boolean; twins?: { m: THREE.Mesh }[] }
export interface LeafKit {
  prepareOpening(d: Doorway, l: Load): Promise<Swung | null>;
  clearBoxOf(d: Doorway, l?: Load | null, pad?: number): ClearBox | null;
  entryOf?(d: Doorway, l: Load): { rig: Rig | null; done: boolean } | null;
}
interface Shade { readonly weight: number; dim(): unknown }
interface LightKit { prepare(w: WalkIn, h: Open, level: number, d: Doorway): { update(): void } | null; shadeOf?(ctx: Ctx): Shade | null }
interface FolkKit { keeperOf(w: WalkIn): { all: Map<Open, { bodies(): THREE.Object3D[]; done: boolean }> } }
interface SurveyKit { surveyDoor(ctx: Ctx, spec: Doorway['spec'], x: Doorway['exit'], d: Doorway['door']): { outside: { at: [number, number]; y: number; yaw: number; width?: number; ways?: [number, number][] }; source: string } }

export const leafKit = one<LeafKit>(() => import.meta.glob('./walkin-leaf.ts', { eager: true }));
export const lightKit = one<LightKit>(() => import.meta.glob('./walkin-light.ts', { eager: true }));
export const folkKit = one<FolkKit>(() => import.meta.glob('./walkin-folk.ts', { eager: true }));
const nearKit = one<{ untrimmed?: WeakMap<THREE.Mesh, THREE.BufferGeometry> }>(() => import.meta.glob('./walkin-leaf-near.ts', { eager: true }));
export const wholeOf = (m: THREE.Mesh) => nearKit?.untrimmed?.get(m) ?? m.geometry;
export const surveyKit = one<SurveyKit>(() => import.meta.glob('./walkin-survey-doors.ts', { eager: true }));

export const isLeaf = (o: THREE.Object3D) => o.userData.walkinLeaf === true || o.name.startsWith('walkin-leaf:');

export function rigOf(d: Doorway, l: Load): Rig | null {
  try { return leafKit?.entryOf?.(d, l)?.rig ?? null; } catch { return null; }
}
export const leafMeshes = (d: Doorway, l: Load): THREE.Mesh[] => rigOf(d, l)?.twins?.map((t) => t.m) ?? [];

export function peopleIn(w: WalkIn, h: Open): THREE.Object3D[] {
  try { return folkKit?.keeperOf(w).all.get(h)?.bodies() ?? []; } catch { return []; }
}
