import type { Mesh } from 'three/webgpu';
import type { Business, XZ } from '../../core/data.ts';

export interface Survey {
  height: number;   head: number; pier: number; door?: [number, number]; doorH: number; kick: number; bay: number; transom: number;
    runs: number[][]; look: string; wall: string[];
    arch: string; sign: string; band: string; colors: Record<string, string | undefined>;
}
export interface FrontSurvey extends Survey { id: string; buildingId?: string; side: boolean;   left: XZ; center: XZ; width: number; y: number; yaw: number }

export interface Storefront {
  business: Business;
  buildingId?: string;
  kind: string;
  mode: 'full' | 'office' | 'wall' | 'kiosk';
  door: XZ;
  y: number;
  yaw: number;
  width: number;
  center: XZ;
  colors: { text: string; background: string; accent: string };
  cover?: Cover[];
  unseated?: () => Cover[];
  listed?: boolean;
  readonly drawnDoor?: DrawnDoor;
}

export interface DrawnDoor {
  drawn: boolean;
  at: XZ;
  yaw: number;
  width: number;
  hinge?: 'left' | 'right';
  front: { center: XZ; yaw: number; width: number };
}

export interface Cover { text: string; center: XZ; yaw: number; width: number; bottom: number; top: number;   also?: string;   beside?: string[];   shade?: Shade;   modelled?: boolean }

export interface Shade { center: XZ; width: number; y: number }

export interface WayIn { at: XZ; yaw: number; y?: number; width?: number;   close?: boolean }

export interface SignageService {
  readonly all: readonly Storefront[];
  get(businessId: string): Storefront | undefined;
  forBuilding(buildingId: string): Storefront[];
  near(x: number, z: number, r: number): Storefront[];
  isOpen(businessId: string, hour?: number): boolean;
  setHidden(buildingId: string, hidden: boolean): void;
  hiddenParts?(buildingId: string): { mesh: Mesh; idx: ArrayLike<number> }[];
  survey?(businessId?: string): FrontSurvey[];
  meetDoor?(buildingId: string, name: string, ways: WayIn[]): void;
  plan?(): { id: string; x: number; z: number }[];
}

declare module '../../core/types.ts' {
  interface Services { signage: SignageService; }
}
