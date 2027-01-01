import * as THREE from 'three/webgpu';
import type { Shell } from '../core/enclosure.ts';
import { street } from '../core/hillclimb/walkin-street.ts';
import { outlook } from '../core/outlook.ts';
import type { Any } from './api.ts';
import { crossing, inmask } from './inmask.ts';
import { Ahead, CELL, COLS, FAR, NEAR, ROWS, matrixOf, standFor } from './inmask-ahead.ts';
import { gather, type Gathered } from './inmask-walls.ts';
import { forgetOpenings } from '../modules/interiors/hillclimb/walkin-street-openings.ts';
import { WALLS, cellsWGSL } from './inmask-wgsl.ts';
import { Released } from './stgdoors-released.ts';



const SLICE = 1;
const MOST_OPEN = 0.8;
const LOOK = 0.3;
const EVERY = 4;

interface Walls { buf: GPUBuffer; single: number; count: number }

export function attach(I: Any): Beside | null {
  const M = I?.mask, W = I?.sight?.walls?.occ?.enclosed;
  if (!M || !W || !I.E?.app || !M.dev || typeof W.set !== 'function') return null;
  if (!['use', 'fill', 'closed', 'drop', 'free'].every((k) => typeof M[k] === 'function')) return null;
  return new Beside(I);
}

export class Beside {
  private I: Any;
  private M: Any;
  private W: Any;
  private dev: GPUDevice;
  private app: Any;
  private broken = false;
  private shell: Shell | null = null;
  private use = { tiles: null as GPUBuffer | null, cols: 0, rows: 0, cull: true, tris: true };

  private root: THREE.Object3D | null = null;
  private key = '';
  private offered: readonly THREE.Mesh[] = [];
  private job: Generator<void, Gathered> | null = null;
  private full: Gathered | null = null;
  private kept = new WeakMap<THREE.Object3D, Map<string, Gathered>>();
  private spent = 0;
  private gone = new Released();
  private ticks = 0;

  private P: Any = null;
  private asked = false;
  private A: Any = null;
  private walls: Walls | null = null;
  private of: Shell | null = null;
  ahead: Ahead | null = null;
  private mapping = 0;
  private got = -1;
  private blind = false;
  private tick = 0;
  private since = 0;
  private lag = 2;
  private last = new THREE.Vector3();
  private vel = new THREE.Vector3();
  private lastTurn = new THREE.Quaternion();
  private spin = new THREE.Quaternion();
  private eye = new THREE.Vector3();
  private turn = new THREE.Quaternion();
  private one = new THREE.Vector3();
  private m = new THREE.Matrix4();
  private cam = new Float32Array(16);
  private tracked = false;
  private walker: Any = null;
  private wish: Any = null;

  constructor(I: Any) {
    const M = (this.M = I.mask), W = (this.W = I.sight.walls.occ.enclosed);
    this.I = I; this.dev = M.dev; this.app = I.E.app;
    const set = W.set;
    W.set = (root: THREE.Object3D | null, parts: readonly THREE.Mesh[] = [], levels: readonly THREE.Object3D[] = []) => {
      set.call(W, root, parts, levels);
      this.offer(root, parts, String(W.key ?? ''));
    };
    const { use, fill, closed, drop, free } = M;
    M.closed = (shell: Shell | null, cam: THREE.PerspectiveCamera) => {
      this.tick++;
      if (!this.mine(shell)) return closed.call(M, shell, cam);
      const s = this.pick(shell!);
      if (closed.call(M, s, cam)) return true;
      return inmask.on.skip ? this.guard(() => this.closed(s, cam), false) : false;
    };
    M.use = (shell: Shell | null, cam?: THREE.PerspectiveCamera) => {
      this.shell = this.mine(shell) ? this.pick(shell!) : null;
      return use.call(M, this.shell ?? shell, cam);
    };
    M.fill = (h: Any) => {
      const r = fill.call(M, h);
      if (this.shell && M.filled && !this.broken) this.guard(() => this.arm(), undefined);
      return r;
    };
    M.drop = () => { this.release(); this.shell = null; return drop.call(M); };
    M.free = () => { this.free(); return free.call(M); };
  }

  private guard<T>(f: () => T, other: T): T {
    try { return f(); } catch (e) { this.broken = true; console.warn('[inmask] off', e); return other; }
  }

  private mine(shell: Shell | null) {
    if (!shell || !(shell.tris > 0) || this.broken || this.M.on === false || crossing() || !String(this.W.root?.name ?? '').startsWith('authored:')) return false;
    const H = this.I.ctx?.services?.interiors?.walkIn?.host;
    return !(H && H.inside && H.hidden === false);
  }

  private thins() {
    if (outlook.parked) return false;
    if (outlook.thin) return true;
    if (!street.kept) return false;
    const W = this.I.ctx?.services?.interiors?.walkIn;
    if (W !== this.walker) { this.walker = W; this.wish = (W?.parts as Any[] | undefined)?.find((p) => p?.thinning && 'wish' in p.thinning)?.thinning ?? null; }
    const T = this.wish;
    return !!T && T.wish === true && !T.parked && !T.outside;
  }

