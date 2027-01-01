// Smaller resident geometry: vertices packed losslessly per cluster (geopack-codec.js) and 8-bit indices.
// The vertex shader restores the original 32 bytes bit for bit. ?geopack=0 keeps the plain layout.
import { HEAD, WIDE, layout, units } from './geopack-codec.js';
import { forecast } from './geopack-plan.js';

const DECL = 'var<storage, read> slVerts: array<SlV>;';
const FETCH = /slVerts\[e\.a\.x \+ \(vi & 1023u\)\]/g;

const field = (f) => `${[3, 6, 7].includes(f) ? 'gpDict' : 'gpPlain'}(at, b, gpWords[at + ${f}u], gpWords[at + ${f + 8}u])`;
const DECODE = /* wgsl */`var<storage, read> gpWords: array<u32>;
fn gpBits(at: u32, b0: u32, d: u32) -> u32 {
  let b = b0 + (d & 255u);
  let j = at + ${HEAD}u + (b >> 5u);
  let s = b & 31u;
  let x = (gpWords[j] >> s) | ((gpWords[j + 1u] << (31u - s)) << 1u);
  return extractBits(x, 0u, (d >> 8u) & 63u);
}
fn gpPlain(at: u32, b: u32, d: u32, base: u32) -> u32 { return base + (gpBits(at, b, d) << ((d >> 16u) & 31u)); }
fn gpDict(at: u32, b: u32, d: u32, base: u32) -> u32 {
  let x = gpBits(at, b, d);
  if ((d & 0x80000000u) != 0u) { return gpWords[at + base + x]; }
  return base + (x << ((d >> 16u) & 31u));
}
fn gpVert(at: u32, i: u32) -> SlV {
  let b = i * ((gpWords[at] >> 21u) & 511u);
  return SlV(vec4u(${[0, 1, 2, 3].map(field).join(', ')}), vec4u(${[4, 5, 6, 7].map(field).join(', ')}));
}`;

const swap = (s, a, b) => { if (!s.includes(a)) throw new Error(`geopack: anchor missing: ${a}`); return s.replace(a, () => b); };

export function geopackDraw(src) {
  const s = swap(src, DECL, DECODE).replace(FETCH, 'gpVert(e.a.x, vi & 1023u)');
  if (/\bslVerts\b/.test(s)) throw new Error('geopack: unknown vertex fetch');
  return s;
}

export function geopackCull(src) {
  let s = swap(src, 'fn srcAt(i: u32) -> u32 { return (src[i >> 1u] >> ((i & 1u) * 16u)) & 0xffffu; }', /* wgsl */`fn srcAt(f: u32, t: u32) -> u32 {
  let wide = f >> 31u;
  let i = (f & 0x7fffffffu) + (t << wide);
  return (src[i >> 2u] >> ((i & 3u) * 8u)) & (0xffu | (wide * 0xff00u));
}`);
  s = swap(s, 'let a = srcAt(e.first + t); let b = srcAt(e.first + t + 1u); let c = srcAt(e.first + t + 2u);', 'let a = srcAt(e.first, t); let b = srcAt(e.first, t + 1u); let c = srcAt(e.first, t + 2u);');
  s = swap(s, 'var lo = c.first ^ ', 'var lo = (c.first & 0x7fffffffu) ^ ');
  return swap(s, 'lo = c.first;', 'lo = c.first & 0x7fffffffu;');
}

const SPARE = 1.08; // over the forecast peak, for fragmentation and uneven loading
const SPLITS = 1.3; // ufast and texture banks split some clusters

/** Sets up packing for one renderer, or returns null when it is off. */
export function createGeopack(app) {
  if (app.Q?.get('geopack') === '0') return null;
  // Totals over every upload so far; `late` counts vertices packed on the main thread.
  const info = (app.geopack = { pieces: 0, rawMB: 0, packedMB: 0, late: 0 });
  let raw = 0, packed = 0;

  const Q = app.Q ?? new URLSearchParams(), num = (k, v) => (Q.has(k) && Q.get(k) !== '' ? +Q.get(k) : v);
  const path = app.world?.path ?? [], lead = num('lead', 4);
  // The loader looks up to 8 s ahead when loading is slow, so plan for that.
  const peak = !app.roam && path.length > 1 && app.layers?.length ? forecast(app.layers, path, app.world.ultra?.geopack ?? app.world.geopack ?? null, { lead: lead > 0 ? Math.max(8, lead) : 0, margin: num('margin', 16) }) : null;
  const mb = (b) => +(b / 1e6).toFixed(1);
  const room = peak && peak.verts > 0 ? { verts: peak.verts * SPARE, idx: peak.idx * SPARE, clusters: peak.clusters * SPLITS } : null;
  if (room) Object.assign(info, { peakMB: mb(peak.verts * 32 + peak.idx * 4), roomMB: mb(room.verts * 32 + room.idx * 4), known: +peak.exact.toFixed(2) });

  return {
    draw: geopackDraw, cull: geopackCull,
    /** Arguments for `new Arena`: the route's packed peak with some spare, or a share of the plain estimate. */
    size(name, [n, max]) {
      if (!room) return [name === 'clusters' ? n : Math.ceil(n * (name === 'verts' ? 0.6 : 0.5)), max];
      return [Math.min(max, Math.max(name === 'clusters' ? 4096 : 1 << 16, Math.ceil(room[name]))), max];
    },
    /** Plans one upload. nV counts 32-byte units and nW 4-byte words, as the renderer's arenas do. */
    plan(piece, pre) {
      const g = pre && piece.geopack === pre ? pre : layout(piece, pre);
      raw += piece.vert.bytes + piece.index.count * 2; packed += g.words.byteLength + g.idx.byteLength;
      info.pieces++; info.late += g.fresh; info.rawMB = +(raw / 1e6).toFixed(1); info.packedMB = +(packed / 1e6).toFixed(1);
      return {
        nV: units(g), nW: g.idx.length,
        write(verts, va, idx, ia, rec) {
          verts.write(va, g.words); idx.write(ia, g.idx);
          for (let i = 0; i < g.rec.length / 2; i++) {
            const f = g.rec[i * 2];
            rec[i * 16 + 4] = ((ia * 4 + (f & 0x7fffffff)) | (f & WIDE)) >>> 0;
            rec[i * 16 + 6] = va * 8 + g.rec[i * 2 + 1];
          }
        },
      };
    },
  };
}
