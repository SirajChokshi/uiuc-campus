
import * as THREE from 'three/webgpu';
import { attribute } from 'three/tsl';
import type { Ctx } from '../../../core/types.ts';
import { castOwn } from '../casting.ts';
import type { Crowds } from '../crowds/index.ts';
import { floatTex, makeMaterial } from '../material.ts';
import { wide, type Drawable, type Roster } from '../roster.ts';
import { SWAP_W } from '../swap.ts';
import type { Shadows, Tier } from '../views.ts';
import { FirstUse, noting, type Fit } from './fzdrive-bind.ts';


type Any = any;

const PATIENCE = 300;
const MOST = 12;

export interface Samples { view: THREE.Mesh[]; shade: THREE.Mesh[] }

export function shadeKind(m: THREE.MeshStandardNodeMaterial, g: THREE.BufferGeometry) {
  const cut = m.alphaTest > 0 || !!m.maskShadowNode;
  return [m.positionNode?.id, m.shadowSide ?? m.side, cut ? `${m.colorNode?.id}/${!!m.map}/${!!m.maskShadowNode}` : '', layout(g)].join('|');
}
const layout = (g: THREE.BufferGeometry) => Object.entries(g.attributes).map(([k, a]) => `${k}${a.itemSize}${a.array.constructor.name}${+a.normalized}`).join();

function instanced(d: Drawable, parent: THREE.Object3D) {
  const g = new THREE.InstancedBufferGeometry();
  for (const k in d.geometry.attributes) g.setAttribute(k, d.geometry.attributes[k]);
  g.setIndex(d.geometry.index);
  g.setAttribute('aSlot', new THREE.InstancedBufferAttribute(new Float32Array(1), 1));
  g.instanceCount = 1; wide(g);
  const mesh = new THREE.Mesh(g, d.material);
  mesh.frustumCulled = false; mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}
function single(d: Drawable, parent: THREE.Object3D) {
  const mesh = new THREE.Mesh(d.geometry, d.material);
  mesh.userData.slot = 0; mesh.receiveShadow = true; mesh.castShadow = true;
  parent.add(mesh);
  return mesh;
}

export function samples(ctx: Ctx, R: Roster, tier: Tier, crowds: Crowds | null, shadows: Shadows | undefined): Samples {
  const view: THREE.Mesh[] = [], shade: THREE.Mesh[] = [];
  const crowd = new THREE.Group(), body = new THREE.Group();
  crowd.name = 'crowd'; body.name = 'character';
  const seen = new Set<unknown>();
  const show = (m: THREE.Mesh) => { if (!seen.has(m.material)) { seen.add(m.material); view.push(m); } };

  const root = crowds && ctx.scene.children.find((o) => o.name === 'crowd' && o.children.some((c) => (c as THREE.Mesh).geometry?.attributes.aAt));
  for (const o of root?.children ?? []) {
    const m = o as THREE.Mesh;
    if (!m.isMesh) continue;
    if (m.castShadow) shade.push(m); else show(m);
  }
  if (shadows?.length) shade.push(shadows[0].mesh);

  const bands = (crowds?.budget.bands ?? tier.bands).map((b) => b[2]);
  const far = R.batch(2, null)[0];
  const farMesh = instanced(far, crowd);
  show(farMesh);
  if (tier.shadows && ctx.renderer.shadowMap.enabled) { farMesh.castShadow = true; shade.push(farMesh); }
  if (bands.some((l) => l === 0 || l === 3)) show(instanced({ geometry: far.geometry, material: makeMaterial(R.tables, attribute('aSlot', 'float'), { detail: true, swap: floatTex(new Float32Array(SWAP_W * 4), SWAP_W, 1) }) }, crowd));

  for (const { clip } of R.clips.clips.values()) {
    if (!clip.held) continue;
    const item = R.held({ anim: { held: clip.held } } as Any, true);
    if (item?.list.length) { show(instanced(item.list[0], crowd)); break; }
  }

  body.add(new THREE.Object3D());
  if (!shadows?.length || !castOwn(body.children[0], 0, true)) return { view, shade };
  body.clear();
  const kinds = new Set<string>();
  const cast = (d: Drawable, side?: THREE.Side) => {
    const m = d.material as THREE.MeshStandardNodeMaterial;
    if (m.transparent || kinds.size >= MOST) return;
    const was = m.side;
    if (side !== undefined) m.side = side;
    const k = shadeKind(m, d.geometry);
    m.side = was;
    if (kinds.has(k)) return;
    kinds.add(k);
    const mesh = single(d, body);
    if (side !== undefined && side !== was) mesh.userData.side = side;
    shade.push(mesh);
  };
  const models = [...R.wardrobe.models].sort((a, b) => +(b.role === 'player') - +(a.role === 'player'));
  for (const m of models) for (const [level, pieces] of m.lods) {
    if ((level === m.far && crowds) || kinds.size >= MOST) continue;
    const list = R.singleModel(m, level, pieces);
    for (const d of list) cast(d);
    if (m.role !== 'player') continue;
    const cloth = list.find((d) => !(d.material as THREE.Material).alphaTest && !(d.material as THREE.Material).transparent);
    if (cloth) for (const s of [THREE.FrontSide, THREE.DoubleSide]) cast(cloth, s);
  }
  kinds.clear();
  cast(R.single(0, 1));
  return { view, shade };
}

