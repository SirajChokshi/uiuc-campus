import type { V3 } from '../../core/physics.ts';

export type Rgb = readonly [number, number, number];

export type SpriteKind = 'dust' | 'mist' | 'spray' | 'drop' | 'spark' | 'flash' | 'ripple' | 'crown';

export interface Sprite {
  kind: SpriteKind;
  x: number; y: number; z: number;
  vx: number; vy: number; vz: number;
  size: number; grow: number;
  life: number;
  color: Rgb;
  alpha: number;
  floor: number;
  gravity?: number;
  drag?: number;
  wind?: number;
  stretch?: number;
  glow?: number;
  delay?: number;
  erode?: number;
}

export interface GroundInfo {
  kind: 'hard' | 'turf' | 'soft' | 'water' | 'snow';
  dust: number;
  color: Rgb;
  bits?: Rgb;
}

export interface SpritePort {
  spawn(s: Sprite): void;
  ground(x: number, z: number, y: number): GroundInfo;
  floor(x: number, y: number, z: number): number;
  load(): number;
  tally(kind: 'dust' | 'sparks' | 'debris' | 'splash', n: number): void;
}

export interface VoiceShot {
  name: string;
  volume: number;
  pitch?: number;
  delay?: number;
  at?: V3 | null;
  range?: number;
  cutoff?: number;
  extra?: boolean;
  about?: VoiceAbout;
}
export interface VoiceAbout { role: 'hit' | 'land' | 'tap' | 'rub' | 'other'; voice?: string; family?: string }
export interface VoiceLoop { set(volume: number, pitch: number, at: V3): void; stop(fade?: number): void }

export interface VoicePort {
  recorded(name: string): boolean;
  warm(names: readonly string[], more?: boolean): void;
  ready?(name: string): boolean;
  play(s: VoiceShot): void;
  loop(s: VoiceShot & { at: V3 }): VoiceLoop | null;
  cabin(): number;
}

export interface PropFxStats {
  pieces: number; moving: number; budget: number;
  fragments: number;
  jets: number;
  tracked: number;
  loops: number;
  drawCalls: number;
  spawned: Record<string, number>;
  counts: Record<string, number>;
  heard: string[];
  ms: number; peakMs: number;
}

export interface PropFxService {
  clear(): void;
  stats(): PropFxStats;
}

declare module '../../core/types.ts' {
  interface GameEvents {
    'propfx:link': { sprites?: SpritePort; voices?: VoicePort };
  }
  interface Services { propfx?: PropFxService; }
}
