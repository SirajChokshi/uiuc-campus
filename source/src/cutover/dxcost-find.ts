import * as THREE from 'three/webgpu';
import { exitview } from '../core/exitview.ts';
import { inPolygon } from '../core/geo.ts';
import type { Ctx } from '../core/types.ts';
import type { Any } from './api.ts';
import { isFloor } from './doorprep.ts';
import { isInside, isOwnCaster } from './doorprep-people.ts';
import { waysOf } from './exitview.ts';
import { drawable } from './exitwarm-build.ts';



export interface Need { m: Any; inside: boolean; rank: number; key: string }
export interface Out { x: number; y: number; z: number; nx: number; nz: number }

const OUTSIDE = 80, PROPS_FAR = 500, CARS = 50;
const MOST = 200, NEW_CARS = 4;
const TRAFFIC = /^vehicles([.:]|$)/, CROWD = /^crowd([.:]|$)/, PROPS = /^(quest|activities|streetlife|transit)([.:]|$)/;

const ball = new THREE.Sphere();
const batch = (m: Any) => !m.frustumCulled || m.geometry.isInstancedBufferGeometry === true;
const empty = (m: Any) => m.geometry.isInstancedBufferGeometry === true && m.geometry.instanceCount === 0;
const caster = (m: Any) => (m.isInstancedMesh && m.castShadow && !m.receiveShadow) || (empty(m) && m.castShadow && !m.geometry.attributes.normal);
const shows = (m: Any, cam: THREE.Camera) => (m.isInstancedMesh && m.count === 0 ? !!m.material && !Array.isArray(m.material) && m.material.visible !== false && m.material.colorWrite !== false && !!m.geometry?.attributes?.position && m.layers.test(cam.layers) : drawable(m, cam)) && !caster(m);

export function wayOut(ctx: Ctx, came: { x: number; z: number }): Out {
  const p = ctx.services.player.position, I: Any = ctx.services.interiors;
  const bound = exitview.near ? exitview.way : null;
  const doors: Any[] = (globalThis as Any).__inwalk?.doors ?? [];
  let best: Out | null = null, least = Infinity;
  const consider = (o: Out) => {
    const d = bound ? Math.hypot(o.x - bound.x, o.z - bound.z) : Math.hypot(o.x - p.x, o.z - p.z) + 0.5 * Math.hypot(o.x - came.x, o.z - came.z);
    const k = d + 4 * Math.abs(o.y - p.y);
    if (k < least) { least = k; best = o; }
  };
  for (const d of doors) if (d?.out) consider({ x: d.out.x, y: d.out.y ?? p.y, z: d.out.z, nx: d.out.nx ?? 0, nz: d.out.nz ?? 0 });
  if (!best) for (const w of waysOf(I)) consider({ ...w, nx: 0, nz: 0 });
  return best ?? { x: came.x, y: p.y, z: came.z, nx: 0, nz: 0 };
}

function holdsOf(I: Any) {
  const polys = (I?.floor?.rooms ?? []).map((r: Any) => r.room?.polygon ?? r.polygon).filter((p: Any) => p?.[0]?.length);
  return (x: number, z: number) => polys.some((p: Any) => inPolygon(p, x, z));
}

const kindOf = (m: Any) => `${m.material.id}|${m.material.transparent ? 1 : 0}${m.material.side}${m.material.depthWrite ? 1 : 0}${m.geometry.index ? 1 : 0}|${m.isInstancedMesh ? 1 : 0}|${m.receiveShadow ? 1 : 0}|${m.instanceColor ? 1 : 0}|${m.isSkinnedMesh ? 1 : 0}|${Object.keys(m.geometry.attributes).join()}|${m.matrixWorld.determinant() < 0 ? 1 : 0}`;

