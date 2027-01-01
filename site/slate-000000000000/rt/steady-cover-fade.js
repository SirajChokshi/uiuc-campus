// Cross-fades a late level in over the one held for it, for clusters and instances of every layer.
//
// The caller writes the bands of both levels so that both draw. This only drives the fade, and calls onEnd in the
// frame in which the caller hides the old level.
//   - Where every surface of both levels has a fading pipeline, they take opposite halves of the engine's dither.
//   - Elsewhere, as on ground and walls, the new level is drawn whole and the temporal resolve blends the old
//     picture into it.
//   - Where neither can run, the levels swap at once.
// While a pipeline is on its way the old level stays. Nothing is written to the records of clusters or instances.
// ?steadycoverfade=0 swaps every handover at once.

import { addBox as landmarkBox } from './steady-exit-depth.js';
import { FAMILY, readPiece } from './format.js';
import { coverBlend, weight } from './steady-cover-fade-blend.js';
import { DITHER, HANDS, HEAD, IN_CASTS, KEEP, KEEP_OUT, MAGIC, OUT, OUT_CASTS, SWAP, WAIT, codes, cullWGSL } from './steady-cover-fade-cull.js';

export const SECS = 0.45;
/** Seconds the old level waits for a fading pipeline, and for the pipeline of the new level. */
export const PATIENCE = 1, PATIENCE_SOLID = 8;
/** Extra triangles that dithering handovers may draw together. */
const BUDGET = 150000;
const MOST = 2048, NONE = 0xffffffff, JUMP = 60;
const famOf = (f) => (typeof f === 'number' ? f & 255 : FAMILY[f ?? 'standard'] ?? 0);

export const coverFadeOn = (search = globalThis.location?.search ?? '') => new URLSearchParams(search).get('steadycoverfade') !== '0' && new URLSearchParams(search).get('steadycover') !== '0';

/** Whether a sphere is inside the four side planes of `m`, with room for a quick turn. */
export function inSight(m, x, y, z, r) {
  const w = m[3] * x + m[7] * y + m[11] * z + m[15];
  for (let i = 0; i < 2; i++) {
    const v = m[i] * x + m[i + 4] * y + m[i + 8] * z + m[i + 12];
    for (let s = -1; s <= 1; s += 2) {
      const a = m[3] * 1.3 + s * m[i], b = m[7] * 1.3 + s * m[i + 4], c = m[11] * 1.3 + s * m[i + 8];
      if (w * 1.3 + s * v < -r * Math.sqrt(a * a + b * b + c * c)) return false;
    }
  }
  return true;
}

/** Sorted runs [from, to, ...] of the indices. */
export function runs(list, n) {
  const a = Uint32Array.from(list).sort(), out = [];
  for (let i = 0; i < a.length; i++) {
    const k = a[i];
    if (k >= n) break;
    if (out.length && k <= out[out.length - 1]) { if (k === out[out.length - 1]) out[out.length - 1] = k + 1; } else out.push(k, k + 1);
  }
  return out;
}
const meets = (a, b) => {
  for (let i = 0, j = 0; i < a.length && j < b.length;) {
    if (a[i + 1] <= b[j]) i += 2; else if (b[j + 1] <= a[i]) j += 2; else return true;
  }
  return false;
};
const all = (n) => (n > 0 ? [0, n] : []);
const minus = (a, b) => {
  const out = [];
  for (let i = 0; i < a.length; i += 2) {
    let x = a[i];
    for (let j = 0; j < b.length && x < a[i + 1]; j += 2) {
      if (b[j + 1] <= x || b[j] >= a[i + 1]) continue;
      if (b[j] > x) out.push(x, b[j]);
      x = Math.max(x, b[j + 1]);
    }
    if (x < a[i + 1]) out.push(x, a[i + 1]);
  }
  return out;
};

/** Called before the lighting is built, so that the temporal resolve can blend. */
export function coverFadeEarly(app) {
  if (!app.embedded || !coverFadeOn()) return;
  app.coverFadeBlend = app.latefadeBlend ?? coverBlend(app);
}

