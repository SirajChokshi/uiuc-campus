
import * as THREE from 'three/webgpu';
import type { Polygon, XZ } from '../../../core/data.ts';
import { edgeDist, inPoly } from '../geom.ts';
import type { HeroSpec } from '../hero-spec.ts';
import { coreDoor, coresOf, type CoreDoor, type StairCore } from './staircore-spec.ts';
import { drumCore, drumHalls } from './tall-core.ts';
import { stairGap, type WalkStair } from './walkstair-spec.ts';

type P = { x: number; y: number; z: number };
const IN = 0.2, OUT = 1.2;
const UP = 0.6, DOWN = 0.25;
const NEAR = 12, FAR = 15;
const CAP = 4;
const NAMED = /cap|door|gate|lid|plug|clos|block|seal|barrier|cover|shutter/i;
const SCENERY = /gallery|scenery|atrium|balcony|lounge|hall|wing|facade/i;

const off = (o: Polygon, x: number, z: number) => (inPoly(o, x, z) ? 0 : edgeDist(o, x, z));
const doorsOf = (spec: HeroSpec, c: StairCore) => spec.hops.map((k) => coreDoor(k)).filter((d): d is CoreDoor => d?.core === c);

interface Open { foot: number; wells: Polygon[]; halls: { poly: Polygon; y: number }[] }
const opens = new WeakMap<StairCore, Open | null>();

function openOf(spec: HeroSpec, c: StairCore): Open | null {
  if (opens.has(c)) return opens.get(c)!;
  const doors = doorsOf(spec, c), low = doors.length ? Math.min(...doors.map((d) => d.hop.at.y)) : Infinity;
  const below = spec.levels.filter((l) => l.y < low - 1).map((l) => l.y);
  const open = doors.length > 0 && (drumCore(spec) === c || (below.length > 0 && spec.levels.some((l) => l.rooms.some((r) => /atrium/i.test(`${r.room.kind} ${r.room.name ?? ''}`) && inPoly(r.room.polygon, ...middle(c.outline)) && r.y + r.h > low))));
  const o = open ? {
    foot: below.length ? Math.max(...below) : low - 2,
    wells: [c.outline, ...spec.stairs.filter((k) => k.well && off(c.outline, ...k.at.at) < 1.5 && off(c.outline, ...k.to.at) < 2).map((k) => k.well!)],
    halls: drumHalls(spec).map((r) => ({ poly: r.room.polygon, y: r.y })),
  } : null;
  opens.set(c, o);
  return o;
}
const middle = (o: Polygon): XZ => [o[0].reduce((s, q) => s + q[0], 0) / o[0].length, o[0].reduce((s, q) => s + q[1], 0) / o[0].length];

export function insideCore(spec: HeroSpec, c: StairCore, p: P, was: boolean) {
  const pad = was ? OUT : IN;
  if (doorsOf(spec, c).some((d) => Math.abs(d.hop.at.y - p.y) < 1.5 && Math.hypot(d.at[0] - p.x, d.at[1] - p.z) < 1.5 + pad)) return true;
  const o = openOf(spec, c);
  if (!o) return p.y > c.lo - 1 - pad && p.y < c.hi + pad && off(c.outline, p.x, p.z) <= pad;
  if (p.y < o.foot + (was ? DOWN : UP)) return false;
  return o.wells.some((w) => off(w, p.x, p.z) <= pad) || o.halls.some((h) => Math.abs(h.y - p.y) < 1.5 && off(h.poly, p.x, p.z) <= pad);
}

export class CoreSight {
  private core: StairCore | null = null;
  private stairs = new Set<number>();
  private spec: HeroSpec | null = null;

  follow(spec: HeroSpec, p: P) {
    if (spec !== this.spec) this.reset();
    this.spec = spec;
    if (this.core && insideCore(spec, this.core, p, true)) return;
    this.core = coresOf(spec).find((c) => doorsOf(spec, c).length > 0 && insideCore(spec, c, p, false)) ?? null;
  }

  draws(list: readonly WalkStair[], level: number, p: P) {
    const cores = this.spec ? coresOf(this.spec) : [], cored = list.filter((w) => cores.some((c) => coreDoor(w.hop)?.core === c));
    if (!cored.length || this.core) return true;
    const near = list.some((w) => !cored.includes(w) && stairGap(w, p) < (this.stairs.has(level) ? FAR : NEAR));
    if (near) this.stairs.add(level); else this.stairs.delete(level);
    return near;
  }

  on(spec: HeroSpec, list: readonly WalkStair[], p: P) {
    this.spec = spec;
    const d = list.map((w) => coreDoor(w.hop)).filter((q): q is CoreDoor => !!q && coresOf(spec).includes(q.core));
    d.sort((a, b) => Math.hypot(a.at[0] - p.x, a.at[1] - p.z) - Math.hypot(b.at[0] - p.x, b.at[1] - p.z));
    this.core = d[0]?.core ?? null;
  }

  reset() { this.core = null; this.stairs.clear(); this.spec = null; }
}

const caps = new WeakMap<THREE.Object3D, boolean>();
export function isCap(o: THREE.Object3D, w: WalkStair) {
  let c = caps.get(o);
  if (c !== undefined) return c;
  const name = typeof o.userData.name === 'string' ? o.userData.name : o.name;
  if (NAMED.test(name)) c = true;
  else if (SCENERY.test(name)) c = false;
  else {
    const b = new THREE.Box3().setFromObject(o), s = b.getSize(new THREE.Vector3()), m = b.getCenter(new THREE.Vector3());
    c = b.isEmpty() || (Math.max(s.x, s.z) < CAP && Math.hypot(m.x - w.at[0], m.z - w.at[1]) < CAP);
  }
  caps.set(o, c);
  return c;
}
