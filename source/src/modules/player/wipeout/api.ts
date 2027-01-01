import type { V3 } from '../../../core/physics.ts';
import type { Vehicle } from '../../vehicles/api.ts';

export type GlassPane = 'front' | 'rear' | 'left' | 'right';
type P3 = [number, number, number];
export interface GlassShape { corners: P3[]; normal: P3;   painted?: boolean }
export interface GlassHit { x: number; y: number; z: number; speed: number; dir: V3 }

export interface SpareGlass {
  shape(v: Vehicle, pane: GlassPane): GlassShape | null;
  remove(v: Vehicle, pane: GlassPane): void;
  sheltered(v: Vehicle): boolean;
  throwing(v: Vehicle): boolean;
  holding?(v: Vehicle): number;
}

export type WipeoutCause = 'eject' | 'struck' | 'bailout' | 'drop' | 'knockout';

declare module '../../../core/types.ts' {
  interface Services { spareGlass?: SpareGlass; }
  interface GameEvents {
    'vehicle:glass-shatter': { vehicle: Vehicle; pane: GlassPane; cause: 'eject' | 'crash'; x: number; y: number; z: number; velocity: V3; force: number; shape: GlassShape; shown: boolean; handled: boolean };
    'player:wipeout': { phase: 'start' | 'rise' | 'end' | 'cancel'; cause: WipeoutCause; vehicle?: Vehicle; pane?: GlassPane; speed: number; x: number; y: number; z: number; handled: boolean };
    'player:wipeout-impact': { cause: WipeoutCause; kind: 'land' | 'bump' | 'wall' | 'car'; speed: number; strength: number; first: boolean; surface: string; x: number; y: number; z: number; handled: boolean };
    'player:wipeout-slide': { phase: 'start' | 'hold' | 'end'; cause: WipeoutCause; speed: number; surface: string; x: number; y: number; z: number; handled: boolean };
  }
}
