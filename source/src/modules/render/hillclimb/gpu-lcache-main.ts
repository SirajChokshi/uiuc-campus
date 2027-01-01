import * as THREE from 'three/webgpu';
import { setsSpecular, shaderTrait } from '../../../core/seamless/uber.ts';
import type { Feature, Host } from '../features.ts';
import { isFoliage } from '../features/foliage/light.ts';
import type { Headlamps } from '../headlamps.ts';
import { T, If, vec3, mix, max, dot, normalize, saturate, uf, type N } from '../tsl.ts';
import { AmbientCache, type Kind } from './gpu-lcache-ambient.ts';
import { fits, respond } from './gpu-lcache-brdf.ts';
import { gatherLights } from './gpu-lcache-gather.ts';
import { Slot, canSlot, touchesDirect } from './gpu-lcache-hooks.ts';
import { markResolved, recorded } from './gpu-lcache-late.ts';
import { LocalResolve } from './gpu-lcache-local.ts';
import { SLACK, ShadowPages, layersFor } from './gpu-lcache-shadow.ts';
import { keepVaryings, packed } from './gpu-lcache-vary.ts';

const BAKED = new Set(['gi', 'daybounce', 'dayovercast']);
const SETTLED = new Set(['ao', 'ssr', 'nightgreen', 'dayfoliage', 'daygolden', 'canopy', 'foliage']);
const MOVERS = new Set(['character', 'crowd', 'vehicles']);
const proto: N = THREE.PhysicalLightingModel.prototype;
const blended = (m: N) => (m.blending !== THREE.NoBlending && (m.blending !== THREE.NormalBlending || m.transparent !== false)) || m.transmission > 0;

const isWater = (m: N) => m.name === 'water';

function kindOf(m: N, o: N): Kind {
  if (m.leaf?.isNode || o?.name === 'nature:grass') return 'leaf';
  if (o?.isSkinnedMesh || m.userData?.weather === 'moving') return 'mover';
  for (let p = o; p; p = p.parent) if (MOVERS.has(p.name)) return 'mover';
  return 'solid';
}
const isGround = (m: N) => m.name === 'world.ground' || m.name === 'world.far';
function isBody(m: N, o: N, g: N = o?.geometry): boolean {
  const a = g?.attributes;
  if (o?.isSkinnedMesh || (a && (a.aBones || a.aSkin || a.aCrowd))) return true;
  for (let p = o; p; p = p.parent) if (p.name === 'character' || p.name === 'crowd') return true;
  return false;
}
shaderTrait((m, o) => { const k = kindOf(m, o); return `${k === 'solid' ? '' : k}${isGround(m) ? 'ground' : ''}${isBody(m, o) ? 'body' : ''}${isWater(m) ? 'water' : ''}`; });

function owns(model: N, k: string): boolean {
  for (let p = Object.getPrototypeOf(model); p && p !== proto && !p.lcUnder; p = Object.getPrototypeOf(p)) if (Object.hasOwn(p, k)) return true;
  return false;
}

interface Build { kind: Kind; resolved: boolean; plain?: boolean; reached?: boolean; slot?: Slot; local?: N[] }

export class LightCache {
  readonly ambient: AmbientCache;
  readonly pages: ShadowPages;
  readonly local: LocalResolve;
  readonly hooks: Feature[];
  private watched = new Set<Feature>();
  readonly kept = new Map<string, number>();
  private names = new Map<Feature, string>();
  private h: Host;
  private beam: Headlamps | undefined;
  private more = false;
  private gate = uf(0);
  private batches: () => N[] = () => [];
  private fill: (cam: THREE.Camera) => number = () => 0;
  private cube: N = null;
  private lod = uf(8);
  private gain = uf(1);

  static make(h: Host, fx: { features: Feature[]; names: string[] }): LightCache | null {
    const cs = h.sun.cascades as N, split = (h.ctx.renderer as N).drawingPipeline?.casters;
    if (!h.webgpu || h.quality !== 'ultra' || !cs?.soft || !split || !h.shared.giMaps || (h.ctx.renderer as N).reversedDepthBuffer || !LocalResolve.usable(h.ctx.renderer)) return null;
    return new LightCache(h, fx, split);
  }

