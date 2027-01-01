import type { XZ } from '../../../core/data.ts';
import { dist } from '../graph.ts';
import type { Sites } from '../sites.ts';

export const QUIET_RANGE = 45;

let shown: XZ | null = null;

export function bringHome(sites: Sites, a: { at: XZ } | undefined, home: XZ) {
  shown = null;
  if (!a || !sites.inVista(home) || dist(home, sites.spawn) < QUIET_RANGE + 15) return;
  a.at = shown = home;
}

export const markerRange = (x: number, z: number, range: number) => (shown && shown[0] === x && shown[1] === z ? Math.min(range, QUIET_RANGE) : range);
