import * as THREE from 'three/webgpu';
import DynamicLightsNode from 'three/addons/tsl/lighting/DynamicLightsNode.js';
import { knobOf, plainOf, shaderKnob, shaderTrait } from '../../core/seamless/uber.ts';
import { isHeadlamp, markShaped, type Headlamps } from './headlamps.ts';
import { buildLights, lit } from './local-lights.ts';
import { ownLight, recordSurface, type Feature } from './features.ts';
import type { LightCache } from './hillclimb/gpu-lcache-main.ts';
import type { InteriorVolume } from './interior.ts';
import { T, If, float, vec2, vec3, vec4, mix, max, min, smoothstep, saturate, texture, fract, floor, length, uf, type N } from './tsl.ts';

const { positionWorld, normalWorld, normalView, normalWorldGeometry, diffuseColor, diffuseContribution, roughness, metalness, specularColorBlended, positionView } = T;

export const makeSurfaceUniforms = () => ({
  wet: uf(0), snow: uf(0), rain: uf(0), time: uf(0), fog: uf(0),
  gloss: uf(0),
  glint: uf(1),
});
const NONE: Feature[] = [], NO_NODES: N[] = [];
type SurfaceU = ReturnType<typeof makeSurfaceUniforms>;

const SIDE = T.property('float', 'envSide');
const carries = (b: N) => {
  const m = b.material;
  return !!m.isMeshStandardNodeMaterial && m.lights && !m.lightsNode && !m.transparent && !m.alphaToCoverage && !m.premultipliedAlpha && !(m.transmission > 0)
    && (m.blending === THREE.NormalBlending || m.blending === THREE.NoBlending) && !b.scene?.overrideMaterial;
};
export const sideAlpha = (b: N, a: N): N => {
  if (!carries(b)) return a;
  const plain = plainOf(b), side = saturate(SIDE).oneMinus();
  return plain ? T.select(plain.greaterThan(0.5), a, side) : side;
};

function handlesWeather(mat: N, own: Set<N>) {
  let found = false;
  const seen = new Set<N>();
  for (const k of ['colorNode', 'roughnessNode', 'normalNode', 'metalnessNode']) {
    mat[k]?.traverse?.((n: N) => { if (own.has(n)) found = true; }, seen);
    if (found) return true;
  }
  return false;
}

interface Response { skip?: boolean; soft?: boolean; pools?: boolean; softAt?: N }
const SOFT = /^(grass|gravel|dirt|mulch|sand|bark|fabric|snow)$/, MOVABLE = /^(paint|steel)$/, SEALED = /^(water|glass|glass_dark)$/;
function response(mat: N, own: Set<N>): Response {
  const name: string = mat.name ?? '';
  if (mat.userData?.weather === false || SEALED.test(name) || handlesWeather(mat, own)) return { skip: true };
  return { soft: SOFT.test(name), pools: !name.startsWith('roof_') && !MOVABLE.test(name), softAt: mat.softGround?.isNode ? mat.softGround : null };
}

