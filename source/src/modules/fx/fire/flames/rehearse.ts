import type { FirePatch, PatchShape } from '../api.ts';
import type { FireBatch } from '../batch.ts';
import { FUELS } from '../fuels.ts';
import type { FireWorld, LiveFire, LivePatch } from '../layer.ts';
import type { Bursts } from './burst.ts';
import type { FlameState, Layout } from './layout.ts';
import type { FlamePool } from './pool.ts';

const PARTS: readonly (readonly [string, PatchShape])[] = [
  ['bay', 'area'], ['bay', 'area'], ['seam', 'seam'], ['arch', 'opening'], ['window', 'opening'], ['window', 'opening'], ['cabin', 'area'], ['roof', 'area'],
  ['tank', 'opening'], ['sill', 'jet'], ['pipe', 'point'],
];

function patch(i: number, named: boolean): LivePatch {
  const [part, shape] = PARTS[i], side = i % 2 ? 1 : -1, opening = shape === 'opening';
  const at = { x: opening ? side * 0.8 : 0, y: part === 'roof' ? 2 : 1, z: i * 0.25 };
  const spec: FirePatch & { part?: string } = { at, width: 1, length: 0.6, shape, ...(named && { part }) };
  return {
    spec, shape, ...at, rx: opening ? 0 : 1, ry: 0, rz: opening ? 1 : 0, bx: opening ? 1 : 0, by: 0, bz: opening ? 0 : 1,
    ox: opening ? side : 0, oy: opening ? 0.3 : 1, oz: 0, width: 1, length: 0.6, caught: 0.8, heat: 0.8, height: 1.2, smoke: 1, seed: (i * 0.37) % 1,
  };
}

export function rehearse(w: FireWorld, pool: FlamePool, layout: Layout, bursts: Bursts, state: FlameState) {
  const s = { count: 0, out: new Float32Array(200 * 32), next() { return s.count < 200 ? s.count++ * 32 : -1; }, upload() {} };
  const sink = s as unknown as FireBatch;
  let k = 1;
  const world: FireWorld = { ...w, stats: { ...w.stats }, cam: { x: 0, y: 2, z: -5 }, rand: () => (k = (k * 16807) % 2147483647) / 2147483647, floorAt: () => 0 };
  for (const [fuel, named, height] of [['vehicle', true, 1], ['vehicle', true, 1.3], ['building', false, 1], ['candle', false, 1]] as const) {
    const f = {
      id: 1, spec: { fuel, pose: { x: 0, y: 0, z: 0, yaw: 0 }, height, owner: { size: { y: 3 } } }, fuel, look: FUELS[fuel],
      patches: PARTS.map((_, i) => patch(i, named)), x: 0, y: 1, z: 1, radius: 2, height: 1.5, heat: 0.8, spread: 1, smoke: 1, steam: 0, douse: 0, soot: 0.9,
      surge: 0.3, flicker: 1, puff: 1, vx: 0, vy: 0, vz: 0, floor: 0, ceiling: 1e5, age: 1, dist: 5, lod: 1, seen: true, shown: true, ending: false, out: 0,
      prewarm: false, seed: 0.4, tint: null, clear: 0,
    } as LiveFire;
    state.show = state.bed = 1; state.body.fresh = true; state.body.join.fill(0); state.body.tongue.fill(0);
    for (let i = 0; i < 12; i++) {
      pool.count = 0; sink.count = 0;
      f.vx = i % 2; f.douse = i % 3 ? 0 : 0.3; state.phase += 0.1;
      layout.fire(f, state, world, 200, 0.03);
      layout.bed(f, state, sink);
      if (i === 0) bursts.add({ x: 0, y: 1, z: 0 }, { fuel, floor: 0 }, world);
      bursts.step(0.03, pool, world);
      sink.count = 0;
      pool.write(sink, 0, 2, -5);
    }
  }
  pool.count = 0;
  bursts.clear();
}