/** Called before the shaders are built. Returns what the renderer calls. */
export function coverFadeSetup(app, E) {
  const st = { on: false, why: '', hands: 0, dither: 0, blend: 0, swap: 0, unseen: 0, waited: 0, gaveUp: 0, cancelled: 0, lost: 0, overlap: 0, refused: 0, peak: 0, ms: 0, maxMs: 0, frames: 0, tris: 0, peakTris: 0, writes: 0 };
  const stop = (why) => { st.on = false; st.why = why; };
  const recs = new Map();
  let row = -1, room = 0, R = null, wrapped = false;
  const fams = [], cast = [];
  for (const L of app.layers ?? []) for (const m of L.materials ?? []) { fams.push(famOf(m?.family)); cast.push(((m?.flags ?? 0) & 2) === 0); }

  if (!app.embedded || !E) stop('no engine');
  else if (!coverFadeOn()) stop('off');
  else if (!E.config?.fade) stop('no fades');
  else {
    const draw0 = E.draw;
    E.draw = (shade, src, L) => {
      const spare = (L.inst - L.mat) / 4 - fams.length, at = ((spare * 3) >> 2) + 8;
      // Behind the rows of planting, in the last quarter.
      room = Math.min(MOST, (spare - at - 4) * 4 - HEAD - HANDS);
      if (room >= 256) row = L.mat + (fams.length + at) * 4;
      return draw0(shade, src, L);
    };
  }

  const cutOf = (mat) => (E.fast?.cutOf ? E.fast.cutOf(mat) : 0);
  const setup = {
    st, recs, cast,
    get row() { return row; },
    get room() { return room; },
    get R() { return R; },
    E,
    cull(src) {
      if (st.why) return src;
      if (row < 0) { stop('no spare rows'); return src; }
      try {
        const s = cullWGSL(src, row);
        st.on = true;
        return s;
      } catch (e) { stop(String(e?.message ?? e)); console.warn(st.why); return src; }
    },
    /** Whether an opaque cluster mixes families that would not fade together. */
    mixed(info, mat, si, sv, first, n, base, matBase) {
      if (!st.on || (info & 3) !== 0) return 0;
      const f0 = fams[mat], c0 = cutOf(mat);
      if (c0 < 0) return 0;
      let prev = mat;
      for (let i = first; i < first + n; i += 3) {
        const m = matBase + (sv[(base + si[i]) * 8 + 7] & 0xffff);
        if (m === prev) continue;
        prev = m;
        if (fams[m] !== f0 && cutOf(m) !== c0) return 1;
      }
      return 0;
    },
    /** cu: cluster records. mix: 1 for mixed clusters. keep: whether to copy the records. */
    clusters(h, cu, mix, keep) {
      if (!st.on) return;
      const n = h.nC, info = new Uint32Array(n), mat = new Uint32Array(n), tris = new Uint32Array(n);
      for (let k = 0; k < n; k++) { info[k] = cu[k * 16 + 13]; mat[k] = cu[k * 16 + 7]; tris[k] = cu[k * 16 + 5] / 3; }
      recs.set(h.id, { h, info, mat, tris, mix: mix?.slice(0, n) ?? null, rec: keep ? cu.slice(0, n * 16) : null, inst: null });
    },
    wrap(Rd) {
      if (wrapped) return;
      wrapped = true;
      const add = Rd.addPiece;
      Rd.addPiece = function (piece, o) {
        const id = add.call(this, piece, o), r = recs.get(id);
        if (r?.rec && r.h.nI) {
          const p = piece instanceof ArrayBuffer ? readPiece(piece) : piece, u = new Uint32Array(p.buf, p.inst.off, p.inst.count * 16).slice(), f = new Float32Array(u.buffer);
          for (let i = 0; i < u.length; i += 16) { u[i + 12] += o?.modelBase ?? 0; if (!(f[i + 15] > 0)) f[i + 15] = 1e30; }
          r.inst = u;
        }
        return id;
      };
    },
    /** R: { models, kept, version, write, pipes, stir } */
    attach(r) {
      R = r;
      if (st.on) { const z = new Uint32Array(8); z[6] = MAGIC; r.write(row, z, 2); }
      if (E?.frame) { const frame = E.frame; E.frame = (f) => { const o = frame(f); setup.api?.auto(f); return o; }; }
      coverFade(app, null);
    },
    dropped(id) { recs.delete(id); setup.api?.lost(id); },
    /** Before culling. */
    frame(f) { if (app.renderer) setup.wrap(app.renderer); setup.api?.frame(f); },
    send() { setup.api?.send(); },
    api: null,
  };
  app.coverFadeSetup = setup;
  return setup;
}

/**
 * hand(inList, outList) -> id. Lists of { piece, clusters: [k], insts: [i] }, k and i as hide.js keeps them.
 *   An entry with neither list is the whole piece.
 * busy(piece), cancel(piece), step(dt), stats().
 * onEnd(inList, outList, { id, why }): why is 'done', 'swap', 'jump', or 'lost' when a piece of the new level was
 *   dropped. With 'lost' the old level is whole again and is the caller's to keep.
 */
