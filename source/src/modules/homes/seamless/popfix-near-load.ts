

import type { AssetEntry } from '../../../core/assets.ts';
import { askTrip, dropAhead, keepDescriptions, readAhead, tripStats } from '../../../core/seamless/tripload.ts';
import { hurryDecodes, tripPool } from '../../../core/seamless/tripload-decode.ts';
import { tripsOf } from '../../../core/seamless/tripload-net.ts';
import { prioritizeDecodes } from '../../../core/slim/decodes.ts';
import type { Ctx } from '../../../core/types.ts';

const KEEP_AFTER = 5000;

export const nearLoadStats = { asked: 0, claimed: 0, joined: 0 };

const hurrying = new Set<string>();

const pathOf = (e: AssetEntry, level: number) => e.lods?.find((l) => l.level === level)?.path;

export function keepNear(ctx: Ctx, e: AssetEntry) {
  const paths = (e.lods ?? []).slice(1).flatMap((l) => (l.path ? [l.path] : []));
  if (!paths.length || ctx.config?.capture || !ctx.assets?.packed) return;
  const t = setTimeout(() => { tripPool()?.warm(); void keepDescriptions(ctx.assets.packed, paths); }, KEEP_AFTER);
  (t as { unref?: () => void }).unref?.();
}

export function hurryNear(ctx: Ctx, e: AssetEntry, level: number, load: () => Promise<unknown>, begun = false) {
  const key = `${e.id}/${level}`;
  if (begun && hurrying.has(key)) return load();
  const lib = ctx.assets?.packed, path = pathOf(e, level), calm = prioritizeDecodes(e.id, level);
  const ahead = !!lib && !!path && readAhead(lib, path);
  const still = begun && path ? hurryDecodes(path) : () => {};
  if (begun && ahead) tripsOf(lib)?.of(path!)?.claim();
  const off = ahead && !begun ? askTrip(path!, { plain: true }) : () => {};
  const end = () => {
    hurrying.delete(key); calm(); still();
    if (!ahead) return;
    if (begun) tripsOf(lib)?.of(path!)?.end(); else dropAhead(lib, path!);
  };
  const was = tripStats.loads;
  hurrying.add(key);
  try {
    const job = load();
    if (begun) nearLoadStats.joined++;
    else if (ahead) { nearLoadStats.asked++; if (tripStats.loads > was) nearLoadStats.claimed++; }
    job.then(end, end);
    return job;
  } catch (err) { end(); throw err; } finally { off(); }
}
