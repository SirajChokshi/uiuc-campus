import type { HeroGrade, HeroLight } from './api.ts';
import { clamp } from './geom.ts';
import type { HeroLevel, HeroRoom, HeroSpec } from './hero-spec.ts';

const fin = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const obj = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' ? (v as Record<string, unknown>) : {});

function mood(kind: string) {
  if (/(^|_)(bar|pub|nightclub|club|dance_floor|lounge_bar)($|_)/.test(kind)) return -1;
  if (/theat|cinema|playhouse/.test(kind)) return -0.5;
  return 0;
}

function floorMood(spec: HeroSpec, l: HeroLevel) {
  const own = mood(spec.layout.kind ?? '');
  let all = 0, sum = 0;
  for (const r of l.rooms) { all += r.area; sum += r.area * (mood(r.room.kind) || own); }
  return all && sum / all < -0.25 ? Math.round((sum / all) * 4) / 4 : 0;
}

export function gradeOf(entry: unknown, spec: HeroSpec, l: HeroLevel, r: HeroRoom | null, scale: number): HeroGrade {
  const s = obj(entry), top = obj(s.look), mine = obj(obj((Array.isArray(s.levels) ? s.levels : []).find((q) => obj(q).level === l.level)).look);
  const pick = (k: string) => (fin(mine[k]) ? (mine[k] as number) : fin(top[k]) ? (top[k] as number) : undefined);
  const bias = pick('bias'), adapt = pick('adapt');
  return {
    id: spec.id, kind: spec.layout.kind ?? '', room: r?.room.kind ?? '', level: l.level, sealed: l.sealed,
    bias: bias === undefined ? floorMood(spec, l) : clamp(bias, -4, 4), authored: bias !== undefined,
    adapt: adapt === undefined ? undefined : clamp(adapt, 0, 1), scale,
  };
}

export function measureLight(floors: { lamps: Float32Array; day: Float32Array; room: Int16Array; measured: boolean }[], base: number, guess = 0): HeroLight {
  const lum = (A: Float32Array, i: number) => 0.2126 * A[i] + 0.7152 * A[i + 1] + 0.0722 * A[i + 2];
  let lamps = 0, day = 0, n = 0;
  const all = new Float32Array(floors.reduce((s, f) => s + f.room.length, 0));
  for (const f of floors) {
    if (!f.measured) continue;
    for (let k = 0; k < f.room.length; k++) {
      if (f.room[k] < 0) continue;
      const l = lum(f.lamps, k * 3) + base, d = lum(f.day, k * 3);
      lamps += l; day += d; all[n++] = l + d;
    }
  }
  if (!(lamps + day > 1e-6)) return { sky: guess, fill: 0 };
  return { sky: day / (lamps + day), fill: all.subarray(0, n).sort()[Math.floor(n * 0.75)] };
}
