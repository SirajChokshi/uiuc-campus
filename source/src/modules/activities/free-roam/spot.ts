import type { XZ } from '../../../core/data.ts';
import { CASEY_KEY, readCasey } from '../nstory/casey-save.ts';

export const CASEY_SAVE = CASEY_KEY;

export function waitingSpot(raw: unknown): XZ | null {
  const k = readCasey(raw);
  return k && k.state !== 'unmet' ? k.at : null;
}
