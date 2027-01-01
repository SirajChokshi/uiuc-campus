import type { Input } from '../../../core/input.ts';
import { settingsText, storedSettings } from '../../../core/peaceful-saves/mode.ts';
import { DEAD_ZONE, TUNING, type Tuning } from '../../../core/ninput/tuning.ts';

const KEY = 'commons-campus.tuning.v1';
const GAIN = [0.2, 3] as const;

export function readTuning(raw: string | null): Tuning {
  const t = { ...TUNING };
  let o: Record<string, unknown> = {};
  try { o = JSON.parse(raw ?? '{}') ?? {}; } catch {   }
  const num = (k: keyof Tuning, lo: number, hi: number) => { const v = o[k]; return typeof v === 'number' && v >= lo && v <= hi ? v : null; };
  t.deadZone = num('deadZone', ...DEAD_ZONE) ?? t.deadZone;
  t.rumble = num('rumble', 0.1, 1) ?? t.rumble;
  t.stickGainX = num('stickGainX', ...GAIN); t.stickGainY = num('stickGainY', ...GAIN);
  if (typeof o.stickInvertY === 'boolean') t.stickInvertY = o.stickInvertY;
  t.stickInvertX = o.stickInvertX === true; t.toggleSprint = o.toggleSprint === true; t.toggleWalk = o.toggleWalk === true;
  return t;
}

export function loadTuning(input: Input, persist: boolean) {
  let raw: string | null = null;
  if (persist) try { raw = storedSettings(KEY); } catch {   }
  input.tuning = readTuning(raw);
}

interface Rows {
  group(t: string): void;
  choice(label: string, value: () => string, adjust: (d: number) => void, save?: boolean): void;
  slider(label: string, get: () => number, put: (v: number) => void, lo: number, hi: number, inc: number): void;
}

const keepTuning = (t: Tuning, persist: boolean) => { if (persist) try { localStorage.setItem(KEY, settingsText(t)); } catch {   } };

export function partStick(input: Input, persist: boolean) {
  const t = input.tuning;
  if (t.stickGainX !== null && t.stickGainY !== null && t.stickInvertY !== null) return;
  t.stickGainX ??= input.sensitivity; t.stickGainY ??= input.sensitivity; t.stickInvertY ??= input.invertY;
  keepTuning(t, persist);
}

export function tuningRows(input: Input, persist: boolean, { group, choice, slider }: Rows, vibration: () => void) {
  const t = input.tuning;
  const put = <K extends keyof Tuning>(k: K, v: Tuning[K]) => { t[k] = v; keepTuning(t, persist); };
  const flip = (label: string, get: () => boolean, set: (v: boolean) => void, on = 'On', off = 'Off') => choice(label, () => (get() ? on : off), () => set(!get()), false);
  flip('Sprint and boost', () => t.toggleSprint, (v) => put('toggleSprint', v), 'Toggle', 'Hold');
  flip('Walk', () => t.toggleWalk, (v) => put('toggleWalk', v), 'Toggle', 'Hold');
  group('Gamepad');
  slider('Horizontal stick sensitivity', () => t.stickGainX ?? input.sensitivity, (v) => put('stickGainX', v), ...GAIN, 0.1);
  slider('Vertical stick sensitivity', () => t.stickGainY ?? input.sensitivity, (v) => put('stickGainY', v), ...GAIN, 0.1);
  flip('Invert stick Y axis', () => t.stickInvertY ?? input.invertY, (v) => put('stickInvertY', v));
  flip('Invert stick X axis', () => t.stickInvertX, (v) => put('stickInvertX', v));
  slider('Stick dead zone', () => t.deadZone, (v) => put('deadZone', v), ...DEAD_ZONE, 0.05);
  vibration();
  slider('Vibration strength', () => t.rumble, (v) => put('rumble', v), 0.1, 1, 0.1);
}
