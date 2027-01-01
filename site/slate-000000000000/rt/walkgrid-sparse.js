// Holds a map-sized grid on the CPU without its empty stretches. Each row keeps one background cell and the runs of
// cells that differ from it. Whole numbers that fit 16 bits are kept in 16. Reading back gives the same bits.
// Packing runs in short slices after load; until it is done the grid is read as given.

const GAP = 8;   // background cells a run may carry rather than start another
const SLICE = 3; // milliseconds of packing per turn

/** Bytes of every grid held here, as given and as kept now. */
export const sparseStats = { given: 0, kept: 0, packed: 0, waiting: 0, ms: 0 };

const later = (f) => setTimeout(f, 0);

// Readers are made apart from the packer, so that they hold nothing of the source.
const reader = (first, back, runs, cells, per, wide) => (x0, z0, x1, z1, out, stride, at) => {
  const to = wide ? new Uint32Array(out.buffer, out.byteOffset, out.length) : out;
  const len = (x1 - x0) * per;
  for (let j = z0; j < z1; j++, at += stride * per) {
    if (per === 1) to.fill(back[j], at, at + len);
    else {
      for (let c = 0; c < per; c++) to[at + c] = back[j * per + c];
      for (let k = per; k < len; k *= 2) to.copyWithin(at + k, at, at + Math.min(k, len - k));
    }
    for (let r = first[j] * 3, e = first[j + 1] * 3; r < e; r += 3) {
      const a = runs[r];
      if (a >= x1) break;
      const b = runs[r + 1];
      if (b <= x0) continue;
      const lo = a > x0 ? a : x0, hi = b < x1 ? b : x1, from = (runs[r + 2] + lo - a) * per, n = (hi - lo) * per, dst = at + (lo - x0) * per;
      for (let k = 0; k < n; k++) to[dst + k] = cells[from + k];
    }
  }
};

/** Yields between rows; returns the packed reader, or null when packing saves little. */
function* pack(src, w, h, per) {
  const four = src.BYTES_PER_ELEMENT === 4;
  const bits = four ? new Uint32Array(src.buffer, src.byteOffset, src.length) : src;
  let narrow = four;
  for (let j = 0; j < h && narrow; j++) {
    for (let i = j * w * per, e = i + w * per; i < e; i++) {
      const v = src[i];
      if (!(v >= 0 && v <= 65535 && (v | 0) === v) || (v === 0 && 1 / v < 0)) { narrow = false; break; }
    }
    yield;
  }
  const N = narrow ? Uint16Array : four ? Uint32Array : src.constructor, from = narrow ? src : bits;
  const first = new Uint32Array(h + 1), back = new N(h * per), pick = new Int32Array(16);
  const quad = !four && per === 1 && !(w & 3) && !(src.byteOffset & 3) ? new Uint32Array(src.buffer, src.byteOffset, src.length >> 2) : null;
  let runs = new Uint32Array(3 * 4096), n = 0, held = 0;
  const differs = (p, q) => { for (let c = 0; c < per; c++) if (bits[p + c] !== bits[q + c]) return true; return false; };
  for (let j = 0; j < h; j++) {
    const o = j * w * per;
    // The background is whichever of a few sampled cells turns up most.
    let bg = o, most = 0;
    for (let q = 0; q < 16; q++) pick[q] = o + Math.floor((q * (w - 1)) / 15) * per;
    for (let s = 0; s < 16; s += 3) {
      let k = 0;
      for (let q = 0; q < 16; q++) if (!differs(pick[s], pick[q])) k++;
      if (k > most) { most = k; bg = pick[s]; if (k > 8) break; }
    }
    for (let c = 0; c < per; c++) back[j * per + c] = from[bg + c];
    const v = bits[bg], v4 = (v * 0x01010101) >>> 0, o4 = o >> 2;
    let start = -1, end = 0;
    for (let i = 0; i <= w; i++) {
      if (i < w) {
        if (quad) {
          if (!(i & 3) && quad[o4 + (i >> 2)] === v4) { i += 3; continue; }
          if (bits[o + i] === v) continue;
        } else if (per === 1 ? bits[o + i] === v : !differs(o + i * per, bg)) continue;
        if (start >= 0 && i - end < GAP) { end = i + 1; continue; }
      }
      if (start >= 0) {
        if (n * 3 === runs.length) { const more = new Uint32Array(runs.length * 2); more.set(runs); runs = more; }
        runs[n * 3] = start; runs[n * 3 + 1] = end; runs[n * 3 + 2] = held; n++;
        held += end - start;
      }
      start = i; end = i + 1;
    }
    first[j + 1] = n;
    if (first.byteLength + back.byteLength + n * 12 + held * per * N.BYTES_PER_ELEMENT > src.byteLength * 0.8) return null;
    yield;
  }
  runs = runs.slice(0, n * 3);
  const cells = new N(held * per);
  for (let j = 0; j < h; j++) {
    for (let r = first[j] * 3; r < first[j + 1] * 3; r += 3) {
      const a = (j * w + runs[r]) * per, to = runs[r + 2] * per, len = (runs[r + 1] - runs[r]) * per;
      for (let k = 0; k < len; k++) cells[to + k] = from[a + k];
    }
    yield;
  }
  return { read: reader(first, back, runs, cells, per, four && !narrow), bytes: first.byteLength + back.byteLength + runs.byteLength + cells.byteLength };
}

// One grid packs at a time.
let chain = Promise.resolve();
function soon(job, done) {
  sparseStats.waiting++;
  chain = chain.then(() => new Promise((ok) => {
    const turn = () => {
      const t = performance.now();
      let r;
      try { do r = job.next(); while (!r.done && performance.now() - t < SLICE); } catch { r = { done: true, value: null }; }
      sparseStats.ms += performance.now() - t;
      if (!r.done) return later(turn);
      sparseStats.waiting--;
      done(r.value); ok();
    };
    later(turn);
  }));
}

const plain = (src, w, per) => (x0, z0, x1, z1, out, stride, at) => {
  for (let j = z0; j < z1; j++, at += stride * per) out.set(src.subarray((j * w + x0) * per, (j * w + x1) * per), at);
};

/**
 * `src` holds w x h cells of `per` elements and must not change afterwards. Returns copy(x0, z0, x1, z1, out, stride, at),
 * which writes cells [x0, x1) x [z0, z1) into `out` (of src's type), the first at element `at`, rows `stride` cells apart.
 */
export function sparse(src, w, h, per) {
  let read = plain(src, w, per);
  const given = src.byteLength;
  sparseStats.given += given; sparseStats.kept += given;
  if (w && h && src.length >= w * h * per && (src.BYTES_PER_ELEMENT === 1 || src instanceof Float32Array)) {
    const job = pack(src, w, h, per);
    soon(job, (r) => { if (r) { read = r.read; sparseStats.kept += r.bytes - given; sparseStats.packed++; } });
  }
  return (x0, z0, x1, z1, out, stride, at) => read(x0, z0, x1, z1, out, stride, at);
}
