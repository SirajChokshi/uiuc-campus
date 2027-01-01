import * as THREE from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Ctx } from '../../../../core/types.ts';
import { patchMesh } from '../../njobs/haul.ts';
import { makeProp as errand } from '../../missions/props.ts';
import { prop as job } from '../../packs/jobs/props.ts';
import { prop as trip } from '../../packs/roadtrips/props.ts';
import { makeProp as story, type PropKind } from '../../packs/story/props.ts';
import type { Look, Part } from './api.ts';

const JOB = new Set(['box', 'dresser', 'bookshelf', 'fishtank', 'cake', 'dishes', 'tv', 'pallets', 'balloons', 'float0', 'float1', 'float2', 'float3']);
const STORY = new Set<string>(['boxes', 'acorn', 'guitar', 'trophy', 'parcel', 'suitcase', 'pennant', 'arch', 'crate', 'muffins', 'tuba', 'bag']);

export const LOOKS = [...JOB, ...STORY, 'cone', 'rough', 'pizza', 'cup'];

let cup: { geo: THREE.BufferGeometry; mat: THREE.Material } | undefined;
function makeCup(shadows: boolean) {
  if (!cup) {
    const parts: THREE.BufferGeometry[] = [];
    const add = (g: THREE.BufferGeometry, hex: string) => {
      const n = g.index ? g.toNonIndexed() : g, c = new THREE.Color(hex), a = new Float32Array(n.attributes.position.count * 3);
      for (let i = 0; i < a.length; i += 3) c.toArray(a, i);
      n.setAttribute('color', new THREE.BufferAttribute(a, 3)); n.deleteAttribute('uv'); parts.push(n);
    };
    const lathe = (pts: number[][], hex: string) => add(new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), 28), hex);
    const GOLD = '#e2ae35';
    add(new THREE.BoxGeometry(0.8, 0.5, 0.8).translate(0, 0.25, 0), '#1c3f7a');
    add(new THREE.BoxGeometry(0.84, 0.07, 0.84).translate(0, 0.5, 0), '#f26a1b');
    add(new THREE.BoxGeometry(0.44, 0.18, 0.82).translate(0, 0.25, 0), GOLD);
    lathe([[0, 0.53], [0.3, 0.53], [0.3, 0.6], [0.2, 0.66], [0.09, 0.78], [0.07, 0.95], [0.13, 1.0], [0.08, 1.06], [0.12, 1.12], [0.3, 1.25], [0.4, 1.45], [0.43, 1.8], [0.46, 1.84], [0.41, 1.86]], GOLD);
    lathe([[0.41, 1.86], [0.38, 1.5], [0.25, 1.3], [0, 1.22]], '#9a6c1c');
    for (const s of [-1, 1]) add(new THREE.TorusGeometry(0.2, 0.035, 8, 18, Math.PI * 1.2).rotateZ(s > 0 ? -Math.PI * 0.6 : Math.PI * 0.4).translate(s * 0.4, 1.55, 0), GOLD);
    cup = { geo: mergeGeometries(parts)!, mat: (job('box', false) as THREE.Mesh).material as THREE.Material };
    cup.geo.userData.shared = true;
  }
  const m = new THREE.Mesh(cup.geo, cup.mat); m.castShadow = shadows; m.receiveShadow = true;
  return m;
}

const SPARE: Record<string, string> = { prop_traffic_cone: 'cone', prop_sl_cone: 'cone', prop_sl_boxes: 'boxes', prop_sl_crates: 'crate', prop_barricade: 'cone' };

function one(name: string, shadows: boolean, ctx?: Ctx): THREE.Object3D {
  let o: THREE.Object3D;
  if (JOB.has(name)) o = job(name, shadows);
  else if (STORY.has(name)) {
    o = story(name as PropKind);
    const m = o.children[0] as THREE.Mesh;
    m.castShadow = shadows;
    (m.material as THREE.Material).userData.weather = 'moving';
    m.geometry.computeBoundingBox();
    const b = m.geometry.boundingBox!;
    if (b.min.y < -0.05 || b.min.y > 0.05) m.position.y = -b.min.y;
  } else if (name === 'cone') o = trip('cone', shadows);
  else if (name === 'rough') o = patchMesh(shadows);
  else if (name === 'pizza') o = errand('pizza');
  else if (name === 'cup') o = makeCup(shadows);
  else if (name.startsWith('prop_')) {
    const g = (o = new THREE.Group()), spare = () => g.add(one(SPARE[name] ?? 'box', shadows));
    if (ctx?.assets?.get?.(name)) ctx.assets.model(name, 1).then((m) => { if (m) g.add(m); else spare(); }, spare);
    else spare();
  } else o = job('box', shadows);
  o.name = `jobs-${name}`;
  return o;
}

export function warm(ctx: Ctx, looks: Iterable<Look>) {
  for (const l of looks) for (const p of parts(l)) if (p.prop.startsWith('prop_') && ctx.assets?.get?.(p.prop)) ctx.assets.gltf(p.prop, 1).catch(() => null);
}

const parts = (l: Look): Part[] => (typeof l === 'string' ? [{ prop: l }] : l);

export function build(l: Look, shadows: boolean, ctx?: Ctx): THREE.Group {
  const g = new THREE.Group(), list = parts(l);
  g.name = `jobs-${list[0]?.prop ?? 'box'}`;
  for (const p of list) {
    const o = one(p.prop, shadows, ctx), k = p.k ?? 1, [sx, sy, sz] = p.stretch ?? [1, 1, 1];
    o.position.set(...(p.at ?? [0, 0, 0])); o.rotation.y = p.yaw ?? 0; o.scale.set(k * sx, k * sy, k * sz);
    g.add(o);
  }
  return g;
}

const sizes = new Map<string, THREE.Vector3>();
export function sizeOf(l: Look): THREE.Vector3 {
  const key = JSON.stringify(l);
  let s = sizes.get(key);
  if (!s) { s = new THREE.Box3().setFromObject(build(l, false)).getSize(new THREE.Vector3()); sizes.set(key, s); }
  return s;
}
