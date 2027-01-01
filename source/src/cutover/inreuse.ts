
import * as THREE from 'three/webgpu';
import type { Ctx } from '../core/types.ts';
import { cut, type Any } from './api.ts';
import { bind, draw as paint, into, pass, type Pass } from './inlight-gpu.ts';
import { seedWGSL } from './inlight-wgsl.ts';
import { Changes, cleared, crossing } from './inreuse-beside.ts';
import { Cars } from './inreuse-cars.ts';
import { Cover } from './inreuse-cover.ts';
import { alignCascades } from './inreuse-even.ts';
import { Exits } from './inreuse-exit.ts';
import { Plan, Pose, type Why } from './inreuse-plan.ts';
import { BODIES, BODY, HEAD, reuseWGSL } from './inreuse-wgsl.ts';

const NAMES = ['output', 'normal', 'albedo', 'indirect'];
const SIZE = (HEAD + BODIES * BODY) * 4;

export interface Folded { wgsl(gbuf: boolean, albedo: boolean): string; matte(): number }

const M = new THREE.Matrix4(), M2 = new THREE.Matrix4(), scale = new THREE.Vector3(), ahead = new THREE.Vector3();

function project(out: THREE.Matrix4, tx: number, ty: number, like: ArrayLike<number>) {
  return out.set(1 / tx, 0, 0, 0, 0, 1 / ty, 0, 0, 0, 0, like[10], like[14], 0, 0, -1, 0);
}

export class Reuse {
  on = true;
  readonly plan = new Plan();
  readonly tune = this.plan.tune;
  sharp = 0.15;
  readonly look = { kernel: 0.85, most: 0.25, even: 1, later: 0.06 };
  readonly stats = { drawn: 0, reused: 0, still: 0, cars: 0, widened: 0, cleared: 0, aside: 0, shifted: 0, swept: 0, eased: 0, why: {} as Record<string, number> };
  spread = true;
  sweep = true;
  easing = true;
  private exits: Exits;
  private changes = new Changes();
  private cover: Cover | null = null;
  private sweeping = false;
  private swept = false;
  force: '' | 'draw' | 'reuse' = '';
  private ctx: Ctx;
  private I: Any;
  private E: Any;
  private dev: GPUDevice;
  private folded: Folded | null;
  private plain: Pass;
  private fold: Pass | null;
  private buf: GPUBuffer;
  private own: GPUBuffer;
  private U = new Float32Array(SIZE);
  private S = new Float32Array(44);
  private lin: GPUSampler;
  private cars = new Cars();
  private now = new Pose();
  private view = new THREE.Matrix4();
  private was = new THREE.Matrix4();
  private proj = new Float32Array(16);
  private kept: Any = null;
  private raw: GPUTextureView | null = null;
  private wasFolded = false;
  private key: Any[] = [];
  private hour = 0;
  private clock = 0;
  private frame = -1;
  private mode: 'off' | 'draw' | 'reuse' = 'off';
  private got = false;
  private held: { q: THREE.Quaternion; zoom: number } | null = null;
  private q0 = new THREE.Quaternion();
  private groups = new Map<GPUTextureView, GPUBindGroup>();
  private bound: Any[] = [];
  private desc: GPURenderPassDescriptor | null = null;
  every = 2;
  rest = 2;
  private warped = false;
  private cutting: (() => Promise<void>) | null = null;
  private cutPlain: Pass | null = null;
  private pits: Any = null;
  private pitBuf: GPUBuffer | null = null;
  private pitOf: Any = null;
  private even = false;
  private lens: Pose | null = null;
  private inner: ((t: Any) => boolean) | null = null;
  private outer = (t: Any) => (this.mode !== 'off' && this.warped && this.I.hook && this.seed(t)) || this.inner!(t);

