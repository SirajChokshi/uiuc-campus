// Keeps paving of other lists over the ground paving under it.
//
// Landmark paving, cast slabs, manhole covers and pavers are drawn in lists of walls, props and grass. Here they are
// moved to the end of their own cluster, so that every cluster keeps its index, band and tags. Culling gathers them at
// the end of their list, and a twin of the same pipeline draws them with the lead of ground paving. Walls and props
// keep their depth, and they keep the list's own draw arguments, by which others tell that the list draws.

import { BINS, BIN0, G, counters } from './render-cull.js';
import { MAXG, SLOTS, argWords } from './ultra/ufast-plan.js';
import { ABOVE, FOOT, LAID, LANDMARK, LEAST, LOW, facesUp, namedHeights, squareOf } from './steady-paving-ahead.js';
import { feetAt, localFeet } from './steady-paving-ground.js';

export { ABOVE, LAID, LANDMARK, LEAST, LEVEL, LOW, concretePaving, facesUp, fromGround, heroPaving, mixedPaving } from './steady-paving-ahead.js';

/** Cluster info bit of a cluster that holds paving. */
export const MARK = 128;
/** The top byte of a cluster's extent counts the paving triangles at its end. 0 with MARK is all of them. */
export const SHIFT = 24;
/** Whether triangle `tri` of the cluster record at `t` is paving. */
export const pavedIn = (cu, t, tri) => !!(cu[t + 13] & MARK) && (!(cu[t + 14] >>> SHIFT) || tri >= cu[t + 5] / 3 - (cu[t + 14] >>> SHIFT));
const NBIN = BINS.reduce((a, b) => a + b, 0);

/** Moves the paving of clusters to their end while a piece uploads, and puts it back. Its buffers serve one piece
 * after another and hold no piece afterwards. Clusters that the decode worker sorted ahead are read from their end. */
