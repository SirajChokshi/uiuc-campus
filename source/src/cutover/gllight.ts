import * as THREE from 'three/webgpu';
import type { Ctx } from '../core/types.ts';
import { recordSurface } from '../modules/render/features.ts';
import { glint } from '../modules/render/glint.ts';
import { cullLikeGame } from '../modules/render/slim.ts';
import { T, Fn, If, float, vec3, vec4, type N } from '../modules/render/tsl.ts';
import { cut, type Any } from './api.ts';
import { PASS, SLOT, type GlCore, type GlDraw, type GlFragment, type GlLight, type GlSurface } from './gl-api.ts';
import { LampTiles, LOOK, NightTable, PER_ROW, landmarkAt, occupancyAt, readNight, smooth, type Get } from './gllight-data.ts';
import { LIGHT, MOVING, PART, U, entry, library, steps } from './gllight-glsl.ts';
import { CELL, COVER, GRID, LAMP_AT, LAMP_TEXELS, LAMP_W, MOST, Lamps, table, upload } from './gllight-lamps.ts';
import { SceneryShadow, castRoot, type ShadowPlan } from './gllight-shadow.ts';



interface Plan { shadow: ShadowPlan | null; perCell: number; moving: number; cheap: boolean }
const PLANS: Record<string, Plan> = {
  low: { shadow: null, perCell: 3, moving: 3, cheap: true },
  medium: { shadow: { size: 1536, radii: [40, 160], taps: 2 }, perCell: 4, moving: 5, cheap: false },
  high: { shadow: { size: 2048, radii: [40, 200], taps: 4 }, perCell: 4, moving: 8, cheap: false },
  ultra: { shadow: { size: 2048, radii: [40, 220], taps: 4 }, perCell: 4, moving: 8, cheap: false },
};

const lum = (c: ArrayLike<number>) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
const ROWS = U.moving + MOVING * 3, NIGHT = ROWS + LAMP_TEXELS;

export class SceneryLight {
  readonly stats: Any = { frames: 0, ms: 0 };
  readonly tune = { fill: 1, bounce: 0.5, knee: 2.5, glow: 1, lamps: 1 };
  readonly hooks: GlLight;
  readonly night: NightTable;
  shadow: SceneryShadow | null = null;
  lamps: Lamps | null = null;
  private gl: GlCore;
  private ctx: Ctx;
  private env: Any = null;
  private plan: Plan;
  private tiles: LampTiles | null;
  private hiding: Any = null;
  private S = new Float32Array(ROWS * 4);
  private tabNode: N;
  private fns: Record<string, N> | null = null;
  private own: THREE.DataTexture | null = null;
  private send: (from: number, n: number) => void = () => {};
  private occ = [1, 1, 1, 1];
  private driven = [NaN, NaN];
  private dead = false;
  private side: N = T.property('float', 'glSide');
  private win: N = T.varyingProperty('vec4', 'vGlWin');
  private dir = new THREE.Vector3(0, 1, 0);
  private undo: (() => void)[] = [];

  static async open(gl: GlCore) {
    const get: Get = (p) => gl.get(p).catch(() => null);
    const t0 = performance.now();
    const [tiles, input] = await Promise.all([LampTiles.open(get).catch((e) => { console.warn('[gllight] lamps', e); return null; }), readNight(gl.layers, get)]);
    const L = new SceneryLight(gl, new NightTable(input), tiles);
    L.stats.loadMs = Math.round(performance.now() - t0);
    return L;
  }

  private constructor(gl: GlCore, night: NightTable, tiles: LampTiles | null) {
    this.gl = gl; this.ctx = gl.ctx; this.night = night; this.tiles = tiles;
    const q = gl.query, plan = (this.plan = { ...(PLANS[gl.config.tier] ?? PLANS.high) });
    if (!gl.config.shadows) plan.shadow = null; else plan.shadow ??= { size: 1024, radii: [80], taps: 1 };
    this.lend(gl.layers);
    Object.assign(this.stats, { night: night.stats });
    cut.notes.gllight = this.stats;
    gl.shared.gllight = this;
    (globalThis as Any).__gllight = this;
    this.hooks = {
      side: NIGHT + night.data.length / 4,
      vertex: (v) => { if (!v.shadow) this.win.assign(this.place().entry(this.tabNode, v.id, v.extra, v.rawUv)); },
      material: (d, f, s, base) => this.material(d, f, s, base),
      gameShadows: false,
      changed: (lo, hi) => this.shadow?.invalidate(lo, hi),
    };
    this.await();
  }