  private constructor(h: Host, fx: { features: Feature[]; names: string[] }, split: N) {
    this.h = h;
    keepVaryings();
    h.shared.lcacheVaryings = packed;
    const r = h.ctx.renderer as N, cs = h.sun.cascades as N, soft = cs.soft, size = cs.mapSize.x, n = layersFor(cs.splits.length);
    const depthTexture = new (THREE.DepthTexture as N)(size, size, THREE.UnsignedShortType, undefined, undefined, undefined, THREE.LinearFilter, THREE.LinearFilter, undefined, undefined, n);
    depthTexture.name = 'Sun Shadow / Depth';
    depthTexture.compareFunction = THREE.LessEqualCompare;
    depthTexture.isArrayTexture = true;
    const shadowMap = new (THREE.RenderTarget as N)(size, size, { count: 0, depth: n, useArrayDepthTexture: true });
    shadowMap.depthTexture = depthTexture;
    soft.map.shadowMap.dispose();
    r.initRenderTarget?.(shadowMap);
    const pages = (this.pages = new ShadowPages(cs, soft, { shadowMap, depthTexture }, split));
    soft.map = { shadowMap, depthTexture };
    soft.pages = pages;
    soft.slack = SLACK;
    soft.build = (b: N, needed?: N) => pages.build(b, needed ?? b.context.lcNeeded);
    if (soft.rows) soft.rows.maps = undefined;
    h.shared.sunVis = (p: N) => pages.vis(p);

    const maps = h.shared.giMaps;
    const baked = fx.features.filter((_, i) => BAKED.has(fx.names[i]));
    this.ambient = new AmbientCache(h, maps, baked);
    this.hooks = fx.features.filter((_, i) => !BAKED.has(fx.names[i]));
    fx.features.forEach((f, i) => {
      const name = fx.names[i];
      this.names.set(f, name);
      if (!SETTLED.has(name) && (f.lit || f.ambient || f.ambientFinal)) this.watched.add(f);
    });
    this.local = new LocalResolve(h);
    this.local.clear = h.shared.airThrough ?? null;

    const stage: Feature = {
      start: () => {
        this.local.attach(h.post.graph.pass);
        const o = h.shared.litbuild?.o, weather = o?.weather;
        if (typeof weather === 'function') o.weather = Object.assign((...a: N[]) => { const w = weather(...a); return w === null ? null : `${w}${r.getMRT?.() === h.post.graph.pass.getMRT?.() ? 'r' : 'f'}`; }, weather);
      },
      preRender: (f) => {
        const env = h.ctx.scene.environment as N;
        if (env) { this.sky().value = env; this.lod.value = Math.max(0, (env.mipmaps?.length ?? 9) - 1); }
        this.gain.value = h.ctx.scene.environmentIntensity;
        pages.soften(soft.rows.params.x);
        pages.moved = h.shared.rbperdraw?.pack ?? null;
        this.ambient.update(f);
        this.local.update();
        this.light(this.more);
      },
    };
    fx.features.push(stage); fx.names.push('lcache');
    split.listed = (cam: THREE.Camera) => this.seen(cam);
    h.shared.lcache = this;
  }

  fillWith(fill: (cam: THREE.Camera) => number, batches: () => N[]) { this.fill = fill; this.batches = batches; }

  private seen(cam: THREE.Camera) {
    const eye = this.h.ctx.camera, n = this.fill(eye), beam = !!this.beam?.hold(eye);
    if (cam === eye) this.more = n > 0 || beam;
    this.light(n > 0 || beam);
  }
  private light(more: boolean) {
    this.local.on = more || this.h.lamps.node.countNode.value > 0;
    this.gate.value = this.local.on ? 1 : 0;
  }

  private forward(m: N, model: N): boolean {
    if (m.leaf?.isNode || m.depthWrite === false) return false;
    return !!model.clearcoat || owns(model, 'finish') || (isWater(m) && (owns(model, 'direct') || owns(model, 'indirect')));
  }

  bind(beam?: Headlamps) {
    this.beam = beam;
    this.local.nodes = [...this.batches(), this.h.lamps.node, ...(beam ? [beam.node] : [])];
  }

  takes(b: N, model: N): boolean {
    const m = b.material;
    return model instanceof THREE.PhysicalLightingModel && !model.transmission && !m.envNode && !!this.h.ctx.scene.environment;
  }

  passed(b: N) { markResolved(b); }

  private run(b: N, f: Feature, k: 'ambient' | 'ambientFinal' | 'lit', model: N) {
    const hook = f[k];
    if (!hook) return;
    const B: Build = b.context.lc;
    if (!B.slot || !this.watched.has(f)) { hook.call(f, b, model); return; }
    if (touchesDirect(b, () => hook.call(f, b, model))) this.keep(b, B, this.names.get(f)!);
  }

  private keep(b: N, B: Build, why: string) {
    const slot = B.slot!, local = B.local!;
    B.slot = undefined; B.resolved = false;
    this.kept.set(why, (this.kept.get(why) ?? 0) + 1);
    slot.fill(() => gatherLights(b, local, this.gate, !B.plain, this.beam?.node));
  }