export function heroSorter() {
  let index = new Uint32Array(1024), mats = new Int32Array(256), counts = new Uint16Array(256), rows = new Uint8Array(256), kept = 0;
  const tail = new Uint32Array(384), yes = new Uint8Array(128), moved = [], order = [], out = { mat: mats, count: counts, moved: false, order, recs: [] };
  let matBase = 0, of = null, list = null, ground = null, over = null, foot = NaN, raisedTop = -Infinity, si = null, su = null, sf = null, sv = null, vf = null, runs = null;
  let high = null, raised = false, cur = null, raisedRows = null, ahead = null, orig = null, aheadSu = null, kinds = null, feet = null, nextPre = null, nextSu = null, nextMap = null, nextWas = null, water = null;
  const footOf = () => {
    if (foot === foot) return foot;
    foot = Infinity;
    for (let o = 0; o < su.length; o += 12) {
      if (su[o + 7] !== 0) continue;
      const b = su[o + 6];
      for (let i = su[o + 4], e = i + su[o + 5]; i < e; i++) { const y = vf[(b + si[i]) * 8 + 1]; if (y < foot) foot = y; }
    }
    return foot;
  };
  /** Heights of the named paving of this piece, for faces of other names that lie on it. */
  const raisedAt = (x, z) => {
    if (!high) {
      if (ahead?.named) { high = new Map(); for (let k = 0; k < ahead.named.length; k += 2) high.set(ahead.named[k], ahead.named[k + 1]); }
      else high = namedHeights(cur, matBase, raisedRows);
    }
    return high.get(squareOf(Math.floor(x / 4), Math.floor(z / 4))) ?? NaN;
  };
  const paved = (p, q, r, kind) => {
    const y = (vf[p + 1] + vf[q + 1] + vf[r + 1]) / 3, x = (vf[p] + vf[q] + vf[r]) / 3, z = (vf[p + 2] + vf[q + 2] + vf[r + 2]) / 3;
    const g = ground ? ground(x, z) : NaN;
    if (g === g) {
      if (y < g + ABOVE) return true;
    } else {
      const l = kind === LOW && ground ? (feet ??= feetAt(ahead?.feet ?? localFeet(cur)))(x, z) : NaN;
      if (y < (l > footOf() ? l : footOf()) + FOOT[kind]) return true;
    }
    return kind === LANDMARK && raised && y < raisedTop + 0.1 && y < raisedAt(x, z) + 0.1;
  };
  const keep = (f, n, rec, first) => {
    out.recs.push(rec, first, first + n / 3);
    if (kept + n > index.length) { const x = new Uint32Array(Math.max(kept + n, index.length * 2)); x.set(index.subarray(0, kept)); index = x; }
    for (let i = 0; i < n; i++) index[kept + i] = si[f + i];
    moved.push(f, n);
    kept += n;
    out.moved = true;
  };
  /** The material that was first in cluster `c` before the worker sorted it. */
  const firstOf = (c, f, n, b) => {
    const k = orig ? orig[c] : c, m = sv[(b + si[f]) * 16 + 14];
    if (ahead.at[k] === ahead.at[k + 1]) return m;
    if (n === aheadSu[k * 12 + 5] - (aheadSu[k * 12 + 5] % 3)) return ahead.order[ahead.at[k]];
    const a = ahead.at[k], e = ahead.at[k + 1];
    if (ahead.order[a] === m) return m;
    let best = e, prev = -1;
    for (let i = f; i < f + n; i += 3) {
      const v = sv[(b + si[i]) * 16 + 14];
      if (v === prev) continue;
      prev = v;
      for (let j = a; j < best; j++) if (ahead.order[j] === v) { best = j; break; }
      if (best === a) break;
    }
    return best < e ? ahead.order[best] : m;
  };
  const aheadOf = (c) => {
    if (!ahead) return -1;
    const k = orig ? orig[c] : c;
    return ahead.tail[k * 2] < 0 ? -1 : k;
  };
  return {
    out,
    /** Water that keeps the lead off what lies under it. */
    wet(map) { water = map; },
    /** What the worker sorted of the next piece. */
    next(pre, preSu, map, was) { nextPre = pre; nextSu = preSu; nextMap = map; nextWas = was; },
    /** `of` is the kind of each material, `list` the list it draws in and `named` the named paving of landmarks.
     * `pre` is what the worker sorted, `preSu` its clusters, `map` the worker's cluster of each and `was` its kinds. */
    begin(p, base, kinds0, lists, height, named, ceilingAt = null, pre = nextPre, preSu = nextSu, map = nextMap, was = nextWas) {
      const { buf, cluster: K } = p;
      nextPre = nextSu = nextMap = nextWas = null;
      cur = p; matBase = base; of = kinds0; list = lists; ground = height; over = ceilingAt; raisedRows = named; raisedTop = -Infinity; raised = false; high = null; feet = null;
      ahead = pre; aheadSu = preSu; orig = map; kinds = was; foot = pre ? pre.foot : NaN;
      si = new Uint32Array(buf, p.index.off, p.index.count); su = new Uint32Array(buf, K.off, K.count * 12); sf = new Float32Array(buf, K.off, K.count * 12);
      sv = new Uint16Array(buf, p.vert.off, p.vert.count * 16); vf = new Float32Array(buf, p.vert.off, p.vert.count * 8);
      runs = p.runs?.[0] === K.count ? p.runs : null;
      if (rows.length < K.count) rows = new Uint8Array(K.count * 2);
      let any = false;
      for (let c = 0; c < K.count; c++) {
        const o = c * 12, f = su[o + 4], n = su[o + 5], b = su[o + 6];
        rows[c] = 0;
        if (su[o + 7] !== 0 || n < 3) continue;
        const a = aheadOf(c);
        if (a >= 0) {
          if (!ahead.tail[a * 2]) continue;
          rows[c] = 5;
          any = true;
          if (ahead.tail[a * 2 + 1] && named[base + sv[(b + si[f + n - (n % 3) - 3]) * 16 + 14]]) { raised = true; raisedTop = Math.max(raisedTop, sf[o + 1] + sf[o + 3]); }
          else if (ahead.tail[a * 2 + 1] && !raised) {
            for (let j = ahead.at[a]; j < ahead.at[a + 1]; j++) if (named[base + ahead.order[j]]) { raised = true; break; }
          }
          if (raised && ahead.tail[a * 2 + 1]) raisedTop = Math.max(raisedTop, sf[o + 1] + sf[o + 3]);
          continue;
        }
        const l = list[base + sv[(b + si[f]) * 16 + 14]];
        if (l < 0) continue;
        let k = 0, all = true, named2 = false;
        if (runs) {
          for (let r = runs[c + 1], e = runs[c + 2]; r < e; r += 2) {
            const m = base + runs[r], v = of[m];
            if (v !== LAID || list[m] !== l) all = false;
            if (v === LAID) { k = 2; if (named[m]) named2 = true; }
            else if (v && k !== 2) k = 1;
          }
        } else {
          let prev = -1;
          for (let i = f; i < f + n; i += 3) {
            const m = base + sv[(b + si[i]) * 16 + 14];
            if (m === prev) continue;
            prev = m;
            const v = of[m];
            if (v !== LAID || list[m] !== l) all = false;
            if (v === LAID) { k = 2; if (named[m]) named2 = true; }
            else if (v && k !== 2) k = 1;
          }
        }
        if (named2) { raised = true; raisedTop = Math.max(raisedTop, sf[o + 1] + sf[o + 3]); }
        if (all && k) k = 4;
        rows[c] = k;
        if (k) any = true;
      }
      return any;
    },
    records(n) {
      if (mats.length < n) { mats = new Int32Array(n * 2); counts = new Uint16Array(n * 2); }
      counts.fill(0, 0, n);
      out.mat = mats; out.count = counts; out.moved = false;
    },
    /** Sorts the `n` indices at `f` of cluster `c`, which are record `rec`. */
    sort(c, f, n, b, rec) {
      const k = rows[c], row = matBase + (k === 5 ? firstOf(c, f, n, b) : sv[(b + si[f]) * 16 + 14]), l = list[row];
      mats[rec] = row;
      if (!k) return;
      const wet = !!water && water.near(sf[c * 12], sf[c * 12 + 2], sf[c * 12 + 3]);
      if (k === 4 && !wet) { counts[rec] = n / 3; return; }
      const tris = n / 3;
      let start = 0;
      if (k === 5) {
        const a = aheadOf(c), laid = ahead.tail[a * 2 + 1];
        if (l < 0) return;
        const unsplit = n === aheadSu[a * 12 + 5] - (aheadSu[a * 12 + 5] % 3);
        if (unsplit) start = tris - ahead.tail[a * 2];
        const low = ahead.low[a];
        if (!laid && low > raisedTop + 0.1 && over && low > over(sf[c * 12], sf[c * 12 + 2], sf[c * 12 + 3]) + ABOVE) return;
        if (!wet && unsplit && laid === tris && of[row] === LAID && ahead.at[a] === ahead.at[a + 1]) { counts[rec] = tris; return; }
        if (!unsplit) {
          start = tris;
          while (start > 0) {
            const i = f + (start - 1) * 3, v = kinds[matBase + sv[(b + si[i]) * 16 + 14]];
            if (!v || (v !== LAID && !facesUp(vf, si, i, b))) break;
            start--;
          }
        }
      } else if (k === 1) {
        const low = sf[c * 12 + 1] - sf[c * 12 + 3];
        if (low > raisedTop + 0.1 && over && low > over(sf[c * 12], sf[c * 12 + 2], sf[c * 12 + 3]) + ABOVE) return;
      }
      let up = 0, area = 0, first = -1;
      if (k === 5 && over) {
        const ceiling = Math.max(over(sf[c * 12], sf[c * 12 + 2], sf[c * 12 + 3]) + ABOVE, raisedTop + 0.1);
        if (ceiling < Infinity) while (start < tris) {
          const i = f + start * 3, p = (b + si[i]) * 8;
          if (kinds[matBase + sv[p * 2 + 14]] === LAID || (vf[p + 1] + vf[(b + si[i + 1]) * 8 + 1] + vf[(b + si[i + 2]) * 8 + 1]) / 3 < ceiling) break;
          start++;
        }
      }
      for (let t = start; t < tris; t++) {
        const i = f + t * 3, p = (b + si[i]) * 8, m = matBase + sv[p * 2 + 14], kind = of[m];
        yes[t] = 0;
        if (!kind || list[m] !== l) continue;
        const q = (b + si[i + 1]) * 8, r = (b + si[i + 2]) * 8;
        if (wet && water.over(vf, p, q, r)) continue;
        if (kind === LAID) { yes[t] = 1; up++; area = LEAST; if (first < 0) first = t; continue; }
        const ux = vf[q] - vf[p], uz = vf[q + 2] - vf[p + 2], vx = vf[r] - vf[p], vz = vf[r + 2] - vf[p + 2], w = uz * vx - ux * vz;
        if (w <= 0) continue;
        if (k !== 5) {
          const uy = vf[q + 1] - vf[p + 1], vy = vf[r + 1] - vf[p + 1], h = uy * vz - uz * vy, j = ux * vy - uy * vx;
          if (w * w <= 0.64 * (h * h + w * w + j * j)) continue;
        }
        if (!paved(p, q, r, kind)) continue;
        yes[t] = 1; up++; area += 0.5 * w;
        if (first < 0) first = t;
      }
      if (!up) return;
      if (up < tris) {
        if (area < LEAST) return;
        if (tris - first > up) {
          keep(f + first * 3, (tris - first) * 3, rec, first);
          let w = f + first * 3, t = 0;
          for (let i = first; i < tris; i++) if (!yes[i]) order.push(i);
          for (let i = first; i < tris; i++) if (yes[i]) order.push(i);
          for (let i = first; i < tris; i++) {
            const e = f + i * 3;
            if (yes[i]) { tail[t++] = si[e]; tail[t++] = si[e + 1]; tail[t++] = si[e + 2]; }
            else { si[w++] = si[e]; si[w++] = si[e + 1]; si[w++] = si[e + 2]; }
          }
          for (let i = 0; i < t; i++) si[w + i] = tail[i];
        }
      }
      counts[rec] = up;
    },
    end() {
      for (let j = 0, k = 0; j < moved.length; j += 2) {
        const f = moved[j], n = moved[j + 1];
        for (let i = 0; i < n; i++) si[f + i] = index[k++];
      }
      moved.length = 0; order.length = 0; out.recs.length = 0; kept = 0; out.moved = false;
      cur = si = su = sf = sv = vf = runs = high = ahead = orig = aheadSu = kinds = feet = null; raised = false;
    },
    get bytes() { return index.byteLength + mats.byteLength + counts.byteLength + rows.byteLength; },
  };
}

