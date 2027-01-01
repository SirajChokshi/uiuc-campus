
import type { Quality } from '../core/types.ts';

export interface Core {
  ENGINE_KEY?: string;
  engineLearned?(q: Quality, raw?: string | null, now?: number): Quality;
  rememberLower?(q: Quality, now?: number, key?: string): void;
  SLOW_PLAY?: number;
}

export const core: Core = {};