  private offer(root: THREE.Object3D | null, parts: readonly THREE.Mesh[], key: string) {
    if (root === this.root && key === this.key) return;
    this.full?.rest();
    this.root = root; this.key = key; this.offered = parts; this.job = null; this.full = null; this.spent = 0;
    this.release();
    this.shell = null;
    if (!root || !root.name.startsWith('authored:')) { this.offered = []; return; }
    if (inmask.on.cull || inmask.on.tris) this.app.inmask?.prepare();
    this.gone.note(this.I.ctx?.services?.interiors, root);
    this.full = this.kept.get(root)?.get(key) ?? null;
  }

  work(all = false) {
    if (++this.ticks % 30 === 0) this.gone.sweep((root, load) => {
      if (root === this.root || root === this.W.root) return false;
      this.kept.delete(root);
      this.W.kept?.delete?.(root);
      forgetOpenings(load);
      return true;
    });
    if (!this.root || !this.root.name.startsWith('authored:') || this.full || !inmask.on.walls || this.broken) return;
    if (!all && !this.W.view) return;
    this.guard(() => {
      this.job ??= gather(this.root!, this.offered, undefined, undefined, this.W.levels ?? []);
      const t = performance.now();
      while (this.job) {
        const r = this.job.next();
        if (r.done) {
          this.job = null; this.full = r.value;
          let k = this.kept.get(this.root!);
          if (!k) this.kept.set(this.root!, (k = new Map()));
          if (k.size > 2) k.delete(k.keys().next().value!);
          k.set(this.key, r.value);
        }
        if (!all && performance.now() - t > SLICE) break;
      }
      this.spent += performance.now() - t;
      inmask.stats.gatherMs = Math.round(this.spent);
    }, undefined);
  }

  private pick(shell: Shell): Shell {
    let s = shell;
    const F = this.full, own = this.W.view?.shell;
    if (F && inmask.on.walls && this.W.root === this.root && own && (shell === own || shell === own.whole)) {
      const c = this.guard(() => F.current(), null);
      if (c && c.tris && !F.moved) s = c;
    }
    inmask.stats.tris = s.tris;
    return s;
  }

  private arm() {
    const E = this.app.inmask, T = this.M.T, S = inmask.stats;
    if (this.app.solo !== this.I.mine) return;
    if (!E || !T?.mid || !(T.cols > 0) || !(T.rows > 0)) return;
    const cull = inmask.on.cull, tris = inmask.on.tris && this.M.share < MOST_OPEN;
    if (!cull && !tris) return;
    const u = this.use;
    u.tiles = T.mid; u.cols = T.cols; u.rows = T.rows; u.cull = cull; u.tris = tris;
    E.use(u);
    const k = this.app.renderer?.counts;
    S.frames++;
    if (k) { S.kCut = Math.round(E.stats.cut / 1000); S.kDropped = Math.round(E.stats.dropped / 1000); S.kTris = Math.round(Math.max(0, k.mainTris - E.stats.cut) / 1000); }
  }

  private prepare() {
    if (this.asked) return;
    this.asked = true;
    const d = this.dev;
    const wl = d.createBindGroupLayout({ entries: [{ binding: 0, visibility: 1, buffer: { type: 'uniform' } }] });
    const al = d.createBindGroupLayout({ entries: [{ binding: 0, visibility: 4, texture: { sampleType: 'depth' } }, { binding: 1, visibility: 4, buffer: { type: 'storage' } }] });
    const wm = d.createShaderModule({ label: 'inmask.walls', code: WALLS }), layout = d.createPipelineLayout({ bindGroupLayouts: [wl] });
    const wall = (cullMode: GPUCullMode) => d.createRenderPipelineAsync({ label: 'inmask.walls', layout, vertex: { module: wm, entryPoint: 'vs', buffers: [{ arrayStride: 12, attributes: [{ shaderLocation: 0, offset: 0, format: 'float32x3' }] }] }, primitive: { cullMode }, depthStencil: { format: 'depth32float', depthWriteEnabled: true, depthCompare: 'less' } });
    Promise.all([wall('back'), wall('none'), d.createComputePipelineAsync({ label: 'inmask.ahead', layout: d.createPipelineLayout({ bindGroupLayouts: [al] }), compute: { module: d.createShaderModule({ label: 'inmask.ahead', code: cellsWGSL(COLS, ROWS, CELL, NEAR, FAR) }), entryPoint: 'cells' } })])
      .then(([one, two, cells]) => { this.P = { one, two, cells, wl, al }; }, (e) => { this.blind = true; console.warn('[inmask] no skipping', e); });
  }

