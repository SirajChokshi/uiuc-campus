
import type { AssetEntry } from '../../../core/assets.ts';
import { outlook } from '../../../core/outlook.ts';
import type { HeroSpec } from '../hero-spec.ts';
import { airyRooms, isVenue } from './venue.ts';

export const MOONLIT = -0.06;

interface Cascades { coarse: boolean;   moonOnly?: boolean }
interface Sky { sunDirection?: { y: number }; sun?: { cascades?: Cascades | null }; shell?: boolean; inside?: boolean; room?: { sunLeak?: { value: number } } }
interface Light { rig?: { sun: { value: number } } }
const casting = (l: Light) => !!(l as { casting?: boolean }).casting;

export const restsByMoon = (sunY: number | undefined, light: Light | null | undefined, leak = 0) =>
  sunY !== undefined && sunY <= MOONLIT && light?.rig?.sun.value === 0 && !casting(light) && leak <= 0;

const walled = new WeakMap<HeroSpec, boolean>();
export function walledShop(e: AssetEntry, spec: HeroSpec) {
  let w = walled.get(spec);
  if (w === undefined) {
    const wells = (e.extra?.interior as { skywells?: unknown } | undefined)?.skywells;
    walled.set(spec, (w = !(Array.isArray(wells) ? wells.length : wells) && isVenue(e, spec) && !airyRooms(e, spec).size));
  }
  return w;
}

let held: object | null = null;

export function restMoonShade(shop: object, env: unknown, e: AssetEntry, spec: HeroSpec, light: Light | null) {
  const sky = env as Sky | undefined, cs = sky?.sun?.cascades;
  if (!cs) return;
  const on = outlook.thin && sky!.shell !== false && sky!.inside !== false && restsByMoon(sky!.sunDirection?.y, light, sky!.room?.sunLeak?.value ?? 0) && walledShop(e, spec);
  if (on) { held = shop; cs.moonOnly = cs.coarse = true; }
  else wakeMoonShade(shop, env);
}

export function wakeMoonShade(shop: object, env: unknown) {
  if (held !== shop) return;
  held = null;
  const sky = env as Sky | undefined, cs = sky?.sun?.cascades;
  if (!cs) return;
  cs.moonOnly = false;
  cs.coarse = !!sky!.inside && sky!.shell === false;
}
