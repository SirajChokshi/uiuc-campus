// Where the sun reaches in the reflection grid (r-refl-src-world.js) once it has left its baked place.
// The walls of the resident tiles are laid out as heights every 2 m. One sweep away from the sun finds, for each
// of them, the height below which buildings hide it. The shader reads the result every 4 m and blends the
// visibility of four samples, so shadows are long and soft, with none of the blocks that probing cell by cell leaves.
// Nothing is computed or read while the sun stands where it was baked.

import { plugOf } from './plug.js';
import { GRID, N, CW, WORDS, KW, TOPQ, KEDGE, CARD, SLOT } from './r-refl-src-grid.js';

const FINE = 2, SUB = GRID.cell / FINE, FS = N * SUB;   // metres per height sample, samples per cell and per tile
const PX = 4, SIDE = GRID.tile / PX, DOWN = PX / FINE;  // the same for what the shader reads
const NONE = -1e4;
export const SHADE = {
  /** Metres from a building that its shadow is followed, and the half width of the soft edge per metre of that. */
  reach: 220, soft: 0.08, least: 1.5,
  /** Share of the sun a tree crown hides. */
  crown: 0.6,
  /** Cosine of the turn of the sun (1 degree) that renews the field. */
  turn: 0.99985,
  /** Sun response of open ground, gain on the mean response of walls, and how much of each stop between sun and
   * shade the graded bake keeps. Fitted to the baked ground of the district. */
  ground: 0.9, wall: 1.25, keep: 0.7,
};
/** Words per tile, kept after the cards in that tile's slot of the buffer: per sample the height of the shadow's edge (f32), then its half width in
 * 1/256 m and the visibility on the ground, 16 bits each. */
export const SHADE_WORDS = SIDE * SIDE * 2;

/** Heights of one tile: ground, the top of what stands on each sample, and the top of tree crowns, in world metres. */
export function heights(tab) {
  const F = new Float32Array(tab.buffer, tab.byteOffset, tab.length), n = FS * FS;
  const g = new Float32Array(n), top = new Float32Array(n).fill(NONE), leaf = new Float32Array(n).fill(NONE);
  const span = GRID.cell + 2 * GRID.reach, cols = GRID.cols, cw = GRID.cell / cols;
  for (let c = 0; c < N * N; c++) {
    const a = c * CW, cx = c % N, cz = (c / N) | 0, y = F[a];
    for (let k = 0; k < SUB * SUB; k++) g[(cz * SUB + ((k / SUB) | 0)) * FS + cx * SUB + (k % SUB)] = y;
    for (let d = 0; d < 4; d++) {
      const w0 = tab[a + 1 + d * 3]; if (!w0) continue;
      const w1 = tab[a + 2 + d * 3], w2 = tab[a + 3 + d * 3], to = w0 >>> 31 ? leaf : top, c0 = (w0 >>> 23) & 3, nc = ((w0 >>> 25) & 3) + 1;
      for (let q = c0; q < Math.min(cols, c0 + nc); q++) {
        const h = ((w2 >>> (q * 8)) & 255) * TOPQ; if (h < 2) continue;
        // A metre behind the wall, so that the sample lies inside the building.
        const dep = (((w1 >>> (q * 8)) & 255) / 255) * span - GRID.reach + 1;
        const along = d & 1 ? GRID.cell - dep : dep, across = (q + 0.5) * cw;
        const u = Math.min(FS - 1, Math.max(0, Math.floor((cx * GRID.cell + (d < 2 ? along : across)) / FINE)));
        const v = Math.min(FS - 1, Math.max(0, Math.floor((cz * GRID.cell + (d < 2 ? across : along)) / FINE)));
        const i = v * FS + u;
        if (y + h > to[i]) to[i] = y + h;
      }
    }
  }
  for (let a = WORDS; a + KW <= tab.length; a += KW) {
    const k0 = tab[a]; if (!k0) continue;
    const s = (GRID.tile + 2 * KEDGE) / 65535, x = (tab[a + 1] & 65535) * s - KEDGE, z = (tab[a + 1] >>> 16) * s - KEDGE;
    const m = (k0 & (1 << 26) ? 2 : 1) * CARD * 8, r = (((k0 >>> 18) & 15) + 1) * m * 0.35, h = F[a + 2] + (((k0 >>> 22) & 15) + 1) * m * 0.9;
    for (let v = Math.max(0, Math.floor((z - r) / FINE)); v <= Math.min(FS - 1, Math.floor((z + r) / FINE)); v++)
      for (let u = Math.max(0, Math.floor((x - r) / FINE)); u <= Math.min(FS - 1, Math.floor((x + r) / FINE)); u++) {
        const i = v * FS + u; if (Math.hypot((u + 0.5) * FINE - x, (v + 0.5) * FINE - z) <= r + 1 && h > leaf[i]) leaf[i] = h;
      }
  }
  return { g, top, leaf };
}

const smooth = (e, s, y) => { const x = Math.min(1, Math.max(0, (y - e + s) / (2 * s))); return x * x * (3 - 2 * x); };

