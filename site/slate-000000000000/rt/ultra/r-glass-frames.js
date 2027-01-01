// Table of the mullions and frames modelled over landmark windows. bake/r-glass-frames-gen.mjs writes it;
// r-glass-landmark.js appends it to shops' table at load.
//
// On disk (deflated i32 words): [MAGIC, planes, layouts, openings, bars, shared, rooms of shops' table], then
//   planes   [angle in 1e-5 rad, offset in mm]
//   layouts  [width, height, bar width across, bar width up, depth, colour r|g<<8|b<<16, bars across, bars up]
//   bars     (mm from the layout's corner + 1000) * 2, plus 1 for a minor bar; across then up, for each layout in turn
//   openings [plane, u in mm, v in mm, layout]
//   shared   [room, room it shares a window with]
// An opening's frame: u runs along (nz, -nx), v is world height, offset is dot(p.xz, (nx, nz)).

const MAGIC = 0x314c4752;
/** Most bars one record holds per axis, side of a hash cell in metres, and vec4 per record and per layout. */
export const MOST = 8, CELL = 2, REC = 2, LAY = 4;
/** Bars are kept in steps of 1 cm from 0.2 m before the corner, in 11 bits; the twelfth marks a minor bar. */
const Q = 0.01, LEAD = 0.2, NONE = 2047, MINOR = 2048;
const SPAN = NONE * Q - 2 * LEAD;

/** Cuts a long axis into stretches of at most MOST bars, each keeping the neighbour beyond its cut. */
function stretches(bars, lo, hi) {
  const out = [];
  let a = lo, i = 0;
  while (i < bars.length || a < hi) {
    let j = i, first = Math.max(0, i - 1);
    while (j < bars.length && j - first < MOST - 1 && bars[j] - a < SPAN) j++;
    let b = j < bars.length ? (j > i ? (bars[j - 1] + bars[j]) / 2 : Math.min(bars[j], a + SPAN)) : Math.min(hi, a + SPAN);
    if (b <= a + 0.01) { i = j + 1; continue; }
    const own = bars.slice(first, Math.min(bars.length, j + 1)).filter((x) => x > a - LEAD && x < a + SPAN + LEAD);
    out.push({ a, b, bars: own.slice(0, MOST) });
    a = b; i = j;
    if (a >= hi) break;
  }
  return out;
}

/** Every other bar inside a run of five or more, which gives way first when bars crowd together on screen. */
function minor(bars) {
  const m = new Set();
  if (bars.length >= 5) for (let i = 1; i < bars.length - 1; i += 2) m.add(bars[i]);
  return m;
}

/** list: [{ nx, nz, d, u0, u1, v0, v1, depth, wu, wv, bu, bv, col }]. Returns the words to store. */
export function encode(list, rooms = 0) {
  const planes = new Map(), layouts = new Map(), bars = [], opens = [], mm = (x) => Math.round(x * 1000), cm = (x) => Math.round(x * 100) * 10;
  const byte = (x) => Math.max(0, Math.min(255, Math.round(Math.sqrt(Math.max(0, x)) * 63) * 4));
  for (const f of list) {
    const pk = `${Math.round(Math.atan2(f.nz, f.nx) * 1e5)},${mm(f.d)}`;
    if (!planes.has(pk)) planes.set(pk, planes.size);
    const col = byte(f.col[0]) | (byte(f.col[1]) << 8) | (byte(f.col[2]) << 16);
    const mu = minor(f.bu), mv = minor(f.bv);
    const word = (x, a, m) => (cm(x - a) + 1000) * 2 + (m.has(x) ? 1 : 0);
    for (const U of stretches(f.bu, f.u0, f.u1)) for (const V of stretches(f.bv, f.v0, f.v1)) {
      const pos = [...U.bars.map((x) => word(x, U.a, mu)), ...V.bars.map((x) => word(x, V.a, mv))];
      const head = [cm(U.b - U.a), cm(V.b - V.a), cm(f.wu), cm(f.wv), cm(f.depth), col, U.bars.length, V.bars.length];
      const key = `${head}|${pos}`;
      let l = layouts.get(key);
      if (l === undefined) { l = { i: layouts.size, head }; layouts.set(key, l); bars.push(...pos); }
      opens.push(planes.get(pk), mm(U.a), mm(V.a), l.i);
    }
  }
  // Panes of one window that the glazing baker gave rooms of their own.
  const shared = [], taken = new Set();
  if (rooms) for (const f of list) {
    const R = (f.rooms ?? []).filter((i) => i < rooms && !taken.has(i));
    if (R.length < 2 || Math.max(f.u1 - f.u0, f.v1 - f.v0) > 8) continue;
    for (const i of R) taken.add(i);
    for (const i of R.slice(1)) shared.push(i, R[0]);
  }
  return Int32Array.from([MAGIC, planes.size, layouts.size, opens.length / 4, bars.length, shared.length / 2, rooms, ...[...planes.keys()].flatMap((k) => k.split(',').map(Number)), ...[...layouts.values()].flatMap((l) => l.head), ...bars, ...opens, ...shared]);
}

