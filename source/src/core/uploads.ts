import * as THREE from 'three/webgpu';

type Any = any;

const MOST = 512 << 10, WIDEST = 8 << 20;

class Mirror {
  view: ArrayBufferView;
  now: Uint32Array; was: Uint32Array;
  per: number;
  pass = -1; upto = 0;
  lo = 0; hi = 0;
  constructor(a: ArrayBufferView) {
    this.view = a; this.per = 4 / (a as Uint32Array).BYTES_PER_ELEMENT;
    this.now = new Uint32Array(a.buffer, a.byteOffset, a.byteLength >> 2);
    this.was = this.now.slice();
  }
  take(from: number, to: number) {
    const now = this.now, was = this.was;
    let i = from, j = to - 1;
    while (i <= j && now[i] === was[i]) i++;
    if (i > j) return false;
    while (now[j] === was[j]) j--;
    if (j - i > 128) was.set(now.subarray(i, j + 1), i); else for (let k = i; k <= j; k++) was[k] = now[k];
    this.lo = i; this.hi = j + 1;
    return true;
  }
}

const plain = (a: Any, most = MOST): a is ArrayBufferView => (a?.BYTES_PER_ELEMENT === 4 || a?.BYTES_PER_ELEMENT === 2) && a.byteLength > 0 && a.byteLength <= most && ((a.byteLength | a.byteOffset) & 3) === 0;

export class Uploads {
  private be: Any;
  private attr: (a: Any) => void;
  private cut = { start: 0, count: 0 };
  private cuts = [this.cut];
  private ok: boolean;

  constructor(be: Any) {
    this.be = be; this.attr = be?.updateAttribute;
    this.ok = typeof this.attr === 'function' && typeof be.updateBinding === 'function' && typeof be.getBufferAttribute === 'function' && typeof be.has === 'function';
    if (!this.ok) return;
    be.updateAttribute = (a: Any) => {
      const b = be.getBufferAttribute(a);
      if (b.usage === THREE.DynamicDrawUsage || b._mirrored === true) this.whole(a, b);
      else this.attr.call(be, a);
    };
    const bind = be.updateBinding;
    be.updateBinding = (b: Any) => {
      if (b.isNodeUniformBuffer !== true || !be.has(b)) { bind.call(be, b); return; }
      const d = be.get(b), a = b.buffer;
      if (b.updateRanges.length !== 0 || !plain(a)) d._mirror = undefined;
      else if (d._mirror?.view !== a) d._mirror = new Mirror(a);
      else if (!d._mirror.take(0, d._mirror.now.length)) return;
      bind.call(be, b);
    };
  }

  private mirror(a: Any, b: Any, d: Any, most = MOST): Mirror | null {
    const m: Mirror | undefined = d._mirror;
    if (m !== undefined && m.view === b.array) return m;
    d._mirror = undefined;
    if (b.usage !== THREE.DynamicDrawUsage || !plain(b.array, most) || d._paddedItemSize !== undefined || b.isStorageBufferAttribute || b.isStorageInstancedBufferAttribute || b.isIndirectStorageBufferAttribute) {
      if (m !== undefined) b.clearUpdateRanges();
      return null;
    }
    b.clearUpdateRanges();
    this.attr.call(this.be, a);
    b._mirrored = true;
    return (d._mirror = new Mirror(b.array));
  }

  private push(a: Any, b: Any, m: Mirror, from: number, to: number) {
    if (!m.take(from, to)) return;
    const keep = b.updateRanges;
    this.cut.start = m.lo * m.per; this.cut.count = (m.hi - m.lo) * m.per;
    this.cuts[0] = this.cut;
    b.updateRanges = this.cuts;
    try { this.attr.call(this.be, a); } finally { b.updateRanges = keep; }
  }

  private whole(a: Any, b: Any) {
    const d = this.be.get(b);
    if (b.usage !== THREE.DynamicDrawUsage) { d._mirror = undefined; b._mirrored = false; b.clearUpdateRanges(); this.attr.call(this.be, a); return; }
    if (d._mirror?.view !== b.array) { if (!this.mirror(a, b, d)) this.attr.call(this.be, a); return; }
    const m: Mirror = d._mirror, R: { start: number; count: number }[] = b.updateRanges;
    if (R.length === 0 && b.array.byteLength > MOST) { d._mirror = undefined; b._mirrored = false; this.attr.call(this.be, a); return; }
    m.pass = -1;
    if (R.length === 0) this.push(a, b, m, 0, m.now.length);
    else {
      for (const q of R) this.push(a, b, m, Math.max(0, Math.floor(q.start / m.per)), Math.min(m.now.length, Math.ceil((q.start + q.count) / m.per)));
      b.clearUpdateRanges();
    }
    if (d.version !== undefined) d.version = b.version;
  }

  head(b: Any, copies: number, pass: number) {
    if (!this.ok || b.usage !== THREE.DynamicDrawUsage || b.updateRanges.length !== 0 || !this.be.has(b)) return false;
    const bytes = copies === Infinity ? b.array.byteLength : Math.min(b.array.byteLength, copies * (b.isInterleavedBuffer === true ? b.stride : b.itemSize) * b.array.BYTES_PER_ELEMENT);
    if (bytes > MOST) return false;
    const d = this.be.get(b), m: Mirror | null = d._mirror?.view === b.array ? d._mirror : this.mirror(b, b, d, WIDEST);
    if (m === null) return false;
    const to = Math.min(m.now.length, Math.ceil(bytes / 4)), from = m.pass === pass ? m.upto : 0;
    if (to > from) { this.push(b, b, m, from, to); m.pass = pass; m.upto = to; }
    if (d.version !== undefined) d.version = b.version;
    return true;
  }
}

export function keepBindingKeys(be: Any) {
  const st = be?.isWebGLBackend === true ? be.state : null, target = be?.gl?.UNIFORM_BUFFER;
  if (typeof st?.bindBufferBase !== 'function' || !st.currentBoundBufferBases || target === undefined) return;
  const stock = st.bindBufferBase, gl = st.gl, keys: string[] = [];
  st.bindBufferBase = function (t: number, i: number, buf: Any) {
    if (t !== target) return stock.call(this, t, i, buf);
    const k = keys[i] ?? (keys[i] = `${t}-${i}`), now = this.currentBoundBufferBases;
    if (now[k] === buf) return false;
    gl.bindBufferBase(t, i, buf);
    now[k] = buf;
    return true;
  };
}