const supported = (r: Any) => r?.backend?.isWebGPUBackend === true && r._objects?._renderObjects instanceof Set && typeof r._pipelines?.getForRender === 'function'
  && typeof r.backend.createRenderPipeline === 'function' && r._pipelines.caches instanceof Map && typeof r._renderObjects === 'function' && typeof r.renderObject === 'function'
  && typeof r._bindings?.deleteForRender === 'function'
  && typeof r.backend.bindingUtils?.createBindingsLayout === 'function'
  && typeof r.backend.bindingUtils.deleteBindGroupData === 'function';

function compile(r: Any, mesh: THREE.Mesh, scene: Any, camera: Any, lights: Any, clip: Any, flight: Promise<unknown>[], started: (p: Any, q: Promise<unknown>, fit: Fit | null) => Promise<unknown>) {
  const mat = mesh.material as THREE.Material, was = mat.side, handle = r._handleObjectFunction;
  let failed: { e: unknown } | null = null;
  if (mesh.userData.side !== undefined) mat.side = mesh.userData.side;
  r._handleObjectFunction = (o: Any, m: Any, s: Any, cam: Any, l: Any, group: Any, c: Any, pass: Any) => {
    if (failed) return;
    let ro: Any;
    try {
      const all: Set<Any> = r._objects._renderObjects, n = all.size, got = r._objects.get(o, m, s, cam, l, r._currentRenderContext, c, pass);
      if (all.size === n) return;
      ro = got;
    } catch (e) { failed = { e }; return; }
    try {
      ro.drawRange = o.geometry.drawRange; ro.group = group;
      const layouts = r.backend.bindingUtils, lent = (ro.getBindings() as Any[]).filter((g) => !r.backend.get(g).layout);
      let p: Any, fit: Fit | null;
      const n = flight.length;
      try {
        for (const g of lent) layouts.createBindingsLayout(g);
        [p, fit] = noting(r.backend.device, () => r._pipelines.getForRender(ro, flight));
      } finally { for (const g of lent) layouts.deleteBindGroupData(g); }
      if (p && flight.length > n) flight[n] = started(p, flight[n], fit);
      if (p && !p.people) { p.people = true; p.usedTimes++; p.vertexProgram.usedTimes++; p.fragmentProgram.usedTimes++; }
    } catch (e) { failed = { e }; } finally {
      const binds = r._bindings, unbind = binds.deleteForRender;
      binds.deleteForRender = (x: Any) => binds.delete(x);
      try { ro.dispose(); } catch (e) { failed ??= { e }; } finally { binds.deleteForRender = unbind; }
    }
  };
  try { r.renderObject(mesh, scene, camera, mesh.geometry, mat, null, lights, clip, null); } finally { r._handleObjectFunction = handle; mat.side = was; }
  if (failed) throw (failed as { e: unknown }).e;
}