const swap = (s, a, b) => { if (s.split(a).length !== 2) throw new Error('culling has another shape'); return s.replace(a, () => b); };

/** Moves marked clusters of `lists` to the last bin of each. A bit per list keeps the culling shader quick to compile. */
export const heroCull = (src, lists) => swap(src, 'key = g * per + min(u32(k * f32(per)), per - 1u);',
  `key = g * per + min(u32(k * f32(per)), per - 1u);
      if (wide && ((${lists.reduce((m, l) => m | (1 << l), 0)}u >> g) & 1u) != 0u) { key = g * per + select(min(u32(k * f32(per)), per - 2u), per - 1u, (c.info & ${MARK}u) != 0u); }`);

const BIN = /(if \(wide && \(\((\d+u) >> g\) & 1u\) != 0u\) \{ key = g \* per \+ select\(min\(u32\(k \* f32\(per\)\), per - 2u\), per - 1u, \(c\.info & 128u\) != 0u\); )\}/;
const PUT = /ent\[i\] = E\(c\.base, inst, c\.matBase, c\.first, c\.count, o, ([^,]+), key\);/;
const LISTED = /if \(j < (\d+)u\) \{ atomicStore\(&ctr\[(\d+)u \+ late \* \d+u \+ j\], i\); \}/;
const LIST_AT = /atomicAdd\(&ctr\[CG \+ (\d+)u \+ late\], 1u\)/;

