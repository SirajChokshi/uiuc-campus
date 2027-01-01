import type { Vehicle } from '../../vehicles/api.ts';
import type { GlassHit, GlassPane, GlassShape, SpareGlass } from './api.ts';

interface OwnGlass { shatterGlass?(pane: GlassPane, hit?: GlassHit): boolean; glassPane?(pane: GlassPane): GlassShape | null }

export function paneOf(v: Vehicle, pane: GlassPane, spare?: SpareGlass): GlassShape | null {
  const own = (v as Vehicle & OwnGlass).glassPane?.(pane);
  return own && own.corners?.length === 4 ? own : spare?.shape(v, pane) ?? null;
}

export function breakGlass(v: Vehicle, pane: GlassPane, hit: GlassHit, spare?: SpareGlass): boolean {
  let shown = false;
  try { shown = (v as Vehicle & OwnGlass).shatterGlass?.(pane, hit) === true; } catch (err) { console.warn('[player] shatterGlass', err); }
  if (!shown) spare?.remove(v, pane);
  return shown;
}
