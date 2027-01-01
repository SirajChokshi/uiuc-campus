import { MODELS } from './models/index.ts';
import type { Model } from './site.ts';

const district = import.meta.glob<Model | undefined>(['../../districts/*/models/*.ts', '!**/_*.ts'], { eager: true, import: 'default' });

export const ALL: Model[] = [...MODELS];
for (const [file, m] of Object.entries(district)) {
  if (m?.key && m.ref?.length === 4 && typeof m.build === 'function') ALL.push(m);
  else if (typeof document !== 'undefined') console.warn(`[landmarks] ${file} has no default Model export`);
}