/** Tags the entries of marked clusters, and lets fill draw both parts of a split entry. The split itself is
 * heroParts(), so the culling shader stays small. */
export function heroEmit(src) {
  if (!BIN.test(src) || !PUT.test(src)) throw new Error('culling has another shape');
  const packed = src.includes('fn srcAt(f: u32, t: u32)');
  let s = swap(src, 'var key = 0u;', 'var key = 0u; var hpPart = 0u;');
  s = s.replace(BIN, (_, b, m) => `${b}}\n      if (wide && ((${m} >> g) & 1u) != 0u) { hpPart = select(0u, 0x800000u | ((c.ext >> ${SHIFT}u) << 24u), (c.info & ${MARK}u) != 0u); }`);
  s = s.replace(PUT, (_, b) => `ent[i] = E(c.base, inst, c.matBase, c.first, c.count, o, ${b}, key | hpPart);`);
  if (LISTED.test(s)) s = s.replace(LISTED, (m) => `${m}\n  if ((ent[i].key & 0x800000u) != 0u) { ent[i].key |= 0x400000u; }`);
  return swap(s, 'let e = ent[i];\n    let b0 = ', `var e = ent[i];
    if (e.key != NONE && e.key > 0xffffu) { if ((e.key & 0x800000u) == 0u) { e.first += ${packed ? '(((e.key >> 16u) & 127u) * 3u) << (e.first >> 31u)' : '((e.key >> 16u) & 127u) * 3u'}; } else { ent[i].key = e.key & 0xffffu; } e.key &= 0xffffu; }
    let b0 = `);
}

