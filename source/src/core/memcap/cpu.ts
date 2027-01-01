

import { noteCounter } from '../bitmap-counter.ts';
import { wrap } from './gpu.ts';

type Any = any;

export const LEAST = 32 << 10;
const LEAST_PX = 16 << 10;
export const WALK = 800, WIDE = 256;
const SLOW = 1;
export const PER_CHAR = 100;
export const KEPT_CHARS = 400_000;

export const shaderBytes = (programChars: number) => Math.min(Math.max(0, programChars || 0), KEPT_CHARS) * PER_CHAR;

interface Rec { n: number; ref: WeakRef<Any>; live: boolean; young: boolean; }

export class Tally {
  bytes = 0;
  young = 0;
  count = 0;
  collected = 0;
  survive: number;
  private recs = new WeakMap<object, Rec>();
  private refs: Rec[] = [];
  private at = 0;
  private size: (o: Any) => number;
  private keepEmpty: boolean;

  private most: number;

  constructor(size: (o: Any) => number, survive: number, most: number, keepEmpty = false) { this.size = size; this.survive = survive; this.most = most; this.keepEmpty = keepEmpty; }

  get live() { return this.bytes - this.young * (1 - this.survive); }

  has(o: object) { return this.recs.has(o); }
  on(o: object, n: number) {
    if (this.recs.has(o)) return;
    const r: Rec = { n, ref: new WeakRef(o), live: true, young: true };
    this.recs.set(o, r); this.refs.push(r);
    this.bytes += n; this.young += n; this.count++;
  }
  private set(r: Rec, n: number) {
    this.bytes += n - r.n;
    if (r.young) this.young += n - r.n;
    r.n = n;
  }
  private off(r: Rec) { this.set(r, 0); r.live = false; this.count--; }
  drop(o: object) {
    const r = this.recs.get(o);
    if (!r) return;
    this.off(r); this.recs.delete(o);
  }
  private look(r: Rec) {
    if (!r.live) return;
    const o = r.ref.deref();
    if (o === undefined) { this.collected += r.n; this.off(r); return; }
    const n = this.size(o);
    if (n !== r.n) this.set(r, n);
    if (n === 0 && !this.keepEmpty) this.drop(o);
  }
  sweep(most: number) {
    const refs = this.refs;
    for (let i = Math.min(most, refs.length); i > 0 && refs.length; i--) {
      if (this.at >= refs.length) this.at = 0;
      const r = refs[this.at];
      this.look(r);
      if (r.live) { this.at++; continue; }
      refs[this.at] = refs[refs.length - 1]; refs.pop();
    }
  }
  settle(learn = true) {
    let born = 0, kept = 0, w = 0;
    const refs = this.refs;
    for (let i = 0; i < refs.length; i++) {
      const r = refs[i];
      if (r.young && r.live) { born += r.n; this.look(r); if (r.live) kept += r.n; } else this.look(r);
      if (!r.live) continue;
      r.young = false; refs[w++] = r;
    }
    refs.length = w; this.at = 0; this.young = 0;
    if (learn && born > 32 << 20) this.survive = Math.min(this.most, Math.max(0.05, this.survive * 0.7 + (kept / born) * 0.3));
  }
}

const px = (o: Any) => o.width * o.height * 4;

export class CpuCount {
  readonly arrays = new Tally((b) => b.byteLength, 0.1, 0.25);
  readonly bitmaps = new Tally(px, 0.8, 0.9);
  readonly canvases = new Tally(px, 0.15, 0.3, true);
  private Bitmap: Any;
  private left = 0;
  cut = 0;

  constructor(G: Any = globalThis) { this.Bitmap = G.ImageBitmap; }

  array(d: Any) {
    if (d === null || typeof d !== 'object') return;
    const b = ArrayBuffer.isView(d) ? d.buffer : d;
    const n = b.byteLength;
    if (n >= LEAST && b instanceof ArrayBuffer) this.arrays.on(b, n);
  }

  bitmap(b: Any) {
    const n = px(b);
    if (n >= LEAST_PX) this.bitmaps.on(b, n);
  }

  message(v: Any) {
    this.left = WALK;
    this.walk(v, 0);
    if (this.left <= 0) this.cut++;
  }
  private walk(v: Any, depth: number) {
    if (ArrayBuffer.isView(v) || v instanceof ArrayBuffer) { this.array(v); return; }
    if (this.Bitmap !== undefined && v instanceof this.Bitmap) { this.bitmap(v); return; }
    if (depth > 6) return;
    if (Array.isArray(v)) {
      const n = Math.min(v.length, WIDE);
      for (let i = 0; i < n && this.left > 0; i++) { this.left--; const x = v[i]; if (x !== null && typeof x === 'object') this.walk(x, depth + 1); }
    } else if (v instanceof Map) {
      let n = Math.min(WIDE, this.left);
      for (const x of v.values()) {
        if (n-- <= 0 || this.left <= 0) break;
        this.left--;
        if (x !== null && typeof x === 'object') this.walk(x, depth + 1);
      }
    } else {
      let n = WIDE;
      for (const k in v) {
        if (n-- <= 0 || this.left <= 0) break;
        this.left--;
        const x = v[k];
        if (x !== null && typeof x === 'object') this.walk(x, depth + 1);
      }
    }
  }
  hear(v: Any) { if (v !== null && typeof v === 'object') this.message(v); }

