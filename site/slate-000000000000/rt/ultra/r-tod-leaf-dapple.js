// Keeps heroes' streamed dapple (dtrees-window.js) following a moving sun. Between rebuilds the lookup slides with
// the sun about the height of the crowns, so shade glides over the whole reach. The next map is composed aside, a
// little ahead of the sun, and its pattern crossfades in over the outgoing one, whose tiles stay in the room the
// atlas has left. Tiles whose beam meets nothing in reach are neither composed nor held. Under a low sun, at night
// and while shadows are faint the dapple gives way to the cascades and nothing is composed.
import { plugOf, work, urlOf } from './plug.js';
import { basis } from './dtrees-stamps.js';
import { heights, sight, viewOf, along, depthAt } from './r-tod-leaf-dapple-reach.js';
import { slideWGSL, slid, OLD, HEAD, NONE } from './r-tod-leaf-dapple-wgsl.js';

const BLOCK = 10;
const cos = (deg) => Math.cos((deg * Math.PI) / 180);
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
export const FOLLOW = {
  /** Degrees of sun movement that start the next map. */
  step: 0.5,
  /** Beyond this many degrees the shown map is dropped at once, as after a jump in time. */
  jump: 8,
  /** Rest between maps, as a multiple of the time the last one took. */
  rest: 3,
  /** Milliseconds of composing that are waited for before the shown map gives way. */
  patience: 4000,
  /** Milliseconds a crossfade, or fading in and out, takes. */
  blend: 700,
  /** Share of a step the next map may be composed ahead of the sun. */
  lead: 0.6,
  /** Most degrees a map is slid. */
  slide: 2.5,
  /** Metres kept beyond reach, degrees the view turns before reach is judged again, metres allowed below ground. */
  slack: 8, turn: 8, below: 8,
  /** Share of the atlas one map should fill away from 15:45, and the least share of reach then held behind the eye. */
  fill: 0.5, core: 0.3,
  /** Degrees of sun elevation between which dapple comes in. */
  low: [9, 14],
  /** Shadow strength between which dapple comes in. */
  faint: [0.15, 0.4],
};
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** How much dapple suits the light: 0 under the moon, a low sun or faint shadows. */
export const weightOf = (dir, moon, strength) => (moon ? 0 : smooth(FOLLOW.low[0], FOLLOW.low[1], (Math.asin(Math.min(1, dir[1])) * 180) / Math.PI) * smooth(FOLLOW.faint[0], FOLLOW.faint[1], strength));

function close(code, from) {
  let d = 0;
  for (let i = code.indexOf('{', from); i < code.length; i++) {
    if (code[i] === '{') d++;
    else if (code[i] === '}' && --d === 0) return i;
  }
  return -1;
}

/**
 * Routes a self-following dapple through shadow strength and softness. Returns null for a map fixed to one sun.
 * `L` is the layout `following` returned, when it owns the window.
 */
export function followWGSL(code, row, L) {
  const m = /fn leafDapUnder\(([^)]*)\) -> vec2f \{(?=\s*let leafDapX)/.exec(code);
  if (!m) return null;
  const end = close(code, m.index);
  if (end < 0) return null;
  const args = m[1].split(',').map((a) => a.split(':')[0].trim()).join(', ');
  let body = code.slice(m.index + m[0].length, end)
    // Cascade depths run along the cascade's own axis. Measured from the receiver they agree with a held map.
    .replace('let dp = -dot(leafDapZ, p);', 'let dp = -dot(leafDapZ, p); let held = dot(C.xyz, p) + C.w - dp;')
    .replaceAll('H.w, C.w, size)', 'H.w, held, size)')
    .replace(/let r = max\(clamp\(gap \* ([^,]+), ([^,]+), ([^)]+)\), foot\);/, (_, s, lo, hi) => `let soft = 1.0 + ${row}.y; let r = max(clamp(gap * ${s} * soft, ${lo}, ${hi} * soft), foot);`);
  const put = (sig, b, wrap) => `${code.slice(0, m.index)}fn leafDapOne(${sig}) -> vec2f {${b}}\nfn leafDapUnder(${m[1]}) -> vec2f {\n${wrap}\n}${code.slice(end + 1)}`;
  const plain = () => put(m[1], body, `  let s = leafDapOne(${args});\n  return vec2f(rTodShade(s.x), s.y);`);
  const L2 = L ? slideWGSL(body, L) : null;
  if (!L2) return plain();
  L.blends = true;
  return put(`${m[1]}, ${L2.sig}`, L2.body, L2.wrap(args));
}

