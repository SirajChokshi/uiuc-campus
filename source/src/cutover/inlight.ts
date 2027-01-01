import * as THREE from 'three/webgpu';
import type { Building } from '../core/data.ts';
import { boundsOf } from '../core/geo.ts';
import { isHop } from '../core/indoors-hop.ts';
import { outlook } from '../core/outlook.ts';
import { drawsStreet } from './port-street.ts';
import type { Ctx } from '../core/types.ts';
import { housing, type IndoorRig } from '../modules/render/inlight.ts';
import { Sight } from '../modules/render/inlight-cull.ts';
import { cut, type Any } from './api.ts';
import { bind, draw, into, pass, type Pass } from './inlight-gpu.ts';
import { Mask } from './inlight-mask.ts';
import { rasterise, spansOf, type Volume } from './inlight-volume.ts';
import { SHARE, seedWGSL } from './inlight-wgsl.ts';
import { plainAlpha, seedable } from './preset-indoor.ts';



const NAMES = ['output', 'normal', 'albedo', 'indirect'];
const lum = (c: ArrayLike<number>) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
const REST = lum([5.40855, 4.73611, 3.96726]);

class Indoors {
  readonly stats = { frames: 0, sealed: 0, buildMs: 0, carveMs: 0, keyed: 0, gain: 1, freedMB: 0, ahead: 0, street: 0, boundK: 0, covered: 0, culled: 0, hops: 0, open: 1 };
  gain = 1;
  private ctx: Ctx;
  private E: Any;
  private env: Any;
  private dev: GPUDevice;
  private r: Any;
  private base: number;
  private P!: { seed: Pass; share: Pass };
  private buf: GPUBuffer;
  private U = new Float32Array(40);
  private m = new THREE.Matrix4();
  private v = new THREE.Matrix4();
  private rig: IndoorRig | null = null;
  private post: () => void = () => {};
  private hook: Any = null;
  private key: Any[] = [];
  private group: GPUBindGroup | null = null;
  private desc: GPURenderPassDescriptor | null = null;
  private S: Any = null;
  private sight: Sight;
  private carved: Any = null;
  private carvedFloor: Any = null;
  private carvedAt = 0;
  private vol: Volume | null = null;
  private cells: GPUBuffer | null = null;
  private empty: GPUBuffer;
  private hidden = new Set<string>();
  private ids: Map<string, Building> | null = null;
  private screen: GPUTexture | null = null;
  private screenView: GPUTextureView | null = null;
  private mask: Mask;
  private mine = { begin: (h: Any) => this.mask.fill(h), covered: () => this.mask.filled, opaque: (h: Any) => this.opaque(h), hdr: (h: Any) => this.street(h), late: (h: Any) => this.late(h) };
  private ground = 0;

  constructor(ctx: Ctx, E: Any, env: Any) {
    this.ctx = ctx; this.E = E; this.env = env; this.dev = E.app.device; this.r = ctx.renderer;
    const theirs = lum(E.app.envlink?.ref?.light ?? E.lighting?.light ?? [REST, REST, REST]);
    this.base = theirs > 0 ? REST / theirs : 1;
    this.stats.gain = +this.base.toFixed(3);
    this.buf = this.dev.createBuffer({ size: 160, usage: 0x48 });
    this.empty = this.dev.createBuffer({ size: 16, usage: 0x88 });
    const S: Any = ctx.services;
    this.sight = new Sight(ctx);
    this.mask = new Mask(this.r.backend.device ?? this.dev);
    const settle = E.settle, C: Any = ctx.chunks, all = C?.settle;
    if (typeof settle === 'function' && typeof all === 'function') {
      let hop = 0;
      C.settle = (...a: Any[]) => { if (!isHop()) return all.apply(C, a); hop++; this.stats.hops++; return Promise.resolve(all.apply(C, a)).finally(() => { hop--; }); };
      E.settle = (x: number, z: number) => (hop > 0 ? Promise.resolve() : settle.call(E, x, z));
    }
    const B = S.buildings, set = B?.setHidden, I = (globalThis as Any).__inside;
    const seen = (id: string, on: boolean) => {
      if (on) { this.hidden.add(id); E.app.carve?.prepare(); } else this.hidden.delete(id);
      this.carved = {};
    };
    if (I?.on && I.onHide) I.onHide(seen);
    else if (typeof set === 'function') B.setHidden = (id: string, on: boolean) => { seen(id, on); return set.call(B, id, on); };
  }

