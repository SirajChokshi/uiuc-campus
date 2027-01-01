import type { Building } from '../../../core/data.ts';
import type { Ctx, Quality } from '../../../core/types.ts';
import type { MaterialsService, SurfaceInfo, SurfacePixels } from '../../materials/api.ts';
import { SURF, isBrick, isLimestone, moreBrick, moreLimestone } from '../mesh.ts';
import { material } from '../style.ts';
import type { TextureJob } from '../texels.ts';
import type { ScopedLayer } from '../textures.ts';
import { LAY_TILE } from './mf-palette-lay.ts';
import { levelled } from './mf-palette-level.ts';
import { mottle } from './mf-palette-mottle.ts';
import { dress, dressed, named, pinOf, pinned, seat, type Pin } from './mf-palette.ts';
import { baked as sources, changes } from './walltex-layers.ts';

export const PALETTE_LAYERS: Record<Quality, number> = { low: 0, medium: 8, high: 8, ultra: 21 };

type Lib = Pick<MaterialsService, 'surfaces' | 'surfacePixels'>;
interface Held { s: number; info: SurfaceInfo; like: number }
interface Slot extends Held { pin: Pin; shared: boolean; px?: SurfacePixels }

let slots: Slot[] = [];
let load: () => Promise<void> = async () => {};
let ahead: Promise<void> | undefined;
let filled: Slot[] = [], done = false;

const alike = (a: number, b: number) => a === b || (isBrick(a) && isBrick(b));

export function choosePalette(lib: Lib, buildings: readonly Building[], limit: number, first: number, held: readonly Held[]): Slot[] {
  const demand = new Map<Pin, number>();
  for (const b of buildings) {
    const seen = new Set<Pin>();
    named(b, (m) => { const p = pinOf(m); if (p) seen.add(p); });
    for (const p of seen) demand.set(p, (demand.get(p) ?? 0) + 1);
  }
  if (!demand.size || !limit) return [];
  const byAsset = new Map<string, SurfaceInfo>();
  for (const i of lib.surfaces()) if (i.asset) byAsset.set(i.asset, i);
  const taken = new Set(held.map((h) => h.s)), out: Slot[] = [];
  let next = Math.max(first, 46), added = 0;
  for (const [pin] of [...demand].sort((a, b) => b[1] - a[1] || (a[0].name < b[0].name ? -1 : 1))) {
    const info = byAsset.get(pin.asset);
    if (!info) continue;
    const twin = pin.lay || pin.mottle || pin.fleck || pin.shade !== undefined ? undefined : held.find((h) => h.info.id === info.id && alike(h.like, pin.like));
    if (twin) { out.push({ ...twin, pin, shared: true }); continue; }
    while (taken.has(next)) next++;
    if (added >= limit || next > 255) continue;
    added++;
    out.push({ s: next++, info, like: pin.like, pin, shared: false });
  }
  return out;
}

const unmark = () => { for (const l of filled) if (!l.shared) { moreBrick.delete(l.s); moreLimestone.delete(l.s); } filled = []; levelled.s = -1; };

export function planPalette(ctx: Ctx, first: number, held: readonly Held[]) {
  unmark();
  slots = []; done = false; ahead = undefined; load = async () => {};
  const lib = ctx.services.materials as Partial<Lib> | undefined, q = ctx.config.quality, limit = PALETTE_LAYERS[q] ?? 0, all = ctx.data.buildings ?? [];
  if (limit && lib?.surfaces && lib.surfacePixels) slots = choosePalette(lib as Lib, all, limit, first, held);
  dress(all, new Set(slots.map((l) => l.pin)), (m, c) => material(m, c, { s: -1, c: 0 }));
  if (!slots.length) return;
  const mine = slots.filter((l) => !l.shared), resolution = q === 'medium' ? 256 : 512;
  load = async () => {
    await Promise.all(mine.map((l) => lib!.surfacePixels!(l.info.id, { resolution, exact: true, raw: false }).then((x) => { l.px = x.info.id === l.info.id ? x : undefined; }, () => { l.px = undefined; })));
  };
  ahead = load();
}

export async function paletteLayers(): Promise<ScopedLayer[]> {
  await (ahead ?? load());
  ahead = undefined;
  return slots.flatMap((l) => {
    const x = l.px;
    if (!x) return [];
    const u = l.info.units, albedo = l.pin.mottle && u?.rows ? mottle(x.albedo, x.orm, x.size, u.rows, u.phase[1], l.pin.mottle) : x.albedo;
    const tex = (data: Uint8Array) => ({ image: { data, width: x.size, height: x.size }, flipY: false });
    const info = { asset: l.pin.asset, tileSize: l.info.tileSize, roughness: x.roughness, metalness: Math.min(x.metalness, 0.15) };
    const lib = { info: () => info, get: () => ({ map: tex(albedo), normalMap: tex(x.normal), roughnessMap: tex(x.orm) }) } as unknown as ScopedLayer['lib'];
    return [{ s: l.s, asset: l.pin.asset, like: l.like, rough: x.roughness, lib }];
  });
}

