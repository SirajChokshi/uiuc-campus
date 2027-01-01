import type { N } from '../../tsl.ts';

let open: Batch | null = null;
let mine = false;
const guarded = new WeakMap<object, Set<string>>();

function guard(o: N, k: string) {
  const f = o?.[k];
  if (typeof f !== 'function') return;
  o[k] = function (this: N, a: N, b: N, c: N, d: N, e: N) {
    if (open !== null && !mine) open.flush();
    switch (arguments.length) {
      case 0: return f.call(this);
      case 1: return f.call(this, a);
      case 3: return f.call(this, a, b, c);
      case 4: return f.call(this, a, b, c, d);
      case 5: return f.call(this, a, b, c, d, e);
      default: return f.apply(this, arguments);
    }
  };
}

function guardOnce(at: N, k: string) {
  if (!at || !Object.prototype.hasOwnProperty.call(at, k) || typeof at[k] !== 'function') return;
  let done = guarded.get(at);
  if (!done) guarded.set(at, (done = new Set()));
  if (done.has(k)) return;
  done.add(k); guard(at, k);
}

function guardAll(o: N, keys: string[]) {
  if (!o) return;
  for (const k of keys) {
    guardOnce(o, k);
    for (let p = Object.getPrototypeOf(o); p && p !== Object.prototype; p = Object.getPrototypeOf(p)) guardOnce(p, k);
  }
}

export const MOST = 16;

export class Batch {
  id = 0;
  submits = 0;
  enc: N = null;
  private held = 0;
  private dev: N; private q: N;
  private list: N[] = [null];
  private desc = { label: 'renderContext_replay' };

  constructor(dev: N) {
    const G: N = globalThis;
    this.dev = dev; this.q = dev.queue;
    guardAll(this.q, ['submit', 'writeBuffer', 'writeTexture', 'copyExternalImageToTexture', 'onSubmittedWorkDone']);
    guardAll(G.GPUBuffer?.prototype, ['destroy']);
    guardAll(G.GPUTexture?.prototype, ['destroy']);
  }

  room() { if (this.held >= MOST) this.flush(); }

  encoder(): N {
    this.room();
    this.held++;
    if (this.enc === null) {
      if (open !== null) open.flush();
      this.enc = this.dev.createCommandEncoder(this.desc);
      open = this;
    }
    return this.enc;
  }

  flush() {
    const e = this.enc;
    if (e === null) return;
    this.enc = null; this.held = 0; open = null; this.id++; this.submits++;
    this.list[0] = e.finish();
    try { this.q.submit(this.list); } finally { this.list[0] = null; }
  }

  send(gpu: N, words: Float32Array | Uint32Array, at: number, count: number) {
    mine = true;
    try { this.q.writeBuffer(gpu, at * 4, words, at, count); } finally { mine = false; }
  }

  allow(on: boolean) { mine = on; }
}