  async open() {
    const S = this.E.app.shade, t = this.env.movers.fit(1, 1).depth.format;
    const [seed, share] = await Promise.all([
      pass(this.dev, 'inlight.seed', seedWGSL(NAMES, !!S.slots?.[0], !!S.slots?.[1]), NAMES.map((n) => (n === 'albedo' ? 'rgba8unorm' : 'rgba16float')), t),
      pass(this.dev, 'inlight.share', SHARE, ['r8unorm']),
    ]);
    this.P = { seed, share };
    this.E.hook('late', () => {});
    this.ctx.events.on('interior:exit', () => { if (!this.ctx.services.interiors?.inside) { this.carved = {}; this.carve(); this.mask.drop(); this.mask.free(); } });
    housing.soon = () => this.mask.prepare('depth32float', 'rgba16float');
    housing.draw = (y, post) => this.frame(y, post);
  }

  private find = (id: string) => (this.ids ??= new Map(this.ctx.data.buildings.map((b) => [b.id, b]))).get(id);

  private carve() {
    const S: Any = this.ctx.services, st = S.interiors?.inside ?? null, fl = st ? S.interiors.floor : null;
    const E: Any = cut.engine ?? this.E, H = E.hiding, v = H?.version ?? 0;
    const same = st === this.carved && fl === this.carvedFloor;
    if (same && v === this.carvedAt) return;
    this.carved = st; this.carvedFloor = fl; this.carvedAt = v;
    const t0 = performance.now(), C = E.app.carve;
    const ids = new Set<string>(st ? [st.building.id, ...this.hidden, ...((globalThis as Any).__inside?.hidden ?? [])] : []);
    const off = (k: string) => !!H && H.has(k) && H.isHidden(k);
    const gone = (id: string) => { const hero = H && S.heroes?.get?.(id)?.id; return off(`b:${id}`) || (!!hero && off(`h:${hero}`)); };
    const left = [...ids].filter((id) => !gone(id));
    if (same && ids.size - left.length === this.stats.keyed) return;
    this.cells?.destroy(); this.cells = null; this.vol = null; this.key = [];
    if (!st) { C?.set(null); this.stats.keyed = 0; return; }
    this.stats.keyed = ids.size - left.length;
    const shells = left.map((id) => (id === st.building.id ? st.building : this.find(id))).filter(Boolean) as Building[];
    const b = boundsOf(st.building.polygon[0]);
    const near = this.ctx.geo.buildingsNear((b.minX + b.maxX) / 2, (b.minZ + b.maxZ) / 2, Math.max(b.maxX - b.minX, b.maxZ - b.minZ) / 2 + 4).filter((q) => !ids.has(q.id)).map((q) => q.polygon);
    const V = (this.vol = rasterise(spansOf(S, shells), near, (x, z) => this.ctx.geo.height(x, z)));
    C?.set(V);
    if (V) { this.cells = this.dev.createBuffer({ size: V.data.byteLength, usage: 0x88 }); this.dev.queue.writeBuffer(this.cells, 0, V.data as Float32Array<ArrayBuffer>); }
    this.stats.carveMs = +(performance.now() - t0).toFixed(1);
  }

  private frame(groundY: number, post: () => void) {
    const rig: IndoorRig = this.env.indoor;
    this.stats.freedMB = Math.round(rig.rest.freed / 1048576);
    if (rig.ahead) { this.stats.ahead = rig.ahead.stats.passes + rig.ahead.stats.people; this.stats.boundK = Math.round(rig.ahead.binds.stats.k); }
    if (this.rig !== rig) {
      this.rig = rig; rig.seed = (t) => this.seed(t); this.stats.buildMs = Math.round(rig.ms);
      const got = rig.rig.post.graph.pass.renderTarget.textures.map((x: THREE.Texture) => x.name).join();
      if (got !== NAMES.join() && !this.fit(got.split(','))) (cut.notes.errors ??= []).push(`inlight: scene pass holds ${got}`);
    }
    this.stats.frames++;
    this.post = post;
    this.carve();
    try {
      this.ground = groundY;
      const shut = this.sight.look(groundY), C = (globalThis as Any).__compose;
      this.sight.apart = !!C?.on && typeof C.hdr === 'function' && !outlook.parked && !this.ctx.services.player?.vehicle;
      const shell = this.sight.walls.shell;
      if (shut || this.mask.closed(shell, this.ctx.camera)) { this.stats.sealed++; post(); return; }
      this.mask.use(shell, this.ctx.camera);
      this.stats.open = +this.mask.share.toFixed(2);
      const E: Any = cut.engine ?? this.E, app = E.app, c = this.ctx.canvas;
      if (app.frame.width !== c.width || app.frame.height !== c.height) E.resize(c.width, c.height);
      app.solo = this.mine;
      this.drawn = false;
      try { E.draw(this.target()); } finally { app.solo = null; this.mask.sent(); }
      if (!this.drawn) post();
    } finally { this.stats.culled += this.sight.walls.culled; this.sight.apart = false; this.sight.end(); }
  }
  private drawn = false;

  private target() {
    const t: GPUTexture = this.r.backend.context.getCurrentTexture();
    if (t !== this.screen) { this.screen = t; this.screenView = t.createView(); }
    return this.screenView!;
  }

