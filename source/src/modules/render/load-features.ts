import type { Feature, FeatureDef, GBuffer, Host } from './features.ts';
import { INFEAT_ORDER, infeatWant } from './infeat-switch.ts';

export function loadFeatures(h: Host, keep?: string[]): { features: Feature[]; needs: Set<GBuffer>; names: string[] } {
  const mods = import.meta.glob('./features/*/index.ts', { eager: true, import: 'default' }) as Record<string, FeatureDef>;
  const spec = (h.ctx.config.params.get('fx') ?? '').split(',').map((s) => s.replace(/^ /, '+')).filter(Boolean);
  const only = spec[0]?.startsWith('only:') ? [spec[0].slice(5), ...spec.slice(1)] : null;
  const features: Feature[] = [], needs = new Set<GBuffer>(), names: string[] = [];
  for (const def of Object.values(mods).sort((a, b) => a.order - b.order)) {
    const on = only ? only.includes(def.name)
      : keep ? keep.includes(def.name) && !spec.includes('none') && !spec.includes(`-${def.name}`) : !spec.includes('none') && !spec.includes(`-${def.name}`) && (spec.includes(`+${def.name}`) || (def.on ?? ['high', 'ultra']).includes(h.quality));
    if (!on) continue;
    const f = def.create(h);
    if (!f) continue;
    features.push(f); names.push(def.name);
    for (const n of def.needs ?? []) needs.add(n);
  }
  return { features, needs, names };
}
export const madeAhead: { hand?: (h: Host, made: { names: string[] }) => void } = {};

export function loadIndoorFeatures(h: Host, want: (name: string) => boolean, made?: ReturnType<typeof loadFeatures>): ReturnType<typeof loadFeatures> {
  const mods = import.meta.glob(['./features/budget/index.ts', './features/sky/index.ts', './features/daybounce/index.ts', './features/herolight/index.ts',
    './features/homesun-beam/index.ts', './features/roomspeople/index.ts', './features/shadows/index.ts', './features/ao/index.ts', './features/homelamps/index.ts',
    './features/ssr/index.ts', './features/homesun-sky/index.ts', './features/homecast/index.ts', './features/volumetric/index.ts', './features/roomsbounce/index.ts',
    './features/windowview/index.ts', './features/homesun-balance/index.ts', './features/roomshome/index.ts', './features/grade/index.ts'], { eager: true, import: 'default' }) as Record<string, FeatureDef>;
  const more = import.meta.glob(['./features/rbshmem/index.ts', './features/rbtargets/index.ts', './features/roomslamps/index.ts', './features/interior/index.ts', './features/roomlight/index.ts', './features/crisp/index.ts'], { eager: true, import: 'default' }) as Record<string, FeatureDef>;
  Object.assign(mods, more);
  want = infeatWant(h, want);
  if (made) madeAhead.hand?.(h, made);
  const spec = (h.ctx.config.params.get('fx') ?? '').split(',');
  const features: Feature[] = [], needs = new Set<GBuffer>(), names: string[] = [];
  if (spec.includes('none')) return { features, needs, names };
  for (const def of Object.keys(mods).sort().map((k) => mods[k]).sort((a, b) => a.order - b.order)) {
    const had = made?.names.indexOf(def.name) ?? -1;
    if (had < 0 && (!want(def.name) || spec.includes(`-${def.name}`) || !(def.on ?? ['high', 'ultra']).includes(h.quality))) continue;
    const f = had < 0 ? def.create(h) : made!.features[had];
    if (!f) continue;
    features.push(f); names.push(def.name);
    for (const n of def.needs ?? []) needs.add(n);
  }
  return { features, needs, names };
}

export const INDOOR_ORDER: Record<string, number> = { budget: -100, aniso: 0, sky: 12, daybounce: 21, herolight: 27, 'homesun-beam': 29, roomspeople: 34, shadows: 35, charshade: 36, ao: 40, homelamps: 40, ssr: 60, 'homesun-sky': 60, homecast: 64, volumetric: 70, roomsbounce: 94, windowview: 95, 'homesun-balance': 97, roomshome: 98, grade: 100 };
Object.assign(INDOOR_ORDER, INFEAT_ORDER);
