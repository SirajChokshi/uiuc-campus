// Streams the data of plugins that cover a whole district. Each streamer keeps a window of tiles around the eye.
// Tiles are fetched by range and decoded in a worker (plug-work.js). The host calls `plug.tick` every frame.
// ?plugwin=<metres> overrides how far windows reach, for testing on small data.

/** The registry of streamers on `app`. */
export function plugOf(app) {
  if (app.plug) return app.plug;
  const list = [], st = { bytes: 0, reads: 0, failed: 0 };
  const P = (app.plug = {
    st,
    add(s) { list.push(s); return s; },
    tick(x, z, y = 0) { for (const s of list) s.update(x, z, y, false); },
    async settle(x, z, y = 0) { await Promise.all(list.map((s) => s.update(x, z, y, true))); },
    pending: () => list.reduce((n, s) => n + s.pending(), 0),
    stats: () => ({ ...st, ...Object.fromEntries(list.map((s) => [s.name, s.stats()])) }),
  });
  // Whatever waits for scenery waits for these tiles too.
  const hook = (ld) => {
    if (ld?.ready && !ld.plugged) {
      const ready = ld.ready.bind(ld), pending = ld.pending?.bind(ld); ld.plugged = true;
      ld.ready = async (f = app.frame, ...a) => (await Promise.all([ready(f, ...a), f?.eye && P.settle(f.eye[0], f.eye[2], f.eye[1])]))[0];
      if (pending) ld.pending = () => pending() + P.pending();
    }
    return ld;
  };
  const was = Object.getOwnPropertyDescriptor(app, 'loader');
  if (app.loader) hook(app.loader);
  else { let ld; Object.defineProperty(app, 'loader', { configurable: true, enumerable: true, get: () => (was?.get ? was.get() : ld), set: (v) => { if (was?.set) was.set(v); else ld = v; hook(v); } }); }
  return P;
}

export const district = (app) => !!app.world?.district;
export const reachOf = (app, d) => +(app.Q?.get('plugwin') ?? 0) || d;

// ---- workers
let pool = null;
function workers() {
  if (pool) return pool;
  const n = Math.max(1, Math.min(3, (navigator.hardwareConcurrency || 4) - 2)), all = [];
  let id = 0;
  const wait = new Map();
  for (let i = 0; i < n; i++) {
    const w = { w: new Worker(new URL('./plug-work.js', import.meta.url), { type: 'module' }), n: 0 };
    w.w.onmessage = ({ data }) => { const j = wait.get(data.id); wait.delete(data.id); w.n--; if (data.error) j.no(new Error(data.error)); else j.ok(data.out); };
    w.w.onerror = (e) => { for (const [k, j] of wait) if (j.w === w) { wait.delete(k); w.n--; j.no(new Error(e.message)); } };
    all.push(w);
  }
  return (pool = (op, arg) => new Promise((ok, no) => {
    const w = all.reduce((a, b) => (b.n < a.n ? b : a));
    w.n++; wait.set(++id, { ok, no, w }); w.w.postMessage({ id, op, arg });
  }));
}

/** Runs `op` of plug-work.js. `dir` is relative to the data root. */
export async function work(app, op, arg) {
  const out = await workers()(op, arg);
  const st = plugOf(app).st; st.bytes += out.fetched ?? 0; st.reads += out.reads ?? 0;
  return out;
}
export const urlOf = (app, dir, f) => new URL(f, new URL(dir, app.base)).href;
/** A range of a tile index as the worker takes it. */
export const rangeOf = (app, dir, T, key) => { const a = T?.at?.[key]; return a ? { url: urlOf(app, dir, a[2] ?? T.file), off: a[0], len: a[1] } : null; };

/**
 * Keeps the tiles of a grid within `reach` metres of the eye.
 * o: { name, x0, z0, size (metres per tile), nx, nz, reach, has(i, j), load(i, j) -> Promise, put(i, j, data), drop(i, j), most }
 */
export function grid(app, o) {
  const P = plugOf(app), live = new Map(), most = o.most ?? 4, keep = o.size * 0.5;
  let flying = 0, lx = NaN, lz = NaN, queue = [], done = 0, waiters = [];
  const dist = (i, j, x, z) => Math.hypot(Math.max(0, Math.abs(x - (o.x0 + (i + 0.5) * o.size)) - o.size / 2), Math.max(0, Math.abs(z - (o.z0 + (j + 0.5) * o.size)) - o.size / 2));
  const idle = () => { if (!flying && !queue.length) for (const f of waiters.splice(0)) f(); };
  const pump = () => {
    while (flying < most && queue.length) {
      const t = queue.shift();
      if (t.gone) continue;
      flying++; t.flying = true;
      o.load(t.i, t.j).then((d) => { if (!t.gone) { o.put(t.i, t.j, d); t.live = true; done++; } }).catch((e) => { P.st.failed++; console.warn(`plug ${o.name}:`, e?.message ?? e); })
        .finally(() => { flying--; t.flying = false; pump(); });
    }
    idle();
  };
  return P.add({
    name: o.name,
    update(x, z, _y, now) {
      if (now || !(Math.abs(x - lx) + Math.abs(z - lz) < 2)) {
        lx = x; lz = z;
        for (const [k, t] of live) if (dist(t.i, t.j, x, z) > o.reach + keep) { t.gone = true; live.delete(k); if (t.live) o.drop(t.i, t.j); }
        const r = o.reach, i0 = Math.max(0, Math.floor((x - r - o.x0) / o.size)), i1 = Math.min(o.nx - 1, Math.floor((x + r - o.x0) / o.size));
        const j0 = Math.max(0, Math.floor((z - r - o.z0) / o.size)), j1 = Math.min(o.nz - 1, Math.floor((z + r - o.z0) / o.size));
        for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
          const k = j * o.nx + i;
          if (live.has(k) || !o.has(i, j)) continue;
          const d = dist(i, j, x, z);
          if (d <= r) { const t = { i, j, d }; live.set(k, t); queue.push(t); }
        }
        queue = queue.filter((t) => !t.gone).map((t) => ((t.d = dist(t.i, t.j, x, z)), t)).sort((a, b) => a.d - b.d);
        pump();
      }
      return flying || queue.length ? new Promise((f) => waiters.push(f)) : Promise.resolve();
    },
    pending: () => flying + queue.length,
    stats: () => ({ live: live.size, loaded: done }),
  });
}

