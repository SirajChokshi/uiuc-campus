
import type { Bridge } from '../infra/bridges/survey.ts';
import type { InfraPlan } from '../infra/plan.ts';

const BLOCK = 0.42;
const EXPOSED = 0.3;

export function trimCreekCheeks(p: InfraPlan, b: Bridge) {
  if (b.cls !== 'walk' || b.ramp || b.style === 'arch' || b.style === 'masonry' || b.style === 'truss') return;
  const [x, z] = b.A.xz(b.len / 2);
  if (!p.M.zones.grid.near(x, z, b.len / 2 + 6).some((q) => q.water && /boneyard/i.test(q.a.name ?? ''))) return;
  for (const en of b.ends) {
    const S = en.seat;
    if (!S) continue;
    b.sides.forEach((sd, si) => {
      const s = en.k ? b.len - S.at[si] : S.at[si];
      S.flare[si] = Math.max(b.deck(s), S.cap) - b.ground(s, sd.d * (sd.out + BLOCK)) < EXPOSED ? 0 : Math.min(S.flare[si], BLOCK);
      if (!S.flare[si]) S.at[si] = S.flank;
    });
  }
}
