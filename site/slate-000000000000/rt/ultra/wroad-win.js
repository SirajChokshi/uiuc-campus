// Keeps only a square of each map-sized road and walk grid on the GPU, moved along with the eye.
// Grids no larger than the square stay whole, as before. `?wroadwin=<metres>` sets the square's side for testing.
import { fl } from '../shade-gpu.js';
import { plugOf } from './plug.js';
import { sparse, sparseStats } from '../walkgrid-sparse.js';

const SIDE = 640; // metres; lookups reach about 150 m from the eye

const sideOf = (app) => +(app.Q?.get('wroadwin') ?? 0) || SIDE;
/** Whether a grid of w x h cells needs a window. */
export const needs = (app, w, h, cell, align = 4) => { const n = cells(app, cell, align); return w > n || h > n; };
const cells = (app, cell, align) => Math.ceil(sideOf(app) / cell / align) * align;

/**
 * One windowed grid. src holds `per` elements a cell. `at` is the byte offset of the window in the buffer,
 * `head` that of a vec4f naming the window's first cell.
 */
function pane(src, { x0, z0, cell, w, h, n, per, at, head }) {
  const C = src.constructor, out = new C(n * n * per), org = new Float32Array([1e7, 1e7, 0, 0]), kept = sparse(src, w, h, per);
  let ox = NaN, oz = NaN;
  return {
    n, out, kept,
    move(x, z, force) {
      const cx = Math.floor((x - x0) / cell), cz = Math.floor((z - z0) / cell), slack = n >> 3;
      if (!force && Math.abs(cx - n / 2 - ox) < slack && Math.abs(cz - n / 2 - oz) < slack) return false;
      ox = cx - (n >> 1); oz = cz - (n >> 1);
      out.fill(0);
      const a = Math.max(0, ox), b = Math.min(w, ox + n);
      const top = Math.max(0, oz);
      if (b > a) kept(a, top, b, Math.min(h, oz + n), out, n, ((top - oz) * n + a - ox) * per);
      org[0] = ox; org[1] = oz;
      return true;
    },
    send(d, buf, into, k) {
      if (into) { into[k] = org[0]; into[k + 1] = org[1]; } else d.queue.writeBuffer(buf, head, org);
      d.queue.writeBuffer(buf, at, out.buffer, out.byteOffset, out.byteLength);
    },
  };
}

function follow(app, name, panes, bytes) {
  let buf = null, moves = 0, last = null;
  const update = (x, z) => {
    last = [x, z];
    if (buf) for (const p of panes) if (p.move(x, z, false)) { p.send(app.device, buf); moves++; }
    return Promise.resolve();
  };
  plugOf(app).add({ name, update, pending: () => 0, stats: () => ({ moves, kb: Math.round(bytes / 1024), grids: { ...sparseStats } }) });
  return (b) => { buf = b; if (last) update(...last); };
}

const held = new WeakMap();
/** Takes a large frame lookup grid out of the plan rows before they go to the GPU. */
export function trim(app, P, rows) {
  const D = P.droad;
  if (!D || !P.field.tiles || rows.length / 4 !== D.mapAt + Math.ceil((D.gw * D.gh) / 4) || !needs(app, D.gw, D.gh, D.cell)) return rows;
  held.set(P, rows.slice(D.mapAt * 4, D.mapAt * 4 + D.gw * D.gh));
  return rows.slice(0, D.mapAt * 4);
}

const moved = new WeakMap();
const restorer = (kept, w, h) => () => { const out = new Float32Array(w * h); kept(0, 0, w, h, out, w, 0); return out; };

/** The whole frame lookup grid, whether or not trim() took it. */
export const gridOf = (P, rows) => held.get(P) ?? moved.get(P)?.() ?? (P.droad ? rows.subarray(P.droad.mapAt * 4) : null);

/** Window for the frame lookup grid taken out by trim(), or null. */
export function roadWindow(app, P) {
  const D = P.droad, F = P.field;
  if (!held.has(P) && !moved.has(P)) return null;
  const n = cells(app, D.cell, 4);
  let win = null, start = null;
  return {
    /** Appends the window to the plan buffer's contents. */
    extend(data) {
      const at = data.length / 4, out = new Float32Array(data.length + 4 + n * n);
      out.set(data); out[data.length] = out[data.length + 1] = 1e7;
      win = { at, n };
      const p = pane(gridOf(P), { x0: F.x0, z0: F.z0, cell: D.cell, w: D.gw, h: D.gh, n, per: 1, head: at * 16, at: (at + 1) * 16 });
      held.delete(P);
      moved.set(P, restorer(p.kept, D.gw, D.gh));
      start = follow(app, 'wroad', [p], out.byteLength - data.byteLength);
      return out;
    },
    get win() { return win; },
    start: (buf) => start(buf),
  };
}

export const roadFind = (D, W) => `fn droadFind(p: vec2f) -> i32 {
  let g = floor((p - roadF0) / ${fl(D.cell)}) - roadB[${W.at}u].xy;
  if (g.x < 0.0 || g.y < 0.0 || g.x >= ${fl(W.n)} || g.y >= ${fl(W.n)}) { return -1; }
  let i = u32(g.y) * ${W.n}u + u32(g.x);
  return i32(roadB[${W.at + 1}u + (i >> 2u)][i & 3u]) - 1;
}`;