/** Before the lists are laid out, moves the rest of each mixed cluster to an entry of its own in the bin before. Both
 * parts keep the cluster's first index. The count of the other part rides in the top bits of the key. When no entry is
 * left, the whole cluster goes to that bin, so its walls stay unbiased. */
export function heroParts(src, banks) {
  const { g, bin } = counters(banks), list = LISTED.exec(src), at = LIST_AT.exec(src);
  const cu = /struct CU \{[^}]*\}/.exec(src)?.[0], e = /struct E \{[^}]*\}/.exec(src)?.[0], cv = /struct CV \{[^}]*\}/.exec(src)?.[0];
  if (!cu || !e || !cv) throw new Error('culling has another shape');
  const listed = list && at ? `if ((e.key & 0x400000u) != 0u) { let l = atomicAdd(&ctr[${g + +at[1]}u + late], 1u); if (l < ${list[1]}u) { atomicStore(&ctr[${list[2]}u + late * ${list[1]}u + l], j); } }` : '';
  return /* wgsl */`
${cv}
${cu}
${e}
@group(0) @binding(0) var<uniform> U: CU;
@group(0) @binding(4) var<storage, read_write> ent: array<E>;
@group(0) @binding(6) var<storage, read_write> ctr: array<atomic<u32>>;
var<workgroup> total: u32;
fn parts(t: u32, from_: u32, late: u32) {
  if (t == 0u) { total = min(atomicLoad(&ctr[${g}u]), U.cap.x); }
  let end = workgroupUniformLoad(&total);
  for (var i = from_ + t; i < end; i += 256u) {
    let key = ent[i].key;
    if (key != 0xffffffffu && (key & 0x800000u) != 0u) { atomicStore(&ctr[${bin}u + (key & 0xffffu) * 2u], 0u); }
  }
  storageBarrier();
  for (var i = from_ + t; i < end; i += 256u) {
    let e = ent[i];
    if (e.key == 0xffffffffu || (e.key & 0x800000u) == 0u) { continue; }
    let key = e.key & 0xffffu; let up = e.key >> 24u; let k = up * 3u;
    var n = e.count; var part = 0u; var to = key;
    if (k > 0u && k < e.count) {
      let j = atomicAdd(&ctr[${g}u], 1u);
      if (j < U.cap.x) {
        let r = e.count - k;
        ent[j] = E(e.base, e.inst, e.matBase, e.first, r, atomicAdd(&ctr[${bin}u + (key - 1u) * 2u], r), e.bucket, (key - 1u) | (up << 24u));
        n = k; part = ((r / 3u) << 16u) | ((r / 3u) << 24u);
        atomicAdd(&ctr[(e.bucket & 0xffffu) * 8u + 5u], 1u);
        ${listed}
      } else { atomicAdd(&ctr[${g + G.overflow}u], 1u); to = key - 1u; }
    }
    ent[i].out = atomicAdd(&ctr[${bin}u + to * 2u], n);
    ent[i].count = n;
    ent[i].key = to | part;
  }
}
@compute @workgroup_size(256) fn partsEarly(@builtin(local_invocation_index) t: u32) { parts(t, 0u, 0u); }
@compute @workgroup_size(256) fn partsLate(@builtin(local_invocation_index) t: u32) { parts(t, atomicLoad(&ctr[${g + G.early}u]), 1u); }
`;
}

