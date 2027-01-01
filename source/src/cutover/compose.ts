import * as THREE from 'three/webgpu';
import type { Ctx } from '../core/types.ts';
import type { Movers } from '../modules/render/slim.ts';
import { cut, type Any, type Engine } from './api.ts';
import { bind, draw, into, pass, uniform, type Pass } from './compose-gpu.ts';
import { outdoorAsked } from './compose-sun.ts';
import { EngineLight } from './compose-light.ts';
import { daycarGround, type DaycarGround } from './r-daycar-ground.ts';
import { linkEnv } from './envlink.ts';
import { mapcarNight } from './r-mapcar-night.ts';
import { underglowAfter } from './r-night-underglow.ts';
import { Bodies } from './compose-motion.ts';
import { BODIES, HEAD, SEED, SHARE, SOFT, solid } from './compose-wgsl.ts';
import { WMovers } from './wmovers.ts';
import { shadeFactor } from '../modules/render/slim-shade.ts';



interface Hook {
  enc: GPUCommandEncoder;
  flush(): void;
  color: GPUTextureView;
  depth: GPUTextureView;
  gbuf?: (GPUTextureView | null | undefined)[];
  motion?: GPUTextureView | null;
  width: number; height: number;
  frame: Any;
  view: Float32Array; proj: Float32Array; invViewProj: Float32Array;
  steady: Float32Array; previous: Float32Array;
}

const HDR: GPUTextureFormat = 'rgba16float';

class Composer {
  on = true;
  cast = true;
  readonly stats = { frames: 0, ms: 0, threeMs: 0, bodies: 0, gain: 0 };
  private ctx: Ctx;
  private r: Any;
  private dev: GPUDevice;
  private E: Any;
  private X: Any;
  private movers: Movers;
  private cs: Any;
  light: EngineLight;
  private bodies: Bodies;
  private U = new Float32Array((HEAD + BODIES * 7) * 4);
  private buf: GPUBuffer;
  grounding: DaycarGround | null = null;
  lean: WMovers | null = null;
  private cmp: GPUSampler;
  private P!: { share: Pass; seed: Pass; soft: Pass; solid: Pass };
  private kind = { gbuf: false, motion: false };
  private none: GPUTextureView;
  private T: Any = null;
  private sets = new Map<GPUTextureView, Any>();
  private shareFor: GPUTextureView | null = null;
  private shareGroup: GPUBindGroup | null = null;
  private shared = false;
  private ground = 0;
  private now = new THREE.Matrix4();
  private prev = new THREE.Matrix4();
  private view = new THREE.Matrix4();
  private m = new THREE.Matrix4();
  private toWorld = new THREE.Matrix4();
  private flip = new THREE.Matrix4().set(1, 0, 0, 0, 0, -1, 0, 1, 0, 0, 1, 0, 0, 0, 0, 1);
  private screen: GPUTexture | null = null;
  private screenView: GPUTextureView | null = null;

  constructor(ctx: Ctx, E: Any, env: Any) {
    this.ctx = ctx; this.r = ctx.renderer; this.E = E; this.movers = env.movers;
    this.X = E.app.shade?.ultra ?? E.app.renderer?.shade?.ultra;
    this.dev = E.app.device;
    this.cs = (outdoorAsked(ctx.config.params) ? env.outdoorSun ?? env.host.sun : env.host.sun).cascades;
    this.lean = WMovers.open(ctx.config.params, E, this.r, ctx.scene, this.movers.target, this.cs);
    this.light = new EngineLight(this.r, env, this.X);
    this.light.lean = !!this.lean?.vis;
    this.bodies = new Bodies(ctx);
    this.buf = uniform(this.dev, this.U.byteLength);
    this.cmp = this.dev.createSampler({ compare: 'less-equal', magFilter: 'linear', minFilter: 'linear' });
    this.none = this.dev.createTexture({ size: [1, 1, 2], format: 'depth32float', usage: 0x14 }).createView({ dimension: '2d-array' });
  }

