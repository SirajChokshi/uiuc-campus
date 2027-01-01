import { TOTAL } from '../climb/pose/slots.ts';

export const FINGERS = ['index', 'middle', 'ring', 'pinky', 'thumb'] as const;
export const THUMB = 4;
export const digit = (s: number, f: number, j: number) => s * 15 + f * 3 + j;
export const TWIST = 30;
export const MOUTH = 32, EYE = 33, LID_UP = 35, LID_LOW = 37, BROW_IN = 39, BROW_OUT = 41, CORNER = 43;
export const SWAY = 45, CHAINS = 4, LINKS = 3;
export const COUNT = TOTAL;
export const BLOCK = 1 + Math.ceil(COUNT / 24);
export const TAGS = 8;
export const signal = (slot: number, a: number) => -(1 + slot + 16 * a);

export const FACE_NAMES = ['jaw', ...['eye', 'lid_upper', 'lid_lower', 'brow_inner', 'brow_outer', 'mouth_corner'].flatMap((n) => [`${n}_l`, `${n}_r`])];
const SWAY_NAME = /^sway_([a-z0-9]+)_0([1-3])$/;
export const swayName = (n: string): [string, number] | null => { const m = SWAY_NAME.exec(n); return m ? [m[1], Number(m[2])] : null; };

const BY_NAME = new Map<string, number>();
for (const s of [0, 1]) {
  const side = s ? 'r' : 'l';
  FINGERS.forEach((f, i) => { for (let j = 0; j < 3; j++) BY_NAME.set(`${f}_0${j + 1}_${side}`, digit(s, i, j)); });
  BY_NAME.set(`lowerarm_twist_${side}`, TWIST + s);
}
FACE_NAMES.forEach((n, i) => BY_NAME.set(n, MOUTH + i));
export const slotOf = (name: string) => BY_NAME.get(name) ?? -1;

export const RANGES = {
  jaw: 0.2,
  gazeYaw: 0.45, gazeUp: 0.25, gazeDown: 0.3,
  lidUpper: 0.55, lidLower: 0.12, lidLift: 0.08,
  reach: 0.007,
};
export const CLIP_JAW = 0.35;

export const FACE_PARTS = ['jaw', 'gaze', 'blink', 'brow', 'mouth'] as const;
export type FaceRange = Record<(typeof FACE_PARTS)[number], number>;
export const MOST_RANGE = 1.5;
const factor = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(MOST_RANGE, Math.max(0, v)) : 1);

export function faceRange(x: unknown): FaceRange {
  const o = (x && typeof x === 'object' && !Array.isArray(x) ? x : {}) as Record<string, unknown>;
  const all = factor(typeof x === 'number' ? x : o.all), out = {} as FaceRange;
  for (const k of FACE_PARTS) out[k] = factor(all * factor(o[k]));
  return out;
}
export const jawCap = (r: FaceRange) => Math.min(0.3, RANGES.jaw * r.jaw);
export const clipJaw = (r: FaceRange) => jawCap(r) / CLIP_JAW;

const mm = (out: number, up: number, back = 0) => [out / 1000, up / 1000, back / 1000];
export const MOODS = {
  smile: { inner: mm(0, 0), outer: mm(0, 0), corner: mm(3, 5, 3), up: 0, low: 0.05, jaw: 0 },
  frown: { inner: mm(-3, -3), outer: mm(0, -1), corner: mm(1, -3), up: 0.08, low: 0.03, jaw: 0 },
  surprise: { inner: mm(0, 5), outer: mm(0, 4), corner: mm(-1.5, -1), up: -RANGES.lidLift, low: 0, jaw: 0.35 },
};

export const FIST = [1.45, 1.65, 1.0];
export const FAN = [0.1, 0.02, -0.06, -0.12];
export const THUMB_MOST = [0.8, 0.7, 0.9], SWAY_MOST = 0.35;
export const TWIST_SHARE = 0.5;

export const REST_CURL = [0.2, 0.26, 0.32, 0.4], REST_THUMB = 0.2, REST_SPREAD = 0.12;
export const REST_BEND = [0.24, 0, 0];
export const STRAIGHTEN = 0.3;

export const closure = (f: number, c: number) => { const r = REST_CURL[f]; return c < r ? c / r - 1 : (c - r) / (1 - r); };
export const toward = (u: number) => u ** 1.15;

export function bendOf(d: { bend: number[]; open: number[] }, j: number, u: number) {
  return u < 0 ? REST_BEND[j] + (d.open[j] - REST_BEND[j]) * -u : REST_BEND[j] + (d.bend[j] - REST_BEND[j]) * toward(u);
}
