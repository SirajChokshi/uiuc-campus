import type { AssetEntry } from '../../../core/assets.ts';
import type { Ctx } from '../../../core/types.ts';
import { setModelledFronts } from '../../buildings/realism/mf-standin.ts';
import { Fixtures, type Fixture } from '../fixtures.ts';
import type { Frontage } from '../layout.ts';
import { exactBaysOf } from '../storefronts/exact-bays.ts';
import type { Detail } from '../style.ts';

const whole = (fx: Fixture) => fx.oneOff && fx.kit?.type === 'storefront';
const EXACT_FACE = 0.49;

const takes = (f: Frontage) => (f.mode === 'full' || f.mode === 'office') && f.style.scene !== 'garage' && (f.back ?? 0.1) < 1;

const exact = (d: Detail | undefined, w: number) => { const x = exactBaysOf(d?.exactBays, w); return !!x && !x.kitWindows; };
const drawsExact = (f: Frontage) => !f.side && !f.ctl?.wrap && takes(f) && exact(f.detail, f.width);

export function wholeFronts(list: Fixtures): Set<string> {
  const out = new Set<string>();
  for (const [f, pins] of list.pins) if (!list.loose.has(f) && takes(f) && pins.some((p) => whole(p.fx))) out.add(f.id);
  for (const f of list.exact) if (drawsExact(f)) out.add(f.id);
  return out;
}

export function namedFronts(entries: Iterable<AssetEntry>): Set<string> {
  const some: AssetEntry[] = [];
  for (const e of entries) if (Array.isArray(e?.extra?.placements) && (e.extra.storefront || e.category === 'storefronts')) some.push(e);
  const out = new Set<string>();
  for (const fx of new Fixtures(some).all) if (whole(fx)) for (const p of fx.placements) if (typeof p.business_id === 'string') out.add(p.business_id);
  return out;
}

export function publishWholeFronts(ctx: Ctx, list?: Fixtures) {
  const dev = (import.meta as { env?: { DEV?: boolean } }).env?.DEV;
  const entries = list ? [] : [...(ctx.assets?.entries?.values() ?? [])].filter((e) => !ctx.services.heroes?.clearance?.hides(e.id));
  const ids = list ? wholeFronts(list) : namedFronts(entries);
  const exactIds = list ? list.exact.filter(drawsExact).map((f) => f.id)
    : (ctx.data.businesses ?? []).filter((b) => exact((b as { detail?: Detail }).detail, 1)).map((b) => b.id);
  const faces: [string, number][] = exactIds.map((id) => [id, EXACT_FACE]);
  for (const id of exactIds) ids.add(id);
  const note = (id: unknown, fx: Fixture) => { const d = fx.kit?.faceDepth; if (whole(fx) && typeof id === 'string' && d !== undefined) faces.push([id, d]); };
  if (list) { for (const [f, pins] of list.pins) if (!list.loose.has(f) && takes(f)) for (const p of pins) note(f.id, p.fx); }
  else for (const fx of new Fixtures(entries.filter((e) => Array.isArray(e?.extra?.placements) && (e.extra.storefront as { face_depth_m?: unknown } | undefined)?.face_depth_m !== undefined)).all) for (const p of fx.placements) note(p.business_id, fx);
  setModelledFronts(ids, dev ? (ctx.data.businesses ?? []).map((b) => b.id) : undefined, faces);
}