  static async attach(ctx: Ctx, I: Any, folded: Folded | null, pits?: (names: string[], gbuf: boolean) => string): Promise<Reuse | null> {
    const E = cut.engine as Any, app = E?.app, S = app?.shade;
    if (!I || !S || typeof I.late !== 'function' || typeof I.opaque !== 'function' || typeof I.seed !== 'function' || !I.mine?.late || !(I.U instanceof Float32Array) || !I.empty) return null;
    const t = ctx.services.env as Any, depth: GPUTextureFormat | undefined = I.r.backend.get(t.movers.target.depthTexture)?.texture?.format ?? t.movers.fit(1, 1).depth?.format;
    if (!depth) return null;
    const g = !!S.slots?.[0], a = !!S.slots?.[1], out = NAMES.map((n): GPUTextureFormat => (n === 'albedo' ? 'rgba8unorm' : 'rgba16float'));
    try {
      const [plain, fold] = await Promise.all([
        pass(I.dev, 'inreuse.seed', reuseWGSL(seedWGSL(NAMES, g, a)), out, depth),
        folded ? pass(I.dev, 'inreuse.fold', reuseWGSL(folded.wgsl(g, a)), out, depth) : null,
      ]);
      const R = new Reuse(ctx, I, E, plain, fold, folded);
      if (pits) {
        R.cutting = async () => {
          try { R.cutPlain = await pass(I.dev, 'inreuse.seed.cut', reuseWGSL(seedWGSL(NAMES, g, a), pits(NAMES, g)), out, depth); } catch (e) { console.warn('[inreuse] no reuse while ground is cleared', e); }
        };
      }
      return R;
    } catch (e) { console.warn('[inreuse] drawing the street every frame', e); return null; }
  }

  private constructor(ctx: Ctx, I: Any, E: Any, plain: Pass, fold: Pass | null, folded: Folded | null) {
    this.ctx = ctx; this.exits = new Exits(ctx); this.I = I; this.E = E; this.dev = I.dev; this.plain = plain; this.fold = fold; this.folded = folded;
    this.buf = this.dev.createBuffer({ label: 'inreuse', size: SIZE * 4, usage: 0x48 });
    this.own = this.dev.createBuffer({ label: 'inreuse.seed', size: 176, usage: 0x48 });
    this.lin = this.dev.createSampler({ magFilter: 'linear', minFilter: 'linear' });
    const self = this, draw = E.draw, late = I.late, opaque = I.opaque;
    this.every = this.tune.every; this.rest = this.tune.rest;
    E.draw = function (target: GPUTextureView) {
      if (!I.mine || E.app.solo !== I.mine) { self.plan.valid = false; return draw.call(E, target); }
      self.frameOf(draw, target);
    };
    const R = E.app.renderer, frame = R.frame;
    R.frame = function (enc: Any, f: Any, ...more: Any[]) {
      const K = self.lens;
      if (!K) return frame.call(this, enc, f, ...more);
      self.lens = null;
      const P = f.proj, p0 = P[0], p5 = P[5];
      const put = (x: number, y: number) => { P[0] = x; P[5] = y; M2.fromArray(P).multiply(M.fromArray(f.view)); M2.toArray(f.viewProj); M2.invert().toArray(f.invViewProj); };
      put(1 / K.tx, 1 / K.ty);
      try { return frame.call(this, enc, f, ...more); } finally { put(p0, p5); }
    };
    if (Cover.knows(I.mask) && typeof I.mine.begin === 'function') {
      const cover = (this.cover = new Cover(I.mask)), begin = I.mine.begin;
      I.mine.begin = function (h: Any) {
        begin(h);
        if (self.sweeping) self.swept = cover.sweep(h, ahead);
      };
      const free = I.mask.free;
      if (typeof free === 'function') I.mask.free = () => { cover.free(); free.call(I.mask); };
      void cover.ready;
    }
    I.opaque = function (h: Any) { self.raw = h.color; return opaque.call(I, h); };
    I.late = function (h: Any) { if (self.mode === 'draw') self.keep(h); self.release(); return late.call(I, h); };
    for (const e of ['interior:enter', 'interior:exit', 'interior:floor', 'player:teleport'] as const) ctx.events.on(e as Any, () => { this.drop(); this.exits.reset(); });
  }

  get ease() { return this.plan.look; }

