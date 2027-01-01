import type * as THREE from 'three/webgpu';
import { T, Fn, If, float, vec2, vec3, type N } from '../modules/render/tsl.ts';
import { cut, type Any } from './api.ts';
import { bind, draw, into, type Pass } from './compose-gpu.ts';
import { solid } from './compose-wgsl.ts';
import { castFirst, CELL, markOnly, NEAREST } from './wmovers-wgsl.ts';






const NAME = 'gc-wmovers';
export const PARTS = ['seed', 'merge', 'cast', 'sprites', 'vis', 'late'] as const;
export type Part = (typeof PARTS)[number];

const names = (s: string | null | undefined) => String(s ?? '').split(/[+.,\s]/).filter(Boolean);

export function asked(q: URLSearchParams) {
  const own = q.get('wmovers'), eng = new URLSearchParams(q.get('eng') ?? '');
  const off = new Set(names(eng.get('off'))), cutOut = new Set(names(own).filter((k) => k.startsWith('-')).map((k) => k.slice(1)));
  return { on: own !== '0' && !off.has(NAME), live: own !== '0' && eng.has('gclive') && eng.get('gclive') !== '0', part: (p: Part) => !cutOut.has(p) };
}

const idleHook = (f: unknown) => /^\(\s*\)\s*=>\s*\{\s*\}$|^function\s*\w*\s*\(\s*\)\s*\{\s*\}$/.test(String(f).trim());

function restLate(E: Any, on: () => boolean): string {
  const app = E.app, H = app.hooks;
  if (typeof H?.has !== 'function' || typeof E.hook !== 'function') return 'engine has no hooks';
  const has = H.has, hook = E.hook;
  let others = 0;
  E.hook = function (stage: string, f: Any) {
    const drop = hook.call(this, stage, f);
    if (stage !== 'late' || idleHook(f)) return drop;
    others++;
    let gone = false;
    return () => { if (!gone) { gone = true; others--; } return drop(); };
  };
  H.has = (k: string) => (k === 'late' && !others && !app.only && !app.solo && !app.skipPost && on() && (globalThis as Any).__inlight ? false : has.call(H, k));
  return '';
}

const STRIDE = 20, WARM = 60;

export function spritesSeen(a: ArrayLike<number>, n: number, v: ArrayLike<number>, p: ArrayLike<number>) {
  const sx = 1 / p[0], sy = 1 / p[5], kx = 1 / Math.hypot(1, sx), ky = 1 / Math.hypot(1, sy);
  for (let i = 0, o = 0; i < n; i++, o += STRIDE) {
    const x = a[o], y = a[o + 1], z = a[o + 2];
    const vx = v[0] * x + v[4] * y + v[8] * z + v[12], vy = v[1] * x + v[5] * y + v[9] * z + v[13], d = -(v[2] * x + v[6] * y + v[10] * z + v[14]);
    const far = Math.hypot(vx, vy, d);
    const r = 1.25 * Math.max(Math.abs(a[o + 3]), far * 0.0018) + 1.05 * Math.hypot(a[o + 8], a[o + 9], a[o + 10]) + 0.5;
    if (d < -r) continue;
    if ((Math.abs(vx) - d * sx) * kx > r || (Math.abs(vy) - d * sy) * ky > r) continue;
    return true;
  }
  return false;
}

export function nearestVis(map: THREE.DepthTexture, rows: N[], size: number, count: number, p: N, n: N): N {
  const o = 1 / size;
  return Fn(() => {
    const out = float(1).toVar(), depth = T.positionView.z.negate().toVar();
    let chain: N = null;
    for (let i = 0; i < count; i++) {
      const [A, B, C, D] = rows.slice(i * 4, i * 4 + 4);
      const body = () => {
        const q = vec3(p).add(vec3(n).mul(D.z.mul(1.5))).sub(C.xyz.mul(D.z.mul(2))).toVar();
        const st = vec2(T.dot(A.xyz, q).add(A.w), T.dot(B.xyz, q).add(B.w)).toVar(), z = T.dot(C.xyz, q).add(C.w).div(D.w).toVar();
        out.assign(T.texture(map, st.add(vec2(o * 0.7, o * 0.3))).depth(T.int(i)).compare(z).add(T.texture(map, st.sub(vec2(o * 0.7, o * 0.3))).depth(T.int(i)).compare(z)).mul(0.5));
      };
      const here = depth.lessThan(D.x);
      chain = chain ? chain.ElseIf(here, body) : If(here, body);
    }
    return out;
  })();
}

