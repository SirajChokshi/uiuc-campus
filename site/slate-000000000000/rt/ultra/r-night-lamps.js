// r-night lamps: street and building lamps baked per tile by bake/r-night-lamps-gen.mjs.
// Every cell of ground holds a fixed list of the lamps that reach it, strongest first. Farther off fewer are used.
// A window of tiles around the eye stays on the GPU. In `mid` their light and that of moving lamps is gathered at
// half resolution, brought up over full-resolution albedo, and the heads are drawn.
// Without baked lamps only moving ones are drawn.
// ?rnlamps=light:1.5,pool:0.5,road:2,bulb:6,iron:0.5,bounce:1,head:12,bloom:1,halo:1,leaf:1,turf:0.5,mute:0.8,dusk:0.9 tunes; light:0, heads:0 or moving:0 drop a part.
// full:1 shades the same lights at full resolution, for comparison. ?rndrive=1 feeds test lights, ?rndrive=20 a crowd of them.
import { ADD } from './r-night.js';
import { N as CELLS, TILE, LAMP, RING, KEEP, SHADED, INDEX, BULB, BULBS, decode, falloff, smooth, DOWN, downFalloff } from './r-night-lamps-format.js';
import { fromHalf } from '../shade-gpu.js';
import { lampField } from './r-mapcar-night.js';
import { LOOK, LOD, MARK, DUSK, lightWGSL, upWGSL, headWGSL, bulbWGSL } from './r-night-lamps-wgsl.js';
import { moving, MASKS } from './r-night-lamps-moving.js';

const DIR = 'lamps/';
const ARRIVE = 0.8; // seconds a streamed tile takes to fade in
const KEPT = 1200; // decoded tiles kept for jumps and turns back, about 7 kB each
const STRIDE = LAMP / 4, ROW = 4; // vec4 rows per lamp on the GPU
/** Pool shape of each look in the fast loop: 0 street, 1 walk, 2 flood, 3 canopy, 4 none, 5 downlight. */
const SHAPES = [0, 1, 2, 4, 4, 4, 3, 4];
const shapeOf = (T, u) => (T.u[u + 2] & DOWN.flag ? 5 : SHAPES[T.u[u + 1] & 7]);
const NONE = { x0: 0, z0: 0, cell: 4, most: { lamps: 1, entries: 2 }, tiles: { at: {} } };