  sweep(most = 200) { this.arrays.sweep(most); this.bitmaps.sweep(most >> 2); this.canvases.sweep(most >> 1); }
  settle(learn = true) { this.arrays.settle(learn); this.bitmaps.settle(learn); this.canvases.settle(learn); }
}

export function countCpu(G: Any = globalThis): CpuCount | null {
  if (typeof WeakRef !== 'function') return null;
  const c = new CpuCount(G), P = (n: string) => G[n]?.prototype;
  const seenBitmap = (b: Any) => { try { c.bitmap(b); } catch {   } return b; };
  const seenBody = (b: Any) => { try { c.array(b); } catch {   } return b; };

  wrap(G, 'createImageBitmap', (was) => {
    const f = function (...a: Any[]) {
      const p = was.apply(G, a);
      return p && typeof p.then === 'function' ? p.then(seenBitmap) : p;
    };
    noteCounter(f, was, seenBitmap);
    return f;
  });
  wrap(P('OffscreenCanvas'), 'transferToImageBitmap', (was) => function (this: Any) { return seenBitmap(was.call(this)); });
  wrap(P('ImageBitmap'), 'close', (was) => function (this: Any) {
    const r = was.call(this);
    try { c.bitmaps.drop(this); } catch {   }
    return r;
  });

  for (const n of ['HTMLCanvasElement', 'OffscreenCanvas']) wrap(P(n), 'getContext', (was) => function (this: Any, kind: string, o?: Any) {
    const x = arguments.length > 1 ? was.call(this, kind, o) : was.call(this, kind);
    if (x && kind === '2d') try { c.canvases.on(this, px(this)); } catch {   }
    return x;
  });

  const body = (was: Any) => function (this: Any) {
    const p = was.call(this);
    return p && typeof p.then === 'function' ? p.then(seenBody) : p;
  };
  wrap(P('Response'), 'arrayBuffer', body); wrap(P('Blob'), 'arrayBuffer', body);

  const W = P('Worker'), on = W && Object.getOwnPropertyDescriptor(W, 'onmessage');
  if (on?.set && on.get && on.configurable) {
    const watched = new WeakSet<object>(), set = on.set;
    const listener = () => {
      let rest = 0;
      return (e: Any) => {
        try {
          const v = e.data;
          if (v === null || typeof v !== 'object') return;
          const t = performance.now();
          if (t < rest) return;
          c.hear(v);
          const ms = performance.now() - t;
          if (ms > SLOW) rest = t + ms * 200;
        } catch {   }
      };
    };
    Object.defineProperty(W, 'onmessage', { ...on, set(this: Any, f: Any) {
      if (f) try { if (!watched.has(this)) { watched.add(this); this.addEventListener('message', listener()); } } catch {   }
      set.call(this, f);
    } });
  }
  wrap(W, 'postMessage', (was) => function (this: Any, m: Any, t?: Any) {
    if (arguments.length < 2) return was.call(this, m);
    const r = was.call(this, m, t);
    if (t) try {
      const list = Array.isArray(t) ? t : t.transfer;
      if (Array.isArray(list)) for (let i = 0; i < list.length; i++) { const o = list[i]; if (o instanceof ArrayBuffer) c.arrays.drop(o); else if (o && typeof o === 'object') c.bitmaps.drop(o); }
    } catch {   }
    return r;
  });

  const Q = P('GPUQueue');
  wrap(Q, 'writeBuffer', (was) => function (this: Any, b: Any, at: number, d: Any, from?: number, n?: number) {
    const r = n !== undefined ? was.call(this, b, at, d, from, n) : from !== undefined ? was.call(this, b, at, d, from) : was.call(this, b, at, d);
    try { if (n === undefined ? d.byteLength >= LEAST : n * (d.BYTES_PER_ELEMENT ?? 1) >= LEAST) c.array(d); } catch {   }
    return r;
  });
  wrap(Q, 'writeTexture', (was) => function (this: Any, to: Any, d: Any, lay: Any, size: Any) {
    const r = was.call(this, to, d, lay, size);
    try { if (d.byteLength >= LEAST) c.array(d); } catch {   }
    return r;
  });
  return c;
}