export interface Grounding {
  code: string; low: boolean; entries: GPUBindGroupLayoutEntry[];
  box: GPURenderPipelineDescriptor; cast: GPURenderPipelineDescriptor;
  pipes: { cast: GPURenderPipeline; box: GPURenderPipeline; solid: Pass };
}

interface Summary { map: GPUTexture; tex: GPUTexture; half: GPUTexture; view: GPUTextureView; groups: GPUBindGroup[][]; cells: number; stale: boolean[] }

export class WMovers {
  readonly state: { on: boolean; why: string; parts: Partial<Record<Part, boolean | string>>; stats: Record<string, number> } =
    { on: false, why: '', parts: {}, stats: { frames: 0, seeded: 0, late: 0, hidden: 0, summed: 0 } };
  private app: Any; private dev: GPUDevice; private r: Any; private be: Any;
  private target: Any; private scene: THREE.Scene; private cs: Any;
  private sw: Any; private subs = new Map<Part, Any>();
  private lost = new Map<Part, string>();
  private live: boolean;
  private armed: { pass: Pass; group: GPUBindGroup; desc: GPURenderPassDescriptor } | null = null;
  afterSeed: { inside(e: GPURenderPassEncoder): void; alone(enc: GPUCommandEncoder): void } | null = null;
  private sprites: Any = null; private seek = 0; private warm = 0;
  private mark: Pass | null = null; private markKind = { gbuf: false, motion: false };
  private G: Grounding | null = null;
  private castPipe: GPURenderPipeline | null = null; private boxPipe: GPURenderPipeline | null = null;
  private layout: GPUBindGroupLayout | null = null; private sum: GPUComputePipeline[] | null = null;
  private near: GPUSampler | null = null;
  private S: Summary | null = null;
  private sets = new WeakMap<object, Any>();
  private desc: GPURenderPassDescriptor = { label: 'daycar.ground', colorAttachments: [into(null!, false)] };

  static open(q: URLSearchParams, E: Any, r: Any, scene: THREE.Scene, target: Any, cs: Any): WMovers | null {
    const want = asked(q), app = E.app;
    if (typeof app?.switch !== 'function') return null;
    if (!want.on && !want.live) { app.switch(NAME); app.gc = { ...app.gc, wmovers: { on: false, why: 'off' } }; return null; }
    return new WMovers(want, E, r, scene, target, cs);
  }

  private constructor(want: ReturnType<typeof asked>, E: Any, r: Any, scene: THREE.Scene, target: Any, cs: Any) {
    const app = E.app;
    this.app = app; this.dev = app.device; this.r = r; this.be = r.backend; this.scene = scene; this.target = target; this.cs = cs; this.live = want.live;
    const sync = () => this.sync();
    this.sw = app.switch(NAME, sync);
    for (const p of PARTS) {
      const s = app.switch(`${NAME}-${p}`, sync);
      if (!want.part(p)) this.lost.set(p, 'off');
      this.subs.set(p, s);
    }
    app.gc = { ...app.gc, wmovers: this.state };
    cut.notes.wmovers = this.state;
    const be = this.be;
    if (typeof be?.beginRender !== 'function' || typeof be.finishRender !== 'function' || typeof be._resetRenderContextData !== 'function') {
      this.lost.set('seed', 'three.js internals changed'); this.lost.set('cast', 'three.js internals changed');
    } else {
      if (!target?.depthTexture || target.textures?.length !== 1 || target.samples > 1) this.lost.set('seed', 'unexpected target');
      this.watch();
    }
    this.vis = this.may('vis');
    if (this.may('late')) { const no = restLate(E, () => this.is('late')); if (no) this.lost.set('late', no); }
    this.sync();
  }

  is(p: Part) { return this.sw.on && !this.lost.has(p) && this.subs.get(p).on; }
  private may(p: Part) { return !this.lost.has(p) && (this.live || (this.sw.on && this.subs.get(p).on)); }

  private sync() {
    const st = this.state;
    st.on = !!this.sw.on; st.why = st.on ? '' : 'off';
    for (const p of PARTS) st.parts[p] = this.lost.get(p) ?? (p === 'vis' ? this.vis : this.is(p));
    if (this.S) this.S.stale.fill(true);
  }

  readonly vis: boolean;


