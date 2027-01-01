
import { listenToAll } from './intent.ts';

export interface Tune {
  gaze: number;
  blink: number;
  follow: number;
  expression: number;
  warmth: number;
  rest: number;
  breath: number;
  head: number;
  asked: boolean | undefined;
  known: boolean;
}

export const LIMITS: Record<Exclude<keyof Tune, 'asked' | 'known'>, [number, number, number]> = {
  gaze: [0, 1.5, 1], blink: [0.3, 2, 1], follow: [0, 1.5, 1], expression: [0, 2, 1],
  warmth: [0, 0.6, 0.08], rest: [0, 0.25, 0], breath: [0, 2, 1], head: [0, 2, 1],
};

export function tuneOf(x: unknown): Tune {
  const o = (x && typeof x === 'object' && !Array.isArray(x) ? x : {}) as Record<string, unknown>;
  const t = { asked: x === false ? false : x === true || o === x ? true : undefined, known: false } as Tune;
  for (const k of Object.keys(LIMITS) as (keyof typeof LIMITS)[]) {
    const [lo, hi, d] = LIMITS[k], v = o[k];
    t[k] = typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d;
  }
  return t;
}

const tunes = new WeakMap<object, Tune>();
export const tuning = (rig: object) => tunes.get(rig);
export function startTuning(rig: object, meshes: object[], x: unknown) {
  const t = tuneOf(x);
  if (t.asked) listenToAll();
  tunes.set(rig, t);
  for (const m of meshes) tunes.set(m, t);
}
interface Entry { id: string; path: string; extra?: Record<string, unknown> }
export function knownModel(e: Entry) {
  return (e.id === 'chr_player_m' || e.id === 'chr_player_f') && e.extra?.character_spec == null
    && new RegExp(`(^|/)overhaul/people/characters/${e.id}/${e.id}_lod\\d\\.glb$`).test(e.path);
}

export function tuneLife(mesh: object, e: Entry) {
  const had = tunes.get(mesh);
  if (!had) return;
  const t = tuneOf(e.extra?.face_life);
  if (t.asked) listenToAll();
  if (t.asked !== undefined) Object.assign(had, t);
  had.known = knownModel(e);
}
