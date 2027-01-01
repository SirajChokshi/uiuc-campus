import type * as THREE from 'three/webgpu';

type Any = any;

const SLICE = 4;
const IN_FLIGHT = 32;
const YIELD = 6;

export interface Host {
  mode(): 'off' | 'warm' | 'live';
  frame(): number;
  busy(): boolean;
  closing(): boolean;
  track(q: Promise<void>): void;
}

export class PreparePass {
  private r: Any;
  private host: Host;
  private done = new WeakSet<object>();
  private met = new WeakSet<object>();
  private waiting: Any[] = [];
  private left = false;
  private yielded = 0;
  private flight = 0;

  constructor(r: Any, host: Host) { this.r = r; this.host = host; }

  get frame() { return this.host.frame(); }

  private settled(ro: Any) {
    const { _pipelines: pipes, backend } = this.r;
    if (pipes.isReady(ro)) return true;
    const p = pipes.has(ro) ? pipes.get(ro).pipeline : undefined;
    return !!p && !!backend.get(p).error;
  }

  step(eye: THREE.Camera, draw: () => void, free = false): boolean {
    const mode = this.host.mode(), r = this.r, pipes = r._pipelines;
    if (mode === 'off') return true;
    const hurry = free || mode === 'warm';
    if (!hurry && this.host.busy() && this.yielded < YIELD) { this.yielded++; this.left = true; return false; }
    this.yielded = 0; this.left = false; this.waiting = [];
    const direct = r._renderObjectDirect, get = pipes._getRenderPipeline;
    const background = !!r.backend.isWebGPUBackend && !this.host.closing();
    let spent = 0;
    pipes._getRenderPipeline = (ro: Any, vs: Any, fs: Any, key: Any, promises: Any) => {
      if (promises || !background || ro.camera !== eye) return get.call(pipes, ro, vs, fs, key, promises);
      const list: Promise<void>[] = [], p = get.call(pipes, ro, vs, fs, key, list);
      for (const q of list) { this.flight++; this.host.track(q.finally(() => this.flight--)); }
      return p;
    };
    r._renderObjectDirect = (object: Any, material: Any, s: Any, camera: Any, lights: Any, group: Any, clip: Any, passId: Any) => {
      if (camera !== eye) return direct.call(r, object, material, s, camera, lights, group, clip, passId);
      const late = !hurry && (this.flight >= IN_FLIGHT || spent > SLICE);
      if (late && !this.met.has(object)) { this.left = true; return; }
      const t = performance.now();
      this.met.add(object);
      const ro = r._objects.get(object, material, s, camera, lights, r._currentRenderContext, clip, passId);
      if ((this.done.has(ro) || this.waiting.includes(ro)) && !pipes._needsRenderUpdate?.(ro)) return;
      if (late && !(pipes.has(ro) && pipes.get(ro).pipeline)) { spent += performance.now() - t; this.left = true; return; }
      direct.call(r, object, material, s, camera, lights, group, clip, passId);
      spent += performance.now() - t;
      if (this.settled(ro)) this.done.add(ro); else this.waiting.push(ro);
    };
    try { draw(); } finally { r._renderObjectDirect = direct; pipes._getRenderPipeline = get; }
    return this.state() === true;
  }

  state(): boolean | null {
    if (this.left) return null;
    this.waiting = this.waiting.filter((ro) => { if (!this.settled(ro)) return true; this.done.add(ro); return false; });
    return this.waiting.length === 0;
  }

  forget() { this.waiting = []; this.left = false; this.yielded = 0; }
}

const passes = new WeakMap<object, PreparePass>();
export const offerPass = (r: THREE.WebGPURenderer, host: Host) => void passes.set(r, new PreparePass(r, host));
export const passOf = (r: THREE.WebGPURenderer): PreparePass | undefined => passes.get(r);
