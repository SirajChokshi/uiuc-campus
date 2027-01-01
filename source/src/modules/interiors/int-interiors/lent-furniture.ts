
import type { AssetEntry, Assets } from '../../../core/assets.ts';
import type { Ctx } from '../../../core/types.ts';
import { fileOf, lease } from '../hero-lease.ts';

const homesDraw = (ctx: Pick<Ctx, 'services'>) => { const h = ctx.services?.homes; return !!h && h.usesLibrary !== false; };

export class LentFurniture {
  private ctx: Pick<Ctx, 'assets' | 'services'>;
  private mine = new Map<string, () => void>();
  private done = false;
  constructor(ctx: Pick<Ctx, 'assets' | 'services'>) { this.ctx = ctx; }

  take(a: Pick<AssetEntry, 'id' | 'category' | 'path' | 'lods'>, lod: number) {
    if (this.done || a.category !== 'furniture' || !a.id.startsWith('furn_home_')) return;
    const file = fileOf(a, lod)!, A: Pick<Assets, 'release'> = this.ctx.assets;
    if (!this.mine.has(file)) this.mine.set(file, lease(A, file, () => (homesDraw(this.ctx) ? undefined : A.release(a.id, lod))));
  }

  dispose() {
    this.done = true;
    for (const give of this.mine.values()) give();
    this.mine.clear();
  }
}

export function lendFurniture(ctx: Pick<Ctx, 'assets' | 'services'>, furniture: readonly { asset: string }[], lod: (a: AssetEntry) => number, made: { dispose(): void }[]) {
  let lent: LentFurniture | undefined;
  for (const f of furniture) {
    if (!f.asset.startsWith('furn_home_')) continue;
    const a = ctx.assets.get(f.asset);
    if (!a) continue;
    if (!lent) made.push((lent = new LentFurniture(ctx)));
    lent.take(a, lod(a));
  }
}