/** Moves the paving of each of `lists` from the list's draw arguments to its own. */
export const heroArgs = (lists, at, to, banks, count) => {
  const { bin } = counters(banks), a = BINS[0] / count, b = BINS[3] / count;
  const one = (late) => /* wgsl */`@compute @workgroup_size(16) fn ${late ? 'late' : 'early'}(@builtin(global_invocation_id) g: vec3u) {
  let i = g.x;
  if (i >= ${banks * lists.length}u) { return; }
  let bank = i / ${lists.length}u; let list = lists[i % ${lists.length}u];
  let l = select(${at}u + ((bank * 2u + ${late}u) * ${count}u + list) * 8u, ${at - argWords(banks)}u + ((bank * ${SLOTS.length}u + ${late * 2}u) * ${MAXG}u + list) * 8u, list < ${MAXG}u);
  let k = ${bin}u + (bank * ${NBIN}u + ${BIN0[late ? 3 : 0]}u + (list + 1u) * ${late ? b : a}u - 1u) * 2u;
  let n = ctr[l]; let from_ = ctr[l + 2u];
  let cut = clamp(ctr[k + 1u], from_, from_ + n);
  let o = ${to}u + (i * 2u + ${late}u) * 8u;
  ctr[l] = cut - from_;
  ctr[o] = from_ + n - cut; ctr[o + 1u] = 1u; ctr[o + 2u] = cut;
}`;
  return /* wgsl */`
@group(0) @binding(0) var<storage, read_write> ctr: array<u32>;
var<private> lists: array<u32, ${lists.length}> = array<u32, ${lists.length}>(${lists.map((l) => `${l}u`).join(', ')});
${one(0)}
${one(1)}`;
};

export const heroWords = (banks, lists) => banks * lists * 16;
/** Byte offset of the paving of the j-th list in the appended words. */
export const heroOffset = (k, b, j, lists) => ((k * lists + j) * 2 + (b ? 1 : 0)) * 32;

export function heroSplit(app) {
  let pipes = null, groups = null, bound = null, job = null, count = 1, splits = null, splitJob = null;
  const st = { on: false, why: '' };
  return {
    st,
    start(lists, at, to, banks, all, track) {
      if (job) return;
      count = Math.ceil(banks * lists.length / 16);
      const d = app.device, module = d.createShaderModule({ label: 'hero paving', code: heroArgs(lists, at, to, banks, all) });
      job = Promise.all(['early', 'late'].map((entryPoint) => d.createComputePipelineAsync({ label: 'hero paving', layout: 'auto', compute: { module, entryPoint } })))
        .then((p) => { pipes = p; st.on = true; }, (e) => { st.why = String(e?.message ?? e); });
      track(job);
    },
    /** `layout` is the culling pass's. */
    attach(code, layout, track) {
      if (splitJob) return;
      const module = app.device.createShaderModule({ label: 'hero paving parts', code });
      splitJob = Promise.all(['partsEarly', 'partsLate'].map((entryPoint) => app.device.createComputePipelineAsync({ label: 'hero paving parts', layout, compute: { module, entryPoint } })))
        .then((p) => { splits = p; }, (e) => { st.why = String(e?.message ?? e); });
      track(splitJob);
    },
    /** In the culling pass, before the lists are laid out. */
    parts(p, late) {
      if (!splits || !pipes) return false;
      p.setPipeline(splits[late ? 1 : 0]); p.dispatchWorkgroups(1);
      return true;
    },
    /** In the culling pass, once after the lists are laid out. */
    run(p, ctr, late) {
      if (!pipes) return false;
      if (bound !== ctr) { bound = ctr; groups = pipes.map((q) => app.device.createBindGroup({ layout: q.getBindGroupLayout(0), entries: [{ binding: 0, resource: { buffer: ctr } }] })); }
      const i = late ? 1 : 0;
      p.setPipeline(pipes[i]); p.setBindGroup(0, groups[i]); p.dispatchWorkgroups(count);
      return true;
    },
  };
}