export async function part(ctx, N) {
  const { app, device, G, Q, shared } = ctx, E = N.env;
  const got = await N.json(DIR + 'lamps.json');
  const baked = !!got?.tiles?.at && got.version === 4, M = baked ? got : NONE;
  const K = { ...LOOK, heads: 1, moving: 1, full: 0, count: 0 };
  for (const kv of (Q.get('rnlamps') ?? '').split(',')) { const [k, v] = kv.split(':'); if (k in K && v !== undefined && Number.isFinite(+v)) K[k] = +v; }
  const low = !!N.low, full = K.full > 0, mode = full ? 'full' : 'half';

  const W = !baked ? 1 : low ? 4 : 8, SLOTS = W * W, per = Math.max(1, Math.min(M.most?.lamps ?? 128, 512));
  const perList = Math.ceil(Math.max(2, Math.min(M.most?.entries ?? 4096, CELLS * CELLS * KEEP)) / 2) * 2;
  const reach = baked ? (W / 2 - 0.5) * TILE - 8 : 1;
  const head = 5 + Math.ceil(SLOTS / 4), dynAt = head + SLOTS * per * ROW;
  const mv = moving(app, E, Q, full ? (low ? 8 : 32) : low ? 4 : 8, full);
  const grid = SLOTS * CELLS * CELLS, rings = grid + (SLOTS * perList) / 2;
  const shade = dynAt + mv.out.length / 4;
  // String light bulbs have rows of their own, apart from the lamps.
  const perBulb = Math.min(M.most?.bulbs ?? 0, BULBS), bulbsAt = shade + (full ? 0 : SLOTS * per * 3);
  const L = { W, head, per, dyn: dynAt, shade, bulbs: bulbsAt, list: grid, rings, perList, down: M.down > 0 };
  const lampBytes = (bulbsAt + SLOTS * perBulb * 2) * 16, cellBytes = (rings + SLOTS * per * (RING / 4)) * 4;
  const lb = device.createBuffer({ label: 'rn-lamps', size: lampBytes, usage: 0x88 });
  const cb = device.createBuffer({ label: 'rn-lamp-cells', size: cellBytes, usage: 0x88 });
  const H = new Float32Array(head * 4), FADE = 20;
  H[0] = M.x0; H[1] = M.z0; H[4] = reach;
  const tune = (o = {}) => { Object.assign(K, o); H[7] = K.light * N.gain; H.set([K.head * N.gain, K.bloom * N.gain, K.halo * N.gain, K.leaf, K.turf, K.mute, K.pool], 8); H[16] = K.road; H[17] = K.bulb * N.gain; device.queue.writeBuffer(lb, 0, H); };
  tune();

  const build = async (label, code, vs, fs, targets = [ADD], topology = 'triangle-list') => {
    const module = device.createShaderModule({ label, code });
    const pipe = await device.createRenderPipelineAsync({ label: 'shade.' + label, layout: 'auto', vertex: { module, entryPoint: vs },
      fragment: { module, entryPoint: fs, targets }, primitive: { topology } });
    return { label, pipe, layout: pipe.getBindGroupLayout(0) };
  };
  const screen = N.wgsl + ctx.GBUF_WGSL + ctx.FULLSCREEN, RAW = { format: 'rgba16float' };
  // Highlights need less precision than light, and the low tier has none.
  const SHINE = typeof device.features?.has === 'function' && device.features.has('rg11b10ufloat-renderable') === true ? 'rg11b10ufloat' : 'rgba16float';
  // A shader this device refuses switches lamps off and leaves the rest of the engine running.
  const [P, U, S, Cnt, BP] = await Promise.all([
    build('rn-lamps', screen + lightWGSL(L, low, mode), 'vs', 'fs', full ? [ADD] : low ? [RAW] : [RAW, { format: SHINE }]),
    full ? null : build('rn-lamps-up', screen + upWGSL(L, low), 'vs', 'fs'),
    build('rn-lamp-heads', N.wgsl + headWGSL(L, low, full), 'rnVs', 'rnFs', [ADD], 'triangle-strip'),
    K.count ? build('rn-lamps-count', screen + lightWGSL(L, low, mode, true), 'vs', 'fs', [RAW]) : null,
    perBulb ? build('rn-lamp-bulbs', N.wgsl + bulbWGSL(L), 'rnVs', 'rnFs', [ADD], 'triangle-strip') : null,
  ]);

  // Foliage tells the pass which pixels are leaves.
  let marked = false;
  const site = 'uG1 = vec4f(sqrt(saturate(s.albedo)), saturate(s.metal));';
  const patch = (code) => {
    if (!code.includes(site)) return code;
    marked = true;
    return code.replace(site, `${site} if (rnOn()) { uG1 = rnLampMark(s, uG1); }`) + MARK(/fn uMat\(\)/.test(code));
  };

  // ---- lamps whose owner is hidden or knocked down
  const dark = new Set(), one = new Float32Array(1), hiding = app.hiding;
  const rowAt = (sl, i) => (head + (sl.s * per + i) * ROW) * 16;
  const share = (key) => (dark.has(key) ? 0 : hiding?.lit ? hiding.lit(key) : hiding?.gone?.(key) ? 0 : 1);
  const isOff = (key) => share(key) <= 0;
  const sync = (key) => {
    one[0] = share(key);
    for (const sl of slots) for (const i of sl.owned?.get(key) ?? []) {
      device.queue.writeBuffer(lb, rowAt(sl, i) + 52, one);
      if (sl.rows) { sl.off[i] = 1 - one[0]; sl.stale = true; }
    }
    movers.stale = true;
  };
  const switchLamp = (key, on) => { if (on) dark.delete(key); else dark.add(key); sync(key); };

  // ---- streaming
  // ctx.get may drop request headers, so ask the app directly for ranges. Small files come whole, once.
  const get = (f, init) => (app.get ? app.get(`ultra/${ctx.name ?? 'r-night'}/${DIR}${f}`, init) : N.get(DIR + f, init));
  const whole = new Map();
  let total = 0;
  for (const [off, len] of Object.values(M.tiles.at)) total = Math.max(total, off + len);
  const load = (file) => {
    if (!whole.has(file)) {
      const job = get(file).then(async (r) => {
        if (N.ready?.on && r.ok === false) throw new Error(`lamps ${r.status}`);
        return new Uint8Array(await r.arrayBuffer());
      });
      whole.set(file, job);
      job.catch(() => { if (N.ready?.on && whole.get(file) === job) whole.delete(file); });
    }
    return whole.get(file);
  };
  const fetchTile = async ([off, len, file = M.tiles.file]) => {
    if (total > 4 << 20 && !whole.has(file)) {
      const r = await get(file, { headers: { Range: `bytes=${off}-${off + len - 1}` } });
      const b = new Uint8Array(await r.arrayBuffer());
      if (r.status === 206) return decode(await N.inflate(b));
      if (!whole.has(file)) whole.set(file, Promise.resolve(b));
    }
    return decode(await N.inflate((await load(file)).subarray(off, off + len)));
  };
  const slots = Array.from({ length: SLOTS }, (_, s) => ({ s, key: null, tile: null, owned: null, fade: 0, now: false, n: 0, own: 0, nb: 0, x: 0, z: 0, seen: true }));
  const tmpL = new Float32Array(per * ROW * 4), tmpC = new Uint32Array(CELLS * CELLS), tmpE = new Uint16Array(perList), tmpR = new Uint8Array(per * RING), tmpB = new Float32Array(perBulb * 8);
  /** Writes each lamp's colour times how far it is on, so the shading loop needs no state of its own. */
  const light = (sl) => {
    const T = sl.tile, R = sl.rows, k = smooth(0, 1, sl.fade);
    sl.stale = false; sl.level = N.lamps;
    if (!T || !R) return;
    for (let i = 0; i < sl.n; i++) {
      const f = i * STRIDE, o = i * 12, a = (T.u[i * LAMP + 40] / 255) * 0.7, w = sl.off[i] >= 1 ? 0 : k * (1 - sl.off[i]) * smooth(a, a + 0.3, N.lamps);
      R[o + 4] = T.f[f + 4] * w; R[o + 5] = T.f[f + 5] * w; R[o + 6] = T.f[f + 6] * w;
    }
    device.queue.writeBuffer(lb, (shade + sl.s * per * 3) * 16, R, 0, sl.n * 12);
  };
  let dirty = true, loading = 0, lastX = 1e9, lastZ = 1e9;

  const upload = (sl, T) => {
    tmpC.fill(0);
    sl.n = 0; sl.own = 0; sl.nb = 0; sl.owned = null; sl.rows = null;
    if (T) {
      const n = (sl.n = Math.min(T.n, per));
      if (T.keys.length) sl.owned = new Map();
      let r = 0;
      if (!full) { sl.rows = (sl.store ??= new Float32Array(per * 12)); sl.off = (sl.offs ??= new Float32Array(per)); sl.off.fill(0, 0, n); sl.stale = true; }
      for (let i = 0; i < n; i++) {
        const f = i * STRIDE, u = i * LAMP + 40, o = i * ROW * 4, flags = T.u[u + 2];
        for (let k = 0; k < 8; k++) tmpL[o + k] = T.f[f + k];
        tmpL[o + 8] = T.u[u] / 255;
        tmpL[o + 9] = flags & 1 ? sl.s * per + r : -1;
        let open = 0;
        if (flags & 1) {
          let least = 255;
          for (let k = 0; k < RING; k++) { const v = T.rings[r * RING + k]; tmpR[r * RING + k] = v; if (v < least) least = v; }
          open = ((least / 255) * T.f[f + 3] + 0.5) ** 2; r++;
        }
        tmpL[o + 10] = flags & 2 ? T.u[u + 3] / 100 : 0;
        if (tmpL[o + 10] > 0) sl.own = i + 1;
        const kind = T.u[u + 1] & 7;
        tmpL[o + 11] = sl.s * 16 + (flags & 4 ? 8 : 0) + kind;
        tmpL[o + 12] = T.f[f + 9];
        tmpL[o + 13] = 1;
        tmpL[o + 14] = (T.i8[u + 6] + 128) | ((T.i8[u + 7] + 128) << 8) | ((T.i8[u + 8] + 128) << 16);
        if (flags & DOWN.flag) tmpL[o + 7] = -tmpL[o + 7];
        const key = T.keys[T.w[i * (LAMP / 2) + 22] - 1];
        if (key) {
          const had = sl.owned.get(key);
          if (had) had.push(i); else sl.owned.set(key, [i]);
          const v = share(key); if (v < 1) { tmpL[o + 13] = v; if (sl.rows) sl.off[i] = 1 - v; }
        }
        if (sl.rows) {
          const R = sl.rows, F = T.f, q = i * 12;
          R[q] = F[f]; R[q + 1] = F[f + 1]; R[q + 2] = F[f + 2]; R[q + 3] = 1 / (F[f + 3] * F[f + 3]); R[q + 7] = F[f + 7];
          R[q + 8] = tmpL[o + 9]; R[q + 9] = F[f + 9]; R[q + 10] = F[f + 3]; R[q + 11] = open;
        }
      }
      sl.nb = Math.min(T.nb, perBulb);
      for (let i = 0; i < sl.nb; i++) {
        const b = i * BULB, o = i * 8, V = T.bulbs;
        tmpB[o] = sl.x - TILE / 2 + V.getUint16(b, true) / 512; tmpB[o + 2] = sl.z - TILE / 2 + V.getUint16(b + 2, true) / 512;
        tmpB[o + 1] = V.getInt16(b + 4, true) / 100; tmpB[o + 3] = V.getUint8(b + 9) / 1000;
        for (let q = 0; q < 3; q++) tmpB[o + 4 + q] = (V.getUint8(b + 6 + q) / 255) ** 2;
        tmpB[o + 7] = sl.s * 8 + V.getUint8(b + 10);
      }
      if (sl.nb) device.queue.writeBuffer(lb, (bulbsAt + sl.s * perBulb * 2) * 16, tmpB, 0, sl.nb * 8);
      let e = 0, w = 0;
      const base = sl.s * perList;
      for (let c = 0; c < CELLS * CELLS; c++) {
        const cnt = T.counts[c], from = w;
        if (!cnt) continue;
        const near = T.list[e] >> 13;
        for (let k = 0; k < cnt; k++, e++) {
          const id = T.list[e] & INDEX;
          if (id >= n || w >= perList || k >= Math.min(T.keep[c], KEEP)) continue;
          tmpE[w++] = full ? id : id | (T.list[e] & SHADED ? 512 : 0) | (T.f[id * STRIDE + 9] > 0 ? 1024 : 0) | (shapeOf(T, id * LAMP + 40) << 11);
        }
        // Count, the three gains and where the list starts in this slot, in one word.
        if (w > from) tmpC[c] = full ? ((base + from) << 5) | (w - from) : (from << 18) | (near << 15) | (Math.round((T.gains[c * 2 + 1] * 63) / 255) << 9) | (Math.round((T.gains[c * 2] * 63) / 255) << 3) | (w - from);
      }
      if (w) device.queue.writeBuffer(cb, (L.list * 2 + base) * 2, tmpE, 0, (w + 1) & ~1);
      if (r) device.queue.writeBuffer(cb, L.rings * 4 + sl.s * per * RING, tmpR, 0, r * RING);
    }
    // Heads read only the first `own` rows, and cells point only at rows written here.
    if (sl.n) device.queue.writeBuffer(lb, rowAt(sl, 0), tmpL, 0, sl.n * ROW * 4);
    device.queue.writeBuffer(cb, sl.s * CELLS * CELLS * 4, tmpC);
  };
  const steady = () => !!N.ready?.on;
  const kept = new Map();
  const read = (key, at) => {
    let k = kept.get(key);
    if (k) { kept.delete(key); kept.set(key, k); return k; }
    k = { T: null, job: null };
    k.job = fetchTile(at).then((T) => (k.T = T));
    k.job.catch(() => { if (kept.get(key) === k) kept.delete(key); });
    kept.set(key, k);
    if (kept.size > KEPT) kept.delete(kept.keys().next().value);
    return k;
  };
  let shown = 0, retry = 0, tries = 0, failed = false, eased = 0, hold = null, woke = true;
  // Declared here because tiles are read during a boot at night, before the pass below is built.
  let lit = false, D = null;
  const early = app.switch?.('c-r-night-early') ?? { on: true };
  let booting = true;
  /** Whether a tile asked for at a jump may still appear at once. */
  const mayJump = (sl) => (booting && early.on) || !steady() || !lit || shown <= sl.asked || N.ready.hidden;
  const place = (sl, i, j, now) => {
    const key = `${i}_${j}`, at = M.tiles.at[key];
    sl.key = key; sl.x = M.x0 + (i + 0.5) * TILE; sl.z = M.z0 + (j + 0.5) * TILE; sl.tile = null; sl.fade = 0; sl.now = now;
    sl.asked = shown; sl.failed = false; sl.job = null; sl.late = false;
    if (sl.n || sl.nb) upload(sl, null);
    H[FADE + sl.s] = 0; dirty = true;
    if (!at) return null;
    const k = steady() ? read(key, at) : null;
    if (k?.T && now) { settle(sl, k.T); return null; }
    loading++;
    return (sl.job = (k ? k.job : fetchTile(at)).then((T) => {
      if (sl.key !== key || sl.tile) return;
      // Tiles streamed in while moving go up one per frame.
      if (sl.now && !mayJump(sl)) { sl.now = false; sl.late = true; eased++; }
      if (sl.now) settle(sl, T); else arrived.push([sl, key, T]);
    }).catch((e) => { console.warn('r-night: lamp tile', key, e); if (sl.key === key) { sl.failed = true; failed = true; } }).finally(() => loading--));
  };
  const arrived = [];
  const settle = (sl, T) => { upload(sl, T); sl.tile = T; sl.fade = sl.now ? 1 : 0; H[FADE + sl.s] = sl.fade; dirty = true; sl.job = null; };
  let wi = 1e9, wj = 1e9;
  const follow = (x, z, now) => {
    const i0 = Math.round((x - M.x0) / TILE) - W / 2, j0 = Math.round((z - M.z0) / TILE) - W / 2;
    if (i0 === wi && j0 === wj) return [];
    wi = i0; wj = j0; H[2] = i0; H[3] = j0; dirty = true;
    const jobs = [], want = [];
    for (let j = j0; j < j0 + W; j++) for (let i = i0; i < i0 + W; i++) {
      const sl = slots[(j & (W - 1)) * W + (i & (W - 1))];
      if (sl.key !== `${i}_${j}`) want.push([sl, i, j, Math.hypot(M.x0 + (i + 0.5) * TILE - x, M.z0 + (j + 0.5) * TILE - z)]);
    }
    if (steady()) want.sort((a, b) => a[3] - b[3]);
    for (const [sl, i, j] of want) { const p = place(sl, i, j, now); if (p) jobs.push(p); }
    return jobs;
  };
  const ahead = (x, z) => {
    if (!baked) return Promise.resolve();
    const far = Math.hypot(x - lastX, z - lastZ) > TILE;
    if (lit && !N.ready.hidden && far) {
      const i0 = Math.round((x - M.x0) / TILE) - W / 2, j0 = Math.round((z - M.z0) / TILE) - W / 2, jobs = [];
      for (let j = j0; j < j0 + W; j++) for (let i = i0; i < i0 + W; i++) {
        const key = `${i}_${j}`, at = M.tiles.at[key];
        if (at) jobs.push(read(key, at).job.catch(() => {}));
      }
      return Promise.all(jobs);
    }
    if (lit && !far) return Promise.all(slots.map((sl) => sl.job));
    hold = { x, z, frames: 120 };
    lastX = x; lastZ = z;
    follow(x, z, true);
    if (!lit) { H[2] = H[3] = -1e6; dirty = true; }
    for (const sl of slots) if (!sl.tile && sl.job) sl.now = true;
    while (arrived.length) {
      const [sl, key, T] = arrived.shift();
      if (sl.key !== key || sl.tile) continue;
      sl.now = true; settle(sl, T);
    }
    if (!lit) for (const sl of slots) if (sl.tile) { sl.fade = 1; H[FADE + sl.s] = 1; sl.stale = true; }
    return Promise.all(slots.map((sl) => sl.job));
  };
  const idle = (f, dt) => {
    if (!baked || !N.ready?.spare) return;
    const x = f.eye[0], z = f.eye[2];
    if (hold) { if (Math.hypot(x - hold.x, z - hold.z) < TILE || !N.ready.hidden) hold = null; else return; }
    follow(x, z, false);
    lastX = x; lastZ = z;
    H[2] = H[3] = -1e6;
    for (let n = 0; n < 2 && arrived.length;) {
      const [sl, key, T] = arrived.shift();
      if (sl.key !== key || sl.tile) continue;
      sl.now = true; settle(sl, T);
      n++;
    }
    spare(x, z);
    for (const sl of slots) if (sl.tile && sl.fade < 1) { sl.fade = 1; H[FADE + sl.s] = 1; sl.stale = true; dirty = true; }
    mend(dt);
  };
  let rest = null;
  /** Decodes the rest of the map a few tiles a frame, so that a jump finds them ready. */
  const spare = (x, z) => {
    if (!baked || !steady() || (!lit && !N.ready.spare) || loading || arrived.length || total > 4 << 20 || kept.size >= KEPT) return;
    rest ??= Object.keys(M.tiles.at).map((key) => {
      const [i, j] = key.split('_').map(Number);
      return [key, Math.hypot(M.x0 + (i + 0.5) * TILE - x, M.z0 + (j + 0.5) * TILE - z)];
    }).sort((a, b) => b[1] - a[1]).map((r) => r[0]);
    for (let n = 0; n < 3 && rest.length;) {
      const key = rest.pop();
      if (kept.has(key)) continue;
      read(key, M.tiles.at[key]).job.catch(() => {});
      n++;
    }
  };
  const mend = (dt) => {
    if (!failed || !steady() || tries > 5 || (retry -= Math.max(dt, 1 / 60)) > 0) return;
    retry = 2 << tries++; failed = false;
    for (const sl of slots) if (sl.failed) { const [i, j] = sl.key.split('_').map(Number); place(sl, i, j, false); }
  };

  // ---- how lit the surroundings are
  let busy = null;
  if (M.busy?.data) { try { busy = await N.inflate(Uint8Array.from(atob(M.busy.data), (c) => c.charCodeAt(0))); } catch { busy = null; } }
  const busyAt = (x, z) => {
    if (!busy) return 0;
    const { step, w, h } = M.busy, fx = (x - M.x0) / step - 0.5, fz = (z - M.z0) / step - 0.5;
    const i = Math.floor(fx), j = Math.floor(fz), tx = fx - i, tz = fz - j;
    const g = (a, b) => (a < 0 || b < 0 || a >= w || b >= h ? 0 : busy[b * w + a] / 255);
    return (g(i, j) * (1 - tx) + g(i + 1, j) * tx) * (1 - tz) + (g(i, j + 1) * (1 - tx) + g(i + 1, j + 1) * tx) * tz;
  };

  const tileOf = (x, z) => {
    const i = Math.floor((x - M.x0) / TILE), j = Math.floor((z - M.z0) / TILE);
    const sl = slots[(j & (W - 1)) * W + (i & (W - 1))];
    return sl.key === `${i}_${j}` ? sl.tile : null;
  };
  const cellOf = (T, x, z) => {
    if (!T.start) { T.start = new Uint32Array(CELLS * CELLS + 1); for (let c = 0; c < CELLS * CELLS; c++) T.start[c + 1] = T.start[c] + T.counts[c]; }
    return (Math.floor((z - M.z0) / M.cell) & (CELLS - 1)) * CELLS + (Math.floor((x - M.x0) / M.cell) & (CELLS - 1));
  };

  // ---- bounce for tod's volume. It comes from one map of the whole bake, so its content never changes while
  // tiles stream and tod never has to relight for it.
  let bounce = null, tod = null, fills = 0;
  if (M.bounce?.file && shared.rTod?.setLamps) {
    try {
      const B = M.bounce, map = await N.inflate(await N.bytes(DIR + B.file)), plane = B.w * B.h;
      const lut = Float32Array.from({ length: 256 }, (_, i) => B.top * (i / 255) ** 2);
      const FACES = [0.5, 0.5, 0.25, 1, 0.5, 0.5], ups = new Float32Array(64);
      bounce = {
        gain: N.gain * K.light * K.bounce, version: 1,
        fill(grid, out) {
          fills++;
          const { x0, z0, step, nx, ny, nz } = grid;
          let any = false;
          out.fill(0);
          // Layers sit at the same heights over the ground everywhere.
          const g0 = grid.ground ? grid.ground(0, 0) : grid.y(0, 0, 0);
          for (let j = 0; j < ny; j++) ups[j] = Math.max(0, grid.y(0, j, 0) - g0);
          for (let k = 0; k < nz; k++) for (let i = 0; i < nx; i++) {
            const fx = Math.min(B.w - 1.001, Math.max(0, (x0 + i * step - M.x0) / B.step - 0.5)), fz = Math.min(B.h - 1.001, Math.max(0, (z0 + k * step - M.z0) / B.step - 0.5));
            const a = fx | 0, b = fz | 0, u = fx - a, v = fz - b, m = b * B.w + a;
            const inside = x0 + i * step >= M.x0 && z0 + k * step >= M.z0 && x0 + i * step < M.x0 + B.w * B.step && z0 + k * step < M.z0 + B.h * B.step;
            let r = 0, g = 0, bl = 0, h = 0;
            if (inside && (map[m + plane] | map[m + plane + 1] | map[m + plane + B.w] | map[m + plane + B.w + 1])) {
              for (let q = 0; q < 4; q++) {
                const c = m + (q & 1) + (q >> 1) * B.w, w = (q & 1 ? u : 1 - u) * (q >> 1 ? v : 1 - v), gg = lut[map[c + plane]] * w;
                r += lut[map[c]] * w; g += gg; bl += lut[map[c + 2 * plane]] * w; h += (map[c + 3 * plane] / 8) * gg;
              }
            }
            if (g <= 1e-5) continue;
            any = true;
            const reachUp = 1 / (Math.max(h / g, 2) * 1.5);
            for (let j = 0; j < ny; j++) {
              const up = ups[j] * reachUp, fall = 1 / (1 + up * up), o = ((j * nz + k) * nx + i) * 18;
              for (let f = 0; f < 6; f++) { const w = fall * FACES[f]; out[o + f * 3] = r * w; out[o + f * 3 + 1] = g * w; out[o + f * 3 + 2] = bl * w; }
            }
          }
          return any;
        },
      };
    } catch (e) { console.warn('r-night: no lamp bounce', e); }
  }
  const tell = () => { if (bounce && !tod && shared.rTod?.setLamps) { tod = shared.rTod; tod.setLamps(bounce); } };

  // ---- the nearest street lamps for people and cars the game draws
  const movers = { list: [], held: new Map(), wait: 0, stale: true };
  const offer = (f, dt, snap) => {
    const link = mv.link(), Mv = link?.movers;
    if (!Mv || !baked) return;
    if (N.lampField?.taken) { if (Mv.lamps === movers.list) { movers.list.length = 0; movers.held.clear(); } return; }
    // Leave the slots alone while someone else fills them.
    if (Mv.lamps !== movers.list && Mv.lamps?.length) return;
    if (!lit) { if (Mv.lamps === movers.list) { movers.list.length = 0; movers.held.clear(); } movers.wait = 0; return; }
    const v = f.view, x = f.eye[0] - v[2] * 8, z = f.eye[2] - v[10] * 8;
    if ((movers.wait -= dt) <= 0 || snap || movers.stale) {
      movers.wait = 0.25; movers.stale = false;
      const found = new Map();
      for (let a = -16; a <= 16; a += 8) for (let b = -16; b <= 16; b += 8) {
        const T = tileOf(x + a, z + b);
        if (!T) continue;
        const c = cellOf(T, x + a, z + b), end = Math.min(T.start[c + 1], T.start[c] + T.keep[c]);
        for (let e = T.start[c]; e < end; e++) {
          const i = T.list[e] & INDEX, o = i * STRIDE, F = T.f, key = T.keys[T.w[i * (LAMP / 2) + 22] - 1];
          // The same lamp in two tiles has the same place.
          const id = (Math.round(F[o] * 10) + 1e5) * 2e6 + (Math.round(F[o + 2] * 10) + 1e5) * 8 + (Math.round(F[o + 1]) & 7);
          if (found.has(id)) continue;
          if (key && isOff(key)) continue;
          const d2 = (F[o] - x) ** 2 + (F[o + 2] - z) ** 2 + F[o + 8] ** 2;
          // Lamps already shown are favoured, so the choice doesn't flicker.
          const score = Math.max(F[o + 4], F[o + 5], F[o + 6]) * (T.u[i * LAMP + 42] & DOWN.flag ? downFalloff(d2, F[o + 8], F[o + 3], F[o + 7]) : falloff(d2, F[o + 3], F[o + 7])) * (movers.held.has(id) ? 1.3 : 1);
          if (score > 0.02) found.set(id, { id, score, T, i });
        }
      }
      const best = [...found.values()].sort((p, q) => q.score - p.score).slice(0, 4);
      for (const h of movers.held.values()) h.want = false;
      for (const b of best) {
        let h = movers.held.get(b.id);
        if (!h) {
          const F = b.T.f, o = b.i * STRIDE;
          // A plain point light stands in for a downlight at the same strength on the ground below.
          const k = b.T.u[b.i * LAMP + 42] & DOWN.flag ? (F[o + 8] ** 2 + 1) / (F[o + 8] ** 2 + 1 + F[o + 7]) : 1;
          movers.held.set(b.id, (h = { pos: [F[o], F[o + 1], F[o + 2]], rgb: [F[o + 4] * k, F[o + 5] * k, F[o + 6] * k], color: [0, 0, 0], range: F[o + 3], decay: 2, seed: b.T.u[b.i * LAMP + 40] / 255, fade: snap ? 1 : 0 }));
        }
        h.want = true;
      }
    }
    // three.js movers take the game's own level.
    const gain = (link.gain || 1) * N.gain;
    let n = 0, used = 0;
    for (const [id, h] of movers.held) {
      if (snap) h.fade = +h.want; else if (!h.want) h.fade = Math.max(0, h.fade - dt * 2);
      if (!h.want && h.fade <= 0) movers.held.delete(id); else if (h.fade > 0) used++;
    }
    // A newcomer waits until one fading out frees its slot.
    for (const h of movers.held.values()) {
      if (!h.want) continue;
      if (h.fade <= 0) { if (used >= 4) continue; used++; }
      h.fade = Math.min(1, h.fade + Math.max(dt, 1e-3) * 2);
    }
    for (const h of movers.held.values()) {
      if (h.fade <= 0 || n >= 4) continue;
      const a = h.seed * 0.7, k = gain * smooth(0, 1, h.fade) * smooth(a, a + 0.3, N.lamps);
      for (let c = 0; c < 3; c++) h.color[c] = h.rgb[c] * k;
      movers.list[n++] = h;
    }
    movers.list.length = n;
    Mv.lamps = movers.list;
  };

  const start = app.frame?.eye, p0 = app.world?.path?.[0], placed = start && (start[0] || start[2]);
  if (baked && E.live && (E.lamps > 0 || E.night > 0)) {
    lastX = placed ? start[0] : p0?.[1] ?? M.x0; lastZ = placed ? start[2] : p0?.[3] ?? M.z0;
    // A path that starts off this map's lamps would load nothing useful.
    const b = M.box;
    if (!placed && b && (lastX < b[0] || lastX > b[2] || lastZ < b[1] || lastZ > b[3])) {
      const st = app.world?.district?.start, at = Number.isFinite(st?.[1]) ? st : [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2];
      lastX = at[0]; lastZ = at[1];
    }
    await Promise.all(follow(lastX, lastZ, true));
  }
  if (baked) { hiding?.onChange?.((key) => sync(key)); hiding?.onDim?.(sync); }
  tell();
  N.lampTune = tune;
  if (baked && !full) N.lampField = lampField({ L, lb, cb, K, low, origin: [M.x0, M.z0], slots, lit: () => lit && !!D, gain: () => K.light * N.gain }, LOD);
  /** 0..1 crowding of lamps around a point, for r-env after a jump. */
  N.busyAt = busyAt;
  N.lampsLit = !!busy;
  (N.mqParts ??= []).push(async (x, z) => {
    if (!baked) return;
    lastX = x; lastZ = z;
    const jobs = follow(x, z, true);
    while (arrived.length) { const [sl, key, T] = arrived.shift(); if (sl.key === key && !sl.tile) { sl.now = true; settle(sl, T); } }
    for (const sl of slots) if (!sl.tile) sl.now = true;
    await Promise.all(jobs);
    while (loading > 0) await new Promise((ok) => setTimeout(ok, 20));
  });
  /** Switches the lamps owned by `key` (such as 'p:<prop>') off or back on. */
  N.lampSwitch = switchLamp;
  /** Whether moving lamps want `mid` although no street lamp is on. */
  const awake = (N.lampsAwake = () => K.moving > 0 && K.light > 0 && dyn > 0);

  /** Other parts drawing with the lamps; see r-night.js. */
  const host = { guests: [], scale: 2, half: [0, 0], light: null, gain: K.light };
  const guests = [];
  let Half = null, group = null, bgroup = null, dyn = 0, halfBytes = 0;
  booting = false;
  /** With ?rnlamps=count:1, resolves to the mean lamps and moving lights visited per shaded pixel. */
  if (Cnt) N.lampCount = async () => {
    const T = ctx.shade.targets, w = full ? T.w : Math.ceil(T.w / 2), h = full ? T.h : Math.ceil(T.h / 2), bpr = Math.ceil((w * 8) / 256) * 256;
    const t = device.createTexture({ size: [w, h], format: 'rgba16float', usage: 0x11 }), buf = device.createBuffer({ size: bpr * h, usage: 9 });
    const enc = device.createCommandEncoder();
    G.run(enc, G.draw(Cnt, t.createView(), [ctx.ubuf, lb, cb, T.depth, T.gbuf[0], T.gbuf[1]]));
    enc.copyTextureToBuffer({ texture: t }, { buffer: buf, bytesPerRow: bpr }, [w, h]);
    device.queue.submit([enc.finish()]);
    await buf.mapAsync(1);
    const d = new Uint16Array(buf.getMappedRange());
    let a = 0, b = 0, n = 0, leaf = 0, occ = 0;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const o = (y * bpr) / 2 + x * 4;
      if (!d[o + 2]) continue;
      a += fromHalf(d[o]); b += fromHalf(d[o + 1]); n++;
      if (!full) { leaf += fromHalf(d[o + 2]) > 1.5 ? 1 : 0; occ += fromHalf(d[o + 3]); }
    }
    buf.destroy(); t.destroy();
    const k = full ? 1 : 4;
    return { mode, moving: dyn, lamps: a / n, lights: b / n, perScreenPixel: (a + b) / n / k, leaf: leaf / n, occlusion: occ / n, covered: n / (w * h) };
  };
  return {
    host,
    patch,
    hooks: { final: DUSK(K) },
    gate: [2, 3, 112],
    resize(w, h, T) {
      if (!T.gbuf?.[1]) { D = null; return; }
      const src = [ctx.ubuf, lb, cb, T.depth, T.gbuf[0], T.gbuf[1]];
      if (full) D = G.draw(P, T.out, src, { load: true });
      else {
        const hw = Math.ceil(w / 2), hh = Math.ceil(h / 2), A = G.tex('rn-lamps-d', hw, hh, 'rgba16float'), B = low ? null : G.tex('rn-lamps-s', hw, hh, SHINE);
        halfBytes = A.n + (B?.n ?? 0); host.half = [hw, hh]; host.light = A.view;
        Half = G.draw(P, B ? [A, B] : A, src);
        D = G.draw(U, T.out, [ctx.ubuf, lb, null, T.depth, T.gbuf[0], T.gbuf[1], A, B, G.lin], { load: true });
      }
      group = G.bind(S, [ctx.ubuf, lb, null, T.depth]);
      if (BP) bgroup = G.bind(BP, [ctx.ubuf, lb, null, T.depth]);
      H[6] = marked ? 1 : 0;
      // Only where the windows part lights the lenses themselves.
      H[15] = N.windows ? 1 : 0; dirty = true;
      if (K.moving > 0 && K.light > 0) mv.claim();
    },
    awake,
    begin(enc, f) {
      lit = baked && N.on && (N.lamps > 0 || (perBulb > 0 && N.night > 0));
      const was = dyn, dt = Math.max(0, f.dt || 0);
      if (K.moving > 0 && E.live) dyn = mv.fill(f, N.snap);
      else { if (dyn) mv.clear(); dyn = 0; }
      if (dyn) {
        device.queue.writeBuffer(lb, dynAt * 16, mv.out, 0, 8 + dyn * 16);
        if (!full) device.queue.writeBuffer(lb, (dynAt * 4 + MASKS) * 4, mv.out, MASKS, mv.out.length - MASKS);
      }
      if (dyn !== was) { H[5] = dyn; dirty = true; }
      if (!lit) {
        idle(f, dt);
        woke = true;
        if (E.busy) E.busy = 0;
        if (H[2] !== -1e6) { H[2] = H[3] = -1e6; dirty = true; }
        offer(f, dt, true);
        if (dirty && dyn) { device.queue.writeBuffer(lb, 0, H); dirty = false; }
        return;
      }
      let x = f.eye[0], z = f.eye[2];
      if (hold) {
        if (Math.hypot(x - hold.x, z - hold.z) < TILE || !N.ready?.hidden || --hold.frames <= 0) hold = null;
        else { x = hold.x; z = hold.z; }
      }
      const jump = Math.hypot(x - lastX, z - lastZ) > TILE || (woke && steady());
      woke = false;
      lastX = x; lastZ = z;
      follow(x, z, jump);
      if (jump && steady()) for (const sl of slots) {
        if (sl.tile || !sl.job) continue;
        sl.now = true; sl.asked = shown;
        const T = kept.get(sl.key)?.T;
        if (T) settle(sl, T);
      }
      if (steady() && arrived.length > 1) arrived.sort((a, b) => Math.hypot(a[0].x - x, a[0].z - z) - Math.hypot(b[0].x - x, b[0].z - z));
      let up = 0;
      while (arrived.length) {
        const [sl, key, T] = arrived.shift();
        if (sl.key !== key || sl.tile) continue;
        if (jump) sl.now = true;
        settle(sl, T);
        // Tiles late after a jump go up several at a time, nearest first.
        if (!jump && (!steady() || ++up >= (sl.late ? 6 : 1))) break;
      }
      if (H[2] !== wi) { H[2] = wi; H[3] = wj; dirty = true; }
      const hid = steady() && N.ready.hidden, step = steady() ? Math.min(Math.max(dt, 1 / 120), 0.1) : dt;
      for (const sl of slots) {
        if (!sl.tile) continue;
        if (sl.fade < 1) { sl.fade = hid ? 1 : Math.min(1, sl.fade + step / ARRIVE); H[FADE + sl.s] = smooth(0, 1, sl.fade); sl.stale = true; dirty = true; }
        if (sl.rows && sl.n && (sl.stale || sl.level !== N.lamps)) light(sl);
      }
      // Ten metres ahead, eased as the game eases it.
      const v = f.view, aim = busyAt(x - v[2] * 10, z - v[10] * 10) * N.lamps;
      E.busy = N.snap || jump ? aim : (E.busy || 0) + (aim - (E.busy || 0)) * (1 - Math.exp(-dt));
      offer(f, dt, N.snap || jump);
      // Heads of tiles wholly outside the view are not drawn.
      const fl2 = Math.hypot(v[2], v[10]) || 1, fx = -v[2] / fl2, fz = -v[10] / fl2, wide = 1 / f.proj[0], R = TILE * 0.75 + 10;
      for (const sl of slots) {
        if (!sl.own && !sl.nb) continue;
        const dx = sl.x - x, dz = sl.z - z, a = dx * fx + dz * fz, c = Math.abs(dx * fz - dz * fx);
        sl.seen = full || (Math.hypot(dx, dz) < reach + R && a > -R && c - R * 1.5 < Math.max(a, 0) * wide);
      }
      if (dirty) { device.queue.writeBuffer(lb, 0, H); dirty = false; }
      if (steady()) { mend(dt); spare(x, z); if (!hid && (N.lamps > 0.01 || N.night > 0.05)) shown++; }
    },
    ahead,
    pending: () => loading + arrived.length,
    mid(enc) {
      guests.length = 0;
      for (const g of host.guests) if (g.wants()) guests.push(g);
      if (!D || (!lit && !dyn && !guests.length)) return;
      if (Half && K.light > 0) {
        G.run(enc, Half);
        for (const g of guests) g.fill?.(enc, host);
      }
      const p = enc.beginRenderPass(D.desc);
      if (K.light > 0) { p.setPipeline(D.pipe); p.setBindGroup(0, D.group); p.draw(3); }
      if (lit && K.heads > 0) {
        p.setPipeline(S.pipe); p.setBindGroup(0, group);
        for (const sl of slots) if (sl.own && sl.seen) p.draw(4, sl.own, 0, sl.s * per);
        if (BP && K.bulb > 0) {
          p.setPipeline(BP.pipe); p.setBindGroup(0, bgroup);
          for (const sl of slots) if (sl.nb && sl.seen) p.draw(4, sl.nb, 0, sl.s * perBulb);
        }
      }
      for (const g of guests) g.over?.(p);
      p.end();
    },
    stats: () => ({ tiles: slots.filter((s) => s.tile).length, lamps: slots.reduce((a, s) => a + s.n, 0), bulbs: slots.reduce((a, s) => a + s.nb, 0), moving: dyn, movers: movers.list.length, off: dark.size + (hiding?.goneKeys?.().length ?? 0), loading: loading + arrived.length, eased, fills, busy: +(E.busy || 0).toFixed(2), mb: +((lampBytes + cellBytes + halfBytes) / 1e6).toFixed(2), marked, mode }),
  };
}
