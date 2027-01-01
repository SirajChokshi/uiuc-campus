import * as THREE from 'three/webgpu';
import { T, Fn, type N } from '../../tsl.ts';

const ATTR_STORAGE = 3, STORAGE = 0x80;
const SHIFT = 3, SIDE = 1 << SHIFT;

class Fill extends (THREE.Node as N) {
  store: DepthStore;
  constructor(store: DepthStore) { super('void'); this.store = store; this.updateBeforeType = (THREE as N).NodeUpdateType.FRAME; }
  updateBefore(frame: N) { frame.updateBeforeNode(this.store.pass); this.store.fill(); }
}

class DepthRead extends (THREE.Node as N) {
  store: DepthStore;
  stNode: N;
  constructor(store: DepthStore, st: N) { super('float'); this.store = store; this.stNode = T.nodeObject(st); }
  setup(b: N) { this.store.note(b); return null; }
  analyze(b: N, output: N) {
    const p = b.getNodeProperties(this);
    if (!p.outputNode) b.flowBuildStage((p.outputNode = this.store.source(b, this.stNode)), 'setup');
    super.analyze(b, output);
  }
}

export class DepthStore {
  readonly pass: N;
  private r: N;
  private depth: N;
  private proj: N;
  private attr: N = new THREE.StorageBufferAttribute(4, 1);
  private room = 0;
  private buf: N = T.storage(this.attr, 'float').toReadOnly();
  private out: N = T.storage(this.attr, 'float');
  private dims: N = T.uniform(new THREE.Vector4(1, 1, 0, 0)).setGroup(T.renderGroup);
  private stride: N = T.uniform(SIDE * SIDE, 'uint').setGroup(T.renderGroup);
  private kernel: N;
  private groups = [1, 1, 1];
  private filler: N = new Fill(this);
  private looped = new WeakMap<object, boolean>();

  static make(depth: N, proj: N, renderer: THREE.WebGPURenderer): DepthStore | null {
    const b = (renderer as N).backend, pass = depth?.passNode;
    if (!b?.isWebGPUBackend || !b.device || b.compatibilityMode || !pass?.isPassNode || pass.options?.samples !== 0) return null;
    return new DepthStore(depth, proj, renderer);
  }

  private constructor(depth: N, proj: N, r: N) {
    this.r = r; this.depth = depth; this.proj = proj; this.pass = depth.passNode;
    this.kernel = T.computeKernel(Fn(() => {
      const c = T.globalId.xy.toVar();
      const raw = depth.load(T.min(c, T.uvec2(this.dims.zw))).r;
      this.out.element(this.index(c)).assign(proj.w.div(proj.z.add(raw)));
    })(), [SIDE, SIDE]);
    this.kernel.name = 'depth store';
  }

  read(st: N): N { return new DepthRead(this, st); }

  note(b: N) { if (b.context.nodeLoop && b.shaderStage === 'fragment') this.looped.set(b, true); }

  source(b: N, st: N): N {
    if (!this.looped.get(b)) return this.proj.w.div(this.proj.z.add(this.depth.sample(st).r));
    b.addSequentialNode(this.filler);
    return this.buf.element(this.index(T.uvec2(T.clamp(T.floor(T.clamp(st, 0, 1).mul(this.dims.xy)), 0, this.dims.zw))));
  }

  private index(c: N): N {
    const s = T.uint(SHIFT), m = T.uint(SIDE - 1);
    const tile = c.y.shiftRight(s).mul(this.stride).add(c.x.shiftRight(s).shiftLeft(T.uint(2 * SHIFT)));
    return tile.add(c.y.bitAnd(m).shiftLeft(s)).add(c.x.bitAnd(m));
  }

  release() {
    if (!this.room) return;
    const old = this.attr;
    this.room = 0;
    this.attr = new THREE.StorageBufferAttribute(4, 1);
    this.buf.value = this.out.value = this.attr;
    old.dispose();
  }

  fill() {
    const { width: w, height: h } = this.pass.renderTarget, tx = Math.ceil(w / SIDE), ty = Math.ceil(h / SIDE), stride = tx * SIDE * SIDE;
    if (stride * ty > this.room) {
      const old = this.attr, be = this.r.backend;
      this.room = stride * ty;
      this.attr = new THREE.StorageBufferAttribute(4, 1);
      be.get(this.attr).buffer = be.device.createBuffer({ label: 'depth store', size: this.room * 4, usage: STORAGE });
      this.r._attributes.update(this.attr, ATTR_STORAGE);
      this.buf.value = this.out.value = this.attr;
      old.dispose();
    }
    this.dims.value.set(w, h, w - 1, h - 1);
    this.stride.value = stride;
    this.groups[0] = tx; this.groups[1] = ty;
    this.r.compute(this.kernel, this.groups);
  }
}
