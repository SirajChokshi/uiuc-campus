
import type { AskDoor, LaidDoor } from '../core/hillclimb/walkin-rest-authored.ts';
import type { Ctx } from '../core/types.ts';
import type { Any } from './api.ts';
import { thingsData, type ThingsData } from './things-kit.ts';

declare const __REST_DOORS__: { at: Record<string, [number, number]>; sites: string[] } | undefined;
const known = typeof __REST_DOORS__ === 'undefined' ? { at: {}, sites: [] } : __REST_DOORS__;
const PATIENCE = 3000;

type Rec = { doors?: { src: readonly number[]; y: number }[] };

export function laidFrom(rec: Rec | undefined, gone: boolean, site: boolean, at: readonly number[]): LaidDoor | undefined {
  if (gone) return { site: true, y: null };
  if (!rec) return site ? { site, y: null } : undefined;
  const d = rec.doors?.find((q) => Math.hypot(q.src[0] - at[0], q.src[1] - at[1]) < 0.05);
  return { site, y: d ? d.y : null };
}

export async function bakedDoors(T: Pick<ThingsData, 'detail'> & { buildings?: Any }, at: Record<string, readonly [number, number]> = known.at, sites: readonly string[] = known.sites): Promise<AskDoor> {
  const D = T.detail, gone = new Set<string>([...(T.buildings?.claimed ?? []), ...(T.buildings?.covered ?? [])]), recs = new Map<string, Rec>();
  await Promise.all(Object.keys(at).map(async (id) => {
    const o = D?.of(id);
    if (!D || !o) return;
    if (!o[0].bytes) await D.load((o[0].i + 0.5) * D.size, (o[0].j + 0.5) * D.size, 0);
    const r = D.body(o[0])?.buildings?.[o[1]];
    if (r) recs.set(id, { doors: r.doors });
  }));
  return (id, e) => (Object.hasOwn(at, id) ? laidFrom(recs.get(id), gone.has(id), sites.includes(id), e.at) : undefined);
}

export async function tellBakedDoors(ctx: Ctx, tell: (owner: object, ask: AskDoor) => void) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const ask = await Promise.race([thingsData(ctx).then((T) => bakedDoors(T)), new Promise<null>((ok) => { timer = setTimeout(() => ok(null), PATIENCE); })]);
    if (ask) tell(ctx.services, ask);
  } catch (e) { console.warn('[walkin] no baked thresholds', e); } finally { clearTimeout(timer); }
}