/** Slide of a map composed for basis B toward sun `s`: metres across the beam per metre behind the pivot. */
export function slideOf(B, s, most = FOLLOW.slide) {
  let u = dot(B.X, s), v = dot(B.Y, s);
  const l = Math.hypot(u, v), cap = (most * Math.PI) / 180;
  if (l > cap) { u *= cap / l; v *= cap / l; }
  return [u, v];
}

/**
 * Stands in for `windowed`. o.home() gives the 15:45 sun while that is the light, else null; o.weight() how much
 * dapple suits the light (0 stops composing). o.compose, o.clock, o.heights and o.view are for tests.
 */
export function following(ctx, M, reach, half, o = {}) {
  const { device, app } = ctx, cell = M.tile + 2 * M.pad, tm = M.tile * M.texel, bm = tm * BLOCK, rec = 1 + M.info * M.info, url = urlOf(app, 'ultra/r-leaf-dapple/', 'dapple.json');
  const side = Math.ceil((2 * reach) / bm) + 1, n = side * BLOCK, per = 64, rows = Math.ceil((n * n * 0.75) / per), pool = per * rows;
  const W = per * cell, H = rows * cell, head = n * n, tail = head + pool * rec, h = BLOCK * BLOCK;
  const tex = device.createTexture({ label: 'leaf-dapple', size: [W, H], format: 'r8unorm', mipLevelCount: M.mips, usage: 6 });
  const tab = device.createBuffer({ label: 'leaf-dapple-table', size: (tail + HEAD + head) * 4, usage: 0x88 });
  const compose = o.compose ?? ((sun, c) => work(app, 'dapple', { url, sun, c }).then((r) => r.data));
  const clock = o.clock ?? (() => performance.now());
  const stepDeg = o.step ?? FOLLOW.step, step = cos(stepDeg), jump = cos(FOLLOW.jump);
  const L = { tail, blends: false };
  const map = new Uint32Array(head), info = new ArrayBuffer(HEAD * 4), ii = new Int32Array(info), fi = new Float32Array(info);
  const fresh = (sun) => { const B = basis(sun); return { B, sun: B.Z, at: null, u: 0, v: 0, lim: 0, live: new Map(), queue: [], flying: 0, gone: false, cut: false, t0: clock(), R: null, land: null, top: null, slid: false }; };
  let shown = fresh(M.sun), next = null, old = null, free = [], loaded = 0, turns = 0, full = 0, took = 0, rested = -1e9, waiters = [], eye = [0, 0, 0];
  let weight = 1, share = 0, last = clock(), aim = null, culled = 0, kept = 0, core = 1;
  const vel = [0, 0, 0]; let prev = null, prevT = 0;
  const reset = () => { free = Array.from({ length: pool }, (_, i) => pool - 1 - i); };
  reset();

  // Ground and crown heights, for leaving out what cannot be seen.
  let land = o.heights ?? null;
  if (!land && !o.compose && M.stamps?.trees && app.get) {
    (async () => {
      const r = await app.get(`ultra/r-leaf-dapple/${M.stamps.trees}`);
      land = heights(new Uint8Array(await new Response(r.body.pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer()), M.stamps.models);
      shown.R = null;
    })().catch((e) => console.warn('r-tod dapple: no tree heights', e?.message ?? e));
  }
  const viewNow = () => (o.view ? o.view() : viewOf(app.frame));

  const grid = (m, empty) => {
    map.fill(empty);
    let sum = 0, cnt = 0;
    if (m.at) for (const b of m.live.values()) {
      if (!b.g) continue;
      for (let j = 0; j < BLOCK; j++) for (let i = 0; i < BLOCK; i++) {
        const q = j * BLOCK + i, v = b.g[q];
        map[(b.j * BLOCK + j - m.at[1]) * n + b.i * BLOCK + i - m.at[0]] = v;
        if (v && v !== NONE) { sum += b.top[q]; cnt++; }
      }
    }
    // The height the map turns about is that of the crowns it holds. It is fixed while the map slides.
    if (cnt && (m.top === null || !m.slid)) m.top = sum / cnt;
    return map;
  };
  const describe = (m, k) => {
    ii[k] = m.at?.[0] ?? 0; ii[k + 1] = m.at?.[1] ?? 0; fi.set(m.B.Z, k + 8); fi[k + 13] = m.lim;
    const s = aim ? slideOf(m.B, aim) : [0, 0];
    m.slid = Math.abs(s[0]) + Math.abs(s[1]) > 1e-4;
    const off = slid(m.B, s, m.top ?? eye[1] + 6, fi, k + 2);
    fi[k + 14] = off[0]; fi[k + 15] = off[1];
  };
  const header = () => {
    describe(shown, 0); fi[11] = 1 - weight; fi[12] = old ? share : 0;
    if (old) describe(old, OLD);
    device.queue.writeBuffer(tab, tail * 4, info);
  };
  const publish = () => { device.queue.writeBuffer(tab, 0, grid(shown, 0)); header(); };
  publish();

  /** Unpacks a composed block into its tiles. */
  const unpack = (data) => {
    const len = new DataView(data.buffer, data.byteOffset).getUint32(0, true), t = new Uint32Array(data.slice(4, 4 + len).buffer), px = data.subarray(4 + len), out = [];
    const tf = new Float32Array(t.buffer), st = M.step ?? 0.4;
    for (let q = 0; q < h; q++) {
      if (!t[q]) continue;
      const i = t[q] - 1, lv = [px.slice(i * cell * cell, (i + 1) * cell * cell)], r0 = h + i * rec, base = tf[r0];
      for (let l = 1, e = cell; l < M.mips; l++, e >>= 1) lv.push(half(lv[l - 1], e, e));
      let sum = 0, cnt = 0, lo = Infinity;
      for (let c = 1; c < rec; c++) {
        const w = t[r0 + c], th = (w >> 8) & 255; if (!th) continue;
        const fr = base + (w & 255) * st, k = 1 + ((w >>> 16) & 15);
        sum += (fr + th * st * 0.5) * k; cnt += k; if (fr < lo) lo = fr;
      }
      out.push({ q, rec: t.subarray(r0, r0 + rec), lv, piv: cnt ? sum / cnt : base, lo: cnt ? lo : base });
    }
    return out;
  };

  // ---- what can be seen
  const tileAt = (b, q) => [(b.i * BLOCK + (q % BLOCK) + 0.5) * tm, (b.j * BLOCK + Math.floor(q / BLOCK) + 0.5) * tm];
  /** Distance to where tile q of block b can shade, or Infinity. */
  const tileGap = (m, b, q, lo, R = m.R) => {
    if (!m.land) return bm * Math.hypot(b.i + 0.5 - m.u, b.j + 0.5 - m.v);
    const [u, v] = tileAt(b, q);
    return along(m.B, u, v, lo, Math.max(lo, depthAt(m.B, u, v, m.land[0] - FOLLOW.below)), R, tm);
  };
  const blockGap = (m, b) => {
    if (!m.land) return bm * Math.hypot(b.i + 0.5 - m.u, b.j + 0.5 - m.v);
    const u = (b.i + 0.5) * bm, v = (b.j + 0.5) * bm;
    return along(m.B, u, v, depthAt(m.B, u, v, m.land[2] + 4), depthAt(m.B, u, v, m.land[0] - FOLLOW.below), m.R, bm * 0.75);
  };
  const look = (m) => {
    m.R = sight(eye, reach, viewNow(), FOLLOW.slack, o.home?.() ? 1 : core, FOLLOW.turn);
    m.land = land ? land.near(eye[0], eye[2], m.R.far + 60) : null;
    // With no trees anywhere near, nothing is in reach.
    if (land && !m.land) m.land = [eye[1] - 2, eye[1] - 2, eye[1]];
  };
  const moved = (m) => {
    const R = m.R; if (!R) return true;
    if (Math.hypot(eye[0] - R.eye[0], eye[1] - R.eye[1], eye[2] - R.eye[2]) > FOLLOW.slack * 0.5) return true;
    const V = viewNow();
    return !!V !== !!R.view || (!!V && (dot(V.f, R.view.f) < cos(FOLLOW.turn) || Math.abs(V.k - R.view.k) > 0.05));
  };

  const short = (m, g) => { full++; const l = Math.max(g, 10); m.lim = m.lim ? Math.min(m.lim, l) : l; };
  const blank = (b) => { b.g = new Uint32Array(h); b.top = new Float32Array(h); b.lo = new Float32Array(h); b.skip = new Uint8Array(h); b.slots = new Map(); b.held = new Map(); };
  /** Gives a block's tiles in reach slots. `sink(slot, tile)` stores one. Tiles out of reach wait in memory. */
  const place = (m, b, sink) => {
    if (!b.g) blank(b);
    for (const t of b.tiles) {
      if (b.g[t.q]) continue;
      const [u, v] = tileAt(b, t.q);
      b.top[t.q] = m.B.X[1] * u + m.B.Y[1] * v - m.B.Z[1] * t.piv; b.lo[t.q] = t.lo; b.held.set(t.q, t);
      const g = tileGap(m, b, t.q, t.lo);
      if (g === Infinity) { b.skip[t.q] = 1; culled++; continue; }
      if (!free.length) { b.skip[t.q] = 2; short(m, g); continue; }
      const s = free.pop(); b.slots.set(t.q, s); b.g[t.q] = s + 1; b.skip[t.q] = 0; sink(s, t);
    }
    b.tiles = null;
  };
  const putOne = (s, t) => {
    device.queue.writeBuffer(tab, (head + s * rec) * 4, t.rec);
    t.lv.forEach((lv, l) => { const e = cell >> l; device.queue.writeTexture({ texture: tex, mipLevel: l, origin: [(s % per) * e, Math.floor(s / per) * e] }, lv, { bytesPerRow: e }, [e, e]); });
  };
  /** Stores many tiles, [slot, tile] in rising order, with few uploads. */
  const putMany = (list) => {
    for (let a = 0, z; a < list.length; a = z) {
      const s0 = list[a][0];
      for (z = a + 1; z < list.length && list[z][0] === s0 + z - a; z++);
      const run = list.slice(a, z), recs = new Uint32Array(run.length * rec);
      run.forEach(([, t], k) => recs.set(t.rec, k * rec));
      device.queue.writeBuffer(tab, (head + s0 * rec) * 4, recs);
      // Whole rows go up together, partial rows one by one.
      for (let k = 0; k < run.length;) {
        const s = s0 + k, x0 = s % per, left = run.length - k;
        const R = x0 === 0 && left >= per ? Math.floor(left / per) : 1, C = R > 1 ? per : Math.min(left, per - x0);
        for (let l = 0; l < M.mips; l++) {
          const e = cell >> l, w = C * e, img = new Uint8Array(w * R * e);
          for (let q = 0; q < R * C; q++) { const lv = run[k + q][1].lv[l], x = (q % C) * e, y = Math.floor(q / C) * e; for (let r = 0; r < e; r++) img.set(lv.subarray(r * e, r * e + e), (y + r) * w + x); }
          device.queue.writeTexture({ texture: tex, mipLevel: l, origin: [x0 * e, Math.floor(s / per) * e] }, img, { bytesPerRow: w }, [w, R * e]);
        }
        k += R * C;
      }
    }
  };

  const busy = (m) => (m ? m.flying + m.queue.length : 0);
  const idle = () => { if (!busy(shown) && !busy(next)) for (const f of waiters.splice(0)) f(); };
  const drop = (m) => { if (!m) return; m.gone = true; m.queue = []; for (const b of m.live.values()) b.gone = true; };
  const release = (m, k, b) => { b.gone = true; m.live.delete(k); for (const s of b.slots?.values() ?? []) free.push(s); };
  const byNear = (m) => [...m.live.entries()].sort((a, c) => a[1].d - c[1].d);
  const settleOld = () => {
    if (!old) return;
    for (const b of old.live.values()) for (const s of b.slots.values()) free.push(s);
    old = null; share = 0;
  };
  /** Leaves tiles of the shown map in place for a crossfade, those in view and nearest first. */
  const keepOld = (room) => {
    const V = viewNow(), R = sight(eye, reach, V, 4, 0.15), list = [];
    for (const [k, b] of shown.live) {
      if (!b.g) { shown.live.delete(k); continue; }
      for (const q of b.slots.keys()) list.push([shown.land ? tileGap(shown, b, q, b.lo[q], R) : b.d, b, q]);
    }
    if (list.length > room) list.sort((a, c) => a[0] - c[0]);
    kept = 0;
    for (const [, b, q] of list) {
      if (kept < room) { kept++; continue; }
      free.push(b.slots.get(q)); b.slots.delete(q); b.g[q] = NONE;
    }
    if (!kept) return false;
    for (const b of shown.live.values()) for (let q = 0; q < h; q++) if (b.skip[q]) b.g[q] = NONE;
    old = shown; share = 1;
    device.queue.writeBuffer(tab, (tail + HEAD) * 4, grid(old, NONE));
    return true;
  };
  /** Replaces the shown map with `m`. */
  const swap = (m) => {
    settleOld(); drop(shown);
    const count = () => { let c = 0; for (const b of m.live.values()) for (const t of b.tiles ?? []) if (tileGap(m, b, t.q, t.lo) !== Infinity) c++; return c; };
    let need = count();
    // In dense woods hold less behind the eye, so that the outgoing map keeps what is in view.
    if (m.land && m.R.view && !o.home?.()) {
      const budget = pool * FOLLOW.fill;
      if (need > budget && core > FOLLOW.core) { while (need > budget && core > FOLLOW.core) { core = Math.max(FOLLOW.core, core - 0.2); look(m); need = count(); } }
      else if (need < budget * 0.5 && core < 1) core = Math.min(1, core * 1.5);
    }
    if (L.blends && !m.cut && weight > 0 && keepOld(pool - need)) free.sort((a, b) => b - a); else reset();
    shown = m; next = null; turns++;
    if (o.home?.() && dot(m.sun, basis(o.home()).Z) > cos(0.01)) aim = null;
    const list = [];
    for (const [, b] of byNear(m)) if (b.tiles) place(m, b, (s, t) => list.push([s, t]));
    list.sort((a, b) => a[0] - b[0]);
    putMany(list);
    publish();
  };
  const finish = (m) => {
    if (m !== next || busy(m)) return;
    took = clock() - m.t0; rested = clock();
    swap(m);
  };
  /** Makes room in the shown map for `want` tiles nearer than `g` by giving up tiles farther out. */
  const makeRoom = (want, g) => {
    if (free.length >= want) return;
    settleOld();
    if (free.length >= want) return;
    const out = [];
    for (const b of shown.live.values()) for (const q of b.slots?.keys() ?? []) { const d = tileGap(shown, b, q, b.lo[q]); if (d > g) out.push([d, b, q]); }
    out.sort((a, c) => c[0] - a[0]);
    for (const [d, b, q] of out) {
      if (free.length >= want) break;
      free.push(b.slots.get(q)); b.slots.delete(q); b.g[q] = 0; b.skip[q] = 2;
      if (d !== Infinity) short(shown, d);
    }
  };
  const pump = (m) => {
    while (m.flying < 2 && m.queue.length) {
      const b = m.queue.shift(); if (b.gone) continue;
      m.flying++;
      compose(m.sun, { origin: [b.i * BLOCK, b.j * BLOCK], grid: [BLOCK, BLOCK], slots: h })
        .then((data) => {
          if (b.gone || m.gone) return;
          b.tiles = unpack(data); loaded++;
          if (m === shown) {
            let want = 0; for (const t of b.tiles) if (!b.g?.[t.q] && tileGap(m, b, t.q, t.lo) !== Infinity) want++;
            makeRoom(want, b.d); place(m, b, putOne); publish();
          }
        }).catch((e) => { P.st.failed++; console.warn('plug dapple:', e?.message ?? e); })
        .finally(() => { m.flying--; pump(m); finish(m); idle(); });
    }
    idle();
  };
  /** Centres map m on the eye and brings what it holds in line with what can be seen. */
  const centre = (m, force) => {
    const [x, y, z] = eye, B = m.B;
    const u = (m.u = (B.X[0] * x + B.X[1] * y + B.X[2] * z) / bm), v = (m.v = (B.Y[0] * x + B.Y[1] * y + B.Y[2] * z) / bm);
    const i0 = Math.round(u - side / 2), j0 = Math.round(v - side / 2);
    const shift = force || !m.at || m.at[0] !== i0 * BLOCK || m.at[1] !== j0 * BLOCK;
    if (!shift && !(land && moved(m))) return false;
    m.at = [i0 * BLOCK, j0 * BLOCK];
    if (m === shown && shift) settleOld();
    look(m);
    const wide = m.land ? sight(eye, reach, m.R.view, FOLLOW.slack * 2, m.R.core, FOLLOW.turn) : null;
    if (shift && m.lim) { m.lim = 0; for (const b of m.live.values()) if (b.skip) for (let q = 0; q < h; q++) if (b.skip[q] === 2) b.skip[q] = 1; }
    for (const [k, b] of m.live) {
      if (b.i < i0 || b.j < j0 || b.i >= i0 + side || b.j >= j0 + side) { release(m, k, b); continue; }
      b.d = blockGap(m, b);
      if (m !== shown || !b.g || !m.land) continue;
      for (const [q, s] of b.slots) if (tileGap(m, b, q, b.lo[q], wide) === Infinity) { free.push(s); b.slots.delete(q); b.g[q] = 0; b.skip[q] = 1; }
      for (let q = 0; q < h; q++) if (b.skip[q] === 1 && tileGap(m, b, q, b.lo[q]) !== Infinity) (b.tiles ??= []).push(b.held.get(q));
    }
    if (m === shown) {
      const list = [];
      for (const [, b] of byNear(m)) if (b.tiles && b.g) { makeRoom(b.tiles.length, b.d); place(m, b, (s, t) => list.push([s, t])); }
      // A slot given up again within this pass keeps only its last tile.
      if (list.length) putMany([...new Map(list)].sort((x, y) => x[0] - y[0]));
    }
    for (let j = j0; j < j0 + side; j++) for (let i = i0; i < i0 + side; i++) {
      const k = `${i},${j}`;
      if (m.live.has(k)) continue;
      const b = { i, j, g: null }; b.d = blockGap(m, b);
      if (b.d === Infinity) continue;
      m.live.set(k, b); m.queue.push(b);
    }
    m.queue = m.queue.filter((b) => !b.gone).sort((a, b) => a.d - b.d);
    return true;
  };
  const liveSun = () => { const U = ctx.U, a = ctx.AT?.sun; return U && a !== undefined && Math.hypot(U[a], U[a + 1], U[a + 2]) > 0.5 ? [U[a], U[a + 1], U[a + 2]] : null; };

  /** Follows how the sun moves, to compose the next map a little ahead of it. */
  const track = (s, t) => {
    if (!prev || dot(prev, s) < cos(1)) { prev = [...s]; prevT = t; vel.fill(0); return; }
    const dt = t - prevT; if (dt < 250) return;
    for (let a = 0; a < 3; a++) vel[a] += ((s[a] - prev[a]) / dt - vel[a]) * 0.5;
    prev = [...s]; prevT = t;
  };
  const ahead = (s) => {
    const sp = Math.hypot(...vel); if (sp < 1e-9) return s;
    const k = Math.min(took * 1.5 + 300, ((FOLLOW.lead * stepDeg * Math.PI) / 180) / sp);
    return basis([s[0] + vel[0] * k, s[1] + vel[1] * k, s[2] + vel[2] * k]).Z;
  };

  const P = plugOf(app);
  P.add({
    name: 'dapple',
    update(x, z, y, now) {
      eye = [x, y, z];
      const t = clock(), dt = Math.min(100, Math.max(0, t - last)) / FOLLOW.blend; last = t;
      const home = o.home?.(), s = home ?? o.sun?.() ?? liveSun();
      const goal = home || !L.blends ? 1 : (o.weight?.() ?? 1), was = weight, fading = !!old;
      let dirty = false;
      if (s) {
        const want = basis(s).Z;
        track(want, t);
        const to = home && dot(want, shown.sun) > cos(0.01) ? null : want;
        if (!!to !== !!aim || (to && dot(to, aim) < 1 - 1e-10)) { aim = to; dirty = true; }
      }
      if (old) { share -= dt; if (now || share <= 0) settleOld(); }
      if (next && now) next.cut = true;
      let stale = false;
      if (goal <= 0) {
        // Nothing to show: hold still and compose nothing.
        drop(next); next = null; idle();
      } else {
        if (s) {
          const want = basis(s).Z, c = dot(want, shown.sun), limit = home ? cos(0.01) : step;
          if (c < jump || (c < limit && (!shown.at || weight <= 0))) {
            // Nothing worth holding on to.
            settleOld(); drop(next); next = null; drop(shown); shown = fresh(want); reset(); turns++;
            if (home) aim = null;
            centre(shown, true); publish(); pump(shown);
          } else if (c < limit) {
            if (next && dot(want, next.sun) < jump) { drop(next); next = null; }
            if (!next && (now || home || (!old && t - rested > took * FOLLOW.rest))) {
              next = fresh(now || home ? want : ahead(want)); next.cut = !!now; centre(next, true); if (!busy(next)) { drop(shown); settleOld(); reset(); shown = next; next = null; if (home) aim = null; publish(); } else pump(next);
            } else if (next && t - next.t0 > FOLLOW.patience) swap(next);
          } else if (next && home) { drop(next); next = null; }
        }
        if (centre(shown, false)) { publish(); pump(shown); }
        if (next && centre(next, false)) { pump(next); finish(next); }
        // Coming back from hiding waits for the map.
        stale = weight <= 0 && busy(shown) > 0;
      }
      weight = now ? goal : stale ? 0 : weight + Math.min(dt, Math.max(-dt, goal - weight));
      if (fading || dirty || weight !== was) header();
      return now && (busy(shown) || busy(next)) ? new Promise((f) => waiters.push(f)) : Promise.resolve();
    },
    pending: () => busy(shown) + busy(next),
    stats: () => ({ live: shown.live.size, loaded, turns, tiles: pool - free.length, full, culled, kept, mb: +((W * H * 1.33 + (tail + HEAD + head) * 4) / 1e6).toFixed(1), next: !!next, ms: Math.round(took), weight: +weight.toFixed(2), blend: +share.toFixed(2), lim: Math.round(shown.lim) }),
  });
  return { tex, tab, L, M: { ...M, origin: [0, 0], grid: [n, n], per, size: [W, H], live: tail } };
}
