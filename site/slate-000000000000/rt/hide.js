// Hides and moves parts of the static scenery.
//
// Cells name their parts in layer.json: `objects: [[key, first, count], ...]` for clusters and
// `iobjects: [[key, first, count], ...]` for instances, in the order of the decoded piece.
//   H.hide(key, hidden)     H.box(id, { center, half, yaw, mode } | null)     H.move(key, matrix | null)
// State is kept by key and box, so cells that arrive later take it on. A hidden cluster has no indices and a
// hidden instance no model, which keeps both out of the main view and every shadow cascade. Keys are opaque strings.

import { uncast } from './infeat.js';

import { lively } from './lively.js';

import { cutFences } from './smash-fence.js';
import { createParts, createPress } from './smash.js';

const NONE = 0xffffffff;
/** States of a record: drawn, drawn into shadow maps only, gone. */
const SHADE = 1, OFF = 2;
const tri = (n) => n - (n % 3);

/** For each cluster of `out`, the cluster of `src` it came from. Splitters keep order and every triangle. */
export function origins(src, out) {
  const a = new Uint32Array(src.buf, src.cluster.off, src.cluster.count * 12), b = new Uint32Array(out.buf, out.cluster.off, out.cluster.count * 12);
  const map = new Uint32Array(out.cluster.count);
  for (let c = 0, k = 0; c < src.cluster.count && k < map.length; c++) {
    let left = tri(a[c * 12 + 5]);
    do { map[k] = c; left -= tri(b[k++ * 12 + 5]); } while (left > 0 && k < map.length);
  }
  return map;
}

/**
 * Lets an instance with the lowest bit of its far distance set cast shadows without being drawn. The bit is cleared
 * on upload and only the culling shader reads it. Null where the shader has another shape.
 */
export function cullPatch(src) {
  const a = 'let m = tab[T_INST + i * 4u + 3u];', b = 'if (mask == 0u) { return; }';
  if (!src.includes(a) || !src.includes(b)) return null;
  return src.replace(b, 'if ((m.w & 1u) != 0u) { mask &= ~1u; }\n  ' + b);
}

const rows = (list) => (Array.isArray(list) ? list.filter((r) => Array.isArray(r) && typeof r[0] === 'string' && r[0] && Number.isInteger(r[1]) && Number.isInteger(r[2]) && r[1] >= 0 && r[2] > 0) : []);

function makeBox({ center, half, yaw = 0, mode = 'center', keepShadows = false }, casts) {
  const c = Math.cos(yaw), s = Math.sin(yaw), [x, y, z] = center, [hx, hy, hz] = half;
  const ex = Math.abs(c) * hx + Math.abs(s) * hz, ez = Math.abs(s) * hx + Math.abs(c) * hz;
  return { x, y, z, hx, hy, hz, c, s, whole: mode === 'inside', state: keepShadows && casts ? SHADE : OFF, lo: [x - ex, y - hy, z - ez], hi: [x + ex, y + hy, z + ez] };
}
/** Whether box B takes an axis-aligned box given by centre and half extents. */
export function takes(B, x, y, z, ex, ey, ez) {
  const dx = x - B.x, dy = Math.abs(y - B.y), dz = z - B.z;
  const u = Math.abs(dx * B.c - dz * B.s), v = Math.abs(dx * B.s + dz * B.c);
  if (!B.whole) return u <= B.hx && dy <= B.hy && v <= B.hz;
  const ac = Math.abs(B.c), as = Math.abs(B.s);
  return u + ac * ex + as * ez <= B.hx && dy + ey <= B.hy && v + as * ex + ac * ez <= B.hz;
}
const apart = (B, P) => B.lo[0] > P.hi[0] || B.hi[0] < P.lo[0] || B.lo[1] > P.hi[1] || B.hi[1] < P.lo[1] || B.lo[2] > P.hi[2] || B.hi[2] < P.lo[2];

/**
 * What plugins see of hiding, as `app.hiding`. It exists before plugins load and before the renderer does.
 *   S.gone(key)            hidden or moved
 *   S.lit(key)             0..1 share of the lights `key` owns; `S.dim(key, share)` overrides it (null ends that)
 *   S.onDim(f)             called with (key) when that share changes
 *   S.state(key)           'shown' | 'hidden' | 'moved'
 *   S.onChange((key, state) => ...)   returns a function that unsubscribes
 *   S.stands(key, f)       where the key's resident instances rest
 */