export function coverFade(app, R) {
  if (R) app.coverFadeSetup?.wrap(R);
  if (app.coverFade) return app.coverFade;
  const S = app.coverFadeSetup, G = S?.R, on = !!S?.st.on && !!G;
  const st = S?.st ?? { on: false, why: 'no engine' };
  const B = app.coverFadeBlend ?? app.latefadeBlend ?? null;
  const live = new Map(), of = new Map(), ended = [];
  const slots = Array.from({ length: HANDS }, (_, i) => HANDS - 1 - i);
  const tab = new Uint32Array((HEAD + HANDS + (on ? S.room : 0)) * 4);
  let next = 1, dirty = false, sent = false, used = 0, stepped = false, idle = 0, blending = false, blendWas = false, rebuilt = true, last = 0, inside = false, auto = false, hideWas = -1, liftWas = -1;
  const eye = [NaN, 0, 0];

  let asked = -1;
  const blendable = () => !!B?.ready() && !app.skipPost && (asked < 0 || !api.mayBlend || api.mayBlend(asked, B));
  const kept = (id) => { asked = id; return G.kept(id) ?? null; };

  /** What one cluster needs. */
  function cluster(r, k, need) {
    const info = r.info[k], pass = info & 3, mat = r.mat[k];
    if (pass === 3 || (pass < 2 && S.cast[mat] !== false)) need.casts = true;
    if (pass === 3) return;
    need.seen = true;
    need.tris += r.tris[k];
    if (pass === 2) { need.blend = true; if (info & 64) need.hard = true; return; }
    if (pass === 0 && r.mix?.[k] && !(info & 16)) need.hard = true;
    need.mats.add(mat * 2 + pass);
    if (pass === 0) need.solid.add(mat * 32 + (info >>> 24));
  }

  function side(list, taken = null) {
    const out = [], need = { mats: new Set(), solid: new Set(), hard: false, casts: false, seen: false, tris: 0, blend: false };
    const joined = new Map();
    for (const e of list ?? []) {
      const r = S.recs.get(e.piece);
      if (!r) continue;
      const whole = e.clusters == null && e.insts == null;
      const j = joined.get(e.piece) ?? joined.set(e.piece, { r, c: [], i: [], wc: false, wi: false }).get(e.piece);
      if (whole) j.wc = j.wi = true;
      for (const k of e.clusters ?? []) j.c.push(k);
      for (const k of e.insts ?? []) j.i.push(k);
    }
    for (const [id, { r, c: cl, i: il, wc, wi }] of joined) {
      const t = taken?.get(id);
      let c = wc ? all(r.h.nC) : runs(cl, r.h.nC), i = wi ? all(r.h.nI) : runs(il, r.h.nI);
      if (t) { c = minus(c, t.c); i = minus(i, t.i); }
      if (!c.length && !i.length) continue;
      const P = kept(id), iu = P?.iu ?? r.inst;
      if (i.length && !iu) need.hard = true;
      for (let j = 0; j < c.length; j += 2) for (let k = c[j]; k < c[j + 1]; k++) cluster(r, k, need);
      const seen = new Set();
      for (let j = 0; j < i.length; j += 2) for (let k = i[j]; k < i[j + 1]; k++) {
        const m = iu?.[k * 16 + 12];
        if (m === undefined || m === NONE) continue;
        const M = G.models.get(m);
        if (!M) { need.late = true; continue; }
        const t0 = need.tris;
        let most = 0;
        for (const l of M.levels) {
          const q = S.recs.get(l.id);
          if (!q) continue;
          most = Math.max(most, l.tris / 3);
          if (seen.has(l.id)) continue;
          seen.add(l.id);
          for (let n = 0; n < l.nC; n++) cluster(q, n, need);
        }
        need.tris = t0 + most;
      }
      out.push({ id, r, c, i });
    }
    return { list: out, need };
  }

  const records = (e) => {
    const P = kept(e.id);
    if (P) return { cf: P.cf, cu: P.rec, of: P.of, ou: P.iout, isC: P.isC, isI: P.isI };
    const cu = e.r.rec, ou = e.r.inst;
    return { cf: new Float32Array(cu.buffer), cu, of: ou ? new Float32Array(ou.buffer) : null, ou, isC: null, isI: null };
  };

  /** What of a side is drawn from the eye now. */
  function drawn(s, bare = false) {
    const f = app.frame, lod = S.E.tune?.lod || 1, w = Math.max(0.2, S.E.tune?.fade || 0);
    const res = { n: 0, sight: false, partial: false, edge: [], boxes: [] };
    const near = (d, e) => e > 0 && e < 1e8 && Math.abs(d - e) < e * w;
    const look = (lo, hi) => {
      res.n++;
      if (bare || !inSight(f.viewProj, (lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2, Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) / 2)) return;
      res.sight = true;
      const b = res.boxes[res.boxes.length - 1];
      if (b && res.boxes.length >= 24) { for (let a = 0; a < 3; a++) { b[a] = Math.min(b[a], lo[a]); b[a + 3] = Math.max(b[a + 3], hi[a]); } return; }
      if (b && Math.abs(b[0] - lo[0]) + Math.abs(b[2] - lo[2]) < 24) { for (let a = 0; a < 3; a++) { b[a] = Math.min(b[a], lo[a]); b[a + 3] = Math.max(b[a + 3], hi[a]); } return; }
      res.boxes.push([lo[0], lo[1], lo[2], hi[0], hi[1], hi[2]]);
    };
    const lo = [0, 0, 0], hi = [0, 0, 0];
    for (const e of s.list) {
      const { cf, cu, of: io, ou, isC, isI } = records(e);
      for (let j = 0; j < e.c.length; j += 2) for (let k = e.c[j]; k < e.c[j + 1]; k++) {
        const t = k * 16, info = cu[t + 13];
        if (!cu[t + 5] || (info & 3) === 3 || isC?.[k]) continue;
        const a = cf[t + 8], b = cf[t + 9], d = Math.hypot(cf[t + 10] - f.eye[0], cf[t + 11] - f.eye[2]) * lod;
        if (!(b > a) || d < a || d >= b) continue;
        if ((near(d, a) || near(d, b)) && (info & 16 || d < 500)) res.partial = true;
        for (let x = 0; x < 3; x++) { const h = (((cu[t + 14] >> (x * 8)) & 255) / 255) * cf[t + 3]; lo[x] = cf[t + x] - h; hi[x] = cf[t + x] + h; }
        look(lo, hi);
      }
      if (ou) for (let j = 0; j < e.i.length; j += 2) for (let k = e.i[j]; k < e.i[j + 1]; k++) {
        const t = k * 16, m = ou[t + 12];
        if (m === NONE || isI?.[k]) continue;
        const a = io[t + 14], b = io[t + 15], d = Math.hypot(io[t + 3] - f.eye[0], io[t + 11] - f.eye[2]) * lod;
        if (!(b > a) || d < a || d >= b) continue;
        const M = G.models.get(m);
        if (!M) continue;
        let r = 0, any = false, from = Infinity, to = 0;
        for (const l of M.levels) {
          if (d >= l.near && d < l.far) any = true;
          from = Math.min(from, l.near); to = Math.max(to, l.far);
          for (let x = 0; x < 3; x++) r = Math.max(r, Math.abs(l.lo[x]), Math.abs(l.hi[x]));
        }
        if (!any) continue;
        if (near(d, Math.max(a, from)) || near(d, Math.min(b, to))) res.edge.push(io[t + 3], io[t + 11]);
        r = Math.min(r, 60) * Math.max(Math.hypot(io[t], io[t + 4], io[t + 8]), Math.hypot(io[t + 1], io[t + 5], io[t + 9]));
        lo[0] = io[t + 3] - r; lo[1] = io[t + 7] - 1; lo[2] = io[t + 11] - r;
        hi[0] = io[t + 3] + r; hi[1] = io[t + 7] + r; hi[2] = io[t + 11] + r;
        look(lo, hi);
      }
    }
    return res;
  }
  /** 2 ready, 1 later, 0 never. */
  function fades(need) {
    if (need.hard) return 0;
    let v = 2;
    const [, cut, fade, blend] = G.pipes();
    if (need.blend && !blend) v = 1;
    for (const m of need.mats) {
      const x = S.E.fast?.fadeOf ? S.E.fast.fadeOf(m >> 1, m & 1, cut, fade) : (m & 1 ? cut : fade) ? 2 : 1;
      if (x === 0) return 0;
      if (x < v) v = x;
    }
    return v;
  }
  function solid(need) {
    const [opaque, cut, fade, blend] = G.pipes();
    if (need.blend && !blend) return false;
    for (const m of need.solid) {
      const ok = S.E.fast?.solidOf ? S.E.fast.solidOf(m >> 5, (m & 31) - 1, opaque) : !!opaque;
      if (!ok) return false;
    }
    for (const m of need.mats) if (m & 1) {
      const x = S.E.fast?.fadeOf ? S.E.fast.fadeOf(m >> 1, 1, cut, fade) : cut ? 2 : 1;
      if (x === 1) return false;
    }
    return true;
  }

  function put(h) {
    const o = (HEAD + h.slot) * 4;
    tab[o] = codes(h.t / SECS)[0];
    tab[o + 1] = h.mode;
    const inCasts = h.mode !== WAIT && (h.a.need.casts || !h.b.need.casts);
    tab[o + 2] = (inCasts ? IN_CASTS : 0) | (inCasts && h.a.need.casts ? 0 : OUT_CASTS) | (h.keep ? KEEP_OUT : 0);
    tab[o + 3] = 0;
    dirty = true;
  }

  function release(h) {
    asked = h.a.list[0]?.id ?? h.b.list[0]?.id ?? -1;
    if (!live.delete(h.id)) return;
    slots.push(h.slot);
    used -= h.n;
    for (const id of h.pieces) { const s = of.get(id); s?.delete(h); if (!s?.size) of.delete(id); }
    dirty = true;
    rebuilt = false;
  }

  function end(h, why) {
    release(h);
    if (h.a.need.casts || h.b.need.casts) G.stir?.();
    api.onEnd?.(h.inList, h.outList, { id: h.id, why });
  }

  function start(h) {
    const a = drawn(h.a), b = drawn(h.b);
    if (!h.a.need.seen && h.a.need.casts && !h.a.need.hard && !h.a.need.late) { h.mode = SWAP; h.why = 'swap'; st.swap++; put(h); return; }
    if (!a.n && b.n && h.inList.length) {
      // The new level draws nothing from here yet.
      if (h.wait < PATIENCE) return;
      h.mode = SWAP; h.why = 'swap'; st.swap++;
      put(h);
      return;
    }
    if (!a.sight && !b.sight) { h.mode = SWAP; h.why = 'swap'; st.unseen++; put(h); return; }
    const can = Math.min(fades(h.a.need), fades(h.b.need));
    if (can === 1 && h.wait < PATIENCE) return;
    if (can === 1) st.gaveUp++;
    const partial = a.partial && h.b.list.length > 0, edges = a.edge.length > a.n && h.b.list.length > 0;
    let extra = Math.min(h.a.need.tris, h.b.need.tris);
    for (const o of live.values()) if (o.mode === DITHER) extra += Math.min(o.a.need.tris, o.b.need.tris);
    if (can === 2 && !((partial || edges || extra > BUDGET) && blendable())) {
      h.mode = DITHER; h.keep = partial; st.dither++;
      keepEdges(h, a.edge);
    } else if (blendable()) {
      h.mode = SWAP; h.blend = true; h.boxes = [...a.boxes, ...b.boxes]; st.blend++;
    } else { h.mode = SWAP; h.why = 'swap'; st.swap++; }
    h.t = 0;
    put(h);
    G.stir?.();
  }

  /** Old instances where a new one is in a distance fade of its own stay whole. */
  function keepEdges(h, edge) {
    if (!edge.length || !h.b.list.length) return;
    const spots = new Map(), key = (x, z) => Math.floor(x / 2) * 65536 + Math.floor(z / 2);
    for (let j = 0; j < edge.length; j += 2) {
      const x = Math.floor(edge[j] / 2), z = Math.floor(edge[j + 1] / 2);
      for (let u = -1; u <= 1; u++) for (let v = -1; v <= 1; v++) spots.set((x + u) * 65536 + z + v, true);
    }
    let found = 0;
    const add = [];
    for (const e of h.b.list) {
      const { of: io } = records(e);
      if (e.c.length) { h.keep = true; return; }
      if (!io) continue;
      for (let j = 0; j < e.i.length; j += 2) for (let k = e.i[j]; k < e.i[j + 1]; k++) {
        if (!spots.has(key(io[k * 16 + 3], io[k * 16 + 11]))) continue;
        found++;
        if (!e.kept?.has(k)) add.push([e, k]);
      }
    }
    if (!found) { h.keep = true; return; }
    if (!add.length) return;
    // Splitting runs costs at most two more each.
    const cost = add.length * 2;
    if (used + cost > S.room) { h.keep = true; return; }
    for (const [e, k] of add) (e.kept ??= new Set()).add(k);
    h.n += cost; used += cost;
    rebuilt = false; dirty = true;
  }

  function refresh(h) {
    asked = h.a.list[0]?.id ?? h.b.list[0]?.id ?? -1;
    if (!h.a.need.late && !h.b.need.late) return;
    const a = side(h.inList), b = side(h.outList, new Map(a.list.map((e) => [e.id, e])));
    h.a.need = a.need; h.b.need = b.need;
  }

  function decide(h) {
    refresh(h);
    if (!solid(h.a.need) && h.wait < PATIENCE_SOLID) return;
    start(h);
  }

  function overlapping(a, b) {
    const out = new Set();
    for (const e of [...a.list, ...b.list]) for (const h of of.get(e.id) ?? []) {
      for (const o of [...h.a.list, ...h.b.list]) if (o.id === e.id && (meets(o.c, e.c) || meets(o.i, e.i))) out.add(h);
    }
    return out;
  }

  function advance(dt) {
    for (const e of ended.splice(0)) api.onEnd?.(e.inList, e.outList, { id: e.id, why: e.why ?? 'swap' });
    if (!live.size) return false;
    const f = app.frame, jump = Math.hypot(f.eye[0] - eye[0], f.eye[2] - eye[2]) > JUMP;
    eye[0] = f.eye[0]; eye[2] = f.eye[2];
    // A clock that stands still must not leave a handover half done.
    idle = dt > 0 ? 0 : idle + 1;
    const s = dt > 0 ? Math.min(dt, 0.05) : idle > 30 ? 1 / 30 : 0;
    let tris = 0;
    const hv = G.version?.() ?? 0, hid = hv !== hideWas;
    hideWas = hv;
    for (const h of [...live.values()]) {
      if (!live.has(h.id)) continue;
      asked = h.a.list[0]?.id ?? h.b.list[0]?.id ?? -1;
      if (jump && solid(h.a.need)) { end(h, 'jump'); continue; }
      if (h.mode === WAIT) {
        h.wait += s;
        decide(h);
        if (h.mode === WAIT) { if (!h.waited) { h.waited = true; st.waited++; } continue; }
        if (h.why) { end(h, h.why); continue; }
      } else if (h.mode === DITHER) {
        refresh(h);
        if (Math.min(fades(h.a.need), fades(h.b.need)) !== 2) { end(h, 'swap'); continue; }
        if (hid || ++h.tick % 4 === 0) {
          const a = drawn(h.a, true);
          if (hid && !a.n && h.a.list.length && drawn(h.b, true).n) { end(h, 'swap'); continue; }
          if (a.partial && h.b.list.length) h.keep = true;
          if (!h.keep) keepEdges(h, a.edge);
        }
      } else if (h.blend && !blendable()) { end(h, 'swap'); continue; }
      h.t += s;
      if (h.t >= SECS) { end(h, 'done'); continue; }
      if (h.mode === DITHER) tris += Math.min(h.a.need.tris, h.b.need.tris);
      put(h);
    }
    asked = -1;
    st.tris += tris; st.peakTris = Math.max(st.peakTris, tris);
    return live.size > 0 || ended.length > 0;
  }

  function upload() {
    if (!dirty) return;
    dirty = false;
    if (!rebuilt) {
      rebuilt = true;
      const cs = [], is = [], lifted = new Set();
      for (const h of live.values()) for (const [s, o] of [[h.a, 0], [h.b, OUT]]) for (const e of s.list) {
        for (let j = 0; j < e.c.length; j += 2) cs.push([e.r.h.ca + e.c[j], e.r.h.ca + e.c[j + 1], h.slot, o]);
        for (let j = 0; j < e.i.length; j += 2) {
          if (!e.kept) { is.push([e.r.h.inst + e.i[j], e.r.h.inst + e.i[j + 1], h.slot, o]); continue; }
          let at = e.i[j];
          for (let k = at + 1; k <= e.i[j + 1]; k++) {
            if (k < e.i[j + 1] && e.kept.has(k) === e.kept.has(at)) continue;
            is.push([e.r.h.inst + at, e.r.h.inst + k, h.slot, o | (e.kept.has(at) ? KEEP : 0)]);
            at = k;
          }
        }
        // Static clusters that hide.js moved are drawn as an instance of their own.
        if (e.c.length) for (const k of kept(e.id)?.keys.values() ?? []) {
          if (!k.lift || k.lift.at === undefined || !k.c.some((v, j) => !(j & 1) && meets([v, v + k.c[j + 1]], e.c)) || lifted.has(k.lift.at) || used + lifted.size >= S.room) continue;
          lifted.add(k.lift.at);
          is.push([k.lift.at, k.lift.at + 1, h.slot, o]);
        }
      }
      cs.sort((x, y) => x[0] - y[0]); is.sort((x, y) => x[0] - y[0]);
      let k = (HEAD + HANDS) * 4;
      for (const l of [cs, is]) for (const e of l) { tab.set(e, k); k += 4; }
      tab[0] = cs.length; tab[1] = is.length;
      tab[2] = cs.length ? cs[0][0] : 0; tab[3] = cs.length ? cs[cs.length - 1][1] : 0;
      tab[4] = is.length ? is[0][0] : 0; tab[5] = is.length ? is[is.length - 1][1] : 0;
      tab[6] = MAGIC;
      G.write(S.row, tab, HEAD + HANDS + cs.length + is.length);
      st.writes++;
      sent = live.size > 0;
      return;
    }
    if (sent) { G.write(S.row, tab, HEAD + HANDS); st.writes++; }
  }

  const lo = [0, 0, 0], hi = [0, 0, 0];
  /** Boxes of a landmark handover that follow its walls. They keep their corners while it blends. */
  function landmarkBoxes(h) {
    const keys = (B.landmarkKeys ??= new Set());
    if (h.tight === h.boxes) { for (const k of h.tightKeys) keys.add(k); return; }
    const f = app.frame, lod = S.E.tune?.lod || 1, out = [];
    for (const side of [h.a, h.b]) for (const e of side.list) {
      const { cf, cu, isC } = records(e);
      for (let j = 0; j < e.c.length; j += 2) for (let k = e.c[j]; k < e.c[j + 1]; k++) {
        const t = k * 16, info = cu[t + 13];
        if (!cu[t + 5] || (info & 3) === 3 || isC?.[k]) continue;
        const a = cf[t + 8], b = cf[t + 9], d = Math.hypot(cf[t + 10] - f.eye[0], cf[t + 11] - f.eye[2]) * lod;
        if (!(b > a) || d < a || d >= b) continue;
        const r = cf[t + 3] / 255, w = cu[t + 14], x = (w & 255) * r, y = ((w >> 8) & 255) * r, z = ((w >> 16) & 255) * r;
        landmarkBox(out, [cf[t] - x, cf[t + 1] - y, cf[t + 2] - z, cf[t] + x, cf[t + 1] + y, cf[t + 2] + z], 64);
      }
    }
    h.boxes = h.tight = out.length ? out : h.boxes;
    h.tightKeys = h.boxes.map((b) => b.join());
    for (const k of h.tightKeys) keys.add(k);
  }
  function mark(dt) {
    if (!B) return;
    asked = -1;
    if (api.landmark) {
      B.landmarkKeys?.clear();
      for (const h of live.values()) if (h.blend && api.landmark(h.a.list[0]?.id ?? h.b.list[0]?.id ?? -1)) landmarkBoxes(h);
    }
    const shared = B === app.latefadeBlend;
    let any = false;
    for (const h of live.values()) if (h.blend) { any = true; break; }
    if (!any) { blending = false; return; }
    if (!shared || !B.blend) B.clear();
    const f = app.frame, s = dt > 0 ? Math.min(dt, 0.05) : 1 / 30;
    for (const h of live.values()) {
      if (!h.blend) continue;
      const w = weight(h.t, s, SECS);
      for (const b of h.boxes) {
        lo[0] = b[0]; lo[1] = b[1]; lo[2] = b[2]; hi[0] = b[3]; hi[1] = b[4]; hi[2] = b[5];
        B.mark(f.viewProj, f.view, lo, hi, w, true);
      }
    }
    blending = true;
  }

  const api = {
    onEnd: null,
    hand(inList = [], outList = []) {
      const id = next++;
      st.hands = (st.hands ?? 0) + 1;
      if (!on) { ended.push({ id, inList, outList }); st.swap = (st.swap ?? 0) + 1; return id; }
      let a = side(inList), b = side(outList, new Map(a.list.map((e) => [e.id, e])));
      for (let k = 0; k < 4; k++) {
        const old = overlapping(a, b);
        if (!old.size) break;
        for (const h of old) if (live.has(h.id)) { st.overlap++; end(h, 'swap'); }
        a = side(inList);
        b = side(outList, new Map(a.list.map((e) => [e.id, e])));
      }
      let n = 0;
      const pieces = new Set();
      for (const e of [...a.list, ...b.list]) { n += (e.c.length + e.i.length) >> 1; pieces.add(e.id); }
      if (inList.length && !inList.some((e) => S.recs.has(e.piece))) {
        st.lost++;
        ended.push({ id, inList, outList, why: 'lost' });
        return id;
      }
      if (!n || !slots.length || used + n > S.room) {
        if (n) st.refused++;
        st.swap++;
        ended.push({ id, inList, outList });
        return id;
      }
      const h = { id, slot: slots.pop(), n, pieces, a, b, inList, outList, mode: WAIT, t: 0, wait: 0, why: '', blend: false, keep: false, boxes: null, tick: 0 };
      used += n;
      live.set(id, h);
      for (const p of pieces) (of.get(p) ?? of.set(p, new Set()).get(p)).add(h);
      st.peak = Math.max(st.peak, live.size);
      rebuilt = false;
      put(h);
      return id;
    },
    busy: (piece) => of.has(piece) || ended.some((e) => e.inList.some((x) => x.piece === piece) || e.outList.some((x) => x.piece === piece)),
    /** Drops every handover of `piece` without onEnd. Both levels are then drawn as their bands say. */
    cancel(piece) {
      let n = 0;
      for (const h of [...(of.get(piece) ?? [])]) { release(h); n++; }
      for (let i = ended.length - 1; i >= 0; i--) if (ended[i].inList.some((x) => x.piece === piece) || ended[i].outList.some((x) => x.piece === piece)) { ended.splice(i, 1); n++; }
      st.cancelled = (st.cancelled ?? 0) + n;
      return n > 0;
    },
    /** Ends handover `id` at once. */
    end(id) {
      const h = live.get(id);
      if (h) { end(h, 'swap'); return; }
      const i = ended.findIndex((e) => e.id === id);
      if (i >= 0) { const [e] = ended.splice(i, 1); api.onEnd?.(e.inList, e.outList, { id, why: 'swap' }); }
    },
    step(dt) {
      stepped = true;
      return timed(dt);
    },
    stats: () => ({ ...st, active: live.size, waiting: [...live.values()].filter((h) => h.mode === WAIT).length, blending: B?.st ?? null }),
  };

  /** Whether handover `id` blends the picture. */
  api.blends = (id) => !!live.get(id)?.blend;
  /** Whether the pipelines of piece `id` can draw now. */
  api.solid = (id) => !on || solid(side([{ piece: id }]).need);

  function timed(dt) {
    if (!live.size && !ended.length) {
      if (app.frame?.eye) { eye[0] = app.frame.eye[0]; eye[2] = app.frame.eye[2]; }
      last = dt;
      return false;
    }
    if (inside) return true;
    inside = true;
    const t0 = performance.now();
    let r;
    try { r = advance(dt); } finally { inside = false; asked = -1; }
    const ms = performance.now() - t0;
    last = dt;
    st.ms += ms; st.frames++; st.maxMs = Math.max(st.maxMs, ms);
    return r;
  }
  const decideAll = decide;
  decide = function (h) {
    if (api.guardHold?.(h.id)) return;
    return decideAll(h);
  };
  /** 'wait' before handover `id` runs, 'run' while it fades, '' once it ended. */
  api.guardPhase = (id) => { const h = live.get(id); return h ? (h.mode === WAIT ? 'wait' : 'run') : ended.some((e) => e.id === id) ? 'wait' : ''; };

  if (S) S.api = {
    lost(id) {
      for (const h of [...(of.get(id) ?? [])]) {
        const lost = h.a.list.some((e) => e.id === id);
        if (!lost && h.b.list.some((e) => e.id !== id)) {
          const e = h.b.list.find((x) => x.id === id), n = (e.c.length + e.i.length) >> 1;
          h.b.list = h.b.list.filter((x) => x !== e);
          h.n -= n; used -= n;
          h.pieces.delete(id); of.delete(id);
          dirty = true; rebuilt = false;
          continue;
        }
        if (lost) st.lost++;
        release(h);
        ended.push({ id: h.id, inList: h.inList, outList: h.outList, why: lost ? 'lost' : 'swap' });
      }
    },
    auto(f) {
      if (!stepped) timed(f.dt);
      stepped = false;
      auto = true;
    },
    frame(f) {
      if (!auto && !stepped) timed(f.dt);
      stepped = auto = false;
      if (!on) return;
      const hv = G.version?.() ?? 0;
      if (live.size && hv !== liftWas) { rebuilt = false; dirty = true; }
      liftWas = hv;
      upload();
      mark(last);
    },
    send() {
      if (!B || (!blending && !blendWas)) return;
      if (!blending && B === app.latefadeBlend && B.blend) { blendWas = false; return; }
      B.send(blending);
      blendWas = blending;
    },
  };
  app.coverFade = api;
  return api;
}