export function pipesAhead(ctx: Ctx, R: Roster, tier: Tier, crowds: Crowds | null, shadows: Shadows | undefined) {
  const r: Any = ctx.renderer;
  if (ctx.config.capture || !supported(r)) return;
  const off = ctx.events.on('game:ready', () => {
    off();
    let todo: Samples;
    try { todo = samples(ctx, R, tier, crowds, shadows); } catch (e) { console.warn('characters: could not prepare shaders ahead', e); return; }
    watch(r, ctx.scene, ctx.camera, todo, () => !ctx.physics?.live);
  });
}

export function watch(r: Any, scene: THREE.Scene, camera: THREE.Camera, todo: Samples, loading: () => boolean = () => true) {
  const list = r._renderObjects, pipes = r._pipelines, flight: Promise<unknown>[] = [];
  let view = todo.view.length ? todo.view : null, shade = todo.shade.length ? todo.shade : null, frames = 0, on = true, mine = false;
  const pending = new Set<Any>(), get = pipes.getForRender;
  const guard = function (this: Any, ro: Any, promises?: Any) {
    const p = get.call(this, ro, promises ?? null);
    if (promises || mine || !pending.has(p)) return p;
    pending.delete(p);
    if (pipes.caches.get(p.cacheKey) === p) pipes.caches.delete(p.cacheKey);
    pipes.delete(ro);
    return get.call(this, ro, null);
  };
  const use = new FirstUse(r.backend.device, loading);
  const started = (p: Any, q: Promise<unknown>, fit: Fit | null) => {
    if (!pending.size && pipes.getForRender === get) pipes.getForRender = guard;
    pending.add(p);
    const end = () => { pending.delete(p); if (!pending.size && pipes.getForRender === guard) pipes.getForRender = get; };
    q.then(end, end);
    return fit ? use.add(q, () => { const d = r.backend.get(p); return d.error ? null : d.pipeline; }, fit) : q;
  };
  const stop = () => { on = false; if (r._renderObjects === hook) r._renderObjects = list; };
  const run = (meshes: THREE.Mesh[], cam: Any, lights: Any, clip: Any) => {
    mine = true;
    for (const m of meshes) {
      try { compile(r, m, scene, cam, lights, clip, flight, started); } catch (e) { console.warn('characters: could not prepare a shader ahead', e); view = shade = null; break; }
    }
    mine = false;
  };
  let handing = false;
  const hand = () => {
    const be = r.backend, make = be.createRenderPipeline, own = Object.hasOwn(be, 'createRenderPipeline');
    handing = true;
    const carry = function (this: Any, ro: Any, promises: Any) {
      make.call(this, ro, promises);
      if (promises && promises !== flight && flight.length) promises.push(Promise.allSettled(flight.splice(0)));
    };
    be.createRenderPipeline = carry;
    setTimeout(() => {
      handing = false; flight.length = 0;
      if (be.createRenderPipeline === carry) { if (own) be.createRenderPipeline = make; else delete be.createRenderPipeline; }
    }, 0);
  };
  const hook = function (this: Any, items: Any[], cam: Any, s: Any, lights: Any, pass: Any = null) {
    if (!on || s !== scene || pass !== null || !items.length || r._precompilationState != null) return list.call(this, items, cam, s, lights, pass);
    const over = s.overrideMaterial, main = cam === camera && !over && r._currentRenderObjectFunction === r.renderObject;
    if (main && view) { const v = view; view = null; run(v, cam, lights, items[0].clippingContext); }
    else if (shade && over?.isShadowPassMaterial && cam.isOrthographicCamera) { const v = shade; shade = null; run(v, cam, lights, items[0].clippingContext); }
    if (main && ++frames > PATIENCE) shade = null;
    if (flight.length && !handing) hand();
    const out = list.call(this, items, cam, s, lights, pass);
    if (!view && !shade) stop();
    return out;
  };
  r._renderObjects = hook;
}
