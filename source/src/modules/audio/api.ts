import type { V3 } from '../../core/physics.ts';
import type { Appearance, Character, Gender, GenderVoice } from '../characters/api.ts';
import type { Person } from '../player/voice/gender.ts';
import type { AdaptiveDebug } from './adaptive/index.ts';

export { keepLines } from './peaceful-audio/friendly.ts';

export interface SoundHandle { stop(): void; setVolume(v: number): void; setPitch(p: number): void; setPosition(p: V3): void }
export type AudioBus = 'sfx' | 'ambience' | 'music' | 'ui' | 'stinger';
export interface StationInfo { id: string; name: string; genre: string }
export interface AudioDebug {
  state: 'unavailable' | 'locked' | 'running';
  voices: number;
  loops: number;
  sources?: { name: string; x: number; y: number; z: number }[];
  authored: number;
  recent: string[];
  counts: Record<string, number>;
  ambience: Record<string, number>;
  engines: number;
  level: number;
  errors: number;
  score?: ScoreDebug;
  space?: SpaceDebug;
  recordings?: { sounds: number; held: string[]; bytes: number };
  hushed?: { total: number; blocked: Record<string, number> };
}
export interface SpaceDebug {
  zone: string;
  zones: Record<string, number>;
  crowd: { people: number; level: number; groups: number } | null;
  space: { kind: string; wet: number; echoes: number; closed: number; canyon: number; cover: number };
  seal: number;
  cabin: boolean;
  blocked: { name: string; blocked: number }[];
  duck: Record<string, number>;
  costMs: number;
}
export interface VoiceOpts {
  who?: Person | Appearance | Character;
  appearance?: Appearance;
  gender?: Gender;
  voice?: GenderVoice | GenderVoice['register'];
}
export interface AudioService {
  play(name: string, opts?: { at?: V3; volume?: number; pitch?: number } & VoiceOpts): void;
  loop(name: string, opts?: { at?: V3; volume?: number } & VoiceOpts): SoundHandle;
  volume: number;
  readonly station: string | null;
  readonly ready: boolean;
  readonly stations: readonly StationInfo[];
  readonly nowPlaying: string | null;
  setStation(id: string | null): void;
  nextStation(): void;
  warm?(names: readonly string[]): void;
  has(name: string): boolean;
  setBusVolume(bus: AudioBus, v: number): void;
  getBusVolume(bus: AudioBus): number;
  thunder(distance?: number): void;
  debug(): AudioDebug;
  health?(): { state: string; voices: number; errors: number };
  setIntensity?(v: number | null, mood?: ScoreMood): void;
}

declare module '../../core/types.ts' {
  interface Services { audio: AudioService; }
  interface GameEvents {
    'audio:station': { station: string | null };
  }
}

export type ScoreMood = 'explore' | 'quest' | 'drive' | 'chase';
export interface ScoreDebug { mood: ScoreMood | 'silent'; intensity: number; tier: number; manual: boolean; bars: number; late: number; chunks: number; bytes: number; readout: boolean; errors: number;   held?: boolean;   aired?: string[];   radioBytes?: number;   paid?: string;   adaptive?: AdaptiveDebug }
