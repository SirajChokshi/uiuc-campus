
import { WIDE, layout, units } from './geopack-codec.js';
import { aheadPlan } from './big-cells-plan.js';
import { relaySource } from './geopack-codec.js';
import { DECODE } from './mxvpack-wgsl.js';
import { SHARE } from './mxvpack.js';
import { forecast } from './geopack-plan.js';

const DECL = 'var<storage, read> slVerts: array<SlV>;';
const FETCH = /slVerts\[e\.a\.x \+ \(vi & 1023u\)\]/g;

const swap = (s, a, b) => { if (!s.includes(a)) throw new Error(`geopack: anchor missing: ${a}`); return s.replace(a, () => b); };

export function geopackDraw(src) {
  const s = swap(src, DECL, DECODE).replace(FETCH, 'gpVert(e.a.x, vi & 1023u)');
  if (/\bslVerts\b/.test(s)) throw new Error('geopack: unknown vertex fetch');
  return s;
}

export function geopackCull(src) {
  let s = swap(src, 'fn srcAt(i: u32) -> u32 { return (src[i >> 1u] >> ((i & 1u) * 16u)) & 0xffffu; }',  `fn srcAt(f: u32, t: u32) -> u32 {
  let wide = f >> 31u;
  let i = (f & 0x7fffffffu) + (t << wide);
  return (src[i >> 2u] >> ((i & 3u) * 8u)) & (0xffu | (wide * 0xff00u));
}`);
  s = swap(s, 'let a = srcAt(e.first + t); let b = srcAt(e.first + t + 1u); let c = srcAt(e.first + t + 2u);', 'let a = srcAt(e.first, t); let b = srcAt(e.first, t + 1u); let c = srcAt(e.first, t + 2u);');
  s = swap(s, 'var lo = c.first ^ ', 'var lo = (c.first & 0x7fffffffu) ^ ');
  return swap(s, 'lo = c.first;', 'lo = c.first & 0x7fffffffu;');
}

const SPARE = 1.08;
const SPLITS = 1.3;

export function createGeopack(app) {
  if (app.Q?.get('geopack') === '0') return null;
  const info = (app.geopack = { pieces: 0, rawMB: 0, packedMB: 0, late: 0, freed: 0, freedAll: 0 });
  let raw = 0, packed = 0;
  const held = new Map();
  let arena = null;
  const follow = (A) => {
    arena = A;
    const release = A.release;
    A.release = function (at, n) { const s = held.get(at); if (s !== undefined) { held.delete(at); info.freed -= s; } return release.call(this, at, n); };
  };

  const Q = app.Q ?? new URLSearchParams(), num = (k, v) => (Q.has(k) && Q.get(k) !== '' ? +Q.get(k) : v);
  const path = app.world?.path ?? [], lead = num('lead', 4);
  const peak = !app.roam && path.length > 1 && app.layers?.length ? forecast(app.layers, path, app.world.ultra?.geopack ?? app.world.geopack ?? null, { lead: lead > 0 ? Math.max(8, lead) : 0, margin: num('margin', 16) }) : null;
  const mb = (b) => +(b / 1e6).toFixed(1);
  const room = peak && peak.verts > 0 ? { verts: peak.verts * SPARE, idx: peak.idx * SPARE, clusters: peak.clusters * SPLITS } : null;
  if (room) Object.assign(info, { peakMB: mb(peak.verts * 32 + peak.idx * 4), roomMB: mb(room.verts * 32 + room.idx * 4), known: +peak.exact.toFixed(2) });

  return {
    draw: geopackDraw, cull: geopackCull,
    first: (n) => Math.max(Math.min(n, 1 << 16), Math.ceil(n * SHARE)),
    size(name, [n, max]) {
      if (!room) return [name === 'clusters' ? n : Math.ceil(n * (name === 'verts' ? 0.6 * SHARE : 0.5)), max];
      return [Math.min(max, Math.max(name === 'clusters' ? 4096 : 1 << 16, Math.ceil(room[name]))), max];
    },
    plan(piece, pre) {
      const g = pre && piece.geopack === pre ? pre : layout(piece, pre);
      raw += piece.vert.bytes + piece.index.count * 2; packed += g.words.byteLength + g.idx.byteLength;
      info.pieces++; info.late += g.fresh; info.rawMB = +(raw / 1e6).toFixed(1); info.packedMB = +(packed / 1e6).toFixed(1);
      return {
        nV: units(g), nW: g.idx.length,
        reorder(recs, order) {
          const i8 = new Uint8Array(g.idx.buffer, g.idx.byteOffset, g.idx.byteLength), i16 = new Uint16Array(g.idx.buffer, g.idx.byteOffset, g.idx.byteLength >> 1);
          const was = new Uint16Array(order.length * 3);
          let k = 0;
          for (let r = 0; r < recs.length; r += 3) {
            const f = g.rec[recs[r] * 2], a = recs[r + 1], n = recs[r + 2], wide = f >>> 31, at = wide ? (f & 0x7fffffff) >> 1 : f, I = wide ? i16 : i8;
            for (let t = 0; t < (n - a) * 3; t++) was[k * 3 + t] = I[at + a * 3 + t];
            for (let t = a; t < n; t++) {
              const from = (k + order[k + t - a] - a) * 3, to = at + t * 3;
              for (let c = 0; c < 3; c++) I[to + c] = was[from + c];
            }
            k += n - a;
          }
          return () => {
            let q = 0;
            for (let r = 0; r < recs.length; r += 3) {
              const f = g.rec[recs[r] * 2], a = recs[r + 1], n = recs[r + 2], wide = f >>> 31, at = wide ? (f & 0x7fffffff) >> 1 : f, I = wide ? i16 : i8;
              for (let t = 0; t < (n - a) * 3; t++) I[at + a * 3 + t] = was[q++];
            }
          };
        },
        write(verts, va, idx, ia, rec) {
          verts.write(va, g.words); idx.write(ia, g.idx);
          const s = (pre?.saved ?? 0) || 0;
          if (s) { if (arena !== verts) follow(verts); held.set(va, s); info.freed += s; info.freedAll += s; }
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

const wholeGeopack = createGeopack;
createGeopack = (...a) => { const g = wholeGeopack(...a); if (g) g.plan = aheadPlan(g.plan, relaySource); return g; };
