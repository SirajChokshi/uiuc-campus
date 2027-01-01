
export const GRADE = {
  street: { along: 0.09, across: 0.06 },
  drive: { along: 0.15, across: 0.14 },
  walk: { along: 0.15, across: 0.14 },
  plaza: { along: 0.14, across: 0.14 },
} as const;
export type GradeKind = keyof typeof GRADE;

export const RISER = 0.16, GOING = 0.36, CLIMB = 0.3;

const PAVED = new Set(['asphalt', 'concrete', 'sidewalk', 'pavers', 'limestone']);
export const isPaved = (key: string) => PAVED.has(key);

export const RISE_TAG = 'rise';
export const KEPT_TAG = 'steps:kept';

export interface Evidence {
  dir: number;
  count?: number;
  rail?: boolean;
}

export function evidenceOf(tags: Record<string, string>, len: number, ground: number, flip = false, surveyed = tags[RISE_TAG] === undefined ? undefined : Number(tags[RISE_TAG]) * (flip ? -1 : 1)): Evidence {
  const sign = flip ? -1 : 1;
  const told = tags.incline === 'up' ? sign : tags.incline === 'down' ? -sign : 0;
  const n = Number(tags.step_count), count = n > 0 && n < 400 ? Math.round(n) : undefined;
  const rail = tags.handrail === undefined ? undefined : tags.handrail !== 'no';
  const seen = surveyed !== undefined && Number.isFinite(surveyed) ? surveyed : ground;
  const dir = told || (Math.abs(seen) >= 0.2 ? Math.sign(seen) : Math.abs(ground) >= CLIMB ? Math.sign(ground) : 0);
  const kerb = count === 1 && len > 3;
  const wrong = dir * seen < -0.1 || dir * ground < CLIMB;
  return { dir: kerb || wrong ? 0 : dir, count, rail };
}