  private watch() {
    const be = this.be, begin = be.beginRender, finish = be.finishRender, self = this;
    be.beginRender = function (rc: Any) {
      const A = self.armed;
      if (!A || rc.renderTarget !== self.target || rc.viewport || rc.scissor || rc.occlusionQueryCount > 0 || rc.textures?.length !== 1 || !rc.depth) return begin.call(this, rc);
      const c = rc.clearColor, z = rc.clearDepth;
      rc.clearColor = rc.clearDepth = true;
      try { begin.call(this, rc); } finally { rc.clearColor = c; rc.clearDepth = z; }
      const D = this.get(rc), e: GPURenderPassEncoder | null = D.currentPass;
      if (!e) { self.armed = null; self.seedAlone(A); return; }
      e.setPipeline(A.pass.pipe); e.setBindGroup(0, A.group); e.draw(3);
      self.afterSeed?.inside(e);
      this._resetRenderContextData(D);
      self.armed = null; self.state.stats.seeded++;
    };
    be.finishRender = function (rc: Any) {
      const S = self.S;
      if (S && rc.renderTarget && rc.renderTarget === self.cs?.shadowNode?.shadowMap) S.stale[rc.activeCubeFace] = true;
      return finish.call(this, rc);
    };
  }

  private seedAlone(A: { pass: Pass; group: GPUBindGroup; desc: GPURenderPassDescriptor }) {
    const enc = this.dev.createCommandEncoder({ label: 'renderContext_wmovers' });
    draw(enc, A.pass, A.group, A.desc);
    this.afterSeed?.alone(enc);
    this.dev.queue.submit([enc.finish()]);
    this.state.stats.late++;
  }

  paint(run: () => void, seed: { pass: Pass; group: GPUBindGroup; desc: GPURenderPassDescriptor } | null, view: ArrayLike<number>, proj: ArrayLike<number>) {
    this.state.stats.frames++;
    const hid = this.is('sprites') ? this.hide(view, proj) : null;
    this.armed = seed;
    try { run(); } finally {
      if (hid) hid.visible = true;
      const A = this.armed;
      this.armed = null;
      if (A) this.seedAlone(A);
    }
  }

  private hide(view: ArrayLike<number>, proj: ArrayLike<number>) {
    let m = this.sprites;
    if (!m?.parent) {
      if (this.seek-- > 0) return null;
      this.seek = 60;
      m = this.sprites = this.scene.children.find((o) => o.name === 'fx')?.children.find((o) => o.name === 'fx:sprites') ?? null;
      if (!m) return null;
    }
    if (!m.visible) return null;
    const g = m.geometry, b = g?.attributes?.fx0?.data, n = g?.instanceCount;
    if (!b || b.stride !== STRIDE || !(n > 0) || n * STRIDE > b.array.length || !(proj[0] > 0) || proj[11] !== -1) return null;
    if (this.warm < WARM) { this.warm++; return null; }
    if (spritesSeen(b.array, n, view, proj)) return null;
    m.visible = false; this.state.stats.hidden++;
    return m;
  }


  async build(kind: { gbuf: boolean; motion: boolean }, G: Grounding | null) {
    this.G = G; this.markKind = kind;
    if (!G) { this.lost.set('merge', 'needs daycar-ground'); this.lost.set('cast', 'needs daycar-ground'); this.sync(); return; }
    const d = this.dev;
    const attempt = async (p: Part, f: () => Promise<void>) => {
      if (!this.may(p)) return;
      try { await f(); } catch (e) { this.lost.set(p, String((e as Error)?.message ?? e).slice(0, 160)); console.warn(`wmovers: ${p} left out`, e); }
    };
    await Promise.all([
      attempt('merge', async () => {
        const module = d.createShaderModule({ label: 'wmovers.mark', code: markOnly(solid(kind.gbuf, kind.motion), kind.gbuf, kind.motion) });
        const targets: GPUColorTargetState[] = [];
        if (kind.gbuf) targets.push({ format: 'rgba8unorm' });
        if (kind.motion) targets.push({ format: 'rg16float' });
        const pipe = await d.createRenderPipelineAsync({ label: 'wmovers.mark', layout: 'auto', vertex: { module, entryPoint: 'vs' }, fragment: { module, entryPoint: 'fs', targets }, depthStencil: { format: 'depth32float', depthWriteEnabled: true, depthCompare: 'less' } });
        this.mark = { pipe, layout: pipe.getBindGroupLayout(0), label: 'wmovers.mark' };
      }),
      attempt('cast', async () => {
        if (G.low) throw new Error('low tier');
        const size = this.cs?.mapSize?.x ?? 0;
        if (!size || size % (CELL * 8) || this.cs.splits?.length !== 2) throw new Error('unexpected shadow maps');
        const module = d.createShaderModule({ label: 'wmovers.ground', code: castFirst(G.code) });
        this.layout = d.createBindGroupLayout({ entries: [...G.entries, { binding: 11, visibility: 2, texture: { sampleType: 'unfilterable-float', viewDimension: '2d-array' } }] });
        const layout = d.createPipelineLayout({ bindGroupLayouts: [this.layout] });
        const twin = (o: GPURenderPipelineDescriptor, label: string) => d.createRenderPipelineAsync({ ...o, label, layout, vertex: { ...o.vertex, module }, fragment: { ...o.fragment!, module } });
        const reduce = d.createShaderModule({ label: 'wmovers.nearest', code: NEAREST });
        const [a, b, c] = await Promise.all([
          twin(G.cast, 'wmovers.cast'), twin(G.box, 'wmovers.shapes'),
          Promise.all(['blocks', 'cells'].map((entryPoint) => d.createComputePipelineAsync({ label: `wmovers.${entryPoint}`, layout: 'auto', compute: { module: reduce, entryPoint } }))),
        ]);
        this.castPipe = a; this.boxPipe = b; this.sum = c; this.near = d.createSampler({});
      }),
    ]);
    this.sync();
  }

