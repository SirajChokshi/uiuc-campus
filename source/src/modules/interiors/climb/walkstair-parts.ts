import * as THREE from 'three/webgpu';
import { inRing } from '../geom.ts';
import type { HeroSpec } from '../hero-spec.ts';
import { drumCore, isFlight } from './tall-core.ts';
import { beyond, byStair, isWalking, walkOf, walksOf, type WalkStair } from './walkstair-spec.ts';

export function hiddenNodes(root: THREE.Object3D, hide: readonly string[], keepFlights = false): THREE.Object3D[] {
  const names = new Set(hide.flatMap((n) => [n, THREE.PropertyBinding.sanitizeNodeName(n)])), out: THREE.Object3D[] = [];
  if (!names.size) return out;
  root.traverse((o) => {
    const was = o.userData.name;
    if (names.has(o.name) || (typeof was === 'string' && names.has(was) && o.name.startsWith(THREE.PropertyBinding.sanitizeNodeName(was) + '_'))) out.push(o);
  });
  return keepFlights ? out.flatMap(spareFlights) : out;
}

const flightAt = (o: THREE.Object3D) => isFlight(typeof o.userData.name === 'string' ? o.userData.name : o.name);
function spareFlights(o: THREE.Object3D): THREE.Object3D[] {
  if (flightAt(o)) return [];
  let holds = false;
  o.traverse((c) => { holds ||= flightAt(c); });
  return holds ? o.children.flatMap(spareFlights) : [o];
}

const found = new WeakMap<object, { key: string; nodes: THREE.Object3D[] }>();
export function hiddenIn(root: THREE.Object3D, w: WalkStair, moved = 0, keepFlights = false) {
  const key = `${root.id}|${moved}`;
  const had = found.get(w);
  if (had?.key === key && had.nodes.every((o) => o.parent)) return had.nodes;
  const nodes = hiddenNodes(root, w.hide, keepFlights);
  found.set(w, { key, nodes });
  return nodes;
}

export function hiddenMeshes(spec: Pick<HeroSpec, 'hops'>, root: THREE.Object3D) {
  const out = new Set<THREE.Mesh>();
  for (const o of hiddenNodes(root, walksOf(spec).flatMap((w) => w.hide), !!drumCore(spec))) o.traverse((c) => { if ((c as THREE.Mesh).isMesh) out.add(c as THREE.Mesh); });
  return out;
}

const climbedOn = (w: WalkStair, y: number) => (y - w.hop.at.y) * (w.up ? 1 : -1);

export function heldOn(spec: Pick<HeroSpec, 'hops'>, level: number, p: { x: number; y: number; z: number }): WalkStair | undefined {
  return walksOf(spec).find((w) => !w.level && w.hop.at.level === level && isWalking(w.hop) && climbedOn(w, p.y) > 0.1 && byStair(w, p));
}

export function onClosedStair(spec: Pick<HeroSpec, 'hops'>, level: number, p: { x: number; y: number; z: number }, any = false): WalkStair | undefined {
  return walksOf(spec).find((w) => {
    if (w.level || w.hop.at.level !== level || (!any && isWalking(w.hop)) || !inRing(w.well, p.x, p.z)) return false;
    const up = climbedOn(w, p.y);
    return up > 0.1 && up < Math.abs(w.y - w.hop.at.y) + 0.5;
  });
}

export function closedEnd(k: WalkStair['hop']) {
  const w = walkOf(k);
  if (!w || w.level) return null;
  const [x, z] = beyond(w, -0.6);
  return { x, y: w.y, z };
}