  private closed(shell: Shell, cam: THREE.PerspectiveCamera) {
    if (this.blind || !this.thins()) return false;
    if (!this.P) { this.prepare(); return false; }
    if (shell !== this.of) { this.release(); this.of = shell; }
    cam.matrixWorld.decompose(this.eye, this.turn, this.one);
    if (this.tracked && this.eye.distanceToSquared(this.last) < 0.25) {
      this.vel.subVectors(this.eye, this.last);
      this.spin.copy(this.lastTurn).invert().premultiply(this.turn);
    } else { this.vel.set(0, 0, 0); this.spin.identity(); }
    this.last.copy(this.eye); this.lastTurn.copy(this.turn); this.tracked = true;

    const A = this.ahead, holds = !!A && A.holds(cam), shut = holds && A!.closed(cam), age = this.tick - this.since;
    if (this.mapping < 2) {
      const moved = !A || A.stand.eye.distanceToSquared(this.eye) > 1e-8 || this.vel.lengthSq() > 1e-10;
      const near = this.M.share < LOOK || (!!A && A.open < COLS * ROWS * LOOK);
      const wait = shut ? 1 : near ? (holds ? EVERY : 2) : EVERY * 5;
      if ((!A && !this.mapping) || ((moved || !holds) && age >= wait)) this.map(shell, cam);
    }
    if (shut) inmask.stats.skipped++;
    return shut;
  }

  private load(s: Shell): Walls {
    const a = new Float32Array(s.tris * 9);
    let o = 0, single = 0;
    for (const two of [false, true]) {
      for (const p of s.patches) if (p.two === two) { a.set(p.t, o); o += p.t.length; }
      if (!two) single = o / 3;
    }
    const buf = this.dev.createBuffer({ label: 'inmask.walls', size: Math.max(16, a.byteLength), usage: 0x28 });
    this.dev.queue.writeBuffer(buf, 0, a);
    return { buf, single, count: o / 3 };
  }

  private release() {
    this.walls?.buf.destroy();
    this.walls = null; this.of = null; this.ahead = null;
  }

  private map(shell: Shell, cam: THREE.PerspectiveCamera) {
    const d = this.dev, P = this.P, bytes = COLS * ROWS * 8;
    if (!this.A) {
      const tex = d.createTexture({ label: 'inmask.ahead', size: [COLS * CELL, ROWS * CELL], format: 'depth32float', usage: 0x14 }), view = tex.createView();
      const cams = d.createBuffer({ size: 64, usage: 0x48 }), out = d.createBuffer({ size: bytes, usage: 0x8c });
      this.A = {
        tex, cams, out, backs: [0, 1].map(() => d.createBuffer({ size: bytes, usage: 9 })),
        g: d.createBindGroup({ layout: P.wl, entries: [{ binding: 0, resource: { buffer: cams } }] }),
        c: d.createBindGroup({ layout: P.al, entries: [{ binding: 0, resource: view }, { binding: 1, resource: { buffer: out } }] }),
        desc: { label: 'inmask.ahead', colorAttachments: [], depthStencilAttachment: { view, depthLoadOp: 'clear', depthClearValue: 1, depthStoreOp: 'store' } },
      };
    }
    const w = (this.walls ??= this.load(shell)), A = this.A;
    const back: GPUBuffer = A.backs.pop(), id = this.tick;
    const n = Math.min(4, this.lag), eye = this.eye.clone().addScaledVector(this.vel, n), turn = this.turn.clone();
    for (let i = 0; i < n; i++) turn.premultiply(this.spin);
    const stand = standFor(cam, eye, turn.normalize());
    matrixOf(stand, this.m).toArray(this.cam);
    d.queue.writeBuffer(A.cams, 0, this.cam);
    const enc = d.createCommandEncoder({ label: 'inmask.ahead' }), e = enc.beginRenderPass(A.desc);
    e.setBindGroup(0, A.g); e.setVertexBuffer(0, w.buf);
    if (w.single) { e.setPipeline(P.one); e.draw(w.single); }
    if (w.count > w.single) { e.setPipeline(P.two); e.draw(w.count - w.single, 1, w.single); }
    e.end();
    enc.clearBuffer(A.out);
    const c = enc.beginComputePass({ label: 'inmask.ahead' });
    c.setPipeline(P.cells); c.setBindGroup(0, A.c); c.dispatchWorkgroups(Math.ceil(COLS / 8), Math.ceil(ROWS / 8)); c.end();
    enc.copyBufferToBuffer(A.out, 0, back, 0, bytes);
    d.queue.submit([enc.finish()]);
    this.mapping++; this.since = id;
    inmask.stats.looks++;
    back.mapAsync(1).then(() => {
      const got = Ahead.of(stand, new Float32Array(back.getMappedRange()));
      back.unmap(); this.mapping--;
      if (this.A !== A) { back.destroy(); return; }
      A.backs.push(back);
      if (!got) { this.blind = true; return; }
      this.lag = Math.max(1, Math.min(4, this.tick - id + 1));
      if (this.walls === w && id > this.got) { this.ahead = got; this.got = id; }
    }, () => { this.mapping--; });
  }

  private free() {
    this.use.tiles = null; this.tracked = false;
    if (!this.A) return;
    this.A.tex.destroy(); this.A.cams.destroy(); this.A.out.destroy();
    for (const b of this.A.backs) b.destroy();
    this.A = null; this.ahead = null;
  }
}
