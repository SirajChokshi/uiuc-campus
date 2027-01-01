import type * as THREE from 'three/webgpu';
import type { XZ } from '../../../../core/data.ts';
import { yawFromDir } from '../../../../core/geo.ts';
import { dist, type Path } from '../../graph.ts';
import { Haul, patchMesh } from '../../njobs/haul.ts';
import { patchGap } from '../../njobs/haulrules.ts';
import { WARN } from '../../packs/jobs/panel.ts';
import { local, type Roads } from '../../packs/jobs/roads.ts';
import type { Shift } from '../../packs/jobs/shift.ts';
import { kit } from '../../plan.ts';
import { wayBetween } from '../../play-popin/onward.ts';
import { roadAt } from '../../play-remix/moving/routes/fork.ts';
import type { Scenery, Thing } from './scene.ts';

const WARNS = ['Rough road ahead! Go round or take it slow.', 'Potholes! Swerve gently or crawl over them.', 'Roadworks coming up. Mind my stuff!'];
const HALF_W = 1.7;

export interface Spot { at: XZ; yaw: number }

export function spotsAlong(roads: Roads, way: Path, level: number, avoid: readonly XZ[] = []): Spot[] {
  const out: Spot[] = [], gap = patchGap(level);
  for (let s = Math.max(70, gap * 0.4); s < way.length - 75; s += 6) {
    if (kit.bendAt(way, s, 22) > 0.03 || kit.bendAt(way, s - 28, 18) > 0.2) continue;
    const q = way.sample(s), hit = roadAt(roads, q.at, q.dx, q.dz);
    if (!hit || hit.dist > 4 || hit.road.width < 7 || hit.road.bridge || hit.road.tunnel) continue;
    const yaw = yawFromDir(q.dx, q.dz), c: XZ = [hit.x, hit.z], w = hit.road.width;
    const at = local(c, yaw, 0, hit.road.oneway ? 0 : Math.min(w / 4, w / 2 - HALF_W));
    if (!roads.clearOfSorrow(at) || avoid.some((a) => dist(a, at) < 60)) continue;
    out.push({ at, yaw });
    s += gap;
  }
  return out;
}

export function layPatches(roads: Roads, legs: readonly [XZ, XZ][], level: number): Spot[] {
  const out: Spot[] = [], stops = legs.flat();
  for (const [a, b] of legs) {
    if (dist(a, b) < 150) continue;
    const way = wayBetween(roads, a, b);
    if (way) out.push(...spotsAlong(roads, way, level, [...stops, ...out.map((o) => o.at)]));
  }
  return out;
}

type Driver = Shift<unknown> & { readonly leg: { name: string } };
interface Inner { since: number; patch: { at: XZ; yaw: number; o: THREE.Object3D; hit: boolean } | null }

export class LaidHaul extends Haul {
  private host: Driver; private scene?: Scenery; private laid: { s: Spot; t: Thing; used: boolean }[] = []; private warned = 0; private look = 0;
  constructor(sh: Driver) { super(sh); this.host = sh; }

  prepare(scene: Scenery, spots: Spot[], round: number) {
    this.scene = scene;
    for (const s of spots) this.laid.push({ s, used: false, t: scene.thing(() => patchMesh(!this.host.low), s.at, s.yaw, 1, { what: 'rough', r: 3.5, tall: 1.2, due: 0, round, leaves: true }) });
  }

  tick(dt: number) {
    const inner = this as unknown as Inner, sh = this.host;
    inner.since = -1e9;
    super.tick(dt);
    if (inner.patch || !this.scene || (this.look -= dt) > 0) return;
    this.look = 0.2;
    const v = sh.ride, here = sh.here, i = this.scene.round;
    if (v.speed < 4) return;
    for (const q of this.laid) {
      if (q.used || !q.t.shown || q.t.gone || q.t.round !== i) continue;
      const d = dist(here, q.s.at);
      if (d > 110 || d < 25) continue;
      const x = q.s.at[0] - here[0], z = q.s.at[1] - here[1], fwd = -(x * Math.sin(v.yaw) + z * Math.cos(v.yaw)), side = x * Math.cos(v.yaw) - z * Math.sin(v.yaw);
      if (fwd < 20 || Math.abs(side) > 12 + fwd * 0.15) continue;
      q.used = true;
      const back = Math.cos(q.s.yaw - v.yaw) < 0;
      inner.patch = { at: q.s.at, yaw: back ? q.s.yaw + Math.PI : q.s.yaw, o: q.t.o, hit: false };
      sh.panel.callout('Rough patch ahead', WARN, 'Steer round, slow down or brace');
      sh.sound('notify', 0.6);
      if (this.warned++ < 2) sh.chat(this.host.leg.name, WARNS, -2);
      return;
    }
  }

  clear() { (this as unknown as Inner).patch = null; }
}
