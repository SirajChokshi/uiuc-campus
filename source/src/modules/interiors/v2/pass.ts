import type * as THREE from 'three/webgpu';
import type { Building, Business, Entrance, XZ } from '../../../core/data.ts';
import type { InteriorLayout } from '../api.ts';
import type { FurnishOpts, Item, Npc, Stair } from '../furnish.ts';
import type { Use } from '../kinds.ts';
import type { Finish, Stage } from '../looks/stage.ts';
import type { Plan, PRoom } from '../plan.ts';

export interface Site { b: Building; L: InteriorLayout; use: Use; tenants: Business[]; ents: Entrance[]; generated: boolean; tenant: (id: string) => Business | undefined }
export interface Floor extends Site { plan: Plan; stairs: Stair[]; keep: XZ[]; opts: FurnishOpts;   exact: NonNullable<FurnishOpts['exact']> }
export interface Laid { items: Item[]; npcs: Npc[] }
export interface Tone { col: THREE.Color; power: number }

export interface Pass {
  layout?(s: Site): InteriorLayout | void;
  plan?(s: Site, plan: Plan): void;
  choose?(f: Floor): void;
  room?(f: Floor, r: PRoom, usual: () => Laid): Laid | undefined;
  owns?(f: Floor, r: PRoom): boolean;
  everywhere?: boolean;
  furnish?(f: Floor, laid: Laid): Laid | void;
  people?(f: Floor, npcs: Npc[]): Npc[] | void;
  finish?(f: Floor, r: PRoom, fin: Finish, finishFor: Stage['finishFor']): Finish | void;
  light?(f: Floor, r: PRoom, tone: Tone): Tone | void;
  draw?(f: Floor, stage: Stage): void;
}
