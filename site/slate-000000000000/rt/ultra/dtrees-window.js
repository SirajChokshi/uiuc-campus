// Holds the dapple tiles around the eye for the stamped form and recomposes them when the sun moves.
// Blocks of tiles are composed in the plug workers. The table ends with the window's origin and the light basis.
import { plugOf, work, urlOf } from './plug.js';
import { basis } from './dtrees-stamps.js';

const BLOCK = 10;       // tiles per block side
const TURN = 0.9994;    // cosine of the sun movement (2°) that recomposes

export function windowed(ctx, M, reach, half) {
  if (ctx.shared.rTod?.leaf?.window) { const w = ctx.shared.rTod.leaf.window(ctx, M, reach, half); if (w) return w; }
  const { device, app } = ctx, cell = M.tile + 2 * M.pad, tm = M.tile * M.texel, rec = 1 + M.info * M.info, url = urlOf(app, 'ultra/r-leaf-dapple/', 'dapple.json');
  const side = Math.ceil((2 * reach) / (tm * BLOCK)) + 1, n = side * BLOCK, per = 64, rows = Math.ceil((n * n * 0.85) / per), pool = per * rows;
  const W = per * cell, H = rows * cell, head = n * n, tail = head + pool * rec;
  const tex = device.createTexture({ label: 'leaf-dapple', size: [W, H], format: 'r8unorm', mipLevelCount: M.mips, usage: 6 });
  const tab = device.createBuffer({ label: 'leaf-dapple-table', size: (tail + 12) * 4, usage: 0x88 });
  const map = new Uint32Array(head), info = new ArrayBuffer(48), ii = new Int32Array(info), fi = new Float32Array(info);
  let B = basis(M.sun), sun = B.Z, gen = 0, at = null, live = new Map(), queue = [], flying = 0, loaded = 0, waiters = [];
  const free = Array.from({ length: pool }, (_, i) => pool - 1 - i); let full = 0;
  // Woods can hold more tiles than the pool. Then the nearest tiles keep their slots and farther ones wait.
  const STEP = 2 * tm, KEEP = 1.5 * tm, h = BLOCK * BLOCK;
  const owner = new Array(pool).fill(null), cellOf = new Uint8Array(pool);
  let eu = 0, ev = 0, su = 0, sv = 0, short = 0;

  const publish = () => {
    map.fill(0);
    if (at) for (const b of live.values()) if (b.g) for (let j = 0; j < BLOCK; j++) for (let i = 0; i < BLOCK; i++) { const v = b.g[j * BLOCK + i]; if (v) map[(b.j * BLOCK + j - at[1]) * n + b.i * BLOCK + i - at[0]] = v; }
    device.queue.writeBuffer(tab, 0, map);
    ii[0] = at?.[0] ?? 0; ii[1] = at?.[1] ?? 0; fi.set(B.X, 2); fi.set(B.Y, 5); fi.set(B.Z, 8);
    device.queue.writeBuffer(tab, tail * 4, info);
  };
  publish();
  const idle = () => { if (!flying && !queue.length) for (const f of waiters.splice(0)) f(); };
  const away = (b, q) => Math.hypot((b.i * BLOCK + (q % BLOCK) + 0.5) * tm - eu, (b.j * BLOCK + ((q / BLOCK) | 0) + 0.5) * tm - ev);
  const drop = (s) => { const b = owner[s]; b.g[cellOf[s]] = 0; b.held--; owner[s] = null; free.push(s); };
  const store = (b, q, s, t, px, i) => {
    owner[s] = b; cellOf[s] = q; b.g[q] = s + 1; b.held++;
    device.queue.writeBuffer(tab, (head + s * rec) * 4, t, h + i * rec, rec);
    let lvl = px.slice(i * cell * cell, (i + 1) * cell * cell), e = cell;
    for (let l = 0; l < M.mips; l++) {
      if (l) { lvl = half(lvl, e, e); e >>= 1; }
      device.queue.writeTexture({ texture: tex, mipLevel: l, origin: [(s % per) * e, Math.floor(s / per) * e] }, lvl, { bytesPerRow: e }, [e, e]);
    }
  };
  /** Resident slots, nearest first. */
  const ranked = () => {
    const l = [];
    for (let s = 0; s < pool; s++) if (owner[s]) l.push([away(owner[s], cellOf[s]), s]);
    return l.sort((a, b) => a[0] - b[0]);
  };
  const count = () => { short = 0; for (const b of live.values()) if (b.has) short += b.has.length - b.held; };
  /** Gives slots to the tiles of block b that lack one. */
  const fill = (b, data) => {
    const len = new DataView(data.buffer).getUint32(0, true), t = new Uint32Array(data.slice(4, 4 + len).buffer), px = data.subarray(4 + len);
    if (!b.g) { b.g = new Uint32Array(h); b.has = []; for (let q = 0; q < h; q++) if (t[q]) b.has.push(q); }
    let want = b.has.filter((q) => !b.g[q]), far = null;
    if (want.length > free.length) { want = want.map((q) => [away(b, q), q]).sort((x, y) => x[0] - y[0]); far = ranked(); }
    else want = want.map((q) => [0, q]);
    for (const [d, q] of want) {
      if (!free.length) {
        while (far.length && !owner[far.at(-1)[1]]) far.pop();
        if (!far.length || far.at(-1)[0] < d + KEEP) break;
        drop(far.pop()[1]); full++;
      }
      store(b, q, free.pop(), t, px, t[q] - 1);
    }
    // Only blocks still waiting keep their composed tiles.
    b.data = b.held < b.has.length ? data : null;
  };
  const put = (b, data) => { fill(b, data); loaded++; count(); publish(); };
  const P = plugOf(app);
  const pump = () => {
    while (flying < 2 && queue.length) {
      const b = queue.shift(); if (b.gone) continue;
      flying++; const g = gen;
      work(app, 'dapple', { url, sun, c: { origin: [b.i * BLOCK, b.j * BLOCK], grid: [BLOCK, BLOCK], slots: BLOCK * BLOCK } })
        .then((r) => { if (!b.gone && g === gen) put(b, r.data); }).catch((e) => { P.st.failed++; console.warn('plug dapple:', e?.message ?? e); })
        .finally(() => { flying--; b.asked = false; pump(); });
    }
    idle();
  };
  const release = (k, b) => { b.gone = true; b.data = null; live.delete(k); if (b.g) for (const v of b.g) if (v) drop(v - 1); };
  /** Brings in waiting tiles that the eye has come nearer to. */
  const refill = () => {
    su = eu; sv = ev;
    if (!short) return;
    let edge = Infinity;
    if (!free.length) { edge = 0; for (let s = 0; s < pool; s++) edge = Math.max(edge, away(owner[s], cellOf[s])); edge -= KEEP; }
    let any = false;
    for (const b of live.values()) {
      if (!b.has || b.held === b.has.length || b.asked || !b.has.some((q) => !b.g[q] && away(b, q) < edge)) continue;
      if (b.data) { fill(b, b.data); any = true; } else { b.asked = true; queue.push(b); }
    }
    if (any) { count(); publish(); }
  };
  const live_sun = () => { const U = ctx.U, o = ctx.AT?.sun; return U && o !== undefined && Math.hypot(U[o], U[o + 1], U[o + 2]) > 0.5 ? [U[o], U[o + 1], U[o + 2]] : null; };
  P.add({
    name: 'dapple',
    update(x, z, y, now) {
      let moved = false; const s = live_sun();
      if (s) { const N = basis(s); if (N.Z[0] * sun[0] + N.Z[1] * sun[1] + N.Z[2] * sun[2] < TURN) { B = N; sun = N.Z; gen++; for (const [k, b] of live) release(k, b); queue = []; short = 0; moved = true; } }
      eu = B.X[0] * x + B.X[1] * y + B.X[2] * z; ev = B.Y[0] * x + B.Y[1] * y + B.Y[2] * z;
      const u = eu / (tm * BLOCK), v = ev / (tm * BLOCK);
      const i0 = Math.round(u - side / 2), j0 = Math.round(v - side / 2);
      const shifted = moved || !at || at[0] !== i0 * BLOCK || at[1] !== j0 * BLOCK;
      if (shifted) {
        at = [i0 * BLOCK, j0 * BLOCK];
        for (const [k, b] of live) if (b.i < i0 || b.j < j0 || b.i >= i0 + side || b.j >= j0 + side) release(k, b);
        for (let j = j0; j < j0 + side; j++) for (let i = i0; i < i0 + side; i++) { const k = `${i},${j}`; if (!live.has(k)) { const b = { i, j, g: null, held: 0, asked: true }; live.set(k, b); queue.push(b); } }
        count(); publish();
      }
      const again = short > 0 && (shifted || now || Math.hypot(eu - su, ev - sv) > STEP);
      if (again) refill();
      if (shifted || again) { queue = queue.filter((b) => !b.gone).sort((a, b) => Math.hypot(a.i + 0.5 - u, a.j + 0.5 - v) - Math.hypot(b.i + 0.5 - u, b.j + 0.5 - v)); pump(); }
      return now && (flying || queue.length) ? new Promise((f) => waiters.push(f)) : Promise.resolve();
    },
    pending: () => flying + queue.length,
    stats: () => ({ live: live.size, loaded, turns: gen, tiles: pool - free.length, full, short, mb: +((W * H * 1.33 + tail * 4) / 1e6).toFixed(1) }),
  });
  return { tex, tab, M: { ...M, origin: [0, 0], grid: [n, n], per, size: [W, H], live: tail } };
}