export function fillPalette(job: TextureJob, held: ReadonlySet<number>) {
  if (!dressed() && !slots.length) return;
  unmark();
  for (const l of slots) {
    if (l.shared) { if (held.has(l.s)) filled.push(l); continue; }
    l.px = undefined;
    const j = job.layers.find((q) => q.s === l.s);
    if (!j?.from) continue;
    const { lay, floor, hue } = l.pin;
    Object.assign(j, { like: l.like, floor, hue });
    if (l.pin.shade !== undefined) {
      sources.set(l.s, { ...sources.get(l.s)!, like: l.pin.shade });
      changes.n++;
    }
    if (lay) {
      j.lay = { kind: lay, rows: l.info.units?.rows, phase: l.info.units?.phase[1] };
      sources.set(l.s, { surface: l.pin.asset, like: l.like, conditioned: true, relaid: { lay: j.lay, size: j.from.map.width, metres: j.from.tile[0] } });
      changes.n++;
    }
    if (l.pin.mottle) Object.assign(j, { mottled: true });
    (isBrick(l.like) ? moreBrick : isLimestone(l.like) ? moreLimestone : undefined)?.add(l.s);
    if (lay === 'lap') levelled.s = l.s;
    filled.push(l);
  }
  done = true;
  seat(new Map(filled.map((l) => [l.pin, l.s])));
}

const sheet = (s: number) => s === SURF.panel || s === SURF.panel_composite;

export function morePalette(lib: Lib, chosen: readonly Slot[], limit: number, first: number, held: readonly Held[], more: ReadonlyMap<Pin, number>): Slot[] {
  if (!more.size || !limit) return [];
  const byAsset = new Map<string, SurfaceInfo>();
  for (const i of lib.surfaces()) if (i.asset) byAsset.set(i.asset, i);
  const taken = new Set([...held, ...chosen].map((h) => h.s)), have = new Set(chosen.map((l) => l.pin)), out: Slot[] = [];
  let next = Math.max(first, 46), added = chosen.filter((l) => !l.shared).length;
  for (const [pin, n] of [...more].sort((a, b) => b[1] - a[1] || (a[0].name < b[0].name ? -1 : 1))) {
    const info = byAsset.get(pin.asset);
    if (!info || have.has(pin)) continue;
    const twin = pin.lay || pin.mottle || pin.fleck || pin.shade !== undefined ? undefined : held.find((h) => h.info.id === info.id && (alike(h.like, pin.like) || (sheet(h.like) && sheet(pin.like))));
    if (twin) { out.push({ ...twin, pin, shared: true }); continue; }
    while (taken.has(next)) next++;
    if (!n || added >= limit || next > 255) continue;
    added++;
    out.push({ s: next++, info, like: pin.like, pin, shared: false });
  }
  return out;
}

let owed: (() => void) | undefined;
export function owePalette(ctx: Ctx, first: number, held: () => readonly Held[], more: ReadonlyMap<Pin, number>) {
  const lib = ctx.services.materials as Partial<Lib> | undefined, q = ctx.config.quality, limit = PALETTE_LAYERS[q] ?? 0;
  owed = limit && more.size && lib?.surfaces && lib.surfacePixels ? () => {
    const extra = morePalette(lib as Lib, slots, limit, first, held(), more);
    if (!extra.length) return;
    slots = [...slots, ...extra];
    const mine = extra.filter((l) => !l.shared), resolution = q === 'medium' ? 256 : 512, before = load, pending = ahead;
    const fetch = () => Promise.all(mine.map((l) => lib.surfacePixels!(l.info.id, { resolution, exact: true, raw: false }).then((x) => { l.px = x.info.id === l.info.id ? x : undefined; }, () => { l.px = undefined; })));
    load = async () => { await Promise.all([before(), fetch()]); };
    ahead = Promise.all([pending ?? before(), fetch()]).then(() => {});
  } : undefined;
}

export function paletteOn() { const f = owed; owed = undefined; f?.(); return slots.length > 0; }
export const seatedAt = (p: Pin) => filled.find((l) => l.pin === p)?.s;

export function withPalette(rest: (id: string, s: number, c: number) => number) {
  if (!dressed()) return rest;
  return (id: string, s: number, c: number) => { const to = pinned(id, s, c); return to < 0 ? rest(id, s, c) : to; };
}

export function paletteLikes(out: Map<number, { like: number; info: SurfaceInfo }>) {
  if (owed) paletteOn();
  for (const l of done ? filled : slots) {
    if (l.shared) continue;
    const { lay, fixed, name } = l.pin;
    let info = l.info;
    if (lay) info = { ...info, id: name, asset: undefined, tileSize: [LAY_TILE[lay], LAY_TILE[lay]], units: undefined, structure: 'courses' };
    if (fixed) info = { ...info, structure: 'fixed' };
    out.set(l.s, { like: l.pin.shade ?? l.like, info });
  }
  return out;
}
