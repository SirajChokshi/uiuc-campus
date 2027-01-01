
import { memcap, type Budget, type Pool, type Tier } from '../../../core/memcap/index.ts';

export const REST = 10;

interface Target { width: number; height: number; setSize(w: number, h: number): void }

const bytesOf = (t: Target) => (t.width > 1 || t.height > 1 ? t.width * t.height * 8 : 0);

export interface Spare { bytes(pool: Pool): number; give(tier: Tier, want: number, pool: Pool): number; tick?(dt: number): void }

interface Pass { renderTarget: Target; textureNeedsUpdate: boolean }

export const passTarget = (p: Pass): Target => ({
  get width() { return p.renderTarget.width; },
  get height() { return p.renderTarget.height; },
  setSize(w, h) { p.renderTarget.setSize(w, h); p.textureNeedsUpdate = false; },
});

export class Resting implements Spare {
  private targets: readonly Target[];
  private rested = 0;
  constructor(targets: readonly Target[]) { this.targets = targets; }

  step(on: boolean, dt: number) { this.rested = on ? 0 : this.rested + Math.max(0, dt); }

  bytes(pool: Pool) { let n = 0; if (pool === 'gpu') for (const t of this.targets) n += bytesOf(t); return n; }

  give(tier: Tier, _want: number, pool: Pool) {
    if (tier !== 'spare' || pool !== 'gpu' || this.rested < REST) return 0;
    const n = this.bytes('gpu');
    if (n) for (const t of this.targets) t.setSize(1, 1);
    return n;
  }
}

export function offer(shared: Record<string, unknown>, s: Spare) {
  ((shared.memcap ??= []) as Spare[]).push(s);
}

export function holdResting(shared: Record<string, unknown>, budget: Budget = memcap): (dt: number) => void {
  const all = () => (shared.memcap ?? []) as Spare[];
  budget.hold({
    name: 'render.resting', tiers: ['spare', 'idle'],
    held: () => { let cpu = 0, gpu = 0; for (const s of all()) { cpu += s.bytes('cpu'); gpu += s.bytes('gpu'); } return { cpu, gpu }; },
    evict: (tier, want, pool) => {
      let got = 0;
      for (const s of all()) { if (got >= want) break; got += s.give(tier, want - got, pool); }
      return got;
    },
  });
  return (dt) => { for (const s of all()) s.tick?.(dt); };
}