function cars(ctx: Ctx, way: Out): { m: Any; d: number }[] {
  const V: Any = ctx.services.vehicles, view = V?.view, out: { m: Any; d: number }[] = [];
  if (!view || typeof view.set !== 'function' || !(view.sets instanceof Map) || !Array.isArray(V.all)) return out;
  const near: { v: Any; d: number }[] = [];
  for (const v of V.all) {
    if (!v?.position || !v.model?.lods?.length) continue;
    const x = v.position.x - way.x, z = v.position.z - way.z, d = Math.hypot(x, z);
    if (d < CARS) near.push({ v, d: d + (x * way.nx + z * way.nz < -5 ? 15 : 0) });
  }
  near.sort((a, b) => a.d - b.d);
  let made = 0;
  for (const { v, d } of near.slice(0, 20)) {
    const lods = v.model.lods, l = Math.min(lods.length - 1, view.pixels?.pick?.(v.model, 0) ?? 0), parts = lods[l];
    if (!Array.isArray(parts) || !parts.length) continue;
    let set = view.sets.get(parts);
    if (!set) {
      if (made >= NEW_CARS) continue;
      made++;
      view.ensureEnv?.();
      set = view.set(parts, l, !!v.trailer);
    }
    for (const b of set) out.push({ m: b.mesh, d });
  }
  return out;
}

export function needs(ctx: Ctx, env: Any, way: Out, arms: boolean): Need[] {
  const cam = ctx.camera, S: Any = ctx.services;
  const holds = holdsOf(S.interiors), hidden: Set<string> | undefined = env.movers?.outside?.hidden;
  const out: Need[] = [], kinds = new Set<string>();
  const add = (m: Any, inside: boolean, rank: number, inner = false) => {
    const k = `${+inside}${kindOf(m)}${inner ? 'h' : ''}`;
    if (kinds.has(k)) return;
    kinds.add(k);
    out.push({ m, inside, rank, key: k });
  };
  const walk = (o: Any, f: (m: Any, seen: boolean) => void, all: boolean, seen = true) => {
    if (!all && !o.visible) return;
    const on = seen && o.visible;
    if (o.isMesh && shows(o, cam) && !isOwnCaster(o)) f(o, on);
    for (const c of o.children) walk(c, f, all, on);
  };
  const ahead = (m: Any) => {
    const g = m.geometry;
    if (!g.boundingSphere) g.computeBoundingSphere();
    if (m.isInstancedMesh && !m.boundingSphere) m.computeBoundingSphere();
    ball.copy((m.isInstancedMesh && m.boundingSphere) || g.boundingSphere).applyMatrix4(m.matrixWorld);
    const c = ball.center, d = Math.max(0, Math.hypot(c.x - way.x, c.y - way.y - 1.6, c.z - way.z) - ball.radius);
    return (c.x - way.x) * way.nx + (c.z - way.z) * way.nz < -ball.radius ? d + 15 : d;
  };

  for (const { m, d } of cars(ctx, way)) if (shows(m, cam)) add(m, false, 2 + d * 0.1);

  for (const root of ctx.scene.children as Any[]) {
    if (root.isLight || isFloor(root)) continue;
    const name: string = root.name ?? '';
    if (name === 'firstperson') {
      if (arms && root.visible) walk(root, (m, seen) => { if (seen || /firstperson-(arms|cloth)/.test(m.name)) { add(m, false, 0); add(m, true, 1.5, true); } }, true);
      continue;
    }
    if (hidden?.has(name) || root.userData?.walkinLeaf) continue;
    if (CROWD.test(name)) {
      walk(root, (m) => { if (!empty(m)) add(m, true, 3); }, false);
      continue;
    }
    if (TRAFFIC.test(name)) {
      walk(root, (m) => { if (!empty(m) && !(m.isInstancedMesh && m.count === 0)) add(m, false, 5); }, true);
      continue;
    }
    if (!PROPS.test(name)) continue;
    const quest = name.startsWith('quest');
    const prop = (m: Any) => {
      if (empty(m) || (m.isInstancedMesh && m.count === 0)) return;
      const basic = !!m.material.isMeshBasicNodeMaterial;
      const d = batch(m) ? 8 : ahead(m);
      if (d > (quest && !basic ? PROPS_FAR : OUTSIDE)) return;
      const inner = isInside(root) || (!batch(m) && holds(ball.center.x, ball.center.z));
      const k = (quest ? 0.5 : 4) + d * 0.01 + (basic ? 0.5 : 0);
      if (!inner || quest) add(m, false, k + (inner ? 1 : 0));
      if (quest || inner) add(m, true, k, inner);
    };
    if (root.isMesh) walk(root, prop, false);
    else if (quest || root.visible) for (const c of root.children) walk(c, prop, false);
  }
  out.sort((a, b) => a.rank - b.rank);
  return out.slice(0, MOST);
}
