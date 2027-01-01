// Serves the files of shipped scenery (tools/rebake/ship-core.mjs) out of the prebuilt store, as if they lay in
// folders. `fetch` answers whole and range reads under `base`, so readers keep their paths and offsets.
// Library textures are found by their logical path and checked on every read.
// Runs on the page and in workers. No imports. A missing, foreign or damaged bake throws; nothing falls back.
// The same file is src/cutover/ship-read.js and the engine's rt/ship-read.js.

const ABC = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
const rotl = (x, r) => (x << r) | (x >>> (32 - r));
const mix = (h) => { h = Math.imul((h ^ (h >>> 16)) | 0, 0x85ebca6b); h = Math.imul((h ^ (h >>> 13)) | 0, 0xc2b2ae35); return (h ^ (h >>> 16)) | 0; };
/** src/core/pack-slots.ts `checksum`. */
// Bytes off a word boundary are read through this, a piece at a time.
const PIECE = 16384, piece = new Int32Array(PIECE), pieceBytes = new Uint8Array(piece.buffer);
export function checksum(u) {
  const len = u.byteLength, n = len >>> 2, whole = n & ~3, off = u.byteOffset & 3, step = off ? PIECE : whole || 4;
  const w = off ? piece : new Int32Array(u.buffer, u.byteOffset, n);
  let a = 0x2545f491 ^ len, c = 0x9e3779b9 ^ len, d = 0x7f4a7c15, e = 0x6a09e667, i = 0;
  for (; i < whole; i += step) {
    const m = Math.min(step, whole - i);
    if (off) pieceBytes.set(new Uint8Array(u.buffer, u.byteOffset + i * 4, m * 4));
    for (let k = 0; k < m; k += 4) {
      a = Math.imul(rotl((a + Math.imul(w[k], 0x85ebca6b)) | 0, 13), 0x9e3779b1);
      c = Math.imul(rotl((c + Math.imul(w[k + 1], 0x85ebca6b)) | 0, 13), 0x9e3779b1);
      d = Math.imul(rotl((d + Math.imul(w[k + 2], 0x85ebca6b)) | 0, 13), 0x9e3779b1);
      e = Math.imul(rotl((e + Math.imul(w[k + 3], 0x85ebca6b)) | 0, 13), 0x9e3779b1);
    }
  }
  for (i = whole; i < n; i++) a = Math.imul(rotl((a + Math.imul(u[i * 4] | (u[i * 4 + 1] << 8) | (u[i * 4 + 2] << 16) | (u[i * 4 + 3] << 24), 0x85ebca6b)) | 0, 17), 0x27d4eb2f);
  for (let k = n * 4; k < len; k++) c = Math.imul(rotl((c + Math.imul(u[k], 0x165667b1)) | 0, 11), 0x9e3779b1);
  const x = mix((rotl(a, 1) + rotl(c, 7) + rotl(d, 12) + rotl(e, 18)) | 0), y = mix((Math.imul(a ^ d, 0x85ebca6b) ^ Math.imul(c ^ e, 0xc2b2ae35) ^ x) | 0);
  let s = '';
  for (let k = 0; k < 30; k += 6) s += ABC[(x >>> k) & 63] + ABC[(y >>> k) & 63];
  return s;
}

/** Where each top folder of a drop appears under the build. Decoders are modules and ship with the build. */
export const MOUNTS = { data: 'slate-000000000000/data/', cutover: 'cutover/' };
/** Folders under those that belong to the client build. */
export const CLIENT = ['cutover/stall/', 'cutover/boot/files.bin'];
export const TAG = 'gc-ship';
const GAP = 128 * 1024, MOST = 16 << 20, KEEP = 48 << 20, WAIT = 8, STREAMS = 8;
const TYPES = { json: 'application/json', webp: 'image/webp', jpg: 'image/jpeg', png: 'image/png', js: 'text/javascript', mjs: 'text/javascript', txt: 'text/plain' };

/** A fault no retry mends. */
export const fault = (why) => Object.assign(new Error(`shipped scenery: ${why}`), { final: true, shipped: true });

/** Gives back memory nobody reads any more. */
const free = (x) => { const b = x.buffer ?? x; if (b.byteLength && b.transfer) try { b.transfer(0); } catch { /* left to the collector */ } };
/** A Response holding `b`, which is the caller's alone. */
const reply = (b, init) => { const r = new Response(b, init); free(b); return r; };