  private opaque(h: Any) {
    if (!this.S || this.S.from !== h.color || this.S.tex.width !== h.width || this.S.tex.height !== h.height) {
      this.S?.tex.destroy();
      const tex = this.dev.createTexture({ label: 'inlight.share', size: [h.width, h.height], format: 'r8unorm', usage: 0x14 }), view = tex.createView();
      this.S = { from: h.color, tex, view, group: bind(this.dev, this.P.share, [h.color]), desc: { label: 'inlight.share', colorAttachments: [into(view)] } };
    }
    if (this.mask.filled) { this.stats.covered++; this.mask.tag(h); }
    draw(h.enc, this.P.share, this.S.group, this.S.desc);
    if (this.sight.apart) (globalThis as Any).__compose.opaque?.(h);
  }

  private street(h: Any) {
    if (!this.sight.apart || !drawsStreet() || !this.sight.traffic()) return;
    const C = (globalThis as Any).__compose;
    C.ground = this.ground;
    this.sight.street = true;
    this.stats.street++;
    const L = this.E.app.envlink;
    try { this.env.asOutdoors(() => C.hdr(h), L?.active && L.apply ? () => L.apply(L) : undefined); } finally { this.sight.street = false; }
  }

  private late(h: Any) {
    const U = this.U, V = this.vol;
    U.set(h.view, 0);
    this.m.fromArray(h.proj).multiply(this.v.fromArray(h.view)).invert().toArray(U, 16);
    U[32] = this.base * this.gain; U[33] = 1 / h.width; U[34] = 1 / h.height; U[35] = V?.w ?? 1;
    U[36] = V?.x0 ?? 0; U[37] = V?.z0 ?? 0; U[38] = V ? 1 / V.cell : 1; U[39] = V ? 1 : 0;
    this.dev.queue.writeBuffer(this.buf, 0, U);
    const S = this.E.app.shade;
    this.hook = { width: h.width, height: h.height, color: h.color, depth: h.depth, g0: S.slots?.[0] ? h.gbuf[0] : null, g1: S.slots?.[1] ? h.gbuf[1] : null };
    h.flush();
    this.drawn = true;
    try { this.post(); } finally { this.hook = null; }
  }

  private other: { names: string[]; code: string; pass: Pass | null; asked: boolean } | null = null;
  private fit(names: string[]) {
    if (!seedable(names, NAMES)) return false;
    const S = this.E.app.shade;
    this.other = { names, code: plainAlpha(seedWGSL(names, !!S.slots?.[0], !!S.slots?.[1]), names), pass: null, asked: false };
    this.key = [];
    return true;
  }

  private seed(t: THREE.RenderTarget) {
    const h = this.hook;
    if (!h || !this.S || t.width !== h.width || t.height !== h.height) return false;
    const be = this.r.backend, tex = [...t.textures, t.depthTexture!].map((x) => be.get(x).texture as GPUTexture);
    const O = this.other;
    if (O && !O.pass) {
      if (!O.asked) {
        O.asked = true;
        pass(this.dev, 'inlight.seed', O.code, tex.slice(0, -1).map((x) => x.format), tex[tex.length - 1].format)
          .then((p) => { O.pass = p; }, (e) => (cut.notes.errors ??= []).push(`inlight: seeding ${O.names.join()}: ${e?.message ?? e}`));
      }
      return false;
    }
    const P = O?.pass ?? this.P.seed;
    const key = [h.color, h.depth, this.S.view, ...tex];
    if (key.some((k, i) => k !== this.key[i])) {
      this.key = key;
      this.group = bind(this.dev, P, [this.buf, h.color, h.depth, this.S.view, h.g0, h.g1, this.cells ?? this.empty]);
      const v = tex.map((x) => x.createView());
      this.desc = { label: 'inlight.seed', colorAttachments: v.slice(0, -1).map(into), depthStencilAttachment: { view: v[v.length - 1], depthLoadOp: 'clear', depthClearValue: 1, depthStoreOp: 'store' } };
    }
    const enc = this.dev.createCommandEncoder();
    draw(enc, P, this.group!, this.desc!);
    this.dev.queue.submit([enc.finish()]);
    return true;
  }
}

export async function house(ctx: Ctx, env: Any) {
  if (!cut.engine) await new Promise<void>((ok) => { ctx.events.on('game:ready', () => ok()); });
  const E: Any = cut.engine;
  if (!E?.app?.shade?.ultra || !E.app.hooks) return;
  try {
    const I = new Indoors(ctx, E, env);
    await I.open();
    cut.notes.inlight = I.stats;
    (globalThis as Any).__inlight = I;
  } catch (e) { (cut.notes.errors ??= []).push(`inlight: ${(e as Error)?.message ?? e}`); console.error('[inlight]', e); }
}