  private place() {
    if (this.fns) return this.fns;
    const { gl, night, plan } = this, n = NIGHT + night.data.length / 4, side = gl.table.side?.('light');
    let data: Float32Array, at = 0, stride = LAMP_W, tex: THREE.Texture;
    if (side) {
      ({ data, at, stride } = side); tex = gl.table.texture;
      this.send = (from, k) => { side.touch(from, k); gl.table.flush?.(); };
    } else {
      const rows = Math.ceil(n / LAMP_W);
      data = new Float32Array(rows * LAMP_W * 4);
      const t = (this.own = table(data, LAMP_W, rows, 'gllight.table')); tex = t;
      this.send = () => upload(this.ctx.renderer, t);
    }
    this.tabNode = T.texture(tex);
    this.store = data;
    this.sendNight(); this.sendLamps();
    const L = { stride, state: at, lamps: at + ROWS, night: at + NIGHT }, ranges = night.ranges;
    const lib = T.glsl(library({ perRow: PER_ROW, room: LOOK.room, cheap: plan.cheap, ranges, at: L }));
    const body = T.glsl(steps(GRID, CELL, COVER, plan.perCell, LAMP_AT, MOST, L.lamps), [lib]);
    return (this.fns = { entry: T.glslFn(entry(ranges, L), [lib]), light: T.glslFn(LIGHT, [body]), part: T.glslFn(PART, [lib]) });
  }
  private store: Float32Array | null = null;
  private copy(from: number, d: Float32Array) {
    if (!this.store) return;
    this.store.set(d, from * 4);
    this.send(from, d.length / 4);
  }
  private sendNight() { this.copy(NIGHT, this.night.data); }
  private sendLamps() { if (this.lamps) this.copy(ROWS, this.lamps.data); }

  private lend(layers: Any[]) {
    const extra = new Map<number, Map<number, number[]>>();
    for (const [li, i, t] of this.night.masks) {
      const L = layers[li], m = L.materials[i], tex = { ...m.tex };
      if (tex.emissive >= 0 || (m.emissive && Math.max(...m.emissive) > 0)) continue;
      const from = tex.color ?? tex.normal ?? tex.orm;
      tex.emissive = t; m.tex = tex;
      if (from >= 0) { const M = extra.get(li) ?? extra.set(li, new Map()).get(li)!; (M.get(from) ?? M.set(from, []).get(from)!).push(t); }
    }
    for (const [li, M] of extra) for (const c of (layers[li].cells ?? []) as Any[]) {
      if (!c.tex) continue;
      const add = (c.tex as number[]).flatMap((t) => M.get(t) ?? []);
      if (add.length) c.tex = [...new Set([...c.tex, ...add])];
    }
  }

  private await() {
    const S: Any = this.ctx.services;
    if (S.env) { this.bind(); return; }
    if (!Object.isExtensible(S) || Object.getOwnPropertyDescriptor(S, 'env')) return;
    let held: Any;
    Object.defineProperty(S, 'env', { configurable: true, enumerable: false, get: () => held, set: (v) => {
      held = v;
      Object.defineProperty(S, 'env', { configurable: true, enumerable: true, writable: true, value: v });
      this.bind();
    } });
    this.undo.push(() => { if (Object.getOwnPropertyDescriptor(S, 'env')?.get) delete S.env; });
  }

  watch(H: Any) {
    this.hiding = H; if (H) this.lamps?.watch(H);
    this.night.fit(this.gl.materials, (m) => (m.src.tex?.emissive ?? -1) >= 0);
    this.place(); this.sendNight();
    this.undo.push(this.gl.store.watch((p) => {
      if (p.model >= 0 || !p.nClusters) this.shadow?.invalidate(); else this.shadow?.invalidate(p.lo, p.hi);
    }));
  }