const inflate = async (u) => new Uint8Array(await new Response(new Blob([u]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer());
const plain = async (u, codec, size) => {
  if (!codec) return u;
  if (codec !== 'd' && codec !== 'z') throw fault(`unknown codec ${codec}`);
  let b;
  try { b = await inflate(u); } catch { throw fault('a cell does not unpack'); }
  if (size !== undefined && b.length !== size) throw fault('short cell');
  return b;
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const tally = () => ({ requests: 0, bytes: 0, peak: 0 });

async function range(get, url, lo, len, fresh, stats) {
  if (url.includes('#')) [get, url] = awayRange(get, url);
  for (let i = 0; ; i++) {
    let wait = 200 * (i + 1);
    try {
      stats.requests++;
      const r = await get(url, { headers: { range: `bytes=${lo}-${lo + len - 1}` }, ...(fresh && { cache: 'reload' }) });
      if (r.status === 429) wait = Math.min(10000, Math.max(1000, (+r.headers.get('retry-after') || 0) * 1000));
      if (!r.ok) throw Object.assign(new Error(`${url}: ${r.status}`), { final: r.status < 500 && r.status !== 429 });
      const b = new Uint8Array(await r.arrayBuffer());
      stats.bytes += b.length;
      const out = r.status === 200 ? b.subarray(lo, lo + len) : b;
      if (out.length !== len) throw new Error(`${url}: short read`);
      return out;
    } catch (e) { if (e.final || i >= 4) throw e; await sleep(wait); }
  }
}

/** One checked download of [lo, hi) of a pack. `list`: [at, stored, sum, what]. */
async function checked(get, url, lo, hi, list, stats) {
  const bad = (b) => list.find(([at, n, sum]) => sum && checksum(b.subarray(at - lo, at - lo + n)) !== sum);
  let b = await range(get, url, lo, hi - lo, false, stats);
  if (!bad(b)) return b;
  free(b);
  b = await range(get, url, lo, hi - lo, true, stats);
  const x = bad(b);
  if (x) throw fault(`${x[3] ? `library file ${x[3]}` : url} holds other bytes; the release was replaced or the file changed`);
  return b;
}

/** Lets at most STREAMS downloads of this thread run at once. */
function gate(stats) {
  const later = [];
  let busy = 0;
  return async (job) => {
    if (busy >= STREAMS) await new Promise((ok) => later.push(ok)); else busy++;
    stats.peak = Math.max(stats.peak ?? 0, busy);
    try { return await job(); } finally { const next = later.shift(); if (next) next(); else busy--; }
  };
}

/**
 * Reads stored cells. Cells asked for in the same moment, by any caller, travel together when they lie close;
 * a cell already on its way is not asked for twice. Each cell is checked.
 */
function store(urls, get, stats, wait = 0, slot = gate(stats)) {
  // cell: [url, at, stored, size, codec, sum]
  const flying = new Map();
  let queue = [], timer = null;
  const send = async (r) => {
    try {
      const b = await slot(() => checked(get, urls[r.u], r.lo, r.hi, r.m.map(({ c }) => [c[1], c[2], c[5]]), stats));
      const out = await Promise.all(r.m.map(({ c }) => plain(b.subarray(c[1] - r.lo, c[1] - r.lo + c[2]), c[4], c[3])));
      if (r.m.every(({ c }) => c[4])) free(b);
      r.m.forEach((q, i) => { flying.delete(q.k); q.ok(out[i]); });
    } catch (e) { for (const q of r.m) { flying.delete(q.k); q.no(e); } }
  };
  const flush = () => {
    timer = null;
    const list = queue.sort((p, q) => p.c[0] - q.c[0] || p.c[1] - q.c[1]);
    queue = [];
    const runs = [];
    let g = null;
    for (const q of list) {
      const [u, at, n] = q.c;
      if (g && g.u === u && at - g.hi <= GAP && at + n - g.lo <= MOST) { g.hi = Math.max(g.hi, at + n); g.m.push(q); }
      else runs.push((g = { u, lo: at, hi: at + n, m: [q] }));
    }
    runs.forEach(send);
  };
  return (list) => {
    const all = list.map((c) => {
      const k = `${c[0]}:${c[1]}:${c[2]}`;
      let p = flying.get(k);
      if (!p) { p = new Promise((ok, no) => queue.push({ k, c, ok, no })); flying.set(k, p); }
      return p;
    });
    if (queue.length && !timer) { if (wait) timer = setTimeout(flush, wait); else flush(); }
    return Promise.all(all);
  };
}

/** The host's checksum of a whole library file, for tables that carry none of their own. */
function hostSums(packs) {
  const by = new Map();
  return (i, off) => {
    if (!packs.sums?.[i] || packs.away?.[i]) return '';
    let m = by.get(i);
    if (!m) {
      by.set(i, (m = new Map()));
      const offs = [...new Set(Object.values(packs.index).filter((e) => e[0] === i && e[2]).map((e) => e[1]))].sort((a, b) => a - b);
      offs.forEach((o, j) => m.set(o, packs.sums[i].substr(j * 10, 10)));
    }
    return m.get(off) ?? '';
  };
}

/**
 * Opens the scenery a manifest's `packs` hold. `pin` ({ rev, id }) is what the build expects.
 * `onFault(message)` hears of damaged or replaced data. Returns { table, index, fetch, install, stats, ... }.
 */
export async function openShipped({ base, lib, packs, pin, onFault, get = globalThis.fetch.bind(globalThis) }) {
  if (!packs?.index) throw fault('this build has no packed library');
  const urls = [], num = new Map(), stats = tally();
  const url = (i) => { if (!num.has(i)) num.set(i, urls.push(packUrl(packs, i, lib)) - 1); return num.get(i); };
  const read = store(urls, get, stats);
  const entry = (k) => (Object.hasOwn(packs.index, k) ? packs.index[k] : null);
  const file = (k) => { const e = entry(k); if (!e) throw fault(`${k} is missing`); return [url(e[0]), e[1], e[2], undefined, e[3] ?? '', '']; };
  const text = (u) => { try { return JSON.parse(new TextDecoder().decode(u)); } catch { throw fault('an index is unreadable'); } };
  const cell = (s, k) => {
    const r = s?.cells[k];
    if (!r) throw fault(`${s?.set}/${k} is missing`);
    const [u, at] = file(`prebuilt/b/${s.blocks[r[0]]}.bin`);
    return [u, at + r[1], r[2], r[3], r[4], r[5]];
  };
  // The indexes lie side by side, so all of them come in the first read.
  if (packs.away !== undefined && !awayValid(packs)) throw fault('broken away packs');
  file('prebuilt/ship.idx');
  const idx = ['prebuilt/ship.idx', ...Object.keys(packs.index).filter((k) => /^prebuilt\/ship\.[^/]+\.idx$/.test(k))];
  const mine = idx.map(file), u0 = mine[0][0], end = Math.max(...mine.filter((c) => c[0] === u0).map((c) => c[1] + c[2]));
  const after = Object.keys(packs.index).find((k) => k.startsWith('prebuilt/b/') && packs.index[k][0] === packs.index[idx[0]][0] && packs.index[k][1] === end);
  const guess = after && packs.index[after][2] <= 8 << 20 ? file(after) : null;
  const got = await read(guess ? [...mine, guess] : mine);
  const heads = new Map(idx.map((k, i) => [k, text(got[i])]));
  const top = heads.get('prebuilt/ship.idx');
  if (pin && (top.rev !== pin.rev || top.meta?.id !== pin.id)) throw fault(`found ${top.rev}/${top.meta?.id}, this build needs ${pin.rev}/${pin.id}`);
  const names = Object.keys(top.meta?.sets ?? {});
  const rest = names.map((n) => { const s = heads.get(`prebuilt/${n}.idx`); if (!s) throw fault(`set ${n} is missing`); return s; });
  const tc = cell(top, 'index'), hit = guess && tc[0] === guess[0] && tc[1] === guess[1] && tc[2] === guess[2] && checksum(got[idx.length]) === tc[5];
  const body = hit ? await plain(got[idx.length], tc[4], tc[3]) : (await read([tc]))[0];
  const index = text(body), sets = {};
  if (index.v !== 1 || index.id !== top.meta.id) throw fault('unknown or foreign table');
  if (pin?.abi !== undefined && index.abi !== pin.abi) throw fault(`layout ${index.abi}, this build reads ${pin.abi}`);
  names.forEach((n, i) => {
    const s = rest[i];
    if (s.rev !== index.rev) throw fault(`${n} belongs to another bake`);
    sets[n] = s;
  });

  // Addresses: one per pack, and one more per pack for cells kept apart.
  const addrs = [], addrOf = new Map(), ORDER = 'ship.d._order', apart = index.apart ?? [];
  const addr = (u, key) => {
    const side = key !== undefined && apart.some((g) => key.startsWith(`${g}.`)) ? 1 : 0, k = `${u}:${side}`;
    if (!addrOf.has(k)) addrOf.set(k, addrs.push([u, side]) - 1);
    return addrOf.get(k);
  };
  const files = {}, outside = [];
  for (const [f, [n, size, , row]] of Object.entries(index.files)) {
    const k = f.indexOf('/'), mount = MOUNTS[f.slice(0, k)];
    if (!mount) continue;
    const spans = [], path = mount + f.slice(k + 1);
    for (let i = 0, off = 0; i < row.length; off += row[i + 1], i += 2) {
      const [s, key] = row[i][0] === '@' ? row[i].slice(1).split('|') : [n, row[i]];
      const c = cell(sets[s], key);
      spans.push([off, ...c, addr(c[0], s === ORDER ? key : undefined)]);
    }
    files[path] = [size, spans];
  }
  // Outside files the scenery reads that were moved into the library (tools/buildsize). Workers cannot see the page's list.
  const moved = Object.keys(index.ext ?? {}).map((k) => decodeURIComponent(k.slice(1)));
  if (moved.length && entry('prebuilt/build.files.idx')) {
    const m = text((await read([file('prebuilt/build.files.idx')]))[0]);
    for (const f of moved) if (m.cells[f]) { const c = cell(m, f); files[f] = [c[3], [[0, ...c, addr(c[0])]]]; outside.push(f); }
  }

  // Every library range the bake recorded must still be there.
  const libs = {}, sums = hostSums(packs), lost = [];
  for (const [key, rows] of Object.entries(index.lib ?? {})) {
    const e = entry(key);
    if (!e) { lost.push(`${key} is missing`); continue; }
    const u = url(e[0]), copies = index.copied?.[key] ?? [];
    libs[key] = [e[2], rows.map(([inner, len, , sum]) => {
      if (inner < 0 || inner + len > e[2]) { lost.push(`${key} is shorter than the range read`); return null; }
      const copy = copies.find((c) => c[0] === inner && c[1] === len);
      if (copy) { const c = cell(sets[ORDER], copy[2]); return [inner, len, addr(c[0], copy[2]), c[1], c[5]]; }
      return [inner, len, addr(u), e[1] + inner, sum ?? (!inner && len === e[2] ? sums(e[0], e[1]) : '')];
    })];
  }
  if (lost.length) throw fault(`${lost.length} library files do not fit: ${lost.slice(0, 3).join(', ')}`);
  const S = serve(flatten({ root: new URL(base).href, urls, addrs, files, libs, outside }), get, stats, onFault);
  return Object.assign(S, { index });
}

/** `openShipped` without the bake's own index, which only tools read. */
export async function openLean(o) {
  const S = await openShipped(o);
  delete S.index;
  return S;
}

const hrefOf = (input, root) => {
  try { const u = new URL(typeof input === 'string' || input instanceof URL ? String(input) : input.url, root); return u.origin + u.pathname; } catch { return ''; }
};
const mounted = (root) => {
  const mounts = Object.values(MOUNTS).map((m) => root + m), own = CLIENT.map((m) => root + m);
  return (href) => mounts.some((m) => href.startsWith(m)) && !own.some((m) => href.startsWith(m));
};
const rangeOf = (input, init) => /^bytes=(\d+)-(\d*)$/.exec(new Headers(init?.headers ?? (typeof input === 'object' ? input.headers : undefined)).get('range') ?? '');

// ---- the table in flat arrays
// A bake holds tens of thousands of cells and every worker that fetches gets a copy of the table. Held as arrays of
// arrays it costs several times what these columns do, and far more to hand over.

const CELL = 7, ROW = 4, SUMLEN = 10;
/** Whole numbers below 2^31 take four bytes; anything else takes eight. */
const column = (list) => (list.every((v) => (v | 0) === v) ? Int32Array.from(list) : Float64Array.from(list));
const usual = (s) => typeof s === 'string' && s.length === SUMLEN;

/** Checksums side by side in one string; unusual ones apart. */
function sumsOf(list) {
  const odd = {}, parts = new Array(list.length);
  for (let i = 0; i < list.length; i++) {
    if (usual(list[i])) parts[i] = list[i];
    else { parts[i] = ' '.repeat(SUMLEN); odd[i] = list[i]; }
  }
  return { text: parts.join(''), odd };
}
const sumAt = (S, i) => (Object.hasOwn(S.odd, i) ? S.odd[i] : S.text.slice(i * SUMLEN, (i + 1) * SUMLEN));

/** `table` as `openShipped` builds it, in columns. */
function flatten({ root, urls, addrs, files, libs, outside }) {
  const names = Object.keys(files), keys = Object.keys(libs), codecs = [], codecOf = new Map();
  const size = [], first = [0], cells = [], sums = [], lsize = [], lfirst = [0], rows = [], lsums = [];
  for (const f of names) {
    const [n, spans] = files[f];
    size.push(n);
    for (const s of spans) {
      let c = codecOf.get(s[5]);
      if (c === undefined) codecOf.set(s[5], (c = codecs.push(s[5]) - 1));
      cells.push(s[0], s[1], s[2], s[3], s[4], c, s[7]);
      sums.push(s[6]);
    }
    first.push(sums.length);
  }
  for (const k of keys) {
    const [n, list] = libs[k];
    lsize.push(n);
    for (const r of list) { rows.push(r[0], r[1], r[2], r[3]); lsums.push(r[4]); }
    lfirst.push(lsums.length);
  }
  return {
    root, urls, addrs, outside,
    flat: { names, size: column(size), first: Int32Array.from(first), cells: column(cells), sums: sumsOf(sums), codecs, keys, lsize: column(lsize), lfirst: Int32Array.from(lfirst), rows: column(rows), lsums: sumsOf(lsums) },
  };
}

/** Reads a flattened table. */
function view(F) {
  const { names, size, first, cells: C, sums, codecs, keys, lsize, lfirst, rows: L, lsums } = F;
  const at = new Map(), lat = new Map();
  names.forEach((f, i) => at.set(f, i));
  keys.forEach((k, i) => lat.set(k, i));
  const cell = (i) => { const o = i * CELL; return [C[o], C[o + 1], C[o + 2], C[o + 3], C[o + 4], codecs[C[o + 5]], sumAt(sums, i), C[o + 6]]; };
  const row = (i) => { const o = i * ROW; return [L[o], L[o + 1], L[o + 2], L[o + 3], sumAt(lsums, i)]; };
  const list = (a, b, of) => { const out = []; for (let i = a; i < b; i++) out.push(of(i)); return out; };
  /** The first cell of file `k` that ends past `lo`. */
  const find = (k, lo) => {
    let a = first[k], b = first[k + 1];
    while (a < b) { const m = (a + b) >> 1, o = m * CELL; if (C[o] + C[o + 4] <= lo) a = m + 1; else b = m; }
    return a;
  };
  return {
    has: (f) => at.has(f),
    size: (f) => size[at.get(f)],
    /** Cells of `f` that reach into [lo, hi). */
    span(f, lo, hi) {
      const k = at.get(f), out = [];
      for (let i = find(k, lo), e = first[k + 1]; i < e && C[i * CELL] < hi; i++) out.push(cell(i));
      return out;
    },
    /** [address, offset] of one plain cell holding all of [off, off + len), or null. */
    place(f, off, len) {
      const k = at.get(f);
      if (k === undefined || !(len > 0)) return null;
      const i = find(k, off), o = i * CELL;
      if (i >= first[k + 1] || codecs[C[o + 5]] || off < C[o] || off + len > C[o] + C[o + 4]) return null;
      return [C[o + 6], C[o + 2] + off - C[o]];
    },
    /** Calls `file` and `lib` for every plain cell and library range, keeping no copy of them. */
    plain(file, lib) {
      for (let o = 0; o < C.length; o += CELL) if (!codecs[C[o + 5]]) file(C[o + 6], C[o + 2], C[o + 3]);
      for (let o = 0; o < L.length; o += ROW) lib(L[o + 2], L[o + 3], L[o + 1]);
    },
    lib(key) { const k = lat.get(typeof key === 'string' ? key : String(key)); return k === undefined ? null : [lsize[k], list(lfirst[k], lfirst[k + 1], row)]; },
    /** [length, address, offset] of a recorded library range, or null. */
    libRange(key, inner, len) {
      const k = lat.get(typeof key === 'string' ? key : String(key));
      if (k === undefined) return null;
      const n = len > 0 ? len : lsize[k] - inner;
      for (let i = lfirst[k], e = lfirst[k + 1]; i < e; i++) { const o = i * ROW; if (L[o] === inner && L[o + 1] === n) return [n, L[o + 2], L[o + 3]]; }
      return null;
    },
    file: (k) => [size[k], list(first[k], first[k + 1], cell)],
    /**
     * Per address, the plain cells and library ranges behind it in stored order: [at, len, sum, what, path, off].
     * The first claim on a stored range wins.
     */
    back(n) {
      const by = Array.from({ length: n }, () => []), total = first[names.length];
      const owner = new Int32Array(total + lfirst[keys.length]);
      const A = (j) => (j < total ? C[j * CELL + 2] : L[(j - total) * ROW + 3]), N = (j) => (j < total ? C[j * CELL + 3] : L[(j - total) * ROW + 1]);
      for (let k = 0; k < names.length; k++) for (let i = first[k]; i < first[k + 1]; i++) if (!codecs[C[i * CELL + 5]]) { owner[i] = k; by[C[i * CELL + 6]].push(i); }
      for (let k = 0; k < keys.length; k++) for (let i = lfirst[k]; i < lfirst[k + 1]; i++) { owner[total + i] = k; by[L[i * ROW + 2]].push(total + i); }
      return by.map((l) => {
        // The sort keeps the order of claims among equals.
        l.sort((p, q) => A(p) - A(q) || N(p) - N(q));
        const ids = [];
        for (let i = 0; i < l.length; i++) if (!i || A(l[i]) !== A(l[i - 1]) || N(l[i]) !== N(l[i - 1])) ids.push(l[i]);
        const m = ids.length, K = C instanceof Int32Array && L instanceof Int32Array && ids.every((j) => ((A(j) + N(j)) | 0) === A(j) + N(j)) ? Int32Array : Float64Array;
        const from = new K(m), len = new K(m), reach = new K(m), who = Int32Array.from(ids);
        let far = 0;
        for (let i = 0; i < m; i++) { from[i] = A(ids[i]); len[i] = N(ids[i]); reach[i] = far = Math.max(far, from[i] + len[i]); }
        return {
          length: m, from, len, reach,
          lib: (i) => who[i] >= total && !!keys[owner[who[i]]],
          file: (i) => who[i] < total,
          get(i) {
            const j = who[i];
            return j < total ? [from[i], len[i], sumAt(sums, j), '', names[owner[j]], C[j * CELL]] : [from[i], len[i], sumAt(lsums, j - total), keys[owner[j]], null, 0];
          },
        };
      });
    },
  };
}

/** The plain shape of a flattened table, built only for whoever looks inside. */
function shown(T, V) {
  const F = T.flat, files = {}, seen = new Map();
  // The same cells on every look: ldqcars-tap.ts knows the cells it watched by identity.
  const file = (k) => { let e = seen.get(k); if (!e) seen.set(k, (e = V.file(k))); return e; };
  F.names.forEach((f, k) => Object.defineProperty(files, f, { enumerable: true, configurable: true, get: () => file(k) }));
  const out = { root: T.root, urls: T.urls, addrs: T.addrs, files, outside: T.outside };
  let libs = null;
  const all = () => {
    const l = {};
    for (const k of F.keys) Object.defineProperty(l, k, { enumerable: true, configurable: true, get: () => V.lib(k) });
    return l;
  };
  Object.defineProperty(out, 'libs', { enumerable: true, configurable: true, get: () => (libs ??= all()) });
  Object.defineProperty(out, 'plain', { value: V.plain });
  return out;
}

/** The flattened table behind each reader and each plain view of it. */
const packed = new WeakMap();

/** A reader over a table `openShipped` made, plain or flattened. */
export function serve(table, get = globalThis.fetch.bind(globalThis), stats = tally(), onFault = () => {}) {
  const T = table.flat ? table : packed.get(table) ?? flatten(table);
  const { root, urls, addrs, outside } = T, V = view(T.flat), slot = gate(stats), read = store(urls, get, stats, WAIT, slot);
  const mine = mounted(root), direct = root + 'ship/', far = new Set(outside);
  const address = addrs.map((_, i) => direct + i);
  let back = null, held = 0, plainTable = null;
  const kept = new Map();
  const id = (s) => `${s[1]}:${s[2]}`;

  async function bytes(f, lo, hi) {
    const want = V.span(f, lo, hi);
    const got = new Map(), need = [];
    for (const s of want) { const k = id(s); if (kept.has(k)) got.set(k, kept.get(k)); else need.push(s); }
    (await read(need.map((s) => s.slice(1, 7)))).forEach((c, i) => got.set(id(need[i]), c));
    const out = new Uint8Array(hi - lo);
    for (const s of want) {
      const c = got.get(id(s)), from = Math.max(lo, s[0]), to = Math.min(hi, s[0] + s[4]);
      out.set(c.subarray(from - s[0], to - s[0]), from - lo);
      // A cell read in part is likely read again.
      if (to - from < s[4] && !kept.has(id(s))) {
        kept.set(id(s), c.byteLength === c.buffer.byteLength ? c : c.slice()); held += c.length;
        for (const [k, v] of kept) { if (held <= KEEP) break; kept.delete(k); held -= v.length; }
      }
    }
    return out.buffer;
  }

  const name = (input) => {
    const href = hrefOf(input, root);
    if (href.startsWith(root)) { const f = decodeURIComponent(href.slice(root.length)); if (mine(href) || far.has(f)) return f; }
    return null;
  };
  /**
   * For readers that merge ranges themselves: [address, offset] where one whole stored range lies, or null.
   * Reads at that address are checked like any other.
   */
  function place(url, off, len) {
    const f = name(url), q = f !== null ? V.place(f, off, len) : null;
    return q && [address[q[0]], q[1]];
  }
  /** [address, offset, length] of a library range the bake recorded. */
  function lib(key, inner = 0, len) {
    const r = V.libRange(key, inner, len);
    if (!r) throw fault(`library range ${key}@${inner}+${len ?? 'rest'} is not one this bake recorded`);
    return [address[r[1]], r[2], r[0]];
  }
  const number = (url) => (typeof url === 'string' && url.startsWith(direct) ? +url.slice(direct.length) : -1);
  const index = () => (back ??= V.back(addrs.length));
  const under = (l, at) => {
    let a = 0, b = l.length;
    while (a < b) { const m = (a + b) >> 1; if (l.reach[m] <= at) a = m + 1; else b = m; }
    return a;
  };
  /** The reverse of `place`: [path under the build, offset]. */
  function origin(url, at) {
    const a = number(url);
    if (a < 0) return null;
    const l = index()[a];
    if (!l) return null;
    for (let i = under(l, at); i < l.length && l.from[i] <= at; i++) if (l.file(i) && at < l.from[i] + l.len[i]) { const x = l.get(i); return [x[4], x[5] + at - x[0]]; }
    return null;
  }
  /** One span a caller planned is one download, widened to whole cells so that each can be checked. Only spans past MOST are split. */
  async function placed(a, lo, hi) {
    const l = index()[a];
    if (!l) throw fault(`no address ${a}`);
    const list = [];
    let from = lo, to = hi;
    for (let i = under(l, lo); i < l.length && l.from[i] < hi; i++) {
      const x0 = l.from[i], x1 = x0 + l.len[i];
      if (x1 <= lo) continue;
      // A wider library range that only overlaps an edge is left to whoever asked for it.
      if ((x0 < lo || x1 > hi) && l.lib(i)) continue;
      list.push(l.get(i)); from = Math.min(from, x0); to = Math.max(to, x1);
    }
    const url = urls[addrs[a][0]];
    if (to - from <= MOST || list.length < 2) {
      const b = await slot(() => checked(get, url, from, to, list, stats));
      if (lo === from && hi === to && b.byteLength === b.buffer.byteLength) return b.buffer;
      const out = b.buffer.slice(b.byteOffset + lo - from, b.byteOffset + hi - from);
      free(b);
      return out;
    }
    const runs = [];
    let g = null;
    for (const x of list) {
      if (g && (x[0] < g.hi || x[0] + x[1] - g.lo <= MOST)) { g.hi = Math.max(g.hi, x[0] + x[1]); g.list.push(x); } else runs.push((g = { lo: x[0], hi: x[0] + x[1], list: [x] }));
    }
    const out = new Uint8Array(hi - lo);
    await Promise.all(runs.map(async (r) => {
      const b = await slot(() => checked(get, url, r.lo, r.hi, r.list, stats)), s = Math.max(lo, r.lo), e = Math.min(hi, r.hi);
      out.set(b.subarray(s - r.lo, e - r.lo), s - lo);
      free(b);
    }));
    return out.buffer;
  }

  async function answer(input, init) {
    const a = number(input);
    if (a >= 0) {
      const m = rangeOf(input, init);
      if (!m || !m[2]) return new Response(null, { status: 400 });
      const lo = +m[1], hi = +m[2] + 1;
      return reply(await placed(a, lo, hi), { status: 206, headers: { 'content-length': String(hi - lo) } });
    }
    const f = name(input);
    // Outside files are answered only by range; whole reads stay with whoever else serves them.
    if (f === null || (far.has(f) && !rangeOf(input, init))) return get(input, init);
    if (!V.has(f)) return new Response(null, { status: 404 });
    const size = V.size(f);
    const type = { 'content-type': TYPES[f.slice(f.lastIndexOf('.') + 1)] ?? 'application/octet-stream', 'accept-ranges': 'bytes' };
    const m = rangeOf(input, init);
    if (!m) return reply(await bytes(f, 0, size), { status: 200, headers: { ...type, 'content-length': String(size) } });
    const lo = +m[1], hi = Math.min(size, m[2] ? +m[2] + 1 : size);
    if (lo >= hi) return new Response(null, { status: 416 });
    return reply(await bytes(f, lo, hi), { status: 206, headers: { ...type, 'content-length': String(hi - lo), 'content-range': `bytes ${lo}-${hi - 1}/${size}` } });
  }
  const told = (e) => { if (e?.shipped) onFault(e.message); throw e; };
  const fetch = (input, init) => answer(input, init).catch(told);

  /** Answers every fetch of this thread for shipped files. */
  function install(G = globalThis) { G.fetch = fetch; G.__shipped = api; return api; }
  const api = {
    get table() { if (!plainTable) packed.set((plainTable = shown(T, V)), T); return plainTable; }, fetch, bytes, install, stats, place, origin,
    lib: (k, i, n) => { try { return lib(k, i, n); } catch (e) { return told(e); } },
    has: (f) => V.has(f),
    apart: (url) => addrs[number(url)]?.[1] === 1,
  };
  packed.set(api, T);
  return api;
}

/** Records the first fault of a page and announces it. */
export function report(message, G = globalThis) {
  if (G.__shipFault) return;
  G.__shipFault = message;
  console.error(`[ship] ${message}`);
  if (typeof G.dispatchEvent === 'function' && typeof CustomEvent === 'function') G.dispatchEvent(new CustomEvent('shipfault', { detail: message }));
}

/** Workers that carry the listener in an unbundled engine. */
export const WORKERS = ['load-plan.js', 'boot-ahead.js'];

/** Hands the table to each worker started from here whose script `takes` accepts. */
export function handOver(takes, G = globalThis, S = G.__shipped) {
  if (typeof G.Worker !== 'function') return;
  if (G.__shippedWorkers) { G.__shippedWorkers.push(takes); return; }
  const all = (G.__shippedWorkers = [takes]);
  const here = G.location?.href ?? S.table.root, table = packed.get(S) ?? S.table;
  G.Worker = new Proxy(G.Worker, {
    construct(C, args, to) {
      const w = Reflect.construct(C, args, to);
      const href = hrefOf(String(args[0]), here);
      if (all.some((t) => t(href))) {
        w.addEventListener?.('message', (e) => { if (e.data?.shipFault) { e.stopImmediatePropagation(); report(e.data.shipFault, G); } });
        w.postMessage({ shipped: table });
      }
      return w;
    },
  });
}

/**
 * In a worker: takes the table the page sent ahead of every other message. Import this first. Other wrappers of
 * fetch set up before the table arrives keep working, because the table is looked up on each call.
 */
export function listen(takes = () => false, G = globalThis) {
  if (typeof G.addEventListener !== 'function' || typeof document !== 'undefined' || G.__shippedListen) return;
  G.__shippedListen = true;
  let inner = G.fetch.bind(G);
  if (G.fetch.beneath) inner.beneath = G.fetch.beneath;
  let S = null;
  G.fetch = (input, init) => (S ? S.fetch(input, init) : inner(input, init));
  G.addEventListener('message', (e) => {
    if (!e.data?.shipped) return;
    e.stopImmediatePropagation();
    inner = awayThrough(e.data.shipped.urls, inner);
    S = serve(e.data.shipped, inner, tally(), (m) => G.postMessage({ shipFault: m }));
    G.__shipped = S;
    handOver(takes, G, S);
  });
}

/** The pin a page carries, or null. */
export function pinOf(doc = globalThis.document) {
  const t = doc?.querySelector?.(`meta[name="${TAG}"]`)?.getAttribute('content');
  if (!t) return null;
  const [rev, id, abi] = t.trim().split(/\s+/);
  return { rev, id, ...(abi !== undefined && { abi: +abi }) };
}

/** Opens what the build at `base` pins, or returns null when it pins nothing. For pages without the game. */
export async function openPinned(base, get = globalThis.fetch.bind(globalThis), pin = pinOf()) {
  if (!pin) {
    const r = await get(new URL('ship.json', base).href, { cache: 'no-cache' });
    if (r.status === 404) return null;
    if (!r.ok) throw new Error(`ship.json: ${r.status}`);
    // Hosts that answer every path with the page pin nothing.
    if (/html/.test(r.headers.get('content-type') ?? '')) return null;
    pin = await r.json();
  }
  const lib = new URL('world/resources/', base).href;
  const m = await get(lib + 'manifest.json', { cache: 'no-cache' });
  if (!m.ok) throw fault(`manifest.json: ${m.status}`);
  return openShipped({ base, lib, packs: (await m.json()).packs, pin, get, onFault: (x) => report(x) });
}

/**
 * For a page that starts reading before the table is in: holds reads of shipped files until `opening` settles
 * with a reader. A failed open fails every such read.
 */
export function holdFor(base, opening, G = globalThis) {
  const root = new URL(base).href, inner = G.fetch.bind(G), mine = mounted(root), here = G.location?.href ?? root;
  const ready = Promise.resolve(opening).then((S) => { if (!S) throw fault('this build pins none'); G.__shipped = S; return S; });
  ready.catch(() => {});
  G.fetch = (input, init) => {
    const href = hrefOf(input, here);
    if (!mine(href) && !href.startsWith(root + 'ship/')) return inner(input, init);
    const at = typeof input === 'string' ? href : input;
    return G.__shipped ? G.__shipped.fetch(at, init) : ready.then((S) => S.fetch(at, init));
  };
  G.__shippedReady = ready;
  return ready;
}

// ---- packs kept away from the site: src/core/pack-away.ts. The table keeps site addresses and names the away
// pack in the fragment of each, `<site address>#<away name>[#<loopback base>]`, so that it travels with `urls`.
const AWAY = 'https://uiuc-assets.chokshi.org/';
const AWAY_NAME = /^p-[0-9a-f]{64}\.bin$/, AWAY_SLOT = 'id-away-';
const LOCAL = ['localhost', '127.0.0.1', '[::1]'], LOCAL_BASE = /^http:\/\/(?:localhost|127\.0\.0\.1|\[::1\]):([1-9]\d{0,4})\/$/;
const ONE_RANGE = /^bytes=\d+-\d*$/;
const localBase = (at) => { const m = typeof at === 'string' ? LOCAL_BASE.exec(at) : null; return !!m && +m[1] <= 65535; };
const webAt = (href) => {
  try { const u = new URL(href ?? ''), o = u.protocol === 'blob:' ? new URL(u.origin) : u; return o.protocol === 'http:' || o.protocol === 'https:' ? o : null; } catch { return null; }
};

/** Whether `packs.away` is whole. A manifest without it is fine. */
export function awayValid(p) {
  const { away, names, slots, sums } = p;
  if (away === undefined) return true;
  if (!Array.isArray(names) || !Array.isArray(away) || !Array.isArray(slots) || !Array.isArray(sums) || away.length !== names.length || slots.length !== names.length || sums.length !== names.length) return false;
  if (new Set(slots).size !== slots.length) return false;
  for (let i = 0; i < away.length; i++) {
    const a = away[i], s = slots[i];
    if (typeof a !== 'string' || typeof s !== 'string' || typeof sums[i] !== 'string' || !/^[\w.-]+$/.test(s)) return false;
    if (a === '') { if (s.startsWith(AWAY_SLOT)) return false; continue; }
    if (!AWAY_NAME.test(a) || s !== `${AWAY_SLOT}${a.slice(2, 22)}.bin` || names[i] !== s) return false;
  }
  return true;
}

/** Where away packs are read from. On loopback that is always loopback, and `awayAt` counts only there. */
export function awayBase(awayAt, lib, href = globalThis.location?.href) {
  const page = webAt(href), u = page ?? webAt(lib);
  if (u && LOCAL.includes(u.hostname)) return localBase(awayAt) ? awayAt : `${u.origin}/__away/`;
  if (!page && href === undefined) {
    if (localBase(awayAt)) return awayAt;
    throw fault('away packs need a page or a loopback address');
  }
  return AWAY;
}

/** What an away request carries: one Range, and no cookies, referrer or other headers. */
export function awayInit(init) {
  const out = { mode: 'cors', credentials: 'omit', referrerPolicy: 'no-referrer' };
  const range = init?.headers ? new Headers(init.headers).get('range') : null;
  if (range !== null) {
    if (!ONE_RANGE.test(range)) throw new TypeError('away packs are read one range at a time');
    out.headers = { range };
  }
  if (init?.signal) out.signal = init.signal;
  if (init?.cache && init.cache !== 'only-if-cached') out.cache = init.cache;
  if (init?.priority) out.priority = init.priority;
  return out;
}

/** A fetch of away packs: `to(url)` gives the away address of a site address, or nothing. */
export function awayGet(get, to) {
  const wrap = (g) => (input, init) => {
    const req = typeof Request === 'function' && input instanceof Request ? input : null;
    const at = to(req ? req.url : String(input));
    if (!at) return g(input, init);
    let o;
    try { o = awayInit(req ? { headers: req.headers, signal: req.signal, cache: req.cache, ...init } : init); } catch (e) { return Promise.reject(e); }
    return g(at, o);
  };
  // A cache that reads by site address keeps the translation beneath itself.
  return typeof get.beneath === 'function' ? get.beneath(wrap) : wrap(get);
}

/** The away address of pack `name`. */
export const awayUrl = (name, awayAt, lib) => {
  if (!AWAY_NAME.test(name)) throw fault('not an away pack');
  return awayBase(awayAt, lib) + name;
};

/** The table's address of pack `i`. */
function packUrl(packs, i, lib) {
  const at = new URL((packs.slots ?? packs.names)[i], lib).href, a = packs.away?.[i];
  if (!a) return at;
  awayBase(packs.awayAt, at);
  return `${at}#${a}${localBase(packs.awayAt) ? `#${packs.awayAt}` : ''}`;
}

const awayGets = new WeakMap();
/** `get` with the away packs named in `map` (site address -> away address) translated. One per `get`. */
function awayUnder(get) {
  let A = awayGets.get(get);
  if (!A) {
    const map = new Map();
    A = { map, get: awayGet(get, (u) => map.get(u) ?? (u.includes(AWAY_SLOT) ? map.get(hrefOf(u, globalThis.location?.href)) : undefined)) };
    awayGets.set(get, A);
  }
  return A;
}
/** Learns the away pack a table address names and returns its site address. */
function learn(A, url) {
  const [at, name, awayAt] = url.split('#');
  if (!A.map.has(at)) A.map.set(at, awayUrl(name, awayAt, at));
  return at;
}
const marked = (url) => typeof url === 'string' && url.includes('#') && url.includes(AWAY_SLOT);

/** [get, site address] for a read of `url`. */
function awayRange(get, url) {
  if (!marked(url)) return [get, url];
  const A = awayUnder(get);
  return [A.get, learn(A, url)];
}

/** `get` that also sends direct reads of a table's away packs away. */
function awayThrough(urls, get) {
  const list = (urls ?? []).filter(marked);
  if (!list.length) return get;
  const A = awayUnder(get);
  for (const u of list) learn(A, u);
  return A.get;
}
