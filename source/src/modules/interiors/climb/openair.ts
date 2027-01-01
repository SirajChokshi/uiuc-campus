
import type { Building, Business } from '../../../core/data.ts';
import { CLOSED } from '../gen/closed.ts';

type Structure = Pick<Building, 'id' | 'name' | 'kind'> & Partial<Pick<Building, 'entrances' | 'parts' | 'levels'>>;

const ROOFED = /canopy|^roof$|carport|shelter|gazebo|pergola/i;
const NAMED = /\b(pergola|gazebo|trellis|bandstand|band ?shell|carport|porte[- ]coch[eè]re|(bus|picnic|park|bike|bicycle|waiting|transit|trolley|streetcar) shelter|picnic (pavilion|shelter)|open[- ]air)\b/i;
const STAND = /\b(grand ?stands?|bleachers?)\b(?!.*(apartments?|hall|building|house))/i;
const ENCLOSED = /^(residential|house|dorm|office|hospital|medical|hotel|library|religious|academic)$/;

const walled = (b: Structure) => (b.entrances ?? []).some((e) => !!e && (!!e.door || e.kind === 'garage' || (!e.inferred && !!e.treatment && e.kind !== 'gate')));

const known = new WeakMap<object, boolean>();

function judge(b: Structure, tenants: readonly Business[] | undefined) {
  const kind = b.kind ?? '', name = b.name ?? '';
  const whole = b.id.replace(/#\d+$/, '');
  if (whole !== b.id && CLOSED.has(whole)) return true;
  if ((b.levels ?? 1) > 1 || tenants?.some((t) => t.storefront && !/mobile|kiosk/.test(t.storefront))) return false;
  if (ROOFED.test(kind)) return !walled(b);
  if (b.parts?.length && b.parts.every((p) => p.kind === 'porch')) return true;
  if (NAMED.test(name) && !ENCLOSED.test(kind)) return !walled(b);
  return STAND.test(name) && !ENCLOSED.test(kind) && !walled(b);
}

export function openAir(b: Structure, tenants?: readonly Business[]): boolean {
  let v = known.get(b);
  if (v === undefined) {
    try { v = judge(b, tenants); } catch { v = false; }
    known.set(b, v);
  }
  return v;
}