/**
 * Lays out a windowed walk table: [origins][grid window][pits][trod window]. Returns the table to upload,
 * its description for the shader and `start(buffer)`, or null when the whole table is small enough.
 */
export function walkWindow(app, T, tab, trod, grid) {
  if (!T.trod || !T.wide || !(T.split || needs(app, T.gw, T.gh, grid) || needs(app, T.trod.w, T.trod.h, T.trod.cell, 16))) return null;
  // `split` tables, written past 4095 pits, give each cell a row of its own.
  const per = T.split ? 4 : 2;
  const all = new Float32Array(tab), ng = cells(app, grid, 4), nt = cells(app, T.trod.cell, 16);
  const gridAt = 1, pitAt = gridAt + (ng * ng * per) / 4, trodAt = pitAt + T.pits;
  const data = new ArrayBuffer((trodAt + (nt * nt) / 16) * 16), f = new Float32Array(data);
  f.set([1e7, 1e7, 1e7, 1e7]);
  f.set(all.subarray(T.pitAt * 4, (T.pitAt + T.pits) * 4), pitAt * 4);
  const g = pane(all.subarray(0, T.gw * T.gh * per), { x0: T.x0, z0: T.z0, cell: grid, w: T.gw, h: T.gh, n: ng, per, head: 0, at: gridAt * 16 });
  const t = pane(trod, { x0: T.trod.x0, z0: T.trod.z0, cell: T.trod.cell, w: T.trod.w, h: T.trod.h, n: nt, per: 1, head: 0, at: trodAt * 16 });
  const org = new Float32Array([1e7, 1e7, 1e7, 1e7]);
  const both = {
    move(x, z) { const a = g.move(x, z, false), b = t.move(x, z, false); return a || b; },
    send(d, buf) { g.send(d, buf, org, 0); t.send(d, buf, org, 2); d.queue.writeBuffer(buf, 0, org); },
  };
  const start = follow(app, 'wroad-walk', [both], data.byteLength);
  return { data, T: { ...T, pitAt, trodAt, win: { gridAt, ng, nt } }, start };
}

export const walkFns = (T, grid, wide) => {
  const { gridAt, ng, nt } = T.win, M = T.trod, k = wide ? '4096.0' : '256.0';
  return {
    place: `fn matWalkPlace(p: vec2f) -> vec2f {
  let g = floor((p - vec2f(${fl(T.x0)}, ${fl(T.z0)})) * ${fl(1 / grid)}) - matWalkT[0].xy;
  if (g.x < 0.0 || g.y < 0.0 || g.x >= ${fl(ng)} || g.y >= ${fl(ng)}) { return vec2f(9.0, 0.0); }
  let i = u32(g.y) * ${ng}u + u32(g.x);
  ${T.split ? `let row = matWalkT[${gridAt}u + i]; let c = row.xz;` : `let row = matWalkT[${gridAt}u + (i >> 1u)];
  let c = select(row.xy, row.zw, (i & 1u) != 0u);`}
  var d = 9.0;
  if (c.x > 0.5) {
    ${T.split ? 'let a = row.x; let b = row.y;' : `let a = floor(c.x / ${k}); let b = c.x - a * ${k};`}
    d = matWalkPit(p, a);
    if (b > 0.5) { d = min(d, matWalkPit(p, b)); }
  }
  return vec2f(d, c.y);
}`,
    trod: `fn matWalkTrodAt(c: vec2i) -> f32 {
  let i = u32(clamp(c.y, 0, ${nt - 1}) * ${nt} + clamp(c.x, 0, ${nt - 1}));
  return unpack4x8unorm(bitcast<u32>(matWalkT[${T.trodAt}u + (i >> 4u)][(i >> 2u) & 3u]))[i & 3u];
}
fn matWalkTrod(p: vec2f) -> f32 {
  let g = (p - vec2f(${fl(M.x0)}, ${fl(M.z0)})) * ${fl(1 / M.cell)} - 0.5 - matWalkT[0].zw;
  if (g.x < 0.0 || g.y < 0.0 || g.x >= ${fl(nt - 1)} || g.y >= ${fl(nt - 1)}) { return 0.0; }
  let c = vec2i(g); let f = fract(g);
  return mix(mix(matWalkTrodAt(c), matWalkTrodAt(c + vec2i(1, 0)), f.x), mix(matWalkTrodAt(c + vec2i(0, 1)), matWalkTrodAt(c + vec2i(1, 1)), f.x), f.y);
}`,
  };
};

/** Puts the windowed lookups into the walk shader. */
export function walkCode(code, T, grid) {
  const F = walkFns(T, grid, T.wide);
  const cut = (from, to, b) => { const i = code.indexOf(from), j = code.indexOf(to, i); if (i < 0 || j < 0) throw new Error('wroad: unfamiliar walk shader'); code = code.slice(0, i) + b + '\n' + code.slice(j); };
  cut('fn matWalkPlace(', '/** How trodden', F.place);
  cut('fn matWalkTrodAt(', 'fn matWalkSlab(', F.trod);
  return code;
}
