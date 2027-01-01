import type * as THREE from 'three/webgpu';
import type { XZ } from '../../../../core/data.ts';
import type { PlanScript } from '../../packs.ts';
import type { Figure, Stage } from '../../packs/jobs/shift.ts';
import type { QuestWorld } from '../api.ts';

let serial = 0;
const xz = (o: { x: number; z: number }): XZ => [o.x, o.z];

export function handOver(stage: Stage): boolean {
  const ctx = stage.ctx, w: QuestWorld | undefined = ctx.services?.questWorld;
  if (!w || !ctx.scene) return false;
  const bodies = new Set<THREE.Object3D>([...stage.figs].map((f) => f.ch.object));
  const props = stage.root.children.filter((o) => !bodies.has(o));
  const spots = [...[...stage.figs].map((f) => f.p), ...[...stage.cars].map((v) => xz(v.position)), ...props.map((o) => xz(o.position))];
  if (!spots.some((p) => w.seen(p, 3))) return false;
  const me = ctx.services.player?.position;
  const set = w.take({ key: `jobs-left:${++serial}`, area: { at: me ? xz(me) : spots[0], r: 1 } });
  let n = 0;
  const carried = new Set<Figure>();
  for (const v of [...stage.cars]) {
    const riders = [...stage.figs].filter((f) => f.carried && Math.hypot(f.p[0] - v.position.x, f.p[1] - v.position.z) < 5);
    for (const f of riders) carried.add(f);
    set.keep(`car${n++}`, { build: () => v, at: () => xz(v.position), size: 3, after: 'leave', drop: () => { for (const f of riders) stage.unfig(f); stage.uncar(v); } });
  }
  for (const f of [...stage.figs]) if (!carried.has(f)) set.keep(`fig${n++}`, { build: () => f, at: () => f.p, size: 1, after: 'leave', drop: () => stage.unfig(f) });
  for (const o of props) set.keep(`prop${n++}`, { build: () => o, at: () => xz(o.position), size: 2, after: 'leave', drop: () => o.removeFromParent() });
  set.keep('stage', {
    build: () => stage, at: () => (me ? xz(me) : spots[0]), blocks: false, after: 'stay',
    alive: () => { if (stage.figs.size || stage.cars.size || stage.root.children.length) return true; stage.clear(); return false; },
    idle: (s, dt) => { s.idle?.(dt); s.tick(dt); },
    drop: (s) => s.clear(),
  });
  set.done(false);
  return true;
}

type Staging = NonNullable<PlanScript['stage']>;
const staging = new WeakMap<object, Staging>();
export function stageAhead(setup: object, stage: Staging) { staging.set(setup, stage); }
export const stageOf = (setup: object): Pick<PlanScript, 'stage'> => { const stage = staging.get(setup); return stage ? { stage } : {}; };