  private summary(map: GPUTexture): Summary {
    if (this.S?.map === map) return this.S;
    this.S?.tex.destroy(); this.S?.half.destroy();
    const d = this.dev, cells = map.width / CELL, [blocks, widen] = this.sum!.map((p) => p.getBindGroupLayout(0));
    const make = (n: number) => d.createTexture({ label: 'wmovers.nearest', size: [n, n, 2], format: 'r32float', usage: 0x0d });
    const tex = make(cells), half = make(cells * 2);
    const layer = (t: GPUTexture, i: number) => t.createView({ dimension: '2d', baseArrayLayer: i, arrayLayerCount: 1 });
    const group = (layout: GPUBindGroupLayout, list: [number, GPUBindingResource][]) => d.createBindGroup({ layout, entries: list.map(([binding, resource]) => ({ binding, resource })) });
    const groups = [0, 1].map((i) => [
      group(blocks, [[0, layer(map, i)], [1, this.near!], [2, layer(half, i)]]),
      group(widen, [[1, this.near!], [2, layer(tex, i)], [3, layer(half, i)]]),
    ]);
    return (this.S = { map, tex, half, view: tex.createView({ dimension: '2d-array' }), groups, cells, stale: [true, true] });
  }

  ground(h: Any, T: Any, s: Any, set: Any, buf: GPUBuffer, n: number, cast: boolean): boolean {
    const merge = !!this.mark && this.is('merge'), early = !!this.castPipe && cast && !!s.map && this.is('cast');
    if (!merge && !early) return false;
    const d = this.dev, G = this.G!;
    let M = this.sets.get(set);
    if (!M) {
      const k = this.markKind;
      M = { group: null, of: null, mark: null, desc: null };
      if (this.mark) {
        M.mark = bind(d, this.mark, [k.motion ? buf : null, null, T.z]);
        M.desc = { label: 'compose.solid', colorAttachments: [k.gbuf && h.gbuf[0], k.motion && h.motion].filter(Boolean).map((v) => into(v)), depthStencilAttachment: s.solidDesc.depthStencilAttachment };
      }
      this.sets.set(set, M);
    }
    const enc: GPUCommandEncoder = h.enc;
    if (early) {
      const S = this.summary(s.map);
      if (S.stale[0] || S.stale[1]) {
        const c = enc.beginComputePass({ label: 'wmovers.nearest' });
        for (let k = 0; k < 2; k++) {
          const n = (S.cells * (k ? 1 : 2)) / 8;
          c.setPipeline(this.sum![k]);
          for (let i = 0; i < 2; i++) if (S.stale[i]) { c.setBindGroup(0, S.groups[i][k]); c.dispatchWorkgroups(n, n); }
        }
        for (let i = 0; i < 2; i++) if (S.stale[i]) { S.stale[i] = false; this.state.stats.summed++; }
        c.end();
      }
      if (M.of !== S) { M.of = S; M.group = d.createBindGroup({ layout: this.layout!, entries: [...set.res, S.view, ...(set.more ?? [])].map((resource, binding) => ({ binding, resource })) }); }
    }
    const att = (this.desc.colorAttachments as GPURenderPassColorAttachment[])[0];
    att.view = h.color; att.loadOp = merge ? 'clear' : 'load';
    const e = enc.beginRenderPass(this.desc);
    e.setBindGroup(0, early ? M.group : set.group);
    e.setPipeline(early ? this.castPipe! : G.pipes.cast); e.draw(3);
    if (n) { e.setPipeline(early ? this.boxPipe! : G.pipes.box); e.draw(36, n); }
    e.end();
    if (s.ok) {
      s.beforeSolid?.(enc);
      if (merge) draw(enc, this.mark!, M.mark, M.desc);
      else draw(enc, G.pipes.solid, set.solid, s.solidDesc);
    }
    return true;
  }
}
