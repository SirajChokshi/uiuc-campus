import * as THREE from 'three/webgpu';
import type { Ctx } from '../../core/types.ts';
import { Atmosphere } from './atmosphere.ts';
import { takeParts } from './door-parts.ts';
import type { Host } from './features.ts';
import { fitInfeat } from './infeat.ts';
import { Ahead } from './inlight-ahead.ts';
import { offerMirror, tellIndoorSun, withdrawMirror } from './inlamps.ts';
import { Rest } from './inlight-rest.ts';
import { INDOOR_ORDER, loadFeatures, loadIndoorFeatures } from './load-features.ts';
import { makeCloudNoise } from './noise.ts';
import { Post } from './post.ts';
import { QUALITY, type Preset } from './quality.ts';
import { steadyPasses } from './rtt.ts';
import { installLighting, sideAlpha } from './shading.ts';
import { Sky } from './sky.ts';
import { makeSun } from './sun.ts';
import { T, Fn, type N } from './tsl.ts';



type Loaded = ReturnType<typeof loadFeatures>;

export const housing: { sun?: (p: N, other: () => N) => N; draw?: (groundY: number, post: () => void) => void; soon?: () => void } = {};

export interface Rig { q: Preset; atmo: Atmosphere; sky: Sky; sun: ReturnType<typeof makeSun>; fx: Loaded; post: Post; lighting: N; fog: N; envRT: THREE.CubeRenderTarget | null; envKey: number[]; bakedL: number }

export type Seed = (target: THREE.RenderTarget) => boolean;

const EARLY = ['homesun-sky', 'roomshome', 'homecast', 'homelamps'];

export const wantsInteriors = (ctx: Ctx) => ctx.config.params.get('inlight') !== 'off' && ctx.config.params.get('inside') !== 'off';

export function entersBuildings(ctx: Ctx) {
  const I: N = (ctx.services as N).interiors;
  if (!I || !wantsInteriors(ctx)) return false;
  return (globalThis as N).__inside?.on === true || (I.furnitureKinds?.length ?? 0) > 0 || (I.heroInteriors?.length ?? 0) > 0;
}

export function offerLater(env: N, build: () => void) {
  const shared = env.host.shared, early = loadIndoorFeatures(env.host, (n) => EARLY.includes(n));
  Object.defineProperty(shared, 'exposure', { configurable: true, enumerable: false, get: () => ({}), set(v) { Object.defineProperty(shared, 'exposure', { configurable: true, enumerable: true, writable: true, value: v }); } });
  tellIndoorSun(env); offerMirror(shared);
  env.shareRoomLight = (o: object, l: N) => { if (!l) return; build(); env.shareRoomLight?.(o, l); };
  return {
    early,
    end() {
      if (Object.getOwnPropertyDescriptor(shared, 'exposure')?.get) delete shared.exposure;
      env.shareRoomLight = undefined;
      withdrawMirror(shared);
    },
  };
}

function pairFog(r: N, scene: THREE.Scene, pairs: [N, N][]) {
  const M = r._nodes;
  if (typeof M?._createNodeBuilder !== 'function' || typeof M.getCacheKey !== 'function' || typeof M.getFogNode !== 'function') return;
  const fogs = new Map(pairs.map(([l, f]) => [l.getNode(scene), f]));
  const make = M._createNodeBuilder, key = M.getCacheKey, fogOf = M.getFogNode;
  let now: N = null;
  M._createNodeBuilder = function (ro: N, m: N) {
    const b = make.call(this, ro, m);
    if (ro.scene === scene && b.fogNode) b.fogNode = fogs.get(ro.lightsNode) ?? b.fogNode;
    return b;
  };
  M.getFogNode = function (s: N) { return now ?? fogOf.call(this, s); };
  M.getCacheKey = function (s: N, lights: N) {
    if (s !== scene) return key.call(this, s, lights);
    now = fogs.get(lights) ?? null;
    try { return key.call(this, s, lights); } finally { now = null; }
  };
}

export class IndoorRig {
  readonly rig: Rig;
  readonly ms: number;
  seed: Seed | null = null;
  readonly rest: Rest;
  readonly ahead: Ahead | null;
  private dry = false;

  prepare(still = false, slice?: number) {
    if (!this.ahead || this.ahead.over) return true;
    this.dry = true;
    try { return this.rest.watch(() => this.ahead!.step(still, slice)); } finally { this.dry = false; }
  }

  sleep() { if (this.ahead) this.ahead.over = true; this.rest.release(); this.rig.post.graph.S.release(); }
  wake() { this.rest.wake(); if (this.rig.sun.cascades) this.rig.sun.cascades.dirty = true; }
  draw() { this.rest.watch(() => this.rig.post.render()); }