/**
 * The field over a window of win x win tiles. Tiles are { i, j, s, H }; `out` is a Uint32Array in slot order.
 * A generator that yields now and then, so that the work can be spread over frames.
 */
export function* field(tiles, L, win, out) {
  const W = win * FS, n = W * W;
  const G = new Float32Array(n), T = new Float32Array(n).fill(NONE), C = new Float32Array(n).fill(NONE), has = new Uint8Array(n);
  let i0 = Infinity, j0 = Infinity;
  for (const t of tiles) { i0 = Math.min(i0, t.i); j0 = Math.min(j0, t.j); }
  tiles = tiles.filter((t) => t.i - i0 < win && t.j - j0 < win);
  for (const t of tiles) for (let v = 0; v < FS; v++) {
    const o = ((t.j - j0) * FS + v) * W + (t.i - i0) * FS, a = v * FS;
    G.set(t.H.g.subarray(a, a + FS), o); T.set(t.H.top.subarray(a, a + FS), o); C.set(t.H.leaf.subarray(a, a + FS), o); has.fill(1, o, o + FS);
  }
  yield;
  const hl = Math.hypot(L[0], L[2]) || 1, dx = L[0] / hl, dz = L[2] / hl, rise = Math.max(L[1], 0.03) / hl;
  // Walk away from the sun along its main axis. Each line of light carries the highest edge met so far.
  const ax = Math.abs(dx) >= Math.abs(dz), main = ax ? dx : dz, side = ax ? dz : dx;
  const slope = -side / Math.max(Math.abs(main), 1e-3), step = FINE / Math.max(Math.abs(main), 0.5), drop = rise * step;
  const pad = W + 2, lines = W + 2 * pad;
  const le = new Float32Array(lines).fill(NONE), la = new Float32Array(lines), lc = new Float32Array(lines).fill(NONE), ld = new Float32Array(lines);
  const E = new Float32Array(n), S = new Float32Array(n), V = new Float32Array(n);
  for (let k = 0; k < W; k++) {
    if (k % 16 === 15) yield;
    const a = main > 0 ? W - 1 - k : k, shift = Math.round(slope * k);
    for (let b = 0; b < W; b++) {
      const i = ax ? b * W + a : a * W + b, l = b - shift + pad, g = G[i];
      le[l] -= drop; la[l] += step; lc[l] -= drop; ld[l] += step;
      if (la[l] > SHADE.reach) le[l] = NONE;
      const s = SHADE.least + SHADE.soft * (le[l] > NONE ? la[l] : 20), e = Math.max(le[l], g - 2 * s);
      const c = lc[l] - g, crown = c > 0 && c < 30 && ld[l] < SHADE.reach ? Math.min(1, c / 4) * (1 - ld[l] / SHADE.reach) : 0;
      E[i] = e; S[i] = s; V[i] = Math.min(smooth(e, s, g), 1 - crown * SHADE.crown);
      if (T[i] > le[l]) { le[l] = T[i]; la[l] = 0; }
      if (C[i] > NONE && (C[i] > lc[l] || lc[l] < g)) { lc[l] = C[i]; ld[l] = 0; }
    }
  }
  yield;
  // Down to 4 m.
  const w = W / DOWN, e4 = new Float32Array(w * w), s4 = new Float32Array(w * w), v4 = new Float32Array(w * w), h4 = new Uint8Array(w * w);
  for (let v = 0; v < w; v++) for (let u = 0; u < w; u++) {
    const o = v * w + u, f = (v * W + u) * DOWN; if (!has[f]) continue;
    let e = 0, s = 0, vis = 0;
    for (let k = 0; k < DOWN * DOWN; k++) { const i = f + ((k / DOWN) | 0) * W + (k % DOWN); e += E[i]; s += S[i]; vis += V[i]; }
    e4[o] = e / (DOWN * DOWN); s4[o] = s / (DOWN * DOWN); v4[o] = vis / (DOWN * DOWN); h4[o] = 1;
  }
  yield;
  // One pass of smoothing over the visibility on the ground.
  const F = new Float32Array(out.buffer, out.byteOffset, out.length);
  for (const t of tiles) {
    yield;
    for (let v = 0; v < SIDE; v++) for (let u = 0; u < SIDE; u++) {
      const a = (t.i - i0) * SIDE + u, b = (t.j - j0) * SIDE + v, i = b * w + a;
      let vis = 0, sum = 0;
      for (let y = -1; y <= 1; y++) for (let x = -1; x <= 1; x++) {
        const p = a + x, q = b + y; if (p < 0 || q < 0 || p >= w || q >= w || !h4[q * w + p]) continue;
        const k = (2 - Math.abs(x)) * (2 - Math.abs(y)); vis += v4[q * w + p] * k; sum += k;
      }
      const o = (t.s * SIDE * SIDE + v * SIDE + u) * 2;
      F[o] = e4[i];
      out[o + 1] = (Math.min(65535, Math.round(s4[i] * 256)) | (Math.round((vis / sum) * 65535) << 16)) >>> 0;
    }
  }
}

const fl = (v) => { const s = String(+(+v).toFixed(6)); return /[.e]/.test(s) ? s : s + '.0'; };