  async open() {
    const S = this.E.app.shade;
    this.kind = { gbuf: !!S.slots?.[0], motion: !!this.X.motion?.tex };
    const d = this.dev, k = this.kind;
    const [share, seed, soft, sol] = await Promise.all([
      pass(d, 'compose.share', SHARE, ['r8unorm']),
      pass(d, 'compose.seed', SEED, [HDR], { format: this.movers.fit(1, 1).depth.format }),
      pass(d, 'compose.soft', SOFT, [HDR]),
      pass(d, 'compose.solid', solid(k.gbuf, k.motion), [HDR, ...(k.gbuf ? ['rgba8unorm' as const] : []), ...(k.motion ? ['rg16float' as const] : [])], { depthCompare: 'less' }),
      this.light.open(),
    ]);
    this.P = { share, seed, soft, solid: sol };
    this.grounding = await daycarGround(this.ctx, this.E, this.X, this.cs, { ...k, seed: this.movers.fit(1, 1).depth.format });
    if (this.lean) { await this.lean.build(k, this.grounding?.lent ?? null); if (this.grounding) this.grounding.lean = this.lean; }
    const O = this.movers.outside;
    if (this.E.app.world?.layers?.includes('u-furn')) O.hidden = new Set(['transit:stops']);
    O.sun = (p, n) => shadeFactor(this.light.vis(p, n));
    O.ambient = (b, m) => this.light.ambient(b, m);
    O.solve = (s) => this.light.solve(s);
    (this.ctx.services.env as Any).relight();
    this.stats.gain = +this.light.gain.toFixed(3);
    this.E.hook('opaque', (h: Hook) => this.opaque(h));
    this.E.hook('hdr', (h: Hook) => this.hdr(h));
    O.draw = (f) => {
      this.ground = f.groundY;
      const E = cut.engine ?? this.E, c = this.ctx.canvas, F = E.app.frame;
      if (F.width !== c.width || F.height !== c.height) E.resize(c.width, c.height);
      E.draw(this.target());
    };
  }

  private target(): GPUTextureView {
    const t: GPUTexture = this.r.backend.context.getCurrentTexture();
    if (t !== this.screen) { this.screen = t; this.screenView = t.createView(); }
    return this.screenView!;
  }

  private fit(h: Hook) {
    const w = h.width, ht = h.height;
    if (this.T && this.T.w === w && this.T.h === ht && this.T.depth === h.depth) return this.T;
    this.T?.share.destroy();
    const g = this.movers.fit(w, ht), color = g.color.createView(), depth = g.depth.createView();
    const share = this.dev.createTexture({ label: 'compose.share', size: [w, ht], format: 'r8unorm', usage: 0x14 });
    const sv = share.createView();
    this.sets.clear(); this.shareFor = null;
    return (this.T = {
      w, h: ht, depth: h.depth, color, z: depth, share, sv,
      shareDesc: { label: 'compose.share', colorAttachments: [into(sv, false)] },
      seedDesc: { label: 'compose.seed', colorAttachments: [into(color, false)], depthStencilAttachment: { view: depth, depthLoadOp: 'clear', depthClearValue: 1, depthStoreOp: 'store' } },
    });
  }

  private opaque(h: Hook) {
    this.shared = false;
    if (!this.on || !this.cast || !this.cs || this.grounding?.on) return;
    const T = this.fit(h);
    if (this.shareFor !== h.color) { this.shareFor = h.color; this.shareGroup = bind(this.dev, this.P.share, [h.color]); }
    draw(h.enc, this.P.share, this.shareGroup!, T.shareDesc);
    this.shared = true;
  }

  private set(h: Hook, T: Any) {
    const map: GPUTexture | undefined = this.cs?.shadowNode?.shadowMap ? this.r.backend.get(this.cs.shadowNode.shadowMap.depthTexture).texture : undefined;
    let s = this.sets.get(h.color);
    if (s && s.map === map) return s;
    const d = this.dev, g = this.kind.gbuf ? h.gbuf?.[0] : null, mv = this.kind.motion ? h.motion : null;
    const maps = map ? map.createView({ dimension: '2d-array' }) : this.none;
    s = {
      map,
      seed: bind(d, this.P.seed, [this.buf, h.color, h.depth]),
      soft: bind(d, this.P.soft, [this.buf, T.color, T.z, T.sv, maps, this.cmp]),
      solid: bind(d, this.P.solid, [this.buf, T.color, T.z]),
      softDesc: { label: 'compose.soft', colorAttachments: [into(h.color)] },
      solidDesc: { label: 'compose.solid', colorAttachments: [h.color, g, mv].filter(Boolean).map((v) => into(v!)), depthStencilAttachment: { view: h.depth, depthLoadOp: 'load', depthStoreOp: 'store' } },
      ok: (!this.kind.gbuf || !!g) && (!this.kind.motion || !!mv),
    };
    this.sets.set(h.color, s);
    return s;
  }

