
import { TREES } from '../building-beds.ts';
import { PLANT_KINDS, isShrub, seenSize } from '../building-plants.ts';
import { entries, need, type EntryFile } from '../throughput/entries.ts';

type Obj = Record<string, unknown>;
export interface GroundsAhead {
  building: string;
  set: Obj;
}

let bundled: Record<string, EntryFile<GroundsAhead>> | undefined;
try { bundled = import.meta.glob<EntryFile<GroundsAhead>>(['./*.ts', '!./_*.ts'], { eager: true }); } catch {   }
const AHEAD = new Map(entries(bundled, import.meta.url).map(([k, f]) => [k, need(k, f.default)]));

const STAND_IN: Record<string, string> = { arborvitae: 'evergreen', juniper: 'evergreen', clipped: 'shrub', feather_reed: 'reed', sapling: 'tree' };
const PAVING = new Set(['broom', 'basketweave', 'grey_pavers']);
const fit = (v: number, [lo, hi]: [number, number]) => Math.min(hi, Math.max(lo, v));

function plain(p: Obj): Obj {
  const { carpet, ...q } = p;
  if (carpet !== undefined && q.mix === 'none' && q.mulch === undefined) q.mulch = 'brown';
  const kind = typeof q.kind === 'string' ? STAND_IN[q.kind] : undefined;
  if (!kind) return q;
  const spec = PLANT_KINDS[kind] ?? TREES[kind], [mw, mh] = TREES[kind]?.size ?? seenSize(PLANT_KINDS[kind].models[0]);
  const width = fit(typeof q.width === 'number' ? q.width : spec.size[0], spec.width), even = (width / mw) * mh;
  const height = fit(fit(typeof q.height === 'number' ? q.height : even, [even * 0.75, even * 1.4]), spec.height);
  return { ...q, kind, width, height };
}

export function aheadGrounds(files: Record<string, unknown>, garden = isShrub('leaf_rose')): Record<string, unknown> {
  let out = files;
  for (const [key, a] of AHEAD) {
    const f = files[key] as Obj | undefined;
    if (!f || typeof f !== 'object' || f.building !== a.building || f.error) continue;
    const g: Obj = { ...f, ...a.set };
    for (const k of Object.keys(a.set)) if (g[k] === null) delete g[k];
    if (!garden) {
      if (Array.isArray(g.plants)) g.plants = (g.plants as Obj[]).map(plain);
      if (Array.isArray(g.cover)) g.cover = (g.cover as Obj[]).map((c) => (PAVING.has(c.surface as string) ? { ...c, surface: 'concrete' } : c));
    }
    if (out === files) out = { ...files };
    out[key] = g;
  }
  return out;
}
