import type { RoughMark } from '../../core/peaceful-keys/block.ts';
import type { XZ } from '../../core/data.ts';
import type { Gender } from '../characters/api.ts';
import type { Trip, TripCover } from './travelui/trip.ts';

export type { Trip, TripCover };
export type * from './phone-os/api.ts';

export interface Marker {
  id: string; at: XZ | (() => XZ); kind: string; label: string; color?: string; icon?: string;
  level?: number; y?: number;
  buildingId?: string;
}
export interface MenuItem { label: string; detail?: string; disabled?: boolean;   theft?: boolean;   rough?: RoughMark; run: () => void }
export interface MenuOptions {
  focus?(item: MenuItem): void;
  turn?(by: number): void;
  back?(): void;
}
export interface HudService {
  toast(text: string, seconds?: number): void;
  banner(title: string, subtitle?: string): void;
  subtitle(speaker: string, text: string, seconds?: number, gender?: Gender): void;
  addMarker(m: Marker): () => void;
  menu(title: string, items: MenuItem[], opts?: MenuOptions): void;
  fade(to: number, seconds?: number): Promise<void>;
  setVisible(v: boolean): void;
  trip?(t: Trip): TripCover | null;
}

declare module '../../core/types.ts' {
  interface Services { hud: HudService; }
  interface GameEvents {
    'hud:waypoint': { at: XZ | null;   arrived?: boolean };
  }
}