  bind() {
    const env: Any = this.ctx.services.env;
    if (this.env || this.dead || !env?.host?.sun || env.movers) return !!this.env;
    this.env = env;
    try { this.join(env); } catch (e) { this.dispose(); this.env = null; this.stats.error = String(e); console.warn('[gllight] off:', e); this.gl.rebuild?.(); }
    return !!this.env;
  }

  private join(env: Any) {
    const r: Any = this.ctx.renderer, scene = this.ctx.scene, gl = this.gl;
    const pipe = r.drawingPipeline;
    if (pipe && !pipe.gllight) { cullLikeGame(r, scene); pipe.gllight = true; }
    this.lamps = new Lamps(this.ctx, env, this.plan.moving, () => this.sendLamps());
    this.sendLamps();
    this.lamps.setTiles(this.tiles);
    if (this.hiding) this.lamps.watch(this.hiding);
    void this.lamps.follow(gl.frame.eye[0], gl.frame.eye[2]);
    if (this.plan.shadow) {
      const draw = castRoot(this.ctx.renderer, scene, gl.meshes);
      this.shadow = new SceneryShadow(this.ctx.renderer, this.plan.shadow, (v) => gl.casters(v.camera, () => draw(v), { minRadius: v.minRadius }));
    }
    Object.assign(this.stats, { lamps: this.lamps.stats, shadow: this.shadow?.stats ?? null });

    const lights = r.lighting?.getNode?.(scene), sun = env.host.sun.light, sh = this.shadow;
    if (lights?.setupDirectLight && sh) {
      const was = lights.setupDirectLight;
      lights.setupDirectLight = (b: N, node: N, data: N) => {
        if (node.light === sun && !b.context.glModel && b.object?.receiveShadow !== false) data = { ...data, lightColor: data.lightColor.mul(sh.vis(T.positionWorld, T.normalWorldGeometry, 2)) };
        return was.call(lights, b, node, data);
      };
      this.undo.push(() => { lights.setupDirectLight = was; });
      const S = env.host.shared, outer = S.sunVis;
      S.sunVis = (p: N) => (typeof outer === 'function' ? T.min(outer(p), sh.at(p)) : sh.at(p));
      this.undo.push(() => { if (outer) S.sunVis = outer; else delete S.sunVis; });
    }
    if (env.host.preset.ao && (scene as N).fogNode) {
      const was = (scene as N).fogNode, side = this.side;
      const mine = Fn((b: N) => (b.material?.userData?.gllight && !b.material.transparent ? vec4(vec4(was).rgb, T.saturate(side).oneMinus()) : was))();
      (scene as N).fogNode = mine;
      this.undo.push(() => { if ((scene as N).fogNode === mine) (scene as N).fogNode = was; });
    }
    const fx = env.fx?.features, hook = { preRender: (f: Any) => { try { this.frame(f); } catch (e) { this.fail(e); } } };
    if (fx) { fx.push(hook); this.undo.push(() => { const i = fx.indexOf(hook); if (i >= 0) fx.splice(i, 1); }); }
  }

  private fail(e: unknown) { if (!this.stats.error) { this.stats.error = String(e); this.gl.fail(e); } }

  private put(row: number, a: number, b: number, c: number, d = 0) { const o = row * 4, S = this.S; S[o] = a; S[o + 1] = b; S[o + 2] = c; S[o + 3] = d; }
  private put3(row: number, v: THREE.Vector3, d = 0) { this.put(row, v.x, v.y, v.z, d); }