  drop() { this.cover?.forget(); this.plan.drop(); this.kept = null; this.groups.clear(); this.bound = []; this.cars.clear(); this.desc = this.raw = null; this.key = []; this.pitBuf?.destroy(); this.pitBuf = this.pitOf = null; }

  private count(why: Why | string) { this.stats.why[why] = (this.stats.why[why] ?? 0) + 1; }

  private frameOf(draw: (t: GPUTextureView) => void, target: GPUTextureView) {
    const I = this.I, ctx = this.ctx, cam = ctx.camera as THREE.PerspectiveCamera, S: Any = ctx.services;
    const gap = I.stats.frames - this.frame;
    this.frame = I.stats.frames;
    this.pits = this.on && !(this.fold && (globalThis as Any).__inroom?.on?.handoff) ? cleared() : null;
    if (this.pits && this.cutting) { const make = this.cutting; this.cutting = null; void make(); }
    if (!this.on || crossing(S.env) || cam.parent || S.portals?.active || (this.pits && !this.cutPlain)) {
      if (this.on) this.stats.aside++;
      this.plan.valid = false;
      draw.call(this.E, target);
      return;
    }
    if (gap > 1) this.plan.drop(gap > 8 ? this.tune.settle : 1);
    const dt = Math.max(0, ctx.time - this.clock);
    this.clock = ctx.time;
    cam.updateMatrixWorld();
    cam.matrixWorld.decompose(this.now.at, this.now.q, scale);
    this.now.ty = Math.tan((cam.getEffectiveFOV() * Math.PI) / 360);
    this.now.tx = this.now.ty * (ctx.canvas.width / ctx.canvas.height);
    const again = dt === 0 && !this.force && !!this.kept && this.plan.repeats(this.now) && !this.changed() && this.E.app.frame.n === this.kept.n;
    if (!again) {
      this.plan.follow(this.now, dt);
      if (this.easing) {
        this.plan.look = this.force ? 1 : this.exits.step(Math.min(dt, 0.25));
        this.plan.ease = this.force ? 1 : this.exits.rate;
      } else this.plan.look = this.plan.ease;
    }

    let why: string | null = again ? null : this.plan.judge();
    if (this.kept && this.changed()) { this.plan.drop(this.tune.settle); why = 'changed'; }
    else if (this.kept && this.E.app.frame.n !== this.kept.n) { this.plan.valid = false; why = 'first'; }
    if (!why && !again && this.plan.ease <= 0) why = 'exit';
    if (!why && !this.cars.holds()) why = 'cars';
    if (this.force && this.kept) why = this.force === 'draw' ? 'forced' : null;
    else if (this.force === 'draw') why = 'forced';

    const rig = I.rig, inner = rig?.seed;
    if (typeof inner !== 'function') { this.plan.valid = false; draw.call(this.E, target); return; }
    this.inner = inner; rig.seed = this.outer;
    try {
      if (this.spread && why && this.plan.span > 0 && alignCascades(S.env?.sun?.cascades, this.plan.span + 1, false)) this.stats.shifted++;
      if (!why && this.kept) { this.reuse(again); return; }
      this.count(why ?? 'first');
      this.redraw(draw, target);
    } finally {
      if (rig.seed === this.outer) rig.seed = inner;
      this.inner = null;
      this.release(); this.mode = 'off'; this.warped = false;
    }
  }

  private changed() {
    const I = this.I, E = this.E, env: Any = this.ctx.services.env, k = this.key;
    const hour = env.time ?? 0, jump = Math.abs((((hour - this.hour) % 24) + 36) % 24 - 12) > 0.05;
    return jump || !!env.fast || (env.flash ?? 0) > 0.01 || !!E.app.roam?.cut || k[0] !== I.cells || k[1] !== (E.hiding?.version ?? 0)
      || k[2] !== E.app.shade.ultra?.targets?.() || k[3] !== this.ctx.canvas.width || k[4] !== this.ctx.canvas.height || k[5] !== env.weather || k[6] !== this.changes.now(E.app);
  }

