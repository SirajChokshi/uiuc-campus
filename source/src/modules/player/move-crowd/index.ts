import { GROUP, RAPIER, type V3 } from '../../../core/physics.ts';
import type { Ped } from '../../pedestrians/api.ts';
import type { Body } from '../body.ts';
import { Shoulder } from '../bugwalk/shoulder.ts';
import { LOOK, Weave } from './weave.ts';

type Crowd = { near(x: number, z: number, r: number): Ped[] };
type Figure = { impact?(from: V3, strength?: number): void };
type Fight = { readonly target: unknown; readonly action: string } | null | undefined;

const WALLS = GROUP.static | GROUP.vehicle | GROUP.prop;
const BRAWL = new Set(['fight', 'shove', 'intervene', 'confront']);

interface Pass { weave: Weave; old: Shoulder; mine: Ped[]; theirs: Ped[]; linger: number }
const passes = new WeakMap<Body, Pass>();

function make(b: Body): Pass {
  const shape = new RAPIER.Ball(0.25), o = { x: 0, y: 0, z: 0 }, d = { x: 0, y: 0, z: 0 };
  const weave = new Weave((x, y, z, dx, dz, far) => {
    o.x = x; o.y = y + 1; o.z = z; d.x = dx; d.z = dz;
    if (b.sweep(o, d, far + 0.05, shape, WALLS) < far) return false;
    return !!b.floorAt(x + dx * far, y + 0.5, z + dz * far, 1.1);
  });
  return { weave, old: new Shoulder(), mine: [], theirs: [], linger: 0 };
}

export function throughCrowd(b: Body, crowd: Crowd | undefined, body: Figure, fight: Fight, dt: number, sliding = false) {
  if (!crowd) return;
  let s = passes.get(b);
  if (!s) passes.set(b, s = make(b));
  const f = b.feet, v = b.vel;
  if (fight && (fight.target || fight.action !== 'none')) { s.weave.reset(); s.old.pass(f, v, crowd, body, dt); return; }
  const { mine, theirs } = s;
  mine.length = theirs.length = 0;
  for (const p of crowd.near(f.x, f.z, LOOK)) {
    if (p.state !== 'npc' && ((p as { npc?: unknown }).npc || (p.reaction && BRAWL.has(p.reaction)))) {
      if (Math.hypot(p.position.x - f.x, p.position.z - f.z) <= 1.3) theirs.push(p);
    } else mine.push(p);
  }
  if (sliding) s.weave.slide(f, v, mine, dt); else s.weave.step(f, v, mine, dt);
  if (s.weave.struck) body.impact?.(s.weave.struck.position, s.weave.jolt);
  s.linger = theirs.length ? 1.5 : s.linger - dt;
  if (s.linger > 0) {
    s.old.step(f, v, theirs, dt);
    if (s.old.struck) body.impact?.(s.old.struck.position, 0.4 + 0.5 * s.old.force);
  }
}