export function hiding(app) {
  if (app.hiding) return app.hiding;
  const hidden = new Map(), moved = new Map(), boxes = new Map(), subs = new Set(), boxSubs = new Set(), arrivals = new Set(), dims = new Map(), dimSubs = new Set();
  const state = (key) => (hidden.has(key) ? 'hidden' : moved.has(key) ? 'moved' : 'shown');
  const call = (set, a, b) => { for (const f of [...set]) { try { f(a, b); } catch (e) { if (app.fail) app.fail(e); else console.error(e); } } };
  const on = (set) => (f) => { const g = (a, b) => f(a, b); set.add(g); return () => { set.delete(g); }; };
  const S = {
    /** Rises with every change of a key's state or of a box. */
    version: 0,
    state,
    gone: (key) => hidden.has(key) || moved.has(key),
    lit: (key) => (moved.has(key) ? 0 : dims.get(key) ?? (hidden.has(key) ? 0 : 1)),
    dim(key, share) {
      const was = S.lit(key);
      if (share === null || share === undefined) dims.delete(key); else dims.set(key, share);
      if (S.lit(key) !== was) call(dimSubs, key);
    },
    onDim: on(dimSubs),
    isHidden: (key) => hidden.has(key),
    isMoved: (key) => moved.has(key),
    /** Keys hidden or moved now. */
    goneKeys: () => [...new Set([...hidden.keys(), ...moved.keys()])],
    /** The transform carrying a moved key, 12 numbers in three rows, or null. Read only. */
    transform: (key) => moved.get(key) ?? null,
    /** Called with (key, state) when a key's state changes, not while a moved key keeps moving. */
    onChange: on(subs),
    /** Whether a hiding box holds the point. */
    inBox(x, y, z) { for (const B of boxes.values()) if (takes(B, x, y, z, 0, 0, 0)) return true; return false; },
    /** Called with (id, on) when a box is set, changed or removed. */
    onBox: on(boxSubs),
    /** Calls f(records, at, box) for each resident instance of `key`: its resting transform at records[at] and its model's { lo, hi } or null. */
    stands(key, f) { inner.get(S).stands?.(key, f); },
    /** Called with (key) when more instances of a gone key become resident. */
    onArrive: on(arrivals),
  };
  inner.set(S, {
    hidden, moved, boxes,
    tell(key, was) { const now = state(key); if (now !== was) { S.version++; call(subs, key, now); } },
    tellBox(id, set) { S.version++; call(boxSubs, id, set); },
    arrive(key) { if (arrivals.size) call(arrivals, key); },
  });
  return (app.hiding = S);
}
const inner = new WeakMap();

/**
 * G: { clusters(at, words, from, n), instances(at, words, from, n), model(id) -> { lo, hi } | null, redraw(lo, hi), casts }
 * writes records [from, from + n) of `words` to slot `at + from`.
 */