  private frame(f: Any) {
    const t0 = performance.now(), env = this.env, H = env.host, st = H.state, u = H.sky.u, L: THREE.DirectionalLight = H.sun.light, w = st.weather;
    const cam = this.ctx.camera as THREE.PerspectiveCamera, e = cam.matrixWorld.elements, now = !!f.snap || !!this.ctx.config.capture;
    const night: number = st.night, flash: number = env.bolt?.flash ?? 0, clock = this.ctx.time % 600;
    const I = L.intensity, key = [L.color.r * I, L.color.g * I, L.color.b * I];
    this.dir.copy(L.position).normalize();
    this.put(U.key, key[0], key[1], key[2], glint(w.sun, flash));
    this.put3(U.keyDir, this.dir, H.sun.strength.value);
    this.put3(U.sky, env.uniforms.ambientColor.value, Math.min(this.ctx.scene.environmentIntensity, 1.5));
    this.put(U.ground, st.ground[0], st.ground[1], st.ground[2], f.groundY);
    this.put3(U.fog, u.fogColor.value, u.fogDensity.value);
    this.put3(U.fogSun, u.fogSun.value, u.fogHeight.value);
    const pixel = 2 / (cam.projectionMatrix.elements[5] * Math.max(f.height, 1));
    this.put(U.air, u.fogBase.value, u.fogStart.value, w.sun, pixel);
    this.put(U.wet, env.wetness, env.rain, env.snow ?? 0, clock);
    this.put3(U.sunDir, env.sunDirection, night);

    const A = H.atmo, g = u.skyGain.value.x, veil = u.veilAmount.value, V = u.veil.value;
    const sky = (a: number[], n: THREE.Vector3, i: number, k: number) => (a[i] * g + n.getComponent(i)) * (1 - veil) + V.getComponent(i) * k * veil;
    const F = u.fogColor.value, zen = [0, 1, 2].map((i) => sky(A.zenith, u.nightZenith.value, i, 1.15)), hor = [0, 1, 2].map((i) => sky(A.horizon, u.nightHorizon.value, i, 0.85));
    const zk = Math.min(4, Math.max(0.25, lum([F.x, F.y, F.z]) / Math.max(lum(hor), 1e-5)));
    this.put(U.horizon, F.x, F.y, F.z, 0.3);
    this.put(U.zenith, zen[0] * zk, zen[1] * zk, zen[2] * zk, 0);

    const o = occupancyAt(st.hour, this.occ);
    this.put(U.occ, o[0], o[1], o[2], o[3]);
    this.put(U.night, night, landmarkAt(st.hour), this.tune.glow, clock);
    this.put(U.tune, this.tune.fill, (H.sky.shading ? 0.4 : 1) * this.tune.bounce * Math.max(this.dir.y, 0.1), this.tune.knee, env.surf?.gloss?.value ? 1 : 0);
    if (night > 0.001 && !(Math.abs(this.driven[0] - st.hour) < (now ? 0.001 : 0.05) && Math.abs(this.driven[1] - night) < (now ? 0.001 : 0.02) && (night < 1 || this.driven[1] === 1))) {
      this.night.drive(st.hour, night); this.sendNight(); this.driven[0] = st.hour; this.driven[1] = night;
    }

    const lamps = this.lamps!;
    void lamps.follow(e[12], e[14]);
    lamps.gain = this.tune.lamps;
    const haze = Math.max(smooth(0.001, 0.006, w.fog), smooth(0.05, 0.5, w.rain), smooth(0.05, 0.6, w.snow));
    lamps.update(this.S, e[12], e[14], f.dt, now, night, haze, pixel, w.fog);
    this.copy(0, this.S);

    if (this.shadow) {
      this.shadow.strength.value = H.sun.strength.value;
      if (lum(key) > 0.01 && this.gl.root.parent && this.gl.root.visible) this.shadow.update(cam, this.dir, f.groundY, f.dt, now);
    }
    this.stats.frames++; this.stats.ms += performance.now() - t0;
  }

  private material(d: GlDraw, f: GlFragment, s: GlSurface, base: () => THREE.MeshStandardNodeMaterial): THREE.Material {
    const m: N = base();
    if (this.dead) return m;
    if (this.gl.shared.glshade) this.gl.shared.glshade.honoured = true;
    m.userData.gllight = true; m.userData.ownLight = true; m.userData.weather = false;
    m.emissiveNode = null; m.aoNode = null; m.metalnessNode = null;
    m.setupLightingModel = () => (this.bind() ? this.model(d, f, s) : new (THREE as N).PhysicalLightingModel());
    return m;
  }