const STRIDE = SLOT + SHADE_WORDS;

/** WGSL reading the field from reflB. `none` is returned outside the resident tiles. */
export const shadeWGSL = (none = 0.6) => /* wgsl */`/** How much of the sun reaches q, on the ground when low is set, from the field computed for the current sun. */
fn reflSunVis(q: vec3f, L: vec3f, low: bool) -> f32 {
  let g = q.xz * ${fl(1 / PX)} - 0.5; let b = vec2i(floor(g)); let w = g - floor(g);
  var vis = 0.0; var sum = 0.0;
  for (var k = 0; k < 4; k++) {
    let o = vec2i(k & 1, k >> 1); let c = b + o; let s = reflSlot(c >> vec2u(5u));
    if (s < 0) { continue; }
    if (reflGroundAt(s) < 0.5) { continue; }
    let l = c & vec2i(${SIDE - 1}); let i = s * ${STRIDE} + ${SLOT} + (l.y * ${SIDE} + l.x) * 2;
    let f = select(1.0 - w, w, o == vec2i(1)); let m = f.x * f.y + 1e-4;
    let e = bitcast<f32>(reflB[i]); let p = unpack2x16unorm(reflB[i + 1]); let h = max(p.x * ${fl(65535 / 256)}, 0.5);
    vis += select(smoothstep(e - h, e + h, q.y), p.y, low || p.x == 0.0) * m; sum += m;
  }
  return select(${fl(none)}, vis / max(sum, 1e-6), sum > 0.0);
}
`;

/**
 * Keeps the field in `table` in step with the sun and the resident tiles. `held` maps to the grid's { i, j, s },
 * `stream` returns its streamer and `sun` points toward the baked sun.
 */
export function shadeField(ctx, table, held, stream, win, sun) {
  const queue = ctx.device.queue, sl = Math.hypot(...sun), sun0 = sun.map((v) => v / sl);
  const tiles = new Map(), out = new Uint32Array(win * win * SHADE_WORDS);
  // What a tile shows for the few frames before its own field is ready: half the sun.
  const blank = new Uint32Array(SHADE_WORDS).fill(0x80000000);
  const send = (s, src, o = 0) => queue.writeBuffer(table, (s * STRIDE + SLOT) * 4, src, o, SHADE_WORDS);
  let was = null, job = null, aim = null, from = [], dirty = true, wait = 0, made = 0, ms = 0, spent = 0, live = false;

  // Tiles the grid let go.
  const prune = () => {
    if (tiles.size === held.size) return;
    const now = new Set(); for (const h of held.values()) now.add(h.s);
    for (const s of tiles.keys()) if (!now.has(s)) { tiles.delete(s); dirty = true; }
  };
  const start = (d) => { from = [...tiles.values()]; job = field(from, d, win, out); aim = d; dirty = false; spent = 0; };
  const run = (budget) => {
    const t0 = performance.now();
    let done = false;
    while (!(done = job.next().done) && performance.now() - t0 < budget);
    spent += performance.now() - t0;
    if (!done) return;
    prune();
    // A tile that left meanwhile may have given its slot to another.
    for (const t of from) if (tiles.get(t.s) === t) send(t.s, out, t.s * SHADE_WORDS);
    was = aim; job = null; ms = spent; wait = 10; made++;
  };
  // Whoever waits for the scenery, as a capture does, waits for its shadows too.
  plugOf(ctx.app).add({
    name: 'reflshade',
    update(x, z, y, now) {
      if (!now || !live) return Promise.resolve();
      return stream().update(x, z, y, false).then(() => {
        prune();
        if (!aim || !tiles.size) return;
        if (job) run(Infinity);
        if (dirty) { start(aim); run(Infinity); }
      });
    },
    pending: () => 0,
    stats: () => ({ made, ms: +ms.toFixed(1) }),
  });

  return {
    put(i, j, s, tab) {
      tiles.set(s, { i, j, s, H: heights(tab) }); dirty = true;
      if (was) { send(s, blank); wait = 0; }
    },
    /** Once a frame. */
    follow() {
      const { U, AT } = ctx; if (!U) return;
      const L = U.subarray(AT.sun, AT.sun + 3), light = U.subarray(AT.light, AT.light + 3);
      const l = Math.hypot(L[0], L[1], L[2]); if (!(l > 0.5)) return;
      const d = [L[0] / l, L[1] / l, L[2] / l], dot = (a) => a[0] * d[0] + a[1] * d[1] + a[2] * d[2];
      // Nothing is read at the baked sun, nor while the light is too faint to cast shadows.
      live = dot(sun0) < 0.9995 && Math.max(light[0], light[1], light[2]) >= 0.01;
      if (!live) return;
      prune();
      if (!tiles.size) return;
      const c = aim ? dot(aim) : -1;
      if (c < 0.995 || (!job && (dirty || c <= SHADE.turn) && wait-- <= 0)) start(d);
      // A jump is done at once; otherwise about a millisecond a frame.
      if (job) run(!was || dot(was) < 0.995 ? Infinity : 1);
    },
  };
}