  start(b: N, model: N, start: (b: N) => void) {
    const c = b.context, m = b.material;
    const g = this.h.post?.graph?.pass;
    const resolved = !!g && b.renderer.getMRT?.() === g.getMRT?.() && recorded(m) && !blended(m) && !this.forward(m, model) && !isBody(m, b.object, b.geometry);
    const B: Build = (c.lc = { kind: kindOf(m, b.object), resolved });
    if (model.direct === proto.direct && !Object.hasOwn(model, 'direct')) {
      let facing: N = dot(T.normalView, T.cameraViewMatrix.transformDirection(T.lightPosition(this.h.sun.light)));
      if (model.clearcoat) facing = max(facing, dot(T.clearcoatNormalView, T.cameraViewMatrix.transformDirection(T.lightPosition(this.h.sun.light))));
      c.lcNeeded = facing.greaterThan(0).toVar();
    }
    if (this.hooks.some((f) => f.shade?.(b, model))) return;
    const compact = !isFoliage(b, model) && fits(b, model);
    if (compact) B.plain = !!c.lcNeeded && !model.clearcoat;
    const watch = resolved && owns(model, 'indirect'), indirect = model.indirect;
    if (watch) model.indirect = (at: N) => { if (!B.slot) indirect.call(model, at); else if (touchesDirect(at, () => indirect.call(model, at))) this.keep(at, B, 'model'); };
    try { if (compact) respond(b, model, start); else start.call(model, b); } finally { if (watch) delete model.indirect; }
  }

  lit(b: N, model: N) {
    for (const f of this.hooks) this.run(b, f, 'lit', model);
    const B: Build = b.context.lc;
    B.slot = undefined;
    if (B.resolved && B.reached) markResolved(b);
  }

  private sky(): N { return (this.cube ??= T.cubeTexture(this.h.ctx.scene.environment)); }

  private mirror(n: N, rough: N): N {
    const r = saturate(rough).toVar();
    const d = normalize(mix(T.reflect(T.positionViewDirection.negate(), n), n, r.mul(r).mul(r).mul(r)));
    return this.sky().sample(d.transformDirection(T.cameraWorldMatrix)).level(this.lod.mul(r).mul(r.mul(-1).add(2))).rgb.mul(this.gain);
  }

  lights(b: N, nodes: N[]) {
    const c = b.context, model = c.lightingModel, m = b.material, B: Build = c.lc, kind = B.kind;
    const own = !!m.envMap, crown = !!c.crown;
    B.reached = true;
    const local: N[] = [];
    for (const l of nodes) {
      if (l.countNode || l === this.beam?.node) { local.push(l); continue; }
      if (l.type === 'EnvironmentNode' && !own) continue;
      l.build(b);
    }
    if (local.length) {
      if (!B.resolved) gatherLights(b, local, this.gate, !B.plain);
      else if (canSlot(b)) { B.slot = new Slot(b); B.local = local; }
    }
    if (B.resolved || (B.plain && local.length)) this.beam?.back(b);
    const n = vec3(T.normalWorld).toVar();
    const { light, dim, sheen } = this.ambient.fetch(T.positionWorld, n, kind, T.diffuseContribution, isGround(m), b);
    c.irradiance.assign(light);
    if (own) {
      c.radiance.mulAssign(dim); model.clearcoatRadiance?.mulAssign(dim);
    } else if (!crown) {
      if (c.lc.plain && !(c.uber ? setsSpecular(b) : m.isMeshPhysicalMaterial)) {
        const seen = vec3(sheen(c.irradiance)).mul(1 / Math.PI).toVar();
        If(T.roughness.lessThan(0.75).or(T.metalness.greaterThan(0)), () => {
          seen.assign(mix(this.mirror(T.normalView, T.roughness).mul(dim), seen, T.smoothstep(0.6, 0.75, T.roughness).mul(T.metalness.oneMinus())));
        });
        c.radiance.assign(seen);
      } else c.radiance.assign(this.mirror(T.normalView, T.roughness).mul(dim));
      if (model.clearcoatRadiance) model.clearcoatRadiance.assign(this.mirror(T.clearcoatNormalView, T.clearcoatRoughness).mul(dim));
    }
    if (c.envSmooth) c.ambientOcclusion.assign(mix(c.ambientOcclusion, 1, c.envSmooth));
    for (const f of this.hooks) this.run(b, f, 'ambient', model);
    const room: N = this.h.room, inside = c.envInside;
    If(inside.greaterThan(0), () => {
      const mine = typeof room.model === 'function' ? room.model(b) : null;
      const L = vec3(mine ? mine.diffuse : room.light(n, T.positionWorld)).toVar();
      const refl = T.cameraWorldMatrix.transformDirection(T.reflect(T.positionViewDirection.negate(), T.normalView));
      c.irradiance.assign(mix(c.irradiance, L.mul(Math.PI), inside));
      c.radiance.assign(mix(c.radiance, mine ? mine.specular : room.light(refl, T.positionWorld, T.roughness.oneMinus()), inside));
    });
    for (const f of this.hooks) this.run(b, f, 'ambientFinal', model);
  }
}