function applyWeather(u: SurfaceU, noise: N, open: N, res: Response, moving: boolean, ripples: boolean, b: N): N {
  normalView.toStack(); normalWorld.toStack();
  const gloss = float(0).toVar(), smoothOut = float(0).toVar();
  b.context.envSmooth = smoothOut;
  If(u.wet.add(u.snow).greaterThan(0.002), () => {
    const p = positionWorld.toVar();
    const up = normalWorldGeometry.y.toVar();
    const n = noise.sample(p.xz.mul(0.045)).level(0).toVar();
    const fine = noise.sample(p.xz.add(p.y.mul(0.7)).mul(0.31)).level(1).g.toVar();
    const wet = saturate(u.wet.mul(open).mul(mix(0.35, 1, smoothstep(-0.3, 0.8, up))).mul(fine.mul(0.3).add(0.8))).toVar();
    const porous = smoothstep(0.35, 0.8, roughness).mul(metalness.oneMinus());

    const hardK = knobOf(b, 'hard'), poolK = moving ? null : knobOf(b, 'pools'), by = (k: N, v: N): N => (k ? v.mul(k) : v);
    const hard = (res.soft && !hardK ? float(0) : res.softAt && !hardK ? saturate(res.softAt).oneMinus() : by(hardK, smoothstep(0.008, 0.04, diffuseColor.g.sub(max(diffuseColor.r, diffuseColor.b))).mul(smoothstep(-0.005, 0.01, diffuseColor.r.sub(diffuseColor.b))).oneMinus())).toVar();
    const pools = !!poolK || (res.pools && !res.soft && !moving);
    const puddle = !pools ? float(0).toVar() : by(poolK, smoothstep(0.62, 0.78, n.r.mul(0.55).add(n.b.mul(0.45)).add(u.wet.sub(1).mul(0.3)).add(fine.sub(0.5).mul(0.1)))
      .mul(hard).mul(smoothstep(0.93, 0.99, up)).mul(smoothstep(0.4, 0.9, u.wet)).mul(open)).toVar();
    const col0 = diffuseContribution.mul(mix(1, 0.6, wet.mul(porous))).mul(mix(1, 0.85, puddle)).toVar();
    const col = max(mix(vec3(T.luminance(col0)), col0, wet.mul(porous).mul(0.15).add(1)), 0).toVar();
    const r = mix(roughness, min(roughness, mix(0.7, mix(0.45, 0.28, fine), hard)), wet.mul(0.85)).toVar();
    let pr: N = float(0.08);
    const film = !pools ? float(0) : by(poolK, wet.mul(hard).mul(smoothstep(0.9, 0.98, up)).mul(smoothstep(0.3, 0.75, n.g.mul(0.3).add(n.b.mul(0.5)).add(fine.mul(0.2))).mul(0.4).add(0.3))).toVar();
    if (ripples && pools) {
      const g = p.xz.mul(2.2).toVar();
      const h = fract(T.sin(T.dot(floor(g), vec2(12.9898, 78.233))).mul(43758.5453)).toVar();
      const ph = fract(u.time.mul(1.3).add(h)).toVar();
      const rad = length(fract(g).sub(0.5).sub(vec2(h, fract(h.mul(7.1))).sub(0.5).mul(0.3)));
      const ring = smoothstep(0, 0.06, T.abs(rad.sub(ph.mul(0.4)))).oneMinus().mul(ph.oneMinus()).mul(u.rain);
      pr = pr.add(by(poolK, ring.mul(smoothstep(8, 25, positionView.z.negate()).oneMinus()).mul(0.25)));
    }
    r.assign(mix(r, pr, puddle));

    const lie = smoothstep(0.35, 0.75, up).mul(moving ? 0.25 : 1);
    const snow = smoothstep(0.15, 0.6, saturate(u.snow.mul(1.5).sub(n.r.mul(0.25)).sub(fine.mul(0.25))).mul(lie).mul(open)).toVar();
    col.assign(mix(col, vec3(0.82, 0.85, 0.9).mul(fine.mul(0.12).add(0.92)), snow));
    r.assign(mix(r, 0.75, snow));
    if (pools) gloss.assign(max(film, puddle).mul(snow.oneMinus()));
    metalness.assign(metalness.mul(snow.oneMinus()));
    specularColorBlended.assign(mix(specularColorBlended, vec3(0.04), snow));
    diffuseContribution.assign(col);
    diffuseColor.assign(vec4(mix(col, diffuseColor.rgb, metalness), diffuseColor.a));
    roughness.assign(max(r, 0.05));
    smoothOut.assign(max(max(puddle, film.mul(0.7)), snow.mul(0.8)));
    if (pools) {

      const level = saturate(puddle.mul(2)).mul(snow.oneMinus()).toVar();
      normalView.assign(T.normalize(mix(normalView, normalWorldGeometry.transformDirection(T.cameraViewMatrix), level)));
      normalWorld.assign(T.normalize(mix(normalWorld, normalWorldGeometry, level)));
    }
  });
  return gloss;
}

