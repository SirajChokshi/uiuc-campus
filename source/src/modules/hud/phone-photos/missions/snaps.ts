import type { XZ } from '../../../../core/data.ts';
import type { Photo } from '../../phone-os/api.ts';

const PROMPT = 'Take photo';

interface Info { id: string; kind: string; name: string }
interface StepLike { type?: string; site?: { id?: string; name?: string; center?: XZ; size?: number; buildingId?: string } }
interface RunLike { photo?: number; centered?: number; plan?: { steps?: StepLike[] } }
export interface Prompt { label?: string; item?: { label?: unknown } }

export interface Snap { tags: string[]; place?: string; subject?: { at: XZ; size: number; building?: string } }

export function snapOf(e: { activity: Info; index: number }, using: Prompt | null | undefined, run: RunLike | null | undefined, hour: number): Snap | null {
  const step = run?.plan?.steps?.[e.index];
  const pressed = using?.label === PROMPT || using?.item?.label === PROMPT;
  if (!pressed && !(step?.type === 'photo' && run?.photo === 2)) return null;
  if (step?.type && step.type !== 'photo') return null;
  const tags = ['challenge', `activity:${e.activity.id}`];
  if (e.activity.kind && e.activity.kind !== 'photo') tags.push(`kind:${e.activity.kind}`);
  if (step?.site?.id) tags.push(`site:${step.site.id}`);
  if ((run?.centered ?? 0) > 0.5) tags.push('great-shot');
  if ((hour > 16.5 && hour < 20) || (hour > 5.5 && hour < 8)) tags.push('golden-hour');
  const site = step?.site, snap: Snap = { tags, place: site?.name || undefined };
  if (site?.center) snap.subject = { at: site.center, size: site.size ?? 10, building: site.buildingId };
  return snap;
}

export const FRAMING = { aspect: 16 / 9, center: [0.5, 0.5] as const, fill: 0.62 };

export const aimHeight = (building: number | undefined, size: number) => (building ? Math.min(Math.max(building * 0.5, 3), 16) : Math.min(Math.max(size * 0.3, 1.5), 6));

export function aimAt(x: number, y: number, z: number): [number, number] | undefined {
  if (!(z > -1 && z < 1) || !Number.isFinite(x + y)) return undefined;
  const c = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
  return [c(0.5 + x / 2, 0.3, 0.7), c(0.5 - y / 2, 0.25, 0.6)];
}

export interface Keeper {
  take(snap: Snap): Promise<Blob | null>;
  add(b: Blob, meta: Partial<Omit<Photo, 'id'>>): Promise<Photo | null>;
  now(): { hour: number; at: XZ };
}

export function keeper(k: Keeper) {
  let busy = false;
  return async (snap: Snap): Promise<Photo | null> => {
    if (busy) return null;
    busy = true;
    try {
      const { hour, at } = k.now(), taken = Date.now();
      const b = await k.take(snap);
      if (!b) return null;
      return await k.add(b, { hour, at, taken, tags: snap.tags, ...(snap.place ? { place: snap.place } : {}) });
    } catch (e) { console.warn('[phone] challenge photo not kept', e); return null; }
    finally { busy = false; }
  };
}
