// District-wide road plan: the field and the stamp grid are held in windows that wrap around the eye.
import { fl } from '../shade-gpu.js';
import { grid, reachOf, sideFor, wrap, work, rangeOf } from './plug.js';
import { LIVE } from './merge-pack.js';

const BLOCK = 16, POOL = 96; // stamp grid cells per block side, stamps per block

/**
 * Lays out the resident tables after the plan's own. `cells` maps grid cell -> stamp ids over the whole grid,
 * `rows` holds three rows per stamp. Returns { data, X, tex, start(buf) }.
 */
export function windowed(app, d, src, P, { grid: G, gw, gh, cells, rows, lazy }) {
  const F = P.field, T = F.tiles, size = T.n * F.cell, reach = reachOf(app, 130);
  const K = Math.min(sideFor(reach, size), Math.max(T.nx, T.nz)), E = K * T.n;
  const sreach = Math.min(reachOf(app, 72), 72), bsize = BLOCK * G, KB = sideFor(sreach, bsize), GW = KB * BLOCK;
  const head = P.head ?? P.stampAt ?? src.length / 4, maskAt = head, gridAt = maskAt + K * K, stampAt = gridAt + GW * GW;
  const data = new Float32Array((stampAt + KB * KB * POOL * 3) * 4);
  data.set(src.subarray(0, head * 4));
  data.fill(-1e6, maskAt * 4, gridAt * 4); data.fill(-1, gridAt * 4, stampAt * 4);
  const tex = d.createTexture({ label: 'road.field', size: [E, E, 2], format: 'rgba8unorm', usage: 6 });
  // Tiles arrive after load. merge-pack.js would freeze an empty copy, and every road would read as lying at its curb.
  const view = tex.createView({ dimension: '2d-array' }); LIVE.add(view);
  const X = { grid: G, gw: GW, gh: GW, gridAt, stampAt, win: { K, E, size, maskAt, KB } };

  // Stamps of each block.
  const blocks = lazy ?? new Map();
  for (const [key, ids] of cells) {
    const q = key % gw, j = (key - q) / gw, b = `${Math.floor(q / BLOCK)}_${Math.floor(j / BLOCK)}`;
    let l = blocks.get(b); if (!l) blocks.set(b, (l = [])); l.push([q % BLOCK, j % BLOCK, ids]);
  }

  return {
    data, X, tex, view, bytes: E * E * 8,
    start(buf) {
      const send = (at, a) => d.queue.writeBuffer(buf, at * 16, a);
      grid(app, {
        name: 'road', x0: F.x0, z0: F.z0, size, nx: T.nx, nz: T.nz, reach, has: (i, j) => !!T.at[`${i}_${j}`],
        load: (i, j) => work(app, 'raw', { r: rangeOf(app, 'ultra/road/', T, `${i}_${j}`) }),
        put(i, j, r) {
          const a = wrap(i, K), b = wrap(j, K);
          d.queue.writeTexture({ texture: tex, origin: [a * T.n, b * T.n, 0] }, r.data, { bytesPerRow: T.n * 4, rowsPerImage: T.n }, [T.n, T.n, 2]);
          send(maskAt + b * K + a, Float32Array.of(i, j, 0, 0));
        },
        drop: (i, j) => send(maskAt + wrap(j, K) * K + wrap(i, K), Float32Array.of(-1e6, -1e6, 0, 0)),
      });
      const put = (i, j, on) => {
        const s = wrap(j, KB) * KB + wrap(i, KB), ids = new Float32Array(BLOCK * BLOCK * 4).fill(-1), pool = new Float32Array(POOL * 12), seen = new Map();
        if (on) for (const [q, r, l] of blocks.get(`${i}_${j}`)) {
          let e = 0;
          for (const id of l) {
            let k = seen.get(id);
            if (k === undefined) { if (seen.size >= POOL) continue; seen.set(id, (k = seen.size)); pool.set(rows.subarray(id * 12, id * 12 + 12), k * 12); }
            ids[(r * BLOCK + q) * 4 + e++] = s * POOL + k;
          }
        }
        if (on) send(stampAt + s * POOL * 3, pool.subarray(0, Math.max(12, seen.size * 12)));
        const a = wrap(i, KB) * BLOCK, b = wrap(j, KB) * BLOCK;
        for (let r = 0; r < BLOCK; r++) send(gridAt + (b + r) * GW + a, ids.subarray(r * BLOCK * 4, (r + 1) * BLOCK * 4));
      };
      grid(app, {
        name: 'stamps', x0: F.x0, z0: F.z0, size: bsize, nx: Math.ceil(gw / BLOCK), nz: Math.ceil(gh / BLOCK), reach: sreach, most: 64,
        has: (i, j) => blocks.has(`${i}_${j}`), load: async () => null, put: (i, j) => put(i, j, true), drop: (i, j) => put(i, j, false),
      });
    },
  };
}

/** Replacements for the lookups of road-wgsl.js. */
export function lookups(X, F) {
  const { K, E, size, maskAt } = X.win;
  return {
    field: `fn roadField(p: vec2f, l: i32) -> vec4f {
  let t = (p - roadF0) * ${fl(1 / F.cell)}; let w = t - floor(t / ${fl(E)}) * ${fl(E)};
  return textureSampleLevel(roadFld, shLin, clamp(w, vec2f(0.5), vec2f(${fl(E - 0.5)})) * ${fl(1 / E)}, l, 0.0);
}
fn roadIn(p: vec2f) -> bool {
  let c = floor((p - roadF0) / ${fl(size)}); let w = vec2u(c - floor(c / ${fl(K)}) * ${fl(K)});
  return all(roadB[${maskAt}u + min(w.y, ${K - 1}u) * ${K}u + min(w.x, ${K - 1}u)].xy == c);
}`,
    cell: `if (!roadIn(c.p)) { return; }
  let q = floor((c.p - roadF0) / ${fl(X.grid)});
  let qw = vec2u(q - floor(q / ${fl(X.gw)}) * ${fl(X.gw)});
  let ids = roadB[${X.gridAt}u + min(qw.y, ${X.gw - 1}u) * ${X.gw}u + min(qw.x, ${X.gw - 1}u)];`,
  };
}