  private redraw(draw: (t: GPUTextureView) => void, target: GPUTextureView) {
    const cam = this.ctx.camera as THREE.PerspectiveCamera, env: Any = this.ctx.services.env, I = this.I, E = this.E;
    const w = env.model?.now;
    this.tune.every = (w?.rain ?? 0) > 0.05 || (w?.snow ?? 0) > 0.05 ? Math.min(this.every, 2) : this.every;
    this.tune.rest = this.tune.every < this.every ? this.tune.every : Math.max(this.every, this.rest);
    const K = this.plan.aim();
    const bent = this.plan.widened > 0 || K.q.angleTo(this.now.q) > 1e-6;
    this.warped = bent || (this.plan.moving && this.look.even > 0);
    this.even = this.plan.moving && this.look.even > 0;
    if (bent) {
      this.held = { q: this.q0.copy(cam.quaternion), zoom: cam.zoom };
      cam.quaternion.copy(K.q);
      this.lens = K;
      cam.updateMatrixWorld();
    }
    this.mode = 'draw'; this.got = false; this.raw = null; this.kept = null;
    const before = I.stats.street ?? 0, mask = I.mask, rows = mask?.T?.rows, field = typeof mask?.edge === 'number' ? 'edge' : 'margin', margin = mask?.[field];
    const known = mask?.on && rows > 0 && typeof margin === 'number';
    const exact = known && this.sweep && !!this.cover?.ready;
    const want = !known ? 0 : exact ? Math.max(margin, 1) : Math.max(margin, Math.min(Math.ceil(rows / 8), Math.ceil(this.plan.room() * rows + 0.5)));
    if (known) mask[field] = want;
    this.plan.expect(ahead);
    this.sweeping = exact && this.plan.span > 0; this.swept = false;
    try { draw.call(E, target); } finally { this.lens = null; this.sweeping = false; if (known && mask[field] === want) mask[field] = margin; }
    this.cover?.sent();
    const P = this.plan;
    P.exact = this.swept;
    P.rim = this.swept ? this.cover!.rim : Infinity;
    if (this.swept) { P.swept.copy(ahead); if (ahead.lengthSq() > 0) this.stats.swept++; } else P.swept.set(0, 0, 0);
    P.margin = known && mask.filled ? (this.swept ? want : Math.max(want - 0.5, 0.5)) / rows : Infinity;
    if (!this.got) { this.plan.valid = false; return; }
    this.plan.drawn();
    this.stats.drawn++;
    if (this.plan.ease < 1) this.stats.eased++;
    if (this.warped) this.stats.widened++;
    this.cars.clear();
    if ((I.stats.street ?? 0) > before) this.cars.note((this.ctx.services as Any).vehicles?.all ?? [], this.was, K.tx);
    this.hour = env.time ?? 0;
    this.key = [I.cells, E.hiding?.version ?? 0, E.app.shade.ultra?.targets?.(), this.ctx.canvas.width, this.ctx.canvas.height, env.weather, this.changes.now(E.app)];
  }

  private keep(h: Any) {
    const S = this.E.app.shade;
    this.kept = { width: h.width, height: h.height, color: h.color, depth: h.depth, g0: S.slots?.[0] ? h.gbuf[0] : null, g1: S.slots?.[1] ? h.gbuf[1] : null, n: this.E.app.frame.n, covered: !!this.I.mask?.filled };
    this.was.fromArray(h.view);
    this.proj.set(h.proj);
    this.wasFolded = !!this.fold && !!this.raw && !!this.I.mine.direct;
    this.got = true;
    if (this.warped) this.fill(false);
  }

  private release() {
    if (!this.held) return;
    const cam = this.ctx.camera as THREE.PerspectiveCamera;
    cam.quaternion.copy(this.held.q); cam.zoom = this.held.zoom;
    cam.updateMatrixWorld();
    this.held = null;
  }

  private reuse(again = false) {
    const I = this.I;
    this.mode = 'reuse'; this.warped = true;
    if (again) this.plan.again++; else { this.plan.reused(); this.stats.reused++; }
    this.fill(true);
    I.U[32] = I.base * I.gain;
    I.hook = this.kept; I.drawn = true;
    try { I.post(); } finally { I.hook = null; }
  }