function isMover(o: N, mat: N) {
  if (o.isSkinnedMesh || mat.userData?.weather === 'moving') return true;
  for (let p = o; p; p = p.parent) if (MOVERS.has(p.name)) return true;
  return false;
}
const STOCK = (THREE.PhysicalLightingModel.prototype as N).direct;
const MOVERS = new Set(['character', 'crowd', 'vehicles']);
const NO_OWN = new Set<N>();
shaderTrait((m, o) => (m.transparent ? '' : response(m, NO_OWN).skip ? 'skip' : isMover(o, m) ? 'moving' : ''));
shaderKnob('hard', (m) => !response(m, NO_OWN).soft);
shaderKnob('pools', (m) => { const r = response(m, NO_OWN); return !!r.pools && !r.soft; });

 
let installing: LightCache | null = null;

function shareLightBuffer(node: DynamicLightsNode) {
  const cache = installing;
  const give = (lights: THREE.Light[]) => DynamicLightsNode.prototype.setLights.call(node, lights);
  const live: Map<string, N> = (node as N)._dataNodes, rows: N[] = [];
  give([new THREE.SpotLight(), new THREE.PointLight(), new THREE.DirectionalLight(), new THREE.HemisphereLight()]);
  give([]);
  const batches = new Map(live), shared = T.uniformArray(rows, 'vec4').setGroup(T.renderGroup);
  const spare: THREE.Light[] = [];
  const fill = (frame: N) => {
    let n = 0;
    for (const b of live.values()) {
      const all = b._lights;
      b.setLights(lit(all, spare)); b.update(frame); b.setLights(all);
      n += b.countNode.value;
    }
    return n;
  };
  if (cache) cache.fillWith((camera) => fill({ camera }), () => [...live.values()]);
  else shared.onUpdate(fill, THREE.NodeUpdateType.RENDER);
  for (const [kind, b] of batches) {
    b.updateType = THREE.NodeUpdateType.NONE;
    for (const [k, a] of Object.entries<N>(b)) {
      if (!a?.isArrayBufferNode) continue;
      const base = T.int(rows.length);
      for (const v of a.array) rows.push(v.isColor ? { get x() { return v.r; }, get y() { return v.g; }, get z() { return v.b; } } : v);
      b[k] = { element: (i: N) => { const e = shared.element(i.add(base)); return a.elementType === 'vec4' ? e : e.xyz; } };
    }
    if (kind !== 'SpotLight' && kind !== 'PointLight') live.delete(kind);
  }
  return (lights: THREE.Light[]) => {
    give(lights);
    for (const [kind, b] of live) {
      const mine = batches.get(kind);
      if (mine && mine !== b) live.set(kind, mine.setLights(b._lights));
    }
  };
}

