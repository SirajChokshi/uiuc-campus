// Serves the engine's whole-file reads from the side data in <data>/boot/ (tools/cutover/boot/prepare.mjs).
// Small files come together in one pack, large ones start early, and big BC7 arrays arrive with their lower mips
// only. The plugins reading them are unchanged: the top mips are written into the same textures afterwards.
import { chainSizes } from './boot-bc7.js';
import { headOf, taken } from './boot-early.js';
import { slimIndex } from './mpold.js';

const pipe = async (b, T) => new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(T)).arrayBuffer());
export const inflate = (b) => pipe(b, new DecompressionStream('deflate-raw'));

/** A deflate stream of stored blocks. */
function stored(b) {
  const n = Math.max(1, Math.ceil(b.length / 65535)), out = new Uint8Array(b.length + n * 5);
  for (let i = 0; i < n; i++) {
    const len = Math.min(65535, b.length - i * 65535), o = i * 65540;
    out[o] = i === n - 1 ? 1 : 0; out[o + 1] = len & 255; out[o + 2] = len >> 8; out[o + 3] = ~len & 255; out[o + 4] = (~len >> 8) & 255;
    out.set(b.subarray(i * 65535, i * 65535 + len), o + 5);
  }
  return out;
}
const typeOf = (f) => (f.endsWith('.json') ? 'application/json' : f.endsWith('.webp') ? 'image/webp' : f.endsWith('.jpg') ? 'image/jpeg' : 'application/octet-stream');

/** Fetches the index, or null when the build has none. */
export async function readIndex(base, file, get) {
  if (!file) return null;
  try {
    const r = await taken(new URL(file, base).href, undefined, get);
    if (!r.ok) return null;
    const I = JSON.parse(new TextDecoder().decode(await inflate(await r.arrayBuffer())));
    return I.v === 2 ? I : null;
  } catch { return null; }
}

/**
 * get(p, init) is the engine's own reader. Returns { get, fill(), pending(), stats }.
 * `coarse`: whether BC7 arrays may start without their top mips.
 */
