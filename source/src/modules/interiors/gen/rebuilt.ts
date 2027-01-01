
import { modelled } from '../climb/prep-exteriors.ts';
import type { Building } from '../../../core/data.ts';
import type { DistrictOverrides } from '../../../core/overrides.ts';
import type { Ctx } from '../../../core/types.ts';
import type { Front } from '../../buildings/model.ts';
import { hasSite } from '../../buildings/sites/_registry.ts';
import { readingFacade, surroundings, type FacadeWindow } from '../../buildings/windows.ts';
import { frontPoint, Layout } from '../../signage/layout.ts';
import type { Detail } from '../../signage/style.ts';
import type { InteriorLayout } from '../api.ts';
import { glazeBy } from './rebuilt-windows.ts';

type NodeLike = { getBuiltinModule?(name: string): unknown };
interface Disk { existsSync(f: URL): boolean; readdirSync(d: URL): string[]; readFileSync(f: URL, e: 'utf8'): string }
const builtin = <T>(name: string) => (globalThis as { process?: NodeLike }).process?.getBuiltinModule?.(name) as T | undefined;
const DISTRICTS = '../../../districts/';

function fromBundle(): DistrictOverrides[] | undefined {
  try { return Object.values(import.meta.glob<DistrictOverrides>('../../../districts/zz-showcase-*/overrides.json', { eager: true, import: 'default' })); } catch { return undefined; }
}

function fromDisk(): DistrictOverrides[] {
  const fs = builtin<Disk>('node:fs'), dir = new URL(DISTRICTS, import.meta.url), out: DistrictOverrides[] = [];
  if (!fs?.existsSync(dir)) return out;
  for (const d of fs.readdirSync(dir)) {
    const f = new URL(`${d}/overrides.json`, dir);
    if (d.startsWith('zz-showcase-') && fs.existsSync(f)) try { out.push(JSON.parse(fs.readFileSync(f, 'utf8'))); } catch {   }
  }
  return out;
}

let rebuilt: Set<string> | undefined;
export function isRebuilt(id: string) {
  rebuilt ??= new Set((fromBundle() ?? fromDisk()).flatMap((o) => Object.keys(o?.buildings ?? {})));
  return rebuilt.has(id) || hasSite(id);
}
export function setRebuilt(ids?: string[]) { rebuilt = ids && new Set(ids); }

const glazed = (f: { mode: string; center?: unknown; width: number }) => (f.mode === 'full' || f.mode === 'office') && !!f.center && f.width > 0;

let details: Promise<Record<string, Detail>> | undefined;
async function frontsOf(ctx: Ctx, b: Building): Promise<Front[]> {
  const signage = ctx.services.signage;
  if (signage?.forBuilding) return (signage.forBuilding(b.id) ?? []).filter(glazed);
  const mine = (ctx.data.businesses ?? []).filter((s) => s.buildingId === b.id);
  if (!mine.length) return [];
  details ??= fetch(ctx.asset('modules/signage/details.json')).then((r) => (r.ok ? r.json() : {})).then((j: { details?: Record<string, Detail> }) => j.details ?? {}, () => ({}));
  const seen = new Set<string>();
  const list = new Layout({
    geo: ctx.geo, details: await details, businesses: mine, areas: ctx.data.areas ?? [], props: ctx.data.props ?? [], later: true,
    groundY: (x, z) => ctx.geo.height(x, z), entrances: (o) => ctx.services.buildings?.entrances?.(o) ?? o.entrances ?? [], seed: ctx.config.seed,
  }).run();
  return list.filter((f) => !f.side && f.building?.id === b.id && !seen.has(f.id) && seen.add(f.id))
    .map((f) => ({ mode: f.mode, center: frontPoint(f, f.width / 2, 0), yaw: f.yaw, width: f.width })).filter(glazed);
}

const marked = new WeakMap<Ctx, Set<string>>();
function landmarksOffline(ctx: Ctx): Set<string> {
  let ids = marked.get(ctx);
  if (ids) return ids;
  marked.set(ctx, (ids = new Set()));
  const fs = builtin<Disk>('node:fs'), mod = builtin<{ createRequire(u: string): (f: string) => any }>('node:module');
  if (!fs || !mod) return ids;
  try {
    const load = mod.createRequire(import.meta.url), dir = new URL(DISTRICTS, import.meta.url);
    const models = [...load('../../landmarks/models/index.ts').MODELS];
    for (const d of fs.readdirSync(dir).sort()) {
      const sub = new URL(`${d}/models/`, dir);
      if (!fs.existsSync(sub)) continue;
      for (const f of fs.readdirSync(sub).sort()) {
        if (!f.endsWith('.ts') || f.startsWith('_')) continue;
        const m = load(`${DISTRICTS}${d}/models/${f}`).default;
        if (m?.key && m.ref?.length === 4 && typeof m.build === 'function') models.push(m);
      }
    }
    for (const f of load('../../landmarks/match.ts').findLandmarks(models, ctx.data)) if (f.building) for (const o of [f.building, ...f.extra]) ids.add(o.id);
  } catch (err) { console.warn('[interiors] could not list landmarks', err); }
  return ids;
}

function replaced(ctx: Ctx, b: Building) {
  const S = ctx.services;
  if (S.heroes?.get?.(b.id)) return true;
  if (S.landmarks?.get ? S.landmarks.get(b.id) : landmarksOffline(ctx).has(b.id)) return true;
  return modelled(ctx.assets?.entries, b.id);
}

const read = new WeakMap<Ctx, Map<string, FacadeWindow[] | null>>();
const SLICE = 4;

async function glassOf(ctx: Ctx, b: Building): Promise<FacadeWindow[] | null> {
  let all = read.get(ctx);
  if (!all) read.set(ctx, (all = new Map()));
  const had = all.get(b.id);
  if (had !== undefined) return had;
  let list: FacadeWindow[] | null = null;
  if (!replaced(ctx, b)) {
    const steps = readingFacade(surroundings(b, ctx.geo, ctx.data.businesses ?? [], await frontsOf(ctx, b)), ctx.data.terrain);
    const paced = typeof document !== 'undefined';
    let t = performance.now(), s = steps.next();
    for (; !s.done; s = steps.next()) if (paced && performance.now() - t > SLICE) { await new Promise((r) => setTimeout(r, 0)); t = performance.now(); }
    list = s.value ?? null;
  }
  all.set(b.id, list);
  for (const k of all.keys()) { if (all.size <= 24) break; all.delete(k); }
  return list;
}

export async function followRebuild(ctx: Ctx, b: Building, L: InteriorLayout, base: number) {
  if (!isRebuilt(b.id) || !ctx.data.terrain || !b.polygon?.[0]?.length || ctx.config.params?.has('raw')) return;
  if (/stadium|arena|parking/.test(b.kind ?? '')) return;
  try {
    const list = await glassOf(ctx, b);
    if (list) glazeBy(L, list, base);
  } catch (err) { console.warn(`[interiors] could not read the facade of ${b.id}`, err); }
}
