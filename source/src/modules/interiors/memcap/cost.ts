import type { AssetEntry } from '../../../core/assets.ts';
import { MiB, type Bytes } from '../../../core/memcap/index.ts';
import type { Ctx, Quality } from '../../../core/types.ts';
import { costOf, type Cost } from './room.ts';

const NONE: Bytes = { cpu: 0, gpu: 0 };
const SHELL: Cost = { cpu: 1.5, gpu: 3, tri: 60 };
const PIECE: Cost = { cpu: 0.5, gpu: 1.3, tri: 40 };
const PIECE_TEXELS = 6 << 20;
const SURFACE = 3 << 20, BORROWED = 2 << 20;
const SHARE: Record<Quality, number> = { low: 0.06, medium: 0.15, high: 0.7, ultra: 1 };
const MODEL: Bytes = { cpu: 0.4 * MiB, gpu: 3 * MiB };

const scaled = (b: Bytes, q: Quality): Bytes => { const k = SHARE[q] ?? 0.15; return { cpu: b.cpu * k, gpu: b.gpu * k }; };

interface Spec { furniture: readonly { asset: string }[]; materials: { size: number }; parts?: readonly unknown[] }

export function heroCost(ctx: Pick<Ctx, 'assets' | 'config'>, e: AssetEntry, spec: Spec, ahead = false): Bytes {
  if (ahead) return NONE;
  const sum = costOf(e, SHELL);
  const whole = (e.hifi as { bytes?: number } | undefined)?.bytes ?? 0, main = e.lods?.find((q) => q.path)?.bytes ?? 0;
  if (spec.parts?.length && main > 0 && whole > main) { const k = Math.min(3, whole / main); sum.cpu *= k; sum.gpu *= k; }
  sum.cpu += spec.materials.size * SURFACE * PIECE.cpu; sum.gpu += spec.materials.size * SURFACE * PIECE.gpu;
  for (const id of new Set(spec.furniture.map((f) => f.asset))) {
    const a = ctx.assets?.get?.(id);
    if (!a) continue;
    const c = costOf(a, PIECE, PIECE_TEXELS);
    if (c.gpu) { sum.cpu += c.cpu; sum.gpu += c.gpu; } else { sum.cpu += BORROWED * PIECE.cpu; sum.gpu += BORROWED * PIECE.gpu; }
  }
  return scaled(sum, ctx.config.quality);
}

export const floorCost = (missing: number, q: Quality): Bytes => scaled({ cpu: missing * MODEL.cpu, gpu: missing * MODEL.gpu }, q);