  private fill(later: boolean) {
    const U = this.U, P = this.proj, now = this.now, cam = this.ctx.camera;
    if (this.held) M.compose(now.at, now.q, scale.set(1, 1, 1)); else M.copy(cam.matrixWorld);
    this.view.copy(M).invert();
    M2.multiplyMatrices(this.was, M).toArray(U, 0);
    M2.invert().toArray(U, 16);
    project(M2, now.tx, now.ty, P).multiply(this.view).invert().toArray(U, 32);
    U[48] = now.tx; U[49] = now.ty; U[50] = P[10]; U[51] = P[14];
    U[52] = P[0]; U[53] = P[5]; U[54] = P[10]; U[55] = P[14];
    const moved = Math.hypot(U[12], U[13], U[14]) > 5e-4;
    const same = !moved && Math.abs(U[1]) + Math.abs(U[2]) + Math.abs(U[6]) < 1e-6 && Math.abs(P[0] * now.tx - 1) < 1e-5;
    const n = later ? this.cars.fill(U, HEAD * 4, this.view, this.was, now.tx, now.ty) : 0;
    U[56] = n; U[57] = moved ? 1 : 0; U[58] = this.sharp + (later && this.even ? this.look.later : 0); U[59] = same && !n && !this.even ? 1 : 0; U[60] = this.kept.covered ? 1 : 0;
    U[61] = this.I.base * this.I.gain; U[62] = this.look.kernel; U[63] = this.look.most;
    U[64] = 1 - this.plan.look;
    if (later && same && !n) this.stats.still++;
    if (n) this.stats.cars++;
    this.dev.queue.writeBuffer(this.buf, 0, U, 0, (HEAD + n * BODY) * 4);
  }

  private seed(t: Any): boolean {
    const I = this.I, h = this.kept, fold = this.wasFolded, side = fold ? this.raw : I.S?.view;
    if (!h || !side || t.width !== h.width || t.height !== h.height) return false;
    if (this.U[59] > 0.5 && this.pits) return false;
    const P = fold ? this.fold : this.pits ? this.cutPlain : this.plain;
    if (!P) return false;
    let pit: GPUBuffer | null = null;
    if (this.pits && !fold) {
      if (this.pitOf !== this.pits) {
        this.pitBuf?.destroy();
        this.pitBuf = this.dev.createBuffer({ label: 'inreuse.pits', size: this.pits.data.byteLength, usage: 0x88 });
        this.dev.queue.writeBuffer(this.pitBuf, 0, this.pits.data);
        this.pitOf = this.pits;
      }
      pit = this.pitBuf; this.stats.cleared++;
    }
    this.S.set(I.U, 0);
    this.view.toArray(this.S, 0);
    this.S[40] = fold ? this.folded!.matte() : 0.5;
    this.dev.queue.writeBuffer(this.own, 0, this.S);
    const be = I.r.backend, tex: GPUTexture[] = [...t.textures, t.depthTexture].map((x: Any) => be.get(x).texture);
    const cells = I.cells ?? I.empty, key = [P, side, h.depth, h.g0, h.g1, cells, pit, ...tex];
    if (key.some((k, i) => k !== this.bound[i])) {
      this.bound = key; this.groups.clear();
      const v = tex.map((x) => x.createView());
      this.desc = { label: 'inreuse.seed', colorAttachments: v.slice(0, -1).map(into), depthStencilAttachment: { view: v[v.length - 1], depthLoadOp: 'clear', depthClearValue: 1, depthStoreOp: 'store' } };
    }
    let g = this.groups.get(h.color);
    if (!g) {
      if (this.groups.size > 4) this.groups.clear();
      this.groups.set(h.color, (g = bind(this.dev, P, [this.own, h.color, h.depth, side, h.g0, h.g1, cells, this.buf, this.lin, pit])));
    }
    const enc = this.dev.createCommandEncoder();
    paint(enc, P, g, this.desc!);
    this.dev.queue.submit([enc.finish()]);
    return true;
  }
}
