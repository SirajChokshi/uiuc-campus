// The boot survey of a large map, stored by region (tools/cutover/scale/survey.mjs). Pure: read by the page and
// by the workers that choose the opening load.
//
// index.scale = {
//   v: 1,
//   file,                       ranges of deflated JSON
//   deps: [off, len],           { f: [file, ...], r: [file, off - previous off in file, len, n, ...materials, n, ...models, ...] }
//                               what every cell draws with, for planning reads in play
//   parts: [[off, len, x0, z0, x1, z1, reach, ...], ...]
//                               a region is needed wherever an eye lies within `reach` of one of its boxes
// }
// A region holds { cells: { key: { g, i | q, m } }, exact }. `q` packs instances by column.
// The page hands the inflated ranges on unread as `scene.parts` and `scene.deps`.

const I = 7;
/** Metres a later eye of the same opening may stand from the first ones. */
export const SLACK = 160;
/** Steps per unit of each packed instance column. */
export const STEPS = [1, 10, 10, 10, 100, 1000, 1000];

/** Whether any of `eyes` may need region `p`. */
export function wants(p, eyes, slack = SLACK) {
  for (let o = 2; o < p.length; o += 5) {
    const r = p[o + 4] + slack;
    for (const e of eyes) {
      const dx = Math.max(p[o] - e[0], 0, e[0] - p[o + 2]), dz = Math.max(p[o + 1] - e[2], 0, e[2] - p[o + 3]);
      if (dx * dx + dz * dz < r * r) return true;
    }
  }
  return false;
}

/** Instances packed by column, or null when packing would change a value. */
export function packInsts(a) {
  const n = a.length / I, q = [];
  for (let k = 0; k < I; k++) {
    const col = new Array(n), s = STEPS[k];
    let was = 0;
    for (let j = 0; j < n; j++) {
      const v = a[j * I + k], u = Math.round(v * s);
      if (u / s !== v || !Number.isSafeInteger(u)) return null;
      col[j] = u - was; was = u;
    }
    q.push(col);
  }
  return q;
}

export function unpackInsts(q) {
  const n = q[0].length, a = new Float64Array(n * I);
  for (let k = 0; k < I; k++) {
    const col = q[k], s = STEPS[k];
    let v = 0;
    for (let j = 0; j < n; j++) { v += col[j]; a[j * I + k] = v / s; }
  }
  return a;
}

const read = (b) => JSON.parse(new TextDecoder().decode(b));

/** Reads the regions handed on with `index` into its `cells` and `exact`. */
export function open(index) {
  if (!index.parts) return index;
  index.cells = { ...index.cells }; index.exact = { ...index.exact };
  for (const b of index.parts) {
    const R = read(b);
    for (const k in R.cells) {
      const c = R.cells[k];
      if (c.q) { c.i = unpackInsts(c.q); delete c.q; }
      index.cells[k] = c;
    }
    Object.assign(index.exact, R.exact);
  }
  index.parts = null;
  return index;
}

/** key -> { m, d } from the dependency table. */
export function depsOf(D) {
  const out = new Map(), r = D.r, last = D.f.map(() => 0);
  for (let o = 0; o < r.length;) {
    const f = r[o], off = (last[f] += r[o + 1]), len = r[o + 2], nm = r[o + 3];
    o += 4;
    const m = nm ? r.slice(o, o + nm) : null; o += nm;
    const nd = r[o++], d = nd ? r.slice(o, o + nd) : null; o += nd;
    out.set(`${D.f[f]}:${off}:${len}`, { m, d });
  }
  return out;
}

/** The scene as readers of dependencies see it: cells of regions left out carry those alone. */
export function withDeps(scene, index) {
  if (!index.deps) return scene;
  const deps = depsOf(read(index.deps));
  index.deps = null;
  return {
    ...scene,
    cells: scene.cells.map((c) => {
      const e = c.s ? null : deps.get(c.key);
      if (!e) return c;
      const s = { g: [] };
      if (e.m) s.m = e.m;
      // One row per model, in the layout of real instances.
      if (e.d) { s.i = new Float64Array(e.d.length * I); e.d.forEach((m, k) => { s.i[k * I] = m; }); }
      return { ...c, s };
    }),
  };
}

// ---- choosing faster

function boxOf(c) {
  if (c.ibox) return c.ibox;
  const a = c.s.i, b = [Infinity, Infinity, -Infinity, -Infinity];
  for (let i = 0; i < a.length; i += I) {
    const x = a[i + 1], z = a[i + 3];
    if (x < b[0]) b[0] = x; if (x > b[2]) b[2] = x; if (z < b[1]) b[1] = z; if (z > b[3]) b[3] = z;
  }
  return (c.ibox = b);
}

/** A number standing for a spot. Spots that share one are told apart by their coordinates. */
const hashOf = (base, x, y, z) => (Math.imul(Math.round(x * 10) | 0, 73856093) ^ Math.imul(Math.round(y * 10) | 0, 19349663) ^ Math.imul(Math.round(z * 10) | 0, 83492791) ^ Math.imul(base, 2654435761)) | 0;

/**
 * Instances grouped by layer and place, as lists [cell, i, ...], for every place some live cell uses. Lists and
 * their order are those of one pass over all cells.
 */
export function spotsFor(cells, open) {
  const want = new Set(), area = new Map();
  for (const c of open) {
    const a = c.s?.i;
    if (!a?.length) continue;
    const b = boxOf(c), u = area.get(c.modelBase);
    if (u) { u[0] = Math.min(u[0], b[0]); u[1] = Math.min(u[1], b[1]); u[2] = Math.max(u[2], b[2]); u[3] = Math.max(u[3], b[3]); } else area.set(c.modelBase, b.slice());
    for (let i = 0; i < a.length; i += I) want.add(hashOf(c.modelBase, a[i + 1], a[i + 2], a[i + 3]));
  }
  const out = [];
  if (!want.size) return out;
  const at = new Map();
  for (const c of cells) {
    const a = c.s?.i;
    if (!a?.length) continue;
    const u = area.get(c.modelBase), live = open.has(c);
    if (!u) continue;
    if (!live) { const b = boxOf(c); if (b[0] > u[2] || b[2] < u[0] || b[1] > u[3] || b[3] < u[1]) continue; }
    for (let i = 0; i < a.length; i += I) {
      const x = a[i + 1], y = a[i + 2], z = a[i + 3];
      if (!live && (x < u[0] || x > u[2] || z < u[1] || z > u[3])) continue;
      const h = hashOf(c.modelBase, x, y, z);
      if (!live && !want.has(h)) continue;
      let l = at.get(h), head = l;
      while (l) {
        const q = l[0].s.i, j = l[1];
        if (l[0].modelBase === c.modelBase && q[j + 1] === x && q[j + 2] === y && q[j + 3] === z) break;
        l = l.other;
      }
      if (!l) { l = [c, i]; l.live = live; if (head) l.other = head; at.set(h, l); out.push(l); }
      else { l.push(c, i); if (live) l.live = true; }
    }
  }
  return out.filter((l) => l.live);
}