export function installLighting(renderer: THREE.WebGPURenderer, scene: THREE.Scene, o: {
  lamps: N; sun: THREE.Light; side: boolean; surface: SurfaceU; room: InteriorVolume; noise: THREE.Texture; own: N[]; ripples: boolean; features?: Feature[]; beam?: Headlamps; cache?: LightCache | null;
}) {
  const cache = (installing = o.cache ?? null);
  const fx = o.features ?? [], extra = fx.flatMap((f) => f.lights ?? []), beam = o.beam;
  cache?.bind(beam);
  if (beam) { extra.push(beam.node); markShaped(scene, isHeadlamp); }
  const webgpu = !!(renderer.backend as N)?.isWebGPUBackend;
  const noise = texture(o.noise), own = new Set(o.own), verdict = new WeakMap<object, Response>(), room = o.room;

  class EnvLights extends DynamicLightsNode {
    override setLights(lights: THREE.Light[]) {
      let lamp: THREE.SpotLight | null = null;
      const rest = lights.filter((l) => {
        if (beam && !lamp && isHeadlamp(l)) { lamp = l as THREE.SpotLight; return false; }
        return !l.userData.envLamp;
      });
      give(rest);
      if (beam) {
        beam.set(lamp);
        if (lamp) rest.push(lamp);
      }
      return this;
    }
    override setupLightsNode(builder: THREE.NodeBuilder) { return [...super.setupLightsNode(builder), o.lamps, ...extra]; }
    override get hasLights() { return true; }

    override setup(builder: N) {
      const model = builder.context.lightingModel, mat = builder.material;
      if (!model) return super.setup(builder);
      const shut = (this as N).enclosed === true && model instanceof THREE.PhysicalLightingModel && !ownLight(builder, model) && room.model?.takes(mat, model) ? room.model : null;
      if (shut) return this.indoors(builder, model, shut);
      let res: Response = { skip: true };
      if (model instanceof THREE.PhysicalLightingModel && !mat.transparent && !model.transmission) {
        res = verdict.get(mat) ?? response(mat, own);
        verdict.set(mat, res);
      }
      const start = model.start;
      model.start = (b: N) => {
        const inside = float(0).toVar('envInside');
        If(room.on.greaterThan(0), () => { inside.assign(room.mask(positionWorld.add(normalWorldGeometry.mul(0.4)))); });
        b.context.envInside = inside;
        const gloss = res.skip ? null : applyWeather(o.surface, noise, inside.oneMinus(), res, isMover(b.object, mat), o.ripples, b);
        const key = o.side && model instanceof THREE.PhysicalLightingModel ? vec3(0).toVar('envKey') : null;
        b.context.envKey = key;
        const pbr = fx.length > 0 && model instanceof THREE.PhysicalLightingModel;
        const own = pbr && ownLight(b, model), cached = !!cache && !own && cache.takes(b, model);
        const mine = own ? NONE : cached ? cache!.hooks : fx;
        b.context.envOwnLight = own;
        b.context.lc = b.context.lcNeeded = null;
        if (pbr) for (const f of mine) f.surface?.(b, model);
        if (cached) cache!.start(b, model, start);
        else if (!pbr || !mine.some((f) => f.shade?.(b, model))) start.call(model, b);
        if (cached) { cache!.lit(b, model); if (pbr) recordSurface(b); }
        else if (pbr) { for (const f of mine) f.lit?.(b, model); recordSurface(b); if (cache && own) cache.passed(b); }
        if (key && cached) SIDE.assign(gloss ? gloss.mul(o.surface.gloss).mul(T.exp(positionView.z.mul(o.surface.fog).mul(0.5))) : 0);
        else if (key) {
          const R = b.context.reflectedLight, U = o.surface;
          const total = T.luminance(R.directDiffuse.add(R.directSpecular).add(R.indirectDiffuse).add(R.indirectSpecular).add(T.emissive)).add(1e-4).toVar();
          const share = T.luminance(key).div(total).toVar(), clear = T.exp(positionView.z.mul(U.fog).mul(mix(1, 0.5, U.gloss))).toVar();
          SIDE.assign(mix(share, gloss ?? float(0), U.gloss).mul(clear));
        }
      };
      try { return super.setup(builder); } finally { model.start = start; }
    }

    private indoors(builder: N, model: N, shut: NonNullable<InteriorVolume['model']>) {
      const start = model.start, build = this.setupLights;
      model.start = (b: N) => {
        b.context.envInside = float(1).toVar('envInside');
        const key = o.side ? vec3(0).toVar('envKey') : null;
        b.context.envKey = key; b.context.envOwnLight = false;
        for (const f of fx) f.surface?.(b, model);
        start.call(model, b);
        for (const f of fx) f.lit?.(b, model);
        recordSurface(b);
        if (key) {
          const R = b.context.reflectedLight;
          const total = T.luminance(R.directDiffuse.add(R.directSpecular).add(R.indirectDiffuse).add(R.indirectSpecular).add(T.emissive)).add(1e-4);
          SIDE.assign(T.luminance(key).div(total).mul(T.exp(positionView.z.mul(o.surface.fog))));
        }
      };
      this.setupLights = (b: N, nodes: N[]) => {
        const plain = shut.lamps && model.direct === STOCK && !model.clearcoat && !model.sheen && !model.iridescence && !model.transmission;
        const kept = nodes.filter((l) => l.type !== 'EnvironmentNode' && l.light !== o.sun && !(beam && l === beam.node)).map((l) => (plain && l === o.lamps ? shut.lamps : l));
        if (webgpu) { buildLights(b, kept); super.setupLights(b, NO_NODES); } else super.setupLights(b, kept);
        const c = b.context, own = shut.light(b);
        c.irradiance.assign(own.diffuse.mul(Math.PI));
        c.radiance.assign(own.specular);
        for (const f of fx) f.ambientFinal?.(b, model);
      };
      try { return super.setup(builder); } finally { model.start = start; this.setupLights = build; }
    }

    override setupDirectLight(builder: N, lightNode: N, data: N) {
      const inside = builder.context.envInside;
      if (inside && lightNode.light === o.sun) {
        let lightColor = data.lightColor.mul(inside.mul(room.sunLeak.oneMinus()).oneMinus());
        for (const f of fx) if (f.sunlight) lightColor = f.sunlight(builder, lightColor);
        const key = builder.context.envKey, model = builder.context.lightingModel;
        if (builder.context.lc?.plain) {
          super.setupDirectLight(builder, lightNode, { ...data, lightColor });
          const R = builder.context.reflectedLight;
          key?.assign(R.directDiffuse);
          R.directSpecular.mulAssign(o.surface.glint);
          return;
        }
        const shines: N[] = model instanceof THREE.PhysicalLightingModel ? [builder.context.reflectedLight.directSpecular, ...(model.clearcoatSpecularDirect ? [model.clearcoatSpecularDirect] : [])] : [];
        const held = shines.map((s) => s.toVar('envGlint'));
        if (key) {
          const diff = builder.context.reflectedLight.directDiffuse;
          key.assign(diff);
          super.setupDirectLight(builder, lightNode, { ...data, lightColor });
          key.assign(max(diff.sub(key), 0));
        } else super.setupDirectLight(builder, lightNode, { ...data, lightColor });
        shines.forEach((s, i) => s.assign(mix(held[i], s, o.surface.glint)));
        return;
      }
      super.setupDirectLight(builder, lightNode, data);
    }

    override setupLights(builder: N, nodes: N[]) {
      if (cache && builder.context.lc) { cache.lights(builder, nodes); return; }
      if (webgpu) {
        buildLights(builder, nodes);
        super.setupLights(builder, NO_NODES);
      } else super.setupLights(builder, nodes);
      const c = builder.context, inside = c.envInside;
      if (!inside) return;
      if (c.envSmooth) c.ambientOcclusion.assign(mix(c.ambientOcclusion, 1, c.envSmooth));
      if (c.lightingModel?.replacesFill) return;
      const hooks = fx.length && !c.envOwnLight && c.lightingModel instanceof THREE.PhysicalLightingModel ? fx : NONE;
      for (const f of hooks) f.ambient?.(builder, c.lightingModel);
      If(inside.greaterThan(0), () => {
        c.irradiance.assign(mix(c.irradiance, room.light(normalWorld, positionWorld).mul(Math.PI), inside));
        if (c.lightingModel instanceof THREE.PhysicalLightingModel) {
          const refl = T.cameraWorldMatrix.transformDirection(T.reflect(T.positionViewDirection.negate(), T.normalView));
          c.radiance.assign(mix(c.radiance, room.light(refl, positionWorld, roughness.oneMinus()), inside));
        }
      });
      for (const f of hooks) f.ambientFinal?.(builder, c.lightingModel);
    }
  }

  const lighting = new THREE.Lighting() as N, getNode = lighting.getNode.bind(lighting);
  const mine = new EnvLights({ maxPointLights: 16, maxSpotLights: 8, maxDirectionalLights: 4 });
  const give = shareLightBuffer(mine);
  lighting.getNode = (s: THREE.Scene) => (s === scene ? mine : getNode(s));
  renderer.lighting = lighting;
  const shut = new EnvLights({}) as N, open = mine as N;
  shut.enclosed = true;
  shut._builtinLights = open._builtinLights; shut._dataNodes = open._dataNodes;
  shut.customCacheKey = () => ((DynamicLightsNode.prototype as N).customCacheKey.call(shut) ^ 0x5bd1e995) >>> 0;
  room.enclosed = { outside: mine, inside: shut };
}