export function createHide(layers, G, shared = hiding({})) {
  const { hidden, moved, boxes, tell, tellBox } = inner.get(shared);
  const known = new Map();
  const learn = (c) => {
    const o = rows(c.objects), i = rows(c.iobjects);
    for (const r of o) known.set(r[0], (known.get(r[0]) ?? 0) | 1);
    for (const r of i) known.set(r[0], (known.get(r[0]) ?? 0) | 2);
    return { o, i };
  };
  for (const L of layers ?? []) for (const c of L.cells ?? []) if (c.len > 0 && (c.objects || c.iobjects)) learn(c);
  const pieces = new Map(), live = new Map(), bare = uncast(), press = createPress(layers, () => known.keys()), split = createParts();
  const carve = (P, p) => {
    const e = P.keys.get(p.key);
    if (!e || P.keys.has(p.own)) return;
    const runs = split.runs(p, e.i, P.if_);
    for (let k = 0; k < runs.length; k += 2) index(P, p.own, 'i', runs[k], runs[k + 1]);
  };
  const state = (on) => (!on ? 0 : on.keepShadows && G.casts ? SHADE : OFF);
  const stats = { keys: known.size, hidden: 0, moved: 0, boxes: 0, clusters: 0, instances: 0, bad: 0 };
  const lo = [0, 0, 0], hi = [0, 0, 0];
  let touched = false;
  const touch = (P) => {
    for (let a = 0; a < 3; a++) { lo[a] = touched ? Math.min(lo[a], P.lo[a]) : P.lo[a]; hi[a] = touched ? Math.max(hi[a], P.hi[a]) : P.hi[a]; }
    touched = true;
  };
  const flush = () => { if (touched) { touched = false; G.redraw(lo, hi); } };
  const extra = lively(layers, { pieces, known, index: (...a) => index(...a), G });

  const index = (P, key, kind, from, n) => {
    let e = P.keys.get(key);
    if (!e) {
      P.keys.set(key, (e = { c: [], i: [] }));
      let s = live.get(key); if (!s) live.set(key, (s = new Set()));
      s.add(P);
    }
    e[kind].push(from, n);
  };

  const place = (P, k, m) => {
    const t = k * 16, s = P.if_, o = P.of;
    for (let r = 0; r < 3; r++) for (let q = 0; q < 4; q++) o[t + r * 4 + q] = m ? m[r * 4] * s[t + q] + m[r * 4 + 1] * s[t + 4 + q] + m[r * 4 + 2] * s[t + 8 + q] + (q === 3 ? m[r * 4 + 3] : 0) : s[t + r * 4 + q];
    P.mvI[k] = m ? 1 : 0;
  };

  /**
   * A movable copy of a key's static clusters. The renderer measures an instance's distance from the world origin
   * carried by its transform, so the copy keeps only the level of detail shown from where the eye is now.
   */
  function lift(P, e) {
    const eye = G.eye(), list = [];
    let any = false;
    for (let k = 0; k < e.c.length; k += 2) for (let j = e.c[k], z = j + e.c[k + 1]; j < z; j++) {
      const t = j * 16, d = Math.hypot(eye[0] - P.cf[t + 10], eye[2] - P.cf[t + 11]);
      if (d >= P.cf[t + 8] && d < P.cf[t + 9]) { list.push(j); any = true; }
    }
    if (!any) for (let k = 0; k < e.c.length; k += 2) for (let j = e.c[k], z = j + e.c[k + 1]; j < z; j++) list.push(j);
    const rec = new Uint32Array(list.length * 16);
    list.forEach((j, i) => { rec.set(P.rec.subarray(j * 16, j * 16 + 16), i * 16); rec[i * 16 + 5] = P.count[j]; rec[i * 16 + 13] = P.info[j]; });
    return G.lift(rec);
  }

  /** Brings one piece's records in line with the state. */
  function apply(P, quiet) {
    const nc = P.nc, ni = P.ni;
    P.wantC.fill(0); P.wantI.fill(0);
    let M = null;
    if (P.gave) for (const k of P.gave) P.wantI[k] = OFF;
    for (const [key, e] of P.keys) {
      const off = hidden.get(key), mv = moved.get(key);
      if (e.c.length) {
        if (mv && !e.lift && G.lift) e.lift = lift(P, e);
        else if (!mv && e.lift) { e.lift.free(); e.lift = null; }
        e.lift?.place(mv, off === OFF);
      }
      if (!off && !mv) continue;
      const c = off ?? OFF;
      for (let k = 0; k < e.c.length; k += 2) for (let j = e.c[k], z = j + e.c[k + 1]; j < z; j++) if (c > P.wantC[j]) P.wantC[j] = c;
      for (let k = 0; k < e.i.length; k += 2) for (let j = e.i[k], z = j + e.i[k + 1]; j < z; j++) {
        if (off > P.wantI[j]) P.wantI[j] = off;
        if (mv) (M ??= new Map()).set(j, mv);
      }
    }
    // Parts of a hidden key kept in view (rt/walkin-exit-cutview.js).
    if (P.spare) { for (const k of P.spare.c) P.wantC[k] = 0; for (const k of P.spare.i) P.wantI[k] = 0; }
    if (press.size) M = press.apply(P, M);
    for (const B of boxes.values()) {
      if (apart(B, P)) continue;
      const f = P.cf, u = P.rec, v = B.state;
      for (let k = 0; k < nc; k++) {
        if (P.wantC[k] >= v) continue;
        const t = k * 16;
        if (B.whole) { const r = f[t + 3] / 255, x = u[t + 14]; if (takes(B, f[t], f[t + 1], f[t + 2], (x & 255) * r, ((x >> 8) & 255) * r, ((x >> 16) & 255) * r)) P.wantC[k] = v; }
        else if (takes(B, f[t], f[t + 1], f[t + 2], 0, 0, 0)) P.wantC[k] = v;
      }
      const b = P.ib;
      for (let k = 0, t = 0; k < ni; k++, t += 6) if (P.wantI[k] < v && takes(B, b[t], b[t + 1], b[t + 2], b[t + 3], b[t + 4], b[t + 5])) P.wantI[k] = v;
    }

    let changed = false, run = -1;
    for (let k = 0; k <= nc; k++) {
      const was = P.isC[k], now = P.wantC[k];
      if (k < nc && now !== was) {
        const t = k * 16, info = P.info[k], pass = info & 3;
        P.isC[k] = now; stats.clusters += (now ? 1 : 0) - (was ? 1 : 0);
        if (now === OFF || was === OFF) changed = true;
        // Blended clusters cast no shadow.
        P.rec[t + 5] = now === OFF || (now === SHADE && (pass === 2 || (pass < 2 && bare.has(P.rec[t + 7])))) ? 0 : P.count[k];
        P.rec[t + 13] = now === SHADE && pass < 2 ? (info & ~19) | 3 | (pass === 1 ? 8 : 0) : info;
        if (run < 0) run = k;
      } else if (run >= 0) { G.clusters(P.ca, P.rec, run, k - run); run = -1; }
    }

    run = -1;
    for (let k = 0; k <= ni; k++) {
      let d = false;
      if (k < ni) {
        const m = M?.get(k) ?? null, t = k * 16, was = P.isI[k], now = P.wantI[k];
        if (now !== was) {
          P.isI[k] = now; stats.instances += (now ? 1 : 0) - (was ? 1 : 0);
          if (now === OFF || was === OFF) changed = true;
          P.iout[t + 12] = now === OFF ? NONE : P.iu[t + 12];
          P.iout[t + 15] = now === SHADE ? P.iu[t + 15] | 1 : P.iu[t + 15];
          d = true;
        }
        if (m || P.mvI[k]) { if (!m) changed = true; place(P, k, m); d = true; }
      }
      if (d) { if (run < 0) run = k; } else if (run >= 0) { G.instances(P.ia, P.iout, run, k - run); run = -1; }
    }
    if (changed && !quiet) touch(P);
  }

  inner.get(shared).stands = (key, f) => {
    for (const P of live.get(key) ?? []) {
      const e = P.keys.get(key).i;
      for (let k = 0; k < e.length; k += 2) for (let j = e[k]; j < e[k] + e[k + 1]; j++) f(P.if_, j * 16, G.model(P.iu[j * 16 + 12]));
    }
  };
  const each = (key) => { for (const P of live.get(key) ?? []) apply(P, false); flush(); };

  return {
    stats,
    /** Notes which materials cast no shadow. */
    materials: bare.materials,
    lively: extra.api,
    wrap: (R, app) => cutFences(app, R),
    state: shared.state, gone: shared.gone, isMoved: shared.isMoved, goneKeys: shared.goneKeys, transform: shared.transform,
    onChange: shared.onChange, inBox: shared.inBox, onBox: shared.onBox,
    get version() { return shared.version; },
    /** Whether the data names `key`. */
    has: (key) => known.has(key),
    /** Whether `move` carries all of `key`. */
    movable: (key) => (G.lift ? known.has(key) : known.get(key) === 2),
    isHidden: (key) => hidden.has(key),
    /** Every key the data names, or those starting with `prefix`. */
    keys(prefix = '') { const out = []; for (const k of known.keys()) if (k.startsWith(prefix)) out.push(k); return out; },

    /** The records kept for a resident piece, for rt/signals.js. */
    kept: (id) => pieces.get(id),
    /** Takes out of `key` the resident instances for which `f(records, at)` holds, and stands them up. For rt/signals.js. */
    unkey(key, f) {
      let n = 0;
      for (const P of live.get(key) ?? []) {
        const e = P.keys.get(key), left = [];
        for (let k = 0; k < e.i.length; k += 2) for (let j = e.i[k]; j < e.i[k] + e.i[k + 1]; j++) {
          if (f(P.if_, j * 16)) { n++; continue; }
          const l = left.length;
          if (l && left[l - 2] + left[l - 1] === j) left[l - 1]++; else left.push(j, 1);
        }
        e.i = left;
      }
      if (n && shared.gone(key)) each(key);
      return n;
    },

    /** Hides or shows everything tagged `key`. `on` may be `{ keepShadows: true }`. Returns whether the data names it. */
    hide(key, on = true) {
      const v = state(on);
      if (v !== (hidden.get(key) ?? 0)) {
        const was = shared.state(key);
        if (v) hidden.set(key, v); else hidden.delete(key);
        stats.hidden = hidden.size;
        each(key);
        tell(key, was);
      }
      return known.has(key);
    },

    /** Hands `make` what it needs to hide single instances, listed in a piece's `gave` (rt/doorpatio.js). */
    extend(make) { return make(this, { known, pieces, live, G, apply, flush }); },

    /**
     * Draws `key` carried by `m`, a world-space transform as 12 numbers in three rows (or 16 column-major).
     * Null puts it back.
     */
    move(key, m) {
      const was = shared.state(key);
      if (m) {
        let d = moved.get(key);
        const again = !!d;
        if (!d) moved.set(key, (d = new Float64Array(12)));
        if (m.length === 16) for (let r = 0; r < 3; r++) for (let q = 0; q < 4; q++) d[r * 4 + q] = m[q * 4 + r];
        else d.set(m);
        if (again) {
          for (const P of live.get(key) ?? []) {
            const K = P.keys.get(key), e = K.i;
            K.lift?.place(d, hidden.get(key) === OFF);
            for (let k = 0; k < e.length; k += 2) { for (let j = e[k]; j < e[k] + e[k + 1]; j++) place(P, j, d); G.instances(P.ia, P.iout, e[k], e[k + 1]); }
          }
          return known.has(key);
        }
      } else if (!moved.delete(key)) return known.has(key);
      stats.moved = moved.size;
      each(key);
      tell(key, was);
      return known.has(key);
    },

    /** Hides what lies in box `id`. Null removes the box. */
    box(id, spec) {
      const was = boxes.get(id), B = spec ? makeBox(spec, G.casts) : null;
      if (B) boxes.set(id, B); else if (!boxes.delete(id)) return;
      stats.boxes = boxes.size;
      for (const P of pieces.values()) if ((was && !apart(was, P)) || (B && !apart(B, P))) apply(P, false);
      flush();
      tellBox(id, !!B);
    },

    /** The records `key` names in resident pieces, as they were uploaded. */
    records(key) {
      const out = [];
      for (const P of live.get(key) ?? []) {
        const e = P.keys.get(key);
        for (let k = 0; k < e.i.length; k += 2) for (let j = e.i[k]; j < e.i[k] + e.i[k + 1]; j++) out.push({ id: P.id, inst: P.iu.subarray(j * 16, j * 16 + 16) });
        for (let k = 0; k < e.c.length; k += 2) {
          const a = e.c[k], n = e.c[k + 1], rec = P.rec.slice(a * 16, (a + n) * 16);
          for (let j = 0; j < n; j++) { rec[j * 16 + 5] = P.count[a + j]; rec[j * 16 + 13] = P.info[a + j]; }
          out.push({ id: P.id, at: a, rec });
        }
      }
      return out;
    },

    /** Announces a key whose clusters are cut out as cells arrive (rt/smash-fence.js). */
    declare(key) { if (!known.has(key)) { known.set(key, 1); stats.keys = known.size; } },

    /** A key for only those instances of `key` that stand within `r` of (x, z). */
    part(key, x, z, r = 3) {
      if (!known.has(key)) return key;
      const p = split.add(key, x, z, r);
      known.set(p.own, 2);
      for (const P of live.get(key) ?? []) carve(P, p);
      return p.own;
    },

    /** Presses the plants of a hedge or shrub flat; null stands them up. See rt/smash.js. */
    press(id, spec) {
      const was = press.all.get(id), S = spec ? press.make(spec) : null;
      if (S) press.all.set(id, S); else if (!press.all.delete(id)) return;
      stats.pressed = press.size;
      for (const P of pieces.values()) if ((was && press.meets(was, P)) || (S && press.meets(S, P))) { apply(P, false); touch(S ?? was); }
      flush();
    },
    /** Resident instances press `id` holds down, for checks. */
    pressed(id) {
      const S = press.all.get(id), M = new Map();
      let n = 0;
      if (S) for (const P of pieces.values()) if (press.meets(S, P)) { M.clear(); n += press.one(S, P, M); }
      return n;
    },

    /** Shows everything again. */
    clear() {
      press.all.clear(); stats.pressed = 0;
      const keys = shared.goneKeys().map((k) => [k, shared.state(k)]), ids = [...boxes.keys()];
      hidden.clear(); moved.clear(); boxes.clear();
      stats.hidden = stats.moved = stats.boxes = 0;
      for (const P of pieces.values()) apply(P, false);
      flush();
      for (const [k, was] of keys) tell(k, was);
      for (const id of ids) tellBox(id, false);
    },

    /** A cell's piece is resident. `tagged` holds the cell's tables, `first` is the piece's first cluster in the cell, `from` maps records to the piece's clusters. */
    add(id, { tagged, first = 0, ca, rec, from, ia, inst }) {
      const nc = rec.length / 16, ni = inst ? inst.length / 16 : 0;
      const P = { ca, ia, nc, ni, rec, count: new Uint32Array(nc), info: new Uint32Array(nc), cf: new Float32Array(rec.buffer, rec.byteOffset, rec.length),
        iu: inst ?? new Uint32Array(0), wantC: new Uint8Array(nc), isC: new Uint8Array(nc), wantI: new Uint8Array(ni), isI: new Uint8Array(ni), mvI: new Uint8Array(ni),
        keys: new Map(), lo: [Infinity, Infinity, Infinity], hi: [-Infinity, -Infinity, -Infinity] };
      P.id = id;
      P.if_ = new Float32Array(P.iu.buffer, P.iu.byteOffset, P.iu.length);
      P.iout = P.iu.slice(); P.of = new Float32Array(P.iout.buffer);
      P.ib = new Float32Array(ni * 6);
      const grow = (x, y, z, ex, ey, ez) => {
        if (x - ex < P.lo[0]) P.lo[0] = x - ex; if (y - ey < P.lo[1]) P.lo[1] = y - ey; if (z - ez < P.lo[2]) P.lo[2] = z - ez;
        if (x + ex > P.hi[0]) P.hi[0] = x + ex; if (y + ey > P.hi[1]) P.hi[1] = y + ey; if (z + ez > P.hi[2]) P.hi[2] = z + ez;
      };
      for (let t = 0; t < nc * 16; t += 16) { const r = P.cf[t + 3]; P.count[t >> 4] = rec[t + 5]; P.info[t >> 4] = rec[t + 13]; grow(P.cf[t], P.cf[t + 1], P.cf[t + 2], r, r, r); }
      for (let k = 0; k < ni; k++) {
        const t = k * 16, f = P.if_, M = G.model(P.iu[t + 12]), b = P.ib, o = k * 6;
        if (M) {
          const c = [0, 1, 2].map((a) => (M.lo[a] + M.hi[a]) / 2), e = [0, 1, 2].map((a) => (M.hi[a] - M.lo[a]) / 2);
          for (let r = 0; r < 3; r++) {
            const q = t + r * 4;
            b[o + r] = f[q] * c[0] + f[q + 1] * c[1] + f[q + 2] * c[2] + f[q + 3];
            b[o + 3 + r] = Math.abs(f[q]) * e[0] + Math.abs(f[q + 1]) * e[1] + Math.abs(f[q + 2]) * e[2];
          }
        } else { b[o] = f[t + 3]; b[o + 1] = f[t + 7]; b[o + 2] = f[t + 11]; }
        grow(b[o], b[o + 1], b[o + 2], b[o + 3], b[o + 4], b[o + 5]);
      }
      extra.add(P);
      P.planted = ni > 0 && press.holds(P.iu, ni);
      const T = tagged && learn(tagged);
      if (!T && press.size && P.planted) apply(P, true);
      stats.keys = known.size;
      if (T) {
        if (nc) {
          // Records ascend with the clusters they came from.
          const seek = (c) => { let a = 0, z = nc; while (a < z) { const m = (a + z) >> 1; if (from[m] + first < c) a = m + 1; else z = m; } return a; };
          for (const [key, a, n] of T.o) { const s = seek(a), e = seek(a + n); if (e > s) index(P, key, 'c', s, e - s); }
        }
        for (const [key, a, n] of T.i) {
          if (!ni) continue;
          if (a + n > ni) { stats.bad++; if (a >= ni) continue; }
          index(P, key, 'i', a, Math.min(n, ni - a));
        }
        for (const [key] of T.i) for (const p of split.of(key) ?? []) carve(P, p);
        if (press.size) apply(P, true);
      }
      pieces.set(id, P);
      if (boxes.size || ((hidden.size || moved.size) && P.keys.size)) apply(P, true);
      if (hidden.size || moved.size) for (const [key, e] of P.keys) if (e.i.length && shared.gone(key)) inner.get(shared).arrive(key);
    },

    drop(id) {
      const P = pieces.get(id);
      if (!P) return;
      pieces.delete(id); extra.remove(P);
      for (let k = 0; k < P.nc; k++) if (P.isC[k]) stats.clusters--;
      for (let k = 0; k < P.ni; k++) if (P.isI[k]) stats.instances--;
      for (const e of P.keys.values()) e.lift?.free();
      for (const key of P.keys.keys()) { const s = live.get(key); s.delete(P); if (!s.size) live.delete(key); }
    },

    /** Bounds of `key`'s resident parts in the upright frame at (x, y, z) turned by `yaw`: [x0, y0, z0, x1, y1, z1], or null. */
    bounds(key, x, y, z, yaw) {
      const c = Math.cos(yaw), s = Math.sin(yaw), b = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
      for (const P of live.get(key) ?? []) {
        const e = P.keys.get(key), f = P.if_;
        for (let k = 0; k < e.c.length; k += 2) for (let j = e.c[k]; j < e.c[k] + e.c[k + 1]; j++) {
          const t = j * 16, r = P.cf[t + 3] / 255, w = P.rec[t + 14];
          if ((P.info[j] & 3) === 3) continue;
          const X = P.cf[t] - x, Y = P.cf[t + 1] - y, Z = P.cf[t + 2] - z, ex = (w & 255) * r, ey = ((w >> 8) & 255) * r, ez = ((w >> 16) & 255) * r;
          const q = [X * c - Z * s, Y, X * s + Z * c], h = [Math.abs(c) * ex + Math.abs(s) * ez, ey, Math.abs(s) * ex + Math.abs(c) * ez];
          for (let a = 0; a < 3; a++) { b[a] = Math.min(b[a], q[a] - h[a]); b[a + 3] = Math.max(b[a + 3], q[a] + h[a]); }
        }
        for (let k = 0; k < e.i.length; k += 2) for (let j = e.i[k]; j < e.i[k] + e.i[k + 1]; j++) {
          const t = j * 16, M = G.model(P.iu[t + 12]);
          if (!M) continue;
          for (let n = 0; n < 8; n++) {
            const u = n & 1 ? M.hi[0] : M.lo[0], v = n & 2 ? M.hi[1] : M.lo[1], w = n & 4 ? M.hi[2] : M.lo[2];
            const X = f[t] * u + f[t + 1] * v + f[t + 2] * w + f[t + 3] - x, Y = f[t + 4] * u + f[t + 5] * v + f[t + 6] * w + f[t + 7] - y, Z = f[t + 8] * u + f[t + 9] * v + f[t + 10] * w + f[t + 11] - z;
            const q = [X * c - Z * s, Y, X * s + Z * c];
            for (let a = 0; a < 3; a++) { b[a] = Math.min(b[a], q[a]); b[a + 3] = Math.max(b[a + 3], q[a]); }
          }
        }
      }
      return b[0] <= b[3] ? b : null;
    },

    /** The records of resident piece `id` and the resident levels of a model, read only. See rt/probe.js. */
    piece: (id) => pieces.get(id),
    levels: (m) => G.levels?.(m),

    /** Resident parts of `key`, for checks. */
    parts(key) {
      let clusters = 0, instances = 0, off = 0;
      for (const P of live.get(key) ?? []) {
        const e = P.keys.get(key);
        for (let k = 0; k < e.c.length; k += 2) { clusters += e.c[k + 1]; for (let j = 0; j < e.c[k + 1]; j++) if (P.isC[e.c[k] + j]) off++; }
        for (let k = 0; k < e.i.length; k += 2) { instances += e.i[k + 1]; for (let j = 0; j < e.i[k + 1]; j++) if (P.isI[e.i[k] + j]) off++; }
      }
      return { clusters, instances, off };
    },
  };
}