/** Tiles per side a wrapping window needs so that tiles within `reach` never share a slot. */
export const sideFor = (reach, size) => Math.ceil((2 * (reach + size * 0.5)) / size) + 1;
export const wrap = (i, n) => ((i % n) + n) % n;

/**
 * A table read by the lighting shader: a uniform block while it fits, a storage buffer beyond.
 * Returns { binding, buf }.
 */
export function table(device, label, name, data, type = 'vec4f') {
  const big = data.byteLength > 65536;
  const buf = device.createBuffer({ label, size: Math.max(16, data.byteLength), usage: (big ? 0x80 : 0x40) | 8 });
  device.queue.writeBuffer(buf, 0, data);
  const per = type === 'vec4f' ? 16 : 4;
  return { buf, big, binding: big ? [`var<storage, read> ${name}: array<${type}>`, { buffer: { type: 'read-only-storage' } }, buf] : [`var<uniform> ${name}: array<${type}, ${data.byteLength / per}>`, { buffer: {} }, buf] };
}

/**
 * Uploads layers shipped as WebP (`list` of { rgb, a?, srgb? }) into `tex`, building mips and encoding BC7.
 * `slot(l)` gives the array layer, or -1 to skip. Resolves to the bytes uploaded.
 */
export async function webpLayers(app, device, dir, list, tex, { w, h, mips, skip = 0, bc = true, slot = (l) => l }) {
  let bytes = 0;
  // Layers left out take the first one present, as unread layers of a cut array do.
  const first = list.findIndex(Boolean);
  await Promise.all(list.map(async (e, l) => {
    const to = list.map((_, k) => (k === l || (!list[k] && l === first) ? slot(k) : -1)).filter((k) => k >= 0);
    if (!e || !to.length) return;
    const r = await work(app, 'chain', { rgb: urlOf(app, dir, e.rgb), a: e.a ? urlOf(app, dir, e.a) : null, srgb: !!e.srgb, w, h, mips, skip, bc });
    const u = new Uint8Array(r.buf);
    for (const at of to) for (let m = skip; m < mips; m++) {
      const W = w >> m, H = h >> m, k = m - skip;
      device.queue.writeTexture({ texture: tex, mipLevel: k, origin: [0, 0, at] }, u, { offset: r.offs[k], bytesPerRow: bc ? (W >> 2) * 16 : W * 4, rowsPerImage: bc ? H >> 2 : H }, [W, H, 1]);
    }
    bytes += u.length;
  }));
  return bytes;
}

/**
 * Keeps the nearest `slots` of a list of boxes within `reach`. o: { name, boxes: [[x0, z0, x1, z1]], reach, slots, load(k), put(k, slot, d), drop(k, slot) }
 */
export function chunks(app, o) {
  const P = plugOf(app), live = new Map(), free = Array.from({ length: o.slots }, (_, i) => o.slots - 1 - i);
  let flying = 0, queue = [], lx = NaN, lz = NaN, done = 0, waiters = [];
  const dist = (k, x, z) => { const b = o.boxes[k]; return Math.hypot(Math.max(b[0] - x, 0, x - b[2]), Math.max(b[1] - z, 0, z - b[3])); };
  const release = (k) => { const t = live.get(k); t.gone = true; live.delete(k); if (t.live) o.drop(k, t.slot); free.push(t.slot); };
  const pump = () => {
    while (flying < 2 && queue.length) {
      const t = queue.shift();
      if (t.gone) continue;
      flying++;
      o.load(t.k).then((d) => { if (!t.gone) { o.put(t.k, t.slot, d); t.live = true; done++; } }).catch((e) => { P.st.failed++; console.warn(`plug ${o.name}:`, e?.message ?? e); })
        .finally(() => { flying--; pump(); });
    }
    if (!flying && !queue.length) for (const f of waiters.splice(0)) f();
  };
  return P.add({
    name: o.name,
    update(x, z, _y, now) {
      if (now || !(Math.abs(x - lx) + Math.abs(z - lz) < 2)) {
        lx = x; lz = z;
        // Held chunks get a head start, so that the choice does not flicker.
        const want = o.boxes.map((_, k) => [k, dist(k, x, z) - (live.has(k) ? 8 : 0)]).filter(([, d]) => d <= o.reach).sort((a, b) => a[1] - b[1]).slice(0, o.slots).map(([k]) => k);
        const keep = new Set(want);
        for (const k of [...live.keys()]) if (!keep.has(k)) release(k);
        for (const k of want) if (!live.has(k)) { const t = { k, slot: free.pop() }; live.set(k, t); queue.push(t); }
        queue = queue.filter((t) => !t.gone);
        pump();
      }
      return flying || queue.length ? new Promise((f) => waiters.push(f)) : Promise.resolve();
    },
    pending: () => flying + queue.length,
    stats: () => ({ live: live.size, loaded: done }),
  });
}
