import type { V3 } from '../../core/physics.ts';
import type { VoiceOpts } from '../audio/api.ts';

export type CueName =
  | 'interact' | 'refuse' | 'enter' | 'exit'
  | 'tick' | 'pickup' | 'money' | 'spend' | 'checkpoint' | 'collect' | 'heal'
  | 'start' | 'discover' | 'success' | 'medal' | 'level_up' | 'escape' | 'fail'
  | 'countdown' | 'go' | 'warn' | 'alert' | 'heartbeat'
  | 'boost' | 'near_miss' | 'trick' | 'combo' | 'land' | 'bump' | 'impact'
  | 'strike' | 'block' | 'dodge';

export type CueChannel = 'sound' | 'fx' | 'rumble' | 'shake' | 'camera' | 'gesture';

export interface CueOpts extends VoiceOpts {
  strength?: number;
  at?: V3;
  color?: string | number;
  sound?: string | false;
  pitch?: number;
  skip?: readonly CueChannel[];
  only?: readonly CueChannel[];
  delay?: number;
  dir?: V3;
  radius?: number;
}

export interface PlayedCue {
  name: CueName;
  t: number;
  strength: number;
  auto: boolean;
  channels: CueChannel[];
}

export interface FeedbackStats {
  cues: Partial<Record<CueName, number>>;
  recent: PlayedCue[];
  rumble: { sent: number; dropped: number; last: { strength: number; ms: number; source: string } | null };
  drawCalls: number;
}

export interface FeedbackService {
  cue?(name: CueName, opts?: CueOpts): boolean;
  readonly names?: readonly CueName[];
  rumbleScale?: number;
  stats?(): FeedbackStats;
}

declare module '../../core/types.ts' {
  interface Services { feedback?: FeedbackService; }
}
