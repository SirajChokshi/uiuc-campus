import { GENDERS, VOICE_HZ, type Gender } from '../../characters/api.ts';

let now: Gender | null = null;
let used = 0, log: number[] | null = null;

export function pitchesOf(f: () => void): number[] {
  const was = log, out: number[] = [];
  log = out;
  try { f(); } finally { log = was; }
  return out;
}

export function inVoice<T>(g: Gender | null | undefined, f: () => T): T {
  const was = now;
  now = g ?? null;
  try { return f(); } finally { now = was; }
}

export const voicesMade = () => used;

export function voiceHz(r: number, mix?: Gender): number {
  used++;
  const g = now ?? mix ?? GENDERS[Math.min(1, Math.floor(r * 2))], [lo, hi] = VOICE_HZ[g];
  const k = now || mix ? r : (r * 2) % 1;
  const hz = lo + (hi - lo) * k;
  log?.push(hz);
  return hz;
}

export const formants = (hz: number) => (hz >= VOICE_HZ.female[0] ? 1.15 : 1);

export function breath() {
  used++;
  return now === 'female' ? 1.15 : now === 'male' ? 0.95 : 1;
}

export const shoutHz = (hz: number) => (hz >= VOICE_HZ.female[0] ? hz * 1.4 : hz * 1.2);
