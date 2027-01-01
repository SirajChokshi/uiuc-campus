// Photographed interiors: half panoramas of authored rooms rendered from just inside their fronts by
// bake/shops-shoot.mjs, packed by bake/shops-views.mjs and projected onto a box fitted to each room by the shader.
/**
 * A panorama covers azimuth -90..90 degrees and elevation -el..el radians, seen from `eye` metres above the floor
 * at the middle of the front.
 */
export const PANO = { el: 1.15, eye: 1.6, w: 1024, h: 512, up: { w: 512, h: 256 } };
/** Radiance at full scale and the level each room's 60th percentile is brought to. */
export const ATLAS = { mips: 7, top: 2.4, level: 0.16 };
/** vec4 rows per interior and per window in the shader's table. */
export const SET_ROWS = 2, ROOM_ROWS = 8;
// Per window: [interior + 1, x of its middle, x scale, gain] [y offset, y scale, bay width, kind of posters].

const fr = Math.fround, fract = (x) => fr(x - Math.floor(x));
/** shHash on the CPU, in single precision. */
function hash3(x, y) {
  let a = fract(fr(fr(x) * fr(0.1031))), b = fract(fr(fr(y) * fr(0.1030))), c = fract(fr(fr(x) * fr(0.0973)));
  const d = fr(fr(fr(a * fr(b + fr(33.33))) + fr(b * fr(a + fr(33.33)))) + fr(c * fr(c + fr(33.33))));
  a = fr(a + d); b = fr(b + d); c = fr(c + d);
  return [fract(fr(fr(a + b) * c)), fract(fr(fr(a + c) * b)), fract(fr(fr(b + a) * a))];
}
const mix = (a, b, t) => a + (b - a) * t;

/** The table the shader reads: SET_ROWS per interior, then ROOM_ROWS per window. */
export function viewTables(src, sets = [], fit = null) {
  const count = src.length / 16, base = sets.length * SET_ROWS;
  const table = new Float32Array((base + count * ROOM_ROWS) * 4);
  sets.forEach((s, i) => table.set([...s.box, s.cell, ...s.mean, s.up ? 1 : 0], i * SET_ROWS * 4));
  for (let i = 0; i < count; i++) {
    const r = src.subarray(i * 16, i * 16 + 16), kind = r[3], seed = r[4], at = (base + i * ROOM_ROWS) * 4;
    const h = hash3(seed, 1.7), l = hash3(seed, 5.5), t = kind === 6 || kind === 7 || kind === 9 ? 0.6 + l[0] * 0.4 : 0.2 + l[0] * 0.6;
    const f = fit && sets.length ? fit.subarray(i * 8, i * 8 + 8) : new Float32Array(8);
    const s = sets[f[0] - 1];
    // Stand-in colour of the room where its picture is not drawn.
    const wall = s ? s.mean.map((v) => (v / ATLAS.level) * 0.4 * Math.min(1.2, f[3] * 1.6)) : [0.5, 0.48, 0.45].map((v) => v * mix(0.7, 1.1, h[1]));
    table.set(r, at);
    table.set([...wall, 0, ...[0, 1, 2].map((c) => mix([1, 0.78, 0.56][c], [1, 0.92, 0.84][c], t)), 0, ...f], at + 16);
  }
  return { table, base, count };
}


const hash = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); h ^= h >>> 13; h = Math.imul(h, 0x5bd1e995); return ((h ^ (h >>> 15)) >>> 0) / 4294967296; };
/**
 * Appends facade's window table (eight rows per style) to ours at row `end`, with four interiors picked for each
 * style in its last row: two for street level, two for upper floors.
 */
export function withFacade(table, end, F, pools, picks = null) {
  const n = F.length / 32, lines = Math.ceil((end * 4 + F.length) / 1024), out = new Float32Array(lines * 1024);
  out.set(table.subarray(0, end * 4)); out.set(F, end * 4);
  const two = (l, key, at) => { const a = Math.floor(hash(key) * l.length); out[at] = l[a]; out[at + 1] = l[(a + 1 + Math.floor(hash(key + '2') * (l.length - 1))) % l.length]; };
  for (let i = 0; i < n; i++) {
    const o = end * 4 + i * 32, room = out[o + 19], key = `${out[o + 27]}:${out[o + 18]}`;
    two(room < 1.5 ? pools.halls : pools.shops, key + 'a', o + 28);
    two(room === 1 ? pools.homes : pools.works, key + 'b', o + 30);
  }
  // Interiors chosen offline for each row, as runs of "count*abcd" with each character one interior.
  if (picks?.rows === n && typeof picks.runs === 'string') {
    let i = 0;
    for (const run of picks.runs.split(',')) {
      const [k, s] = run.split('*');
      for (let j = 0; j < +k && i < n; j++, i++) if (s?.length === 4) for (let q = 0; q < 4; q++) { const v = s.charCodeAt(q) - 48; if (v >= 1 && v <= end / SET_ROWS) out[end * 4 + i * 32 + 28 + q] = v; }
    }
  }
  return { table: out, lines, rows: n };
}
