import type { MaterialKey } from './api.ts';
import { summarize, type Baked } from './gen.ts';
import { findLayout, type Layout, type LayoutKind } from './layout.ts';
import { generate } from './recipes.ts';
import { gentle, tune, tuneFor } from './tune.ts';

export interface Job {
  name: string;
  key: MaterialKey;
  size?: number;
  baked?: Baked;
  layout?: LayoutKind;
  mode?: 'raw' | 'scan';
}
export interface Finished { baked: Baked; layout?: Layout }

export function finish(j: Job): Finished {
  const raw = j.baked ?? generate(j.key, j.size!);
  const layout = j.layout && findLayout(raw, j.layout);
  const t = j.mode === 'raw' ? undefined : tuneFor(j.name, j.key);
  return { baked: tune(raw, j.mode === 'scan' ? gentle(t) : t), layout };
}

export function glaze(a: Baked) {
  for (let i = 0; i < a.albedo.length; i += 4) { a.albedo[i] *= 0.62; a.albedo[i + 1] *= 0.62; a.albedo[i + 2] *= 0.62; }
  for (let i = 2; i < a.orm.length; i += 4) a.orm[i] = Math.max(a.orm[i], 178);
  Object.assign(a, summarize(a.size, a.albedo, a.normal, a.orm));
}

export const buffers = (b: Baked) => [b.albedo.buffer, b.normal.buffer, b.orm.buffer] as ArrayBuffer[];
