import type { FxEmitter } from '../../../../fx/api.ts';
import { swellSpot } from '../../../../fx/fire/missions/spots.ts';
import type { Crew, Spot, V3 } from '../api.ts';

export const SIZE = [1.15, 1.3, 1.6] as const;
const PLUMES = 2;
const COVERED = 0.3;

type Staged = Spot & { flame?: FxEmitter; smoke?: FxEmitter; smokeAt?: V3 };

const none = (): FxEmitter => ({ strength: 0, stop() {} });
const bare = new WeakSet<FxEmitter>();

export const sizeOf = (wave: number) => SIZE[Math.max(0, Math.min(SIZE.length - 1, wave))];

export function blaze(crew: Crew) {
  const sim = crew.sim;
  const plumes = new WeakSet<FxEmitter>();
  let carried = 0, wave = -1, roof = -Infinity;

  const tend = () => {
    const all = crew.spots as readonly Staged[];
    for (const s of all) {
      if (!s) continue;
      if (!sim.cells[s.i]?.lit) {
        if (s.smoke && bare.has(s.smoke) && sim.targetable(s.i)) { s.smoke = undefined; swellSpot(s, sizeOf(Number(s.spec.extra?.act ?? 0)), 1); }
        continue;
      }
      const act = Number(s.spec.extra?.act ?? 0), k = sizeOf(act);
      if (act > wave) {
        wave = act; carried = 0;
        const ys = all.filter((q) => q && sim.cells[q.i]?.lit).map((q) => q.src.y).sort((p, q) => q - p);
        roof = ys[Math.min(PLUMES, ys.length) - 1] ?? -Infinity;
      }
      if (s.smoke && s.smokeAt && !plumes.has(s.smoke)) {
        const own = carried < PLUMES && s.src.y >= roof - 0.01;
        const next = own ? s.smoke : none();
        if (!own) { bare.add(next); s.smoke.stop(); }
        carried++; next.strength = s.smoke.strength; plumes.add(next); s.smoke = next;
      }
      swellSpot(s, k, s.smoke && bare.has(s.smoke) ? COVERED : 1.1 + (k - 1) * 0.4);
    }
  };
  tend();
  return tend;
}
