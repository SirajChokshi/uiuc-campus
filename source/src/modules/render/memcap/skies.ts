import type { Pool, Tier } from '../../../core/memcap/index.ts';
import type { Spare } from './resting.ts';

interface Tex { image: unknown; dispose(): void }
interface Slot<E> { entry: E; pano: { sky: Tex | null } | null; used: number }

const bytesOf = (t: Tex | null) => (t?.image as { data?: ArrayBufferView } | undefined)?.data?.byteLength ?? 0;

export function spareSkies<E>(slots: Map<E, Slot<E>>, need: (e: E) => boolean | undefined): Spare {
  return {
    bytes() { let n = 0; for (const s of slots.values()) n += bytesOf(s.pano?.sky ?? null); return n; },
    give(tier: Tier, want: number, _pool: Pool) {
      if (tier === 'far') return 0;
      const old = [...slots.values()].filter((s) => s.pano?.sky && (need(s.entry) === undefined || (tier === 'idle' && need(s.entry) === false))).sort((a, b) => a.used - b.used);
      let got = 0;
      for (const s of old) {
        if (got >= want) break;
        got += bytesOf(s.pano!.sky);
        s.pano!.sky!.dispose();
        slots.delete(s.entry);
      }
      return got;
    },
  };
}
