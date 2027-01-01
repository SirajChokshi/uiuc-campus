
interface Level { until: number; tris: number; draws: number; made?: unknown }
interface Pick { d: number; at: number; was: number; rungs: readonly { until: number }[] }

const NEAR = 12, HOLD = 1.15;
const EACH = 4000, TRIS = 16000, DRAWS = 8;

const close: Pick[] = [], lit = new Set<Level>();

export function keepNearWindow(picks: readonly Pick[]) {
  close.length = 0; lit.clear();
  for (const p of picks) {
    const end = p.rungs.length - 1;
    if (end > 0 && p.at === end && (p.rungs[end] as Level).draws === 0 && p.d < (p.was >= 0 && p.was < end ? NEAR * HOLD : NEAR)) close.push(p);
  }
  if (!close.length) return;
  close.sort((a, b) => a.d - b.d);
  let tris = TRIS, draws = DRAWS;
  for (const p of close) {
    const R = p.rungs as readonly Level[];
    for (let i = 0; i < R.length - 1; i++) {
      const r = R[i];
      if (!r.made || r.tris > EACH || p.d > r.until) continue;
      const cost = lit.has(r) ? 0 : r.draws;
      if (r.tris > tris || cost > draws) continue;
      tris -= r.tris; draws -= cost; lit.add(r); p.at = i;
      break;
    }
  }
  close.length = 0; lit.clear();
}
