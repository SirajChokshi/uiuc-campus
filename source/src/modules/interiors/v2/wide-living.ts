import { partOf } from '../gen/apartments.ts';
import { curated } from '../gen/dining.ts';
import type { PRoom } from '../plan.ts';
import { claimedBy } from './claimed.ts';
import { housing, odd } from './homes-furnish.ts';
import type { Floor, Laid } from './pass.ts';
import { mendLiving } from './wide-living-mend.ts';
import type { Lane } from './wide.ts';

function takes(f: Floor, r: PRoom) {
  const s = r.src, part = partOf(r);
  if (!(r.kind === 'living' || (r.kind === 'apartment' && (!part || part.use === 'shared')))) return false;
  if (Array.isArray(s.furniture) || r.faces || r.look?.set || s.home || curated(f.plan, r) || odd(r) || r.area > 320) return false;
  if (s.space && !s.space.shared && !s.space.derived && (!part || s.space.features?.length)) return false;
  const by = claimedBy(f.plan, r.i);
  if (by && by !== 'homes') return false;
  if (s.tenant && /restaurant|cafe|food|bar|store|shop|salon|bank/.test(f.tenant(s.tenant)?.category ?? '')) return false;
  return (housing(f) || !!s.unit) && !!f.opts.modelOf && (f.opts.density ?? 1) >= 0.8;
}

function mend(f: Floor, r: PRoom, laid: Laid): Laid | undefined {
  if (!takes(f, r)) return undefined;
  const items = mendLiving(f, r, laid.items, laid.npcs);
  return items && { items, npcs: laid.npcs };
}

export const lane: Lane = { mend, settled: true };