  private model(d: GlDraw, f: GlFragment, s: GlSurface): N {
    const self = this, F = this.place(), H = this.env.host, st = this.tabNode, noise = T.texture(H.noise);
    const lamps = this.tabNode, sun = H.sun.light;
    const shelter = H.shared.shelter, pool = H.lamps.node, dark = H.env.uniforms.night;
    const blend = d.pass === PASS.blend, gbuf = !!this.env.fx?.needs?.size;
    class Model extends (THREE as N).LightingModel {
      start(b: N) {
        const c = b.context;
        c.glModel = true;
        const P = vec3(f.pos).toVar(), Nn = vec3(s.n).toVar(), G = vec3(d.pass === PASS.opaque ? f.n : T.select(s.foliage.greaterThan(0.5), f.n, f.n.mul(T.faceDirection))).toVar();
        const alb = vec3(s.albedo).toVar(), emis = vec3(s.emissive).toVar(), mat = vec3(s.rough, s.metal, s.ao).toVar();
        const win = vec4(self.win).toVar();
        const given = vec4(s.glass, s.wet, s.foliage, s.sun).toVar();
        const texel = vec3(f.tex(SLOT.color).rgb).toVar(), mask = vec3(0).toVar();
        If(dark.greaterThan(0.001).and(win.z.greaterThan(0.5)).and(f.has(SLOT.emissive)), () => { mask.assign(f.tex(SLOT.emissive).rgb); });
        const open = shelter?.cover ? float(shelter.cover(P.add(G.mul(0.5)))).oneMinus().toVar() : float(1);
        c.glN = Nn; c.glLeaf = given.z; c.glKey = vec3(0).toVar(); c.glOther = vec3(0).toVar();
        const M = s.more ?? {}, more = M.wrap ? vec4(M.wrap, M.fill, M.spec, 1).toVar() : vec4(0, 1, 1, 0);
        const at = M.lift && self.shadow ? P.add(self.shadow.toLight.mul(M.lift)) : P;
        c.glVis = self.shadow ? float(self.shadow.vis(at, G, blend ? 1 : undefined, T.dot(Nn, self.shadow.toLight).greaterThan(0).or(given.z.greaterThan(0)).or(more.x.greaterThan(0.5)))).toVar() : float(1);
        const nodes = b.lightsNode.getLightNodes(b).filter((l: N) => l !== pool);
        const env = nodes.some((l: N) => l.type === 'EnvironmentNode' || l.constructor?.type === 'EnvironmentNode');
        b.lightsNode.setupLights(b, nodes);
        const out = vec4(F.light(st, self.tabNode, noise, lamps, P, Nn, G, T.cameraPosition, alb, emis, mat, win, given, texel, mask, open, c.glKey, c.glOther, c.irradiance, c.radiance, float(env ? 1 : 0), more)).toVar();
        const part = (k: number) => vec4(F.part(float(k), out)).toVar();
        const R = c.reflectedLight, I = part(0), Rf = part(1), Sp = part(2), E = part(3);
        R.directDiffuse.assign(out.rgb); R.indirectDiffuse.assign(I.rgb); R.indirectSpecular.assign(Rf.rgb); R.directSpecular.assign(Sp.rgb.add(E.rgb));
        self.side.assign(out.a.mul(T.exp(T.positionView.z.mul(H.sky.u.fogDensity))));
        if (gbuf && !blend) {
          const A = part(4);
          T.roughness.assign(Sp.a); T.metalness.assign(E.a); T.diffuseColor.assign(vec4(A.rgb, T.diffuseColor.a));
          const code = T.floor(T.saturate(I.a).mul(63).add(0.5)).add(T.step(0.5, Rf.a).mul(128));
          c.envWritten = code.div(2048).oneMinus(); c.envOwnLight = false;
          recordSurface(b);
        }
      }
      direct(l: N, b: N) {
        const c = b.context;
        if (l.lightNode?.light === sun) c.glKey.assign(vec3(l.lightColor).mul(c.glVis));
        else {
          const nl = T.dot(c.glN, T.cameraWorldMatrix.transformDirection(l.lightDirection));
          c.glOther.addAssign(vec3(l.lightColor).mul(T.mix(T.saturate(nl), T.saturate(nl.add(0.45).div(1.45)), c.glLeaf)));
        }
      }
    }
    return new Model();
  }

  dispose() {
    this.dead = true;
    for (const f of this.undo.reverse()) f();
    this.undo = [];
    this.lamps?.dispose(); this.shadow?.dispose(); this.own?.dispose();
    if ((globalThis as Any).__gllight === this) delete (globalThis as Any).__gllight;
  }
}
