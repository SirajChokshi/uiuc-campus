import type { FxEmitter } from '../../../../fx/api.ts';
import type { Crew, Spot, V3 } from '../api.ts';
import { flameOf } from '../scenery.ts';

export const SIZE = [1.15, 1.3, 1.6] as const;
const BUDGET = 170;
const PLUMES = 2;

type Staged = Spot & { flame?: FxEmitter; smoke?: FxEmitter; smokeAt?: V3 };

const none = (): FxEmitter => ({ strength: 0, stop() {} });
const bare = new WeakSet<FxEmitter>();

export const sizeOf = (wave: number) => SIZE[Math.max(0, Math.min(SIZE.length - 1, wave))];

export const rateFor = (n: number, usual: number) => Math.min(usual, BUDGET / Math.max(1, n));

export function blaze(crew: Crew) {
  const sh = crew.shift, sim = crew.sim;
  const flames = new WeakSet<FxEmitter>(), plumes = new WeakSet<FxEmitter>();
  let carried = 0, wave = -1, roof = -Infinity;

  const tend = () => {
    if (!sh.emit) return;
    const n = sim.burning, usual = sh.low ? 70 : 60;
    const all = crew.spots as readonly Staged[];
    for (const s of all) {
      if (!s) continue;
      if (!sim.cells[s.i]?.lit) {
        if (s.smoke && bare.has(s.smoke) && sim.targetable(s.i)) s.smoke = undefined;
        continue;
      }
      const act = Number(s.spec.extra?.act ?? 0), k = sizeOf(act), [scale, radius] = flameOf(s.spec.form);
      if (act > wave) {
        wave = act; carried = 0;
        const ys = all.filter((q) => q && sim.cells[q.i]?.lit).map((q) => q.src.y).sort((p, q) => q - p);
        roof = ys[Math.min(PLUMES, ys.length) - 1] ?? -Infinity;
      }
      if (s.flame && !flames.has(s.flame)) {
        const big = sh.emit('fire', () => s.src, { scale: Math.min(5, scale * k), radius: radius * (0.6 + 0.4 * k), rate: rateFor(n, usual), rooted: !!s.vehicle });
        if (big) { big.strength = s.flame.strength; s.flame.stop(); flames.add(big); s.flame = big; }
      }
      if (s.smoke && s.smokeAt && !plumes.has(s.smoke)) {
        const at = s.smokeAt, lift = (k - 1) * 3.6;
        const from = { x: at.x, y: at.y + lift, z: at.z };
        const own = carried < PLUMES && s.src.y >= roof - 0.01;
        const next = own ? sh.emit('smoke', () => { from.x = at.x; from.y = at.y + lift; from.z = at.z; return from; },
          { scale: 2.2 * (1 + (k - 0.9) * 0.6), radius: radius * 1.3, rate: sh.low ? 9 : 7, color: '#2f2c2a' }) : none();
        if (!own) bare.add(next!);
        if (next) { carried++; next.strength = s.smoke.strength; s.smoke.stop(); plumes.add(next); s.smoke = next; }
      }
    }
  };
  tend();
  return tend;
}