export function bootData({ base, index, get, device, coarse, wanted = () => true }) {
  const root = new URL(base).href, stats = { served: 0, ahead: 0, arrays: 0, filled: 0, missed: 0 };
  index = slimIndex(index);
  const body = async (p, init) => new Uint8Array(await (await get(p, init)).arrayBuffer());
  const pack = body('boot/files.bin', headOf(index.head)).catch(() => null);
  async function range(p, lo, hi) {
    const r = await get(p, { headers: { range: `bytes=${lo}-${hi - 1}` } }), b = new Uint8Array(await r.arrayBuffer());
    const out = r.status === 206 ? b : b.subarray(lo, hi);
    if (out.length !== hi - lo) throw new Error(`${p}: short read`);
    return out;
  }
  /** Reads several [lo, hi) ranges, a few at a time. */
  async function ranges(p, list) {
    const out = new Array(list.length);
    let i = 0;
    await Promise.all(Array.from({ length: Math.min(4, list.length) }, async () => { while (i < list.length) { const k = i++; out[k] = await range(p, ...list[k]); } }));
    return out;
  }
  const early = new Map(), jobs = [];
  let watching = 0, filling = null;

  // ---- writes of rebuilt arrays are noted, so their top mips can follow
  const owners = new Map(); // byte length -> arrays of that size
  let trimmedTop = null;
  let undo = null;
  function watch() {
    if (watching++ || undo) return;
    const q = device.queue, own = Object.getOwnPropertyDescriptor(q, 'writeTexture'), orig = q.writeTexture;
    let taken = new Map();
    let on = true;
    const mine = function (dst, data, lay, size) {
      if (!on) return orig.call(q, dst, data, lay, size);
      const T = trimmedTop;
      if (T && !T.write && !dst?.mipLevel && ArrayBuffer.isView(data) && data.buffer.byteLength === T.total && data.byteLength === T.top && T.mark(data)) {
        T.write = { dst: { texture: dst.texture, mipLevel: 0 }, lay: { bytesPerRow: lay.bytesPerRow, rowsPerImage: lay.rowsPerImage }, size: Array.isArray(size) ? [...size] : size };
      }
      if (dst?.texture?.format === 'bc7-rgba-unorm' && Array.isArray(dst.origin) && Array.isArray(size)) {
        const buf = data instanceof ArrayBuffer ? data : data?.buffer, A = buf && owners.get(buf.byteLength);
        const slot = `${dst.mipLevel ?? 0}:${dst.origin[2] ?? 0}`;
        let seen = taken.get(dst.texture);
        const was = seen?.get(slot);
        if (was) was.dead = true;
        if (A && !data.byteOffset && A.mark(buf)) {
          const off = lay?.offset ?? 0, l = Math.floor(off / A.per), within = off - l * A.per;
          let m = 0, o = 0; while (m < A.mips && o < within) o += A.S[m++];
          if (o === within && m < A.drops[l]) {
            const w = { l, at: o, dst: { texture: dst.texture, mipLevel: dst.mipLevel ?? 0, origin: [...dst.origin] }, lay: { bytesPerRow: lay.bytesPerRow, rowsPerImage: lay.rowsPerImage }, size: [...size] };
            A.writes.push(w);
            (seen ?? taken.set(dst.texture, (seen = new Map())).get(dst.texture)).set(slot, w);
          }
        }
      }
      return orig.call(q, dst, data, lay, size);
    };
    q.writeTexture = mine;
    undo = () => {
      on = false; undo = null; taken = new Map();
      // A wrapper put on top of this one, as r-tod does, stays; this one then only passes writes on.
      if (q.writeTexture !== mine) return;
      if (own) Object.defineProperty(q, 'writeTexture', own); else delete q.writeTexture;
    };
  }

  function rebuild(A, low) {
    // Split over a few workers.
    const per = (l) => A.per - A.S.slice(0, A.drops[l]).reduce((a, b) => a + b, 0);
    const n = Math.max(1, Math.min(4, A.drops.length, (navigator.hardwareConcurrency || 4) - 2)), step = Math.ceil(A.drops.length / n);
    const parts = [];
    for (let l = 0, at = 0; l < A.drops.length; l += step) {
      const drops = A.drops.slice(l, l + step), len = drops.reduce((s, _, i) => s + per(l + i), 0), part = low.slice(at, at + len);
      at += len;
      parts.push(new Promise((ok, no) => {
        const w = new Worker(new URL('./boot-work.js', import.meta.url), { type: 'module' });
        w.onmessage = ({ data }) => { w.terminate(); ok(new Uint8Array(data)); };
        w.onerror = (e) => { w.terminate(); no(new Error(e.message)); };
        w.postMessage({ w: A.w, h: A.h, mips: A.mips, drops, low: part }, [part.buffer]);
      }));
    }
    return Promise.all(parts).then((list) => { const out = new Uint8Array(A.size); let o = 0; for (const p of list) { out.set(p, o); o += p.length; } return out; });
  }

  /** The lower mips of every layer, one after another. */
  async function lower(A) {
    if (A.low) return inflate(await body(A.low));
    const parts = await ranges(A.file, A.cuts.map((c, l) => [l * A.per + c, (l + 1) * A.per]));
    const low = new Uint8Array(parts.reduce((s, b) => s + b.length, 0));
    let o = 0; for (const b of parts) { low.set(b, o); o += b.length; }
    return low;
  }

  async function array(f, spec) {
    const S = chainSizes(spec.w, spec.h, spec.mips), A = { ...spec, file: f, S, per: S.reduce((a, b) => a + b, 0), writes: [] };
    A.cuts = A.drops.map((d) => S.slice(0, d).reduce((a, b) => a + b, 0));
    const out = await rebuild(A, await lower(A));
    // The first block of the last layer's kept levels tells this buffer from any other of its size.
    const l = A.drops.length - 1, at = l * A.per + S.slice(0, A.drops[l]).reduce((a, b) => a + b, 0), sig = out.slice(at, at + 32);
    A.mark = (buf) => { const v = new Uint8Array(buf, at, 32); for (let i = 0; i < 32; i++) if (v[i] !== sig[i]) return false; return true; };
    owners.set(A.size, A); jobs.push(A); stats.arrays++;
    watch();
    return A.zipped ? stored(out) : out;
  }

  /** An RGBA8 chain without its top mip, which is enlarged from the next one until the real one follows. */
  async function trimmed(f, spec) {
    const b = await inflate(await body(spec.to)), E = spec.size, h = E >> 1;
    let total = 0; for (let e = E; e >= 1; e >>= 1) total += e * e * 4 * spec.layers;
    const out = new Uint8Array(total);
    for (let e = h, i = 0, o = E * E * 4 * spec.layers; e >= 1; e >>= 1) { const n = e * e * 4; out.set(b.subarray(i, i + n), o); i += n; o += n * spec.layers; }
    const u = new Uint32Array(out.buffer), v = new Uint32Array(b.buffer, b.byteOffset, h * h);
    for (let y = 0; y < E; y++) for (let x = 0, r = (y >> 1) * h; x < E; x++) u[y * E + x] = v[r + (x >> 1)];
    // The plugin inflates into a buffer of its own, so the write is known by its sizes and a row of its pixels.
    const row = (E >> 1) * E * 4, sig = out.slice(row, row + 256);
    const job = trimmedTop = { file: f, top: E * E * 4, total, write: null, mark: (d) => new Uint8Array(d.buffer, d.byteOffset + row, 256).every((v, i) => v === sig[i]) };
    jobs.push(job); stats.arrays++;
    watch();
    return stored(out);
  }

  // Files that several workers read whole.
  const shared = new Map();
  function once(f) {
    let p = shared.get(f);
    if (!p) {
      shared.set(f, (p = body(f)));
      const forget = () => shared.delete(f);
      p.then(() => setTimeout(forget, 60000), forget);
    }
    return p;
  }

  function source(f) {
    if (coarse && index.arrays[f] && !filling) return () => array(f, index.arrays[f]);
    if (coarse && index.trims[f] && !filling) return () => trimmed(f, index.trims[f]);
    const e = index.files[f];
    if (!e) return null;
    if (e[0] < 0) return () => (e[4] ? once(f) : body(f));
    return async () => { const p = await pack; if (!p) throw new Error('no pack'); const b = p.subarray(e[0], e[0] + e[1]); return e[2] ? inflate(b) : b; };
  }
  const begin = (f) => { const p = source(f)(); p.catch(() => {}); early.set(f, p); return p; };
  for (const f of [...Object.keys(index.arrays), ...Object.keys(index.trims), ...Object.keys(index.files).filter((k) => index.files[k][3] && index.files[k][0] < 0)]) {
    if (wanted(f) && source(f)) { begin(f); stats.ahead++; }
  }

  async function fillOne(A) {
    if (A.top) {
      const all = await inflate(await body(A.file));
      device.queue.writeTexture(A.write.dst, all.subarray(0, A.top), A.write.lay, A.write.size);
      stats.filled++;
      return;
    }
    const layers = [...new Set(A.writes.filter((w) => !w.dead).map((w) => w.l))];
    const put = (l, top) => {
      for (const w of A.writes) if (w.l === l && !w.dead) { device.queue.writeTexture(w.dst, top, { offset: w.at, ...w.lay }, w.size); w.dead = true; }
      stats.filled++;
    };
    if (layers.length && A.zipped) {
      const all = await inflate(await body(A.file));
      for (const l of layers) put(l, all.subarray(l * A.per, l * A.per + A.cuts[l]));
    } else {
      // A few layers at a time, so that the game's own reads get through.
      for (let i = 0, n = 1; i < layers.length; i += n) {
        n = Math.max(1, Math.min(4, Math.floor(4e6 / A.per)));
        const some = layers.slice(i, i + n);
        // Neighbours whose kept mips are small come in one read.
        if (some.length > 1 && some.every((l, k) => l === some[0] + k && A.per - A.cuts[l] < 512e3)) {
          const all = await range(A.file, some[0] * A.per, some[some.length - 1] * A.per + A.cuts[some[some.length - 1]]);
          some.forEach((l, k) => put(l, all.subarray(k * A.per, k * A.per + A.cuts[l])));
          continue;
        }
        const tops = await ranges(A.file, some.map((l) => [l * A.per, l * A.per + A.cuts[l]]));
        some.forEach((l, k) => put(l, tops[k]));
      }
    }
    A.writes = [];
  }

  // Sets of images read by workers: the whole set in one read, each image handed over once.
  const sets = new Map();
  for (const s of index.sets ?? []) for (const f in s.at) sets.set(f, s);
  async function fromSet(s, f) {
    const end = () => { for (const k in s.at) sets.delete(k); s.got = null; };
    if (!s.got) { s.got = range('boot/files.bin', s.from, s.to); s.left = Object.keys(s.at).length; setTimeout(end, 60000); }
    const [o, n] = s.at[f];
    sets.delete(f);
    const all = s.got;
    if (!--s.left) end();
    return (await all).slice(o - s.from, o - s.from + n).buffer;
  }

  return {
    stats,
    /** Bytes of a file a worker reads whole, or null when it should read it itself. */
    whole(f) {
      const s = sets.get(f);
      if (s) return fromSet(s, f);
      if (!f.startsWith('ultra/') || index.arrays[f] || index.trims[f]) return null;
      const e = index.files[f];
      if (e && e[0] >= 0) return source(f)().then((b) => b.slice().buffer);
      return once(f).then((b) => b.slice().buffer);
    },
    async get(p, init) {
      if (init) return get(p, init);
      const url = new URL(p, root).href, f = url.startsWith(root) ? decodeURI(url.slice(root.length)) : null;
      if (!f || !(early.has(f) || source(f))) return get(p, init);
      const job = early.get(f) ?? begin(f);
      // Large bodies are handed over once.
      if (index.arrays[f] || index.trims[f] || index.files[f]?.[0] < 0) early.delete(f);
      try { const b = await job; stats.served++; return new Response(b, { headers: { 'content-type': typeOf(f), 'content-length': String(b.byteLength) } }); }
      catch { return get(p, init); }
    },
    /** The plugins are built: stop watching writes and let go of what nobody asked for. */
    built() { undo?.(); early.clear(); },
    pending: () => (filling && jobs.length ? jobs.length : 0),
    fill() {
      undo?.();
      return (filling ??= (async () => {
        while (jobs.length) {
          const A = jobs[0];
          if (A.top ? !A.write : !A.writes.length) { stats.missed++; jobs.shift(); continue; }
          try { await fillOne(A); } catch (e) { console.warn('boot: filling plugin textures failed', e); try { await fillOne(A); } catch (x) { console.error('boot:', x); } }
          jobs.shift();
        }
        owners.clear(); trimmedTop = null;
      })());
    },
  };
}