  constructor(ctx: Ctx, host: Host, outdoor: Loaded, early: Loaded, o: { surface: N; own: N[] }) {
    const t0 = performance.now(), { renderer, scene, camera, config } = ctx, r: N = renderer;
    const q = QUALITY[config.quality] ?? QUALITY.high;
    const was = { lighting: r.lighting, preset: host.preset, atmo: host.atmo, sky: host.sky, sun: host.sun, post: host.post };
    const pre = takeParts(), atmo = pre?.atmo ?? new Atmosphere(), sky = pre?.sky ?? new Sky(host.noise, makeCloudNoise(ctx.rng('env.clouds'), 8), q.cloudDetail);
    const sun = pre?.sun ?? makeSun(renderer.shadowMap.enabled ? q.cascades : [], q.shadowSize);
    if (sun.cascades) sun.cascades.eager = config.capture;
    Object.assign(host, { preset: q, atmo, sky, sun });
    const outer = host.shared.sunVis;
    delete host.shared.sunVis;
    host.shared.seeded = true;
    const fx = loadIndoorFeatures(host, (n) => !EARLY.includes(n), early);
    const vis = host.shared.sunVis ?? (() => T.float(1));
    const all = [...fx.names.map((n, i) => [n, fx.features[i]] as const), ...outdoor.names.map((n, i) => [n, outdoor.features[i]] as const)].sort((a, b) => (INDOOR_ORDER[a[0]] ?? 0) - (INDOOR_ORDER[b[0]] ?? 0));
    fx.names = all.map((x) => x[0]); fx.features = all.map((x) => x[1]);
    const env: N = host.env;
    env.fx = fx;
    const fogs = fx.features.filter((f) => f.fog);
    const fog = sky.fogNode(host.room.mask(T.positionWorld), q.ao ? sideAlpha : undefined, fogs.length ? (b, c, src, inside) => fogs.reduce((acc: N, f) => f.fog!(b, acc, src, inside), c) : undefined);
    installLighting(renderer, scene, { lamps: host.lamps.node, sun: sun.light, side: !!q.ao, surface: o.surface, room: host.room, noise: host.noise, own: o.own, ripples: q.cloudDetail > 1, features: fx.features });
    const lighting = r.lighting;
    r.lighting = was.lighting;
    pairFog(r, scene, [[was.lighting, scene.fogNode], [lighting, fog]]);
    const lights = lighting.getNode(scene);
    const begin = r._beginPreCompile, end = r._finishPreCompile, target = () => this.rig?.post.graph.pass.renderTarget;
    let lent: N;
    if (typeof begin === 'function') {
      r._beginPreCompile = (st: N) => {
        const sky = this.rig?.envRT?.texture;
        if (lent === undefined && sky && st.renderTarget === target() && scene.environment !== sky) { lent = scene.environment; scene.environment = sky; }
        return begin.call(r, st);
      };
      r._finishPreCompile = () => { try { return end.call(r); } finally { if (lent !== undefined && !r._precompilationState) { scene.environment = lent; lent = undefined; } } };
    }
    housing.sun = (p, other) => Fn((b: N) => T.float(b.lightsNode === lights || b.scene !== scene ? vis(p) : other()))();
    steadyPasses();
    const post = (host.post = new Post(renderer, scene, camera, q, host.noise, fx.features, fx.needs));
    const pass = post.graph.pass, draw = pass.updateBefore.bind(pass), rest = (this.rest = new Rest(renderer));
    rest.add(pass.renderTarget);
    rest.add((sun.cascades as N)?.soft?.map.shadowMap);
    pass.updateBefore = (f: N) => {
      if (this.dry) return;
      pass._setupRenderTarget(renderer);
      renderer.getDrawingBufferSize(S); pass.setSize(S.x, S.y);
      r._textures.updateRenderTarget(pass.renderTarget);
      r._textures.get(pass.renderTarget).depthInitialized = true;
      pass.autoClear = !this.seed?.(pass.renderTarget);
      return rest.blind(() => draw(f));
    };
    fx.features.forEach((f, i) => { if (!outdoor.features.includes(f) && fx.names[i] !== 'shadows') f.start?.(); });
    Object.assign(host, { preset: was.preset, atmo: was.atmo, sky: was.sky, sun: was.sun, post: was.post });
    env.fx = outdoor; host.shared.sunVis = outer;
    this.rig = { q, atmo, sky, sun, fx, post, lighting, fog, envRT: null, envKey: [], bakedL: 1 };
    fitInfeat(host, this, housing, vis, () => this.ahead);
    this.ahead = config.capture ? null : Ahead.of(r, scene, camera, post, lighting, sun.light, was.sun.light);
    this.ahead?.watch(pass.renderTarget);
    if (this.ahead && host.shared.contactLayer?.all) this.ahead.riders = (walk) => host.shared.contactLayer.all(walk);
    const air = fx.features[fx.names.indexOf('volumetric')];
    if (this.ahead && air) this.ahead.extra = (f) => { air.solve?.(host.state); air.preRender?.(f); };
    this.ms = performance.now() - t0;
  }
}

const S = new THREE.Vector2();