/** The same hash as rglCell in r-glass-landmark.js. */
export const cellHash = (x, y, z, mask) => ((Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(z, 83492791)) >>> 0) & mask;

const pair = (a, b) => a + b * 4096;

/**
 * Rows for the GPU: buckets [first, count, 0, 0], then the list of records four to a row, records and layouts.
 * Record: [nx, nz, offset, u0] [v0, width, height, layout row]. Layout: [bars across] [bars up] [r, g, b, widths and depth] [spacing across, up, share of minor bars across, up].
 * Indices are relative to the first row. Returns { rows, mask } or null.
 */
export function expand(buf) {
  const W = new Int32Array(buf);
  if (W[0] !== MAGIC) return null;
  const [, np, nl, no, nb, ns, rooms] = W;
  let at = 7;
  const P = W.subarray(at, (at += np * 2)), L = W.subarray(at, (at += nl * 8)), B = W.subarray(at, (at += nb)), O = W.subarray(at, (at += no * 4)), shared = W.slice(at, at + ns * 2);
  const lay = new Float32Array(nl * LAY * 4);
  for (let l = 0, k = 0; l < nl; l++) {
    const h = L.subarray(l * 8, l * 8 + 8), o = l * LAY * 4;
    for (let ax = 0; ax < 2; ax++) {
      const q = new Array(MOST).fill(NONE), n = h[6 + ax], x = [];
      let less = 0;
      for (let i = 0; i < n; i++) {
        const w = B[k++], at = ((w >> 1) - 1000) / 1000; x.push(at); less += w & 1;
        q[i] = Math.max(0, Math.min(NONE - 1, Math.round((at + LEAD) / Q))) + (w & 1) * MINOR;
      }
      lay[o + 12 + ax] = n > 1 ? Math.max(0.1, (x[n - 1] - x[0]) / (n - 1)) : n ? 6 : 1e4;
      lay[o + 14 + ax] = n ? less / n : 0;
      for (let i = 0; i < 4; i++) lay[o + ax * 4 + i] = pair(q[i * 2], q[i * 2 + 1]);
    }
    for (let c = 0; c < 3; c++) lay[o + 8 + c] = (((h[5] >> (c * 8)) & 255) / 255) ** 2;
    const b8 = (v) => Math.max(0, Math.min(255, Math.round(v)));
    lay[o + 11] = b8(h[2]) + b8(h[3]) * 256 + b8(h[4]) * 65536;
  }
  const rec = new Float32Array(no * REC * 4), cells = new Map();
  let size = 1024; while (size < no * 2) size *= 2;
  const mask = size - 1;
  for (let i = 0; i < no; i++) {
    const p = O[i * 4], ang = P[p * 2] / 1e5, nx = Math.cos(ang), nz = Math.sin(ang), d = P[p * 2 + 1] / 1000;
    const u0 = O[i * 4 + 1] / 1000, v0 = O[i * 4 + 2] / 1000, l = O[i * 4 + 3], w = L[l * 8] / 1000, h = L[l * 8 + 1] / 1000;
    rec.set([nx, nz, d, u0, v0, w, h, l], i * REC * 4);
    const seen = new Set(), n = Math.ceil(w / (CELL / 4)) + 1;
    for (let s = 0; s <= n; s++) {
      const u = u0 - 0.05 + ((w + 0.1) * s) / n;
      for (const e of [-0.08, 0.08]) {
        const x = Math.floor((nz * u + nx * (d + e)) / CELL), z = Math.floor((-nx * u + nz * (d + e)) / CELL);
        for (let y = Math.floor((v0 - 0.05) / CELL); y <= Math.floor((v0 + h + 0.05) / CELL); y++) seen.add(cellHash(x, y, z, mask));
      }
    }
    for (const c of seen) { const a = cells.get(c); if (a) a.push(i); else cells.set(c, [i]); }
  }
  let total = 0; for (const a of cells.values()) total += a.length;
  const listAt = size, recAt = listAt + Math.ceil(total / 4), layAt = recAt + no * REC;
  const rows = new Float32Array((layAt + nl * LAY) * 4);
  let k = 0;
  for (const [c, a] of cells) {
    rows[c * 4] = listAt * 4 + k; rows[c * 4 + 1] = a.length;
    for (const i of a) rows[listAt * 4 + k++] = recAt + i * REC;
  }
  for (let i = 0; i < no; i++) rec[i * 8 + 7] = layAt + rec[i * 8 + 7] * LAY;
  rows.set(rec, recAt * 4); rows.set(lay, layAt * 4);
  return { rows, mask, count: no, shared, rooms };
}
export const BAR = { Q, LEAD, NONE, MINOR };