  private hdr(h: Hook) {
    if (!this.on) return;
    const t0 = performance.now(), T = this.fit(h), f = this.E.app.frame, U = this.U, cam = this.ctx.camera, gain = this.light.gain;
    U[64] = gain; U[65] = 1 / gain;
    this.dev.queue.writeBuffer(this.buf, 256, U, 64, 4);
    const e = cam.matrixWorld.elements, ahead = 24;
    this.light.follow(h.enc, e[12] - e[8] * ahead, this.ground, e[14] - e[10] * ahead);
    const s0 = this.set(h, T), seed = s0.seed, inside = !!this.lean?.is('seed');
    const press = s0.ok && this.grounding?.on && this.grounding.before(h, T) ? this.grounding : null;
    if (!press) this.grounding?.pressOff();
    if (this.lean) this.lean.afterSeed = press?.presser ?? null;
    if (!inside) { draw(h.enc, this.P.seed, seed, T.seedDesc); press?.presser.alone(h.enc); }
    h.flush();

    const P = cam.projectionMatrix, I = cam.projectionMatrixInverse;
    this.m.copy(P);
    P.fromArray(f.proj); I.copy(P).invert();
    this.view.fromArray(f.view); this.now.fromArray(h.steady); this.prev.fromArray(h.previous);
    this.toWorld.multiplyMatrices(P, this.view).invert().toArray(U, 0);
    const t1 = performance.now();
    try {
      if (this.lean?.state.on) this.lean.paint(() => this.movers.paint(true), inside ? { pass: this.P.seed, group: seed, desc: T.seedDesc } : null, f.view, f.proj);
      else this.movers.paint(true);
    } finally { P.copy(this.m); I.copy(P).invert(); }
    this.stats.threeMs += performance.now() - t1;

    const s = this.set(h, T);
    U.set(this.now.elements, 16);
    const up = this.E.app.up2;
    this.bodies.strides = !!up?.active && !!up.gait && !!up.state?.gait?.on;
    U[66] = this.stats.bodies = this.kind.motion ? this.bodies.fill(U, HEAD * 4, this.prev, this.view) : 0;
    if (U[66] && this.bodies.walker) up.gait(this.bodies.walker);
    U[67] = this.shared && s.map ? 1 : 0;
    U[68] = T.w; U[69] = T.h; U[70] = 1 / T.w; U[71] = 1 / T.h;
    U[72] = f.proj[10]; U[73] = f.proj[14];
    if (U[67]) {
      const cs = this.cs, L = this.X.L.sun;
      U[74] = cs.splits[0]; U[75] = cs.splits[1];
      U[76] = L[0]; U[77] = L[1]; U[78] = L[2]; U[79] = 1 / cs.mapSize.x;
      for (let i = 0; i < 2; i++) {
        this.m.multiplyMatrices(this.flip, cs.mats[i]).toArray(U, 32 + i * 16);
        const c = cs.cams[i], texel = cs.data[i].w;
        U[80 + i * 2] = (texel * 1.5) / (c.far - c.near); U[81 + i * 2] = texel;
      }
    }
    this.dev.queue.writeBuffer(this.buf, 0, U, 0, (HEAD + U[66] * 7) * 4);
    if (this.grounding?.on) { this.grounding.draw(h, T, s, this.buf, gain, this.cast); this.stats.frames++; this.stats.ms += performance.now() - t0; return; }
    draw(h.enc, this.P.soft, s.soft, s.softDesc);
    if (s.ok) draw(h.enc, this.P.solid, s.solid, s.solidDesc);
    this.stats.frames++; this.stats.ms += performance.now() - t0;
  }
}

export async function compose(ctx: Ctx, engine: Engine): Promise<void> {
  const E: Any = engine, env: Any = ctx.services.env;
  if (E.gl) return;
  if (env?.movers && typeof E.hook === 'function' && (E.app.shade ?? E.app.renderer?.shade)?.ultra) {
    const c = new Composer(ctx, E, env);
    await c.open();
    await underglowAfter(ctx, E, c, env.movers);
    cut.notes.compose = c.stats;
    (globalThis as Any).__compose = c;
    linkEnv(ctx, engine);
    await mapcarNight(ctx, c);
    return;
  }
  linkEnv(ctx, engine);
  const be: Any = (ctx.renderer as Any).backend;
  ctx.render = () => (cut.engine ?? engine).draw(E.screen?.() ?? be.context.getCurrentTexture().createView());
}
