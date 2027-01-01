import type { Business } from '../../../core/data.ts';
import { isCirculation, type Kind } from '../kinds.ts';
import type { Door, Plan, PRoom } from '../plan.ts';

const INNER = new Set<Kind>(['restroom', 'bathroom', 'bedroom', 'dorm', 'kitchen_pro', 'elevator', 'reserved']);
const HOME = new Set<Kind>(['living', 'bedroom', 'apartment', 'dining_room', 'bathroom']);
const HOUSE = /^(house|greek_house|residential|home|fraternity|sorority|detached)$/;
const SHARED = /^(apartments|mixed_use|dorm|hotel)$/;
const CORE = new Set<Kind>(['stairs', 'elevator']);
const SIGNED = /office|mail|chapel|leasing|chapter room|director|president/i;

const numbered = (r: PRoom) => !!r.src.number || /\b\d{2,4}[A-Z]?\b/.test(r.src.name ?? '');

export function misplaced(plan: Plan, d: Door, tenant: (id: string) => Business | undefined): boolean {
  const A = plan.rooms[d.a], B = plan.rooms[d.b];
  if (!A || !B) return false;
  const biz = A.src.tenant ? tenant(A.src.tenant) : undefined, shop = !!biz && B.src.tenant !== A.src.tenant;

  if (HOUSE.test(plan.host) && !biz && !B.src.tenant) return !A.src.number && !/^(room|suite|unit|apt\.?|apartment)\s*#?\w*\d/i.test(A.src.name ?? '') && !SIGNED.test(A.src.name ?? '');
  if (!shop && (HOME.has(B.kind) || B.src.unit)) return true;
  if (!shop && (HOME.has(A.kind) || (A.kind === 'kitchen' && SHARED.test(plan.host) && A.src.kind !== 'break_room')) && A.kind !== 'apartment' && !isCirculation(B.kind) && !CORE.has(B.kind) && B.kind !== 'garage') return true;
  if (isCirculation(B.kind)) return false;

  if (INNER.has(B.kind)) return true;
  if (B.kind === 'storage' && B.area < 60 && (shop || !numbered(A))) return true;
  return !!A.src.name && A.src.name === B.src.name && !A.src.number;
}
